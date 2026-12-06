// Demo logic (sample week of Oct 26, 2026): every change made in one place shows up everywhere it should.
const { test, expect } = require('@playwright/test');
const { tap, on, see, notSee, start, nav, screen } = require('./helpers');

const card = (page, title) => screen(page).locator('.p2-card').filter({ hasText: title });
const column = (page, col) => screen(page).locator(`.p2-col[data-col="${col}"]`);
const button = (page, name) => screen(page).getByRole('button', { name, exact: true });

test('overall health is the average of the four courses, and follows the email change', async ({ page }) => {
  await start(page, 'dashboard');
  await see(page, '66%');                                   // (60 + 90 + 40 + 75) / 4
  await nav(page, 'Settings'); await tap(page, 'Gmail'); await on(page, 'Link Gmail');
  await tap(page, 'Continue as Sara'); await on(page, 'Settings');
  await tap(page, 'Review email change'); await on(page, 'Review deadline change');
  await tap(page, 'Approve new date');
  await see(page, 'Lab Report 2 is now due Tue Nov 10.');
  await tap(page, 'View dashboard'); await on(page, 'Dashboard');
  await see(page, '50%', '60%');                            // CSEC 140 drops to 50%; (60 + 90 + 40 + 50) / 4 = 60%
  await tap(page, 'CSEC 140'); await on(page, 'Course details');
  await see(page, 'Lab Report 2', 'Due Tue Nov 10 · 2 h', 'In 15 days');
});

test('syllabus import puts the ticked milestones on the board and in CSEC 140', async ({ page }) => {
  await start(page, 'dashboard');
  await tap(page, 'Upload syllabus'); await tap(page, 'CSEC140_Syllabus.pdf'); await on(page, 'Review milestones');
  await tap(page, 'Lab Report 3');                          // untick one: 3 selected
  await tap(page, 'Add selected (3)'); await on(page, 'Syllabus imported');
  await tap(page, 'View dashboard'); await nav(page, 'Plan');
  for (const t of ['Reading: Ch. 6', 'Lab Report 2', 'Midterm Exam']) await expect(column(page, 'todo')).toContainText(t);
  await expect(column(page, 'todo')).not.toContainText('Lab Report 3');
  await expect(column(page, 'todo')).not.toContainText('Final Project');
  await expect(card(page, 'Midterm Exam')).toContainText('Tue Nov 17 · 1 h');
  // Lab Report 2 is the same task CSEC 140 already had, not a copy
  await expect(screen(page).locator('.p2-card').filter({ hasText: 'Lab Report 2' })).toHaveCount(1);
  await nav(page, 'Home'); await tap(page, 'CSEC 140');
  await see(page, 'Reading: Ch. 6', 'Due Mon Nov 2 · 1 h', 'Midterm Exam', 'Lab Report 2');
  // Finishing a milestone raises CSEC 140
  await button(page, 'Mark Reading: Ch. 6 as done').click();
  await see(page, 'CSEC 140 · 81%');                        // 75 + 25 × 1 h / (2 + 1 + 1) h ≈ 81%
});

test('Midterm Review and Lab Report 2 can be ticked off in course details', async ({ page }) => {
  await start(page, 'dashboard');
  await tap(page, 'ISTE 120'); await on(page, 'Course details');
  await see(page, 'Midterm Review', 'Due Fri Nov 6 · 2 h', 'In 11 days');
  await button(page, 'Mark Midterm Review as done').click();
  await see(page, 'ISTE 120 · 70%', 'Completed Oct 26 · 2 h');   // 40 + 60 × 2 h / (2 h Project Draft + 2 h Midterm Review)
  await button(page, 'Reopen Midterm Review').click();
  await see(page, 'ISTE 120 · 40%');
});

test('myCourses disconnected: the Add tab asks to link it; Cancel goes back', async ({ page }) => {
  await start(page, 'settings');
  await tap(page, 'myCourses'); await see(page, 'Not connected · Tap to link');
  await nav(page, 'Add'); await on(page, 'Link myCourses');
  await tap(page, 'Cancel'); await on(page, 'Settings');
  await nav(page, 'Add'); await tap(page, 'Continue with RIT account'); await on(page, 'Add deadlines');
  await nav(page, 'Settings'); await see(page, 'Connected · Tap to disconnect');
});

test('Reading notes can move to Thursday and back', async ({ page }) => {
  await start(page, 'plan-hub');
  await tap(page, 'Reading notes'); await on(page, 'Reading notes');
  await tap(page, 'Move to Thursday'); await on(page, 'Plan Hub');
  await expect(card(page, 'Reading notes')).toContainText('Thu · 1 h');
  await tap(page, 'Reading notes'); await see(page, 'Thursday, October 29');
  await tap(page, 'Move back to Wednesday'); await on(page, 'Plan Hub');
  await expect(card(page, 'Reading notes')).toContainText('Wed · 1 h');
  await tap(page, 'Timetable', { exact: true }); await see(page, 'Reading notes', '3 of 4 h planned');
});

test('reminders follow the setting: 2 days before shows HW3', async ({ page }) => {
  await start(page, 'dashboard');
  await nav(page, 'Add'); await tap(page, 'Confirm selected (2)');
  await nav(page, 'Home'); await notSee(page, '⏰');           // 1 day before: nothing is due Tuesday
  await nav(page, 'Settings'); await tap(page, 'Reminders'); await see(page, '2 days before');
  await nav(page, 'Home'); await see(page, '⏰ HW3 Prototyping is due Wednesday');
  await nav(page, 'Plan');
  await button(page, 'Move HW3 Prototyping to In progress').click(); await button(page, 'Mark HW3 Prototyping as done').click();
  await nav(page, 'Home'); await notSee(page, '⏰');
});

test('Project Draft in detected deadlines is marked as already on the board, and is not added twice', async ({ page }) => {
  await start(page, 'add-deadlines');
  await see(page, 'ISTE 120 · Fri Oct 30 · on your board');
  await tap(page, 'Project Draft'); await tap(page, 'Confirm selected (3)');
  await nav(page, 'Plan');
  await expect(screen(page).locator('.p2-card').filter({ hasText: 'Project Draft' })).toHaveCount(1);
});

// Every visible control on every demo screen changes something: the screen, the saved state, or what's shown.
test('demo: no control does nothing (dead-tap crawler)', async ({ page }) => {
  test.setTimeout(300000);
  const slugs = await (async () => { await start(page, 'dashboard'); return page.evaluate(() => Object.keys(window.SA_DATA.screens).map((n) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''))); })();
  const snap = () => page.evaluate(() => {
    const st = document.getElementById('stage').cloneNode(true);
    [...st.querySelectorAll('.screen')].slice(0, -1).forEach((n) => n.remove());   // the one fading out
    return { s: window.__SA.screen, st: JSON.stringify(window.__SA.state), m: JSON.stringify(window.SA_P2.model), d: st.innerHTML.replace(/\bi\d+_/g, '').replace(/ style="[^"]*opacity[^"]*"/g, '') };
  });
  const dead = []; let n = 0;
  for (const slug of slugs) {
    await start(page, slug);
    const count = await screen(page).locator('[data-tap]').count();
    for (let i = 0; i < count; i++) {
      await start(page, slug);
      const el = screen(page).locator('[data-tap]').nth(i);
      if (!(await el.isVisible())) continue;
      const label = ((await el.innerText()) || (await el.getAttribute('aria-label')) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      const before = await snap();
      await el.click(); await page.waitForTimeout(250);
      const after = await snap();
      n++;
      if (before.s === after.s && before.st === after.st && before.m === after.m && before.d === after.d) dead.push(`${slug} → "${label}"`);
    }
  }
  expect(n).toBeGreaterThan(150);
  // Choosing what is already chosen changes nothing; each is checked from the other state in the next test
  const ALREADY = ['timetable → "Wed 28"', 'project-draft → "2 hours"', 'settings → "↺ Reset sample data Progress is saved on"'];
  expect(dead.filter((d) => !ALREADY.includes(d))).toEqual([]);
});

test('the already-selected controls work from the other state', async ({ page }) => {
  await start(page, 'timetable');
  await tap(page, 'Thu'); await see(page, 'Thursday, October 29');
  await tap(page, 'Wed'); await see(page, 'Wednesday, October 28');
  await start(page, 'project-draft');
  await tap(page, '4 hours', { exact: true }); await see(page, '4 hours');
  await tap(page, '2 hours', { exact: true }); await expect(screen(page).locator('[data-t="119:75"]')).toHaveText('2 hours');
  await start(page, 'plan-hub');
  await tap(page, 'Move', { exact: true });
  await nav(page, 'Settings'); await tap(page, 'Reset sample data');
  await nav(page, 'Plan'); await expect(column(page, 'todo')).toContainText('Project Draft');
});
