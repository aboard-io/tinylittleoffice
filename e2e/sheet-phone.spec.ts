/**
 * The Spreadsheet on a phone (WebKit, 390 by 844, touch). Whether a tap scrolls the page and how tall the bar is need
 * the real layout of a phone's engine. Run alone:
 *
 * npx playwright test e2e/sheet-phone.spec.ts --project=phone --workers=1
 */
import { test, expect } from '@playwright/test';
import { link } from './link.ts';

test('on a phone, tapping cells does not scroll the page or move the bar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/sheet');
  const cell = (ref: string) => page.getByRole('textbox', { name: ref, exact: true });
  await expect(cell('A1')).toBeVisible();
  const measure = () =>
    page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('to-sheet-editor to-bar')!;
      const tops = new Set([...bar.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round((el as HTMLElement).getBoundingClientRect().top)));
      return {
        bar: Math.round(bar.getBoundingClientRect().height / (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)),
        rows: tops.size,
        pageTop: document.scrollingElement!.scrollTop,
        zoom: window.visualViewport?.scale ?? 1,
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
  const first = await measure();
  // Ten cells, some of them typed in: a range, a formula, and a cell that shows its formula again.
  const taps = ['A1', 'B2', 'C3', 'A4', 'B5', 'C6', 'A7', 'B8', 'C9', 'A10'];
  const seen: { bar: number; rows: number; pageTop: number }[] = [];
  for (const [i, ref] of taps.entries()) {
    await cell(ref).tap();
    if (i < 3) await cell(ref).fill(i === 2 ? '=A1+B2' : String((i + 1) * 10));
    if (i === 4) await page.keyboard.press('Shift+ArrowDown');
    const m = await measure();
    seen.push({ bar: m.bar, rows: m.rows, pageTop: m.pageTop });
  }
  await cell('C3').tap();
  await expect(page.getByLabel('Formula')).toHaveValue('=A1+B2');
  await expect(page.locator('.ref[aria-label="Selected cells"]')).toHaveText('C3');
  await expect.poll(() => link(page)).toMatch(/#\/b2\/sheet\/[wv]/);
  const last = await measure();
  test.info().annotations.push({ type: 'measured', description: JSON.stringify({ first, last, seen }) });
  // The page has not moved, the bar is one row, as tall as at the start and at most 56px, and nothing is wider than the
  // screen.
  expect(seen.map((s) => s.pageTop)).toEqual(taps.map(() => 0));
  expect(last.pageTop).toBe(0);
  expect(new Set([first.bar, last.bar, ...seen.map((s) => s.bar)]).size).toBe(1);
  expect(first.bar).toBeLessThanOrEqual(56);
  expect([first.rows, last.rows, ...seen.map((s) => s.rows)]).toEqual([1, 1, ...taps.map(() => 1)]);
  expect(last.zoom).toBe(1);
  expect(last.wide).toBeLessThanOrEqual(0);
  // The text in all fields is 16px or more, because Safari zooms in on smaller fields.
  const smallInputs = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('to-sheet-editor input')]
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => `${el.getAttribute('aria-label') ?? el.className}: ${getComputedStyle(el).fontSize}`),
  );
  expect(smallInputs).toEqual([]);
  // A column's menu opens on the screen. Escape closes it and focuses the column's head.
  await page.getByRole('button', { name: /^Column C:/ }).tap();
  const menu = page.locator('.sheet-colmenu [role=menu]');
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: /^Column C:/ })).toBeFocused();
  expect(errors).toEqual([]);
});

test("touch: cells, rows, checkboxes, a range's bar and Undo work by taps", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/sheet');
  const cell = (ref: string) => page.getByRole('textbox', { name: ref, exact: true });
  await cell('A1').tap();
  await cell('A1').fill('Rent');
  await cell('B1').tap();
  await cell('A1').tap();
  // The tap selected the cell's text, so typing replaces it.
  await page.keyboard.type('Food');
  await expect(cell('A1')).toHaveValue('Food');
  const sizes = await page.evaluate(() => {
    const h = (sel: string) => document.querySelector<HTMLElement>(sel)!.getBoundingClientRect().height;
    const fill = document.querySelector<HTMLElement>('table.sheet td .fill')!;
    const hit = getComputedStyle(fill, '::before');
    return {
      head: h('table.sheet .col-head'),
      row: h('table.sheet .row-num'),
      fill: fill.getBoundingClientRect().width - 2 * parseFloat(hit.left),
      touch: getComputedStyle(document.querySelector('table.sheet td input')!).touchAction,
    };
  });
  expect(sizes.head).toBeGreaterThanOrEqual(44);
  expect(sizes.row).toBeGreaterThanOrEqual(44);
  expect(sizes.fill).toBeGreaterThanOrEqual(44);
  expect(sizes.touch).toBe('manipulation');
  // A range (a row number selects its row): the bar shows Copy, Cut, Paste and Clear, on the screen.
  await page.getByRole('button', { name: 'Row 1: insert or delete rows' }).tap();
  await page.keyboard.press('Escape');
  const bar = page.locator('.sheet-context .to-context');
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await bar.getByRole('button', { name: 'Clear cells' }).tap();
  await expect(cell('A1')).toHaveValue('');
  // Undo from the bar restores it. On a phone the range's bar takes the place of the app's bar (docked in
  // kit/ui/context.ts), so tap a cell first to deselect the range.
  await cell('A2').tap();
  await expect(bar).toBeHidden();
  await page.locator('to-bar.sheet-bar').getByRole('button', { name: 'Undo' }).tap();
  await expect(cell('A1')).toHaveValue('Food');
  // Column C has checkboxes. A tap on C1 ticks it, and no keyboard opens, because the cell does not take the focus.
  await page.getByRole('button', { name: /^Column C:/ }).tap();
  await page.locator('.sheet-colmenu [role=menu]').getByText('Checkbox', { exact: true }).tap();
  await page.getByRole('button', { name: 'Check C1', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Check C1', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(cell('C1')).not.toBeFocused();
  expect(errors).toEqual([]);
});

test('on a phone, row numbers are narrow, checkboxes large, and options have a caret', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/sheet');
  const cell = (ref: string) => page.getByRole('textbox', { name: ref, exact: true });
  await expect(cell('A1')).toBeVisible();
  // The column of row numbers is as wide as two digits and 8px, with no shading or lines. The column heads can be
  // touched over 44px.
  const look = await page.evaluate(() => {
    const th = document.querySelector<HTMLElement>('table.sheet th.row')!;
    const head = document.querySelector<HTMLElement>('table.sheet thead tr:first-child th')!;
    const surface = getComputedStyle(document.querySelector('.sheet-scroll')!).backgroundColor;
    const quiet = (el: HTMLElement) => getComputedStyle(el).backgroundColor === surface && getComputedStyle(el).borderRightWidth === '0px' && getComputedStyle(el).borderBottomWidth === '0px';
    return {
      base: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16,
      side: th.getBoundingClientRect().width,
      head: document.querySelector<HTMLElement>('table.sheet .col-head')!.getBoundingClientRect().height,
      quiet: quiet(th) && quiet(head),
    };
  });
  // It is 30px at the size of 100%, drawn 1.3 times that (BASE in kit/ui/zoom.ts). src/apps/sheet/tests/editor.test.ts
  // measures it exactly.
  expect(look.side).toBeLessThanOrEqual(30 * look.base);
  expect(look.head).toBeGreaterThanOrEqual(44);
  expect(look.quiet).toBe(true);
  // Column B has checkboxes: a 24px box (at the size of 100%) in a cell large enough to touch. A tap ticks it, and no
  // keyboard opens.
  await page.getByRole('button', { name: /^Column B:/ }).tap();
  await page.locator('.sheet-colmenu [role=menu]').getByText('Checkbox', { exact: true }).tap();
  const tick = page.getByRole('button', { name: 'Check B1', exact: true });
  expect((await tick.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const box = (await tick.locator('.box').boundingBox())!;
  expect([box.width, box.height].map((x) => Math.round(x / look.base))).toEqual([24, 24]);
  await tick.tap();
  await expect(tick).toHaveAttribute('aria-pressed', 'true');
  await expect(cell('B1')).not.toBeFocused();
  // Column C has options: its values are offered, and a tap on a cell's caret opens them.
  await page.getByRole('button', { name: /^Column C:/ }).tap();
  await page.locator('.sheet-colmenu [role=menu]').getByText('Option', { exact: true }).tap();
  // An input with a list has the role combobox.
  const option = (ref: string) => page.getByRole('combobox', { name: ref, exact: true });
  await option('C1').tap();
  await option('C1').fill('GOOD');
  await option('C2').tap();
  await option('C2').fill('BAD');
  const caret = page.getByRole('button', { name: 'Choices for C3', exact: true });
  expect((await caret.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await caret.tap();
  await expect(option('C3')).toBeFocused();
  const offered = await option('C3').evaluate((el) => [...(el as HTMLInputElement).list!.options].map((o) => o.value));
  expect(offered).toEqual(['GOOD', 'BAD']);
  expect(errors).toEqual([]);
});

test('on a phone, Money asks for its currency in a dialog, and the cells show it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/b2/sheet');
  const cell = (ref: string) => page.getByRole('textbox', { name: ref, exact: true });
  await cell('B1').tap();
  await cell('B1').fill('1200');
  await cell('A1').tap();
  await page.getByRole('button', { name: /^Column B:/ }).tap();
  await page.locator('.sheet-colmenu [role=menu]').getByText('Money', { exact: true }).tap();
  const field = page.getByRole('combobox', { name: 'Currency' });
  await expect(field).toBeVisible();
  const box = (await page.locator('.to-currency-dialog dialog').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await field.fill('£');
  await page.getByRole('button', { name: 'OK' }).tap();
  await expect(field).toBeHidden();
  await expect(cell('B1')).toHaveValue('£1,200.00');
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  expect(errors).toEqual([]);
});

/**
 * iOS with the keyboard open: the layout viewport stays as tall as the screen (844) and the visual viewport shrinks to
 * about 508, with a `resize` on `visualViewport`, the only event that <to-chrome> uses. `kb(true)` opens the keyboard
 * and `kb(false)` closes it.
 */
const KEYBOARD = () => {
  let up = false;
  const vv = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperties(vv, { width: { get: () => innerWidth }, height: { get: () => (up ? 508 : innerHeight) } });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  (window as unknown as { kb: (up: boolean) => void }).kb = (to) => {
    up = to;
    vv.dispatchEvent(new Event('resize'));
  };
};

test('with the keyboard up, the current cell is visible and gets the right keyboard', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(KEYBOARD);
  await page.goto('/#/b2/sheet');
  const cell = (ref: string) => page.getByRole('textbox', { name: ref, exact: true });
  await expect(cell('A1')).toBeVisible();
  const rows = Array.from({ length: 12 }, (_, i) => `Thing ${i + 1} | ${(i + 1) * 10}`).join('\n');
  await page.evaluate((t) => ((document.querySelector('to-sheet-editor') as HTMLElement & { value: string }).value = t), `Item | Cost:money\n--- | ---\n${rows}\n`);
  await expect(cell('B1')).toHaveValue('$10.00');
  // Tap a cell further down in the money column, and then the keyboard opens.
  await cell('B6').tap();
  await page.evaluate(() => (window as unknown as { kb: (up: boolean) => void }).kb(true));
  await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('to-chrome')!.getBoundingClientRect().height))).toBe(508);
  await expect(page.locator('to-chrome')).not.toHaveAttribute('gliding', '');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const at = await page.evaluate(() => {
    const r = (el: Element | null) => el && el.getBoundingClientRect();
    const head = document.querySelector('.to-header');
    const bar = r(document.querySelector('to-sheet-editor to-bar.sheet-bar'))!;
    const letters = r(document.querySelector('table.sheet thead tr:first-child th'))!;
    const names = r(document.querySelector('table.sheet thead tr.names'));
    const td = r(document.activeElement!.closest('td'))!;
    const scroll = r(document.querySelector('.sheet-scroll'))!;
    return {
      header: head ? getComputedStyle(head).display : 'none',
      bar: { top: bar.top, bottom: bar.bottom },
      letters: { top: letters.top, bottom: letters.bottom, h: letters.height },
      names: names ? names.height : 0,
      cell: { top: td.top, bottom: td.bottom },
      scroll: { top: scroll.top, bottom: scroll.bottom },
      fx: r(document.querySelector('.sheet-fx .fx'))!.right,
      burger: r(document.querySelector('.to-burger'))!.left,
      active: document.activeElement!.getAttribute('aria-label'),
      vv: window.visualViewport!.height,
    };
  });
  test.info().annotations.push({ type: 'measured', description: JSON.stringify(at) });
  expect(at.active).toBe('B6');
  expect(at.header).toBe('none');
  // The menu button is at the end of the formula strip and does not cover its field.
  expect(at.fx).toBeLessThanOrEqual(at.burger);
  // The column heads: only the letters, in one line, inside the visible window.
  expect(at.names).toBe(0);
  expect(at.letters.top).toBeGreaterThanOrEqual(0);
  expect(at.letters.bottom).toBeLessThanOrEqual(at.bar.top);
  // The current cell is below the heads and above the bar, which is above the keyboard.
  expect(at.cell.top).toBeGreaterThanOrEqual(at.letters.bottom - 1);
  expect(at.cell.bottom).toBeLessThanOrEqual(at.bar.top + 1);
  expect(at.bar.bottom).toBeLessThanOrEqual(at.vv + 0.5);
  // At least three rows of cells are visible between the heads and the bar.
  expect(at.bar.top - at.letters.bottom).toBeGreaterThanOrEqual(3 * (at.cell.bottom - at.cell.top));
  // A money cell asks for the number keyboard. After = is typed it asks for letters.
  await expect(cell('B6')).toHaveAttribute('inputmode', 'decimal');
  await expect(cell('A6')).toHaveAttribute('inputmode', 'text');
  await page.keyboard.type('=');
  await expect(cell('B6')).toHaveAttribute('inputmode', 'text');
  await page.keyboard.type('B1*2');
  await page.keyboard.press('Enter');
  await expect(cell('B7')).toBeFocused();
  await expect(cell('B7')).toHaveAttribute('inputmode', 'decimal');
  // ABC / 123: letters for this cell, and for the next one in the column during this visit.
  const toggle = page.getByRole('button', { name: 'Letters keyboard' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(cell('B7')).toHaveAttribute('inputmode', 'text');
  await expect(cell('B7')).toBeFocused();
  await cell('B8').tap();
  await expect(cell('B8')).toHaveAttribute('inputmode', 'text');
  await toggle.tap();
  await expect(cell('B8')).toHaveAttribute('inputmode', 'decimal');
  await expect(cell('B6')).toHaveAttribute('title', '=B1*2');
  // With the keyboard closed and the cell deselected, the header and the column names are back.
  await page.evaluate(() => (window as unknown as { kb: (up: boolean) => void }).kb(false));
  await page.locator('.sheet-fx .ref').tap();
  await expect(page.locator('.to-header')).toBeVisible();
  await expect(page.locator('table.sheet thead tr.names')).toBeVisible();
  expect(errors).toEqual([]);
});
