/**
 * Where the focus is when a document opens on a phone (WebKit, 390 by 844; docs/editing.md). All apps' new documents,
 * and a template from the home page, put the focus in the editor, not in the title box, and do not scroll the page. Run
 * alone:
 *
 * PW_PORT=4428 npx playwright test e2e/focus-phone.spec.ts --workers=1
 */
import { test, expect } from '@playwright/test';

/** Each app, and what has the focus once its new document is drawn. */
const START: [string, string][] = [
  ['write', 'to-write-editor to-text.write-text .tx'],
  ['sheet', 'to-sheet-editor input[aria-label="A1"]'],
  ['deck', 'to-deck-editor to-text.deck-title .tx'],
  ['outline', 'to-outline-editor .ol-row to-text .tx'],
  ['calc', 'to-calc-editor .calc-display'],
  ['draw', 'to-draw-editor .draw-wrap'],
  ['anim', 'to-anim-editor .draw-wrap'],
  ['diagram', 'to-diagram-editor .dg-wrap'],
  ['cal', 'to-cal-editor .cal-cell.today .cal-n'],
  ['trip', 'to-trip-editor .trip-map'],
];

test('all apps open with the focus in the document and the page not scrolled', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const [app, start] of START) {
    await page.goto('/');
    await page.goto(`/#/v1/${app}`);
    await expect(page.locator(start).first(), app).toBeVisible();
    await expect
      .poll(
        () =>
          page
            .locator(start)
            .first()
            .evaluate((el) => el === document.activeElement || el.contains(document.activeElement)),
        { message: app },
      )
      .toBe(true);
    expect(await page.evaluate(() => document.activeElement?.matches('.to-title, body') ?? true), app).toBe(false);
    expect(await page.evaluate(() => document.scrollingElement!.scrollTop), app).toBe(0);
  }
  // A template from the home page opens the same way.
  await page.goto('/');
  await page.locator('.to-templates-btn[aria-label="Templates for Word Processor"]').tap();
  await page.locator('[role=option]', { hasText: 'Memo' }).first().tap();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('to-write-editor to-text.write-text'))).toBe(true);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
  expect(errors).toEqual([]);
});

test('while typing, the menu button is translucent with a border, but not at 200%', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const burger = page.locator('.to-burger');
  const look = () => burger.evaluate((el) => ({ opacity: getComputedStyle(el).opacity, edge: getComputedStyle(el).borderTopWidth }));
  await page.goto('/#/v1/write');
  // A tap in the text starts editing (kit/ui/chrome.ts). The focus given on opening does not.
  await page.locator('to-write-editor to-text .tx').tap();
  await expect(page.locator('to-chrome[editing]')).toHaveCount(1);
  await expect.poll(look).toEqual({ opacity: '0.55', edge: '1px' });
  // Set the largest size (SIZE_MAX in kit/ui/zoom.ts), which is stored on the device even with Save in browser off, and
  // open the page again.
  await page.evaluate(() => localStorage.setItem('tinyoffice.size', '2'));
  await page.reload();
  // A tap in the text starts editing (kit/ui/chrome.ts). The focus given on opening does not.
  await page.locator('to-write-editor to-text .tx').tap();
  await expect(page.locator('to-chrome[editing]')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-large'))).toBe(true);
  await expect.poll(async () => (await look()).opacity).toBe('1');
});
