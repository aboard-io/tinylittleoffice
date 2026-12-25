// The Sheet editor in a real browser: typing in cells and the formula strip, column and row menus, blocks of cells,
// locks, column types, pointing formulas at cells, charts and the phone layout.
import { test, expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';
// Import the layers in the page's order (tokens, kit, apps), since the editor's styles are in the apps layer.
import '../../../styles.css';
import '../editor.ts';
import type { ToSheetEditor } from '../editor.ts';
import type { ToText } from '../../../kit/text/text.ts';
import { inBar, onInBar, tapBar, tick, until } from '../../../../test/browser/helpers.ts';
import { BASE, remScale } from '../../../kit/ui/zoom.ts';
/** Converts a length on the screen to stylesheet pixels, by the zoom at normal size (BASE in kit/ui/zoom.ts). */
const css = (px: number) => px / remScale();

const SHEET = 'Item | Cost:money\n--- | ---\nRent | 1200\nFood | 450\nTotal | =SUM(B1:B2)\n';
const MODEL =
  '---\nchart: sankey\nlock: C1:C2\n---\nFrom | To | Amount:number | Assumption:name | Value:number\n--- | --- | --- | --- | ---\nVisitors | Signups | =visitors*rate/100 | Visitors | 1000\nVisitors | Bounced | =visitors-C1 | Rate | 10\n';

async function editor(value = ''): Promise<{ el: ToSheetEditor; last: () => string | undefined; changes: string[] }> {
  document.body.innerHTML = '';
  // The editor goes inside a <main>, as in the shell, because the bar's margins assume its gutter.
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-sheet-editor') as ToSheetEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  return { el, changes, last: () => changes.at(-1) };
}
const cell = (el: HTMLElement, ref: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${ref}"]`)!;
const button = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
async function type(el: ToSheetEditor, input: HTMLInputElement, value: string) {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
}
/** Opens a menu from a button and picks the item with this text. */
async function pick(el: ToSheetEditor, opener: HTMLElement | string, words: string) {
  if (typeof opener === 'string') await tapBar(el, opener);
  else opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open:not(.to-context)'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open:not(.to-context) [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(words));
  if (!item) throw new Error(`no item ${words} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await el.updateComplete;
  await tick();
}

test('a blank sheet draws three columns, and typing in a cell makes the table', async () => {
  const { el, last, changes } = await editor();
  expect([...el.querySelectorAll('th .cl')].map((x) => x.textContent)).toEqual(['A', 'B', 'C']);
  expect(changes).toEqual([]);
  await type(el, cell(el, 'B2'), 'hello');
  expect(last()).toBe('ColA | ColB:number | ColC\n--- | --- | ---\n| |  |\n| | hello |\n');
  // The + shows a new column and focuses its cell in the current row. The column is written once something is typed in
  // it.
  button(el, 'Add a column').click();
  await el.updateComplete;
  expect([...el.querySelectorAll('th .cl')].map((x) => x.textContent)).toEqual(['A', 'B', 'C', 'D']);
  expect(changes).toHaveLength(1);
  await until(() => document.activeElement === cell(el, 'D2'));
  await type(el, cell(el, 'D1'), 'four');
  expect(last()).toBe('ColA | ColB:number | ColC | ColD\n--- | --- | --- | ---\n| |  |  | four\n| | hello |  |\n');
});

test('cells show values and the strip shows the formula', async () => {
  const { el, last } = await editor(SHEET);
  expect(cell(el, 'B3').value).toBe('$1,650.00');
  cell(el, 'B3').focus();
  await el.updateComplete;
  // The focused cell still shows its value, so that a screen reader reads it. The formula is in the strip and in the
  // cell's description, and in the cell after F2.
  expect(cell(el, 'B3').value).toBe('$1,650.00');
  expect(cell(el, 'B3').title).toContain('=SUM(B1:B2)');
  expect(el.querySelector<HTMLInputElement>('.sheet-fx .fx')!.value).toBe('=SUM(B1:B2)');
  key(cell(el, 'B3'), 'F2');
  await el.updateComplete;
  expect(cell(el, 'B3').value).toBe('=SUM(B1:B2)');
  expect(el.querySelector('[aria-label="Selected cells"]')!.textContent).toBe('B3');
  await type(el, cell(el, 'B2'), '500');
  expect(cell(el, 'B3').value).toBe('$1,700.00');
  cell(el, 'B2').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await el.updateComplete;
  await until(() => document.activeElement === cell(el, 'B3'));
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toBe(SHEET);
  el.dispatchEvent(new CustomEvent('docredo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('Food | 500');
});

test("a row's menu inserts and deletes rows, and formulas follow", async () => {
  const { el, last } = await editor(SHEET);
  await pick(el, button(el, 'Row 2: insert or delete rows'), 'above');
  expect(last()).toBe('Item | Cost:money\n--- | ---\nRent | 1200\n| |\nFood | 450\nTotal | =SUM(B1:B3)\n');
  await pick(el, button(el, 'Row 1: insert or delete rows'), 'Delete');
  expect(last()).toBe('Item | Cost:money\n--- | ---\n| |\nFood | 450\nTotal | =SUM(B1:B2)\n');
  // Closing the menu returns the focus to the row's button.
  const b = button(el, 'Row 1: insert or delete rows');
  b.focus();
  b.click();
  await until(() => !!document.querySelector('[popover]:popover-open:not(.to-context)'));
  document.querySelector<HTMLElement>('[popover]:popover-open:not(.to-context)')!.hidePopover();
  await tick();
  expect(document.activeElement).toBe(b);
});

test("a column's menu sets its type, sorts, adds and deletes", async () => {
  const { el, last } = await editor(SHEET);
  const head = (c: number) => el.querySelectorAll<HTMLButtonElement>('th .col-head')[c];
  const names = () => el.querySelectorAll<HTMLInputElement>('tr.names .cn');
  expect(names()[2].value).toBe('');
  expect(names()[2].placeholder).toBe('ColC');
  await pick(el, head(2), 'Date');
  expect(last()).toMatch(/^Item \| Cost:money \| Date:date\n/);
  expect(names()[2].value).toBe('Date');
  names()[2].value = 'Paid on';
  names()[2].dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(last()).toMatch(/^Item \| Cost:money \| Paid on:date\n/);
  await pick(el, head(1), 'High to low');
  expect(last()).toMatch(/\nRent \| 1200 \|\nFood \| 450 \|\nTotal \| =SUM\(B1:B2\) \|\n$/);
  await pick(el, head(1), 'Add a column after');
  expect([...el.querySelectorAll('th .cl')].map((x) => x.textContent)).toEqual(['A', 'B', 'C', 'D']);
  expect(last()).toMatch(/^Item \| Cost:money \| ColC \| Paid on:date\n/);
  await pick(el, head(2), 'Remove this column');
  expect([...el.querySelectorAll('th .cl')].map((x) => x.textContent)).toEqual(['A', 'B', 'C']);
  expect(last()).toMatch(/^Item \| Cost:money \| Paid on:date\n/);
});

test("Enter or Escape in a column's name focuses the column's first cell", async () => {
  const { el, last } = await editor(SHEET);
  const name = () => el.querySelectorAll<HTMLInputElement>('tr.names .cn')[1];
  const before = name().value;
  name().focus();
  await userEvent.keyboard('{Control>}a{/Control}Price{Escape}');
  await el.updateComplete;
  expect(name().value).toBe(before);
  expect(last()).toBeUndefined();
  expect(document.activeElement).toBe(cell(el, 'B1'));
  name().focus();
  await userEvent.keyboard('{Control>}a{/Control}Price{Enter}');
  await el.updateComplete;
  expect(last()).toMatch(/^Item \| Price:money\n/);
  expect(document.activeElement).toBe(cell(el, 'B1'));
});

test('Money asks for a currency, which is written in the head', async () => {
  const { el, last } = await editor(SHEET);
  const head = (c: number) => el.querySelectorAll<HTMLButtonElement>('th .col-head')[c];
  const field = () => document.querySelector<HTMLInputElement>('.to-currency-field');
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  // The field shows the column's current currency, here none, and suggests common ones.
  expect(field()!.value).toBe('');
  expect(field()!.placeholder).toBe('$');
  expect([...document.querySelectorAll(`#${field()!.getAttribute('list')} option`)].map((o) => (o as HTMLOptionElement).value)).toContain('GBP');
  field()!.value = 'pounds';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
  expect(document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.disabled).toBe(true);
  field()!.value = 'gbp';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
  document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.click();
  await until(() => (last() ?? '').startsWith('Item | Cost:money(GBP)\n'));
  await until(() => !field());
  await el.updateComplete;
  expect(cell(el, 'B2').value).toBe(new Intl.NumberFormat(undefined, { style: 'currency', currency: 'GBP' }).format(450));
  // Opened again the field holds GBP, and a symbol replaces it.
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  expect(field()!.value).toBe('GBP');
  field()!.value = '£';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.click();
  await until(() => (last() ?? '').startsWith('Item | Cost:money(£)\n'));
  await el.updateComplete;
  expect(cell(el, 'B2').value).toBe('£450.00');
  // Empty removes the currency.
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  field()!.value = '';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.click();
  await until(() => (last() ?? '').startsWith('Item | Cost:money\n'));
  await el.updateComplete;
  expect(cell(el, 'B2').value).toBe('$450.00');
  // Changing to another type drops the currency. Closing the dialog without OK leaves Money as it was.
  await pick(el, head(1), 'Number');
  expect(last()).toMatch(/^Item \| Cost:number\n/);
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  document.querySelector<HTMLButtonElement>('.to-currency-dialog .to-dialog-head button')!.click();
  await until(() => (last() ?? '').startsWith('Item | Cost:money\n'));
});

test('any column except the last can be deleted, and references to it become #REF', async () => {
  const { el, last } = await editor('Item | Cost:money | Twice:money\n--- | --- | ---\nRent | 1200 | =B1*2\nFood | 450 | =SUM(B1:B2)\n');
  const head = (c: number) => el.querySelectorAll<HTMLButtonElement>('th .col-head')[c];
  await pick(el, head(1), 'Remove this column');
  expect(last()).toBe('Item | Twice:money\n--- | ---\nRent | =#REF*2\nFood | =SUM(#REF)\n');
  // Three columns are still drawn. The third shows its letter and is not written.
  expect([...el.querySelectorAll('th .cl')].map((x) => x.textContent)).toEqual(['A', 'B', 'C']);
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toBe('Item | Cost:money | Twice:money\n--- | --- | ---\nRent | 1200 | =B1*2\nFood | 450 | =SUM(B1:B2)\n');
  expect(cell(el, 'C1').value).toBe('$2,400.00');
  // With one column left, deleting it is refused with a reason.
  await pick(el, head(0), 'Remove this column');
  await pick(el, head(0), 'Remove this column');
  expect(last()).toBe('| Twice:money |\n| --- |\n| =#REF*2 |\n| =SUM(#REF) |\n');
  head(0).click();
  await until(() => !!document.querySelector('[popover]:popover-open:not(.to-context)'));
  const remove = [...document.querySelectorAll<HTMLButtonElement>('[popover]:popover-open:not(.to-context) [role^=menuitem]')].find((x) => x.textContent!.includes('Remove this column'))!;
  expect(remove.disabled).toBe(true);
  expect(remove.textContent).toContain('A sheet needs at least one column');
  document.querySelector<HTMLElement>('[popover]:popover-open:not(.to-context)')!.hidePopover();
  await tick();
});

test("a model's named and locked cells work, and its Sankey is drawn", async () => {
  const { el, last } = await editor(MODEL);
  expect(cell(el, 'C1').value).toBe('100');
  expect(cell(el, 'C2').value).toBe('900');
  expect(el.querySelectorAll('.sheet-chart svg path')).toHaveLength(2);
  await type(el, cell(el, 'E2'), '20');
  expect(cell(el, 'C1').value).toBe('200');
  expect(cell(el, 'C1').readOnly).toBe(true);
  await type(el, cell(el, 'C1'), '5');
  expect(last()).toContain('=visitors*rate/100');
  // Inserting a row above moves the model and its lock down. Deleting it moves them back.
  await pick(el, button(el, 'Row 1: insert or delete rows'), 'above');
  expect(last()).toContain('lock: C2:C3');
  expect(cell(el, 'C2').readOnly).toBe(true);
  await pick(el, button(el, 'Row 1: insert or delete rows'), 'Delete');
  expect(last()).toContain('lock: C1:C2');
  cell(el, 'C1').focus();
  await el.updateComplete;
  expect(inBar(el, 'sheet.lock')!.textContent).toContain('Unlock these cells');
  expect(onInBar(el, 'sheet.lock')).toBe(true);
  await tapBar(el, 'sheet.lock');
  await el.updateComplete;
  expect(last()).not.toContain('lock:');
  await type(el, cell(el, 'C1'), '5');
  expect(last()).toContain('| 5 |');
  // The chart menu turns the chart off and on.
  await pick(el, 'sheet.chart', 'No chart');
  expect(last()).not.toContain('chart:');
  expect(el.querySelector('.sheet-chart')).toBeNull();
  await pick(el, 'sheet.chart', 'Bars');
  expect(last()).toContain('chart: bar');
});

test('a block of cells can be extended, cleared, filled, copied and pasted', async () => {
  const { el, last } = await editor(SHEET);
  const b1 = cell(el, 'B1');
  b1.focus();
  b1.select();
  b1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
  await el.updateComplete;
  expect(el.querySelector('[aria-label="Selected cells"]')!.textContent).toBe('B1:B2');
  await tapBar(el, 'sheet.filldown');
  await el.updateComplete;
  expect(last()).toContain('Food | 1200');
  // Pasted two rows down, a formula refers to cells two rows down.
  const b3 = cell(el, 'B3');
  b3.focus();
  await el.updateComplete;
  const data = new DataTransfer();
  b3.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true }));
  expect(data.getData('text/plain')).toBe('=SUM(B1:B2)');
  const b5 = cell(el, 'B5');
  b5.focus();
  await el.updateComplete;
  b5.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  await el.updateComplete;
  expect(last()).toContain('| | =SUM(B3:B4)');
  b1.focus();
  b1.select();
  b1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
  await el.updateComplete;
  b1.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  await el.updateComplete;
  expect(last()).toContain('Rent |\nFood |\n');
});

test('F4 makes a reference absolute, so filling down divides each row by the total', async () => {
  const { el, last } = await editor('Item | Cost:number | Share:percent\n--- | --- | ---\nRent | 60 |\nFood | 40 |\nTotal | =SUM(B1:B2) |\n');
  const c1 = cell(el, 'C1');
  await type(el, c1, '=B1/B3');
  c1.setSelectionRange(6, 6);
  key(c1, 'F4');
  await until(() => c1.value === '=B1/$B$3');
  key(c1, 'F4');
  await until(() => c1.value === '=B1/B$3');
  await until(() => c1.selectionStart === 7);
  const strip = el.querySelector<HTMLInputElement>('.sheet-fx .fx')!;
  strip.focus();
  strip.setSelectionRange(3, 3);
  key(strip, 'F4');
  await until(() => strip.value === '=$B$1/B$3');
  strip.setSelectionRange(3, 3);
  key(strip, 'F4');
  await until(() => strip.value === '=B$1/B$3');
  await type(el, strip, '=B1/B$3');
  cell(el, 'C1').focus();
  key(cell(el, 'C1'), 'ArrowDown', { shiftKey: true });
  await el.updateComplete;
  key(cell(el, 'C1'), 'd', { ctrlKey: true });
  await el.updateComplete;
  expect(last()).toContain('Rent | 60 | =B1/B$3\nFood | 40 | =B2/B$3\n');
  expect([cell(el, 'C1').value, cell(el, 'C2').value]).toEqual(['60%', '40%']);
});

test('at phone width the bar is one row and tapping cells does not scroll the page', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor(SHEET);
    const bar = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...bar.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    const h0 = bar.offsetHeight;
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // At the default size a phone is 300 stylesheet pixels wide. The grid's box fits the screen, and a wide grid
    // scrolls inside its box.
    const table = el.querySelector<HTMLElement>('table.sheet')!;
    const scroller = (() => {
      for (let x = table.parentElement; x && x !== el; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX)) return x;
      return null;
    })();
    expect(scroller).not.toBeNull();
    expect(scroller!.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    for (const tr of el.querySelectorAll<HTMLElement>('table.sheet thead tr')) {
      const heads = [...tr.querySelectorAll<HTMLElement>('th[scope=col]')].map((x) => x.getBoundingClientRect());
      expect(new Set(heads.map((h) => Math.round(h.top))).size).toBeLessThanOrEqual(1);
      for (let i = 1; i < heads.length; i++) expect(heads[i].left).toBeGreaterThanOrEqual(heads[i - 1].right - 1);
    }
    for (const ref of ['A1', 'B2', 'C3', 'A4', 'B5', 'C6', 'A7', 'B8', 'C9', 'A10']) {
      cell(el, ref).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      cell(el, ref).focus({ preventScroll: true });
      await el.updateComplete;
      expect(document.scrollingElement!.scrollTop).toBe(0);
      expect(bar.offsetHeight).toBe(h0);
    }
    const small = [...el.querySelectorAll<HTMLElement>('input')].filter((x) => parseFloat(getComputedStyle(x).fontSize) < 16);
    // Chromium reports a fine pointer here, so the 16px rule for coarse pointers does not apply. The WebKit phone spec
    // in e2e checks it.
    expect(small.length === 0 || !matchMedia('(pointer: coarse)').matches).toBe(true);
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- the editing keys all editors share ---------- */

const key = (target: HTMLElement, k: string, o: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o });
  target.dispatchEvent(e);
  return e;
};
const selected = (el: HTMLElement) => el.querySelector('[aria-label="Selected cells"]')!.textContent;
const contextBar = () => document.querySelector<HTMLElement>('.sheet-context .to-context')!;
const contextButton = (label: string) => contextBar().querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
async function block(el: ToSheetEditor, from: string, ...keys: string[]) {
  const a = cell(el, from);
  a.focus();
  a.select();
  for (const k of keys) key(a, k, { shiftKey: true });
  await el.updateComplete;
  return a;
}

test('Undo and Redo keep the focus and select the cells they changed', async () => {
  const { el, last } = await editor(SHEET);
  const tools = [...el.querySelectorAll<HTMLButtonElement>('to-bar.sheet-bar > button')];
  expect(tools.slice(-2).map((b) => b.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
  expect(button(el, 'Undo').disabled).toBe(true);
  const b1 = await block(el, 'B1', 'ArrowDown');
  key(b1, 'Delete');
  await el.updateComplete;
  expect(last()).toContain('Rent |\nFood |\n');
  // After moving elsewhere, Undo in the bar restores the block and selects it.
  await type(el, cell(el, 'A3'), 'Sum');
  focusOn(cell(el, 'A3'));
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  button(el, 'Undo').dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  button(el, 'Undo').click();
  button(el, 'Undo').click();
  await el.updateComplete;
  expect(last()).toBe(SHEET);
  await until(() => document.activeElement === cell(el, 'B1'));
  expect(selected(el)).toBe('B1:B2');
  button(el, 'Redo').click();
  await el.updateComplete;
  expect(last()).toContain('Rent |\nFood |\n');
});
function focusOn(input: HTMLInputElement) {
  input.focus();
}

test('cells copy as text and HTML, and paste from tables or an outline', async () => {
  const { el, last } = await editor(SHEET);
  const a1 = await block(el, 'A1', 'ArrowDown', 'ArrowRight');
  const data = new DataTransfer();
  a1.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
  expect(data.getData('text/plain')).toBe('Rent\t1200\nFood\t450');
  const html = data.getData('text/html');
  expect(html).toContain('<meta name="generator" content="TinyLittleOffice">');
  expect(html).toContain('<table><tr><th>Rent</th><th>$1,200.00</th></tr><tr><td>Food</td><td>$450.00</td></tr></table>');
  // A table from Write (our marker and TLO text): its column names become the first row.
  const paste = async (at: string, d: Record<string, string>) => {
    const target = cell(el, at);
    target.focus();
    await el.updateComplete;
    const dt = new DataTransfer();
    for (const [k, v] of Object.entries(d)) dt.setData(k, v);
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await el.updateComplete;
  };
  await paste('A5', {
    'text/plain': 'Who | Paid:money\n--- | ---\nAnn | 3\n',
    'text/html': '<meta name="generator" content="TinyLittleOffice"><table><tr><th>Who</th><th>Paid</th></tr><tr><td>Ann</td><td>3</td></tr></table>',
  });
  expect(last()).toContain('\nWho | Paid:money\nAnn | 3\n');
  // A table from another program.
  await paste('A8', { 'text/plain': 'x y', 'text/html': '<table><tr><td>x</td><td>y</td></tr><tr><td>1</td><td>2</td></tr></table>' });
  expect(last()).toContain('\nx | y\n1 | 2\n');
  // An outline's items, one to a row.
  await paste('C1', { 'text/plain': '- One\n  - Two\n', 'text/html': '<meta name="generator" content="TinyLittleOffice"><ul><li>One</li></ul>' });
  expect(last()).toMatch(/^Item \| Cost:money \| ColC\n--- \| --- \| ---\nRent \| 1200 \| One\nFood \| 450 \| Two\n/);
});

test('a block has a bar with Fill, Copy, Cut, Paste and Clear', async () => {
  const { el, last } = await editor(SHEET);
  const b1 = await block(el, 'B1', 'ArrowDown');
  await until(() => !!contextBar()?.matches(':popover-open'));
  expect([...contextBar().querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([
    'Fill down from the top row',
    'Fill right from the first column',
    'Copy',
    'Cut',
    'Paste',
    'Clear cells',
  ]);
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  contextButton('Copy').dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  contextButton('Cut').click();
  await el.updateComplete;
  expect(last()).toContain('Rent |\nFood |\n');
  expect(document.activeElement).toBe(b1);
  // When the system clipboard is refused, Paste uses the page's own copy and restores the cut cells.
  contextButton('Paste').click();
  await until(() => last() === SHEET);
  contextButton('Clear cells').click();
  await el.updateComplete;
  expect(last()).toContain('Rent |\nFood |\n');
  // One cell is not a block, so the bar goes away.
  key(b1, 'Escape');
  await el.updateComplete;
  await until(() => !contextBar().matches(':popover-open'));
});

test("Mod+A selects the cell's text, then the whole sheet", async () => {
  const { el } = await editor(SHEET);
  const a1 = cell(el, 'A1');
  a1.focus();
  await el.updateComplete;
  a1.setSelectionRange(1, 2);
  expect(key(a1, 'a', { ctrlKey: true }).defaultPrevented).toBe(false);
  a1.select();
  expect(key(a1, 'a', { ctrlKey: true }).defaultPrevented).toBe(true);
  await el.updateComplete;
  expect(selected(el)).toBe('A1:C3');
});

test('Escape in a cell or in the strip restores the old value', async () => {
  const { el, last } = await editor(SHEET);
  const b1 = cell(el, 'B1');
  await type(el, b1, '999');
  expect(last()).toContain('Rent | 999');
  expect(key(b1, 'Escape').defaultPrevented).toBe(true);
  await el.updateComplete;
  expect(last()).toBe(SHEET);
  expect(document.activeElement).toBe(b1);
  const fx = el.querySelector<HTMLInputElement>('.sheet-fx .fx')!;
  fx.focus();
  fx.value = '7';
  fx.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(last()).toContain('Rent | 7');
  key(fx, 'Escape');
  await el.updateComplete;
  expect(last()).toBe(SHEET);
  await until(() => document.activeElement === b1);
});

test('Enter in the strip goes down, Shift+Enter up, and Mod+Enter stays', async () => {
  const { el } = await editor(SHEET);
  cell(el, 'B2').focus();
  await el.updateComplete;
  const fx = el.querySelector<HTMLInputElement>('.sheet-fx .fx')!;
  fx.focus();
  key(fx, 'Enter', { shiftKey: true });
  await until(() => document.activeElement === cell(el, 'B1'));
  fx.focus();
  key(fx, 'Enter');
  await until(() => document.activeElement === cell(el, 'B2'));
  const b2 = cell(el, 'B2');
  b2.setSelectionRange(1, 1);
  expect(key(b2, 'Enter', { ctrlKey: true }).defaultPrevented).toBe(true);
  await el.updateComplete;
  await tick();
  expect(document.activeElement).toBe(b2);
  expect([b2.selectionStart, b2.selectionEnd]).toEqual([0, b2.value.length]);
});

test('Tab goes to the next cell across rows without scrolling the page', async () => {
  const { el } = await editor(SHEET);
  const b1 = cell(el, 'B1');
  b1.focus();
  expect(key(b1, 'Tab').defaultPrevented).toBe(true);
  await until(() => document.activeElement === cell(el, 'C1'));
  key(cell(el, 'C1'), 'Tab');
  await until(() => document.activeElement === cell(el, 'A2'));
  key(cell(el, 'A2'), 'Tab', { shiftKey: true });
  await until(() => document.activeElement === cell(el, 'C1'));
  // At A1, Shift+Tab leaves the grid, so the focus is not trapped.
  const a1 = cell(el, 'A1');
  a1.focus();
  expect(key(a1, 'Tab', { shiftKey: true }).defaultPrevented).toBe(false);
});

test('a formula cell shows its value at the moment it gets the focus', async () => {
  const { el } = await editor(SHEET);
  // The cell's content at the moment of focus, which is when a screen reader reads it, before the next render.
  const reached: string[] = [];
  el.addEventListener('focusin', (e) => reached.push(`${(e.target as HTMLInputElement).getAttribute('aria-label')} ${(e.target as HTMLInputElement).value}`));
  const b3 = cell(el, 'B3');
  const from = async (start: string, k: string, o: KeyboardEventInit = {}) => {
    cell(el, start).focus();
    await el.updateComplete;
    reached.length = 0;
    key(cell(el, start), k, o);
    await until(() => document.activeElement === b3);
    await el.updateComplete;
    expect(reached).toEqual(['B3 $1,650.00']);
    expect(b3.value).toBe('$1,650.00');
    expect(b3.title).toBe('=SUM(B1:B2)');
  };
  await from('B2', 'ArrowDown');
  await from('A3', 'Tab');
  await from('C3', 'Tab', { shiftKey: true });
});

test('Alt+Up and Down move rows, and formulas follow', async () => {
  const { el, last } = await editor(SHEET);
  const a2 = cell(el, 'A2');
  a2.focus();
  expect(key(a2, 'ArrowUp', { altKey: true }).defaultPrevented).toBe(true);
  await el.updateComplete;
  expect(last()).toBe('Item | Cost:money\n--- | ---\nFood | 450\nRent | 1200\nTotal | =SUM(B1:B2)\n');
  await until(() => document.activeElement === cell(el, 'A1'));
  await pick(el, button(el, 'Row 1: insert or delete rows'), 'Move down');
  expect(last()).toBe(SHEET);
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('\nFood | 450\nRent | 1200\n');
});

test("Mod+D fills down from the block's top row or the cell above", async () => {
  const { el, last } = await editor(SHEET);
  const b2 = cell(el, 'B2');
  b2.focus();
  await el.updateComplete;
  expect(key(b2, 'd', { ctrlKey: true }).defaultPrevented).toBe(true);
  await el.updateComplete;
  expect(last()).toContain('Food | 1200');
  expect(inBar(el, 'sheet.filldown')!.querySelector('kbd')!.textContent).toMatch(/Ctrl\+D|⌘D/);
  const a1 = await block(el, 'A1', 'ArrowDown', 'ArrowDown');
  key(a1, 'd', { ctrlKey: true });
  await el.updateComplete;
  expect(last()).toMatch(/\nRent \| 1200\nRent \| 1200\nRent \| =SUM/);
});

const bubble = (el: HTMLElement) => el.querySelector<HTMLElement>('.tx-bubble > .to-context');
test('a rich cell is edited as formatted text and written as Markdown', async () => {
  const { el, last } = await editor('Note:rich | B\n--- | ---\n**big** news | x\n');
  const a1 = el.querySelector<ToText>('to-text#c0_0')!;
  expect(a1).not.toBeNull();
  // It is drawn formatted, with no Markdown marks.
  expect(a1.tx.textContent).toBe('big news');
  expect(a1.tx.querySelector('strong, b')!.textContent).toBe('big');
  // It is one line, as tall as its neighbors, at any column width.
  expect(getComputedStyle(a1.tx.firstElementChild!).whiteSpace).toBe('pre');
  expect(a1.closest('td')!.clientHeight).toBe(cell(el, 'B1').closest('td')!.clientHeight);
  // When focused its text is selected. The strip shows plain text and is read-only.
  cell(el, 'B1').focus();
  cell(el, 'B1').setSelectionRange(0, 0);
  key(cell(el, 'B1'), 'ArrowLeft');
  await until(() => a1.hasFocus());
  await el.updateComplete;
  expect(a1.sel).toEqual({ anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 8 } });
  const fx = el.querySelector<HTMLInputElement>('.sheet-fx .fx')!;
  expect(fx.value).toBe('big news');
  expect(fx.readOnly).toBe(true);
  // Selecting text shows the bubble, and its Italic marks the text. The cell is written in the kernel's form.
  a1.sel = { anchor: { block: 0, offset: 4 }, focus: { block: 0, offset: 8 } };
  await until(() => !!bubble(el)?.matches(':popover-open'));
  bubble(el)!.querySelector<HTMLButtonElement>('[aria-label="Italic"]')!.click();
  await el.updateComplete;
  expect(last()).toBe('Note:rich | B\n--- | ---\n**big** *news* | x\n');
  // Mod+U works too.
  a1.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 3 } };
  await el.updateComplete;
  key(a1.tx, 'u', { ctrlKey: true });
  await el.updateComplete;
  expect(last()).toContain('**++big++** *news*');
  // One undo reverts the letters typed in this cell. The caret is placed as a click would, because typed letters take
  // the marks of the text before them.
  const words = [...a1.tx.querySelector('i')!.childNodes].find((n) => n.nodeType === Node.TEXT_NODE) as Text;
  document.getSelection()!.setBaseAndExtent(words, 4, words, 4);
  await until(() => a1.sel?.focus.offset === 8 && a1.sel.anchor.offset === 8);
  for (const ch of '!!') a1.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('*news!!* | x');
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('*news* | x');
  // The grid's keys: Right at the end goes to B1, Down to the next row, and Escape restores the cell.
  await until(() => a1.hasFocus());
  a1.sel = { anchor: { block: 0, offset: 8 }, focus: { block: 0, offset: 8 } };
  await el.updateComplete;
  expect(key(a1.tx, 'ArrowRight').defaultPrevented).toBe(true);
  await until(() => document.activeElement === cell(el, 'B1'));
  cell(el, 'B1').setSelectionRange(0, 0);
  key(cell(el, 'B1'), 'ArrowLeft');
  await until(() => a1.hasFocus());
  expect(key(a1.tx, 'ArrowDown').defaultPrevented).toBe(true);
  const a2 = el.querySelector<ToText>('to-text#c1_0')!;
  await until(() => a2.hasFocus());
  a2.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'z', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('\nz |');
  key(a2.tx, 'Escape');
  await el.updateComplete;
  expect(last()).not.toContain('\nz |');
  expect(a2.hasFocus()).toBe(true);
  // Enter goes down, Tab across.
  expect(key(a2.tx, 'Tab').defaultPrevented).toBe(true);
  await until(() => document.activeElement === cell(el, 'B2'));
  // In other cells the browser does not get the mark keys either.
  expect(key(cell(el, 'B2'), 'i', { ctrlKey: true }).defaultPrevented).toBe(true);
});

test('a tap or Space ticks a checkbox and opens no keyboard', async () => {
  const { el, last } = await editor('Task | Done:check\n--- | ---\nWrite | \nRead | x\n');
  const tickB1 = button(el, 'Check B1');
  expect(tickB1.getAttribute('aria-pressed')).toBe('false');
  const box = tickB1.querySelector<HTMLElement>('.box')!;
  const look = getComputedStyle(box);
  expect([css(box.getBoundingClientRect().width), css(box.getBoundingClientRect().height)].map(Math.round)).toEqual([24, 24]);
  // The border is 2px, or what the browser rounds that to at this zoom.
  expect(parseFloat(look.borderTopWidth)).toBeGreaterThan(1.5);
  expect(parseFloat(look.borderTopWidth)).toBeLessThanOrEqual(2);
  const ink = getComputedStyle(el).getPropertyValue('--to-ink').trim();
  const probe = document.createElement('i');
  probe.style.color = ink;
  el.append(probe);
  expect(look.borderTopColor).toBe(getComputedStyle(probe).color);
  probe.remove();
  expect(box.querySelector('svg')).toBeNull();
  // A ticked box has a thick check in the accent color.
  const check = button(el, 'Check B2').querySelector<SVGElement>('.box svg')!;
  expect(getComputedStyle(check).strokeWidth).toBe('4px');
  // The whole cell is the button, and its raw value is hidden.
  expect(tickB1.getBoundingClientRect().height).toBeCloseTo(tickB1.closest('td')!.clientHeight, 0);
  expect(getComputedStyle(cell(el, 'B1')).color).toBe('rgba(0, 0, 0, 0)');
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  tickB1.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  tickB1.click();
  await el.updateComplete;
  expect(last()).toContain('Write | x');
  expect(button(el, 'Check B1').getAttribute('aria-pressed')).toBe('true');
  expect(document.activeElement).not.toBe(cell(el, 'B1'));
  // Space ticks and unticks. The sheet keeps its own values for them ("x" or nothing).
  cell(el, 'B2').focus();
  expect(key(cell(el, 'B2'), ' ').defaultPrevented).toBe(true);
  await el.updateComplete;
  expect(last()).toBe('Task | Done:check\n--- | ---\nWrite | x\nRead |\n');
});

test('row numbers are as narrow as they can be, and heads have no shading', async () => {
  const { el } = await editor(SHEET);
  const side = () => el.querySelector<HTMLElement>('th.row')!.getBoundingClientRect().width;
  // Thirty rows need two digits of 12px type and 8px of padding, both measured on the screen.
  const digit = (() => {
    const c = document.createElement('canvas').getContext('2d')!;
    const cs = getComputedStyle(el.querySelector('.row-num')!);
    c.font = `${cs.fontSize} ${cs.fontFamily}`;
    return c.measureText('0').width;
  })();
  expect(Math.abs(side() - (2 * digit + 8 * remScale()))).toBeLessThan(2);
  const th = el.querySelector<HTMLElement>('th.row')!;
  const head = el.querySelector<HTMLElement>('thead tr:first-child th')!;
  const surface = getComputedStyle(el.querySelector('.sheet-scroll')!).backgroundColor;
  for (const x of [th, head, el.querySelector<HTMLElement>('td.corner')!]) {
    expect(getComputedStyle(x).backgroundColor).toBe(surface);
    expect(getComputedStyle(x).borderRightWidth).toBe('0px');
    expect(getComputedStyle(x).borderBottomWidth).toBe('0px');
  }
  // The style is flex-end, which the Chromium in Playwright 1.65 reports as flow-end.
  expect(getComputedStyle(el.querySelector('.row-num')!).justifyContent).toMatch(/^(flex|flow)-end$/);
  expect(css(el.querySelector<HTMLElement>('.col-head')!.getBoundingClientRect().height)).toBeCloseTo(32, 0);
  // A hundred rows need three digits, one digit wider.
  const narrow = side();
  el.querySelector<HTMLButtonElement>('.sheet-more')!.click();
  await el.updateComplete;
  el.querySelector<HTMLButtonElement>('.sheet-more')!.click();
  await el.updateComplete;
  expect(Math.abs(side() - narrow - digit)).toBeLessThan(2);
});

test('an option column suggests its values, accepts new ones, and has a list', async () => {
  const { el, last } = await editor('Task | Status\n--- | ---\nBrief | BAD\nDesign | OKAY\nBuild | GOOD\nShip | OKAY\n');
  const head = (c: number) => el.querySelectorAll<HTMLButtonElement>('th .col-head')[c];
  await pick(el, head(1), 'Option');
  expect(last()).toMatch(/^Task \| Status:option\n/);
  const b5 = cell(el, 'B5');
  const list = document.getElementById(b5.getAttribute('list')!) as HTMLDataListElement;
  expect(list.localName).toBe('datalist');
  expect([...list.options].map((o) => o.value)).toEqual(['BAD', 'OKAY', 'GOOD']);
  // A value not in the list is accepted and suggested afterwards.
  await type(el, b5, 'GREAT');
  expect(last()).toContain('| GREAT\n');
  expect([...list.options].map((o) => o.value)).toEqual(['BAD', 'OKAY', 'GOOD', 'GREAT']);
  // The arrow button selects the cell and opens its list, without taking the focus first.
  const caret = button(el, 'Choices for B2');
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  caret.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  const shown: HTMLInputElement[] = [];
  const picker = HTMLInputElement.prototype.showPicker;
  HTMLInputElement.prototype.showPicker = function (this: HTMLInputElement) {
    shown.push(this);
  };
  try {
    caret.click();
    await until(() => shown.length === 1);
  } finally {
    HTMLInputElement.prototype.showPicker = picker;
  }
  expect(shown[0]).toBe(cell(el, 'B2'));
  expect(document.activeElement).toBe(cell(el, 'B2'));
  // A text column has no list.
  expect(cell(el, 'A1').hasAttribute('list')).toBe(false);
});

test('a new chart goes above the table, and one below it stays there', async () => {
  const { el, last } = await editor('Month | Sales:money\n--- | ---\nJan | 10\nFeb | 20\n');
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert > button')!, 'Chart');
  expect(last()).toMatch(/^---\nchart: \w+\nchart-at: top\n---\nMonth/);
  const figure = el.querySelector('.sheet-chart')!;
  expect(figure.compareDocumentPosition(el.querySelector('.sheet-scroll')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Removing the chart removes its position too.
  await pick(el, 'sheet.chart', 'No chart');
  expect(last()).toBe('Month | Sales:money\n--- | ---\nJan | 10\nFeb | 20\n');
  // A document whose chart is below keeps it below.
  const below = await editor('---\nchart: line\n---\nMonth | Sales:money\n--- | ---\nJan | 10\nFeb | 20\n');
  await pick(below.el, 'sheet.chart', 'Bars');
  expect(below.last()).toBe('---\nchart: bar\n---\nMonth | Sales:money\n--- | ---\nJan | 10\nFeb | 20\n');
  const fig = below.el.querySelector('.sheet-chart')!;
  expect(fig.compareDocumentPosition(below.el.querySelector('.sheet-scroll')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
});

test("a click selects a cell's text, and F2 puts the caret at its end", async () => {
  const { el } = await editor(SHEET);
  const a1 = cell(el, 'A1');
  a1.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  a1.focus();
  await el.updateComplete;
  expect([a1.selectionStart, a1.selectionEnd]).toEqual([0, 4]);
  expect(key(a1, 'F2').defaultPrevented).toBe(true);
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 0));
  expect([a1.selectionStart, a1.selectionEnd]).toEqual([4, 4]);
  // A double tap edits and does not zoom.
  expect(getComputedStyle(a1).touchAction).toBe('manipulation');
  expect(getComputedStyle(el.querySelector('.sheet-fx .fx')!).touchAction).toBe('manipulation');
});

test("a column's head selects it, and keys resize it or fit it to its content", async () => {
  const { el } = await editor(SHEET);
  const head = el.querySelectorAll<HTMLButtonElement>('th .col-head')[1];
  head.click();
  await until(() => !!document.querySelector('[popover]:popover-open:not(.to-context)'));
  expect(selected(el)).toBe('B1:B3');
  document.querySelector<HTMLElement>('[popover]:popover-open:not(.to-context)')!.hidePopover();
  const grip = el.querySelectorAll<HTMLElement>('th .grip')[0];
  expect(grip.tabIndex).toBe(0);
  const w0 = grip.closest('th')!.getBoundingClientRect().width;
  key(grip, 'ArrowRight');
  await el.updateComplete;
  // Ten stylesheet pixels wider, which is ten times the zoom on the screen.
  expect(Number(grip.getAttribute('aria-valuenow'))).toBe(Math.round(css(w0) + 10));
  expect(Math.abs(grip.closest('th')!.getBoundingClientRect().width - (w0 + 10 * remScale()))).toBeLessThan(3);
  await pick(el, head, 'Fit this column to its text');
  expect(el.querySelector('table.sheet')!.classList.contains('sized')).toBe(true);
});

test("dragging a column's grip follows the pointer at any zoom", async () => {
  const { el } = await editor(SHEET);
  // At normal size a rem is BASE × 16px (kit/ui/zoom.ts). A width stored in screen pixels would make the column 30% too
  // wide.
  expect(remScale()).toBe(BASE);
  const grip = el.querySelectorAll<HTMLElement>('th .grip')[0];
  const th = grip.closest('th')!;
  const w0 = css(th.getBoundingClientRect().width);
  const g = grip.getBoundingClientRect();
  const at = (x: number) => ({ clientX: x, clientY: g.top + g.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, bubbles: true, cancelable: true });
  const x0 = g.left + g.width / 2;
  const N = 65;
  grip.dispatchEvent(new PointerEvent('pointerdown', at(x0)));
  grip.dispatchEvent(new PointerEvent('pointermove', at(x0 + N)));
  grip.dispatchEvent(new PointerEvent('pointerup', { ...at(x0 + N), buttons: 0 }));
  await el.updateComplete;
  expect(Number(grip.getAttribute('aria-valuenow'))).toBe(Math.round(w0 + N / remScale()));
  // On the screen the column is N wider and the pointer is still at its edge.
  expect(Math.abs(th.getBoundingClientRect().width - (w0 * remScale() + N))).toBeLessThan(3);
});

test("the bar's buttons keep the focus in the cell", async () => {
  const { el } = await editor(SHEET);
  for (const b of [el.querySelector('.to-more > button')!, ...['filldown', 'fillright', 'fit', 'showall', 'lock'].map((id) => inBar(el, `sheet.${id}`)!)]) {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  }
});

test('an IME composition is written once, when it ends', async () => {
  const { el, changes, last } = await editor(SHEET);
  const a1 = cell(el, 'A1');
  a1.focus();
  await el.updateComplete;
  const n = changes.length;
  a1.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  a1.value = 'にほ';
  a1.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  a1.value = '日本';
  a1.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  expect(key(a1, 'Enter', { isComposing: true }).defaultPrevented).toBe(false);
  await el.updateComplete;
  expect(changes.length).toBe(n);
  expect(a1.value).toBe('日本');
  a1.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
  await el.updateComplete;
  expect(changes.length).toBe(n + 1);
  expect(last()).toContain('日本 | 1200');
});

test('the editor opens with A1 focused and its text selected, not scrolled', async () => {
  const { el } = await editor(SHEET);
  el.focusFirst();
  await until(() => document.activeElement === cell(el, 'A1'));
  const a1 = cell(el, 'A1');
  expect([a1.selectionStart, a1.selectionEnd]).toEqual([0, 'Rent'.length]);
  expect(document.scrollingElement!.scrollTop).toBe(0);
  const { el: blank } = await editor('');
  blank.focusFirst();
  await until(() => document.activeElement === cell(blank, 'A1'));
});

test('each column type asks for the right phone keyboard, and formulas for letters', async () => {
  const { el } = await editor(
    'Item | Count:number | Cost:money | Share:percent | When:date | At:time | Kind:option\n--- | --- | --- | --- | --- | --- | ---\nRent | 1 | 1200 | 50% | 2027-03-01 | 09:00 | home\n',
  );
  const mode = (ref: string) => cell(el, ref).getAttribute('inputmode');
  expect(['A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'G1'].map(mode)).toEqual(['text', 'decimal', 'decimal', 'decimal', 'numeric', 'text', 'text']);
  // After "=" the cell asks for letters, because formulas have names and signs.
  await type(el, cell(el, 'C2'), '=');
  expect(mode('C2')).toBe('text');
  await type(el, cell(el, 'C2'), '=C1*2');
  expect(mode('C2')).toBe('text');
  expect(mode('C3')).toBe('decimal');
});

test("the bar's ABC switches a number column to the letters keyboard", async () => {
  const { el } = await editor(SHEET);
  const abc = el.querySelector<HTMLButtonElement>('to-bar .cmd-sheet-letters')!;
  expect(abc.getAttribute('aria-label')).toBe('Letters keyboard');
  // The button is only for phone keyboards, so a desktop with a mouse does not show it (style.css).
  expect(matchMedia('(pointer: coarse)').matches).toBe(false);
  expect(getComputedStyle(abc).display).toBe('none');
  cell(el, 'A1').focus();
  await el.updateComplete;
  expect(abc.disabled).toBe(true);
  cell(el, 'B1').focus();
  await el.updateComplete;
  expect(abc.disabled).toBe(false);
  expect(abc.getAttribute('aria-pressed')).toBe('false');
  expect(cell(el, 'B1').getAttribute('inputmode')).toBe('decimal');
  abc.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  abc.click();
  await el.updateComplete;
  // The focus stays in the cell, so the keyboard stays open. The cell and its column ask for letters.
  expect(document.activeElement).toBe(cell(el, 'B1'));
  expect(abc.getAttribute('aria-pressed')).toBe('true');
  expect(cell(el, 'B1').getAttribute('inputmode')).toBe('text');
  expect(cell(el, 'B2').getAttribute('inputmode')).toBe('text');
  expect(cell(el, 'A2').getAttribute('inputmode')).toBe('text');
  // A formula always asks for letters, so ABC does nothing there.
  cell(el, 'B3').focus();
  await el.updateComplete;
  expect(abc.disabled).toBe(true);
  cell(el, 'B2').focus();
  await el.updateComplete;
  abc.click();
  await el.updateComplete;
  expect(abc.getAttribute('aria-pressed')).toBe('false');
  expect(cell(el, 'B1').getAttribute('inputmode')).toBe('decimal');
  // The choice is not written in the document.
  expect(el.value).toBe(SHEET);
});

test('a cell that a formula points at is highlighted until the caret moves', async () => {
  const { el } = await editor(SHEET);
  await type(el, cell(el, 'B3'), '=');
  key(cell(el, 'B3'), 'ArrowUp');
  await until(() => cell(el, 'B3').value === '=B2');
  const pointed = () => el.querySelector('td.pointed input')?.getAttribute('aria-label') ?? null;
  await until(() => pointed() === 'B2');
  // The highlight is a dashed accent edge and a tint. The selected cell has a solid border.
  const td = el.querySelector<HTMLElement>('td.pointed')!;
  expect(getComputedStyle(td).outlineStyle).toBe('dashed');
  expect(td.classList.contains('sel')).toBe(false);
  // Up again changes the reference and moves the highlight.
  key(cell(el, 'B3'), 'ArrowUp');
  await until(() => cell(el, 'B3').value === '=B1');
  await until(() => pointed() === 'B1');
  expect(el.querySelectorAll('td.pointed')).toHaveLength(1);
  // Moving the caret in the formula removes the highlight and changes nothing.
  cell(el, 'B3').setSelectionRange(1, 1);
  await until(() => pointed() === null);
  expect(cell(el, 'B3').value).toBe('=B1');
  // Point again from the end, then leave the cell: nothing stays highlighted.
  cell(el, 'B3').setSelectionRange(3, 3);
  key(cell(el, 'B3'), 'ArrowDown');
  await until(() => pointed() === 'B2');
  cell(el, 'A1').focus();
  await until(() => pointed() === null);
});

test('a drag, Shift and click, or Shift and arrows put a range in a formula', async () => {
  const { el, last } = await editor('A:number | B:number | C\n--- | --- | ---\n1 | 2 |\n3 | 4 |\n5 | 6 |\n');
  const total = cell(el, 'C1');
  const td = (ref: string) => cell(el, ref).closest('td')!;
  const mouse = (ref: string, type: string, o: MouseEventInit = {}) => td(ref).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, ...o }));
  await type(el, total, '=SUM(');
  mouse('A1', 'mousedown');
  await until(() => total.value === '=SUM(A1' && total.selectionStart === 7);
  mouse('B2', 'mouseover');
  await until(() => total.value === '=SUM(A1:B2' && total.selectionStart === 10);
  await until(() => el.querySelectorAll('td.pointed').length === 4);
  mouse('A3', 'mouseover');
  await until(() => total.value === '=SUM(A1:A3' && total.selectionStart === 10);
  window.dispatchEvent(new MouseEvent('mouseup'));
  mouse('B3', 'mouseover');
  expect(total.value).toBe('=SUM(A1:A3');
  mouse('B3', 'mousedown', { shiftKey: true });
  await until(() => total.value === '=SUM(A1:B3' && total.selectionStart === 10);
  window.dispatchEvent(new MouseEvent('mouseup'));
  expect(document.activeElement).toBe(total);
  key(total, 'Enter');
  await until(() => document.activeElement === cell(el, 'C2'));
  await until(() => last()!.includes('1 | 2 | =SUM(A1:B3)\n'));
  expect(cell(el, 'C1').value).toBe('21');
  // By the keys: Up points, Shift+Up extends, and Escape restores the cell.
  const c4 = cell(el, 'B4');
  await type(el, c4, '=SUM(');
  key(c4, 'ArrowUp');
  await until(() => c4.value === '=SUM(B3' && c4.selectionStart === 7);
  key(c4, 'ArrowUp', { shiftKey: true });
  await until(() => c4.value === '=SUM(B2:B3' && c4.selectionStart === 10);
  key(c4, 'Escape');
  await until(() => c4.value === '');
});

test("copy, cut and paste in a column's name act on its text, not on the block", async () => {
  const { el, last } = await editor(SHEET);
  const name = el.querySelector<HTMLInputElement>('thead tr.names input.cn')!;
  expect(name.value).toBe('Item');
  name.focus();
  name.select();
  await el.updateComplete;
  const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
  name.dispatchEvent(copy);
  // The sheet leaves the event to the browser, so the grid's block is not copied.
  expect(copy.defaultPrevented).toBe(false);
  expect(copy.clipboardData!.getData('text/plain')).toBe('');
  const cut = new ClipboardEvent('cut', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
  name.dispatchEvent(cut);
  expect(cut.defaultPrevented).toBe(false);
  const paste = new DataTransfer();
  paste.setData('text/plain', 'Item');
  const pasted = new ClipboardEvent('paste', { clipboardData: paste, bubbles: true, cancelable: true });
  name.dispatchEvent(pasted);
  await el.updateComplete;
  expect(pasted.defaultPrevented).toBe(false);
  // The grid does not change.
  expect(last()).toBeUndefined();
  expect(cell(el, 'A1').value).toBe('Rent');
});

test("a Link column's cells open web, email and phone addresses", async () => {
  const { el } = await editor('Name | Link:url\n--- | ---\nSite | https://aboard.com\nEmail | mailto:paul@example.com\nRole | President\n');
  const go = (ref: string) => cell(el, ref).closest('td')!.querySelector<HTMLAnchorElement>('a.go');
  expect(go('B1')!.href).toBe('https://aboard.com/');
  expect(go('B2')!.href).toBe('mailto:paul@example.com');
  expect(go('B3')).toBeNull();
});

test("a read-only sheet draws the host's marks and does not write them", async () => {
  const { el, changes } = await editor(SHEET);
  el.readOnly = true;
  await el.updateComplete;
  /** The grid's HTML without Lit's comment markers. */
  const drawn = () => el.querySelector('table.sheet')!.innerHTML.replace(/<!--[^]*?-->/g, '');
  const before = drawn();
  el.marks = [];
  await el.updateComplete;
  expect(drawn()).toBe(before);
  // A count of comments on the second row, a flag on B1, and a mark with no title on the third row.
  el.marks = [
    { row: 1, text: '2', title: '2 comments' },
    { row: 0, col: 1, text: '!', title: 'Flagged' },
    { row: 2, text: '1' },
  ];
  await el.updateComplete;
  const marks = (ref: string) => [...cell(el, ref).closest('td')!.querySelectorAll<HTMLElement>('.sheet-mark')].map((m) => [m.textContent, m.title, m.getAttribute('aria-label')]);
  expect(marks('A2')).toStrictEqual([['2', '2 comments', '2 comments']]);
  expect(marks('B1')).toStrictEqual([['!', 'Flagged', 'Flagged']]);
  expect(marks('A3')).toStrictEqual([['1', '', '1']]);
  expect(el.querySelectorAll('.sheet-mark')).toHaveLength(3);
  // At the end of the cell, inside it, filled.
  const mark = el.querySelector<HTMLElement>('td[data-r="1"] .sheet-mark')!;
  const box = mark.closest('td')!.getBoundingClientRect();
  const at = mark.getBoundingClientRect();
  expect(at.right).toBeLessThanOrEqual(box.right);
  expect(at.left).toBeGreaterThan(box.left + box.width / 2);
  expect(getComputedStyle(mark).backgroundColor).not.toMatch(/^rgba\(0, 0, 0, 0\)$|^transparent$/);
  // A cell with a mark still tells the page its row and column when picked.
  const picks: unknown[] = [];
  el.addEventListener('docpick', (e) => picks.push((e as CustomEvent).detail));
  mark.click();
  expect(picks).toStrictEqual([{ at: 0, row: 1, col: 0 }]);
  // The marks are drawn only and are not in the document.
  expect(changes).toStrictEqual([]);
  expect(el.value).toBe(SHEET);
  // An editable sheet draws none. Read-only with no marks, the sheet is as before.
  el.readOnly = false;
  await el.updateComplete;
  expect(el.querySelector('.sheet-mark')).toBeNull();
  el.readOnly = true;
  el.marks = [];
  await el.updateComplete;
  expect(drawn()).toBe(before);
});

test('escaped text shows without its apostrophe, which the strip shows', async () => {
  const { el, changes } = await editor("Item | Code\n--- | ---\n'=SUM(1) | '007\n");
  expect([cell(el, 'A1').value, cell(el, 'B1').value]).toStrictEqual(['=SUM(1)', '007']);
  // It is text and not a number, so it is aligned left.
  expect(cell(el, 'B1').classList.contains('num')).toBe(false);
  cell(el, 'A1').focus();
  await el.updateComplete;
  // When focused the cell shows its value and the strip the raw text. After F2 the cell shows the raw text too.
  expect(cell(el, 'A1').value).toBe('=SUM(1)');
  expect(el.querySelector<HTMLInputElement>('.sheet-fx .fx')!.value).toBe("'=SUM(1)");
  await userEvent.keyboard('{F2}');
  await el.updateComplete;
  expect(cell(el, 'A1').value).toBe("'=SUM(1)");
  expect(changes).toStrictEqual([]);
});

test('typing right after a tap loses no letters', async () => {
  const { el, last } = await editor('What | Price\n--- | ---\nRent | 5\n');
  const input = cell(el, 'A1');
  input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  input.focus();
  input.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  // Type in the same task, before any timer runs, as a fast typist on a slow phone does.
  document.execCommand('insertText', false, 'F');
  await tick();
  await el.updateComplete;
  document.execCommand('insertText', false, 'o');
  await el.updateComplete;
  expect(cell(el, 'A1').value).toBe('Fo');
  expect(last()).toContain('Fo | 5');
});
