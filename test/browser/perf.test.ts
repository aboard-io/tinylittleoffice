// The cost of a keystroke in a 1,500-word document. The link is written only after typing pauses, or at once when
// something is about to read it. The bar is drawn again only when it changes. The synchronous work of one keystroke has
// a time limit.
import { afterEach, expect, test, vi } from 'vitest';
import { link, mount, onInBar, settled, tick, until } from './helpers.ts';
import { decodeDoc, encodeDoc } from '../../src/kit/core/codec.ts';
import { parseHash } from '../../src/kit/core/route.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import type { ToWriteEditor } from '../../src/apps/write/editor.ts';

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, '', location.pathname);
});

const WORDS = ['tiny', 'little', 'office', 'keeps', 'every', 'document', 'in', 'the', 'link', 'and', 'nothing', 'else', 'ever', 'leaves', 'this', 'page'];
/**
 * 1,500 words: a title and thirty paragraphs of fifty words, with a bold word in each tenth paragraph and some lists.
 */
function bigDoc(): string {
  const out = ['# A long letter {.title}', ''];
  let n = 0;
  for (let p = 0; p < 30; p++) {
    const words = Array.from({ length: 50 }, (_, i) => `${WORDS[(n + i * 7) % WORDS.length]}${(n + i) % 13}`);
    n += 50;
    if (p % 3 === 1) words[4] = `**${words[4]}**`;
    out.push(p % 5 === 4 ? `- ${words.join(' ')}` : words.join(' '), '');
  }
  return out.join('\n');
}

/** Opens the long document in the shell, with the caret at the end. */
async function opened(): Promise<{ shell: ToShell; ed: ToWriteEditor; text: ToText }> {
  const shell = await mount(`#/v1/write/${encodeDoc(bigDoc())}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const ed = shell.querySelector<ToWriteEditor>('to-write-editor')!;
  const text = ed.text;
  await ed.updateComplete;
  await text.updateComplete;
  await shell.updateComplete;
  text.focus();
  const last = ed['doc'].blocks.length - 1;
  const len = (ed['doc'].blocks[last] as { runs: { t: string }[] }).runs.reduce((s, r) => s + r.t.length, 0);
  text.sel = { anchor: { block: last, offset: len }, focus: { block: last, offset: len } };
  await text.updateComplete;
  return { shell, ed, text };
}
const key = (text: ToText, ch: string) => text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
/** Types letters quickly, each drawn before the next. */
async function typeFast(ed: ToWriteEditor, text: ToText, words: string) {
  for (const ch of words) {
    key(text, ch);
    await ed.updateComplete;
    await text.updateComplete;
  }
}
const linkText = () => decodeDoc(parseHash(location.hash).payload);
/**
 * The document in the link. Reading it flushes the link, which the shell otherwise writes after fifteen seconds without
 * typing.
 */
const readText = () => decodeDoc(parseHash(link()).payload);
const TYPED = ' and forty more letters typed quickly ok';

test('forty letters typed quickly write the link at most twice', async () => {
  const { shell, ed, text } = await opened();
  const replace = vi.spyOn(history, 'replaceState');
  let changes = 0;
  shell.addEventListener('docchange', () => changes++);
  expect(TYPED.length).toBe(40);
  await typeFast(ed, text, TYPED);
  expect(changes).toBe(40);
  // The link has the document after a pause, or at once when read.
  await until(() => readText().includes(TYPED), 'the link never caught up with the typing');
  expect(replace.mock.calls.length).toBeGreaterThan(0);
  expect(replace.mock.calls.length).toBeLessThanOrEqual(2);
  expect(linkText().includes(TYPED)).toBe(true);
});

test('a window blur, leaving the page and Edit link write the link at once', async () => {
  const { shell, ed, text } = await opened();
  await typeFast(ed, text, ' blur');
  expect(linkText().includes(' blur')).toBe(false);
  window.dispatchEvent(new Event('blur'));
  expect(linkText().includes(' blur')).toBe(true);

  await typeFast(ed, text, ' hide');
  expect(linkText().includes(' hide')).toBe(false);
  window.dispatchEvent(new Event('pagehide'));
  expect(linkText().includes(' hide')).toBe(true);

  await typeFast(ed, text, ' copy');
  expect(linkText().includes(' copy')).toBe(false);
  // Edit link reads the link, so it is current when it is copied.
  expect(decodeDoc(parseHash(new URL(shell.link).hash).payload).includes(' copy')).toBe(true);
  expect(linkText().includes(' copy')).toBe(true);
});

test('a reload after typing shows the new text, and undo works after a pause', async () => {
  const { ed, text } = await opened();
  await typeFast(ed, text, ' kept');
  window.dispatchEvent(new Event('pagehide'));
  const hash = location.hash;
  // Open the page again from its address.
  const again = await mount(hash);
  await until(() => !!again.querySelector('to-write-editor to-text .tx'));
  const ed2 = again.querySelector<ToWriteEditor>('to-write-editor')!;
  await ed2.updateComplete;
  expect(ed2.value.includes(' kept')).toBe(true);

  const { ed: ed3, text: text3 } = await opened();
  await typeFast(ed3, text3, ' undone');
  await until(() => readText().includes(' undone'), 'the link never caught up with the typing');
  expect(linkText().includes(' undone')).toBe(true);
  // Wait until the page is at rest, with the chrome drawn too.
  await settled();
  ed3.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await ed3.updateComplete;
  expect(ed3.value.includes(' undone')).toBe(false);
  await until(() => !readText().includes(' undone'), 'the link never followed the undo');
  expect(linkText().includes(' undone')).toBe(false);
});

test('forty letters redraw the bar fewer than five times', async () => {
  const { ed, text } = await opened();
  // The first letter enables Undo, which changes the bar. Let that happen first.
  key(text, 'x');
  await ed.updateComplete;
  await tick(30);
  const draw = vi.spyOn(ed as unknown as { renderBar: () => unknown }, 'renderBar');
  await typeFast(ed, text, TYPED);
  await tick(30);
  expect(draw.mock.calls.length).toBeLessThan(5);
  // A mark at the caret changes the bar: its button is drawn pressed.
  text.exec('b');
  await ed.updateComplete;
  await tick(30);
  key(text, 'B');
  await ed.updateComplete;
  await tick(30);
  expect(onInBar(ed, 'text.bold')).toBe(true);
});

test('a keystroke in a 1,500-word document takes under 12 ms of synchronous work', async () => {
  const { ed, text } = await opened();
  // Warm up.
  await typeFast(ed, text, 'warm up ');
  const sync: number[] = [];
  const drawn: number[] = [];
  for (const ch of TYPED) {
    const t0 = performance.now();
    key(text, ch);
    const t1 = performance.now();
    await ed.updateComplete;
    await text.updateComplete;
    drawn.push(performance.now() - t0);
    sync.push(t1 - t0);
  }
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
  console.log(`keystroke, 1,500 words: ${median(sync).toFixed(2)} ms synchronous, ${median(drawn).toFixed(2)} ms drawn (medians of ${sync.length})`);
  expect(median(sync)).toBeLessThan(12);
  expect(median(drawn)).toBeLessThan(12);
});
