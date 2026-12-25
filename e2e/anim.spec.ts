/**
 * The Animator on the built site, on a desktop (Chromium) and at iPhone size (WebKit): a shape drawn in Draw mode and
 * then dragged in Move mode at the last moment gets a keyframe there. The bar is one row, and nothing is wider than the
 * screen. Run alone:
 *
 * PW_PORT=4193 npx playwright test e2e/anim.spec.ts --workers=1
 */
import { test, expect, type Page } from '@playwright/test';
import { tapBar } from './bar.ts';
import { link } from './link.ts';

const value = (page: Page) => page.evaluate(() => (document.querySelector('to-anim-editor') as HTMLElement & { value: string }).value);
const measure = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('to-anim-editor to-bar')!;
    const tops = new Set([...bar.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round((el as HTMLElement).getBoundingClientRect().top)));
    return {
      bar: Math.round(bar.getBoundingClientRect().height / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)),
      rows: tops.size,
      pageTop: document.querySelector('.to-main')!.scrollTop,
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test('a shape moved at the last moment gets a keyframe there', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/v1/anim');
  // An empty stage opens in Draw mode, which is the Drawing Tool's editor.
  const canvas = page.locator('to-anim-editor svg.draw-canvas');
  await expect(canvas).toBeVisible();
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  await canvas.click({ position: { x: 4, y: 4 } });
  await tapBar(page, 'draw.tool.r');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.2, y: box.height * 0.3 } });
  await expect.poll(() => link(page)).toMatch(/#\/b2\/anim\/[wv]/);
  expect(await value(page)).toMatch(/^Kind \| X \| Y \| W \| H \| Style \| Label\n--- \| --- \| --- \| --- \| --- \| --- \| ---\nr \| \d+ \| \d+ \| 12 \| 6 \| 0 \|\n$/);

  // Move mode: go to the last moment and drag the rectangle down and to the right. On a phone a selected shape's bar
  // takes the place of the app's bar (docked in kit/ui/context.ts), so deselect the shape first.
  await canvas.click({ position: { x: box.width - 4, y: box.height - 4 } });
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const stage = page.locator('svg.anim-stage');
  await expect(stage).toBeVisible();
  const first = await measure(page);
  expect(first.rows).toBe(1);
  expect(first.bar).toBeLessThanOrEqual(56);
  expect(first.wide).toBeLessThanOrEqual(0);
  await page.getByRole('slider', { name: 'Time' }).fill('23');
  const hit = stage.locator('g.hit rect').first();
  // The column scrolls, so bring the shape into view before touching it.
  await hit.scrollIntoViewIfNeeded();
  const h = (await hit.boundingBox())!;
  const [x, y] = [h.x + h.width / 2, h.y + h.height / 2];
  // The rectangle is still selected, so its sliders are under the stage and the slider may have scrolled into view.
  // From here on the page must not move.
  const top = await page.evaluate(() => document.querySelector('.to-main')!.scrollTop);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => value(page)).toMatch(/\n\nShape \| Keys\n--- \| ---\n0 \| 0,0,0,0,1,0; 23,\d+,\d+,0,1,0\n$/);
  await expect(page.locator('.anim-keys .key')).toHaveCount(2);
  const after = await measure(page);
  expect(after.bar).toBe(first.bar);
  expect(after.pageTop).toBe(top);
  expect(after.wide).toBeLessThanOrEqual(0);
  // A keyframe's dot is 14px wide and can be touched up to 18px from its center. On a phone it can be below the visible
  // part of the column, so scroll to it first.
  const reached = await page.evaluate(() => {
    const dot = document.querySelector<HTMLElement>('.anim-keys .key')!;
    dot.scrollIntoView({ block: 'center' });
    const r = dot.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2 + 18, r.top + r.height / 2) === dot;
  });
  expect(reached).toBe(await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
  // The Turn slider is beside Depth, Size and Spin.
  await expect(page.getByRole('slider', { name: /^Turn/ })).toBeVisible();
  // The length, the speed and the repeat are set in the sheet behind Settings, after deselecting the shape, whose bar
  // covers the app's bar on a phone. The document's head gets them, and the seconds change.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('spinbutton', { name: 'Frames', exact: true }).fill('48');
  await page.keyboard.press('Enter');
  await page.getByRole('spinbutton', { name: 'Frames per second' }).fill('12');
  await page.keyboard.press('Enter');
  await expect(page.locator('.anim-secs')).toHaveText('4.0 s');
  await page.locator('.anim-loop > button').click();
  await page.getByRole('menuitemcheckbox', { name: /Back and forth/ }).click();
  await expect.poll(() => value(page)).toMatch(/^---\nframes: 48\nfps: 12\nloop: bounce\n---\n/);
  await page.getByRole('button', { name: 'Close' }).click();
  expect((await measure(page)).wide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('a tap selects a shape and shows its bar, and two taps edit its text', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/v1/anim');
  const canvas = page.locator('to-anim-editor svg.draw-canvas');
  await expect(canvas).toBeVisible();
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  await canvas.click({ position: { x: 4, y: 4 } });
  await tapBar(page, 'draw.tool.r');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.3, y: box.height * 0.3 } });
  await expect.poll(() => link(page)).toMatch(/#\/b2\/anim\/[wv]/);
  await canvas.click({ position: { x: box.width - 4, y: box.height - 4 } });
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const stage = page.locator('svg.anim-stage');
  await expect(stage).toBeVisible();
  // A finger on the empty stage scrolls. The browser does not zoom there, because a pinch zooms the stage itself
  // (kit/ui/pinch.ts).
  expect(await stage.evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-x pan-y');
  const hit = stage.locator('g.hit > rect').first();
  await hit.click();
  const bar = page.locator('to-context.anim-context .to-context');
  await expect(bar).toBeVisible();
  const vw = page.viewportSize()!.width;
  const b = (await bar.boundingBox())!;
  const h = (await hit.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(vw);
  expect(b.y).toBeGreaterThanOrEqual(h.y + h.height - 1);
  // For touch, the bar's buttons and the size handle are at least 44px.
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  if (coarse) for (const btn of await bar.locator('button').all()) expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const reach = (await stage.locator('[data-handle] .reach').boundingBox())!;
  expect(reach.width).toBeGreaterThanOrEqual(coarse ? 43 : 8);
  // Two taps on the shape open its text with the focus, in the Drawing Tool's editor.
  await page.waitForTimeout(500);
  await hit.click();
  await hit.click();
  const words = page.locator('to-anim-editor .draw-words');
  await expect(words).toBeVisible();
  await expect(words.locator('.tx')).toBeFocused();
  await page.keyboard.type('Go');
  await page.keyboard.press('Enter');
  await expect.poll(() => value(page)).toMatch(/\nr \| \d+ \| \d+ \| 12 \| 6 \| 0 \| Go\n/);
  expect(errors).toEqual([]);
});
