// The Motion editor in a real browser: setting keys by dragging, the keys and the bar, Draw mode, the filmstrip,
// playing, undo, the clipboard, GIF export and the phone layout.
import { test, expect } from 'vitest';
import { page } from 'vitest/browser';
// The app's styles load first, because they set the order of the cascade layers.
import '../../../styles.css';
import '../editor.ts';
import type { ToAnimEditor } from '../editor.ts';
import type { ToDialog } from '../../../kit/ui/dialog.ts';
import def from '../def.ts';
import { inBar, until } from '../../../../test/browser/helpers.ts';
import { remScale } from '../../../kit/ui/zoom.ts';

const SHAPES = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 4 | 20 | 20 | 4 | 04 | Lift off\ni | 8 | 36 | 8 | 8 | 0b | rocket\n';
const LIFT = '---\nframes: 24\nfps: 8\n---\n' + SHAPES + '\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n';

async function editor(value = ''): Promise<{ el: ToAnimEditor; last: () => string | undefined; changes: string[] }> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-anim-editor') as ToAnimEditor;
  el.value = value;
  const changes: string[] = [];
  main.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  // Waits until the editor has drawn: in Move mode the bar and all filmstrip frames, in Draw mode the empty stage. One
  // Lit update is not enough on a loaded machine.
  await until(
    () => (el.mode === 'move' ? !!button(el, 'Settings') && el.querySelectorAll('.anim-thumbs .anim-frame').length === el.view.frames : !!el.querySelector('to-draw-editor')),
    'the motion was never drawn: no bar and filmstrip in Move mode, no Draw in Draw mode',
  );
  await quiet(el);
  return { el, changes, last: () => changes.at(-1) };
}
const button = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
/**
 * Waits until neither the editor nor the Draw editor inside it has an update pending. Lit's updateComplete can resolve
 * before a later update is requested.
 */
async function quiet(el: ToAnimEditor) {
  for (let i = 0; i < 20; i++) {
    const draw = el.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('to-draw-editor');
    if ((await el.updateComplete) && (!draw || (await draw.updateComplete))) return;
  }
  throw new Error('the editor kept asking to be drawn again');
}
const byWords = (el: HTMLElement, words: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === words)!;
const stage = (el: HTMLElement) => el.querySelector<SVGSVGElement>('svg.anim-stage')!;
const keysTable = (text: string | undefined) => (text ?? '').slice((text ?? '').indexOf('Shape | Keys'));
/** Converts a point in stage units to a point on the screen. */
function screen(svg: SVGSVGElement, x: number, y: number) {
  const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!);
  return { clientX: p.x, clientY: p.y };
}
/**
 * Presses the pointer at a point on the stage (in stage units, 640 by 400), on the topmost element there, and releases
 * it, optionally at another point.
 */
async function drag(el: ToAnimEditor, x: number, y: number, to?: [number, number]) {
  const svg = stage(el);
  const at = (cx: number, cy: number) => ({ ...screen(svg, cx, cy), button: 0, buttons: 1, pointerId: 1, bubbles: true, isPrimary: true });
  const down = at(x, y);
  const under = document.elementFromPoint(down.clientX, down.clientY);
  (under && svg.contains(under) ? under : svg).dispatchEvent(new PointerEvent('pointerdown', down));
  if (to) svg.dispatchEvent(new PointerEvent('pointermove', at(to[0], to[1])));
  svg.dispatchEvent(new PointerEvent('pointerup', { ...at(...(to ?? [x, y])), buttons: 0 }));
  await el.updateComplete;
}
const key = (el: ToAnimEditor, k: string, more: KeyboardEventInit = {}) => stage(el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more }));
/** Types a value in a number field and commits it with Enter. */
async function setField(el: ToAnimEditor, selector: string, value: string) {
  const input = el.querySelector<HTMLInputElement>(selector)!;
  input.focus();
  input.value = value;
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await el.updateComplete;
}
/** Opens Settings from the bar: length, speed and repeat. */
async function settings(el: ToAnimEditor) {
  await until(() => !!button(el, 'Settings'), 'no Settings in the bar');
  button(el, 'Settings').click();
  await until(() => !!el.querySelector('dialog.to-dialog[open] .anim-length'));
}
async function pick(el: HTMLElement, opener: HTMLElement, words: string) {
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(words));
  if (!item) throw new Error(`no item ${words} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await quiet(el as ToAnimEditor);
}

test('in Move mode a tap selects a shape and a drag keys it at the current frame', async () => {
  const { el, last, changes } = await editor(LIFT);
  expect(byWords(el, 'Move').getAttribute('aria-pressed')).toBe('true');
  expect(el.querySelector('to-bar')).not.toBeNull();
  // The filmstrip has a numbered button per frame, with the current one pressed.
  expect(el.querySelectorAll('.anim-thumbs .anim-frame')).toHaveLength(24);
  expect(el.querySelector('.anim-frame[aria-pressed=true] .anim-n')!.textContent).toBe('1');
  // The rocket's box is at (64, 288), 64 square. A tap in it selects the rocket, and the hint and sliders update.
  await drag(el, 96, 320);
  expect(el.querySelector('.anim-stage .hit.sel')?.getAttribute('data-idx')).toBe('1');
  expect(el.querySelectorAll('.anim-props input[type=range]')).toHaveLength(4);
  expect(changes).toHaveLength(0);
  await drag(el, 96, 320, [136, 300]);
  expect(keysTable(last())).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,40,-20,0,1,0; 23,200,-200,80,1,-30,d\n');
  // The full stop key steps forward. At frame 6 a drag sets a key at the shape's position plus the drag.
  for (let i = 0; i < 6; i++) key(el, '.');
  await el.updateComplete;
  expect(el.querySelector<HTMLInputElement>('.anim-scrub input')!.value).toBe('6');
  const [x, y] = [96 + 40 + (160 * 6) / 23, 320 - 20 - (180 * 6) / 23];
  await drag(el, x, y, [x, y + 40]);
  expect(keysTable(last())).toContain('\n1 | 0,40,-20,0,1,0; 6,82,-27,21,1,-8; 23,200,-200,80,1,-30,d\n');
  // The scrubber shows the key as a dot, and a tap on another dot goes to its frame.
  expect(el.querySelectorAll('.anim-keys .key')).toHaveLength(3);
  el.querySelector<HTMLButtonElement>('.anim-keys .key:last-child')!.click();
  await el.updateComplete;
  expect(el.querySelector<HTMLInputElement>('.anim-scrub input')!.value).toBe('23');
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(keysTable(last())).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,40,-20,0,1,0; 23,200,-200,80,1,-30,d\n');
});

test('K, effects, sliders and Remove this key write keys, and Delete removes both', async () => {
  const { el, last } = await editor(LIFT);
  await drag(el, 96, 320);
  key(el, '.');
  key(el, '.');
  key(el, 'k');
  await el.updateComplete;
  expect(keysTable(last())).toContain('\n1 | 0,0,0,0,1,0; 2,17,-17,7,1,-3; 23,');
  expect(button(el, 'Add keyframe').disabled).toBe(true);
  await pick(el, el.querySelector<HTMLButtonElement>('.anim-fx button')!, 'Neon');
  expect(keysTable(last())).toContain('; 2,17,-17,7,1,-3,n; ');
  const size = el.querySelectorAll<HTMLInputElement>('.anim-props input[type=range]')[1];
  size.value = '2';
  size.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(keysTable(last())).toContain('; 2,17,-17,7,2,-3,n; ');
  button(el, 'Remove keyframe').click();
  await el.updateComplete;
  expect(keysTable(last())).toContain('\n1 | 0,0,0,0,1,0; 23,200');
  await settings(el);
  await setField(el, '.anim-fps input', '12');
  expect(last()!.startsWith('---\nframes: 24\nfps: 12\n---\n')).toBe(true);
  await setField(el, '.anim-frames input', '12');
  expect(last()!.startsWith('---\nframes: 12\nfps: 12\n---\n')).toBe(true);
  expect(keysTable(last())).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0\n1 | 0,0,0,0,1,0\n');
  el.querySelector<ToDialog>('to-dialog.anim-settings')!.close();
  await until(() => !el.querySelector('dialog.to-dialog[open]'));
  await drag(el, 96, 320);
  key(el, 'Delete');
  await el.updateComplete;
  expect(last()).not.toContain('rocket');
  expect(keysTable(last())).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0\n');
});

test("Draw mode edits the drawing with Draw's editor and keeps the keys", async () => {
  const { el, last, changes } = await editor(LIFT);
  byWords(el, 'Draw').click();
  await el.updateComplete;
  const draw = el.querySelector<HTMLElement & { value: string; updateComplete: Promise<unknown> }>('to-draw-editor')!;
  expect(draw).not.toBeNull();
  await draw.updateComplete;
  expect(draw.value).toBe(SHAPES);
  // In Draw mode there is only Draw's bar.
  expect(el.querySelectorAll('to-bar')).toHaveLength(1);
  draw.querySelector<HTMLButtonElement>('to-insert button')!.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].find((x) => x.textContent!.includes('Ellipse'))!.click();
  await until(() => changes.length === 1, 'the ellipse drawn in Draw never came back to the motion');
  expect(last()).toContain('\ni | 8 | 36 | 8 | 8 | 0b | rocket\ne | 38 | 26 | 12 | 6 | 0 |\n');
  expect(keysTable(last())).toBe(keysTable(LIFT));
  // Draw shows the updated drawing and keeps its selection, the new ellipse.
  await draw.updateComplete;
  expect(draw.value).toContain('\ne | 38 | 26 | 12 | 6 | 0 |\n');
  // Back in Move mode, the new shape is on the stage.
  byWords(el, 'Move').click();
  await el.updateComplete;
  expect(el.querySelectorAll('.anim-stage .hit')).toHaveLength(3);
  // Undo from the shell is Motion's, and removes the ellipse.
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await el.updateComplete;
  expect(last()).toBe(LIFT);
});

test('an empty motion opens in Draw mode, a list becomes shapes, and Space stops play', async () => {
  const empty = await editor('');
  expect(empty.el.querySelector('to-draw-editor')).not.toBeNull();
  expect(byWords(empty.el, 'Draw').getAttribute('aria-pressed')).toBe('true');
  const { el, last } = await editor('- :rocket:\n- Hello there\n');
  expect(last()).toContain('\ni | 10 | 15 | 6 | 6 | 0 | rocket\nt | 10 | 31 | 20 | 4 | 03 | Hello there\n');
  expect(byWords(el, 'Move').getAttribute('aria-pressed')).toBe('true');
  button(el, 'Play').click();
  await el.updateComplete;
  expect(button(el, 'Pause').getAttribute('aria-pressed')).toBe('true');
  await until(() => el.clock > 1, 'the clock never ran');
  expect(el.querySelector('.anim-stage .hit')).toBeNull();
  key(el, ' ');
  await el.updateComplete;
  expect(button(el, 'Play')).not.toBeNull();
  expect(Number(el.querySelector<HTMLInputElement>('.anim-scrub input')!.value)).toBeGreaterThan(0);
});

test("the GIF export is a GIF89a of the stage's size with all frames", async () => {
  const gif = (await def.exports!.find((e) => e.ext === 'gif')!.build(LIFT, { def, title: '', link: '' })) as Uint8Array;
  expect(new TextDecoder().decode(gif.slice(0, 6))).toBe('GIF89a');
  expect([gif[6] | (gif[7] << 8), gif[8] | (gif[9] << 8)]).toEqual([640, 400]);
  // Each frame starts with a graphic control extension (0x21 0xf9 0x04).
  let frames = 0;
  for (let i = 0; i < gif.length - 2; i++) if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 4) frames++;
  expect(frames).toBeGreaterThanOrEqual(24);
});

test('the GIF follows the repeat setting and draws bold labels', async () => {
  const build = (doc: string) => def.exports!.find((e) => e.ext === 'gif')!.build(doc, { def, title: '', link: '' }) as Promise<Uint8Array>;
  const count = (gif: Uint8Array) => {
    let n = 0;
    for (let i = 0; i < gif.length - 2; i++) if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 4) n++;
    return n;
  };
  const has = (gif: Uint8Array) => new TextDecoder('latin1').decode(gif.slice(0, 64)).includes('NETSCAPE2.0');
  const short = LIFT.replace('frames: 24', 'frames: 6').replace(/; 23,/g, '; 5,');
  const once = await build(short.replace('fps: 8\n', 'fps: 8\nloop: once\n'));
  expect(has(once)).toBe(false);
  expect(count(once)).toBe(6);
  const bounce = await build(short.replace('fps: 8\n', 'fps: 8\nloop: bounce\n'));
  expect(has(bounce)).toBe(true);
  expect(count(bounce)).toBe(10);
  // A bold label gives different pixels from a plain one, so the tspan is drawn.
  const { pixels } = await import('../../../kit/draw/raster.ts');
  const { pageSvg } = await import('../../../kit/draw/draw.ts');
  const { frameSvg } = await import('../view.ts');
  const { readAnim } = await import('../model.ts');
  const { parse } = await import('../../../doc/index.ts');
  const ink = async (doc: string) => {
    const px = (await pixels(pageSvg({ w: 640, h: 400, svg: frameSvg(readAnim(parse(doc)), 0) }), 640, 400))!;
    let dark = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 300) dark++;
    return dark;
  };
  expect(await ink(LIFT.replace('| Lift off', '| **Lift off**'))).toBeGreaterThan((await ink(LIFT)) * 1.1);
});

test('frames, fps and repeat write the head, and the Turn slider sets a key', async () => {
  const { el, last } = await editor(LIFT);
  await settings(el);
  const secs = () => el.querySelector('.anim-secs')!.textContent;
  expect(secs()).toBe('3.0 s');
  await setField(el, '.anim-frames input', '500');
  expect(last()!.startsWith('---\nframes: 120\nfps: 8\n---\n')).toBe(true);
  expect(el.querySelector<HTMLInputElement>('.anim-frames input')!.value).toBe('120');
  expect(secs()).toBe('15.0 s');
  const n = last();
  await setField(el, '.anim-fps input', 'fast');
  expect(last()).toBe(n);
  expect(el.querySelector<HTMLInputElement>('.anim-fps input')!.value).toBe('8');
  await setField(el, '.anim-fps input', '24');
  expect(secs()).toBe('5.0 s');
  await pick(el, el.querySelector<HTMLButtonElement>('.anim-loop button')!, 'Back and forth');
  expect(last()!.startsWith('---\nframes: 120\nfps: 24\nloop: bounce\n---\n')).toBe(true);
  await pick(el, el.querySelector<HTMLButtonElement>('.anim-loop button')!, '3 times');
  expect(last()).toContain('\nloop: 3\n');
  el.querySelector<ToDialog>('to-dialog.anim-settings')!.close();
  await until(() => !el.querySelector('dialog.to-dialog[open]'));
  // The Turn slider sets a key with a turn.
  await drag(el, 96, 320);
  const turn = el.querySelector<HTMLInputElement>('.anim-u input')!;
  expect(el.querySelector('.anim-u')!.getAttribute('title')).toContain('upright axis');
  expect(el.querySelector('.anim-z')!.getAttribute('title')).toContain('never changes the size');
  turn.value = '180';
  turn.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(keysTable(last())).toContain('\n1 | 0,0,0,0,1,0,,u180; 23,');
  // Set to play once and started near the end, it stops on the last frame.
  await settings(el);
  await pick(el, el.querySelector<HTMLButtonElement>('.anim-loop button')!, 'Play once');
  await setField(el, '.anim-frames input', '4');
  key(el, ' ');
  await el.updateComplete;
  expect(button(el, 'Pause')).not.toBeNull();
  await until(() => !!button(el, 'Play'), 2000);
  expect(el.querySelector<HTMLInputElement>('.anim-scrub input')!.value).toBe('3');
});

test('at phone width the bar is one row, the stage fits and a tap does not scroll', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor(LIFT);
    const bar = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...bar.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    expect(stage(el).getBoundingClientRect().width).toBeLessThanOrEqual(390);
    await drag(el, 96, 320);
    expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.scrollingElement!.scrollTop).toBe(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    byWords(el, 'Draw').click();
    await el.updateComplete;
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- the editing keys all editors share ---------- */

const undo = async (el: ToAnimEditor, which: 'docundo' | 'docredo' = 'docundo') => {
  el.dispatchEvent(new CustomEvent(which, { cancelable: true }));
  await quiet(el);
};
const chosen = (el: HTMLElement) => [...el.querySelectorAll('.anim-stage .hit.sel')].map((g) => g.getAttribute('data-idx'));
const press = async (el: ToAnimEditor, k: string, more: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more });
  stage(el).dispatchEvent(e);
  await el.updateComplete;
  return e;
};
const scrub = (el: HTMLElement) => el.querySelector<HTMLInputElement>('.anim-scrub input')!.value;
async function tap(el: ToAnimEditor, x: number, y: number, more: PointerEventInit = {}) {
  const svg = stage(el);
  const at = { ...screen(svg, x, y), button: 0, pointerId: 1, bubbles: true, isPrimary: true, ...more };
  const under = document.elementFromPoint(at.clientX, at.clientY);
  (under && svg.contains(under) ? under : svg).dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }));
  svg.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
  await el.updateComplete;
}
const clipboard = (type: 'copy' | 'cut' | 'paste', data?: Record<string, string>) => {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data ?? {})) dt.setData(k, v);
  const e = new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true });
  document.activeElement!.dispatchEvent(e);
  return dt;
};

test('arrows move the selected shape or, with none selected, step frames', async () => {
  const { el, last } = await editor(LIFT);
  // With no selection Right steps a frame and Up does nothing.
  expect((await press(el, 'ArrowRight')).defaultPrevented).toBe(true);
  expect(scrub(el)).toBe('1');
  expect((await press(el, 'ArrowUp')).defaultPrevented).toBe(false);
  await press(el, ',');
  expect(scrub(el)).toBe('0');
  await tap(el, 96, 320);
  await press(el, 'ArrowRight');
  await press(el, 'ArrowRight');
  expect(scrub(el)).toBe('0');
  expect(keysTable(last())).toContain('\n1 | 0,16,0,0,1,0; 23,');
  await press(el, 'ArrowUp', { shiftKey: true });
  expect(keysTable(last())).toContain('\n1 | 0,16,-40,0,1,0; 23,');
  // Alt+arrows are left to the browser, since on a Mac they move the caret by a word.
  expect((await press(el, 'ArrowLeft', { altKey: true })).defaultPrevented).toBe(false);
  // A shape cannot leave the stage: the rocket's box is at x 64, so it moves left by 64 at most.
  for (let i = 0; i < 3; i++) await press(el, 'ArrowLeft', { shiftKey: true });
  expect(keysTable(last())).toContain('\n1 | 0,-64,-40,0,1,0; 23,');
  await press(el, 'ArrowUp', { ctrlKey: true });
  expect(keysTable(last())).toContain('\n1 | 0,-64,-40,0,1.1,0; 23,');
  // The full stop key steps a frame with a shape selected, and arrows then set a key there.
  await press(el, '.');
  expect(scrub(el)).toBe('1');
  // A run of arrow presses in one frame is one undo step, and the shape stays selected.
  await undo(el);
  await undo(el);
  expect(keysTable(last())).toBe(keysTable(LIFT));
  expect(chosen(el)).toEqual(['1']);
});

test('undo and redo restore the selection and focus the stage', async () => {
  const { el, last } = await editor(LIFT);
  await tap(el, 96, 320);
  await press(el, 'Delete');
  expect(chosen(el)).toEqual([]);
  expect(last()).not.toContain('rocket');
  await undo(el);
  expect(last()).toBe(LIFT);
  expect(chosen(el)).toEqual(['1']);
  expect(document.activeElement).toBe(stage(el));
  await press(el, 'd', { ctrlKey: true });
  expect(chosen(el)).toEqual(['2']);
  await undo(el);
  expect(chosen(el)).toEqual(['1']);
  await undo(el, 'docredo');
  expect(chosen(el)).toEqual(['2']);
});

test('several shapes can be selected, dragged and deleted together', async () => {
  const { el, last } = await editor(LIFT);
  expect((await press(el, 'a', { ctrlKey: true })).defaultPrevented).toBe(true);
  expect(chosen(el)).toEqual(['0', '1']);
  expect(await press(el, 'Escape').then((e) => e.defaultPrevented)).toBe(true);
  expect(chosen(el)).toEqual([]);
  await tap(el, 96, 320);
  await tap(el, 64, 176, { shiftKey: true });
  expect(chosen(el)).toEqual(['0', '1']);
  await tap(el, 64, 176, { shiftKey: true });
  expect(chosen(el)).toEqual(['1']);
  await tap(el, 64, 176, { shiftKey: true });
  await drag(el, 96, 320, [104, 328]);
  expect(keysTable(last())).toBe('Shape | Keys\n--- | ---\n0 | 0,8,8,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,8,8,0,1,0; 23,200,-200,80,1,-30,d\n');
  await press(el, ' ');
  expect(button(el, 'Pause')).not.toBeNull();
  await press(el, 'Escape');
  expect(button(el, 'Play')).not.toBeNull();
  expect(chosen(el)).toEqual(['0', '1']);
  await press(el, 'Delete');
  expect(last()).not.toContain('Kind');
  await undo(el);
  expect(chosen(el)).toEqual(['0', '1']);
});

test("the stage's keys do nothing while a button has the focus", async () => {
  const { el, changes } = await editor(LIFT);
  await tap(el, 96, 320);
  const play = button(el, 'Play');
  for (const target of [play, el as HTMLElement]) {
    for (const k of ['k', 'Delete', 'ArrowRight']) target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  }
  await el.updateComplete;
  expect(changes).toHaveLength(0);
  expect(scrub(el)).toBe('0');
});

test('a selected shape has a bar under it, and buttons leave the focus on the stage', async () => {
  const { el, last } = await editor(LIFT);
  const ctx = el.querySelector<HTMLElement>('to-context.anim-context')!;
  expect(ctx.querySelector('.to-context')!.matches(':popover-open')).toBe(false);
  await tap(el, 96, 320);
  await until(() => ctx.querySelector('.to-context')!.matches(':popover-open'));
  const names = [...ctx.querySelectorAll('.to-context > *')].map((b) => (b.matches('[role=separator]') ? '|' : b.getAttribute('aria-label')));
  expect(names).toEqual(['Add keyframe', 'Remove keyframe', '|', 'Edit text', 'Duplicate', '|', 'Copy', 'Cut', 'Paste', '|', 'Delete']);
  // The bar is under the shape.
  const box = el.querySelector('.anim-stage .hit.sel > rect')!.getBoundingClientRect();
  expect(ctx.querySelector('.to-context')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(box.bottom - 1);
  const bar = [...el.querySelectorAll<HTMLButtonElement>('to-bar.anim-bar > button, to-bar.anim-bar > to-menu > button')].map((b) => b.getAttribute('aria-label') ?? b.textContent!.trim());
  expect(bar.slice(-2)).toEqual(['Undo', 'Redo']);
  // Settings opens a dialog, so it does take the focus.
  for (const b of [...el.querySelectorAll<HTMLButtonElement>('to-bar.anim-bar button.to-tool:not(.cmd-anim-settings)'), ...ctx.querySelectorAll<HTMLButtonElement>('button')]) {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented, b.getAttribute('aria-label')!).toBe(true);
  }
  // The key dots and filmstrip frames also leave the focus on the stage.
  for (const b of [el.querySelector('.anim-keys .key')!, el.querySelector('.anim-thumbs button')!]) {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  }
  ctx.querySelector<HTMLButtonElement>('button[aria-label="Delete"]')!.click();
  await el.updateComplete;
  expect(last()).not.toContain('rocket');
  await until(() => !ctx.querySelector('.to-context')!.matches(':popover-open'));
  button(el, 'Undo').click();
  await el.updateComplete;
  expect(last()).toBe(LIFT);
});

test('shapes copy and paste with their keys, and pasted text becomes a text shape', async () => {
  const { el, last } = await editor(LIFT);
  await tap(el, 96, 320);
  const copy = clipboard('copy');
  expect(copy.getData('text/plain')).toBe(
    '---\nframes: 24\nfps: 8\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\ni | 8 | 36 | 8 | 8 | 0b | rocket\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n',
  );
  expect(copy.getData('text/html')).toContain('<meta name="generator" content="TinyLittleOffice">');
  expect(copy.getData('text/html')).toContain('<td>rocket</td>');
  clipboard('paste', { 'text/plain': copy.getData('text/plain') });
  await el.updateComplete;
  expect(last()).toContain('\ni | 9 | 37 | 8 | 8 | 0b | rocket\n');
  expect(keysTable(last())).toContain('\n2 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n');
  expect(chosen(el)).toEqual(['2']);
  // HTML from this suite with no plain text pastes too.
  clipboard('paste', { 'text/html': copy.getData('text/html') });
  await el.updateComplete;
  expect(el.querySelectorAll('.anim-stage .hit')).toHaveLength(4);
  const cut = clipboard('cut');
  await el.updateComplete;
  expect(cut.getData('text/plain')).toContain('rocket');
  expect(el.querySelectorAll('.anim-stage .hit')).toHaveLength(3);
  clipboard('paste', { 'text/plain': 'Hello\nthere' });
  await el.updateComplete;
  expect(last()).toContain('| Hello \\| there\n');
  await undo(el);
  expect(el.querySelectorAll('.anim-stage .hit')).toHaveLength(3);
});

test("Enter or a double tap edits a shape's label, and undo closes it", async () => {
  const { el, last, changes } = await editor(LIFT);
  await tap(el, 64, 176);
  await press(el, 'Enter');
  await el.updateComplete;
  const draw = el.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('to-draw-editor')!;
  expect(draw).not.toBeNull();
  const words = draw.querySelector<HTMLElement>('.draw-words')!;
  const box = words.querySelector<HTMLElement>('.tx')!;
  expect(words.hidden).toBe(false);
  expect(document.activeElement).toBe(box);
  await until(() => box.innerText === 'Lift off', 'the words never opened on the shape');
  // Typing over the selected text is one burst in Motion's undo log.
  for (const ch of 'Lift up') {
    box.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true, composed: true }));
    await quiet(el);
  }
  expect(last()).toContain('| Lift up\n');
  // A trailing space changes the label too, because typed spaces are kept.
  expect(changes).toHaveLength('Lift up'.length);
  // Mod+Z from the shell while a label is open is Motion's undo. The label reverts and Draw closes it.
  await undo(el);
  await el.updateComplete;
  expect(last()).toBe(LIFT);
  const again = el.querySelector<HTMLElement>('to-draw-editor')!;
  await until(() => !!again.querySelector('.draw-words'));
  expect(again.querySelector<HTMLElement>('.draw-words')!.hidden).toBe(true);
  // Back in Move mode the shape is still selected, and a double tap opens its label.
  byWords(el, 'Move').click();
  await el.updateComplete;
  expect(chosen(el)).toEqual(['0']);
  await tap(el, 64, 176);
  await tap(el, 64, 176);
  await el.updateComplete;
  expect(el.querySelector<HTMLElement>('to-draw-editor .draw-words')?.hidden).toBe(false);
});

test('Draw mode shares the selection and undo, and refuses a pixel grid', async () => {
  const { el, last, changes } = await editor(LIFT);
  await tap(el, 96, 320);
  byWords(el, 'Draw').click();
  await el.updateComplete;
  type D = HTMLElement & { sel?: number; picked?: number[]; updateComplete: Promise<unknown> };
  const draw = el.querySelector<D>('to-draw-editor')!;
  const selOf = (d: D) => (Array.isArray(d.picked) ? d.picked : [d.sel]);
  await until(() => selOf(draw).join() === '1', 'the rocket in hand never went into Draw');
  expect(selOf(draw)).toEqual([1]);
  // Draw's mode menu (Shapes / Pixels) is not shown here.
  expect(inBar(draw, 'draw.mode')).toBeNull();
  // If Draw sends a change with a pixel grid, it is reverted with a message.
  const said: string[] = [];
  const hear = (e: Event) => said.push((e as CustomEvent<string>).detail);
  window.addEventListener('to-toast', hear);
  draw.dispatchEvent(new CustomEvent('docchange', { detail: '---\ngrid: 16\n---\n................\n', bubbles: true }));
  await el.updateComplete;
  expect(changes).toHaveLength(0);
  window.removeEventListener('to-toast', hear);
  expect(said.join()).toContain('Pixel art');
  // Draw's Undo, an event on the Draw element, undoes Motion's last change.
  const now = el.querySelector<D>('to-draw-editor')!;
  await now.updateComplete;
  now.querySelector<HTMLButtonElement>('to-insert button')!.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].find((x) => x.textContent!.includes('Ellipse'))!.click();
  await until(() => !!last()?.includes('\ne | '), 'the ellipse never came back to the motion');
  const out = new CustomEvent('docundo', { cancelable: true });
  el.querySelector('to-draw-editor')!.dispatchEvent(out);
  await el.updateComplete;
  expect(out.defaultPrevented).toBe(true);
  expect(last()).toBe(LIFT);
  // Leaving Draw mode keeps Draw's selection.
  await quiet(el);
  const d2 = el.querySelector<D>('to-draw-editor')!;
  if (Array.isArray(d2.picked)) d2.picked = [0];
  else d2.sel = 0;
  byWords(el, 'Move').click();
  await el.updateComplete;
  expect(chosen(el)).toEqual(['0']);
});

test('the size handle scales the shape at this frame, and Mod+wheel zooms', async () => {
  const { el, last } = await editor(LIFT);
  await tap(el, 96, 320);
  const handle = el.querySelector<SVGGElement>('.anim-stage .hit.sel [data-handle]')!;
  expect(handle).not.toBeNull();
  // The rocket's center is (96, 320) and its handle about (134, 358). Dragged to twice that distance, the shape
  // doubles.
  const svg = stage(el);
  const b = svg.getBoundingClientRect();
  const at = (x: number, y: number) => ({ ...screen(svg, x, y), button: 0, buttons: 1, pointerId: 1, bubbles: true });
  handle.querySelector('rect')!.dispatchEvent(new PointerEvent('pointerdown', at(134, 358)));
  svg.dispatchEvent(new PointerEvent('pointermove', at(172, 396)));
  svg.dispatchEvent(new PointerEvent('pointerup', { ...at(172, 396), buttons: 0 }));
  await el.updateComplete;
  expect(keysTable(last())).toContain('\n1 | 0,0,0,0,2,0; 23,');
  const wheel = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true });
  svg.dispatchEvent(wheel);
  await el.updateComplete;
  expect(wheel.defaultPrevented).toBe(true);
  expect(stage(el).getBoundingClientRect().width).toBeGreaterThan(b.width * 1.2);
});

test('the editor opens with the focus on the stage, not scrolled', async () => {
  const { el } = await editor(LIFT);
  await el.focusFirst();
  expect(document.activeElement).toBe(stage(el));
  // A new animation opens in Draw mode, with the focus on Draw's canvas.
  const { el: blank } = await editor('');
  await blank.focusFirst();
  expect(document.activeElement).toBe(blank.querySelector('to-draw-editor .draw-wrap'));
  expect(document.scrollingElement!.scrollTop).toBe(0);
});

test('Align in Draw mode centers a text and keeps its keys', async () => {
  const { el, last } = await editor(LIFT);
  await tap(el, 112, 176);
  byWords(el, 'Draw').click();
  await el.updateComplete;
  const draw = el.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('to-draw-editor')!;
  await draw.updateComplete;
  const align = () => draw.querySelector<HTMLButtonElement>('.draw-context .to-context button[aria-label^="Align: "]');
  await until(() => !!align());
  expect(align()!.getAttribute('aria-label')).toBe('Align: left');
  align()!.click();
  await until(() => !!last()?.includes('\nt | 4 | 20 | 20 | 4 | 04= | Lift off\n'), 'the title was never centred');
  expect(last()).toContain('\nt | 4 | 20 | 20 | 4 | 04= | Lift off\n');
  expect(keysTable(last())).toBe(keysTable(LIFT));
});

test('a second finger zooms and cancels the drag the first finger began', async () => {
  const { el, last } = await editor(LIFT);
  const before = last();
  const svg = stage(el);
  const w = svg.getBoundingClientRect().width;
  const wrap = el.querySelector<HTMLElement>('.anim-wrap')!;
  expect(wrap.hasAttribute('data-spatial')).toBe(true);
  const frameH = wrap.getBoundingClientRect().height;
  const { clientX: x, clientY: y } = screen(svg, 100, 100);
  const fire = (type: string, id: number, cx: number, on: Element = document.elementFromPoint(cx, y) ?? svg) =>
    on.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: cx, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true }));
  fire('pointerdown', 1, x);
  fire('pointermove', 1, x + 10, svg);
  fire('pointerdown', 2, x + 40);
  fire('pointermove', 2, x + 80, svg);
  await new Promise(requestAnimationFrame);
  await el.updateComplete;
  fire('pointerup', 2, x + 80, svg);
  fire('pointerup', 1, x + 10, svg);
  await el.updateComplete;
  expect(el.zoom).toBeGreaterThan(1.5);
  expect(el.zoom % 0.25).toBe(0);
  expect(svg.getBoundingClientRect().width).toBeGreaterThan(w * 1.4);
  // The frame around the stage does not move.
  expect(wrap.getBoundingClientRect().height).toBeCloseTo(frameH, 0);
  expect(last()).toBe(before);
});

test("the filmstrip's menu moves, duplicates and deletes the current frame", async () => {
  const { el, last } = await editor(LIFT);
  const head = () => last()!.slice(0, last()!.indexOf('\n---\n', 4));
  const inHand = () => el.querySelector('.anim-frame[aria-pressed=true] .anim-n')!.textContent;
  el.querySelectorAll<HTMLButtonElement>('.anim-frame')[23].click();
  await el.updateComplete;
  const menu = () => el.querySelector<HTMLButtonElement>('.anim-frame-menu > button')!;
  expect(menu().getAttribute('aria-label')).toBe('Current frame');
  // On the last frame Later is disabled. Earlier swaps it with the one before, and it stays current.
  menu().click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const later = [...document.querySelectorAll<HTMLButtonElement>('[popover]:popover-open [role^=menuitem]')].find((x) => x.textContent!.includes('A frame later'))!;
  expect(later.disabled).toBe(true);
  later.closest<HTMLElement>('[popover]')!.hidePopover();
  await pick(el, menu(), 'A frame earlier');
  expect(inHand()).toBe('23');
  expect(keysTable(last())).toContain('\n0 | 0,0,0,0,1,0; 21,0,-73,0,1,0; 22,0,-80,0,1,0,i; 23,0,-77,0,1,0\n');
  await pick(el, menu(), 'A frame later');
  expect(inHand()).toBe('24');
  // Duplicate adds a frame and makes the second one current. Delete removes a frame.
  await pick(el, menu(), 'Duplicate this frame');
  expect(head()).toContain('frames: 25');
  expect(inHand()).toBe('25');
  expect(el.querySelectorAll('.anim-frame')).toHaveLength(25);
  await pick(el, menu(), 'Delete this frame');
  expect(head()).toContain('frames: 24');
  for (let i = 0; i < 4; i++) await undo(el);
  expect(last()).toBe(LIFT);
});

test("a read-only motion's Draw mode is read-only too", async () => {
  const { el, changes } = await editor(LIFT);
  el.readOnly = true;
  await quiet(el);
  byWords(el, 'Draw').click();
  await until(() => !!el.querySelector('to-draw-editor'), 'Draw mode never opened');
  await quiet(el);
  const draw = el.querySelector<HTMLElement & { shapes: unknown[]; picked: number[]; updateComplete: Promise<unknown> }>('to-draw-editor')!;
  expect(draw.hasAttribute('readonly')).toBe(true);
  expect(el.querySelector('to-bar')).toBeNull();
  draw.picked = [0];
  await draw.updateComplete;
  draw.querySelector<HTMLElement>('.draw-wrap')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  await quiet(el);
  expect(draw.shapes).toHaveLength(2);
  expect(changes).toStrictEqual([]);
  // When it is editable again, Draw works as usual.
  el.readOnly = false;
  await quiet(el);
  expect(draw.hasAttribute('readonly')).toBe(false);
  expect(draw.querySelector('to-bar')).not.toBeNull();
});

test('dragging an unkeyed shape at the start sets a key at the end, so it moves', async () => {
  const { el, last } = await editor(SHAPES);
  await tap(el, 96, 320);
  const end = String(el.view.frames - 1);
  expect(el.querySelector('.anim-hint')!.textContent).toBe(`Drag it to where it goes at ${((el.view.frames - 1) / el.view.fps).toFixed(1)} s.`);
  // A tap changes neither the shape nor the frame.
  expect([scrub(el), last()]).toEqual(['0', undefined]);
  await drag(el, 96, 320, [296, 120]);
  expect(scrub(el)).toBe(end);
  expect(keysTable(last())).toBe(`Shape | Keys\n--- | ---\n1 | 0,0,0,0,1,0; ${end},200,-200,0,1,0\n`);
  // Play at the end starts from the beginning.
  key(el, ' ');
  await until(() => el.playing && el.clock > 0 && el.clock < el.view.frames - 1);
  key(el, ' ');
  await press(el, 'Home');
  await drag(el, 96, 320, [104, 320]);
  expect(scrub(el)).toBe('0');
  expect(keysTable(last())).toContain(`\n1 | 0,8,0,0,1,0; ${end},200,-200,0,1,0\n`);
  await undo(el);
  await undo(el);
  expect(last()).toBe(SHAPES);
});

test('arrows, size and sliders also make an unkeyed shape move, in one undo step', async () => {
  const { el, last } = await editor(SHAPES);
  await tap(el, 96, 320);
  const end = el.view.frames - 1;
  await press(el, 'ArrowRight');
  await press(el, 'ArrowRight');
  expect(keysTable(last())).toContain(`\n1 | 0,0,0,0,1,0; ${end},16,0,0,1,0\n`);
  await undo(el);
  expect(last()).toBe(SHAPES);
  for (const [field, want] of [
    ['r', `0,0,0,0,1,0; ${end},0,0,0,1,90`],
    ['z', '0,0,0,50,1,0'],
  ]) {
    await press(el, 'Home');
    const slider = el.querySelector<HTMLInputElement>(`.anim-${field} input`)!;
    slider.value = field === 'z' ? '50' : '90';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    await quiet(el);
    expect(keysTable(last())).toContain(`\n1 | ${want}\n`);
    await undo(el);
  }
  await press(el, 'Home');
  await press(el, 'k');
  expect(keysTable(last())).toContain('\n1 | 0,0,0,0,1,0\n');
});

test('touch-action stops the browser from panning when a finger holds a shape', async () => {
  const { el } = await editor(LIFT);
  const svg = stage(el);
  const pans = () => {
    const e = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
    svg.dispatchEvent(e);
    return !e.defaultPrevented;
  };
  const down = (x: number, y: number) => {
    const at = { ...screen(svg, x, y), button: 0, buttons: 1, pointerId: 1, pointerType: 'touch', bubbles: true, isPrimary: true };
    document.elementFromPoint(at.clientX, at.clientY)!.dispatchEvent(new PointerEvent('pointerdown', at));
  };
  down(500, 100);
  expect(pans()).toBe(true);
  down(96, 320);
  expect(pans()).toBe(false);
  svg.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
  expect(pans()).toBe(true);
});
