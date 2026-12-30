/* =====================================================================
   sync.js · Lift Log accounts: the same workouts on every phone and computer.

   Optional and private:
   - Nothing leaves the device until someone signs in.
   - The log is encrypted here, before it's sent, with the account's own key. The server
     (worker.js) keeps that key only locked: once with the password and once with the
     recovery code. It can't unlock either, so it can't read a workout.
   - A forgotten password is fixed two ways, both in the browser: a device that's still signed
     in already has the key and can lock it with a new password, and on any other device the
     recovery code unlocks it. Accounts made before recovery codes existed use a key made from
     the password itself (no locked copy) until a recovery code is made.
   - The device's own copy is always what the app uses. Sync runs in the background when a
     page opens, after a save, and when the app comes back to the screen. With no signal or
     if the service ever goes away, everything keeps working on the device.

   Merging two devices: workouts are matched by id. A workout edited on both keeps the newer
   edit, one deleted on either side is deleted (unless it was edited again later), and a day
   imported on both from the same notes is kept once. Settings (exercise names, muscles, gyms,
   plan) come from whichever device changed them last.
   Needs core.js loaded first; app.js sets `data`, the log the page is showing.
   ===================================================================== */

const ACCOUNT_KEY = 'liftlog.account';
const SYNC_API = '/api/';
const SEALED_VERSION = 1;   // first byte of an encrypted log, in case the format ever changes

function account() { try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY)) || null; } catch (e) { return null; } }
function setAccount(a) { if (a) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a)); else localStorage.removeItem(ACCOUNT_KEY); }
/* accounts need the Cloudflare copy of the site (the GitHub Pages copy has no account service) */
function syncAvailable() { return !/github\.io$/.test(location.hostname) && !!(window.crypto && crypto.subtle) && typeof CompressionStream === 'function'; }
/* Is the account service on this site? Checked once and remembered, so the Account section
   shows offline too, and hides itself on a host without the service (if the site ever moves). */
const SERVICE_KEY = 'liftlog.service';
async function serviceHere() {
  if (!syncAvailable()) return false;
  const seen = localStorage.getItem(SERVICE_KEY);
  try {
    const res = await fetch(SYNC_API + 'ping', { cache: 'no-store' });
    const out = await res.json();
    const yes = !!(out && out.lift === 'log');
    localStorage.setItem(SERVICE_KEY, yes ? '1' : '0');
    return yes;
  } catch (e) {
    if (!navigator.onLine || e.name !== 'SyntaxError') return seen === '1';   // offline: go by the last answer
    localStorage.setItem(SERVICE_KEY, '0');
    return false;
  }
}

/* ---------- keys and encryption ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
const fromB64 = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
function cleanUser(u) { return String(u || '').trim().toLowerCase(); }
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/* username + password -> account id, login code (sent) and encryption key (never sent) */
async function accountKeys(user, password) {
  user = cleanUser(user);
  const base = await crypto.subtle.importKey('raw', enc.encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('liftlog-account-v1:' + user), iterations: 600000 }, base, 512));
  return { user, id: await sha256Hex('liftlog-id-v1:' + user), auth: toB64(bits.slice(0, 32)), key: toB64(bits.slice(32)) };
}
/* the recovery code: 20 characters, no look-alike letters (100 bits of randomness), shown once */
const CODE_LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function newRecoveryCode() {
  const b = crypto.getRandomValues(new Uint8Array(20));
  return [...b].map(x => CODE_LETTERS[x & 31]).join('').replace(/(.{4})(?!$)/g, '$1-');
}
/* what someone types back: any case, with or without dashes, O for 0 and I or L for 1 */
function cleanCode(c) { return String(c || '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''); }
async function recoveryKeys(user, code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(cleanCode(code)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('liftlog-recovery-v1:' + cleanUser(user)), iterations: 200000 }, base, 512));
  return { auth: toB64(bits.slice(0, 32)), key: toB64(bits.slice(32)) };
}
/* lock and unlock the account's key with a key made from a password or the recovery code */
async function lockKey(keyB64, withB64) {
  const k = await crypto.subtle.importKey('raw', fromB64(withB64), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, fromB64(keyB64)));
  const out = new Uint8Array(13 + ct.length); out[0] = 1; out.set(iv, 1); out.set(ct, 13);
  return toB64(out);
}
async function unlockKey(lockedB64, withB64) {
  const all = fromB64(lockedB64);
  const k = await crypto.subtle.importKey('raw', fromB64(withB64), 'AES-GCM', false, ['decrypt']);
  return toB64(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(1, 13) }, k, all.slice(13))));
}
async function squeeze(bytes, how) {
  const stream = new Blob([bytes]).stream().pipeThrough(how === 'zip' ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function seal(obj, keyB64) {
  const key = await crypto.subtle.importKey('raw', fromB64(keyB64), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await squeeze(enc.encode(JSON.stringify(obj)), 'zip')));
  const out = new Uint8Array(1 + 12 + ct.length);
  out[0] = SEALED_VERSION; out.set(iv, 1); out.set(ct, 13);
  return toB64(out);
}
async function unseal(b64, keyB64) {
  const all = fromB64(b64);
  if (all[0] !== SEALED_VERSION) throw new Error('format');
  const key = await crypto.subtle.importKey('raw', fromB64(keyB64), 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(1, 13) }, key, all.slice(13)));
  return JSON.parse(dec.decode(await squeeze(plain, 'unzip')));
}

/* ---------- the account service ---------- */
async function callApi(op, body) {
  let res;
  try { res = await fetch(SYNC_API + op, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }); }
  catch (e) { const err = new Error('offline'); err.code = 'offline'; throw err; }
  let out = null; try { out = await res.json(); } catch (e) { /* not the account service */ }
  if (!out) { const err = new Error('no service'); err.code = 'service'; throw err; }
  if (!res.ok) { const err = new Error(out.error || 'http ' + res.status); err.code = res.status; err.body = out; throw err; }
  return out;
}
const SYNC_ERRORS = {
  offline: 'Couldn\'t reach the account service. Your workouts are safe on this device and will sync later.',
  service: 'The account service isn\'t answering. Your workouts are safe on this device. Try again later.',
  401: 'Wrong username or password.',
  404: 'Wrong username or password.',
  409: 'That username is taken. Pick another one.',
  recovery: 'Wrong username or recovery code.',
  429: 'Too many tries. Wait 15 minutes and try again.',
  413: 'Your log is too big to sync.',
  500: 'The account service had a problem. Your workouts are safe on this device. Try again later.'
};
function syncErrorText(e) { return SYNC_ERRORS[e && e.code] || SYNC_ERRORS[500]; }

/* ---------- what changed since the last save (only while signed in) ----------
   Each workout gets "at", when it was last changed; deleted ones are remembered in data.deleted.
   Called by core.js's loadData and saveData. */
let trackedWorkouts = null, trackedSettings = null;
/* a workout's content in one standard form (no id or edit time, defaults left out, keys sorted),
   so the same workout compares equal however it was made or loaded */
function stableJSON(v) {
  if (Array.isArray(v)) return '[' + v.map(x => stableJSON(x)).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stableJSON(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function workoutSig(w) { const p = packData({ workouts: [w] }).workouts[0]; delete p.id; delete p.at; return stableJSON(p); }
const settingsSig = d => JSON.stringify([d.aliases, d.muscles, d.targets, d.autoMerged, d.keepApart, d.gyms, d.plan]);
function trackLoaded(d) {
  if (!account()) { trackedWorkouts = null; return; }
  trackedWorkouts = new Map(d.workouts.map(w => [w.id, workoutSig(w)]));
  trackedSettings = settingsSig(d);
}
function stampChanges(d) {
  if (!account()) return;
  if (!trackedWorkouts) { trackLoaded(d); return; }
  const now = Date.now(), seen = new Set();
  d.deleted = d.deleted || {};
  d.workouts.forEach(w => {
    seen.add(w.id);
    const sig = workoutSig(w);
    if (trackedWorkouts.get(w.id) !== sig) { w.at = now; trackedWorkouts.set(w.id, sig); delete d.deleted[w.id]; }
  });
  trackedWorkouts.forEach((sig, id) => { if (!seen.has(id)) { d.deleted[id] = now; trackedWorkouts.delete(id); } });
  const s = settingsSig(d);
  if (s !== trackedSettings) { d.settingsAt = now; trackedSettings = s; }
}
function afterSaved() {
  const a = account(); if (!a) return;
  a.dirtyAt = Date.now(); setAccount(a);   // something here hasn't reached the account yet
  scheduleSync(1500);
}

/* ---------- merging two logs ---------- */
/* Settings: the newer change wins. On a device's first sync, its own settings join the
   account's instead (the account's win where both set the same thing), so signing in on a
   new phone can't wipe gyms or exercise names, and a device that had its own log keeps them. */
function mergeSettings(here, there, firstSync) {
  if (!firstSync) return (here.settingsAt || 0) > (there.settingsAt || 0) ? here : there;
  if (!here.workouts.length) return there;
  const list = (a, b) => { const seen = new Set(), out = []; a.concat(b).forEach(x => { const k = JSON.stringify(x); if (!seen.has(k)) { seen.add(k); out.push(x); } }); return out; };
  const hereGyms = here.gyms.filter(g => g !== DEFAULT_GYM || here.workouts.some(w => w.gym === g));
  return Object.assign({}, there, {
    aliases: Object.assign({}, here.aliases, there.aliases),
    muscles: Object.assign({}, here.muscles, there.muscles),
    targets: Object.assign({}, here.targets, there.targets),
    autoMerged: list(there.autoMerged, here.autoMerged),
    keepApart: list(there.keepApart, here.keepApart),
    gyms: list(there.gyms, hereGyms),
    keyV: Math.min(here.keyV || 1, there.keyV || 1),
    settingsAt: Date.now()
  });
}
function mergeLogs(here, there, firstSync) {
  const deleted = Object.assign({}, there.deleted || {});
  Object.entries(here.deleted || {}).forEach(([id, t]) => { if (!(deleted[id] >= t)) deleted[id] = t; });
  const byId = new Map();
  there.workouts.forEach(w => byId.set(w.id, w));
  here.workouts.forEach(w => { const o = byId.get(w.id); if (!o || (w.at || 0) >= (o.at || 0)) byId.set(w.id, w); });
  let workouts = [...byId.values()].filter(w => !(deleted[w.id] >= (w.at || 0)));
  // The same session on both devices under different ids (the same notes imported on each, or the
  // same day logged twice): same date, the same exercises in order with the same number of sets. Only workouts the two
  // devices haven't shared yet are matched this way; the newer one is kept (the same one on both).
  const idsHere = new Set(here.workouts.map(w => w.id)), idsThere = new Set(there.workouts.map(w => w.id));
  const unshared = w => !(idsHere.has(w.id) && idsThere.has(w.id));
  const sessionKey = w => w.date + '|' + (w.exercises.length ? w.exercises.map(ex => String(ex.name).trim().toLowerCase() + ':' + ex.sets.length).join('|') : 'cardio:' + (w.cardio || '') + '|' + (w.note || ''));
  const newer = (a, b) => (a.at || 0) > (b.at || 0) || ((a.at || 0) === (b.at || 0) && a.id < b.id);
  const keep = new Map();
  workouts.forEach(w => {
    const k = unshared(w) ? sessionKey(w) : 'id:' + w.id;
    const o = keep.get(k);
    if (!o) keep.set(k, w);
    else if (idsHere.has(o.id) === idsHere.has(w.id) && idsThere.has(o.id) === idsThere.has(w.id)) keep.set('id:' + w.id, w);   // two on the same side: not a copy
    else if (newer(w, o)) keep.set(k, w);
  });
  workouts = [...keep.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  // forget deletions after three years
  const cutoff = Date.now() - 3 * 365 * 864e5;
  Object.keys(deleted).forEach(id => { if (deleted[id] < cutoff) delete deleted[id]; });
  const settings = mergeSettings(here, there, firstSync);
  const out = normalizeData(Object.assign({}, settings, { workouts, deleted, settingsAt: settings.settingsAt || 0 }));
  // keep any gym a workout still uses
  out.workouts.forEach(w => { if (!out.gyms.includes(w.gym)) out.gyms.push(w.gym); });
  return out;
}
const sameLog = (a, b) => JSON.stringify(compactData(a)) === JSON.stringify(compactData(b));

/* replace what the page holds with a new log, keeping the same object (app.js's `data`) */
function replaceInPlace(target, src) {
  Object.keys(target).forEach(k => { if (!(k in src)) delete target[k]; });
  Object.assign(target, src);
}

/* the log the page is showing (app.js's `data`), or null before app.js has set it */
function pageData() { try { return typeof data === 'object' && data ? data : null; } catch (e) { return null; } }

/* ---------- syncing ---------- */
let syncTimer = null, syncRunning = null, syncAgain = false;
function scheduleSync(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), ms); }
function syncNow() {
  const acct = account();
  if (!acct || !syncAvailable() || !pageData()) return Promise.resolve(null);
  if (syncRunning) { syncAgain = true; return syncRunning; }
  syncRunning = runSync(acct).then(r => { setSyncState({ ok: true, at: Date.now(), changed: r.changed }); return r; }, e => {
    setSyncState({ ok: false, error: syncErrorText(e), code: e.code });
    // the account was deleted, or its password changed, on another device: stop syncing here
    // (unless the password was just changed on this device while this sync was running)
    if ((e.code === 404 || e.code === 401) && (account() || {}).auth !== acct.auth) { scheduleSync(300); return null; }
    if (e.code === 404 || e.code === 401) {
      setAccount(null); trackLoaded(data);
      setSyncState({ ok: false, signedOut: true, error: e.code === 404
        ? 'Your account was deleted on another device, so this device stopped syncing. Your workouts are still here.'
        : 'Your password was changed on another device. Sign in again to keep syncing. Your workouts are still here.' });
    }
    return null;
  }).finally(() => { syncRunning = null; if (syncAgain) { syncAgain = false; scheduleSync(300); } });
  return syncRunning;
}
async function runSync(acct) {
  let changed = 0, full = !acct.syncedAt;
  const startedAt = Date.now(), firstSync = !acct.syncedAt;
  for (let attempt = 0; attempt < 4; attempt++) {
    // ask first whether the account changed since this device's last sync; download only if it did
    const pulled = await callApi('pull', { id: acct.id, auth: acct.auth, have: full ? -1 : acct.version });
    noteRecovery(pulled.hasRecovery);
    if (pulled.same) {
      if (!(account() || {}).dirtyAt) { saveAccountVersion(pulled.version, startedAt); return { changed }; }
      try {
        const pushed = await callApi('push', { id: acct.id, auth: acct.auth, base: pulled.version, log: await seal(packData(data), acct.key) });
        saveAccountVersion(pushed.version, startedAt);
        return { changed };
      } catch (e) { if (e.code !== 409) throw e; full = true; continue; }
    }
    const there = pulled.log ? normalizeData(await unseal(pulled.log, acct.key)) : null;
    const merged = there ? mergeLogs(data, there, firstSync) : data;
    if (there && !sameLog(merged, data)) {
      changed += Math.abs(merged.workouts.length - data.workouts.length) || 1;
      replaceInPlace(data, merged);
      writeLog(data);
    }
    if (there && sameLog(merged, there)) { saveAccountVersion(pulled.version, startedAt); return { changed }; }
    try {
      const pushed = await callApi('push', { id: acct.id, auth: acct.auth, base: pulled.version, log: await seal(packData(data), acct.key) });
      saveAccountVersion(pushed.version, startedAt);
      return { changed };
    } catch (e) {
      if (e.code !== 409) throw e;   // another device saved in between: pull again and merge
      full = true;
    }
  }
  throw Object.assign(new Error('busy'), { code: 500 });
}
/* save a merged log without stamping it as a change made here */
function writeLog(d) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(compactData(d))); } catch (e) { saveData(d); }
  trackLoaded(d);
}
function noteRecovery(has) { const a = account(); if (a && typeof has === 'boolean' && a.hasRecovery !== has) { a.hasRecovery = has; setAccount(a); } }
/* the account now matches this device as of startedAt; a save after that still needs sending */
function saveAccountVersion(v, startedAt) {
  const a = account(); if (!a) return;
  a.version = v; a.syncedAt = Date.now();
  if (a.dirtyAt && a.dirtyAt <= startedAt) delete a.dirtyAt;
  setAccount(a);
}

/* the latest sync result, for the Account section and the "new workouts" note */
let syncState = null;
const syncListeners = [];
function setSyncState(s) { syncState = s; syncListeners.forEach(f => { try { f(s); } catch (e) { /* ignore */ } }); }
function onSync(f) { syncListeners.push(f); }

/* ---------- signing in and out ---------- */
/* -> the recovery code, to show once */
async function createAccount(user, password) {
  const k = await accountKeys(user, password);
  const key = toB64(crypto.getRandomValues(new Uint8Array(32)));   // the account's own key
  const code = newRecoveryCode(), r = await recoveryKeys(k.user, code);
  await callApi('create', { id: k.id, auth: k.auth, wrapP: await lockKey(key, k.key), recAuth: r.auth, wrapR: await lockKey(key, r.key) });
  setAccount({ user: k.user, id: k.id, auth: k.auth, key, version: 0, syncedAt: 0, hasRecovery: true });
  trackLoaded(data);
  await syncNow();
  return code;
}
async function signIn(user, password) {
  const k = await accountKeys(user, password);
  const pulled = await callApi('pull', { id: k.id, auth: k.auth });   // checks the password
  const key = pulled.wrapP ? await unlockKey(pulled.wrapP, k.key) : k.key;
  if (pulled.log) await unseal(pulled.log, key);                       // and that it opens the log
  setAccount({ user: k.user, id: k.id, auth: k.auth, key, version: 0, syncedAt: 0, hasRecovery: !!pulled.hasRecovery });
  trackLoaded(data);
  return syncNow();
}
/* oldPassword null: this device is signed in, so it can set a new password without the old one */
async function changePassword(oldPassword, newPassword) {
  const a = account(); if (!a) return;
  if (oldPassword !== null) {
    const old = await accountKeys(a.user, oldPassword);
    if (old.auth !== a.auth) { const err = new Error('wrong'); err.code = 401; throw err; }
  }
  if (syncRunning) await syncRunning;   // let a sync that's running finish with the current password
  const next = await accountKeys(a.user, newPassword);
  await callApi('repass', { id: a.id, auth: a.auth, newAuth: next.auth, wrapP: await lockKey(a.key, next.key) });
  setAccount(Object.assign(account() || a, { auth: next.auth }));
}
/* a new recovery code (the old one stops working) -> the code, to show once */
async function makeRecoveryCode() {
  const a = account(); if (!a) return null;
  const code = newRecoveryCode(), r = await recoveryKeys(a.user, code);
  await callApi('setrecovery', { id: a.id, auth: a.auth, recAuth: r.auth, wrapR: await lockKey(a.key, r.key) });
  noteRecovery(true);
  return code;
}
/* forgot the password: the recovery code unlocks the key here, and a new password locks it again */
async function resetPassword(user, code, newPassword) {
  const k0 = await accountKeys(user, newPassword), r = await recoveryKeys(user, code);
  let got;
  try { got = await callApi('recover', { id: k0.id, auth: r.auth }); }
  catch (e) { if (e.code === 401 || e.code === 404) e.code = 'recovery'; throw e; }
  let key;
  try { key = await unlockKey(got.wrapR, r.key); } catch (e) { throw Object.assign(new Error('code'), { code: 'recovery' }); }
  await callApi('reset', { id: k0.id, auth: r.auth, newAuth: k0.auth, wrapP: await lockKey(key, k0.key) });
  setAccount({ user: k0.user, id: k0.id, auth: k0.auth, key, version: 0, syncedAt: 0, hasRecovery: true });
  trackLoaded(data);
  return syncNow();
}
function signOut() { setAccount(null); trackLoaded(data); setSyncState(null); }
async function deleteAccount() {
  const a = account(); if (!a) return;
  await callApi('delete', { id: a.id, auth: a.auth });
  signOut();
}

/* ---------- when to sync ---------- */
if (syncAvailable()) {
  window.addEventListener('load', () => { if (account()) scheduleSync(400); });
  window.addEventListener('online', () => { if (account()) scheduleSync(500); });
  document.addEventListener('visibilitychange', () => {
    const a = account();
    if (a && document.visibilityState === 'visible' && Date.now() - (a.syncedAt || 0) > 30000) scheduleSync(200);
  });
}
/* another tab (or a sync in it) changed the log: pick it up so a save here can't undo it */
window.addEventListener('storage', e => {
  if (e.key !== STORE_KEY || !pageData()) return;
  replaceInPlace(data, loadData());
  setSyncState(Object.assign({}, syncState || { ok: true }, { changed: 1, fromTab: true }));
});
