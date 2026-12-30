/* =====================================================================
   app.js · Lift Log page logic
   Each page has <body data-page="...">; the matching init runs below.
   Needs core.js loaded first.
   ===================================================================== */

let data = loadData();
{ const t = tidyData(data); if (autoMerge(data) || t) saveData(data); }

function groupTag(g) { return '<span class="grouptag" style="--g:' + GROUPS[g].color + '">' + GROUPS[g].label + '</span>'; }
function gymOptions(sel, more) { const l = gymsOf(data).slice(); (more || []).concat(sel || []).forEach(g => { if (g && !l.includes(g)) l.push(g); }); return l.map(g => '<option' + (g === sel ? ' selected' : '') + '>' + esc(g) + '</option>').join(''); }
function msgHTML(text, bad) { return '<p class="msg' + (bad ? ' bad' : '') + '">' + text + '</p>'; }
function lastGymUsed() { const w = sortedWorkouts(data)[0]; return w ? w.gym : mainGym(data); }
function numOrNull(v) { const n = parseFloat(v); return isNaN(n) ? null : n; }

/* =====================================================================
   LOG A WORKOUT
   ===================================================================== */
function preferredGym() { const g = localStorage.getItem('liftlog.gym'); return g && gymsOf(data).includes(g) ? g : (gymsOf(data).includes(lastGymUsed()) ? lastGymUsed() : mainGym(data)); }
/* one button per gym; with a single gym just its name. editable adds the "Edit gyms" link */
function gymSwitch(sel, list, editable) {
  list = list || gymsOf(data);
  const edit = editable ? ' <button type="button" class="linkbtn gymeditbtn" data-act="gyms">Edit gyms</button>' : '';
  if (list.length < 2) return '<div class="gymone"><span class="gymname">' + esc(list[0] || sel) + '</span>' + edit + '</div>';
  return '<div class="gymrow"><div class="seg" role="group" aria-label="Gym">' + list.map(g =>
    '<button type="button" data-gym="' + esc(g) + '" aria-pressed="' + (g === sel) + '">' + esc(g) + '</button>').join('') + '</div>' + edit + '</div>';
}
/* add, rename, reorder and remove gyms; renaming moves every workout logged there */
function gymEditorHTML() {
  const list = gymsOf(data);
  const rows = list.map((g, i) => {
    const n = data.workouts.filter(w => w.gym === g).length;
    return '<li><input data-gymname="' + i + '" value="' + esc(g) + '" maxlength="24" aria-label="Gym name">' +
      '<span class="variants">' + (i === 0 ? 'Main gym · ' : '') + n + ' workout' + (n === 1 ? '' : 's') + '</span>' +
      (i > 0 ? '<button type="button" class="linkbtn" data-act="gym-main" data-i="' + i + '">Make main</button>' : '') +
      (list.length > 1 && !n ? '<button type="button" class="linkbtn danger" data-act="gym-del" data-i="' + i + '">Remove</button>' : '') + '</li>';
  }).join('');
  return '<div class="gymedit"><p class="hint">Different gyms have different machines, so each lift is only compared within the same gym. Your main gym is the default; others get a tag on the calendar.</p>' +
    '<ul>' + rows + '</ul>' +
    '<div class="addex"><input id="newGym" maxlength="24" placeholder="New gym name" aria-label="New gym name">' +
    '<button type="button" class="btn ghost" data-act="gym-add">+ Add gym</button></div>' +
    '<p class="msg" id="gymMsg" hidden></p>' +
    '<button type="button" class="btn" data-act="gyms">Done</button></div>';
}
function renameGym(from, to) {
  to = String(to || '').trim().slice(0, 24);
  if (!to || to === from) return to ? '' : 'A gym needs a name.';
  if (gymsOf(data).some(g => g.toLowerCase() === to.toLowerCase() && g !== from)) return 'You already have a gym called ' + to + '.';
  data.gyms = gymsOf(data).map(g => g === from ? to : g);
  data.workouts.forEach(w => { if (w.gym === from) w.gym = to; });
  if (localStorage.getItem('liftlog.gym') === from) localStorage.setItem('liftlog.gym', to);
  saveData(data);
  return '';
}

function initLog() {
  const root = document.getElementById('logApp');
  let draft = loadDraft();
  let flash = '';
  let startGym = preferredGym();
  let gymEdit = false;
  let pasteMsg = '';
  function gymMsg(t) { const m = document.getElementById('gymMsg'); if (m) { m.textContent = t; m.hidden = false; m.className = 'msg bad'; } }

  if (draft && draft.id && !data.workouts.some(w => w.id === draft.id)) { draft = null; saveDraft(null); }

  const params = new URLSearchParams(location.search);
  const editId = params.get('edit');
  if (editId) {
    const w = data.workouts.find(x => x.id === editId);
    if (w && (!draft || draft.id === editId || confirm('You have an unsaved workout in progress. Replace it with this one?'))) {
      draft = workoutToDraft(w);
      saveDraft(draft);
    }
    history.replaceState(null, '', 'log.html');
  }
  // a long-press shortcut on the app icon (log.html?start=Chest) opens straight into that day,
  // unless a workout is already in progress, which is shown instead so nothing is lost
  let startType = params.get('start');
  if (startType) {
    history.replaceState(null, '', 'log.html');
    if (!DAY_TYPES.includes(startType) || draft) startType = null;
  }

  function workoutToDraft(w) {
    return {
      id: w.id, date: w.date, gym: w.gym, type: w.type || null, note: w.note || '', cardio: w.cardio || '',
      exercises: w.exercises.map(ex => ({
        name: canon(data, ex.name), warmup: ex.warmup || '',
        sets: ex.sets.map(s => ({
          weight: s.weight == null ? '' : String(s.weight), reps: s.reps == null ? '' : String(s.reps), rir: s.rir || '',
          perDB: !!s.perDB, note: s.note || '', comment: s.comment || '', repsText: s.repsText || ''
        }))
      }))
    };
  }
  function blankSet() { return { weight: '', reps: '', rir: '', perDB: false, note: '', repsText: '' }; }
  function isDone(s) { return !s.planned && s.weight !== '' && s.reps !== ''; }
  function plannedSet(t) {
    return Object.assign(blankSet(), { weight: t.weight == null ? '' : String(t.weight), reps: t.reps == null ? '' : String(t.reps), perDB: !!t.perDB, planned: true });
  }
  const untouched = ex => ex.sets.every(s => s.planned || (s.weight === '' && s.reps === '' && s.rir === ''));

  /* fill in today's targets for every exercise, in order, so fatigue from what
     comes before each one is counted. Sets already logged are never changed. */
  function retarget() {
    let before = 0;
    draft.exercises.forEach(ex => {
      const sg = ex.name.trim() ? suggestFor(data, historyName(data, ex.name), draft.gym, draft.date, draft.id, before) : null;
      ex.sug = sg ? { mode: sg.mode, note: sg.note } : null;
      if (sg) {
        if (untouched(ex) && ex.sets.length <= sg.targets.length + 1) ex.sets = sg.targets.map(plannedSet);
        else ex.sets.forEach((s, j) => { if (s.planned && sg.targets[j]) Object.assign(s, plannedSet(sg.targets[j])); });
      } else {
        // swapped to an exercise with no history here: don't carry the old exercise's numbers over
        ex.sets.forEach(s => { if (s.planned) Object.assign(s, { weight: '', reps: '', rir: '' }); });
      }
      before += ex.sets.length;
    });
  }

  /* last time at this gym; if never done here, the other gym's numbers for reference only */
  function history_(name) {
    if (!name.trim()) return { last: null, ref: null };
    name = historyName(data, name);
    const last = lastPerformance(data, name, draft.gym, draft.date, draft.id);
    const ref = last || refPerformance(data, name, draft.gym, draft.date, draft.id);
    return { last, ref };
  }

  /* your last workout of a day type, as blank exercises ready for today's targets */
  function templateFor(type, gym, date, sameGym) {
    const tpl = type ? lastOfType(data, type, gym, date, sameGym) : null;
    return tpl ? tpl.exercises.filter(ex => realSets(ex).length).map(ex => ({
      name: canon(data, ex.name),
      sets: realSets(ex).map(s => Object.assign(blankSet(), { perDB: !!s.perDB }))
    })) : [];
  }
  /* a new workout's day or gym changed: load that day's exercises (from that gym if
     sameGym), keeping anything already done. Saved workouts are never rewritten. */
  function reloadTemplate(sameGym) {
    if (draft.id || !draft.type) return;
    const tpl = templateFor(draft.type, draft.gym, draft.date, sameGym);
    if (sameGym && !tpl.length) return; // nothing logged at this gym yet: keep the list
    const kept = draft.exercises.filter(ex => ex.name.trim() && ex.sets.some(isDone));
    const have = new Set(kept.map(ex => canon(data, ex.name)));
    draft.exercises = kept.concat(tpl.filter(ex => !have.has(ex.name)));
  }
  function startDraft(type, date, gym) {
    pasteMsg = '';
    draft = { id: null, date: date, gym: gym, type: type || null, exercises: templateFor(type, gym, date) };
    retarget();
    saveDraft(draft);
    render();
    window.scrollTo(0, 0);
  }

  /* draft -> saved workout shape (only sets with a number in them) */
  function draftToWorkout(d) {
    return {
      id: d.id || uid(), date: d.date, gym: d.gym, type: d.type || null, note: d.note || '', cardio: d.cardio || '',
      exercises: d.exercises.filter(ex => ex.name.trim()).map(ex => ({
        name: cleanName(ex.name), warmup: ex.warmup || '',
        sets: ex.sets.filter(s => !s.planned).map(s => {
          const reps = s.reps === '' ? null : parseInt(s.reps, 10);
          const keepText = s.repsText && reps === parseInt(s.repsText.replace(/[~><]/g, ''), 10);
          return {
            weight: numOrNull(s.weight), perDB: !!s.perDB, reps: isNaN(reps) ? null : reps,
            repsText: keepText ? s.repsText : '', rir: String(s.rir || '').trim(), note: s.note || '', comment: s.comment || ''
          };
        }).filter(s => s.weight != null || s.reps != null)
      })).filter(ex => ex.sets.length)
    };
  }

  let startDateVal = '';
  function render() {
    const sd = document.getElementById('startDate');
    if (sd) startDateVal = sd.value; // keep a picked date when the screen redraws
    root.innerHTML = draft ? editorHTML() : startHTML();
  }

  function dayButtonsHTML() {
    const goal = weekGoal(data, weekStart(todayISO()));
    const onDate = startDateVal || todayISO();
    return DAY_TYPES.map(t => {
      const due = goal.need.includes(t) && !goal.hit[t];
      const last = lastOfType(data, t, startGym, onDate);
      const sub = last ? 'Last: ' + fmtDate(last.date) + (last.gym !== startGym ? ' (' + last.gym + ')' : '') + ' · ' + last.exercises.length + ' exercises' : 'No history yet';
      return '<button class="daybtn' + (due ? ' due' : '') + '" data-act="start" data-type="' + t + '">' + dayName(t) + (due ? '<em>Due this week</em>' : '') + '<small>' + esc(sub) + '</small></button>';
    }).join('') +
      '<button class="daybtn plain" data-act="start" data-type="">Empty workout<small>Start from nothing</small></button>';
  }
  function startHTML() {
    const recent = sortedWorkouts(data).slice(0, 5).map(w =>
      '<li><a href="calendar.html?date=' + w.date + '">' + fmtDate(w.date) + '</a> · ' + esc(dayInfo(data, w).label) +
      (isMainGym(data, w.gym) ? '' : ' ' + gymPill(data, w.gym)) + '</li>'
    ).join('');
    return flash +
      '<section class="block"><h2>Start a workout</h2>' +
      '<p class="lead">Pick a day. Your last one loads, with last time\'s numbers beside every set.</p>' +
      (data.workouts.length ? weekGoalHTML(data) : '') +
      '<div class="row">' +
      '<label class="field">Date <input type="date" id="startDate" value="' + (startDateVal || todayISO()) + '"></label>' +
      '<div class="field">Gym ' + gymSwitch(startGym, null, true) + '</div>' +
      '</div>' + (gymEdit ? gymEditorHTML() : '') +
      '<div class="daybtns">' + dayButtonsHTML() + '</div>' +
      (data.workouts.length ? '' : '<p class="msg warn">No history yet. <a href="import.html">Import your notes</a> first so "last time" numbers show up.</p>') +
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
    const typeOpts = ['<option value="">Auto</option>'].concat(DAY_TYPES.map(t => '<option value="' + t + '"' + (draft.type === t ? ' selected' : '') + '>' + dayName(t) + '</option>')).join('');
    const cards = draft.exercises.map((ex, i) => exCardHTML(ex, i)).join('');
    const mine = allExerciseNames(data);
    const seen = new Set(mine.map(n => n.toLowerCase()));
    const known = (typeof EXERCISE_DB !== 'undefined' ? EXERCISE_DB : []).flatMap(e => e.names).filter(n => !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
    const names = mine.concat(known).map(n => '<option value="' + esc(n) + '">').join('');
    const c = counts();
    return '<section class="block editor">' +
      '<div class="wo-head"><h2 style="margin:0">' + (draft.id ? 'Editing workout' : draft.date === todayISO() ? 'Today\'s workout' : 'Workout on ' + fmtDate(draft.date)) + '</h2>' +
      '<div class="row">' +
      '<label class="field">Date <input type="date" data-d="date" value="' + draft.date + '"></label>' +
      '<label class="field">Day <select data-d="type">' + typeOpts + '</select></label>' +
      '<div class="field">Gym ' + gymSwitch(draft.gym, null, true) + '</div>' +
      '</div></div>' + (gymEdit ? gymEditorHTML() : '') +
      suggestHTML() +
      '<p class="hint">' + (draft.id ? 'Change anything, then save.' : 'Targets are filled in. Tap <b>✓</b> when you hit a set, or type what you actually did. Only finished sets are saved.') + '</p>' +
      '<datalist id="exNames">' + names + '</datalist>' +
      (cards || '<p class="lead" style="margin-top:16px">No exercises yet. Add one below.</p>') +
      '<div class="addex"><input list="exNames" id="newExName" placeholder="Add an exercise…" aria-label="Exercise name">' +
      '<button class="btn ghost" data-act="add-ex">+ Add</button></div>' +
      '<details class="pastebox"' + (pasteMsg ? ' open' : '') + '><summary>Paste or type from your notes</summary>' +
      '<textarea id="pasteNotes" rows="4" placeholder="Bench Press 165x8, 175x6 RIR 0&#10;Pec Deck: 130 for 12; 145 for 8&#10;Incline DB Press&#10;SET 1; 55s for 10 reps RIR 1"></textarea>' +
      '<div class="row"><button type="button" class="btn ghost" data-act="paste">Add to workout</button>' + (pasteMsg ? '<span class="variants" id="pasteMsg">' + pasteMsg + '</span>' : '') + '</div>' +
      '<p class="hint">Write it like your notes: an exercise name, then its sets (<code>135x8 RIR 1</code>). Pasted sets count as done.</p></details>' +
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

  function suggestHTML() {
    if (draft.id) return '';
    const list = suggestExercises(data, draft);
    if (!list.length) return '';
    const open = draft.sugOpen != null ? draft.sugOpen : !matchMedia('(max-width: 760px)').matches;
    const btn = x => x.kind === 'add' ? '<button class="btn small" data-act="sg-add" data-name="' + esc(x.name) + '">+ Add</button>'
      : x.kind === 'set' ? '<button class="btn small" data-act="sg-set" data-i="' + x.index + '">+1 set</button>'
      : x.kind === 'order' ? '<button class="btn small" data-act="sg-move" data-i="' + x.index + '" data-to="' + x.to + '">Move up</button>'
      : '<button class="btn small" data-act="sg-swap" data-i="' + x.index + '" data-name="' + esc(x.name) + '">Swap</button>';
    const title = x => x.kind === 'add' ? 'Add <b>' + esc(x.name) + '</b>' + (x.known ? '' : ' <span class="dim">(new for you)</span>')
      : x.kind === 'set' ? 'Add a set to <b>' + esc(x.name) + '</b>'
      : x.kind === 'order' ? 'Do <b>' + esc(x.name) + '</b> ' + (x.to === 0 ? 'first' : 'right after ' + esc(x.after))
      : 'Swap <b>' + esc(x.from) + '</b> for <b>' + esc(x.name) + '</b>';
    return '<details class="suggest"' + (open ? ' open' : '') + '><summary class="sg-head"><b>Suggested for today</b> <span class="sg-count">' + list.length + '</span>' +
      '<span class="dim sg-sub">based on your past 7 days</span></summary>' +
      list.map(x => '<div class="sg-item"><div><div class="sg-title">' + title(x) + '</div><div class="sg-why">' + esc(x.why) + '</div></div>' + btn(x) + '</div>').join('') +
      '</details>';
  }

  function exCardHTML(ex, i) {
    const g = muscleOf(data, ex.name || 'x');
    const h = history_(ex.name);
    const isRef = !h.last && h.ref;
    let lastLine = '';
    const asName = ex.name.trim() ? historyName(data, ex.name) : '';
    const as = asName && asName !== canon(data, ex.name) ? ' (your ' + esc(asName) + ')' : '';
    if (h.last) lastLine = 'Last time' + as + (isMainGym(data, draft.gym) ? '' : ' at ' + esc(draft.gym)) + ': ' + fmtDate(h.last.workout.date);
    else if (isRef) lastLine = 'First time at ' + esc(draft.gym) + '. Showing ' + esc(h.ref.workout.gym) + ' numbers from ' + fmtDate(h.ref.workout.date) + ' for reference (different machines).';
    else if (ex.name.trim()) lastLine = 'First time doing this. Nothing to compare yet.';
    const refSets = h.ref ? realSets(h.ref.ex) : [];
    const rows = ex.sets.map((s, j) => {
      const ls = refSets[j];
      const cmp = isRef || !isDone(s) ? null : compareSet(s.weight, s.reps, ls, s.rir);
      return '<tr data-set="' + j + '" class="' + (isDone(s) ? 'done' : s.planned ? 'planned' : '') + '"><td class="setno">' + (j + 1) + '</td>' +
        '<td>' + (ls ? '<button type="button" class="usebtn' + (isRef ? ' ref' : '') + '" data-act="use" title="Copy these numbers">' + (t => { const i = t.indexOf(' · '); return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<small>' + esc(t.slice(i + 3)) + '</small>'; })(setText(ls)) + '</button>' : '<span class="dim">—</span>') +
        '<div class="cmp cmp-m">' + (cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : '') + '</div></td>' +
        '<td><input type="number" inputmode="decimal" step="0.5" data-f="weight" value="' + esc(s.weight) + '" placeholder="lb" aria-label="Set ' + (j + 1) + ' weight"></td>' +
        '<td><input type="number" inputmode="numeric" data-f="reps" value="' + esc(s.reps) + '" placeholder="reps" aria-label="Set ' + (j + 1) + ' reps"></td>' +
        '<td><input class="rir" data-f="rir" value="' + esc(s.rir) + '" placeholder="RIR" aria-label="Set ' + (j + 1) + ' reps in reserve"></td>' +
        '<td class="cmp">' + (cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : '') + '</td>' +
        '<td class="setbtns"><button class="checkbtn" data-act="check" aria-label="Set ' + (j + 1) + ' done" aria-pressed="' + isDone(s) + '">✓</button>' +
        '<button class="iconbtn quiet" data-act="del-set" aria-label="Delete set ' + (j + 1) + '">✕</button></td></tr>';
    }).join('');
    return '<div class="excard" data-ex="' + i + '">' +
      '<div class="excard-head"><input class="exname" list="exNames" value="' + esc(ex.name) + '" aria-label="Exercise name">' + groupTag(g) +
      '<span class="exbtns"><button class="iconbtn quiet" data-act="up" aria-label="Move up">↑</button><button class="iconbtn quiet" data-act="down" aria-label="Move down">↓</button>' +
      '<button class="iconbtn quiet" data-act="del-ex" aria-label="Remove exercise">✕</button></span></div>' +
      (lastLine ? '<p class="lastline">' + esc(lastLine) + '</p>' : '') +
      (ex.sug ? '<p class="target t-' + ex.sug.mode + '"><b>Today:</b> ' + esc(ex.sug.note) + '</p>' : '') +
      '<table class="sets"><thead><tr><th>Set</th><th>Last time</th><th>Weight</th><th>Reps</th><th>RIR</th><th></th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<button class="linkbtn" data-act="add-set">+ Add set</button>' +
      '</div>';
  }

  function refreshRow(i, j) {
    const ex = draft.exercises[i], s = ex.sets[j];
    const tr = root.querySelector('[data-ex="' + i + '"] tr[data-set="' + j + '"]');
    if (!tr) return;
    const h = history_(ex.name);
    const cmp = h.last && isDone(s) ? compareSet(s.weight, s.reps, realSets(h.last.ex)[j], s.rir) : null;
    tr.querySelectorAll('.cmp').forEach(el => { el.innerHTML = cmp ? '<span class="badge ' + cmp.cls + '">' + cmp.text + '</span>' : ''; });
    tr.classList.toggle('done', isDone(s));
    tr.classList.toggle('planned', !!s.planned && !isDone(s));
    const ck = tr.querySelector('.checkbtn'); if (ck) ck.setAttribute('aria-pressed', isDone(s));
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
      const set = draft.exercises[i].sets[j];
      const wasDone = isDone(set);
      set[t.dataset.f] = t.value;
      // typing what you did counts the set as done; a ✓ right after that confirms it instead of undoing it
      set.planned = false;
      if (!wasDone && isDone(set)) set.typed = true;
      saveDraft(draft);
      refreshRow(i, j);
    } else if (t.classList.contains('exname') && card) {
      draft.exercises[+card.dataset.ex].name = t.value;
      saveDraft(draft);
    }
  });

  /* Enter jumps to the next box */
  root.addEventListener('toggle', e => {
    if (draft && e.target.classList && e.target.classList.contains('suggest')) { draft.sugOpen = e.target.open; saveDraft(draft); }
  }, true);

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
    const t = e.target;
    if (t.dataset.gymname !== undefined) {
      const from = gymsOf(data)[+t.dataset.gymname];
      const err = renameGym(from, t.value);
      if (err) { t.value = from; gymMsg(err); return; }
      const to = gymsOf(data)[+t.dataset.gymname];
      if (startGym === from) startGym = to;
      if (draft && draft.gym === from) { draft.gym = to; saveDraft(draft); }
      render(); return;
    }
    if (t.id === 'startDate') { // "Last:" on each day follows the picked date
      startDateVal = t.value;
      root.querySelector('.daybtns').innerHTML = dayButtonsHTML();
      return;
    }
    if (!draft) return;
    if (t.classList.contains('exname')) { retarget(); saveDraft(draft); render(); return; }
    if (t.dataset.d) {
      draft[t.dataset.d] = t.value || (t.dataset.d === 'type' ? null : t.value);
      // switching the day on a new workout loads that day's exercises; anything you've already
      // done stays. (On a saved workout it only relabels the day.)
      if (t.dataset.d === 'type') reloadTemplate(false);
      retarget(); saveDraft(draft); render();
    }
  });

  root.addEventListener('click', e => {
    const gymBtn = e.target.closest('[data-gym]');
    if (gymBtn) {
      localStorage.setItem('liftlog.gym', gymBtn.dataset.gym);
      if (draft) {
        const changed = draft.gym !== gymBtn.dataset.gym;
        draft.gym = gymBtn.dataset.gym;
        if (changed) reloadTemplate(true); // that gym's version of this day
        retarget(); saveDraft(draft);
      } else startGym = gymBtn.dataset.gym;
      render();
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'gyms') { gymEdit = !gymEdit; render(); if (gymEdit) document.getElementById('newGym')?.focus(); return; }
    if (act === 'gym-add') {
      const input = document.getElementById('newGym');
      const name = input.value.trim().slice(0, 24);
      if (!name) { input.focus(); return; }
      if (gymsOf(data).some(g => g.toLowerCase() === name.toLowerCase())) { gymMsg('You already have a gym called ' + name + '.'); return; }
      data.gyms = gymsOf(data).concat(name); saveData(data); render(); return;
    }
    if (act === 'gym-main' || act === 'gym-del') {
      const list = gymsOf(data).slice(); const g = list.splice(+b.dataset.i, 1)[0];
      if (act === 'gym-main') list.unshift(g);
      else if (data.workouts.some(w => w.gym === g)) return;
      data.gyms = list; saveData(data);
      if (act === 'gym-del') {
        if (startGym === g) startGym = list[0];
        if (draft && draft.gym === g) { draft.gym = list[0]; saveDraft(draft); }
        if (localStorage.getItem('liftlog.gym') === g) localStorage.removeItem('liftlog.gym');
      }
      render(); return;
    }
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
      s.planned = false;
      const tr = b.closest('tr');
      tr.querySelector('[data-f="weight"]').value = s.weight;
      tr.querySelector('[data-f="reps"]').value = s.reps;
      saveDraft(draft);
      refreshRow(i, j);
      const repsBox = tr.querySelector('[data-f="reps"]');
      repsBox.focus(); repsBox.select();
      return;
    }
    if (act === 'check') {
      const tr = b.closest('[data-set]'), j = +tr.dataset.set;
      const s = draft.exercises[i].sets[j];
      if (isDone(s) && s.typed) s.typed = false;          // typed, then ✓: keep it done
      else if (isDone(s)) s.planned = true;              // ✓ on a checked set: undo
      else if (s.weight === '' || s.reps === '') { tr.querySelector(s.weight === '' ? '[data-f="weight"]' : '[data-f="reps"]').focus(); return; }
      else { s.planned = false; s.typed = false; }
      saveDraft(draft);
      refreshRow(i, j);
      return;
    }
    if (act === 'sg-add' || act === 'sg-swap') {
      const name = b.dataset.name;
      if (act === 'sg-swap') draft.exercises[+b.dataset.i] = { name, sets: [blankSet(), blankSet()] };
      else draft.exercises.push({ name, sets: [blankSet(), blankSet()] });
      retarget(); saveDraft(draft); render();
      return;
    }
    if (act === 'sg-move') {
      const from = +b.dataset.i, to = +b.dataset.to;
      draft.exercises.splice(to, 0, draft.exercises.splice(from, 1)[0]);
      retarget(); saveDraft(draft); render();
      return;
    }
    if (act === 'sg-set') {
      const ex = draft.exercises[+b.dataset.i];
      const prev = ex.sets[ex.sets.length - 1];
      ex.sets.push(prev ? Object.assign({}, prev, { rir: '', planned: true }) : blankSet());
      saveDraft(draft); render();
      return;
    }
    if (act === 'add-set') {
      const sets = draft.exercises[i].sets;
      const prev = sets[sets.length - 1];
      sets.push(Object.assign(blankSet(), { weight: prev ? prev.weight : '', perDB: prev ? prev.perDB : false, planned: !!(prev && prev.weight !== '') }));
    } else if (act === 'del-set') {
      draft.exercises[i].sets.splice(+b.closest('[data-set]').dataset.set, 1);
    } else if (act === 'del-ex') {
      if (!confirm('Remove ' + (draft.exercises[i].name || 'this exercise') + ' from this workout?')) return;
      draft.exercises.splice(i, 1);
      retarget();
    } else if (act === 'up' && i > 0) {
      draft.exercises.splice(i - 1, 0, draft.exercises.splice(i, 1)[0]);
      retarget();
    } else if (act === 'down' && i < draft.exercises.length - 1) {
      draft.exercises.splice(i + 1, 0, draft.exercises.splice(i, 1)[0]);
      retarget();
    } else if (act === 'paste') {
      const box = document.getElementById('pasteNotes');
      const r = parseNotes(quickToNotes(box.value), +draft.date.slice(0, 4), gymsOf(data));
      const exs = r.workouts.flatMap(w => w.exercises).filter(ex => ex.sets.some(s => s.weight != null || s.reps != null));
      if (!exs.length) { pasteMsg = 'Nothing to add: write an exercise and at least one set, like "Bench 165x8".'; render(); return; }
      let nSets = 0;
      exs.forEach(ex => {
        const c = canon(data, ex.name);
        const sets = ex.sets.filter(s => s.weight != null || s.reps != null).map(s => Object.assign(blankSet(), {
          weight: s.weight == null ? '' : String(s.weight), reps: s.reps == null ? '' : String(s.reps), rir: s.rir || '',
          perDB: !!s.perDB, note: s.note || '', repsText: s.repsText || '' }));
        nSets += sets.length;
        const have = draft.exercises.find(x => canon(data, x.name) === c) || draft.exercises.find(x => sameLiftName(canon(data, x.name), c));
        if (have) have.sets = have.sets.filter(isDone).concat(sets);
        else draft.exercises.push({ name: c, sets });
      });
      pasteMsg = 'Added ' + exs.length + ' exercise' + (exs.length === 1 ? '' : 's') + ' (' + nSets + ' set' + (nSets === 1 ? '' : 's') + ').';
      retarget();
    } else if (act === 'add-ex') {
      const input = document.getElementById('newExName');
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      const c = canon(data, name);
      const ref = lastPerformance(data, c, draft.gym, draft.date, draft.id) || refPerformance(data, c, draft.gym, draft.date, draft.id);
      const n = ref ? realSets(ref.ex).length : 2;
      draft.exercises.push({ name: c, sets: Array.from({ length: n }, () => Object.assign(blankSet(), { perDB: !!(ref && realSets(ref.ex)[0].perDB) })) });
      retarget();
    } else if (act === 'save') {
      const w = draftToWorkout(draft);
      if (!w.exercises.length) {
        document.getElementById('saveMsg').innerHTML = msgHTML('Enter at least one set before saving.', true);
        return;
      }
      w.exercises.forEach(ex => {
        // shorthand for one of your lifts ("bench") is saved as that lift, so its history stays in one place
        const own = historyName(data, ex.name);
        if (own !== canon(data, ex.name)) data.aliases[nameKey(ex.name)] = own;
        registerName(data, ex.name);
      });
      let beat = 0, easier = 0;
      w.exercises.forEach(ex => {
        const last = lastPerformance(data, ex.name, w.gym, w.date, w.id);
        if (!last) return;
        ex.sets.forEach((s, j) => { const c = compareSet(s.weight, s.reps, realSets(last.ex)[j], s.rir); if (c && c.easier && c.cls === 'up easier') easier++; else if (c && c.cls === 'up') beat++; });
      });
      const idx = data.workouts.findIndex(x => x.id === w.id);
      if (idx >= 0) { w.note = data.workouts[idx].note || ''; data.workouts[idx] = w; } else data.workouts.push(w);
      saveData(data);
      const skipped = draft.exercises.reduce((n, ex) => n + ex.sets.filter(x => x.planned).length, 0);
      draft = null; saveDraft(null);
      flash = msgHTML('Saved: <b>' + esc(dayInfo(data, w).label) + '</b> on ' + fmtDate(w.date) + '.' +
        (skipped ? ' ' + skipped + ' planned set' + (skipped > 1 ? 's' : '') + ' you didn\'t check off ' + (skipped > 1 ? 'weren\'t' : 'wasn\'t') + ' saved.' : '') +
        (beat ? ' You beat last time on ' + beat + ' set' + (beat > 1 ? 's' : '') + '. 💪' : '') +
        (easier ? ' ' + easier + ' set' + (easier > 1 ? 's' : '') + ' felt easier at the same numbers: hidden progress.' : '') +
        ' <a href="calendar.html?date=' + w.date + '">See it on the calendar →</a>' +
        (backupDue(data) && !account() ? '<br><span class="hint">Your workouts are only on this device. <a href="import.html#backup">Download a backup</a>' + (lastBackup() ? ' (last one ' + fmtDate(lastBackup()) + ').' : '.') + '</span>' : ''));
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

  if (startType) startDraft(startType, todayISO(), preferredGym());
  else render();
}

/* =====================================================================
   CALENDAR
   ===================================================================== */
function initCalendar() {
  const grid = document.getElementById('calGrid');
  const detail = document.getElementById('dayDetail');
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
  /* full breakdown bar + key, shown when a day is clicked */
  function breakdownHTML(counts) {
    const total = GROUP_ORDER.reduce((n, g) => n + counts[g], 0) || 1;
    const segs = splitSegments(counts);
    return '<div class="breakdown"><div class="bdbar">' + segs.map(s => '<i style="flex:' + s.share + ';background:' + GROUPS[s.group].color + '"></i>').join('') + '</div>' +
      '<div class="bdkey">' + segs.map(s => '<span><i style="background:' + GROUPS[s.group].color + '"></i>' + GROUPS[s.group].label +
        ' <b>' + counts[s.group] + ' sets</b> <em>' + Math.round(counts[s.group] / total * 100) + '%</em></span>').join('') + '</div></div>';
  }

  function render() {
    const map = byDate();
    document.getElementById('monthTitle').textContent = MONTH_NAMES[m] + ' ' + y;
    if (pick) pick.value = monthKey(y, m);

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
        const away = list.map(w => w.gym).find(g => !isMainGym(data, g));
        const color = blendColor(combinedCounts(list));
        html += '<button class="' + cls + ' has" style="--c:' + color + '" data-date="' + iso + '" aria-label="' + fmtDate(iso) + ': ' + esc(labels) + '"><span class="dnum">' + d + '</span>' +
          '<span class="dayfill"></span><span class="dlabel">' + list.map(w => { const i = dayInfo(data, w); return esc(i.primary) + i.extras.map(x => '<span class="dplus"> + ' + esc(x) + '</span>').join(''); }).join(' · ') + '</span>' + (away ? gymPill(data, away) : '') + '</button>';
      } else html += '<div class="' + cls + '"><span class="dnum">' + d + '</span></div>';
    }
    grid.innerHTML = html;

    const inMonth = data.workouts.filter(w => w.date.startsWith(monthKey(y, m)));
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6);
    const weekISO = weekAgo.getFullYear() + '-' + String(weekAgo.getMonth() + 1).padStart(2, '0') + '-' + String(weekAgo.getDate()).padStart(2, '0');
    const lastWeek = new Set(data.workouts.filter(w => w.date >= weekISO && w.date <= today).map(w => w.date)).size;
    const monthDays = new Set(inMonth.map(w => w.date)).size;
    // this month so far counts only the days gone by (at least a week), so mid-month isn't understated
    const weeksInMonth = (today.startsWith(monthKey(y, m)) ? Math.max(7, +today.slice(8, 10)) : days) / 7;
    document.getElementById('weekGoal').innerHTML = data.workouts.length ? weekGoalHTML(data) : '';
    document.getElementById('stats').innerHTML =
      '<div class="stat"><b>' + monthDays + '</b><span>gym days in ' + MONTH_NAMES[m] + '</span></div>' +
      '<div class="stat"><b>' + (monthDays / weeksInMonth).toFixed(1) + '</b><span>per week in ' + MONTH_NAMES[m] + '</span></div>' +
      '<div class="stat"><b>' + lastWeek + '</b><span>in the last 7 days</span></div>' +
      '<div class="stat"><b>' + data.workouts.length + '</b><span>workouts logged in total</span></div>';
    const z = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, other: 0 };
    const key = [['Chest', { chest: 1 }], ['Back', { back: 1 }], ['Legs', { legs: 1 }], ['Arms', { arms: 1 }], ['Shoulders', { shoulders: 1 }]];
    document.getElementById('legend').innerHTML = key.map(([n, c]) => '<span><i style="background:' + blendColor(Object.assign({}, z, c)) + '"></i>' + n + '</span>').join('') +
      '<span class="dgym">Mixed days blend the colors.</span>';
    renderDetail();
  }

  function renderDetail() {
    if (!data.workouts.length) {
      detail.innerHTML = '<p class="lead" style="margin:0">No workouts yet. <a href="import.html">Import your notes</a> or <a href="log.html">log a workout</a>.</p>';
      return;
    }
    const list = selected ? data.workouts.filter(w => w.date === selected) : [];
    if (!list.length) { detail.innerHTML = '<p class="lead" style="margin:0">Click a gym day to see its workout.</p>'; return; }
    detail.innerHTML = list.map(w => {
      const info = dayInfo(data, w);
      // each lift against your last session of it at this gym (light days aren't compared)
      const vs = ex => {
        if (w.light || isLight(w)) return '';
        const s = sessionsFor(data, ex.name, w.gym).filter(x => !x.light);
        const i = s.findIndex(x => x.date === w.date);
        if (i < 1) return '';
        const wk = Math.round(daysBetween(s[i - 1].date, w.date) / 7);
        if (daysBetween(s[i - 1].date, w.date) >= BREAK_DAYS) return '<span class="vsprev flat">back from ' + wk + ' wk off</span>';
        const d = s[i].e1rm - s[i - 1].e1rm;
        // same numbers but more reps left in the tank: hidden progress
        if (d > -2 && d < 2 && easierSets(s[i - 1], s[i])) return '<span class="vsprev easier" data-prev="' + fmtDate(s[i - 1].date) + '">◆ easier</span>';
        return '<span class="vsprev ' + (d >= 2 ? 'up' : d <= -2 ? 'down' : 'flat') + '" data-prev="' + fmtDate(s[i - 1].date) + '">' + (d >= 2 ? '▲ ' + d : d <= -2 ? '▼ ' + (-d) : 'same') + '</span>';
      };
      const exs = w.exercises.map(ex => '<li>' + vs(ex) + groupTag(muscleOf(data, ex.name)) + ' <b>' + esc(canon(data, ex.name)) + '</b>' +
        (ex.warmup ? ' <span class="wnote">(' + esc(ex.warmup) + ')</span>' : '') +
        '<div class="setline">' + realSets(ex).map(setText).map(esc).join(' &nbsp;|&nbsp; ') + '</div></li>').join('');
      return '<div style="margin-bottom:18px"><h3><span class="daydot" style="background:' + blendColor(info.counts) + '"></span>' + esc(info.label) + '</h3>' +
        '<div class="ddate">' + fmtDate(w.date, true) + (isMainGym(data, w.gym) ? '' : ' · ' + gymPill(data, w.gym)) + (w.note ? ' · note: ' + esc(w.note) : '') + '</div>' +
        breakdownHTML(info.counts) +
        '<ul class="exlist">' + exs + '</ul>' +
        (w.cardio ? '<p class="cardionote" title="Cardio isn\'t counted in sets or muscle balance">+ cardio · ' + esc(w.cardio) + '</p>' : '') +
        '<div class="actions"><a class="btn small" href="log.html?edit=' + w.id + '">Edit</a>' +
        '<button class="btn ghost small copybtn" data-copy="' + w.id + '" title="Copy in notes format">Copy</button>' +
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
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      const w = data.workouts.find(x => x.id === cp.dataset.copy);
      const text = workoutToNotes(data, w);
      const done = () => { cp.textContent = 'Copied ✓'; setTimeout(() => { cp.textContent = 'Copy'; }, 1600); };
      const fallback = () => {
        const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (err) { prompt('Copy this workout:', text); }
        ta.remove();
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
      return;
    }
    const b = e.target.closest('[data-del]');
    if (!b || !confirm('Delete this workout? This can\'t be undone.')) return;
    data.workouts = data.workouts.filter(w => w.id !== b.dataset.del);
    saveData(data);
    render();
  });
  const pick = document.getElementById('monthPick');
  if (pick) {
    const dates = data.workouts.map(w => w.date).sort();
    if (dates.length) { pick.min = dates[0].slice(0, 7); pick.max = (dates[dates.length - 1] > todayISO() ? dates[dates.length - 1] : todayISO()).slice(0, 7); }
    pick.onchange = () => { if (/^\d{4}-\d{2}$/.test(pick.value)) { y = +pick.value.slice(0, 4); m = +pick.value.slice(5, 7) - 1; render(); } };
  }
  document.getElementById('prevMonth').onclick = () => { m--; if (m < 0) { m = 11; y--; } render(); };
  document.getElementById('nextMonth').onclick = () => { m++; if (m > 11) { m = 0; y++; } render(); };
  render();
}

/* =====================================================================
   PROGRESS (graphs)
   ===================================================================== */
const METRICS = {
  heaviest: { label: 'Heaviest weight', unit: 'lb', desc: 'The heaviest weight you used that day.' },
  e1rm: { label: 'Estimated max', unit: 'lb', desc: 'Your estimated 1-rep max from your best set (weight × (1 + reps ÷ 30)). It rises when you add weight or reps.' },
  volume: { label: 'Total volume', unit: 'lb', desc: 'Weight × reps, added up across every set that day.' }
};
const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVGNS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(el);
  return el;
}
function niceTicks(min, max, count) {
  if (min === max) { min -= 5; max += 5; }
  const span = max - min, raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}
const NUM_FMT = new Intl.NumberFormat('en-US');
function fmtVal(v) { return NUM_FMT.format(Math.round(v)); }
function dayNum(iso) { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; }

/* Tiny trend line for a tile: gray line, latest point in the accent color. */
function sparkline(values) {
  const w = 96, h = 30, p = 5;
  const svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, width: w, height: h, 'aria-hidden': 'true', class: 'spark' });
  if (values.length < 2) return svg;
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => [p + i * (w - 2 * p) / (values.length - 1), h - p - (v - min) / span * (h - 2 * p)]);
  svgEl('polyline', { points: pts.map(q => q.join(',')).join(' '), fill: 'none', stroke: '#5d6676', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  const last = pts[pts.length - 1];
  svgEl('circle', { cx: last[0], cy: last[1], r: 4, fill: 'var(--accent)', stroke: 'var(--surface-2)', 'stroke-width': 2 }, svg);
  return svg;
}

/* =======================================================
   PROGRESS: muscle balance body diagram
   ======================================================= */
const ZONE_LABEL = { none: 'Not trained', skip: 'Not in plan', under: '▼ Low', solid: '✓ Solid', good: '✓ High', over: '▲ Very high' };
/* Anatomical front & back figure. Each part is a list of points on the
   figure's left side, drawn as a smooth closed curve and mirrored to the right. */
function smoothPath(pts) {
  const n = pts.length, P = i => pts[(i + n) % n];
  let d = 'M' + pts[0][0] + ' ' + pts[0][1];
  for (let i = 0; i < n; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += 'C' + c1.map(v => v.toFixed(1)).join(' ') + ' ' + c2.map(v => v.toFixed(1)).join(' ') + ' ' + p2[0] + ' ' + p2[1];
  }
  return d + 'Z';
}
const mirrorPts = pts => pts.map(([x, y]) => [200 - x, y]);
/* one side of the body outline, top of the neck down the outside and back up the inside leg */
const BODY_OUTLINE = [[92, 44], [91, 56], [74, 61], [57, 66], [47, 78], [44, 96], [40, 120], [37, 140], [34, 165], [36, 184],
  [32, 196], [37, 205], [46, 201], [49, 186], [52, 178], [57, 150], [61, 134], [66, 104], [70, 110], [73, 150], [71, 172],
  [67, 205], [70, 250], [75, 280], [73, 305], [79, 336], [81, 348], [74, 358], [93, 359], [95, 346], [96, 310], [96, 282],
  [98, 222], [100, 198]];
const fullOutline = () => smoothPath(BODY_OUTLINE.concat(mirrorPts(BODY_OUTLINE).reverse().slice(1, -1)));
const DELT = [[67, 66], [55, 69], [47, 81], [48, 98], [54, 102], [62, 91], [68, 77]];
const UPPER_ARM = [[57, 101], [49, 104], [45, 120], [46, 134], [53, 138], [60, 126], [62, 110]];
const FOREARM = [[51, 141], [43, 146], [39, 162], [40, 177], [46, 181], [52, 166], [57, 149]];
const BODY_FRONT = [
  ['shoulders', DELT],
  ['chest', [[98, 66], [82, 63], [70, 71], [65, 86], [70, 99], [84, 105], [98, 101]]],
  ['biceps', UPPER_ARM],
  ['forearms', FOREARM],
  ['abs', [[88, 109], [98, 109], [98, 124], [88, 124]]],
  ['abs', [[88, 127], [98, 127], [98, 142], [88, 142]]],
  ['abs', [[88, 145], [98, 145], [98, 160], [89, 160]]],
  ['abs', [[89, 163], [98, 163], [98, 186], [93, 180]]],
  ['abs', [[75, 110], [84, 112], [85, 140], [86, 166], [78, 160], [74, 135]]],
  ['quads', [[76, 184], [70, 212], [72, 246], [79, 271], [89, 274], [96, 250], [97, 216], [91, 196]]],
  ['calves', [[79, 290], [76, 310], [81, 334], [87, 328], [88, 300]]]
];
const BODY_BACK = [
  ['back', [[100, 46], [92, 52], [74, 62], [84, 72], [94, 88], [100, 100]]],
  ['shoulders', DELT],
  ['back', [[96, 100], [86, 78], [72, 84], [68, 102], [72, 126], [82, 146], [96, 152]]],
  ['back', [[92, 136], [90, 168], [98, 172], [98, 138]]],
  ['triceps', UPPER_ARM],
  ['forearms', FOREARM],
  ['glutes', [[98, 174], [84, 170], [72, 180], [71, 200], [84, 210], [98, 204]]],
  ['hamstrings', [[74, 212], [71, 240], [79, 271], [91, 272], [96, 244], [96, 214]]],
  ['calves', [[78, 286], [74, 306], [80, 328], [89, 330], [95, 312], [94, 288]]]
];
/* light lines that suggest muscle shape */
const DETAIL_FRONT = ['M98 66C92 80 86 92 72 96', 'M84 190C82 220 84 248 89 268', 'M50 84C54 90 58 94 62 92'];
const DETAIL_BACK = ['M84 78C82 100 84 124 90 146', 'M86 180C88 190 92 198 98 202', 'M85 216C84 238 85 256 86 270', 'M83 292C84 304 84 316 84 326'];
function bodySVG(shapes, details, dx, zones, title) {
  let out = '<g transform="translate(' + dx + ' 0)">' +
    '<ellipse cx="100" cy="362" rx="44" ry="6" class="floor"/>' +
    '<path d="' + fullOutline() + '" class="silhouette"/>' +
    '<ellipse cx="100" cy="27" rx="14.5" ry="17.5" class="silhouette"/>';
  shapes.forEach(([m, pts]) => {
    [pts, mirrorPts(pts)].forEach(p => {
      const d = smoothPath(p);
      out += '<g class="mus z-' + zones[m] + '" data-m="' + m + '"><path d="' + d + '"/><path d="' + d + '" class="sheen"/><title>' + MUSCLES[m].name + '</title></g>';
    });
  });
  details.forEach(d => { out += '<path d="' + d + '" class="detail"/><path d="' + d + '" class="detail" transform="matrix(-1 0 0 1 200 0)"/>'; });
  return out + '<text x="100" y="380" class="figlabel">' + title + '</text></g>';
}
const BODY_DEFS = '<defs><linearGradient id="sheen" x1="0" y1="0" x2="0.6" y2="1">' +
  '<stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/>' +
  '<stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>' +
  '<radialGradient id="floorglow"><stop offset="0" stop-color="#cfff5a" stop-opacity=".18"/><stop offset="1" stop-color="#cfff5a" stop-opacity="0"/></radialGradient></defs>';

function initBalance() {
  const block = document.getElementById('balanceBlock');
  if (!block) return;
  if (!data.workouts.length) { block.hidden = true; return; }
  const today = todayISO();
  const latest = data.workouts.map(w => w.date).sort().pop();
  const thisWeek = weekStart(today);
  const state = { week: weekStart(latest > today ? today : latest), span: 4, hover: null };

  const fmtShort = iso => fmtDate(iso);

  function render() {
    const to = addDays(state.week, 6);
    const from = addDays(state.week, -7 * (state.span - 1));
    const { vol, src } = muscleVolume(data, from, to);
    const v = {}, zones = {};
    const tg = muscleTargets(data), goal = GOALS.build;
    MUSCLE_ORDER.forEach(m => { v[m] = Math.round(vol[m] / state.span * 2) / 2; zones[m] = volumeZone(v[m], tg[m]); });
    renderPlan();
    document.getElementById('zoneKey').innerHTML =
      '<span class="zk z-none"><i></i>Not trained</span>' +
      '<span class="zk z-under"><i></i>▼ Low: under ' + goal.solid + ' sets</span>' +
      '<span class="zk z-solid"><i></i>✓ Solid: ' + goal.solid + '–' + (goal.high - 1) + '</span>' +
      '<span class="zk z-good"><i></i>✓ High: ' + goal.high + '–' + goal.over + '</span>' +
      '<span class="zk z-over"><i></i>▲ Very high: over ' + goal.over + '</span>';

    document.getElementById('weekTitle').textContent = state.span === 1
      ? fmtShort(state.week) + ' – ' + fmtShort(to)
      : fmtShort(from) + ' – ' + fmtShort(to);
    document.getElementById('nextWeek').disabled = state.week >= thisWeek;

    const n = z => MUSCLE_ORDER.filter(m => zones[m] === z).length;
    const parts = [];
    if (n('over')) parts.push('<b class="t-over">' + n('over') + ' very high</b>');
    if (n('good')) parts.push('<b class="t-good">' + n('good') + ' high</b>');
    if (n('solid')) parts.push('<b class="t-solid">' + n('solid') + ' solid</b>');
    if (n('under')) parts.push('<b class="t-under">' + n('under') + ' low</b>');
    if (n('none')) parts.push('<b class="t-none">' + n('none') + ' not trained</b>');
    if (n('skip')) parts.push('<span class="muted">' + n('skip') + ' not in your plan</span>');
    const inProgress = state.span === 1 && state.week === thisWeek ? ' <span class="muted">This week isn\'t over yet.</span>' : '';
    const gymDays = new Set(data.workouts.filter(w => w.date >= from && w.date <= to).map(w => w.date)).size;
    const per = planDays(data, 'week').length, perMax = per + planDays(data, 'bonus').length;
    const attend = per ? '<span class="balattend">' + gymDays + ' gym day' + (gymDays === 1 ? '' : 's') + (state.span > 1 ? ' in these ' + state.span + ' weeks' : ' this week') +
      ' · your plan: ' + (perMax > per ? (per * state.span) + '–' + (perMax * state.span) : per * state.span) + (gymDays < per * state.span ? '. Missed days are the main reason for Low.' : '.') + '</span>' : '';
    document.getElementById('balSummary').innerHTML = (n('none') + n('skip') === MUSCLE_ORDER.length
      ? 'No hard sets logged ' + (state.span === 1 ? 'this week.' : 'in these 4 weeks.')
      : parts.join(' · ') + (state.span > 1 ? ' <span class="muted">(average per week)</span>' : '')) + inProgress + attend;

    const summary = MUSCLE_ORDER.map(m => MUSCLES[m].name + ' ' + fmtNum(v[m]) + (v[m] === 1 ? ' set, ' : ' sets, ') + ZONE_LABEL[zones[m]].replace(/^[^A-Za-z]+/, '').toLowerCase()).join('; ');
    document.getElementById('bodyFig').innerHTML =
      '<svg viewBox="0 0 400 388" class="bodysvg" role="img" aria-label="Body diagram. ' + esc(summary) + '">' + BODY_DEFS +
      bodySVG(BODY_FRONT, DETAIL_FRONT, 0, zones, 'FRONT') + bodySVG(BODY_BACK, DETAIL_BACK, 200, zones, 'BACK') + '</svg>';

    const MAX = 30;
    document.getElementById('muscleList').innerHTML =
      '<div class="mrow mscale" aria-hidden="true"><span></span><span class="mbar-axis">' + [goal.solid, goal.high, goal.over].map(x => '<i style="left:' + (x / MAX * 100) + '%">' + x + '</i>').join('') + '</span><span></span><span></span></div>' +
      MUSCLE_ORDER.map(m => {
        return '<div class="mrow z-' + zones[m] + '" data-m="' + m + '" tabindex="0">' +
          '<span class="mname">' + MUSCLES[m].name + '' + '</span>' +
          '<span class="mbar"><i class="band soft" style="left:' + (tg[m].solid / MAX * 100) + '%;width:' + ((tg[m].high - tg[m].solid) / MAX * 100) + '%"></i><i class="band" style="left:' + (tg[m].high / MAX * 100) + '%;width:' + ((tg[m].over - tg[m].high) / MAX * 100) + '%"></i>' +
          '<i class="fill" style="width:' + (Math.min(v[m], MAX) / MAX * 100) + '%"></i></span>' +
          '<span class="mval">' + fmtNum(v[m]) + '</span>' +
          '<span class="mstat">' + ZONE_LABEL[zones[m]] + '</span></div>';
      }).join('') +
      '<p class="mfoot" id="mfoot"></p>';
    state.src = src; state.v = v;
    applyHover();
  }
  /* your plan: which days you aim for and your goal; changes save right away */
  function renderPlan() {
    const box = document.getElementById('planBox');
    const open = box.querySelector('details') ? box.querySelector('details').open : location.hash === '#planBox';
    const seg = (name, opts, cur) => '<div class="seg" role="group" aria-label="' + name + '">' +
      Object.entries(opts).map(([k, lab]) => '<button type="button" data-plan="' + name + '" data-v="' + k + '" aria-pressed="' + (k === cur) + '">' + lab + '</button>').join('') + '</div>';
    box.innerHTML = '<details' + (open ? ' open' : '') + '><summary><span class="plabel">Your plan</span> <b>' + esc(planSummary(data)) + '</b> <span class="pchange">Change</span></summary>' +
      '<div class="planform">' +
      '<p class="muted">Pick the days you aim for each week. This sets your weekly goal and which muscles you\'re expected to train. The Low/Solid/High ranges don\'t change; they come from research.</p>' +
      DAY_TYPES.map(t => '<div class="prow"><span>' + dayName(t) + '</span>' + seg(t, PLAN_LEVELS, data.plan.days[t]) + '</div>').join('') +
      '</div></details>';
  }
  document.getElementById('planBox').addEventListener('click', e => {
    const b = e.target.closest('[data-plan]');
    if (!b) return;
    data.plan.days[b.dataset.plan] = b.dataset.v;
    saveData(data);
    render();
  });
  function applyHover() {
    block.querySelectorAll('[data-m]').forEach(el => el.classList.toggle('hl', el.dataset.m === state.hover));
    block.classList.toggle('hovering', !!state.hover);
    const foot = document.getElementById('mfoot');
    const m = state.hover;
    if (!m) { foot.innerHTML = 'Sets per week. Hover or tap a muscle to see which exercises counted.'; return; }
    const list = Object.entries(state.src[m]).sort((a, b) => b[1] - a[1]);
    foot.innerHTML = '<b>' + MUSCLES[m].name + ' · ' + fmtNum(state.v[m]) + ' sets</b>' + (list.length
      ? ': ' + list.map(([e, k]) => esc(e) + ' ' + fmtNum(Math.round(k / state.span * 2) / 2)).join(' · ')
      : ': no hard sets logged');
  }
  block.addEventListener('pointerover', e => { const t = e.target.closest('[data-m]'); state.hover = t ? t.dataset.m : null; applyHover(); });
  block.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') return; state.hover = null; applyHover(); }); // a tap on a phone keeps the details showing
  block.addEventListener('focusin', e => { const t = e.target.closest('[data-m]'); state.hover = t ? t.dataset.m : null; applyHover(); });
  block.addEventListener('focusout', () => { state.hover = null; applyHover(); });

  document.getElementById('prevWeek').onclick = () => { state.week = addDays(state.week, -7); render(); };
  document.getElementById('nextWeek').onclick = () => { if (state.week < thisWeek) { state.week = addDays(state.week, 7); render(); } };
  document.querySelectorAll('#spanSeg button').forEach(b => b.onclick = () => {
    state.span = +b.dataset.span;
    document.querySelectorAll('#spanSeg button').forEach(x => x.setAttribute('aria-pressed', x === b));
    render();
  });
  render();
}

/* A long gap (6+ weeks) between sessions is a break: strength dips after time off,
   so progress is measured from where you came back, not from before the break. */
function lastBreak(sess) {
  for (let i = sess.length - 1; i > 0; i--) {
    const gap = daysBetween(sess[i - 1].date, sess[i].date);
    if (gap >= BREAK_DAYS) return { at: i, weeks: Math.round(gap / 7) };
  }
  return null;
}

function initProgress() {
  initBalance();
  const tilesEl = document.getElementById('tiles');
  const filtersEl = document.getElementById('filters');
  const headEl = document.getElementById('chartHead');
  const chartEl = document.getElementById('chart');
  const tableEl = document.getElementById('sessTable');

  /* every exercise with its sessions per gym */
  const sessIndex = allSessions(data);
  const lifts = allExerciseNames(data).map(name => {
    const gyms = {}, c = canon(data, name);
    gymsOf(data).forEach(g => { const s = sessIndex.get(c + '\n' + g); if (s && s.length) gyms[g] = s.slice(); });
    const all = Object.values(gyms).flat();
    if (!all.length) return null;
    const latest = all.reduce((a, b) => (b.date > a.date ? b : a));
    return { name, group: muscleOf(data, name), gyms, latest, count: all.length };
  }).filter(Boolean);

  if (!lifts.length) {
    tilesEl.innerHTML = '<p class="lead" style="margin:0;grid-column:1/-1">No workouts yet. <a href="import.html">Import your notes</a> or <a href="log.html">log a workout</a> and your progress shows up here.</p>';
    document.getElementById('chartBlock').hidden = true;
    const rb = document.getElementById('recapBlock'); if (rb) rb.hidden = true;
    const jump = document.querySelector('nav.jump'); if (jump) jump.hidden = true;   // nothing to jump to yet
    return;
  }

  /* open on the lift with the most sessions; ties go to the one that changed most */
  const change = l => { const s = l.gyms[l.latest.gym]; return Math.abs(s[s.length - 1].e1rm - s[0].e1rm); };
  const start = lifts.slice().sort((a, b) => b.count - a.count || change(b) - change(a))[0];
  const state = {
    name: start.name,
    gym: start.latest.gym,
    metric: localStorage.getItem('liftlog.metric') || 'e1rm',
    range: localStorage.getItem('liftlog.range') || 'all',
    active: null
  };
  const RANGES = { '6m': ['6 months', 183], '1y': ['1 year', 365], '2y': ['2 years', 730], all: ['All', 0] };
  if (!RANGES[state.range]) state.range = 'all';
  if (!METRICS[state.metric]) state.metric = 'e1rm';
  const lift = () => lifts.find(l => l.name === state.name);

  /* ---- What changed: this stretch vs the one before, across every lift ----
     Lift cards show each lift since you started; this answers "what moved lately?" in one place:
     new bests, the biggest gains and drops against the previous stretch, stalls, and attendance. */
  const recapEl = document.getElementById('recap');
  const RECAP = { '4w': ['4 weeks', 28], '3m': ['3 months', 91], '1y': ['12 months', 365] };
  let recapSpan = RECAP[localStorage.getItem('liftlog.recap')] ? localStorage.getItem('liftlog.recap') : '4w';
  function renderRecap() {
    if (!recapEl) return;
    const [label, days] = RECAP[recapSpan];
    document.getElementById('recapSpan').innerHTML = Object.entries(RECAP).map(([k, v]) =>
      '<button type="button" data-recap="' + k + '" aria-pressed="' + (k === recapSpan) + '">' + v[0].replace('12 months', '1 year') + '</button>').join('');
    const today = todayISO(), from = addDays(today, -days + 1), prevFrom = addDays(today, -2 * days + 1);
    const dates = new Set(data.workouts.map(w => w.date));
    const daysNow = [...dates].filter(d => d >= from && d <= today).length;
    const daysPrev = [...dates].filter(d => d >= prevFrom && d < from).length;
    const rows = [];
    lifts.forEach(l => Object.entries(l.gyms).forEach(([g, all]) => {
      const s = all.filter(x => !x.light);   // light days aren't scored as drops
      const now = s.filter(x => x.date >= from && x.date <= today);
      if (!now.length) return;
      const before = s.filter(x => x.date < from), prev = before.filter(x => x.date >= prevFrom);
      const best = now.reduce((a, x) => x.e1rm > a.e1rm ? x : a);
      const oldBest = before.length ? Math.max(...before.map(x => x.e1rm)) : null;
      const prevBest = prev.length ? Math.max(...prev.map(x => x.e1rm)) : null;
      // coming back after 6+ weeks off: strength dips, so it isn't scored as a drop
      const back = before.length && daysBetween(before[before.length - 1].date, now[0].date) >= BREAK_DAYS;
      const delta = prevBest == null || back ? null : best.e1rm - prevBest;
      const kind = back ? 'back' : delta == null ? 'new' : delta >= Math.max(2, prevBest * 0.01) ? 'up' : delta <= -Math.max(2, prevBest * 0.02) ? 'down' : 'held';
      // hidden progress: sets that felt easier than the session before at the same (or better) numbers
      let easier = 0;
      s.forEach((x, i) => { if (i && x.date >= from && x.date <= today && daysBetween(s[i - 1].date, x.date) < BREAK_DAYS) easier += easierSets(s[i - 1], x); });
      rows.push({ name: l.name, gym: g, best, delta, prevBest, kind, easier, pr: oldBest != null && best.e1rm > oldBest ? best.e1rm - oldBest : 0,
        stall: plateauInfo(data, l.name, g, addDays(today, 1), all) });
    }));
    const liftBtn = r => '<button type="button" class="rc-lift" data-lift="' + esc(r.name) + '" data-gym="' + esc(r.gym) + '">' + esc(r.name) + '</button>' + (isMainGym(data, r.gym) ? '' : ' ' + gymPill(data, r.gym));
    const setTxt = r => { const st = r.best.best; return fmtNum(st.weight) + (st.perDB ? 's' : '') + ' × ' + st.reps; };
    const more = (list, n) => list.length > n ? ' <span class="variants">and ' + (list.length - n) + ' more</span>' : '';
    if (!daysNow) { recapEl.innerHTML = '<p class="msg">No workouts in the last ' + label + '. Log one and this fills in.</p>'; document.getElementById('recapMini').textContent = ''; return; }
    const cnt = k => rows.filter(r => r.kind === k).length;
    const diff = daysNow - daysPrev;
    let html = '<p class="rc-head">In the last ' + label + ' you trained <b>' + daysNow + ' day' + (daysNow === 1 ? '' : 's') + '</b>' +
      (daysPrev ? ' <span class="' + (diff > 0 ? 'up' : diff < 0 ? 'down' : '') + '">(' + (diff > 0 ? '+' + diff : diff < 0 ? diff : 'same as') + (diff ? ' vs' : '') + ' the ' + label + ' before)</span>' : '') +
      ' and did ' + rows.length + ' lift' + (rows.length === 1 ? '' : 's') + '. ' +
      (cnt('up') + cnt('held') + cnt('down') ? (cnt('back') ? cnt('back') + ' came back after a break, ' : '') + '<b class="up">' + cnt('up') + ' went up</b>, ' + cnt('held') + ' held steady' +
      (rows.some(r => r.kind === 'held' && r.easier) ? ' (' + rows.filter(r => r.kind === 'held' && r.easier).length + ' of them got easier)' : '') + ', <b class="' + (cnt('down') ? 'down' : '') + '">' + cnt('down') + ' went down</b>.' : 'Nothing earlier to compare with yet.') + '</p><ul class="rc-list">';
    const prs = rows.filter(r => r.pr).sort((a, b) => b.pr - a.pr);
    if (prs.length) html += '<li class="rc-pr"><span class="rc-ic">★</span><div><b>New best' + (prs.length > 1 ? 's' : '') + '</b> · ' +
      prs.slice(0, 3).map(r => liftBtn(r) + ' ' + setTxt(r) + ' <span class="variants">(est. max ' + r.best.e1rm + ' lb, +' + r.pr + ')</span>').join(' · ') + more(prs, 3) + '</div></li>';
    const ups = rows.filter(r => r.kind === 'up' && !r.pr).sort((a, b) => b.delta / b.prevBest - a.delta / a.prevBest);
    if (ups.length) html += '<li class="rc-up"><span class="rc-ic">▲</span><div><b>Up vs the ' + label + ' before</b> · ' +
      ups.slice(0, 4).map(r => liftBtn(r) + ' <span class="up">+' + r.delta + ' lb</span>').join(' · ') + more(ups, 4) + '</div></li>';
    const downs = rows.filter(r => r.kind === 'down').sort((a, b) => a.delta / a.prevBest - b.delta / b.prevBest);
    if (downs.length) html += '<li class="rc-down"><span class="rc-ic">▼</span><div><b>Down vs the ' + label + ' before</b> · ' +
      downs.slice(0, 4).map(r => liftBtn(r) + ' <span class="down">' + r.delta + ' lb</span>').join(' · ') + more(downs, 4) +
      '<p class="hint">One off day is normal. If it keeps dropping, check sleep, food and recovery.</p></div></li>';
    const hidden = rows.filter(r => r.kind === 'held' && r.easier && !r.pr).sort((a, b) => b.easier - a.easier);
    if (hidden.length) html += '<li class="rc-hidden"><span class="rc-ic">◆</span><div><b>Hidden progress</b> · ' +
      hidden.slice(0, 4).map(r => liftBtn(r) + ' <span class="variants">(' + r.easier + ' easier set' + (r.easier > 1 ? 's' : '') + ')</span>').join(' · ') + more(hidden, 4) +
      '<p class="hint">Same weights, but more reps left in the tank. You got stronger even though the numbers didn\'t move.</p></div></li>';
    const stalls = rows.filter(r => r.stall && !r.pr && r.kind !== 'down' && r.kind !== 'back');
    if (stalls.length) html += '<li class="rc-stall"><span class="rc-ic">⏸</span><div><b>Stalled</b> (no progress in ' + STALL_SESSIONS + ' sessions) · ' +
      stalls.slice(0, 4).map(liftBtn).join(' · ') + more(stalls, 4) +
      '<p class="hint">Next time you log it, Lift Log adds a set, and Suggested for today offers a swap.</p></div></li>';
    const backs = rows.filter(r => r.kind === 'back' && !r.pr);
    if (backs.length) html += '<li class="rc-back"><span class="rc-ic">↺</span><div><b>Back after a break</b> · ' + backs.slice(0, 4).map(liftBtn).join(' · ') + more(backs, 4) +
      '<p class="hint">6+ weeks off, so these aren\'t counted as drops. Progress counts from your first session back.</p></div></li>';
    const fresh = rows.filter(r => r.kind === 'new' && !r.pr);
    if (fresh.length) html += '<li class="rc-new"><span class="rc-ic">+</span><div><b>New this stretch</b> · ' + fresh.slice(0, 4).map(liftBtn).join(' · ') + more(fresh, 4) +
      '<p class="hint">Not done in the ' + label + ' before, so nothing to compare with yet.</p></div></li>';
    recapEl.innerHTML = html + '</ul>';
    document.getElementById('recapMini').innerHTML = '<span class="up">▲ ' + cnt('up') + '</span> <span class="down">▼ ' + cnt('down') + '</span>' + (prs.length ? ' <span>★ ' + prs.length + '</span>' : '') + (hidden.length ? ' <span class="hid">◆ ' + hidden.length + '</span>' : '');
  }
  function setRecapOpen(open) {
    const blk = document.getElementById('recapBlock'); if (!blk) return;
    blk.classList.toggle('closed', !open);
    document.getElementById('recapToggle').setAttribute('aria-expanded', open);
    document.getElementById('recapBody').hidden = !open;
    document.getElementById('recapSpan').hidden = !open;
  }
  setRecapOpen(localStorage.getItem('liftlog.recapClosed') !== '1');
  document.getElementById('recapBlock')?.addEventListener('click', e => {
    const sp = e.target.closest('[data-recap]');
    if (sp) { recapSpan = sp.dataset.recap; localStorage.setItem('liftlog.recap', recapSpan); renderRecap(); return; }
    if (e.target.closest('#recapToggle')) {
      const open = document.getElementById('recapBlock').classList.contains('closed');
      localStorage.setItem('liftlog.recapClosed', open ? '0' : '1'); setRecapOpen(open); return;
    }
    const b = e.target.closest('.rc-lift');
    if (!b) return;
    state.name = b.dataset.lift; state.gym = b.dataset.gym; state.active = null; showGroupOf(state.name); renderAll();
    document.getElementById('chartBlock').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---- tiles, grouped by muscle group with a chip row to filter ---- */
  const groupsWithLifts = ['chest', 'back', 'legs', 'shoulders', 'arms', 'other'].filter(g => lifts.some(l => l.group === g));
  let tileGroup = lifts.find(l => l.name === state.name).group;
  // picking a lift some other way (dropdown, What changed) shows its group's tiles too
  function showGroupOf(name) { const l = lifts.find(x => x.name === name); if (l) tileGroup = l.group; }
  const chipsEl = document.createElement('div');
  chipsEl.className = 'seg groupchips'; chipsEl.setAttribute('role', 'group'); chipsEl.setAttribute('aria-label', 'Show lifts for');
  tilesEl.before(chipsEl);
  chipsEl.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tileGroup = b.dataset.g; renderTiles(); } });
  function tile(l) {
    const sess = l.gyms[l.latest.gym];
    const first = sess[0], last = sess[sess.length - 1];
    const btn = document.createElement('button');
    btn.className = 'lifttile' + (l.name === state.name ? ' on' : '');
    btn.dataset.name = l.name;
    const top = document.createElement('div'); top.className = 'lt-top';
    const nm = document.createElement('span'); nm.className = 'lt-name'; nm.textContent = l.name;
    top.appendChild(nm);
    const val = document.createElement('div'); val.className = 'lt-val'; val.textContent = setText(last.best).split(' · ')[0];
    const sub = document.createElement('div'); sub.className = 'lt-sub';
    const brk = lastBreak(sess);
    const base = brk ? sess[brk.at] : first;
    if (brk && brk.at === sess.length - 1) {
      sub.textContent = 'First session after ' + brk.weeks + ' weeks off';
      sub.title = 'Progress starts counting again from this session, since strength dips after time off.';
    } else if (sess.length > 1) {
      const d = last.e1rm - base.e1rm;
      const delta = document.createElement('span');
      delta.className = 'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat');
      delta.textContent = (d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ ') + fmtVal(Math.abs(d)) + ' lb';
      sub.appendChild(delta);
      sub.appendChild(document.createTextNode(' since ' + fmtDate(base.date) + (brk ? ' (back from ' + brk.weeks + ' weeks off)' : '')));
      sub.title = brk
        ? 'You took ' + brk.weeks + ' weeks off this lift before ' + fmtDate(base.date) + '. Strength dips after time off, so progress counts from when you came back.'
        : 'Change in your estimated 1-rep max since your first logged session.';
    } else sub.textContent = '1 session so far';
    if (!isMainGym(data, l.latest.gym)) sub.insertAdjacentHTML('beforeend', ' ' + gymPill(data, l.latest.gym));
    const mid = document.createElement('div'); mid.className = 'lt-mid';
    mid.append(val, sparkline(sess.slice(brk ? brk.at : 0).map(s => s.e1rm)));
    btn.append(top, mid, sub);
    return btn;
  }
  function renderTiles() {
    const count = g => lifts.filter(l => g === 'all' || l.group === g).length;
    chipsEl.innerHTML = ['all', ...groupsWithLifts].map(g =>
      '<button type="button" data-g="' + g + '" aria-pressed="' + (g === tileGroup) + '">' +
      (g === 'all' ? 'All' : '<i class="gdot" style="background:' + GROUPS[g].color + '"></i>' + GROUPS[g].label) +
      ' <span class="cnt">' + count(g) + '</span></button>').join('');
    tilesEl.textContent = '';
    const byRecent = (a, b) => b.latest.date.localeCompare(a.latest.date);
    (tileGroup === 'all' ? groupsWithLifts : [tileGroup]).forEach(g => {
      const list = lifts.filter(l => l.group === g).sort(byRecent);
      if (tileGroup === 'all') {
        const h = document.createElement('h3'); h.className = 'tilegroup';
        h.innerHTML = '<i class="gdot" style="background:' + GROUPS[g].color + '"></i>' + GROUPS[g].label + ' <span>' + list.length + (list.length === 1 ? ' lift' : ' lifts') + '</span>';
        tilesEl.appendChild(h);
      }
      list.forEach(l => tilesEl.appendChild(tile(l)));
    });
  }
  tilesEl.addEventListener('click', e => {
    const t = e.target.closest('.lifttile');
    if (!t) return;
    state.name = t.dataset.name;
    state.gym = lift().latest.gym;
    state.active = null;
    renderAll();
    document.getElementById('chartBlock').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---- filters: exercise, gym, metric ---- */
  function renderFilters() {
    const l = lift();
    const opts = GROUP_ORDER.map(g => {
      const ls = lifts.filter(x => x.group === g).sort((a, b) => a.name.localeCompare(b.name));
      if (!ls.length) return '';
      return '<optgroup label="' + GROUPS[g].label + '">' + ls.map(x => '<option' + (x.name === state.name ? ' selected' : '') + ' value="' + esc(x.name) + '">' + esc(x.name) + '</option>').join('') + '</optgroup>';
    }).join('');
    const gyms = Object.keys(l.gyms);
    filtersEl.innerHTML =
      '<label class="field">Exercise <select id="exPick">' + opts + '</select></label>' +
      (gyms.length > 1 ? '<div class="field">Gym ' + gymSwitch(state.gym, gymsOf(data).filter(g => gyms.includes(g))) + '</div>' : '') +
      '<div class="field">Show <div class="seg" role="group" aria-label="What to chart">' +
      Object.keys(METRICS).map(k => '<button type="button" data-metric="' + k + '" aria-pressed="' + (k === state.metric) + '">' + METRICS[k].label + '</button>').join('') +
      '</div></div>' + rangeHTML();
  }
  /* a time range, offered once a lift has more than about 7 months of history */
  function historyDays() {
    const s = lift().gyms[state.gym] || [];
    return s.length ? daysBetween(s[0].date, s[s.length - 1].date) : 0;
  }
  function rangeHTML() {
    const span = historyDays();
    if (span < 210) return '';
    const keys = Object.keys(RANGES).filter(k => k === 'all' || RANGES[k][1] < span);
    return '<div class="field">Range <div class="seg" role="group" aria-label="Time range">' +
      keys.map(k => '<button type="button" data-range="' + k + '" aria-pressed="' + (k === state.range) + '">' + RANGES[k][0] + '</button>').join('') + '</div></div>';
  }
  filtersEl.addEventListener('change', e => {
    if (e.target.id !== 'exPick') return;
    state.name = e.target.value; state.gym = lift().latest.gym; state.active = null; showGroupOf(state.name); renderAll();
  });
  filtersEl.addEventListener('click', e => {
    const g = e.target.closest('[data-gym]'), m = e.target.closest('[data-metric]');
    if (g) { state.gym = g.dataset.gym; state.active = null; renderAll(); }
    if (m) { state.metric = m.dataset.metric; localStorage.setItem('liftlog.metric', state.metric); renderAll(); }
    const r = e.target.closest('[data-range]');
    if (r) { state.range = r.dataset.range; localStorage.setItem('liftlog.range', state.range); state.active = null; renderAll(); }
  });

  /* ---- chart ---- */
  function renderChart() {
    const l = lift();
    const allSess = l.gyms[state.gym] || [];
    let sess = allSess;
    if (state.range !== 'all' && allSess.length && RANGES[state.range][1] < historyDays()) {
      const cut = addDays(allSess[allSess.length - 1].date, -RANGES[state.range][1]);
      const inRange = allSess.filter(s => s.date >= cut);
      if (inRange.length) sess = inRange;
    }
    const M = METRICS[state.metric];
    const vals = sess.map(s => s[state.metric]);
    const first = vals[0], last = vals[vals.length - 1], best = Math.max(...vals);
    const brk = lastBreak(sess);
    const d = last - (brk ? vals[brk.at] : first);
    headEl.innerHTML = '';
    const h = document.createElement('div');
    h.className = 'ch-title';
    h.innerHTML = '<h3></h3><p class="ch-desc"></p>';
    h.querySelector('h3').textContent = l.name + ' · ' + M.label;
    h.querySelector('.ch-desc').textContent = M.desc + (isMainGym(data, state.gym) ? '' : ' ' + state.gym + ' only.') + (sess.some(s => s.sets.some(x => x.perDB)) ? ' Dumbbell weights are per hand.' : '');
    const tiles = document.createElement('div');
    tiles.className = 'ch-stats';
    const stat = (label, value, extra) => '<div class="stat"><b>' + value + '</b><span>' + label + '</span>' + (extra || '') + '</div>';
    tiles.innerHTML = stat('latest (' + fmtDate(sess[sess.length - 1].date) + ')', fmtVal(last) + ' lb') +
      stat('best', fmtVal(best) + ' lb') +
      (brk && brk.at === sess.length - 1
        ? stat('first session back', brk.weeks + ' weeks off')
        : stat(brk ? 'change since ' + fmtDate(sess[brk.at].date) + ', when you came back from ' + brk.weeks + ' weeks off' : 'change since ' + fmtDate(sess[0].date), sess.length > 1 ? '<span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat') + '">' + (d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ ') + fmtVal(Math.abs(d)) + ' lb</span>' : '—')) +
      stat('sessions', sess.length);
    headEl.append(h, tiles);
    // what works for you: this lift after short vs longer gaps, from your own history (all of it, not just the range shown)
    const gi = gapInsight(allSess);
    if (gi) {
      const lb = v => (v >= 0 ? 'up ' : 'down ') + fmtVal(Math.abs(Math.round(v * 2) / 2)) + ' lb';
      const ref = Math.max(2, allSess[allSess.length - 1].e1rm * 0.015);
      const p = document.createElement('p');
      p.className = 'ch-works';
      p.innerHTML = '<b>What works for you</b> ' + (Math.abs(gi.short - gi.long) < ref
        ? 'The gap between sessions made little difference for this lift.'
        : 'With 7 days or less between sessions, your estimated max went ' + lb(gi.short) + ' per session on average. With longer gaps, it went ' + lb(gi.long) + '.');
      p.title = 'From your own history: the average change in estimated max from one session to the next, split by days in between (' + gi.nShort + ' and ' + gi.nLong + ' sessions). Breaks of 6+ weeks are left out. A pattern, not a guarantee.';
      headEl.append(p);
    }

    chartEl.textContent = '';
    if (sess.length < 2) {
      chartEl.innerHTML = '<div class="ch-empty">Only one session at this gym so far. Log ' + esc(l.name) + ' again and your trend line starts here.</div>';
      renderTable(sess);
      return;
    }
    const W = Math.max(320, chartEl.clientWidth), H = W < 600 ? 240 : 320;
    const pad = { l: 52, r: 64, t: 22, b: 34 };
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals), 4);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const x0 = dayNum(sess[0].date), x1 = dayNum(sess[sess.length - 1].date);
    const X = iso => pad.l + (dayNum(iso) - x0) / ((x1 - x0) || 1) * (W - pad.l - pad.r);
    const Y = v => pad.t + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - pad.t - pad.b);
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, class: 'chartsvg', tabindex: 0, role: 'img', 'aria-label': l.name + ' ' + M.label + ' over ' + sess.length + ' sessions. Use the arrow keys to step through them; every value is also in the table below.' });

    // grid + y labels
    ticks.forEach(t => {
      svgEl('line', { x1: pad.l, x2: W - pad.r, y1: Y(t), y2: Y(t), class: 'grid' }, svg);
      const tx = svgEl('text', { x: pad.l - 10, y: Y(t) + 4, 'text-anchor': 'end', class: 'axis' }, svg);
      tx.textContent = fmtVal(t);
    });
    // x labels: evenly spaced calendar dates (month starts for longer spans, weeks for short ones),
    // not one per session, so the gaps between labels match the time between them
    const span = x1 - x0, plotW = W - pad.l - pad.r, minGap = W < 600 ? 58 : 68;
    const isoOf = n => new Date(n * 864e5).toISOString().slice(0, 10);
    const xTicks = [];
    const weekStep = span <= 180 ? [7, 14, 21, 28].find(k => plotW * k / (span || 1) >= minGap) : null;
    if (!weekStep) {
      const step = [1, 2, 3, 6, 12].find(k => plotW * k / (span / 30.44) >= minGap) || 12;
      let [y, m] = isoOf(x0).split('-').map(Number);
      m++; if (m > 12) { m = 1; y++; }
      while ((m - 1) % step) { m++; if (m > 12) { m = 1; y++; } }
      const multiYear = isoOf(x0).slice(0, 4) !== isoOf(x1).slice(0, 4);
      for (let guard = 0; guard < 400; guard++) {
        const iso = y + '-' + String(m).padStart(2, '0') + '-01';
        if (dayNum(iso) > x1) break;
        const mon = MONTH_NAMES[m - 1].slice(0, 3);
        xTicks.push([iso, multiYear && (m === 1 || !xTicks.length) ? mon + " '" + String(y).slice(2) : mon]);
        m += step; while (m > 12) { m -= 12; y++; }
      }
    } else {
      for (let n = x0; n <= x1; n += weekStep) xTicks.push([isoOf(n), fmtDate(isoOf(n))]);
    }
    let lastX = -1e9;
    xTicks.forEach(([iso, label]) => {
      const x = X(iso);
      if (x - lastX < minGap) return;
      svgEl('line', { x1: x, x2: x, y1: H - pad.b, y2: H - pad.b + 5, class: 'xtick' }, svg);
      const tx = svgEl('text', { x, y: H - 10, 'text-anchor': 'middle', class: 'axis' }, svg);
      tx.textContent = label;
      lastX = x;
    });
    // area wash + line
    const pts = sess.map(s => [X(s.date), Y(s[state.metric])]);
    svgEl('path', { d: 'M' + pts.map(p => p.join(',')).join('L') + 'L' + pts[pts.length - 1][0] + ',' + Y(y0) + 'L' + pts[0][0] + ',' + Y(y0) + 'Z', class: 'area' }, svg);
    // solid line between sessions; a dashed one across a long break
    let run = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const gap = daysBetween(sess[i - 1].date, sess[i].date);
      if (gap >= BREAK_DAYS) {
        if (run.length > 1) svgEl('polyline', { points: run.map(p => p.join(',')).join(' '), class: 'line' }, svg);
        svgEl('line', { x1: pts[i - 1][0], y1: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1], class: 'line gapline' }, svg);
        const lb = svgEl('text', { x: (pts[i - 1][0] + pts[i][0]) / 2, y: pad.t + 12, 'text-anchor': 'middle', class: 'axis gaplabel' }, svg);
        lb.textContent = Math.round(gap / 7) + '-week break';
        run = [pts[i]];
      } else run.push(pts[i]);
    }
    if (run.length > 1) svgEl('polyline', { points: run.map(p => p.join(',')).join(' '), class: 'line' }, svg);
    // crosshair (hidden until hover)
    const cross = svgEl('line', { y1: pad.t, y2: H - pad.b, class: 'cross', visibility: 'hidden' }, svg);
    // points
    const dots = pts.map((p, i) => svgEl('circle', { cx: p[0], cy: p[1], r: 4.5, class: 'dot' + (i === pts.length - 1 ? ' last' : '') }, svg));
    // labels: latest at the end, best if it isn't the latest
    const endLbl = svgEl('text', { x: pts[pts.length - 1][0] + 10, y: pts[pts.length - 1][1] + 4, class: 'endlbl' }, svg);
    endLbl.textContent = fmtVal(last);
    const bi = vals.lastIndexOf(best);
    if (bi !== vals.length - 1) {
      const bl = svgEl('text', { x: pts[bi][0] + (bi === 0 ? 8 : 0), y: pts[bi][1] - 12, 'text-anchor': bi === 0 ? 'start' : 'middle', class: 'bestlbl' }, svg);
      bl.textContent = 'Best ' + fmtVal(best);
    }
    chartEl.appendChild(svg);
    // a break label that would sit on top of the Best or latest label moves down to just above the dates
    const boxOf = el => el.getBBox();
    const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    svg.querySelectorAll('.gaplabel').forEach(g => {
      const others = [...svg.querySelectorAll('.bestlbl, .endlbl, .gaplabel')].filter(o => o !== g);
      if (others.some(o => hit(boxOf(g), boxOf(o)))) g.setAttribute('y', H - pad.b - 8);
    });

    // tooltip
    const tip = document.createElement('div');
    tip.className = 'charttip'; tip.hidden = true;
    chartEl.appendChild(tip);
    function show(i) {
      state.active = i;
      const s = sess[i], p = pts[i];
      cross.setAttribute('x1', p[0]); cross.setAttribute('x2', p[0]); cross.setAttribute('visibility', 'visible');
      dots.forEach((dEl, j) => dEl.classList.toggle('hover', j === i));
      tip.textContent = '';
      const v = document.createElement('b'); v.textContent = fmtVal(s[state.metric]) + ' lb';
      const dt = document.createElement('span'); dt.textContent = fmtDate(s.date, true) + ' · ' + M.label.toLowerCase();
      const bs = document.createElement('span'); bs.className = 'tipsets'; bs.textContent = s.sets.map(x => setText(x).split(' · ')[0]).join(', ');
      const key = document.createElement('i'); key.className = 'tipkey';
      tip.append(key, v, dt, bs);
      tip.hidden = false;
      const scale = chartEl.querySelector('svg').getBoundingClientRect().width / W;
      const left = p[0] * scale, top = p[1] * scale;
      tip.style.left = Math.min(Math.max(left, 80), chartEl.clientWidth - 80) + 'px';
      tip.style.top = top + 'px';
    }
    function hide() { cross.setAttribute('visibility', 'hidden'); dots.forEach(dEl => dEl.classList.remove('hover')); tip.hidden = true; }
    const pick = e => {
      const r = svg.getBoundingClientRect();
      const x = (e.clientX - r.left) * (W / r.width);
      let i = 0;
      pts.forEach((p, j) => { if (Math.abs(p[0] - x) < Math.abs(pts[i][0] - x)) i = j; });
      show(i);
    };
    // hover on a computer; a tap shows it on a phone
    svg.addEventListener('pointermove', pick);
    svg.addEventListener('pointerdown', pick);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); }); // on a phone it stays until you tap elsewhere
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = state.active == null ? pts.length - 1 : Math.max(0, Math.min(pts.length - 1, state.active + (e.key === 'ArrowRight' ? 1 : -1)));
      show(i);
    });
    renderTable(sess);
  }

  /* ---- table view (every value, no hovering needed) ---- */
  let tableAll = false;
  tableEl.addEventListener('click', e => { if (e.target.closest('#showAllSess')) { tableAll = true; renderTable(state.lastSess); } });
  function renderTable(sess) {
    state.lastSess = sess;
    const SHOW = 8;
    const rows = sess.slice().reverse().map((s, i, arr) => {
      const prev = arr[i + 1];
      const gap = prev ? daysBetween(prev.date, s.date) : 0;
      const d = prev && gap < BREAK_DAYS ? s[state.metric] - prev[state.metric] : null;
      return '<tr><td>' + fmtDate(s.date) + '</td>' +
        '<td class="mono setscol">' + esc(s.sets.map(x => setText(x).split(' · ')[0]).join(', ')) + '</td>' +
        '<td class="mono">' + esc(setText(s.best)) + '</td>' +
        '<td class="mono num">' + fmtVal(s.heaviest) + '</td>' +
        '<td class="mono num">' + fmtVal(s.e1rm) + '</td>' +
        '<td class="mono num">' + fmtVal(s.volume) + '</td>' +
        '<td class="num">' + (d == null ? '<span class="dim">' + (prev ? 'after ' + Math.round(gap / 7) + '-week break' : 'first') + '</span>' : '<span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat') + '">' + (d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ ') + fmtVal(Math.abs(d)) + '</span>') + '</td></tr>';
    });
    tableEl.innerHTML = '<div class="tablewrap"><table class="extable sesstable"><thead><tr><th>Date</th><th class="setscol">Sets</th><th>Best set</th><th class="num">Heaviest</th><th class="num">Est. max</th><th class="num">Volume</th><th class="num">vs. before (' + esc(METRICS[state.metric].label.toLowerCase()) + ')</th></tr></thead><tbody>' + (tableAll ? rows : rows.slice(0, SHOW)).join('') + '</tbody></table></div>' + (!tableAll && rows.length > SHOW ? '<button type="button" class="linkbtn showall" id="showAllSess">Show all ' + rows.length + ' sessions</button>' : '');
  }

  function renderAll() { renderTiles(); renderFilters(); renderChart(); }
  let rT;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(renderChart, 120); });
  renderRecap();
  renderAll();
}

/* =====================================================================
   IMPORT & EXERCISES
   ===================================================================== */
function initImport() {
  let parsed = null; // { workouts, problems }
  const reviewBlock = document.getElementById('reviewBlock');
  const reviewList = document.getElementById('reviewList');
  let reviewAll = false;
  reviewList.addEventListener('toggle', e => {
    const d = e.target;
    if (d.tagName === 'DETAILS' && d.open && d.dataset.lazy !== '' && d.dataset.lazy !== undefined && !d.querySelector('table')) {
      const wi = +d.dataset.lazy; d.insertAdjacentHTML('beforeend', setsHTML(parsed.workouts[wi], wi));
    }
  }, true);
  reviewList.addEventListener('click', e => { if (e.target.id === 'reviewAllBtn') { reviewAll = true; renderReview(); } });
  document.getElementById('yearInput').value = new Date().getFullYear();

  // one tap: paste what you copied from your notes app and read it (where the browser allows reading the clipboard)
  const pasteBtn = document.getElementById('pasteBtn');
  if (pasteBtn && navigator.clipboard && navigator.clipboard.readText && window.isSecureContext) {
    pasteBtn.hidden = false;
    document.getElementById('readBtn').classList.add('ghost');
    pasteBtn.onclick = async () => {
      const box = document.getElementById('notesInput');
      try {
        const t = await navigator.clipboard.readText();
        if (!t.trim()) { document.getElementById('importMsg').innerHTML = msgHTML('Nothing copied yet. Copy your workouts in your notes app first.', true); return; }
        box.value = t;
        document.getElementById('readBtn').click();
      } catch (e) {
        document.getElementById('importMsg').innerHTML = msgHTML('Couldn\'t paste automatically. Paste into the box above instead.', true);
        box.focus();
      }
    };
  }
  document.getElementById('readBtn').onclick = () => readNotes(true);
  // the review always matches what's in the box: changing the year or the notes re-reads them
  let rereadT;
  const reread = () => { clearTimeout(rereadT); rereadT = setTimeout(() => { if (parsed) readNotes(false); }, 400); };
  document.getElementById('yearInput').addEventListener('change', reread);
  document.getElementById('notesInput').addEventListener('input', reread);
  function readNotes(scroll) {
    const text = document.getElementById('notesInput').value;
    const year = parseInt(document.getElementById('yearInput').value, 10) || new Date().getFullYear();
    const r = parseNotes(text, year, gymsOf(data));
    const out = document.getElementById('importMsg');
    if (!r.workouts.length) {
      out.innerHTML = msgHTML('No workouts found. Each day needs to start with a date like "Nov 16:".', true);
      reviewBlock.hidden = true; return;
    }
    r.workouts.forEach(w => {
      w.dup = data.workouts.some(x => x.date === w.date);
      w.include = !w.dup;
    });
    r.workouts.sort((a, b) => a.date.localeCompare(b.date));
    parsed = r; reviewAll = false;
    const flagged = r.workouts.reduce((n, w) => n + w.exercises.reduce((k, ex) => k + ex.sets.filter(s => s.flag).length, 0), 0);
    const atGym = {}; r.workouts.forEach(w => { atGym[w.gym] = (atGym[w.gym] || 0) + 1; });
    const gymNote = Object.keys(atGym).length > 1 ? ' Gyms: ' + Object.entries(atGym).map(([g, n]) => esc(g) + ' (' + n + ')').join(', ') + '. Days without a gym name go to ' + esc(gymsOf(data)[0]) + '.' : '';
    out.innerHTML = msgHTML('Found ' + r.workouts.length + ' workout' + (r.workouts.length === 1 ? '' : 's') + (flagged ? ' (' + flagged + ' set' + (flagged > 1 ? 's' : '') + ' to check)' : '') + '. Look them over below, then save.' + gymNote);
    renderReview();
    reviewBlock.hidden = false;
    if (scroll) reviewBlock.scrollIntoView({ behavior: 'smooth' });
  }

  function renderReview() {
    let html = '';
    if (parsed.problems.length) {
      html += '<div class="problems"><b>Lines I couldn\'t read</b> (they won\'t be saved):<ul>' +
        parsed.problems.map(p => '<li><code>' + esc(p.line) + '</code> · ' + esc(p.why) + '</li>').join('') + '</ul></div>';
    }
    // a big paste can hold thousands of days: show the ones needing a look plus the first 30,
    // and only build a card's sets when it's opened
    const LIMIT = 30;
    const needs = w => w.dup || w.exercises.some(ex => ex.sets.some(s => s.flag));
    let shown = 0;
    html += parsed.workouts.map((w, wi) => {
      if (!reviewAll && !needs(w) && shown >= LIMIT) return '';
      shown++;
      const info = dayInfo(data, w);
      const nSets = w.exercises.reduce((n, ex) => n + ex.sets.length, 0);
      const nFlag = w.exercises.reduce((n, ex) => n + ex.sets.filter(s => s.flag).length, 0);
      const exHTML = nFlag ? setsHTML(w, wi) : '';
      return '<div class="review-card' + (w.include ? '' : ' skipped') + '">' +
        '<div class="review-head"><label><input type="checkbox" data-inc="' + wi + '"' + (w.include ? ' checked' : '') + '> <b>' +
        fmtDate(w.date, true) + '</b></label> <span class="labelpill">' + esc(info.label) + '</span>' +
        '<select data-gym="' + wi + '" aria-label="Gym">' + gymOptions(w.gym, parsed.workouts.map(x => x.gym)) + '</select>' +
        '<span class="variants">' + w.exercises.length + ' exercises · ' + nSets + ' sets</span>' +
        '<span class="flagnote tocheck">' + (nFlag ? nFlag + ' to check' : '') + '</span>' +
        (w.dup ? '<span class="flagnote">You already have a workout on this date</span>' : '') +
        '</div><details data-lazy="' + (nFlag ? '' : wi) + '"' + (nFlag ? ' open' : '') + '><summary>Show sets</summary>' + exHTML + '</details></div>';
    }).join('');
    const hidden = parsed.workouts.length - shown;
    if (hidden > 0) html += '<button type="button" class="btn ghost showall" id="reviewAllBtn">Show the other ' + hidden + ' days</button><p class="hint">They\'re all read fine and will be saved either way.</p>';
    reviewList.innerHTML = html;
  }
  function setsHTML(w, wi) {
      return w.exercises.map((ex, ei) => '<div style="margin:10px 0 0">' + groupTag(muscleOf(data, ex.name)) + ' <b>' + esc(canon(data, ex.name)) + '</b>' +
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
    updateToCheck(+tr.dataset.w, tr);
  });
  function updateToCheck(wi, el) {
    const n = parsed.workouts[wi].exercises.reduce((k, ex) => k + ex.sets.filter(s => s.flag).length, 0);
    const tag = el.closest('.review-card').querySelector('.tocheck');
    if (tag) tag.textContent = n ? n + ' to check' : '';
  }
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
    if (!keep.length) { document.getElementById('importMsg').innerHTML = msgHTML('Nothing to save: every day is unchecked.', true); window.scrollTo(0, 0); return; }
    keep.forEach(w => {
      const clean = {
        id: uid(), date: w.date, gym: w.gym, type: null, note: w.note, cardio: w.cardio || '',
        exercises: w.exercises.map(ex => ({
          name: ex.name, warmup: ex.warmup,
          sets: ex.sets.filter(s => s.weight != null || s.reps != null).map(s => ({ weight: s.weight, perDB: s.perDB, reps: s.reps, repsText: s.repsText, rir: s.rir, note: s.note, comment: s.comment || '' }))
        })).filter(ex => ex.sets.length)
      };
      clean.exercises.forEach(ex => registerName(data, ex.name));
      data.workouts.push(clean);
    });
    data.gyms = normalizeGyms(data); saveData(data);
    parsed = null;
    reviewBlock.hidden = true;
    document.getElementById('notesInput').value = '';
    const latest = keep.map(w => w.date).sort().pop();
    document.getElementById('importMsg').innerHTML = msgHTML('Saved ' + keep.length + ' workout' + (keep.length === 1 ? '' : 's') + '. <a href="calendar.html?date=' + latest + '">See ' + (keep.length === 1 ? 'it' : 'them') + ' on the calendar →</a>');
    renderExercises();
    window.scrollTo(0, 0);
  };
  document.getElementById('cancelImportBtn').onclick = () => { parsed = null; reviewBlock.hidden = true; document.getElementById('importMsg').innerHTML = ''; };

  /* ---- exercises table ---- */
  const exTable = document.getElementById('exTable');
  function renderExercises() {
    const names = allExerciseNames(data);
    if (!names.length) { exTable.innerHTML = '<p class="lead" style="margin:0">No exercises yet. Import your notes or log a workout.</p>'; return; }
    // one pass over every workout: which workouts use each exercise, and how it was written
    const cf = canonMap(data); const usedBy = {}, written = {};
    data.workouts.forEach(w => {
      const seen = new Set();
      w.exercises.forEach(ex => {
        const c = cf(ex.name), raw = cleanName(ex.name);
        if (!seen.has(c)) { seen.add(c); (usedBy[c] = usedBy[c] || []).push(w); }
        if (raw !== c) (written[c] = written[c] || new Set()).add(raw);
      });
    });
    const rows = names.map(n => {
      const used = usedBy[n] || [];
      const variants = [...(written[n] || [])];
      const info = muscleInfo(data, n);
      const counts = Object.entries(info.muscles).sort((a, b) => b[1] - a[1])
        .map(([m, k]) => '<span class="mchip' + (k < 1 ? ' half' : '') + '">' + MUSCLES[m].name + (k < 1 ? ' ½' : '') + '</span>').join('');
      const how = {
        you: 'You picked this',
        database: 'Matched: ' + esc(info.match || ''),
        predicted: 'Best guess: ' + esc(info.match || ''),
        keywords: 'Guessed from the name',
        group: 'From the group you picked earlier',
        none: ''
      }[info.source];
      const countsCell = info.source === 'none'
        ? '<span class="mwarn">Not recognized. Pick its main muscle →</span>'
        : (counts || '<span class="mnote">Not on the body diagram</span>') + (how ? '<div class="variants">' + how + '</div>' : '');
      const cur = (data.targets || {})[n] || '';
      const pick = '<select data-target aria-label="Main muscle for ' + esc(n) + '"><option value="">' + (info.source === 'none' ? 'Pick…' : 'Automatic') + '</option>' +
        MUSCLE_ORDER.map(m => '<option value="' + m + '"' + (m === cur ? ' selected' : '') + '>' + MUSCLES[m].name + '</option>').join('') + '</select>';
      return '<tr data-name="' + esc(n) + '"' + (info.source === 'none' ? ' class="unknown"' : '') + '><td><b>' + esc(n) + '</b>' + (variants.length ? '<div class="variants">Also written: ' + variants.map(esc).join(', ') + '</div>' : '') + '</td>' +
        '<td>' + used.length + '</td>' +
        '<td class="countscell">' + countsCell + '</td>' +
        '<td>' + pick + '</td>' +
        '<td><select data-merge aria-label="Merge ' + esc(n) + ' into"><option value="">—</option>' + names.filter(x => x !== n).map(x => '<option value="' + esc(x) + '">' + esc(x) + '</option>').join('') + '</select></td></tr>';
    }).join('');
    const merged = (data.autoMerged || []).map((m, i) =>
      '<li><b>' + esc(m.from) + '</b> → <b>' + esc(m.to) + '</b> <button type="button" class="btn ghost small" data-undo="' + i + '">Not the same</button></li>').join('');
    const needs = names.filter(n => muscleInfo(data, n).source === 'none').length;
    const guesses = names.filter(n => muscleInfo(data, n).source === 'predicted').length;
    const wasOpen = exTable.querySelector('details.exdetails')?.open;
    const sum = names.length + ' exercise' + (names.length === 1 ? '' : 's') + ' · ' +
      (needs ? '<b class="t-under">' + needs + ' need' + (needs === 1 ? 's' : '') + ' a muscle picked</b>' : guesses ? guesses + ' best guess' + (guesses === 1 ? '' : 'es') + ' to check' : 'all recognized');
    exTable.innerHTML = (merged ? '<div class="automerge"><p>Spotted as the same exercise (same lift, similar weights, never done together), so they\'re tracked as one:</p><ul>' + merged + '</ul></div>' : '') +
      '<details class="exdetails"' + (wasOpen || needs ? ' open' : '') + '><summary><span>' + sum + '</span><span class="pchange">Show the list</span></summary>' +
      '<table class="extable"><thead><tr><th>Exercise</th><th>Workouts</th><th>Counts toward</th><th>Main muscle</th><th>Same exercise as…</th></tr></thead><tbody>' + rows + '</tbody></table></details>';
  }
  exTable.addEventListener('click', e => {
    const b = e.target.closest('[data-undo]');
    if (!b) return;
    undoAutoMerge(data, +b.dataset.undo); saveData(data); renderExercises();
  });
  exTable.addEventListener('change', e => {
    const tr = e.target.closest('tr[data-name]');
    if (!tr) return;
    const name = tr.dataset.name;
    if (e.target.matches('[data-target]')) {
      const v = e.target.value;
      data.targets = data.targets || {};
      if (v) data.targets[name] = v; else delete data.targets[name];
      delete data.muscles[name]; // the old calendar-group pick is replaced by this
      saveData(data); renderExercises();
    }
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
  const showBackupWhen = () => {
    const el = document.getElementById('backupWhen'); if (!el) return;
    const last = lastBackup(), share = storeShare();
    el.textContent = (last ? 'Last backup: ' + fmtDate(last) + '.' : 'No backup downloaded yet.') +
      (share >= 0.5 ? ' Lift Log is using ' + Math.round(share * 100) + '% of the space this browser allows. Download a backup, then ask for help trimming old years before it fills up.' : '');
  };
  showBackupWhen();
  document.getElementById('exportBtn').onclick = () => {
    markBackup(); showBackupWhen();
    const blob = new Blob([JSON.stringify(packData(data))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'liftlog-backup-' + todayISO() + '.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  // your whole history back in the notes format you started with, oldest first, years included
  document.getElementById('notesBtn').onclick = () => {
    markBackup(); showBackupWhen();
    const list = sortedWorkouts(data).reverse();
    if (!list.length) { bmsg.innerHTML = msgHTML('No workouts to download yet.', true); return; }
    const blob = new Blob([list.map(w => workoutToNotes(data, w, true)).join('\n\n') + '\n'], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'liftlog-notes-' + todayISO() + '.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('restoreInput').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(txt => {
      const d = JSON.parse(txt);
      if (!d || !Array.isArray(d.workouts)) throw new Error('bad');
      if (!confirm('Replace everything here with the ' + d.workouts.length + ' workouts in this backup?' +
        (typeof account === 'function' && account() ? ' You\'re signed in, so your other devices get the same workouts.' : ''))) return;
      data = normalizeData(Object.assign({}, d, { demo: false, workouts: d.workouts.filter(w => !w.demo) }));
      tidyData(data); saveData(data); renderExercises();
      bmsg.innerHTML = msgHTML('Restored ' + d.workouts.length + ' workouts.');
    }).catch(() => { bmsg.innerHTML = msgHTML('That file isn\'t a Lift Log backup.', true); });
    e.target.value = '';
  };
  document.getElementById('wipeBtn').onclick = async () => {
    const acct = typeof account === 'function' && account();
    if (!confirm(acct
      ? 'Delete ALL workouts on this device and delete your account "' + acct.user + '"? Other devices keep their own copies. Download a backup first if you might want them.'
      : 'Delete ALL workouts saved in this browser? Download a backup first if you might want them.')) return;
    if (acct) {
      try { await deleteAccount(); }
      catch (e) { if (!confirm(syncErrorText(e) + ' Delete this device\'s workouts anyway? The account keeps its copy.')) return; signOut(); }
      drawAccount();
    }
    data = normalizeData({ keyV: KEY_VERSION });
    saveData(data); saveDraft(null); renderExercises();
    bmsg.innerHTML = msgHTML(acct ? 'All data and the account deleted.' : 'All data deleted.');
  };

  /* ---------- account (sync.js) ---------- */
  const acctSec = document.getElementById('account');
  let acctMode = 'signin', acctMsg = '', acctBad = false, acctCode = '';
  let serviceOk = false;
  function drawAccount() {
    if (!acctSec) return;
    acctSec.hidden = !(serviceOk || account());   // signed in: always show, so signing out stays possible
    if (acctSec.hidden) return;
    const box = document.getElementById('accountBox'), a = account();
    const note = acctMsg ? msgHTML(esc(acctMsg), acctBad) : '';
    if (acctCode) {
      // a new recovery code, shown once
      box.innerHTML = '<div class="reccard"><p class="acctline"><b>Your recovery code</b></p>' +
        '<p class="reccode" id="recCode">' + esc(acctCode) + '</p>' +
        '<p class="hint">Save it somewhere safe, like a screenshot or a note. If you forget your password, it\'s how you get back in. It won\'t be shown again.</p>' +
        '<div class="actions"><button class="btn ghost" type="button" data-acct="copycode">Copy</button>' +
        '<button class="btn" type="button" data-acct="savedcode">I saved it</button></div></div>';
      return;
    }
    if (a) {
      const st = syncState;
      const status = st && !st.ok ? st.error : st && st.at ? 'Synced ' + ago(st.at) + '.' : a.syncedAt ? 'Last synced ' + ago(a.syncedAt) + '.' : 'Syncing…';
      if (acctMode === 'repass' || acctMode === 'repass-forgot') {
        const forgot = acctMode === 'repass-forgot';
        box.innerHTML = '<form class="acctform" data-form="repass" novalidate><p class="acctline">Signed in as <b>' + esc(a.user) + '</b>.</p>' +
          '<input type="text" name="username" value="' + esc(a.user) + '" autocomplete="username" hidden>' +
          '<div class="row">' + (forgot ? '' : '<label class="field">Current password <input name="password" type="password" autocomplete="current-password" maxlength="200" required></label>') +
          '<label class="field">New password <input name="password1" type="password" autocomplete="new-password" maxlength="200" required></label>' +
          '<label class="field">New password again <input name="password2" type="password" autocomplete="new-password" maxlength="200" required></label></div>' +
          '<div class="actions"><button class="btn" type="submit">Change password</button><button class="btn ghost" type="button" data-acct="cancel">Cancel</button>' +
          (forgot ? '' : '<button class="linkbtn" type="button" data-acct="forgotcurrent">Forgot it?</button>') + '</div>' +
          '<p class="hint">' + (forgot ? 'This device is signed in, so it can set a new password without the old one. ' : '') +
          'Your other devices will ask you to sign in again with the new password.</p>' + note + '</form>';
        return;
      }
      box.innerHTML = '<p class="acctline">Signed in as <b>' + esc(a.user) + '</b>. <span class="' + (st && !st.ok ? 'badtext' : 'muted') + '">' + esc(status) + '</span></p>' +
        '<div class="actions"><button class="btn ghost" type="button" data-acct="sync">Sync now</button>' +
        '<button class="btn ghost" type="button" data-acct="signout">Sign out</button>' +
        '<button class="btn ghost" type="button" data-acct="repass">Change password</button>' +
        '<button class="btn danger" type="button" data-acct="delete">Delete account</button></div>' +
        (a.hasRecovery === false
          ? '<p class="hint recnudge">No recovery code yet. Make one so a forgotten password can\'t lock you out. <button class="linkbtn" type="button" data-acct="makecode">Make a recovery code</button></p>'
          : '<p class="hint">Lost your recovery code? <button class="linkbtn" type="button" data-acct="makecode">Make a new one</button></p>') + note;
      return;
    }
    if (acctMode === 'recover') {
      box.innerHTML = '<form class="acctform" data-form="recover" novalidate>' +
        '<div class="row">' +
        '<label class="field">Username <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required></label>' +
        '<label class="field">Recovery code <input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" required></label>' +
        '</div><div class="row">' +
        '<label class="field">New password <input name="password" type="password" autocomplete="new-password" maxlength="200" required></label>' +
        '<label class="field">New password again <input name="password2" type="password" autocomplete="new-password" maxlength="200" required></label>' +
        '</div>' +
        '<div class="actions"><button class="btn" type="submit">Reset password</button><button class="btn ghost" type="button" data-acct="cancel">Cancel</button></div>' +
        '<p class="hint">Use the recovery code you saved when you made the account. No code? If a device is still signed in, open Lift Log there and choose Change password, then Forgot it?</p>' + note + '</form>';
      return;
    }
    const create = acctMode === 'create';
    box.innerHTML = '<form class="acctform" novalidate>' +
      '<div class="row">' +
      '<label class="field">Username <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required></label>' +
      '<label class="field">Password <input name="password" type="password" autocomplete="' + (create ? 'new-password' : 'current-password') + '" maxlength="200" required></label>' +
      (create ? '<label class="field">Password again <input name="password2" type="password" autocomplete="new-password" maxlength="200" required></label>' : '') +
      '</div>' +
      '<div class="actions"><button class="btn" type="submit">' + (create ? 'Create account' : 'Sign in') + '</button>' +
      '<button class="btn ghost" type="button" data-acct="mode">' + (create ? 'I already have an account' : 'Create an account') + '</button>' +
      (create ? '' : '<button class="linkbtn" type="button" data-acct="forgot">Forgot password?</button>') + '</div>' +
      '<p class="hint">' + (create
        ? 'No email needed. Your workouts are encrypted on this device, so only you can open them. Next you\'ll get a recovery code, in case you ever forget your password.'
        : 'Workouts already on this device are added to your account.') + '</p>' + note + '</form>';
  }
  function ago(t) {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    if (m < 24 * 60) return Math.round(m / 60) + ' h ago';
    const d = new Date(t);
    return fmtDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  }
  const acctNote = (text, bad) => { acctMsg = text; acctBad = !!bad; drawAccount(); };
  let acctAfterCode = false;   // a new account: reload once its recovery code is saved, to show the merged workouts
  if (acctSec) {
    acctSec.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      if (f.dataset.form === 'repass') {
        if (f.password1.value.length < 8) return acctNote('Use a new password of at least 8 characters.', true);
        if (f.password1.value !== f.password2.value) return acctNote('The two new passwords don\'t match.', true);
        const btn = f.querySelector('button[type="submit"]');
        btn.disabled = true; btn.textContent = 'Changing…';
        try { await changePassword(f.password ? f.password.value : null, f.password1.value); acctMode = 'signin'; acctNote('Password changed.'); }
        catch (err) { acctNote(err.code === 401 ? 'That\'s not your current password.' : syncErrorText(err), true); }
        return;
      }
      if (f.dataset.form === 'recover') {
        const user = cleanUser(f.username.value);
        if (!/^[a-z0-9._-]{3,32}$/.test(user)) return acctNote('Type your username.', true);
        if (cleanCode(f.code.value).length !== 20) return acctNote('A recovery code has 20 letters and numbers. Check it and try again.', true);
        if (f.password.value.length < 8) return acctNote('Use a new password of at least 8 characters.', true);
        if (f.password.value !== f.password2.value) return acctNote('The two new passwords don\'t match.', true);
        const typed = [...f.querySelectorAll('input')].map(i => [i.name, i.value]);
        const btn = f.querySelector('button[type="submit"]');
        btn.disabled = true; btn.textContent = 'Resetting…';
        try { await resetPassword(user, f.code.value, f.password.value); location.reload(); }
        catch (err) {
          acctNote(syncErrorText(err), true);
          typed.forEach(([n, v]) => { const i = acctSec.querySelector('input[name="' + n + '"]'); if (i) i.value = v; });
        }
        return;
      }
      const user = cleanUser(f.username.value), pass = f.password.value, create = acctMode === 'create';
      if (!/^[a-z0-9._-]{3,32}$/.test(user)) return acctNote('Pick a username of 3 to 32 letters, numbers, dots, dashes or underscores.', true);
      if (pass.length < 8) return acctNote('Use a password of at least 8 characters.', true);
      if (create && pass !== f.password2.value) return acctNote('The two passwords don\'t match.', true);
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true; btn.textContent = create ? 'Creating…' : 'Signing in…';
      try {
        if (create) { acctCode = await createAccount(user, pass); acctMsg = ''; acctAfterCode = true; drawAccount(); return; }
        await signIn(user, pass);
        location.reload();   // show the merged workouts
      } catch (err) {
        const typed = [...f.querySelectorAll('input')].map(i => [i.name, i.value]);
        acctNote(err.code === 409 && !create ? SYNC_ERRORS[401] : syncErrorText(err), true);
        // keep what was typed, so trying again after a lost signal is one tap
        typed.forEach(([n, v]) => { const i = acctSec.querySelector('input[name="' + n + '"]'); if (i) i.value = v; });
      }
    });
    acctSec.addEventListener('click', async e => {
      const b = e.target.closest('[data-acct]'); if (!b) return;
      const act = b.dataset.acct;
      if (act === 'mode') { acctMode = acctMode === 'create' ? 'signin' : 'create'; acctMsg = ''; drawAccount(); acctSec.querySelector('input').focus(); return; }
      if (act === 'repass' || act === 'cancel' || act === 'forgot' || act === 'forgotcurrent') {
        acctMode = { repass: 'repass', cancel: 'signin', forgot: 'recover', forgotcurrent: 'repass-forgot' }[act]; acctMsg = ''; drawAccount();
        if (act !== 'cancel') acctSec.querySelector('input:not([hidden])').focus();
        return;
      }
      if (act === 'copycode') {
        try { await navigator.clipboard.writeText(acctCode); b.textContent = 'Copied'; }
        catch (err) { getSelection().selectAllChildren(document.getElementById('recCode')); b.textContent = 'Selected: copy it'; }
        return;
      }
      if (act === 'savedcode') {
        acctCode = '';
        if (acctAfterCode) { location.reload(); return; }
        acctNote('Recovery code saved.');
        return;
      }
      if (act === 'makecode') {
        if (account().hasRecovery !== false && !confirm('Make a new recovery code? The old one stops working.')) return;
        b.disabled = true; b.textContent = 'Making…';
        try { acctCode = await makeRecoveryCode(); acctMsg = ''; drawAccount(); }
        catch (err) { acctNote(syncErrorText(err), true); }
        return;
      }
      if (act === 'sync') { b.disabled = true; b.textContent = 'Syncing…'; await syncNow(); acctMsg = ''; drawAccount(); return; }
      if (act === 'signout') {
        if (!confirm('Sign out on this device? Your workouts stay here; they just stop syncing.')) return;
        signOut(); acctNote('Signed out. Your workouts are still on this device.');
        return;
      }
      if (act === 'delete') {
        const a = account();
        if (!confirm('Delete the account "' + a.user + '"? Its copy of your workouts is erased. The workouts on this device stay, and other devices keep theirs.')) return;
        try { await deleteAccount(); acctNote('Account deleted. Your workouts are still on this device.'); }
        catch (err) { acctNote(syncErrorText(err), true); }
      }
    });
    // a background sync refreshes the status line, but never redraws a form someone is typing in
    onSync(st => {
      if (acctCode) return;
      if (account()) { if (acctMode === 'signin') drawAccount(); }
      else if (st && st.signedOut) { acctMode = 'signin'; acctNote(st.error, true); }
    });
    serviceOk = localStorage.getItem(SERVICE_KEY) === '1' && syncAvailable();
    drawAccount();
    serviceHere().then(yes => { if (yes !== serviceOk) { serviceOk = yes; drawAccount(); } });
  }
}

/* ---------- start the right page ---------- */
({ log: initLog, calendar: initCalendar, progress: initProgress, import: initImport })[document.body.dataset.page]?.();

/* ---------- subtle tooltips ----------
   Hover (or keyboard focus) for a moment on a menu item or button to see what
   it does. On a phone, press and hold. */
const TIPS = [
  ['[data-acct="sync"]', 'Get changes from your other devices now (this also happens on its own)'],
  ['[data-acct="signout"]', 'Stop syncing on this device. Your workouts stay here.'],
  ['[data-acct="repass"]', 'Pick a new password. Your other devices will ask you to sign in again.'],
  ['[data-acct="forgot"]', 'Set a new password with your recovery code'],
  ['[data-acct="forgotcurrent"]', 'This device is signed in, so you can skip the old password'],
  ['[data-acct="copycode"]', 'Copy the code, then paste it somewhere safe'],
  ['[data-acct="delete"]', 'Erase the account and its copy. The workouts on your devices stay.'],
  ['nav.menu a[href="log.html"]', 'Start a workout with today\'s targets filled in'],
  ['nav.menu a[href="calendar.html"]', 'Every gym day, colored by what you trained'],
  ['nav.menu a[href="progress.html"]', 'Muscle balance and a graph for every lift'],
  ['nav.menu a[href="import.html"]', 'Paste in your notes, check exercise names, back up'],
  ['#prevMonth', 'Previous month'], ['#nextMonth', 'Next month'],
  ['#recapToggle', 'Hide or show this summary'], ['.recap-mini', 'This stretch: lifts up ▲, down ▼, new bests ★, hidden progress ◆'],
  ['#monthPick', 'Jump to any month and year'],
  ['[data-range]', 'How far back the chart goes'],
  ['#prevWeek', 'Earlier week'], ['#nextWeek', 'Later week'],
  ['[data-span="4"]', 'Average of the last 4 weeks. Steadier if you train each muscle about once a week'],
  ['[data-span="1"]', 'Just this one week'],
  ['[data-metric="heaviest"]', 'Heaviest weight you used that day'],
  ['[data-metric="e1rm"]', 'Estimated 1-rep max. Goes up with more weight or more reps'],
  ['[data-metric="volume"]', 'Weight × reps for every set, added up'],
  ['.daybtn:not(.plain)', 'Loads your last one of these with today\'s targets filled in'],
  ['.daybtn.plain', 'Start with no exercises and add your own'],
  ['[data-gym]', 'Different gyms have different machines, so each lift is only compared with the same gym'],
  ['.gymeditbtn', 'Add, rename or remove your gyms'],
  ['.gymname', 'Your gym. Add another with Edit gyms if you train somewhere else too'],
  ['.pastebox summary', 'Type or paste sets the way you write them in your notes, and they fill this workout'],
  ['[data-act="gym-main"]', 'Your main gym gets no tag on the calendar and is picked by default'],
  ['.checkbtn', 'Mark this set done (tap again to undo)'],
  ['.usebtn', 'Copy last time\'s numbers into this set'],
  ['[data-act="up"]', 'Move earlier. Targets adjust for how tired you\'ll be'],
  ['[data-act="down"]', 'Move later. Targets adjust for how tired you\'ll be'],
  ['[data-act="del-ex"]', 'Remove this exercise from today'],
  ['[data-act="del-set"]', 'Remove this set'],
  ['[data-act="add-set"]', 'Add another set'],
  ['[data-act="add-ex"]', 'Add this exercise to today'],
  ['[data-act="sg-add"]', 'Add it to today\'s workout'],
  ['[data-act="sg-set"]', 'Add one more set to this exercise'],
  ['[data-act="sg-swap"]', 'Replace the stalled exercise with this one'],
  ['[data-act="sg-move"]', 'Move it earlier in today\'s workout. Targets for every exercise adjust to the new order'],
  ['[data-act="save"]', 'Save the sets you finished'],
  ['[data-act="discard"]', 'Throw this workout away'],
  ['[data-d="type"]', 'Switching loads that day\'s exercises (sets you\'ve done stay). Auto picks the day from what you log'],
  ['[data-copy]', 'Copy this workout in your notes format'],
  ['[data-del]', 'Delete this workout'],
  ['a[href^="log.html?edit"]', 'Change this workout'],
  ['.daycell.has', 'See this workout'],
  ['.groupchips button', 'Show lifts for this muscle group'],
  ['.lifttile', 'Chart this lift'],
  ['select[data-merge]', 'Same exercise written another way? Pick the name to combine it with'],
  ['select[data-target]', 'Change the main muscle if the automatic one is wrong'],
  ['[data-undo]', 'Split these back into two exercises'],
  ['#readBtn', 'Read your pasted notes and preview them before saving'],
  ['#exportBtn', 'Download a file with all your workouts'],
  ['label[for="restoreInput"]', 'Load a backup file, on this or another device'],
  ['#wipeBtn', 'Erase everything saved in this browser'],
  ['#notesBtn', 'Download your whole history as text, in the same format as your notes'],
  // weekly goal
  ['.gchip.on:not(.bonus)', 'Done this week'],
  ['.gchip:not(.on):not(.bonus)', 'Part of your weekly goal. Not done yet this week'],
  ['.gchip.bonus', 'Nice to have, not required for the weekly goal'],
  ['.gwk.done', 'Goal met that week: every weekly day done'],
  ['.gwk.part', 'Went that week, but missed at least one weekly day'],
  ['.gwk:not(.done):not(.part)', 'No gym that week'],
  ['.wg-streak', 'Weeks in a row with your weekly goal met'],
  ['.wg-edit', 'Change which days you aim for each week'],
  // logging
  ['.labelpill', 'What this workout counts as, worked out from the sets you log'],
  ['.savecount', 'Sets marked done. Only these are saved'],
  ['.setno', 'Set number'],
  ['input.rir', 'Reps in reserve: how many more reps you could have done. 0 = failure, -1 = failed a rep. Ranges like 1-2 work'],
  ['.lastline', 'The last session of this exercise at this gym'],
  ['.target', 'Today\'s suggested target, from last time\'s weight, reps and RIR'],
  ['.badge.easier', 'Same weight and reps as last time, but with more reps left in the tank. You got stronger even though the numbers didn\'t move'],
  ['.badge.up', 'Better than last time on this set'],
  ['.badge.down', 'Below last time on this set'],
  ['.badge.same', 'Matched last time'],
  ['.badge:not(.up):not(.down):not(.same)', 'Compared with the same set last time'],
  ['.grouptag', 'Muscle group this exercise counts toward'],
  ['.sg-count', 'Number of suggestions'],
  ['.gympill', 'Done at another gym. Only compared with workouts at that same gym'],
  ['[data-recap]', 'Compare this stretch of time with the same length of time just before it'],
  ['.rc-pr', 'Your best estimated max ever on these lifts, beating everything you logged before this stretch'],
  ['.rc-up', 'Your best estimated max in this stretch beat your best in the stretch before it'],
  ['.rc-down', 'Your best estimated max in this stretch was lower than in the stretch before it'],
  ['.rc-hidden', 'Same or better weight and reps as the session before, with at least 1 more rep in reserve (RIR)'],
  ['.rc-stall', 'No higher estimated max in your last 3 sessions of these lifts'],
  ['.rc-new', 'You did these lifts this stretch but not in the one before, so there is nothing to compare'],
  ['.rc-back', 'You took 6+ weeks off these lifts, so a dip is expected and not counted as a drop'],
  ['.rc-lift', 'Show this lift on the chart below'],
  // calendar
  ['.dplus', 'Also trained: at least 35% of that workout\'s sets'],
  ['.daydot', 'This day\'s color: a mix of the muscle groups you trained'],
  ['.cardionote', 'Cardio is noted but not counted in sets or muscle balance'],
  ['.vsprev.up', 'Estimated max went up (lb) since your last session of this lift at this gym'],
  ['.vsprev.down', 'Estimated max went down (lb) since your last session of this lift at this gym'],
  ['.vsprev.flat', 'Compared with your last session of this lift at this gym'],
  ['.vsprev.easier', 'Same numbers as your last session here, with more reps left in the tank: hidden progress'],
  ['#pasteBtn', 'Pastes what you copied from your notes app and reads it in one tap'],
  // progress
  ['.planbox summary', 'Your weekly plan. Tap to change it'],
  ['.zk.z-none', 'Part of your plan, but no hard sets logged'],
  ['.zk.z-under', 'Under 5 hard sets a week. Still keeps muscle, but grows slowly'],
  ['.zk.z-solid', '5 to 9 hard sets a week. Normal, steady growth'],
  ['.zk.z-good', '10 to 20 hard sets a week. Where studies see the most growth'],
  ['.zk.z-over', 'Over 20 a week. Extra sets add little and cost recovery'],
  ['.mval', 'Hard sets per week for this muscle. Helper muscles count half'],
  ['.mscale', 'Lines at 5, 10 and 20 hard sets a week'],
  ['.mrow.z-skip', 'No day in your plan trains this, so it isn\'t flagged'],
  ['.balattend', 'Gym days in this period compared with your plan'],
  ['.lt-val', 'Your best set last session'],
  ['.lt-sub .delta', 'Change in your estimated 1-rep max'],
  ['.ch-stats .stat', 'Based on the metric picked above'],
  ['.sesstable th:nth-child(2)', 'Every set that session'],
  ['.sesstable th:nth-child(3)', 'The set with the highest estimated max'],
  ['.sesstable th:nth-child(5)', 'Estimated 1-rep max from your best set'],
  ['.sesstable th:nth-child(6)', 'Weight × reps for every set, added up'],
  ['.sesstable th:nth-child(7)', 'Change from the session before'],
  // import & exercises
  ['.mchip:not(.half)', 'Main muscle: each set counts as 1'],
  ['.mchip.half', 'Helper muscle: each set counts as ½'],
  ['.mwarn', 'The app couldn\'t tell what this is. Pick its main muscle so it gets counted'],
  ['.mnote', 'Counted for the calendar, but not one of the muscles on the body diagram'],
  ['.flagnote', 'Something in your note couldn\'t be read. Fill it in or delete the set']
];
function applyTips(root) {
  root.querySelectorAll('[title]:not(svg *)').forEach(el => { if (!el.dataset.tip) el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); });
  TIPS.forEach(([sel, tip]) => root.querySelectorAll(sel).forEach(el => { if (!el.dataset.tip) el.dataset.tip = tip; }));
}
(function tooltips() {
  const bubble = document.createElement('div');
  bubble.className = 'tip'; bubble.setAttribute('role', 'tooltip'); bubble.hidden = true;
  document.body.appendChild(bubble);
  let timer = null, current = null, hideTimer = null;
  const show = el => {
    current = el;
    bubble.textContent = el.dataset.tip;
    bubble.hidden = false;
    const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect();
    let top = r.bottom + 8;
    if (top + b.height > innerHeight - 8) top = r.top - b.height - 8;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - 8);
    bubble.style.top = (top + scrollY) + 'px'; bubble.style.left = (left + scrollX) + 'px';
    requestAnimationFrame(() => bubble.classList.add('on'));
  };
  const hide = () => { clearTimeout(timer); current = null; bubble.classList.remove('on'); bubble.hidden = true; };
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest('[data-tip]');
    if (el === current) return;
    hide();
    if (el) timer = setTimeout(() => show(el), 450);
  });
  document.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && !e.relatedTarget?.closest?.('[data-tip]')) hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible')) { hide(); timer = setTimeout(() => show(el), 300); } });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, { passive: true });
  // phones: press and hold
  document.addEventListener('touchstart', e => {
    const el = e.target.closest('[data-tip]');
    hide();
    if (el) timer = setTimeout(() => { show(el); clearTimeout(hideTimer); hideTimer = setTimeout(hide, 2200); }, 500);
  }, { passive: true });
  document.addEventListener('touchmove', () => clearTimeout(timer), { passive: true });
  document.addEventListener('touchend', () => clearTimeout(timer), { passive: true });
  applyTips(document);
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; applyTips(document); }); })
    .observe(document.body, { childList: true, subtree: true });
})();

/* signed in: say so in the footer, and offer a refresh when another device brings new workouts */
/* links on the right of the footer, with a dot between them */
function footLink(f, html) {
  let g = f.querySelector('.footlinks');
  if (!g) { g = document.createElement('span'); g.className = 'footlinks'; f.appendChild(g); }
  g.insertAdjacentHTML('beforeend', (g.children.length ? '<span class="dot"> · </span>' : '') + html);
}
function dropFootLink(el) {
  const prev = el.previousElementSibling, next = el.nextElementSibling;
  if (prev && prev.classList.contains('dot')) prev.remove(); else if (next && next.classList.contains('dot')) next.remove();
  el.remove();
}
if (typeof account === 'function') {
  const f = document.querySelector('footer .wrap');
  if (f && account()) f.textContent = 'Lift Log · Synced to your account, encrypted on this device.';
  else if (f && syncAvailable() && document.body.dataset.page !== 'import') {
    // point to the Account section once this site is known to have it
    const link = () => { if (!f.querySelector('a[href="import.html#account"]')) footLink(f, '<a href="import.html#account">Sync your phone and computer</a>'); };
    const seen = localStorage.getItem(SERVICE_KEY);
    if (seen === '1') link(); else if (seen === null) serviceHere().then(yes => { if (yes) link(); });
  }
}
if (typeof onSync === 'function') onSync(s => {
  if (!s || !s.ok || !s.changed || document.getElementById('syncNote') || document.body.dataset.page === 'import') return;
  const n = document.createElement('div');
  n.id = 'syncNote'; n.className = 'syncnote'; n.setAttribute('role', 'status');
  n.innerHTML = '<span>' + (s.fromTab ? 'Your workouts changed in another tab.' : 'New changes from your other devices.') + '</span> <button class="btn small" type="button">Refresh</button>';
  n.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(n);
});

/* "Install the app" in the footer whenever the browser offers it (Chrome, Edge, Samsung Internet);
   hidden once installed or when already running as the app */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installPrompt = e;
  const f = document.querySelector('footer .wrap');
  if (!f || f.querySelector('.installbtn') || matchMedia('(display-mode: standalone)').matches) return;
  footLink(f, '<button class="linkbtn installbtn" type="button" data-tip="Add Lift Log to your home screen or desktop. It opens like an app and works with no signal.">Install the app</button>');
  f.querySelector('.installbtn').onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => null);
    if (choice && choice.outcome === 'accepted') { const b = f.querySelector('.installbtn'); if (b) dropFootLink(b); }
    installPrompt = null;
  };
});
window.addEventListener('appinstalled', () => { const b = document.querySelector('.installbtn'); if (b) dropFootLink(b); });

/* save the site on this device so it opens with no signal (see sw.js) */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
