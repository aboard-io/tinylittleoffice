/**
 * Parts of the shell by touch on a phone (WebKit, 390 by 844): where a link fits, in the Share dialog, the size setting
 * in the menu, filtering Insert ▾ by typing, and presenting a trip. Run alone:
 *
 * PW_PORT=4422 npx playwright test e2e/shell-phone.spec.ts --workers=1
 */
import { test, expect } from '@playwright/test';
import { encodeDoc } from '../src/kit/core/codec.ts';

const wide = (page: import('@playwright/test').Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("Max Link Sizes, the size setting, Insert's filter and Present work by taps", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/v1/write');
  await expect(page.locator('to-write-editor to-text .tx')).toBeVisible();

  await page.locator('.to-burger').tap();
  await page.locator('.to-drawer-share').tap();
  const dialog = page.locator('to-dialog.to-share-dialog dialog[open]');
  await dialog.locator('.to-fit-words').tap();
  const rooms = page.locator('.to-rooms');
  await expect(rooms).toBeVisible();
  const r = (await rooms.boundingBox())!;
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(390.5);
  await expect(rooms.locator('tbody tr')).toHaveCount(15);
  await page.keyboard.press('Escape');
  await expect(rooms).toBeHidden();
  // Share comes back once Max Link Sizes has closed.
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.locator('.to-burger').tap();
  await page.locator('.to-size-more').tap();
  await expect(page.locator('.to-size-now')).toHaveText('110%');
  await page.locator('.to-size-now').tap();
  await expect(page.locator('.to-size-now')).toHaveText('100%');
  await page.keyboard.press('Escape');

  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the text before
  // Insert.
  await page.locator('to-write-editor to-text .tx').tap();
  await page.locator('to-write-editor to-insert > button').tap();
  // The menu takes the focus a moment after it opens.
  await expect(page.locator('to-write-editor to-insert .to-menu')).toBeFocused();
  await page.keyboard.type('ta');
  await expect(page.locator('to-write-editor to-insert [role=menuitem]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  const trip = 'Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nLisbon | 38.7223 | -9.1393 | Nata\nPorto | 41.1579 | -8.6291 |\n';
  await page.goto(`/#/v1/trip/${encodeDoc(trip)}`);
  // Without a selection, Present is a row of the drawer's This document (kit/ui/drawer.ts).
  await page.locator('.to-burger').tap();
  await page.getByRole('region', { name: 'This document' }).getByRole('button', { name: 'Present' }).tap();
  await expect(page.locator('.trip-present b')).toHaveText('1 of 2 · Lisbon');
  await page.locator('.trip-present button[aria-label="Next stop"]').tap();
  await expect(page.locator('.trip-present b')).toHaveText('2 of 2 · Porto');
  await page.locator('.trip-present button[aria-label="Stop presenting"]').tap();
  await expect(page.locator('.trip-present')).toHaveCount(0);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("at 200% the drawer's Download row opens its table, with whole tap targets", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await page.addInitScript(() => (localStorage.setItem('tinyoffice.keep', '1'), localStorage.setItem('tinyoffice.size', '2')));
  await page.goto(`/#/v1/write/${encodeDoc('# Notes\n\nWords.\n')}`);
  await expect(page.locator('to-write-editor to-text .tx')).toBeVisible();
  // On a phone the header has only the title, and Download is in the drawer.
  await expect(page.locator('.to-header .to-download')).toHaveCount(0);
  await page.locator('.to-burger').tap();
  const button = page.locator('.to-drawer-download > button');
  await button.tap();
  const menu = page.locator('.to-drawer-download [popover]');
  await expect(menu).toBeVisible();
  // The row's box after the tap. Opening the table scrolls the drawer, so that the row is at the top with the table
  // below it.
  const b = (await button.boundingBox())!;
  const m = (await menu.boundingBox())!;
  expect(m.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
  expect(m.y).toBeLessThan(b.y + b.height + 20);
  expect(m.x).toBeGreaterThanOrEqual(0);
  expect(m.x + m.width).toBeLessThanOrEqual(390.5);
  expect(m.y + m.height).toBeLessThanOrEqual(844);
  const pdf = menu.locator('.to-menu-row[aria-label="PDF file"] [role=menuitem]');
  const labels = await pdf.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  expect(labels[0]).toBe('View the .pdf');
  expect(labels.at(-1)).toBe('Copy a link that downloads the .pdf');
  const boxes = await pdf.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  for (const [i, r] of boxes.entries()) {
    expect(r.width).toBeGreaterThanOrEqual(44);
    expect(r.right).toBeLessThanOrEqual(390);
    if (i) expect(r.left).toBeGreaterThanOrEqual(boxes[i - 1].right - 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
