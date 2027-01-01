/**
 * The text commands (the registry's 'text' scope, kit/core/commands.ts). Their context is a <to-text>, which handles
 * their keys (kit/text/text.ts). Its bubble shows those with `where: 'context'`, and an app's bar shows the ones it
 * chooses.
 *
 * On a phone the bubble starts with Cut, Copy and Paste, because it takes the place of the app's bar
 * (kit/ui/context.ts). They use the editor's own clipboard code (kit/text/clipboard.ts). Their keys are left to the
 * browser (`native`), which fires the same events.
 */
import { ClipboardPaste, Copy, MessageSquarePlus, Scissors } from 'lucide';
import { coarse, register, type Command, commandsOf } from '../core/commands.ts';
import { UI, type IconNode } from '../draw/icons.ts';
import type { Mark } from './textops.ts';
import { quoteAt, type Quote } from './quote.ts';
import type { ToText } from './text.ts';
const cmd = commandsOf<ToText>('text');

/** Whether a range is selected, not only a caret. */
const ranged = (x: ToText) => !!x.sel && (x.sel.anchor.block !== x.sel.focus.block || x.sel.anchor.offset !== x.sel.focus.offset);
const rich = (x: ToText) => !x.marksOnly;
const lists = (x: ToText) => !x.marksOnly && x.shape !== 'line';

/** A mark on the selected text. The bubble shows it too, so in the bar it is under More. */
const mark = (m: Mark, name: string, label: string, icon: IconNode, keys: string, words?: string): Command<ToText> =>
  cmd(name, label, { words, icon, keys, where: ['bar', 'context'], more: true, heading: 'common-format', group: 'marks', pressed: (x) => !!x.sel && !!x.marks[m], does: (x) => x.exec(m) });

const CUT = cmd('cut', 'common-cut', {
  icon: Scissors,
  keys: 'Mod+X',
  native: true,
  where: ['context'],
  group: 'clip',
  context: () => coarse(),
  disabled: (x) => !ranged(x),
  does: (x) => x.copyOut(true),
});
const COPY = cmd('copy', 'common-copy', {
  icon: Copy,
  keys: 'Mod+C',
  native: true,
  where: ['context'],
  group: 'clip',
  context: () => coarse(),
  disabled: (x) => !ranged(x),
  does: (x) => x.copyOut(false),
});
const PASTE = cmd('paste', 'common-paste', { icon: ClipboardPaste, keys: 'Mod+V', native: true, where: ['context'], group: 'clip', context: () => coarse(), does: (x) => x.pasteIn() });
const BOLD = mark('b', 'bold', 'bar-bold', UI.bold, 'Mod+B');
const ITALIC = mark('i', 'italic', 'bar-italic', UI.italic, 'Mod+I');
const UNDERLINE = mark('u', 'underline', 'bar-underline', UI.underline, 'Mod+U');
const STRIKE = mark('s', 'strike', 'bar-strikethrough', UI.strike, 'Mod+Shift+X', 'search-strike');
const HIGHLIGHT = mark('h', 'highlight', 'bar-highlight', UI.highlight, 'Mod+Shift+H', 'search-highlight');
export const CODE = mark('c', 'code', 'editor-code', UI.code, 'Mod+E');
const LINK = cmd('link', 'common-link', {
  icon: UI.link,
  keys: 'Mod+K',
  where: ['bar', 'context'],
  more: true,
  heading: 'common-format',
  group: 'link',
  when: rich,
  pressed: (x) => !!x.sel && !!x.marks.href,
  does: (x) => x.exec('link'),
});
const FOOTNOTE = cmd('footnote', 'bar-footnote', {
  words: 'search-footnote',
  icon: UI.footnote,
  where: ['bar', 'context'],
  more: true,
  heading: 'common-format',
  group: 'link',
  when: (x) => x.notes && !x.marksOnly,
  does: (x) => x.exec('fn'),
});
const BULLETS = cmd('bullets', 'bar-bulleted-list', {
  icon: UI.list,
  where: ['bar', 'context'],
  group: 'lists',
  when: lists,
  context: (x) => x.listable(),
  pressed: (x) => x.kind === 'ul',
  does: (x) => x.exec('ul'),
});
const NUMBERS = cmd('numbers', 'bar-numbered-list', {
  icon: UI.listOrdered,
  where: ['bar', 'context'],
  more: true,
  heading: 'common-paragraph',
  group: 'lists',
  when: lists,
  context: (x) => x.listable(),
  pressed: (x) => x.kind === 'ol',
  does: (x) => x.exec('ol'),
});
/** Indent and Outdent move an item. In a `doc` they also turn a paragraph into a quote and back. Tab moves only an item. Elsewhere it moves the focus. */
const listed = (x: { kind: string | null }) => x.kind === 'ul' || x.kind === 'ol';
export const OUTDENT = cmd('outdent', 'common-bring-out', {
  icon: UI.outdent,
  keys: 'Shift+Tab',
  where: ['bar'],
  more: true,
  heading: 'common-paragraph',
  when: lists,
  disabled: (x) => !x.sel || !(listed(x) || (x.shape === 'doc' && x.kind === 'quote')),
  does: (x, e) => (e instanceof KeyboardEvent ? x.shiftItem(-1) : x.exec('outdent')),
});
export const INDENT = cmd('indent', 'common-indent', {
  icon: UI.indent,
  keys: 'Tab',
  where: ['bar'],
  more: true,
  heading: 'common-paragraph',
  when: lists,
  disabled: (x) => !x.sel || !(listed(x) || (x.shape === 'doc' && x.kind === 'p')),
  does: (x, e) => (e instanceof KeyboardEvent ? x.shiftItem(1) : x.exec('indent')),
});

/**
 * Comment, first in the bubble, only inside an element marked `data-comments` by a host that takes comments. It fires
 * "text-comment" (bubbling) with the selected words (kit/text/quote.ts Quote, or null), and the host opens its own
 * box. It is not offered inside that box (`data-comment-box`).
 */
export const COMMENT = cmd('comment', 'common-comment', {
  icon: MessageSquarePlus,
  where: ['context'],
  group: 'comment',
  when: (x) => !!x.closest('[data-comments]') && !x.closest('[data-comment-box]'),
  does: (x) => x.dispatchEvent(new CustomEvent<Quote | null>('text-comment', { detail: quoteAt(x), bubbles: true })),
});

export const FORMAT = [BOLD, ITALIC, UNDERLINE, STRIKE, HIGHLIGHT, CODE, LINK, FOOTNOTE];

/** The text commands, in the order of the bubble and the shortcuts dialog. */
export const TEXT_COMMANDS = register([
  COMMENT,
  CUT,
  COPY,
  PASTE,
  ...FORMAT,
  BULLETS,
  NUMBERS,
  INDENT,
  OUTDENT,
  cmd('up', 'common-move-up', { keys: 'Alt+ArrowUp', where: ['keys-only'], when: (x) => x.shape !== 'line', does: (x) => x.moveItem(-1) }),
  cmd('down', 'common-move-down', { keys: 'Alt+ArrowDown', where: ['keys-only'], when: (x) => x.shape !== 'line', does: (x) => x.moveItem(1) }),
  cmd('tick', 'common-check-or-uncheck-task', { keys: 'Mod+Enter', where: ['keys-only'], when: (x) => x.shape !== 'line', does: (x, e) => x.tick(e) }),
  cmd('all', 'common-select-all-words-of-box', { keys: 'Mod+A', where: ['keys-only'], does: (x) => x.selectAllKey() }),
]) as Command<ToText>[];

/**
 * Opens the tracked change at the caret (Alt+Enter), where a host shows them (`showGhosts`), with "text-ghost"
 * (ToText openChange). It is registered so that docs/editing.md lists it. It is not in TEXT_COMMANDS because the site
 * shows no tracked changes, so its shortcuts dialog must not list the key. `host` leaves it out of the skill too.
 */
const CHANGE = cmd('change', 'common-open-this-change', { keys: 'Alt+Enter', where: ['keys-only'], host: true, when: (x) => !!x.ghosts, does: (x) => x.openChange() });
export const CHANGE_KEYS = register([CHANGE]) as Command<ToText>[];
