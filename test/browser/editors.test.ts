// An editor on a page other than the site (docs/library.md): src/editors.ts mounts it with the page's own host, without
// the shell. Covered here: the ops and text a page receives, another person's ops, placed documents, the page's own
// commands, read-only editors, toasts, settings and styles.
import { html, render } from 'lit';
import { expect, test } from 'vitest';
import {
  apps,
  cmdTool,
  command,
  editDoc,
  editorTag,
  find,
  host,
  inScope,
  keepSize,
  keepSizeAt,
  keepThemeAt,
  mount,
  register,
  setTheme,
  setup,
  theme,
  toast,
  type DocPick,
  type DocRemote,
  type Picked,
  type ToFind,
  UI,
} from '../../src/editors.ts';
import type { ToOutlineEditor } from '../../src/apps/outline/editor.ts';
import type { ToWriteEditor } from '../../src/apps/write/editor.ts';
import { apply, applyAll, invertAll, parse, plainText, rebase, transform, write, type Op } from '../../src/doc/index.ts';
import { tick, until } from './wait.ts';

/** The page's own host. Documents open at its own addresses, and only its links name a document. */
const links: string[] = [];
Object.assign(host, {
  link: (lang: string, body: string, opts?: { display?: boolean }) => (links.push(`${lang}:${body.trim()}`), `https://host.test/open/${lang}?n=${links.length}${opts?.display ? '&display' : ''}`),
  read: (words: string) => (words.startsWith('host:') ? { lang: words.slice(5, words.indexOf('/')), body: words.slice(words.indexOf('/') + 1) } : null),
});

const words = (el: Element) => el.querySelector<HTMLElement>('[contenteditable=true]')!;
const type = async (el: Element, s: string) => {
  words(el).focus();
  for (const ch of s) {
    words(el).dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true, composed: true }));
    await tick();
  }
};
const said = (text: string) => parse(text).blocks.map((b) => (b.k === 'p' ? plainText(b.runs) : b.k));

test('an editor works on a bare page with no shell, and sends the page its text', async () => {
  document.body.innerHTML = '<main class="to-main"></main>';
  const changes: string[] = [];
  const { editor } = await mount('write', '', document.querySelector('main')!, (t) => changes.push(t));
  expect(editor.tagName.toLowerCase()).toBe('to-write-editor');
  expect(document.querySelectorAll('to-shell, to-chrome')).toHaveLength(0);
  await type(editor, 'Hi');
  await until(() => changes.length > 0);
  expect(said(changes.at(-1)!)).toStrictEqual(['Hi']);
  expect(location.hash).toBe('');
});

test('Mod+Z inside the editor undoes', async () => {
  document.body.innerHTML = '<main class="to-main"></main>';
  const changes: string[] = [];
  const { editor } = await mount('write', '', document.querySelector('main')!, (t) => changes.push(t));
  await type(editor, 'ab');
  await until(() => said(changes.at(-1) ?? '').join('') === 'ab');
  // A burst of typing is one history entry (kit/core/element.ts), so one undo removes both letters.
  words(editor).dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
  await until(() => changes.at(-1)!.trim() === '', 'the undo never reached the editor');
});

/** What a page receives from an editor, in order: each change's ops, then its text. */
type Heard = { ops: Op[]; base: number } | string;
/**
 * Mounts a Write editor with `text` on a bare page, with the caret at `offset` of `block`, and records what the page
 * receives.
 */
async function shared(text: string, block: number, offset: number) {
  document.body.innerHTML = '<main class="to-main"></main>';
  const heard: Heard[] = [];
  const m = await mount('write', text, document.querySelector('main')!, (t) => heard.push(t), { onOps: (ops, base) => heard.push({ ops, base }) });
  const editor = m.editor as unknown as ToWriteEditor;
  words(editor).focus();
  editor.text.sel = { anchor: { block, offset }, focus: { block, offset } };
  await editor.text.updateComplete;
  return { ...m, editor, heard };
}
/**
 * Applies each change's ops to a copy of the document and checks that it gives the text that follows, and that `base`
 * counts the ops before. Returns the final document.
 */
function replay(start: string, heard: Heard[]): string {
  let doc = parse(start);
  let n = 0;
  heard.forEach((h, i) => {
    if (typeof h === 'string') return void expect(heard[i - 1], 'a change with no ops before it').not.toBeTypeOf('string');
    expect(h.base).toBe(n);
    doc = applyAll(doc, h.ops);
    n += h.ops.length;
    expect(heard[i + 1]).toBe(write(doc));
  });
  return write(doc);
}
const undoKey = (el: Element) => words(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));

test('each change is sent as ops that give the next text, undo included', async () => {
  const start = 'Hello.\n';
  const { editor, heard } = await shared(start, 0, 6);
  // docops does not bubble, so an editor inside another sends nothing to the outer document's page.
  const bubbled: Event[] = [];
  document.addEventListener('docops', (e) => bubbled.push(e));
  await type(editor, ' Hi');
  words(editor).dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true, composed: true }));
  await until(() => (heard.at(-1) as string).startsWith('Hello. Hi\n\n'), 'the Enter never reached the page');
  // The paragraph was split, and the empty new one is written as a line break.
  const split = heard.at(-1);
  await type(editor, 'Yo');
  await until(() => heard.at(-1) === 'Hello. Hi\n\nYo\n', 'the typing never reached the page');
  expect(replay(start, heard)).toBe('Hello. Hi\n\nYo\n');
  // Undo reverts the last burst. Its ops, the inverse, do the same to the page's document.
  const before = heard.length;
  undoKey(editor);
  await until(() => heard.length > before, 'the undo was never told');
  expect(heard.at(-1)).toBe(split);
  expect(replay(start, heard)).toBe(split);
  expect(bubbled).toStrictEqual([]);
});

test("another person's ops are applied silently, and undo skips them", async () => {
  const start = 'One.\n\nTwo.\n';
  const { editor, applyRemote, heard } = await shared(start, 1, 3);
  await type(editor, 'X');
  await until(() => heard.at(-1) === 'One.\n\nTwoX.\n', 'the typing never reached the page');
  const local = heard.flatMap((h) => (typeof h === 'string' ? [] : h.ops));
  // Another client inserted a paragraph at the top, which the server ordered after the letter typed here.
  const remote: Op[] = [{ op: 'splice', at: 0, n: 0, blocks: [{ k: 'p', runs: [{ t: 'Zero.' }] }] }];
  const told = heard.length;
  applyRemote(remote);
  await editor.updateComplete;
  await editor.text.updateComplete;
  expect(heard.length).toBe(told);
  expect(editor.value).toBe('Zero.\n\nOne.\n\nTwoX.\n');
  expect(editor.text.sel).toStrictEqual({ anchor: { block: 2, offset: 4 }, focus: { block: 2, offset: 4 } });
  // The page's document: the ops it received, then the other client's op.
  const page = applyAll(parse(replay(start, heard)), remote);
  // The undo's ops are the inverse of the letter's, rebased over the other op, as the page would compute them.
  undoKey(editor);
  await until(() => heard.length > told, 'the undo was never told');
  const undo = heard[told] as { ops: Op[]; base: number };
  expect(undo.ops).toStrictEqual(rebase(invertAll(parse(start), local), remote));
  expect(undo.base).toBe(local.length + remote.length);
  expect(write(applyAll(page, undo.ops))).toBe('Zero.\n\nOne.\n\nTwo.\n');
  expect(heard.at(-1)).toBe('Zero.\n\nOne.\n\nTwo.\n');
  // The caret is still where the letter was typed, after the new paragraph.
  const back = { anchor: { block: 2, offset: 3 }, focus: { block: 2, offset: 3 } };
  await until(() => JSON.stringify(editor.text.sel) === JSON.stringify(back), 'the caret never came back to where the letter was');
  // An op that deletes the caret's block leaves the caret within the document.
  applyRemote([{ op: 'splice', at: 1, n: 2, blocks: [] }]);
  await editor.updateComplete;
  await editor.text.updateComplete;
  expect(editor.value).toBe('Zero.\n');
  expect(editor.text.sel!.focus.block).toBe(0);
  expect(editor.text.sel!.focus.offset).toBeLessThanOrEqual(5);
});

test("when another's op puts a mark on an edge space, the editor holds the text as read back", async () => {
  // "a b c" is bold. Here "c" is deleted, and the space before it is no longer bold. At the same time another person
  // deletes "b", which alone leaves bold inside "a  c". The server puts ours first. Together the ops leave a bold space
  // after "a" and a plain one after it, which is written "**a**  ".
  const start = '**a b c**\n';
  const { editor, applyRemote, heard } = await shared(start, 0, 5);
  words(editor).dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true, composed: true }));
  await until(() => heard.length >= 2, 'the deletion was never told');
  const local = heard.flatMap((h) => (typeof h === 'string' ? [] : h.ops));
  const theirs: Op = { op: 'text', at: 0, from: 2, to: 3, runs: [] };
  const over = transform(theirs, local[0], 'right')!;
  // The server stores text, so each op is applied to the document its text reads back as.
  const server = write(apply(parse(write(applyAll(parse(start), local))), over));
  applyRemote([over]);
  await editor.updateComplete;
  await editor.text.updateComplete;
  expect(editor.value).toBe(server);
  expect(editor.text.blocks).toStrictEqual(parse(server).blocks);
  // Undo here still applies, and the words match the text.
  undoKey(editor);
  await until(() => heard.length > 2, 'the undo was never told');
  expect(editor.text.blocks).toStrictEqual(parse(editor.value).blocks);
});

test('a loosely written deck is normalized on load, sent as ops and not undoable', async () => {
  document.body.innerHTML = '<main class="to-main"></main>';
  const start = '# Plan\n\nShip it.\n\n# Budget\n\nSmall.\n';
  const heard: Heard[] = [];
  const { editor } = await mount('deck', start, document.querySelector('main')!, (t) => heard.push(t), { onOps: (ops, base) => heard.push({ ops, base }) });
  expect(heard).toHaveLength(2);
  expect(replay(start, heard)).toContain('\n---\n');
  expect((editor as unknown as { canUndo: boolean }).canUndo).toBe(false);
});

test('the host decides where a placed document opens and how a link is read', async () => {
  await setup();
  const tag = await editorTag('outline');
  document.body.innerHTML = '<main class="to-main"></main>';
  const el = document.createElement(tag) as ToOutlineEditor;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  el.value = '# Plan\n\n- Budget\n  ```sheet\n  Item | Cost:money\n  --- | ---\n  Rent | 1200\n  ```\n';
  document.querySelector('main')!.append(el);
  await el.updateComplete;
  await until(() => !!el.querySelector('.ol-doc a'), 'the placed sheet was never drawn');
  const a = el.querySelector<HTMLAnchorElement>('.ol-doc a')!;
  expect(a.href).toMatch(/^https:\/\/host\.test\/open\/sheet\?n=\d+$/);
  // The host gets the sheet's text as written in the document, where its lines are indented under the item.
  expect(links.at(-1)!.replace(/\n\s+/g, '\n')).toBe('sheet:Item | Cost:money\n--- | ---\nRent | 1200');
  // A link from this page to a sheet, pasted over the card, replaces the document under the item. This is how an edit
  // made in the other app comes back.
  const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() });
  paste.clipboardData!.setData('text/plain', 'host:sheet/Item | Cost:money\n--- | ---\nRent | 1500\n');
  el.querySelector('.ol-doc')!.dispatchEvent(paste);
  await until(() => changes.some((c) => c.includes('1500')), 'the pasted link never became the item’s document');
  expect(changes.at(-1)).not.toContain('1200');
});

test("a page's own commands are drawn in its bar and run by their keys", async () => {
  // This scope exists only in the test. test/browser/setup.ts leaves its runs out of test/commands-covered.json, which
  // tracks the site's commands.
  /** The page's context: a board with a current record. */
  const board = { record: 'r1', done: [] as string[] };
  type Board = typeof board;
  // Labels from the page and not from en.ftl, given as functions of the context.
  const open = command<Board>({
    id: 'host.open',
    scope: 'host',
    label: (b) => `Open ${b?.record ?? 'record'}`,
    keys: 'Mod+Shift+9',
    where: ['bar'],
    does: (b) => void b.done.push(`open ${b.record}`),
  });
  // This key is also used in text. The inner scope takes it, so this command does not run from there.
  const bolder = command<Board>({ id: 'host.bolder', scope: 'host', label: () => 'Bolder', keys: 'Mod+B', where: ['keys-only'], does: (b) => void b.done.push('bolder') });
  register([open, bolder]);
  document.body.innerHTML = '<main></main><div class="page-bar"></div>';
  const { editor } = await mount('write', '', document.querySelector('main')!, () => {}, { commands: inScope('host'), context: board });
  words(editor).focus();
  const press = (init: KeyboardEventInit) => {
    const e = new KeyboardEvent('keydown', { ctrlKey: true, bubbles: true, cancelable: true, ...init });
    words(editor).dispatchEvent(e);
    return e;
  };
  expect(press({ key: '(', code: 'Digit9', shiftKey: true }).defaultPrevented).toBe(true);
  expect(board.done).toStrictEqual(['open r1']);
  // Mod+B is bold in the text and does not reach the page's scope.
  expect(press({ key: 'b', code: 'KeyB' }).defaultPrevented).toBe(true);
  expect(board.done).toStrictEqual(['open r1']);
  // Mod+S saves on the site. A bare page has no command for it, so the browser gets it.
  expect(press({ key: 's', code: 'KeyS' }).defaultPrevented).toBe(false);

  // The page's bar drawn by the kit's cmdTool, with the label for this context. A click runs the command.
  board.record = 'r2';
  render(html`<to-bar>${cmdTool(open, board)}</to-bar>`, document.querySelector<HTMLElement>('.page-bar')!);
  const button = document.querySelector<HTMLButtonElement>('.page-bar button.cmd-host-open')!;
  expect(button.getAttribute('aria-label')).toBe('Open r2');
  button.click();
  expect(board.done).toStrictEqual(['open r1', 'open r2']);
});

/**
 * Matches selectors for the page's root or body, or for the site's shell, header, menu button and Share, which the
 * editors' stylesheet must not contain.
 */
const PAGE = /(^|[\s>+~(,])(html|body|to-shell|to-chrome)(?=$|[\s.#:[>+~),])|\.to-(header|burger|share-btn)(?![\w-])/;
/** The selectors of all style rules in a list, including those inside layers, media queries and nested rules. */
const selectors = (rules: CSSRuleList): string[] =>
  [...rules].flatMap((r) => [...(r instanceof CSSStyleRule ? [r.selectorText] : []), ...('cssRules' in r ? selectors((r as CSSGroupingRule).cssRules) : [])]);
/** The library's stylesheets as the dev server adds them from the source: src/editors.css and each app's. */
const library = () => [...document.styleSheets].filter((s) => (s.ownerNode as HTMLElement | null)?.dataset?.viteDevId?.includes('/src/'));

test("the editors' stylesheet does not style the page's own body or the site's shell", async () => {
  // Load all editors, so that all apps' styles are on the page.
  await Promise.all(apps().map((a) => editorTag(a.id)));
  document.body.innerHTML = '<main></main>';
  const { editor } = await mount('write', '', document.querySelector('main')!, () => {});
  const ours = library();
  expect(ours.map((s) => (s.ownerNode as HTMLElement).dataset.viteDevId!.replace(/^.*\/src\//, ''))).toEqual(
    expect.arrayContaining(['editors.css', 'apps/write/style.css', 'apps/sheet/style.css', 'apps/deck/style.css']),
  );
  const all = ours.flatMap((s) => selectors(s.cssRules));
  expect(all.length).toBeGreaterThan(500);
  expect(all.filter((s) => PAGE.test(s))).toStrictEqual([]);

  // The page's rules for its body are as weak as possible: in a layer before the library's, with no specificity. Any
  // library rule for the body would override them. The test runner's own stylesheets, which set the body's margin
  // outside a layer, are disabled during the check.
  const own = document.createElement('style');
  own.textContent = '@layer page { :where(body) { margin: 7px; background: rgb(250, 240, 230); font-family: Georgia, serif; } }';
  document.head.prepend(own);
  const runner = [...document.styleSheets].filter((s) => s !== own.sheet && !ours.includes(s));
  runner.forEach((s) => (s.disabled = true));
  try {
    const body = getComputedStyle(document.body);
    expect([body.marginTop, body.marginLeft, body.backgroundColor, body.fontFamily]).toStrictEqual(['7px', '7px', 'rgb(250, 240, 230)', 'Georgia, serif']);
    // The editor uses the kit's tokens and not the page's styles: the bar's background is var(--to-bg) at the nav's
    // size, and the text has the tokens' font.
    const bar = getComputedStyle(editor.querySelector('to-bar')!);
    expect(bar.display).toBe('flex');
    expect(bar.getPropertyValue('--to-nav-font')).not.toBe('');
    expect(bar.backgroundColor).not.toMatch(/^rgba\(0, 0, 0, 0\)$|^transparent$/);
    expect(getComputedStyle(editor).fontFamily).toContain('IBM Plex Sans');
  } finally {
    runner.forEach((s) => (s.disabled = false));
    own.remove();
  }
});

test("commands given to mount appear in the editor's bar before Undo and Redo", async () => {
  const record = { name: 'Lee', shared: false, done: [] as string[] };
  type Rec = typeof record;
  const changes = command<Rec>({ id: 'host.changes', scope: 'host-doc', label: () => 'Changes', icon: UI.pen, where: ['bar'], does: (r) => void r.done.push('changes') });
  const share = command<Rec>({ id: 'host.share', scope: 'host-doc', label: () => 'Share', icon: UI.share, menu: 'share', where: ['bar'], does: () => undefined });
  const link = command<Rec>({ id: 'host.share.link', scope: 'host-doc', label: () => 'Copy link', where: ['menu:share'], does: (r) => void r.done.push('link') });
  const unshare = command<Rec>({ id: 'host.unshare', scope: 'host-doc', label: () => 'Stop sharing', icon: UI.close, where: ['bar'], when: (r) => r.shared, does: () => undefined });
  const keyOnly = command<Rec>({ id: 'host.export', scope: 'host-doc', label: () => 'Export', where: ['keys-only'], keys: 'Mod+Shift+8', does: () => undefined });
  register([changes, share, link, unshare, keyOnly]);
  document.body.innerHTML = '<main></main>';
  const { editor } = await mount('write', '# Plans\n', document.querySelector('main')!, () => {}, { commands: inScope('host-doc'), context: record });
  const bar = editor.querySelector('to-bar')!;
  const own = bar.querySelector('.to-bar-own')!;
  expect([...own.querySelectorAll(':scope > button, :scope > to-menu')].map((b) => b.getAttribute('aria-label') ?? (b as HTMLElement & { label: string }).label)).toStrictEqual(['Changes', 'Share']);
  // After the editor's own tools, before Undo and Redo.
  const stops = [...bar.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[popover]'));
  const at = (el: Element) => stops.findIndex((b) => b === el || el.contains(b));
  expect(at(own)).toBeGreaterThan(at(bar.querySelector('.to-more')!));
  expect(at(own)).toBeLessThan(at(bar.querySelector('.cmd-kit-undo')!));
  own.querySelector<HTMLButtonElement>('.cmd-host-changes')!.click();
  const menu = own.querySelector<HTMLElement & { items: { label: string; does(): void }[] }>('to-menu.cmd-host-share')!;
  expect(menu.items.map((i) => i.label)).toStrictEqual(['Copy link']);
  menu.items[0].does();
  expect(record.done).toStrictEqual(['changes', 'link']);
  // A command that becomes enabled is drawn at the editor's next update.
  record.shared = true;
  const lit = editor as typeof editor & { requestUpdate(): void; updateComplete: Promise<boolean> };
  lit.requestUpdate();
  await lit.updateComplete;
  expect(bar.querySelector('.to-bar-own .cmd-host-unshare')).not.toBeNull();
});

test("a read-only calendar keeps its navigation, with the page's commands beside it", async () => {
  const page = { done: [] as string[] };
  const add = command<typeof page>({ id: 'host.cal.add', scope: 'host-cal', label: () => 'New event', icon: UI.plus, where: ['bar'], does: (p) => void p.done.push('add') });
  register([add]);
  document.body.innerHTML = '<main></main>';
  const { editor } = await mount('cal', '- 2026-10-20 09:00-10:00: Standup\n', document.querySelector('main')!, () => {}, { readOnly: true, commands: [add], context: page });
  expect(editor.querySelectorAll('to-bar')).toHaveLength(1);
  const bar = editor.querySelector('to-bar')!;
  expect(bar.querySelector('.to-datenav')).not.toBeNull();
  expect(bar.querySelector('.cmd-kit-undo, to-insert')).toBeNull();
  bar.querySelector<HTMLButtonElement>('.to-bar-own .cmd-host-cal-add')!.click();
  expect(page.done).toStrictEqual(['add']);
});

/** Mounts an editor of `app` read-only with `text`, and records what the page is told and the picks. */
async function shown(app: string, text: string) {
  document.body.innerHTML = '<main class="to-main"></main>';
  const changes: string[] = [];
  const { editor } = await mount(app, text, document.querySelector('main')!, (t) => changes.push(t), { readOnly: true });
  const picks: Picked[] = [];
  editor.addEventListener('docpick', (e) => picks.push((e as DocPick).detail));
  return { editor: editor as typeof editor & { updateComplete: Promise<boolean> }, changes, picks };
}
const key = (el: Element, key: string, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));

test("an outline that fills a host's box starts at its edge, not centered", async () => {
  document.body.innerHTML = '<main class="to-main" style="width: 1200px"></main>';
  const main = document.querySelector('main')!;
  const { editor } = await mount('outline', '- One\n  - Under one\n- Two\n', main, () => {}, { readOnly: true, fill: true });
  await (editor as typeof editor & { updateComplete: Promise<boolean> }).updateComplete;
  expect(editor.hasAttribute('data-fill')).toBe(true);
  const ol = editor.querySelector<HTMLElement>('.ol')!;
  // It extends to the box's end instead of a centered 820px column. The gutter is in the margin, so the first row
  // starts at the box's start.
  expect(Math.abs(ol.getBoundingClientRect().right - main.getBoundingClientRect().right)).toBeLessThan(1);
  const row = editor.querySelector<HTMLElement>('.ol-row')!;
  expect(Math.abs(row.getBoundingClientRect().left - main.getBoundingClientRect().left)).toBeLessThan(1);
  expect([...editor.querySelectorAll<HTMLElement>('.ol-handle')].every((h) => h.getClientRects().length === 0)).toBe(true);
});

test('a read-only calendar sends picks for events and allows no edits', async () => {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const text = `- ${day} 09:00-10:00: Standup\n`;
  const { editor, changes, picks } = await shown('cal', text);
  expect(editor.hasAttribute('readonly')).toBe(true);
  // Navigation is there. The tools for adding and coloring are not, nor is undo.
  expect(editor.querySelector('to-bar .to-datenav')).not.toBeNull();
  expect(editor.querySelectorAll('to-insert, .to-more, .cmd-cal-view, .cmd-kit-undo, .cmd-kit-redo')).toHaveLength(0);
  const chip = editor.querySelector<HTMLElement>('.cal-chip')!;
  chip.click();
  expect(picks).toStrictEqual([{ at: 0, date: day, time: '09:00' }]);
  // A click picks the event and does not open its dialog.
  expect(editor.querySelector('dialog[open]')).toBeNull();
  // Enter on an event also picks it. A tap on a day adds nothing.
  chip.focus();
  key(chip, 'Enter');
  expect(picks).toHaveLength(2);
  editor.querySelector<HTMLElement>('.cal-cell:not(.out) .cal-n')!.click();
  await editor.updateComplete;
  expect(editor.querySelector('dialog[open]')).toBeNull();
  // Typing, Delete, Mod+D, paste and Mod+Z change nothing.
  chip.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true }));
  key(chip, 'Delete');
  key(chip, 'd', { ctrlKey: true });
  key(chip, 'z', { ctrlKey: true });
  await editor.updateComplete;
  expect(changes).toStrictEqual([]);
  expect(editor.value).toBe(text);
  expect(picks).toHaveLength(2);
});

test('read-only text can be focused but not edited, and has no bar', async () => {
  const { editor, changes } = await shown('write', 'Hello.\n');
  expect(editor.querySelector('to-bar')).toBeNull();
  expect(editor.querySelector('[contenteditable=true]')).toBeNull();
  const box = editor.querySelector<HTMLElement>('to-text .tx')!;
  expect([box.getAttribute('contenteditable'), box.getAttribute('aria-readonly'), box.tabIndex]).toStrictEqual(['false', 'true', 0]);
  box.focus();
  expect(document.activeElement).toBe(box);
  const typed = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true, composed: true });
  box.dispatchEvent(typed);
  expect(typed.defaultPrevented).toBe(true);
  key(box, 'Enter');
  key(box, 'z', { ctrlKey: true });
  await editor.updateComplete;
  expect(changes).toStrictEqual([]);
  // Set editable again, it can be typed in.
  editor.readOnly = false;
  await editor.updateComplete;
  await until(() => !!editor.querySelector('to-bar') && !!editor.querySelector('[contenteditable=true]'), 'the editor never came back editable');
});

test('folding a read-only outline changes only the view, and rows can be picked', async () => {
  const outline = '- Plan\n  - Book the room\n- Ship\n';
  const { editor, changes, picks } = await shown('outline', outline);
  const fold = () => editor.querySelector<HTMLButtonElement>('.ol-fold')!;
  const rows = () => [...editor.querySelectorAll<HTMLElement>('.ol-row[data-at]')].map((r) => r.textContent!.trim());
  expect(fold().getAttribute('aria-expanded')).toBe('true');
  fold().click();
  await editor.updateComplete;
  expect(fold().getAttribute('aria-expanded')).toBe('false');
  expect(rows().some((r) => r.includes('Book the room'))).toBe(false);
  // Enter on the arrow opens it again.
  key(fold(), 'Enter');
  await editor.updateComplete;
  expect(fold().getAttribute('aria-expanded')).toBe('true');
  expect(rows().some((r) => r.includes('Book the room'))).toBe(true);
  editor.querySelectorAll<HTMLElement>('.ol-row[data-at]')[2].click();
  await editor.updateComplete;
  expect(picks).toStrictEqual([
    { at: 0, item: 0, part: 'fold', shut: 1 },
    { at: 0, item: 0, part: 'fold', shut: 0 },
    { at: 2, item: 2 },
  ]);
  // The fold is only in the view, and the page is not told.
  expect(changes).toStrictEqual([]);
  expect(editor.value).toBe(outline);
  // A new document shows only its own folds.
  fold().click();
  await editor.updateComplete;
  editor.value = '- Plan\n  - Book the room\n';
  await editor.updateComplete;
  expect(fold().getAttribute('aria-expanded')).toBe('true');
});

test('a toast on a bare page can have an action button', async () => {
  document.body.innerHTML = '<main class="to-main"></main><to-toast></to-toast>';
  await mount('write', '', document.querySelector('main')!, () => {});
  let undone = 0;
  toast('Moved to Won.', { action: { label: 'Undo', does: () => undone++ } });
  const button = () => document.querySelector<HTMLButtonElement>('.to-toast.shown button');
  await until(() => !!button(), 'the action was never drawn');
  expect(button()!.getAttribute('aria-label')).toBe('Undo');
  expect(button()!.textContent).toBe('Undo');
  expect(document.querySelector('.to-toast')!.textContent).toBe('Moved to Won.Undo');
  // The text is announced through the status region, as for other toasts.
  await until(() => document.querySelector('to-toast [role=status]')!.textContent === 'Moved to Won.', 'the words were never said');
  button()!.focus();
  expect(document.activeElement).toBe(button());
  button()!.click();
  expect(undone).toBe(1);
  await until(() => !document.querySelector('.to-toast.shown'), 'the toast never went');
  // A toast with no action has no button and is hidden from screen readers, which get the status region.
  toast('Link copied');
  await until(() => !!document.querySelector('.to-toast.shown'));
  expect(document.querySelector('.to-toast button')).toBeNull();
  expect(document.querySelector('.to-toast')!.getAttribute('aria-hidden')).toBe('true');
});

test("on a page with its own host, Compare uses the host's links", async () => {
  const { encodeDoc } = await import('../../src/kit/core/codec.ts');
  await import('../../src/kit/ui/compare.ts');
  await setup();
  document.body.innerHTML = '<to-compare></to-compare>';
  const cmp = document.querySelector('to-compare') as HTMLElement & { a: unknown; b: unknown; updateComplete: Promise<unknown> };
  cmp.a = { app: 'write', payload: encodeDoc('Was.\n') };
  cmp.b = { app: 'write', payload: encodeDoc('Is.\n') };
  await cmp.updateComplete;
  const first = cmp.querySelector<HTMLInputElement>('.cmp-a')!;
  expect(first.value).toMatch(/^https:\/\/host\.test\/open\/write\?n=\d+$/);
  expect([...cmp.querySelectorAll<HTMLAnchorElement>('.cmp-meta a')].map((a) => a.href)).toEqual([
    expect.stringMatching(/^https:\/\/host\.test\/open\/write/),
    expect.stringMatching(/^https:\/\/host\.test\/open\/write/),
  ]);
  expect(links.slice(-2).some((l) => l === 'write:Was.')).toBe(true);
});

test(`"docremote" fires once for another's ops, and not for local changes`, async () => {
  const { editor, applyRemote, heard } = await shared('One.\n', 0, 4);
  const remote: DocRemote['detail'][] = [];
  editor.addEventListener('docremote', (e) => remote.push((e as DocRemote).detail));
  const ops: Op[] = [{ op: 'splice', at: 0, n: 0, blocks: [{ k: 'p', runs: [{ t: 'Zero.' }] }] }];
  const told = heard.length;
  applyRemote(ops);
  expect(remote).toStrictEqual([{ ops }]);
  // The editor's other events do not fire, since the page already has these ops.
  expect(heard.length).toBe(told);
  await type(editor, 'X');
  await until(() => heard.length > told, 'the typing was never told');
  expect(remote.length).toBe(1);
  applyRemote([]);
  expect(remote.length).toBe(1);
});

test('a page with no <to-toast> gets one when the first toast is shown', async () => {
  document.body.innerHTML = '<main></main>';
  await setup();
  toast('Saved.');
  await until(() => document.querySelector('.to-toast.shown')?.textContent === 'Saved.', 'the toast was never shown');
  toast('Saved again.');
  await until(() => document.querySelector('.to-toast.shown')?.textContent === 'Saved again.');
  expect(document.querySelectorAll('to-toast').length).toBe(1);
});

test('a page chooses where the dialog for a placed document is put', async () => {
  document.body.innerHTML = '<section class="host-themed"></section>';
  const into = document.querySelector('section')!;
  await setup();
  const done = editDoc({ app: 'write', text: 'Hello.\n', into });
  await until(() => !!into.querySelector('to-doc-dialog dialog[open]'), 'the dialog never opened in the page’s element');
  into.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  expect(await done).toBeNull();
  expect(into.querySelector('to-doc-dialog')).toBeNull();
});

test('a page can store the theme and size under its own keys, or not at all', async () => {
  const keys = ['to-theme', 'tinyoffice.size', 'host.theme', 'host.size'];
  for (const k of keys) localStorage.removeItem(k);
  try {
    keepThemeAt('host.theme');
    keepSizeAt('host.size');
    setTheme('dark');
    keepSize(1.5);
    expect([localStorage.getItem('host.theme'), localStorage.getItem('host.size')]).toStrictEqual(['dark', '1.5']);
    expect([localStorage.getItem('to-theme'), localStorage.getItem('tinyoffice.size')]).toStrictEqual([null, null]);
    // Not stored: the choice lasts for the visit.
    keepThemeAt(null);
    keepSizeAt(null);
    expect(theme()).toBe('auto');
    setTheme('light');
    keepSize(1.2);
    expect(theme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('host.theme')).toBe('dark');
    expect(localStorage.getItem('host.size')).toBe('1.5');
  } finally {
    keepThemeAt('to-theme');
    keepSizeAt('tinyoffice.size');
    setTheme('auto');
    keepSize(1);
    for (const k of keys) localStorage.removeItem(k);
  }
});

test("Find in a mounted editor is placed by the editor's own bar", async () => {
  document.body.innerHTML = '<div style="height: 120px"></div><div class="box" style="width: 600px; margin-left: 40px"></div>';
  const { editor } = await mount('write', 'Pay the rent. Pay the bills.\n', document.querySelector('.box')!, () => {});
  const bar: ToFind = await find(editor);
  expect(bar.open).toBe(true);
  expect(bar.dataset.near).toBe('');
  const tools = editor.querySelector('to-bar')!.getBoundingClientRect();
  const box = editor.getBoundingClientRect();
  const at = bar.getBoundingClientRect();
  expect(at.top).toBeGreaterThanOrEqual(tools.bottom);
  expect(Math.round(at.right)).toBeLessThanOrEqual(Math.round(box.right));
  bar.input!.value = 'pay';
  bar.input!.dispatchEvent(new Event('input'));
  await until(() => bar.count === 2, 'the words were never found');
  // Asked for again, it is the same box.
  expect(await find(editor)).toBe(bar);
  expect(document.querySelectorAll('to-find').length).toBe(1);
  bar.close();
});
