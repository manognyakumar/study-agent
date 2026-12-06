/* Study Agent prototype · Phase 2: real inputs (see PHASE2_PLAN.md).
 *
 * The Figma rules in js/app.js stay in charge of the screens. This file adds:
 *   1  a real "Enter manually" form            2  inline editors on the edit screens
 *   3  drag-and-drop Kanban (Move stays)        4  mark any card done / reopen it
 *   5  Web Speech dictation with a fallback     6  progress saved in localStorage
 *   7  timetable blocks worked out from the Kanban estimates and due dates
 *
 * How it fits in: a small task model sits next to the Figma variables. It reads the
 * Figma variables that already describe tasks (Project Draft's column, Reading notes'
 * day, which deadlines were confirmed) and keeps its own data for everything else.
 * Derived numbers (health %, timetable labels) are shown through view(), an overlay,
 * so the Figma variables keep their own values and the Figma conditions still work.
 */
(function () {
  'use strict';
  const D = window.SA_DATA;
  const KEY = 'study-agent/phase2/v1';
  const CAP = 4; // study hours per day, as in the Figma timetable ("of 4 h planned")

  // Figma variable IDs (names repeat across collections, so always by ID)
  const V = {
    health: '119:68', course: '119:69', courseName: '188:107',
    draftInfo: '119:74', isTodo: '119:76', isProgress: '119:77', draftDone: '200:107', draftPending: '200:108',
    isFour: '119:89', shifted: '119:88', wed: '119:80', thu: '119:81',
    dayLabel: '119:82', loadLabel: '119:83', loadNote: '119:84',
    mathTitle: '119:90', mathDate: '119:91', mathShort: '119:92',
    cTitle: '119:105', cCourse: '119:106', cDate: '119:107', cHours: '119:108',
    saved0: '119:137', saved1: '119:140',
    isteBarW: '200:109', isteBarColor: '200:110', isteWarn: '200:111', citWarn: '200:112',
    readingDay: '119:78', readingInfo: '119:79', labDate: '119:104', rit: '178:138', remText: '119:99',
  };
  const SYL = ['119:120', '119:123', '119:126', '119:129', '119:132'];   // which syllabus milestones are ticked
  const STITLE = ['119:122', '119:125', '119:128', '119:131', '119:134'];

  // Figma tap IDs this file builds on
  const T = {
    enterManually: '116:712', saveCapture: '116:855', stopRecording: '116:754',
    reviewRows: { '116:835': 'title', '116:840': 'course', '116:845': 'date', '116:850': 'hours' },
    editRows: { '116:893': 'title', '116:898': 'course', '116:903': 'date', '116:908': 'hours' },
    editDone: '116:913', editBack: '116:915',
    milestoneRows: ['116:1360', '116:1365', '116:1370', '116:1375', '116:1380'],
    move: '116:348', markDone: '200:146', reopen: '200:148',
    draftCard: { todo: '116:344', progress: '175:110', done: '200:132' }, readingCard: '116:350',
    wedPills: ['116:427', '188:116', '116:334'], thuPills: ['116:430', '188:119'],
    moveReading: '116:551', addSelected: '116:1262', linkRit: '116:1144', cancelRit: '116:1146', importProjectDraft: '116:610',
    courseRows: { 'CIT 260': '116:118', 'MATH 101': '116:124', 'ISTE 120': '116:130', 'CSEC 140': '116:136' },
  };

  const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // Day 0 is Monday, October 26, 2026. Days 0–6 are the sample week; later days hold coursework due after it.
  const CAL = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(2026, 9, 26 + i); const day = DAYN[d.getDay()]; const mon = MONN[d.getMonth()];
    return { i, day, long: `${day}, ${mon} ${d.getDate()}`, md: `${mon.slice(0, 3)} ${d.getDate()}`, short: `${day.slice(0, 3)} ${mon.slice(0, 3)} ${d.getDate()}` };
  });
  const WEEK = CAL.slice(0, 7);
  const LAST = 6;   // last day of the sample week
  // Syllabus milestones (Syllabus imported screen): due days; #1 is Lab Report 2, which CSEC 140 already has
  const MS_DUE = [7, null, 22, 38, 50];
  const COURSES = [
    { code: 'CIT 260', pct: '119:71', sel: '119:119' },
    { code: 'MATH 101', pct: '119:72', sel: '119:118' },
    { code: 'ISTE 120', pct: '119:73', sel: '119:116' },
    { code: 'CSEC 140', pct: '119:70', sel: '119:117' },
  ];
  // Pending coursework the course details list but this week's board doesn't; it counts toward a course's hours.
  // Math Quiz and HW3 join the board once confirmed on Add deadlines, so they only count here until then.
  const offBoardHours = (S, code) => ({
    'MATH 101': S[V.saved0] ? 0 : 1, /* Math Quiz */ 'CIT 260': S[V.saved1] ? 0 : 3, /* HW3 Prototyping */
  }[code] || 0);
  const EVENTS = [{ day: 3, title: 'Sketch review', start: 14, hours: 1 }]; // fixed class events (Figma: Thu 2:00–3:00 PM)
  const COLS = ['todo', 'progress', 'done'];
  const COL_NAME = { todo: 'To do', progress: 'In progress', done: 'Done' };
  const TODAY = 0; // Monday, October 26

  let api = null;
  let m = fresh();
  let ui = { edit: null, err: '', speech: null, fieldOpened: false, prev: null };

  function fresh() { return { cols: {}, custom: [], doneSeq: {}, seq: 0, day: 2, miles: [] }; }

  /* ---------- formatting ---------- */
  const fmtNum = (h) => String(Math.round(h * 10) / 10);
  const hoursLong = (h) => (h === 1 ? '1 hour' : `${fmtNum(h)} hours`);
  const hoursShort = (h) => `${fmtNum(h)} h`;
  const parseHours = (s) => parseFloat(String(s)) || 0;
  const pct = (s) => parseFloat(String(s)) || 0;
  const dayByLong = (s) => CAL.findIndex((d) => d.long === s);
  const dayByShort = (s) => CAL.findIndex((d) => d.short === s);
  function clock(h) { const hh = Math.floor(h); return `${((hh + 11) % 12) + 1}:${h % 1 ? '30' : '00'}`; }
  const span = (s, h) => `${clock(s)}–${clock(s + h)} ${s + h >= 12 ? 'PM' : 'AM'} · ${hoursShort(h)}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- the task model ---------- */
  // Every task on this week's board, in board order. Figma-owned facts come from the variables.
  function tasks(S) {
    const col = (id) => m.cols[id] || 'todo';
    const list = [
      { id: 'draft', title: 'Project Draft', course: 'ISTE 120', due: 4, hours: S[V.isFour] ? 4 : 2, day: 2,
        col: S[V.draftDone] ? 'done' : S[V.isProgress] ? 'progress' : 'todo', doneText: 'Completed Oct 28' },
      { id: 'reading', title: 'Reading notes', course: 'MATH 101', due: null, hours: 1,
        day: S[V.shifted] ? 3 : 2, fromDay: S[V.shifted] ? 2 : null, col: col('reading') },
    ];
    if (S[V.saved0]) list.push({ id: 'mathquiz', title: S[V.mathTitle], course: 'MATH 101', due: Math.max(0, dayByShort(S[V.mathShort])), hours: 1, col: col('mathquiz') });
    if (S[V.saved1]) list.push({ id: 'hw3', title: 'HW3 Prototyping', course: 'CIT 260', due: 2, hours: 3, col: col('hw3') });
    m.custom.forEach((c) => list.push(Object.assign({}, c, { col: col(c.id) })));
    // Coursework due after this week (Course details lists it); syllabus milestones join it once imported
    const miles = m.miles || [];
    const lab = dayByShort(String(S[V.labDate]).replace(/^Due\s+/, '').split(' · ')[0]);
    const labMile = miles.find((x) => x.i === 1);
    list.push({ id: 'midterm', title: 'Midterm Review', course: 'ISTE 120', due: 11, hours: 2, col: col('midterm') });
    list.push({ id: 'lab2', title: labMile ? labMile.title : 'Lab Report 2', course: 'CSEC 140', due: lab < 0 ? 17 : lab, hours: 2, col: col('lab2'), board: !!labMile });
    miles.filter((x) => x.i !== 1).forEach((x) => list.push({ id: 'ms' + x.i, title: x.title, course: 'CSEC 140', due: MS_DUE[x.i], hours: 1, col: col('ms' + x.i), board: true }));
    list.forEach((t) => { if (t.col === 'done' && !t.doneText) t.doneText = 'Completed Oct 26'; });
    list.filter((t) => t.day == null && t.due > LAST).forEach((t) => { t.day = -1; });   // not this week's study blocks
    // Tasks without a fixed day get the earliest day before their due date with room left (done tasks keep their slot)
    const load = WEEK.map((d) => EVENTS.filter((e) => e.day === d.i).reduce((a, e) => a + e.hours, 0));
    list.filter((t) => t.day != null).forEach((t) => { load[t.day] += t.hours; });
    list.filter((t) => t.day == null).sort((a, b) => a.due - b.due).forEach((t) => {
      const last = Math.max(TODAY, t.due - 1);
      let pick = -1;
      for (let d = TODAY; d <= last && pick < 0; d++) if (load[d] + t.hours <= CAP) pick = d;
      if (pick < 0) for (let d = TODAY; d <= last; d++) if (pick < 0 || load[d] < load[pick]) pick = d;
      t.day = pick; load[pick] += t.hours;
    });
    return list;
  }
  const pending = (t) => t.col !== 'done';
  // On the Kanban: this week's work, imported milestones, and anything already started or finished
  const onBoard = (t) => t.board || t.due == null || t.due <= LAST || t.col !== 'todo';

  // One day of the timetable: fixed events, then study blocks packed from 1:00 PM
  function dayPlan(S, day) {
    const list = tasks(S);
    const events = EVENTS.filter((e) => e.day === day);
    let at = Math.max(13, ...events.map((e) => e.start + e.hours));
    const blocks = events.map((e) => ({ title: e.title, label: span(e.start, e.hours), hours: e.hours }));
    const mine = list.filter((t) => pending(t) && t.day === day);
    mine.forEach((t) => { blocks.push({ title: t.title, label: span(at, t.hours), hours: t.hours, task: t }); at += t.hours; });
    const planned = blocks.reduce((a, b) => a + b.hours, 0);
    const name = WEEK[day].day;
    let note = 'Study blocks are based on Kanban estimates.';
    const doneHere = list.filter((t) => t.col === 'done' && t.day === day)
      .sort((a, b) => (m.doneSeq[b.id] || 0) - (m.doneSeq[a.id] || 0))[0];
    const movedAway = list.find((t) => pending(t) && t.fromDay === day && t.day !== day);
    const movedHere = list.find((t) => pending(t) && t.day === day && t.fromDay != null && t.fromDay !== day);
    if (planned > CAP) note = 'Over capacity. Move a study block in Kanban.';
    else if (doneHere) {
      if (!mine.length && !events.length) note = `${doneHere.title} is done. ${name} is free.`;
      else if (mine.length === 1) note = `${doneHere.title} is done. Only ${mine[0].title.toLowerCase()} left.`;
      else note = `${doneHere.title} is done.`;
    } else if (movedAway) {
      note = planned + movedAway.hours > CAP
        ? `The ${movedAway.title.split(' ')[0].toLowerCase()} block now fits on ${WEEK[movedAway.day].day}.`
        : `${movedAway.title} moved to ${WEEK[movedAway.day].day}.`;
    } else if (movedHere) note = `${movedHere.title} moved here from ${WEEK[movedHere.fromDay].day}.`;
    return { blocks, planned, label: `${fmtNum(planned)} of ${CAP} h planned`, note, long: WEEK[day].long };
  }

  // Health %: each course starts from its Figma value; finishing a task closes the gap to 100%
  // in proportion to its share of that course's hours. Project Draft keeps Figma's own +30 rule.
  function health(S) {
    const list = tasks(S);
    const out = {}; let sum = 0;
    COURSES.forEach((c) => {
      const base = pct(S[c.pct]);
      const mine = list.filter((t) => t.course === c.code);
      const total = mine.reduce((a, t) => a + t.hours, 0) + offBoardHours(S, c.code);
      const done = mine.filter((t) => t.col === 'done' && t.id !== 'draft').reduce((a, t) => a + t.hours, 0);
      const gain = total ? (100 - base) * done / total : 0;
      out[c.code] = Math.round(base + gain); sum += out[c.code];
    });
    out.overall = Math.round(sum / COURSES.length);
    return out;
  }
  const barColor = (p) => (p >= 70 ? '#2f8f5b' : '#d99a1e');

  // Display overlay: Figma state + derived values. Figma's own variables are never overwritten.
  function view(S) {
    const o = Object.create(null);
    Object.assign(o, S);
    const h = health(S);
    COURSES.forEach((c) => { o[c.pct] = h[c.code] + '%'; });
    o[V.health] = h.overall + '%';
    if (S[V.courseName] in h) o[V.course] = `${S[V.courseName]} · ${h[S[V.courseName]]}%`;
    o[V.isteBarW] = h['ISTE 120'] * 1.2;
    o[V.isteBarColor] = barColor(h['ISTE 120']);
    const low = lowest(h);
    o[V.isteWarn] = low === 'ISTE 120';
    o[V.citWarn] = low === 'CIT 260';
    const plan = dayPlan(S, m.day);
    o[V.wed] = m.day === 2; o[V.thu] = m.day === 3;
    o[V.dayLabel] = plan.long; o[V.loadLabel] = plan.label; o[V.loadNote] = plan.note;
    return o;
  }
  function lowest(h) { return COURSES.map((c) => c.code).reduce((a, b) => (h[b] < h[a] ? b : a)); }

  /* ---------- moving cards (drag, Move button, Mark done, Reopen) ---------- */
  function moveTask(id, to) {
    const S = api.state;
    const t = tasks(S).find((x) => x.id === id);
    if (!t || t.col === to) return;
    if (id === 'draft') {
      // Project Draft runs the Figma rules, so its detail screen, health and timetable texts stay Figma's
      if (to === 'progress' && t.col === 'todo') api.tap(T.move);
      else if (to === 'progress') api.tap(T.reopen);
      else if (to === 'done') api.tap(T.markDone);
      else {
        if (t.col === 'done') api.tap(T.reopen);
        S[V.isTodo] = true; S[V.isProgress] = false;
      }
      if (api.screen !== 'Plan Hub') api.show('Plan Hub'); else api.refresh();
      return;
    }
    m.cols[id] = to;
    if (to === 'done') m.doneSeq[id] = ++m.seq; else delete m.doneSeq[id];
    api.refresh();
  }

  /* ---------- taps ---------- */
  // Return true when Phase 2 handled the tap instead of the Figma rules
  function tap(id) {
    const S = api.state;
    if (id.startsWith('p2:')) {
      const [, kind, arg] = id.split(':');
      if (kind === 'move') moveTask(arg, nextCol(arg));
      else if (kind === 'reopen') moveTask(arg, 'progress');
      else if (kind === 'toggle') { const t = tasks(S).find((x) => x.id === arg); if (t) moveTask(arg, t.col === 'done' ? 'todo' : 'done'); }
      else if (kind === 'day') { m.day = +arg; api.refresh(); }
      else if (kind === 'edit') { openEditor(arg); }
      else if (kind === 'reset') resetAll();
      else if (kind === 'mode') window.SA_SET_MODE('real', '#/home');
      return true;
    }
    if (id === T.enterManually) {
      Object.assign(S, blankCapture());
      ui.edit = 'title'; ui.err = ''; ui.fieldOpened = true;
      api.show('Edit task');
      return true;
    }
    if (id in T.editRows) { openEditor(T.editRows[id]); return true; }
    const mi = T.milestoneRows.indexOf(id);
    if (mi >= 0) { openEditor('ms' + mi); return true; }
    if ((id === T.editDone || id === T.saveCapture) && !String(S[V.cTitle]).trim()) {
      ui.edit = 'title'; ui.err = 'Add a title before saving.'; ui.fieldOpened = true;
      if (api.screen === 'Edit task') api.refresh(); else api.show('Edit task');
      return true;
    }
    if (id === T.stopRecording) stopSpeech(true);
    if (id === T.moveReading && S[V.shifted]) {   // the button reads "Move back to Wednesday" once moved
      Object.assign(S, { [V.readingDay]: 'Wednesday, October 28', [V.readingInfo]: 'Wed · 1 h', [V.shifted]: false });
      api.show('Plan Hub');
      return true;
    }
    return false;
  }
  function blankCapture() { return { [V.cTitle]: '', [V.cCourse]: 'CIT 260', [V.cDate]: WEEK[1].long, [V.cHours]: hoursLong(1) }; }
  function nextCol(id) { const t = tasks(api.state).find((x) => x.id === id); return t.col === 'todo' ? 'progress' : t.col === 'progress' ? 'done' : 'progress'; }
  function openEditor(f) { ui.err = ''; ui.edit = ui.edit === f ? null : f; ui.fieldOpened = !!ui.edit; api.refresh(); }

  // After the Figma rules ran (before navigation)
  function afterTap(id, nav) {
    const S = api.state;
    // "Detected from myCourses" needs myCourses: when it's disconnected, the Add tab asks to link it first
    if (nav.to === 'Add deadlines' && !S[V.rit] && id !== T.linkRit) nav.to = 'Link myCourses';
    // Cancel on Link myCourses goes back where you came from (Figma always went to the first-run screen)
    if (id === T.cancelRit && ui.prev && ui.prev !== 'Link myCourses') nav.to = ui.prev;
    if (id === T.addSelected && nav.to === 'Syllabus imported') {
      m.miles = SYL.map((v, i) => (S[v] ? { i, title: String(S[STITLE[i]]) } : null)).filter(Boolean);
    }
    if (nav.to && nav.to !== api.screen) { ui.prev = api.screen; ui.edit = null; ui.err = ''; }
    if (id in T.reviewRows) { ui.edit = T.reviewRows[id]; ui.fieldOpened = true; }
    if (T.wedPills.includes(id)) m.day = 2;
    if (T.thuPills.includes(id)) m.day = 3;
    if (id === T.saveCapture) {
      const due = dayByLong(S[V.cDate]);
      m.custom.push({ id: 'c' + (++m.seq), title: String(S[V.cTitle]).trim(), course: S[V.cCourse], due: due < 0 ? 4 : due, hours: parseHours(S[V.cHours]) || 1 });
    }
    if (id === T.stopRecording && ui.speech && ui.speech.text) {
      // what was heard, on top of the same defaults as Enter manually (not the sample's answers)
      Object.assign(S, blankCapture(), { [V.cTitle]: ui.speech.text.slice(0, 60) }, parseSpeech(ui.speech.text, S));
    }
  }

  /* ---------- rendering the generated parts ---------- */
  // Templates are taken from the exported Figma screens, so generated rows look exactly like Figma's
  const docs = {};
  function doc(name) {
    if (!docs[name]) { const t = document.createElement('template'); t.innerHTML = D.screens[name]; docs[name] = t.content; }
    return docs[name];
  }
  const outer = (name, sel) => doc(name).querySelector(sel).outerHTML;
  let TPL = null;
  function templates() {
    if (TPL) return TPL;
    TPL = {
      card: outer('Plan Hub', '[data-tap="116:350"]'),
      doneStatic: [...doc('Plan Hub').querySelectorAll('.k683kns:not([data-tap])')].find((n) => n.textContent.includes('Chapter 3 Review')).outerHTML,
      dueRow: outer('Dashboard', '[data-v="119:137"]'),
      pendRow: outer('Course details', '[data-name="Midterm Review"]'),
      doneRow: outer('Course details', '[data-name="Chapter 3 Review (completed)"]'),
      block: outer('Timetable', '[data-name="Reading notes"]'),
      warn: '<i class="ic k1hbuz0d" data-svg="v1n6vajm"></i>',
      chips: {},
    };
    Object.entries(T.courseRows).forEach(([code, tapId]) => {
      const row = doc('Dashboard').querySelector(`[data-tap="${tapId}"]`);
      TPL.chips[code] = [...row.querySelectorAll('div')].find((d) => d.children.length === 1 && d.textContent.trim() === code).outerHTML;
    });
    return TPL;
  }
  const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
  function gen(s) { const el = html(s); el.classList.add('p2-gen'); el.removeAttribute('data-v'); el.removeAttribute('data-name'); return el; }
  const setText = (el, sel, text) => { const n = typeof sel === 'string' ? el.querySelector(sel) : el.querySelectorAll('p')[sel]; if (n) n.textContent = text; };

  function render(name, root) {
    if (!root) return;
    root.querySelectorAll('.p2-gen').forEach((n) => n.remove());
    root.querySelectorAll('.p2-off').forEach((n) => n.classList.remove('p2-off'));
    if (name !== 'Listening') stopSpeech(false);
    const fn = RENDER[name];
    if (fn) fn(root, api.state);
    if (name !== 'Edit task' && name !== 'Edit detected task' && name !== 'Edit milestone') ui.fieldOpened = false;
    api.hydrate(root);
  }
  const content = (root) => root.children[1];
  const off = (el) => el && el.classList.add('p2-off');

  const RENDER = {
    'Plan Hub': renderBoard,
    Timetable: renderTimetable,
    Dashboard: renderDashboard,
    'Course details': renderCourse,
    'Edit task': renderEditTask,
    'Review task': (root) => content(root).classList.add('p2-scroll'),
    'Edit detected task': renderEditDetected,
    'Edit milestone': renderEditMilestone,
    Listening: renderListening,
    Settings: renderSettings,
    'Reading notes': (root, S) => { if (S[V.shifted]) setText(root.querySelector(`[data-tap="${T.moveReading}"]`), 0, 'Move back to Wednesday'); },
    'Add deadlines': (root) => {
      // Project Draft is already on the board; confirming it links the syllabus date, it doesn't add a copy
      const row = root.querySelector(`[data-tap="${T.importProjectDraft}"]`);
      const where = row && [...row.querySelectorAll('p')].find((p) => p.textContent.startsWith('ISTE 120'));
      if (where) where.textContent = 'ISTE 120 · Fri Oct 30 · on your board';
    },
  };

  /* Item 3 + 4: the Kanban board is drawn from the task model */
  function renderBoard(root, S) {
    const tp = templates();
    content(root).classList.add('p2-scroll');
    ['New captured task', 'Math Quiz', 'HW3 Prototyping'].forEach((n) => off(root.querySelector(`[data-name="${n}"]`)));
    const cols = [...root.querySelectorAll('.kxtyqqc > .kcu866e')];
    root.querySelector('.kxtyqqc').classList.add('p2-board');
    const list = tasks(S).filter(onBoard);
    cols.forEach((colEl, ci) => {
      const col = COLS[ci];
      colEl.classList.add('p2-col'); colEl.dataset.col = col;
      [...colEl.children].slice(1).forEach((n) => n.remove());   // Figma's fixed cards are replaced by the model's
      const mine = list.filter((t) => t.col === col);
      if (col === 'done') mine.sort((a, b) => (m.doneSeq[b.id] || 0) - (m.doneSeq[a.id] || 0));
      else mine.sort((a, b) => (a.due > LAST ? a.due : 0) - (b.due > LAST ? b.due : 0));   // this week's cards keep Figma's order; later ones follow by date
      mine.forEach((t) => colEl.appendChild(card(t, tp)));
      if (col === 'done') colEl.appendChild(gen(tp.doneStatic));
    });
    bindDrag(root);
  }
  function card(t, tp) {
    const wrap = gen('<div class="k1okx6s4 p2-card"></div>');
    wrap.dataset.task = t.id;
    const open = t.id === 'draft' ? T.draftCard[t.col] : t.id === 'reading' ? T.readingCard : null;
    // cards without a detail screen are not buttons; they move by drag or their action button
    const c = gen(open ? tp.card : tp.card.replace(/^<button/, '<div').replace(/<\/button>$/, '</div>'));
    const info = t.col === 'done' ? t.doneText : t.id === 'reading' ? `${WEEK[t.day].short.slice(0, 3)} · ${hoursShort(t.hours)}` : `${CAL[t.due].short} · ${hoursShort(t.hours)}`;
    setText(c, 0, t.title); setText(c, 1, t.course); setText(c, 2, info);
    if (open) c.dataset.tap = open;
    else {
      c.removeAttribute('data-tap'); c.classList.add('p2-static');
      const icons = c.querySelectorAll('i.ic'); if (icons.length > 1) icons[icons.length - 1].remove();   // no detail screen, so no edit pencil
    }
    c.setAttribute('aria-label', `${t.title}, ${t.course}, ${COL_NAME[t.col]}. ${info}`);
    wrap.appendChild(c);
    const label = t.col === 'todo' ? 'Move' : t.col === 'progress' ? 'Mark done' : 'Reopen';
    const act = gen('<button class="keyvzky p2-act"><p class="t knxc6jp"></p></button>');
    act.firstChild.textContent = label;
    act.dataset.tap = t.id === 'draft' && t.col === 'todo' ? T.move : t.col === 'done' ? 'p2:reopen:' + t.id : 'p2:move:' + t.id;
    act.setAttribute('aria-label', t.col === 'todo' ? `Move ${t.title} to In progress` : t.col === 'progress' ? `Mark ${t.title} as done` : `Reopen ${t.title}`);
    wrap.appendChild(act);
    return wrap;
  }

  // Pointer-based drag: mouse, pen and touch. On touch, a sideways drag moves the card; up/down scrolls.
  function bindDrag(root) {
    if (root.dataset.p2drag) return;
    root.dataset.p2drag = '1';
    let d = null; let swallow = false;
    const scale = () => parseFloat(getComputedStyle(document.getElementById('device')).getPropertyValue('--scale')) || 1;
    // the column under the pointer, looking past the dragged card itself
    const colAt = (x, y) => document.elementsFromPoint(x, y).filter((e) => !e.closest('.p2-dragging'))
      .map((e) => e.closest('.p2-col')).find(Boolean);
    root.addEventListener('pointerdown', (e) => {
      const wrap = e.target.closest('.p2-card');
      if (!wrap || e.target.closest('.p2-act') || e.button > 0) return;
      d = { wrap, id: wrap.dataset.task, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, touch: e.pointerType === 'touch' };
    });
    root.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) {
        if (Math.abs(dx) < 6 && (d.touch || Math.abs(dy) < 6)) return;
        d.on = true; try { d.wrap.setPointerCapture(d.pid); } catch (err) { /* synthetic pointer */ } d.wrap.classList.add('p2-dragging');
      }
      e.preventDefault();
      const s = scale();
      d.wrap.style.transform = `translate(${dx / s}px, ${dy / s}px)`;
      root.querySelectorAll('.p2-over').forEach((n) => n.classList.remove('p2-over'));
      const c = colAt(e.clientX, e.clientY); if (c) c.classList.add('p2-over');
    });
    const end = (e, drop) => {
      if (!d || e.pointerId !== d.pid) return;
      const was = d; d = null;
      root.querySelectorAll('.p2-over').forEach((n) => n.classList.remove('p2-over'));
      if (!was.on) return;
      swallow = true; setTimeout(() => { swallow = false; }, 0);
      was.wrap.classList.remove('p2-dragging'); was.wrap.style.transform = '';
      const c = drop && colAt(e.clientX, e.clientY);
      if (c) moveTask(was.id, c.dataset.col);
    };
    root.addEventListener('pointerup', (e) => end(e, true));
    root.addEventListener('pointercancel', (e) => end(e, false));
    root.addEventListener('click', (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
  }

  /* Item 7: timetable from the Kanban estimates */
  function renderTimetable(root, S) {
    content(root).classList.add('p2-scroll');
    const plan = dayPlan(S, m.day);
    // day pills: every day can be picked; Figma's Wed/Thu pills keep their own on/off variants
    const pills = root.querySelector('[data-tap="116:427"]').parentElement;
    const variants = { '116:427': [2, true], '188:116': [2, false], '116:430': [3, false], '188:119': [3, true] };
    [...pills.children].forEach((el) => {
      if (el.dataset.tap in variants) { const [day, on] = variants[el.dataset.tap]; el.classList.toggle('is-hidden', (m.day === day) !== on); return; }
      const i = WEEK.findIndex((w) => w.short.slice(0, 3) === el.firstElementChild.textContent);
      if (i < 0) return;
      el.dataset.tap = 'p2:day:' + i; el.setAttribute('role', 'button'); el.tabIndex = 0;
      el.setAttribute('aria-label', WEEK[i].long);
      const on = m.day === i;
      el.className = on ? 'k1r56xjp' : 'k1m1k0v2';
      el.children[0].className = 't ' + (on ? 'k1td641f' : 'k1v84pkx');
      el.children[1].className = 't ' + (on ? 'k2omlrp' : 'ktad9ae');
    });
    ['Project Draft block (pending only)', 'Reading notes', 'Sketch review'].forEach((n) => off(root.querySelector(`[data-name="${n}"]`)));
    const adjust = root.querySelector('[data-tap="116:460"]');
    const tpl = templates().block;
    plan.blocks.forEach((b) => {
      const el = gen(tpl);
      setText(el, 0, b.title); setText(el, 1, b.label);
      adjust.before(el);
    });
  }

  /* Item 4: dashboard due list, bars and the ⚠ on the weakest course */
  function renderDashboard(root, S) {
    const tp = templates();
    content(root).classList.add('p2-scroll');
    const list = tasks(S);
    const h = health(S);
    const low = lowest(h);
    Object.entries(T.courseRows).forEach(([code, tapId]) => {
      const row = root.querySelector(`[data-tap="${tapId}"]`);
      const bar = row.querySelector('.k8fn031 > div');
      bar.style.width = h[code] * 1.2 + 'px'; bar.style.background = barColor(h[code]);
      if (low === code && !row.querySelector('i.ic')) row.appendChild(gen(tp.warn));
    });
    const byId = Object.fromEntries(list.map((t) => [t.id, t]));
    if (byId.mathquiz && byId.mathquiz.col === 'done') off(root.querySelector('[data-name="Math Quiz"]'));
    if (byId.hw3 && byId.hw3.col === 'done') off(root.querySelector('[data-name="HW3 Prototyping"]'));
    const hw3 = root.querySelector('[data-name="HW3 Prototyping"]');
    let after = hw3;
    list.filter((t) => /^c\d/.test(t.id) && pending(t) && t.due <= LAST).forEach((t) => {
      const el = gen(tp.dueRow);
      setText(el, 0, t.title); setText(el, 1, CAL[t.due].short);
      el.lastElementChild.replaceWith(html(tp.chips[t.course]));
      after.after(el); after = el;
    });
    const due = list.filter((t) => t.due != null && t.due <= LAST && pending(t)).length;
    // Reminders (Settings: 1 or 2 days before): what's due that soon
    const ahead = parseInt(S[V.remText], 10) || 1;
    const soon = list.filter((t) => pending(t) && t.due != null && t.due - TODAY >= 0 && t.due - TODAY <= ahead).sort((a, b) => a.due - b.due);
    if (soon.length) {
      const what = `${soon[0].title} is due ${soon[0].due === TODAY ? 'today' : soon[0].due === TODAY + 1 ? 'tomorrow' : CAL[soon[0].due].day}`;
      const box = gen(`<div class="kb9yf38 p2-remind" role="status"><p class="t kdyxcv">⏰ ${esc(what)}${soon.length > 1 ? ` (+${soon.length - 1} more)` : ''}</p></div>`);
      root.querySelector('.kk2h2s4').after(box);
    }
    const empty = root.querySelector('[data-name="Due empty (no confirmed items)"]');
    empty.classList.toggle('is-hidden', due > 0);
    empty.querySelector('[data-name="All caught up"]').classList.toggle('is-hidden', due > 0);
  }

  /* Item 4: course details list the course's tasks; the ☐ / ☑ marks a task done or reopens it */
  function renderCourse(root, S) {
    const tp = templates();
    content(root).classList.add('p2-scroll');
    const code = S[V.courseName];
    const list = tasks(S).filter((t) => t.course === code && t.id !== 'draft' && t.id !== 'reading').sort((a, b) => a.due - b.due);
    off(root.querySelector('[data-name="Midterm Review"]'));   // drawn from the model below
    off(root.querySelector('[data-name="Lab Report 2"]'));
    const back = root.querySelector('[data-tap="116:248"]');
    const pendAnchor = root.querySelector('[data-name="Completed"]');
    let doneHead = code === 'ISTE 120' ? null : gen('<div class="kk2h2s4"><p class="t k15lb4cl">Completed</p></div>');
    list.forEach((t) => {
      if (t.id === 'mathquiz' || t.id === 'hw3') {
        if (t.col !== 'done') return;               // Figma already lists it as pending
        off(root.querySelector(`[data-name="${t.id === 'hw3' ? 'HW3 Prototyping' : 'Math Quiz'}"]`));
      }
      if (pending(t)) {
        const el = gen(tp.pendRow);
        setText(el, 1, t.title); setText(el, 2, `Due ${CAL[t.due].short} · ${hoursShort(t.hours)}`);
        const n = t.due - TODAY; setText(el, 3, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
        checkbox(el, t, `Mark ${t.title} as done`);
        pendAnchor.before(el);
      } else {
        const el = gen(tp.doneRow);
        setText(el, 1, t.title); setText(el, 2, `${t.doneText} · ${hoursShort(t.hours)}`);
        checkbox(el, t, `Reopen ${t.title}`);
        if (doneHead) { back.before(doneHead); doneHead = null; }
        back.before(el);
      }
    });
  }
  function checkbox(row, t, label) {
    const box = row.querySelector('.kywqihz');
    box.dataset.tap = 'p2:toggle:' + t.id; box.setAttribute('role', 'button'); box.tabIndex = 0; box.setAttribute('aria-label', label);
    box.classList.add('p2-box');
  }

  /* Items 1 + 2: inline editors */
  function renderEditTask(root, S) {
    content(root).classList.add('p2-scroll');
    const ids = { title: '116:893', course: '116:898', date: '116:903', hours: '116:908' };
    Object.entries(ids).forEach(([f, id]) => root.querySelector(`[data-tap="${id}"]`).setAttribute('aria-expanded', String(ui.edit === f)));
    if (!(ui.edit in ids)) return;
    const row = root.querySelector(`[data-tap="${ids[ui.edit]}"]`);
    const ed = editor();
    if (ui.edit === 'title') ed.appendChild(textInput('Title', S[V.cTitle], 'e.g. Read Ch. 5', (v) => set(V.cTitle, v), () => api.tap(T.editDone)));
    if (ui.edit === 'course') ed.appendChild(select('Course', COURSES.map((c) => [c.code, c.code]), S[V.cCourse], (v) => set(V.cCourse, v)));
    if (ui.edit === 'date') ed.appendChild(select('Due date', WEEK.map((d) => [d.long, d.long]), S[V.cDate], (v) => set(V.cDate, v)));
    if (ui.edit === 'hours') ed.appendChild(stepper(parseHours(S[V.cHours]) || 1, (h) => set(V.cHours, hoursLong(h))));
    if (ui.err) ed.appendChild(gen(`<p class="p2-err" role="alert">${esc(ui.err)}</p>`));
    row.after(ed);
    focusFirst(ed);
  }
  function renderEditDetected(root, S) {
    content(root).classList.add('p2-scroll');
    const rows = [...content(root).querySelectorAll(':scope > .k1wi0h3g')];
    [['dt-title', 'Title'], ['dt-date', 'Due date']].forEach(([f, label], i) => {
      const row = rows[i];
      row.dataset.tap = 'p2:edit:' + f; row.setAttribute('role', 'button'); row.tabIndex = 0;
      row.setAttribute('aria-expanded', String(ui.edit === f)); row.classList.add('p2-row');
      if (ui.edit !== f) return;
      const ed = editor();
      if (f === 'dt-title') ed.appendChild(textInput(label, S[V.mathTitle], 'Title', (v) => set(V.mathTitle, v)));
      else ed.appendChild(select(label, WEEK.map((d) => [d.short, d.long]), S[V.mathShort], (v) => { set(V.mathShort, v); set(V.mathDate, 'MATH 101 · ' + v); }));
      row.after(ed);
      focusFirst(ed);
    });
  }
  function renderEditMilestone(root, S) {
    content(root).classList.add('p2-scroll');
    T.milestoneRows.forEach((id, i) => {
      const row = root.querySelector(`[data-tap="${id}"]`);
      row.setAttribute('aria-expanded', String(ui.edit === 'ms' + i));
      if (ui.edit !== 'ms' + i) return;
      const suggestion = row.querySelectorAll('p')[2].textContent;
      const ed = editor();
      const save = () => { const v = input.value.trim(); if (v) api.state[STITLE[i]] = v; ui.edit = null; api.show('Review milestones'); };
      const input = textInput('Milestone title', S[STITLE[i]], 'Title', () => {}, save);
      ed.appendChild(input);
      const use = button('Use suggestion', () => { input.value = suggestion; input.focus(); }, 'alt');
      use.setAttribute('aria-label', 'Use suggestion: ' + suggestion);
      ed.appendChild(use);
      ed.appendChild(button('Save', save));
      row.after(ed);
      focusFirst(ed);
    });
  }

  function set(id, v) { api.state[id] = v; api.applyBindings(); save(); }
  function editor() { return gen('<div class="p2-ui p2-editor"></div>'); }
  function textInput(label, value, ph, onInput, onEnter) {
    const el = document.createElement('input');
    el.type = 'text'; el.className = 'p2-input'; el.value = value; el.placeholder = ph; el.maxLength = 60;
    el.setAttribute('aria-label', label); el.autocomplete = 'off';
    el.addEventListener('input', () => { if (ui.err) { ui.err = ''; const e = el.parentElement.querySelector('.p2-err'); if (e) e.remove(); } onInput(el.value); });
    if (onEnter) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
    return el;
  }
  function select(label, opts, value, onChange) {
    const el = document.createElement('select');
    el.className = 'p2-input'; el.setAttribute('aria-label', label);
    opts.forEach(([v, text]) => { const o = document.createElement('option'); o.value = v; o.textContent = text; el.appendChild(o); });
    el.value = value;
    el.addEventListener('change', () => onChange(el.value));
    return el;
  }
  function stepper(h, onChange) {
    const wrap = gen('<div class="p2-stepper" role="group" aria-label="Estimated hours"></div>');
    const out = document.createElement('output'); out.className = 'p2-out'; out.setAttribute('aria-live', 'polite');
    const upd = () => { out.textContent = hoursLong(h); minus.disabled = h <= 0.5; plus.disabled = h >= 12; };
    const minus = button('−', () => { h = Math.max(0.5, h - 0.5); upd(); onChange(h); }, 'step');
    const plus = button('+', () => { h = Math.min(12, h + 0.5); upd(); onChange(h); }, 'step');
    minus.setAttribute('aria-label', 'Half an hour less'); plus.setAttribute('aria-label', 'Half an hour more');
    wrap.append(minus, out, plus); upd();
    return wrap;
  }
  function button(text, onClick, kind) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'p2-btn' + (kind ? ' p2-' + kind : ''); b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }
  function focusFirst(ed) {
    if (!ui.fieldOpened) return;
    ui.fieldOpened = false;
    setTimeout(() => { const f = ed.querySelector('input, select, button');
      if (!f || !ed.isConnected) return;
      f.focus({ preventScroll: false });
      if (f.tagName === 'INPUT') f.setSelectionRange(f.value.length, f.value.length);   // caret after the current text
    }, 0);
  }

  /* Settings: reset sample data (the panel is hidden on phones) */
  function renderSettings(root) {
    const c = content(root);
    c.classList.add('p2-scroll');
    c.appendChild(gen('<div class="kk2h2s4"><p class="t k15lb4cl">Sample data</p></div>'));
    const row = gen('<button class="k1wi0h3g" data-tap="p2:reset"><p class="t kywqihz">↺</p><div class="k1okx6s4"><p class="t kkrfnjg">Reset sample data</p><p class="t kaae39n">Progress is saved on this device</p></div></button>');
    c.appendChild(row);
    if (window.SA_SET_MODE) c.appendChild(gen('<button class="k1wi0h3g" data-tap="p2:mode"><p class="t kywqihz">←</p><div class="k1okx6s4"><p class="t kkrfnjg">Back to my plan</p><p class="t kaae39n">Leave the demo · your own courses and tasks</p></div></button>'));
  }

  /* Item 5: dictation with the Web Speech API, falling back to Figma's fixed transcript */
  function renderListening(root) {
    const quote = root.querySelector('.k1crf6qz');
    const status = [...root.querySelectorAll('p')].find((p) => p.textContent.startsWith('● Recording'));
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec || !quote) return;
    if (ui.speech && ui.speech.root === root) return;
    stopSpeech(false);
    const fixed = quote.textContent, fixedStatus = status && status.textContent;
    const sp = ui.speech = { root, text: '', rec: null, timer: null, live: false };
    const fallback = (why) => {
      if (ui.speech !== sp || sp.text) return;
      quote.textContent = fixed; if (status) status.textContent = fixedStatus;
      clearInterval(sp.timer);
      if (why && !root.querySelector('.p2-note')) quote.after(gen(`<p class="p2-note">${esc(why)}</p>`));
    };
    let rec;
    try { rec = new Rec(); } catch (e) { return; }
    sp.rec = rec;
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
    const t0 = Date.now();
    const goLive = () => {
      if (sp.live) return; sp.live = true;
      quote.textContent = '“…”';
      sp.timer = setInterval(() => { if (status) status.textContent = `● Recording 0:${String(Math.min(59, Math.floor((Date.now() - t0) / 1000))).padStart(2, '0')}`; }, 250);
    };
    rec.onaudiostart = goLive;
    rec.onresult = (e) => {
      goLive();
      sp.text = [...e.results].map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      if (sp.text) quote.textContent = `“${sp.text}”`;
    };
    rec.onerror = (e) => fallback(e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? 'Microphone blocked, so this is the sample transcript.' : 'Speech recognition isn’t available, so this is the sample transcript.');
    rec.onend = () => { clearInterval(sp.timer); if (!sp.text) fallback(sp.live ? 'Nothing was heard, so this is the sample transcript.' : ''); };
    try { rec.start(); } catch (e) { fallback(''); }
  }
  function stopSpeech(keep) {
    const sp = ui.speech;
    if (!sp) return;
    clearInterval(sp.timer);
    try { if (sp.rec) (keep ? sp.rec.stop() : sp.rec.abort()); } catch (e) { /* already stopped */ }
    if (!keep) ui.speech = null;
  }

  // "Read chapter five for MATH 101 by Friday, about an hour and a half." → the four capture fields
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  function parseSpeech(text, S) {
    const low = text.toLowerCase();
    const out = {};
    const course = [[/\bcit\b|\b260\b/, 'CIT 260'], [/\bmath\b|\b101\b/, 'MATH 101'], [/\biste\b|\b120\b/, 'ISTE 120'], [/\bcsec\b|\b140\b|security/, 'CSEC 140']]
      .find(([re]) => re.test(low));
    if (course) out[V.cCourse] = course[1];
    let day = WEEK.findIndex((d) => low.includes(d.day.toLowerCase()));
    if (day < 0 && /\btomorrow\b/.test(low)) day = 1;
    if (day < 0 && /\b(today|tonight)\b/.test(low)) day = 0;
    if (day >= 0) out[V.cDate] = WEEK[day].long;
    const n = (w) => (w in NUM ? NUM[w] : parseFloat(w));
    let h = null, x;
    if ((x = low.match(/\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight)\s+hours?\s+and\s+a\s+half\b/))) h = n(x[1]) + 0.5;
    else if ((x = low.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)\s+and\s+a\s+half\s+hours?\b/))) h = n(x[1]) + 0.5;
    else if (/\bhalf\s+(an\s+)?hour\b/.test(low)) h = 0.5;
    else if ((x = low.match(/\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:hours?|hrs?)\b/))) h = n(x[1]);
    if (h) out[V.cHours] = hoursLong(Math.min(12, Math.max(0.5, Math.round(h * 2) / 2)));
    let title = text.split(/\s+(?:for|by|due|on|before|about|around|in)\s+|[,.;]/i)[0]
      .replace(/^(?:i\s+(?:need|have)\s+to|remind\s+me\s+to|add(?:\s+a\s+task)?(?:\s+to)?)\s+/i, '')
      .replace(/\b(chapter|ch\.?|lab|homework|hw|unit|section)\s+(\w+)\b/gi, (mm, a, b) => `${a} ${b.toLowerCase() in NUM ? NUM[b.toLowerCase()] : b}`)
      .trim();
    if (title) out[V.cTitle] = (title[0].toUpperCase() + title.slice(1)).slice(0, 60);
    return out;
  }

  /* ---------- item 6: saving progress ---------- */
  function save() {
    if (!api) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, state: api.state, m, screen: api.screen, flow: api.flow }));
    } catch (e) { /* storage full or blocked: the prototype still works, it just won't remember */ }
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s || s.v !== 1 || !s.state || !s.m) return null;
      if (!Object.keys(s.state).every((k) => k in D.defaults)) return null;   // saved by an older data version
      return s;
    } catch (e) { return null; }
  }
  function clearSaved() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
  function reset() { m = fresh(); ui = { edit: null, err: '', speech: null, fieldOpened: false, prev: null }; clearSaved(); }
  function resetAll() {
    const here = api.screen;
    reset(); api.resetData(); api.show(here);
  }

  function init(a) {
    api = a;
    const btn = document.getElementById('restart');
    if (btn) {
      const r = document.createElement('button');
      r.type = 'button'; r.id = 'reset-data'; r.className = 'reset-data'; r.textContent = 'Reset sample data';
      r.addEventListener('click', resetAll);
      btn.after(r);
      const note = document.querySelector('.panel-note');
      if (note) note.insertAdjacentHTML('afterbegin', 'Your progress is saved in this browser.<br>');
    }
    const s = load();
    if (!s) return null;
    m = Object.assign(fresh(), s.m);
    return s;
  }

  window.SA_EXT = { init, tap, afterTap, view, render, save, reset };
  // For tests
  window.SA_P2 = { parseSpeech: (t) => { const o = parseSpeech(t, {}); return Object.fromEntries(Object.entries(o).map(([k, v]) => [D.names[k], v])); }, get model() { return m; }, KEY };
})();
