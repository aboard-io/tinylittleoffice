// The Trip editor in a real browser: stops typed as rows, the map and its pins, keys, selecting whole stops, the
// clipboard, search by name, location and the phone layout. The map is MapLibre, imported lazily, with an empty style
// in place of OpenFreeMap's.
import { afterEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
// The stylesheet declares the order of the cascade layers, so it is imported before the app's own, as in main.ts.
import '../../../styles.css';
import '../editor.ts';
import type { ToTripEditor } from '../editor.ts';
import { parse } from '../../../doc/index.ts';
import { caret } from '../../../kit/text/textops.ts';
import type { ToText } from '../../../kit/text/text.ts';
import { readTrip } from '../model.ts';
import { mapOn, setMapOn } from '../view.ts';
import { inBar, onInBar, tapBar, tick, until } from '../../../../test/browser/helpers.ts';
import { remScale } from '../../../kit/ui/zoom.ts';

const ROUTE =
  '---\nunits: km\n---\nPlace | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nLisbon | 38.7223 | -9.1393 | Pastel de nata first\nCoimbra | 40.2033 | -8.4103 |\nPorto | 41.1579 | -8.6291 | Port cellars\n';
const TABLE = (rows: string) => `---\nunits: km\n---\nPlace | Lat:number | Lon:number | Note\n--- | --- | --- | ---\n${rows}`;
const L = 'Lisbon | 38.7223 | -9.1393 | Pastel de nata first\n';
const C = 'Coimbra | 40.2033 | -8.4103 |\n';
const P = 'Porto | 41.1579 | -8.6291 | Port cellars\n';

async function editor(value = ROUTE): Promise<{ el: ToTripEditor; changes: string[]; last: () => string | undefined }> {
  document.body.innerHTML = '';
  // Scroll to the top, because an earlier test may have left the page scrolled.
  window.scrollTo(0, 0);
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-trip-editor') as ToTripEditor;
  // An empty style, so that tests fetch nothing from OpenFreeMap.
  el.mapStyle = '';
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  return { el, changes, last: () => changes.at(-1) };
}
const settle = async (el: ToTripEditor) => {
  await el.updateComplete;
  await tick(30);
  await el.updateComplete;
};
const stops = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.trip-stop')];
const box = (el: HTMLElement, i: number, field: 'name' | 'note' = 'name') => stops(el)[i].querySelector<ToText>(`to-text.trip-${field}`)!;
const said = (x: ToText) => x.tx.textContent!.trim();
const names = (el: HTMLElement) => stops(el).map((_, i) => said(box(el, i)));
const pins = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.trip-map .trip-pin')];
const bar = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`to-bar button[aria-label="${label}"]`)!;
const list = (el: HTMLElement) => el.querySelector<HTMLElement>('.trip-stops')!;
const ranged = (el: HTMLElement) => stops(el).flatMap((r, i) => (r.classList.contains('ranged') ? [i] : []));
const num = (el: HTMLElement, i: number) => stops(el)[i].querySelector<HTMLElement>('.trip-n')!;
const contextButton = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`.trip-context button[aria-label="${label}"]`)!;
const mapReady = (el: ToTripEditor) => until(() => !!el.querySelector('.trip-map.maplibregl-map'), 8000);
const key = (on: HTMLElement, k: string, o: KeyboardEventInit = {}) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...o }));
const input = (x: ToText, inputType: string, data: string | null = null) => x.tx.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }));
async function caretIn(el: ToTripEditor, i: number, field: 'name' | 'note', at = 99) {
  const x = box(el, i, field);
  await x.updateComplete;
  x.sel = caret(0, Math.min(at, said(x).length));
  await x.updateComplete;
  await tick();
}
async function type(el: ToTripEditor, i: number, field: 'name' | 'note', s: string) {
  for (const ch of s) {
    input(box(el, i, field), 'insertText', ch);
    await el.updateComplete;
    await tick();
  }
  await settle(el);
}
const offset = (el: HTMLElement, i: number, field: 'name' | 'note') => box(el, i, field).sel?.focus.offset;
async function pick(el: ToTripEditor, opener: HTMLElement | string, label: string) {
  if (typeof opener === 'string') await tapBar(el, opener);
  else opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(label));
  if (!item) throw new Error(`no item ${label} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await settle(el);
}
async function tapNumber(el: ToTripEditor, i: number, o: PointerEventInit = {}) {
  const g = num(el, i);
  const r = g.getBoundingClientRect();
  for (const type of ['pointerdown', 'pointerup'])
    g.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, isPrimary: true, button: 0, pointerType: 'mouse', clientX: r.left + 3, clientY: r.top + 3, ...o }));
  g.click();
  await settle(el);
}
async function clip(el: ToTripEditor, type: 'copy' | 'cut' | 'paste', on: HTMLElement, data: Record<string, string> = {}) {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  on.dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
  await settle(el);
  return dt;
}
const undo = async (el: ToTripEditor) => {
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
};
// Taps on the map's canvas, where MapLibre listens. It finds the place from the event's screen position.
const tapMap = (el: HTMLElement, x: number, y: number, type = 'click') => {
  const map = el.querySelector<HTMLElement>('.trip-map')!;
  const on = map.querySelector<HTMLElement>('.maplibregl-canvas') ?? map;
  const b = map.getBoundingClientRect();
  on.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: b.left + x, clientY: b.top + y }));
};
const realFetch = window.fetch;
afterEach(() => {
  window.fetch = realFetch;
  setMapOn(true);
});

test('lists the stops with notes, legs, the count and the total', async () => {
  const { el } = await editor();
  expect(names(el)).toEqual(['Lisbon', 'Coimbra', 'Porto']);
  expect(stops(el).map((_, i) => said(box(el, i, 'note')))).toEqual(['Pastel de nata first', '', 'Port cellars']);
  expect(stops(el).map((r) => r.querySelector('.trip-leg')?.textContent ?? '')).toEqual(['', '176 km', '108 km']);
  expect(el.querySelector('.trip-count')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('3 stops · 284 km');
  expect(box(el, 1).tx.getAttribute('aria-label')).toBe('Name of stop 2');
  expect(onInBar(el, 'trip.linked')).toBe(true);
});

test('a burst of typing in a name is one undo step that restores the caret', async () => {
  const { el, last } = await editor();
  await caretIn(el, 1, 'name', 3);
  await type(el, 1, 'name', 'XY');
  expect(last()).toContain('\nCoiXYmbra | 40.2033 | -8.4103 |\n');
  // A trailing space stays in the field although the table trims it, so the next letter goes after it.
  await caretIn(el, 1, 'note');
  await type(el, 1, 'note', 'Old library');
  expect(last()).toContain('\nCoiXYmbra | 40.2033 | -8.4103 | Old library\n');
  expect(said(box(el, 1, 'note'))).toBe('Old library');
  await caretIn(el, 0, 'name');
  await undo(el);
  expect(last()).toContain('\nCoiXYmbra | 40.2033 | -8.4103 |\n');
  expect(document.activeElement).toBe(box(el, 1, 'note').tx);
  expect(offset(el, 1, 'note')).toBe(0);
  await undo(el);
  expect(last()).toBe(ROUTE);
  expect(names(el)[1]).toBe('Coimbra');
  expect(document.activeElement).toBe(box(el, 1).tx);
  expect(offset(el, 1, 'name')).toBe(3);
});

test('the map has a pin per stop, and a tap adds a stop but a double tap does not', async () => {
  const { el, last } = await editor();
  await mapReady(el);
  await until(() => pins(el).length === 3);
  expect(pins(el).map((p) => p.textContent)).toEqual(['1', '2', '3']);
  expect(Math.min(pins(el)[0].offsetWidth, pins(el)[0].offsetHeight)).toBeGreaterThanOrEqual(44);
  // The route is a line layer with its own source, added once the empty style has loaded.
  const map = (el as unknown as { map: { getSource(id: string): { getData(): Promise<{ geometry: { coordinates: number[][] } }> } | undefined } }).map;
  await until(() => !!map.getSource('trip-route'));
  expect((await map.getSource('trip-route')!.getData()).geometry.coordinates).toHaveLength(3);
  // The empty style has no tiles, so no images are requested.
  expect(el.querySelector('.trip-map img')).toBeNull();
  // With no current stop, a tap adds one at the end.
  tapMap(el, 30, 30);
  await until(() => names(el).length === 4);
  await settle(el);
  const added = readTrip(parse(last()!)).stops[3];
  expect(added.name).toBe('');
  expect(Math.abs(added.lat)).toBeLessThanOrEqual(90);
  expect(document.activeElement).toBe(box(el, 3).tx);
  // With the first stop current, the new one goes after it.
  await caretIn(el, 0, 'name');
  tapMap(el, 60, 60);
  await until(() => names(el).length === 5);
  await settle(el);
  expect(names(el)).toEqual(['Lisbon', '', 'Coimbra', 'Porto', '']);
  expect(document.activeElement).toBe(box(el, 1).tx);
  // A double tap zooms and adds nothing.
  const n = el.value;
  tapMap(el, 90, 90);
  tapMap(el, 90, 90);
  tapMap(el, 90, 90, 'dblclick');
  await tick(450);
  await settle(el);
  expect(el.value).toBe(n);
  await until(() => pins(el).length === 5);
});

test('a tap on a pin selects its stop, and keys nudge or delete it', async () => {
  const { el, last } = await editor();
  await mapReady(el);
  await until(() => pins(el).length === 3);
  pins(el)[1].click();
  await settle(el);
  expect(ranged(el)).toEqual([1]);
  await until(() => pins(el)[1].classList.contains('sel'));
  pins(el)[2].focus();
  key(pins(el)[2], 'ArrowRight');
  await settle(el);
  await until(() => document.activeElement === pins(el)[2]);
  key(pins(el)[2], 'ArrowUp', { shiftKey: true });
  await settle(el);
  const moved = readTrip(parse(last()!)).stops[2];
  expect(moved.lon).toBeGreaterThan(-8.6291);
  expect(moved.lat).toBeGreaterThan(41.1579);
  // One undo reverts the burst of nudges.
  await undo(el);
  expect(last()).toBe(ROUTE);
  await until(() => pins(el).length === 3);
  pins(el)[2].focus();
  key(pins(el)[2], 'Delete');
  await settle(el);
  expect(names(el)).toEqual(['Lisbon', 'Coimbra']);
  expect(document.activeElement).toBe(box(el, 1).tx);
});

test('a tap on a pin adds no stop, but a tap beside it does', async () => {
  const { el } = await editor();
  await mapReady(el);
  await until(() => pins(el).length === 3);
  await userEvent.click(pins(el)[1]);
  expect(ranged(el)).toEqual([1]);
  // Wait longer than a double tap, after which a new stop would have been added.
  await new Promise((r) => setTimeout(r, 400));
  expect(names(el)).toHaveLength(3);
  const map = el.querySelector<HTMLElement>('.trip-map')!;
  await userEvent.click(map, { position: { x: 12, y: 60 } });
  await until(() => names(el).length === 4);
});

test('Enter goes from name to note to a new stop, and Backspace deletes an empty one', async () => {
  window.fetch = (async () => new Response(JSON.stringify([{ name: 'Óbidos', display_name: 'Óbidos, Portugal', lat: '39.3606', lon: '-9.1571' }]))) as typeof fetch;
  const { el } = await editor();
  await caretIn(el, 0, 'name');
  input(box(el, 0), 'insertParagraph');
  await settle(el);
  expect(document.activeElement).toBe(box(el, 0, 'note').tx);
  input(box(el, 0, 'note'), 'insertParagraph');
  await settle(el);
  const dialog = el.querySelector<HTMLDialogElement>('to-dialog.trip-find dialog')!;
  expect(dialog.open).toBe(true);
  const q = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
  q.value = 'Obidos';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
  dialog.querySelector<HTMLFormElement>('form')!.requestSubmit();
  await until(() => !!dialog.querySelector('.trip-found button'));
  dialog.querySelector<HTMLButtonElement>('.trip-found button')!.click();
  await settle(el);
  // The new stop goes after the current one.
  expect(names(el)).toEqual(['Lisbon', 'Óbidos', 'Coimbra', 'Porto']);
  // Backspace in an empty stop deletes it and puts the caret at the end of the note above.
  const { el: e2, last: last2 } = await editor(TABLE(L + '| | 39 | -9 |\n' + P));
  await caretIn(e2, 1, 'name');
  input(box(e2, 1), 'deleteContentBackward');
  await settle(e2);
  expect(last2()).toBe(TABLE(L + P));
  expect(document.activeElement).toBe(box(e2, 0, 'note').tx);
  expect(offset(e2, 0, 'note')).toBe('Pastel de nata first'.length);
  // A stop with text stays. Backspace at the start of a note goes to the name.
  await caretIn(e2, 1, 'note', 0);
  input(box(e2, 1, 'note'), 'deleteContentBackward');
  await settle(e2);
  expect(document.activeElement).toBe(box(e2, 1).tx);
  expect(last2()).toBe(TABLE(L + P));
});

test('Up and Down change stop in the same field, and Alt+arrows move the stop', async () => {
  const { el, last } = await editor();
  await caretIn(el, 0, 'note', 3);
  key(box(el, 0, 'note').tx, 'ArrowDown');
  await settle(el);
  expect(document.activeElement).toBe(box(el, 1, 'note').tx);
  await caretIn(el, 1, 'name', 2);
  key(box(el, 1).tx, 'ArrowUp');
  await settle(el);
  expect(document.activeElement).toBe(box(el, 0).tx);
  expect(offset(el, 0, 'name')).toBe(2);
  key(box(el, 0).tx, 'ArrowDown', { altKey: true });
  await settle(el);
  expect(names(el)).toEqual(['Coimbra', 'Lisbon', 'Porto']);
  expect(document.activeElement).toBe(box(el, 1).tx);
  expect(offset(el, 1, 'name')).toBe(2);
  key(box(el, 1).tx, 'd', { ctrlKey: true });
  await settle(el);
  expect(last()).toBe(TABLE(C + L + L + P));
  expect(document.activeElement).toBe(box(el, 2).tx);
  expect(offset(el, 2, 'name')).toBe(2);
  await undo(el);
  await undo(el);
  expect(last()).toBe(ROUTE);
});

test('Escape selects the stop, Shift+Down extends, and undo reselects deleted stops', async () => {
  const { el, last } = await editor();
  await caretIn(el, 0, 'name');
  key(box(el, 0).tx, 'Escape');
  await settle(el);
  expect(ranged(el)).toEqual([0]);
  expect(document.activeElement).toBe(list(el));
  // Typing with a stop selected does nothing.
  key(list(el), 'x');
  key(list(el), 'ArrowDown', { shiftKey: true });
  await settle(el);
  expect(ranged(el)).toEqual([0, 1]);
  expect(num(el, 1).getAttribute('aria-pressed')).toBe('true');
  key(list(el), 'Delete');
  await settle(el);
  expect(last()).toBe(TABLE(P));
  expect(document.activeElement).toBe(box(el, 0).tx);
  await undo(el);
  expect(last()).toBe(ROUTE);
  expect(ranged(el)).toEqual([0, 1]);
  expect(document.activeElement).toBe(list(el));
  // Escape again returns the caret to the text.
  key(list(el), 'Escape');
  await settle(el);
  expect(ranged(el)).toEqual([]);
  expect(document.activeElement).toBe(box(el, 1).tx);
  // Shift+Up from the text also selects. Alt+Down moves the selected stops and Mod+D duplicates them, and they stay
  // selected.
  key(box(el, 1).tx, 'ArrowUp', { shiftKey: true });
  await settle(el);
  key(list(el), 'ArrowUp', { shiftKey: true });
  await settle(el);
  expect(ranged(el)).toEqual([0, 1]);
  key(list(el), 'ArrowDown', { altKey: true });
  await settle(el);
  expect(last()).toBe(TABLE(P + L + C));
  expect(ranged(el)).toEqual([1, 2]);
  key(list(el), 'd', { metaKey: true });
  await settle(el);
  expect(last()).toBe(TABLE(P + L + C + L + C));
  expect(ranged(el)).toEqual([3, 4]);
});

test('Mod+A twice in the text selects all stops', async () => {
  const { el } = await editor();
  const x = box(el, 0);
  x.focus();
  x.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 6 } };
  await settle(el);
  key(x.tx, 'a', { ctrlKey: true });
  await settle(el);
  expect(ranged(el)).toEqual([0, 1, 2]);
});

test('a tap on the number selects a stop, and the bar duplicates or deletes it', async () => {
  const { el, last } = await editor();
  await tapNumber(el, 0);
  expect(ranged(el)).toEqual([0]);
  const ctx = el.querySelector('.trip-context .to-context')!;
  expect(ctx.matches(':popover-open')).toBe(true);
  expect([...ctx.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Edit', 'Move up', 'Move down', 'Show on the map', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  await tapNumber(el, 1, { shiftKey: true });
  expect(ranged(el)).toEqual([0, 1]);
  contextButton(el, 'Duplicate').click();
  await settle(el);
  expect(last()).toBe(TABLE(L + C + L + C + P));
  contextButton(el, 'Delete').click();
  await settle(el);
  expect(last()).toBe(ROUTE);
  await tapNumber(el, 2);
  contextButton(el, 'Edit').click();
  await settle(el);
  expect(document.activeElement).toBe(box(el, 2).tx);
  // After the last stop is deleted the focus goes to Insert.
  const { el: one } = await editor(TABLE(P));
  await tapNumber(one, 0);
  key(list(one), 'Backspace');
  await settle(one);
  expect(stops(one)).toHaveLength(0);
  expect(document.activeElement).toBe(one.querySelector('to-insert button'));
});

test('stops copy as a TLO table and HTML, and pasted places become stops', async () => {
  const { el, last } = await editor();
  await tapNumber(el, 0);
  const out = await clip(el, 'copy', list(el));
  expect(out.getData('text/plain')).toBe('Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nLisbon | 38.7223 | -9.1393 | Pastel de nata first\n');
  expect(out.getData('text/html')).toContain('content="TinyLittleOffice"');
  expect(out.getData('text/html')).toContain('<table');
  await tapNumber(el, 1);
  const cut = await clip(el, 'cut', list(el));
  expect(cut.getData('text/plain')).toContain('\nCoimbra | 40.2033 | -8.4103 |\n');
  expect(last()).toBe(TABLE(L + P));
  await tapNumber(el, 1);
  await clip(el, 'paste', list(el), { 'text/plain': out.getData('text/plain'), 'text/html': out.getData('text/html') });
  expect(last()).toBe(TABLE(L + L));
  // Places pasted into a stop's text become stops after it, with the caret at the end of the last name.
  await caretIn(el, 0, 'name');
  await clip(el, 'paste', box(el, 0).tx, { 'text/plain': cut.getData('text/plain'), 'text/html': cut.getData('text/html') });
  expect(last()).toBe(TABLE(L + C + L));
  expect(document.activeElement).toBe(box(el, 1).tx);
  // The same for lines with coordinates from another program.
  await clip(el, 'paste', box(el, 1).tx, { 'text/plain': 'Porto (41.1579, -8.6291) Port cellars\n' });
  expect(last()).toBe(TABLE(L + C + P + L));
  // Other text is pasted into the stop's text.
  await caretIn(el, 3, 'note');
  await clip(el, 'paste', box(el, 3, 'note').tx, { 'text/plain': ' too' });
  expect(last()).toContain('\nLisbon | 38.7223 | -9.1393 | Pastel de nata first too\n');
});

test('a stop dragged by its number moves after another', async () => {
  const { el, last } = await editor();
  const g = num(el, 0);
  const h = g.getBoundingClientRect();
  const c = stops(el)[2].getBoundingClientRect();
  const at = (type: string, x: number, y: number) =>
    g.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, isPrimary: true, button: 0, pointerType: 'mouse', clientX: x, clientY: y }));
  at('pointerdown', h.left + 4, h.top + 4);
  at('pointermove', c.left + 100, c.top + c.height / 2);
  await el.updateComplete;
  expect(el.rows.drag).toMatchObject({ id: 0, over: 2, how: 'after' });
  expect(stops(el)[0].classList.contains('dragging')).toBe(true);
  expect(document.querySelector<HTMLElement>('.to-rows-target')!.hidden).toBe(false);
  at('pointerup', c.left + 100, c.top + c.height / 2);
  await settle(el);
  expect(last()).toBe(TABLE(C + P + L));
  expect(document.activeElement).toBe(box(el, 2).tx);
  expect(getComputedStyle(num(el, 0)).touchAction).toBe('none');
  expect(getComputedStyle(list(el)).touchAction).toBe('manipulation');
  expect(getComputedStyle(stops(el)[0]).touchAction).not.toBe('none');
});

test('the bar sets the units, dots and the map, and Insert adds a stop', async () => {
  const { el, last } = await editor();
  const tools = [...el.querySelectorAll<HTMLElement>('to-bar > *')].filter((x) => x.offsetWidth > 0);
  expect(tools.slice(-2).map((b) => b.getAttribute('aria-label'))).toEqual(['Undo', 'Redo']);
  await pick(el, 'trip.units', 'Miles');
  expect(last()!.startsWith('---\nunits: miles\n---\n')).toBe(true);
  expect(stops(el)[1].querySelector('.trip-leg')!.textContent).toBe('109 mi');
  await pick(el, 'trip.units', 'Hours of driving');
  expect(last()!.startsWith('Place |')).toBe(true);
  expect(stops(el)[1].querySelector('.trip-leg')!.textContent).toBe('about 2 hr 52 min by car');
  await tapBar(el, 'trip.linked');
  await settle(el);
  expect(last()!.startsWith('---\nroute: dots\n---\n')).toBe(true);
  expect(el.querySelector('.trip-leg')).toBeNull();
  await mapReady(el);
  await caretIn(el, 0, 'note');
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert > button')!, 'Add a stop at the map’s center');
  expect(names(el)).toEqual(['Lisbon', '', 'Coimbra', 'Porto']);
  expect(document.activeElement).toBe(box(el, 1).tx);
  bar(el, 'Map').click();
  await settle(el);
  expect(el.querySelector('.trip-map')).toBeNull();
  expect(bar(el, 'Map').getAttribute('aria-pressed')).toBe('false');
  expect(inBar(el, 'trip.fit')!.disabled).toBe(true);
  // The Map switch is kept as a setting, so other trips, and trips on a slide, also have no map (view.ts).
  expect(mapOn()).toBe(false);
  const next = document.createElement('to-trip-editor') as ToTripEditor;
  next.mapStyle = '';
  next.value = ROUTE;
  document.body.append(next);
  await next.updateComplete;
  expect(next.querySelector('.trip-map')).toBeNull();
  expect(bar(next, 'Map').getAttribute('aria-pressed')).toBe('false');
  next.remove();
  bar(el, 'Map').click();
  await settle(el);
  expect(mapOn()).toBe(true);
  await mapReady(el);
  await until(() => pins(el).length === 4);
});

test('a place is searched for only on request, and a result becomes a stop', async () => {
  const asked: string[] = [];
  window.fetch = (async (url: string) => {
    asked.push(String(url));
    return new Response(JSON.stringify([{ name: 'Óbidos', display_name: 'Óbidos, Leiria, Portugal', lat: '39.3606', lon: '-9.1571' }]), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  const { el, last } = await editor();
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert > button')!, 'A place by name');
  const dialog = el.querySelector<HTMLDialogElement>('to-dialog.trip-find dialog')!;
  expect(dialog.open).toBe(true);
  const q = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
  expect(document.activeElement).toBe(q);
  q.value = 'Obidos';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
  expect(asked).toEqual([]);
  dialog.querySelector<HTMLFormElement>('form')!.requestSubmit();
  await until(() => !!dialog.querySelector('.trip-found button'));
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain('nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=Obidos');
  dialog.querySelector<HTMLButtonElement>('.trip-found button')!.click();
  await settle(el);
  expect(dialog.open).toBe(false);
  expect(names(el)).toEqual(['Lisbon', 'Coimbra', 'Porto', 'Óbidos']);
  expect(last()).toContain('\nÓbidos | 39.3606 | -9.1571 |\n');
});

test('after a place is added by name, the map fits all the stops', async () => {
  window.fetch = (async () => new Response(JSON.stringify([{ name: 'Tokyo', display_name: 'Tokyo, Japan', lat: '35.6769', lon: '139.7639' }]))) as typeof fetch;
  const { el } = await editor();
  await mapReady(el);
  await until(() => pins(el).length === 3);
  el.findPlace();
  const dialog = el.querySelector<HTMLDialogElement>('to-dialog.trip-find dialog')!;
  await until(() => dialog.open);
  const q = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
  q.value = 'Tokyo';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
  dialog.querySelector<HTMLFormElement>('form')!.requestSubmit();
  await until(() => !!dialog.querySelector('.trip-found button'));
  dialog.querySelector<HTMLButtonElement>('.trip-found button')!.click();
  const map = el.querySelector('.trip-map')!.getBoundingClientRect();
  // The point of a pin is the middle of its bottom edge.
  const inside = (p: HTMLElement) => {
    const b = p.getBoundingClientRect();
    return b.left + b.width / 2 >= map.left && b.left + b.width / 2 <= map.right && b.bottom >= map.top && b.bottom <= map.bottom;
  };
  await until(() => pins(el).length === 4 && pins(el).every(inside), 5000);
});

test('a search that fails says so, and does not say the place was not found', async () => {
  window.fetch = (async () => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
  const { el } = await editor();
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert > button')!, 'A place by name');
  const dialog = el.querySelector<HTMLDialogElement>('to-dialog.trip-find dialog')!;
  const said = () => dialog.querySelector('[role=status]')?.textContent;
  const search = async () => {
    const q = dialog.querySelector<HTMLInputElement>('input[type=search]')!;
    q.value = 'Obidos';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(el);
    dialog.querySelector<HTMLFormElement>('form')!.requestSubmit();
  };
  await search();
  await until(() => said() === 'The search didn’t work. Try again.');
  window.fetch = (async () => new Response('[]', { headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  await search();
  await until(() => said() === 'Nothing found.');
});

test('Present hides the buttons for a selected stop', async () => {
  const { el } = await editor();
  await mapReady(el);
  el.querySelector<HTMLButtonElement>('.trip-n')!.click();
  await settle(el);
  const row = () => [...el.querySelectorAll<HTMLElement>('button[aria-label="Move up"]')].some((b) => b.checkVisibility());
  await until(row);
  bar(el, 'Present').click();
  await until(() => !!el.querySelector('.trip-present'));
  await settle(el);
  expect(row()).toBe(false);
  el.querySelector<HTMLButtonElement>('.trip-present button[aria-label="Stop presenting"]')!.click();
  await settle(el);
  expect(el.querySelector('.trip-present')).toBeNull();
});

test('text with coordinates becomes the table on opening, and one undo restores it', async () => {
  const { el, last } = await editor('38.7223, -9.1393, Lisbon | Pastel de nata first\n\n- Porto (41.1579, -8.6291)\n');
  expect(last()).toBe('Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nLisbon | 38.7223 | -9.1393 | Pastel de nata first\nPorto | 41.1579 | -8.6291 |\n');
  expect(names(el)).toEqual(['Lisbon', 'Porto']);
  await undo(el);
  expect(last()).toBe('38.7223, -9.1393, Lisbon | Pastel de nata first\n\n- Porto (41.1579, -8.6291)\n');
});

test('an empty trip has a hint, and the first stop creates the table', async () => {
  const { el, last } = await editor('');
  expect(el.querySelector('.trip-empty')!.textContent).toContain('Tap the map');
  // The controls that the hint names are on the screen.
  el.querySelector<HTMLButtonElement>('.trip-empty button')!.click();
  await until(() => !!el.querySelector('to-dialog.trip-find dialog[open]'));
  el.querySelector<HTMLDialogElement>('to-dialog.trip-find dialog')!.close();
  await mapReady(el);
  const map = el.querySelector<HTMLElement>('.trip-map')!;
  const b = map.getBoundingClientRect();
  tapMap(el, b.width / 2, b.height / 2);
  await until(() => stops(el).length === 1);
  await settle(el);
  expect(last()!.startsWith('Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\n| | ')).toBe(true);
});

test('at phone width rows are finger-sized and the page does not scroll', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor();
    await mapReady(el);
    for (const r of stops(el)) expect(r.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    for (const b of el.querySelectorAll<HTMLElement>('.trip-n')) {
      const r = b.getBoundingClientRect();
      expect(r.width).toBeGreaterThanOrEqual(44);
      expect(r.height).toBeGreaterThanOrEqual(44);
    }
    for (const x of el.querySelectorAll<HTMLElement>('.trip-fields .tx')) expect(parseFloat(getComputedStyle(x).fontSize)).toBeGreaterThanOrEqual(16);
    const barEl = el.querySelector<HTMLElement>('to-bar')!;
    const tops = new Set([...barEl.children].filter((x) => (x as HTMLElement).offsetWidth > 0).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(tops.size).toBe(1);
    expect(Math.round(barEl.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    // The map is above the list at full width.
    const map = el.querySelector<HTMLElement>('.trip-map')!.getBoundingClientRect();
    expect(map.bottom).toBeLessThanOrEqual(stops(el)[0].getBoundingClientRect().top);
    expect(map.width).toBeGreaterThan(300);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await caretIn(el, 0, 'note');
    await type(el, 0, 'note', ' now');
    expect(document.scrollingElement!.scrollTop).toBe(0);
    expect(Math.round(barEl.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(1100, 800);
  }
});

/** Stubs the browser's geolocation. Each request is recorded and gets `answer`: a position, an error, or no reply. */
function fakeGeo(answer: { lat: number; lon: number } | 'refuse' | 'never') {
  const asks: PositionOptions[] = [];
  const geo = {
    getCurrentPosition(ok: PositionCallback, fail?: PositionErrorCallback | null, o?: PositionOptions) {
      asks.push(o ?? {});
      setTimeout(() => {
        if (answer === 'never') return;
        if (answer === 'refuse') return fail?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
        ok({ coords: { latitude: answer.lat, longitude: answer.lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition);
      }, 10);
    },
    watchPosition: () => {
      throw new Error('never watched');
    },
    clearWatch: () => undefined,
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  return { asks, restore: () => delete (navigator as { geolocation?: unknown }).geolocation };
}
type MapLike = { getCenter(): { lat: number; lng: number }; getZoom(): number };
const mapOf = (el: ToTripEditor) => (el as unknown as { map: MapLike | null }).map!;

test('location is asked for only by Where I am, and nothing is written', async () => {
  const geo = fakeGeo({ lat: 51.5072, lon: -0.1276 });
  try {
    const { el, changes } = await editor('');
    await mapReady(el);
    await tick(50);
    expect(geo.asks).toHaveLength(0);
    expect(el.querySelector('.trip-privacy')!.textContent).toContain('Your location is used only to center the map and is never stored.');
    await tapBar(el, 'trip.locate');
    await until(() => Math.abs(mapOf(el).getCenter().lat - 51.5072) < 0.01, 3000);
    expect(mapOf(el).getCenter().lng).toBeCloseTo(-0.1276, 2);
    expect(mapOf(el).getZoom()).toBe(11);
    expect(geo.asks).toHaveLength(1);
    expect(geo.asks[0].timeout).toBe(5000);
    expect(changes).toEqual([]);
    // With the map off there is nothing to center, so the button is disabled.
    bar(el, 'Map').click();
    await settle(el);
    expect(inBar(el, 'trip.locate')!.disabled).toBe(true);
    // Turned on again. The switch is kept, so the next trip has its map.
    bar(el, 'Map').click();
  } finally {
    geo.restore();
  }
  const withStops = fakeGeo({ lat: 51.5072, lon: -0.1276 });
  try {
    const { el } = await editor();
    await mapReady(el);
    await tick(80);
    expect(withStops.asks).toHaveLength(0);
    // The map fits Lisbon, Coimbra and Porto.
    expect(mapOf(el).getCenter().lat).toBeGreaterThan(38);
    expect(mapOf(el).getCenter().lat).toBeLessThan(42);
    expect(el.querySelector('.trip-privacy')!.textContent).not.toContain('location');
  } finally {
    withStops.restore();
  }
});

test('the editor opens with the focus in the first name, else on the map', async () => {
  const { el } = await editor();
  await settle(el);
  await el.focusFirst();
  const name = el.querySelector<ToText>('.trip-stop[data-i="0"] to-text.trip-name')!;
  expect(name.hasFocus()).toBe(true);
  expect(name.sel?.focus.offset).toBe('Lisbon'.length);
  const { el: blank } = await editor('');
  await settle(blank);
  await blank.focusFirst();
  expect(document.activeElement).toBe(blank.querySelector('.trip-map .maplibregl-canvas'));
  expect(document.scrollingElement!.scrollTop).toBe(0);
  // With the map off, an empty trip focuses Insert.
  bar(blank, 'Map').click();
  await settle(blank);
  await blank.focusFirst();
  expect(document.activeElement).toBe(blank.querySelector('to-insert button'));
});

// A tap on a stop's row outside its text selects it, as a tap on its number does. A tap in the text places the caret
// and selects nothing.
test("a tap on a stop's row selects it, and a tap in its text does not", async () => {
  const { el } = await editor();
  expect(ranged(el)).toEqual([]);
  const row = stops(el)[1];
  row.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(ranged(el)).toEqual([1]);
  expect(el.querySelector('.to-context button[aria-label="Delete"]')).not.toBeNull();
  // Shift and a tap on another row extends the selection.
  stops(el)[2].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  await el.updateComplete;
  expect(ranged(el)).toEqual([1, 2]);
  // A tap in the text places the caret and clears the selection.
  box(el, 0).focus();
  await el.updateComplete;
  box(el, 0).tx.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await el.updateComplete;
  expect(ranged(el)).toEqual([]);
});
