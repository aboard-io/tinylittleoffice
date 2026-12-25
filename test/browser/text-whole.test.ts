// Select All in the Word Processor, and the scroll position while reading, with real keys through the shell. Select All
// selects the editor's whole model, cards included. The column (.to-main) scrolls to the caret only after an edit by
// the person, and not after a draw, a restore or an autosave.
import { afterEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { link, mount, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { caret } from '../../src/kit/text/textops.ts';
import { clipText } from '../../src/kit/text/clipboard.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToWriteEditor } from '../../src/apps/write/editor.ts';

afterEach(async () => {
  history.replaceState(null, '', location.pathname);
  await page.viewport(414, 896);
});

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const MIXED = '# A heading\n\nThe first paragraph.\n\n- one item\n- another item\n\nCol | Two\n--- | ---\n1 | 2\n\n---\n\nThe last words.\n\n```sheet\nA | B\n--- | ---\n1 | 2\n```\n';

async function write(tlo: string): Promise<{ shell: ToShell; el: ToWriteEditor }> {
  const shell = await mount(`#/v1/write/${encodeDoc(tlo)}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const el = shell.querySelector<ToWriteEditor>('to-write-editor')!;
  await el.updateComplete;
  await el.text.updateComplete;
  await frame();
  return { shell, el };
}
/** How far the column is scrolled. */
const scrolled = () => document.querySelector<HTMLElement>('.to-main')!.scrollTop;
const scrollUp = () => (document.querySelector<HTMLElement>('.to-main')!.scrollTop = 0);

test('Mod+A in the Word Processor selects the whole document, cards included', async () => {
  const { el } = await write(MIXED);
  const text = el.text;
  const n = text.blocks.length;
  text.tx.focus();
  text.sel = caret(2, 4);
  await text.updateComplete;
  await frame();
  await userEvent.keyboard('{Control>}a{/Control}');
  await frame();
  // In the model: from the start of the first words to the end of the last.
  const last = n - 2;
  expect(text.sel).toEqual({ anchor: { block: 0, offset: 0 }, focus: { block: last, offset: 'The last words.'.length } });
  // In the DOM: all blocks are in the range, also cards at both ends.
  const r = document.getSelection()!.getRangeAt(0);
  for (const b of text.tx.children) expect(r.intersectsNode(b)).toBe(true);
  // Escape collapses the selection to its focus.
  await userEvent.keyboard('{Escape}');
  await frame();
  expect(text.sel).toEqual(caret(last, 'The last words.'.length));
  // Select all again and press Backspace: one empty paragraph is left.
  await userEvent.keyboard('{Control>}a{/Control}');
  await frame();
  await userEvent.keyboard('{Backspace}');
  await until(() => text.blocks.length === 1);
  expect(text.blocks[0]).toEqual({ k: 'p', runs: [] });
  // Typing replaces the whole document.
  await userEvent.keyboard('Hello');
  await until(() => text.tx.textContent === 'Hello');
  await userEvent.keyboard('{Control>}a{/Control}');
  await frame();
  await userEvent.keyboard('X');
  await until(() => text.tx.textContent === 'X');
  expect(text.blocks).toEqual([{ k: 'p', runs: [{ t: 'X' }] }]);
});

test('Mod+A also covers a card at the start of the document', async () => {
  const { el } = await write('~ A -> B\n\nWords between.\n\nCol | Two\n--- | ---\n1 | 2\n');
  const text = el.text;
  text.tx.focus();
  text.sel = caret(1, 2);
  await text.updateComplete;
  await frame();
  await userEvent.keyboard('{Control>}a{/Control}');
  await frame();
  expect(text.sel).toEqual({ anchor: { block: 1, offset: 0 }, focus: { block: 1, offset: 'Words between.'.length } });
  await userEvent.keyboard('Z');
  await until(() => text.blocks.length === 1);
  expect(text.blocks).toEqual([{ k: 'p', runs: [{ t: 'Z' }] }]);
  await userEvent.keyboard('{Control>}a{/Control}{Delete}');
  await until(() => text.tx.textContent === '');
  expect(text.blocks).toEqual([{ k: 'p', runs: [] }]);
});

test('Mod+A and Mod+C copy the whole document, cards included', async () => {
  const { el } = await write(MIXED);
  const text = el.text;
  text.tx.focus();
  text.sel = caret(1, 3);
  await text.updateComplete;
  await frame();
  await userEvent.keyboard('{Control>}a{/Control}');
  await frame();
  const got: Record<string, string> = {};
  const ev = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
  text.tx.dispatchEvent(ev);
  // The plain text has a table's cells separated by tabs and a fence's body. The HTML holds the exact TLO.
  got.text = ev.clipboardData!.getData('text/plain');
  expect(got.text).toContain('A heading');
  expect(got.text).toContain('Col\tTwo');
  expect(got.text).toContain('\n\n---\n\n');
  expect(got.text).not.toContain('```');
  const tlo = clipText({ text: got.text, html: ev.clipboardData!.getData('text/html') });
  expect(tlo).toContain('Col | Two');
  expect(tlo).toContain('```sheet\nA | B');
});

const BIG = `${Array.from({ length: 300 }, (_, i) => `Paragraph ${i + 1}, long enough to take a line or two of the page when it is drawn.`).join('\n\n')}\n`;

test('drawing, restoring and saving do not scroll the document to the caret', async () => {
  await page.viewport(414, 700);
  const { shell, el } = await write(BIG);
  const text = el.text;
  text.tx.focus();
  const n = text.blocks.length;
  text.sel = caret(n - 1, 5);
  await text.updateComplete;
  await frame();
  await userEvent.keyboard('more');
  await until(() => (shell as unknown as { edited: string }).edited.includes('Paragmoreraph 300'));
  // After typing at the end the caret is on the screen.
  expect(scrolled()).toBeGreaterThan(1000);
  // The reader scrolls up with the wheel, and the editor's selection is then set again, as by a restore or a draw.
  document.dispatchEvent(new WheelEvent('wheel', { deltaY: -5000, bubbles: true }));
  scrollUp();
  text.sel = text.sel;
  await text.updateComplete;
  await frame();
  expect(scrolled()).toBe(0);
  // Reading the link does the work of a typing pause (writing the link, keeping the document, the title), and nothing
  // scrolls.
  link();
  await frame();
  expect(scrolled()).toBe(0);
  // The host sets a selection without an edit, as after undo or on leaving a note: nothing scrolls.
  text.sel = caret(n - 1, 3);
  el.requestUpdate();
  await el.updateComplete;
  await text.updateComplete;
  await frame();
  expect(scrolled()).toBe(0);
  // Typing a letter is an edit, so the caret scrolls into view.
  await userEvent.keyboard('Q');
  await until(() => scrolled() > 1000);
});

test('an arrow key scrolls to the caret only when it is off the screen', async () => {
  await page.viewport(414, 700);
  const { el } = await write(BIG);
  const text = el.text;
  text.tx.focus();
  text.sel = caret(3, 2);
  await text.updateComplete;
  await frame();
  scrollUp();
  await frame();
  await userEvent.keyboard('{ArrowRight}');
  await frame();
  await tick(300);
  expect(scrolled()).toBe(0);
  // Type at the end and scroll up: typing a letter scrolls back to the caret.
  const n = text.blocks.length;
  text.sel = caret(n - 1, 0);
  await text.updateComplete;
  await frame();
  scrollUp();
  await frame();
  await userEvent.keyboard('Q');
  await until(() => scrolled() > 1000);
});

test('in the Outliner and the Presentation Builder Mod+A selects the box, then all', async () => {
  for (const [app, tlo, sel] of [
    ['outline', '- one\n- two\n- three\n', 'to-outline-editor to-text'],
    ['deck', '# A slide\n\n- one point\n- another\n\n---\n\n# Two\n', 'to-deck-editor to-text[shape=lines]'],
  ] as const) {
    const shell = await mount(`#/v1/${app}/${encodeDoc(tlo)}`);
    await until(() => !!shell.querySelector(`${sel} .tx`));
    const box = shell.querySelector<HTMLElement & { sel: unknown; updateComplete: Promise<unknown>; tx: HTMLElement }>(sel)!;
    const host = box.closest(`to-${app}-editor`) as unknown as { rows: { range: unknown }; updateComplete: Promise<unknown> };
    await host.updateComplete;
    box.tx.focus();
    box.sel = caret(0, 1);
    await box.updateComplete;
    await frame();
    await userEvent.keyboard('{Control>}a{/Control}');
    await frame();
    // The first press selects the box's text only.
    expect(document.getSelection()!.toString()).toBe(app === 'outline' ? 'one' : 'one point\nanother');
    expect(host.rows.range).toBe(null);
    await userEvent.keyboard('{Control>}a{/Control}');
    await until(() => host.rows.range !== null);
  }
});

test('Backspace after an emoji deletes the whole emoji', async () => {
  for (const emoji of ['🚀', '👍🏽', '👩‍👩‍👧', '🇫🇷']) {
    const { el } = await write(`Go${emoji}\n`);
    el.text.tx.focus();
    el.text.sel = caret(0, 2 + emoji.length);
    await el.text.updateComplete;
    await frame();
    await userEvent.keyboard('{Backspace}');
    await until(() => el.value === 'Go\n', emoji);
  }
});
