// The Graph Sketcher in a real browser: the tools draw what they say (a point, a line tapped point by point or dragged,
// a curve, a line by hand smoothed, a fill, words); a point shared by marks moves them all; the axes hold still once a
// person sketches; the menus restyle what is in hand; the Axes dialog, Plot Data and Best-Fit Line; the keys; undo puts
// the marks and the selection back; the clipboard carries marks and numbers; and every command once.
import { expect, test } from 'vitest';
import '../../../styles.css';
import '../editor.ts';
import COMMANDS from '../commands.ts';
import type { ToGraphEditor } from '../editor.ts';
import { readGraph } from '../model.ts';
import { parse } from '../../../doc/index.ts';
import { run } from '../../../kit/core/commands.ts';
import { tick } from '../../../../test/browser/helpers.ts';

const SUPPLY = `---
x: Quantity
y: Price
x-range: 0 10
y-range: 0 10
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 1,9 5,5 9,1 | blue curve | Demand
line | 1,1 5,5 9,9 | red | Supply
point | 5,5 |  | Equilibrium
`;

async function editor(value = ''): Promise<{ el: ToGraphEditor; changes: string[] }> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  main.style.width = '900px';
  document.body.append(main);
  const el = document.createElement('to-graph-editor') as ToGraphEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  return { el, changes };
}
const settle = async (el: ToGraphEditor) => {
  await el.updateComplete;
  await tick(10);
  await el.updateComplete;
};
const marks = (el: ToGraphEditor) => readGraph(parse(el.value)).marks;
const canvas = (el: ToGraphEditor) => el.querySelector<SVGSVGElement>('svg.graph-canvas')!;
const wrap = (el: ToGraphEditor) => el.querySelector<HTMLElement>('.graph-wrap')!;

/** The page's place of a point of the graph (on the axes as drawn now), in the window. */
function client(el: ToGraphEditor, x: number, y: number): [number, number] {
  const [px, py] = el.frame.px([x, y]);
  const box = canvas(el).getBoundingClientRect();
  return [box.left + (px / 640) * box.width, box.top + (py / 400) * box.height];
}
function pointer(el: ToGraphEditor, type: string, x: number, y: number, more: PointerEventInit = {}) {
  const [cx, cy] = client(el, x, y);
  canvas(el).dispatchEvent(new PointerEvent(type, { clientX: cx, clientY: cy, bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, ...more }));
}
async function tap(el: ToGraphEditor, x: number, y: number, more: PointerEventInit = {}) {
  pointer(el, 'pointerdown', x, y, more);
  pointer(el, 'pointerup', x, y, more);
  await settle(el);
}
async function drag(el: ToGraphEditor, path: [number, number][], more: PointerEventInit = {}) {
  pointer(el, 'pointerdown', ...path[0], more);
  for (const p of path.slice(1)) {
    pointer(el, 'pointermove', ...p, more);
    await el.updateComplete;
  }
  pointer(el, 'pointerup', ...path[path.length - 1], more);
  await settle(el);
}
async function key(el: ToGraphEditor, k: string, more: KeyboardEventInit = {}) {
  wrap(el).focus();
  wrap(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, bubbles: true, cancelable: true, ...more }));
  await settle(el);
}
const cmd = (id: string) => COMMANDS.find((c) => c.id === `graph.${id}`)!;
async function does(el: ToGraphEditor, id: string) {
  await run(cmd(id), el);
  await settle(el);
}

test('the axes and the marks are drawn from the document, and the bar has its tools', async () => {
  const { el } = await editor(SUPPLY);
  expect(canvas(el).getAttribute('aria-label')).toContain('Quantity');
  expect(el.querySelectorAll('.mark')).toHaveLength(3);
  expect(el.querySelector('to-bar button[aria-label="Curve"]')).not.toBeNull();
  expect(el.querySelector('to-bar button[aria-label="Select"]')!.getAttribute('aria-pressed')).toBe('true');
});

test('a tap with the Point tool puts a point down, on the grid; the letters pick the tools', async () => {
  const { el } = await editor('');
  await key(el, 'p');
  expect(el.tool).toBe('point');
  await tap(el, 3.1, 4.9);
  expect(marks(el)).toEqual([{ k: 'point', pts: [[3, 5]], text: '' }]);
  // The axes are written as they showed, so the next mark lands on the same ones.
  expect(parse(el.value).head['x-range']).toBe('0 10');
});

test('a line tapped point by point is done with Enter; a drag draws one at once; a curve is curved', async () => {
  const { el } = await editor('');
  await key(el, 'l');
  await tap(el, 1, 1);
  await tap(el, 4, 6);
  await tap(el, 8, 2);
  expect(el.pen).toHaveLength(3);
  await key(el, 'Backspace');
  expect(el.pen).toHaveLength(2);
  await key(el, 'Enter');
  expect(marks(el)[0]).toMatchObject({
    k: 'line',
    pts: [
      [1, 1],
      [4, 6],
    ],
  });
  await drag(el, [
    [0, 8],
    [3, 6],
    [5, 3],
  ]);
  expect(marks(el)[1]).toMatchObject({
    k: 'line',
    pts: [
      [0, 8],
      [5, 3],
    ],
  });
  await key(el, 'c');
  await tap(el, 6, 6);
  await tap(el, 7, 9);
  await tap(el, 9, 7);
  await key(el, 'Escape');
  expect(marks(el)[2]).toMatchObject({
    k: 'line',
    curve: true,
    pts: [
      [6, 6],
      [7, 9],
      [9, 7],
    ],
  });
});

test('a line drawn by hand is smoothed into a curve through a few points; a fill is an area; words are typed where they go', async () => {
  const { el } = await editor('');
  await key(el, 'd');
  const stroke: [number, number][] = Array.from({ length: 40 }, (_, i) => [1 + i * 0.2, 5 + 3 * Math.sin(i / 6)]);
  await drag(el, stroke);
  const hand = marks(el)[0];
  expect(hand.k).toBe('line');
  expect(hand.curve).toBe(true);
  expect(hand.pts.length).toBeGreaterThan(2);
  expect(hand.pts.length).toBeLessThan(12);
  await key(el, 'f');
  await tap(el, 1, 1);
  await tap(el, 4, 1);
  await tap(el, 4, 3);
  await key(el, 'Enter');
  expect(marks(el)[1]).toMatchObject({
    k: 'fill',
    pts: [
      [1, 1],
      [4, 1],
      [4, 3],
    ],
  });
  await key(el, 't');
  await tap(el, 6, 2);
  const input = el.querySelector<HTMLInputElement>('.graph-words')!;
  expect(document.activeElement).toBe(input);
  input.value = 'A note';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle(el);
  expect(marks(el)[2]).toEqual({ k: 'text', pts: [[6, 2]], text: 'A note' });
});

test('a point shared by marks moves them all; Alt moves one alone; undo puts it back with the selection', async () => {
  const { el } = await editor(SUPPLY);
  await tap(el, 5, 5);
  expect(el.chosen).toEqual([2]);
  await drag(el, [
    [5, 5],
    [5.5, 6],
    [6, 7],
  ]);
  expect(marks(el).map((m) => m.pts[m.k === 'point' ? 0 : 1])).toEqual([
    [6, 7],
    [6, 7],
    [6, 7],
  ]);
  el.dispatchEvent(new Event('docundo'));
  await settle(el);
  expect(marks(el)[0].pts[1]).toEqual([5, 5]);
  expect(el.chosen).toEqual([2]);
  await drag(
    el,
    [
      [5, 5],
      [6, 6],
    ],
    { altKey: true },
  );
  expect(marks(el)[2].pts).toEqual([[6, 6]]);
  expect(marks(el)[0].pts[1]).toEqual([5, 5]);
});

test('a mark is chosen, moved whole, chosen with others by a box, nudged, duplicated and deleted', async () => {
  const { el } = await editor(SUPPLY);
  await tap(el, 3, 3);
  expect(el.chosen).toEqual([1]);
  await drag(el, [
    [3, 3],
    [3.5, 3.5],
    [4, 3],
  ]);
  expect(marks(el)[1].pts).toEqual([
    [2, 1],
    [6, 5],
    [10, 9],
  ]);
  await drag(el, [
    [0.2, 9.8],
    [9.8, 0.2],
  ]);
  expect(el.chosen.sort()).toEqual([0, 1, 2]);
  await tap(el, 5, 5);
  await key(el, 'ArrowUp', { shiftKey: true });
  expect(marks(el)[2].pts[0][1]).toBe(7);
  await key(el, 'd', { ctrlKey: true });
  expect(marks(el)).toHaveLength(4);
  await key(el, 'Delete');
  expect(marks(el)).toHaveLength(3);
  await key(el, 'a', { ctrlKey: true });
  expect(el.chosen).toHaveLength(3);
  await key(el, 'Escape');
  expect(el.chosen).toEqual([]);
});

test('the menus restyle what is in hand; the label is typed on the mark', async () => {
  const { el } = await editor(SUPPLY);
  el.picked = [0, 1];
  await settle(el);
  await does(el, 'color.green');
  await does(el, 'dash.dashed');
  await does(el, 'arrow.end');
  await does(el, 'weight.thick');
  await does(el, 'straight');
  expect(
    marks(el)
      .slice(0, 2)
      .map((m) => [m.color, m.dash, m.arrow, m.weight, m.curve]),
  ).toEqual([
    ['green', 'dashed', '->', 'thick', undefined],
    ['green', 'dashed', '->', 'thick', undefined],
  ]);
  el.picked = [2];
  await does(el, 'marker.star');
  await does(el, 'size.large');
  await does(el, 'place.above');
  expect(marks(el)[2]).toMatchObject({ marker: 'star', size: 'large', place: 'above' });
  await key(el, 'Enter');
  const input = el.querySelector<HTMLInputElement>('.graph-words')!;
  input.value = 'Where they meet';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle(el);
  expect(marks(el)[2].text).toBe('Where they meet');
});

test('the axes: titles and ranges from the dialog, Scale to Fit, logarithmic, the grid, through zero', async () => {
  const { el } = await editor(SUPPLY);
  await does(el, 'axes.edit');
  const dialog = el.querySelector('.graph-axes-dialog')!;
  const field = (name: string, value: string) => {
    const input = dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  };
  field('x', 'Units sold');
  field('ymax', '20');
  field('xstep', '1');
  await settle(el);
  dialog.querySelector<HTMLButtonElement>('.graph-axes-done')!.click();
  await settle(el);
  expect(parse(el.value).head).toMatchObject({ x: 'Units sold', 'y-range': '0 20', 'x-step': '1' });
  await does(el, 'axes.fit');
  expect(parse(el.value).head['y-range']).toBeUndefined();
  await does(el, 'axes.logy');
  expect(readGraph(parse(el.value)).y.log).toBe(true);
  await does(el, 'axes.grid');
  await does(el, 'axes.origin');
  expect(parse(el.value).head).toMatchObject({ grid: 'yes', axes: 'origin' });
  await does(el, 'axes.hide');
  expect(parse(el.value).head.axes).toBe('none');
});

test('numbers plotted from the dialog fit the axes; a best-fit line goes through the points in hand', async () => {
  const { el } = await editor('');
  await does(el, 'plot');
  const area = el.querySelector<HTMLTextAreaElement>('.graph-plot-dialog textarea')!;
  area.value = 'x\ty\n1\t12\n2\t19\n3\t31\n4\t42\n';
  area.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await settle(el);
  el.querySelector<HTMLButtonElement>('.graph-plot-done')!.click();
  await settle(el);
  const v = readGraph(parse(el.value));
  expect(v.marks[0]).toMatchObject({
    k: 'point',
    text: 'y',
    pts: [
      [1, 12],
      [2, 19],
      [3, 31],
      [4, 42],
    ],
  });
  expect([v.y.min, v.y.max, v.y.fixed]).toEqual([10, 45, false]);
  expect(el.chosen).toEqual([0]);
  await does(el, 'fit');
  expect(marks(el)[1]).toMatchObject({ k: 'fit', equation: true });
  expect(el.querySelector('.graph-hint')!.textContent).toContain('r²');
  await does(el, 'equation');
  expect(marks(el)[1].equation).toBeUndefined();
});

test('the clipboard: marks copied and pasted, and rows of numbers pasted plotted', async () => {
  const { el } = await editor(SUPPLY);
  el.picked = [2];
  await settle(el);
  wrap(el).focus();
  const data = new DataTransfer();
  document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
  expect(data.getData('text/plain')).toContain('point | 5,5');
  const paste = new DataTransfer();
  paste.setData('text/plain', data.getData('text/plain'));
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: paste, bubbles: true, cancelable: true }));
  await settle(el);
  expect(marks(el)).toHaveLength(4);
  const numbers = new DataTransfer();
  numbers.setData('text/plain', '1,2\n2,3\n3,5\n');
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: numbers, bubbles: true, cancelable: true }));
  await settle(el);
  expect(marks(el)[4]).toMatchObject({
    k: 'point',
    pts: [
      [1, 2],
      [2, 3],
      [3, 5],
    ],
  });
});

test('every command, once, with marks of every kind in hand', async () => {
  const all = `${SUPPLY}fill | 0,0 2,0 2,2 |  |\ntext | 8,8 |  | Hi\nfit | 1,1 2,2 3,4 |  |\n`;
  const { el } = await editor(all);
  for (const c of COMMANDS) {
    el.picked = marks(el).map((_, i) => i);
    if (c.id === 'graph.pen.done' || c.id === 'graph.pen.back') {
      el.tool = 'line';
      el.pen = [
        [1, 1],
        [2, 2],
      ];
    }
    if (c.id === 'graph.words') el.picked = [0];
    await settle(el);
    await run(c, el);
    await settle(el);
    el.querySelector<HTMLInputElement>('.graph-words')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    for (const d of el.querySelectorAll<HTMLElement & { close(): void }>('to-dialog')) d.close?.();
    el.tool = 'select';
    el.pen = [];
    await settle(el);
  }
  expect(el.isConnected).toBe(true);
});

test('the keys copy where the browser sends no event (Safari, nothing selected in the page); a copy carries a table as HTML too', async () => {
  const { el } = await editor(SUPPLY);
  el.picked = [2];
  await settle(el);
  wrap(el).focus();
  const data = new DataTransfer();
  document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
  expect(data.getData('text/html')).toContain('<table');
  // Mod+C with no copy event after it: done by hand a moment later, so a paste here finds it.
  el.picked = [0];
  await key(el, 'c', { ctrlKey: true });
  await tick(150);
  await run(
    COMMANDS.find((c) => c.id === 'graph.paste')!,
    el,
  );
  await settle(el);
  expect(marks(el).length).toBeGreaterThanOrEqual(4);
});
