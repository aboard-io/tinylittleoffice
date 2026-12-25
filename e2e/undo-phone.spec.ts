/**
 * Undo on a phone (WebKit, 390 by 844, touch). The bar scrolls sideways, so Undo is pinned at its end to stay on the
 * screen. The drawer shows no keyboard shortcuts on a phone. Run alone:
 *
 * PW_PORT=4311 npx playwright test e2e/undo-phone.spec.ts --project phone --workers=1
 */
import { test, expect } from '@playwright/test';

test("on a phone Undo is on the screen at the bar's end, and undoes typing", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await page.goto('/#/b2/write');
  const words = page.locator('to-write-editor to-text .tx');
  await expect(words).toBeVisible();
  await words.tap();
  await page.keyboard.type('Pinned');
  const value = () => page.evaluate(() => (document.querySelector('to-write-editor') as HTMLElement & { value: string }).value);
  await expect.poll(value).toContain('Pinned');
  const undo = page.locator('to-write-editor to-bar button.cmd-kit-undo');
  await expect(undo).toBeEnabled();
  // The bar slides up when the text is tapped. It is measured once it has stopped.
  await page.locator('to-write-editor to-bar').evaluate(async (el) => {
    for (let last = NaN, now = el.getBoundingClientRect().y; now !== last; now = el.getBoundingClientRect().y) {
      last = now;
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  const box = (await undo.boundingBox())!;
  const bar = (await page.locator('to-write-editor to-bar').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(bar.y - 1);
  // It is the topmost element at its middle, so the tools that scroll under it do not cover it.
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.cmd-kit-undo'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
  await undo.tap();
  await expect.poll(value).not.toContain('Pinned');
  // The drawer shows no keys on a phone where nothing has been typed with Ctrl or ⌘.
  await page.locator('.to-burger').tap();
  await expect(page.locator('dialog.to-drawer .to-drawer-doc')).toBeVisible();
  await expect(page.locator('dialog.to-drawer kbd')).toHaveCount(0);
  await expect(page.locator('dialog.to-drawer .to-drawer-doc button.cmd-kit-find')).toHaveText('Find in this document');
});
