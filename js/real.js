/* Study Agent: the app.
 *
 * Your own courses and tasks, on today's real date, saved on this device.
 *   - courses and tasks: add, edit, delete, any number of them
 *   - Kanban with drag and drop, task details, mark done / reopen
 *   - a planner that spreads each task's hours over the days before it is due (daily study hours from Settings)
 *   - academic health worked out the way the Figma "How it works" card describes it
 *   - dictation (Web Speech API) with typing as the fallback
 *   - reminders while the app is open, dark mode, backup export / import, erase
 *   - import from a syllabus or document (PDF, Word, text), a calendar file (.ics, e.g. from myCourses)
 *     or a pasted email; you review what was found, including changed due dates, before it's saved
 * The look comes from the Figma Hi-fi v2 design: header, tab bar, icons and colour tokens.
 */
(function () {
  'use strict';
  const D = window.SA_ASSETS;
  const IMP = window.SA_IMPORT;
  const KEY = 'study-agent/real/v1';
  const stage = document.getElementById('stage');
  const QS = new URLSearchParams(location.search);

  /* ================= dates (local, as YYYY-MM-DD strings) ================= */
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(parse(s)) === s;
  function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);   // days from a to b
  const FIXED_TODAY = isDate(QS.get('today')) ? QS.get('today') : null; // for tests and demos: ?today=2026-12-07
  const today = () => FIXED_TODAY || iso(new Date());
  const weekStart = (s) => addDays(s, -((parse(s).getDay() + 6) % 7)); // Monday
  const long = (s) => { const d = parse(s); return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
  const short = (s) => { const d = parse(s); return `${DAYS[d.getDay()].slice(0, 3)} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`; };
  const md = (s) => { const d = parse(s); return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`; };
  function range(a, b) {
    const A = parse(a), B = parse(b);
    const left = `${MONTHS[A.getMonth()].slice(0, 3)} ${A.getDate()}`;
    const right = A.getMonth() === B.getMonth() ? `${B.getDate()}` : `${MONTHS[B.getMonth()].slice(0, 3)} ${B.getDate()}`;
    return `${left}–${right}`;
  }
  function rel(s) {
    const n = diff(today(), s);
    if (n < -1) return `${-n} days overdue`;
    if (n === -1) return '1 day overdue';
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    return `In ${n} days`;
  }
  function clock(h) {
    const t = ((h % 24) + 24) % 24; const hh = Math.floor(t); const mm = Math.round((t - hh) * 60);
    return { text: `${((hh + 11) % 12) + 1}:${pad(mm)}`, ampm: hh < 12 ? 'AM' : 'PM' };
  }
  function span(s, h) {
    const a = clock(s), b = clock(s + h);
    return a.ampm === b.ampm ? `${a.text}–${b.text} ${b.ampm}` : `${a.text} ${a.ampm}–${b.text} ${b.ampm}`;
  }
  const fmtNum = (h) => String(Math.round(h * 10) / 10);
  const hoursLong = (h) => (h === 1 ? '1 hour' : `${fmtNum(h)} hours`);
  const hoursShort = (h) => `${fmtNum(h)} h`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ================= the model ================= */
  const COLS = ['todo', 'progress', 'done'];
  const COL_NAME = { todo: 'To do', progress: 'In progress', done: 'Done' };
  const REMIND = [-1, 0, 1, 2];
  const REMIND_NAME = { '-1': 'Off', 0: 'On the due date', 1: '1 day before', 2: '2 days before' };
  const MAX_H = 40;
  const clampH = (h) => Math.min(MAX_H, Math.max(0.5, Math.round(h * 2) / 2));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function blank() { return { v: 1, courses: [], tasks: [], settings: { dark: false, remind: 1, cap: 4, start: 13 }, notified: {} }; }

  // Accepts anything (saved data, an imported backup) and returns a clean model, or null if it isn't one
  function sanitize(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.courses) || !Array.isArray(o.tasks)) return null;
    const out = blank();
    const seen = new Set();
    o.courses.forEach((c) => {
      if (!c || typeof c.code !== 'string' || !c.code.trim()) return;
      const id = String(c.id || uid());
      if (seen.has(id)) return; seen.add(id);
      out.courses.push({ id, code: c.code.trim().slice(0, 16), name: String(c.name || '').trim().slice(0, 60), color: Math.abs(parseInt(c.color, 10) || 0) % 8 });
    });
    const cids = new Set(out.courses.map((c) => c.id));
    const tids = new Set();
    o.tasks.forEach((t) => {
      if (!t || typeof t.title !== 'string' || !t.title.trim()) return;
      const id = String(t.id || uid());
      if (tids.has(id)) return; tids.add(id);
      const col = COLS.includes(t.col) ? t.col : 'todo';
      out.tasks.push({
        id, title: t.title.trim().slice(0, 80), course: cids.has(t.course) ? t.course : null,
        due: isDate(t.due) ? t.due : null, hours: clampH(+t.hours || 1), col,
        doneOn: col === 'done' ? (isDate(t.doneOn) ? t.doneOn : today()) : null,
        plan: isDate(t.plan) ? t.plan : null, notes: String(t.notes || '').slice(0, 500), created: +t.created || Date.now(),
      });
    });
    const s = o.settings || {};
    out.settings = {
      dark: !!s.dark, remind: REMIND.includes(s.remind) ? s.remind : 1,
      cap: Math.min(12, Math.max(1, Math.round((+s.cap || 4) * 2) / 2)),
      start: Math.min(21, Math.max(6, Math.round(+s.start || 13))),
    };
    if (o.notified && typeof o.notified === 'object') Object.keys(o.notified).slice(-500).forEach((k) => { out.notified[k] = 1; });
    return out;
  }

  let storageOk = true;
  function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return null; } }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(M)); storageOk = true; } catch (e) {
      if (storageOk) toast('This browser isn’t letting the app save. Changes will be lost when you close it.');
      storageOk = false;
    }
  }
  let M = load() || blank();

  const course = (id) => M.courses.find((c) => c.id === id) || null;
  const task = (id) => M.tasks.find((t) => t.id === id) || null;
  const byDue = (a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : a.created - b.created;
  const pending = (t) => t.col !== 'done';
  const late = (t) => pending(t) && t.due && t.due < today();

  /* ================= planner ================= */
  // Spreads every open task's hours over the days from today up to the day before it's due,
  // filling each day up to the daily study hours. A task pinned to a day ("Plan it on") goes there whole.
  // Returns blocks per day and, per task, the share of its hours planned before the deadline.
  function plan() {
    const t0 = today(); const cap = M.settings.cap;
    const load = {}; const days = {}; const fit = {}; const missed = {};
    const put = (day, t, h) => { (days[day] = days[day] || []).push({ task: t, hours: h }); load[day] = (load[day] || 0) + h; };
    const open = M.tasks.filter(pending);
    open.filter((t) => t.plan && t.plan >= t0).forEach((t) => {
      put(t.plan, t, t.hours);
      fit[t.id] = !t.due || t.plan <= t.due ? 1 : 0;
      if (fit[t.id] < 1) missed[t.id] = t.hours;
    });
    open.filter((t) => !(t.plan && t.plan >= t0)).sort(byDue).forEach((t) => {
      let left = t.hours;
      const overdue = t.due && t.due < t0;
      const last = !t.due ? addDays(t0, 60) : overdue || t.due === t0 ? t0 : addDays(t.due, -1);
      for (let d = t0; d <= last && left > 0; d = addDays(d, 1)) {
        const room = Math.floor((cap - (load[d] || 0)) * 2) / 2;
        if (room >= 0.5) { const h = Math.min(left, room); put(d, t, h); left -= h; }
      }
      if (left > 0) { put(last, t, left); missed[t.id] = left; }   // doesn't fit: it lands on the last day, over capacity
      fit[t.id] = overdue ? 0 : (t.hours - left) / t.hours;
    });
    Object.values(days).forEach((list) => {
      let at = M.settings.start;
      list.forEach((b) => { b.start = at; at += b.hours; });
    });
    return { days, load, fit, missed };
  }

  // Academic health, as the Figma card explains it: a task counts when it's completed or fully scheduled
  // by its deadline. Task scores are averaged per course, then courses are averaged.
  // Counted: every open task, plus tasks finished in the last 14 days.
  function health(P) {
    const t0 = today(); const from = addDays(t0, -14);
    const out = {}; const vals = [];
    M.courses.forEach((c) => {
      const mine = M.tasks.filter((t) => t.course === c.id && (pending(t) || t.doneOn >= from));
      if (!mine.length) { out[c.id] = null; return; }
      const score = mine.reduce((a, t) => a + (t.col === 'done' ? 1 : P.fit[t.id] || 0), 0) / mine.length;
      out[c.id] = Math.round(score * 100); vals.push(out[c.id]);
    });
    out.overall = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    return out;
  }
  const barColor = (p) => (p >= 70 ? '#2f8f5b' : p >= 40 ? '#d99a1e' : '#c2473f');
  function weakest(H) {
    let low = null;
    M.courses.forEach((c) => { if (H[c.id] != null && H[c.id] < 70 && (low == null || H[c.id] < H[low])) low = c.id; });
    return low;
  }

  /* ================= changing data ================= */
  function setCol(t, col) {
    if (!t || t.col === col) return;
    t.col = col;
    t.doneOn = col === 'done' ? today() : null;
    save();
  }
  const nextCol = (t) => (t.col === 'todo' ? 'progress' : t.col === 'progress' ? 'done' : 'progress');

  function removeTask(id) {
    const i = M.tasks.findIndex((t) => t.id === id);
    if (i < 0) return;
    const [gone] = M.tasks.splice(i, 1);
    save();
    toast(`Deleted “${gone.title}”`, 'Undo', () => { M.tasks.splice(Math.min(i, M.tasks.length), 0, gone); save(); render(); });
  }
  function removeCourse(id) {
    const c = course(id); if (!c) return;
    const ci = M.courses.indexOf(c);
    const tasks = M.tasks.filter((t) => t.course === id);
    M.courses = M.courses.filter((x) => x !== c);
    M.tasks = M.tasks.filter((t) => t.course !== id);
    save();
    toast(`Deleted ${c.code}`, 'Undo', () => { M.courses.splice(ci, 0, c); M.tasks.push(...tasks); save(); render(); });
  }

  /* ================= routing ================= */
  // #/home  #/health  #/course/<id>  #/course-edit/<id|new>  #/board  #/time  #/task/<id>
  // #/task-edit/<id|new>  #/add  #/listen  #/settings
  const SCREENS = {
    home: 'Dashboard', health: 'Academic Health', course: 'Course details', 'course-edit': 'Edit course', board: 'Plan Hub',
    time: 'Timetable', task: 'Task details', 'task-edit': 'Edit task', add: 'Add task', listen: 'Listening', settings: 'Settings',
    import: 'Import', 'import-review': 'Review import',
  };
  let route = { name: 'home', arg: null };
  let screenName = 'Dashboard';
  function readHash() {
    const [name, arg] = (location.hash || '').replace(/^#\/?/, '').split('/');
    return SCREENS[name] ? { name, arg: arg ? decodeURIComponent(arg) : null } : { name: 'home', arg: null };
  }
  function go(path, replace) {
    const url = '#/' + path;
    if (replace) history.replaceState(null, '', url); else if (location.hash !== url) history.pushState(null, '', url);
    route = readHash(); onRoute(); render(true);
  }
  window.addEventListener('popstate', () => { route = readHash(); onRoute(); render(true); });
  window.addEventListener('hashchange', () => { const r = readHash(); if (r.name !== route.name || r.arg !== route.arg) { route = r; onRoute(); render(true); } });

  // Per-screen state that starts fresh when you arrive
  const ui = { draft: null, cdraft: null, errs: {}, day: null, sheet: null, speech: null, typed: '', listenErr: '', returnTo: null, imp: null, paste: '', impErr: '' };
  function onRoute() {
    stopSpeech();
    ui.errs = {};
    if (route.name === 'task-edit') {
      if (route.arg === 'new') { if (!ui.draft || ui.draft.id) ui.draft = newDraft(); }
      else if (!ui.draft || ui.draft.id !== route.arg) { const t = task(route.arg); ui.draft = t ? Object.assign({}, t) : null; }
    } else if (route.name !== 'course-edit') ui.draft = route.name === 'listen' ? ui.draft : null;
    if (route.name === 'course-edit') {
      if (!ui.cdraft || ui.cdraft.id !== (route.arg === 'new' ? null : route.arg)) {
        const c = route.arg === 'new' ? null : course(route.arg);
        ui.cdraft = c ? Object.assign({}, c) : { id: null, code: '', name: '', color: freeColor() };
      }
    } else ui.cdraft = null;
    if (route.name === 'listen') { ui.typed = ''; ui.listenErr = ''; }
    if (route.name === 'import') ui.impErr = '';
    if (route.name !== 'time') ui.day = null;
  }
  function newDraft(extra) {
    return Object.assign({ id: null, title: '', course: M.courses.length === 1 ? M.courses[0].id : (M.courses[0] ? M.courses[0].id : null),
      due: addDays(today(), 1), hours: 1, col: 'todo', plan: null, notes: '', review: false, transcript: '' }, extra || {});
  }
  function freeColor() { for (let i = 0; i < 8; i++) if (!M.courses.some((c) => c.color === i)) return i; return M.courses.length % 8; }

  /* ================= shell ================= */
  const TABS = [
    ['home', 'Home', 'vvpuoj3', 'vfluvln'], ['board', 'Plan', 'vrzao7d', 'vpeaxfy'],
    ['add', 'Add', 'v3lnl5l', 'v8tf5vb'], ['settings', 'Settings', 'v47x8oh', 'v17e0soh'],
  ];
  const TAB_OF = { home: 'home', health: 'home', course: 'home', 'course-edit': 'home', board: 'board', time: 'board', task: 'board', 'task-edit': 'add', add: 'add', listen: 'add', settings: 'settings', import: 'add', 'import-review': 'add' };
  function nowClock() { const d = new Date(); return `${((d.getHours() + 11) % 12) + 1}:${pad(d.getMinutes())}`; }
  function tabbar(active) {
    return '<nav class="kqrrz20" aria-label="Main">' + TABS.map(([r, label, on, off]) => (r === active
      ? `<div class="kq072zb" aria-current="page"><i class="ic ks8061e" data-svg="${on}"></i><p class="t k1du07u8">${label}</p></div>`
      : `<button class="k1wqfkeo" data-tap="r:go:${r}"><i class="ic ks8061e" data-svg="${off}"></i><p class="t kp8rz43">${label}</p></button>`)).join('') + '</nav>';
  }
  function shell(title, sub, tab, body) {
    return `<div class="krt45jt r-root" role="main">
      <div class="k1eo1ck6"><div class="k5u3xev" aria-hidden="true"><p class="t k1lbakzk r-clock">${nowClock()}</p><p class="t kv3e4sh">▮▮▮ • ▰</p></div>
      <div class="k1kdrogi"><i class="ic k9nk5si" data-svg="v8lu465"></i><p class="t ku2075j">STUDY AGENT</p></div>
      <h1 class="t km6xaja" style="margin:0">${esc(title)}</h1><p class="t k1xp5coy">${esc(sub)}</p></div>
      <div class="r-body">${body}</div>${tabbar(tab)}</div>`;
  }
  const chip = (c, extra) => (c ? `<span class="r-chip r-c${c.color}${extra || ''}">${esc(c.code)}</span>` : `<span class="r-chip r-c7${extra || ''}">No course</span>`);
  const head = (title, meta) => `<div class="r-head"><h2>${esc(title)}</h2>${meta || ''}</div>`;
  const btn = (label, tap, kind, attrs) => `<button class="r-btn is-${kind || 'primary'}" data-tap="${tap}"${attrs || ''}>${esc(label)}</button>`;
  const dueText = (t) => (t.due ? (late(t) ? `Overdue · ${short(t.due)}` : short(t.due)) : 'No due date');

  /* ================= screens ================= */
  const RENDER = {};

  RENDER.home = () => {
    const t0 = today(); const P = plan(); const H = health(P); const low = weakest(H);
    const end = addDays(t0, 6);
    const open = M.tasks.filter(pending);
    const overdue = open.filter((t) => t.due && t.due < t0).sort(byDue);
    const week = open.filter((t) => t.due && t.due >= t0 && t.due <= end).sort(byDue);
    let b = '';
    b += reminderPanel();
    const caption = !M.courses.length ? 'Add a course to get started'
      : `${M.courses.length} course${M.courses.length === 1 ? '' : 's'} · ${week.length + overdue.length} due this week`;
    b += `<button class="r-hero" data-tap="r:go:health" aria-label="Academic health ${H.overall == null ? 'not available yet' : H.overall + '%'}. How the score works">
      <div class="r-k"><p>ACADEMIC HEALTH</p><p aria-hidden="true">ⓘ</p></div>
      <p class="r-big">${H.overall == null ? '—' : H.overall + '%'}</p><p class="r-cap">${esc(caption)}</p></button>`;
    b += head('Due this week', `<span class="r-meta">${esc(range(t0, end))}</span>`);
    [...overdue, ...week].forEach((t) => {
      b += `<button class="r-row" data-tap="r:go:task/${t.id}"><span class="r-txt"><span class="r-title">${esc(t.title)}</span>
        <span class="r-sub${late(t) ? ' is-late' : ''}">${esc(dueText(t))}${t.col === 'progress' ? ' · In progress' : ''}</span></span>${chip(course(t.course))}</button>`;
    });
    if (!overdue.length && !week.length) {
      b += `<div class="r-row" style="min-height:50px"><span class="r-icon" style="color:var(--c-tealInk)">✓</span><span class="r-txt"><span class="r-sub" style="font-size:13px;color:var(--c-tealInk)">${
        open.length ? 'All caught up. Nothing else is due this week.' : M.courses.length ? 'No tasks yet. Add one from the Add tab.' : 'Nothing due yet.'}</span></span></div>`;
    }
    b += head('Courses', M.courses.length ? '<button class="r-link" data-tap="r:go:course-edit/new">+ Add course</button>' : '');
    M.courses.forEach((c) => {
      const p = H[c.id];
      b += `<button class="r-row r-course" data-tap="r:go:course/${c.id}" aria-label="${esc(c.code)}, ${p == null ? 'no tasks yet' : p + '%'}${low === c.id ? ', needs attention' : ''}">${chip(c)}
        <span class="r-bar"><span style="width:${p == null ? 0 : p}%;background:${barColor(p || 0)}"></span></span>
        <span class="r-pct">${p == null ? '—' : p + '%'}</span><span class="r-warn" aria-hidden="true">${low === c.id ? '⚠' : ''}</span></button>`;
    });
    if (!M.courses.length) {
      b += `<div class="r-panel is-plain r-empty"><p class="r-emoji" aria-hidden="true">📚</p><h3>No courses yet</h3>
        <p class="r-muted">Add your courses, then your assignments. Study Agent plans your week around their due dates.</p></div>`;
      b += btn('Add a course', 'r:go:course-edit/new');
      b += btn('Import a syllabus or calendar', 'r:go:import', 'secondary');
    } else {
      b += btn('Add a task', 'r:act:newtask:', 'primary');
      b += btn('Upload syllabus', 'r:act:pick:doc', 'secondary');
    }
    return shell('Dashboard', long(t0), 'home', b);
  };

  function reminderPanel() {
    const n = M.settings.remind;
    if (n < 0) return '';
    const t0 = today();
    const soon = M.tasks.filter((t) => pending(t) && t.due && diff(t0, t.due) >= 0 && diff(t0, t.due) <= n).sort(byDue);
    if (!soon.length) return '';
    const items = soon.slice(0, 3).map((t) => `${esc(t.title)} · ${esc(rel(t.due).toLowerCase())}`).join('<br>');
    return `<div class="r-panel is-amber" role="status"><p class="r-strong">⏰ Reminder</p><p class="r-sm">${items}${soon.length > 3 ? `<br>and ${soon.length - 3} more` : ''}</p></div>`;
  }

  RENDER.health = () => {
    const P = plan(); const H = health(P);
    let b = `<div class="r-hero"><div class="r-k"><p>ACADEMIC HEALTH</p><p aria-hidden="true">ⓘ</p></div>
      <p class="r-big">${H.overall == null ? '—' : H.overall + '%'}</p><p class="r-cap">Every course counts equally.</p></div>`;
    b += `<div class="r-panel is-plain"><h3>How it works</h3><p class="r-muted">A task counts when it’s completed or fully scheduled by its deadline. We average the task scores for each course, then average your courses.</p>
      <p class="r-muted">Open tasks and tasks finished in the last 14 days count. Overdue tasks score 0. A task that only partly fits in your study hours before it’s due gets partial credit.</p></div>`;
    if (M.courses.length) b += head('By course');
    M.courses.forEach((c) => {
      const mine = M.tasks.filter((t) => t.course === c.id);
      const open = mine.filter(pending).length; const lateN = mine.filter(late).length;
      const sub = mine.length ? `${open} open · ${mine.length - open} done${lateN ? ` · ${lateN} overdue` : ''}` : 'No tasks yet';
      b += `<button class="r-row" data-tap="r:go:course/${c.id}">${chip(c)}<span class="r-txt"><span class="r-title">${esc(c.name || c.code)}</span><span class="r-sub">${esc(sub)}</span></span>
        <span class="r-pct">${H[c.id] == null ? '—' : H[c.id] + '%'}</span></button>`;
    });
    b += btn('Back to dashboard', 'r:go:home');
    return shell('Academic Health', 'How the score works', 'home', b);
  };

  RENDER.course = () => {
    const c = course(route.arg);
    if (!c) return notFound('This course was deleted.', 'r:go:home', 'Back to dashboard');
    const H = health(plan());
    const mine = M.tasks.filter((t) => t.course === c.id);
    const open = mine.filter(pending).sort(byDue);
    const done = mine.filter((t) => !pending(t)).sort((a, b) => (a.doneOn < b.doneOn ? 1 : -1));
    let b = `<div class="r-panel is-violet"><h3>${esc(c.code)}${H[c.id] == null ? '' : ' · ' + H[c.id] + '%'}</h3><p>${esc(c.name || 'Upcoming coursework')}</p></div>`;
    b += head('Pending tasks', `<button class="r-link" data-tap="r:act:newtask:${c.id}">+ Add task</button>`);
    open.forEach((t) => {
      b += `<div class="r-row"><button class="r-box" data-tap="r:act:toggle:${t.id}" aria-label="Mark ${esc(t.title)} as done">☐</button>
        <button class="r-txt" data-tap="r:go:task/${t.id}"><span class="r-title">${esc(t.title)}</span>
        <span class="r-sub${late(t) ? ' is-late' : ''}">${t.due ? 'Due ' + esc(short(t.due)) : 'No due date'} · ${hoursShort(t.hours)}</span></button>
        ${t.due ? `<span class="r-chip r-c${c.color}${late(t) ? ' is-late' : ''}">${esc(rel(t.due))}</span>` : ''}</div>`;
    });
    if (!open.length) b += `<p class="r-muted" style="padding:4px 2px">No pending tasks for ${esc(c.code)}.</p>`;
    if (done.length) {
      b += head('Completed');
      done.forEach((t) => {
        b += `<div class="r-row"><button class="r-box" data-tap="r:act:toggle:${t.id}" aria-label="Reopen ${esc(t.title)}">☑</button>
          <button class="r-txt" data-tap="r:go:task/${t.id}"><span class="r-title r-done-title">${esc(t.title)}</span>
          <span class="r-sub">Completed ${esc(md(t.doneOn))} · ${hoursShort(t.hours)}</span></button></div>`;
      });
    }
    b += btn('Edit course', `r:go:course-edit/${c.id}`, 'secondary');
    b += btn('Back to dashboard', 'r:go:home', 'plain');
    return shell(c.code, c.name || 'Course details', 'home', b);
  };

  RENDER['course-edit'] = () => {
    const d = ui.cdraft;
    if (!d) return notFound('This course was deleted.', 'r:go:home', 'Back to dashboard');
    const e = ui.errs;
    let b = `<form class="r-form r-ui" data-form="course" novalidate>
      <label class="r-field"><span>Course code</span><input class="r-input" name="code" maxlength="16" required placeholder="e.g. CIT 260" value="${esc(d.code)}" autocomplete="off"${e.code ? ' aria-invalid="true" aria-describedby="err-code"' : ''}>
      ${e.code ? `<span class="r-err" id="err-code" role="alert">${esc(e.code)}</span>` : ''}</label>
      <label class="r-field"><span>Course name (optional)</span><input class="r-input" name="name" maxlength="60" placeholder="e.g. Prototyping" value="${esc(d.name)}" autocomplete="off"></label>
      <div class="r-field"><span id="lbl-color">Colour</span><div class="r-swatches" role="radiogroup" aria-labelledby="lbl-color">${
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<button type="button" class="r-swatch r-c${i}" role="radio" aria-checked="${d.color === i}" aria-label="Colour ${i + 1}" data-tap="r:act:swatch:${i}">${d.color === i ? '✓' : ''}</button>`).join('')}</div></div>
      <button type="submit" class="r-btn is-primary" data-tap="r:act:course-save">${d.id ? 'Save course' : 'Add course'}</button>
    </form>`;
    b += btn('Cancel', 'r:act:back:' + (d.id ? 'course/' + d.id : 'home'), 'plain');
    if (d.id) b += btn('Delete course', `r:act:course-delete:${d.id}`, 'danger');
    return shell(d.id ? 'Edit course' : 'New course', d.id ? d.code : 'Add a course', 'home', b);
  };

  RENDER.board = () => {
    const t0 = today(); const from = addDays(t0, -7);
    const open = M.tasks.filter(pending).sort(byDue);
    const doneRecent = M.tasks.filter((t) => !pending(t) && t.doneOn >= from).sort((a, b) => (a.doneOn < b.doneOn ? 1 : a.doneOn > b.doneOn ? -1 : 0));
    const olderDone = M.tasks.filter((t) => !pending(t) && t.doneOn < from).length;
    let b = `<div class="r-pair" role="tablist" aria-label="View"><div class="r-seg" aria-current="page">Kanban</div><button class="r-seg" data-tap="r:go:time">Timetable</button></div>`;
    b += head('Task board', `<span class="r-meta">${open.length} open</span>`);
    if (!M.tasks.length) {
      b += `<div class="r-panel is-plain r-empty"><p class="r-emoji" aria-hidden="true">🗂️</p><h3>No tasks yet</h3><p class="r-muted">Add an assignment and it shows up here. Drag cards between columns as you work.</p></div>`;
      b += btn('Add a task', 'r:act:newtask:');
      return shell('Plan Hub', long(t0), 'board', b);
    }
    b += '<div class="r-board">';
    COLS.forEach((col) => {
      const list = col === 'done' ? doneRecent : open.filter((t) => t.col === col);
      b += `<div class="r-col" data-col="${col}" role="list" aria-label="${COL_NAME[col]}"><div class="r-colhead is-${col}"><span>${COL_NAME[col]}</span><span>${list.length}</span></div>`;
      list.forEach((t) => { b += card(t); });
      if (!list.length) b += `<p class="r-colempty">${col === 'done' ? 'Finished tasks land here.' : 'Drag a card here.'}</p>`;
      if (col === 'done' && olderDone) b += `<p class="r-colempty">${olderDone} older in course pages.</p>`;
      b += '</div>';
    });
    b += '</div>';
    b += btn('Add a task', 'r:act:newtask:');
    return shell('Plan Hub', long(t0), 'board', b);
  };
  function card(t) {
    const c = course(t.course);
    const meta = t.col === 'done' ? `Completed ${md(t.doneOn)}` : `${t.due ? (late(t) ? 'Overdue · ' + md(t.due) : short(t.due)) : 'No date'} · ${hoursShort(t.hours)}`;
    const act = t.col === 'todo' ? ['Move', `Move ${t.title} to In progress`] : t.col === 'progress' ? ['Mark done', `Mark ${t.title} as done`] : ['Reopen', `Reopen ${t.title}`];
    return `<div class="r-card" data-task="${t.id}" role="listitem">
      <button class="r-cardbody${t.col === 'done' ? ' is-done' : ''}" data-tap="r:go:task/${t.id}" aria-label="${esc(t.title)}, ${esc(c ? c.code : 'no course')}, ${COL_NAME[t.col]}. ${esc(meta)}">
        <span class="r-ct">${esc(t.title)}</span><span class="r-cc">${esc(c ? c.code : 'No course')}</span><span class="r-cm${late(t) ? ' is-late' : ''}">${esc(meta)}</span></button>
      <button class="r-cardact" data-tap="r:act:${t.col === 'done' ? 'reopen' : 'advance'}:${t.id}" aria-label="${esc(act[1])}">${act[0]}</button></div>`;
  }

  RENDER.time = () => {
    const t0 = today(); const P = plan(); const cap = M.settings.cap;
    if (!ui.day) ui.day = t0;
    const ws = weekStart(ui.day); const we = addDays(ws, 6);
    const day = ui.day;
    let b = `<div class="r-pair" role="tablist" aria-label="View"><button class="r-seg" data-tap="r:go:board">Kanban</button><div class="r-seg" aria-current="page">Timetable</div></div>`;
    b += `<div class="r-week"><button class="r-arrow" data-tap="r:act:week:-1" aria-label="Previous week">‹</button>
      <p>${esc(range(ws, we))}, ${parse(we).getFullYear()}${ws !== weekStart(t0) ? ` · <button class="r-link" data-tap="r:act:week:0">This week</button>` : ''}</p>
      <button class="r-arrow" data-tap="r:act:week:1" aria-label="Next week">›</button></div>`;
    b += '<div class="r-pills">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i); const h = P.load[d] || 0;
      const cls = (d === t0 ? ' is-today' : '') + (d < t0 ? ' is-past' : '');
      b += `<button class="r-pill${cls}" data-tap="r:act:day:${d}" aria-pressed="${d === day}" aria-label="${esc(long(d))}${d === t0 ? ', today' : ''}${h ? `, ${fmtNum(h)} hours planned` : ''}">
        <span>${DAYS[parse(d).getDay()].slice(0, 3)}</span><span>${parse(d).getDate()}</span>${h && d >= t0 ? `<span class="r-dot${h > cap ? ' is-over' : ''}"></span>` : ''}</button>`;
    }
    b += '</div>';
    b += head(long(day), '<span class="r-meta">Study blocks</span>');
    const blocks = d0(P, day);
    const planned = blocks.reduce((a, x) => a + x.hours, 0);
    if (day < t0) {
      const done = M.tasks.filter((t) => t.doneOn === day);
      b += `<div class="r-panel is-teal"><p class="r-strong">This day has passed</p><p class="r-sm">${done.length ? `You finished ${done.length} task${done.length === 1 ? '' : 's'}.` : 'Nothing was finished on this day.'}</p></div>`;
      done.forEach((t) => { b += `<button class="r-row" data-tap="r:go:task/${t.id}"><span class="r-icon">☑</span><span class="r-txt"><span class="r-title r-done-title">${esc(t.title)}</span><span class="r-sub">${hoursLong(t.hours)}</span></span>${chip(course(t.course))}</button>`; });
    } else {
      const lastDay = (t) => Object.keys(P.days).filter((k) => P.days[k].some((y) => y.task === t)).sort().pop();
      const miss = blocks.filter((x) => P.missed[x.task.id] && lastDay(x.task) === day);
      let note = 'Study blocks are based on Kanban estimates.';
      if (!blocks.length) note = `Nothing planned. ${DAYS[parse(day).getDay()]} is free.`;
      else if (planned > cap) note = 'Over capacity. Move a task’s due date, finish something early, or raise your study hours in Settings.';
      if (miss.length) note += ` ${miss.map((x) => x.task.title).join(', ')} won’t fully fit before ${miss.length === 1 ? 'its' : 'their'} deadline.`;
      b += `<div class="r-panel ${planned > cap ? 'is-amber' : 'is-teal'}"><p class="r-strong">${fmtNum(planned)} of ${fmtNum(cap)} h planned</p><p class="r-sm">${esc(note)}</p></div>`;
      blocks.forEach((x) => {
        b += `<button class="r-row" data-tap="r:go:task/${x.task.id}"><span class="r-txt"><span class="r-title">${esc(x.task.title)}</span>
          <span class="r-sub">${esc(span(x.start, x.hours))} · ${hoursShort(x.hours)}${x.hours < x.task.hours ? ` of ${hoursShort(x.task.hours)}` : ''}</span></span>${chip(course(x.task.course))}</button>`;
      });
    }
    b += btn('Adjust in Kanban', 'r:go:board');
    return shell('Timetable', `${range(ws, we)}, ${parse(we).getFullYear()}`, 'board', b);
  };
  const d0 = (P, day) => P.days[day] || [];

  RENDER.task = () => {
    const t = task(route.arg);
    if (!t) return notFound('This task was deleted.', 'r:go:board', 'Back to Kanban');
    const c = course(t.course); const P = plan();
    const blocks = [];
    Object.keys(P.days).sort().forEach((d) => P.days[d].forEach((x) => { if (x.task === t) blocks.push(`${short(d)}, ${span(x.start, x.hours)}`); }));
    const lateBy = late(t) ? diff(t.due, today()) : 0;
    let b = `<div class="r-panel ${lateBy ? 'is-danger' : 'is-violet'}"><h3>${esc(c ? c.code + (c.name ? ' · ' + c.name : '') : 'No course')}</h3>
      <p>${t.due ? 'Due ' + esc(long(t.due)) : 'No due date'}${lateBy ? ` · overdue by ${lateBy} day${lateBy === 1 ? '' : 's'}` : ''}</p></div>`;
    b += head('Estimate and status');
    b += `<div class="r-row"><span class="r-txt"><span class="r-title">Study estimate</span><span class="r-sub">${hoursLong(t.hours)}</span></span></div>`;
    b += `<div class="r-pair"><button class="r-btn is-secondary" data-tap="r:act:hours:${t.id}:-0.5" ${t.hours <= 0.5 ? 'disabled' : ''} aria-label="Half an hour less">− 30 min</button>
      <button class="r-btn is-secondary" data-tap="r:act:hours:${t.id}:0.5" ${t.hours >= MAX_H ? 'disabled' : ''} aria-label="Half an hour more">+ 30 min</button></div>`;
    b += `<div class="r-row"><span class="r-txt"><span class="r-title">Status</span><span class="r-sub">${COL_NAME[t.col]}${t.col === 'done' ? ' · completed ' + esc(md(t.doneOn)) : ''}</span></span></div>`;
    if (pending(t)) {
      b += `<div class="r-row"><span class="r-txt"><span class="r-title">Planned${t.plan ? ' (you picked the day)' : ''}</span><span class="r-sub">${esc(blocks.join(' · ') || 'Not planned')}</span>
        ${P.missed[t.id] ? `<span class="r-sub is-late">${hoursShort(P.missed[t.id])} doesn’t fit in your study hours before the deadline.</span>` : ''}</span></div>`;
    }
    if (t.notes) b += `<div class="r-row"><span class="r-txt"><span class="r-title">Notes</span><span class="r-sub" style="white-space:pre-wrap">${esc(t.notes)}</span></span></div>`;
    if (t.col === 'todo') { b += btn('Move to In progress', `r:act:advance:${t.id}`); b += btn('Mark as done', `r:act:done:${t.id}`, 'secondary'); }
    else if (t.col === 'progress') b += btn('Mark as done', `r:act:advance:${t.id}`);
    else b += btn('Reopen task', `r:act:reopen:${t.id}`);
    b += btn('Edit task', `r:go:task-edit/${t.id}`, 'secondary');
    b += btn('Delete task', `r:act:task-delete:${t.id}`, 'danger');
    b += btn('Back to Kanban', 'r:go:board', 'plain');
    return shell(t.title, 'Task details', 'board', b);
  };

  RENDER['task-edit'] = () => {
    const d = ui.draft;
    if (!d) return notFound('This task was deleted.', 'r:go:board', 'Back to Kanban');
    const e = ui.errs; const t0 = today();
    const opts = M.courses.map((c) => `<option value="${c.id}"${d.course === c.id ? ' selected' : ''}>${esc(c.code)}${c.name ? ' · ' + esc(c.name) : ''}</option>`).join('');
    let b = '';
    if (d.review) {
      b += `<div class="r-panel is-teal"><p class="r-strong">Ready for review</p><p class="r-sm">Check the task before you save it.</p>${d.transcript ? `<p class="r-sm">“${esc(d.transcript)}”</p>` : ''}</div>`;
    }
    const err = (k) => (e[k] ? `<span class="r-err" id="err-${k}" role="alert">${esc(e[k])}</span>` : '');
    const inv = (k) => (e[k] ? ` aria-invalid="true" aria-describedby="err-${k}"` : '');
    b += `<form class="r-form r-ui" data-form="task" novalidate>
      <label class="r-field"><span>Title</span><input class="r-input" name="title" maxlength="80" required placeholder="e.g. Read Ch. 5" value="${esc(d.title)}" autocomplete="off"${inv('title')}>${err('title')}</label>
      <label class="r-field"><span>Course</span><select class="r-input" name="course">${opts}<option value=""${!d.course ? ' selected' : ''}>No course</option><option value="__new">+ New course…</option></select></label>
      <div class="r-field"><label for="f-due"><span>Due date</span></label><input id="f-due" class="r-input" type="date" name="due" value="${esc(d.due || '')}"${inv('due')}>${err('due')}
        <div class="r-quick"><button type="button" data-tap="r:act:due:0">Today</button><button type="button" data-tap="r:act:due:1">Tomorrow</button><button type="button" data-tap="r:act:due:7">In a week</button><button type="button" data-tap="r:act:due:none">No due date</button></div></div>
      <div class="r-field"><span id="lbl-hours">Estimated hours</span><div class="r-stepper" role="group" aria-labelledby="lbl-hours">
        <button type="button" data-tap="r:act:step:-0.5" aria-label="Half an hour less"${d.hours <= 0.5 ? ' disabled' : ''}>−</button><output aria-live="polite">${hoursLong(d.hours)}</output>
        <button type="button" data-tap="r:act:step:0.5" aria-label="Half an hour more"${d.hours >= MAX_H ? ' disabled' : ''}>+</button></div></div>
      <label class="r-field"><span>Status</span><select class="r-input" name="col">${COLS.map((c) => `<option value="${c}"${d.col === c ? ' selected' : ''}>${COL_NAME[c]}</option>`).join('')}</select></label>
      <div class="r-field"><label for="f-plan"><span>Work day (optional)</span></label><input id="f-plan" class="r-input" type="date" name="plan" min="${t0}" value="${esc(d.plan || '')}"${inv('plan')}>${err('plan')}
        <span class="r-hint">Pick a day to do all of it then. Leave empty and Study Agent spreads the hours over the days before it’s due.</span></div>
      <label class="r-field"><span>Notes (optional)</span><textarea class="r-input" name="notes" maxlength="500" rows="3">${esc(d.notes)}</textarea></label>
      <button type="submit" class="r-btn is-primary" data-tap="r:act:task-save">Save task</button></form>`;
    b += btn('Cancel', 'r:act:back:' + (d.id ? 'task/' + d.id : 'add'), 'plain');
    if (d.id) b += btn('Delete task', `r:act:task-delete:${d.id}`, 'danger');
    return shell(d.review ? 'Review task' : d.id ? 'Edit task' : 'New task', d.id ? 'Task details' : 'Add · Task details', TAB_OF[d.id ? 'task' : 'add'], b);
  };

  RENDER.add = () => {
    let b = '<i class="ic k1puyaps" data-svg="v1pry2ns" aria-hidden="true"></i>';
    b += '<div class="r-panel is-violet"><h3>Capture an assignment</h3><p>Get it out of your head and into your plan.</p></div>';
    b += btn('Dictate task', 'r:go:listen');
    b += btn('Enter manually', 'r:act:newtask:', 'secondary');
    b += btn('Add a course', 'r:go:course-edit/new', 'plain');
    b += head('Import');
    b += btn('Upload a syllabus or document', 'r:act:pick:doc', 'plain');
    b += btn('Import a myCourses calendar (.ics)', 'r:act:pick:ics', 'plain');
    b += btn('Paste an email', 'r:go:import', 'plain');
    return shell('Add a task', 'Add · Capture a task', 'add', b);
  };

  /* ---------- import: files, calendars and emails ---------- */
  RENDER.import = () => {
    let b = '<div class="r-panel is-violet"><h3>Import deadlines</h3><p>Study Agent reads the file on this device and shows you what it found before anything is added.</p></div>';
    b += head('From a file');
    b += btn('Upload a syllabus or document', 'r:act:pick:doc');
    b += '<p class="r-muted">PDF, Word (.docx) or text. Lines with a date become tasks.</p>';
    b += btn('Import a myCourses calendar (.ics)', 'r:act:pick:ics', 'secondary');
    b += '<p class="r-muted">In myCourses, open Calendar and export or subscribe to it to get an .ics file. Calendar files from Google, Outlook or Apple work too.</p>';
    b += head('From an email');
    b += `<form class="r-form r-ui" data-form="paste" novalidate><label class="r-field"><span>Paste an email from your instructor</span>
      <textarea class="r-input" name="paste" rows="5" maxlength="20000" placeholder="e.g. The due date for Lab Report 2 has been moved from Nov 12 to Nov 10."${ui.impErr ? ' aria-invalid="true" aria-describedby="err-paste"' : ''}>${esc(ui.paste)}</textarea>
      ${ui.impErr ? `<span class="r-err" id="err-paste" role="alert">${esc(ui.impErr)}</span>` : ''}</label>
      <button type="submit" class="r-btn is-primary" data-tap="r:act:paste">Find deadlines</button></form>`;
    b += btn('Cancel', 'r:act:back:add', 'plain');
    return shell('Import', 'Add · Syllabus, calendar or email', 'add', b);
  };

  RENDER['import-review'] = () => {
    const I = ui.imp;
    if (!I) return notFound('Nothing to review. Import a file or an email first.', 'r:go:import', 'Import');
    const n = I.items.length; const sel = I.items.filter((x) => x.sel);
    const codes = [...new Set(I.items.map((x) => x.course).filter((c) => c.startsWith('new:')))];
    const courseOpts = (v) => M.courses.map((c) => `<option value="${c.id}"${v === c.id ? ' selected' : ''}>${esc(c.code)}</option>`).join('')
      + codes.map((c) => `<option value="${esc(c)}"${v === c ? ' selected' : ''}>New: ${esc(c.slice(4))}</option>`).join('')
      + `<option value=""${!v ? ' selected' : ''}>No course</option>`;
    const HOURS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
    let b = `<div class="r-panel is-teal"><p class="r-strong">${n ? `Found ${n} item${n === 1 ? '' : 's'}` : 'Nothing with a date was found'}</p>
      <p class="r-sm">${n ? 'Tick what to save. You can fix titles, dates, hours and courses first.' : 'Try another file, or add the task yourself.'}</p></div>`;
    if (!n) { b += btn('Add a task manually', 'r:act:newtask:'); b += btn('Back', 'r:go:import', 'plain'); return shell('Review import', I.name, 'add', b); }
    if (codes.length) b += `<p class="r-muted">${codes.map((c) => c.slice(4)).join(', ')} ${codes.length === 1 ? 'isn’t' : 'aren’t'} in your courses yet, so ${codes.length === 1 ? 'it' : 'they'}’ll be added.</p>`;
    b += `<form class="r-form r-ui" data-form="imp" novalidate style="gap:8px">`;
    I.items.forEach((x, i) => {
      const note = x.kind === 'update' ? `Changes the due date of “${esc(task(x.match) ? task(x.match).title : x.title)}”: ${esc(short(x.old))} → ${esc(short(x.due))}`
        : x.kind === 'same' ? 'Already in your plan' : x.skip ? (x.due < today() ? 'This date has passed, so it isn’t ticked' : 'Looks like a break or a note, so it isn’t ticked') : '';
      b += `<div class="r-panel is-plain r-imp" style="padding:10px 12px;gap:6px">
        <div style="display:flex;gap:8px;align-items:center"><button type="button" class="r-box" data-tap="r:act:imp-toggle:${i}" role="checkbox" aria-checked="${x.sel}" aria-label="${x.kind === 'update' ? 'Update' : 'Add'} ${esc(x.title)}">${x.sel ? '☑' : '☐'}</button>
          <input class="r-input" style="min-height:38px;font-size:14px;font-weight:600" name="title" data-i="${i}" maxlength="80" value="${esc(x.title)}" aria-label="Title"${x.kind === 'update' ? ' readonly' : ''}></div>
        <div style="display:flex;gap:6px"><input class="r-input" style="min-height:38px;font-size:14px;flex:1.6" type="date" name="due" data-i="${i}" value="${esc(x.due)}" aria-label="Due date for ${esc(x.title)}">
          ${x.kind === 'new' ? `<select class="r-input" style="min-height:38px;font-size:14px;flex:1" name="hours" data-i="${i}" aria-label="Hours for ${esc(x.title)}">${HOURS.map((h) => `<option value="${h}"${x.hours === h ? ' selected' : ''}>${hoursShort(h)}</option>`).join('')}</select>
` : ''}</div>
        ${x.kind === 'new' ? `<select class="r-input" style="min-height:38px;font-size:14px" name="course" data-i="${i}" aria-label="Course for ${esc(x.title)}">${courseOpts(x.course)}</select>` : ''}
        ${note ? `<p class="r-sm" style="color:${x.kind === 'update' ? 'var(--c-violetInk)' : 'var(--c-muted)'}">${note}</p>` : ''}</div>`;
    });
    const nNew = sel.filter((x) => x.kind === 'new').length, nUpd = sel.filter((x) => x.kind === 'update').length;
    const label = !sel.length ? 'Nothing selected' : [nNew ? `Add ${nNew}` : '', nUpd ? `update ${nUpd}` : ''].filter(Boolean).join(', ').replace(/^u/, 'U') || 'Done';
    b += `<button type="submit" class="r-btn is-primary" data-tap="r:act:imp-apply"${sel.length ? '' : ' disabled'}>${esc(label)}</button></form>`;
    b += btn('Cancel', 'r:act:imp-cancel', 'plain');
    return shell('Review import', I.name, 'add', b);
  };

  RENDER.listen = () => {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const wave = D.wave;
    let b = '';
    if (Rec && !ui.listenErr) {
      b += `<div class="k1jzz64e"><p class="t keehqey r-status">● Starting the microphone…</p><p class="t k1xeqy3j">Speak the assignment details. Try: “Read chapter 5 for ${esc(M.courses[0] ? M.courses[0].code : 'MATH 101')} by Friday, about an hour and a half.”</p></div>`;
      b += `<div class="k149kqdk">${wave}<p class="r-live" aria-live="polite">${esc(ui.speech && ui.speech.text ? `“${ui.speech.text}”` : '“…”')}</p></div>`;
      b += btn('Stop recording', 'r:act:stop');
      b += btn('Type it instead', 'r:act:typeit', 'secondary');
    } else {
      b += `<div class="r-panel is-danger"><p class="r-strong">${esc(ui.listenErr || 'Voice input isn’t available in this browser.')}</p><p class="r-sm">Type the task the way you’d say it, and Study Agent fills in the details.</p></div>`;
      b += `<form class="r-form r-ui" data-form="typed" novalidate><label class="r-field"><span>What’s the task?</span><textarea class="r-input" name="typed" rows="3" maxlength="300" placeholder="Read chapter 5 for MATH 101 by Friday, about an hour and a half">${esc(ui.typed)}</textarea></label>
        <button type="submit" class="r-btn is-primary" data-tap="r:act:usetext">Continue</button></form>`;
    }
    b += btn('Cancel', 'r:act:back:add', 'plain');
    return shell('Listening…', 'Add · Capture a task', 'add', b);
  };

  RENDER.settings = () => {
    const s = M.settings;
    const row = (icon, title, sub, tap, extra) => `<button class="r-row" data-tap="${tap}"${extra || ''}><span class="r-icon" aria-hidden="true">${icon}</span><span class="r-txt"><span class="r-title">${esc(title)}</span><span class="r-sub">${esc(sub)}</span></span></button>`;
    const stepRow = (icon, title, sub, key, minus, plus) => `<div class="r-row"><span class="r-icon" aria-hidden="true">${icon}</span><span class="r-txt"><span class="r-title">${esc(title)}</span><span class="r-sub">${esc(sub)}</span></span>
      <span class="r-stepper"><button data-tap="r:act:${key}:-1" aria-label="${esc(title)}: less"${minus ? '' : ' disabled'} style="width:38px;height:38px">−</button><button data-tap="r:act:${key}:1" aria-label="${esc(title)}: more"${plus ? '' : ' disabled'} style="width:38px;height:38px">+</button></span></div>`;
    const notif = 'Notification' in window ? Notification.permission : 'unsupported';
    const remindSub = REMIND_NAME[s.remind] + (s.remind < 0 ? '' : notif === 'granted' ? ' · notifications on' : notif === 'denied' ? ' · notifications blocked, shown in the app' : ' · shown in the app');
    let b = head('Preferences');
    b += row('◉', 'Dark mode', s.dark ? 'On' : 'Off', 'r:act:dark', ` role="switch" aria-checked="${s.dark}"`);
    b += row('◷', 'Reminders', remindSub, 'r:act:remind');
    b += stepRow('⏱', 'Study hours per day', hoursLong(s.cap), 'cap', s.cap > 1, s.cap < 12);
    b += stepRow('☀', 'Study blocks start at', `${clock(s.start).text} ${clock(s.start).ampm}`, 'start', s.start > 6, s.start < 21);
    b += head('Courses', '<button class="r-link" data-tap="r:go:course-edit/new">+ Add</button>');
    M.courses.forEach((c) => {
      const open = M.tasks.filter((t) => t.course === c.id && pending(t)).length;
      b += `<button class="r-row" data-tap="r:go:course-edit/${c.id}">${chip(c)}<span class="r-txt"><span class="r-title">${esc(c.name || c.code)}</span><span class="r-sub">${open} open task${open === 1 ? '' : 's'} · tap to edit</span></span><span class="r-chev" aria-hidden="true">›</span></button>`;
    });
    if (!M.courses.length) b += '<p class="r-muted" style="padding:2px">No courses yet.</p>';
    b += head('Your data');
    b += row('⇩', 'Export backup', `${M.courses.length} courses, ${M.tasks.length} tasks · download a file`, 'r:act:export');
    b += row('⇧', 'Import backup', 'Replace this plan with a backup file', 'r:act:import');
    b += row('⌫', 'Erase all data', 'Start again with an empty plan', 'r:act:erase');
    b += '<input type="file" accept="application/json,.json" class="r-sr r-ui" id="r-import" tabindex="-1" aria-hidden="true">';
    b += head('Import deadlines');
    b += row('📄', 'Syllabus or document', 'PDF, Word or text file', 'r:act:pick:doc');
    b += row('📅', 'myCourses calendar', 'Import an .ics calendar file', 'r:act:pick:ics');
    b += row('✉', 'Instructor email', 'Paste it to find new or changed deadlines', 'r:go:import');
    b += '<p class="r-muted" style="padding:6px 2px">Saved on this device only. Nothing is sent anywhere.</p>';
    return shell('Settings', 'Preferences and your data', 'settings', b);
  };

  function notFound(text, tap, label) {
    return shell('Not found', text, TAB_OF[route.name] || 'home', `<div class="r-panel is-plain r-empty"><h3>Nothing here</h3><p class="r-muted">${esc(text)}</p></div>${btn(label, tap)}`);
  }

  /* ================= render ================= */
  let screenEl = null;
  let iconSeq = 0;
  function hydrateIcons(root) {
    root.querySelectorAll('[data-svg]').forEach((el) => {
      const n = 'r' + (++iconSeq) + '_';
      el.innerHTML = (D.svgs[el.dataset.svg] || '')
        .replace(/\bid="([^"]+)"/g, (m, id) => `id="${n}${id}"`)
        .replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${n}${id})`)
        .replace(/href="#([^"]+)"/g, (m, id) => `href="#${n}${id}"`);
    });
  }
  function render(newScreen) {
    const prevScroll = !newScreen && screenEl ? screenEl.querySelector('.r-body').scrollTop : 0;
    const focusTap = !newScreen && document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.tap : null;
    const html = RENDER[route.name]();
    const wrap = document.createElement('div');
    wrap.className = 'screen';
    wrap.innerHTML = html;
    hydrateIcons(wrap);
    screenName = SCREENS[route.name];
    const root = wrap.firstElementChild;
    root.setAttribute('aria-label', screenName);
    if (screenEl) screenEl.remove();
    stage.prepend(wrap);
    screenEl = wrap;
    root.querySelector('.r-body').scrollTop = prevScroll;
    document.title = (root.querySelector('h1').textContent || screenName) + ' · Study Agent';
    bindForms(root);
    if (route.name === 'board') bindDrag(root);
    if (route.name === 'listen') startSpeech(root);
    if (focusTap) { const f = root.querySelector(`[data-tap="${CSS.escape(focusTap)}"]`); if (f) f.focus({ preventScroll: true }); }
    else if (newScreen && document.activeElement && (document.activeElement === document.body || !document.activeElement.isConnected || stage.contains(document.activeElement))) {
      root.querySelector('h1').setAttribute('tabindex', '-1'); root.querySelector('h1').focus({ preventScroll: true });
    }
  }

  /* ================= forms ================= */
  function bindForms(root) {
    root.querySelectorAll('form[data-form]').forEach((f) => {
      f.addEventListener('submit', (e) => { e.preventDefault(); const s = f.querySelector('[type="submit"]'); if (s) act(s.dataset.tap); });
      f.addEventListener('input', (e) => { if (e.target.tagName !== 'SELECT') readForm(f, e.target); });
      f.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') readForm(f, e.target); });
    });
    const autofocus = root.querySelector('form[data-form="task"] input[name="title"], form[data-form] input[name="code"], form[data-form] textarea[name="typed"]');
    if (autofocus && !autofocus.value && !matchMedia('(hover: none)').matches) setTimeout(() => autofocus.isConnected && autofocus.focus(), 0);
  }
  function readForm(f, el) {
    const kind = f.dataset.form;
    if (kind === 'typed') { ui.typed = el.value; return; }
    if (kind === 'paste') { ui.paste = el.value; if (ui.impErr) { ui.impErr = ''; el.removeAttribute('aria-invalid'); const m = f.querySelector('#err-paste'); if (m) m.remove(); } return; }
    if (kind === 'imp') {
      const x = ui.imp && ui.imp.items[+el.dataset.i]; if (!x) return;
      if (el.name === 'hours') x.hours = parseFloat(el.value) || 1;
      else if (el.name === 'due') { if (isDate(el.value)) x.due = el.value; }
      else x[el.name] = el.value;
      if (el.name === 'due' && x.kind !== 'new') { x.kind = x.due === x.old ? 'same' : 'update'; if (x.kind === 'same') x.sel = false; render(); }
      return;
    }
    const d = kind === 'task' ? ui.draft : ui.cdraft;
    if (!d || !el.name) return;
    if (kind === 'task' && el.name === 'course' && el.value === '__new') {
      ui.returnTo = 'task-edit/' + (d.id || 'new');
      go('course-edit/new');
      return;
    }
    let v = el.value;
    if (el.name === 'due' || el.name === 'plan') v = v || null;
    if (el.name === 'course') v = v || null;
    d[el.name] = v;
    if (ui.errs[el.name]) { delete ui.errs[el.name]; el.removeAttribute('aria-invalid'); const m = f.querySelector('#err-' + el.name); if (m) m.remove(); }
  }

  function saveTask() {
    const d = ui.draft; const e = {};
    d.title = String(d.title || '').trim();
    if (!d.title) e.title = 'Add a title.';
    if (d.due && !isDate(d.due)) e.due = 'Pick a valid date.';
    if (d.plan && !isDate(d.plan)) e.plan = 'Pick a valid date.';
    else if (d.plan && d.plan < today()) e.plan = 'Pick today or a later day.';
    else if (d.plan && d.due && d.plan > d.due) e.plan = 'Pick a day on or before the due date.';
    ui.errs = e;
    if (Object.keys(e).length) { render(); const bad = screenEl.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
    const fields = { title: d.title.slice(0, 80), course: course(d.course) ? d.course : null, due: d.due || null, hours: clampH(d.hours), plan: d.plan || null, notes: String(d.notes || '').trim().slice(0, 500) };
    if (d.id) {
      const t = task(d.id);
      if (!t) { go('board', true); return; }
      Object.assign(t, fields); setCol(t, d.col); save();
      ui.draft = null;
      go('task/' + t.id, true);
      toast('Task saved');
    } else {
      const t = Object.assign({ id: uid(), col: 'todo', doneOn: null, created: Date.now() }, fields);
      M.tasks.push(t); setCol(t, d.col); save();
      ui.draft = null;
      go('board', true);
      toast(`Added “${t.title}”`, 'View', () => go('task/' + t.id));
    }
  }
  function saveCourse() {
    const d = ui.cdraft; const e = {};
    d.code = String(d.code || '').trim().replace(/\s+/g, ' ');
    if (!d.code) e.code = 'Add a course code.';
    else if (M.courses.some((c) => c.id !== d.id && c.code.toLowerCase() === d.code.toLowerCase())) e.code = `You already have ${d.code}.`;
    ui.errs = e;
    if (e.code) { render(); const bad = screenEl.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); return; }
    let c = d.id && course(d.id);
    if (c) Object.assign(c, { code: d.code, name: String(d.name || '').trim(), color: d.color });
    else { c = { id: uid(), code: d.code, name: String(d.name || '').trim(), color: d.color }; M.courses.push(c); }
    save();
    ui.cdraft = null;
    const back = ui.returnTo; ui.returnTo = null;
    if (back && back.startsWith('task-edit/') && ui.draft) { ui.draft.course = c.id; go(back, true); toast(`Added ${c.code}`); return; }
    go('course/' + c.id, true);
    toast(d.id ? 'Course saved' : `Added ${c.code}`);
  }

  /* ================= taps ================= */
  stage.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tap]');
    if (!t || !stage.contains(t) || t.disabled) return;
    if (t.type === 'submit' && t.form) return;   // the form's submit handler runs it (also on Enter)
    e.preventDefault();
    act(t.dataset.tap);
  });

  function act(tap) {
    const parts = tap.split(':');
    if (parts.shift() !== 'r') return;
    if (parts[0] === 'go') { go(parts.slice(1).join(':')); return; }
    if (parts[0] === 'act') parts.shift();         // r:act:<kind>:<arg>  (sheet and toast use r:<kind>)
    const kind = parts.shift();
    const arg = parts.join(':');
    const t = task(arg.split(':')[0]);
    switch (kind) {
      case 'advance': if (t) { setCol(t, nextCol(t)); doneToast(t); } render(); break;
      case 'done': if (t) { setCol(t, 'done'); doneToast(t); } render(); break;
      case 'reopen': if (t) setCol(t, 'progress'); render(); break;
      case 'toggle': if (t) { setCol(t, t.col === 'done' ? 'todo' : 'done'); doneToast(t); } render(); break;
      case 'hours': if (t) { t.hours = clampH(t.hours + parseFloat(arg.split(':')[1])); save(); } render(); break;
      case 'newtask': ui.draft = newDraft(arg ? { course: arg } : {}); go('task-edit/new'); break;
      case 'task-save': saveTask(); break;
      case 'task-delete': if (t) confirmSheet('Delete this task?', `“${t.title}” will be removed from your plan.`, 'Delete task', () => { const back = route.name === 'task' || route.name === 'task-edit'; removeTask(t.id); if (back) go('board', true); else render(); }); break;
      case 'step': if (ui.draft) { ui.draft.hours = clampH(ui.draft.hours + parseFloat(arg)); render(); } break;
      case 'due': if (ui.draft) { ui.draft.due = arg === 'none' ? null : addDays(today(), +arg); delete ui.errs.due; render(); } break;
      case 'swatch': if (ui.cdraft) { ui.cdraft.color = +arg; render(); } break;
      case 'course-save': saveCourse(); break;
      case 'course-delete': {
        const c = course(arg); if (!c) break;
        const n = M.tasks.filter((x) => x.course === c.id).length;
        confirmSheet(`Delete ${c.code}?`, n ? `Its ${n} task${n === 1 ? '' : 's'} will be deleted too.` : 'It has no tasks.', 'Delete course', () => { removeCourse(c.id); ui.cdraft = null; go('home', true); });
        break;
      }
      case 'back': {
        const r = route.name === 'course-edit' && ui.returnTo ? ui.returnTo : arg;
        ui.returnTo = null; go(r, true); break;
      }
      case 'week': ui.day = arg === '0' ? today() : addDays(ui.day || today(), 7 * +arg); render(); break;
      case 'day': ui.day = arg; render(); break;
      case 'stop': finishSpeech(); break;
      case 'typeit': stopSpeech(); ui.listenErr = 'Type the task instead.'; render(); break;
      case 'usetext': useText(ui.typed); break;
      case 'dark': M.settings.dark = !M.settings.dark; save(); setTheme(); render(); break;
      case 'remind': {
        const i = REMIND.indexOf(M.settings.remind);
        M.settings.remind = REMIND[(i + 1) % REMIND.length]; save();
        if (M.settings.remind >= 0 && 'Notification' in window && Notification.permission === 'default') {
          try { Notification.requestPermission().then(() => { render(); checkReminders(); }); } catch (err) { /* old Safari */ }
        }
        render(); checkReminders(); break;
      }
      case 'cap': M.settings.cap = Math.min(12, Math.max(1, M.settings.cap + +arg)); save(); render(); break;
      case 'start': M.settings.start = Math.min(21, Math.max(6, M.settings.start + +arg)); save(); render(); break;
      case 'export': exportData(); break;
      case 'import': { const f = screenEl.querySelector('#r-import'); f.value = ''; f.onchange = () => importFile(f.files[0]); f.click(); break; }
      case 'erase': confirmSheet('Erase all data?', 'Every course and task on this device will be deleted. Export a backup first if you want to keep them.', 'Erase everything', () => {
        const keep = { dark: M.settings.dark }; M = blank(); M.settings.dark = keep.dark; save(); go('home', true); toast('All data erased');
      }); break;
      case 'pick': pickFile(arg); break;
      case 'paste': {
        const text = String(ui.paste || '').trim();
        if (!text) { ui.impErr = 'Paste the email text first.'; render(); break; }
        const found = IMP.findItems(text, today());
        if (!found.length) { ui.impErr = 'No dates were found in that text.'; render(); break; }
        review(found, 'Pasted email'); break;
      }
      case 'imp-toggle': { const x = ui.imp && ui.imp.items[+arg]; if (x) { x.sel = !x.sel; render(); } break; }
      case 'imp-apply': applyImport(); break;
      case 'imp-cancel': ui.imp = null; go('import', true); break;
      case 'sheet-ok': { const f = ui.sheet && ui.sheet.ok; closeSheet(); if (f) f(); break; }
      case 'sheet-cancel': closeSheet(); break;
      case 'toast': { const f = toastAction; hideToast(); if (f) f(); break; }
      default: break;
    }
  }
  function doneToast(t) {
    if (t.col !== 'done') return;
    const left = M.tasks.filter((x) => pending(x) && x.due && x.due <= addDays(today(), 6)).length;
    toast(left ? `Done: ${t.title}` : 'Done. All caught up this week!', 'Undo', () => { setCol(t, 'progress'); render(); });
  }


  /* ---------- import: reading, matching, saving ---------- */
  let fileInput = null;
  function pickFile(kind) {
    if (!fileInput) {
      fileInput = document.createElement('input');
      fileInput.type = 'file'; fileInput.className = 'r-sr'; fileInput.tabIndex = -1; fileInput.setAttribute('aria-hidden', 'true');
      document.body.appendChild(fileInput);
    }
    fileInput.accept = kind === 'ics' ? '.ics,text/calendar' : '.pdf,.docx,.txt,.md,.html,.htm,.ics,application/pdf,text/plain,text/calendar,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    fileInput.value = '';
    fileInput.onchange = () => { const f = fileInput.files[0]; if (f) readImport(f); };
    fileInput.click();
  }
  async function readImport(file) {
    toast(`Reading ${file.name}…`);
    try {
      const r = await IMP.readFile(file);
      const found = r.events ? IMP.fromEvents(r.events, today()) : IMP.findItems(r.text, today());
      hideToast();
      review(found, file.name);
    } catch (e) {
      toast(e && e.message && !/^[A-Z][a-z]+Error\b/.test(e.message) && e.message.length < 120 ? e.message : 'That file couldn’t be read. Try a PDF, Word, text or .ics file.');
    }
  }
  const normCode = (s) => String(s || '').toUpperCase().replace(/[\s-]+/g, '');
  // Compare what was found with the plan: new tasks, changed due dates, or already there
  function review(found, name) {
    const items = found.map((f) => {
      const c = f.course ? M.courses.find((x) => normCode(x.code) === normCode(f.course)) : null;
      let best = null; let score = 0;
      M.tasks.forEach((t) => {
        if (f.course && !c) return;                          // a course you don't have yet has no tasks to match
        if (c && t.course && t.course !== c.id) return;
        const s2 = IMP.similar(t.title, f.title);
        if (s2 > score) { score = s2; best = t; }
      });
      const match = score >= 0.6 ? best : null;
      const kind = match ? (match.due === f.due ? 'same' : 'update') : 'new';
      return { sel: kind !== 'same' && !f.skip, title: f.title, due: f.due, hours: f.hours, course: c ? c.id : f.course ? 'new:' + f.course.trim() : (M.courses.length === 1 ? M.courses[0].id : ''),
        match: match ? match.id : null, old: match ? match.due : null, kind, skip: f.skip };
    });
    ui.imp = { name, items };
    go('import-review');
  }
  function applyImport() {
    const I = ui.imp; if (!I) return;
    const picked = I.items.filter((x) => x.sel);
    if (picked.some((x) => !String(x.title).trim())) { toast('Every ticked item needs a title.'); return; }
    const made = {};
    let added = 0; let updated = 0;
    picked.forEach((x) => {
      if (x.kind !== 'new') {
        const t = task(x.match);
        if (t && x.kind === 'update') { t.due = x.due; if (t.plan && t.plan > t.due) t.plan = null; updated++; }
        return;
      }
      let cid = x.course || null;
      if (cid && cid.startsWith('new:')) {
        const code = cid.slice(4);
        if (!made[code]) {
          const ex = M.courses.find((c) => normCode(c.code) === normCode(code));
          made[code] = ex ? ex.id : (() => { const c = { id: uid(), code: code.slice(0, 16), name: '', color: freeColor() }; M.courses.push(c); return c.id; })();
        }
        cid = made[code];
      }
      M.tasks.push({ id: uid(), title: String(x.title).trim().slice(0, 80), course: course(cid) ? cid : null, due: x.due, hours: clampH(x.hours), col: 'todo', doneOn: null, plan: null, notes: '', created: Date.now() + added });
      added++;
    });
    save();
    ui.imp = null; ui.paste = '';
    go('board', true);
    toast([added ? `Added ${added} task${added === 1 ? '' : 's'}` : '', updated ? `updated ${updated} due date${updated === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ').replace(/^u/, 'U') || 'Nothing changed');
  }

  /* ================= sheet + toast ================= */
  let sheetEl = null; let sheetReturn = null;
  function confirmSheet(title, text, okLabel, ok, kind) {
    closeSheet();
    ui.sheet = { ok };
    sheetReturn = document.activeElement;
    sheetEl = document.createElement('div');
    sheetEl.className = 'r-scrim';
    sheetEl.innerHTML = `<div class="r-sheet" role="alertdialog" aria-modal="true" aria-labelledby="r-sheet-t" aria-describedby="r-sheet-d">
      <h2 id="r-sheet-t">${esc(title)}</h2><p id="r-sheet-d">${esc(text)}</p>
      <button class="r-btn is-${kind || 'danger'}" data-tap="r:sheet-ok">${esc(okLabel)}</button><button class="r-btn is-plain" data-tap="r:sheet-cancel">Cancel</button></div>`;
    sheetEl.addEventListener('click', (e) => { if (e.target === sheetEl) closeSheet(); });
    stage.appendChild(sheetEl);
    if (screenEl) screenEl.setAttribute('inert', '');
    sheetEl.querySelector('button').focus();
  }
  function closeSheet() {
    if (!sheetEl) return;
    sheetEl.remove(); sheetEl = null; ui.sheet = null;
    if (screenEl) screenEl.removeAttribute('inert');
    if (sheetReturn && sheetReturn.isConnected) sheetReturn.focus({ preventScroll: true });
  }
  let toastEl = null; let toastTimer = null; let toastAction = null;
  function toast(text, actionLabel, action) {
    hideToast();
    toastAction = action || null;
    toastEl = document.createElement('div');
    toastEl.className = 'r-toast'; toastEl.setAttribute('role', 'status');
    toastEl.innerHTML = `<span>${esc(text)}</span>${actionLabel ? `<button data-tap="r:toast">${esc(actionLabel)}</button>` : ''}`;
    stage.appendChild(toastEl);
    toastTimer = setTimeout(hideToast, actionLabel ? 6000 : 3000);
  }
  function hideToast() { clearTimeout(toastTimer); if (toastEl) toastEl.remove(); toastEl = null; toastAction = null; }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetEl) { e.preventDefault(); closeSheet(); } });

  /* ================= drag and drop (pointer: mouse, pen, touch) ================= */
  function bindDrag(root) {
    let d = null; let swallow = false;
    const scale = () => parseFloat(getComputedStyle(document.getElementById('device')).getPropertyValue('--scale')) || 1;
    const colAt = (x, y) => document.elementsFromPoint(x, y).filter((el) => !el.closest('.is-dragging')).map((el) => el.closest('.r-col')).find(Boolean);
    root.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.r-card');
      if (!card || e.target.closest('.r-cardact') || e.button > 0) return;
      d = { card, id: card.dataset.task, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, touch: e.pointerType === 'touch' };
    });
    root.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.pid) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) {
        if (Math.abs(dx) < 6 && (d.touch || Math.abs(dy) < 6)) return;
        if (d.touch && Math.abs(dy) > Math.abs(dx)) { d = null; return; }   // vertical swipe scrolls
        d.on = true; try { d.card.setPointerCapture(d.pid); } catch (err) { /* synthetic pointer */ }
        d.card.classList.add('is-dragging');
      }
      e.preventDefault();
      const s = scale();
      d.card.style.transform = `translate(${dx / s}px, ${dy / s}px)`;
      root.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'));
      const c = colAt(e.clientX, e.clientY); if (c) c.classList.add('is-over');
    });
    const end = (e, drop) => {
      if (!d || e.pointerId !== d.pid) return;
      const was = d; d = null;
      root.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'));
      if (!was.on) return;
      swallow = true; setTimeout(() => { swallow = false; }, 0);
      was.card.classList.remove('is-dragging'); was.card.style.transform = '';
      const c = drop && colAt(e.clientX, e.clientY);
      const t = task(was.id);
      if (c && t && c.dataset.col !== t.col) { setCol(t, c.dataset.col); doneToast(t); render(); }
    };
    root.addEventListener('pointerup', (e) => end(e, true));
    root.addEventListener('pointercancel', (e) => end(e, false));
    root.addEventListener('click', (e) => { if (swallow) { e.stopPropagation(); e.preventDefault(); swallow = false; } }, true);
  }

  /* ================= dictation ================= */
  function startSpeech(root) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec || ui.listenErr) return;
    const status = root.querySelector('.r-status');
    const live = root.querySelector('.r-live');
    const sp = ui.speech = { text: '', rec: null, timer: null, t0: Date.now(), stopping: false };
    let rec;
    try { rec = new Rec(); } catch (e) { ui.listenErr = 'Voice input isn’t available in this browser.'; render(); return; }
    sp.rec = rec;
    rec.lang = navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    rec.onaudiostart = () => {
      root.classList.add('is-listening');
      sp.timer = setInterval(() => { const s = Math.floor((Date.now() - sp.t0) / 1000); status.textContent = `● Recording ${Math.floor(s / 60)}:${pad(s % 60)}`; }, 250);
    };
    rec.onresult = (e) => {
      sp.text = [...e.results].map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      live.textContent = sp.text ? `“${sp.text}”` : '“…”';
    };
    rec.onerror = (e) => {
      if (ui.speech !== sp || e.error === 'aborted') return;
      clearInterval(sp.timer);
      ui.listenErr = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'The microphone is blocked. Allow it in your browser settings, or type the task.'
        : e.error === 'no-speech' ? 'Nothing was heard. Try again, or type the task.' : 'Voice input stopped working. Type the task instead.';
      ui.typed = sp.text; ui.speech = null; render();
    };
    rec.onend = () => {
      clearInterval(sp.timer); root.classList.remove('is-listening');
      if (ui.speech !== sp) return;
      if (sp.stopping) { ui.speech = null; useText(sp.text); return; }
      status.textContent = sp.text ? '● Paused. Tap Stop recording to continue.' : '● Not recording';
    };
    try { rec.start(); } catch (e) { ui.listenErr = 'Voice input isn’t available right now. Type the task instead.'; ui.speech = null; render(); }
  }
  function finishSpeech() {
    const sp = ui.speech;
    if (!sp) { useText(ui.typed); return; }
    if (!sp.text) { stopSpeech(); ui.listenErr = 'Nothing was heard yet. Try again, or type the task.'; render(); return; }
    sp.stopping = true;
    try { sp.rec.stop(); } catch (e) { ui.speech = null; useText(sp.text); return; }
    setTimeout(() => { if (ui.speech === sp) { ui.speech = null; useText(sp.text); } }, 1200);   // some browsers never fire onend
  }
  function stopSpeech() {
    const sp = ui.speech;
    if (!sp) return;
    ui.speech = null;
    clearInterval(sp.timer);
    try { if (sp.rec) sp.rec.abort(); } catch (e) { /* already stopped */ }
  }
  function useText(text) {
    text = String(text || '').trim();
    if (!text) { ui.listenErr = ui.listenErr || 'Type the task first.'; render(); const f = screenEl.querySelector('textarea'); if (f) f.focus(); return; }
    ui.draft = newDraft(Object.assign(parseText(text), { review: true, transcript: text }));
    go('task-edit/new', true);
  }

  // "Read chapter five for MATH 101 by Friday, about an hour and a half." → title, course, due date, hours
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function parseText(text) {
    const low = text.toLowerCase();
    const out = {};
    const n = (w) => (w in NUM ? NUM[w] : parseFloat(w));
    const c = M.courses.find((x) => {
      const code = x.code.toLowerCase();
      if (low.includes(code) || low.replace(/\s+/g, '').includes(code.replace(/\s+/g, ''))) return true;
      const num = code.split(/\s+/).find((p) => /\d/.test(p));
      if (num && new RegExp(`\\b${num.replace(/[^\w]/g, '')}\\b`).test(low)) return true;
      const pre = code.split(/\s+/).find((p) => /^[a-z]{3,}$/.test(p));
      if (pre && new RegExp(`\\b${pre}\\b`).test(low)) return true;
      return x.name && x.name.length >= 4 && low.includes(x.name.toLowerCase());
    });
    if (c) out.course = c.id;
    const t0 = today(); let due = null; let m;
    const DOW = DAYS.map((d) => d.toLowerCase());
    if (/\b(today|tonight)\b/.test(low)) due = t0;
    else if (/\btomorrow\b/.test(low)) due = addDays(t0, 1);
    else if ((m = low.match(/\bin\s+(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)\b/))) due = addDays(t0, n(m[1]) * (m[2].startsWith('week') ? 7 : 1));
    else if ((m = low.match(new RegExp(`\\b(next\\s+)?(${DOW.join('|')})\\b`)))) {
      const wd = (DOW.indexOf(m[2]) + 6) % 7;   // Monday = 0
      due = m[1] ? addDays(weekStart(t0), 7 + wd) : addDays(t0, (DOW.indexOf(m[2]) - parse(t0).getDay() + 7) % 7);
    } else if ((m = low.match(new RegExp(`\\b(${MON.join('|')})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`))) || (m = low.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON.join('|')})[a-z]*\\b`)))) {
      const mi = MON.indexOf(isNaN(m[1]) ? m[1] : m[2]); const dd = +(isNaN(m[1]) ? m[2] : m[1]);
      due = monthDay(mi, dd, t0);
    } else if ((m = low.match(/\b(\d{1,2})\/(\d{1,2})\b/))) due = monthDay(+m[1] - 1, +m[2], t0);
    else if (/\bnext week\b/.test(low)) due = addDays(weekStart(t0), 7);
    if (due) out.due = due;
    let h = null; let x;
    if ((x = low.match(/\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight)\s+hours?\s+and\s+a\s+half\b/))) h = n(x[1]) + 0.5;
    else if ((x = low.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)\s+and\s+a\s+half\s+hours?\b/))) h = n(x[1]) + 0.5;
    else if (/\bhalf\s+(an\s+)?hour\b/.test(low)) h = 0.5;
    else if ((x = low.match(/\b(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:hours?|hrs?)\b/))) h = n(x[1]);
    else if ((x = low.match(/\b(\d+)\s+(?:minutes?|mins?)\b/))) h = +x[1] / 60;
    if (h) out.hours = clampH(h);
    const title = text.split(/\s+(?:for|by|due|on|before|about|around|in|next|this|tomorrow|today|tonight)\s+|[,.;]/i)[0]
      .replace(/^(?:i\s+(?:need|have)\s+to|remind\s+me\s+to|add(?:\s+a\s+task)?(?:\s+to)?)\s+/i, '')
      .replace(/\b(chapter|ch\.?|lab|homework|hw|unit|section|module|week)\s+(\w+)\b/gi, (mm, a, b) => `${a} ${b.toLowerCase() in NUM ? NUM[b.toLowerCase()] : b}`)
      .trim();
    out.title = title ? (title[0].toUpperCase() + title.slice(1)).slice(0, 80) : text.slice(0, 80);
    return out;
  }
  function monthDay(mi, dd, t0) {
    if (mi < 0 || dd < 1 || dd > 31) return null;
    let y = parse(t0).getFullYear();
    let s = `${y}-${pad(mi + 1)}-${pad(dd)}`;
    if (!isDate(s)) return null;
    if (diff(t0, s) < -60) { y += 1; s = `${y}-${pad(mi + 1)}-${pad(dd)}`; if (!isDate(s)) return null; }
    return s;
  }

  /* ================= backup ================= */
  function exportData() {
    const blob = new Blob([JSON.stringify({ app: 'study-agent', exported: new Date().toISOString(), ...M }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `study-agent-backup-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Backup downloaded');
  }
  function importFile(file) {
    if (!file) return;
    if (file.size > 2e6) { toast('That file is too big to be a Study Agent backup.'); return; }
    const r = new FileReader();
    r.onload = () => {
      let data = null;
      try { data = sanitize(JSON.parse(r.result)); } catch (e) { data = null; }
      if (!data) { toast('That file isn’t a Study Agent backup.'); return; }
      confirmSheet('Replace your plan?', `The backup has ${data.courses.length} course${data.courses.length === 1 ? '' : 's'} and ${data.tasks.length} task${data.tasks.length === 1 ? '' : 's'}. What’s on this device now will be replaced.`, 'Replace', () => {
        M = data; save(); setTheme(); go('home', true); toast('Backup restored');
      }, 'primary');
    };
    r.onerror = () => toast('Couldn’t read that file.');
    r.readAsText(file);
  }

  /* ================= reminders (while the app is open) ================= */
  function checkReminders() {
    const n = M.settings.remind;
    if (n < 0 || !('Notification' in window) || Notification.permission !== 'granted') return;
    const t0 = today(); let changed = false;
    M.tasks.filter((t) => pending(t) && t.due && diff(t0, t.due) >= 0 && diff(t0, t.due) <= n).forEach((t) => {
      const k = `${t.id}@${t.due}@${t0}`;
      if (M.notified[k]) return;
      const body = `${t.title} is due ${rel(t.due).toLowerCase()}`;
      M.notified[k] = 1; changed = true;
      // Android Chrome only shows notifications through the service worker; elsewhere the constructor works
      const viaSW = () => navigator.serviceWorker.getRegistration().then((r) => { if (r) return r.showNotification('Study Agent', { body, tag: k, icon: 'icon-192.png' }); throw new Error('no sw'); });
      const direct = () => { try { new Notification('Study Agent', { body, tag: k, icon: 'icon-192.png' }); } catch (e) { delete M.notified[k]; save(); } };
      if ('serviceWorker' in navigator) viaSW().catch(direct); else direct();
    });
    if (changed) save();
  }

  /* ================= theme, clock, fit, panel ================= */
  function setTheme() {
    document.documentElement.setAttribute('data-theme', M.settings.dark ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', M.settings.dark ? '#141a24' : '#f6f3e9');
  }
  let lastDay = today();
  setInterval(() => {
    document.querySelectorAll('.r-clock').forEach((el) => { el.textContent = nowClock(); });
    if (today() !== lastDay) { lastDay = today(); if (!document.querySelector('form[data-form]')) render(); }
    checkReminders();
  }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (today() !== lastDay) { lastDay = today(); render(); } checkReminders(); } });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { M = load() || blank(); setTheme(); if (!document.querySelector('form[data-form]')) render(); } });

  const device = document.getElementById('device');
  function fit() {
    const narrow = window.innerWidth < 760;
    const p = narrow ? 0 : 48;
    const availW = narrow ? window.innerWidth : document.getElementById('viewer').clientWidth - p;
    const s = Math.min(availW / 402, (window.innerHeight - p) / 874, narrow ? 4 : 1.25);
    device.style.setProperty('--scale', s.toFixed(4));
  }
  window.addEventListener('resize', fit);

  /* ================= boot ================= */
  const secure = location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if ('serviceWorker' in navigator && secure && (!navigator.webdriver || QS.get('sw') === '1')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  }
  // Ask the browser not to clear this site's storage on its own (Safari can, after 7 days without a visit)
  if (M.tasks.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // The Figma demo was removed (Dec 2026); clear what it left in this browser
  try { localStorage.removeItem('study-agent/phase2/v1'); localStorage.removeItem('study-agent/mode'); } catch (e) { /* storage blocked */ }
  setTheme();
  fit();
  route = readHash();
  if (!location.hash) history.replaceState(null, '', '#/home');
  onRoute();
  render(true);
  checkReminders();

  // For automated tests
  window.__SA = {
    get screen() { return screenName; }, get model() { return M; }, get route() { return route; },
    plan, health, parseText, today, KEY,
  };
})();
