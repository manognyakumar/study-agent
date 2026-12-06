const { expect } = require('@playwright/test');

/** The screen currently shown (the last mounted one; the previous fades out). */
const screen = (page) => page.locator('#stage .screen').last();

/** Tap the visible hotspot whose visible text contains `label` (shortest match wins, like the Figma simulator). */
async function tap(page, label, { exact = false } = {}) {
  await page.waitForTimeout(30);
  const id = await page.evaluate(([label, exact]) => {
    const root = [...document.querySelectorAll('#stage .screen')].pop();
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && !el.closest('.is-hidden');
    const c = [...root.querySelectorAll('[data-tap]')].filter(vis)
      .map((el) => ({ el, t: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() }))
      .filter((x) => (exact ? x.t === label : x.t.includes(label)))
      .sort((a, b) => a.t.length - b.t.length);
    return c.length ? c[0].el.dataset.tap : null;
  }, [label, exact]);
  if (!id) throw new Error(`No visible hotspot "${label}" on ${await current(page)}`);
  await screen(page).locator(`[data-tap="${id}"]`).first().click();
}
const current = (page) => page.evaluate(() => window.__SA.screen);
async function on(page, name) { await expect.poll(() => current(page)).toBe(name); }
async function see(page, ...texts) { for (const t of texts) await expect(screen(page).getByText(t, { exact: false }).filter({ visible: true }).first()).toBeVisible(); }
async function notSee(page, ...texts) { for (const t of texts) await expect(screen(page).getByText(t, { exact: false }).filter({ visible: true })).toHaveCount(0); }
/** Open a screen with fresh sample data (Phase 2 saves progress in localStorage, so clear it first). */
async function start(page, screenSlug) {
  if (page.url().startsWith('http')) await page.evaluate(() => localStorage.clear());
  await page.goto('./?mode=demo&t=' + Date.now() + '#/' + screenSlug);
  await on(page, await page.evaluate(() => window.__SA.screen));
}
const nav = (page, item) => tap(page, item, { exact: true });

module.exports = { tap, on, see, notSee, start, nav, current, screen };
