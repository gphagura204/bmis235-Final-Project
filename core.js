/* =====================================================================
   core.js · Lift Log shared code
   Storage, the notes reader, exercise names, muscle groups, day labels.
   Everything is saved in this browser (localStorage). No account needed.
   ===================================================================== */

const STORE_KEY = 'liftlog.v1';
const DRAFT_KEY = 'liftlog.draft.v1';

const GROUPS = {
  chest:     { label: 'Chest',     color: '#e95142' },
  back:      { label: 'Back',      color: '#598fcd' },
  legs:      { label: 'Legs',      color: '#bd980b' },
  shoulders: { label: 'Shoulders', color: '#039e78' },
  arms:      { label: 'Arms',      color: '#b17eff' },
  other:     { label: 'Other',     color: '#8b95a5' }
};
/* Order checked with a colorblind-safety validator: neighbours stay distinct. */
const GROUP_ORDER = ['chest', 'back', 'shoulders', 'arms', 'legs', 'other'];
const DAY_TYPES = ['Chest', 'Back', 'Legs', 'Upper'];
// how a day is said out loud: "Leg day", not "Legs day"
const dayName = t => (t === 'Legs' ? 'Leg' : t) + ' day';
/* Gyms are the user's own list. The first is their main gym (no tag shown anywhere).
   Different gyms have different machines, so a lift is only compared with the same gym. */
const DEFAULT_GYM = 'My gym';
const DEMO_GYM_2 = 'Campus gym';
function gymsOf(data) { return data && data.gyms && data.gyms.length ? data.gyms : [DEFAULT_GYM]; }
function mainGym(data) { return gymsOf(data)[0]; }
function isMainGym(data, g) { return !g || g === mainGym(data); }
function gymPill(data, g) { return isMainGym(data, g) ? '' : '<span class="gympill">' + esc(g) + '</span>'; }
function normalizeGyms(d) {
  const out = [];
  (Array.isArray(d.gyms) ? d.gyms : []).forEach(g => { g = String(g || '').trim(); if (g && !out.includes(g)) out.push(g); });
  const used = (d.workouts || []).map(w => w.gym).filter(Boolean);
  if (!out.length) out.push(!used.length ? DEFAULT_GYM : used.includes('Regular') ? 'Regular' : used[0]);
  used.forEach(g => { if (!out.includes(g)) out.push(g); });
  return out;
}
/* the most recent time a lift was done at any OTHER gym, shown for reference only */
function refPerformance(data, name, gym, beforeDate, excludeId) {
  let best = null;
  gymsOf(data).filter(g => g !== gym).forEach(g => {
    const p = lastPerformance(data, name, g, beforeDate, excludeId);
    if (p && (!best || p.workout.date > best.workout.date)) best = p;
  });
  return best;
}

/* ---------- small helpers ---------- */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function fmtNum(n) { return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10); }
function todayISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/* "Nov 25" for this year, "Nov 25, 2025" for any other year (pass true/false to force) */
function fmtDate(iso, withYear) {
  const [y, m, d] = iso.split('-').map(Number);
  if (withYear === undefined) withYear = y !== new Date().getFullYear();
  return MONTH_NAMES[m - 1].slice(0, 3) + ' ' + d + (withYear ? ', ' + y : '');
}

/* ---------- storage ---------- */
/* shape any saved or restored object into the current format */
function normalizeData(d) {
  const data = { workouts: unpackWorkouts(d.workouts), aliases: d.aliases || {}, muscles: d.muscles || {}, targets: d.targets || {}, autoMerged: d.autoMerged || [], keepApart: d.keepApart || [], keyV: d.keyV || 1, plan: normalizePlan(d.plan), demo: !!d.demo, gyms: normalizeGyms(d) };
  data.workouts.forEach(w => { if (!w.gym) w.gym = data.gyms[0]; });
  if (data.keyV < KEY_VERSION) rekeyNames(data);
  return data;
}
/* Sample data switch (for showing the site, e.g. in a presentation).
   While it's on, everything reads and writes a separate copy of the sample workouts,
   so your own log is never touched. Turning it off throws the samples away. */
const SAMPLE_MODE_KEY = 'liftlog.sampleMode', SAMPLE_STORE_KEY = 'liftlog.sample.v1', SAMPLE_DRAFT_KEY = 'liftlog.sampleDraft';
function sampleMode() { try { return localStorage.getItem(SAMPLE_MODE_KEY) === '1'; } catch (e) { return false; } }
function storeKey() { return sampleMode() ? SAMPLE_STORE_KEY : STORE_KEY; }
function draftKey() { return sampleMode() ? SAMPLE_DRAFT_KEY : DRAFT_KEY; }
function setSampleMode(on) {
  localStorage.removeItem(SAMPLE_STORE_KEY); localStorage.removeItem(SAMPLE_DRAFT_KEY);
  if (on) {
    localStorage.setItem(SAMPLE_MODE_KEY, '1');
    localStorage.setItem(SAMPLE_STORE_KEY, JSON.stringify(normalizeData(buildDemo())));
  } else localStorage.removeItem(SAMPLE_MODE_KEY);
}
function loadData() {
  if (sampleMode()) {
    try { const d = JSON.parse(localStorage.getItem(SAMPLE_STORE_KEY)); if (d && Array.isArray(d.workouts)) return normalizeData(d); } catch (e) { /* rebuild */ }
    setSampleMode(true);
    return normalizeData(JSON.parse(localStorage.getItem(SAMPLE_STORE_KEY)));
  }
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && Array.isArray(d.workouts)) return normalizeData(d);
  } catch (e) { /* fall through to empty */ }
  // first visit ever: show made-up sample workouts so the site isn't empty
  if (!localStorage.getItem(DEMO_DONE_KEY) && typeof buildDemo === 'function') {
    const demo = normalizeData(buildDemo());
    localStorage.setItem(STORE_KEY, JSON.stringify(demo));
    return demo;
  }
  return normalizeData({});
}
/* The sample workouts go away for good once someone logs, imports or restores their own. */
const DEMO_DONE_KEY = 'liftlog.demoDone';
function leaveDemo(data) {
  if (sampleMode()) return false;   // the sample switch keeps samples until it's turned off
  localStorage.setItem(DEMO_DONE_KEY, '1');
  if (!data.demo) return false;
  const own = data.workouts.filter(w => !w.demo);
  const keepGyms = gymsOf(data).filter(g => g !== DEMO_GYM_2 || own.some(w => w.gym === g));
  Object.assign(data, normalizeData({ keyV: KEY_VERSION }), { workouts: own });
  data.gyms = normalizeGyms({ gyms: keepGyms, workouts: own });
  return true;
}

/* ---------- sample workouts ----------
   Invented data (not anyone's real log), dated relative to today so it always looks current:
   about 16 weeks of chest / back / legs, upper days some weeks, a couple of College days,
   legs done on chest day when leg day was missed, and one lift that has stalled. */
function buildDemo() {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const today = todayISO();
  const start = addDays(weekStart(today), -7 * 15);
  // name, starting weight, gain per week, dumbbell (per hand), stalled, hidden progress (same numbers, more reps left lately)
  const L = {
    bench: ['Bench Press', 135, 2.2], idb: ['Incline Dumbbell Press', 45, 1.4, true], pec: ['Pec Deck', 120, 0, false, true],
    push: ['Tricep Pushdown', 45, 0.8], lat: ['Cable Lateral Raise', 10, 0.4],
    pull: ['Wide Grip Lat Pulldown', 120, 2], row: ['Seated Cable Row', 120, 2], rfly: ['Single Arm Reverse Fly', 70, 0, false, false, true],
    curl: ['Incline Dumbbell Curl', 20, 0.4, true], ham: ['Hammer Curl', 25, 0.4, true],
    hack: ['Hack Squat', 140, 4], ext: ['Leg Extension', 150, 3], lcurl: ['Seated Leg Curl', 120, 2.5], calf: ['Seated Calf Raise', 135, 3],
    ohp: ['Machine Shoulder Press', 70, 1.5], pre: ['Preacher Curl', 60, 1.2], ohx: ['Overhead Cable Tricep Extension', 30, 0.8]
  };
  const DAYS = {
    Chest: ['bench', 'idb', 'pec', 'push', 'lat'], Back: ['pull', 'row', 'rfly', 'curl', 'ham'],
    Legs: ['hack', 'ext', 'calf', 'lcurl'], Upper: ['idb', 'pull', 'ohp', 'pre', 'ohx'], ChestLegs: ['bench', 'idb', 'pec', 'ext', 'calf']
  };
  const round = (w, small) => small ? Math.round(w / 2.5) * 2.5 : Math.round(w / 5) * 5;
  const exercise = (key, wk, college) => {
    // each lift's randomness depends only on the lift and week, so changing one day's exercises doesn't reshuffle the rest
    seed = 7 + wk * 131 + (college ? 17 : 0) + [...key].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 0) % 100000;
    rnd(); rnd();
    const [name, base, gain, db, stall, hidden] = L[key];
    let top = base + gain * wk + (rnd() - 0.5) * gain * 2;
    // preacher curl moves to every other week later on and slips a little, so "What works for you" has two gap lengths to compare
    if (key === 'pre' && wk > 7) top = base + gain * 7 - (wk - 7) * 1.2 + (rnd() - 0.5) * gain;
    if (stall || hidden) top = base + 10;
    if (college) top *= 1.3;
    const small = top < 40;
    const t = round(top, small), w1 = round(top * 0.85, small);
    const r = stall ? 8 : 7 + Math.floor(rnd() * 3);
    const set = (weight, reps, rir) => ({ weight, perDB: !!db, reps, repsText: String(reps), rir, note: '', comment: '' });
    if (hidden) { const left = wk >= 14 ? '2' : wk >= 12 ? '1' : '0'; return { name, sets: [set(w1, 12, '2-3'), set(t, 10, left), set(t, 8, left)] }; }
    return { name, sets: [set(w1, 12, rnd() < 0.5 ? '2-3' : '2'), set(t, r, rnd() < 0.5 ? '1' : '0-1'), set(t, Math.max(4, r - 2 + Math.floor(rnd() * 2)), '0')] };
  };
  const workouts = [];
  for (let wk = 0; wk < 16; wk++) {
    const mon = addDays(start, 7 * wk);
    // most weeks: chest, back, legs (+ upper every other week). Some weeks legs get done on
    // chest day instead, and one week legs is skipped altogether.
    const legsOnChest = wk === 3 || wk === 9 || wk === 15, skipLegs = wk === 11;
    const plan = [[0, legsOnChest ? 'ChestLegs' : 'Chest'], [2, 'Back']];
    if (!legsOnChest && !skipLegs) plan.push([4, 'Legs']);
    if (wk % 2 === 1 || wk === 15) plan.push([5, 'Upper']);
    plan.forEach(([off, day]) => {
      const date = addDays(mon, off);
      if (date >= today) return; // today stays free, so a workout logged in a demo is today's
      const college = (wk === 8 || wk === 13) && (day === 'Chest' || day === 'Back');
      // early on, preacher curls also end back day (weekly); later only on upper days (every other week)
      const keys = day === 'Back' && wk <= 7 && !college ? DAYS[day].concat('pre') : DAYS[day];
      workouts.push({ id: 'demo-' + date, demo: true, date, gym: college ? DEMO_GYM_2 : DEFAULT_GYM, type: null, note: '', cardio: '',
        exercises: keys.map(k => exercise(k, wk, college)) });
    });
  }
  return { workouts, demo: true, keyV: KEY_VERSION, gyms: [DEFAULT_GYM, DEMO_GYM_2] };
}
/* A made-up workout for today, written the way a notes app looks, for showing the import in a
   presentation. Built from the sample workouts' last numbers: some lifts go up, one feels easier
   at the same numbers, one stays the same. Shorthand is used on purpose ("DB", "Lat Raises"). */
function demoNoteText(data) {
  const today = todayISO(), gym = mainGym(data);
  const plan = [['Bench Press', 'Bench Press', 'up'], ['Incline Dumbbell Press', 'Incline DB Press', 'rep'],
    ['Pec Deck', 'Pec deck', 'easier'], ['Tricep Pushdown', 'Tricep Pushdowns', 'up'], ['Cable Lateral Raise', 'Cable Lat Raises', 'same']];
  const lines = [fmtDate(today, false) + ':'];
  let n = 0;
  plan.forEach(([name, written, how]) => {
    const last = lastPerformance(data, name, gym, today);
    if (!last) return;
    lines.push((++n) + '. ' + written);
    realSets(last.ex).forEach((s, j) => {
      let w = s.weight, r = s.reps, rir = s.rir || '';
      if (j > 0 && how === 'up') w += w < 40 ? 2.5 : 5;
      if (j > 0 && how === 'rep') r += 1;
      if (j > 0 && how === 'easier') rir = '3-4';
      lines.push('SET ' + (j + 1) + '; ' + fmtNum(w) + (s.perDB ? 's' : '') + ' for ' + r + ' reps' + (rir ? ' RIR ' + rir : ''));
    });
  });
  return lines.length > 1 ? lines.join('\n') : '';
}

/* Saved compactly: empty fields ("", false, null) are left out and filled back in on load,
   which roughly halves the size so years of workouts fit in the browser's storage (about 5 MB). */
const SET_DEFAULTS = { weight: null, perDB: false, reps: null, repsText: '', rir: '', note: '', comment: '' };
const W_DEFAULTS = { type: null, note: '', cardio: '' };
function packData(data) {
  const strip = (o, defs) => { const r = {}; for (const k in o) if (!(k in defs && o[k] === defs[k]) && o[k] !== undefined) r[k] = o[k]; return r; };
  return Object.assign({}, data, { workouts: data.workouts.map(w => Object.assign(strip(w, W_DEFAULTS), {
    exercises: w.exercises.map(ex => Object.assign(strip(ex, { warmup: '' }), { sets: ex.sets.map(st => strip(st, SET_DEFAULTS)) }))
  })) });
}
function unpackWorkouts(list) {
  return (list || []).map(w => Object.assign({}, W_DEFAULTS, w, {
    exercises: (w.exercises || []).map(ex => Object.assign({ warmup: '' }, ex, { sets: (ex.sets || []).map(st => Object.assign({}, SET_DEFAULTS, st)) }))
  }));
}
/* returns false (and says so on the page) if the browser's storage is full */
function saveData(data) {
  if (typeof autoMerge === 'function') autoMerge(data);
  try { localStorage.setItem(storeKey(), JSON.stringify(packData(data))); return true; }
  catch (e) {
    if (typeof document !== 'undefined' && !document.getElementById('storeFull')) {
      const bar = document.createElement('div');
      bar.id = 'storeFull'; bar.className = 'storefull'; bar.setAttribute('role', 'alert');
      bar.innerHTML = '<b>Couldn\'t save: this browser\'s storage is full.</b> Your last change isn\'t saved. Download a backup on the <a href="import.html">Import</a> page so nothing is lost.';
      document.body.prepend(bar);
    }
    return false;
  }
}
function loadDraft() { try { return JSON.parse(localStorage.getItem(draftKey())); } catch (e) { return null; } }
function saveDraft(d) { if (d) localStorage.setItem(draftKey(), JSON.stringify(d)); else localStorage.removeItem(draftKey()); }
function sortedWorkouts(data) { return data.workouts.slice().sort((a, b) => b.date.localeCompare(a.date)); }

/* ---------- exercise names ----------
   Names written slightly differently count as the same exercise:
   "Cable Wide Grip Pulldowns" = "Wide Grip Pulldown", "Smith Incline Press" = "Incline Smith Press".
   Anything else can be merged by hand on the Import page. */
const FILLER = new Set(['cable', 'the', 'a', 'machine']);
/* Cable and machine versions of a lift are different lifts ("Machine Lateral Raise" at 90 lb
   is not "Cable Lateral Raise" at 15), so the key keeps those words. Version 1 dropped them. */
const KEY_VERSION = 2;
function nameKey(name) {
  return String(name).toLowerCase()
    .replace(/dumbbells?/g, 'db')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(w => w && w !== 'the' && w !== 'a')
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) ? w.slice(0, -1) : w)
    .sort().join(' ');
}
/* rebuild the name links under the current key, keeping automatic merges */
function rekeyNames(data) {
  data.aliases = {};
  data.workouts.forEach(w => w.exercises.forEach(ex => registerName(data, ex.name)));
  (data.autoMerged || []).forEach(m => {
    m.keys = [nameKey(m.from)];
    data.aliases[nameKey(m.from)] = m.to;
    data.workouts.forEach(w => w.exercises.forEach(ex => {
      const k = nameKey(ex.name);
      if (tidyName(cleanName(ex.name)) === m.from && !m.keys.includes(k)) { data.aliases[k] = m.to; m.keys.push(k); }
    }));
  });
  data.keyV = KEY_VERSION;
}
function cleanName(n) { return String(n).replace(/\s+/g, ' ').replace(/[\s:.,;-]+$/, '').trim(); }
function canon(data, name) { const k = nameKey(name); return tidyName(data.aliases[k] || cleanName(name)); }
function registerName(data, name) { const k = nameKey(name); if (k && !data.aliases[k]) data.aliases[k] = tidyName(cleanName(name)); }
function mergeNames(data, fromName, toName) {
  for (const k in data.aliases) if (data.aliases[k] === fromName) data.aliases[k] = toName;
  delete data.muscles[fromName];
  if (data.targets) delete data.targets[fromName];
}
function allExerciseNames(data) {
  const cf = canonMap(data);
  const set = new Set();
  data.workouts.forEach(w => w.exercises.forEach(ex => set.add(cf(ex.name))));
  return [...set].sort((a, b) => a.localeCompare(b));
}

/* ---------- muscle groups ---------- */
function guessMuscle(name) {
  const hit = lookupExercise(name);
  if (hit) return hit.group;
  const n = name.toLowerCase();
  for (const [re, m] of MUSCLE_RULES) if (re.test(n)) return groupOfMap(m);
  if (/squat|hack|leg press|leg curl|leg ext|calf|calves|lunge|rdl|romanian|hamstring|quad|glute|hip thrust|adduct|abduct|step.?up/.test(n)) return 'legs';
  if (/lat(eral)? raise|lateral|shoulder|overhead|ohp|military|rear delt|reverse fl|face pull|front raise|upright row|arnold/.test(n)) return 'shoulders';
  if (/curl|tricep|pushdown|push-down|skull|wrist|preacher|hammer|kickback/.test(n)) return 'arms';
  if (/pulldown|pull-down|pull ?up|chin ?up|row|lats?\b|deadlift|pullover|back ext/.test(n)) return 'back';
  if (/bench|chest|pec|fly|flies|incline|decline|press|push ?up|dip/.test(n)) return 'chest';
  return 'other';
}
function muscleOf(data, name) {
  const c = canon(data, name);
  if (data.targets && data.targets[c]) return MUSCLE_GROUP[data.targets[c]];
  return data.muscles[c] || guessMuscle(c);
}

/* sets that actually have numbers in them */
function realSets(ex) { return ex.sets.filter(s => s.weight != null || s.reps != null); }

function groupCounts(data, w) {
  const c = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, other: 0 };
  w.exercises.forEach(ex => { c[muscleOf(data, ex.name)] += realSets(ex).length; });
  return c;
}

/* Day label: what kind of day it was, plus anything extra.
   e.g. "Chest", "Chest + Legs", "Upper", "Legs + Back". */
function dayInfo(data, w) {
  const c = groupCounts(data, w);
  let primary, covered;
  if (w.type && DAY_TYPES.includes(w.type)) {
    primary = w.type;
    covered = w.type === 'Upper' ? ['chest', 'back'] : [w.type.toLowerCase()];
  } else {
    const ch = c.chest, bk = c.back, lg = c.legs;
    if (ch + bk + lg === 0) {
      const g = (c.shoulders > 0 && c.shoulders >= c.arms) ? 'shoulders' : (c.arms > 0 ? 'arms' : 'other');
      primary = GROUPS[g].label; covered = [];
    } else if (lg >= ch + bk) { primary = 'Legs'; covered = ['legs']; }
    else if (ch > 0 && bk > 0 && Math.min(ch, bk) / Math.max(ch, bk) >= 0.5) { primary = 'Upper'; covered = ['chest', 'back']; }
    else { primary = ch >= bk ? 'Chest' : 'Back'; covered = [primary.toLowerCase()]; }
  }
  // anything else only gets a "+" if it's a real chunk of the workout (35% of sets or more)
  const total = GROUP_ORDER.reduce((t, g) => t + c[g], 0) || 1;
  const extras = ['chest', 'back', 'legs', 'shoulders', 'arms']
    .filter(g => !covered.includes(g) && GROUPS[g].label !== primary && c[g] / total >= 0.35)
    .map(g => GROUPS[g].label);
  return { primary, extras, label: [primary, ...extras].join(' + '), counts: c };
}

/* ---------- weekly goal: chest, back and legs every week; an upper day is a bonus ----------
   A day counts for a group when it is that kind of day, or when that group is a real chunk
   of it (the "+ Legs" in "Chest + Legs"). An upper day covers chest and back. Weeks run Mon-Sun. */
/* ---------- your plan: which days you aim for each week, and your goal ----------
   Each person sets this on the Progress page; it's saved with their workouts.
   'week' = every week, 'bonus' = nice to have, 'off' = not part of the plan. */
const PLAN_DEFAULT = { days: { Chest: 'week', Back: 'week', Legs: 'week', Upper: 'bonus' }, goal: 'build' };
/* weekly hard sets per muscle: below `solid` is Low, solid..high is Solid,
   high..over is High, above `over` is Very high */
const GOALS = {
  maintain: { label: 'Stay in shape', solid: 3, high: 6, over: 20, blurb: 'Keep the muscle and strength you have. About a third of the sets it takes to build holds onto them.' },
  build:    { label: 'Build muscle',  solid: 5, high: 10, over: 20, blurb: 'Steady growth with normal training. 5+ hard sets a muscle each week keeps it growing.' },
  max:      { label: 'Max growth',    solid: 10, high: 15, over: 25, blurb: 'Push volume for the most growth. 10+ hard sets a muscle each week.' }
};
const PLAN_LEVELS = { week: 'Every week', bonus: 'Bonus', off: 'Not in plan' };
function normalizePlan(p) {
  p = p || {};
  const days = {};
  DAY_TYPES.forEach(t => { const v = p.days && p.days[t]; days[t] = PLAN_LEVELS[v] ? v : PLAN_DEFAULT.days[t]; });
  return { days, goal: GOALS[p.goal] ? p.goal : PLAN_DEFAULT.goal };
}
function planDays(data, level) { const p = data.plan || normalizePlan(); return DAY_TYPES.filter(t => p.days[t] === level); }
/* The ranges are the same for everyone and come from the research (see GOALS.build),
   so a weak split can't make the numbers look better than they are. Your plan only
   decides which muscles are expected: one that no planned day trains reads
   "Not in plan" instead of "Not trained" (and is still scored if you do train it). */
function muscleTargets(data) {
  const covered = new Set(planDays(data, 'week').concat(planDays(data, 'bonus')).flatMap(t => DAY_MUSCLES[t] || []));
  const t = {};
  MUSCLE_ORDER.forEach(m => { t[m] = Object.assign({ why: covered.has(m) ? 'plan' : 'off' }, GOALS.build); });
  return t;
}
function planSummary(data) {
  const wk = planDays(data, 'week'), bn = planDays(data, 'bonus');
  const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
  return (wk.length ? list(wk) + ' every week' : 'No weekly days') + (bn.length ? ' · ' + list(bn) + ' as a bonus' : '');
}

function weekGoal(data, wk) {
  const end = addDays(wk, 6);
  const hit = { Chest: false, Back: false, Legs: false, Upper: false };
  const days = new Set();
  data.workouts.filter(w => w.date >= wk && w.date <= end).forEach(w => {
    days.add(w.date);
    const i = dayInfo(data, w);
    if (i.primary === 'Upper') { hit.Upper = hit.Chest = hit.Back = true; }
    [i.primary].concat(i.extras).forEach(g => { if (g in hit && g !== 'Upper') hit[g] = true; });
  });
  const need = planDays(data, 'week');
  const core = need.filter(g => hit[g]).length;
  return { wk, hit, need, core, done: need.length > 0 && core === need.length, days: days.size };
}
/* weeks in a row with the goal met, counting this week only once it's met */
function goalStreak(data) {
  let wk = weekStart(todayISO()), n = 0;
  if (!weekGoal(data, wk).done) wk = addDays(wk, -7);
  while (weekGoal(data, wk).done) { n++; wk = addDays(wk, -7); }
  return n;
}
function weekGoalHTML(data) {
  const wk = weekStart(todayISO());
  const g = weekGoal(data, wk);
  const chip = (name, on, bonus) => '<span class="gchip' + (on ? ' on' : '') + (bonus ? ' bonus' : '') + '">' + (on ? '✓ ' : '') + name + (bonus ? ' <small>bonus</small>' : '') + '</span>';
  if (!g.need.length) return '';
  const bonus = planDays(data, 'bonus');
  const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
  const left = g.need.filter(x => !g.hit[x]), bonusLeft = bonus.filter(x => !g.hit[x]);
  const status = g.done
    ? (bonusLeft.length ? 'Goal met. ' + list(bonusLeft) + ' would be a bonus.' : 'Everything this week. 💪')
    : list(left) + ' still to go this week';
  const strip = [];
  for (let i = 7; i >= 0; i--) {
    const w = weekGoal(data, addDays(wk, -7 * i));
    const cls = w.done ? 'done' : (w.core ? 'part' : 'none');
    strip.push('<i class="gwk ' + cls + (i === 0 ? ' now' : '') + '" title="Week of ' + fmtDate(w.wk) + ': ' +
      (w.done ? 'goal met' : w.core + ' of ' + w.need.length) + bonus.filter(x => w.hit[x]).map(x => ' + ' + x.toLowerCase()).join('') + ' · ' + w.days + ' gym day' + (w.days === 1 ? '' : 's') + '"></i>');
  }
  const streak = goalStreak(data);
  return '<div class="weekgoal"><div class="wg-top"><b>This week</b>' +
    g.need.map(x => chip(x, g.hit[x])).join('') + bonus.map(x => chip(x, g.hit[x], true)).join('') +
    '<span class="wg-status">' + esc(status) + ' <a class="wg-edit" href="progress.html#planBox" title="Change which days you aim for and your goal">Edit plan</a></span></div>' +
    '<div class="wg-strip"><span class="dgym" title="One square per week, Monday to Sunday. Oldest on the left; the outlined one is this week.">Last 8 weeks</span>' + strip.join('') +
    (streak ? '<span class="wg-streak">' + streak + ' week' + (streak === 1 ? '' : 's') + ' in a row</span>' : '') +
    '<span class="wg-key"><i class="gwk done"></i>all ' + g.need.length + ' <i class="gwk part"></i>some <i class="gwk"></i>none</span></div></div>';
}

/* ---------- colors for the calendar ---------- */
function splitSegments(counts) {
  const total = GROUP_ORDER.reduce((s, g) => s + counts[g], 0) || 1;
  return GROUP_ORDER.filter(g => counts[g] > 0).map(g => ({ group: g, share: counts[g] / total }));
}
function hexToOklch(hex) {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const r = lin(parseInt(hex.slice(1, 3), 16)), g = lin(parseInt(hex.slice(3, 5), 16)), b = lin(parseInt(hex.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return { L, C: Math.hypot(A, B), H: Math.atan2(B, A) };
}
function oklchToHex(L, C, H) {
  const toRgb = c => {
    const A = c * Math.cos(H), B = c * Math.sin(H);
    const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
    const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
    const s = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
           -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  };
  let rgb = toRgb(C);
  for (let c = C; rgb.some(v => v < 0 || v > 1) && c > 0; c -= 0.005) rgb = toRgb(c); // pull into gamut
  return '#' + rgb.map(v => {
    v = Math.min(1, Math.max(0, v));
    v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(v * 255).toString(16).padStart(2, '0');
  }).join('');
}
/* Calendar day colors mix like paint. Chest, back and legs are the painter's
   three primaries (red, blue, yellow), mixed with the paint-inspired RYB color
   cube of Gossett & Chen (2004): red + blue = purple, red + yellow = orange,
   blue + yellow = green, all three = brown. Brightness is then kept in a band
   that reads well on the dark background. Arms (lavender) and shoulders (emerald)
   are then mixed in by their share of the sets, in the OKLab color space. */
const RYB_CUBE = {
  '000': [1, 1, 1], '100': [1, 0, 0], '010': [1, 0.84, 0], '001': [0.163, 0.373, 0.6],
  '110': [1, 0.5, 0], '101': [0.5, 0, 0.5], '011': [0, 0.66, 0.2], '111': [0.2, 0.094, 0]
};
function rybToHex(r, y, b) {
  const out = [0, 0, 0];
  for (const k in RYB_CUBE) {
    const w = (k[0] === '1' ? r : 1 - r) * (k[1] === '1' ? y : 1 - y) * (k[2] === '1' ? b : 1 - b);
    for (let i = 0; i < 3; i++) out[i] += w * RYB_CUBE[k][i];
  }
  return '#' + out.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
}
const FULL_BODY_COLOR = null; // kept for older callers; full-body days are simply the paint mix
function blendColor(counts) {
  const c = counts.chest || 0, bk = counts.back || 0, lg = counts.legs || 0;
  const a = counts.arms || 0, sh = counts.shoulders || 0;
  const t = c + bk + lg;
  const parts = [];
  if (t) {
    let r = c / t, y = lg / t, b = bk / t;
    const m = Math.max(r, y, b);
    r /= m; y /= m; b /= m; // each pigment at full strength, in proportion
    parts.push([rybToHex(r, y, b), t]);
  }
  if (a) parts.push([GROUPS.arms.color, a]);
  if (sh) parts.push([GROUPS.shoulders.color, sh]);
  if (!parts.length) return GROUPS.other.color;
  const total = parts.reduce((x, p) => x + p[1], 0);
  let L = 0, A = 0, B = 0;
  parts.forEach(([hex, w]) => { const k = hexToOklch(hex); L += k.L * w / total; A += k.C * Math.cos(k.H) * w / total; B += k.C * Math.sin(k.H) * w / total; });
  const C = Math.hypot(A, B);
  return oklchToHex(Math.min(0.78, Math.max(0.62, L)), Math.min(Math.max(C, 0.08), 0.19), Math.atan2(B, A));
}

/* ---------- reading notes-app text ---------- */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MONTH_PAT = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_HEAD = new RegExp('^\\s*' + MONTH_PAT + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b\\s*:?\\s*(.*)$', 'i');
/* 11/16, 11/16/25 or 11/16/2025 at the start of a line, then ":" or the end of the line or more text */
const NUM_DATE_HEAD = /^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\s*(?::\s*(.*)|$|\s+([A-Za-z(+].*))$/;
/* a line that is just a year ("2024", "2025:", "Year 2024") sets the year for the dates under it */
const YEAR_HEAD = /^\s*(?:year\s*)?(19\d\d|20\d\d)\s*:?\s*$/i;
const DATE_MIDLINE = new RegExp('(' + MONTH_PAT.slice(1, -1) + ')\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*:', 'gi');

/* One "SET n;" line -> weight, reps, RIR. Reads how people actually write:
   "140 for 8 reps RIR 0-1", "60 for 10 RIR 1" (no "reps"), "50s for 6 1/2 reps",
   "110 + extra for 10", "65 extra for 10", "175/145 + extra drop set for 8",
   "50 till failure", "35 for 12 Warmup", "1-2 RIR", "RIR .5", "RIR 1/2",
   and slips like "for for", "gor 8", "fir 5", "10 eps". */
function parseSetBody(body) {
  const s = { weight: null, perDB: false, reps: null, repsText: '', rir: '', note: '', comment: '', raw: String(body).trim(), flag: '' };
  let b = ' ' + String(body).replace(/[‐-―−]/g, '-').replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2') + ' ';
  b = b.replace(/\b(fir|foe|gor|fro|fpr|fot|dor)\b/gi, 'for').replace(/\bfor\s+for\b/gi, 'for').replace(/\b(eps|rep|resp|repa)\b/gi, 'reps');
  const notes = [];
  const failure = /\b(till?|to|until)\s+failure\b|\bfailure\b|\bfinisher\b|\bamrap\b/i.test(b);
  if (/\bfinisher\b/i.test(b)) notes.push('finisher'); else if (failure) notes.push('till failure');
  const warm = /\bwarm\s?-?up\b/i.test(b);
  if (warm) notes.push('warmup');
  const both = b.match(/\(([^)]*)\)/);
  if (both) notes.push(both[1].trim().toLowerCase());
  b = b.replace(/\([^)]*\)/g, ' ');
  // weight, with an optional "/145" drop and "s" for dumbbells
  const w = b.match(/^\s*(\d*\.?\d+)\s*(s\b)?(?:\s*\/\s*(\d*\.?\d+)\s*(s\b)?)?/i);
  let rest = b;
  if (w) {
    s.weight = parseFloat(w[1]); s.perDB = !!(w[2] || w[4]);
    if (w[3]) notes.push('drop set to ' + w[3].replace(/^\./, '0.'));
    rest = b.slice(w.index + w[0].length);
  }
  // "100 x 8" / "100×8": the number after the x is the reps
  rest = rest.replace(/^\s*[x×*]\s*(?=[~><]?\s*\d)/i, ' for ');
  if (/drop\s?set/i.test(rest) && !notes.some(n => n.startsWith('drop'))) notes.push('drop set');
  // "+ extra", "+ 2 extra", "extra extra", "65 extra", a lone "+"
  if (/\bextra\b|^\s*\+/i.test(rest)) s.note = '+ extra';
  rest = rest.replace(/\+?\s*\d*\s*extra(\s+extra)*/gi, ' ').replace(/^\s*\+/, ' ').replace(/drop\s?set/gi, ' ');
  // reps: the number after "for", else a number followed by "reps"
  const NUM = '[~><]?\\s*-?\\d*\\.?\\d+(?:\\s+1\\/2|\\s*½)?(?:\\s*-\\s*\\d+)?';
  let r = rest.match(new RegExp('\\bfor\\s+(?:\\+\\s*)?(' + NUM + ')', 'i')) || rest.match(new RegExp('(' + NUM + ')\\s*reps?\\b', 'i'));
  let repsEnd = 0;
  if (r) {
    const t = r[1].replace(/\s+/g, ' ').trim();
    const half = /1\/2|½/.test(t);
    const n = Math.abs(parseFloat(t.replace(/[~><\s]/g, '').replace(/1\/2|½/, '')));
    if (!isNaN(n)) {
      s.reps = Math.floor(n);
      s.repsText = t.replace(/^-/, '').replace(/\s*1\/2|\s*½/, '½').replace(/\s+/g, '');
      if (half) s.repsText = s.repsText.replace(/½?$/, '½').replace(/½½/, '½');
      if (s.repsText === String(s.reps)) s.repsText = '';
    }
    repsEnd = r.index + r[0].length;
  }
  // RIR: after the word "RIR", before it ("1-2 RIR"), or a bare range after the reps
  const RIRNUM = '~?\\s*-?(?:\\d*\\.\\d+|\\d+(?:\\s*\\/\\s*\\d+)?)(?:\\s*-\\s*-?\\d*\\.?\\d+)?';
  let m = rest.match(new RegExp('\\brir\\b\\s*[:=]?\\s*(' + RIRNUM + ')', 'i')) || rest.match(new RegExp('(' + RIRNUM + ')\\s*rir\\b', 'i'));
  if (!m && r) {
    const after = rest.slice(repsEnd).replace(/\breps?\b/i, ' ');
    m = after.match(new RegExp('^\\s*(' + RIRNUM + ')\\s*$'));
  }
  if (m) {
    let v = m[1].replace(/\s+/g, '');
    v = v.replace(/^(~?-?)(\d+)\/(\d+)$/, (x, pre, a, c) => pre + fmtNum(+a / +c)).replace(/(^|[~-])\.(\d)/g, '$10.$2');
    s.rir = v;
  }
  // "till failure" means 0 or -1 reps in reserve, written the way the notes write it
  if (failure && !s.rir) s.rir = '-1-0';
  s.comment = notes.join(', ');
  const missing = [];
  if (s.weight == null) missing.push('weight');
  if (s.reps == null && !failure) missing.push('reps');
  if (missing.length) s.flag = 'Missing ' + missing.join(' and ');
  else if (s.weight > 1500 || s.reps > 150) s.flag = 'Check this number';
  return s;
}

/* Quick entry while logging: one exercise per line with its sets after it
   ("Bench 165x8, 175x6 RIR 0", "Pec Deck: 130 for 12; 145 for 8"), bare set lines
   ("165 x 8") under the last exercise, or the full notes format. Turned into notes
   format so the same reader handles everything. */
function quickToNotes(text) {
  const out = ['Jan 1:'];
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.trim();
    if (!line) return;
    if (/^set\b/i.test(line) || /^\d{1,3}\s*[.)]\s*[A-Za-z]/.test(line) || DATE_HEAD.test(line) || NUM_DATE_HEAD.test(line)) { out.push(line); return; }
    const m = line.match(/^([A-Za-z][^\d]*?)\s*[:\-–]?\s+(\d.*)$/);
    if (m) { out.push('1. ' + m[1].trim()); m[2].split(/\s*[,;|]\s*/).filter(Boolean).forEach(x => out.push('SET; ' + x)); return; }
    if (/^[~><]?\d/.test(line)) { line.split(/\s*[,;|]\s*/).filter(Boolean).forEach(x => out.push('SET; ' + x)); return; }
    out.push('1. ' + line);
  });
  return out.join('\n');
}

const CARDIO = /^(treadmill|incline walk|walk(ing)?|run(ning)?|jog(ging)?|bike|cycl(e|ing)|spin|elliptical|stair\s?master|stairs|stepper|rowing machine|rower|erg|swim(ming)?|jump rope|cardio|sauna|stretch(ing)?)\b/i;

/* Returns { workouts, problems } — problems are lines it couldn't read. */
function parseNotes(text, year, gyms) {
  gyms = gyms && gyms.length ? gyms : ['Regular'];
  const others = gyms.slice(1).sort((a, b) => b.length - a.length);
  // a gym named after the date ("Nov 16: College", "@ Gold's", "at the Y", "LA Fitness") files the
  // workout there; anything else ("+ back", "LIGHT", "(Solo)") is just a note and stays at the main gym
  const NOT_GYM = /^(?:the|my|chest|back|legs?|upper|lower|arms?|shoulders?|push|pull|full body|light|heavy|solo|deload|day|and|with|\W)+$/i;
  const tidyGym = raw => {
    let g = String(raw || '').split(/\s+(?:and|with|for)\s+|[+(),;:/]|\s-\s/i)[0].replace(/^the\s+/i, '').replace(/[.\s'’-]+$/, '').trim().slice(0, 24);
    if (/^y$/i.test(g)) g = 'YMCA';
    if (!g || g.length < 2 || NOT_GYM.test(g) || /^(?:my |the )?gym$/i.test(g)) return '';
    if (g === g.toLowerCase()) g = g.replace(/\b[a-z]/g, c => c.toUpperCase());
    return gyms.find(x => x.toLowerCase() === g.toLowerCase()) || g;
  };
  const gymFromNote = note => {
    const n = note.toLowerCase();
    const known = others.find(g => n.includes(g.toLowerCase()));
    if (known) return known;
    if (gyms[0] && n.includes(gyms[0].toLowerCase()) && gyms[0] !== 'Regular') return gyms[0];
    if (/\bcollege\b/i.test(note)) return 'College';
    const hint = note.match(/(?:@\s*|\bat\s+)([A-Za-z0-9'’&. -]{2,40})/i) ||
      note.match(/((?:[A-Za-z0-9'’&.]+\s+){0,3}(?:gym|fitness|ymca|rec center|athletic club|health club))\b/i) ||
      note.match(/\b(ymca|the y)\b/i);
    const g = hint ? tidyGym(hint[1]) : '';
    return g || gyms[0];
  };
  const workouts = [], problems = [];
  const lines = String(text).replace(/\r/g, '').replace(DATE_MIDLINE, '\n$&').split('\n');
  const today = todayISO();
  let w = null, ex = null, cardio = null, headYear = null;
  lines.forEach(raw => {
    const line = raw.trim();
    if (!line) return;
    const yh = line.match(YEAR_HEAD);
    if (yh) { headYear = +yh[1]; return; }
    let d = line.match(DATE_HEAD), mon, day, rest, yrNum = null;
    if (d && !/^set\b/i.test(line)) {
      mon = MONTHS[d[1].slice(0, 3).toLowerCase()]; day = parseInt(d[2], 10); rest = d[3];
      // a year written after the date ("Dec 24, 2025:") wins
      const yr = rest.match(/^\s*,?\s*((?:19|20)\d\d)\b/);
      if (yr) { yrNum = +yr[1]; rest = rest.replace(/^\s*,?\s*(?:19|20)\d\d\b/, ''); }
    } else if ((d = line.match(NUM_DATE_HEAD)) && +d[1] >= 1 && +d[1] <= 12 && +d[2] >= 1 && +d[2] <= 31) {
      mon = +d[1] - 1; day = +d[2]; rest = d[4] || d[5] || '';
      if (d[3]) yrNum = d[3].length === 2 ? 2000 + +d[3] : +d[3];
    } else d = null;
    if (d) {
      const note = rest.trim().replace(/^[:\-\s]+/, '');
      const realDay = y => day >= 1 && day <= new Date(y, mon + 1, 0).getDate();
      if (!realDay(yrNum || headYear || year)) { problems.push({ line: line, why: 'Not a real date' }); w = null; ex = null; return; }
      const iso = y => y + '-' + String(mon + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      // otherwise use the year heading above it, or the year picked; with neither, notes run
      // up to today, so a date that would be in the future is from last year
      let date = iso(yrNum || headYear || year);
      if (!yrNum && !headYear && date > today && year === +today.slice(0, 4)) date = iso(year - 1);
      w = { id: uid(), date: date, gym: gymFromNote(note), type: null, note: note, cardio: '', exercises: [] };
      workouts.push(w); ex = null; cardio = null; return;
    }
    const s = line.match(/^set\s*(\d+)?\s*[;,:.]?\s*(.*)$/i);
    if (s && ex) { ex.sets.push(parseSetBody(s[2])); return; }
    if (!w) { problems.push({ line: line, why: 'No date above it' }); return; }
    // "Incline: 4" / "Speed: 4" after a cardio line
    const kv = line.match(/^([A-Za-z][A-Za-z ]{0,18}):\s*([\d.]+\s*\w*)$/);
    if (kv && cardio !== null) { w.cardio += ', ' + kv[1].trim().toLowerCase() + ' ' + kv[2].trim(); return; }
    if (kv) { problems.push({ line: line, why: 'Not an exercise or a set' }); return; }
    // an exercise: "1. Name", "1.Name", "8 Name", "4. . Name", or a bare name
    const e = line.match(/^(?:(\d{1,3})\s*[.)]?[\s.]*)?([A-Za-z].*)$/);
    if (e && (e[1] || !/\d/.test(e[2]) || /[a-z]{3,}/i.test(e[2]))) {
      const pieces = e[2].split(/\s+-\s+|\s*:\s*/);
      const name = cleanName(pieces[0]);
      const extra = pieces.slice(1).join(' ').replace(/\.$/, '').trim();
      if (CARDIO.test(name)) {
        cardio = name + (extra ? ' ' + extra : '');
        w.cardio = (w.cardio ? w.cardio + '; ' : '') + cardio;
        ex = null; return;
      }
      cardio = null;
      ex = { name: tidyName(name), warmup: extra, sets: [] };
      w.exercises.push(ex); return;
    }
    problems.push({ line: line, why: ex ? "Didn't look like a set" : 'No exercise above it' });
  });
  return { workouts, problems };
}

/* ---------- history lookups ---------- */
/* Most recent time this exercise was done at this gym, before the given date. */
/* a day you noted as light ("LIGHT", "deload", "easy") isn't your real strength,
   so targets and stuck flags look past it */
const isLight = w => /\b(light|deload|easy)\b/i.test(w.note || '');
function lastPerformance(data, name, gym, beforeDate, excludeId) {
  const cf = canonMap(data);
  const c = canon(data, name);
  let light = null;
  for (const w of sortedWorkouts(data)) {
    if (w.id === excludeId || w.gym !== gym || w.date > beforeDate) continue;
    const ex = w.exercises.find(x => cf(x.name) === c && realSets(x).length);
    if (!ex) continue;
    if (!isLight(w)) return { workout: w, ex: ex };
    if (!light) light = { workout: w, ex: ex };
  }
  return light;
}
/* The most recent workout of a day type, preferring this gym. */
/* your most recent workout of a day type, on or before a date (so logging an old day
   doesn't load a later one). Prefers that gym; sameGym only returns one from that gym. */
function lastOfType(data, type, gym, onOrBefore, sameGym) {
  const list = sortedWorkouts(data).filter(w => (!onOrBefore || w.date <= onOrBefore) && dayInfo(data, w).primary === type);
  return list.find(w => w.gym === gym) || (sameGym ? null : list[0]) || null;
}

function setText(s) {
  if (!s) return '';
  const w = s.weight == null ? '?' : fmtNum(s.weight) + (s.perDB ? 's' : '');
  const r = s.reps == null ? '?' : (s.repsText || String(s.reps));
  const extra = [s.note, s.comment].filter(Boolean).join(', ');
  return w + ' × ' + r + (s.rir ? ' · RIR ' + s.rir : '') + (extra ? ' (' + extra + ')' : '');
}

/* Compare a set being typed with the same set number last time. */
/* Hidden progress: the same weight and reps with more reps in reserve means the set got easier,
   so you got stronger even though the numbers didn't move. Needs RIR on both sets, and at least
   1 more rep left (ranges like "0-1" count as their middle). */
const EASIER_RIR = 1;
function rirGain(rir, last) {
  const a = rirValue(rir), b = last ? rirValue(last.rir) : null;
  return a == null || b == null ? 0 : a - b;
}
function compareSet(weight, reps, last, rir) {
  if (!last || last.weight == null) return null;
  const w = parseFloat(weight), r = parseInt(reps, 10);
  if (isNaN(w)) return null;
  const parts = [];
  let score = 0;
  const dw = w - last.weight;
  if (dw !== 0) { parts.push((dw > 0 ? '+' : '−') + fmtNum(Math.abs(dw)) + ' lb'); score += Math.sign(dw) * 2; }
  let dr = 0;
  if (!isNaN(r) && last.reps != null) {
    dr = r - last.reps;
    if (dr !== 0) { parts.push((dr > 0 ? '+' : '−') + Math.abs(dr) + ' reps'); score += Math.sign(dr); }
  }
  const gain = rirGain(rir, last);
  const easier = gain >= EASIER_RIR && dw >= 0 && dr >= 0;
  const g = fmtNum(Math.round(gain * 2) / 2);
  if (!parts.length) return easier ? { cls: 'up easier', easier: true, text: 'Easier: +' + g + ' RIR' } : { cls: 'same', text: 'Same as last' };
  return { cls: score > 0 ? 'up' : (score < 0 ? 'down' : 'same'), easier, text: parts.join(', ') + (easier ? ', easier' : '') };
}


/* ---------- progress numbers ---------- */
/* Estimated 1-rep max (Epley formula): weight × (1 + reps / 30). */
/* ---------- weekly volume per muscle (body diagram) ----------
   Research basis (see progress.html "How this works"):
   - count HARD sets per muscle per week (Schoenfeld 2017; Baz-Valle 2022)
   - a muscle that only assists counts as half a set (Pelland et al. 2024 preprint)
   - zones follow the groups in Schoenfeld et al. 2017: under 5 / 5-9 / 10+ weekly sets all
     grow muscle, more grows more; past ~20 the extra gain is small (Baz-Valle 2022; Pelland 2024) */
const MUSCLES = {
  chest:      { name: 'Chest' },
  shoulders:  { name: 'Shoulders' },
  back:       { name: 'Back' },
  biceps:     { name: 'Biceps' },
  triceps:    { name: 'Triceps' },
  forearms:   { name: 'Forearms' },
  abs:        { name: 'Abs' },
  quads:      { name: 'Quads' },
  hamstrings: { name: 'Hamstrings' },
  glutes:     { name: 'Glutes' },
  calves:     { name: 'Calves' }
};
const MUSCLE_ORDER = ['chest', 'shoulders', 'back', 'biceps', 'triceps', 'forearms', 'abs', 'quads', 'hamstrings', 'glutes', 'calves'];
/* which calendar color group each muscle belongs to */
const MUSCLE_GROUP = {
  chest: 'chest', shoulders: 'shoulders', back: 'back', biceps: 'arms', triceps: 'arms', forearms: 'arms',
  abs: 'other', quads: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs'
};
/* weekly hard sets: under 5 low, 5-9 solid, 10-20 high (most growth), over 20 very high */
/* (ranges now come from your goal: see GOALS and muscleTargets) */

/* ---------- matching a typed name to the exercise database ----------
   Both sides are reduced to the same words ("DB" = dumbbell, "pull-ups" = pullup,
   plurals dropped, "cable"/"machine" ignored), then the database name with the
   most words that all appear in the typed name wins:
   "Single Arm Reverse Flies" -> Reverse Fly, "Incline DB Bench" -> Incline Bench. */
const DB_FILLER = new Set(['cable', 'machine', 'the', 'a', 'with', 'on', 'of', 'and', 'weighted', 'warmup', 'set']);
function exWords(name) {
  let n = ' ' + String(name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ') + ' ';
  n = n.replace(/\b(pull|chin|push|sit|press)\s?ups?\b/g, '$1up')
    .replace(/\bpull\s?downs?\b/g, 'pulldown').replace(/\bpush\s?downs?\b/g, 'pushdown')
    .replace(/\bskull\s?crushers?\b/g, 'skullcrusher').replace(/\bt\s?bar\b/g, 'tbar')
    .replace(/\bez\s?bar\b/g, 'ez').replace(/\bkick\s?backs?\b/g, 'kickback').replace(/\blat pull\b(?!\s?down)/g, 'lat pulldown')
    .replace(/\bhip thrusters?\b/g, 'hip thrust').replace(/\b(db|dbs|dumbells?|dumbbells?)\b/g, 'dumbbell')
    .replace(/\b(bb)\b/g, 'barbell').replace(/\b(kb)\b/g, 'kettlebell')
    .replace(/\b(one|1)\s?arm(ed)?\b/g, 'single arm').replace(/\b(one|1)\s?leg(ged)?\b/g, 'single leg')
    .replace(/\b(flies|flyes|flys)\b/g, 'fly').replace(/\bcalves\b/g, 'calf').replace(/\bext\b/g, 'extension')
    .replace(/\btris\b/g, 'tricep').replace(/\bbis\b/g, 'bicep').replace(/\bdelts?\b/g, 'delt');
  return n.split(/\s+/).filter(w => w && !DB_FILLER.has(w)).map(w => {
    if (/(ch|sh|x)es$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  });
}
function groupOfMap(m, fallback) {
  const top = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
  return top ? MUSCLE_GROUP[top[0]] : (fallback || 'other');
}
let DB_INDEX = null;
function dbIndex() {
  if (DB_INDEX) return DB_INDEX;
  const db = (typeof EXERCISE_DB !== 'undefined') ? EXERCISE_DB
    : (typeof require !== 'undefined' ? require('./exercises.js').EXERCISE_DB : []);
  DB_INDEX = [];
  db.forEach((e, fam) => {
    const group = e.group || groupOfMap(e.muscles);
    e.names.forEach(n => DB_INDEX.push({ words: [...new Set(exWords(n))], name: n, muscles: e.muscles, group, fam }));
  });
  return DB_INDEX;
}
/* ---------- reading shorthand and typos ----------
   Gym shorthand is expanded first ("inc db bp" -> incline dumbbell bench press),
   then any word the list doesn't know is fixed: a typo one or two letters off
   ("tricpe", "militry", "barbelk"), a word cut short ("incl", "conc"), or two
   words run together ("wristcurls", "facepull"). */
const ABBREV = {
  inc: 'incline', incl: 'incline', dec: 'decline', decl: 'decline',
  bp: 'bench press', ohp: 'overhead press', cgbp: 'close grip bench press', cgb: 'close grip bench',
  cg: 'close grip', wg: 'wide grip', ng: 'neutral grip', rg: 'reverse grip',
  sa: 'single arm', sl: 'single leg', ua: 'single arm',
  dumbell: 'dumbbell', dumbel: 'dumbbell', bb: 'barbell', barbel: 'barbell', kb: 'kettlebell', sm: 'smith',
  ext: 'extension', exts: 'extension', xt: 'extension', extn: 'extension',
  tri: 'tricep', tris: 'tricep', trice: 'tricep', bi: 'bicep', bis: 'bicep', bicept: 'bicep',
  sq: 'squat', sqt: 'squat', sqs: 'squat', dl: 'deadlift', dls: 'deadlift', deads: 'deadlift',
  pd: 'pulldown', pds: 'pulldown', pu: 'pullup', pus: 'pullup', cu: 'chinup',
  hs: 'hack squat', lp: 'leg press', le: 'leg extension', lc: 'leg curl', lr: 'lateral raise', lrs: 'lateral raise',
  fr: 'front raise', rd: 'rear delt', rdf: 'rear delt fly', rf: 'reverse fly', fp: 'face pull', fps: 'face pull',
  bss: 'bulgarian split squat', ht: 'hip thrust', gb: 'glute bridge', cr: 'calf raise', scr: 'seated calf raise',
  ohe: 'overhead extension', oh: 'overhead', shld: 'shoulder', sh: 'shoulder', mil: 'military', milt: 'military',
  skulls: 'skullcrusher', skull: 'skullcrusher', hammers: 'hammer curl', preachers: 'preacher curl',
  pecdec: 'pec deck', pecdeck: 'pec deck', ham: 'hamstring', hams: 'hamstring', quad: 'quad', chst: 'chest',
  lats: 'lat', delts: 'delt', glutes: 'glute', abs: 'ab', pullups: 'pullup', chinups: 'chinup', pushups: 'pushup',
  dek: 'deck', deck: 'deck', calve: 'calf', calfs: 'calf', calves: 'calf', goblets: 'goblet squat',
  rope: 'rope', mach: '', bw: '', w: '', x: '', ss: ''
};
let VOCAB = null;
function vocab() {
  if (VOCAB) return VOCAB;
  VOCAB = new Map(); // word -> how many database names use it
  dbIndex().forEach(e => e.words.forEach(w => VOCAB.set(w, (VOCAB.get(w) || 0) + 1)));
  return VOCAB;
}
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
function fixWord(w) {
  const V = vocab();
  if (V.has(w) || /^\d+$/.test(w)) return [w];
  // cut short: "incl" -> incline, "conc" -> concentration (shortest, then most used)
  if (w.length >= 3) {
    const pre = [...V.keys()].filter(v => v.length > w.length && v.startsWith(w))
      .sort((p, q) => p.length - q.length || V.get(q) - V.get(p));
    if (pre.length) return [pre[0]];
  }
  // typo: one letter off for short words, two for long ones
  if (w.length >= 4) {
    const max = w.length >= 7 ? 2 : 1;
    let best = null, bestD = max + 1;
    V.forEach((n, v) => {
      if (v.length < 3) return;
      const dd = editDistance(w, v, max);
      if (dd < bestD || (dd === bestD && best && n > V.get(best))) { best = v; bestD = dd; }
    });
    if (best) return [best];
  }
  // two words run together: "wristcurl" -> wrist curl
  for (let i = 3; i <= w.length - 3; i++) {
    const p1 = w.slice(0, i), p2 = w.slice(i);
    const f1 = V.has(p1) ? p1 : null, f2 = V.has(p2) ? p2 : (V.has(p2.replace(/s$/, '')) ? p2.replace(/s$/, '') : null);
    if (f1 && f2) return [f1, f2];
  }
  return [w];
}
/* The name the site shows for an exercise. What someone types is never the
   final spelling: if the name matches an exercise in the built-in list, the
   list's standard name is used ("incline db press" -> "Incline Dumbbell Press",
   "Barbelk WristCurls" -> "Barbell Wrist Curl"). If they wrote extra detail the
   standard name doesn't have ("Single Arm Reverse Flies"), their words are kept
   but spelled out and corrected: shorthand expanded, typos fixed, singular,
   title case. A name the site doesn't recognize at all keeps its words, in title case. */
const TIDY_CACHE = {};
const KEEP_CAPS = new Set(['rdl', 'sldl', 'jm', 'ez', 'ghr', 'ohp']);
function titleWord(w) { return KEEP_CAPS.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1); }
function tidyName(name) {
  const raw = cleanName(String(name || ''));
  if (raw in TIDY_CACHE) return TIDY_CACHE[raw];
  let out = raw;
  try {
    const hit = lookupExercise(raw);
    const typed = String(raw).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\bpec\s?(dec|dek)k?\b/g, 'pec deck').split(/\s+/).filter(Boolean);
    // "smith machine" is the Smith; otherwise cable/machine go first: "Machine Single Arm Reverse Fly"
    const smith = typed.includes('smith');
    const equip = typed.filter(t => t === 'cable' || (t === 'machine' && !smith));
    if (hit && !hit.guessed) {
      const want = new Set(readName(raw));
      const have = new Set(exWords(hit.name));
      if ([...want].every(w => have.has(w))) {
        // the standard name says everything they wrote; put back cable/machine if the list dropped it
        let name = hit.name;
        // never add detail they didn't write ("Sissy Squat" is not "Sissy Squat Machine"):
        // if the list has a name with exactly their words, use that one
        const same = dbIndex().filter(e => e.fam === hit.fam && e.words.length === want.size && e.words.every(w => want.has(w)))
          .sort((x, y) => x.name.split(' ').length - y.name.split(' ').length)[0];
        if (same && same.name.split(' ').length < name.split(' ').length) name = same.name;
        if (equip.includes('machine') && !equip.includes('cable')) name = name.replace(/^Cable /, '');
        const missing = equip.filter(e => !name.toLowerCase().includes(e)).map(titleWord);
        out = (missing.length ? missing.join(' ') + ' ' : '') + name;
        return (TIDY_CACHE[raw] = finishName(out));
      }
    }
    if (hit) {
      // recognized, with extra detail: their words, expanded and corrected
      // join split words first ("skull crushers" -> skullcrusher), then expand shorthand
      const expanded = exWords(typed.filter(t => !FILLER.has(t)).join(' ')).map(t => (ABBREV[t] !== undefined ? ABBREV[t] : t)).join(' ');
      const words = [...new Set(equip)];
      exWords(expanded).forEach(w => fixWord(w).forEach(f => words.push(f)));
      if (words.length) out = finishName(words.map(titleWord).join(' '));
    } else if (raw === raw.toLowerCase()) {
      out = typed.map(titleWord).join(' ');
    }
  } catch (e) { out = raw; }
  return (TIDY_CACHE[raw] = out);
}
/* the common name for a few words people shorten */
function finishName(n) {
  return n.replace(/\bTbar\b/g, 'T-Bar').replace(/\bLat Raise\b/g, 'Lateral Raise').replace(/\bSkullcrusher\b/g, 'Skull Crusher').replace(/\bPull Up\b/g, 'Pull-Up').replace(/\s+/g, ' ').trim();
}
/* bring names saved before spelling fixes in line */
function tidyData(data) {
  let changed = false;
  const t = n => { const x = tidyName(n); if (x !== n) changed = true; return x; };
  Object.keys(data.aliases).forEach(k => { data.aliases[k] = t(data.aliases[k]); });
  ['muscles', 'targets'].forEach(key => {
    const obj = data[key] || {};
    Object.keys(obj).forEach(n => { const x = t(n); if (x !== n) { obj[x] = obj[n]; delete obj[n]; } });
  });
  (data.autoMerged || []).forEach(m => { m.from = t(m.from); m.to = t(m.to); });
  (data.keepApart || []).forEach(p => { p[0] = t(p[0]); p[1] = t(p[1]); });
  data.workouts.forEach(w => w.exercises.forEach(ex => {
    ex.name = t(ex.name);
    // sets imported as "till failure" before it meant 0 to -1 RIR
    ex.sets.forEach(x => { if (/till failure|finisher/.test(x.comment || '') && x.rir === '0') { x.rir = '-1-0'; changed = true; } });
  }));
  return changed;
}

/* the words of a typed name after shorthand and typo fixes */
function readName(name) {
  const typed = String(name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\bpec\s?(dec|dek)k?\b/g, 'pec deck').split(/\s+/).filter(Boolean);
  // join split words first ("skull crushers" -> skullcrusher) unless that loses a word, then expand shorthand
  const joined = exWords(typed.join(' '));
  const expanded = (joined.length ? joined : typed).map(t => (ABBREV[t] !== undefined ? ABBREV[t] : t)).join(' ');
  const out = [];
  exWords(expanded).forEach(w => fixWord(w).forEach(f => out.push(f)));
  return out;
}

/* words that say what the movement is count most when predicting */
const MOVE_WORDS = new Set(['press', 'curl', 'row', 'raise', 'fly', 'pulldown', 'pushdown', 'extension', 'squat', 'deadlift', 'lunge', 'dip', 'pullup', 'chinup', 'pushup', 'shrug', 'crunch', 'plank', 'thrust', 'bridge', 'kickback', 'skullcrusher', 'pullover', 'rollout', 'carry', 'swing', 'abduction', 'adduction', 'abductor', 'adductor', 'crossover', 'deck', 'dec', 'clean', 'snatch', 'rdl', 'situp', 'twist', 'hang']);
const BODY_WORDS = new Set(['chest', 'pec', 'bench', 'shoulder', 'delt', 'lat', 'lateral', 'tricep', 'bicep', 'wrist', 'forearm', 'leg', 'calf', 'glute', 'hamstring', 'quad', 'hip', 'ab', 'trap', 'back', 'face', 'rear', 'front', 'hack', 'preacher', 'hammer', 'overhead', 'military', 'incline', 'decline', 'flat']);
const NAMED_WORDS = new Set(['goblet', 'landmine', 'kroc', 'arnold', 'tbar', 'pendlay', 'yates', 'zercher', 'nordic', 'sissy', 'bulgarian', 'romanian', 'spider', 'concentration', 'bayesian', 'seal', 'meadows', 'farmer', 'svend', 'pallof', 'woodchop', 'woodchopper', 'copenhagen', 'tibialis', 'hyperextension', 'pendulum', 'jm', 'tate', 'zottman', 'katana', 'prowler', 'sled', 'thruster']);
const wordWeight = w => (MOVE_WORDS.has(w) || NAMED_WORDS.has(w)) ? 3 : BODY_WORDS.has(w) ? 2 : 1;

const LOOKUP_CACHE = {};
/* -> { name, muscles, group, guessed } or null.
   1) every word of a database name is in the typed name: a match
   2) otherwise the closest database name by shared words: a prediction (guessed: true) */
function lookupExercise(name) {
  const key = String(name).toLowerCase();
  if (key in LOOKUP_CACHE) return LOOKUP_CACHE[key];
  const words = readName(name);
  const have = new Set(words);
  let best = null;
  dbIndex().forEach(e => {
    if (!e.words.length || !e.words.every(w => have.has(w))) return;
    // most words wins; on a tie, the entry naming a defining word ("hammer", "incline") wins
    const sc = e.words.length + 0.5 * e.words.filter(w => DEFINING_WORDS.has(w)).length;
    if (!best || sc > best.sc) best = Object.assign({}, e, { sc });
  });
  if (best) return (LOOKUP_CACHE[key] = { name: best.name, muscles: best.muscles, group: best.group, fam: best.fam, guessed: false });
  // prediction: score shared words, penalize words the typed name doesn't have
  let top = null, topScore = 0;
  dbIndex().forEach(e => {
    let score = 0, key_ = false;
    e.words.forEach(w => {
      if (have.has(w)) { score += wordWeight(w); if (wordWeight(w) > 1) key_ = true; } else score -= 0.75;
    });
    if (!key_) return;
    if (score > topScore || (score === topScore && top && e.words.length < top.words.length)) { top = e; topScore = score; }
  });
  return (LOOKUP_CACHE[key] = top && topScore >= 2
    ? { name: top.name, muscles: top.muscles, group: top.group, guessed: true }
    : null);
}

/* keyword fallback for names the database doesn't know (and typos) */
const MUSCLE_RULES = [
  [/calf|calves/, { calves: 1 }],
  [/leg curl|hamstring|nordic/, { hamstrings: 1 }],
  [/rdl|romanian|stiff.?leg/, { hamstrings: 1, glutes: 0.5 }],
  [/leg ext|quad/, { quads: 1 }],
  [/hip thrust|glute|abduct/, { glutes: 1 }],
  [/squat|hack|leg press|lunge|step.?up/, { quads: 1, glutes: 0.5 }],
  [/deadlift/, { glutes: 1, hamstrings: 0.5, quads: 0.5, back: 0.5 }],
  [/wrist|forearm|farmer|gripper/, { forearms: 1 }],
  [/reverse curl|hammer/, { biceps: 1, forearms: 0.5 }],
  [/tri(cep)?|pushdown|push-down|skull|kickback/, { triceps: 1 }],
  [/curl|preacher|bicep/, { biceps: 1 }],
  [/lat(eral)? raise|lateral|front raise|upright row/, { shoulders: 1 }],
  [/reverse fl|rear delt|face pull/, { shoulders: 1, back: 0.5 }],
  [/overhead|shoulder|ohp|military|arnold/, { shoulders: 1, triceps: 0.5 }],
  [/pulldown|pull-down|pull ?up|chin ?up/, { back: 1, biceps: 0.5 }],
  [/row/, { back: 1, biceps: 0.5, shoulders: 0.5 }],
  [/pullover|\blats?\b|back ext|shrug|\btraps?\b/, { back: 1 }],
  [/crunch|sit ?up|plank|ab\b|abs\b|core|oblique|leg raise|knee raise/, { abs: 1 }],
  [/fly|flies|pec|crossover/, { chest: 1 }],
  [/dip/, { chest: 1, triceps: 0.5, shoulders: 0.5 }],
  [/bench|chest|incline|decline|press|push ?up/, { chest: 1, triceps: 0.5, shoulders: 0.5 }]
];
const GROUP_FALLBACK = {
  chest: { chest: 1 }, back: { back: 1 }, shoulders: { shoulders: 1 },
  arms: { biceps: 0.5, triceps: 0.5 }, legs: { quads: 0.5, hamstrings: 0.5 }, other: {}
};
/* -> { muscles, source: 'you' | 'database' | 'keywords' | 'group' | 'none', match } */
function muscleInfo(data, name) {
  const c = canon(data, name);
  const t = data.targets && data.targets[c];
  if (t) return { muscles: { [t]: 1 }, source: 'you' };
  // an older calendar-group choice from the Exercises page that disagrees with the guess
  if (data.muscles[c] && data.muscles[c] !== guessMuscle(c)) return { muscles: GROUP_FALLBACK[data.muscles[c]] || {}, source: 'group' };
  const hit = lookupExercise(c);
  if (hit) return { muscles: hit.muscles, source: hit.guessed ? 'predicted' : 'database', match: hit.name };
  const n = readName(c).join(' ') + ' ' + c.toLowerCase();
  for (const [re, m] of MUSCLE_RULES) if (re.test(n)) return { muscles: m, source: 'keywords' };
  return { muscles: {}, source: 'none' };
}
function musclesOf(data, name) { return muscleInfo(data, name).muscles; }

/* a "hard" set: logged RIR of 4 or less, or (no RIR written) at least 80% of
   that exercise's top weight that day - lighter un-rated sets read as warm-ups */
function rirValue(rir) {
  const m = String(rir || '').match(/(-?\d*\.?\d+)(?:\s*(?:-|–|to)\s*(-?\d*\.?\d+))?/);
  if (!m) return null;
  return m[2] == null ? Number(m[1]) : (Number(m[1]) + Number(m[2])) / 2;
}
function hardSets(ex) {
  const sets = realSets(ex);
  const top = Math.max(0, ...sets.map(s => s.weight || 0));
  return sets.filter(s => {
    if (/warmup/.test(s.comment || '')) return false;
    const r = rirValue(s.rir);
    if (r != null) return r <= 4;
    if (s.weight == null || !top) return true;
    return s.weight >= 0.8 * top;
  });
}

/* Monday of the week a date falls in, as YYYY-MM-DD */
function weekStart(iso) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/* hard sets per muscle for workouts from `from` to `to` (inclusive), plus
   which exercises they came from */
function muscleVolume(data, from, to) {
  const cf = canonMap(data);
  const vol = {}, src = {};
  MUSCLE_ORDER.forEach(m => { vol[m] = 0; src[m] = {}; });
  data.workouts.filter(w => w.date >= from && w.date <= to).forEach(w => {
    w.exercises.forEach(ex => {
      const n = hardSets(ex).length;
      if (!n) return;
      const name = cf(ex.name);
      Object.entries(musclesOf(data, name)).forEach(([m, k]) => {
        vol[m] += n * k;
        src[m][name] = (src[m][name] || 0) + n * k;
      });
    });
  });
  return { vol, src };
}
function volumeZone(sets, t) {
  t = t || GOALS.build;
  if (sets <= 0) return t.why === 'off' ? 'skip' : 'none';
  if (sets < t.solid) return 'under';
  if (sets < t.high) return 'solid';
  if (sets <= t.over) return 'good';
  return 'over';
}

function e1rm(s) { return s.weight * (1 + s.reps / 30); }
function fullSets(ex) { return ex.sets.filter(s => s.weight != null && s.reps != null && s.reps > 0); }
/* Every session of one exercise at one gym, oldest first. */
/* canon() for every exercise in every workout adds up with years of history, so each
   name's result is remembered until the merges (aliases) change */
const CANON_MEMO = new WeakMap();
/* short alias: cf(name) */
function CM(data) { return canonMap(data); }
function canonMap(data) {
  const sig = JSON.stringify(data.aliases);
  let m = CANON_MEMO.get(data);
  if (!m || m.sig !== sig) { m = { sig, map: new Map() }; CANON_MEMO.set(data, m); }
  return name => { let c = m.map.get(name); if (c === undefined) { c = canon(data, name); m.map.set(name, c); } return c; };
}
function sessionsFor(data, name, gym) {
  const c = canon(data, name);
  const canonFast = canonMap(data);
  const out = [];
  data.workouts.forEach(w => {
    if (w.gym !== gym) return;
    const sets = [];
    w.exercises.forEach(ex => { if (canonFast(ex.name) === c) sets.push(...fullSets(ex)); });
    if (!sets.length) return;
    let best = sets[0];
    sets.forEach(s => { if (e1rm(s) > e1rm(best)) best = s; });
    out.push({
      date: w.date, gym: w.gym, sets, best, light: isLight(w),
      heaviest: Math.max(...sets.map(s => s.weight)),
      e1rm: Math.round(Math.max(...sets.map(e1rm))),
      volume: Math.round(sets.reduce((n, s) => n + s.weight * s.reps, 0))
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* Node test hook */
/* ---------- what to aim for today ----------
   Targets come from last time at this gym, set by set:
   - 3+ reps left in the tank (RIR 3+): add one weight step, same reps.
   - 0-2.5 reps left: same weight, one more rep (at 15+ reps, add weight and drop 2 reps).
   - past failure (negative RIR, e.g. partials or a spot): match it.
   - no RIR written: a warm-up or unrated set, so it stays the same.
   Fatigue from exercise order: if this lift comes 6+ sets later in the workout than
   last time, the target is to match last time (12+ sets later: one rep fewer is fine).
   After a 6+ week break: about 10% lighter. After 3 sessions with no progress
   (a plateau), one extra set is added. */
const BREAK_DAYS = 42;
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const STALL_SESSIONS = 3;
function weightStep(w, perDB) {
  if (perDB) return w < 25 ? 2.5 : 5;
  if (w < 30) return 2.5;
  return w >= 200 ? 10 : 5;
}
const roundTo = (v, step) => Math.round(v / step) * step;
/* sets in session b that felt easier than the same set in session a (same or more weight and reps, 1+ more RIR) */
function easierSets(a, b) {
  if (!a || !b) return 0;
  return b.sets.reduce((n, s, j) => { const c = compareSet(s.weight, s.reps, a.sets[j], s.rir); return n + (c && c.easier ? 1 : 0); }, 0);
}
/* What works for you: how this lift moved after short vs longer gaps between sessions
   (estimated max, session to session). Breaks of 6+ weeks are left out. Needs 4+ of each. */
const SHORT_GAP = 7;
function gapInsight(sess) {
  sess = sess.filter(x => !x.light);
  const short = [], long = [];
  for (let i = 1; i < sess.length; i++) {
    const gap = daysBetween(sess[i - 1].date, sess[i].date);
    if (gap >= BREAK_DAYS) continue;
    (gap <= SHORT_GAP ? short : long).push(sess[i].e1rm - sess[i - 1].e1rm);
  }
  if (short.length < 4 || long.length < 4) return null;
  const avg = a => a.reduce((n, x) => n + x, 0) / a.length;
  return { short: avg(short), long: avg(long), nShort: short.length, nLong: long.length };
}
function plateauInfo(data, name, gym, beforeDate) {
  let sess = sessionsFor(data, name, gym).filter(x => x.date < beforeDate && !x.light);
  for (let i = sess.length - 1; i > 0; i--) if (daysBetween(sess[i - 1].date, sess[i].date) >= BREAK_DAYS) { sess = sess.slice(i); break; }
  if (sess.length < STALL_SESSIONS + 1) return null;
  const recent = sess.slice(-STALL_SESSIONS);
  const before = Math.max(...sess.slice(0, -STALL_SESSIONS).map(x => x.e1rm));
  // sets getting easier at the same numbers is progress too, so that isn't a plateau
  const n = sess.length;
  if (recent.some((x, k) => easierSets(sess[n - STALL_SESSIONS + k - 1], x))) return null;
  return Math.max(...recent.map(x => x.e1rm)) <= before ? { sessions: STALL_SESSIONS, since: recent[0].date } : null;
}
function suggestFor(data, name, gym, date, excludeId, setsBeforeNow) {
  const last = lastPerformance(data, name, gym, date, excludeId);
  if (!last) return null;
  const sets = realSets(last.ex);
  const idx = last.workout.exercises.indexOf(last.ex);
  const setsBeforeThen = last.workout.exercises.slice(0, idx).reduce((n, e) => n + realSets(e).length, 0);
  const gap = daysBetween(last.workout.date, date);
  const shift = setsBeforeNow == null ? 0 : setsBeforeNow - setsBeforeThen;
  const stall = gap < BREAK_DAYS ? plateauInfo(data, name, gym, date) : null;
  const mode = gap >= BREAK_DAYS ? 'return' : shift >= 6 ? 'later' : stall ? 'stall' : 'progress';
  let up = 0, more = 0;
  const targets = sets.map(x => {
    const t = { weight: x.weight, reps: x.reps, perDB: !!x.perDB };
    if (x.weight == null || x.reps == null) return t;
    const step = weightStep(x.weight, x.perDB);
    const r = rirValue(x.rir);
    if (mode === 'return') t.weight = Math.max(step, roundTo(x.weight * 0.9, step));
    else if (mode === 'later') { if (shift >= 12 && r != null) t.reps = Math.max(1, x.reps - 1); }
    else if (r != null && r >= 3) { t.weight = x.weight + step; up++; }
    else if (r != null && r >= 0) {
      if (x.reps >= 15) { t.weight = x.weight + step; t.reps = x.reps - 2; up++; } else { t.reps = x.reps + 1; more++; }
    }
    return t;
  });
  if (mode === 'stall') {
    const top = targets.filter(t => t.weight != null).sort((a, b) => b.weight - a.weight)[0];
    if (top) targets.push(Object.assign({}, top));
  }
  let note;
  if (mode === 'return') note = 'First time in ' + Math.round(gap / 7) + ' weeks, so start about 10% lighter and build back up.';
  else if (mode === 'later') note = 'This comes ' + shift + ' sets later in the workout than last time, so you\'ll be more tired. Matching last time is a win' + (shift >= 12 ? '; one rep fewer is fine.' : '.');
  else if (mode === 'stall') note = 'Stuck for ' + stall.sessions + ' sessions, so one set was added. Extra volume can break a plateau.';
  else {
    const parts = [];
    if (up) parts.push('more weight on ' + up + (up > 1 ? ' sets' : ' set') + ' where you had 3+ reps left');
    if (more) parts.push('one more rep on ' + more + (more > 1 ? ' sets' : ' set') + ' at the same weight');
    const rated = sets.some(x => rirValue(x.rir) != null);
    note = parts.length ? 'Try ' + parts.join(', and ') + '.'
      : rated ? 'You went past failure last time, so matching it is the goal.'
      : 'No RIR logged last time, so aim to match it. Log RIR and it can tell you when to add weight or reps.';
    if (shift <= -6) note = 'Earlier in the workout than last time, so you\'re fresher. ' + note;
  }
  return { mode, note, targets, lastDate: last.workout.date, stall };
}

/* ---------- exercises worth adding today ----------
   Looks at hard sets per muscle over the past 7 days plus what's already planned,
   finds muscles this kind of day trains that are below the Low line for your plan, and suggests an
   exercise you've done before for each (or a standard one if you haven't). Lifts
   that have plateaued get a swap suggestion. */
const DAY_MUSCLES = {
  Chest: ['chest', 'shoulders', 'triceps'], Back: ['back', 'biceps', 'forearms'],
  Legs: ['quads', 'hamstrings', 'glutes', 'calves'], Upper: ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms']
};
function mainMuscle(data, name) {
  const m = Object.entries(musclesOf(data, name)).sort((a, b) => b[1] - a[1])[0];
  return m ? m[0] : null;
}
function suggestExercises(data, plan) {
  const cf = canonMap(data);
  const today = plan.date;
  const inPlan = new Set(plan.exercises.map(e => canon(data, e.name)));
  const { vol } = muscleVolume(data, addDays(today, -7), addDays(today, -1));
  const past = Object.assign({}, vol);   // past 7 days only, before today's plan is added
  plan.exercises.forEach(e => {
    const n = e.sets.length;
    Object.entries(musclesOf(data, e.name)).forEach(([m, k]) => { vol[m] += n * k; });
  });
  const muscles = DAY_MUSCLES[plan.type] || MUSCLE_ORDER.filter(m => m !== 'abs');
  const mine = allExerciseNames(data).map(n => ({ n, last: (sortedWorkouts(data).find(w => w.exercises.some(e => cf(e.name) === n)) || {}).date || '' }))
    .sort((a, b) => b.last.localeCompare(a.last));
  const out = [];
  const used = new Set(inPlan);
  // how alike two exercises are by the muscles they train, so a swap stays the same kind of
  // lift (a press for a press, a fly for a fly)
  const sim = (p, q) => {
    let s = 0;
    new Set(Object.keys(p).concat(Object.keys(q))).forEach(k => { const a = p[k] || 0, b = q[k] || 0; s += Math.min(a, b) - 0.5 * Math.abs(a - b); });
    return s;
  };
  const pick = (m, avoid) => {
    const like = avoid ? musclesOf(data, avoid) : null;
    const own = mine.filter(x => !used.has(x.n) && x.n !== avoid && musclesOf(data, x.n)[m] === 1 && !plateauInfo(data, x.n, plan.gym, today) &&
      (!like || sim(like, musclesOf(data, x.n)) >= 1));
    if (like) own.sort((a, b) => sim(like, musclesOf(data, b.n)) - sim(like, musclesOf(data, a.n)));
    if (own.length) return { name: own[0].n, known: true };
    const ones = e => Object.values(e.muscles).reduce((n, k) => n + k, 0); // most focused on this muscle first
    const db = (typeof EXERCISE_DB !== 'undefined' ? EXERCISE_DB : []).filter(e => e.muscles[m] === 1 && !used.has(e.names[0]) && e.names[0] !== avoid)
      .sort((a, b) => like ? sim(like, b.muscles) - sim(like, a.muscles) : ones(a) - ones(b))[0];
    return db ? { name: db.names[0], known: false } : null;
  };
  // swaps for plateaued lifts already in the plan
  plan.exercises.forEach((e, i) => {
    const name = cf(e.name);
    const st = plateauInfo(data, name, plan.gym, today);
    const m = mainMuscle(data, name);
    if (!st || !m) return;
    const alt = pick(m, name);
    if (!alt) return;
    used.add(alt.name);
    out.push({ kind: 'swap', index: i, from: name, name: alt.name, known: alt.known, why: name + ' hasn\'t improved in ' + st.sessions + ' sessions. A new exercise for the same muscle can restart progress.' });
  });
  const tg = muscleTargets(data);
  // exercise order: what you do first gets your best effort, so the lowest muscle this week
  // should come early. Only suggested when its exercise sits 2+ places later than the first
  // exercise you haven't started yet (started ones can't move back in time).
  const started = e => e.sets.some(s => !s.planned && s.weight !== '' && s.weight != null && s.reps !== '' && s.reps != null);
  const front = plan.exercises.findIndex(e => !started(e));
  const dayType = plan.type || dayInfo(data, { exercises: plan.exercises.map(e => ({ name: e.name, sets: e.sets.filter(x => x.weight !== '' || x.reps !== '') })) }).primary;
  // the day's main lift is whatever you open the day's main group with (bench, incline press, RDL, rows...),
  // not a fixed exercise, so a different opener is respected as-is
  const anchorGroup = { Chest: 'chest', Back: 'back', Legs: 'legs' }[dayType];
  if (front >= 0) {
    // small accessory muscles (forearms, abs) aren't worth reshuffling a workout for
    const low = muscles.filter(m => m !== 'forearms' && m !== 'abs' && tg[m].why !== 'off' && past[m] < tg[m].solid).sort((a, b) => past[a] - past[b]);
    for (const m of low) {
      const i = plan.exercises.findIndex((e, k) => k >= front && !started(e) && e.name.trim() && mainMuscle(data, e.name) === m);
      // never ahead of a lift that uses this muscle as a helper (tired triceps make a worse bench press)
      let to = front;
      // on chest, back and legs days your opening lift for that day stays first;
      // upper days are the catch-all, so anything can move up there
      const anchorAt = anchorGroup ? plan.exercises.findIndex(e => e.name.trim() && MUSCLE_GROUP[mainMuscle(data, e.name)] === anchorGroup) : -1;
      if (anchorAt >= 0 && anchorAt !== i) to = Math.max(to, anchorAt + 1);
      plan.exercises.forEach((e, k) => { if (k < i && e.name.trim() && musclesOf(data, e.name)[m] > 0 && musclesOf(data, e.name)[m] < 1) to = Math.max(to, k + 1); });
      if (i >= to + 2) {
        out.push({ kind: 'order', index: i, to, after: to > 0 ? canon(data, plan.exercises[to - 1].name) : '', muscle: m, name: canon(data, plan.exercises[i].name), known: true,
          why: MUSCLES[m].name + ' got the least work in the past 7 days (' + fmtNum(Math.round(past[m] * 2) / 2) + ' hard sets). What you do first gets your best effort, and today\'s targets adjust.' });
        break;
      }
      if (i >= 0 && i < front + 2) break;   // the lowest muscle is already near the front
    }
  }
  // muscles in the low zone (under 5 hard sets) this week
  muscles.map(m => ({ m, have: vol[m] })).filter(x => tg[x.m].why !== 'off' && x.have < tg[x.m].solid)
    .sort((a, b) => a.have - b.have)
    .forEach(({ m, have }) => {
      if (out.length >= 4) return;
      const already = plan.exercises.findIndex(e => mainMuscle(data, e.name) === m);
      if (already >= 0) {
        const nm = canon(data, plan.exercises[already].name);
        out.push({ kind: 'set', index: already, muscle: m, name: nm, known: true, why: MUSCLES[m].name + ': ' + fmtNum(Math.round(have * 2) / 2) + ' hard sets in the past 7 days, counting today\'s plan. ' + tg[m].solid + '+ fits your plan.' });
        return;
      }
      const alt = pick(m);
      if (!alt) return;
      used.add(alt.name);
      out.push({ kind: 'add', muscle: m, name: alt.name, known: alt.known, why: MUSCLES[m].name + ': ' + fmtNum(Math.round(have * 2) / 2) + ' hard sets in the past 7 days, counting today\'s plan. ' + tg[m].solid + '+ fits your plan.' });
    });
  return out.slice(0, 4);
}

/* a workout written back out in notes-app format */
function workoutToNotes(data, w, withYear) {
  const d = new Date(w.date + 'T12:00:00');
  const head = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate() + (withYear ? ', ' + d.getFullYear() : '') + ':' + (isMainGym(data, w.gym) ? '' : ' ' + w.gym);
  const lines = [head];
  w.exercises.forEach((ex, i) => {
    lines.push((i + 1) + '. ' + canon(data, ex.name));
    realSets(ex).forEach((x, j) => {
      const wt = x.weight == null ? '' : fmtNum(x.weight) + (x.perDB ? 's' : '') + (x.note ? ' ' + x.note : '');
      const reps = x.repsText || (x.reps == null ? '' : String(x.reps));
      lines.push('SET ' + (j + 1) + '; ' + wt + (reps ? ' for ' + reps + ' reps' : '') + (x.rir ? ' RIR ' + x.rir : '') + (x.comment ? ' (' + x.comment + ')' : ''));
    });
  });
  if (w.cardio) lines.push(w.cardio);
  return lines.join('\n');
}

/* ---------- spotting the same exercise written two ways ----------
   "Incline DB Press" and "Incline DB Bench" are the same lift. Two names are
   merged automatically when all of these hold:
   - both match the same exercise in the built-in list (not just a guess),
   - they don't disagree on equipment, angle, grip or side (a name that leaves
     one out, like "Close Grip Rows" vs "Cable Close Grip Rows", is fine),
   - they were never both done in the same workout,
   - the weights are similar (within about a third), compared at the same gym when possible.
   Each merge is listed on the Exercises page with an undo. */
const MOD_WORDS = new Set(['dumbbell', 'barbell', 'smith', 'cable', 'machine', 'ez', 'kettlebell', 'band', 'bodyweight',
  'incline', 'decline', 'flat', 'wide', 'close', 'neutral', 'reverse', 'single', 'seated', 'standing', 'lying',
  'hammer', 'preacher', 'front', 'rear', 'sumo', 'romanian', 'pause', 'deficit', 'bulgarian', 'goblet', 'overhead',
  'behind', 'low', 'high', 'landmine', 'trap', 'hex', 'chest', 'supported', 'mid', 'narrow', 'rope', 'straight', 'v']);
/* words that make a different lift: one name having it and the other not means two lifts
   ("Dumbbell Curl" is not "Dumbbell Hammer Curl"; flat "Dumbbell Bench Press" is not incline) */
const DEFINING_WORDS = new Set(['incline', 'decline', 'hammer', 'preacher', 'reverse', 'overhead', 'front', 'rear', 'sumo', 'romanian', 'bulgarian', 'goblet', 'landmine', 'behind']);
/* the same exercise written two ways ("incl db bp" / "Incline Dumbbell Press"), using the
   same rules as the automatic merge: same database exercise, no clash in equipment or angle */
function sameLiftName(a, b) {
  if (a === b) return true;
  const info = n => {
    const h = lookupExercise(n);
    if (!h || h.guessed) return null;
    const typed = n.toLowerCase().split(/[^a-z]+/);
    return { fam: h.fam, mods: new Set(readName(n).concat(typed.filter(x => x === 'cable' || x === 'machine')).filter(x => MOD_WORDS.has(x))) };
  };
  const x = info(a), y = info(b);
  if (!x || !y || x.fam !== y.fam) return false;
  const subset = (p, q) => [...p].every(v => q.has(v));
  if (!(subset(x.mods, y.mods) || subset(y.mods, x.mods))) return false;
  return ![...DEFINING_WORDS].some(w => x.mods.has(w) !== y.mods.has(w));
}
/* Shorthand for a lift you already log: "bench" finds your "Bench Press", "hack" your "Hack Squat".
   Only when it points to exactly one of your lifts, with no clash in equipment or angle
   ("DB bench" never finds Bench Press). Otherwise the name is taken as a new lift, as typed. */
function historyName(data, name) {
  const c = canon(data, name);
  const cf = canonMap(data);
  const mine = new Set();
  data.workouts.forEach(w => w.exercises.forEach(ex => mine.add(cf(ex.name))));
  if (!c || mine.has(c)) return c;
  const want = readName(c);
  if (!want.length) return c;
  const hit = lookupExercise(c);
  const found = [...mine].filter(n => {
    const have = new Set(readName(n));
    if (!want.every(w => have.has(w))) return false;
    // a name the list knows must be the same lift; an unknown word ("hack") just has to fit one of yours
    return hit && !hit.guessed ? sameLiftName(c, n) : true;
  });
  return found.length === 1 ? found[0] : c;
}
function autoMerge(data) {
  const cf = canonMap(data);
  if (!data.autoMerged) data.autoMerged = [];
  if (!data.keepApart) data.keepApart = [];
  const info = {};
  data.workouts.forEach(w => w.exercises.forEach(ex => {
    const n = cf(ex.name);
    const it = info[n] || (info[n] = { n, days: new Set(), w: {}, sessions: 0 });
    it.days.add(w.date); it.sessions++;
    const top = Math.max(0, ...ex.sets.map(s => +s.weight || 0));
    if (top) (it.w[w.gym || 'main'] = it.w[w.gym || 'main'] || []).push(top);
  }));
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const list = Object.values(info).map(it => {
    const hit = lookupExercise(it.n);
    const words = readName(it.n);
    // "pulldown" and "pushdown" are one letter apart: "V Bar Pulldown" at pushdown weights is a typo
    const pp = words.includes('pulldown') || words.includes('pushdown') ? words.map(x => (x === 'pulldown' ? 'pushdown' : x)).sort().join(' ') : null;
    const typedWords = it.n.toLowerCase().split(/[^a-z]+/);
    const mods = new Set(words.concat(typedWords.filter(x => x === 'cable' || x === 'machine')).filter(x => MOD_WORDS.has(x)));
    return Object.assign(it, { fam: hit && !hit.guessed ? hit.fam : null, pp, mods });
  }).filter(it => it.fam != null);
  const subset = (a, b) => [...a].every(x => b.has(x));
  const apart = (a, b) => data.keepApart.some(p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a));
  const similar = (a, b) => {
    const gyms = Object.keys(a.w).filter(g => b.w[g]);
    const pick = x => gyms.length ? x.w[gyms[0]] : Object.values(x.w).flat();
    const wa = pick(a), wb = pick(b);
    if (!wa.length || !wb.length) return true;
    const x = med(wa), y = med(wb);
    return Math.max(x, y) / Math.min(x, y) <= 1.35;
  };
  let changed = false;
  for (const a of list) for (const b of list) {
    if (a === b || a.gone || b.gone || (a.fam !== b.fam && !(a.pp && a.pp === b.pp))) continue;
    if (!(subset(a.mods, b.mods) || subset(b.mods, a.mods))) continue;
    if ([...DEFINING_WORDS].some(x => a.mods.has(x) !== b.mods.has(x))) continue;
    if ([...a.days].some(d => b.days.has(d)) || apart(a.n, b.n) || !similar(a, b)) continue;
    const last = x => [...x.days].sort().pop();
    const [to, from] = b.sessions > a.sessions || (b.sessions === a.sessions && last(b) > last(a)) ? [b, a] : [a, b];
    const keys = [];
    for (const k in data.aliases) if (data.aliases[k] === from.n) { data.aliases[k] = to.n; keys.push(k); }
    const own = nameKey(from.n);
    if (!keys.includes(own)) { data.aliases[own] = to.n; keys.push(own); }
    if (data.muscles[from.n] && !data.muscles[to.n]) data.muscles[to.n] = data.muscles[from.n];
    delete data.muscles[from.n]; if (data.targets) delete data.targets[from.n];
    data.autoMerged.push({ from: from.n, to: to.n, keys });
    from.days.forEach(d => to.days.add(d)); to.sessions += from.sessions;
    Object.entries(from.w).forEach(([g, ws]) => (to.w[g] = (to.w[g] || []).concat(ws)));
    from.gone = true; changed = true;
  }
  return changed;
}
function undoAutoMerge(data, i) {
  const m = data.autoMerged[i];
  if (!m) return;
  m.keys.forEach(k => { if (data.aliases[k] === m.to) data.aliases[k] = m.from; });
  data.keepApart.push([m.from, m.to]);
  data.autoMerged.splice(i, 1);
}

if (typeof module !== 'undefined') module.exports = { tidyName, tidyData, suggestFor, suggestExercises, workoutToNotes, plateauInfo, rirValue, autoMerge, undoAutoMerge, __oklch: hexToOklch, __hex: oklchToHex, readName, muscleInfo, lookupExercise, exWords, MUSCLE_GROUP, musclesOf, hardSets, muscleVolume, volumeZone, weekStart, MUSCLE_ORDER, blendColor, GROUPS, FULL_BODY_COLOR, parseNotes, dayInfo, nameKey, canon, registerName, guessMuscle, compareSet, setText };
