// The Write editor in Chromium: typing, the bar, footnotes, tables edited in place, cards for other documents and
// pictures, breaks, the clipboard and the phone layout.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
// The app's styles load first, because they set the order of the cascade layers.
import '../../../styles.css';
import { parse } from '../../../doc/index.ts';
import '../editor.ts';
import type { ToWriteEditor } from '../editor.ts';
import { templates } from '../templates.ts';
import { isWords } from '../../../kit/text/textops.ts';
import { inBar, mount, onInBar, tapBar, tick, until } from '../../../../test/browser/helpers.ts';
import { remScale } from '../../../kit/ui/zoom.ts';
import { host } from '../../../kit/core/host.ts';
import { picker } from '../../../kit/draw/image-picture.ts';
import { find } from '../../../kit/ui/find.ts';

async function editor(value = ''): Promise<{ el: ToWriteEditor; changes: string[]; last: () => string | undefined }> {
  document.body.innerHTML = '';
  // Put the editor in a column like the shell's (kit/ui/chrome.ts), where the column scrolls and the page does not.
  const main = document.createElement('main');
  main.className = 'to-main';
  main.style.cssText = 'height: 100%; overflow-y: auto;';
  document.body.append(main);
  const el = document.createElement('to-write-editor') as ToWriteEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  await el.text.updateComplete;
  return { el, changes, last: () => changes.at(-1) };
}
const input = (tx: HTMLElement, inputType: string, data: string | null = null) => tx.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }));
async function type(el: ToWriteEditor, s: string, tx: HTMLElement = el.text.tx) {
  for (const ch of s) {
    input(tx, 'insertText', ch);
    await el.updateComplete;
    await tick();
  }
}
const button = (root: ParentNode, label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const cell = (el: HTMLElement, ref: string) => el.querySelector<HTMLInputElement>(`to-write-table :is(input, textarea)[aria-label="${ref}"]`)!;
async function typeCell(el: ToWriteEditor, inp: HTMLInputElement, value: string) {
  inp.focus();
  inp.value = value;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  await tick();
}
/** Opens a menu from a button and picks the item with this text. */
async function pick(el: ToWriteEditor, opener: HTMLElement | string, words: string) {
  if (typeof opener === 'string') await tapBar(el, opener);
  else opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(words));
  if (!item) throw new Error(`no item ${words} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await el.updateComplete;
  await tick();
}
const invoice = () => templates().find((t) => t.id === 'invoice')!.doc;

test('typing edits the document, and the bar sets the block and the marks', async () => {
  const { el, last } = await editor();
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await type(el, 'Hello there');
  expect(last()).toBe('Hello there\n');
  await tapBar(el, 'write.title');
  await until(() => last() === '# Hello there {.title}\n');
  await until(() => el.querySelector('.write-page .tx h1.title')?.textContent === 'Hello there');
  await until(() => onInBar(el, 'write.title'));
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 5 } };
  await tick();
  await tapBar(el, 'text.bold');
  await until(() => last() === '# **Hello** there {.title}\n');
  // The bar's Code button comes after Highlight, and a second press removes the mark.
  el.text.sel = { anchor: { block: 0, offset: 6 }, focus: { block: 0, offset: 11 } };
  await tick();
  await tapBar(el, 'text.code');
  await until(() => last() === '# **Hello** `there` {.title}\n');
  await until(() => el.querySelector('.write-page .tx h1.title code')?.textContent === 'there');
  await tapBar(el, 'text.code');
  await until(() => last() === '# **Hello** there {.title}\n');
  expect(el.querySelector('.write-foot')!.textContent).toContain('2 words');
  // The title that the shell sets is a head op, and undo reverts it.
  el.value = '---\ntitle: Named\n---\n# **Hello** there {.title}\n';
  await el.updateComplete;
  expect(el.canUndo).toBe(true);
  expect(el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }))).toBe(false);
  await until(() => last() === '# **Hello** there {.title}\n');
});

const press = (target: EventTarget, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const notes = (el: ToWriteEditor) => [...el.querySelectorAll<HTMLElement>('.write-notes to-text.to-note-words .tx')];

test('Indent makes a paragraph a quote and Outdent undoes it', async () => {
  const { el, last } = await editor('One thing.\n\nAnother.\n\n# Head\n');
  // Select the words and notify the bar, as a tap would.
  const choose = (el: ToWriteEditor, sel: NonNullable<ToWriteEditor['text']['sel']>) => ((el.text.sel = sel), el.text.dispatchEvent(new CustomEvent('text-select', { detail: sel, bubbles: true })));
  el.text.focus();
  choose(el, { anchor: { block: 0, offset: 2 }, focus: { block: 0, offset: 2 } });
  await until(() => !inBar(el, 'text.indent')!.disabled);
  expect(inBar(el, 'text.outdent')!.disabled).toBe(true);
  await tapBar(el, 'text.indent');
  await until(() => last() === '> One thing.\n\nAnother.\n\n# Head\n');
  await until(() => el.querySelector('.write-page .tx blockquote')?.textContent === 'One thing.');
  await until(() => !inBar(el, 'text.outdent')!.disabled);
  await tapBar(el, 'text.outdent');
  await until(() => last() === 'One thing.\n\nAnother.\n\n# Head\n');
  // With several paragraphs selected, all are quoted together.
  choose(el, { anchor: { block: 0, offset: 0 }, focus: { block: 1, offset: 3 } });
  await until(() => !inBar(el, 'text.indent')!.disabled);
  await tapBar(el, 'text.indent');
  await until(() => last() === '> One thing.\n\n> Another.\n\n# Head\n');
  // Indent does nothing to a heading.
  choose(el, { anchor: { block: 2, offset: 1 }, focus: { block: 2, offset: 1 } });
  await until(() => inBar(el, 'text.indent')!.disabled);
  expect(last()).toContain('# Head\n');
});

test("the bar's Footnote adds a mark and a note, with the caret in the note", async () => {
  const { el, last } = await editor('Some words\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 10 }, focus: { block: 0, offset: 10 } };
  await tick();
  await tapBar(el, 'text.footnote');
  await until(() => !!el.querySelector('.write-page .write-text .tx .fn'));
  expect(document.querySelector('to-note-pop, .to-note-pop')).toBeNull();
  // The new note is at the end of the page, empty, with the caret in it.
  await until(() => notes(el).length === 1 && document.activeElement === notes(el)[0]);
  await type(el, 'Said in passing', notes(el)[0]);
  await until(() => last() === 'Some words^[Said in passing]\n');
  const words = notes(el)[0];
  // The note is one line at 16px or more, since iOS zooms on less. The words' 50vh minimum does not apply to it.
  expect(words.getBoundingClientRect().height).toBeLessThan(60);
  expect(parseFloat(getComputedStyle(words).fontSize)).toBeGreaterThanOrEqual(16);
  const list = el.querySelector('section[role="doc-endnotes"]')!;
  expect(list.querySelectorAll('li')).toHaveLength(1);
  expect(list.querySelector('li')!.textContent).toContain('Said in passing');
  expect(el.querySelector('.write-foot')!.textContent).toContain('5 words');
  // One undo reverts a burst of typing in the note and leaves the caret there.
  expect(el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }))).toBe(false);
  await until(() => last() === 'Some words^[]\n');
  await until(() => document.activeElement === notes(el)[0]);
  expect(el.dispatchEvent(new CustomEvent('docredo', { cancelable: true, bubbles: true }))).toBe(false);
  await until(() => last() === 'Some words^[Said in passing]\n');
  await until(() => notes(el)[0].textContent === 'Said in passing');
  // Escape in the note puts the caret after its mark.
  el.querySelector<HTMLElement>('.write-notes .tx')!.focus();
  press(notes(el)[0], 'Escape');
  await until(() => el.text.hasFocus());
  await until(() => el.text.sel?.focus.offset === 11);
  // The note's ↩ button does the same.
  notes(el)[0].focus();
  button(list, 'Back to footnote 1 in the text').click();
  await until(() => el.text.hasFocus());
  expect(last()).toBe('Some words^[Said in passing]\n');
});

test('a tap on a mark opens its note, and an emptied note is removed with its mark', async () => {
  const { el, last } = await editor('One^[first] two^[second]\n\nThree^[third]\n');
  const chips = () => [...el.querySelectorAll<HTMLElement>('.write-text .tx .fn')];
  expect(notes(el).map((n) => n.textContent)).toEqual(['first', 'second', 'third']);
  chips()[1].click();
  await until(() => document.activeElement === notes(el)[1]);
  expect(el.querySelector<import('../../../kit/text/text.ts').ToText>('.write-notes li:nth-child(2) to-text')!.sel?.focus.offset).toBe(6);
  // Enter on a mark does the same.
  press(chips()[2], 'Enter');
  await until(() => document.activeElement === notes(el)[2]);
  // A note left empty is removed with its mark.
  for (let i = 0; i < 5; i++) {
    input(notes(el)[2], 'deleteContentBackward');
    await el.updateComplete;
    await tick();
  }
  await until(() => last() === 'One^[first] two^[second]\n\nThree^[]\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await until(() => last() === 'One^[first] two^[second]\n\nThree\n');
  await until(() => notes(el).length === 2);
  // Backspace in an empty note removes it and puts the caret where its mark was.
  chips()[0].click();
  await until(() => document.activeElement === notes(el)[0]);
  for (let i = 0; i < 5; i++) {
    input(notes(el)[0], 'deleteContentBackward');
    await el.updateComplete;
    await tick();
  }
  await until(() => last() === 'One^[] two^[second]\n\nThree\n');
  input(notes(el)[0], 'deleteContentBackward');
  await until(() => last() === 'One two^[second]\n\nThree\n');
  await until(() => el.text.hasFocus() && el.text.sel?.focus.offset === 3);
});

test('Insert opens a new table in the Spreadsheet, then shows it as a grid', async () => {
  const { el, last } = await editor('Before\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 6 }, focus: { block: 0, offset: 6 } };
  await tick();
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Table');
  // The table is made in a dialog, and nothing is in the document until Done.
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-sheet-editor'));
  expect(last()).toBeUndefined();
  document.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => !!el.querySelector('to-write-table'));
  expect(last()).toBe('Before\n\nColA | ColB | ColC\n--- | --- | ---\n| |  |\n| |  |\n| |  |\n\n<br>\n');
  // There is a blank last row, and typing in it adds a row.
  await typeCell(el, cell(el, 'A1'), 'Rent');
  await until(() => last() === 'Before\n\nColA | ColB | ColC\n--- | --- | ---\nRent |  |\n\n<br>\n');
  await typeCell(el, cell(el, 'B1'), '=600*2');
  await until(() => (last() ?? '').includes('Rent | =600*2 |'));
  // A cell shows its formula while edited and its value otherwise, aligned right for a number.
  expect(cell(el, 'B1').value).toBe('=600*2');
  cell(el, 'B1').blur();
  await el.updateComplete;
  expect(cell(el, 'B1').value).toBe('1200');
  expect(cell(el, 'B1').classList.contains('num')).toBe(true);
  // The grid reuses its elements through edits, so the input on the page is the same one.
  const b1 = cell(el, 'B1');
  await typeCell(el, b1, '=600*3');
  expect(cell(el, 'B1')).toBe(b1);
  expect(document.activeElement).toBe(b1);
});

test("the invoice's amounts recalculate, and a row can be added inside the sum", async () => {
  const { el, last } = await editor(invoice().replace('currency: $', 'currency: €'));
  await until(() => !!cell(el, 'E7'));
  expect(cell(el, 'E7').value).toBe('€5,486.40');
  expect(cell(el, 'E1').readOnly).toBe(true);
  expect(el.querySelector<HTMLTextAreaElement>('#write-field-from')!.value).toBe('Your name\nStreet and number\nCity, state and ZIP code');
  await typeCell(el, cell(el, 'B1'), '20');
  await until(() => cell(el, 'E7').value === '€6,782.40');
  const before = last();
  cell(el, 'B1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => document.activeElement === cell(el, 'B2'));
  expect(last()).toBe(before);
  // A row is added from its number's menu, not by a key. Added under the last line, it is inside the subtotal's range.
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-num')[2], 'Insert a row below');
  await until(() => (last() ?? '').includes('=SUM(E1:E5)'));
  await until(() => document.activeElement === cell(el, 'A4'));
  expect(cell(el, 'A4').value).toBe('');
  // The head's fields are inputs above the text, and changing one is a head op.
  const number = el.querySelector<HTMLInputElement>('#write-field-number')!;
  number.value = '0043';
  number.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => (last() ?? '').includes('number: 0043'));
});

test("a money column uses its own currency, or the head's", async () => {
  const { el } = await editor('---\ncurrency: €\n---\nItem | Here:money(£) | There:money\n--- | --- | ---\nTea | 3 | 4\n');
  await until(() => !!cell(el, 'A1'));
  expect(cell(el, 'B1').value).toBe('£3.00');
  expect(cell(el, 'C1').value).toBe('€4.00');
});

test("a table column's menu sets its type, with a currency or options", async () => {
  const { el, last } = await editor('---\ncurrency: €\n---\nItem | Cost | Kind\n--- | --- | ---\nTea | 3 | hot\nIce | 1200 | cold\nSoup | 4 | hot\n');
  await until(() => !!cell(el, 'A1'));
  const head = (c: number) => el.querySelectorAll<HTMLElement>('to-write-table .wt-col')[c];
  const field = () => document.querySelector<HTMLInputElement>('.to-currency-field');
  // The types are in the column's group, with the current one checked.
  head(1).click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role=menuitemcheckbox]')].map((x) => [
    x.querySelector('.to-menu-words > span')!.textContent,
    x.getAttribute('aria-checked'),
  ]);
  expect(items.map((x) => x[0])).toEqual(['Text', 'Number', 'Money', 'Percent', 'Date', 'Link', 'Checkbox', 'Option', 'Rich text', 'Name']);
  expect(items.filter((x) => x[1] === 'true').map((x) => x[0])).toEqual(['Text']);
  document.querySelector<HTMLElement>('[popover]:popover-open')!.hidePopover();
  await tick();
  // Money asks for a currency, with the head's € as the placeholder. GBP is typed and kept.
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  expect(field()!.value).toBe('');
  field()!.value = 'gbp';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
  document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.click();
  await until(() => (last() ?? '').includes('Item | Cost:money(GBP) | Kind\n'));
  await until(() => !field());
  await el.updateComplete;
  const pounds = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'GBP' });
  await until(() => cell(el, 'B2').value === pounds.format(1200));
  expect(cell(el, 'B3').value).toBe(pounds.format(4));
  // The column stays current, and its first cell shows the format.
  expect(document.activeElement).toBe(cell(el, 'B1'));
  expect(cell(el, 'B1').value).toBe('3');
  // Chosen again, the field holds GBP. Emptied, the column falls back to the head's €.
  await pick(el, head(1), 'Money');
  await until(() => !!field());
  expect(field()!.value).toBe('GBP');
  field()!.value = '';
  field()!.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
  document.querySelector<HTMLButtonElement>('.to-currency .to-ask-ok')!.click();
  await until(() => (last() ?? '').includes('Item | Cost:money | Kind\n'));
  await el.updateComplete;
  await until(() => cell(el, 'B2').value === '€1,200.00');
  // An Option column's cells suggest the values it already has.
  await pick(el, head(2), 'Option');
  await until(() => (last() ?? '').includes('Item | Cost:money | Kind:option\n'));
  await el.updateComplete;
  const list = cell(el, 'C1').getAttribute('list')!;
  expect([...el.querySelectorAll(`datalist[id="${list}"] option`)].map((o) => (o as HTMLOptionElement).value)).toEqual(['hot', 'cold']);
  expect(cell(el, 'A1').getAttribute('list')).toBeNull();
});

test('a link alone on a line stays text, tasks tick, and paper size is in the head', async () => {
  const { el, last } = await editor('[The film](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n- [ ] walk the dog\n');
  await until(() => !!el.querySelector('.write-page .tx a[href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"]'));
  expect(el.querySelector('.write-page .tx a')!.textContent).toBe('The film');
  expect(el.querySelector('.tx-card, iframe, img')).toBeNull();
  const li = el.querySelector<HTMLElement>('.write-page .tx li[data-done]')!;
  const r = li.getBoundingClientRect();
  li.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + 4, clientY: r.top + 8 }));
  await until(() => last() === '[The film](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\n- [x] walk the dog\n');
  await pick(el, 'write.paper', 'A4');
  await until(() => (last() ?? '').startsWith('---\npaper: a4\n---\n'));
  expect(el.querySelector('.write-page')!.getAttribute('data-paper')).toBe('a4');
});

test('at phone width the bar is one row and a focus does not scroll the column', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor(invoice());
    await until(() => !!cell(el, 'A1'));
    const bar = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...bar.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // At normal size the invoice's head fields fill the first screen. So the first line of the text is scrolled to the
    // top, and focusing the text must leave scrollTop unchanged.
    const column = el.closest('main')!;
    column.scrollTop = el.text.tx.getBoundingClientRect().top - column.getBoundingClientRect().top;
    const y = column.scrollTop;
    expect(y).toBeGreaterThan(0);
    el.text.focus();
    el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
    await tick();
    expect(column.scrollTop).toBe(y);
    expect(window.scrollY).toBe(0);
    for (const ref of ['A1', 'B2', 'C3']) {
      cell(el, ref).focus({ preventScroll: true });
      await el.updateComplete;
      expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    }
    expect(parseFloat(getComputedStyle(cell(el, 'A1')).fontSize)).toBeGreaterThanOrEqual(16);
    expect(parseFloat(getComputedStyle(el.text.tx).fontSize)).toBeGreaterThanOrEqual(16);
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- the editing keys all editors share ---------- */

const key = (target: EventTarget, k: string, init: KeyboardEventInit = {}) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...init });
  target.dispatchEvent(ev);
  return ev;
};
const clip = (target: EventTarget, type: 'copy' | 'cut' | 'paste', data: Record<string, string> = {}) => {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  const ev = new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
  target.dispatchEvent(ev);
  return { ev, dt };
};
const undo = (el: ToWriteEditor) => el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }));
const redo = (el: ToWriteEditor) => el.dispatchEvent(new CustomEvent('docredo', { cancelable: true, bubbles: true }));
const card = (el: ToWriteEditor, at: number) => el.text.tx.children[at] as HTMLElement;
const barItems = () => [...document.querySelectorAll<HTMLButtonElement>('to-context.write-cardbar .to-context:popover-open button')].map((b) => b.getAttribute('aria-label'));
/** A document with a card in it, here a sheet. */
const PIC = '```sheet\nA | B\n--- | ---\n1 | 2\n```';

test('the bar ends with Undo and Redo, disabled at first', async () => {
  const { el } = await editor('Words\n');
  const tools = [...el.querySelectorAll<HTMLButtonElement>('to-bar.write-bar > *')];
  expect(tools.slice(-2).map((b) => b.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
  expect(button(el, 'Undo').disabled).toBe(true);
});

test('bursts of typing in two places are two undo steps, each with its caret', async () => {
  const { el, last } = await editor('One\n\nTwo\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 3 }, focus: { block: 0, offset: 3 } };
  await tick();
  await type(el, 'ab');
  el.text.sel = { anchor: { block: 1, offset: 3 }, focus: { block: 1, offset: 3 } };
  await tick();
  await type(el, 'cd');
  expect(last()).toBe('Oneab\n\nTwocd\n');
  undo(el);
  await until(() => last() === 'Oneab\n\nTwo\n');
  await until(() => el.text.sel?.focus.block === 1 && el.text.sel.focus.offset === 3);
  undo(el);
  await until(() => last() === 'One\n\nTwo\n');
  await until(() => el.text.sel?.focus.block === 0 && el.text.sel.focus.offset === 3);
  redo(el);
  await until(() => last() === 'Oneab\n\nTwo\n');
  await until(() => el.text.sel?.focus.block === 0 && el.text.sel.focus.offset === 5);
});

test('undo after a cell edit focuses that cell', async () => {
  const { el, last } = await editor('Words\n\nA | B\n--- | ---\n1 | 2\n\nAfter\n');
  await until(() => !!cell(el, 'B1'));
  await typeCell(el, cell(el, 'B1'), '22');
  await until(() => (last() ?? '').includes('1 | 22'));
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await tick();
  undo(el);
  await until(() => (last() ?? '').includes('1 | 2\n'));
  await until(() => document.activeElement === cell(el, 'B1'));
});

test('Mod+Z in the Ask dialog undoes in its field and not in the document', async () => {
  const shell = await mount('#/v1/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const el = shell.querySelector<ToWriteEditor>('to-write-editor')!;
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await type(el, 'abc');
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Tiny Little Office Doc');
  await until(() => !!document.querySelector('.to-ask-doc .to-ask-url'));
  const field = document.querySelector<HTMLInputElement>('.to-ask-doc .to-ask-url')!;
  field.focus();
  expect(key(field, 'z', { ctrlKey: true }).defaultPrevented).toBe(false);
  await tick(50);
  expect(el.value).toBe('abc\n');
  document.querySelector<HTMLDialogElement>('.to-ask-doc dialog')!.close();
});

test('a tap selects a card, and Enter edits it', async () => {
  const { el } = await editor(`One\n\n${PIC}\n\nTwo\n`);
  await until(() => !!card(el, 1)?.classList.contains('tx-card'));
  card(el, 1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await until(() => document.activeElement === card(el, 1));
  await until(() => barItems().length > 0);
  expect(barItems()).toEqual(['Edit', 'Open in a new tab', 'Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  // The bar's buttons leave the focus on the card.
  const del = document.querySelector<HTMLButtonElement>('to-context.write-cardbar button[aria-label="Delete"]')!;
  expect(del.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
  expect(key(card(el, 1), 'Enter').defaultPrevented).toBe(true);
  await until(() => !!docDialog()?.querySelector('dialog[open] to-sheet-editor'));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
});

test('a selected card can be copied, cut and pasted as TLO and HTML', async () => {
  const { el, last } = await editor(`One\n\n${PIC}\n\nTwo\n`);
  await until(() => !!card(el, 1));
  card(el, 1).focus();
  await until(() => el.cardAt === 1);
  const { ev, dt } = clip(card(el, 1), 'copy');
  expect(ev.defaultPrevented).toBe(true);
  expect(dt.getData('text/plain')).toBe('A | B\n--- | ---\n1 | 2\n');
  expect(dt.getData('text/html')).toContain('<meta name="generator" content="TinyLittleOffice">');
  expect(dt.getData('text/html')).toContain('<pre data-lang="sheet">');
  const cut = clip(card(el, 1), 'cut');
  expect(cut.dt.getData('text/plain')).toBe('A | B\n--- | ---\n1 | 2\n');
  await until(() => last() === 'One\n\nTwo\n');
  // Pasted into the text it is an ordinary paste. Pasted onto a selected card it goes after the card.
  const { el: el2, last: last2 } = await editor(`One\n\n${PIC}\n\nTwo\n`);
  await until(() => !!card(el2, 1));
  card(el2, 1).focus();
  await until(() => el2.cardAt === 1);
  clip(card(el2, 1), 'paste', { 'text/plain': `${PIC}\n`, 'text/html': dt.getData('text/html') });
  await until(() => last2() === `One\n\n${PIC}\n\n${PIC}\n\nTwo\n`);
  await until(() => document.activeElement === card(el2, 2));
});

test('a selected card can be duplicated, moved and deleted, and undo reselects it', async () => {
  const { el, last } = await editor(`One\n\n${PIC}\n\nTwo\n`);
  await until(() => !!card(el, 1));
  card(el, 1).focus();
  await until(() => el.cardAt === 1);
  expect(key(card(el, 1), 'd', { ctrlKey: true }).defaultPrevented).toBe(true);
  await until(() => last() === `One\n\n${PIC}\n\n${PIC}\n\nTwo\n`);
  await until(() => document.activeElement === card(el, 2));
  undo(el);
  await until(() => last() === `One\n\n${PIC}\n\nTwo\n`);
  await until(() => document.activeElement === card(el, 1));
  key(card(el, 1), 'ArrowUp', { altKey: true });
  await until(() => last() === `${PIC}\n\nOne\n\nTwo\n`);
  await until(() => document.activeElement === card(el, 0));
  key(card(el, 0), 'ArrowDown', { altKey: true });
  await until(() => last() === `One\n\n${PIC}\n\nTwo\n`);
  await until(() => document.activeElement === card(el, 1));
  key(card(el, 1), 'Delete');
  await until(() => last() === 'One\n\nTwo\n');
  await until(() => el.text.hasFocus() && el.text.sel?.focus.block === 1);
  undo(el);
  await until(() => last() === `One\n\n${PIC}\n\nTwo\n`);
  await until(() => document.activeElement === card(el, 1));
});

test('Escape or an arrow on a selected card returns to the text', async () => {
  const { el } = await editor(`One\n\n${PIC}\n\nTwo\n`);
  await until(() => !!card(el, 1));
  card(el, 1).focus();
  key(card(el, 1), 'Escape');
  await until(() => el.text.hasFocus() && el.text.sel?.focus.block === 2 && el.text.sel.focus.offset === 0);
  card(el, 1).focus();
  key(card(el, 1), 'ArrowUp');
  await until(() => el.text.hasFocus() && el.text.sel?.focus.block === 0 && el.text.sel.focus.offset === 3);
  // Typing on a selected card does nothing.
  card(el, 1).focus();
  key(card(el, 1), 'x');
  expect(el.value).toBe(`One\n\n${PIC}\n\nTwo\n`);
});

test('a table is selected by its corner handle, or by Escape from a cell', async () => {
  const { el, last } = await editor('Words\n\nA | B\n--- | ---\n1 | 2\n\nAfter\n');
  await until(() => !!cell(el, 'A1'));
  el.querySelector<HTMLButtonElement>('to-write-table .wt-hand')!.click();
  await until(() => document.activeElement === card(el, 1));
  await until(() => barItems().length > 0);
  expect(barItems()).toEqual(['Edit', 'Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  // Enter opens the table in the Spreadsheet, in a dialog. Cancel changes nothing and selects it again.
  key(card(el, 1), 'Enter');
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-sheet-editor'));
  document.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  await until(() => document.activeElement === card(el, 1));
  expect(last()).toBeUndefined();
  // Escape from an unchanged cell selects the table.
  cell(el, 'A1').focus();
  key(cell(el, 'A1'), 'Escape');
  await until(() => document.activeElement === card(el, 1));
  await until(() => barItems().length > 0);
  document.querySelector<HTMLButtonElement>('to-context.write-cardbar button[aria-label="Delete"]')!.click();
  await until(() => last() === 'Words\n\nAfter\n');
});

test('in a cell Enter goes down, Shift+Enter up, and Mod+Enter to the text after', async () => {
  const { el, last } = await editor('A | B\n--- | ---\n1 | 2\n3 | 4\n\nAfter\n');
  await until(() => !!cell(el, 'A1'));
  cell(el, 'A1').focus();
  key(cell(el, 'A1'), 'Enter');
  await until(() => document.activeElement === cell(el, 'A2'));
  key(cell(el, 'A2'), 'Enter', { shiftKey: true });
  await until(() => document.activeElement === cell(el, 'A1'));
  key(cell(el, 'A1'), 'Enter', { ctrlKey: true });
  await until(() => el.text.hasFocus() && el.text.sel?.focus.block === 1);
  expect(last()).toBeUndefined();
});

test("Left and Right at the ends of a cell's text go to the next cell", async () => {
  const { el } = await editor('A | B\n--- | ---\nab | cd\n');
  await until(() => !!cell(el, 'A1'));
  const a1 = cell(el, 'A1');
  a1.focus();
  a1.setSelectionRange(1, 1);
  expect(key(a1, 'ArrowRight').defaultPrevented).toBe(false);
  a1.setSelectionRange(2, 2);
  expect(key(a1, 'ArrowRight').defaultPrevented).toBe(true);
  await until(() => document.activeElement === cell(el, 'B1'));
  const b1 = cell(el, 'B1');
  b1.setSelectionRange(0, 0);
  key(b1, 'ArrowLeft');
  await until(() => document.activeElement === cell(el, 'A1'));
});

test("Escape restores a cell's old value and keeps the focus there", async () => {
  const { el, last } = await editor('A | B\n--- | ---\n1 | 2\n');
  await until(() => !!cell(el, 'B1'));
  await typeCell(el, cell(el, 'B1'), '99');
  await until(() => last() === 'A | B\n--- | ---\n1 | 99\n');
  key(cell(el, 'B1'), 'Escape');
  await until(() => last() === 'A | B\n--- | ---\n1 | 2\n');
  expect(document.activeElement).toBe(cell(el, 'B1'));
  expect(cell(el, 'B1').value).toBe('2');
});

test('Shift+arrows select a range of cells, and Delete clears it', async () => {
  const { el, last } = await editor('A | B\n--- | ---\n1 | 2\n3 | 4\n\nAfter\n');
  await until(() => !!cell(el, 'A1'));
  const a1 = cell(el, 'A1');
  a1.focus();
  a1.select();
  key(a1, 'ArrowDown', { shiftKey: true });
  key(a1, 'ArrowRight', { shiftKey: true });
  await el.updateComplete;
  await until(() => el.querySelectorAll('to-write-table td.in').length === 4);
  key(a1, 'Delete');
  await until(() => last() === 'A | B\n--- | ---\n\nAfter\n');
  undo(el);
  await until(() => last() === 'A | B\n--- | ---\n1 | 2\n3 | 4\n\nAfter\n');
  // The first tap on a cell selects its text. F2 puts the caret at the end.
  await until(() => !!cell(el, 'B2'));
  const b2 = cell(el, 'B2');
  el.text.focus();
  b2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }));
  b2.focus();
  b2.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect([b2.selectionStart, b2.selectionEnd]).toEqual([0, b2.value.length]);
  key(b2, 'F2');
  expect([b2.selectionStart, b2.selectionEnd]).toEqual([b2.value.length, b2.value.length]);
});

test('a range copies as tab-separated text and HTML, and a pasted block spreads', async () => {
  const { el, last } = await editor('A | B\n--- | ---\n1 | 2\n3 | 4\n');
  await until(() => !!cell(el, 'A1'));
  const a1 = cell(el, 'A1');
  a1.focus();
  a1.select();
  key(a1, 'ArrowDown', { shiftKey: true });
  key(a1, 'ArrowRight', { shiftKey: true });
  await el.updateComplete;
  const { ev, dt } = clip(a1, 'copy');
  expect(ev.defaultPrevented).toBe(true);
  expect(dt.getData('text/plain')).toBe('1\t2\n3\t4');
  expect(dt.getData('text/html')).toContain('<meta name="generator" content="TinyLittleOffice">');
  expect(dt.getData('text/html')).toContain('<td>4</td>');
  // Pasted at B2, the block extends right and down, and the table gets a third column.
  const b2 = cell(el, 'B2');
  b2.focus();
  await el.updateComplete;
  clip(b2, 'paste', { 'text/plain': 'x\ty\nz\tw' });
  await until(() => (last() ?? '').includes('ColC'));
  const rows = () => {
    const b = parse(last()!).blocks[0];
    return b.k === 'table' ? b.rows : [];
  };
  expect(rows()).toEqual([
    ['1', '2', ''],
    ['3', 'x', 'y'],
    ['', 'z', 'w'],
  ]);
  // HTML from this suite with no plain text is read too.
  await until(() => !!cell(el, 'C1'));
  const c1 = cell(el, 'C1');
  c1.focus();
  await el.updateComplete;
  clip(c1, 'paste', { 'text/html': '<table><tr><td>p</td></tr><tr><td>q</td></tr></table>' });
  await until(() => rows()[0][2] === 'p');
  expect(rows().map((r) => r[2])).toEqual(['p', 'q', 'w']);
});

test("a column's head and a row's number open menus, and + adds a column", async () => {
  const { el, last } = await editor('A | B\n--- | ---\n1 | 2\n3 | 4\n');
  await until(() => !!cell(el, 'A1'));
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-col')[0], 'Add a column after');
  await until(() => last() === 'A | ColB | B\n--- | --- | ---\n1 |  | 2\n3 |  | 4\n');
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-col')[1], 'Remove this column');
  await until(() => last() === 'A | B\n--- | ---\n1 | 2\n3 | 4\n');
  el.querySelector<HTMLButtonElement>('to-write-table .wt-add-col')!.click();
  await until(() => last() === 'A | B | ColC\n--- | --- | ---\n1 | 2 |\n3 | 4 |\n');
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-num')[0], 'Delete row 1');
  await until(() => last() === 'A | B | ColC\n--- | --- | ---\n3 | 4 |\n');
  // Rename puts the focus in the column's head, where the name is typed. There is no dialog.
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-col')[2], 'Name this column');
  const field = el.querySelector<HTMLInputElement>('to-write-table th input.wt-cn')!;
  expect(document.activeElement).toBe(field);
  expect(el.querySelector('to-dialog dialog[open]')).toBeNull();
  field.value = 'Notes';
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => last() === 'A | B | Notes\n--- | --- | ---\n3 | 4 |\n');
  await until(() => !el.querySelector('input.wt-cn'));
  // Escape keeps the old name.
  await pick(el, el.querySelectorAll<HTMLElement>('to-write-table .wt-col')[0], 'Name this column');
  const again = el.querySelector<HTMLInputElement>('input.wt-cn')!;
  again.value = 'Gone';
  again.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await until(() => !el.querySelector('input.wt-cn'));
  expect(last()).toBe('A | B | Notes\n--- | --- | ---\n3 | 4 |\n');
});

test('the fill handle fills down, and a tap inserts a reference in a formula', async () => {
  const { el, last } = await editor('A | B\n--- | ---\n5 | 1\nx | 2\ny | 3\n');
  await until(() => !!cell(el, 'A1'));
  cell(el, 'A1').focus();
  await el.updateComplete;
  const handle = el.querySelector<HTMLElement>('to-write-table .wt-fill')!;
  const at = (ref: string) => {
    const r = cell(el, ref).getBoundingClientRect();
    return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  };
  const h = handle.getBoundingClientRect();
  handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', clientX: h.left + 2, clientY: h.top + 2 }));
  handle.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', ...at('A3') }));
  await el.updateComplete;
  handle.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', ...at('A3') }));
  await until(() => last() === 'A | B\n--- | ---\n5 | 1\n5 | 2\n5 | 3\n');
  // The filled cells become the range.
  await until(() => document.activeElement === cell(el, 'A1') && el.querySelectorAll('to-write-table td.in').length === 3);
  // While a formula is incomplete, a tap on B3 inserts "B3".
  const b1 = cell(el, 'B1');
  await typeCell(el, b1, '=1+');
  b1.setSelectionRange(3, 3);
  const b3 = cell(el, 'B3');
  const td = b3.closest('td')!;
  const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' });
  td.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  await until(() => (last() ?? '').includes('5 | =1+B3'));
});

test('Escape closes the link box, then clears a text selection', async () => {
  const { el } = await editor('Some words\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 4 } };
  await tick();
  button(el, 'Link').click();
  const pop = el.querySelector<HTMLElement>('to-link-pop')!;
  await until(() => !!pop.querySelector('input') && (el.querySelector('to-link-pop') as HTMLElement & { shown: boolean }).shown);
  const input = pop.querySelector<HTMLInputElement>('input')!;
  input.focus();
  key(input, 'Escape');
  await until(() => el.text.hasFocus());
  expect(el.text.sel).toEqual({ anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 4 } });
  key(el.text.tx, 'Escape');
  await until(() => el.text.sel?.anchor.offset === 4 && el.text.sel.focus.offset === 4);
});

test('Shift+Enter breaks a line, "> " makes a quote, and mark keys work', async () => {
  const { el, last } = await editor('- item\n\n> said\n\nplain\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 4 }, focus: { block: 0, offset: 4 } };
  await tick();
  input(el.text.tx, 'insertLineBreak');
  await until(() => last() !== undefined);
  expect(el.text.model[0].k).toBe('li');
  expect(el.text.model).toHaveLength(3);
  el.text.sel = { anchor: { block: 1, offset: 4 }, focus: { block: 1, offset: 4 } };
  await tick();
  const was = el.value;
  input(el.text.tx, 'insertLineBreak');
  await until(() => el.value !== was);
  expect(el.text.model[1].k).toBe('quote');
  expect(el.text.model).toHaveLength(3);
  el.text.sel = { anchor: { block: 2, offset: 0 }, focus: { block: 2, offset: 0 } };
  await tick();
  await type(el, '> ');
  await until(() => el.text.model[2].k === 'quote');
  el.text.sel = { anchor: { block: 2, offset: 0 }, focus: { block: 2, offset: 5 } };
  await tick();
  key(el.text.tx, 'x', { ctrlKey: true, shiftKey: true });
  await until(() => (last() ?? '').endsWith('> ~~plain~~\n'));
  key(el.text.tx, 'h', { ctrlKey: true, shiftKey: true });
  await until(() => (last() ?? '').includes('=='));
});

test('Alt+Up and Down move a list item, and Mod+Enter ticks a task', async () => {
  const { el, last } = await editor('- one\n- two\n- [ ] task\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 1, offset: 1 }, focus: { block: 1, offset: 1 } };
  await tick();
  key(el.text.tx, 'ArrowUp', { altKey: true });
  await until(() => last() === '- two\n- one\n- [ ] task\n');
  el.text.sel = { anchor: { block: 2, offset: 1 }, focus: { block: 2, offset: 1 } };
  await tick();
  key(el.text.tx, 'Enter', { ctrlKey: true });
  await until(() => last() === '- two\n- one\n- [x] task\n');
});

test('Align keeps the focus in the text, and a double tap does not zoom', async () => {
  const { el } = await editor('Some words\n\nA | B\n--- | ---\n1 | 2\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 2 }, focus: { block: 0, offset: 2 } };
  await tick();
  // Opening More ▾ and then Align with a pointer leaves the focus in the text.
  const more = el.querySelector<HTMLButtonElement>('to-bar .to-more > button')!;
  expect(more.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
  await tapBar(el, 'write.align');
  await until(() => !!document.querySelector('[popover]:popover-open'));
  expect(el.text.hasFocus()).toBe(true);
  const centre = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].find((x) => x.textContent!.includes('Center'))!;
  centre.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  centre.click();
  await until(() => (el.value ?? '').startsWith('Some words {.center}'));
  expect(el.text.hasFocus()).toBe(true);
  expect(getComputedStyle(el.querySelector('.write-page')!).touchAction).toBe('manipulation');
  expect(getComputedStyle(cell(el, 'A1')).touchAction).toBe('manipulation');
});

test('a page break is inserted by the menu or the keys, and deleted as a card', async () => {
  const { el, last } = await editor('One two\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 3 }, focus: { block: 0, offset: 3 } };
  await tick();
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Page break');
  await until(() => last() === 'One\n\n---\n\n\\ two\n');
  const brk = card(el, 1);
  expect(brk.classList.contains('tx-card')).toBe(true);
  expect(brk.getAttribute('contenteditable')).toBe('false');
  const drawn = brk.querySelector('.write-break')!;
  expect(drawn.getAttribute('role')).toBe('separator');
  expect(drawn.textContent).toBe('Page break');
  expect(getComputedStyle(drawn, '::before').borderTopStyle).toBe('dashed');
  // The caret moved to the text after it.
  expect(el.text.sel).toEqual({ anchor: { block: 2, offset: 0 }, focus: { block: 2, offset: 0 } });
  // Mod+Shift+Enter in the text adds another, and the browser's own line break is prevented.
  el.text.sel = { anchor: { block: 2, offset: 4 }, focus: { block: 2, offset: 4 } };
  await tick();
  expect(key(el.text.tx, 'Enter', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
  await until(() => last() === 'One\n\n---\n\n\\ two\n\n---\n\n<br>\n');
  // A tap selects it, with the bar under it, and Delete removes it.
  brk.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await until(() => document.activeElement === card(el, 1));
  await until(() => barItems().length > 0);
  expect(barItems()).toEqual(['Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  key(card(el, 1), 'Delete');
  await until(() => last() === 'One\n\n\\ two\n\n---\n\n<br>\n');
});

/**
 * Wait after an undo: the editor and its text update, then a tick later the undo restores the caret, which would
 * overwrite a selection made sooner.
 */
async function settled(el: ToWriteEditor) {
  await el.updateComplete;
  await el.text.updateComplete;
  await tick();
}
const at = (el: ToWriteEditor) => [el.text.sel?.focus.block, el.text.sel?.focus.offset];

test('a horizontal rule is a thin line in a card that is easy to tap', async () => {
  const { el, last } = await editor('One\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 3 }, focus: { block: 0, offset: 3 } };
  await tick();
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Horizontal rule');
  await until(() => last() === 'One\n\n--- {.rule}\n\n<br>\n');
  const rule = card(el, 1);
  expect(rule.classList.contains('tx-card')).toBe(true);
  const hr = rule.querySelector('hr')!;
  expect(hr.getAttribute('aria-label')).toBe('Horizontal rule');
  const line = getComputedStyle(hr);
  expect(line.borderTopStyle).toBe('solid');
  expect(line.borderTopWidth).toBe('1px');
  const probe = document.createElement('div');
  probe.style.color = 'var(--to-paper-line)';
  rule.append(probe);
  expect(line.borderTopColor).toBe(getComputedStyle(probe).color);
  probe.remove();
  const box = rule.getBoundingClientRect();
  expect(Math.abs(box.height - 2.75 * 16 * remScale())).toBeLessThanOrEqual(1);
  const mid = hr.getBoundingClientRect().top - box.top;
  expect(Math.abs(mid - box.height / 2)).toBeLessThanOrEqual(1.5);
  expect(at(el)).toEqual([2, 0]);
  undo(el);
  await until(() => last() === 'One\n');
  await settled(el);
  expect(el.querySelector('.write-rule')).toBeNull();
});

test('"---" and Space makes a horizontal rule, and undo restores the text', async () => {
  const { el, last } = await editor('');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await tick();
  await type(el, '--- ');
  await until(() => last() === '--- {.rule}\n\n<br>\n');
  expect(at(el)).toEqual([1, 0]);
  undo(el);
  await until(() => el.text.blocks.length === 1 && el.querySelector('.write-rule') === null);
  await settled(el);
  expect(el.text.tx.textContent).toBe('--- ');
});

test('arrows step over a horizontal rule, and Backspace or Delete removes it', async () => {
  const text = 'One\n\n--- {.rule}\n\nTwo\n';
  const { el, last } = await editor(text);
  await until(() => !!el.querySelector('.write-rule'));
  const put = async (block: number, offset: number, fb = block, fo = offset) => {
    el.text.focus();
    el.text.sel = { anchor: { block, offset }, focus: { block: fb, offset: fo } };
    await tick();
  };
  await put(0, 3);
  await userEvent.keyboard('{ArrowRight}');
  await until(() => at(el)[0] === 2 && at(el)[1] === 0);
  await userEvent.keyboard('{ArrowLeft}');
  await until(() => at(el)[0] === 0 && at(el)[1] === 3);
  await userEvent.keyboard('{ArrowDown}');
  await until(() => at(el)[0] === 2);
  await userEvent.keyboard('{ArrowUp}');
  await until(() => at(el)[0] === 0);
  await put(2, 0);
  await userEvent.keyboard('{Backspace}');
  await until(() => last() === 'One\n\nTwo\n');
  undo(el);
  await until(() => last() === text);
  await settled(el);
  await put(0, 3);
  await userEvent.keyboard('{Delete}');
  await until(() => last() === 'One\n\nTwo\n');
  undo(el);
  await until(() => last() === text);
  await settled(el);
  await put(0, 1, 2, 1);
  await userEvent.keyboard('{Delete}');
  await until(() => last() === 'Owo\n');
  undo(el);
  await until(() => last() === text);
  await settled(el);
  card(el, 1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await until(() => document.activeElement === card(el, 1));
  expect(getComputedStyle(card(el, 1)).outlineStyle).toBe('solid');
  await until(() => barItems().length > 0);
  expect(barItems()).toEqual(['Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
});

test('Mod+Shift+L, E, R and J align the block, only inside the text', async () => {
  const { el, last } = await editor('One two\n\nThree\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 2 }, focus: { block: 0, offset: 2 } };
  await tick();
  for (const [k, written] of [
    ['E', 'One two {.center}\n\nThree\n'],
    ['R', 'One two {.right}\n\nThree\n'],
    ['J', 'One two {.justify}\n\nThree\n'],
    ['L', 'One two\n\nThree\n'],
  ] as const) {
    // Ctrl on Windows and Linux, ⌘ on a Mac. The browser's own shortcut (Mod+Shift+R reloads) is prevented.
    expect(key(el.text.tx, k, { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(true);
    await until(() => last() === written);
    expect(key(el.text.tx, k, { metaKey: true, shiftKey: true }).defaultPrevented).toBe(true);
  }
  // The menu shows the keys beside each alignment.
  await tapBar(el, 'write.align');
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role=menuitemcheckbox]')];
  expect(items.map((x) => x.querySelector('kbd')?.textContent?.replace(/^Ctrl\+|^⌘/, ''))).toEqual(
    ['Shift+L', 'Shift+E', 'Shift+R', 'Shift+J'].map((x) => (navigator.platform.startsWith('Mac') ? x.replace('Shift+', '⇧') : x)),
  );
  key(document.querySelector('[popover]:popover-open')!, 'Escape');
  await tick();
  // With the focus outside the text (in the bar), Mod+Shift+R is left to the browser.
  expect(key(el.querySelector('to-bar')!, 'R', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
});

/* ---------- Insert ▾ and documents inside the text ---------- */

const FENCE = '```draw\nrect 10 10 100 60\n```';
const docDialog = () => document.querySelector('to-doc-dialog');

test('Insert lists the other apps, and a new drawing is made in a dialog', async () => {
  const { el, last } = await editor('Before\n');
  el.text.focus();
  el.text.sel = { anchor: { block: 0, offset: 6 }, focus: { block: 0, offset: 6 } };
  await tick();
  const opener = el.querySelector<HTMLElement>('to-insert button')!;
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open [role^=menuitem]'));
  const labels = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].map((x) => x.textContent!.trim());
  expect(labels).toEqual(expect.arrayContaining(['Table', 'Tiny Little Office Doc…', 'Drawing Tool', 'Calendar', 'Spreadsheet']));
  expect(labels).not.toContain('Word Processor');
  expect(labels.filter((l) => /Picture|Embed/.test(l))).toEqual([]);
  opener.click();
  await tick();
  await pick(el, opener, 'Drawing Tool');
  await until(() => !!docDialog()?.querySelector('dialog[open] to-draw-editor'));
  expect(last()).toBeUndefined();
  docDialog()!
    .querySelector('to-draw-editor')!
    .dispatchEvent(new CustomEvent('docchange', { detail: 'rect 10 10 100 60\n', bubbles: true }));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => (last() ?? '').includes('```draw'));
  expect(last()).toBe(`Before\n\n${FENCE}\n\n<br>\n`);
  // It is drawn as a picture of its page, and one undo removes it.
  await until(() => !!el.querySelector('.write-doc svg'));
  undo(el);
  await until(() => last() === 'Before\n');
});

test('a document in the text is edited in a dialog, as one undo step', async () => {
  const { el, last } = await editor(`One\n\n${FENCE}\n\nTwo\n`);
  await until(() => !!card(el, 1)?.classList.contains('tx-card'));
  card(el, 1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await until(() => barItems().length > 0);
  expect(barItems()).toEqual(['Edit', 'Open in a new tab', 'Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  // Cancel changes nothing and selects the document again.
  key(card(el, 1), 'Enter');
  await until(() => !!docDialog()?.querySelector('dialog[open] to-draw-editor'));
  expect(docDialog()!.querySelector<HTMLElement & { value: string }>('to-draw-editor')!.value).toBe('rect 10 10 100 60\n');
  expect(docDialog()!.querySelector('h2')!.textContent).toBe('Drawing Tool');
  docDialog()!
    .querySelector('to-draw-editor')!
    .dispatchEvent(new CustomEvent('docchange', { detail: 'rect 0 0 5 5\n', bubbles: true }));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  await until(() => document.activeElement === card(el, 1));
  expect(last()).toBeUndefined();
  // Done writes the new drawing as one step.
  await until(() => barItems().length > 0);
  document.querySelector<HTMLButtonElement>('to-context.write-cardbar .to-context:popover-open button[aria-label="Edit"]')!.click();
  await until(() => !!docDialog()?.querySelector('dialog[open] to-draw-editor'));
  const ed = docDialog()!.querySelector('to-draw-editor')!;
  ed.dispatchEvent(new CustomEvent('docchange', { detail: 'rect 10 10 120 60\n', bubbles: true }));
  ed.dispatchEvent(new CustomEvent('docchange', { detail: 'rect 10 10 140 60\n', bubbles: true }));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => last() === 'One\n\n```draw\nrect 10 10 140 60\n```\n\nTwo\n');
  await until(() => document.activeElement === card(el, 1));
  undo(el);
  await until(() => last() === `One\n\n${FENCE}\n\nTwo\n`);
});

test('the Look menu shows each look in its own type and writes the head field', async () => {
  const { el, last } = await editor('# A title {.title}\n\nOne.\n\nTwo.\n');
  expect(inBar(el, 'write.look')!.textContent!.trim()).toBe('Look: Sans');
  expect(el.querySelector('.write-page')!.getAttribute('data-look')).toBe('sans');
  await pick(el, 'write.look', 'Book');
  await until(() => last() === '---\nlook: book\n---\n# A title {.title}\n\nOne.\n\nTwo.\n');
  const page = el.querySelector<HTMLElement>('.write-page')!;
  expect(page.getAttribute('data-look')).toBe('book');
  const second = page.querySelectorAll<HTMLElement>('.tx p')[1];
  expect(getComputedStyle(second).textIndent).not.toBe('0px');
  expect(getComputedStyle(second).textAlign).toBe('justify');
  expect(getComputedStyle(page.querySelector('.tx h1')!).fontFamily).toMatch(/^"IBM Plex Serif", Charter/);
  // Opened again, the samples are in their own type and Book is checked.
  await tapBar(el, 'write.look');
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role=menuitemcheckbox]')];
  expect(items.map((x) => x.querySelector('.to-menu-words > span')!.textContent)).toEqual(['Sans', 'Serif', 'Typewriter', 'Serif and sans', 'Sans and serif', 'Book', 'Newspaper']);
  expect(items.find((x) => x.getAttribute('aria-checked') === 'true')!.textContent).toContain('Book');
  expect(getComputedStyle(items[2].querySelector('.to-menu-words')!).fontFamily).toMatch(/mono|Menlo|Consolas/i);
  items[6].click();
  await until(() => (last() ?? '').startsWith('---\nlook: news\n---\n'));
  await pick(el, 'write.look', 'Sans');
  await until(() => last() === '# A title {.title}\n\nOne.\n\nTwo.\n');
  expect(el.querySelector('.write-page')!.getAttribute('data-look')).toBe('sans');
});

test('the editor opens with the caret at the start, not scrolled', async () => {
  const { el } = await editor('');
  await el.focusFirst();
  expect(el.text.hasFocus()).toBe(true);
  expect(el.text.sel).toEqual({ anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } });
  const { el: opened } = await editor(templates()[3].doc);
  await opened.focusFirst();
  const first = parse(templates()[3].doc).blocks.findIndex(isWords);
  expect(opened.text.sel?.focus).toEqual({ block: first, offset: 0 });
  expect(document.scrollingElement!.scrollTop).toBe(0);
});

/** What Google Docs copies for a heading and a two-level list: a <p> in each <li>, and styles for marks. */
const DOCS_LIST =
  '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span style="font-weight:400;">Plan</span></h2><ul style="padding-inline-start:48px;"><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:700;">Bold</span><span style="font-weight:400;"> start</span></p></li><ul><li dir="ltr" aria-level="2"><p dir="ltr" role="presentation"><span style="font-style:italic;">nested</span></p></li></ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span>**not bold**</span></p></li></ul></b>';

test('a paste from Google Docs keeps headings, list depth and marks', async () => {
  const { el, last } = await editor('');
  el.text.tx.focus();
  const dt = new DataTransfer();
  dt.setData('text/html', DOCS_LIST);
  dt.setData('text/plain', 'Plan\nBold start\nnested\n**not bold**');
  el.text.tx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await el.updateComplete;
  await tick();
  expect(last()).toBe('## Plan\n\n- **Bold** start\n  - *nested*\n- \\*\\*not bold\\*\\*\n');
  expect([...el.text.tx.querySelectorAll('li')].map((li) => [li.style.getPropertyValue('--d'), li.textContent])).toEqual([
    ['0', 'Bold start'],
    ['1', 'nested'],
    ['0', '**not bold**'],
  ]);
});

/* ---------- pictures the host stores ---------- */

/** A 1×1 PNG. */
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const png = (name = 'cat-on-mat.png', bytes: BlobPart = PNG as BlobPart) => new File([bytes], name, { type: 'image/png' });
/** Sets up a host that stores pictures for one test. Each file is kept here and served from a blob: address. */
function keepingPictures(): () => void {
  const kept = new Map<string, Blob>();
  const images = {
    maxBytes: 1024,
    put: async (file: Blob) => {
      const ref = `test:${kept.size + 1}`;
      kept.set(ref, file);
      return { ref };
    },
    url: (ref: string) => (kept.has(ref) ? URL.createObjectURL(kept.get(ref)!) : ''),
    bytes: async (ref: string) => new Uint8Array(await kept.get(ref)!.arrayBuffer()),
  };
  Object.assign(host, { images });
  return () => void delete (host as { images?: unknown }).images;
}

test('Insert has Picture only where the host stores pictures, and stores the file', async () => {
  const done = keepingPictures();
  const was = picker.choose;
  picker.choose = async () => png();
  try {
    const { el, last } = await editor('Before\n');
    el.text.focus();
    el.text.sel = { anchor: { block: 0, offset: 6 }, focus: { block: 0, offset: 6 } };
    await tick();
    const opener = el.querySelector<HTMLElement>('to-insert button')!;
    await pick(el, opener, 'Picture…');
    await until(() => !!last()?.includes('```image'));
    expect(last()).toBe('Before\n\n```image {alt="cat on mat" w=1 h=1}\ntest:1\n```\n\n<br>\n');
    await until(() => !!el.querySelector('.write-picture img'));
    const img = el.querySelector<HTMLImageElement>('.write-picture img')!;
    expect(img.alt).toBe('cat on mat');
    expect(img.getAttribute('src')).toMatch(/^blob:/);
    expect(el.querySelector('.write-picture figcaption')!.textContent).toContain('cat on mat');
    // On the selected card, Edit is Describe picture. Enter opens the words as a field, and Enter again keeps them, in
    // one step.
    el.querySelector<HTMLElement>('.tx-card')!.focus();
    await until(() => el.cardAt === 1);
    expect(el.editLabel(1)).toBe('Describe picture');
    key(el.querySelector<HTMLElement>('.tx-card')!, 'Enter');
    await until(() => !!el.querySelector<HTMLInputElement>('.write-alt'));
    const field = el.querySelector<HTMLInputElement>('.write-alt')!;
    expect(field.value).toBe('cat on mat');
    field.value = 'A cat on a mat';
    key(field, 'Enter');
    await until(() => !!last()?.includes('alt="A cat on a mat"'));
    expect(last()).toBe('Before\n\n```image {alt="A cat on a mat" w=1 h=1}\ntest:1\n```\n\n<br>\n');
    await until(() => !el.querySelector('.write-alt'));
    // Escape cancels the edit.
    key(el.querySelector<HTMLElement>('.tx-card')!, 'Enter');
    await until(() => !!el.querySelector<HTMLInputElement>('.write-alt'));
    el.querySelector<HTMLInputElement>('.write-alt')!.value = 'Nothing';
    key(el.querySelector<HTMLInputElement>('.write-alt')!, 'Escape');
    await until(() => !el.querySelector('.write-alt'));
    expect(last()).toContain('alt="A cat on a mat"');
    // Align from the card shows the picture at its own size on that side, in one step. Choosing the same alignment
    // again restores the column's width.
    const alignButton = (label: string) => document.querySelector<HTMLButtonElement>(`to-context.write-cardbar .to-context:popover-open button[aria-label="${label}"]`);
    el.querySelector<HTMLElement>('.tx-card')!.focus();
    await until(() => !!alignButton('Align right'));
    expect(barItems()).toEqual(expect.arrayContaining(['Align left', 'Center', 'Align right']));
    alignButton('Align right')!.click();
    await until(() => !!last()?.includes('align=right'));
    expect(last()).toBe('Before\n\n```image {alt="A cat on a mat" w=1 h=1 align=right}\ntest:1\n```\n\n<br>\n');
    await until(() => !!el.querySelector('.write-picture-right'));
    expect(el.pictureAlign(1)).toBe('right');
    await until(() => !!alignButton('Align right'));
    expect(alignButton('Align right')!.getAttribute('aria-pressed')).toBe('true');
    alignButton('Align right')!.click();
    await until(() => !last()?.includes('align='));
    // Center and Align left, one step each.
    await until(() => !!alignButton('Center'));
    alignButton('Center')!.click();
    await until(() => !!last()?.includes('align=center'));
    await until(() => !!alignButton('Align left'));
    alignButton('Align left')!.click();
    await until(() => !!last()?.includes('align=left'));
    el.alignPicture(1, 'left');
    await until(() => !last()?.includes('align='));
    await until(() => !el.querySelector('.write-picture-right'));
    expect(el.pictureAlign(1)).toBeNull();
    // A pasted picture file is stored too, and goes after the selected card. A file over the host's limit is not added.
    const dt = new DataTransfer();
    dt.items.add(png('stoop.png'));
    el.querySelector<HTMLElement>('.tx-card')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await until(() => !!last()?.includes('test:2'));
    expect(last()).toBe('Before\n\n```image {alt="A cat on a mat" w=1 h=1}\ntest:1\n```\n\n```image {alt=stoop w=1 h=1}\ntest:2\n```\n\n<br>\n');
    const heavy = new DataTransfer();
    heavy.items.add(png('heavy.png', new Uint8Array(2048)));
    const before = last();
    el.querySelector<HTMLElement>('.tx-card')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: heavy, bubbles: true, cancelable: true }));
    await tick();
    await tick();
    expect(last()).toBe(before);
  } finally {
    picker.choose = was;
    done();
  }
});

test('where the host stores no pictures, a picture is a card with a message', async () => {
  const { el } = await editor('```image {alt="The stoop" w=640 h=480}\nasset:x\n```\n');
  await until(() => !!el.querySelector('.write-picture-gone'));
  expect(el.querySelector('.write-picture-gone')!.textContent).toBe('Picture not kept here');
  expect(el.querySelector('.write-picture img, img')).toBeNull();
  expect(el.querySelector('.write-picture figcaption')!.textContent).toContain('The stoop');
  expect(el.editLabel(0)).toBe('Describe picture');
  expect(el.opensIn(0)).toBe(false);
  const opener = el.querySelector<HTMLElement>('to-insert button')!;
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open [role^=menuitem]'));
  const labels = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].map((x) => x.textContent!.trim());
  expect(labels.filter((l) => /Picture/.test(l))).toEqual([]);
  opener.click();
});

test("a numbered list's numbers fit before the text past 9 and past 99", async () => {
  const items = Array.from({ length: 120 }, (_, i) => `${i + 1}. Item ${i + 1}`).join('\n');
  const { el } = await editor(`${items}\n   1. Under\n`);
  const lis = [...el.querySelectorAll<HTMLLIElement>('to-text .tx li[data-n]')];
  expect(lis.length).toBe(121);
  const ctx = document.createElement('canvas').getContext('2d')!;
  for (const li of [lis[0], lis[8], lis[9], lis[98], lis[99], lis[119], lis[120]]) {
    const box = li.getBoundingClientRect();
    const mark = getComputedStyle(li, '::before');
    ctx.font = `${mark.fontWeight} ${mark.fontSize} ${mark.fontFamily}`;
    const width = ctx.measureText(`${li.dataset.n}.`).width;
    const left = box.left + parseFloat(mark.left);
    const words = box.left + parseFloat(getComputedStyle(li).paddingLeft);
    expect(left + width, `${li.dataset.n}.`).toBeLessThanOrEqual(words - 2);
  }
});

test("a Link column's cells open web, email and phone addresses", async () => {
  const { el } = await editor('Name | Link:url\n--- | ---\nSite | https://aboard.com\nEmail | mailto:paul@example.com\nPhone | tel:+12125550100\nRole | President\n');
  await until(() => !!el.querySelector('to-write-table'));
  const go = (ref: string) => cell(el, ref).closest('td')!.querySelector<HTMLAnchorElement>('a.wt-go');
  expect(go('B1')!.href).toBe('https://aboard.com/');
  expect(go('B1')!.target).toBe('_blank');
  expect(go('B1')!.rel).toBe('noopener');
  expect(go('B2')!.href).toBe('mailto:paul@example.com');
  expect(go('B3')!.href).toBe('tel:+12125550100');
  expect(go('B4')).toBeNull();
  expect(go('A1')).toBeNull();
  expect(cell(el, 'B1').classList.contains('link')).toBe(true);
  cell(el, 'B1').focus();
  await el.updateComplete;
  await until(() => go('B1') === null);
});

test('Replace works in text, notes, cells and fields, one undo step each', async () => {
  const text = '---\nto: Ann Lee\n---\nDear **Ann**, ann and Ann^[Ann too]\n\nWho | Sum\n--- | ---\nAnn | 1\nAnn | 2\n{lock=A1}\n\n```outline\n- Ann\n```\n';
  const { el, last } = await editor(text);
  const box = await find(el);
  const field = (sel: string) => box.querySelector<HTMLInputElement>(sel)!;
  field('.to-find-input').value = 'ann';
  field('.to-find-input').dispatchEvent(new Event('input'));
  await box.updateComplete;
  // The field, three in the text, the note, two cells, and the outline's picture and name.
  await until(() => /of 9/.test(box.querySelector('.to-find-count')!.textContent!));
  expect(el.querySelectorAll('[data-found]').length).toBe(3);
  box.querySelector<HTMLButtonElement>('.to-find-more')!.click();
  await until(() => document.activeElement === field('.to-find-put'));
  await box.updateComplete;
  // The first match is the field, and the next is in the text, in bold.
  box.next();
  field('.to-find-put').value = 'Bo';
  field('.to-find-one').click();
  await until(() => last()?.includes('Dear **Bo**, ann') === true);
  expect(last()).toContain('to: Ann Lee');
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }));
  await until(() => last() === text);
  field('.to-find-all').click();
  await until(() => last() !== text);
  expect(last()).toBe(text.replaceAll(/ann/gi, 'Bo').replace('Bo | 1', 'Ann | 1').replace('- Bo', '- Ann'));
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }));
  await until(() => last() === text);
  box.close();
  expect(el.querySelectorAll('[data-found]').length).toBe(0);
});

test('at phone width the find box fits the screen, also with Replace open', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor('Thank you for the lamp.\n');
    const box = await find(el);
    const fits = () => {
      const all = [...box.querySelectorAll('input, button')].map((e) => e.getBoundingClientRect());
      for (const r of all) expect([r.left >= 0, r.right <= 390, r.width >= 40, r.top >= 0, r.bottom <= 844]).toEqual([true, true, true, true, true]);
      return all.length;
    };
    const few = fits();
    box.querySelector<HTMLButtonElement>('.to-find-more')!.click();
    await until(() => document.activeElement === box.querySelector('.to-find-put'));
    expect(fits()).toBe(few + 3);
    box.close();
  } finally {
    await page.viewport(1100, 800);
  }
});
