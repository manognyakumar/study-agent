// Phase 2 (PHASE2_PLAN.md): real inputs. One describe block per plan item.
const { test, expect } = require('@playwright/test');
const { tap, on, see, notSee, start, nav, screen } = require('./helpers');

const card = (page, title) => screen(page).locator('.p2-card').filter({ hasText: title });
const column = (page, col) => screen(page).locator(`.p2-col[data-col="${col}"]`);
const field = (page, role, name) => screen(page).getByRole(role, { name, exact: true });
const button = (page, name) => screen(page).getByRole('button', { name, exact: true });

/** Fill the "Enter manually" form and save it. */
async function addTask(page, { title, course, date, more = 0 }) {
  await start(page, 'add-manual-task');
  await tap(page, 'Enter manually'); await on(page, 'Edit task');
  await field(page, 'textbox', 'Title').fill(title);
  await tap(page, 'Course'); await field(page, 'combobox', 'Course').selectOption(course);
  await tap(page, 'Due date'); await field(page, 'combobox', 'Due date').selectOption(date);
  await tap(page, 'Estimated hours');
  for (let i = 0; i < more; i++) await button(page, 'Half an hour more').click();
  await tap(page, 'Done', { exact: true }); await on(page, 'Review task');
  await tap(page, 'Save task'); await on(page, 'Plan Hub');
}

/** Drag a Kanban card onto a column with the mouse (pointer events). */
async function drag(page, title, col) {
  const from = await card(page, title).locator('.k683kns').boundingBox();
  const to = await column(page, col).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 8 });
  await page.mouse.up();
}

test.describe('1 · Enter manually is a real form', () => {
  test('typed values reach Review task, the board, dashboard, course details and timetable', async ({ page }) => {
    await start(page, 'add-manual-task');
    await tap(page, 'Enter manually'); await on(page, 'Edit task');
    await expect(field(page, 'textbox', 'Title')).toBeFocused();
    await field(page, 'textbox', 'Title').fill('Essay outline');
    await see(page, 'Essay outline');                                   // the row updates while typing
    await tap(page, 'Course'); await field(page, 'combobox', 'Course').selectOption('ISTE 120');
    await tap(page, 'Due date');
    await expect(field(page, 'combobox', 'Due date').locator('option')).toHaveText([
      'Monday, October 26', 'Tuesday, October 27', 'Wednesday, October 28', 'Thursday, October 29',
      'Friday, October 30', 'Saturday, October 31', 'Sunday, November 1']);   // the sample week only
    await field(page, 'combobox', 'Due date').selectOption('Tuesday, October 27');
    await tap(page, 'Estimated hours'); await see(page, '1 hour');
    await button(page, 'Half an hour more').click(); await see(page, '1.5 hours');
    await button(page, 'Half an hour more').click(); await see(page, '2 hours');
    await tap(page, 'Done', { exact: true }); await on(page, 'Review task');
    await see(page, 'Essay outline', 'ISTE 120', 'Tuesday, October 27', '2 hours');
    await tap(page, 'Save task'); await on(page, 'Plan Hub');
    await expect(column(page, 'todo').locator('.p2-card').filter({ hasText: 'Essay outline' })).toContainText('Tue Oct 27 · 2 h');
    await nav(page, 'Home'); await see(page, 'Essay outline', 'Tue Oct 27');
    await tap(page, 'ISTE 120'); await on(page, 'Course details'); await see(page, 'Essay outline', 'Due Tue Oct 27 · 2 h', 'Tomorrow');
    // due Tuesday, so it is studied on Monday (the earliest day with room before the due date)
    await nav(page, 'Plan'); await tap(page, 'Timetable', { exact: true }); await tap(page, 'Mon');
    await see(page, 'Monday, October 26', '2 of 4 h planned', 'Essay outline', '1:00–3:00 PM · 2 h');
  });

  test('a title is required; hours stay between 0.5 and 12', async ({ page }) => {
    await start(page, 'add-manual-task');
    await tap(page, 'Enter manually');
    await tap(page, 'Done', { exact: true }); await on(page, 'Edit task'); await see(page, 'Add a title before saving.');
    await tap(page, 'Back to review'); await tap(page, 'Save task'); await on(page, 'Edit task'); await see(page, 'Add a title before saving.');
    await field(page, 'textbox', 'Title').fill('Quiz prep'); await notSee(page, 'Add a title before saving.');
    await tap(page, 'Estimated hours');
    await button(page, 'Half an hour less').click(); await see(page, '0.5 hours');
    await expect(button(page, 'Half an hour less')).toBeDisabled();
    await tap(page, 'Title'); await field(page, 'textbox', 'Title').fill(''); await field(page, 'textbox', 'Title').pressSequentially('Quiz prep r');
    await on(page, 'Edit task'); await expect(field(page, 'textbox', 'Title')).toHaveValue('Quiz prep r');   // R restarts only outside form fields
  });

  test('tapping a row on Review task opens that editor', async ({ page }) => {
    await start(page, 'review-task');
    await tap(page, 'Course'); await on(page, 'Edit task');
    await expect(field(page, 'combobox', 'Course')).toBeFocused();
    await tap(page, 'Title'); await expect(field(page, 'textbox', 'Title')).toBeFocused();
    expect(await field(page, 'textbox', 'Title').evaluate((el) => el.selectionStart)).toBe('Read Ch. 5'.length);   // caret after the text
  });
});

test.describe('2 · Inline editors on the edit screens', () => {
  test('Edit detected task: type a title and pick a date', async ({ page }) => {
    await start(page, 'add-deadlines');
    await screen(page).locator('[aria-label="Edit"]').first().click(); await on(page, 'Edit detected task');
    await tap(page, 'Title'); await field(page, 'textbox', 'Title').fill('Quiz 3 prep');
    await tap(page, 'Due date'); await field(page, 'combobox', 'Due date').selectOption('Fri Oct 30');
    await tap(page, 'Back to Add'); await on(page, 'Add deadlines');
    await see(page, 'Quiz 3 prep', 'MATH 101 · Fri Oct 30');
    await tap(page, 'Edit details'); await tap(page, 'Use title: Math Quiz review');   // the Figma quick picks still work
    await see(page, 'Math Quiz review');
  });

  test('Edit milestone: type any title, Enter saves', async ({ page }) => {
    await start(page, 'review-milestones');
    await tap(page, 'Edit milestone', { exact: true }); await on(page, 'Edit milestone');
    await tap(page, 'Lab 3 report');
    await field(page, 'textbox', 'Milestone title').fill('Lab 3: firewall rules');
    await page.keyboard.press('Enter'); await on(page, 'Review milestones');
    await see(page, 'Lab 3: firewall rules');
  });
});

test.describe('3 · Kanban drag and drop', () => {
  test('drag cards between columns; Move still works; a drag does not open the card', async ({ page }) => {
    await start(page, 'plan-hub');
    await drag(page, 'Project Draft', 'progress');
    await on(page, 'Plan Hub');                                                       // no click-through to Project Draft
    await expect(column(page, 'progress')).toContainText('Project Draft');
    await expect(card(page, 'Project Draft')).toContainText('Mark done');
    await drag(page, 'Project Draft', 'done');
    await expect(column(page, 'done')).toContainText('Completed Oct 28');
    await nav(page, 'Home'); await see(page, '74%', '70%');                          // Figma's own numbers
    await nav(page, 'Plan'); await drag(page, 'Project Draft', 'todo');
    await expect(column(page, 'todo').locator('.p2-card').first()).toContainText('Move');
    await nav(page, 'Home'); await see(page, '66%', '40%');
    await nav(page, 'Plan'); await tap(page, 'Project Draft'); await on(page, 'Project Draft'); await see(page, 'Move to In progress');
  });

  test('touch: a sideways swipe moves the card', async ({ page }) => {
    await start(page, 'plan-hub');
    await page.evaluate(() => {
      const root = [...document.querySelectorAll('#stage .screen')].pop();
      const el = root.querySelector('.p2-card[data-task="reading"] .k683kns');
      const r = el.getBoundingClientRect();
      const t = root.querySelector('.p2-col[data-col="progress"]').getBoundingClientRect();
      const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
      const x0 = r.x + r.width / 2, y0 = r.y + 20;
      ev('pointerdown', x0, y0);
      for (let i = 1; i <= 6; i++) ev('pointermove', x0 + ((t.x + t.width / 2 - x0) * i) / 6, y0 + 4);
      ev('pointerup', t.x + t.width / 2, y0 + 4);
    });
    await expect(column(page, 'progress')).toContainText('Reading notes');
  });

  test('real touch input (Chrome DevTools touch events): swipe right moves the card', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'needs a touch-enabled phone viewport');
    await start(page, 'plan-hub');
    const from = await card(page, 'Reading notes').locator('.k683kns').boundingBox();
    const to = await column(page, 'progress').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const x0 = from.x + from.width / 2, y0 = from.y + 20, x1 = to.x + to.width / 2;
    await touch('touchStart', x0, y0);
    for (let i = 1; i <= 8; i++) await touch('touchMove', x0 + ((x1 - x0) * i) / 8, y0 + 2);
    await touch('touchEnd');
    await expect(column(page, 'progress')).toContainText('Reading notes');
  });

  test('keyboard: the Move button is reachable and moves the card', async ({ page }) => {
    await start(page, 'plan-hub');
    await button(page, 'Move Reading notes to In progress').focus();
    await page.keyboard.press('Enter');
    await expect(column(page, 'progress')).toContainText('Reading notes');
  });
});

test.describe('4 · Any card can be marked done and reopened', () => {
  test('Reading notes: done raises MATH 101 and overall health; reopen restores', async ({ page }) => {
    await start(page, 'plan-hub');
    await tap(page, 'Move', { exact: true });                                         // Project Draft first in To do
    await button(page, 'Move Reading notes to In progress').click();
    await button(page, 'Mark Reading notes as done').click();
    await expect(column(page, 'done')).toContainText('Reading notes');
    await expect(card(page, 'Reading notes')).toContainText('Completed Oct 26');
    // MATH 101: 90% + (100 − 90) × 1 h done / 2 h (Reading notes + Math Quiz) = 95%; overall (60 + 95 + 40 + 75) / 4 = 67.5 → 68%
    await nav(page, 'Home'); await see(page, '68%', '95%');
    await nav(page, 'Plan'); await button(page, 'Reopen Reading notes').click();
    await expect(column(page, 'progress')).toContainText('Reading notes');
    await nav(page, 'Home'); await see(page, '66%', '90%');
  });

  test('captured task: done from course details, bars and ⚠ follow, All caught up', async ({ page }) => {
    await addTask(page, { title: 'Essay outline', course: 'ISTE 120', date: 'Tuesday, October 27', more: 2 });
    await nav(page, 'Home'); await tap(page, 'ISTE 120'); await on(page, 'Course details');
    await button(page, 'Mark Essay outline as done').click();
    await see(page, 'Completed Oct 26 · 2 h');
    // ISTE 120: 40% + 60 × 2 h / 6 h (Essay + Project Draft + Midterm Review) = 60%; overall (60 + 90 + 60 + 75) / 4 = 71.25 → 71%
    await see(page, 'ISTE 120 · 60%');
    await nav(page, 'Home'); await see(page, '71%'); await notSee(page, 'Essay outline');
    const bar = screen(page).locator('[data-w]');
    await expect(bar).toHaveCSS('width', '72px'); await expect(bar).toHaveCSS('background-color', 'rgb(217, 154, 30)');
    // Project Draft done too: nothing left this week
    await nav(page, 'Plan'); await tap(page, 'Move', { exact: true });
    await button(page, 'Mark Project Draft as done').click();
    await nav(page, 'Home'); await see(page, 'All caught up');
    await expect(screen(page).locator('[data-v="200:111"]')).toBeHidden();
    await tap(page, 'ISTE 120'); await button(page, 'Reopen Essay outline').click();
    await see(page, 'Due Tue Oct 27 · 2 h');
  });

  test('confirmed deadlines become cards; done hides them from Due this week; Undo removes them', async ({ page }) => {
    await start(page, 'add-deadlines');
    await tap(page, 'Confirm selected (2)'); await nav(page, 'Plan');
    await expect(column(page, 'todo')).toContainText('Math Quiz');
    await expect(column(page, 'todo')).toContainText('HW3 Prototyping');
    await drag(page, 'HW3 Prototyping', 'done');
    await nav(page, 'Home'); await notSee(page, 'HW3 Prototyping'); await see(page, 'Math Quiz');
    await nav(page, 'Add'); await tap(page, 'Undo'); await nav(page, 'Plan');
    await expect(screen(page).locator('.p2-card').filter({ hasText: 'HW3' })).toHaveCount(0);
  });
});

test.describe('5 · Dictation', () => {
  test('speech fills the transcript and the task fields', async ({ page }) => {
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() { setTimeout(() => { this.onaudiostart && this.onaudiostart(); this.onresult({ results: [[{ transcript: 'Read chapter seven for ISTE 120 by Thursday, about two hours' }]] }); }, 50); }
        stop() { setTimeout(() => this.onend && this.onend(), 0); }
        abort() {}
      };
    });
    await start(page, 'add-manual-task');
    await tap(page, 'Dictate task'); await on(page, 'Listening');
    await see(page, '“Read chapter seven for ISTE 120 by Thursday, about two hours”');
    await tap(page, 'Stop recording'); await on(page, 'Review task');
    await see(page, 'Read chapter 7', 'ISTE 120', 'Thursday, October 29', '2 hours');
  });

  test('fields that were not said get the form defaults, not the sample answers', async ({ page }) => {
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() { setTimeout(() => this.onresult({ results: [[{ transcript: 'Read chapter seven' }]] }), 50); }
        stop() {} abort() {}
      };
    });
    await start(page, 'add-manual-task');
    await tap(page, 'Dictate task'); await see(page, '“Read chapter seven”');
    await tap(page, 'Stop recording');
    await see(page, 'Read chapter 7', 'CIT 260', 'Tuesday, October 27', '1 hour'); await notSee(page, 'MATH 101', '1.5 hours');
  });

  test('blocked microphone falls back to the sample transcript', async ({ page }) => {
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() { setTimeout(() => { this.onerror({ error: 'not-allowed' }); this.onend && this.onend(); }, 30); }
        stop() {} abort() {}
      };
    });
    await start(page, 'add-manual-task');
    await tap(page, 'Dictate task');
    await see(page, 'Microphone blocked, so this is the sample transcript.', 'Recording 0:08', '“Read chapter five for MATH 101');
    await tap(page, 'Stop recording'); await see(page, 'Read Ch. 5', 'MATH 101', 'Friday, October 30', '1.5 hours');
  });

  test('no Speech API at all: Figma behaviour', async ({ page }) => {
    await page.addInitScript(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
    await start(page, 'add-manual-task');
    await tap(page, 'Dictate task'); await see(page, 'Recording 0:08', '“Read chapter five for MATH 101 by Friday, about an hour and a half.”');
    await notSee(page, 'sample transcript');
  });

  test('transcript parser', async ({ page }) => {
    await page.goto('./');
    const p = (t) => page.evaluate((t) => window.SA_P2.parseSpeech(t), t);
    expect(await p('Read chapter five for MATH 101 by Friday, about an hour and a half.')).toEqual(
      { captureTitle: 'Read chapter 5', captureCourse: 'MATH 101', captureDate: 'Friday, October 30', captureHours: '1.5 hours' });
    expect(await p('I need to finish homework three for CIT tomorrow, two and a half hours')).toEqual(
      { captureTitle: 'Finish homework 3', captureCourse: 'CIT 260', captureDate: 'Tuesday, October 27', captureHours: '2.5 hours' });
    expect(await p('review lab notes for security today half an hour')).toEqual(
      { captureTitle: 'Review lab notes', captureCourse: 'CSEC 140', captureDate: 'Monday, October 26', captureHours: '0.5 hours' });
  });
});

test.describe('6 · Progress is saved in localStorage', () => {
  test('reload keeps board, health, dark mode and screen; Reset sample data clears it', async ({ page }) => {
    await addTask(page, { title: 'Essay outline', course: 'ISTE 120', date: 'Tuesday, October 27' });
    await tap(page, 'Move', { exact: true });
    await nav(page, 'Settings'); await tap(page, 'Dark mode');
    await page.goto('./');                                     // reload without a screen in the URL
    await on(page, 'Settings'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); await see(page, 'On');
    await nav(page, 'Plan');
    await expect(column(page, 'progress')).toContainText('Project Draft');
    await expect(column(page, 'todo')).toContainText('Essay outline');
    await nav(page, 'Settings'); await tap(page, 'Reset sample data');
    await on(page, 'Settings'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload(); await nav(page, 'Plan');
    await expect(column(page, 'todo')).toContainText('Project Draft');
    await expect(screen(page).locator('.p2-card').filter({ hasText: 'Essay outline' })).toHaveCount(0);
  });

  test('panel: Reset sample data and the flow buttons clear saved progress', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Panel is hidden on phones');
    await start(page, 'plan-hub');
    await tap(page, 'Move', { exact: true });
    await page.locator('#reset-data').click();
    await on(page, 'Plan Hub'); await expect(card(page, 'Project Draft')).toContainText('Move');
    await tap(page, 'Move', { exact: true });
    await page.getByRole('button', { name: /Replan the week/ }).click(); await page.reload();
    await on(page, 'Course details'); await see(page, 'In 4 days');               // draft back in To do after the flow reset
  });

  test('a deep link opens that screen with the saved data', async ({ page }) => {
    await start(page, 'plan-hub');
    await tap(page, 'Move', { exact: true });
    await page.goto('./#/course-details'); await on(page, 'Course details');
    await nav(page, 'Plan'); await expect(column(page, 'progress')).toContainText('Project Draft');
  });
});

test.describe('7 · Timetable from Kanban estimates and due dates', () => {
  test('every day can be picked; Figma states hold', async ({ page }) => {
    await start(page, 'timetable');
    await see(page, 'Wednesday, October 28', '3 of 4 h planned');
    await tap(page, 'Fri'); await see(page, 'Friday, October 30', '0 of 4 h planned'); await notSee(page, 'Project Draft');
    await screen(page).getByRole('button', { name: 'Sunday, November 1' }).focus(); await page.keyboard.press('Enter');
    await see(page, 'Sunday, November 1');
    await tap(page, 'Wed'); await see(page, 'Project Draft', '1:00–3:00 PM · 2 h', 'Reading notes', '3:00–4:00 PM · 1 h');
  });

  test('Project Draft done after moving the reading: Wednesday is free', async ({ page }) => {
    await start(page, 'plan-hub');
    await tap(page, 'Reading notes'); await tap(page, 'Move to Thursday'); await on(page, 'Plan Hub');
    await tap(page, 'Move', { exact: true }); await tap(page, 'Project Draft'); await tap(page, 'Mark as done');
    await tap(page, 'Timetable', { exact: true });
    await see(page, '0 of 4 h planned', 'Project Draft is done. Wednesday is free.');
    await notSee(page, 'Reading notes', 'Project Draft block');
  });

  test('a long new task makes its day over capacity', async ({ page }) => {
    // due Monday: Monday is the only day left, so 5 h lands there
    await addTask(page, { title: 'Cram session', course: 'CIT 260', date: 'Monday, October 26', more: 8 });
    await tap(page, 'Timetable', { exact: true }); await tap(page, 'Mon');
    await see(page, '5 of 4 h planned', 'Over capacity. Move a study block in Kanban.', '1:00–6:00 PM · 5 h');
    // moving it to Done frees the day
    await nav(page, 'Plan'); await drag(page, 'Cram session', 'done');
    await tap(page, 'Timetable', { exact: true }); await tap(page, 'Mon');
    await see(page, '0 of 4 h planned', 'Cram session is done. Monday is free.');
  });
});
