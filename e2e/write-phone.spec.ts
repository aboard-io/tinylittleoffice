/**
 * The Word Processor in real engines. In desktop Chromium and the phone's WebKit: arrow keys past a card, which use the
 * browser's own caret. On a phone (WebKit, 390 by 844, touch): selecting and deleting a table with its corner handle
 * and bar, a column's menu, and wide tables, which scroll in their own box. Run alone:
 *
 * PW_PORT=4310 npx playwright test e2e/write-phone.spec.ts --workers=1
 */
import { test, expect, type Page } from '@playwright/test';

/** Puts the caret in the text. It reaches the page a frame later in WebKit. */
async function caretAt(page: Page, block: number, offset: number) {
  await page.evaluate(
    ([b, o]) => {
      const el = document.querySelector('to-write-editor to-text') as HTMLElement & { sel: unknown };
      el.sel = { anchor: { block: b, offset: o }, focus: { block: b, offset: o } };
    },
    [block, offset],
  );
  await expect(page.locator('to-write-editor .tx')).toBeFocused();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
/** The block with the editor's caret, which follows the browser's caret at selectionchange, a moment after the key. */
const caretBlock = (page: Page) => page.evaluate(() => (document.querySelector('to-write-editor to-text') as HTMLElement & { sel: { focus: { block: number } } | null }).sel?.focus.block ?? -1);
async function open(page: Page, text: string) {
  await page.goto('/#/v1/write');
  const editor = page.locator('to-write-editor');
  await expect(editor.locator('to-text .tx')).toBeVisible();
  await page.evaluate((t) => ((document.querySelector('to-write-editor') as HTMLElement & { value: string }).value = t), text);
  await expect.poll(() => page.evaluate(() => (document.querySelector('to-write-editor to-text') as HTMLElement & { blocks: unknown[] }).blocks.length)).toBeGreaterThan(1);
  return {
    value: () => page.evaluate(() => (document.querySelector('to-write-editor') as HTMLElement & { value: string }).value),
  };
}

test('arrow keys move past a card to the text on its other side', async ({ page }) => {
  const doc = await open(page, 'Before\n\nA | B\n--- | ---\n1 | 2\n\nAfter\n');
  const after = page.locator('to-write-editor .tx > p').nth(1);
  await expect(after).toHaveText('After');
  // The caret is at the start of "After", then up over the table.
  await caretAt(page, 2, 0);
  await page.keyboard.press('ArrowUp');
  await expect.poll(() => caretBlock(page)).toBe(0);
  await page.keyboard.type('X');
  await expect.poll(async () => (await doc.value()).includes('X')).toBe(true);
  expect((await doc.value()).split('\n\n')).toEqual([expect.stringContaining('X'), 'A | B\n--- | ---\n1 | 2', 'After\n']);
  // And down over it from the end of "Before".
  await caretAt(page, 0, (await doc.value()).split('\n\n')[0].length);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => caretBlock(page)).toBe(2);
  await page.keyboard.type('Y');
  await expect.poll(async () => (await doc.value()).split('\n\n').at(-1)).toContain('Y');
  expect((await doc.value()).split('\n\n')[1]).toBe('A | B\n--- | ---\n1 | 2');
});

test('on a phone, a table is selected by its handle and deleted from its bar', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const doc = await open(page, 'Before\n\nWhat | Qty:number | Units | Price:money | Amount:money | Note\n--- | --- | --- | --- | --- | ---\nDesign | 12 | hours | 150 | =B1*D1 | first\n\nAfter\n');
  const table = page.locator('to-write-table');
  await expect(table.locator('textarea').first()).toBeVisible();
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  // A column's head: its menu opens on the screen.
  await table.locator('.wt-col').nth(1).tap();
  const colMenu = page.locator('to-menu.wt-colmenu [role=menu]');
  await expect(colMenu).toBeVisible();
  const box = (await colMenu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(colMenu).toBeHidden();
  // The handle can be touched over 44px, and a tap selects the table and shows the bar on the screen.
  const hand = table.locator('.wt-hand');
  const h = (await hand.boundingBox())!;
  expect(h.height).toBeGreaterThanOrEqual(44);
  await hand.tap();
  const bar = page.locator('to-context.write-cardbar .to-context');
  await expect(bar).toBeVisible();
  const b = (await bar.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(390);
  await bar.getByRole('button', { name: 'Delete', exact: true }).tap();
  await expect.poll(doc.value).toBe('Before\n\nAfter\n');
  await expect(bar).toBeHidden();
  expect(await wide()).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test("on a phone, a table column's menu sets Money and asks for its currency", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const doc = await open(page, 'Before\n\nItem | Cost\n--- | ---\nTea | 1200\n\nAfter\n');
  const table = page.locator('to-write-table');
  await expect(table.locator('textarea').first()).toBeVisible();
  await table.locator('.wt-col').nth(1).tap();
  const colMenu = page.locator('to-menu.wt-colmenu [role=menu]');
  await expect(colMenu).toBeVisible();
  await colMenu.getByText('Money', { exact: true }).tap();
  const field = page.getByRole('combobox', { name: 'Currency' });
  await expect(field).toBeVisible();
  const box = (await page.locator('.to-currency-dialog dialog').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  await field.fill('£');
  await page.getByRole('button', { name: 'OK', exact: true }).tap();
  await expect(field).toBeHidden();
  await expect.poll(doc.value).toContain('Item | Cost:money(£)\n');
  await table.locator('textarea').first().tap();
  await expect(table.getByRole('textbox', { name: 'B1', exact: true })).toHaveValue('£1,200.00');
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  expect(errors).toEqual([]);
});

test('on a phone, ":car" typed offers icons and emoji, and a tap inserts one', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const doc = await open(page, 'Drive\n\nSlowly\n');
  await caretAt(page, 0, 5);
  await page.keyboard.type(' :car');
  const list = page.locator('.to-complete:popover-open');
  const car = list.locator('[role="option"][data-value="🚗"]');
  await expect(car).toBeVisible({ timeout: 10_000 });
  const box = (await list.boundingBox())!;
  const vv = await page.evaluate(() => ({ top: visualViewport!.offsetTop, left: visualViewport!.offsetLeft, width: visualViewport!.width, height: visualViewport!.height }));
  expect(box.x).toBeGreaterThanOrEqual(vv.left);
  expect(box.x + box.width).toBeLessThanOrEqual(vv.left + vv.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(vv.top + vv.height + 0.5);
  await car.tap();
  await expect(list).toHaveCount(0);
  await expect.poll(() => doc.value()).toBe('Drive 🚗\n\nSlowly\n');
  await expect(page.locator('to-write-editor .tx')).toBeFocused();
});

test("on a phone, a table's cells wrap, and its heads break only between words", async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await open(page, 'Before\n\nQuestion | Drawing | Answer\n--- | --- | ---\nFirst, draw the water cycle and name its parts | Drawing | \n\nAfter\n');
  const table = page.locator('to-write-table');
  const first = table.getByRole('textbox', { name: 'A1', exact: true });
  await expect(first).toBeVisible();
  // The whole question is visible inside the cell, which is taller for it.
  const cell = await first.evaluate((el) => ({
    sw: el.scrollWidth,
    cw: el.clientWidth,
    sh: el.scrollHeight,
    ch: el.clientHeight,
    h: el.getBoundingClientRect().height,
    font: parseFloat(getComputedStyle(el).fontSize),
  }));
  expect(cell.sw).toBeLessThanOrEqual(cell.cw);
  expect(cell.sh).toBeLessThanOrEqual(cell.ch + 1);
  expect(cell.h).toBeGreaterThan(cell.font * 2);
  // Each word of a head is on one line.
  const heads = await table.locator('thead th').evaluateAll((ths) =>
    ths.flatMap((th) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(th, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        for (const m of n.textContent!.matchAll(/\S+/g)) {
          const r = document.createRange();
          r.setStart(n, m.index!);
          r.setEnd(n, m.index! + m[0].length);
          if (new Set([...r.getClientRects()].filter((b) => b.width > 0.5).map((b) => Math.round(b.top))).size > 1) out.push(m[0]);
        }
      return out;
    }),
  );
  expect(heads).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
