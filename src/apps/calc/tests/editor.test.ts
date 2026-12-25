// The Calculator editor in a real browser: typing lines and the on-screen keys, editing and selecting lines on the
// tape, recall, undo and focus, the graph, and the phone layout.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import '../../../styles.css';
import '../editor.ts';
import type { ToCalcEditor } from '../editor.ts';
import { hasEngine } from '../model.ts';
import { tick, until } from '../../../../test/browser/helpers.ts';
import { remScale } from '../../../kit/ui/zoom.ts';

async function editor(value = ''): Promise<{ el: ToCalcEditor; changes: string[]; last: () => string | undefined }> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-calc-editor') as ToCalcEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  return { el, changes, last: () => changes.at(-1) };
}
const settle = async (el: ToCalcEditor) => {
  await el.updateComplete;
  await tick(10);
  await el.updateComplete;
};
const display = (el: HTMLElement) => el.querySelector<HTMLInputElement>('.calc-display')!;
const lines = (el: HTMLElement) => [...el.querySelectorAll<HTMLInputElement>('.calc-line')].map((x) => x.value);
const answers = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.calc-ans')].map((x) => x.textContent!.trim());
const whys = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.calc-why')].map((x) => x.textContent!.trim());
const liveText = (el: HTMLElement) => el.querySelector('.calc-live')!.textContent!.trim();
const key = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`.calc-key[aria-label="${label}"]`)!;
const bar = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`to-bar button[aria-label="${label}"]`)!;
async function typeIn(el: ToCalcEditor, input: HTMLInputElement, s: string) {
  input.focus();
  input.value = s;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: s, inputType: 'insertText' }));
  await settle(el);
}
async function press(el: ToCalcEditor, input: HTMLInputElement, k: string) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  await settle(el);
}
async function pick(el: ToCalcEditor, opener: HTMLElement, label: string) {
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(label));
  if (!item) throw new Error(`no item ${label} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await settle(el);
}

test('draws each line of the tape with its answer, and a hint when empty', async () => {
  const { el } = await editor('a = 6\na * 7\nnope\n');
  expect(lines(el)).toEqual(['a = 6', 'a * 7', 'nope']);
  await until(() => hasEngine());
  await settle(el);
  // "a = 6" already shows its answer.
  expect(answers(el)).toEqual(['= 42']);
  expect(whys(el)).toEqual(['Unknown: nope']);
  expect(bar(el, 'Calculator').getAttribute('aria-pressed')).toBe('true');
  expect(bar(el, 'Graph').getAttribute('aria-pressed')).toBe('false');
  expect(el.querySelector('.calc-graph')).toBeNull();
  const empty = await editor('');
  expect(empty.el.querySelector('.calc-empty')!.textContent).toContain('press Enter');
  expect(bar(empty.el, 'Clear the tape').disabled).toBe(true);
});

test('a sentence is a note with no answer, and a typo says what is unknown', async () => {
  const { el } = await editor('Check the dose with a pharmacist.\nweight = 18\nweight * 15\n3 inch to cmm\n');
  expect(lines(el)).toEqual(['Check the dose with a pharmacist.', 'weight = 18', 'weight * 15', '3 inch to cmm']);
  const rows = [...el.querySelectorAll<HTMLElement>('.calc-row')];
  expect(rows.map((r) => r.classList.contains('calc-note'))).toEqual([true, false, false, false]);
  expect(rows[0].querySelector('.calc-ans')).toBeNull();
  await until(() => hasEngine());
  await settle(el);
  expect(answers(el)).toEqual(['= 270']);
  expect(whys(el)).toEqual(['Unknown: cmm']);
  expect(getComputedStyle(rows[0].querySelector('.calc-line')!).fontFamily).not.toBe(getComputedStyle(rows[1].querySelector('.calc-line')!).fontFamily);
});

test('the answer shows while typing, and Enter adds the line to the tape', async () => {
  const { el, last, changes } = await editor('');
  await typeIn(el, display(el), 'price = 2.5 * 4');
  expect(liveText(el)).toBe('= 10');
  expect(changes).toEqual([]);
  await press(el, display(el), 'Enter');
  expect(last()).toBe('price = 2.5 * 4\n');
  expect(display(el).value).toBe('');
  await typeIn(el, display(el), 'price * 3');
  expect(liveText(el)).toBe('= 30');
  await press(el, display(el), 'Enter');
  expect(last()).toBe('price = 2.5 * 4\nprice * 3\n');
  expect(answers(el)).toEqual(['= 10', '= 30']);
  // Up recalls earlier lines, Down goes forward again, and Escape clears.
  await press(el, display(el), 'ArrowUp');
  expect(display(el).value).toBe('price * 3');
  await press(el, display(el), 'ArrowUp');
  expect(display(el).value).toBe('price = 2.5 * 4');
  await press(el, display(el), 'ArrowDown');
  expect(display(el).value).toBe('price * 3');
  await press(el, display(el), 'Escape');
  expect(display(el).value).toBe('');
});

test('the on-screen keys type at the caret and leave the focus in the line', async () => {
  const { el, last } = await editor('');
  for (const k of ['1', '2', '+', '3']) key(el, k).click();
  await settle(el);
  expect(display(el).value).toBe('12+3');
  expect(liveText(el)).toBe('= 15');
  // With the caret between 1 and 2, the digit goes there.
  display(el).setSelectionRange(1, 1);
  key(el, '0').click();
  await settle(el);
  expect(display(el).value).toBe('102+3');
  key(el, 'Backspace').click();
  await settle(el);
  expect(display(el).value).toBe('12+3');
  key(el, 'Square root').click();
  await settle(el);
  expect(display(el).value).toBe('1sqrt(2+3');
  key(el, 'Clear the line').click();
  await settle(el);
  expect(display(el).value).toBe('');
  for (const k of ['6', '×', '7']) key(el, k).click();
  await settle(el);
  expect(liveText(el)).toBe('= 42');
  // The key cancels its mousedown, so the focus stays in the line.
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  key(el, '=').dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  key(el, '=').click();
  await settle(el);
  expect(last()).toBe('6×7\n');
  expect(answers(el)).toEqual(['= 42']);
  // ans is the previous answer.
  for (const k of ['Previous answer', '+', '1', '=']) key(el, k).click();
  await settle(el);
  expect(last()).toBe('6×7\nans+1\n');
  expect(answers(el)).toEqual(['= 42', '= 43']);
});

test('a sign typed right after = continues from the last answer', async () => {
  const { el, last } = await editor('');
  const say = async (s: string) => {
    await typeIn(el, display(el), s);
    return display(el).value;
  };
  // With no answer yet, a minus is only a minus.
  expect(await say('-')).toBe('-');
  await say('80 + 20%');
  await press(el, display(el), 'Enter');
  expect(answers(el)).toEqual(['= 96']);
  expect(await say('*')).toBe('ans*');
  expect(display(el).selectionStart).toBe(4);
  await say('ans*2');
  expect(liveText(el)).toBe('= 192');
  await press(el, display(el), 'Enter');
  for (const k of ['−', '1', '=']) key(el, k).click();
  await settle(el);
  expect(last()).toBe('80 + 20%\nans*2\nans−1\n');
  expect(answers(el)).toEqual(['= 96', '= 192', '= 191']);
  // C, a digit, or a recalled line that was cleared all start a new line.
  key(el, 'Clear the line').click();
  expect(await say('-')).toBe('-');
  await say('5');
  await press(el, display(el), 'Enter');
  expect(await say('7')).toBe('7');
  await say('');
  expect(await say('-')).toBe('-');
  // A line with no answer has nothing to continue from.
  await say('nope');
  await press(el, display(el), 'Enter');
  expect(await say('+')).toBe('+');
});

test('a line with no answer says why, in full on a phone', async () => {
  const { el } = await editor('5 kg to m\n5 +\n1/0\nfoo + 1\nlog(0)\n');
  await until(() => hasEngine());
  await settle(el);
  expect(whys(el)).toEqual(['Units don’t match', 'Unfinished', 'Can’t divide by 0', 'Unknown: foo', 'No answer']);
  expect(answers(el)).toEqual([]);
  for (const x of el.querySelectorAll<HTMLElement>('.calc-why')) expect(x.scrollWidth).toBeLessThanOrEqual(x.clientWidth);
});

test('on a phone, the line and the keys stay in place as the tape grows', async () => {
  await page.viewport(390, 700);
  try {
    const { el } = await editor(Array.from({ length: 14 }, (_, i) => `${i} + 1`).join('\n') + '\n');
    // As on the site, the column scrolls and not the document.
    Object.assign(el.closest('main')!.style, { height: '700px', overflow: 'auto' });
    display(el).scrollIntoView({ block: 'center' });
    const top = () => display(el).getBoundingClientRect().top;
    const was = top();
    for (const s of ['7 * 6', '8 * 7']) {
      await typeIn(el, display(el), s);
      await press(el, display(el), 'Enter');
      expect(Math.abs(top() - was)).toBeLessThan(2);
    }
    expect(lines(el)).toHaveLength(16);
  } finally {
    await page.viewport(1280, 800);
  }
});

test('a tape line can be edited or deleted, and an answer inserted in the line', async () => {
  const { el, last } = await editor('a = 1\na + 1\na * 10\n');
  const second = el.querySelectorAll<HTMLInputElement>('.calc-line')[0];
  second.value = 'a = 5';
  second.dispatchEvent(new Event('change', { bubbles: true }));
  await settle(el);
  expect(last()).toBe('a = 5\na + 1\na * 10\n');
  expect(answers(el)).toEqual(['= 6', '= 50']);
  el.querySelector<HTMLButtonElement>('.calc-ans')!.click();
  await settle(el);
  expect(display(el).value).toBe('6');
  el.querySelector<HTMLButtonElement>('button[aria-label="Delete line 2"]')!.click();
  await settle(el);
  expect(last()).toBe('a = 5\na * 10\n');
  const now = el.querySelectorAll<HTMLInputElement>('.calc-line')[1];
  now.value = '';
  now.dispatchEvent(new Event('change', { bubbles: true }));
  await settle(el);
  expect(last()).toBe('a = 5\n');
  // Undo reverts each step, and Clear the tape removes all lines.
  bar(el, 'Undo').click();
  await settle(el);
  expect(lines(el)).toEqual(['a = 5', 'a * 10']);
  bar(el, 'Clear the tape').click();
  await settle(el);
  expect(last()).toBe('');
  expect(lines(el)).toEqual([]);
});

test('Insert adds a function at the caret, and units and algebra work', async () => {
  const { el, last } = await editor('');
  await until(() => hasEngine());
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert button')!, 'Sine');
  expect(display(el).value).toBe('sin(');
  await typeIn(el, display(el), '3 inch');
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert button')!, 'Convert to');
  expect(display(el).value).toBe('3 inch to ');
  await typeIn(el, display(el), '3 inch to cm');
  expect(liveText(el)).toBe('= 7.62 cm');
  await press(el, display(el), 'Enter');
  expect(last()).toBe('3 inch to cm\n');
  expect(answers(el)).toEqual(['= 7.62 cm']);
});

test('the graph mode draws curves above the tape and has a key for x', async () => {
  const { el, last } = await editor('2+2\n');
  bar(el, 'Graph').click();
  await settle(el);
  expect(last()).toBe('---\nmode: graph\n---\n');
  expect(bar(el, 'Graph').getAttribute('aria-pressed')).toBe('true');
  // Choosing the mode focuses the line, ready for the first curve.
  expect(document.activeElement).toBe(display(el));
  expect(el.querySelector('.calc-graph svg')).not.toBeNull();
  expect(key(el, 'x').textContent).toBe('x');
  for (const k of ['x', '^', '2']) key(el, k).click();
  await settle(el);
  expect(liveText(el)).toBe('at x = 1: 1');
  key(el, '=').click();
  await settle(el);
  expect(last()).toBe('---\nmode: graph\n---\nx^2\n');
  expect(el.querySelector('.calc-graph')!.innerHTML).toContain('y = x^2');
  expect(el.querySelectorAll('.calc-swatch')).toHaveLength(1);
  // A repeated curve is not drawn twice.
  await typeIn(el, display(el), 'x^2');
  await press(el, display(el), 'Enter');
  expect(last()).toBe('---\nmode: graph\n---\nx^2\n');
  // Back to the calculator. One undo restores the graph.
  bar(el, 'Calculator').click();
  await settle(el);
  expect(last()).toBe('');
  bar(el, 'Undo').click();
  await settle(el);
  expect(last()).toBe('---\nmode: graph\n---\nx^2\n');
});

test('plain text opened as a calculator becomes a tape in one undo step', async () => {
  const { el, changes } = await editor('# Sums\n\n- 2+2 = 4\n- a = 12\n');
  expect(changes).toEqual(['---\ntitle: Sums\n---\n2+2\na = 12\n']);
  expect(lines(el)).toEqual(['2+2', 'a = 12']);
  // After the undo it is plain text again, and the next command first makes it a tape.
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(changes.at(-1)).toBe('# Sums\n\n- 2+2 = 4\n- a = 12\n');
  await typeIn(el, display(el), 'a / 4');
  await press(el, display(el), 'Enter');
  expect(changes.at(-1)).toBe('---\ntitle: Sums\n---\n2+2\na = 12\na / 4\n');
});

test('at phone width keys and rows are finger-sized and typing does not scroll', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor('food = 164.50\ndrinks = 58\ntip = (food + drinks) * 18%\n');
    for (const k of el.querySelectorAll<HTMLElement>('.calc-key')) {
      const box = k.getBoundingClientRect();
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    for (const r of el.querySelectorAll<HTMLElement>('.calc-row')) expect(r.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    // At the default size a phone is 300 stylesheet pixels wide. The keys are a grid of five to a row, inside the
    // screen.
    const keys = [...el.querySelectorAll<HTMLElement>('.calc-key')].map((k) => k.getBoundingClientRect());
    const rows = new Map<number, DOMRect[]>();
    for (const k of keys) rows.set(Math.round(k.top), [...(rows.get(Math.round(k.top)) ?? []), k]);
    expect(rows.size).toBeGreaterThan(1);
    for (const row of rows.values()) {
      expect(row).toHaveLength(5);
      for (let i = 1; i < row.length; i++) expect(row[i].left).toBeGreaterThanOrEqual(row[i - 1].right - 1);
      expect(row[0].left).toBeGreaterThanOrEqual(0);
      expect(row.at(-1)!.right).toBeLessThanOrEqual(390);
    }
    const barEl = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...barEl.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(Math.round(barEl.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // The keys are below the tape, with the line just above them.
    expect(display(el).getBoundingClientRect().top).toBeGreaterThan(el.querySelector('.calc-tape')!.getBoundingClientRect().bottom);
    expect(el.querySelector('.calc-keys')!.getBoundingClientRect().top).toBeGreaterThan(display(el).getBoundingClientRect().bottom);
    for (const box of [display(el), ...el.querySelectorAll<HTMLInputElement>('.calc-line')]) expect(parseFloat(getComputedStyle(box).fontSize)).toBeGreaterThanOrEqual(16);
    await typeIn(el, display(el), 'tip / 6');
    key(el, '=').click();
    await settle(el);
    expect(document.scrollingElement!.scrollTop).toBe(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    // The graph also fits the screen.
    bar(el, 'Graph').click();
    await settle(el);
    expect(el.querySelector('.calc-graph svg')!.getBoundingClientRect().width).toBeLessThanOrEqual(390);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- the editing keys all editors share ---------- */

const keyOn = (on: Element, k: string, o: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...o });
  on.dispatchEvent(e);
  return e;
};
const lineBox = (el: HTMLElement, i: number) => el.querySelectorAll<HTMLInputElement>('.calc-line')[i];
const tapeBox = (el: HTMLElement) => el.querySelector<HTMLElement>('.calc-tape')!;
const chosen = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.calc-row')].map((r, i) => (r.classList.contains('ranged') ? i : -1)).filter((i) => i >= 0);
const contextLabels = () => [...document.querySelectorAll<HTMLElement>('to-context.to-rows-context button')].map((b) => b.getAttribute('aria-label'));
const contextButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('to-context.to-rows-context button')].find((b) => b.getAttribute('aria-label') === label)!;
const clip = (type: string, on: Element, dt = new DataTransfer()) => {
  const e = new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true });
  on.dispatchEvent(e);
  return { dt, e };
};
const pointer = (type: string, x: number, y: number, buttons = 1) =>
  new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons, pointerId: 7, isPrimary: true, bubbles: true, pointerType: 'mouse' });
const mid = (e: Element) => {
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
async function tapGrip(el: ToCalcEditor, i: number) {
  const g = el.querySelectorAll<HTMLElement>('.calc-grip')[i];
  const { x, y } = mid(g);
  g.dispatchEvent(pointer('pointerdown', x, y));
  g.dispatchEvent(pointer('pointerup', x, y, 0));
  g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle(el);
}
/** Whether a keydown reaches the window, where the shell handles Mod+Z. */
function reachesWindow(on: Element, o: KeyboardEventInit): boolean {
  let heard = false;
  const hear = () => (heard = true);
  window.addEventListener('keydown', hear);
  keyOn(on, 'z', o);
  window.removeEventListener('keydown', hear);
  return heard;
}

test('Mod+Z undoes in a box with uncommitted text, and in the document otherwise', async () => {
  const { el } = await editor('1+1\n2+2\n');
  // With the line empty the key reaches the shell. With text in it, the box keeps the key.
  display(el).focus();
  expect(reachesWindow(display(el), { ctrlKey: true })).toBe(true);
  await typeIn(el, display(el), '3+');
  expect(reachesWindow(display(el), { ctrlKey: true })).toBe(false);
  expect(reachesWindow(display(el), { ctrlKey: true, shiftKey: true })).toBe(false);
  // The same for a tape line with an uncommitted change.
  const box = lineBox(el, 0);
  box.focus();
  expect(reachesWindow(box, { metaKey: true })).toBe(true);
  box.value = '1+5';
  expect(reachesWindow(box, { metaKey: true })).toBe(false);
});

test('undo restores the focus to the line it changed', async () => {
  const { el, last } = await editor('a = 1\na + 1\na * 10\n');
  const x = el.querySelector<HTMLButtonElement>('button[aria-label="Delete line 2"]')!;
  x.focus();
  x.click();
  await settle(el);
  expect(lines(el)).toEqual(['a = 1', 'a * 10']);
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toEqual(['a = 1', 'a + 1', 'a * 10']);
  expect(document.activeElement).toBe(lineBox(el, 1));
  // After an edit in a tape line, undo puts the caret back in it.
  const box = lineBox(el, 2);
  box.focus();
  box.value = 'a * 20';
  box.setSelectionRange(3, 3);
  keyOn(box, 'Enter');
  await settle(el);
  expect(last()).toBe('a = 1\na + 1\na * 20\n');
  expect(document.activeElement).toBe(display(el));
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toEqual(['a = 1', 'a + 1', 'a * 10']);
  expect(document.activeElement).toBe(lineBox(el, 2));
  // After an edit in the entry line, undo returns there.
  await typeIn(el, display(el), '7*6');
  await press(el, display(el), 'Enter');
  lineBox(el, 0).focus();
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toHaveLength(3);
  expect(document.activeElement).toBe(display(el));
});

test('Up with a modifier does not recall, and Escape with one does not clear', async () => {
  const { el } = await editor('1+1\n2+2\n');
  await typeIn(el, display(el), '9*9');
  for (const o of [{ shiftKey: true }, { altKey: true }, { metaKey: true }, { ctrlKey: true }]) {
    const e = keyOn(display(el), 'ArrowUp', o);
    await settle(el);
    expect(e.defaultPrevented).toBe(false);
    expect(display(el).value).toBe('9*9');
  }
  await press(el, display(el), 'ArrowUp');
  expect(display(el).value).toBe('2+2');
});

test('the Enter that ends an IME composition does not commit the line', async () => {
  const { el, changes } = await editor('1+1\n');
  await typeIn(el, display(el), '2+2');
  const e = keyOn(display(el), 'Enter', { isComposing: true });
  await settle(el);
  expect(e.defaultPrevented).toBe(false);
  expect(changes).toEqual([]);
  expect(display(el).value).toBe('2+2');
  const box = lineBox(el, 0);
  box.focus();
  keyOn(box, 'Enter', { isComposing: true });
  await settle(el);
  expect(document.activeElement).toBe(box);
});

test('in a tape line, Escape cancels and then selects, and Enter commits', async () => {
  const { el, last, changes } = await editor('1+1\n2+2\n3+3\n');
  const box = lineBox(el, 1);
  box.focus();
  box.value = '2+20';
  keyOn(box, 'Escape');
  await settle(el);
  expect(box.value).toBe('2+2');
  expect(document.activeElement).toBe(box);
  keyOn(box, 'Escape');
  await settle(el);
  expect(chosen(el)).toEqual([1]);
  expect(document.activeElement).toBe(tapeBox(el));
  // Escape on the selected line returns to its text.
  keyOn(tapeBox(el), 'Escape');
  await settle(el);
  expect(chosen(el)).toEqual([]);
  expect(document.activeElement).toBe(lineBox(el, 1));
  expect(changes).toEqual([]);
  // Up and Down go between lines and keep the caret's column. Down from the last goes to the entry line.
  lineBox(el, 1).setSelectionRange(1, 1);
  keyOn(lineBox(el, 1), 'ArrowDown');
  await settle(el);
  expect(document.activeElement).toBe(lineBox(el, 2));
  expect(lineBox(el, 2).selectionStart).toBe(1);
  keyOn(lineBox(el, 2), 'ArrowDown');
  await settle(el);
  expect(document.activeElement).toBe(display(el));
  lineBox(el, 2).focus();
  keyOn(lineBox(el, 2), 'ArrowUp');
  await settle(el);
  expect(document.activeElement).toBe(lineBox(el, 1));
  // Enter commits the change and moves the caret to the entry line.
  lineBox(el, 1).value = '2*2';
  keyOn(lineBox(el, 1), 'Enter');
  await settle(el);
  expect(last()).toBe('1+1\n2*2\n3+3\n');
  expect(document.activeElement).toBe(display(el));
});

test('in a tape line, keys move, duplicate and delete the line', async () => {
  const { el, last } = await editor('a = 2\nb = a * 3\nb + 1\n');
  const box = lineBox(el, 2);
  box.focus();
  box.setSelectionRange(2, 2);
  keyOn(box, 'ArrowUp', { altKey: true });
  await settle(el);
  expect(last()).toBe('a = 2\nb + 1\nb = a * 3\n');
  expect(document.activeElement).toBe(lineBox(el, 1));
  expect(lineBox(el, 1).selectionStart).toBe(2);
  // Uncommitted text moves with the line, in the same step.
  lineBox(el, 1).value = 'b + 2';
  keyOn(lineBox(el, 1), 'ArrowDown', { altKey: true });
  await settle(el);
  expect(last()).toBe('a = 2\nb = a * 3\nb + 2\n');
  expect(document.activeElement).toBe(lineBox(el, 2));
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toEqual(['a = 2', 'b + 1', 'b = a * 3']);
  // Mod+D puts a copy under it, with the caret in the copy.
  keyOn(lineBox(el, 0), 'd', { ctrlKey: true });
  await settle(el);
  expect(last()).toBe('a = 2\na = 2\nb + 1\nb = a * 3\n');
  expect(document.activeElement).toBe(lineBox(el, 1));
  // Backspace in an empty line removes it and puts the caret at the end of the line before.
  lineBox(el, 1).value = '';
  const e = keyOn(lineBox(el, 1), 'Backspace');
  await settle(el);
  expect(e.defaultPrevented).toBe(true);
  expect(last()).toBe('a = 2\nb + 1\nb = a * 3\n');
  expect(document.activeElement).toBe(lineBox(el, 0));
  expect(lineBox(el, 0).selectionStart).toBe(5);
});

test('whole lines can be selected, moved, duplicated and deleted', async () => {
  const { el, last } = await editor('1+1\n2+2\n3+3\n4+4\n');
  await tapGrip(el, 1);
  expect(chosen(el)).toEqual([1]);
  expect(document.activeElement).toBe(tapeBox(el));
  expect(el.querySelectorAll('.calc-row')[1].querySelector('.calc-grip')!.getAttribute('aria-pressed')).toBe('true');
  expect(contextLabels()).toEqual(['Edit', 'Move up', 'Move down', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  keyOn(tapeBox(el), 'ArrowDown', { shiftKey: true });
  await settle(el);
  expect(chosen(el)).toEqual([1, 2]);
  keyOn(tapeBox(el), 'ArrowUp', { altKey: true });
  await settle(el);
  expect(last()).toBe('2+2\n3+3\n1+1\n4+4\n');
  expect(chosen(el)).toEqual([0, 1]);
  // The bar's Move down, for touch.
  contextButton('Move down').click();
  await settle(el);
  expect(last()).toBe('1+1\n2+2\n3+3\n4+4\n');
  expect(chosen(el)).toEqual([1, 2]);
  keyOn(tapeBox(el), 'd', { ctrlKey: true });
  await settle(el);
  expect(last()).toBe('1+1\n2+2\n3+3\n2+2\n3+3\n4+4\n');
  expect(chosen(el)).toEqual([3, 4]);
  keyOn(tapeBox(el), 'Delete');
  await settle(el);
  expect(last()).toBe('1+1\n2+2\n3+3\n4+4\n');
  expect(chosen(el)).toEqual([]);
  // Undo restores the lines and the selection.
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toHaveLength(6);
  expect(chosen(el)).toEqual([3, 4]);
  // Typing with lines selected does nothing.
  keyOn(tapeBox(el), '7');
  await settle(el);
  expect(lines(el)).toHaveLength(6);
  // Mod+A in a box selects its text, and again selects the whole tape.
  keyOn(tapeBox(el), 'Escape');
  await settle(el);
  const box = lineBox(el, 0);
  box.focus();
  box.setSelectionRange(1, 1);
  expect(keyOn(box, 'a', { ctrlKey: true }).defaultPrevented).toBe(false);
  box.select();
  keyOn(box, 'a', { ctrlKey: true });
  await settle(el);
  expect(chosen(el)).toEqual([0, 1, 2, 3, 4, 5]);
});

test('lines copy as TLO and HTML, and several pasted lines are one undo step', async () => {
  const { el, last } = await editor('a = 2*3\nb = a + 1\nb^2\n');
  await tapGrip(el, 0);
  const { dt } = clip('copy', tapeBox(el));
  expect(dt.getData('text/plain')).toBe('a = 2*3\n');
  expect(dt.getData('text/html')).toContain('content="TinyLittleOffice"');
  await tapGrip(el, 2);
  const cut = clip('cut', tapeBox(el)).dt;
  await settle(el);
  expect(cut.getData('text/plain')).toBe('b^2\n');
  expect(last()).toBe('a = 2*3\nb = a + 1\n');
  // Pasted over a selected line, it replaces it.
  await tapGrip(el, 1);
  clip('paste', tapeBox(el), cut);
  await settle(el);
  expect(last()).toBe('a = 2*3\nb^2\n');
  // Pasted into the entry line, our own copy gives plain text without escapes.
  display(el).focus();
  const own = clip('paste', display(el), dt);
  await settle(el);
  expect(own.e.defaultPrevented).toBe(true);
  expect(display(el).value).toBe('a = 2*3');
  await press(el, display(el), 'Escape');
  // A pasted column of sums adds a line for each, and one undo removes them all.
  const column = new DataTransfer();
  column.setData('text/plain', '10 + 5\n20 * 2\n\n7 - 1 = 6\n');
  clip('paste', display(el), column);
  await settle(el);
  expect(last()).toBe('a = 2*3\nb^2\n10 + 5\n20 * 2\n7 - 1\n');
  expect(answers(el).slice(2)).toEqual(['= 15', '= 40', '= 6']);
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
  expect(lines(el)).toEqual(['a = 2*3', 'b^2']);
  // Into a tape line at the caret: the first joins the text before it, the rest go after.
  const box = lineBox(el, 1);
  box.focus();
  box.setSelectionRange(3, 3);
  const two = new DataTransfer();
  two.setData('text/plain', '+1\n5*5');
  clip('paste', box, two);
  await settle(el);
  expect(last()).toBe('a = 2*3\nb^2+1\n5*5\n');
  expect(document.activeElement).toBe(lineBox(el, 2));
  // A single line of text is left to the box.
  const one = new DataTransfer();
  one.setData('text/plain', '42');
  expect(clip('paste', display(el), one).e.defaultPrevented).toBe(false);
});

test('a line dragged by its grip lands after the line it is dropped on', async () => {
  const { el, last } = await editor('1\n2\n3\n');
  const g = el.querySelectorAll<HTMLElement>('.calc-grip')[0];
  const from = mid(g);
  const to = mid(el.querySelectorAll('.calc-row')[2]);
  g.dispatchEvent(pointer('pointerdown', from.x, from.y));
  g.dispatchEvent(pointer('pointermove', from.x, from.y + 10));
  await settle(el);
  expect(el.querySelectorAll('.calc-row')[0].classList.contains('dragging')).toBe(true);
  g.dispatchEvent(pointer('pointermove', to.x, to.y));
  g.dispatchEvent(pointer('pointerup', to.x, to.y, 0));
  await settle(el);
  expect(last()).toBe('2\n3\n1\n');
});

test('the bar ends with Undo and Redo, and only the grip blocks touch scrolling', async () => {
  const { el } = await editor('1+1\n');
  const tools = [...el.querySelectorAll<HTMLButtonElement>('to-bar button')].map((b) => b.getAttribute('aria-label'));
  expect(tools.slice(-2)).toEqual(['Undo', 'Redo']);
  expect(getComputedStyle(el.querySelector('.calc')!).touchAction).toBe('manipulation');
  const g = el.querySelector<HTMLElement>('.calc-grip')!;
  expect(g.classList.contains('to-rows-handle')).toBe(true);
  expect(getComputedStyle(g).touchAction).toBe('none');
});

test('the editor opens with the focus in the entry line, not scrolled', async () => {
  const { el } = await editor('2 + 2\n');
  await el.focusFirst();
  expect(document.activeElement).toBe(display(el));
  expect(display(el).selectionStart).toBe(display(el).value.length);
  expect(document.scrollingElement!.scrollTop).toBe(0);
});
