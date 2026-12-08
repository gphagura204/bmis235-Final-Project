/* =====================================================================
   core.js · Lift Log shared code
   Storage, the notes reader, exercise names, muscle groups, day labels.
   Everything is saved in this browser (localStorage). No account needed.
   ===================================================================== */

const STORE_KEY = 'liftlog.v1';
const DRAFT_KEY = 'liftlog.draft.v1';

const GROUPS = {
  chest:     { label: 'Chest',     color: '#ee5a5f' },
  back:      { label: 'Back',      color: '#4f8dfd' },
  legs:      { label: 'Legs',      color: '#1fa871' },
  shoulders: { label: 'Shoulders', color: '#c99223' },
  arms:      { label: 'Arms',      color: '#cf6de8' },
  other:     { label: 'Other',     color: '#8b95a5' }
};
/* Order checked with a colorblind-safety validator: neighbours stay distinct. */
const GROUP_ORDER = ['chest', 'back', 'shoulders', 'arms', 'legs', 'other'];
const DAY_TYPES = ['Chest', 'Back', 'Legs', 'Upper'];
const GYMS = ['Regular', 'College'];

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
function fmtDate(iso, withYear) {
  const [y, m, d] = iso.split('-').map(Number);
  return MONTH_NAMES[m - 1].slice(0, 3) + ' ' + d + (withYear ? ', ' + y : '');
}

/* ---------- storage ---------- */
function loadData() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && Array.isArray(d.workouts)) return { workouts: d.workouts, aliases: d.aliases || {}, muscles: d.muscles || {} };
  } catch (e) { /* fall through to empty */ }
  return { workouts: [], aliases: {}, muscles: {} };
}
function saveData(data) { localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
function loadDraft() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (e) { return null; } }
function saveDraft(d) { if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); else localStorage.removeItem(DRAFT_KEY); }
function sortedWorkouts(data) { return data.workouts.slice().sort((a, b) => b.date.localeCompare(a.date)); }

/* ---------- exercise names ----------
   Names written slightly differently count as the same exercise:
   "Cable Wide Grip Pulldowns" = "Wide Grip Pulldown", "Smith Incline Press" = "Incline Smith Press".
   Anything else can be merged by hand on the Import page. */
const FILLER = new Set(['cable', 'the', 'a', 'machine']);
function nameKey(name) {
  return String(name).toLowerCase()
    .replace(/dumbbells?/g, 'db')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(w => w && !FILLER.has(w))
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) ? w.slice(0, -1) : w)
    .sort().join(' ');
}
function cleanName(n) { return String(n).replace(/\s+/g, ' ').replace(/[\s:.,;-]+$/, '').trim(); }
function canon(data, name) { const k = nameKey(name); return data.aliases[k] || cleanName(name); }
function registerName(data, name) { const k = nameKey(name); if (k && !data.aliases[k]) data.aliases[k] = cleanName(name); }
function mergeNames(data, fromName, toName) {
  for (const k in data.aliases) if (data.aliases[k] === fromName) data.aliases[k] = toName;
  delete data.muscles[fromName];
}
function allExerciseNames(data) {
  const set = new Set();
  data.workouts.forEach(w => w.exercises.forEach(ex => set.add(canon(data, ex.name))));
  return [...set].sort((a, b) => a.localeCompare(b));
}

/* ---------- muscle groups ---------- */
function guessMuscle(name) {
  const n = name.toLowerCase();
  if (/squat|hack|leg press|leg curl|leg ext|calf|calves|lunge|rdl|romanian|hamstring|quad|glute|hip thrust|adduct|abduct|step.?up/.test(n)) return 'legs';
  if (/lat(eral)? raise|lateral|shoulder|overhead|ohp|military|rear delt|reverse fl|face pull|front raise|upright row|arnold/.test(n)) return 'shoulders';
  if (/curl|tricep|pushdown|push-down|skull|wrist|preacher|hammer|kickback/.test(n)) return 'arms';
  if (/pulldown|pull-down|pull ?up|chin ?up|row|lats?\b|deadlift|pullover|back ext/.test(n)) return 'back';
  if (/bench|chest|pec|fly|flies|incline|decline|press|push ?up|dip/.test(n)) return 'chest';
  return 'other';
}
function muscleOf(data, name) { const c = canon(data, name); return data.muscles[c] || guessMuscle(c); }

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
  const extras = ['chest', 'back', 'legs'].filter(g => !covered.includes(g) && c[g] > 0).map(g => GROUPS[g].label);
  return { primary, extras, label: [primary, ...extras].join(' + '), counts: c };
}

/* ---------- colors for the calendar ---------- */
function splitSegments(counts) {
  const total = GROUP_ORDER.reduce((s, g) => s + counts[g], 0) || 1;
  return GROUP_ORDER.filter(g => counts[g] > 0).map(g => ({ group: g, share: counts[g] / total }));
}
/* Day color: chest, back and legs mixed around the color wheel (OKLCH),
   so the mix stays bright: chest + back = purple, chest + legs = gold,
   back + legs = teal. Shoulders and arms only color a day that has nothing else;
   they show in the breakdown when you click the day. */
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
function blendColor(counts) {
  let groups = ['chest', 'back', 'legs'].filter(g => counts[g] > 0);
  if (!groups.length) groups = ['shoulders', 'arms', 'other'].filter(g => counts[g] > 0);
  if (!groups.length) return GROUPS.other.color;
  let x = 0, y = 0, L = 0, C = 0, w = 0;
  groups.forEach(g => {
    const k = hexToOklch(GROUPS[g].color), n = counts[g];
    x += Math.cos(k.H) * n; y += Math.sin(k.H) * n; L += k.L * n; C += k.C * n; w += n;
  });
  return oklchToHex(L / w, C / w, Math.atan2(y, x));
}

/* ---------- reading notes-app text ---------- */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MONTH_PAT = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_HEAD = new RegExp('^\\s*' + MONTH_PAT + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b\\s*:?\\s*(.*)$', 'i');
const DATE_MIDLINE = new RegExp('(' + MONTH_PAT.slice(1, -1) + ')\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*:', 'gi');

function parseSetBody(body) {
  const s = { weight: null, perDB: false, reps: null, repsText: '', rir: '', note: '', raw: body.trim(), flag: '' };
  const b = body.replace(/\bfor\s+for\b/gi, 'for');
  const w = b.match(/^\s*(\d+(?:\.\d+)?)\s*(s\b)?\s*(\+\s*extra)?/i);
  if (w) { s.weight = parseFloat(w[1]); s.perDB = !!w[2]; if (w[3]) s.note = '+ extra'; }
  const r = b.match(/for\s+([~><]?\s*\d+(?:\s*-\s*\d+)?)\s*reps?/i);
  if (r) { s.repsText = r[1].replace(/\s+/g, ''); s.reps = parseInt(s.repsText.replace(/[~><]/g, ''), 10); }
  const parts = b.split(/\breps?\b/i);
  const after = parts.length > 1 ? parts.slice(1).join(' ') : '';
  const m = (after.replace(/rir/i, ' ').match(/~?\s*-?\d+(?:\s*-\s*-?\d+)?/) || [''])[0];
  s.rir = m.replace(/\s+/g, '');
  const missing = [];
  if (s.weight == null) missing.push('weight');
  if (s.reps == null) missing.push('reps');
  if (missing.length) s.flag = 'Missing ' + missing.join(' and ');
  return s;
}

/* Returns { workouts, problems } — problems are lines it couldn't read. */
function parseNotes(text, year) {
  const workouts = [], problems = [];
  const lines = String(text).replace(/\r/g, '').replace(DATE_MIDLINE, '\n$&').split('\n');
  let w = null, ex = null;
  lines.forEach(raw => {
    const line = raw.trim();
    if (!line) return;
    const d = line.match(DATE_HEAD);
    if (d && !/^set\b/i.test(line)) {
      const mon = MONTHS[d[1].slice(0, 3).toLowerCase()];
      const day = parseInt(d[2], 10);
      const note = d[3].trim();
      w = {
        id: uid(),
        date: year + '-' + String(mon + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
        gym: /college/i.test(note) ? 'College' : 'Regular',
        type: null,
        note: note,
        exercises: []
      };
      workouts.push(w); ex = null; return;
    }
    const e = line.match(/^(\d{1,2})\s*[.)]\s*(.+)$/);
    if (e && w) {
      const pieces = e[2].split(/\s+-\s+/);
      ex = { name: cleanName(pieces[0]), warmup: pieces.slice(1).join(' - ').replace(/\.$/, '').trim(), sets: [] };
      w.exercises.push(ex); return;
    }
    const s = line.match(/^set\s*(\d+)\s*[;,:.]?\s*(.*)$/i);
    if (s && ex) { ex.sets.push(parseSetBody(s[2])); return; }
    problems.push({ line: line, why: w ? (ex ? "Didn't look like a set" : 'No exercise above it') : 'No date above it' });
  });
  return { workouts, problems };
}

/* ---------- history lookups ---------- */
/* Most recent time this exercise was done at this gym, before the given date. */
function lastPerformance(data, name, gym, beforeDate, excludeId) {
  const c = canon(data, name);
  for (const w of sortedWorkouts(data)) {
    if (w.id === excludeId || w.gym !== gym || w.date > beforeDate) continue;
    const ex = w.exercises.find(x => canon(data, x.name) === c && realSets(x).length);
    if (ex) return { workout: w, ex: ex };
  }
  return null;
}
/* The most recent workout of a day type, preferring this gym. */
function lastOfType(data, type, gym) {
  const list = sortedWorkouts(data).filter(w => dayInfo(data, w).primary === type);
  return list.find(w => w.gym === gym) || list[0] || null;
}

function setText(s) {
  if (!s) return '';
  const w = s.weight == null ? '?' : fmtNum(s.weight) + (s.perDB ? 's' : '');
  const r = s.reps == null ? '?' : (s.repsText || String(s.reps));
  return w + ' × ' + r + (s.rir ? ' · RIR ' + s.rir : '') + (s.note ? ' (' + s.note + ')' : '');
}

/* Compare a set being typed with the same set number last time. */
function compareSet(weight, reps, last) {
  if (!last || last.weight == null) return null;
  const w = parseFloat(weight), r = parseInt(reps, 10);
  if (isNaN(w)) return null;
  const parts = [];
  let score = 0;
  const dw = w - last.weight;
  if (dw !== 0) { parts.push((dw > 0 ? '+' : '−') + fmtNum(Math.abs(dw)) + ' lb'); score += Math.sign(dw) * 2; }
  if (!isNaN(r) && last.reps != null) {
    const dr = r - last.reps;
    if (dr !== 0) { parts.push((dr > 0 ? '+' : '−') + Math.abs(dr) + ' reps'); score += Math.sign(dr); }
  }
  if (!parts.length) return { cls: 'same', text: 'Same as last' };
  return { cls: score > 0 ? 'up' : (score < 0 ? 'down' : 'same'), text: parts.join(', ') };
}


/* ---------- progress numbers ---------- */
/* Estimated 1-rep max (Epley formula): weight × (1 + reps / 30). */
function e1rm(s) { return s.weight * (1 + s.reps / 30); }
function fullSets(ex) { return ex.sets.filter(s => s.weight != null && s.reps != null && s.reps > 0); }
/* Every session of one exercise at one gym, oldest first. */
function sessionsFor(data, name, gym) {
  const c = canon(data, name);
  const out = [];
  data.workouts.forEach(w => {
    if (w.gym !== gym) return;
    const sets = [];
    w.exercises.forEach(ex => { if (canon(data, ex.name) === c) sets.push(...fullSets(ex)); });
    if (!sets.length) return;
    let best = sets[0];
    sets.forEach(s => { if (e1rm(s) > e1rm(best)) best = s; });
    out.push({
      date: w.date, gym: w.gym, sets, best,
      heaviest: Math.max(...sets.map(s => s.weight)),
      e1rm: Math.round(Math.max(...sets.map(e1rm))),
      volume: Math.round(sets.reduce((n, s) => n + s.weight * s.reps, 0))
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* Node test hook */
if (typeof module !== 'undefined') module.exports = { blendColor, GROUPS, parseNotes, dayInfo, nameKey, canon, registerName, guessMuscle, compareSet, setText };
