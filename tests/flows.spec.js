// Scenarios ported from the in-Figma simulator (SESSION_2026-11-24_Figma_Readiness.md §5).
// Phase 2 replaced some Figma presets with real inputs; those steps are marked "Phase 2" and
// the full Phase 2 coverage lives in phase2.spec.js.
const { test, expect } = require('@playwright/test');
const { tap, on, see, notSee, start, nav, screen } = require('./helpers');
/** The Kanban card for a task (Phase 2 draws the board from the task model). */
const card = (page, title) => screen(page).locator('.p2-card').filter({ hasText: title });

test('Flow 1 · confirm deadlines, edit one, confirm, undo', async ({ page }) => {
  await start(page, 'dashboard');
  await see(page, '66%', 'Project Draft', '60%', '90%', '40%', '75%');
  await nav(page, 'Add'); await on(page, 'Add deadlines');
  await see(page, 'Confirm selected (2)', 'Math Quiz', 'HW3 Prototyping');
  await page.locator('#stage .screen').last().locator('[aria-label="Edit"]').first().click();   // pencil on Math Quiz
  await on(page, 'Edit detected task');
  await tap(page, 'Use title: Math Quiz review'); await on(page, 'Add deadlines');
  await see(page, 'Math Quiz review');
  await tap(page, 'Confirm selected (2)');
  await see(page, 'Deadlines added', 'Undo'); await notSee(page, 'Detected for you');
  await nav(page, 'Home'); await on(page, 'Dashboard');
  // overall = average of the courses: (50 + 82 + 40 + 75) / 4 = 61.75 → 62% (Figma showed 64%)
  await see(page, '62%', 'Math Quiz review', 'HW3 Prototyping', '50%', '82%');
  await nav(page, 'Add'); await tap(page, 'Undo');
  await see(page, 'Confirm selected (2)'); await nav(page, 'Home');
  await see(page, '66%', '60%', '90%'); await notSee(page, 'HW3 Prototyping');
});

test('Flow 1 · checkbox counts 0–3 and Confirm with 0 does nothing', async ({ page }) => {
  await start(page, 'add-deadlines');
  await tap(page, 'Project Draft'); await see(page, 'Confirm selected (3)');
  await tap(page, 'Math Quiz'); await tap(page, 'HW3 Prototyping'); await tap(page, 'Project Draft');
  await see(page, 'Confirm selected (0)', '☐');
  await tap(page, 'Confirm selected (0)');
  await see(page, 'Detected for you'); await notSee(page, 'Deadlines added');
  await tap(page, 'HW3 Prototyping'); await see(page, 'Confirm selected (1)');
  await tap(page, 'Confirm selected (1)'); await nav(page, 'Home');
  await see(page, '64%', 'HW3 Prototyping', '50%', '90%'); await notSee(page, 'Math Quiz');
  await nav(page, 'Add'); await notSee(page, 'Edit details');   // actions hide after Confirm, as in Figma
  await tap(page, 'Undo'); await tap(page, 'Edit details'); await on(page, 'Edit detected task');
  await tap(page, 'Use date: Fri Oct 30'); await see(page, 'MATH 101 · Fri Oct 30');
});

test('Flow 2 · dictate a task, edit it, save to Plan Hub', async ({ page }) => {
  await page.addInitScript(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
  await start(page, 'add-manual-task');
  // No Speech API: Figma's sample transcript (Phase 2 dictation is in phase2.spec.js)
  await tap(page, 'Dictate task'); await on(page, 'Listening'); await see(page, 'Recording 0:08');
  await tap(page, 'Stop recording'); await on(page, 'Review task');
  await see(page, 'Read Ch. 5', 'MATH 101', 'Friday, October 30', '1.5 hours');
  // Phase 2: rows open inline editors instead of cycling preset values
  await tap(page, 'Estimated hours'); await on(page, 'Edit task');
  await page.getByRole('button', { name: 'Half an hour more' }).click(); await see(page, '2 hours');
  await page.getByRole('button', { name: 'Half an hour less' }).click(); await page.getByRole('button', { name: 'Half an hour less' }).click(); await see(page, '1 hour');
  await tap(page, 'Title'); await page.getByRole('textbox', { name: 'Title' }).fill('Read chapter 5');
  await tap(page, 'Course'); await page.getByRole('combobox', { name: 'Course' }).selectOption('ISTE 120');
  await tap(page, 'Due date'); await page.getByRole('combobox', { name: 'Due date' }).selectOption('Thursday, October 29');
  await tap(page, 'Done', { exact: true }); await on(page, 'Review task');
  await see(page, 'Read chapter 5', 'ISTE 120', 'Thursday, October 29', '1 hour');
  await tap(page, 'Save task'); await on(page, 'Plan Hub');
  await expect(card(page, 'Read chapter 5')).toContainText('Thu Oct 29 · 1 h');
});

test('Flow 2 · enter manually opens an empty form; upload document starts at 1 hour', async ({ page }) => {
  await start(page, 'add-manual-task');
  await tap(page, 'Enter manually'); await on(page, 'Edit task');                       // Phase 2: a real form
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('');
  await tap(page, 'Back to review'); await on(page, 'Review task'); await tap(page, 'Cancel'); await on(page, 'Add manual task');
  await tap(page, 'Upload document'); await on(page, 'Document picker');
  await tap(page, 'Math101_Reading.pdf'); await on(page, 'Review task'); await see(page, '1 hour');
});

test('Flow 3 · replan the week: 4 h estimate, move reading to Thursday', async ({ page }) => {
  await start(page, 'course-details');
  await see(page, 'ISTE 120 · 40%', 'In 4 days', 'In 11 days', 'Chapter 3 Review');
  await tap(page, 'Project Draft'); await on(page, 'Project Draft');
  await tap(page, '4 hours', { exact: true }); await see(page, '4 hours');
  await tap(page, 'Move to In progress'); await on(page, 'Plan Hub');
  await see(page, 'Fri Oct 30 · 4 h'); await expect(card(page, 'Project Draft')).not.toContainText('Move');
  await tap(page, 'Timetable', { exact: true }); await on(page, 'Timetable');
  await see(page, '5 of 4 h planned', 'Over capacity. Move a study block in Kanban.', '1:00–5:00 PM · 4 h', 'Reading notes');
  await tap(page, 'Adjust in Kanban'); await on(page, 'Plan Hub');
  await tap(page, 'Reading notes'); await on(page, 'Reading notes');
  await tap(page, 'Move to Thursday'); await on(page, 'Plan Hub'); await see(page, 'Thu · 1 h');
  await tap(page, 'Timetable', { exact: true });
  await see(page, '4 of 4 h planned', 'The reading block now fits on Thursday.'); await notSee(page, 'Reading notes');
  await tap(page, 'Thu'); await see(page, 'Thursday, October 29', '2 of 4 h planned', 'Reading notes moved here from Wednesday.', 'Sketch review');
  await notSee(page, 'Project Draft');
  await tap(page, 'Wed'); await see(page, 'Wednesday, October 28', '4 of 4 h planned');
});

test('Flow 3 · Thursday without moving shows 1 of 4 h', async ({ page }) => {
  await start(page, 'plan-hub');
  await tap(page, 'Timetable', { exact: true }); await see(page, '3 of 4 h planned', '1:00–3:00 PM · 2 h', '3:00–4:00 PM · 1 h');
  await tap(page, 'Thu'); await see(page, '1 of 4 h planned', 'Sketch review'); await notSee(page, 'Reading notes');
});

test('Mark as done · Kanban, dashboard, course details, timetable, reopen', async ({ page }) => {
  await start(page, 'plan-hub');
  await tap(page, 'Move', { exact: true }); await see(page, 'Fri Oct 30 · 2 h'); await expect(card(page, 'Project Draft')).not.toContainText('Move');
  await tap(page, 'Project Draft'); await on(page, 'Project Draft');
  await notSee(page, 'Move to In progress'); await tap(page, 'Mark as done'); await on(page, 'Plan Hub');
  await see(page, 'Completed Oct 28');
  await tap(page, 'Timetable', { exact: true }); await see(page, '1 of 4 h planned', 'Project Draft is done. Only reading notes left.', '1:00–2:00 PM · 1 h');
  await nav(page, 'Home'); await on(page, 'Dashboard');
  await see(page, '74%', '70%', 'All caught up');
  const bar = page.locator('#stage .screen').last().locator('[data-w]');
  await expect(bar).toHaveCSS('width', '84px'); await expect(bar).toHaveCSS('background-color', 'rgb(47, 143, 91)');
  await expect(page.locator('#stage .screen').last().locator('[data-v="200:112"]')).toBeVisible(); // ⚠ moved to CIT 260
  await expect(page.locator('#stage .screen').last().locator('[data-v="200:111"]')).toBeHidden();
  await tap(page, 'ISTE 120'); await on(page, 'Course details'); await see(page, 'ISTE 120 · 70%', 'Completed Oct 28'); await notSee(page, 'In 4 days');
  await nav(page, 'Plan'); await tap(page, 'Completed Oct 28'); await tap(page, 'Reopen task'); await on(page, 'Plan Hub');
  await see(page, 'Fri Oct 30 · 2 h'); await nav(page, 'Home'); await see(page, '66%', '40%', 'Project Draft');
});

test('Flow 4 · link Gmail, approve the moved deadline', async ({ page }) => {
  await start(page, 'settings');
  await see(page, 'Not connected', 'Connected · Tap to disconnect'); await notSee(page, 'Review email change');
  await tap(page, 'Gmail'); await on(page, 'Link Gmail');
  await tap(page, 'Continue as Sara'); await on(page, 'Settings');
  await tap(page, 'Review email change'); await on(page, 'Review deadline change');
  await see(page, 'Thursday, November 12', 'Tuesday, November 10 · 2 days earlier');
  await tap(page, 'Approve new date');
  await see(page, 'Lab Report 2 is now due Tue Nov 10.', 'Tuesday, November 10'); await notSee(page, 'Keep old date', 'Suggested deadline');
  await tap(page, 'View dashboard'); await on(page, 'Dashboard'); await see(page, '60%', '50%');
  await tap(page, 'CSEC 140'); await see(page, 'CSEC 140 · 50%', 'Due Tue Nov 10 · 2 h');
});

test('Flow 4 · keep old date, Gmail error path, disconnect', async ({ page }) => {
  await start(page, 'settings');
  await tap(page, 'Gmail'); await tap(page, 'Use a different account'); await on(page, 'Gmail connection error');
  await see(page, 'Couldn’t connect to Gmail'); await tap(page, 'Retry'); await on(page, 'Link Gmail');
  await tap(page, 'Continue as Sara'); await see(page, 'Connected · Tap to disconnect');
  await tap(page, 'Review email change'); await tap(page, 'Keep old date'); await see(page, 'Original deadline kept', 'Lab Report 2 is still due Thu Nov 12.');
  await nav(page, 'Settings'); await tap(page, 'Gmail'); await on(page, 'Settings'); await notSee(page, 'Review email change');
  await tap(page, 'myCourses'); await see(page, 'Not connected · Tap to link');
  await tap(page, 'myCourses'); await on(page, 'Link myCourses');
  await tap(page, 'Continue with RIT account'); await on(page, 'Add deadlines');
  await nav(page, 'Settings'); await see(page, 'Connected · Tap to disconnect');
});

test('Settings · dark mode and reminders toggle', async ({ page }) => {
  await start(page, 'settings');
  await tap(page, 'Dark mode'); await see(page, 'On');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await tap(page, 'Reminders'); await see(page, '2 days before');
  await tap(page, 'Dark mode'); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('Flow 5 · first run: syllabus milestones, edit one, import', async ({ page }) => {
  await start(page, 'first-run-dashboard');
  await see(page, 'No courses yet', '—');
  await tap(page, 'Upload a syllabus'); await on(page, 'Syllabus picker');
  await tap(page, 'CSEC140_Syllabus.pdf'); await on(page, 'Review milestones');
  await see(page, 'Add selected (4)');
  await tap(page, 'Final Project'); await see(page, 'Add selected (5)');
  await tap(page, 'Edit milestone', { exact: true }); await on(page, 'Edit milestone');
  await tap(page, 'Read chapter 6');                                                     // Phase 2: opens an inline editor
  await page.getByRole('button', { name: 'Use suggestion: Read chapter 6' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await on(page, 'Review milestones'); await see(page, 'Read chapter 6');
  await tap(page, 'Lab Report 2'); await see(page, 'Add selected (4)');
  await tap(page, 'Add selected (4)'); await on(page, 'Syllabus imported');
  await see(page, 'Read chapter 6', 'Midterm Exam', 'Lab Report 3', 'Final Project'); await notSee(page, 'Lab Report 2');
  await tap(page, 'View dashboard'); await on(page, 'Dashboard');
});

test('Flow 5 · zero milestones blocks Add, link myCourses goes to Add deadlines', async ({ page }) => {
  await start(page, 'review-milestones');
  for (const m of ['Reading: Ch. 6', 'Lab Report 2', 'Midterm Exam', 'Lab Report 3']) await tap(page, m);
  await see(page, 'Add selected (0)'); await tap(page, 'Add selected (0)'); await on(page, 'Review milestones');
  await start(page, 'first-run-dashboard'); await tap(page, 'Link myCourses'); await on(page, 'Link myCourses');
  await tap(page, 'Cancel'); await on(page, 'First-run dashboard');
});

test('Course details follow the tapped course', async ({ page }) => {
  await start(page, 'dashboard');
  for (const [c, line, item] of [['CIT 260', 'CIT 260 · 60%', 'HW3 Prototyping'], ['MATH 101', 'MATH 101 · 90%', 'Math Quiz'], ['CSEC 140', 'CSEC 140 · 75%', 'Lab Report 2']]) {
    await tap(page, c); await on(page, 'Course details'); await see(page, line, item); await notSee(page, 'Chapter 3 Review');
    await tap(page, 'Back to dashboard');
  }
  await tap(page, 'ACADEMIC HEALTH'); await on(page, 'Academic Health'); await see(page, 'How it works');
});

test('Panel · flow buttons restart state at the right screen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Panel is hidden on phones');
  await start(page, 'plan-hub');
  await tap(page, 'Move', { exact: true });
  await page.getByRole('button', { name: /Review an email change/ }).click(); await on(page, 'Settings');
  await nav(page, 'Plan'); await see(page, 'Move');   // state was reset
  await page.getByRole('button', { name: /Restart flow/ }).click(); await on(page, 'Settings');
  await page.keyboard.press('r'); await on(page, 'Settings');
});
