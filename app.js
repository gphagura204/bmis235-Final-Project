/* =====================================================================
   app.js · Lift Log page logic
   Each page has <body data-page="...">; the matching init runs below.
   Needs core.js loaded first.
   ===================================================================== */

let data = loadData();

function groupTag(g) { return '<span class="grouptag" style="background:' + GROUPS[g].color + '">' + GROUPS[g].label + '</span>'; }
function gymOptions(sel) { return GYMS.map(g => '<option' + (g === sel ? ' selected' : '') + '>' + g + '</option>').join(''); }
function msgHTML(text, bad) { return '<p class="msg' + (bad ? ' bad' : '') + '">' + text + '</p>'; }
function lastGymUsed() { const w = sortedWorkouts(data)[0]; return w ? w.gym : 'Regular'; }
function numOrNull(v) { const n = parseFloat(v); return isNaN(n) ? null : n; }

/* =====================================================================
   LOG A WORKOUT
   ===================================================================== */
function preferredGym() { return localStorage.getItem('liftlog.gym') || lastGymUsed(); }
function gymSwitch(sel) {
  return '<div class="seg" role="group" aria-label="Gym">' + GYMS.map(g =>
    '<button type="button" data-gym="' + g + '" aria-pressed="' + (g === sel) + '">' + g + '</button>').join('') + '</div>';
}

function initLog() {
  const root = document.getElementById('logApp');
  let draft = loadDraft();
  let flash = '';
  let startGym = preferredGym();

  const params = new URLSearchParams(location.search);
  const editId = params.get('edit');
  if (editId) {
    const w = data.workouts.find(x => x.id === editId);
    if (w && (!draft || draft.id === editId || confirm('You have an unsaved workout in progress. Replace it with the one you chose to edit?'))) {
      draft = workoutToDraft(w);
      saveDraft(draft);
    }
    history.replaceState(null, '', 'log.html');
  }

  function workoutToDraft(w) {
    return {
      id: w.id, date: w.date, gym: w.gym, type: w.type || dayInfo(data, w).primary,
      exercises: w.exercises.map(ex => ({
        name: canon(data, ex.name),
        sets: ex.sets.map(s => ({
          weight: s.weight == null ? '' : String(s.weight), reps: s.reps == null ? '' : String(s.reps), rir: s.rir || '',
          perDB: !!s.perDB, note: s.note || '', repsText: s.repsText || ''
        }))
      }))
    };
  }
  function blankSet() { return { weight: '', reps: '', rir: '', perDB: false, note: '', repsText: '' }; }
  function isDone(s) { return s.weight !== '' && s.reps !== ''; }
  function otherGym(g) { return g === 'Regular' ? 'College' : 'Regular'; }

  /* last time at this gym; if never done here, the other gym's numbers for reference only */
  function history_(name) {
    if (!name.trim()) return { last: null, ref: null };
    const last = lastPerformance(data, name, draft.gym, draft.date, draft.id);
    const ref = last || lastPerformance(data, name, otherGym(draft.gym), draft.date, draft.id);
    return { last, ref };
  }

  function startDraft(type, date, gym) {
    const tpl = type ? lastOfType(data, type, gym) : null;
    draft = {
      id: null, date: date, gym: gym, type: type || null,
      exercises: tpl ? tpl.exercises.filter(ex => realSets(ex).length).map(ex => ({
        name: canon(data, ex.name),
        sets: realSets(ex).map(s => Object.assign(blankSet(), { perDB: !!s.perDB }))
      })) : []
    };
    saveDraft(draft);
    render();
    window.scrollTo(0, 0);
  }

  /* draft -> saved workout shape (only sets with a number in them) */
  function draftToWorkout(d) {
    return {
      id: d.id || uid(), date: d.date, gym: d.gym, type: d.type || null, note: '',
      exercises: d.exercises.filter(ex => ex.name.trim()).map(ex => ({
        name: cleanName(ex.name), warmup: '',
        sets: ex.sets.map(s => {
          const reps = s.reps === '' ? null : parseInt(s.reps, 10);
          const keepText = s.repsText && reps === parseInt(s.repsText.replace(/[~><]/g, ''), 10);
          return {
            weight: numOrNull(s.weight), perDB: !!s.perDB, reps: isNaN(reps) ? null : reps,
            repsText: keepText ? s.repsText : '', rir: String(s.rir || '').trim(), note: s.note || ''
          };
        }).filter(s => s.weight != null || s.reps != null)
      })).filter(ex => ex.sets.length)
    };
  }

  function render() {
    root.innerHTML = draft ? editorHTML() : startHTML();
  }

  function startHTML() {
    const buttons = DAY_TYPES.map(t => {
      const last = lastOfType(data, t, startGym);
      const sub = last ? 'Last: ' + fmtDate(last.date) + (last.gym !== startGym ? ' (' + last.gym + ')' : '') + ' · ' + last.exercises.length + ' exercises' : 'No history yet';
      return '<button class="daybtn" data-act="start" data-type="' + t + '">' + t + ' day<small>' + esc(sub) + '</small></button>';
    }).join('');
    const recent = sortedWorkouts(data).slice(0, 5).map(w =>
      '<li><a href="calendar.html?date=' + w.date + '">' + fmtDate(w.date) + '</a> · ' + esc(dayInfo(data, w).label) +
      (w.gym === 'College' ? ' <span class="gympill">College</span>' : '') + '</li>'
    ).join('');
    return flash +
      '<section class="block"><h2>Start a workout</h2>' +
      '<p class="lead">Pick a day. Your exercises load from last time, with those numbers next to every set.</p>' +
      '<div class="row">' +
      '<label class="field">Date <input type="date" id="startDate" value="' + todayISO() + '"></label>' +
      '<div class="field">Gym ' + gymSwitch(startGym) + '</div>' +
      '</div>' +
      '<div class="daybtns">' + buttons +
      '<button class="daybtn plain" data-act="start" data-type="">Empty workout<small>Start from nothing</small></button></div>' +
      (data.workouts.length ? '' : '<p class="msg" style="background:var(--warn-bg);color:#7a5a14">No history yet. <a href="import.html">Import your notes</a> first so "last time" numbers show up.</p>') +
      '</section>' +
      (recent ? '<section class="block"><h2>Recent</h2><ul class="recent">' + recent + '</ul></section>' : '');
  }

  function counts() {
    let done = 0, total = 0;
    draft.exercises.forEach(ex => ex.sets.forEach(s => { total++; if (isDone(s)) done++; }));
    return { done, total };
  }

  function editorHTML() {
    const info = dayInfo(data, draftToWorkout(draft));
    const typeOpts = ['<option value="">Auto</option>'].concat(DAY_TYPES.map(t => '<option value="' + t + '"' + (draft.type === t ? ' selected' : '') + '>' + t + ' day</option>')).join('');
    const cards = draft.exercises.map((ex, i) => exCardHTML(ex, i)).join('');
    const names = allExerciseNames(data).map(n => '<option value="' + esc(n) + '">').join('');
    const c = counts();
    return '<section class="block editor">' +
      '<div class="wo-head"><h2 style="margin:0">' + (draft.id ? 'Editing workout' : 'Today\'s workout') + '</h2>' +
      '<div class="row">' +
      '<label class="field">Date <input type="date" data-d="date" value="' + draft.date + '"></label>' +
      '<label class="field">Day <select data-d="type">' + typeOpts + '</select></label>' +
      '<div class="field">Gym ' + gymSwitch(draft.gym) + '</div>' +
      '</div></div>' +
      '<p class="hint">Tap last time\'s numbers to copy them in. Press Enter to jump to the next box.</p>' +
      '<datalist id="exNames">' + names + '</datalist>' +
      (cards || '<p class="lead" style="margin-top:16px">No exercises yet. Add one below.</p>') +
      '<div class="addex"><input list="exNames" id="newExName" placeholder="Add an exercise…" aria-label="Exercise name">' +
      '<button class="btn ghost" data-act="add-ex">+ Add</button></div>' +
      '<div class="savebar">' +
      '<span class="labelpill" id="labelPill">' + esc(info.label || 'Empty') + '</span>' +
      '<span class="savecount" id="saveCount">' + c.done + ' of ' + c.total + ' sets done</span>' +
      '<span class="spacer"></span>' +
      '<button class="btn ghost small" data-act="discard">' + (draft.id ? 'Cancel' : 'Discard') + '</button>' +
      '<button class="btn" data-act="save">Save workout</button>' +
      '</div>' +
      '<div id="saveMsg"></div>' +
      '</section>';
  }

  function exCardHTML(ex, i) {
    const g = muscleOf(data, ex.name || 'x');
    const h = history_(ex.name);
    const isRef = !h.last && h.ref;
    let lastLine = '';
    if (h.last) lastLine = 'Last time' + (draft.gym === 'College' ? ' at College' : '') + ': ' + fmtDate(h.last.workout.date);
    else if (isRef) lastLine = 'First time at ' + draft.gym + '. Showing ' + h.ref.workout.gym + ' numbers from ' + fmtDate(h.ref.workout.date) + ' for reference (different machines).';
    else if (ex.name.trim()) lastLine = 'First time doing this. Nothing to compare yet.';
    const refSets = h.ref ? realSets(h.ref.ex) : [];
    const rows = ex.sets.map((s, j) => {
      const ls = refSets[j];
      const cmp = isRef ? null : compareSet(s.weight, s.reps, ls);
      return '<tr data-set="' + j + '"' + (isDone(s) ? ' class="done"' : '') + '><td class="setno">' + (j + 1) + '</td>' +
        '<td>' + (ls ? '<button type="button" class="usebtn' + (isRef ? ' ref' : '') + '" data-act="use" title="Copy these numbers">' + esc(setText(ls)) + '</button>' : '<span class="dim">—</span>') +
        '<div class="cmp cmp-m">' + (cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : '') + '</div></td>' +
        '<td><input type="number" inputmode="decimal" step="0.5" data-f="weight" value="' + esc(s.weight) + '" placeholder="lb" aria-label="Set ' + (j + 1) + ' weight"></td>' +
        '<td><input type="number" inputmode="numeric" data-f="reps" value="' + esc(s.reps) + '" placeholder="reps" aria-label="Set ' + (j + 1) + ' reps"></td>' +
        '<td><input class="rir" data-f="rir" value="' + esc(s.rir) + '" placeholder="RIR" aria-label="Set ' + (j + 1) + ' reps in reserve"></td>' +
        '<td class="cmp">' + (cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : '') + '</td>' +
        '<td><button class="iconbtn quiet" data-act="del-set" aria-label="Delete set ' + (j + 1) + '">✕</button></td></tr>';
    }).join('');
    return '<div class="excard" data-ex="' + i + '">' +
      '<div class="excard-head"><input class="exname" list="exNames" value="' + esc(ex.name) + '" aria-label="Exercise name">' + groupTag(g) +
      '<span class="exbtns"><button class="iconbtn quiet" data-act="up" aria-label="Move up">↑</button><button class="iconbtn quiet" data-act="down" aria-label="Move down">↓</button>' +
      '<button class="iconbtn quiet" data-act="del-ex" aria-label="Remove exercise">✕</button></span></div>' +
      (lastLine ? '<p class="lastline">' + esc(lastLine) + '</p>' : '') +
      '<table class="sets"><thead><tr><th>Set</th><th>Last time</th><th>Weight</th><th>Reps</th><th>RIR</th><th></th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<button class="linkbtn" data-act="add-set">+ Add set</button>' +
      '</div>';
  }

  function refreshRow(i, j) {
    const ex = draft.exercises[i], s = ex.sets[j];
    const tr = root.querySelector('[data-ex="' + i + '"] tr[data-set="' + j + '"]');
    if (!tr) return;
    const h = history_(ex.name);
    const cmp = h.last ? compareSet(s.weight, s.reps, realSets(h.last.ex)[j]) : null;
    tr.querySelectorAll('.cmp').forEach(el => { el.innerHTML = cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : ''; });
    tr.classList.toggle('done', isDone(s));
    const pill = document.getElementById('labelPill');
    if (pill) pill.textContent = dayInfo(data, draftToWorkout(draft)).label || 'Empty';
    const c = counts();
    const sc = document.getElementById('saveCount');
    if (sc) sc.textContent = c.done + ' of ' + c.total + ' sets done';
  }

  root.addEventListener('input', e => {
    if (!draft) return;
    const t = e.target;
    const card = t.closest('[data-ex]');
    if (t.dataset.f && card) {
      const i = +card.dataset.ex, j = +t.closest('[data-set]').dataset.set;
      draft.exercises[i].sets[j][t.dataset.f] = t.value;
      saveDraft(draft);
      refreshRow(i, j);
    } else if (t.classList.contains('exname') && card) {
      draft.exercises[+card.dataset.ex].name = t.value;
      saveDraft(draft);
    }
  });

  /* Enter jumps to the next box */
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'newExName') { e.preventDefault(); root.querySelector('[data-act="add-ex"]').click(); return; }
    if (!e.target.dataset.f) return;
    e.preventDefault();
    const inputs = [...root.querySelectorAll('input[data-f]')];
    const next = inputs[inputs.indexOf(e.target) + 1];
    if (next) next.focus(); else e.target.blur();
  });

  root.addEventListener('change', e => {
    if (!draft) return;
    const t = e.target;
    if (t.classList.contains('exname')) { render(); return; }
    if (t.dataset.d) { draft[t.dataset.d] = t.value || (t.dataset.d === 'type' ? null : t.value); saveDraft(draft); render(); }
  });

  root.addEventListener('click', e => {
    const gymBtn = e.target.closest('[data-gym]');
    if (gymBtn) {
      localStorage.setItem('liftlog.gym', gymBtn.dataset.gym);
      if (draft) { draft.gym = gymBtn.dataset.gym; saveDraft(draft); } else startGym = gymBtn.dataset.gym;
      render();
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const card = b.closest('[data-ex]');
    const i = card ? +card.dataset.ex : -1;
    if (act === 'start') {
      flash = '';
      startDraft(b.dataset.type, document.getElementById('startDate').value || todayISO(), startGym);
      return;
    }
    if (!draft) return;
    if (act === 'use') {
      const j = +b.closest('[data-set]').dataset.set;
      const ls = realSets(history_(draft.exercises[i].name).ref.ex)[j];
      const s = draft.exercises[i].sets[j];
      if (ls.weight != null) s.weight = String(ls.weight);
      if (ls.reps != null) s.reps = String(ls.reps);
      s.perDB = !!ls.perDB;
      const tr = b.closest('tr');
      tr.querySelector('[data-f="weight"]').value = s.weight;
      tr.querySelector('[data-f="reps"]').value = s.reps;
      saveDraft(draft);
      refreshRow(i, j);
      const repsBox = tr.querySelector('[data-f="reps"]');
      repsBox.focus(); repsBox.select();
      return;
    }
    if (act === 'add-set') {
      const sets = draft.exercises[i].sets;
      const prev = sets[sets.length - 1];
      sets.push(Object.assign(blankSet(), { weight: prev ? prev.weight : '', perDB: prev ? prev.perDB : false }));
    } else if (act === 'del-set') {
      draft.exercises[i].sets.splice(+b.closest('[data-set]').dataset.set, 1);
    } else if (act === 'del-ex') {
      if (!confirm('Remove ' + (draft.exercises[i].name || 'this exercise') + ' from this workout?')) return;
      draft.exercises.splice(i, 1);
    } else if (act === 'up' && i > 0) {
      draft.exercises.splice(i - 1, 0, draft.exercises.splice(i, 1)[0]);
    } else if (act === 'down' && i < draft.exercises.length - 1) {
      draft.exercises.splice(i + 1, 0, draft.exercises.splice(i, 1)[0]);
    } else if (act === 'add-ex') {
      const input = document.getElementById('newExName');
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      const c = canon(data, name);
      const ref = lastPerformance(data, c, draft.gym, draft.date, draft.id) || lastPerformance(data, c, otherGym(draft.gym), draft.date, draft.id);
      const n = ref ? realSets(ref.ex).length : 2;
      draft.exercises.push({ name: c, sets: Array.from({ length: n }, () => Object.assign(blankSet(), { perDB: !!(ref && realSets(ref.ex)[0].perDB) })) });
    } else if (act === 'save') {
      const w = draftToWorkout(draft);
      if (!w.exercises.length) {
        document.getElementById('saveMsg').innerHTML = msgHTML('Enter at least one set before saving.', true);
        return;
      }
      w.exercises.forEach(ex => registerName(data, ex.name));
      let beat = 0;
      w.exercises.forEach(ex => {
        const last = lastPerformance(data, ex.name, w.gym, w.date, w.id);
        if (!last) return;
        ex.sets.forEach((s, j) => { const c = compareSet(s.weight, s.reps, realSets(last.ex)[j]); if (c && c.cls === 'up') beat++; });
      });
      const idx = data.workouts.findIndex(x => x.id === w.id);
      if (idx >= 0) { w.note = data.workouts[idx].note || ''; data.workouts[idx] = w; } else data.workouts.push(w);
      saveData(data);
      draft = null; saveDraft(null);
      flash = msgHTML('Saved: <b>' + esc(dayInfo(data, w).label) + '</b> on ' + fmtDate(w.date) + '.' +
        (beat ? ' You beat last time on ' + beat + ' set' + (beat > 1 ? 's' : '') + '. 💪' : '') +
        ' <a href="calendar.html?date=' + w.date + '">See it on the calendar →</a>');
      render();
      window.scrollTo(0, 0);
      return;
    } else if (act === 'discard') {
      if (!confirm(draft.id ? 'Stop editing? Changes you made will be lost.' : 'Throw away this workout?')) return;
      draft = null; saveDraft(null);
    }
    saveDraft(draft);
    render();
    if (act === 'add-ex') {
      const cardsEls = root.querySelectorAll('.excard');
      const lastCard = cardsEls[cardsEls.length - 1];
      if (lastCard) { lastCard.scrollIntoView({ block: 'center' }); lastCard.querySelector('input[data-f]').focus(); }
    }
  });

  render();
}

/* =====================================================================
   CALENDAR
   ===================================================================== */
function initCalendar() {
  const grid = document.getElementById('calGrid');
  const detail = document.getElementById('dayDetail');
  let mode = localStorage.getItem('liftlog.calmode') || 'split';
  const now = new Date();
  let y = now.getFullYear(), m = now.getMonth();
  const params = new URLSearchParams(location.search);
  let selected = params.get('date');

  function byDate() {
    const map = {};
    data.workouts.forEach(w => (map[w.date] = map[w.date] || []).push(w));
    return map;
  }
  const monthKey = (yy, mm) => yy + '-' + String(mm + 1).padStart(2, '0');

  if (selected) { y = +selected.slice(0, 4); m = +selected.slice(5, 7) - 1; }
  else if (data.workouts.length && !data.workouts.some(w => w.date.startsWith(monthKey(y, m)))) {
    const latest = sortedWorkouts(data)[0].date;
    y = +latest.slice(0, 4); m = +latest.slice(5, 7) - 1;
  }

  function combinedCounts(list) {
    const c = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, other: 0 };
    list.forEach(w => { const wc = dayInfo(data, w).counts; for (const g in c) c[g] += wc[g]; });
    return c;
  }
  function swatchHTML(counts) {
    if (mode === 'blend') return '<div class="swatch"><i style="width:100%;background:' + blendColor(counts) + '"></i></div>';
    return '<div class="swatch">' + splitSegments(counts).map(s => '<i style="width:' + (s.share * 100).toFixed(1) + '%;background:' + GROUPS[s.group].color + '" title="' + GROUPS[s.group].label + '"></i>').join('') + '</div>';
  }

  function render() {
    const map = byDate();
    document.getElementById('monthTitle').textContent = MONTH_NAMES[m] + ' ' + y;
    document.getElementById('modeSplit').setAttribute('aria-pressed', mode === 'split');
    document.getElementById('modeBlend').setAttribute('aria-pressed', mode === 'blend');

    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const today = todayISO();
    let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => '<div class="dow">' + d + '</div>').join('');
    for (let i = 0; i < first; i++) html += '<div class="daycell empty"></div>';
    for (let d = 1; d <= days; d++) {
      const iso = monthKey(y, m) + '-' + String(d).padStart(2, '0');
      const list = map[iso];
      const cls = 'daycell' + (iso === today ? ' today' : '') + (iso === selected ? ' selected' : '');
      if (list) {
        const labels = list.map(w => dayInfo(data, w).label).join(' · ');
        const college = list.some(w => w.gym === 'College');
        html += '<button class="' + cls + ' has" data-date="' + iso + '" aria-label="' + fmtDate(iso) + ': ' + esc(labels) + '"><span class="dnum">' + d + '</span>' +
          swatchHTML(combinedCounts(list)) + '<span class="dlabel">' + esc(labels) + '</span>' + (college ? '<span class="gympill">College</span>' : '') + '</button>';
      } else html += '<div class="' + cls + '"><span class="dnum">' + d + '</span></div>';
    }
    grid.innerHTML = html;

    const inMonth = data.workouts.filter(w => w.date.startsWith(monthKey(y, m)));
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6);
    const weekISO = weekAgo.getFullYear() + '-' + String(weekAgo.getMonth() + 1).padStart(2, '0') + '-' + String(weekAgo.getDate()).padStart(2, '0');
    const lastWeek = new Set(data.workouts.filter(w => w.date >= weekISO && w.date <= today).map(w => w.date)).size;
    const monthDays = new Set(inMonth.map(w => w.date)).size;
    const weeksInMonth = days / 7;
    document.getElementById('stats').innerHTML =
      '<div class="stat"><b>' + monthDays + '</b><span>gym days in ' + MONTH_NAMES[m] + '</span></div>' +
      '<div class="stat"><b>' + (monthDays / weeksInMonth).toFixed(1) + '</b><span>per week in ' + MONTH_NAMES[m] + '</span></div>' +
      '<div class="stat"><b>' + lastWeek + '</b><span>in the last 7 days</span></div>' +
      '<div class="stat"><b>' + data.workouts.length + '</b><span>workouts logged in total</span></div>';
    document.getElementById('legend').innerHTML = GROUP_ORDER.filter(g => g !== 'other').map(g => '<span><i style="background:' + GROUPS[g].color + '"></i>' + GROUPS[g].label + '</span>').join('') +
      '<span class="dgym">' + (mode === 'split' ? 'Each square is split by how many sets went to each muscle group.' : 'Each square is one color mixed from the muscle groups trained.') + '</span>';
    renderDetail();
  }

  function renderDetail() {
    if (!data.workouts.length) {
      detail.innerHTML = '<p class="lead" style="margin:0">No workouts yet. <a href="import.html">Import your notes</a> or <a href="log.html">log a workout</a>.</p>';
      return;
    }
    const list = selected ? data.workouts.filter(w => w.date === selected) : [];
    if (!list.length) { detail.innerHTML = '<p class="lead" style="margin:0">Click a gym day to see that workout.</p>'; return; }
    detail.innerHTML = list.map(w => {
      const info = dayInfo(data, w);
      const exs = w.exercises.map(ex => '<li>' + groupTag(muscleOf(data, ex.name)) + ' <b>' + esc(canon(data, ex.name)) + '</b>' +
        (ex.warmup ? ' <span class="dgym">(' + esc(ex.warmup) + ')</span>' : '') +
        '<div class="setline">' + realSets(ex).map(setText).map(esc).join(' &nbsp;|&nbsp; ') + '</div></li>').join('');
      return '<div style="margin-bottom:18px"><h3>' + esc(info.label) + '</h3>' +
        '<div class="dgym" style="font-size:14px">' + fmtDate(w.date, true) + (w.gym === 'College' ? ' · <span class="gympill">College</span>' : '') + (w.note ? ' · note: ' + esc(w.note) : '') + '</div>' +
        '<ul class="exlist">' + exs + '</ul>' +
        '<div class="actions"><a class="btn small" href="log.html?edit=' + w.id + '">Edit</a>' +
        '<button class="btn danger small" data-del="' + w.id + '">Delete</button></div></div>';
    }).join('');
  }

  grid.addEventListener('click', e => {
    const cell = e.target.closest('[data-date]');
    if (!cell) return;
    selected = cell.dataset.date;
    render();
    detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  detail.addEventListener('click', e => {
    const b = e.target.closest('[data-del]');
    if (!b || !confirm('Delete this workout? This can\'t be undone.')) return;
    data.workouts = data.workouts.filter(w => w.id !== b.dataset.del);
    saveData(data);
    render();
  });
  document.getElementById('prevMonth').onclick = () => { m--; if (m < 0) { m = 11; y--; } render(); };
  document.getElementById('nextMonth').onclick = () => { m++; if (m > 11) { m = 0; y++; } render(); };
  document.getElementById('modeSplit').onclick = () => { mode = 'split'; localStorage.setItem('liftlog.calmode', mode); render(); };
  document.getElementById('modeBlend').onclick = () => { mode = 'blend'; localStorage.setItem('liftlog.calmode', mode); render(); };
  render();
}

/* =====================================================================
   IMPORT & EXERCISES
   ===================================================================== */
function initImport() {
  let parsed = null; // { workouts, problems }
  const reviewBlock = document.getElementById('reviewBlock');
  const reviewList = document.getElementById('reviewList');

  document.getElementById('readBtn').onclick = () => {
    const text = document.getElementById('notesInput').value;
    const year = parseInt(document.getElementById('yearInput').value, 10) || new Date().getFullYear();
    const r = parseNotes(text, year);
    const out = document.getElementById('importMsg');
    if (!r.workouts.length) {
      out.innerHTML = msgHTML('I couldn\'t find any workouts. Each day needs to start with a date like "Nov 16:".', true);
      reviewBlock.hidden = true; return;
    }
    r.workouts.forEach(w => {
      w.dup = data.workouts.some(x => x.date === w.date);
      w.include = !w.dup;
    });
    r.workouts.sort((a, b) => a.date.localeCompare(b.date));
    parsed = r;
    const flagged = r.workouts.reduce((n, w) => n + w.exercises.reduce((k, ex) => k + ex.sets.filter(s => s.flag).length, 0), 0);
    out.innerHTML = msgHTML('Found ' + r.workouts.length + ' workouts' + (flagged ? ', with ' + flagged + ' set' + (flagged > 1 ? 's' : '') + ' to check' : '') + '. Look them over below, then save.');
    renderReview();
    reviewBlock.hidden = false;
    reviewBlock.scrollIntoView({ behavior: 'smooth' });
  };

  function renderReview() {
    let html = '';
    if (parsed.problems.length) {
      html += '<div class="problems"><b>Lines I couldn\'t read</b> (they won\'t be saved):<ul>' +
        parsed.problems.map(p => '<li><code>' + esc(p.line) + '</code> · ' + esc(p.why) + '</li>').join('') + '</ul></div>';
    }
    html += parsed.workouts.map((w, wi) => {
      const info = dayInfo(data, w);
      const nSets = w.exercises.reduce((n, ex) => n + ex.sets.length, 0);
      const nFlag = w.exercises.reduce((n, ex) => n + ex.sets.filter(s => s.flag).length, 0);
      const exHTML = w.exercises.map((ex, ei) => '<div style="margin:10px 0 0">' + groupTag(muscleOf(data, ex.name)) + ' <b>' + esc(canon(data, ex.name)) + '</b>' +
        (canon(data, ex.name) !== ex.name ? ' <span class="variants">(written "' + esc(ex.name) + '")</span>' : '') +
        (ex.warmup ? ' <span class="variants">· ' + esc(ex.warmup) + '</span>' : '') +
        '<table class="sets"><thead><tr><th>Set</th><th>Weight</th><th>Reps</th><th>RIR</th><th>Your note said</th><th></th></tr></thead><tbody>' +
        ex.sets.map((s, si) => '<tr class="' + (s.flag ? 'flagged' : '') + '" data-w="' + wi + '" data-e="' + ei + '" data-s="' + si + '">' +
          '<td><b>' + (si + 1) + '</b></td>' +
          '<td><input type="number" step="0.5" data-f="weight" value="' + (s.weight ?? '') + '"></td>' +
          '<td><input type="number" data-f="reps" value="' + (s.reps ?? '') + '"></td>' +
          '<td><input class="rir" data-f="rir" value="' + esc(s.rir) + '"></td>' +
          '<td class="variants">' + esc(s.raw || '(empty)') + ' <span class="flagnote">' + esc(s.flag) + '</span></td>' +
          '<td><button class="iconbtn" data-act="del-set" aria-label="Delete set">✕</button></td></tr>').join('') +
        '</tbody></table></div>').join('');
      return '<div class="review-card' + (w.include ? '' : ' skipped') + '">' +
        '<div class="review-head"><label><input type="checkbox" data-inc="' + wi + '"' + (w.include ? ' checked' : '') + '> <b>' +
        fmtDate(w.date, true) + '</b></label> <span class="labelpill">' + esc(info.label) + '</span>' +
        '<select data-gym="' + wi + '" aria-label="Gym">' + gymOptions(w.gym) + '</select>' +
        '<span class="variants">' + w.exercises.length + ' exercises · ' + nSets + ' sets</span>' +
        (nFlag ? '<span class="flagnote">' + nFlag + ' to check</span>' : '') +
        (w.dup ? '<span class="flagnote">You already have a workout on this date</span>' : '') +
        '</div><details' + (nFlag ? ' open' : '') + '><summary>Show sets</summary>' + exHTML + '</details></div>';
    }).join('');
    reviewList.innerHTML = html;
  }

  reviewList.addEventListener('input', e => {
    const t = e.target, tr = t.closest('tr[data-w]');
    if (!tr || !t.dataset.f) return;
    const s = parsed.workouts[+tr.dataset.w].exercises[+tr.dataset.e].sets[+tr.dataset.s];
    if (t.dataset.f === 'weight') s.weight = numOrNull(t.value);
    if (t.dataset.f === 'reps') { const r = parseInt(t.value, 10); s.reps = isNaN(r) ? null : r; s.repsText = ''; }
    if (t.dataset.f === 'rir') s.rir = t.value.trim();
    const missing = [];
    if (s.weight == null) missing.push('weight');
    if (s.reps == null) missing.push('reps');
    s.flag = missing.length ? 'Missing ' + missing.join(' and ') : '';
    tr.classList.toggle('flagged', !!s.flag);
    tr.querySelector('.flagnote').textContent = s.flag;
  });
  reviewList.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.inc) { parsed.workouts[+t.dataset.inc].include = t.checked; t.closest('.review-card').classList.toggle('skipped', !t.checked); }
    if (t.dataset.gym) parsed.workouts[+t.dataset.gym].gym = t.value;
  });
  reviewList.addEventListener('click', e => {
    const b = e.target.closest('[data-act="del-set"]');
    if (!b) return;
    const tr = b.closest('tr');
    parsed.workouts[+tr.dataset.w].exercises[+tr.dataset.e].sets.splice(+tr.dataset.s, 1);
    renderReview();
  });

  document.getElementById('saveImportBtn').onclick = () => {
    const keep = parsed.workouts.filter(w => w.include);
    keep.forEach(w => {
      const clean = {
        id: uid(), date: w.date, gym: w.gym, type: null, note: w.note,
        exercises: w.exercises.map(ex => ({
          name: ex.name, warmup: ex.warmup,
          sets: ex.sets.filter(s => s.weight != null || s.reps != null).map(s => ({ weight: s.weight, perDB: s.perDB, reps: s.reps, repsText: s.repsText, rir: s.rir, note: s.note }))
        })).filter(ex => ex.sets.length)
      };
      clean.exercises.forEach(ex => registerName(data, ex.name));
      data.workouts.push(clean);
    });
    saveData(data);
    parsed = null;
    reviewBlock.hidden = true;
    document.getElementById('notesInput').value = '';
    document.getElementById('importMsg').innerHTML = msgHTML('Saved ' + keep.length + ' workout' + (keep.length === 1 ? '' : 's') + '. <a href="calendar.html">See them on the calendar →</a>');
    renderExercises();
    window.scrollTo(0, 0);
  };
  document.getElementById('cancelImportBtn').onclick = () => { parsed = null; reviewBlock.hidden = true; document.getElementById('importMsg').innerHTML = ''; };

  /* ---- exercises table ---- */
  const exTable = document.getElementById('exTable');
  function renderExercises() {
    const names = allExerciseNames(data);
    if (!names.length) { exTable.innerHTML = '<p class="lead" style="margin:0">No exercises yet. Import your notes or log a workout.</p>'; return; }
    const rows = names.map(n => {
      const used = data.workouts.filter(w => w.exercises.some(ex => canon(data, ex.name) === n));
      const variants = [...new Set(data.workouts.flatMap(w => w.exercises.map(ex => cleanName(ex.name))).filter(r => canon(data, r) === n && r !== n))];
      const g = muscleOf(data, n);
      return '<tr data-name="' + esc(n) + '"><td><b>' + esc(n) + '</b>' + (variants.length ? '<div class="variants">Also written: ' + variants.map(esc).join(', ') + '</div>' : '') + '</td>' +
        '<td>' + used.length + '</td>' +
        '<td><select data-muscle aria-label="Muscle group for ' + esc(n) + '">' + GROUP_ORDER.map(k => '<option value="' + k + '"' + (k === g ? ' selected' : '') + '>' + GROUPS[k].label + '</option>').join('') + '</select></td>' +
        '<td><select data-merge aria-label="Merge ' + esc(n) + ' into"><option value="">—</option>' + names.filter(x => x !== n).map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('') + '</select></td></tr>';
    }).join('');
    exTable.innerHTML = '<table class="extable"><thead><tr><th>Exercise</th><th>Workouts</th><th>Muscle group</th><th>Same exercise as…</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }
  exTable.addEventListener('change', e => {
    const tr = e.target.closest('tr[data-name]');
    if (!tr) return;
    const name = tr.dataset.name;
    if (e.target.matches('[data-muscle]')) { data.muscles[name] = e.target.value; saveData(data); }
    if (e.target.matches('[data-merge]') && e.target.value) {
      if (confirm('Merge "' + name + '" into "' + e.target.value + '"? Their history will show as one exercise.')) {
        mergeNames(data, name, e.target.value); saveData(data);
      }
      renderExercises();
    }
  });
  renderExercises();

  /* ---- backup ---- */
  const bmsg = document.getElementById('backupMsg');
  document.getElementById('exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'liftlog-backup-' + todayISO() + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('restoreInput').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(txt => {
      const d = JSON.parse(txt);
      if (!d || !Array.isArray(d.workouts)) throw new Error('bad');
      if (!confirm('Replace everything here with the ' + d.workouts.length + ' workouts in this backup?')) return;
      data = { workouts: d.workouts, aliases: d.aliases || {}, muscles: d.muscles || {} };
      saveData(data); renderExercises();
      bmsg.innerHTML = msgHTML('Restored ' + d.workouts.length + ' workouts.');
    }).catch(() => { bmsg.innerHTML = msgHTML('That file isn\'t a Lift Log backup.', true); });
    e.target.value = '';
  };
  document.getElementById('wipeBtn').onclick = () => {
    if (!confirm('Delete ALL workouts saved in this browser? Download a backup first if you might want them.')) return;
    data = { workouts: [], aliases: {}, muscles: {} };
    saveData(data); saveDraft(null); renderExercises();
    bmsg.innerHTML = msgHTML('All data deleted.');
  };
}

/* ---------- start the right page ---------- */
({ log: initLog, calendar: initCalendar, import: initImport })[document.body.dataset.page]?.();
