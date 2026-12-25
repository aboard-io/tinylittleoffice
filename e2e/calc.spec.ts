/**
 * The Calculator on the built site with the site's own Content-Security-Policy (from dist/_headers), which allows no
 * eval and no Function constructor. The keys and the line calculate, mathjs loads and converts units, and the graph is
 * drawn. The bar is one row, and nothing is wider than the screen. Run alone:
 *
 * PW_PORT=4196 npx playwright test e2e/calc.spec.ts --workers=1
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { link } from './link.ts';

test('the Calculator calculates, converts units and draws a graph under the policy', async ({ page }) => {
  const policy = /Content-Security-Policy: (.+)/.exec(readFileSync(join(import.meta.dirname, '../dist/_headers'), 'utf8'))![1];
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const res = await route.fetch();
    return route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': policy } });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // The browser reports a script that the policy blocks on the console.
  page.on('console', (m) => m.type() === 'error' && /Content Security Policy|Refused|unsafe-eval/i.test(m.text()) && errors.push(m.text()));
  await page.goto('/#/v1/calc');
  const display = page.locator('.calc-display');
  await expect(display).toBeVisible();
  for (const k of ['6', '×', '7']) await page.locator(`.calc-key[aria-label="${k}"]`).click();
  await expect(page.locator('.calc-live')).toHaveText('= 42');
  await page.locator('.calc-key[aria-label="="]').click();
  await expect(page.locator('.calc-ans')).toHaveText(['= 42']);
  await expect.poll(() => link(page)).toMatch(/#\/b2\/calc\/./);
  // The engine, mathjs, is in the app file and runs without eval.
  await display.fill('3 inch to cm');
  await expect(page.locator('.calc-live')).toHaveText('= 7.62 cm');
  await display.press('Enter');
  await expect(page.locator('.calc-ans')).toHaveText(['= 42', '= 7.62 cm']);
  const measure = () =>
    page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('to-calc-editor to-bar')!;
      const tops = new Set([...bar.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round((el as HTMLElement).getBoundingClientRect().top)));
      return {
        bar: Math.round(bar.getBoundingClientRect().height / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)),
        rows: tops.size,
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
  const m = await measure();
  expect(m.rows).toBe(1);
  expect(m.bar).toBeLessThanOrEqual(56);
  expect(m.wide).toBeLessThanOrEqual(0);
  await page.locator('to-bar button[aria-label="Graph"]').click();
  await display.fill('sin(x)');
  await display.press('Enter');
  await expect(page.locator('.calc-graph svg path')).toHaveCount(1);
  expect((await measure()).wide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('on a phone, a line is selected by its grip and moved with its bar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/v1/calc');
  const display = page.locator('.calc-display');
  for (const s of ['a = 4', 'a * 2', 'a + 1']) {
    await display.fill(s);
    await display.press('Enter');
  }
  await expect(page.locator('.calc-line')).toHaveCount(3);
  await expect(page.locator('.calc-line').nth(2)).toHaveValue('a + 1');
  // The grip can be touched over a finger's width, more than what is drawn. A tap on it selects the line and shows the
  // bar.
  const grip = page.locator('.calc-grip').nth(2);
  const box = (await grip.boundingBox())!;
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.calc-grip') !== null, { x: box.x + box.width / 2, y: box.y + box.height / 2 - 18 });
  expect(hit).toBe(true);
  await grip.tap();
  await expect(page.locator('.calc-row.ranged')).toHaveCount(1);
  const bar = page.locator('to-context.to-rows-context');
  await expect(bar.getByRole('button', { name: 'Move up' })).toBeVisible();
  await bar.getByRole('button', { name: 'Move up' }).tap();
  await expect.poll(() => page.locator('.calc-line').evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))).toEqual(['a = 4', 'a + 1', 'a * 2']);
  await expect(page.locator('.calc-row').nth(1)).toHaveClass(/ranged/);
  const state = await page.evaluate(() => ({
    zoom: window.visualViewport?.scale ?? 1,
    top: document.scrollingElement!.scrollTop,
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    touch: getComputedStyle(document.querySelector('.calc')!).touchAction,
  }));
  expect(state).toMatchObject({ zoom: 1, touch: 'manipulation' });
  expect(state.wide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
