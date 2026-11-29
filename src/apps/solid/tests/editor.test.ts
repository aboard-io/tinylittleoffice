// The 3D Builder in a real browser: the model drawn from the document, a face per path marked with its solid; a tap
// selects, a drag moves across the floor (Alt lifts), a drag on nothing turns the camera; the letters add solids on
// the one in hand; the arrows, Mod+arrows and [ ] move, grow and turn; Size and place; the menus; undo puts the
// selection back; the clipboard carries solids; and every command once.
import { expect, test } from 'vitest';
import '../../../styles.css';
import '../editor.ts';
import COMMANDS from '../commands.ts';
import type { ToSolidEditor } from '../editor.ts';
import { readSolids } from '../model.ts';
import { parse } from '../../../doc/index.ts';
import { run } from '../../../kit/core/commands.ts';
import { tick } from '../../../../test/browser/helpers.ts';

const DESK = `---
title: Desk
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0 | 2,1,1 |  | orange | Table
cylinder | 0,0,1 | 0.5,0.5,0.5 |  | blue | Mug
`;

async function editor(value = ''): Promise<ToSolidEditor> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  main.style.width = '900px';
  document.body.append(main);
  const el = document.createElement('to-solid-editor') as ToSolidEditor;
  el.value = value;
  main.append(el);
  await el.updateComplete;
  return el;
}
const settle = async (el: ToSolidEditor) => {
  await el.updateComplete;
  await tick(10);
  await el.updateComplete;
};
const solids = (el: ToSolidEditor) => readSolids(parse(el.value)).solids;
const wrap = (el: ToSolidEditor) => el.querySelector<HTMLElement>('.solid-wrap')!;
const canvas = (el: ToSolidEditor) => el.querySelector<SVGSVGElement>('svg.solid-canvas')!;

/** The largest face of solid i, and its middle in the window. */
function faceOf(el: ToSolidEditor, i: number): [number, number, Element] {
  const faces = [...el.querySelectorAll<SVGPathElement>(`path.face[data-i="${i}"]`)];
  const [f, box] = faces.map((f) => [f, f.getBoundingClientRect()] as const).sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0];
  return [box.left + box.width / 2, box.top + box.height / 2, f];
}
function pointer(target: Element, type: string, [x, y]: [number, number], more: PointerEventInit = {}) {
  target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 3, pointerType: 'mouse', button: 0, ...more }));
}
/** A drag from a place (on a face, given as faceOf gives it; else on the canvas) to another. */
async function drag(el: ToSolidEditor, start: [number, number] | [number, number, Element], to: [number, number], more: PointerEventInit = {}) {
  const from: [number, number] = [start[0], start[1]];
  pointer(start[2] ?? canvas(el), 'pointerdown', from, more);
  for (let k = 1; k <= 6; k++) {
    pointer(canvas(el), 'pointermove', [from[0] + ((to[0] - from[0]) * k) / 6, from[1] + ((to[1] - from[1]) * k) / 6], more);
    await el.updateComplete;
  }
  pointer(canvas(el), 'pointerup', to, more);
  await settle(el);
}
async function key(el: ToSolidEditor, k: string, more: KeyboardEventInit = {}) {
  wrap(el).focus();
  const code = k.length === 1 ? (/[a-z]/i.test(k) ? `Key${k.toUpperCase()}` : k === '[' ? 'BracketLeft' : 'BracketRight') : k;
  wrap(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true, ...more }));
  await settle(el);
}
const cmd = (id: string) => COMMANDS.find((c) => c.id === `solid.${id}`)!;

test('the model drawn from the document: its faces, each marked with its solid; the bar', async () => {
  const el = await editor(DESK);
  expect(el.querySelectorAll('path.face[data-i="0"]').length).toBeGreaterThanOrEqual(3);
  expect(el.querySelectorAll('path.face[data-i="1"]').length).toBeGreaterThan(3);
  expect(canvas(el).getAttribute('aria-label')).toContain('Mug');
  expect(el.querySelector('to-bar')).not.toBeNull();
});

test('a tap selects; a drag moves across the floor on half steps; Alt lifts; undo puts it and the selection back', async () => {
  const el = await editor(DESK);
  const at = faceOf(el, 1);
  await drag(el, at, [at[0] + 120, at[1]]);
  expect(el.chosen).toEqual([1]);
  const moved = solids(el)[1].at;
  expect(moved[2]).toBe(1);
  expect(moved[0] !== 0 || moved[1] !== 0).toBe(true);
  expect((moved[0] * 2) % 1).toBe(0);
  el.dispatchEvent(new Event('docundo'));
  await settle(el);
  expect(solids(el)[1].at).toEqual([0, 0, 1]);
  expect(el.chosen).toEqual([1]);
  const again = faceOf(el, 1);
  await drag(el, again, [again[0], again[1] - 100], { altKey: true });
  expect(solids(el)[1].at[2]).toBeGreaterThan(1);
});

test('a drag on nothing turns the camera and writes it; a tap on nothing lets go', async () => {
  const el = await editor(DESK);
  el.picked = [0];
  const box = canvas(el).getBoundingClientRect();
  await drag(el, [box.left + 8, box.top + 8], [box.left + 108, box.top + 48]);
  expect(parse(el.value).head.view).toBeDefined();
  pointer(canvas(el), 'pointerdown', [box.left + 8, box.top + 8]);
  pointer(canvas(el), 'pointerup', [box.left + 8, box.top + 8]);
  await settle(el);
  expect(el.chosen).toEqual([]);
});

test('the letters add solids, on the one in hand; the keys move, grow and turn it', async () => {
  const el = await editor(DESK);
  el.picked = [1];
  await key(el, 's');
  expect(solids(el)[2]).toMatchObject({ k: 'sphere', at: [0, 0, 1.5], size: [1, 1, 1] });
  expect(el.chosen).toEqual([2]);
  await key(el, 'PageUp');
  expect(solids(el)[2].at[2]).toBe(2);
  await key(el, 'ArrowRight');
  expect(solids(el)[2].at.slice(0, 2)).not.toEqual([0, 0]);
  await key(el, 'PageUp', { ctrlKey: true });
  expect(solids(el)[2].size[2]).toBe(1.5);
  await key(el, ']');
  expect(solids(el)[2].turn[2]).toBe(15);
  await key(el, 'd', { ctrlKey: true });
  expect(solids(el)).toHaveLength(4);
  await key(el, 'Delete');
  expect(solids(el)).toHaveLength(3);
  await key(el, 'a', { ctrlKey: true });
  expect(el.chosen).toHaveLength(3);
  await key(el, 'Escape');
  expect(el.chosen).toEqual([]);
  await key(el, 'e');
  expect(parse(el.value).head.view).toBe('80 25');
});

test('Size and place says a solid exactly; the menus color it and set the view', async () => {
  const el = await editor(DESK);
  el.picked = [1];
  await key(el, 'Enter');
  const dialog = el.querySelector('.solid-place-dialog')!;
  const field = (name: string, value: string) => {
    const input = dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  };
  field('label', 'Cup');
  field('h', '0.3');
  field('turn', '-30');
  await settle(el);
  dialog.querySelector<HTMLButtonElement>('.solid-place-done')!.click();
  await settle(el);
  expect(solids(el)[1]).toMatchObject({ text: 'Cup', size: [0.5, 0.5, 0.3], turn: [0, 0, -30] });
  await run(cmd('color.red'), el);
  await run(cmd('view.perspective'), el);
  await run(cmd('view.floor'), el);
  await run(cmd('view.spin'), el);
  await settle(el);
  expect(solids(el)[1].color).toBe('red');
  expect(parse(el.value).head).toMatchObject({ perspective: 'yes', floor: 'no', spin: 'yes' });
});

test('the clipboard carries solids', async () => {
  const el = await editor(DESK);
  el.picked = [1];
  await settle(el);
  wrap(el).focus();
  const data = new DataTransfer();
  document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
  expect(data.getData('text/plain')).toContain('cylinder | 0,0,1');
  const paste = new DataTransfer();
  paste.setData('text/plain', data.getData('text/plain'));
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: paste, bubbles: true, cancelable: true }));
  await settle(el);
  expect(solids(el)).toHaveLength(3);
});

test('every command, once', async () => {
  const el = await editor(DESK);
  for (const c of COMMANDS) {
    el.picked = c.id === 'solid.place' ? [0] : [0, 1];
    await settle(el);
    await run(c, el);
    await settle(el);
    for (const d of el.querySelectorAll<HTMLElement & { close(): void }>('to-dialog')) d.close?.();
    await settle(el);
  }
  expect(el.isConnected).toBe(true);
});
