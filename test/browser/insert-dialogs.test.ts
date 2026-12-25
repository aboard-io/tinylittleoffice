// The dialog for Insert ▾ Tiny Little Office Doc (kit/ui/insert-dialogs.ts), which takes a link and shows a preview,
// and the dialog that edits another document in place (kit/ui/doc-dialog.ts).
import { afterEach, expect, test, vi } from 'vitest';
import '../../src/styles.css';
import { appOf } from '../../src/kit/core/apps.ts';
import { write } from '../../src/doc/index.ts';
import { encodeDoc, toBase64Url } from '../../src/kit/core/codec.ts';
import { editDoc, editTable, newTable, resizeTable } from '../../src/kit/ui/doc-dialog.ts';
import { askDocLink, shortParts } from '../../src/kit/ui/insert-dialogs.ts';
import { TINIER } from '../../src/kit/share/short.ts';
import { tick, until } from './helpers.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const field = () => document.querySelector<HTMLInputElement>('.to-ask-dialog .to-ask-url')!;
const ok = () => document.querySelector<HTMLButtonElement>('.to-ask-dialog .to-ask-ok')!;
async function typeUrl(v: string) {
  const f = field();
  f.value = v;
  f.dispatchEvent(new Event('input', { bubbles: true }));
  await tick();
}
/** The field and OK are in one row in the dialog's top part, and the field is the wider. */
function oneRow() {
  const f = field().getBoundingClientRect();
  const b = ok().getBoundingClientRect();
  expect(Math.abs(f.top + f.height / 2 - (b.top + b.height / 2))).toBeLessThan(2);
  expect(b.left).toBeGreaterThanOrEqual(f.right);
  expect(f.width).toBeGreaterThan(b.width * 3);
  expect(parseFloat(getComputedStyle(field()).fontSize)).toBeGreaterThanOrEqual(16);
}

test('a long link shows the first page, and OK returns its fence', async () => {
  const got = askDocLink();
  await until(() => !!document.querySelector('.to-ask-doc dialog[open]'));
  expect(document.querySelector('.to-ask-doc h2')!.textContent).toBe('Tiny Little Office Doc');
  oneRow();
  await typeUrl('https://example.com/not-a-document');
  expect(document.querySelector('.to-ask-broken')).not.toBeNull();
  expect(ok().disabled).toBe(true);
  const text = appOf('write')!.retitle('Words.\n', 'Plans');
  await typeUrl(`https://tinylittleoffice.com/#/v1/write/${encodeDoc(text)}`);
  await until(() => !!document.querySelector('.to-ask-page svg'));
  expect(document.querySelector('.to-ask-page figcaption b')!.textContent).toBe('Plans');
  expect(document.querySelector('.to-ask-page figcaption small')!.textContent).toBe('Word Processor');
  expect(ok().disabled).toBe(false);
  ok().click();
  expect(await got).toEqual({ k: 'fence', lang: 'write', body: text.replace(/\n$/, '') });
});

test('a short link is resolved only by the shortener', async () => {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = toBase64Url(raw);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const long = `https://tinylittleoffice.com/#/v1/sheet/${encodeDoc('A | B\n--- | ---\n1 | 2\n')}`;
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(long)));
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), new Response(JSON.stringify({ c: toBase64Url(c), iv: toBase64Url(iv) }), { status: 200 })));
  expect(shortParts(`https://elsewhere.example/abcdefg#${key}`)).toBeNull();
  // Keys are now written with "~" for 62, and older links have "-". Both must open.
  const tilde = 'K~_'.repeat(14) + 'K';
  expect(shortParts(`${TINIER}abcdefg#${tilde}`)).toEqual({ at: TINIER, id: 'abcdefg', key: tilde });
  expect(shortParts(`${TINIER}abcdefg#${tilde.replace(/~/g, '-')}.${'o~'.repeat(21)}o`)).toEqual({ at: TINIER, id: 'abcdefg', key: tilde.replace(/~/g, '-') });
  const got = askDocLink();
  await until(() => !!document.querySelector('.to-ask-doc dialog[open]'));
  await typeUrl(`${TINIER}abcdefg#${key}`);
  await until(() => !ok().disabled);
  expect(asked).toEqual([`${TINIER}api/abcdefg`]);
  ok().click();
  expect(await got).toEqual({ k: 'fence', lang: 'sheet', body: 'A | B\n--- | ---\n1 | 2' });
});

test('dialogs are placed at the top of the screen, not in the middle', async () => {
  void askDocLink();
  await until(() => !!document.querySelector('.to-ask-doc dialog[open]'));
  const d = document.querySelector('.to-ask-doc dialog')!.getBoundingClientRect();
  expect(d.top).toBeLessThan(innerHeight * 0.15);
  expect(innerHeight - d.bottom).toBeGreaterThan(d.top);
});

/* ---------- <to-doc-dialog> ---------- */

const DRAWING = 'rect 10 10 100 60\n';

test('<to-doc-dialog> edits a drawing, and Done returns the text', async () => {
  const got = editDoc({ app: 'draw', text: DRAWING });
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-draw-editor'));
  const d = document.querySelector('to-doc-dialog')!;
  expect(d.querySelector('h2')!.textContent).toBe('Drawing Tool');
  const ed = d.querySelector<HTMLElement & { value: string }>('to-draw-editor')!;
  expect(ed.value).toBe(DRAWING);
  // The dialog hears an edit through the event that all editors send.
  ed.dispatchEvent(new CustomEvent('docchange', { detail: 'rect 10 10 200 60\n', bubbles: true }));
  d.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  expect(await got).toBe('rect 10 10 200 60\n');
  expect(document.querySelector('to-doc-dialog')).toBeNull();
});

test('<to-doc-dialog>: Cancel returns nothing, and Escape closes only without changes', async () => {
  let got = editDoc({ app: 'draw', text: DRAWING });
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-draw-editor'));
  let d = document.querySelector('to-doc-dialog')!;
  d.querySelector('to-draw-editor')!.dispatchEvent(new CustomEvent('docchange', { detail: 'rect 0 0 5 5\n', bubbles: true }));
  d.dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await tick();
  expect(d.dialog.open).toBe(true);
  d.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  expect(await got).toBeNull();
  got = editDoc({ app: 'draw', text: DRAWING });
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-draw-editor'));
  d = document.querySelector('to-doc-dialog')!;
  d.querySelector('.to-doc-dialog-body')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(await got).toBeNull();
});

test('<to-doc-dialog>: Mod+Z undoes in the inner editor', async () => {
  void editDoc({ app: 'draw', text: DRAWING });
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-draw-editor'));
  const ed = document.querySelector('to-doc-dialog to-draw-editor')!;
  const heard: string[] = [];
  ed.addEventListener('docundo', () => heard.push('undo'));
  ed.addEventListener('docredo', () => heard.push('redo'));
  const inner = ed.querySelector<HTMLElement>('svg, button') ?? ed;
  inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
  inner.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  expect(heard).toEqual(['undo', 'redo']);
});

test('a new table is three by three, and Rows and Columns change its size', async () => {
  expect(newTable()).toEqual({
    k: 'table',
    cols: [
      { name: 'ColA', type: 'text' },
      { name: 'ColB', type: 'text' },
      { name: 'ColC', type: 'text' },
    ],
    rows: [
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ],
  });
  const got = editTable(newTable());
  await until(() => !!document.querySelector('to-doc-dialog dialog[open] to-sheet-editor'));
  const [rows, cols] = [...document.querySelectorAll<HTMLInputElement>('.to-doc-dialog-size input')];
  expect([rows.value, cols.value]).toEqual(['3', '3']);
  rows.value = '4';
  rows.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  cols.value = '4';
  cols.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  expect(document.querySelector<HTMLElement & { value: string }>('to-sheet-editor')!.value).toBe(write({ head: {}, blocks: [resizeTable(newTable(), 4, 4)] }));
  document.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  const t = await got;
  expect(t!.rows.length).toBe(4);
  expect(t!.cols.map((c) => c.name)).toEqual(['ColA', 'ColB', 'ColC', 'ColD']);
});

test('resizeTable keeps the cells that fit and drops the rest', () => {
  const t = {
    k: 'table' as const,
    cols: [
      { name: 'A', type: 'text' as const },
      { name: 'B', type: 'number' as const },
    ],
    rows: [
      ['x', '1'],
      ['y', '2'],
      ['z', '3'],
    ],
  };
  expect(resizeTable(t, 2, 1)).toEqual({ k: 'table', cols: [{ name: 'A', type: 'text' }], rows: [['x'], ['y']] });
  expect(resizeTable(t, 4, 3).rows).toEqual([
    ['x', '1', ''],
    ['y', '2', ''],
    ['z', '3', ''],
    ['', '', ''],
  ]);
});

test("<to-doc-dialog>: typing goes to the document at once, in a table's first cell", async () => {
  const got = editTable(newTable());
  await until(() => document.activeElement?.getAttribute('aria-label') === 'A1');
  // With nothing typed the cell has nothing to restore, so Escape closes the dialog.
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(await got).toBeNull();
});

test('a dialog whose page goes away while its editor loads is a Cancel, not an error', async () => {
  const into = document.body.appendChild(document.createElement('div'));
  const out = editDoc({ app: 'sheet', text: 'A | B\n--- | ---\n1 | 2\n', into });
  into.remove();
  expect(await out).toBeNull();
});
