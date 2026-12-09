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
    if (d && Array.isArray(d.workouts)) return { workouts: d.workouts, aliases: d.aliases || {}, muscles: d.muscles || {}, targets: d.targets || {}, autoMerged: d.autoMerged || [], keepApart: d.keepApart || [] };
  } catch (e) { /* fall through to empty */ }
  return { workouts: [], aliases: {}, muscles: {}, targets: {}, autoMerged: [], keepApart: [] };
}
function saveData(data) { if (typeof autoMerge === 'function') autoMerge(data); localStorage.setItem(STORE_KEY, JSON.stringify(data)); }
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
function canon(data, name) { const k = nameKey(name); return tidyName(data.aliases[k] || cleanName(name)); }
function registerName(data, name) { const k = nameKey(name); if (k && !data.aliases[k]) data.aliases[k] = tidyName(cleanName(name)); }
function mergeNames(data, fromName, toName) {
  for (const k in data.aliases) if (data.aliases[k] === fromName) data.aliases[k] = toName;
  delete data.muscles[fromName];
  if (data.targets) delete data.targets[fromName];
}
function allExerciseNames(data) {
  const set = new Set();
  data.workouts.forEach(w => w.exercises.forEach(ex => set.add(canon(data, ex.name))));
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
      ex = { name: tidyName(cleanName(pieces[0])), warmup: pieces.slice(1).join(' - ').replace(/\.$/, '').trim(), sets: [] };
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
/* ---------- weekly volume per muscle (body diagram) ----------
   Research basis (see progress.html "How this works"):
   - count HARD sets per muscle per week (Schoenfeld 2017; Baz-Valle 2022)
   - a muscle that only assists counts as half a set (Pelland et al. 2024 preprint)
   - zones: under 12 / 12-20 / over 20 weekly sets (Baz-Valle et al. 2022) */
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
const VOLUME_LOW = 12, VOLUME_HIGH = 20;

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
/* Fix spelling in a name for display, keeping the person's own wording:
   "Barbelk WristCurls" -> "Barbell Wrist Curls". Only words the exercise list
   knows are corrected, and only when the whole name matches an exercise, so
   a name the site doesn't recognize is never "fixed" into something else.
   Shorthand like DB or RDL is left as written. */
const TIDY_CACHE = {};
function tidyName(name) {
  const raw = String(name || '');
  if (raw in TIDY_CACHE) return TIDY_CACHE[raw];
  let out = raw;
  try {
    const hit = lookupExercise(raw);
    if (hit && !hit.guessed) {
      const V = vocab();
      out = raw.split(/(\s+)/).map(tok => {
        if (!tok.trim()) return tok;
        const m = tok.match(/^([^A-Za-z0-9]*)([A-Za-z]+)([^A-Za-z0-9]*)$/);
        if (!m) return tok;
        const word = m[2], low = word.toLowerCase();
        const title = w => w.charAt(0).toUpperCase() + w.slice(1);
        // a common misspelling in the shorthand list ("barbel", "dumbell"): use the right word
        const SPELL = { dumbell: 'dumbbell', dumbel: 'dumbbell', dumbells: 'dumbbells', barbel: 'barbell', bicept: 'bicep', bicepts: 'biceps', calfs: 'calf', tricept: 'tricep', tricepts: 'triceps' };
        if (SPELL[low]) return m[1] + title(SPELL[low]) + m[3];
        if (low.length <= 3 || ABBREV[low] !== undefined || FILLER.has(low)) return tok;
        const plural = low.length > 3 && low.endsWith('s') && !low.endsWith('ss');
        const base = plural ? low.slice(0, -1) : low;
        if (V.has(low) || V.has(base)) return tok;
        const fixed = fixWord(base);
        if (fixed.length === 1 && fixed[0] === base) return tok;
        const words = fixed.map(title);
        if (plural) words[words.length - 1] += 's';
        return m[1] + words.join(' ') + m[3];
      }).join('');
    }
  } catch (e) { out = raw; }
  // a name typed all in lowercase gets title case, with gym shorthand in capitals: "inc db bp" -> "Inc DB BP"
  if (raw === raw.toLowerCase() && /[a-z]/.test(raw)) {
    const WORDY = new Set(['inc', 'incl', 'dec', 'decl', 'ext', 'lat', 'lats', 'conc', 'tri', 'bi', 'pec', 'ham', 'hams', 'quad', 'calf', 'oh', 'iso', 'alt', 'neg', 'deads', 'squat']);
    out = out.split(/(\s+)/).map(tok => {
      const low = tok.toLowerCase();
      if (!tok.trim() || /^\d/.test(tok)) return tok;
      if ((ABBREV[low] !== undefined && low.length <= 4 && !WORDY.has(low)) || ['db', 'bb', 'kb', 'ez', 'rdl', 'sldl', 'jm', 'ss'].includes(low)) return tok.toUpperCase();
      return tok.charAt(0).toUpperCase() + tok.slice(1);
    }).join('');
  }
  return (TIDY_CACHE[raw] = out);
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
  data.workouts.forEach(w => w.exercises.forEach(ex => { ex.name = t(ex.name); }));
  return changed;
}

/* the words of a typed name after shorthand and typo fixes */
function readName(name) {
  const expanded = String(name).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\bpec\s?(dec|dek)k?\b/g, 'pec deck').split(/\s+/).filter(Boolean)
    .map(t => (ABBREV[t] !== undefined ? ABBREV[t] : t)).join(' ');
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
    if (!best || e.words.length > best.words.length) best = e;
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
  const m = String(rir || '').match(/(-?\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?))?/);
  if (!m) return null;
  return m[2] == null ? Number(m[1]) : (Number(m[1]) + Number(m[2])) / 2;
}
function hardSets(ex) {
  const sets = realSets(ex);
  const top = Math.max(0, ...sets.map(s => s.weight || 0));
  return sets.filter(s => {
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
  const vol = {}, src = {};
  MUSCLE_ORDER.forEach(m => { vol[m] = 0; src[m] = {}; });
  data.workouts.filter(w => w.date >= from && w.date <= to).forEach(w => {
    w.exercises.forEach(ex => {
      const n = hardSets(ex).length;
      if (!n) return;
      const name = canon(data, ex.name);
      Object.entries(musclesOf(data, name)).forEach(([m, k]) => {
        vol[m] += n * k;
        src[m][name] = (src[m][name] || 0) + n * k;
      });
    });
  });
  return { vol, src };
}
function volumeZone(sets) {
  if (sets <= 0) return 'none';
  if (sets < VOLUME_LOW) return 'under';
  if (sets <= VOLUME_HIGH) return 'good';
  return 'over';
}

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
function plateauInfo(data, name, gym, beforeDate) {
  let sess = sessionsFor(data, name, gym).filter(x => x.date < beforeDate);
  for (let i = sess.length - 1; i > 0; i--) if (daysBetween(sess[i - 1].date, sess[i].date) >= BREAK_DAYS) { sess = sess.slice(i); break; }
  if (sess.length < STALL_SESSIONS + 1) return null;
  const recent = sess.slice(-STALL_SESSIONS);
  const before = Math.max(...sess.slice(0, -STALL_SESSIONS).map(x => x.e1rm));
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
  else if (mode === 'stall') note = 'No progress in your last ' + stall.sessions + ' sessions. Added one more set, since extra volume can break a plateau.';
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
   finds muscles this kind of day trains that are short of 12 sets, and suggests an
   exercise you've done before for each (or a standard one if you haven't). Lifts
   that have plateaued get a swap suggestion. */
const DAY_MUSCLES = {
  Chest: ['chest', 'shoulders', 'triceps'], Back: ['back', 'biceps', 'forearms'],
  Legs: ['quads', 'hamstrings', 'glutes', 'calves'], Upper: ['chest', 'back', 'shoulders', 'biceps', 'triceps']
};
function mainMuscle(data, name) {
  const m = Object.entries(musclesOf(data, name)).sort((a, b) => b[1] - a[1])[0];
  return m ? m[0] : null;
}
function suggestExercises(data, plan) {
  const today = plan.date;
  const inPlan = new Set(plan.exercises.map(e => canon(data, e.name)));
  const { vol } = muscleVolume(data, addDays(today, -7), addDays(today, -1));
  plan.exercises.forEach(e => {
    const n = e.sets.length;
    Object.entries(musclesOf(data, e.name)).forEach(([m, k]) => { vol[m] += n * k; });
  });
  const muscles = DAY_MUSCLES[plan.type] || MUSCLE_ORDER.filter(m => m !== 'abs');
  const mine = allExerciseNames(data).map(n => ({ n, last: (sortedWorkouts(data).find(w => w.exercises.some(e => canon(data, e.name) === n)) || {}).date || '' }))
    .sort((a, b) => b.last.localeCompare(a.last));
  const out = [];
  const used = new Set(inPlan);
  const pick = (m, avoid) => {
    const own = mine.find(x => !used.has(x.n) && x.n !== avoid && musclesOf(data, x.n)[m] === 1 && !plateauInfo(data, x.n, plan.gym, today));
    if (own) return { name: own.n, known: true };
    const ones = e => Object.values(e.muscles).reduce((n, k) => n + k, 0); // most focused on this muscle first
    const db = (typeof EXERCISE_DB !== 'undefined' ? EXERCISE_DB : []).filter(e => e.muscles[m] === 1 && !used.has(e.names[0]))
      .sort((a, b) => ones(a) - ones(b))[0];
    return db ? { name: db.names[0], known: false } : null;
  };
  // swaps for plateaued lifts already in the plan
  plan.exercises.forEach((e, i) => {
    const name = canon(data, e.name);
    const st = plateauInfo(data, name, plan.gym, today);
    const m = mainMuscle(data, name);
    if (!st || !m) return;
    const alt = pick(m, name);
    if (!alt) return;
    used.add(alt.name);
    out.push({ kind: 'swap', index: i, from: name, name: alt.name, known: alt.known, why: name + ' hasn\'t improved in ' + st.sessions + ' sessions. A different exercise for the same muscle can get you moving again.' });
  });
  // muscles short of 12 hard sets this week
  muscles.map(m => ({ m, have: vol[m] })).filter(x => x.have < VOLUME_LOW - 2)
    .sort((a, b) => a.have - b.have)
    .forEach(({ m, have }) => {
      if (out.length >= 4) return;
      const already = plan.exercises.findIndex(e => mainMuscle(data, e.name) === m);
      if (already >= 0) {
        const nm = canon(data, plan.exercises[already].name);
        out.push({ kind: 'set', index: already, muscle: m, name: nm, known: true, why: MUSCLES[m].name + ': ' + fmtNum(Math.round(have * 2) / 2) + ' of 12+ hard sets in the past 7 days, counting today\'s plan.' });
        return;
      }
      const alt = pick(m);
      if (!alt) return;
      used.add(alt.name);
      out.push({ kind: 'add', muscle: m, name: alt.name, known: alt.known, why: MUSCLES[m].name + ': ' + fmtNum(Math.round(have * 2) / 2) + ' of 12+ hard sets in the past 7 days, counting today\'s plan.' });
    });
  return out.slice(0, 4);
}

/* a workout written back out in notes-app format */
function workoutToNotes(data, w) {
  const d = new Date(w.date + 'T12:00:00');
  const head = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + d.getDate() + ':' + (w.gym === 'College' ? ' College' : '');
  const lines = [head];
  w.exercises.forEach((ex, i) => {
    lines.push((i + 1) + '. ' + canon(data, ex.name));
    realSets(ex).forEach((x, j) => {
      const wt = x.weight == null ? '' : fmtNum(x.weight) + (x.perDB ? 's' : '') + (x.note ? ' ' + x.note : '');
      const reps = x.repsText || (x.reps == null ? '' : String(x.reps));
      lines.push('SET ' + (j + 1) + '; ' + wt + ' for ' + reps + ' reps' + (x.rir ? ' RIR ' + x.rir : ''));
    });
  });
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
  'behind', 'low', 'high', 'landmine', 'trap', 'hex', 'chest', 'supported']);
function autoMerge(data) {
  if (!data.autoMerged) data.autoMerged = [];
  if (!data.keepApart) data.keepApart = [];
  const info = {};
  data.workouts.forEach(w => w.exercises.forEach(ex => {
    const n = canon(data, ex.name);
    const it = info[n] || (info[n] = { n, days: new Set(), w: {}, sessions: 0 });
    it.days.add(w.date); it.sessions++;
    const top = Math.max(0, ...ex.sets.map(s => +s.weight || 0));
    if (top) (it.w[w.gym || 'Regular'] = it.w[w.gym || 'Regular'] || []).push(top);
  }));
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const list = Object.values(info).map(it => {
    const hit = lookupExercise(it.n);
    return Object.assign(it, { fam: hit && !hit.guessed ? hit.fam : null, mods: new Set(readName(it.n).filter(x => MOD_WORDS.has(x))) });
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
    if (a === b || a.gone || b.gone || a.fam !== b.fam) continue;
    if (!(subset(a.mods, b.mods) || subset(b.mods, a.mods))) continue;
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
