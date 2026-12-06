// "My plan" mode (js/real.js): the real app with your own courses and tasks.
// Today is pinned with ?today= so dates are predictable: Monday, December 7, 2026.
const { test, expect } = require('@playwright/test');

const TODAY = '2026-12-07';
const KEY = 'study-agent/real/v1';
const screen = (page) => page.locator('#stage .screen').first();
const current = (page) => page.evaluate(() => window.__SA.screen);
const model = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__SA.model)));
async function on(page, name) { await expect.poll(() => current(page)).toBe(name); }
async function see(page, ...texts) { for (const t of texts) await expect(screen(page).getByText(t, { exact: false }).filter({ visible: true }).first()).toBeVisible(); }
async function notSee(page, ...texts) { for (const t of texts) await expect(screen(page).getByText(t, { exact: false }).filter({ visible: true })).toHaveCount(0); }
/** Click the visible control (data-tap) whose text or label contains `label`; the shortest match wins. */
async function tap(page, label, { exact = false, scope = '#stage' } = {}) {
  const loc = page.locator(`${scope} [data-tap]`).filter({ visible: true });
  const n = await loc.count();
  let best = -1; let bestLen = 1e9;
  for (let i = 0; i < n; i++) {
    const el = loc.nth(i);
    const t = ((await el.innerText()) || (await el.getAttribute('aria-label')) || '').replace(/\s+/g, ' ').trim();
    const a = ((await el.getAttribute('aria-label')) || '').trim();
    const hit = exact ? t === label || a === label : t.includes(label) || a.includes(label);
    if (hit && t.length < bestLen) { best = i; bestLen = t.length; }
  }
  if (best < 0) throw new Error(`No visible control "${label}" on ${await current(page)}`);
  await loc.nth(best).click();
}
const nav = (page, item) => tap(page, item, { exact: true, scope: '#stage nav' });
const sheetOk = (page) => page.locator('.r-sheet [data-tap="r:sheet-ok"]').click();

async function open(page, hash = 'home', data = null) {
  await page.goto(`./?mode=real&today=${TODAY}#/${hash}`);
  await page.evaluate(([k, d]) => { localStorage.clear(); localStorage.setItem('study-agent/mode', 'real'); if (d) localStorage.setItem(k, JSON.stringify(d)); }, [KEY, data]);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__SA && window.__SA.mode)).toBe('real');
}
const SAMPLE = () => ({
  v: 1,
  courses: [
    { id: 'c1', code: 'CIT 260', name: 'Prototyping', color: 0 }, { id: 'c2', code: 'MATH 101', name: 'Calculus I', color: 1 },
    { id: 'c3', code: 'ISTE 120', name: 'Web Foundations', color: 2 },
  ],
  tasks: [
    { id: 't1', title: 'HW3 Prototyping', course: 'c1', due: '2026-12-09', hours: 3, col: 'todo', created: 1 },
    { id: 't2', title: 'Math Quiz', course: 'c2', due: '2026-12-10', hours: 1, col: 'todo', created: 2 },
    { id: 't3', title: 'Project Draft', course: 'c3', due: '2026-12-11', hours: 4, col: 'progress', created: 3 },
    { id: 't4', title: 'Chapter 3 Review', course: 'c3', due: '2026-12-05', hours: 1.5, col: 'done', doneOn: '2026-12-06', created: 4 },
  ],
  settings: { dark: false, remind: 1, cap: 4, start: 13 }, notified: {},
});

test.describe('Getting started', () => {
  test('first open is My plan, empty, on today’s real date', async ({ page }) => {
    await open(page);
    await on(page, 'Dashboard');
    await see(page, 'Monday, December 7', 'No courses yet', 'Add a course', 'Try the demo');
    await expect(screen(page).locator('.r-big')).toHaveText('—');
  });

  test('add a course, then a task: it shows on every screen', async ({ page }) => {
    await open(page);
    await tap(page, 'Add a course');
    await on(page, 'Edit course');
    await page.fill('input[name="code"]', 'CIT 260');
    await page.fill('input[name="name"]', 'Prototyping');
    await tap(page, 'Colour 4');
    await tap(page, 'Add course', { exact: true });
    await on(page, 'Course details');
    await see(page, 'CIT 260', 'Prototyping', 'No pending tasks');
    await tap(page, '+ Add task');
    await on(page, 'Edit task');
    await page.fill('input[name="title"]', 'HW3 Prototyping');
    await page.fill('input[name="due"]', '2026-12-09');
    await tap(page, 'Half an hour more'); await tap(page, 'Half an hour more'); await tap(page, 'Half an hour more'); await tap(page, 'Half an hour more');
    await see(page, '3 hours');
    await tap(page, 'Save task');
    await on(page, 'Plan Hub');
    await see(page, 'HW3 Prototyping', 'Wed Dec 9 · 3 h');
    const m = await model(page);
    expect(m.courses).toHaveLength(1);
    expect(m.courses[0]).toMatchObject({ code: 'CIT 260', name: 'Prototyping', color: 3 });
    expect(m.tasks[0]).toMatchObject({ title: 'HW3 Prototyping', due: '2026-12-09', hours: 3, col: 'todo', course: m.courses[0].id });
    await nav(page, 'Home');
    await see(page, 'HW3 Prototyping', 'Wed Dec 9', '1 course · 1 due this week', '100%');
    await tap(page, 'Plan', { exact: true, scope: '#stage nav' });
    await tap(page, 'Timetable', { exact: true });
    await on(page, 'Timetable');
    await see(page, '3 of 4 h planned', 'HW3 Prototyping', '1:00–4:00 PM');
  });

  test('validation: a title, a unique course code, a work day before the due date', async ({ page }) => {
    await open(page, 'home', SAMPLE());
    await nav(page, 'Add'); await tap(page, 'Enter manually');
    await tap(page, 'Save task');
    await on(page, 'Edit task');
    await see(page, 'Add a title.');
    await expect(page.locator('input[name="title"]')).toHaveAttribute('aria-invalid', 'true');
    await page.fill('input[name="title"]', 'Essay');
    await page.fill('input[name="due"]', '2026-12-08');
    await page.fill('input[name="plan"]', '2026-12-10');
    await tap(page, 'Save task');
    await see(page, 'Pick a day on or before the due date.');
    await page.fill('input[name="plan"]', '');
    await tap(page, 'Save task');
    await on(page, 'Plan Hub');
    await see(page, 'Essay');
    await nav(page, 'Settings'); await tap(page, '+ Add');
    await page.fill('input[name="code"]', 'cit 260');
    await tap(page, 'Add course', { exact: true });
    await see(page, 'You already have cit 260.');
    expect((await model(page)).courses).toHaveLength(3);
  });

  test('new course from the task form comes back to the form with it picked', async ({ page }) => {
    await open(page, 'home', SAMPLE());
    await nav(page, 'Add'); await tap(page, 'Enter manually');
    await page.fill('input[name="title"]', 'Lab Report 2');
    await page.selectOption('select[name="course"]', '__new');
    await on(page, 'Edit course');
    await page.fill('input[name="code"]', 'CSEC 140');
    await tap(page, 'Add course', { exact: true });
    await on(page, 'Edit task');
    await expect(page.locator('input[name="title"]')).toHaveValue('Lab Report 2');
    await expect(page.locator('select[name="course"] option:checked')).toHaveText('CSEC 140');
    await tap(page, 'Save task');
    const m = await model(page);
    expect(m.tasks.find((t) => t.title === 'Lab Report 2').course).toBe(m.courses.find((c) => c.code === 'CSEC 140').id);
  });
});

test.describe('Tasks', () => {
  test('edit a task; quick dates; hours buttons on the details screen', async ({ page }) => {
    await open(page, 'task/t2', SAMPLE());
    await on(page, 'Task details');
    await see(page, 'Math Quiz', 'Due Thursday, December 10', '1 hour');
    await tap(page, 'Half an hour more');
    await see(page, '1.5 hours');
    await tap(page, 'Edit task');
    await page.fill('input[name="title"]', 'Math Quiz 4');
    await tap(page, 'Tomorrow');
    await expect(page.locator('input[name="due"]')).toHaveValue('2026-12-08');
    await page.selectOption('select[name="course"]', 'c3');
    await page.fill('textarea[name="notes"]', 'Sections 4.1–4.3');
    await tap(page, 'Save task');
    await on(page, 'Task details');
    await see(page, 'Math Quiz 4', 'ISTE 120', 'Due Tuesday, December 8', '1.5 hours', 'Sections 4.1–4.3');
    await expect(page.locator('.r-toast')).toContainText('Task saved');
    await tap(page, 'Edit task'); await tap(page, 'No due date'); await tap(page, 'Save task');
    await see(page, 'No due date');
  });

  test('cancel leaves the task unchanged', async ({ page }) => {
    await open(page, 'task-edit/t1', SAMPLE());
    await page.fill('input[name="title"]', 'Changed');
    await tap(page, 'Cancel');
    await on(page, 'Task details');
    await see(page, 'HW3 Prototyping');
    expect((await model(page)).tasks[0].title).toBe('HW3 Prototyping');
  });

  test('delete asks first, then Undo brings it back', async ({ page }) => {
    await open(page, 'task/t1', SAMPLE());
    await tap(page, 'Delete task');
    await expect(page.locator('.r-sheet')).toContainText('Delete this task?');
    await page.locator('.r-sheet [data-tap="r:sheet-cancel"]').click();
    expect((await model(page)).tasks).toHaveLength(4);
    await tap(page, 'Delete task'); await sheetOk(page);
    await on(page, 'Plan Hub');
    await notSee(page, 'HW3 Prototyping');
    expect((await model(page)).tasks).toHaveLength(3);
    await page.locator('.r-toast button').click();
    await see(page, 'HW3 Prototyping');
    expect((await model(page)).tasks).toHaveLength(4);
  });

  test('a deleted task’s link shows "not found", not a broken screen', async ({ page }) => {
    await open(page, 'task/nope', SAMPLE());
    await see(page, 'This task was deleted.');
    await tap(page, 'Back to Kanban');
    await on(page, 'Plan Hub');
  });
});

test.describe('Kanban', () => {
  test('Move, Mark done, Reopen; done tasks record the date', async ({ page }) => {
    await open(page, 'board', SAMPLE());
    await tap(page, 'Move HW3 Prototyping to In progress');
    expect((await model(page)).tasks[0].col).toBe('progress');
    await tap(page, 'Mark HW3 Prototyping as done');
    let t = (await model(page)).tasks[0];
    expect(t).toMatchObject({ col: 'done', doneOn: TODAY });
    await see(page, 'Completed Dec 7');
    await tap(page, 'Reopen HW3 Prototyping');
    t = (await model(page)).tasks[0];
    expect(t).toMatchObject({ col: 'progress', doneOn: null });
  });

  test('drag a card to another column', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse drag; touch is tested below');
    await open(page, 'board', SAMPLE());
    const card = page.locator('.r-card[data-task="t2"] .r-cardbody');
    const done = page.locator('.r-col[data-col="done"]');
    const a = await card.boundingBox(); const b = await done.boundingBox();
    await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down();
    await page.mouse.move(a.x + 60, a.y + 30, { steps: 4 });
    await page.mouse.move(b.x + 30, b.y + 60, { steps: 8 });
    await page.mouse.up();
    expect((await model(page)).tasks[1].col).toBe('done');
    await on(page, 'Plan Hub');   // a drag doesn't open the card
  });

  test('touch: a sideways swipe moves the card, a vertical one scrolls', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch only');
    await open(page, 'board', SAMPLE());
    const card = page.locator('.r-card[data-task="t1"] .r-cardbody');
    const prog = page.locator('.r-col[data-col="progress"]');
    const a = await card.boundingBox(); const b = await prog.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', a.x + 20, a.y + 30);
    for (let i = 1; i <= 8; i++) await touch('touchMove', a.x + 20 + ((b.x + 40 - a.x - 20) * i) / 8, a.y + 30);
    await touch('touchEnd');
    await expect.poll(async () => (await model(page)).tasks[0].col).toBe('progress');
  });

  test('empty board shows a way to add a task', async ({ page }) => {
    const d = SAMPLE(); d.tasks = [];
    await open(page, 'board', d);
    await see(page, 'No tasks yet');
    await tap(page, 'Add a task');
    await on(page, 'Edit task');
  });
});

test.describe('Planner, timetable and health', () => {
  test('hours spread over the days before the due date, up to the daily study hours', async ({ page }) => {
    await open(page, 'time', SAMPLE());
    const P = await page.evaluate(() => { const p = window.__SA.plan(); const o = {}; for (const [d, l] of Object.entries(p.days)) o[d] = l.map((x) => [x.task.title, x.hours]); return o; });
    // HW3 (3 h, due Wed) and Math Quiz (1 h, due Thu) fill Monday; Project Draft (4 h, due Fri) goes Tue–Thu
    expect(P['2026-12-07']).toEqual([['HW3 Prototyping', 3], ['Math Quiz', 1]]);
    expect(P['2026-12-08']).toEqual([['Project Draft', 4]]);
    await see(page, '4 of 4 h planned', '1:00–4:00 PM', '4:00–5:00 PM');
    await tap(page, 'Tuesday, December 8');
    await see(page, 'Tuesday, December 8', 'Project Draft');
  });

  test('too much work: over capacity, a deadline that won’t fit, and Settings fixes it', async ({ page }) => {
    const d = SAMPLE();
    d.tasks.push({ id: 't9', title: 'Big essay', course: 'c1', due: '2026-12-08', hours: 6, col: 'todo', created: 9 });
    await open(page, 'time', d);
    await see(page, 'Over capacity', 'won’t fully fit');
    const before = await page.evaluate(() => window.__SA.health(window.__SA.plan()));
    expect(before.c1).toBeLessThan(100);
    await nav(page, 'Settings');
    for (let i = 0; i < 8; i++) await tap(page, 'Study hours per day: more');
    await see(page, '12 hours');
    await expect(page.locator('[aria-label="Study hours per day: more"]')).toBeDisabled();
    const after = await page.evaluate(() => window.__SA.health(window.__SA.plan()));
    expect(after.c1).toBe(100);
  });

  test('week arrows, This week, past days', async ({ page }) => {
    const d = SAMPLE();
    await open(page, 'time', d);
    await tap(page, 'Next week');
    await see(page, 'Dec 14–20, 2026', 'Monday, December 14', 'Nothing planned');
    await tap(page, 'This week');
    await see(page, 'Monday, December 7');
    await tap(page, 'Previous week');
    await see(page, 'Nov 30–Dec 6, 2026', 'This day has passed');
    await tap(page, 'Sunday, December 6');
    await see(page, 'You finished 1 task', 'Chapter 3 Review');
  });

  test('health: overdue tasks pull it down, finishing them brings it back', async ({ page }) => {
    const d = SAMPLE();
    d.tasks.push({ id: 't9', title: 'Late lab', course: 'c2', due: '2026-12-03', hours: 1, col: 'todo', created: 9 });
    await open(page, 'home', d);
    await see(page, 'Late lab', 'Overdue · Thu Dec 3');
    const h = await page.evaluate(() => window.__SA.health(window.__SA.plan()));
    expect(h.c2).toBe(50);   // Math Quiz fits (1), Late lab is overdue (0)
    await expect(screen(page).locator('.r-course', { hasText: 'MATH 101' })).toContainText('⚠');
    await tap(page, 'MATH 101');
    await on(page, 'Course details');
    await see(page, '4 days overdue');
    await tap(page, 'Mark Late lab as done');
    await see(page, 'MATH 101 · 100%', 'Completed');
    await page.locator('.r-toast button').click();   // Undo
    await see(page, 'MATH 101 · 50%');
  });

  test('academic health screen explains the score per course', async ({ page }) => {
    await open(page, 'health', SAMPLE());
    await see(page, 'How it works', 'completed or fully scheduled by its deadline', 'By course', 'Web Foundations', '1 open · 1 done');
    await tap(page, 'Back to dashboard');
    await on(page, 'Dashboard');
  });
});

test.describe('Courses', () => {
  test('rename and recolour a course', async ({ page }) => {
    await open(page, 'course/c1', SAMPLE());
    await tap(page, 'Edit course');
    await page.fill('input[name="code"]', 'CIT 261');
    await tap(page, 'Colour 6');
    await tap(page, 'Save course');
    await on(page, 'Course details');
    await see(page, 'CIT 261');
    expect((await model(page)).courses[0]).toMatchObject({ code: 'CIT 261', color: 5 });
  });

  test('delete a course and its tasks, with Undo', async ({ page }) => {
    await open(page, 'course-edit/c3', SAMPLE());
    await tap(page, 'Delete course');
    await expect(page.locator('.r-sheet')).toContainText('Its 2 tasks will be deleted too.');
    await sheetOk(page);
    await on(page, 'Dashboard');
    await notSee(page, 'ISTE 120', 'Project Draft');
    let m = await model(page);
    expect(m.courses).toHaveLength(2); expect(m.tasks).toHaveLength(2);
    await page.locator('.r-toast button').click();
    m = await model(page);
    expect(m.courses).toHaveLength(3); expect(m.tasks).toHaveLength(4);
    await see(page, 'ISTE 120');
  });

  test('20 courses and 60 tasks with long titles stay usable', async ({ page }) => {
    const d = SAMPLE();
    for (let i = 0; i < 20; i++) d.courses.push({ id: 'x' + i, code: 'COURSE ' + (300 + i), name: 'A very long course name that goes on and on ' + i, color: i });
    for (let i = 0; i < 60; i++) d.tasks.push({ id: 'y' + i, title: 'Task number ' + i + ' with a really long title that needs to wrap nicely onto more lines', course: 'x' + (i % 20), due: `2026-12-${String(7 + (i % 20)).padStart(2, '0')}`, hours: 1 + (i % 4), col: ['todo', 'progress', 'done'][i % 3], created: 100 + i });
    for (const r of ['home', 'board', 'time', 'settings', 'health', 'course/x1']) {
      await page.goto(`./?mode=real&today=${TODAY}#/${r}`);
      if (r === 'home') { await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, d]); await page.reload(); }
      // nothing sticks out of the 402 px frame; the content scrolls
      const wide = await page.evaluate(() => {
        const root = document.querySelector('#stage .screen .r-body');
        const box = root.getBoundingClientRect();
        return [...root.querySelectorAll('*')].filter((el) => { const b = el.getBoundingClientRect(); return b.width && (b.right > box.right + 1 || b.left < box.left - 1); }).map((el) => el.className).slice(0, 3);
      });
      expect(wide, r).toEqual([]);
      const scrolls = await page.evaluate(() => { const b = document.querySelector('#stage .r-body'); return b.scrollHeight > b.clientHeight; });
      if (r !== 'course/x1') expect(scrolls, r).toBe(true);
    }
  });
});

test.describe('Dictation', () => {
  test('text parser: course, day, hours and title', async ({ page }) => {
    await open(page, 'home', SAMPLE());
    const p = (t) => page.evaluate((t) => window.__SA.parseText(t), t);
    expect(await p('Read chapter five for MATH 101 by Friday, about an hour and a half.')).toEqual({ course: 'c2', due: '2026-12-11', hours: 1.5, title: 'Read chapter 5' });
    expect(await p('I need to finish the prototype for 260 tomorrow, two hours')).toMatchObject({ course: 'c1', due: '2026-12-08', hours: 2, title: 'Finish the prototype' });
    expect(await p('Essay due December 15 for ISTE')).toMatchObject({ course: 'c3', due: '2026-12-15', title: 'Essay' });
    expect(await p('Lab report due next Monday 90 minutes')).toMatchObject({ due: '2026-12-14', hours: 1.5, title: 'Lab report' });
    expect(await p('Study in 3 days')).toMatchObject({ due: '2026-12-10' });
    expect(await p('Project due Jan 5')).toMatchObject({ due: '2027-01-05' });
    expect(await p('Something')).toEqual({ title: 'Something' });
  });

  test('speech fills a task to review, then save', async ({ page }) => {
    await page.addInitScript(() => {
      class FakeRec {
        start() { setTimeout(() => { this.onaudiostart && this.onaudiostart(); this.onresult && this.onresult({ results: [[{ transcript: 'Read chapter 7 for CIT 260 by Thursday, two hours' }]] }); }, 50); }
        stop() { setTimeout(() => this.onend && this.onend(), 10); }
        abort() {}
      }
      window.SpeechRecognition = FakeRec;
    });
    await open(page, 'add', SAMPLE());
    await tap(page, 'Dictate task');
    await on(page, 'Listening');
    await see(page, 'Read chapter 7 for CIT 260 by Thursday, two hours');
    await tap(page, 'Stop recording');
    await on(page, 'Edit task');
    await see(page, 'Ready for review');
    await expect(page.locator('input[name="title"]')).toHaveValue('Read chapter 7');
    await expect(page.locator('input[name="due"]')).toHaveValue('2026-12-10');
    await see(page, '2 hours');
    await tap(page, 'Save task');
    await on(page, 'Plan Hub');
    expect((await model(page)).tasks.pop()).toMatchObject({ title: 'Read chapter 7', course: 'c1', due: '2026-12-10', hours: 2 });
  });

  test('no Speech API or a blocked mic: type it instead', async ({ page }) => {
    await page.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
    await open(page, 'listen', SAMPLE());
    await see(page, 'Voice input isn’t available');
    await tap(page, 'Continue');
    await see(page, 'Type the task first.');
    await page.fill('textarea[name="typed"]', 'Quiz prep for math today');
    await tap(page, 'Continue');
    await on(page, 'Edit task');
    await expect(page.locator('input[name="title"]')).toHaveValue('Quiz prep');
    await expect(page.locator('input[name="due"]')).toHaveValue(TODAY);
  });

  test('blocked microphone explains why', async ({ page }) => {
    await page.addInitScript(() => {
      window.SpeechRecognition = class { start() { setTimeout(() => this.onerror && this.onerror({ error: 'not-allowed' }), 20); } stop() {} abort() {} };
    });
    await open(page, 'listen', SAMPLE());
    await see(page, 'The microphone is blocked');
    await expect(page.locator('textarea[name="typed"]')).toBeVisible();
  });
});

test.describe('Settings and data', () => {
  test('saved on this device: reload keeps everything, dark mode included', async ({ page }) => {
    await open(page, 'settings', SAMPLE());
    await tap(page, 'Dark mode');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await nav(page, 'Plan'); await tap(page, 'Move Math Quiz to In progress');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await on(page, 'Plan Hub');
    expect((await model(page)).tasks[1].col).toBe('progress');
  });

  test('reminders: in-app banner, cycling the setting, off hides it', async ({ page }) => {
    const d = SAMPLE(); d.tasks.push({ id: 't9', title: 'Due today thing', course: 'c1', due: TODAY, hours: 1, col: 'todo', created: 9 });
    await open(page, 'home', d);
    await see(page, 'Reminder', 'Due today thing · today');
    await nav(page, 'Settings');
    await tap(page, 'Reminders'); await see(page, '2 days before');
    await tap(page, 'Reminders'); await see(page, 'Off');
    await nav(page, 'Home');
    await notSee(page, 'Reminder');
    await nav(page, 'Settings');
    await tap(page, 'Reminders'); await see(page, 'On the due date');
  });

  test('export a backup, erase, import it back', async ({ page }) => {
    await open(page, 'settings', SAMPLE());
    const [dl] = await Promise.all([page.waitForEvent('download'), tap(page, 'Export backup')]);
    expect(dl.suggestedFilename()).toBe(`study-agent-backup-${TODAY}.json`);
    const file = await dl.path();
    await tap(page, 'Erase all data'); await sheetOk(page);
    await on(page, 'Dashboard');
    await see(page, 'No courses yet');
    await nav(page, 'Settings');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap(page, 'Import backup')]);
    await chooser.setFiles(file);
    await expect(page.locator('.r-sheet')).toContainText('3 courses and 4 tasks');
    await sheetOk(page);
    await on(page, 'Dashboard');
    await see(page, 'HW3 Prototyping');
    await expect(page.locator('.r-toast')).toContainText('Backup restored');
  });

  test('import refuses a file that isn’t a backup', async ({ page }) => {
    await open(page, 'settings', SAMPLE());
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tap(page, 'Import backup')]);
    await chooser.setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(page.locator('.r-toast')).toContainText('isn’t a Study Agent backup');
    expect((await model(page)).tasks).toHaveLength(4);
  });

  test('broken saved data starts empty instead of crashing', async ({ page }) => {
    await page.goto(`./?mode=real&today=${TODAY}#/home`);
    await page.evaluate((k) => localStorage.setItem(k, '{not json'), KEY);
    await page.reload();
    await on(page, 'Dashboard');
    await see(page, 'No courses yet');
  });
});

test.describe('Demo and My plan side by side', () => {
  test('demo-only features open the sample week; Back to my plan returns with data intact', async ({ page }) => {
    await open(page, 'settings', SAMPLE());
    await tap(page, 'Gmail');
    await expect(page.locator('.r-sheet')).toContainText('Gmail is demo-only');
    await sheetOk(page);
    await expect.poll(() => page.evaluate(() => window.SA_MODE)).toBe('demo');
    await expect.poll(() => page.evaluate(() => window.__SA.screen)).toBe('Link Gmail');
    await page.evaluate(() => { location.hash = '#/settings'; });
    await expect.poll(() => page.evaluate(() => window.__SA.screen)).toBe('Settings');
    await page.locator('#stage [data-tap="p2:mode"]').click();
    await expect.poll(() => page.evaluate(() => window.SA_MODE)).toBe('real');
    await on(page, 'Dashboard');
    await see(page, 'HW3 Prototyping');
  });

  test('old links to demo screens still open the demo', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.clear());
    await page.goto('./#/plan-hub');
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.SA_MODE)).toBe('demo');
    await expect.poll(() => page.evaluate(() => window.__SA.screen)).toBe('Plan Hub');
    await see(page, 'Monday, October 26');
  });

  test('panel flow buttons open the demo with fresh sample data', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the panel is hidden on phones');
    await open(page, 'home', SAMPLE());
    await page.evaluate(() => localStorage.setItem('study-agent/phase2/v1', JSON.stringify({ v: 1, state: {}, m: { cols: { reading: 'done' } }, screen: 'Plan Hub', flow: 1 })));
    await page.getByRole('button', { name: /Replan the week/ }).click();
    await expect.poll(() => page.evaluate(() => window.SA_MODE)).toBe('demo');
    await expect.poll(() => page.evaluate(() => window.__SA.screen)).toBe('Course details');
    expect(await page.evaluate(() => window.SA_P2.model.cols)).toEqual({});
    await page.getByRole('button', { name: 'Back to my plan' }).click();
    await expect.poll(() => page.evaluate(() => window.SA_MODE)).toBe('real');
    await see(page, 'HW3 Prototyping');
  });

  test('opens offline after the first visit (service worker)', async ({ page, context }) => {
    await page.goto(`./?mode=real&sw=1&today=${TODAY}#/home`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // now controlled by the worker
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await on(page, 'Dashboard');
    await see(page, 'Monday, December 7');
    await context.setOffline(false);
  });

  test('reminders show a system notification when allowed', async ({ page }) => {
    await page.addInitScript(() => {
      window.__shown = [];
      window.Notification = class { constructor(t, o) { window.__shown.push(o.body); } static get permission() { return 'granted'; } static requestPermission() { return Promise.resolve('granted'); } };
      if (navigator.serviceWorker) navigator.serviceWorker.getRegistration = () => Promise.resolve(undefined);
    });
    const d = SAMPLE(); d.tasks.push({ id: 't9', title: 'Essay', course: 'c1', due: '2026-12-08', hours: 1, col: 'todo', created: 9 });
    await open(page, 'home', d);
    await expect.poll(() => page.evaluate(() => window.__shown)).toEqual(['Essay is due tomorrow']);
    await page.reload();   // once per task per day
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => window.__shown)).toEqual([]);
  });

  test('browser Back and Forward move between screens', async ({ page }) => {
    await open(page, 'home', SAMPLE());
    await nav(page, 'Plan'); await tap(page, 'Math Quiz, MATH 101');
    await on(page, 'Task details');
    await page.goBack(); await on(page, 'Plan Hub');
    await page.goBack(); await on(page, 'Dashboard');
    await page.goForward(); await on(page, 'Plan Hub');
  });
});

/* ---------- audits: nothing dead, nothing broken ---------- */
const ROUTES = ['home', 'health', 'course/c1', 'course/c3', 'course-edit/c1', 'course-edit/new', 'board', 'time', 'task/t1', 'task/t3', 'task/t4', 'task-edit/t1', 'task-edit/new', 'add', 'listen', 'settings'];

// What a tap can change: the screen, the URL, the saved data, or what's on screen. Icons get fresh SVG ids on
// every render and the status-bar clock ticks, so those are taken out before comparing.
const snap = (page) => page.evaluate(() => {
  const st = document.getElementById('stage').cloneNode(true);
  st.querySelectorAll('.r-clock').forEach((n) => { n.textContent = ''; });
  return { s: window.__SA && window.__SA.screen, h: location.href, m: JSON.stringify(window.__SA && window.__SA.model),
    d: st.innerHTML.replace(/\br\d+_/g, '') };
});

test('the crawler notices a control that does nothing', async ({ page }) => {
  await open(page, 'home', SAMPLE());
  const before = await snap(page);
  await page.evaluate(() => { const b = document.createElement('button'); b.dataset.tap = 'r:act:nothing'; b.textContent = 'x'; document.querySelector('#stage .r-body').appendChild(b); });
  const mid = await snap(page);
  await page.locator('[data-tap="r:act:nothing"]').click();
  await page.waitForTimeout(80);
  expect(await snap(page)).toEqual(mid);
  // and a real re-render with no change also compares equal
  await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
  await page.waitForTimeout(50);
  const again = await snap(page);
  expect(again.d).toEqual(before.d);
});

test('every control on every screen does something (dead-tap crawler)', async ({ page }) => {
  test.setTimeout(240000);
  await page.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });
  const dead = [];
  let checked = 0;
  for (const r of ROUTES) {
    await open(page, r, SAMPLE());
    const n = await page.locator('#stage .screen [data-tap]').count();
    for (let i = 0; i < n; i++) {
      await open(page, r, SAMPLE());
      if (r === 'task-edit/new') await page.fill('input[name="title"]', 'Crawler task');   // so Save has something to save
      const el = page.locator('#stage .screen [data-tap]').nth(i);
      if (!(await el.isVisible()) || (await el.isDisabled())) continue;
      const label = ((await el.innerText()) || (await el.getAttribute('aria-label')) || '').trim().slice(0, 40);
      const before = await snap(page);
      let chooser = false;
      page.once('filechooser', () => { chooser = true; });
      const dl = page.waitForEvent('download', { timeout: 800 }).then(() => true).catch(() => false);
      await el.click();
      await page.waitForTimeout(80);
      const after = await snap(page);
      const downloaded = label.startsWith('Export') ? await dl : false;
      const changed = chooser || downloaded || before.s !== after.s || before.h !== after.h || before.m !== after.m || before.d !== after.d;
      checked++;
      if (!changed) dead.push(`${r} → "${label}"`);
    }
  }
  expect(checked).toBeGreaterThan(120);
  expect(dead).toEqual([]);
});

test('no screen shows undefined, NaN, null or [object Object]', async ({ page }) => {
  const d = SAMPLE();
  d.tasks.push({ id: 't8', title: 'No date no course', course: null, due: null, hours: 0.5, col: 'todo', created: 8 });
  const bad = [];
  for (const r of [...ROUTES, 'task/t8', 'task-edit/t8', 'course/nope', 'task/nope']) {
    await open(page, r, d);
    const text = await screen(page).innerText();
    if (/\b(undefined|NaN|null)\b|\[object Object\]/.test(text)) bad.push(`${r}: ${text.match(/.{0,30}\b(undefined|NaN|null)\b.{0,30}|\[object Object\]/)[0]}`);
    // every control has an accessible name
    const unnamed = await page.evaluate(() => [...document.querySelectorAll('#stage [data-tap]')].filter((e) => !(e.innerText || '').trim() && !e.getAttribute('aria-label')).length);
    if (unnamed) bad.push(`${r}: ${unnamed} controls without a name`);
  }
  expect(bad).toEqual([]);
});

test('no JavaScript errors while using the app', async ({ page }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g/.test(m.text())) errs.push(m.text()); });
  for (const r of ROUTES) await open(page, r, SAMPLE());
  await open(page, 'home');
  for (const r of ROUTES) await open(page, r);
  expect(errs).toEqual([]);
});
