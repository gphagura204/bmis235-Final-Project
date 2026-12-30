/* Lift Log on Cloudflare: serves the site's files, plus a small account service for sync.

   Privacy: the browser encrypts a person's workouts before anything is sent (see sync.js).
   This service only ever sees
     - an account id: a hash of the username, not the username itself,
     - a login code made from the password, and one made from the recovery code
       (each stored here only as another hash),
     - the account's key, locked twice: once with the password, once with the recovery code,
     - the encrypted log.
   Nothing here can unlock the key or read a workout. A forgotten password is fixed with the
   recovery code, in the browser: it unlocks the key there and locks it again with a new password.

   Each account lives in its own Durable Object (a tiny private database). */
import { DurableObject } from 'cloudflare:workers';

const MAX_LOG = 8000000;       // characters of encrypted log, about 40+ years of workouts
const CHUNK = 1000000;         // stored in pieces: one database row holds at most 2 MB
const MAX_TRIES = 10;          // wrong passwords or recovery codes before a 15 minute pause
const NEW_PER_DAY = 20;        // new accounts from one network per day

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
});
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url); }
      catch (e) { return json({ error: 'server' }, 500); }
    }
    // the site's files are served before this runs; anything else is an address that doesn't exist
    const page = await env.ASSETS.fetch(new Request(new URL('/404', url)));
    return new Response(page.body, { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
};

async function api(request, env, url) {
  if (url.pathname === '/api/ping') return json({ lift: 'log' });   // lets the app check that accounts work here
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (+(request.headers.get('content-length') || 0) > MAX_LOG + 4096) return json({ error: 'too big' }, 413);
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'bad request' }, 400); }
  const op = url.pathname.slice(5);
  if (!['create', 'pull', 'push', 'repass', 'delete', 'setrecovery', 'recover', 'reset'].includes(op)) return json({ error: 'not found' }, 404);
  const id = String(body.id || ''), auth = String(body.auth || '');
  if (!/^[0-9a-f]{64}$/.test(id) || !/^[A-Za-z0-9+/]{43}=$/.test(auth)) return json({ error: 'bad request' }, 400);
  const code = v => /^[A-Za-z0-9+/]{43}=$/.test(String(v || ''));
  const lock = v => v === undefined || /^[A-Za-z0-9+/]{40,200}={0,2}$/.test(String(v));   // a locked key
  const goodLog = v => typeof v === 'string' && v.length <= MAX_LOG && /^[A-Za-z0-9+/]*={0,2}$/.test(v);
  if (op === 'push' && !goodLog(body.log)) return json({ error: 'bad log' }, 400);
  if (op === 'push' && !Number.isInteger(body.base)) return json({ error: 'bad request' }, 400);
  // repass from older versions of the app sends the log again, locked with the new password
  if (op === 'repass' && body.log !== undefined && !goodLog(body.log)) return json({ error: 'bad log' }, 400);
  if ((op === 'repass' || op === 'reset') && !code(body.newAuth)) return json({ error: 'bad request' }, 400);
  if (op === 'repass' && (body.log === undefined) === (body.wrapP === undefined)) return json({ error: 'bad request' }, 400);   // one or the other
  if ((op === 'setrecovery' || (op === 'create' && body.recAuth !== undefined)) && !code(body.recAuth)) return json({ error: 'bad request' }, 400);
  if (![body.wrapP, body.wrapR].every(lock) || (op === 'reset' && !body.wrapP) || (op === 'setrecovery' && !body.wrapR)) return json({ error: 'bad request' }, 400);
  if (op === 'create') {
    // a few new accounts per network per day; the network address is hashed, never stored as is
    const who = await sha256('liftlog-net:' + (request.headers.get('CF-Connecting-IP') || 'unknown'));
    const day = new Date().toISOString().slice(0, 10);
    const n = await env.ACCOUNTS.get(env.ACCOUNTS.idFromName('limit:' + who + ':' + day)).count();
    if (n > NEW_PER_DAY) return json({ error: 'too many new accounts' }, 429);
  }
  const account = env.ACCOUNTS.get(env.ACCOUNTS.idFromName('account:' + id));
  const have = Number.isInteger(body.have) ? body.have : -1;
  const out = await account.handle(op, { auth, base: body.base, log: body.log, newAuth: body.newAuth, have, wrapP: body.wrapP, wrapR: body.wrapR, recAuth: body.recAuth });
  return json(out.body, out.status);
}

export class Account extends DurableObject {
  ready() {
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)');
    sql.exec('CREATE TABLE IF NOT EXISTS chunks (n INTEGER PRIMARY KEY, v TEXT)');
    return sql;
  }
  get(k) { const r = this.ready().exec('SELECT v FROM meta WHERE k = ?', k).toArray(); return r.length ? r[0].v : null; }
  set(k, v) { this.ready().exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, String(v)); }

  /* used by the new-account limit: counts calls to this object (one per network per day) */
  async count() {
    const n = +(this.get('n') || 0) + 1;
    this.set('n', n);
    if (n === 1) await this.ctx.storage.setAlarm(Date.now() + 2 * 864e5);   // forget it after two days
    return n;
  }
  async alarm() { await this.ctx.storage.deleteAll(); }

  async handle(op, { auth, base, log, newAuth, have, wrapP, wrapR, recAuth }) {
    // recover and reset are signed with the recovery code; everything else with the password
    const byRecovery = op === 'recover' || op === 'reset';
    const authHash = await sha256((byRecovery ? 'liftlog-rec:' : 'liftlog-auth:') + auth);
    if (op === 'create') {
      if (this.get('auth')) return { status: 409, body: { error: 'taken' } };
      this.set('auth', authHash); this.set('version', 0); this.set('created', Date.now());
      if (wrapP) this.set('wrapP', wrapP);
      if (recAuth && wrapR) { this.set('recAuth', await sha256('liftlog-rec:' + recAuth)); this.set('wrapR', wrapR); }
      return { status: 200, body: { version: 0 } };
    }
    if (!this.get('auth')) return { status: 404, body: { error: 'no account' } };
    const saved = byRecovery ? this.get('recAuth') : this.get('auth');
    if (!saved) return { status: 401, body: { error: 'no recovery code' } };
    const now = Date.now();
    if (+(this.get('pauseUntil') || 0) > now) return { status: 429, body: { error: 'too many tries' } };
    const a = new TextEncoder().encode(authHash), b = new TextEncoder().encode(saved);
    if (a.length !== b.length || !crypto.subtle.timingSafeEqual(a, b)) {
      const tries = +(this.get('tries') || 0) + 1;
      this.set('tries', tries >= MAX_TRIES ? 0 : tries);
      if (tries >= MAX_TRIES) this.set('pauseUntil', now + 15 * 60000);
      return { status: 401, body: { error: 'wrong password' } };
    }
    if (this.get('tries') !== '0') this.set('tries', 0);
    const version = +(this.get('version') || 0);

    const hasRecovery = !!this.get('recAuth');
    if (op === 'pull') {
      const extra = { hasRecovery, wrapP: this.get('wrapP') || undefined };
      if (have === version) return { status: 200, body: Object.assign({ version, same: true }, extra) };   // nothing new: skip the download
      const rows = this.ready().exec('SELECT v FROM chunks ORDER BY n').toArray();
      return { status: 200, body: Object.assign({ version, log: rows.length ? rows.map(r => r.v).join('') : null }, extra) };
    }
    if (op === 'repass' && wrapP && log === undefined) {
      // a new password: the key is locked again with it; the log and recovery code stay as they are
      const newHash = await sha256('liftlog-auth:' + newAuth);
      this.ctx.storage.transactionSync(() => { this.set('auth', newHash); this.set('wrapP', wrapP); this.set('updated', now); });
      return { status: 200, body: { version } };
    }
    if (op === 'setrecovery') {
      const recHash = await sha256('liftlog-rec:' + recAuth);
      this.ctx.storage.transactionSync(() => { this.set('recAuth', recHash); this.set('wrapR', wrapR); });
      return { status: 200, body: { version, hasRecovery: true } };
    }
    if (op === 'recover') return { status: 200, body: { wrapR: this.get('wrapR') } };
    if (op === 'reset') {
      const newHash = await sha256('liftlog-auth:' + newAuth);
      this.ctx.storage.transactionSync(() => { this.set('auth', newHash); this.set('wrapP', wrapP); this.set('updated', now); });
      return { status: 200, body: { version, hasRecovery } };
    }
    if (op === 'push' && base !== version) return { status: 409, body: { error: 'changed', version } };
    if (op === 'push' || op === 'repass') {
      // a new password re-encrypts the log, so the new login code and the new log are saved together
      const newHash = op === 'repass' ? await sha256('liftlog-auth:' + newAuth) : null;
      this.ctx.storage.transactionSync(() => {
        const sql = this.ready();
        sql.exec('DELETE FROM chunks');
        for (let i = 0; i * CHUNK < log.length; i++) sql.exec('INSERT INTO chunks (n, v) VALUES (?, ?)', i, log.slice(i * CHUNK, (i + 1) * CHUNK));
        if (newHash) {
          // an older version of the app changed the password by locking the whole log with it:
          // the key is now the password itself, so the old locked copies no longer apply
          this.set('auth', newHash);
          this.ready().exec("DELETE FROM meta WHERE k IN ('wrapP', 'wrapR', 'recAuth')");
        }
        this.set('version', version + 1); this.set('updated', now);
      });
      return { status: 200, body: { version: version + 1 } };
    }
    if (op === 'delete') {
      await this.ctx.storage.deleteAll();
      return { status: 200, body: { deleted: true } };
    }
    return { status: 404, body: { error: 'not found' } };
  }
}
