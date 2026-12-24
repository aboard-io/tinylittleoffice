// Checks each app's bar as drawn, at 1280, 1024 and 390 wide (docs/editing.md §7):
// - at most eight controls, six on a phone, all in view, with Undo and Redo last;
// - every command with `more` is under More ▾;
// - More ▾ works by the keys and gives the focus back.
import { afterEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, settled, tapBar, until } from './helpers.ts';
import { apps } from '../../src/kit/core/apps.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { inMore, live, registered, type Command } from '../../src/kit/core/commands.ts';
import { cmdClass } from '../../src/kit/ui/bar.ts';
import type { DocElement } from '../../src/kit/core/element.ts';
import type { ToText } from '../../src/kit/text/text.ts';

/** The most controls in a bar, including Insert ▾, More ▾, Undo and Redo. */
const REST = 8;
const REST_PHONE = 6;
const WIDTHS = [
  [1280, 800],
  [1024, 768],
  [390, 844],
] as const;

afterEach(() => page.viewport(414, 896));

type Editor = DocElement<unknown>;
async function opened(id: string, doc = ''): Promise<{ editor: Editor; bar: HTMLElement }> {
  const shell = await mount(`#/b2/${id}${doc && `/${encodeDoc(doc)}`}`);
  // The Animator's bar in Draw mode belongs to the drawing editor inside it.
  await until(() => !!shell.querySelector('.to-editor to-bar .cmd-kit-redo'), `${id} never drew its bar`);
  const bar = shell.querySelector<HTMLElement>('.to-editor to-bar')!;
  await settled();
  let editor: HTMLElement = bar;
  while (!editor.localName.endsWith('-editor')) editor = editor.parentElement!;
  return { editor: editor as Editor, bar };
}
const stops = (bar: HTMLElement) => [...bar.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[popover]') && b.getClientRects().length);
const name = (b: Element) => b.getAttribute('aria-label') ?? b.textContent!.trim();
const more = (bar: HTMLElement) => bar.querySelector<HTMLButtonElement>('.to-more > button')!;
const items = (bar: HTMLElement) => [...bar.querySelectorAll<HTMLElement>('.to-more .to-menu-item')];
const isOpen = (bar: HTMLElement) => !!bar.querySelector('.to-more > [popover]:popover-open');
/** The commands under More ▾ at this width that are in force in a context. */
const under = (scope: string, c: unknown): Command[] => registered().filter((cmd) => cmd.scope === scope && cmd.where.includes('bar') && inMore(cmd) && (!cmd.when || cmd.when(c)));

for (const { id } of apps())
  for (const [w, h] of WIDTHS)
    test(`${id} at ${w}: at most ${w < 760 ? REST_PHONE : REST} controls rest in the bar, all in view, Undo and Redo last; the rest is under More`, async () => {
      await page.viewport(w, h);
      const { editor, bar } = await opened(id);
      const rest = stops(bar);
      expect(rest.length, rest.map(name).join(', ')).toBeLessThanOrEqual(w < 760 ? REST_PHONE : REST);
      expect(rest.slice(-2).map(name)).toEqual(['Undo', 'Redo']);
      expect(bar.scrollWidth, 'nothing to scroll to').toBeLessThanOrEqual(bar.clientWidth);
      for (const [i, b] of rest.entries()) {
        const r = b.getBoundingClientRect();
        expect(r.left, name(b)).toBeGreaterThanOrEqual(i ? rest[i - 1].getBoundingClientRect().right - 0.5 : 0);
        expect(r.right, name(b)).toBeLessThanOrEqual(innerWidth);
      }
      const scope = editor.localName.replace(/^to-|-editor$/g, '');
      const text = editor.querySelector<ToText>('to-text');
      const want = [...under(scope, editor), ...(bar.querySelector('.cmd-text-bold') && text ? under('text', text) : [])];
      expect(want.filter((cmd) => !items(bar).some((b) => b.classList.contains(cmdClass(cmd.id)))).map((cmd) => cmd.id)).toEqual([]);
      expect(!!more(bar), 'More is there where there is something under it').toBe(want.length > 0);
    });

test('a command with `more` is one of the bar’s: the field says nothing elsewhere', () => {
  expect(
    registered()
      .filter((cmd) => cmd.more && !cmd.where.includes('bar'))
      .map((cmd) => cmd.id),
  ).toEqual([]);
});

test('More ▾ by the keys: the bar’s arrows reach it, Enter opens it, Right goes into Align and Left comes back, a choice is made and the focus is back in the words or on More; Escape gives it back too', async () => {
  await page.viewport(1280, 800);
  const { bar, editor } = await opened('write', 'Some words\n');
  // Align acts on the block with the caret.
  const text = editor.querySelector<ToText>('to-text')!;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 2 }, focus: { block: 0, offset: 2 } };
  await text.updateComplete;
  stops(bar)[0].focus();
  for (let i = 0; i < 20 && document.activeElement !== more(bar); i++) await userEvent.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(more(bar));
  await userEvent.keyboard('{Enter}');
  await until(() => isOpen(bar) && document.activeElement === items(bar)[0]);
  // Each heading is a group with a name.
  expect([...bar.querySelectorAll('.to-more [role=group]')].length).toBeGreaterThan(1);
  // The menu is taller than the window here, so End must scroll it.
  await userEvent.keyboard('{End}');
  const last = items(bar).at(-1)!;
  expect(document.activeElement).toBe(last);
  expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(bar.querySelector('.to-more > [popover]')!.getBoundingClientRect().bottom + 1);
  await userEvent.keyboard('align');
  expect(name(document.activeElement!)).toBe('Align');
  expect(document.activeElement!.getAttribute('aria-haspopup')).toBe('menu');
  await userEvent.keyboard('{ArrowRight}');
  await until(() => name(document.activeElement!).startsWith('Align left'));
  expect(document.activeElement!.getAttribute('aria-checked')).toBe('true');
  await userEvent.keyboard('{ArrowLeft}');
  await until(() => name(document.activeElement!) === 'Align');
  await userEvent.keyboard('{ArrowRight}');
  await until(() => name(document.activeElement!).startsWith('Align left'));
  await userEvent.keyboard('{ArrowDown}{Enter}');
  await until(() => editor.value.includes('{.center}'));
  // Align returns the focus to the words. Paper and Escape return it to More.
  await until(() => !isOpen(bar) && text.hasFocus());
  more(bar).focus();
  await userEvent.keyboard('{Enter}');
  await until(() => isOpen(bar) && !!bar.querySelector('.to-more .cmd-write-paper'));
  await userEvent.keyboard('paper');
  await until(() => name(document.activeElement!).startsWith('Paper'));
  await userEvent.keyboard('{Enter}');
  await until(() => name(document.activeElement!).startsWith('Letter'));
  await userEvent.keyboard('a4{Enter}');
  await until(() => editor.value.includes('paper: a4'));
  await until(() => !isOpen(bar) && document.activeElement === more(bar));
  await userEvent.keyboard('{Enter}');
  await until(() => isOpen(bar));
  await userEvent.keyboard('{Escape}');
  await until(() => !isOpen(bar) && document.activeElement === more(bar));
});

test('a tool that rests under More is in the row while it is in hand, pressed, at a desktop and on a phone', async () => {
  for (const [w, h] of [WIDTHS[0], WIDTHS[2]]) {
    await page.viewport(w, h);
    const { bar, editor } = await opened('draw');
    expect(bar.querySelector(':scope > .cmd-draw-tool-d')).toBeNull();
    await tapBar(editor, 'draw.tool.d');
    await until(() => bar.querySelector(':scope > .cmd-draw-tool-d')?.getAttribute('aria-pressed') === 'true');
    if (w < 760) expect(stops(bar).length).toBeLessThanOrEqual(REST_PHONE);
    expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
    expect(
      live(
        registered().find((cmd) => cmd.id === 'draw.tool.d')!,
        editor,
      ),
    ).toBe(true);
  }
});

test('a window come to a phone’s width, or gone from it, draws the bar for it, the document kept', async () => {
  await page.viewport(1280, 800);
  const { bar, editor } = await opened('write', 'Some words\n');
  expect(bar.querySelector(':scope > .cmd-write-title')).not.toBeNull();
  await page.viewport(390, 844);
  await until(() => !bar.querySelector(':scope > .cmd-write-title') && items(bar).some((b) => b.classList.contains('cmd-write-title')));
  await page.viewport(1280, 800);
  await until(() => !!bar.querySelector(':scope > .cmd-write-title'));
  expect(editor.value).toBe('Some words\n');
});
