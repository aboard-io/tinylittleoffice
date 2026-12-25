/**
 * The Drawing Tool on the built site, on a desktop (Chromium) and at iPhone size (WebKit): shapes made by a key and a
 * click, pixel mode and its background tile, a shape's context bar, typing on a shape, aligned text, and Delete. The
 * bar is one row, and nothing is wider than the screen. Run alone:
 *
 * PW_PORT=4184 npx playwright test e2e/draw.spec.ts --workers=1
 */
import { test, expect } from '@playwright/test';
import { tapBar } from './bar.ts';
import { link } from './link.ts';

test('a key and a click make a shape, and a pixel grid becomes the background', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/draw');
  const canvas = page.locator('svg.draw-canvas');
  await expect(canvas).toBeVisible();
  const measure = () =>
    page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('to-draw-editor to-bar')!;
      const tops = new Set([...bar.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round((el as HTMLElement).getBoundingClientRect().top)));
      return {
        bar: Math.round(bar.getBoundingClientRect().height / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)),
        rows: tops.size,
        pageTop: document.scrollingElement!.scrollTop,
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  await canvas.click({ position: { x: 4, y: 4 } });
  // The bar slides in, so measure it once it has stopped.
  await expect.poll(async () => (await measure()).rows).toBe(1);
  const first = await measure();
  expect(first.rows).toBe(1);
  expect(first.bar).toBeLessThanOrEqual(56);
  expect(first.wide).toBeLessThanOrEqual(0);
  // R and then a click make a rectangle of the default size, selected, and the link has it.
  await tapBar(page, 'draw.tool.r');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.2, y: box.height * 0.3 } });
  await expect.poll(() => link(page)).toMatch(/#\/b2\/draw\/[wv]/);
  await expect(canvas.locator('.handle:not(.handle-hit)')).toBeVisible();
  const after = await measure();
  expect(after.bar).toBe(first.bar);
  expect(after.pageTop).toBe(0);
  // Pixel mode from the menu: paint a square, then make the grid the background. On a phone a selected shape's bar
  // takes the place of the app's bar (docked in kit/ui/context.ts), so deselect the shape first.
  await canvas.click({ position: { x: box.width - 4, y: box.height - 4 } });
  await tapBar(page, 'draw.mode');
  await page.getByRole('menuitemcheckbox', { name: 'Pixels 8×8' }).click();
  const grid = page.locator('svg.draw-pixels');
  await expect(grid).toBeVisible();
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  const g = (await grid.boundingBox())!;
  await grid.click({ position: { x: g.width / 16, y: g.height / 16 } });
  await tapBar(page, 'draw.background');
  await expect(canvas).toBeVisible();
  await expect(canvas.locator('pattern#draw-tile')).toHaveCount(1);
  expect((await measure()).wide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('a tapped shape has its context bar on the screen, with Delete', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/draw');
  const canvas = page.locator('svg.draw-canvas');
  await expect(canvas).toBeVisible();
  const touch = !!info.project.use.hasTouch;
  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number) => ({ position: { x: (x / 640) * box.width, y: (y / 400) * box.height } });
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  if (touch) await canvas.tap(at(600, 380));
  // A rectangle at (192, 120), 96 by 48. A tap on the empty canvas deselects it, and a tap on it selects it again.
  await tapBar(page, 'draw.tool.r');
  await canvas.click(at(192, 120));
  await expect(canvas.locator('[data-idx="0"]')).toHaveCount(1);
  const bar = page.locator('.draw-context .to-context');
  if (touch) await canvas.tap(at(600, 380));
  else await canvas.click(at(600, 380));
  await expect(bar).toBeHidden();
  if (touch) await canvas.tap(at(240, 144));
  else await canvas.click(at(240, 144));
  await expect(bar).toBeVisible();
  const r = (await bar.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(width);
  // The bar is under the shape, or above it where there is no room below, and does not cover it.
  const shape = (await canvas.locator('[data-idx="0"]').boundingBox())!;
  expect(r.y >= shape.y + shape.height - 1 || r.y + r.height <= shape.y + 1).toBe(true);
  // The bar's Edit the words opens the text on the shape, with the focus at once.
  const edit = bar.getByRole('button', { name: 'Edit text' });
  if (touch) await edit.tap();
  else await edit.click();
  const words = page.locator('.draw-words .tx');
  await expect(words).toBeFocused();
  await page.keyboard.type('Hi there');
  await page.keyboard.press('Enter');
  await expect(words).toBeHidden();
  await expect(canvas.locator('[data-idx="0"] text')).toHaveText('Hi there');
  await expect(bar).toBeVisible();
  // The T tool and a tap make a text that is open for typing, with the focus. The mouse event after the touch must not
  // take it. On a phone the selected shape's bar covers the app's bar, so deselect it before using the bar's Text.
  if (touch) await canvas.tap(at(600, 380));
  await tapBar(page, 'draw.tool.t');
  if (touch) await canvas.tap(at(400, 300));
  else await canvas.click(at(400, 300));
  await expect(words).toBeFocused();
  await page.keyboard.type('Note');
  await page.keyboard.press('Enter');
  await expect(canvas.locator('[data-idx="1"] text')).toHaveText('Note');
  // With the text selected, Align in the bar centers it by touch as with a mouse, and shows it.
  const align = bar.getByRole('button', { name: 'Align: left' });
  if (touch) await align.tap();
  else await align.click();
  await expect(canvas.locator('[data-idx="1"] text')).toHaveAttribute('text-anchor', 'middle');
  await expect(bar.getByRole('button', { name: 'Align: center' })).toBeVisible();
  if (touch) await canvas.tap(at(240, 144));
  else await canvas.click(at(240, 144));
  await expect(bar).toBeVisible();
  if (!touch) {
    // A double click opens the text too, all selected. Escape collapses the selection, and again closes the text
    // unchanged.
    await canvas.dblclick(at(240, 144));
    await expect(words).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(words).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(words).toBeHidden();
    await expect(canvas.locator('[data-idx="0"] text')).toHaveText('Hi there');
  }
  const del = bar.getByRole('button', { name: 'Delete' });
  if (touch) await del.tap();
  else await del.click();
  await expect(canvas.locator('[data-idx]')).toHaveCount(1);
  await expect(bar).toBeHidden();
  expect(errors).toEqual([]);
});

test('touch: two taps on a shape edit its text, and Undo restores a deleted shape', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/draw');
  const canvas = page.locator('svg.draw-canvas');
  await expect(canvas).toBeVisible();
  const touch = !!info.project.use.hasTouch;
  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number) => ({ position: { x: (x / 640) * box.width, y: (y / 400) * box.height } });
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  if (touch) await canvas.tap(at(600, 380));
  const hit = (x: number, y: number) => (touch ? canvas.tap(at(x, y)) : canvas.click(at(x, y)));
  await tapBar(page, 'draw.tool.r');
  await hit(192, 120);
  await expect(canvas.locator('[data-idx="0"]')).toHaveCount(1);
  // While the drawing fits, a finger on the empty canvas draws the marquee and does not pan.
  expect(await canvas.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
  expect(await canvas.locator('[data-idx="0"]').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
  const words = page.locator('.draw-words .tx');
  if (touch) {
    // Two taps on the shape (touch gives no dblclick) open its text with the focus.
    await hit(240, 144);
    await hit(240, 144);
    await expect(words).toBeFocused();
    await page.keyboard.type('Tapped');
    await page.keyboard.press('Enter');
    await expect(canvas.locator('[data-idx="0"] text')).toHaveText('Tapped');
  } else {
    await canvas.dblclick(at(240, 144));
    await expect(words).toBeFocused();
    await page.keyboard.press('Escape');
  }
  const bar = page.locator('.draw-context .to-context');
  await expect(bar).toBeVisible();
  const del = bar.getByRole('button', { name: 'Delete' });
  if (touch) await del.tap();
  else await del.click();
  await expect(canvas.locator('[data-idx]')).toHaveCount(0);
  const undo = page.locator('to-draw-editor to-bar').getByRole('button', { name: 'Undo' });
  if (touch) await undo.tap();
  else await undo.click();
  await expect(canvas.locator('[data-idx]')).toHaveCount(1);
  await expect(canvas.locator('.handle').first()).toBeVisible();
  await expect(bar).toBeVisible();
  expect(errors).toEqual([]);
});

test('the turn handle turns a shape, and a drag with Select selects shapes in a box', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/draw');
  const canvas = page.locator('svg.draw-canvas');
  await expect(canvas).toBeVisible();
  const touch = !!info.project.use.hasTouch;
  const box = (await canvas.boundingBox())!;
  const at = (x: number, y: number) => ({ position: { x: (x / 640) * box.width, y: (y / 400) * box.height } });
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts), so tap the canvas first.
  if (touch) await canvas.tap(at(600, 380));
  const hit = (x: number, y: number) => (touch ? canvas.tap(at(x, y)) : canvas.click(at(x, y)));
  // Two rectangles, 96 by 48, at (96, 120) and (320, 120).
  for (const x of [96, 320]) {
    // On a phone the first is selected and its bar covers the app's bar, so deselect it before using the bar's
    // Rectangle.
    if (touch && x !== 96) await hit(600, 380);
    await tapBar(page, 'draw.tool.r');
    await hit(x, 120);
  }
  await expect(canvas.locator('[data-idx]')).toHaveCount(2);
  // The second is selected. Its round handle is above the middle of its top, and is the topmost element there.
  const rotor = canvas.locator('.rotor circle:not(.rotor-hit)');
  await expect(rotor).toHaveCount(1);
  const r = (await rotor.boundingBox())!;
  const [rx, ry] = [r.x + r.width / 2, r.y + r.height / 2];
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.rotor'), [rx, ry])).toBe(true);
  if (touch) expect((await canvas.locator('.rotor-hit').boundingBox())!.width).toBeGreaterThanOrEqual(43);
  // Dragged to the right of the shape's center: a quarter turn, in the link.
  const c = [box.x + (368 / 640) * box.width, box.y + (144 / 400) * box.height];
  await page.mouse.move(rx, ry);
  await page.mouse.down();
  await page.mouse.move(c[0] + 60, c[1], { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (document.querySelector('to-draw-editor') as HTMLElement & { value: string }).value)).toContain('| Rot\n');
  // A drag from the empty top left around both selects both, and the bar acts on both.
  await page.evaluate(
    ([x0, y0, x1, y1]) => {
      const svg = document.querySelector('svg.draw-canvas')!;
      const send = (type: string, x: number, y: number) =>
        (type === 'pointerdown' ? (document.elementFromPoint(x, y) ?? svg) : svg).dispatchEvent(
          new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }),
        );
      send('pointerdown', x0, y0);
      for (let i = 1; i <= 5; i++) send('pointermove', x0 + ((x1 - x0) * i) / 5, y0 + ((y1 - y0) * i) / 5);
      send('pointerup', x1, y1);
    },
    [box.x + 4, box.y + 4, box.x + (480 / 640) * box.width, box.y + (260 / 400) * box.height],
  );
  await expect(canvas.locator('rect[stroke-dasharray="4 3"]')).toHaveCount(2);
  const bar = page.locator('.draw-context .to-context');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Join two shapes' })).toBeVisible();
  expect(errors).toEqual([]);
});
