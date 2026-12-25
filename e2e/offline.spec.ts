/**
 * Working offline with Save in browser on (src/sw.ts, kit/share/offline.ts). The service worker's cache has the pages,
 * the app file and the stylesheet, and an app's templates once they have been loaded. Offline the site opens from the
 * cache, and the list says when an app's templates are missing. Only in Chromium, where Playwright's offline mode also
 * applies to the worker's requests.
 */
import { test, expect, type Page } from '@playwright/test';

/** The paths in the worker's cache. */
const cached = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const name of (await caches.keys()).filter((k) => k.startsWith('tlo-'))) for (const r of await (await caches.open(name)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });

/** Opens an app's templates dialog from its row on the home page. */
async function templatesOf(page: Page, app: string) {
  await page.getByRole('button', { name: `Templates for ${app}` }).click();
  const dialog = page.getByRole('dialog', { name: `Templates for ${app}` });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('offline, the site opens with the templates loaded before, and says which are missing', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'offline reaches the worker in Chromium');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('tinyoffice.keep', '1'));
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect
    .poll(() => cached(page))
    .toEqual(expect.arrayContaining(['/', '/write/', '/sheet/', expect.stringMatching(/^\/assets\/app-[\w-]{8}\.js$/), expect.stringMatching(/^\/assets\/app-[\w-]{8}\.css$/)]));
  // With the worker in control, load Write's templates, which adds them to the cache.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const write = await templatesOf(page, 'Word Processor');
  await expect(write.getByRole('option', { name: /Cover letter/ })).toBeVisible();
  await expect.poll(() => cached(page)).toContainEqual(expect.stringMatching(/^\/assets\/templates-write-[\w-]{8}\.js$/));
  await page.keyboard.press('Escape');

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.locator('.to-app-name').first()).toHaveText('Word Processor');
  await expect((await templatesOf(page, 'Word Processor')).getByRole('option', { name: /Cover letter/ })).toBeVisible();
  await page.keyboard.press('Escape');
  const sheet = await templatesOf(page, 'Spreadsheet');
  await expect(sheet.getByRole('status')).toHaveText('The templates are not saved in this browser yet. Connect to the internet to see them.');
  expect(await sheet.getByRole('option').count()).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  // An app's page opens offline too, and its editor accepts typing.
  await page.goto('/write/');
  const area = page.locator('to-write-editor to-text .tx');
  await expect(area).toBeVisible();
  await area.click();
  await page.keyboard.type('Written offline.');
  await expect(area.locator('p')).toHaveText('Written offline.');
  expect(errors).toEqual([]);
});
