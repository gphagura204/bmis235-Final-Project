/* =====================================================================
   core.js · Lift Log shared code
   Storage, the notes reader, exercise names, muscle groups, day labels.
   Everything is saved in this browser (localStorage). No account needed.
   ===================================================================== */

const STORE_KEY = 'liftlog.v1';
const DRAFT_KEY = 'liftlog.draft.v1';

const GROUPS = {
  chest:     { label: 'Chest',     color: '#ff6b6b' },
  back:      { label: 'Back',      color: '#5b9dff' },
  legs:      { label: 'Legs',      color: '#2fd4a7' },
  shoulders: { label: 'Shoulders', color: '#ffb547' },
  arms:      { label: 'Arms',      color: '#b08cff' },
  other:     { label: 'Other',     color: '#8b95a5' }
};
const GROUP_ORDER = ['chest', 'back', 'legs', 'shoulders', 'arms', 'other'];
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
/* Nihal's own workouts (seed.js) only load through his private link:
   any page + ?load=nihal. Everyone else starts with an empty log. */
function readStored() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && Array.isArray(d.workouts)) return { workouts: d.workouts, aliases: d.aliases || {}, muscles: d.muscles || {} };
  } catch (e) { /* fall through to empty */ }
  return { workouts: [], aliases: {}, muscles: {} };
}
function mergeSeed(d) {
  const have = new Set(d.workouts.map(w => w.date));
  parseNotes(SEED_NOTES, SEED_YEAR).workouts.forEach(w => {
    if (have.has(w.date)) return;
    w.exercises.forEach(ex => {
      ex.sets = ex.sets.filter(s => s.weight != null && s.reps != null)
        .map(s => ({ weight: s.weight, perDB: s.perDB, reps: s.reps, repsText: s.repsText, rir: s.rir, note: s.note }));
    });
    w.exercises = w.exercises.filter(ex => ex.sets.length);
    w.exercises.forEach(ex => registerName(d, ex.name));
    d.workouts.push(w);
  });
  return d;
}
function loadData() {
  let d = readStored();
  if (typeof location !== 'undefined' && typeof SEED_NOTES === 'string' && new URLSearchParams(location.search).get('load') === 'nihal') {
    d = mergeSeed(d);
    saveData(d);
    const p = new URLSearchParams(location.search); p.delete('load');
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  return d;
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
function blendColor(counts) {
  let r = 0, gr = 0, b = 0, total = 0;
  GROUP_ORDER.forEach(g => {
    const n = counts[g]; if (!n) return;
    const hex = GROUPS[g].color;
    r += parseInt(hex.slice(1, 3), 16) * n; gr += parseInt(hex.slice(3, 5), 16) * n; b += parseInt(hex.slice(5, 7), 16) * n; total += n;
  });
  if (!total) return GROUPS.other.color;
  return 'rgb(' + Math.round(r / total) + ',' + Math.round(gr / total) + ',' + Math.round(b / total) + ')';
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

/* Node test hook */
if (typeof module !== 'undefined') module.exports = { parseNotes, dayInfo, nameKey, canon, registerName, guessMuscle, compareSet, setText };
