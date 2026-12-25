/**
 * The Diagram Maker on the built site, on a desktop (Chromium) and at iPhone size (WebKit): a tap on the empty picture
 * makes the first idea, typing writes it in the picture and the link, and Enter makes a branch. The bar is one row,
 * nothing is wider than the screen, and axe finds nothing. Run alone:
 *
 * PW_PORT=4192 npx playwright test e2e/diagram.spec.ts --workers=1
 *
 * By touch on a phone: a tap on an item opens its text with the focus at once, so that the keyboard opens, with the
 * context bar under it and no selection bubble. A tap elsewhere closes the text.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { link } from './link.ts';

/** Enter after a new item offers the next one as a ghost with the focus. Typing makes it real (docs/editing.md). */
async function enterNext(page: Page, words: string) {
  await page.keyboard.press('Enter');
  await expect(page.locator('.dg-pic g.dg-thing.ghost')).toBeFocused();
  await page.keyboard.type(words);
  await expect(page.locator('to-text.dg-words .tx')).toBeFocused();
}

test('the first idea and a branch are typed on the picture', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/diagram');
  const wrap = page.locator('to-diagram-editor .dg-wrap');
  await expect(wrap).toBeVisible();
  const measure = () =>
    page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('to-diagram-editor to-bar')!;
      const tops = new Set([...bar.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round((el as HTMLElement).getBoundingClientRect().top)));
      return { rows: tops.size, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
  expect(await measure()).toEqual({ rows: 1, wide: 0 });
  await wrap.click({ position: { x: 40, y: 40 } });
  const line = page.locator('to-text.dg-words .tx');
  await expect(line).toBeVisible();
  await line.pressSequentially('Launch');
  await expect.poll(() => link(page)).toMatch(/#\/b2\/diagram\/[wv]/);
  await expect(page.locator('.dg-pic g.dg-thing')).toHaveCount(1);
  await enterNext(page, 'Pricing');
  await expect(page.locator('.dg-pic g.dg-thing[aria-label="Pricing"]')).toHaveCount(1);
  await line.press('Escape');
  await expect(page.locator('to-text.dg-words')).toBeHidden();
  expect((await measure()).wide).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).disableRules(['meta-viewport']).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
});

test('on a phone, a tap on an item opens its text and its context bar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/diagram');
  await page.locator('to-diagram-editor .dg-wrap').tap({ position: { x: 40, y: 40 } });
  const line = page.locator('to-text.dg-words .tx');
  await line.pressSequentially('Launch');
  await enterNext(page, 'Pricing');
  // A tap elsewhere keeps the text and closes it.
  await page.locator('.dg-hint').tap();
  await expect(page.locator('to-text.dg-words')).toBeHidden();
  const pricing = page.locator('.dg-pic g.dg-thing[aria-label="Pricing"]');
  await pricing.tap();
  // The tap focused the text, on the item itself. WebKit shows no keyboard here, but the focus is what opens it.
  await expect(line).toBeFocused();
  const [w, g] = [(await page.locator('to-text.dg-words').boundingBox())!, (await pricing.boundingBox())!];
  expect(Math.abs(w.y + w.height / 2 - (g.y + g.height / 2))).toBeLessThan(g.height / 2);
  expect(Math.abs(w.x + w.width / 2 - (g.x + g.width / 2))).toBeLessThan(g.width / 2);
  const bar = page.locator('to-context.dg-context .to-context');
  await expect(bar).toBeVisible();
  const b = (await bar.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  for (const h of await bar.locator('button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.tx-bubble .to-context:popover-open')).toHaveCount(0);
  await bar.getByRole('button', { name: 'Duplicate' }).tap();
  await expect(page.locator('.dg-pic g.dg-thing[aria-label="Pricing"]')).toHaveCount(2);
  const value = () => page.evaluate(() => (document.querySelector('to-diagram-editor') as HTMLElement & { value: string }).value);
  expect(await value()).toBe('- Launch\n  - Pricing\n  - Pricing\n');
  await page.locator('.dg-pic g.dg-thing[aria-label="Launch"]').tap();
  await bar.getByRole('button', { name: 'Copy' }).tap();
  await bar.getByRole('button', { name: 'Paste' }).tap();
  await expect.poll(value).toBe('- Launch\n  - Pricing\n  - Pricing\n  - Launch\n    - Pricing\n    - Pricing\n');
  // Bring out, by touch: the last idea moves from under the second Launch to be a branch of the first, with its text
  // still open.
  await page.locator('.dg-hint').tap();
  await page.locator('.dg-pic g.dg-thing[aria-label="Pricing"]').nth(3).tap();
  await bar.getByRole('button', { name: 'Outdent' }).tap();
  await expect.poll(value).toBe('- Launch\n  - Pricing\n  - Pricing\n  - Launch\n    - Pricing\n  - Pricing\n');
  await expect(line).toBeFocused();
  // A finger pans the picture. The browser does not zoom there, because a pinch zooms the picture itself
  // (kit/ui/pinch.ts).
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.dg-pic')!).touchAction)).toBe('pan-x pan-y');
  expect(errors).toEqual([]);
});

test("on a phone, an item's Join connects it to the next one tapped", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/diagram');
  // On a phone the bar shows only with the focus in the document (indoc in kit/ui/chrome.ts). Without a selection, the
  // kind is chosen in a row of the drawer's This document (kit/ui/drawer.ts).
  await page.getByRole('button', { name: 'Menu' }).tap();
  await page.getByRole('region', { name: 'This document' }).getByRole('button', { name: 'Mind map' }).tap();
  await page.locator('[popover]:popover-open [role^=menuitem]').getByText('Network').tap();
  await page.locator('to-diagram-editor .dg-wrap').tap({ position: { x: 40, y: 40 } });
  const line = page.locator('to-text.dg-words .tx');
  await expect(line).toBeFocused();
  await line.pressSequentially('Web');
  await enterNext(page, 'API');
  await page.locator('.dg-hint').tap();
  await expect(page.locator('to-text.dg-words')).toBeHidden();
  await page.locator('.dg-pic g.dg-thing[aria-label="Web"]').tap();
  // On a phone an open item's bar takes the place of the app's bar (docked in kit/ui/context.ts), so its Join is used.
  // After that the item closes, and the app's Join shows as pressed.
  const own = page.locator('to-context.dg-context .to-context').getByRole('button', { name: 'Join' });
  const r = (await own.boundingBox())!;
  expect(r.height).toBeGreaterThanOrEqual(44);
  await own.tap();
  const join = page.locator('to-diagram-editor to-bar').getByRole('button', { name: 'Join' });
  await expect(join).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.dg-pic g.dg-thing[aria-label="API"]').tap();
  const value = () => page.evaluate(() => (document.querySelector('to-diagram-editor') as HTMLElement & { value: string }).value);
  await expect.poll(value).toContain('~ Web -> API');
  await expect(join).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test("on a phone, two ideas of a mind map are joined, and the curve's text opens", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/diagram');
  await page.locator('to-diagram-editor .dg-wrap').tap({ position: { x: 40, y: 40 } });
  const line = page.locator('to-text.dg-words .tx');
  await expect(line).toBeFocused();
  await line.pressSequentially('Root');
  await enterNext(page, 'Left');
  await enterNext(page, 'Right');
  await page.locator('.dg-hint').tap();
  await expect(page.locator('to-text.dg-words')).toBeHidden();
  await page.locator('.dg-pic g.dg-thing[aria-label="Left"]').tap();
  // The item's own Join, in its bar, which replaces the app's bar on a phone.
  await page.locator('to-context.dg-context .to-context').getByRole('button', { name: 'Join' }).tap();
  const join = page.locator('to-diagram-editor to-bar').getByRole('button', { name: 'Join' });
  await expect(join).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.dg-pic g.dg-thing[aria-label="Right"]').tap();
  const value = () => page.evaluate(() => (document.querySelector('to-diagram-editor') as HTMLElement & { value: string }).value);
  await expect.poll(value).toContain('~ Left -- Right');
  const curve = page.locator('.dg-pic g.dg-thing.edge polyline[stroke-dasharray]');
  await expect(curve).toHaveCount(1);
  // A tap on the middle of the curve.
  const mid = await curve.evaluate((el) => {
    const pts = el
      .getAttribute('points')!
      .split(' ')
      .map((p) => p.split(',').map(Number));
    const [x, y] = pts[Math.floor(pts.length / 2)];
    const p = new DOMPoint(x, y).matrixTransform((el as SVGGraphicsElement).getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.touchscreen.tap(mid.x, mid.y);
  await expect(line).toBeFocused();
  await line.pressSequentially('rhymes');
  await expect.poll(value).toContain('~ Left -- Right: rhymes');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
});
