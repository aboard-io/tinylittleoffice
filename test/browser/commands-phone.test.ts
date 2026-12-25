// Commands on a phone. Selecting text puts Cut, Copy, Paste and the marks in the bottom bar, where a desktop has a
// floating bubble. The bar shows while the document has the focus, except in apps whose bar always shows. The drawer
// lists the app's commands that need no selection. Mod+K opens the search over all commands.
import { afterEach, expect, test, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { mount, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { copyData, GENERATOR } from '../../src/kit/text/clipboard.ts';
import { parse } from '../../src/doc/index.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import type { ToLinkPop } from '../../src/kit/ui/link-pop.ts';

const coarse = async (on: boolean) => cdp().send('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
afterEach(async () => {
  await coarse(false);
  vi.restoreAllMocks();
});
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const settled = async () => {
  await frame();
  await until(() => !document.querySelector('to-chrome[gliding]') && document.getAnimations().every((a) => a.playState !== 'running'));
};
const DOC = '# Plans\n\nThe words of the plan, to be chosen.\n\nMore words after them.\n';

async function write(): Promise<{ shell: ToShell; text: ToText }> {
  const shell = await mount(`#/v1/write/${encodeDoc(DOC)}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx') && !!shell.querySelector('.to-editor to-bar button'));
  const text = shell.querySelector<ToText>('to-write-editor to-text')!;
  await text.updateComplete;
  await settled();
  return { shell, text };
}
const bar = () => document.querySelector<HTMLElement>('.to-editor to-bar')!;
const shown = (el: HTMLElement) => getComputedStyle(el).opacity === '1' && getComputedStyle(el).transform === 'none';
const bubble = (text: ToText) => text.querySelector<HTMLElement>(':scope > to-context.tx-bubble > .to-context')!;
/** Selects the first word of the second paragraph, as a drag by a finger leaves it. */
async function choose(text: ToText) {
  text.tx.focus();
  text.sel = { anchor: { block: 1, offset: 4 }, focus: { block: 1, offset: 9 } };
  await text.updateComplete;
  await until(() => bubble(text).matches(':popover-open'));
  await frame();
}

test("on a phone the selection's commands are in the bottom bar and nothing floats", async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text } = await write();
  await userEvent.click(text.tx.querySelector('p')!);
  await settled();
  await choose(text);
  const row = bubble(text);
  expect(row.hasAttribute('data-docked')).toBe(true);
  const names = [...row.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
  expect(names.slice(0, 3)).toStrictEqual(['Cut', 'Copy', 'Paste']);
  expect(names).toContain('Bold');
  expect(names).toContain('Link');
  // The row is at the bottom of the column, below the selected text.
  await settled();
  const r = row.getBoundingClientRect();
  const chrome = document.querySelector('to-chrome')!.getBoundingClientRect();
  expect(r.bottom).toBeCloseTo(chrome.bottom, 0);
  expect(r.width).toBeCloseTo(chrome.width, 0);
  const words = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
  expect(r.top).toBeGreaterThanOrEqual(words.bottom);
  // The app's bar is hidden under it.
  expect(document.documentElement.hasAttribute('data-context-row')).toBe(true);
  expect(shown(bar())).toBe(false);
  // When the selection collapses the row closes and the bar returns.
  text.sel = { anchor: { block: 1, offset: 9 }, focus: { block: 1, offset: 9 } };
  await text.updateComplete;
  await until(() => !row.matches(':popover-open'));
  expect(document.documentElement.hasAttribute('data-context-row')).toBe(false);
  await settled();
  expect(shown(bar())).toBe(true);
});

test('on a phone Copy and Cut work, and a refused Paste gives a hint', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text } = await write();
  const wrote: Record<string, string>[] = [];
  vi.spyOn(navigator.clipboard, 'write').mockImplementation(async (items: ClipboardItems) => {
    for (const item of items) {
      const got: Record<string, string> = {};
      for (const type of item.types) got[type] = await (await item.getType(type)).text();
      wrote.push(got);
    }
  });
  vi.spyOn(navigator.clipboard, 'read').mockRejectedValue(new DOMException('refused', 'NotAllowedError'));
  vi.spyOn(navigator.clipboard, 'readText').mockRejectedValue(new DOMException('refused', 'NotAllowedError'));
  await userEvent.click(text.tx.querySelector('p')!);
  await choose(text);
  bubble(text).querySelector<HTMLButtonElement>('button[aria-label="Copy"]')!.click();
  await until(() => wrote.length === 1);
  // The same formats as copying with the keys (copyData in kit/text/clipboard.ts): TLO and our HTML.
  expect(wrote[0]['text/plain'].trim()).toBe('words');
  expect(wrote[0]['text/html']).toContain(GENERATOR);
  expect(wrote[0]['text/html']).toContain('words');
  // Cut copies the same and deletes the text.
  bubble(text).querySelector<HTMLButtonElement>('button[aria-label="Cut"]')!.click();
  await until(() => wrote.length === 2);
  await until(() => !text.tx.textContent!.includes('The words of'));
  // If the browser refuses clipboard access, a line under the row says to use the keyboard's Paste.
  await choose(text);
  bubble(text).querySelector<HTMLButtonElement>('button[aria-label="Paste"]')!.click();
  await until(() => !!bubble(text).querySelector('.to-context-hint'));
  expect(bubble(text).querySelector('.to-context-hint')!.textContent).toContain('keyboard');
});

test("Paste in the row uses the editor's paste where the browser allows it", async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text } = await write();
  // The formats that Copy writes in another document (copyData in kit/text/clipboard.ts): TLO, and our HTML with the
  // exact runs.
  const held = copyData(parse('Some **pasted** words\n').blocks, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 17 } });
  const read = vi
    .spyOn(navigator.clipboard, 'read')
    .mockResolvedValue([new ClipboardItem({ 'text/plain': new Blob([held.text], { type: 'text/plain' }), 'text/html': new Blob([held.html], { type: 'text/html' }) })]);
  await userEvent.click(text.tx.querySelector('p')!);
  await choose(text);
  bubble(text).querySelector<HTMLButtonElement>('button[aria-label="Paste"]')!.click();
  // The selection is replaced and the pasted mark is kept, so our HTML was read and not the plain text.
  await until(() => text.tx.textContent!.includes('The Some pasted words of the plan'));
  expect(read).toHaveBeenCalled();
  expect(text.tx.querySelector('b')!.textContent).toBe('pasted');
  expect(bubble(text).querySelector('.to-context-hint')).toBeNull();
});

test('with a mouse the bubble floats under the text, without Cut, Copy or Paste', async () => {
  await page.viewport(1200, 800);
  const { text } = await write();
  await choose(text);
  const b = bubble(text);
  expect(b.hasAttribute('data-docked')).toBe(false);
  const names = [...b.querySelectorAll('button')].map((x) => x.getAttribute('aria-label'));
  expect(names[0]).toBe('Bold');
  expect(names).not.toContain('Copy');
  const words = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
  expect(b.getBoundingClientRect().top).toBeGreaterThanOrEqual(words.bottom);
  expect(b.getBoundingClientRect().width).toBeLessThan(800);
  expect(shown(bar())).toBe(true);
});

test('on a phone the Word Processor shows its bar only while the text has the focus', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text, shell } = await write();
  // The paper touches the header's border, with no gray strip between them.
  expect(shell.querySelector('.write-page')!.getBoundingClientRect().top).toBeCloseTo(shell.querySelector('.to-header')!.getBoundingClientRect().bottom, 0);
  // Opened with the focus in the text, the page is in reading mode with no bar.
  expect(text.hasFocus()).toBe(true);
  expect(shown(bar())).toBe(false);
  await userEvent.click(text.tx.querySelector('p')!);
  await settled();
  expect(shown(bar())).toBe(true);
  // When the focus leaves the document the bar hides.
  text.tx.blur();
  (document.activeElement as HTMLElement | null)?.blur();
  await tick(50);
  await settled();
  expect(shown(bar())).toBe(false);
});

test('on a phone the Calculator and the Calendar always show their bar', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const sheet = await mount(`#/v1/sheet/${encodeDoc('Item | Cost\n--- | ---\nRent | 1200\n')}`);
  await until(() => !!sheet.querySelector('input[aria-label="B1"]'));
  await settled();
  expect(shown(bar())).toBe(false);
  await userEvent.click(sheet.querySelector<HTMLInputElement>('input[aria-label="B1"]')!);
  await settled();
  expect(shown(bar())).toBe(true);
  const calc = await mount('#/v1/calc');
  await until(() => !!calc.querySelector('.calc-display') && !!calc.querySelector('.to-editor to-bar button'));
  (document.activeElement as HTMLElement | null)?.blur();
  await settled();
  expect(shown(bar())).toBe(true);
  // The Calendar's bar changes the month, so it shows while reading too.
  const cal = await mount('#/v1/cal');
  await until(() => !!cal.querySelector('.cal-grid') && !!cal.querySelector('.to-editor to-bar button'));
  (document.activeElement as HTMLElement | null)?.blur();
  await settled();
  expect(shown(bar())).toBe(true);
});

test("on a phone the drawer has the app's commands that need no selection", async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const deck = await mount(`#/v1/deck/${encodeDoc('## One\n\n- a point\n')}`);
  await until(() => !!deck.querySelector('to-deck-editor to-bar button'));
  deck.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => !!deck.querySelector('dialog.to-drawer[open] .to-drawer-doc'));
  const rows = () =>
    [...deck.querySelectorAll<HTMLElement>('.to-drawer-doc .to-drawer-cmd')].map((r) => (r.matches('to-menu') ? r.querySelector('button')!.textContent!.trim() : r.textContent!.trim()));
  expect(deck.querySelector('.to-drawer-app')!.textContent).toBe('Presentation Builder');
  expect(rows().some((r) => r.startsWith('Present'))).toBe(true);
  expect(rows().some((r) => r.startsWith('Look:'))).toBe(true);
  // Present in the drawer closes the drawer and starts the show.
  [...deck.querySelectorAll<HTMLButtonElement>('.to-drawer-doc button.to-drawer-cmd')].find((b) => b.textContent!.trim().startsWith('Present'))!.click();
  await until(() => !!deck.querySelector('.deck-show'));
  expect(deck.querySelector<HTMLDialogElement>('dialog.to-drawer')!.open).toBe(false);
  const doc = await mount(`#/v1/write/${encodeDoc(DOC)}`);
  await until(() => !!doc.querySelector('to-write-editor to-bar button'));
  doc.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => !!doc.querySelector('dialog.to-drawer[open] .to-drawer-doc'));
  const names = [...doc.querySelectorAll<HTMLElement>('.to-drawer-doc to-menu.to-drawer-cmd > button')].map((b) => b.textContent!.trim());
  expect(names.some((n) => n.startsWith('Look:'))).toBe(true);
  expect(names.some((n) => n.startsWith('Paper:'))).toBe(true);
});

const drawer = () => document.querySelector<HTMLDialogElement>('dialog.to-drawer')!;
test('Mod+K outside text searches all enabled commands, and Enter runs the first', async () => {
  await page.viewport(1200, 800);
  const { shell, text } = await write();
  // Mod+K with the focus in the bar.
  const heading = shell.querySelector<HTMLButtonElement>('to-bar button[aria-label="Heading"]')!;
  heading.focus();
  heading.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
  await until(() => drawer().open);
  const find = drawer().querySelector<HTMLInputElement>('.to-find')!;
  await until(() => document.activeElement === find);
  const items = () => [...drawer().querySelectorAll('.to-found-cmd')].map((i) => i.querySelector('.to-found-words')!.textContent!.trim());
  for (const w of ['und', 'sha', 'para']) {
    find.value = w;
    find.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => items().length > 0);
  }
  find.value = 's';
  find.dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => items().includes('Share…'));
  expect(items()).not.toContain('Find app, doc, template, or command');
  // Each result shows its keys.
  const share = [...drawer().querySelectorAll('.to-found-cmd')].find((i) => i.textContent!.includes('Share…'))!;
  expect(share.querySelector('kbd')!.textContent).toMatch(/S$/);
  // Typing keeps the commands that have a word with that start, and Enter runs the first.
  find.value = '';
  find.dispatchEvent(new Event('input', { bubbles: true }));
  await userEvent.type(find, 'subh');
  await until(() => items().length === 1);
  expect(items()).toStrictEqual(['Subheading']);
  await userEvent.keyboard('{Enter}');
  await until(() => !drawer().open);
  await until(() => !!text.tx.querySelector('h2'));
  // In text Mod+K opens the link box.
  text.tx.focus();
  text.sel = { anchor: { block: 1, offset: 4 }, focus: { block: 1, offset: 9 } };
  await text.updateComplete;
  text.tx.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true }));
  await tick(50);
  expect(drawer().open).toBe(false);
  expect(text.querySelector<ToLinkPop>('to-link-pop')!.shown).toBe(true);
  for (const d of document.querySelectorAll<HTMLElement>('[popover]:popover-open')) d.hidePopover();
  // The menu button pressed from the text: the text's commands are found, and act on the selection.
  text.tx.focus();
  text.sel = { anchor: { block: 1, offset: 4 }, focus: { block: 1, offset: 9 } };
  await text.updateComplete;
  await userEvent.click(shell.querySelector<HTMLButtonElement>('.to-burger')!);
  await until(() => drawer().open);
  await userEvent.type(drawer().querySelector<HTMLInputElement>('.to-find')!, 'bold');
  await until(() => items()[0] === 'Bold');
  await userEvent.keyboard('{Enter}');
  await until(() => !drawer().open);
  await until(() => !!text.tx.querySelector('b'));
  expect(text.tx.querySelector('b')!.textContent).toBe('words');
  // A search with no results says so, and Escape closes the drawer.
  await userEvent.click(shell.querySelector<HTMLButtonElement>('.to-burger')!);
  await until(() => drawer().open);
  await userEvent.type(drawer().querySelector<HTMLInputElement>('.to-find')!, 'zzq');
  await until(() => drawer().querySelector('.to-drawer-apps .to-hint')?.textContent === 'No results');
  // The first Escape clears the search box, as the browser does, and the second closes the drawer.
  await userEvent.keyboard('{Escape}');
  await until(() => drawer().querySelector<HTMLInputElement>('.to-find')!.value === '');
  await userEvent.keyboard('{Escape}');
  await until(() => !drawer().open);
});

test("Mod+K over an open menu, then Escape, returns the focus to the menu's button", async () => {
  await page.viewport(1440, 900);
  const shell = await mount(`#/v1/sheet/${encodeDoc('Item | Cost:money\n--- | ---\nRent | 1200\n')}`);
  await until(() => !!shell.querySelector('.to-editor to-bar to-menu:not([keep]) > button'));
  const menu = shell.querySelector<HTMLElement>('.to-editor to-bar to-menu:not([keep])')!;
  const button = menu.querySelector<HTMLElement>(':scope > button')!;
  await userEvent.click(button);
  await until(() => menu.querySelector('[popover]')!.matches(':popover-open'));
  await userEvent.keyboard('{Control>}k{/Control}');
  await until(() => drawer().open);
  await userEvent.keyboard('{Escape}');
  await until(() => !drawer().open);
  await tick(20);
  expect(document.activeElement).toBe(button);
  await page.viewport(414, 896);
});
