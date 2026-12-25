// The Draw editor in a real browser: tools, selection, the contextual bar, labels typed on shapes, the clipboard, the
// keys, touch, attached lines, pixel mode and the phone layout.
import { test, expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';
// The app's styles load first, because they set the order of the cascade layers.
import '../../../styles.css';
import '../editor.ts';
import type { ToDrawEditor } from '../editor.ts';
import { inBar, onInBar, tapBar, tick, until } from '../../../../test/browser/helpers.ts';
import { BASE, remScale } from '../../../kit/ui/zoom.ts';

const DRAWING = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\nk | 0 | 1 | 0 | 0 | 0 | asks\n';

async function editor(value = ''): Promise<{ el: ToDrawEditor; last: () => string | undefined; changes: string[] }> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-draw-editor') as ToDrawEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  return { el, changes, last: () => changes.at(-1) };
}
const button = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const canvas = (el: HTMLElement) => el.querySelector<SVGSVGElement>('svg.draw-canvas')!;
/**
 * Presses and releases the pointer at a canvas point (in units of 640 by 400), on the topmost element there, as a real
 * pointer would.
 */
async function tap(el: ToDrawEditor, x: number, y: number, to?: [number, number]) {
  const svg = canvas(el);
  const b = svg.getBoundingClientRect();
  const at = (cx: number, cy: number) => ({ clientX: b.left + (cx / 640) * b.width, clientY: b.top + (cy / 400) * b.height, button: 0, buttons: 1, pointerId: 1, bubbles: true, isPrimary: true });
  const down = at(x, y);
  const under = document.elementFromPoint(down.clientX, down.clientY);
  (under && svg.contains(under) ? under : svg).dispatchEvent(new PointerEvent('pointerdown', down));
  if (to) svg.dispatchEvent(new PointerEvent('pointermove', at(to[0], to[1])));
  svg.dispatchEvent(new PointerEvent('pointerup', { ...at(...(to ?? [x, y])), buttons: 0 }));
  await el.updateComplete;
}
async function pick(el: ToDrawEditor, opener: HTMLElement | string, words: string) {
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
const key = (el: HTMLElement, k: string, more: KeyboardEventInit = {}) => el.querySelector<HTMLElement>('.draw-wrap')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));

test('an empty drawing asks for a tool, and keeps its bar on a phone until there is a shape', async () => {
  const { el } = await editor();
  const hint = () => el.querySelector('.draw-hint')!.textContent!.trim();
  expect(hint()).toBe('Pick a tool to draw.');
  expect(el.dataset.bar).toBe('always');
  el.value = 'kind | x | y | w | h\n--- | --- | --- | --- | ---\nrect | 1 | 1 | 4 | 3\n';
  await el.updateComplete;
  expect(hint()).toBe('Tap a shape to select it, or drag around several.');
  expect(el.dataset.bar).toBe('');
});

test('a tool and a tap or a drag draws a shape, and keys nudge and delete it', async () => {
  const { el, last, changes } = await editor();
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  await tapBar(el, 'draw.tool.r');
  await el.updateComplete;
  expect(onInBar(el, 'draw.tool.r')).toBe(true);
  await tap(el, 100, 100);
  expect(last()).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 13 | 13 | 12 | 6 | 0 |\n');
  // The new shape is selected, the Select tool is active, and the resize handle is drawn.
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  expect(el.querySelector('svg.draw-canvas .handle')).not.toBeNull();
  key(el, 'ArrowRight');
  await el.updateComplete;
  expect(last()).toContain('\nr | 14 | 13 | 12 | 6 | 0 |\n');
  // With nothing selected, E and a drag draws an ellipse of that size.
  key(el, 'Escape');
  key(el, 'e');
  await el.updateComplete;
  await tap(el, 300, 200, [400, 280]);
  expect(last()).toContain('\ne | 38 | 25 | 12 | 10 | 0 |\n');
  expect(changes).toHaveLength(3);
  key(el, 'Delete');
  await el.updateComplete;
  expect(
    last()!
      .split('\n')
      .filter((l) => /^[a-z] \|/.test(l)),
  ).toHaveLength(1);
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toContain('\ne | 38 | 25 | 12 | 10 | 0 |\n');
});

test('a tap selects a shape, a drag moves it, and Arrange restacks or deletes it', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  expect(el.querySelector('svg.draw-canvas .handle')).not.toBeNull();
  await tap(el, 96, 80, [96 + 64, 80 + 32]);
  expect(last()).toContain('\no | 12 | 10 | 16 | 8 | 1b | Browser\n');
  // The bar has no Color or Style menu, since the contextual bar has them. Arrange has no Label.
  expect(el.querySelector('.draw-colour, .draw-style')).toBeNull();
  const n = last()!;
  await pick(el, 'draw.arrange', 'Send to back');
  expect(last()).toBe(n);
  await pick(el, 'draw.arrange', 'Bring to front');
  expect(last()!.split('\n').slice(2)).toEqual(['o | 32 | 6 | 16 | 8 | 1b | Server', 'k | 2 | 0 | 0 | 0 | 0 | asks', 'o | 12 | 10 | 16 | 8 | 1b | Browser', '']);
});

const ctx = (el: HTMLElement) => el.querySelector<HTMLElement>('.draw-context .to-context')!;
const ctxOpen = (el: HTMLElement) => ctx(el).matches(':popover-open');
const ctxButton = (el: HTMLElement, label: string) => ctx(el).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const ctxLabels = (el: HTMLElement) => [...ctx(el).querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
const words = (el: HTMLElement) => el.querySelector<HTMLElement>('.draw-words')!;
/** The box inside <to-text> (.tx) that holds the focus and the caret. */
const box = (el: HTMLElement) => el.querySelector<HTMLElement>('.draw-words .tx')!;
/** Converts a canvas point to a point on the screen. */
const screen = (el: HTMLElement, x: number, y: number) => {
  const b = canvas(el).getBoundingClientRect();
  return [b.left + (x / 640) * b.width, b.top + (y / 400) * b.height];
};
/** Types text as the browser sends it to <to-text>: one beforeinput per letter. */
const typeIn = async (el: ToDrawEditor, text: string) => {
  for (const ch of text) {
    box(el).dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true, composed: true }));
    await el.updateComplete;
    await tick();
  }
};
/** Presses a key in the label. Enter and Shift+Enter arrive as beforeinput, other keys as keydown. */
const wordsKey = async (el: ToDrawEditor, k: string, more: KeyboardEventInit = {}) => {
  if (k === 'Enter') box(el).dispatchEvent(new InputEvent('beforeinput', { inputType: more.shiftKey ? 'insertLineBreak' : 'insertParagraph', bubbles: true, cancelable: true, composed: true }));
  else box(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
  await el.updateComplete;
  await tick();
};
async function clip(el: ToDrawEditor, type: 'copy' | 'cut' | 'paste', data: Record<string, string> = {}) {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
  await el.updateComplete;
  await tick();
  return dt;
}

test("a selected shape's bar sets its color, style and text size", async () => {
  const { el, last } = await editor(DRAWING);
  expect(ctxOpen(el)).toBe(false);
  await tap(el, 96, 80);
  await until(() => ctxOpen(el));
  await tick();
  const bar = ctx(el).getBoundingClientRect();
  const [, bottom] = screen(el, 96, 112);
  const [cx] = screen(el, 96, 80);
  expect(bar.top).toBeGreaterThanOrEqual(bottom);
  expect(bar.top).toBeLessThan(bottom + 40);
  expect(Math.abs(bar.left + bar.width / 2 - cx) < 4 || bar.left <= 8).toBe(true);
  expect(ctx(el).querySelectorAll('.to-context-swatch')).toHaveLength(6);
  expect(ctxLabels(el)).toEqual([
    'Black',
    'Red',
    'Orange',
    'Green',
    'Blue',
    'Purple',
    'No fill',
    'Gray fill',
    'Solid fill',
    'Small text',
    'Medium text',
    'Large text',
    'Extra large text',
    'Rotate left',
    'Rotate right',
    'Edit text',
    'Duplicate',
    'Bring to front',
    'Send to back',
    'Copy',
    'Cut',
    'Paste',
    'Delete',
  ]);
  expect(ctxButton(el, 'Medium text').getAttribute('aria-pressed')).toBe('true');
  expect(ctxButton(el, 'Medium text').textContent).toBe('M');
  expect(ctxButton(el, 'Blue').getAttribute('aria-pressed')).toBe('true');
  // The bar's buttons leave the focus on the canvas.
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  ctxButton(el, 'Green').click();
  await el.updateComplete;
  expect(last()).toContain('\no | 4 | 6 | 16 | 8 | 1g | Browser\n');
  expect(ctxButton(el, 'Green').getAttribute('aria-pressed')).toBe('true');
  ctxButton(el, 'Large text').click();
  await el.updateComplete;
  expect(last()).toContain('| 1g3 | Browser\n');
  expect(ctxButton(el, 'Large text').getAttribute('aria-pressed')).toBe('true');
  ctxButton(el, 'Solid fill').click();
  await el.updateComplete;
  expect(last()).toContain('| 2g3 | Browser\n');
  // A line has line styles. The bar is hidden during a drag, and a tap on empty canvas deselects.
  await tap(el, 400, 160);
  expect(ctxOpen(el)).toBe(false);
  await tap(el, 96, 80);
  await until(() => ctxOpen(el));
  const svg = canvas(el);
  const [x0, y0] = screen(el, 96, 80);
  svg.querySelector('[data-idx="0"]')!.dispatchEvent(new PointerEvent('pointerdown', { clientX: x0, clientY: y0, button: 0, buttons: 1, pointerId: 1, bubbles: true }));
  await el.updateComplete;
  expect(ctxOpen(el)).toBe(false);
  svg.dispatchEvent(new PointerEvent('pointerup', { clientX: x0, clientY: y0, button: 0, pointerId: 1, bubbles: true }));
  await el.updateComplete;
  await until(() => ctxOpen(el));
});

test('Delete, by the key or the bar, removes a tapped shape', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  await el.updateComplete;
  // The shape and its join are removed, and the bar closes.
  expect(last()).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 32 | 6 | 16 | 8 | 1b | Server\n');
  await until(() => !ctxOpen(el));
  await tap(el, 320, 80);
  await until(() => ctxOpen(el));
  ctxButton(el, 'Delete').click();
  await el.updateComplete;
  expect(last()).toBe('');
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toBe(DRAWING);
  // Backspace does the same.
  await tap(el, 320, 80);
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(last()).not.toContain('Server');
});

test('shapes copy as TLO and HTML, and pasted text becomes a text shape', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  const dt = await clip(el, 'copy');
  const text = dt.getData('text/plain');
  expect(text).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\n');
  expect(dt.getData('text/html')).toContain('<meta name="generator" content="TinyLittleOffice">');
  expect(dt.getData('text/html')).toContain('<td>Browser</td>');
  expect(last()).toBe(undefined);
  await clip(el, 'paste', { 'text/plain': text, 'text/html': dt.getData('text/html') });
  expect(last()).toBe(DRAWING + 'o | 5 | 7 | 16 | 8 | 1b | Browser\n');
  // The pasted shape is selected, so an arrow nudges it.
  key(el, 'ArrowRight');
  await el.updateComplete;
  expect(last()!.split('\n').at(-2)).toBe('o | 6 | 7 | 16 | 8 | 1b | Browser');
  // Cut removes Server and the join to it.
  await tap(el, 320, 80);
  const cut = await clip(el, 'cut');
  expect(cut.getData('text/plain')).toContain('\no | 32 | 6 | 16 | 8 | 1b | Server\n');
  expect(last()).not.toContain('Server');
  expect(last()).not.toContain('asks');
  // Paste brings it back, one step along.
  await clip(el, 'paste', { 'text/plain': cut.getData('text/plain') });
  expect(last()!.split('\n').at(-2)).toBe('o | 33 | 7 | 16 | 8 | 1b | Server');
  // A line of text from elsewhere becomes a text shape in the middle.
  await clip(el, 'paste', { 'text/plain': 'Hello there' });
  expect(last()!.split('\n').at(-2)).toMatch(/^t \| \d+ \| \d+ \| 12 \| 3 \| 0 \| Hello there$/);
  expect(words(el).hidden).toBe(true);
});

test('the bar copies and pastes, with or without the system clipboard', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 320, 80);
  await until(() => ctxOpen(el));
  ctxButton(el, 'Copy').click();
  ctxButton(el, 'Paste').click();
  await until(() => last() !== undefined);
  expect(last()).toBe(DRAWING + 'o | 33 | 7 | 16 | 8 | 1b | Server\n');
  ctxButton(el, 'Cut').click();
  await el.updateComplete;
  expect(last()).toBe(DRAWING);
});

test("a double tap edits a shape's label in place, as one undo step", async () => {
  const { el, last, changes } = await editor(DRAWING);
  await tap(el, 96, 80);
  canvas(el).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await el.updateComplete;
  const w = words(el);
  expect(w.hidden).toBe(false);
  expect(document.activeElement).toBe(box(el));
  expect(box(el).innerText).toBe('Browser');
  expect(getSelection()!.toString()).toBe('Browser');
  expect(w.tagName).toBe('TO-TEXT');
  expect(el.querySelector('.draw-label-pop, input.draw-label')).toBeNull();
  // The editor is centered on the shape, with the shape's text size at normal zoom (a rem is BASE × 16px).
  expect(remScale()).toBe(BASE);
  const r = w.getBoundingClientRect();
  const [cx, cy] = screen(el, 96, 80);
  expect(Math.abs(r.left + r.width / 2 - cx)).toBeLessThan(3);
  expect(Math.abs(r.top + r.height / 2 - cy)).toBeLessThan(3);
  const k = canvas(el).getBoundingClientRect().width / 640;
  expect(r.height).toBeCloseTo(14 * k * 1.25, 0);
  // The canvas draws the shape without its label, so the text does not appear twice.
  expect(canvas(el).querySelector('[data-idx="0"] text')).toBeNull();
  expect(canvas(el).querySelector('[data-idx="1"] text')).not.toBeNull();
  // The bar under it has only sizes and colors.
  await until(() => ctxOpen(el));
  await tick();
  expect(ctxLabels(el)).toEqual(['Small text', 'Medium text', 'Large text', 'Extra large text', 'Black', 'Red', 'Orange', 'Green', 'Blue', 'Purple']);
  expect(ctx(el).getBoundingClientRect().top).toBeGreaterThanOrEqual(r.bottom);
  // Typing updates the document at once.
  await typeIn(el, 'Client');
  expect(last()).toContain('| 1b | Client\n');
  // Choosing a size keeps the label open.
  ctxButton(el, 'Large text').click();
  await el.updateComplete;
  expect(last()).toContain('| 1b3 | Client\n');
  expect(document.activeElement).toBe(box(el));
  await wordsKey(el, 'Enter');
  expect(w.hidden).toBe(true);
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  expect(canvas(el).querySelector('[data-idx="0"] text')!.textContent).toBe('Client');
  // Enter on the shape opens the label again. Escape restores the old label in one step.
  const n = changes.length;
  key(el, 'Enter');
  await el.updateComplete;
  expect(document.activeElement).toBe(box(el));
  await typeIn(el, 'Oops');
  expect(last()).toContain('| Oops\n');
  await wordsKey(el, 'Escape');
  expect(last()).toContain('| 1b3 | Client\n');
  expect(w.hidden).toBe(true);
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  // Each letter was a change, and so was the restore. All of them are one undo step.
  expect(changes.length).toBe(n + 'Oops'.length + 1);
  // Shift+Enter adds a line, written " | ".
  key(el, 'Enter');
  await el.updateComplete;
  await typeIn(el, 'Name');
  await wordsKey(el, 'Enter', { shiftKey: true });
  await typeIn(el, 'Role');
  expect(last()).toContain('| Name \\| Role\n');
  // A tap elsewhere commits.
  await tap(el, 600, 380);
  expect(w.hidden).toBe(true);
  expect(last()).toContain('| Name \\| Role\n');
  expect(canvas(el).querySelectorAll('[data-idx="0"] text')).toHaveLength(2);
});

test('an icon at the start of a label is kept and not shown while editing', async () => {
  const { el, last } = await editor('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 4 | 6 | 16 | 8 | 0 | :rocket Launch\n');
  await tap(el, 96, 80);
  key(el, 'Enter');
  await el.updateComplete;
  await tick();
  expect(box(el).innerText).toBe('Launch');
  await typeIn(el, 'Go');
  expect(last()).toContain('| :rocket Go\n');
});

test('a new text shape opens for typing, grows, and is removed if left empty', async () => {
  const { el, last } = await editor();
  await tapBar(el, 'draw.tool.t');
  await el.updateComplete;
  await tap(el, 100, 100);
  const w = words(el);
  expect(w.hidden).toBe(false);
  expect(document.activeElement).toBe(box(el));
  expect(getSelection()!.toString()).toBe('Text');
  expect(w.classList.contains('left')).toBe(true);
  await typeIn(el, 'A longer line of words than the box');
  const row = last()!.split('\n').at(-2)!.split(' | ');
  expect(row[0]).toBe('t');
  expect(+row[3]).toBeGreaterThan(12);
  expect(row[6]).toBe('A longer line of words than the box');
  await wordsKey(el, 'Enter', { shiftKey: true });
  await typeIn(el, 'Two');
  expect(+last()!.split('\n').at(-2)!.split(' | ')[4]).toBeGreaterThan(3);
  await wordsKey(el, 'Enter');
  // A second one is emptied, and removed on commit.
  await tapBar(el, 'draw.tool.t');
  await el.updateComplete;
  await tap(el, 100, 300);
  box(el).dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true, composed: true }));
  await el.updateComplete;
  await tick();
  await wordsKey(el, 'Enter');
  expect(
    last()!
      .split('\n')
      .filter((l) => l.startsWith('t |')),
  ).toHaveLength(1);
});

test('pixel mode has no contextual bar', async () => {
  const { el } = await editor(DRAWING);
  await tap(el, 96, 80);
  await until(() => ctxOpen(el));
  await pick(el, 'draw.mode', '8×8');
  await el.updateComplete;
  expect(ctxOpen(el)).toBe(false);
});

test('Insert adds a shape in the middle, and the alt text dialog saves on Done', async () => {
  const { el, last, changes } = await editor(DRAWING);
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert button')!, 'Cylinder');
  expect(last()).toContain('\nc | 40 | 28 | 12 | 6 | 0 |\n');
  expect(inBar(el, 'draw.alt')!.textContent!.trim()).toMatch(/^Add alt text/);
  await tapBar(el, 'draw.alt');
  await until(() => !!el.querySelector('dialog[open]'));
  const box = el.querySelector<HTMLTextAreaElement>('.draw-alt-dialog textarea')!;
  expect(box.placeholder).toBe('A drawing of Browser, Server. Browser leads to Server (asks).');
  box.value = 'A browser asks a server for a page.';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const n = changes.length;
  el.querySelector<HTMLButtonElement>('.draw-alt-done')!.click();
  await until(() => !el.querySelector('dialog[open]'));
  expect(changes).toHaveLength(n + 1);
  expect(last()!.startsWith('---\nalt: A browser asks a server for a page.\n---\n')).toBe(true);
  await until(() => inBar(el, 'draw.alt')!.textContent!.trim() === 'Alt text: A browser asks a server for a page.');
});

test('pixel mode paints, fills, and can become the background', async () => {
  const { el, last } = await editor();
  await pick(el, 'draw.mode', '8×8');
  expect(last()).toBe('---\ngrid: 8\n---\n');
  const grid = el.querySelector<SVGSVGElement>('svg.draw-pixels')!;
  const b = grid.getBoundingClientRect();
  const at = (x: number, y: number) => ({
    clientX: b.left + ((x + 0.5) / 8) * b.width,
    clientY: b.top + ((y + 0.5) / 8) * b.height,
    button: 0,
    buttons: 1,
    pointerId: 1,
    bubbles: true,
    isPrimary: true,
  });
  button(el, 'Red').click();
  await el.updateComplete;
  grid.dispatchEvent(new PointerEvent('pointerdown', at(0, 0)));
  grid.dispatchEvent(new PointerEvent('pointermove', at(1, 0)));
  grid.dispatchEvent(new PointerEvent('pointerup', { ...at(1, 0), buttons: 0 }));
  await el.updateComplete;
  expect(last()).toBe('---\ngrid: 8\n---\ncc\n');
  // By the keyboard: arrows move the cursor and Enter paints.
  key(el, 'ArrowDown');
  key(el, 'Enter');
  await el.updateComplete;
  expect(last()).toBe('---\ngrid: 8\n---\ncc\nc\n');
  button(el, 'Sky').click();
  button(el, 'Fill').click();
  await el.updateComplete;
  expect(button(el, 'Sky').getAttribute('aria-pressed')).toBe('true');
  grid.dispatchEvent(new PointerEvent('pointerdown', at(7, 7)));
  grid.dispatchEvent(new PointerEvent('pointerup', { ...at(7, 7), buttons: 0 }));
  await el.updateComplete;
  expect(last()!.split('\n')[3]).toBe('ccgggggg');
  expect(last()!.split('\n')[4]).toBe('cggggggg');
  button(el, 'Eraser').click();
  await el.updateComplete;
  expect(button(el, 'Fill').getAttribute('aria-pressed')).toBe('true');
  button(el, 'Pencil').click();
  await el.updateComplete;
  expect(button(el, 'Eraser').getAttribute('aria-pressed')).toBe('false');
  expect(button(el, 'Black').getAttribute('aria-pressed')).toBe('true');
  const n = last()!;
  el.querySelector<HTMLButtonElement>('.draw-bar button:has(> span.to-swatch)')!.click();
  await el.updateComplete;
  expect(last()).toBe(n);
  await tapBar(el, 'draw.background');
  await el.updateComplete;
  const doc = last()!;
  expect(doc.startsWith('---\ntile: 8:ccgggggg/cggggggg/gggggggg/gggggggg/gggggggg/gggggggg/gggggggg/gggggggg\n---\n')).toBe(true);
  expect(doc).not.toContain('grid:');
  // In shapes mode the tile is drawn behind the canvas, and the mode menu can remove it.
  expect(el.querySelector('svg.draw-canvas pattern#draw-tile')).not.toBeNull();
  await pick(el, 'draw.mode', 'Remove background');
  expect(last()).not.toContain('tile:');
});

test('changing the mode moves the focus to the new surface', async () => {
  const { el } = await editor();
  const surface = () => el.querySelector<HTMLElement>('.draw-wrap')!;
  await pick(el, 'draw.mode', '8×8');
  await until(() => document.activeElement !== document.body);
  expect(surface().classList.contains('draw-pixel-wrap')).toBe(true);
  expect(document.activeElement).toBe(surface());
  await pick(el, 'draw.mode', 'Shapes');
  await until(() => document.activeElement !== document.body);
  expect(document.activeElement).toBe(surface());
  // So does Use as background, which returns to shapes mode.
  await pick(el, 'draw.mode', '8×8');
  button(el, 'Red').click();
  key(el, 'Enter');
  await el.updateComplete;
  await tapBar(el, 'draw.background');
  await el.updateComplete;
  await until(() => document.activeElement !== document.body);
  expect(document.activeElement).toBe(surface());
  expect(el.querySelector('svg.draw-canvas')).not.toBeNull();
});

test('at phone width the bar is one row and label text is at least 16px', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor(DRAWING);
    const bar = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...bar.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await tap(el, 96, 80);
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.scrollingElement!.scrollTop).toBe(0);
    // The label editor is at 16px or more and scaled, so that Safari does not zoom. The bar is inside the screen.
    key(el, 'Enter');
    await el.updateComplete;
    expect(parseFloat(getComputedStyle(el.querySelector('.draw-words')!).fontSize)).toBeGreaterThanOrEqual(16);
    expect(document.scrollingElement!.scrollTop).toBe(0);
    el.querySelector<HTMLElement>('.draw-words')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    await until(() => !!el.querySelector('.draw-context .to-context:popover-open'));
    const ctxRect = el.querySelector('.draw-context .to-context')!.getBoundingClientRect();
    expect(ctxRect.left).toBeGreaterThanOrEqual(0);
    expect(ctxRect.right).toBeLessThanOrEqual(390);
    await pick(el, 'draw.mode', '16×16');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    expect(Math.round(el.querySelector<HTMLElement>('to-bar')!.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- the editing keys all editors share ---------- */

/** Sends a pointer event at a canvas point, on the topmost element there. */
function ptr(el: ToDrawEditor, type: string, x: number, y: number, more: PointerEventInit = {}) {
  const svg = canvas(el);
  const [clientX, clientY] = screen(el, x, y);
  const under = document.elementFromPoint(clientX, clientY);
  const on = type === 'pointerdown' && under && svg.contains(under) ? under : svg;
  on.dispatchEvent(new PointerEvent(type, { clientX, clientY, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true, cancelable: true, isPrimary: true, ...more }));
}
/** Presses a cancelable key on the canvas and returns whether it was handled. */
const press = async (el: ToDrawEditor, k: string, more: KeyboardEventInit = {}, on: Element = el.querySelector('.draw-wrap')!) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more });
  on.dispatchEvent(e);
  await el.updateComplete;
  return e.defaultPrevented;
};
const undo = async (el: ToDrawEditor, which: 'docundo' | 'docredo' = 'docundo') => {
  el.dispatchEvent(new CustomEvent(which, { cancelable: true }));
  await el.updateComplete;
  await tick();
};
const rows = (text: string | undefined) => (text ?? '').split('\n').filter((l) => /^[a-z] \|/.test(l));
const handles = (el: HTMLElement) => el.querySelectorAll('svg.draw-canvas rect.handle:not(.handle-hit)').length;
const outlines = (el: HTMLElement) => el.querySelectorAll('svg.draw-canvas rect[stroke-dasharray="4 3"]').length;

test('Undo and Redo end both bars, disabled at first, and keep the focus', async () => {
  const { el, last } = await editor(DRAWING);
  const tools = () => [...el.querySelectorAll<HTMLButtonElement>('to-bar > button')].slice(-2);
  expect(tools().map((b) => b.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
  expect(tools().every((b) => b.disabled)).toBe(true);
  await tap(el, 96, 80);
  await press(el, 'Delete');
  expect(tools()[0].disabled).toBe(false);
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
  tools()[0].dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  tools()[0].click();
  await el.updateComplete;
  expect(last()).toBe(DRAWING);
  expect(tools()[1].disabled).toBe(false);
  tools()[1].click();
  await el.updateComplete;
  expect(last()).not.toContain('Browser');
  await pick(el, 'draw.mode', '8×8');
  expect(tools().map((b) => b.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
});

test('undo selects the shapes it changed and focuses the canvas', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 320, 80);
  await press(el, 'Delete');
  expect(rows(last())).toHaveLength(1);
  await until(() => !ctxOpen(el));
  (document.activeElement as HTMLElement | null)?.blur();
  await undo(el);
  expect(last()).toBe(DRAWING);
  expect(handles(el)).toBe(1);
  await until(() => ctxOpen(el));
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  // Redo deletes it again with no selection. Undoing a nudge keeps the shape selected.
  await undo(el, 'docredo');
  expect(handles(el)).toBe(0);
  await undo(el);
  await press(el, 'ArrowDown');
  await tap(el, 600, 380);
  expect(handles(el)).toBe(0);
  await undo(el);
  expect(handles(el)).toBe(1);
  expect(last()).toBe(DRAWING);
  // Undo while a label is open closes it and focuses the canvas.
  await tap(el, 96, 80);
  await press(el, 'Enter');
  await typeIn(el, 'Hello');
  await undo(el);
  expect(words(el).hidden).toBe(true);
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  expect(last()).toContain('| Browser\n');
});

test('Insert has Paste, for when no shape is selected', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 320, 80);
  await until(() => ctxOpen(el));
  ctxButton(el, 'Copy').click();
  await tap(el, 600, 380);
  expect(handles(el)).toBe(0);
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert button')!, 'Paste');
  await until(() => rows(last()).length === 4);
  expect(rows(last()).at(-1)).toBe('o | 33 | 7 | 16 | 8 | 1b | Server');
  expect(handles(el)).toBe(1);
});

test('Mod+A selects all shapes, Delete removes them, and undo reselects them', async () => {
  const { el, last } = await editor(DRAWING);
  expect(await press(el, 'a', { ctrlKey: true })).toBe(true);
  expect(outlines(el)).toBe(2);
  expect(handles(el)).toBe(0);
  await until(() => ctxOpen(el));
  await press(el, 'Delete');
  expect(last()).toBe('');
  await undo(el);
  expect(last()).toBe(DRAWING);
  expect(outlines(el)).toBe(2);
});

test('Escape deselects the shape, then returns to the Select tool', async () => {
  const { el } = await editor(DRAWING);
  await tap(el, 96, 80);
  await tapBar(el, 'draw.tool.r');
  expect(onInBar(el, 'draw.tool.r')).toBe(true);
  expect(await press(el, 'Escape')).toBe(true);
  expect(handles(el)).toBe(0);
  expect(onInBar(el, 'draw.tool.r')).toBe(true);
  expect(await press(el, 'Escape')).toBe(true);
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  expect(await press(el, 'Escape')).toBe(false);
  await press(el, 'k');
  ptr(el, 'pointerdown', 96, 80);
  ptr(el, 'pointermove', 200, 200);
  await el.updateComplete;
  expect(el.querySelector('svg.draw-canvas [data-idx="-1"] line')).not.toBeNull();
  await press(el, 'Escape');
  expect(el.querySelector('svg.draw-canvas [data-idx="-1"] line')).toBeNull();
  ptr(el, 'pointerup', 320, 80);
  await el.updateComplete;
  expect(onInBar(el, 'draw.tool.k')).toBe(true);
});

test("the canvas's keys do nothing while a bar button has the focus", async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  const brush = inBar(el, 'draw.tool.f')!;
  brush.focus();
  expect(await press(el, 'Enter', {}, brush)).toBe(false);
  expect(words(el).hidden).toBe(true);
  expect(await press(el, 'r', {}, brush)).toBe(false);
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  await press(el, 'Delete', {}, brush);
  expect(last()).toBeUndefined();
  await pick(el, 'draw.mode', '8×8');
  const n = last();
  const pencil = button(el, 'Pencil');
  pencil.focus();
  expect(await press(el, ' ', {}, pencil)).toBe(false);
  expect(await press(el, 'Enter', {}, pencil)).toBe(false);
  // In the bar, arrows go to the next button.
  expect(await press(el, 'ArrowRight', {}, pencil)).toBe(true);
  expect(document.activeElement).toBe(button(el, 'Fill'));
  expect(last()).toBe(n);
});

test('Enter in the alt text dialog is Done', async () => {
  const { el, last } = await editor(DRAWING);
  await tapBar(el, 'draw.alt');
  await until(() => !!el.querySelector('dialog[open]'));
  const box = el.querySelector<HTMLTextAreaElement>('.draw-alt-dialog textarea')!;
  box.value = 'Two boxes';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  box.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  await until(() => !el.querySelector('dialog[open]'));
  expect(last()!.startsWith('---\nalt: Two boxes\n---\n')).toBe(true);
});

test('arrows nudge, Mod+arrows resize, and Alt+Up and Down restack', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  await press(el, 'ArrowRight', { shiftKey: true });
  expect(rows(last())[0]).toBe('o | 9 | 6 | 16 | 8 | 1b | Browser');
  for (let i = 0; i < 12; i++) await press(el, 'ArrowUp', { shiftKey: true });
  expect(rows(last())[0]).toBe('o | 9 | 0 | 16 | 8 | 1b | Browser');
  await press(el, 'ArrowRight', { ctrlKey: true });
  await press(el, 'ArrowDown', { ctrlKey: true });
  expect(rows(last())[0]).toBe('o | 9 | 0 | 17 | 9 | 1b | Browser');
  for (let i = 0; i < 30; i++) await press(el, 'ArrowLeft', { ctrlKey: true });
  expect(rows(last())[0]).toBe('o | 9 | 0 | 1 | 9 | 1b | Browser');
  // A run of resizes is one undo step, and the shape stays selected.
  await undo(el);
  expect(rows(last())[0]).toBe('o | 9 | 0 | 16 | 8 | 1b | Browser');
  expect(await press(el, 'ArrowUp', { altKey: true })).toBe(true);
  expect(rows(last()).map((r) => r.split(' | ').at(-1))).toEqual(['Server', 'Browser', 'asks']);
  expect(rows(last())[2]).toBe('k | 1 | 0 | 0 | 0 | 0 | asks');
  expect(await press(el, 'ArrowLeft', { altKey: true })).toBe(false);
  expect(await press(el, 'ArrowDown', { altKey: true })).toBe(true);
  expect(rows(last()).map((r) => r.split(' | ').at(-1))).toEqual(['Browser', 'Server', 'asks']);
});

test('Mod+D duplicates the selected shape and is always kept from the browser', async () => {
  const { el, last } = await editor(DRAWING);
  expect(await press(el, 'd', { ctrlKey: true })).toBe(true);
  expect(last()).toBeUndefined();
  await tap(el, 96, 80);
  expect(await press(el, 'd', { metaKey: true })).toBe(true);
  expect(rows(last()).at(-1)).toBe('o | 6 | 8 | 16 | 8 | 1b | Browser');
});

test('an IME composition is written once, when it ends', async () => {
  const { el, last, changes } = await editor(DRAWING);
  await tap(el, 96, 80);
  await press(el, 'Enter');
  await tick();
  const p = box(el).querySelector('p')!;
  const n = changes.length;
  p.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  // The browser changes the text itself during a composition.
  p.textContent = 'にほ';
  p.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertCompositionText', data: 'にほ', bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(changes).toHaveLength(n);
  p.textContent = '日本';
  getSelection()!.collapse(p.firstChild, 2);
  p.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本' }));
  await el.updateComplete;
  expect(changes).toHaveLength(n + 1);
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | 日本');
});

test('Shift and tap selects several shapes, which move and delete together', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  ptr(el, 'pointerdown', 320, 80, { shiftKey: true });
  ptr(el, 'pointerup', 320, 80, { shiftKey: true });
  await el.updateComplete;
  expect(outlines(el)).toBe(2);
  expect(handles(el)).toBe(0);
  await until(() => ctxOpen(el));
  expect(ctxLabels(el)).toContain('Join two shapes');
  // Dragging one of them moves both.
  await tap(el, 96, 80, [96 + 16, 80 + 8]);
  expect(rows(last()).slice(0, 2)).toEqual(['o | 6 | 7 | 16 | 8 | 1b | Browser', 'o | 34 | 7 | 16 | 8 | 1b | Server']);
  await undo(el);
  expect(last()).toBe(DRAWING);
  expect(outlines(el)).toBe(2);
  // Shift and tap on a selected shape deselects it.
  ptr(el, 'pointerdown', 320, 80, { shiftKey: true });
  ptr(el, 'pointerup', 320, 80, { shiftKey: true });
  await el.updateComplete;
  expect(outlines(el)).toBe(1);
  ptr(el, 'pointerdown', 320, 80, { shiftKey: true });
  ptr(el, 'pointerup', 320, 80, { shiftKey: true });
  await el.updateComplete;
  await press(el, 'Backspace');
  expect(last()).toBe('');
});

test('the resize handle has a 44px touch area', async () => {
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => (q.includes('coarse') ? { matches: true } : real.call(window, q))) as typeof window.matchMedia;
  try {
    const { el } = await editor(DRAWING);
    await tap(el, 96, 80);
    const hit = el.querySelector<SVGRectElement>('svg.draw-canvas rect.handle-hit')!;
    expect(hit).not.toBeNull();
    const r = hit.getBoundingClientRect();
    expect(Math.round(r.width)).toBeGreaterThanOrEqual(44);
    expect(Math.round(r.height)).toBeGreaterThanOrEqual(44);
    expect(getComputedStyle(hit).touchAction).toBe('none');
  } finally {
    window.matchMedia = real;
  }
});

test('Shift while drawing a box makes it square', async () => {
  const { el, last } = await editor();
  await press(el, 'r');
  ptr(el, 'pointerdown', 100, 100);
  ptr(el, 'pointermove', 260, 140, { shiftKey: true });
  ptr(el, 'pointerup', 260, 140, { shiftKey: true });
  await el.updateComplete;
  expect(rows(last())[0]).toBe('r | 13 | 13 | 20 | 20 | 0 |');
});

test('a double tap by a finger edits a label without a dblclick event', async () => {
  const { el } = await editor(DRAWING);
  for (let i = 0; i < 2; i++) {
    ptr(el, 'pointerdown', 96, 80, { pointerType: 'touch' });
    ptr(el, 'pointerup', 96, 80, { pointerType: 'touch' });
    await el.updateComplete;
  }
  expect(words(el).hidden).toBe(false);
  expect(document.activeElement).toBe(box(el));
});

test("a pinch zooms the canvas and cancels the first finger's drag", async () => {
  const { el, last } = await editor(DRAWING);
  const stage = el.querySelector<HTMLElement>('.draw-stage')!;
  ptr(el, 'pointerdown', 300, 200, { pointerType: 'touch', pointerId: 1 });
  ptr(el, 'pointerdown', 340, 200, { pointerType: 'touch', pointerId: 2 });
  ptr(el, 'pointermove', 380, 200, { pointerType: 'touch', pointerId: 2 });
  ptr(el, 'pointerup', 380, 200, { pointerType: 'touch', pointerId: 2 });
  ptr(el, 'pointerup', 300, 200, { pointerType: 'touch', pointerId: 1 });
  await el.updateComplete;
  expect(stage.style.getPropertyValue('--zoom')).toBe('2');
  expect(last()).toBeUndefined();
});

test('each pixel stroke is its own undo step, even in quick succession', async () => {
  const { el, last } = await editor('---\ngrid: 8\n---\n');
  const grid = el.querySelector<SVGSVGElement>('svg.draw-pixels')!;
  const b = grid.getBoundingClientRect();
  const at = (x: number, y: number, more: PointerEventInit = {}) => ({
    clientX: b.left + ((x + 0.5) / 8) * b.width,
    clientY: b.top + ((y + 0.5) / 8) * b.height,
    button: 0,
    buttons: 1,
    pointerId: 1,
    bubbles: true,
    ...more,
  });
  for (const y of [0, 1]) {
    grid.dispatchEvent(new PointerEvent('pointerdown', at(0, y)));
    grid.dispatchEvent(new PointerEvent('pointermove', at(1, y)));
    grid.dispatchEvent(new PointerEvent('pointerup', at(1, y, { buttons: 0 })));
  }
  await el.updateComplete;
  expect(last()).toBe('---\ngrid: 8\n---\naa\naa\n');
  await undo(el);
  expect(last()).toBe('---\ngrid: 8\n---\naa\n');
});

test('shapes can be joined with the keyboard', async () => {
  const two = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\n';
  const { el, last } = await editor(two);
  await press(el, 'k');
  expect(await press(el, 'ArrowRight')).toBe(true);
  expect(handles(el)).toBe(1);
  expect(await press(el, 'Enter')).toBe(true);
  await press(el, 'ArrowRight');
  await press(el, 'Enter');
  expect(rows(last()).at(-1)).toBe('k | 0 | 1 | 0 | 0 | 0 |');
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  await press(el, 'a', { ctrlKey: true });
  await tap(el, 600, 380);
  await tap(el, 320, 80);
  ptr(el, 'pointerdown', 96, 80, { shiftKey: true });
  ptr(el, 'pointerup', 96, 80, { shiftKey: true });
  await el.updateComplete;
  await press(el, 'K', { shiftKey: true });
  expect(rows(last()).at(-1)).toBe('k | 1 | 0 | 0 | 0 | 0 |');
});

test('touch-action allows panning only when the canvas is zoomed in and empty there', async () => {
  const { el } = await editor(DRAWING);
  expect(getComputedStyle(canvas(el)).touchAction).toBe('none');
  await tapBar(el, 'draw.zoomin');
  await el.updateComplete;
  expect(getComputedStyle(canvas(el)).touchAction).toBe('pan-x pan-y');
  expect(getComputedStyle(canvas(el).querySelector('.shape')!).touchAction).toBe('none');
  await press(el, 'r');
  expect(getComputedStyle(canvas(el)).touchAction).toBe('none');
});

test('paste reads our HTML when there is no plain text', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  const dt = await clip(el, 'copy');
  await clip(el, 'paste', { 'text/html': dt.getData('text/html') });
  expect(rows(last()).at(-1)).toBe('o | 5 | 7 | 16 | 8 | 1b | Browser');
});

test('a round handle, the [ and ] keys and the bar rotate a shape', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  // Browser is 32..160 by 48..112, and its round handle is above the middle of its top edge.
  const rotor = canvas(el).querySelector('.rotor circle:not(.rotor-hit)')!;
  expect(+rotor.getAttribute('cx')!).toBe(96);
  expect(+rotor.getAttribute('cy')!).toBe(26);
  // Dragged to the right of the center: a quarter turn.
  ptr(el, 'pointerdown', 96, 26);
  ptr(el, 'pointermove', 200, 82, { shiftKey: true });
  ptr(el, 'pointerup', 200, 82, { shiftKey: true });
  await el.updateComplete;
  expect(last()).toBe(
    'Kind | X | Y | W | H | Style | Label | Rot\n--- | --- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser | 90\no | 32 | 6 | 16 | 8 | 1b | Server |\nk | 0 | 1 | 0 | 0 | 0 | asks |\n',
  );
  // The shape, its outline and its handles are drawn turned.
  expect(canvas(el).querySelector('[data-idx="0"] > g')!.getAttribute('transform')).toBe('rotate(90 96 80)');
  expect(canvas(el).querySelector('rect[stroke-dasharray="4 3"]')!.getAttribute('transform')).toBe('rotate(90 96 80)');
  expect(await press(el, ']')).toBe(true);
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | Browser | 105');
  expect(await press(el, '[')).toBe(true);
  expect(await press(el, '[')).toBe(true);
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | Browser | 75');
  await until(() => ctxOpen(el));
  ctxButton(el, 'Rotate right').click();
  await el.updateComplete;
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | Browser | 90');
  // The key presses and the bar were one undo step, and the drag another.
  await undo(el);
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | Browser | 90');
  await undo(el);
  expect(last()).toBe(DRAWING);
  // A join cannot be turned, so [ does nothing.
  await tap(el, 208, 80);
  expect(await press(el, ']')).toBe(false);
});

test('Mod+V pastes once, whichever of the key or the paste event comes first', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 320, 80);
  // The copy goes through the browser's copy event.
  await press(el, 'c', { ctrlKey: true });
  const copied = await clip(el, 'copy');
  const text = copied.getData('text/plain');
  expect(text).toContain('Server');
  // The paste event comes first: one shape is added, and the key handler adds no other.
  await press(el, 'v', { ctrlKey: true });
  await clip(el, 'paste', { 'text/plain': text });
  await tick(300);
  expect(rows(last())).toHaveLength(4);
  // The paste event comes late, as in Safari: still one shape is added.
  await navigator.clipboard?.writeText(text).catch(() => undefined);
  await press(el, 'v', { ctrlKey: true });
  await tick(300);
  const n = rows(last()).length;
  await clip(el, 'paste', { 'text/plain': text });
  expect(rows(last())).toHaveLength(n);
  expect(n).toBe(5);
});

test('a drag on empty canvas selects the shapes inside its box', async () => {
  const three = DRAWING.replace('k | 0 | 1 | 0 | 0 | 0 | asks\n', 'r | 4 | 30 | 8 | 4 | 0 | Far\n');
  const { el, last } = await editor(three);
  // From the top left to past Server and above Far: Browser and Server are selected, Far is not.
  ptr(el, 'pointerdown', 8, 8);
  ptr(el, 'pointermove', 200, 100);
  await el.updateComplete;
  expect(canvas(el).querySelector('.draw-marquee')).not.toBeNull();
  ptr(el, 'pointermove', 400, 200);
  ptr(el, 'pointerup', 400, 200);
  await el.updateComplete;
  expect(canvas(el).querySelector('.draw-marquee')).toBeNull();
  expect(outlines(el)).toBe(2);
  expect(el.sel).toBe(1);
  await until(() => ctxOpen(el));
  // A color and a fill from the bar change both shapes, in one step.
  ctxButton(el, 'Red').click();
  await el.updateComplete;
  expect(rows(last())).toEqual(['o | 4 | 6 | 16 | 8 | 1r | Browser', 'o | 32 | 6 | 16 | 8 | 1r | Server', 'r | 4 | 30 | 8 | 4 | 0 | Far']);
  ctxButton(el, 'Solid fill').click();
  await el.updateComplete;
  expect(rows(last()).slice(0, 2)).toEqual(['o | 4 | 6 | 16 | 8 | 2r | Browser', 'o | 32 | 6 | 16 | 8 | 2r | Server']);
  // Shift and a second box adds Far.
  ptr(el, 'pointerdown', 16, 230, { shiftKey: true });
  ptr(el, 'pointermove', 120, 280, { shiftKey: true });
  ptr(el, 'pointerup', 120, 280, { shiftKey: true });
  await el.updateComplete;
  expect(outlines(el)).toBe(3);
  // A tap on empty canvas deselects all.
  await tap(el, 600, 380);
  expect(outlines(el)).toBe(0);
});

test('Bold in a label writes ** marks and draws a bold tspan', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  await press(el, 'Enter');
  await tick();
  // Selected text shows the bubble with its six marks, but no link or footnote.
  const bubble = () => el.querySelector<HTMLElement>('.draw-words .tx-bubble .to-context')!;
  await until(() => bubble().matches(':popover-open'));
  expect([...bubble().querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Bold', 'Italic', 'Underline', 'Strikethrough', 'Highlight', 'Code']);
  bubble().querySelector<HTMLButtonElement>('button[aria-label="Bold"]')!.click();
  await el.updateComplete;
  await tick();
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | **Browser**');
  await wordsKey(el, 'Enter');
  expect(canvas(el).querySelector('[data-idx="0"] text tspan[font-weight="600"]')!.textContent).toBe('Browser');
  // Mod+K adds no link in a label.
  await press(el, 'Enter');
  await tick();
  const k = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true });
  box(el).dispatchEvent(k);
  expect(k.defaultPrevented).toBe(false);
});

test('the editor opens with the focus on the canvas and Select active, not scrolled', async () => {
  const { el } = await editor(DRAWING);
  await el.focusFirst();
  expect(document.activeElement).toBe(el.querySelector('.draw-wrap'));
  expect(el.tool).toBe('select');
  expect(el.picked).toEqual([]);
  expect(document.scrollingElement!.scrollTop).toBe(0);
});

test("the Align button and keys set a text's alignment", async () => {
  const TEXTS = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 2 | 2 | 20 | 4 | 0 | Hello\nr | 2 | 20 | 20 | 6 | 0 | Box\n';
  const { el, last } = await editor(TEXTS);
  await tap(el, 96, 32);
  await until(() => ctxOpen(el));
  expect(ctxLabels(el)).toEqual([
    'Black',
    'Red',
    'Orange',
    'Green',
    'Blue',
    'Purple',
    'Small text',
    'Medium text',
    'Large text',
    'Extra large text',
    'Align: left',
    'Rotate left',
    'Rotate right',
    'Edit text',
    'Duplicate',
    'Bring to front',
    'Send to back',
    'Copy',
    'Cut',
    'Paste',
    'Delete',
  ]);
  const anchor = () => canvas(el).querySelector('[data-idx="0"] text')!.getAttribute('text-anchor');
  expect(anchor()).toBe('start');
  ctxButton(el, 'Align: left').click();
  await el.updateComplete;
  expect(last()).toContain('| 0= | Hello\n');
  expect(anchor()).toBe('middle');
  ctxButton(el, 'Align: center').click();
  await el.updateComplete;
  expect(last()).toContain('| 0> | Hello\n');
  expect(anchor()).toBe('end');
  await undo(el);
  expect(last()).toContain('| 0= | Hello\n');
  ctxButton(el, 'Align: center').click();
  await el.updateComplete;
  ctxButton(el, 'Align: right').click();
  await el.updateComplete;
  expect(last()).toBe(TEXTS);
  // The keys on the canvas, which the browser does not get.
  expect(await press(el, 'E', { ctrlKey: true, shiftKey: true })).toBe(true);
  expect(last()).toContain('| 0= | Hello\n');
  expect(await press(el, 'R', { metaKey: true, shiftKey: true })).toBe(true);
  expect(last()).toContain('| 0> | Hello\n');
  expect(await press(el, 'L', { ctrlKey: true, shiftKey: true })).toBe(true);
  expect(last()).toBe(TEXTS);
  // A box's text is always centered, so it has no Align and the keys do nothing.
  await tap(el, 96, 184);
  await until(() => ctxOpen(el) && !!ctxButton(el, 'No fill'));
  expect(ctxLabels(el)).not.toContain('Align: left');
  await press(el, 'E', { ctrlKey: true, shiftKey: true });
  expect(last()).toBe(TEXTS);
  // While a label is open: the button beside the sizes, the keys, and the editor aligned like the drawn text.
  await tap(el, 96, 32);
  canvas(el).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await el.updateComplete;
  await until(() => ctxOpen(el) && !!ctxButton(el, 'Align: left'));
  expect(ctxLabels(el).slice(0, 6)).toEqual(['Small text', 'Medium text', 'Large text', 'Extra large text', 'Align: left', 'Black']);
  await wordsKey(el, 'E', { ctrlKey: true, shiftKey: true });
  expect(last()).toContain('| 0= | Hello\n');
  await tick();
  expect(words(el).style.textAlign).toBe('center');
  const r = words(el).getBoundingClientRect();
  const [cx] = screen(el, 96, 32);
  expect(Math.abs(r.left + r.width / 2 - cx)).toBeLessThan(3);
  expect(document.activeElement).toBe(box(el));
  await wordsKey(el, 'R', { ctrlKey: true, shiftKey: true });
  await tick();
  expect(words(el).style.textAlign).toBe('right');
  const [right] = screen(el, 172, 32);
  expect(Math.abs(words(el).getBoundingClientRect().right - right)).toBeLessThan(4);
});

test('text pasted into a label keeps its marks but no lists or links', async () => {
  const { el, last } = await editor(DRAWING);
  await tap(el, 96, 80);
  await press(el, 'Enter');
  await tick();
  const dt = new DataTransfer();
  dt.setData('text/html', '<ul><li><p><b>Front</b> end</p></li><li><p><a href="https://example.com">site</a></p></li></ul>');
  dt.setData('text/plain', 'Front end\nsite');
  box(el).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await el.updateComplete;
  await tick();
  await wordsKey(el, 'Enter');
  expect(rows(last())[0]).toBe('o | 4 | 6 | 16 | 8 | 1b | **Front** end site');
});

test('closing the Icon dialog without a choice restores the focus', async () => {
  const { el } = await editor(DRAWING);
  const more = el.querySelector<HTMLButtonElement>('.to-more > button')!;
  more.focus();
  const picking = el.pickIcon();
  await until(() => !!document.querySelector('to-dialog.to-icons dialog[open]'));
  document.querySelector<HTMLDialogElement>('to-dialog.to-icons dialog')!.close();
  await picking;
  await tick();
  expect(document.activeElement).toBe(more);
});

test('the focus ring is around the paper, not the space around it', async () => {
  const { el } = await editor(DRAWING);
  const wrap = el.querySelector<HTMLElement>('.draw-wrap')!;
  wrap.focus({ focusVisible: true } as FocusOptions);
  expect(getComputedStyle(canvas(el)).outlineStyle).toBe('solid');
  expect(getComputedStyle(wrap).outlineStyle).toBe('none');
});

const TWO = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\n';
const targets = (el: HTMLElement) => el.querySelectorAll('.draw-target').length;
/** The line of shape i on the canvas: x1, y1, x2, y2. */
const lineOf = (el: HTMLElement, i: number) => ['x1', 'y1', 'x2', 'y2'].map((a) => +el.querySelector(`svg.draw-canvas [data-idx="${i}"] line:last-of-type`)!.getAttribute(a)!);

test('an arrow drawn between shapes attaches to both and follows them', async () => {
  const { el, last } = await editor(TWO);
  await press(el, 'a');
  ptr(el, 'pointerdown', 100, 90);
  ptr(el, 'pointermove', 250, 200);
  await el.updateComplete;
  expect(targets(el)).toBe(1);
  ptr(el, 'pointermove', 300, 90);
  await el.updateComplete;
  expect(targets(el)).toBe(2);
  ptr(el, 'pointerup', 300, 90);
  await el.updateComplete;
  expect(targets(el)).toBe(0);
  expect(last()).toBe(`${TWO}k | 0 | 1 | 0 | 0 | 0 |\n`);
  const was = lineOf(el, 2);
  // The arrow's end moves with Server during the drag, before the pointer lifts.
  ptr(el, 'pointerdown', 320, 80);
  ptr(el, 'pointermove', 320, 240);
  await el.updateComplete;
  expect(lineOf(el, 2)[3]).toBeGreaterThan(was[3] + 50);
  ptr(el, 'pointerup', 320, 240);
  await el.updateComplete;
  expect(rows(last())).toEqual(['o | 4 | 6 | 16 | 8 | 1b | Browser', 'o | 32 | 26 | 16 | 8 | 1b | Server', 'k | 0 | 1 | 0 | 0 | 0 |']);
  const moved = lineOf(el, 2);
  await press(el, 'ArrowRight', { ctrlKey: true });
  expect(lineOf(el, 2)).not.toEqual(moved);
  await undo(el);
  await undo(el);
  expect(lineOf(el, 2)).toEqual(was);
  await undo(el);
  expect(last()).toBe(TWO);
});

test("an arrow's end can be free, and can be dragged on and off a shape", async () => {
  const { el, last } = await editor(TWO);
  await tapBar(el, 'draw.tool.l');
  await el.updateComplete;
  await tap(el, 96, 80, [200, 304]);
  expect(rows(last()).at(-1)).toBe('j | 0 | -1 | 25 | 38 | 0 |');
  expect(lineOf(el, 2).slice(2)).toEqual([200, 304]);
  expect(handles(el)).toBe(2);
  // Drag the free end onto Server.
  await tap(el, 200, 304, [320, 80]);
  expect(rows(last()).at(-1)).toBe('j | 0 | 1 | 0 | 0 | 0 |');
  // Drag the start off Browser to empty canvas.
  const [x, y] = lineOf(el, 2);
  await tap(el, x, y, [96, 320]);
  expect(rows(last()).at(-1)).toBe('j | -1 | 1 | 12 | 40 | 0 |');
  await undo(el);
  expect(rows(last()).at(-1)).toBe('j | 0 | 1 | 0 | 0 | 0 |');
  // With Ctrl held it does not attach.
  await press(el, 'Escape');
  await press(el, 'a');
  ptr(el, 'pointerdown', 96, 80);
  ptr(el, 'pointermove', 320, 80, { ctrlKey: true });
  ptr(el, 'pointerup', 320, 80, { ctrlKey: true });
  await el.updateComplete;
  expect(rows(last()).at(-1)).toBe('a | 12 | 10 | 28 | 0 | 0 |');
});

test('letters typed with a shape selected edit its label instead of choosing a tool', async () => {
  const { el, last } = await editor();
  await press(el, 'r');
  await tap(el, 100, 100, [240, 180]);
  await userEvent.keyboard('Laptop');
  await until(() => !!rows(last())[0]?.endsWith('| Laptop'));
  expect(rows(last())).toHaveLength(1);
  await userEvent.keyboard('{Enter}');
  await until(() => !!words(el).hidden);
  expect(button(el, 'Select').getAttribute('aria-pressed')).toBe('true');
  await userEvent.keyboard(' ');
  expect(words(el).hidden).toBe(true);
  await userEvent.keyboard('s{Enter}');
  await until(() => !!rows(last())[0]?.endsWith('| Laptops'));
  // [ still rotates. With nothing selected, P chooses the pen.
  await userEvent.keyboard('[[');
  await until(() => /345/.test(last()!));
  await userEvent.keyboard('{Escape}p');
  await until(() => button(el, 'Pen').getAttribute('aria-pressed') === 'true');
  expect(rows(last())).toHaveLength(1);
});

test('a shape dragged past the edge stops at the pointer, so it stays reachable', async () => {
  const { el, last } = await editor(TWO);
  await tap(el, 96, 80, [-400, 80]);
  expect(rows(last())[0]).toBe('o | -8 | 6 | 16 | 8 | 1b | Browser');
});

test('at zoom 1 the whole paper is visible and as large as possible', async () => {
  for (const [w, h] of [
    [1280, 800],
    [390, 844],
  ]) {
    await page.viewport(w, h);
    const { el } = await editor(TWO);
    const [paper, frame] = [canvas(el), el.querySelector<HTMLElement>('.draw-wrap')!].map((x) => x.getBoundingClientRect());
    expect(paper.bottom).toBeLessThanOrEqual(frame.bottom + 1);
    expect(paper.top).toBeGreaterThanOrEqual(frame.top - 1);
    expect(paper.width / paper.height).toBeCloseTo(1.6, 1);
    if (w === 390) expect(paper.width).toBeGreaterThan(330);
    else expect(paper.height).toBeGreaterThan(0.9 * frame.height);
  }
  await page.viewport(1100, 800);
});
