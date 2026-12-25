/**
 * For a moment after the templates list opens, presses at the spot of the button are ignored. Otherwise the second tap
 * of a double tap would choose the template that is now there and open its app. Tested on the built site with a double
 * tap on a phone (WebKit, 390 by 844) and a double click on a desktop. test/browser/home.test.ts tests the timing.
 */
import { test, expect } from '@playwright/test';

test('a second press where the templates button was chooses nothing', async ({ page }, info) => {
  await page.goto('/');
  const button = page.locator('.to-app[aria-label="Outliner"] .to-templates-btn');
  const box = (await button.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (info.project.name === 'phone') {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.dblclick(x, y);
  const dialog = page.locator('.to-app[aria-label="Outliner"] dialog.to-templates-dialog');
  await expect(dialog).toHaveJSProperty('open', true);
  // The second press was on an option, so it was ignored and did not miss the list.
  expect(await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('[role=option]'), [x, y])).toBe(true);
  expect(new URL(page.url()).hash).toBe('');
});
