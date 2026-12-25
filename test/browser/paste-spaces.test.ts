// Spaces at the start and end of copied text are kept through copy, paste, the link and reading back. The format writes
// such a space as "\ ".
import { expect, test } from 'vitest';
import { parse, plainText, write, type Block } from '../../src/doc/index.ts';
import { decodeDoc, encodeDoc } from '../../src/kit/core/codec.ts';
import { parseHash } from '../../src/kit/core/route.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import { caret, type Sel } from '../../src/kit/text/textops.ts';
import { mount, tick, until } from './helpers.ts';

/** Opens a document in the Word Processor and waits for its text editor. */
async function open(tlo: string): Promise<{ shell: ToShell; text: ToText }> {
  const shell = await mount(`#/v1/write/${encodeDoc(tlo)}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const text = shell.querySelector<ToText>('to-write-editor to-text')!;
  await text.updateComplete;
  text.tx.focus();
  return { shell, text };
}

/** The blocks in the editor, and the blocks in the link after a flush. */
function held(shell: ToShell, text: ToText): { words: Block[]; link: Block[] } {
  shell.flushLink();
  const { payload } = parseHash(location.hash);
  return { words: text.blocks, link: parse(decodeDoc(payload!)).blocks };
}

/** Copies the selection `sel` and pastes it `n` times at `at`, as the keys would. */
async function copyPaste(text: ToText, sel: Sel, at: (t: ToText) => Sel, n: number): Promise<void> {
  text.sel = sel;
  await text.updateComplete;
  const dt = new DataTransfer();
  text.tx.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
  text.sel = at(text);
  await text.updateComplete;
  for (let k = 0; k < n; k++) {
    const p = new DataTransfer();
    for (const type of ['text/plain', 'text/html']) p.setData(type, dt.getData(type));
    text.tx.dispatchEvent(new ClipboardEvent('paste', { clipboardData: p, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
}

const words = (bs: Block[]) => bs.map((b) => ('runs' in b ? plainText(b.runs) : b.k));
const end = (block: number) => (t: ToText) => caret(block, plainText((t.blocks[block] as Extract<Block, { runs: unknown }>).runs).length);

test('a sentence ending in a space, pasted three times, keeps all its spaces', async () => {
  // Type the space.
  const { shell, text } = await open('Copy me.\n');
  text.sel = caret(0, 8);
  await text.updateComplete;
  text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ' ', bubbles: true, cancelable: true, composed: true }));
  await text.updateComplete;
  expect(words(held(shell, text).link)).toStrictEqual(['Copy me. ']);
  await copyPaste(text, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 9 } }, end(0), 3);
  const { words: w, link } = held(shell, text);
  expect(words(w)).toStrictEqual(['Copy me. Copy me. Copy me. Copy me. ']);
  expect(words(link)).toStrictEqual(words(w));
});

test('a sentence beginning with a space, pasted three times, keeps all its spaces', async () => {
  const { shell, text } = await open('Start\n\n\\ and more\n');
  await copyPaste(text, { anchor: { block: 1, offset: 0 }, focus: { block: 1, offset: 9 } }, end(0), 3);
  const { words: w, link } = held(shell, text);
  expect(words(w)).toStrictEqual(['Start and more and more and more', ' and more']);
  expect(words(link)).toStrictEqual(words(w));
});

test('a paragraph ending in a line break, and one of only spaces, survive the link', async () => {
  const { shell, text } = await open('Line one\n\\\n\n\\ \\ \n');
  expect(words(text.blocks)).toStrictEqual(['Line one\n', '  ']);
  await copyPaste(text, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 9 } }, end(1), 2);
  const { words: w, link } = held(shell, text);
  expect(words(link)).toStrictEqual(words(w));
  expect(w.length).toBeGreaterThan(1);
  expect(words(w).join('|')).toContain('Line one\n');
});

test("Enter beside a space or a break at a block's end leaves a canonical link", async () => {
  // Found by the walks (VITE_WALK_SEED=1891995401, text at a desktop): "Portland,  {.right}" lost its space in the
  // link. This is the letter template as it was then.
  const letter = 'Mara Quill\nHarbor Studio, 14 Quay Street\nPortland, ME 04101\nmara@harborstudio.example {.right}\n\n2 October 2026\n\nDear Ms Okafor,\n';
  const { shell, text } = await open(letter);
  const first = () => plainText((text.blocks[0] as Extract<Block, { runs: unknown }>).runs);
  // Press Enter after "Portland, ", at the end of "Mara Quill" (before its line break), and at the very start.
  for (const at of [() => first().indexOf('Portland, ') + 10, () => first().indexOf('\n'), () => 0]) {
    text.sel = caret(0, at());
    await text.updateComplete;
    for (const [inputType, data] of [
      ['insertText', 'tiny '],
      ['insertParagraph', null],
    ] as const) {
      text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }));
      await text.updateComplete;
      await tick(20);
    }
    const { words: w, link } = held(shell, text);
    expect(write({ head: {}, blocks: link })).toBe(write({ head: {}, blocks: parse(write({ head: {}, blocks: link })).blocks }));
    expect(words(link)).toStrictEqual(words(w));
  }
  expect(words(text.blocks).some((w) => /\s$/.test(w))).toBe(true);
});

test('an underlined word and its space, pasted before another, are one underline', async () => {
  // The pasted text is joined to its surroundings before a mark is taken off a space at its edge (settle). Alone, "a "
  // would be "++a++ ", but before "c" its space is inside the underline.
  const { shell, text } = await open('++a b++\n\n++c++\n');
  await copyPaste(text, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 2 } }, () => caret(1, 0), 1);
  const { words: w, link } = held(shell, text);
  expect(write({ head: {}, blocks: link })).toBe('++a b++\n\n++a c++\n');
  expect(w).toStrictEqual(link);
  // At the end of a block the space is not marked.
  await copyPaste(text, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 2 } }, end(1), 1);
  const after = held(shell, text);
  expect(write({ head: {}, blocks: after.link })).toBe('++a b++\n\n++a ca++\\ \n');
  expect(after.words).toStrictEqual(after.link);
});
