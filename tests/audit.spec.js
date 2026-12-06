// Static checks over the exported Figma data (the "audit" from the session log).
const { test, expect } = require('@playwright/test');

test('every screen is reachable from the 5 flow starts and has a way out', async ({ page }) => {
  await page.goto('./?mode=demo');
  const r = await page.evaluate(() => {
    const D = window.SA_DATA; const edges = {};
    for (const [name, html] of Object.entries(D.screens)) {
      const ids = [...html.matchAll(/data-tap="([^"]+)"/g)].map((m) => m[1]);
      const targets = new Set();
      const walk = (acts) => acts.forEach((a) => { if (a.go) targets.add(a.go); if (a.if) a.if.forEach((b) => walk(b.a)); });
      ids.forEach((id) => (D.reactions[id] || []).forEach((x) => walk(x.a)));
      edges[name] = [...targets];
    }
    const seen = new Set(); const q = ['Dashboard', 'Add manual task', 'Course details', 'Settings', 'First-run dashboard'];
    while (q.length) { const n = q.shift(); if (seen.has(n)) continue; seen.add(n); (edges[n] || []).forEach((t) => q.push(t)); }
    return { unreachable: Object.keys(D.screens).filter((n) => !seen.has(n)), deadEnds: Object.keys(edges).filter((n) => !edges[n].length) };
  });
  expect(r.unreachable).toEqual([]);
  expect(r.deadEnds).toEqual([]);
});

test('every changing variable is displayed somewhere', async ({ page }) => {
  await page.goto('./?mode=demo');
  const unused = await page.evaluate(() => {
    const D = window.SA_DATA; const set = new Set();
    const walk = (acts) => acts.forEach((a) => { if ('s' in a) set.add(a.s); if (a.if) a.if.forEach((b) => walk(b.a)); });
    Object.values(D.reactions).forEach((rs) => rs.forEach((r) => walk(r.a)));
    const all = Object.values(D.screens).join('');
    // guard flags and counters only steer logic, as in Figma
    const logicOnly = ['hoursStepped', 'healthStepped', 'importN', 'syllabusN', 'isFour', 'shifted', 'rit', 'gmail', 'dark', 'rem', 'imp0', 'imp1', 'imp2',
      'saved2'];  // Figma quirk kept as-is: confirming Project Draft sets saved2 but no layer shows it
    return [...set].filter((id) => !all.includes(`"${id}"`) && !logicOnly.includes(D.names[id])).map((id) => D.names[id]);
  });
  expect(unused).toEqual([]);
});

test('no console errors on any screen', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?mode=demo');
  const names = await page.evaluate(() => Object.keys(window.SA_DATA.screens));
  for (const n of names) {
    await page.evaluate((n) => { location.hash = '#/' + n.toLowerCase().replace(/[^a-z0-9]+/g, '-'); }, n);
    await expect.poll(() => page.evaluate(() => window.__SA.screen)).toBe(n);
    const missingIcons = await page.locator('#stage .screen:last-child i[data-svg]:empty').count();
    expect(missingIcons, `${n} has empty icons`).toBe(0);
    const dupIds = await page.evaluate(() => { const ids = [...document.querySelectorAll('#stage [id]')].map((e) => e.id); return ids.filter((id, i) => ids.indexOf(id) !== i); });
    expect(dupIds, `${n} has duplicate SVG ids`).toEqual([]);
  }
  expect(errors).toEqual([]);
});
