/**
 * Thumbnails are the same 4:3 box for all page shapes (CROPPED in kit/draw/draw.ts), on a desktop and at iPhone size in
 * WebKit: 96 by 72 in the templates list and 72 by 54 for a kept document, at the size of 100% (drawn 1.3 times that,
 * BASE in kit/ui/zoom.ts). The list fits the screen. With SHOTS set, screenshots of the lists and the home page are
 * saved.
 */
import { test, expect, type Page } from '@playwright/test';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/thumbs-${name}-${page.viewportSize()!.width}.png` }));
/** The drawn length of 1px at the size of 100%: the root's font size over 16 (1.3, BASE in kit/ui/zoom.ts). */
const base = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const WIDE: [string, string][] = [
  ['Spreadsheet', 'Mortgages compared'],
  ['Calendar', 'Project plan'],
  ['Diagram Maker', 'The Brontës'],
  ['Presentation Builder', 'A talk'],
];

test('a wide document has the same 4:3 thumbnail in the templates list and at home', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tinyoffice.keep', '1'));
  await page.goto('/');
  const kept: { app: string; hash: string }[] = [];
  for (const [app, name] of WIDE) {
    const row = page.locator(`section.to-app[aria-label="${app}"]`);
    await row.locator('.to-templates-btn').click();
    const list = row.locator('[role=listbox]');
    await expect(list).toBeVisible();
    const option = list.getByRole('option', { name });
    await option.scrollIntoViewIfNeeded();
    const box = (await option.locator('.to-thumb').boundingBox())!;
    expect(Math.round(box.height), app).toBe(Math.round(72 * (await base(page))));
    expect(Math.round(box.width), app).toBe(Math.round(96 * (await base(page))));
    const listBox = (await list.boundingBox())!;
    expect(listBox.x + listBox.width, app).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await shot(page, app.split(' ')[0].toLowerCase());
    await option.click();
    await expect(page).toHaveURL(/#\/b2\/\w+\//);
    // Wait until the editor has written the link with its name before going to the home page. On a phone the new
    // document has the focus and the header is hidden, so the title is there but not visible.
    await expect(page.locator('.to-title')).toBeAttached();
    await expect
      .poll(async () => {
        const was = page.url();
        await page.waitForTimeout(300);
        return page.url() === was;
      })
      .toBe(true);
    kept.push({ app, hash: new URL(page.url()).hash });
    await page.goto('/');
  }
  // The documents are put in the library directly, so that the test does not depend on when a template counts as kept.
  await page.evaluate((all) => {
    const ids: Record<string, string> = { Spreadsheet: 'sheet', Calendar: 'cal', 'Diagram Maker': 'diagram', 'Presentation Builder': 'deck' };
    localStorage.setItem('tinyoffice.library', JSON.stringify(all.map((k, i) => ({ id: 'k' + i, app: ids[k.app], title: k.app, hash: k.hash, at: Date.now() - i }))));
  }, kept);
  await page.reload();
  for (const [app] of WIDE) {
    // A preview is drawn when it scrolls into view (kit/ui/preview.ts), so scroll to it first.
    const preview = page.locator(`section.to-app[aria-label="${app}"] .to-drive to-preview`).first();
    await preview.scrollIntoViewIfNeeded();
    await expect(preview.locator('svg')).toBeVisible();
    const box = (await preview.boundingBox())!;
    expect(Math.round(box.height), app).toBe(Math.round(54 * (await base(page))));
    expect(Math.round(box.width), app).toBe(Math.round(72 * (await base(page))));
  }
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.locator('section.to-app[aria-label="Spreadsheet"]').scrollIntoViewIfNeeded();
  await shot(page, 'kept');
});
