// Tracked changes and comments for a host whose documents have several authors (docs/library.md), on a bare page with
// only the kit. The host gives the editor the deleted text as ghosts (ghostsOf, showGhosts), which are drawn in place,
// struck through, with a lozenge of the author's initials. It paints the inserted text in the author's color with the
// CSS Custom Highlight API (paint). Also covered: comments pinned by their quote, the bubble's Comment button, "@" for
// the host's people, and that a page with none of these is drawn as before. The site is such a page.
import { expect, test } from 'vitest';
import '../../src/editors.css';
import {
  COLORS,
  PREFIX,
  caret,
  changesOf,
  ghostsOf,
  initialsOf,
  mount,
  paint,
  pinComments,
  track,
  trackOn,
  unpaint,
  unpin,
  wordsOf,
  type Drawing,
  type GhostAt,
  type Step,
  type ToText,
  type Tracked,
} from '../../src/kit.ts';
import type { ToContext } from '../../src/kit/ui/context.ts';
import { tick, until } from './wait.ts';

const ALICE = 'alice@x.co';
const BOB = 'bob@x.co';
const PEOPLE = [
  { email: ALICE, name: 'Alice Adams' },
  { email: BOB, name: 'Bob Brown' },
];
const ORDER = PEOPLE.map((p) => p.email);
const V0 = 'Payment is due in 30 days.\n\nNotices go by email.\n';
const V1 = 'Payment is due in 45 days, net.\n\nNotices go by email.\n';
const VERSIONS: Step[] = [
  { author: ALICE, text: V0, hash: 'v0' },
  { author: BOB, text: V1, hash: 'v1' },
];

/**
 * Mounts a Word Processor with `text` on a bare page, optionally read-only. Returns the editor, its words element
 * (wordsOf) and the texts the page receives.
 */
async function mounted(text = V1, readOnly = false) {
  document.body.innerHTML = '<main></main>';
  const changes: string[] = [];
  const main = document.querySelector('main')!;
  const { editor } = await mount('write', text, main, (next) => changes.push(next), { readOnly });
  const words = wordsOf(editor)!;
  await words.updateComplete;
  return { editor, words, changes, main };
}

/** The host's people: colors, initials, names and labels. */
const ini = initialsOf(PEOPLE);
const drawing: Drawing = {
  color: (who) => COLORS[ORDER.indexOf(who)],
  initials: (who) => ini.get(who)!,
  name: (who) => PEOPLE.find((p) => p.email === who)!.name,
  accepted: () => false,
  takenOutBy: (name) => `Taken out by ${name}`,
  cardChanged: 'changed',
  rejected: 'rejected',
  restored: 'restored',
};

/** Draws the changes as a host does: first the ghosts, then the painted text over the result. */
async function show(words: ToText, tracked: Tracked[]) {
  const ghosts = ghostsOf(tracked, words.model, () => false, drawing);
  await words.showGhosts(ghosts.size ? (i) => ghosts.get(i) ?? [] : null);
  paint(words, tracked, ORDER);
}
/** The text covered by a highlight, by range. */
const painted = (name: string) => [...(CSS.highlights.get(name) ?? [])].map((r) => (r as Range).toString());
/** Types as the browser does, with a beforeinput event per letter. */
async function type(words: ToText, s: string) {
  for (const ch of s) {
    words.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true, composed: true }));
    await tick();
  }
}
/**
 * The box's HTML without Lit's comment markers and without cards' menus, which are filled when they open, so that two
 * draws can be compared.
 */
const drawnHtml = (words: ToText) => words.tx.innerHTML.replace(/<!--[^]*?-->/g, '').replace(/(<to-menu[^>]*>)[^]*?(<\/to-menu>)/g, '$1$2');

test('inserted text is painted, and deleted text is struck through with initials', async () => {
  const { editor, words, changes } = await mounted();
  const tracked = track(VERSIONS);
  expect(changesOf(tracked).map((c) => [c.author, c.put, c.took])).toEqual([
    [BOB, '45', '30'],
    [BOB, ', net', ''],
  ]);
  await show(words, tracked);
  // Bob is the second author, so his text is painted under the second name and none under the first.
  expect(painted(`${PREFIX}1`).join('')).toBe('45, net');
  expect(CSS.highlights.has(`${PREFIX}0`)).toBe(false);
  // The text he deleted is in place, struck through in red.
  const out = words.querySelector<HTMLElement>('del.tx-out')!;
  expect(out.textContent).toBe('30');
  expect(out.title).toBe('Taken out by Bob Brown');
  expect(getComputedStyle(out).textDecorationLine).toContain('line-through');
  // Each edit is in brackets of his color, with a lozenge after the opening one that the host can open.
  const lozenges = [...words.querySelectorAll<HTMLElement>('.tx-loz')];
  expect(lozenges.map((l) => [l.textContent, l.title, l.dataset.ghost])).toEqual([
    ['BB', 'Bob Brown', 'edit:v1:0'],
    ['BB', 'Bob Brown', 'edit:v1:1'],
  ]);
  expect(getComputedStyle(lozenges[0]).borderTopColor).toBe('rgb(213, 94, 0)');
  expect(words.querySelectorAll('.tx-br')).toHaveLength(4);
  // None of it is in the document, and the page received nothing.
  expect(editor.value).toBe(V1);
  expect(changes).toStrictEqual([]);
  unpaint();
  expect(CSS.highlights.has(`${PREFIX}1`)).toBe(false);
});

test('redrawing the ghosts keeps the caret in place, and typing goes there', async () => {
  const { words, changes } = await mounted();
  words.focus();
  // The caret is after "45". The ghosts before it ("[", "BB", "30") do not count in the offset.
  words.sel = caret(0, 20);
  await words.updateComplete;
  const tracked = track(VERSIONS);
  await show(words, tracked);
  expect(words.readSel()).toStrictEqual(caret(0, 20));
  await type(words, 'X');
  await until(() => changes.at(-1) === 'Payment is due in 45X days, net.\n\nNotices go by email.\n', 'the letter never reached the page');
  // The new text is Bob's too (trackOn), and is drawn over the current text.
  await show(words, trackOn(tracked, { author: BOB, text: changes.at(-1)!, hash: 'typing' }, 2));
  expect(words.readSel()).toStrictEqual(caret(0, 21));
  expect(painted(`${PREFIX}1`).join('')).toBe('45X, net');
  expect(words.querySelector('del.tx-out')!.textContent).toBe('30');
  unpaint();
});

test('a comment follows its quote, and is not pinned when the quote is gone', async () => {
  const { words, main } = await mounted();
  await show(words, track(VERSIONS));
  const pins = pinComments(words, main, [
    { id: 'c1', quote: 'email' },
    { id: 'c2', quote: 'by fax' },
  ]);
  expect(pins.map((p) => p.id)).toEqual(['c1']);
  // In the second paragraph, below the first.
  expect(pins[0].top).toBeGreaterThan(words.blockEls()[0].getBoundingClientRect().bottom - main.getBoundingClientRect().top - 1);
  expect(painted(`${PREFIX}comment`)).toEqual(['email']);
  unpin();
  expect(CSS.highlights.has(`${PREFIX}comment`)).toBe(false);
  // A host can name its highlights, so that another's can be on the same page.
  paint(words, track(VERSIONS), ORDER, () => false, 'host-');
  expect(painted('host-1').join('')).toBe('45, net');
  unpaint('host-');
  expect(CSS.highlights.has('host-1')).toBe(false);
});

test(`"@" suggests the host's people, and is a plain letter with none`, async () => {
  const { words, changes } = await mounted('Ask\n');
  const open = () => document.querySelector<HTMLElement>('.to-complete:popover-open');
  words.focus();
  words.sel = caret(0, 3);
  await words.updateComplete;
  await type(words, ' @b');
  await until(() => changes.at(-1) === 'Ask @b\n', 'the letters never reached the page');
  await words.updateComplete;
  expect(open()).toBeNull();
  words.mentions = PEOPLE.map((p) => ({ name: p.name, detail: p.email }));
  await type(words, ' @b');
  await until(() => !!open(), 'the people were never offered');
  const rows = [...open()!.querySelectorAll<HTMLElement>('[role="option"]')];
  expect(rows.map((r) => [r.dataset.kind, r.dataset.value, r.querySelector('.to-complete-detail')?.textContent])).toEqual([['mention', 'Bob Brown', BOB]]);
  // The list's name for screen readers is people, not icons.
  expect(open()!.getAttribute('aria-label')).toBe('People');
  words.tx.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => changes.at(-1) === 'Ask @b Bob Brown\n', 'the person picked was never put in');
});

test('the bubble has Comment only where the host takes comments', async () => {
  const { words, main } = await mounted();
  const bubble = () => words.querySelector<HTMLElement>(':scope > to-context.tx-bubble > .to-context:popover-open');
  const labels = () => [...bubble()!.querySelectorAll<HTMLElement>('button')].map((b) => b.getAttribute('aria-label'));
  const select = async (from: number, to: number) => {
    words.focus();
    words.sel = { anchor: { block: 0, offset: from }, focus: { block: 0, offset: to } };
    await words.updateComplete;
    await until(() => !!bubble(), 'the bubble never opened');
  };
  await select(0, 7);
  expect(labels()).not.toContain('Comment');
  main.dataset.comments = '';
  const asked: string[] = [];
  main.addEventListener('text-comment', (e) => {
    const w = e.target as ToText;
    asked.push(`${w === words} ${w.sel!.anchor.offset}-${w.sel!.focus.offset}`);
  });
  await select(0, 8);
  // Comment is first, then the usual buttons.
  expect(labels()[0]).toBe('Comment');
  expect(labels().slice(1)).toEqual(expect.arrayContaining(['Bold', 'Italic', 'Link']));
  bubble()!.querySelector<HTMLElement>('button[aria-label="Comment"]')!.click();
  expect(asked).toEqual(['true 0-8']);
  // It is not shown inside the box where the comment is written.
  delete main.dataset.comments;
  document.body.insertAdjacentHTML('afterbegin', '<section data-comments><div data-comment-box></div></section>');
  document.querySelector('[data-comment-box]')!.append(main);
  await select(0, 7);
  expect(labels()).not.toContain('Comment');
});

test('in a read-only editor the bubble has only Comment, where comments are taken', async () => {
  const { editor, words, main, changes } = await mounted(V1, true);
  const bubble = () => words.querySelector<HTMLElement>(':scope > to-context.tx-bubble > .to-context:popover-open');
  const labels = () => [...bubble()!.querySelectorAll<HTMLElement>('button')].map((b) => b.getAttribute('aria-label'));
  const select = async (from: number, to: number) => {
    words.focus();
    words.sel = { anchor: { block: 0, offset: from }, focus: { block: 0, offset: to } };
    await words.updateComplete;
    await until(() => words.readSel()?.focus.offset === to, 'the words were never selected');
  };
  // Read-only without comments: selecting text shows nothing.
  await select(0, 7);
  await words.querySelector<ToContext>('to-context.tx-bubble')!.updateComplete;
  await tick();
  expect(bubble()).toBeNull();
  // With comments: only Comment, and no formatting.
  main.dataset.comments = '';
  const asked: string[] = [];
  main.addEventListener('text-comment', (e) => asked.push(`${e.target === words} ${words.sel!.anchor.offset}-${words.sel!.focus.offset}`));
  await select(0, 8);
  await until(() => !!bubble(), 'the bubble never opened');
  expect(labels()).toEqual(['Comment']);
  bubble()!.querySelector<HTMLElement>('button[aria-label="Comment"]')!.click();
  expect(asked).toEqual(['true 0-8']);
  // Escape closes it, and nothing was written.
  words.tx.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await until(() => !bubble(), 'Escape never let the bubble go');
  expect(editor.value).toBe(V1);
  expect(changes).toStrictEqual([]);
});

test('Alt+Enter reports the edit at the caret or the nearest in the paragraph', async () => {
  const { words, main } = await mounted();
  await show(words, track(VERSIONS));
  const heard: GhostAt[] = [];
  main.addEventListener('text-ghost', (e) => heard.push((e as CustomEvent<GhostAt>).detail));
  /**
   * Presses Alt+Enter with the caret at `offset` of `block`. Returns whether the editor handled the key and the edit it
   * reported.
   */
  const press = async (block: number, offset: number) => {
    words.focus();
    words.sel = caret(block, offset);
    await words.updateComplete;
    heard.length = 0;
    const taken = !words.tx.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true }));
    return [taken, heard[0]?.id ?? null];
  };
  // In "Payment is due in [BB 30]45 days[BB, net]." 45 is at 18 to 20 and ", net" at 25 to 30.
  expect(await press(0, 19)).toStrictEqual([true, 'edit:v1:0']);
  // It gives the lozenge element, so that the host can open its panel beside it, and its block.
  expect([heard[0].block, heard[0].el?.dataset.ghost, heard[0].el?.classList.contains('tx-loz')]).toStrictEqual([0, 'edit:v1:0', true]);
  expect(await press(0, 27)).toStrictEqual([true, 'edit:v1:1']);
  // Between two edits it takes the one before, past the last the last, and before the first the first.
  expect(await press(0, 23)).toStrictEqual([true, 'edit:v1:0']);
  expect(await press(0, 31)).toStrictEqual([true, 'edit:v1:1']);
  expect(await press(0, 2)).toStrictEqual([true, 'edit:v1:0']);
  // In a paragraph with no edit it reports nothing and does not handle the key.
  expect(await press(1, 3)).toStrictEqual([false, null]);
  // With no ghosts, as on the site, it does not handle the key.
  await words.showGhosts(null);
  expect(await press(0, 19)).toStrictEqual([false, null]);
  unpaint();
});

test('in a read-only editor the keys reach an edit too', async () => {
  const { words, main } = await mounted(V1, true);
  await show(words, track(VERSIONS));
  const heard: string[] = [];
  main.addEventListener('text-ghost', (e) => heard.push((e as CustomEvent<GhostAt>).detail.id));
  words.focus();
  words.sel = caret(0, 28);
  await words.updateComplete;
  await until(() => words.readSel()?.focus.offset === 28, 'the caret never came');
  words.tx.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true }));
  expect(heard).toStrictEqual(['edit:v1:1']);
  unpaint();
});

/**
 * A document with each kind of block and run that the Word Processor draws, including cards for a rule, a table and a
 * sheet.
 */
const RICH =
  'Plain :star: words with a note[^1] and **bold _it_** `code` ~~gone~~ ==hi== [link](https://x.co).\n\n- [ ] a task\n- [x] done\n  - nested\n\n1. one\n2. two\n\n> quote\n\n--- {.rule}\n\nA | B:number\n--- | ---\nx | 1\n\n```sheet\nA | B\n--- | ---\n1 | 2\n```\n\n[^1]: The note.\n';

test('drawing ghosts and removing them leaves the HTML as it was', async () => {
  const { words } = await mounted(RICH);
  const before = drawnHtml(words);
  expect(words.ghosts).toBeNull();
  expect(words.querySelector('[data-ghost], .tx-ghost')).toBeNull();
  // A card with a drawing of its own has no placeholder for ghosts, only one Lit marker.
  const own = [...words.querySelectorAll<HTMLElement>('.tx-card-own')];
  expect(own.length).toBeGreaterThan(1);
  const markers = () => own.map((c) => [...c.childNodes].filter((n) => n.nodeType === Node.COMMENT_NODE).length);
  expect(markers().every((n) => n === 1)).toBe(true);
  await words.showGhosts(() => [{ offset: 0, text: 'out', cls: 'tx-out' }]);
  expect(drawnHtml(words)).not.toBe(before);
  await words.showGhosts(null);
  expect(drawnHtml(words)).toBe(before);
  await show(words, track(VERSIONS));
  await words.showGhosts(null);
  unpaint();
  expect(drawnHtml(words)).toBe(before);
});
