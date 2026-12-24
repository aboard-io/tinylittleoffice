/**
 * <to-text>: the rich-text editor (docs/kernel.md §4). It draws a span of blocks. Each `beforeinput` is prevented and
 * turned into operations (textops.ts), which it fires as `text-ops`. The host applies them and hands back new blocks,
 * and only the blocks whose identity changed are drawn again. The selection is kept in the model and written to the
 * DOM after each draw. The DOM is read as content only at compositionend, for the block the IME composed in.
 *
 * Shapes:
 * - `doc`: any blocks. Enter splits a block. Select All takes the whole document, cards included, and an edit then
 *   leaves one empty paragraph.
 * - `lines`: items and paragraphs, as on a slide. Backspace at the start fires `text-exit` ({dir: 'back'}).
 * - `line`: one block. Enter fires `text-enter` ({shift}). Backspace at the start and Delete at the end fire
 *   `text-exit`. In `line` and `lines`, a second Select All fires `text-selectall`.
 *
 * Cards: a block that is not text (a table, an embedded document, a rule) is `contenteditable=false`. The caret skips
 * it, and it is deleted whole. `card` lets the host draw its inside, and the controls there keep their own events.
 *
 * Scrolling: the page scrolls to the caret only right after the person types, taps or presses a key. A selection
 * written for another reason, or after they scrolled, does not scroll the page.
 *
 * Escape does one thing per press: closes the link box, collapses a selection, or fires `text-escape`.
 *
 * Screen readers: a run of items is one role=list element, and each item has its level and position. A task's state
 * is read before its text. It is in the DOM as `data-said`, which the caret, the copy and the IME skip.
 *
 * Options:
 * - `no-bubble` turns off the bar over a selection.
 * - `notes` means that the host draws the footnotes (kit/draw/notes.ts) and answers `text-note`. Only then is
 *   Footnote offered. `note-start` numbers the first mark.
 * - `marks-only` allows only the six marks, for a label in a drawing.
 * - `mentions` are the people that "@" offers.
 * - `showGhosts` draws text that is not in the document, such as tracked changes (kit/text/redline.ts). Alt+Enter
 *   near a named ghost fires "text-ghost".
 *
 * ":" and a letter, at the start of a block or after a space, opens a list of icons and emoji (kit/ui/complete.ts). A
 * known ":name:" is replaced at once. Hosts with `marks-only` or `no-bubble` get only emoji.
 *
 * In a read-only editor (kit/core/element.ts) the text can be focused and not edited. Where the host takes comments
 * (`data-comments`), a selection offers Comment.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { applyAll, hasClass, isAtomic, linkable, linkTarget, listNumbers, normalRuns, runLength, type Block, type Op, type Run } from '../../doc/index.ts';
import { copyData, pasteFrom, readClip, writeClip, pasted } from './clipboard.ts';
import { contextOf, runKey } from '../core/commands.ts';
import { CHANGE_KEYS, COMMENT, TEXT_COMMANDS } from './text-commands.ts';
import type { ToContext } from '../ui/context.ts';
import { lookup } from '../core/app.ts';
import { t } from '../core/i18n.ts';
import { dateString } from '../core/dates.ts';
import { icon, iconNamed, iconsComplete, isIconName, loadIcons, onIcons } from '../draw/icons.ts';
import {
  align,
  alignAt,
  backspace,
  blockLength,
  caret,
  carrySel,
  charAt,
  clampSel,
  collapsed,
  deleteSel,
  forwardDelete,
  insertBlocks,
  insertRuns,
  isWords,
  kindAt,
  marksOf,
  ordered,
  runAt,
  sameSel,
  moveItems,
  setKind,
  setMark,
  shiftItems,
  shortcut,
  skipCard,
  smartQuote,
  settle,
  splitAt,
  toggleMark,
  typeRuns,
  runsDiff,
  wellFormed,
  wholeSel,
  type Command,
  type Fmt,
  type Held,
  type Mark,
  type Pos,
  type Sel,
  type Shape,
} from './textops.ts';
import type { ToLinkPop } from '../ui/link-pop.ts';
import { completeNamed, completions, loadCompletions, type Completion, type ToComplete } from '../ui/complete.ts';
import { gliding, revealCaret, scrollerOf } from '../ui/scroll.ts';
import '../ui/context.ts';
import '../ui/link-pop.ts';
import '../ui/complete.ts';

export type { Sel, Shape } from './textops.ts';

/** The detail of `text-ops`: the ops, the selection after and before them, and 'type' for a letter typed or deleted, which undo merges. */
export interface TextOps {
  ops: Op[];
  sel: Sel;
  before: Sel | null;
  kind?: 'type';
}
/** The detail of `text-note`: the block of a footnote's mark, and which of the block's marks it is. */
export interface NoteAt {
  block: number;
  nth: number;
}

const EMPTY: Block = { k: 'p', runs: [] };
/** A ":word" before the caret: its block, the offsets of its ":" and its end, and the letters after the ":". */
interface Trigger {
  block: number;
  start: number;
  end: number;
  query: string;
  /** ":" for an icon or an emoji, "@" for a person (`mentions`). */
  sigil: ':' | '@';
}
const keys = new WeakMap<Block, number>();
let nextKey = 0;
const keyOf = (b: Block) => keys.get(b) ?? (keys.set(b, ++nextKey), nextKey);
/**
 * Lit's key for a block. Text blocks are keyed by identity, so a moved block keeps its element. Cards are keyed by
 * position, so a table being edited keeps its element and its focus.
 *
 * A changed block inherits the key of the one it replaces (`inherit`), so its element is updated in place. Replacing
 * the element would reset iOS's autocorrect, and Safari drops a selection set in the same task as a replacement. The
 * block an IME composed in gets a new key, to discard whatever the browser wrote in its element.
 */
const keyAt = (b: Block, i: number): number | string => (isWords(b) ? keyOf(b) : `c${i}`);
/** Gives new blocks the keys of the blocks they replace, by position, where the kind is the same. */
function inherit(from: Block[] | undefined, to: Block[], fresh: number) {
  if (!from) return;
  const kept = new Set(to);
  to.forEach((b, i) => {
    const old = from[i];
    if (i === fresh || !old || old === b || kept.has(old) || keys.has(b) || !isWords(b) || !isWords(old) || old.k !== b.k) return;
    keys.set(b, keyOf(old));
  });
}
/**
 * When the person last acted on the page (a key, an input, a paste, a tap) and when they last scrolled it. A
 * selection written soon after an act, with no scroll since, may scroll the caret into view. After an edit, a caret
 * below the middle of the view goes to the middle (`middle` in revealCaret, kit/ui/scroll.ts). After a tap or an
 * arrow key it is only kept in view.
 */
let acted = -Infinity;
let scrolled = -Infinity;
let edited = false;
const ANSWER_MS = 800;
if (typeof document !== 'undefined') {
  const act = (e: Event) => {
    acted = performance.now();
    edited = e.type !== 'pointerdown' && e.type !== 'keydown';
  };
  const scroll = () => void (scrolled = performance.now());
  for (const type of ['beforeinput', 'pointerdown', 'paste', 'cut', 'drop']) document.addEventListener(type, act, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => (e.key === 'PageUp' || e.key === 'PageDown' ? scroll() : act(e)), { capture: true, passive: true });
  for (const type of ['wheel', 'touchmove']) document.addEventListener(type, scroll, { capture: true, passive: true });
}
/** Whether a selection written now answers something the person just did. */
const answering = () => acted > scrolled && performance.now() - acted < ANSWER_MS;
const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent);
const DELETES = new Set([
  'deleteWordBackward',
  'deleteWordForward',
  'deleteSoftLineBackward',
  'deleteSoftLineForward',
  'deleteHardLineBackward',
  'deleteHardLineForward',
  'deleteContent',
  'deleteByCut',
  'deleteByDrag',
]);
const FORMATS: Record<string, Command> = {
  formatBold: 'b',
  formatItalic: 'i',
  formatUnderline: 'u',
  formatStrikeThrough: 's',
  insertOrderedList: 'ol',
  insertUnorderedList: 'ul',
  formatIndent: 'indent',
  formatOutdent: 'outdent',
  formatJustifyLeft: 'left',
  formatJustifyCenter: 'center',
  formatJustifyRight: 'right',
  formatJustifyFull: 'justify',
};

/** The element around a run of items, which is a list for screen readers. */
const LIST = 'tx-list';
/** Marks text that is not in the document: a task's state for a screen reader, and a host's ghosts. The caret, the copy and the IME skip it. */
const SAID = 'data-said';

/**
 * Text that a host draws inside a block at an offset without adding it to the document, such as deleted words
 * (kit/text/redline.ts ghostsOf). The caret, the copy and the IME skip it.
 */
export interface Ghost {
  offset: number;
  text: string;
  cls?: string;
  title?: string;
  style?: string;
  /** A name by which the host finds the ghost (data-ghost). */
  id?: string;
  /** Drawn on a line of its own before the block's text, or after it with `after`. */
  block?: boolean;
  after?: boolean;
  /** Drawn as deleted text (`del`, the default) or as a mark of the host's own (`span`). */
  tag?: 'del' | 'span';
  /** Pieces to draw instead of `text`, each with its own class and name. */
  parts?: { text: string; cls?: string; id?: string; title?: string; style?: string; covers?: [number, number] }[];
  /** The order among ghosts at one offset. The default is the order given. */
  order?: number;
  /** The range of the block's text that a named ghost stands for. Alt+Enter with the caret in it, or nearest to it, fires "text-ghost". */
  covers?: [number, number];
}
/** The detail of "text-ghost": the ghost's name, its block and its element. */
export interface GhostAt {
  id: string;
  block: number;
  el: HTMLElement | null;
}

/**
 * The named ghost whose range holds `offset`, the narrowest if there are several, or else the nearest, preferring one
 * before the caret. Null when no ghost covers any text.
 */
function ghostNear(ghosts: readonly Ghost[], offset: number): { id: string; from: number; to: number } | null {
  type Near = { id: string; from: number; to: number };
  const named: Near[] = ghosts.flatMap((g) => [g, ...(g.parts ?? [])]).flatMap((g) => (g.id && g.covers ? [{ id: g.id, from: g.covers[0], to: g.covers[1] }] : []));
  // The least by `far`, then the narrowest, then the first.
  const best = (list: Near[], far: (x: Near) => number) => [...list].sort((a, b) => far(a) - far(b) || a.to - a.from - (b.to - b.from) || a.from - b.from)[0] ?? null;
  const inside = named.filter((x) => x.from <= offset && offset <= x.to);
  if (inside.length) return best(inside, () => 0);
  const before = named.filter((x) => x.to <= offset);
  return before.length ? best(before, (x) => offset - x.to) : best(named, (x) => x.from - offset);
}
/** A person that "@" offers: the name to insert, and a line under it (an email). */
export interface Mention {
  name: string;
  detail?: string;
}

/** Reads a block's element back as runs, at compositionend. */
function domToRuns(el: HTMLElement): Run[] {
  const out: Run[] = [];
  const walk = (n: Node, m: Fmt) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const words = (n.textContent ?? '').replace(/ /g, ' ');
      if (words) out.push({ t: words, ...m });
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const e = n as HTMLElement;
    if (e.hasAttribute(SAID)) return;
    if (e.dataset.icon !== undefined) return void out.push({ t: '', ic: e.dataset.icon });
    if (e.dataset.fn !== undefined) return void out.push({ t: '', fn: e.dataset.fn });
    if (e.tagName === 'BR') return void (e.dataset.nl !== undefined && out.push({ t: '\n' }));
    const next: Fmt = { ...m };
    if (e.tagName === 'B' || e.tagName === 'STRONG') next.b = true;
    if (e.tagName === 'I' || e.tagName === 'EM') next.i = true;
    if (e.tagName === 'U') next.u = true;
    if (e.tagName === 'S' || e.tagName === 'DEL') next.s = true;
    if (e.tagName === 'MARK') next.h = true;
    if (e.tagName === 'CODE') next.c = true;
    if (e.tagName === 'A' && e.getAttribute('href') && linkable(e.getAttribute('href')!)) next.href = linkTarget(e.getAttribute('href')!);
    for (const c of e.childNodes) walk(c, next);
  };
  for (const c of el.childNodes) walk(c, {});
  return normalRuns(out);
}

/** Each item's position among the items of its level under the same parent, and how many there are, for a screen reader. */
function listPlaces(model: Block[]): ({ pos: number; size: number } | undefined)[] {
  const out: ({ pos: number; size: number } | undefined)[] = [];
  let open: { pos: number; size: number }[][] = [];
  model.forEach((b, i) => {
    if (b.k !== 'li') return void (open = []);
    open.length = Math.min(open.length, b.depth + 1);
    const group = (open[b.depth] ??= []);
    const place = { pos: group.length + 1, size: 0 };
    group.push(place);
    for (const p of group) p.size = group.length;
    out[i] = place;
  });
  return out;
}

export class ToText extends LitElement {
  static properties = {
    blocks: { attribute: false },
    shape: {},
    noteStart: { type: Number, attribute: 'note-start' },
    label: {},
    placeholder: {},
    card: { attribute: false },
    noBubble: { type: Boolean, attribute: 'no-bubble' },
    marksOnly: { type: Boolean, attribute: 'marks-only' },
    notes: { type: Boolean },
  };
  /** The blocks this editor shows. `at` in its ops counts from the first. */
  declare blocks: Block[];
  declare shape: Shape;
  /** How many footnotes come before these blocks, to number their marks. */
  declare noteStart: number;
  declare label: string;
  declare placeholder: string;
  /** Draws the inside of a card. Null, or a null result, uses the editor's own drawing. */
  declare card: ((b: Block, at: number) => TemplateResult | typeof nothing | null) | null;
  /** Shows no bar over a selection. */
  declare noBubble: boolean;
  /** Allows only marks: no links, footnotes or lists. */
  declare marksOnly: boolean;
  /** The host draws the footnotes and answers `text-note`, so Footnote is offered. */
  declare notes: boolean;

  private _sel: Sel | null = null;
  /** The marks for the next letter typed. */
  private fmt: Fmt = {};
  /** Marks removed from the spaces just before the caret (as after a bold word and a space). They still apply to the next letter. */
  private held: Held | null = null;
  /** The `held` marks where a composition began. Composed text is treated like typed text. */
  private composeHeld: Held | null = null;
  private composing = false;
  private composingEl: HTMLElement | null = null;
  /** Write the selection to the DOM after the next draw. 'focus' also takes the focus. */
  private pendingSel: 'keep' | 'focus' | null = null;
  /** A selection write is pending (WebKit's is a frame later). Until then the DOM's selection is out of date and is not read. */
  private writing = false;
  /** Whether the selection has left the editor, so it is reported once. */
  private away = false;
  /** The block an IME just composed in, which gets a new element at the next draw. */
  private fresh = -1;
  /** Whether Select All took the whole document, cards included. */
  private whole = false;
  /** The people that "@" offers. Without any, "@" is an ordinary character. */
  mentions: Mention[] = [];
  /** The ghosts of each block, by its index. Set with showGhosts(). */
  ghosts: ((block: number) => Ghost[]) | null = null;
  /** Draws new ghosts and restores the caret, because the draw replaces the text it was in. The host may call this at any time, also during typing. */
  showGhosts(ghosts: ((block: number) => Ghost[]) | null) {
    this.ghosts = ghosts;
    if (this._sel && this.hasFocus()) this.pendingSel = 'focus';
    this.requestUpdate();
    return this.updateComplete;
  }
  /** The ":word" being completed. */
  private completing: Trigger | null = null;
  /** The ":word" on which Escape closed the list. The list stays closed while the caret is in it. */
  private dismissed: Trigger | null = null;
  /** Whether a letter was just typed, so the list may open. */
  private armed = false;

  constructor() {
    super();
    this.blocks = [];
    this.shape = 'doc';
    this.noteStart = 0;
    this.label = '';
    this.placeholder = '';
    this.card = null;
    this.noBubble = false;
    this.marksOnly = false;
    this.notes = false;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('selectionchange', this.onSelectionChange);
    this.offIcons = onIcons(() => this.requestUpdate());
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('selectionchange', this.onSelectionChange);
    window.removeEventListener('keydown', this.onCompleteKey, true);
    this.offIcons();
  }
  private offIcons = () => {};

  /** The blocks as drawn. An empty editor has one empty paragraph. */
  get model(): Block[] {
    return this.blocks.length ? this.blocks : [EMPTY];
  }
  /** Whether the editor is read-only. */
  get locked(): boolean {
    return !!this.closest('[readonly]');
  }
  /** The editable element. */
  get tx(): HTMLElement {
    return this.querySelector<HTMLElement>(':scope > .tx')!;
  }
  private get linkPop(): ToLinkPop {
    return this.querySelector<ToLinkPop>(':scope > to-link-pop')!;
  }
  private get completePop(): ToComplete | null {
    return this.querySelector<ToComplete>(':scope > to-complete');
  }
  private get bubble(): ToContext | null {
    return this.querySelector<ToContext>(':scope > to-context.tx-bubble');
  }

  /* ---------- the selection ---------- */

  /** The selection in the model. Null if there has been none. */
  get sel(): Sel | null {
    return this._sel;
  }
  /** Sets the selection and takes the focus. */
  set sel(s: Sel | null) {
    this._sel = s ? clampSel(this.model, s) : null;
    if (!this.heldAt(this._sel)) this.held = null;
    this.whole = false;
    if (!s) return;
    this.pendingSel = 'focus';
    // Nothing is waiting to be drawn, so write it now. Otherwise updated() does.
    if (this.hasUpdated && !this.isUpdatePending) this.flushSel();
  }
  /**
   * Moves the selection for ops that someone else made (DocElement's `applyRemote`). `blocks` are the blocks after
   * them. It is written back once they are drawn, only if the editor has the focus.
   */
  carry(ops: Op[], blocks: Block[]) {
    this.held = null;
    if (!this._sel || this.whole) return;
    this._sel = clampSel(blocks, carrySel(this._sel, ops));
    this.pendingSel ??= 'keep';
    // Asks for another update, after the host's, so the selection is written once the new blocks are drawn.
    this.requestUpdate();
  }
  /** The marks at the caret, for a bar's pressed states. */
  get marks(): Fmt {
    return this.fmt;
  }
  /** The held marks, if the caret is still where they were removed. */
  private heldAt(s: Sel | null): Fmt | null {
    const h = this.held;
    return h && s && collapsed(s) && s.anchor.block === h.block && s.anchor.offset === h.to ? h.fmt : null;
  }
  /** The kind of the block the caret is in. */
  get kind() {
    return this._sel ? kindAt(this.model, this._sel) : null;
  }
  get alignment() {
    return this._sel ? alignAt(this.model, this._sel) : 'left';
  }
  focus(opts?: FocusOptions) {
    this.tx?.focus({ preventScroll: true, ...opts });
  }
  hasFocus(): boolean {
    const a = document.activeElement;
    return !!a && (a === this.tx || this.tx.contains(a));
  }

  /** Each block's element in order, including the items inside a list element. */
  blockEls(): HTMLElement[] {
    return [...this.tx.children].flatMap((c) => (c.classList.contains(LIST) ? [...c.children] : [c])) as HTMLElement[];
  }
  private blockElOf(node: Node | null): HTMLElement | null {
    const tx = this.tx;
    const inBox = (n: Node) => n.parentNode === tx || (n.parentNode as Element | null)?.classList?.contains(LIST) === true;
    while (node && !inBox(node)) node = node.parentNode;
    return node instanceof HTMLElement && !node.classList.contains(LIST) ? node : null;
  }
  /** The index of the block after a DOM point that lies between blocks, or the number of blocks at the end. */
  private blockAfter(node: Node, offset: number): number {
    const at = document.createRange();
    at.setStart(node, offset);
    const i = this.blockEls().findIndex((el) => at.comparePoint(el, 0) >= 0);
    return i < 0 ? this.model.length : i;
  }

  /**
   * A DOM point as a model position. Characters are counted through the block's text nodes, and a chip or a line
   * break counts as one. `model` is the blocks as drawn, or at compositionend, with the composed block as the browser
   * left it.
   */
  readPos(node: Node, offset: number, model: Block[] = this.model): Pos | null {
    const tx = this.tx;
    if (node === tx || (node as Element).classList?.contains(LIST)) {
      const n = model.length;
      offset = this.blockAfter(node, offset);
      return offset >= n ? skipCard(model, { block: n - 1, offset: blockLength(model[n - 1]) }, -1) : skipCard(model, { block: offset, offset: 0 }, 1);
    }
    const el = this.blockElOf(node);
    if (!el) return null;
    const block = this.blockEls().indexOf(el);
    if (block < 0) return null;
    if (!isWords(model[block])) return skipCard(model, { block, offset: 0 }, 1);
    let count = 0;
    const walk = (n: Node): boolean => {
      if (n === node && n.nodeType !== Node.TEXT_NODE) {
        for (let i = 0; i < offset && i < n.childNodes.length; i++) walk(n.childNodes[i]);
        return true;
      }
      if (n.nodeType === Node.TEXT_NODE) {
        if (n === node) {
          count += offset;
          return true;
        }
        count += (n as Text).length;
        return false;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return false;
      const e = n as HTMLElement;
      if (e.hasAttribute(SAID)) return false;
      if (e.dataset.atomic !== undefined) {
        count += 1;
        return false;
      }
      if (e.tagName === 'BR') {
        if (e.dataset.nl !== undefined) count += 1;
        return false;
      }
      for (const c of e.childNodes) if (walk(c)) return true;
      return false;
    };
    walk(el);
    return { block, offset: Math.min(count, blockLength(model[block])) };
  }
  /** A model position as a DOM point: in a text node, or in the block beside a chip. */
  domPoint(pos: Pos): [Node, number] | null {
    const el = this.blockEls()[pos.block];
    if (!el) return null;
    const index = (e: Node) => Array.prototype.indexOf.call(e.parentNode!.childNodes, e);
    if (!isWords(this.model[pos.block])) return [el.parentNode!, index(el)];
    let left = pos.offset;
    let last: [Node, number] = [el, 0];
    const walk = (n: Node): [Node, number] | null => {
      if (n.nodeType === Node.TEXT_NODE) {
        const len = (n as Text).length;
        if (left <= len) return [n, left];
        left -= len;
        last = [n, len];
        return null;
      }
      if (n.nodeType !== Node.ELEMENT_NODE) return null;
      const e = n as HTMLElement;
      if (e.hasAttribute(SAID)) return null;
      if (e.dataset.atomic !== undefined || e.tagName === 'BR') {
        const w = e.tagName === 'BR' ? (e.dataset.nl !== undefined ? 1 : 0) : 1;
        // Before a chip or a line break. In an empty block, also before its placeholder <br> (renderRuns), because
        // Safari draws no caret after a block's last <br>.
        if (left === 0) return [e.parentNode!, index(e)];
        left -= w;
        last = [e.parentNode!, index(e) + 1];
        return null;
      }
      for (const c of e.childNodes) {
        const r = walk(c);
        if (r) return r;
      }
      return null;
    };
    return walk(el) ?? last;
  }
  private rangeSel(r: AbstractRange): Sel | null {
    const anchor = this.readPos(r.startContainer, r.startOffset);
    const focus = this.readPos(r.endContainer, r.endOffset);
    return anchor && focus ? { anchor, focus } : null;
  }
  /** The DOM's selection in the model, if it is in this editor. */
  readSel(model: Block[] = this.model): Sel | null {
    const s = document.getSelection();
    if (!s?.anchorNode || !s.focusNode || !this.tx) return null;
    if (!this.tx.contains(s.anchorNode) || !this.tx.contains(s.focusNode)) return null;
    const anchor = this.readPos(s.anchorNode, s.anchorOffset, model);
    const focus = this.readPos(s.focusNode, s.focusOffset, model);
    return anchor && focus ? { anchor, focus } : null;
  }
  private onSelectionChange = () => {
    // Until a pending write is done, the DOM's caret is wherever the draw left it. WebKit puts it at 0 in a text node
    // updated in place.
    if (this.composing || this.pendingSel || this.writing || !this.isConnected) return;
    const s = this.readSel();
    if (!s) {
      if (!this.away) {
        this.away = true;
        // The focus went to the link box's address field, so the box stays open.
        const into = document.getSelection()?.anchorNode;
        if (!(into && this.linkPop?.contains(into))) this.linkPop?.hide();
        this.bubble?.hide();
        this.endComplete();
        this.dispatchEvent(new CustomEvent<Sel | null>('text-select', { detail: null, bubbles: true }));
      }
      return;
    }
    this.away = false;
    if (sameSel(s, this._sel)) return this.syncBubble();
    this.whole = false;
    this._sel = s;
    this.held = null;
    this.fmt = marksOf(this.model, s);
    this.showLink();
    this.syncBubble();
    this.dispatchEvent(new CustomEvent<Sel | null>('text-select', { detail: s, bubbles: true }));
  };
  private flushSel() {
    const how = this.pendingSel;
    // Do not write a selection during a composition. It waits for compositionend.
    if (!how || this.composing) return;
    this.pendingSel = null;
    this.writing = true;
    const go = () => {
      this.writing = false;
      const s = this._sel;
      if (!s || !this.isConnected || !this.tx) return;
      if (how === 'focus') this.focus();
      else if (!this.hasFocus()) return;
      const dom = document.getSelection();
      if (!dom) return;
      // The whole document: from the box's first child to its last, so that cards at the ends are included.
      if (this.whole) dom.setBaseAndExtent(this.tx, 0, this.tx, this.tx.childNodes.length);
      else {
        const a = this.domPoint(s.anchor);
        const f = this.domPoint(s.focus);
        if (!a || !f) return;
        const sc = scrollerOf(this);
        const y = sc.scrollTop;
        dom.setBaseAndExtent(a[0], a[1], f[0], f[1]);
        if (answering()) this.keepCaretVisible(dom);
        // Undo any scroll the browser did for the new selection.
        else if (sc.scrollTop !== y) sc.scrollTop = y;
      }
      this.syncBubble();
    };
    // Safari drops a selection set in the same task as a DOM replacement.
    WEBKIT ? requestAnimationFrame(go) : go();
  }
  /** Scrolls the caret into view, above a phone's keyboard. After an edit it may go to the middle (kit/ui/scroll.ts). */
  private keepCaretVisible(dom: Selection) {
    // While the column moves for the keyboard its size is not final. page-frame.ts scrolls to the caret once it
    // settles.
    if (dom.rangeCount && !gliding()) revealCaret(this, { middle: edited });
  }

  /* ---------- edits ---------- */

  /**
   * Fires `text-ops` and keeps the selection after them. It is written once the host's new `blocks` are drawn,
   * whether the host applies the ops in the event or later.
   */
  private emit(ops: Op[], sel: Sel, kind?: 'type', how: 'keep' | 'focus' | null = 'keep', first = true) {
    if (!ops.length) return;
    const before = this._sel;
    if (first && !this.blocks.length) ops = [{ op: 'splice', at: 0, n: 0, blocks: [EMPTY] }, ...ops];
    // Changes the ops so that the result is what TLO can hold (docs/kernel.md §2), as if it were written and read
    // back.
    const kept = settle(this.blocks, ops, sel);
    if (!kept.ops.length) return;
    ops = kept.ops;
    sel = kept.sel;
    this.held = kept.held;
    this._sel = sel;
    this.whole = false;
    if (how) this.pendingSel = how;
    this.dispatchEvent(new CustomEvent<TextOps>('text-ops', { detail: { ops, sel, before, ...(kind ? { kind } : {}) }, bubbles: true }));
  }
  private current(): Sel {
    const m = this.model;
    return this._sel ? clampSel(m, this._sel) : (this.readSel() ?? caret(m.length - 1, blockLength(m[m.length - 1])));
  }

  /** What an edit replaces: the selection, or the whole document after Select All. */
  private span(): Sel {
    return this.whole ? wholeSel(this.model) : this.current();
  }

  /** Whether an event comes from a control inside a card. It is then not the editor's. */
  private ownEvent(e: Event): boolean {
    const el = e.target as HTMLElement | null;
    return (
      !!el?.closest?.('.tx-card') &&
      (el.matches?.('input, textarea, select, button, a, [contenteditable="true"]') || !!el.closest?.('input, textarea, select, button, a, .tx-card [contenteditable="true"]'))
    );
  }

  private onBeforeInput = (e: InputEvent) => {
    if (this.ownEvent(e)) return;
    if (this.composing || e.isComposing || /Composition/.test(e.inputType)) return;
    e.preventDefault();
    const model = this.model;
    // After Select All the browser's own range is not used, because it stops at the cards.
    const target = this.whole ? undefined : e.getTargetRanges?.()[0];
    const sel = this.span();
    const type = e.inputType;
    const exit = (dir: 'back' | 'forward') => this.dispatchEvent(new CustomEvent<{ dir: 'back' | 'forward' }>('text-exit', { detail: { dir }, bubbles: true }));
    // Backspace at the very start fires `text-exit` (back). In a `line`, Delete at the very end does too (forward).
    const edit = (r: ReturnType<typeof backspace>, forward = false) =>
      r === 'exit' ? exit('back') : r ? this.emit(r.ops, r.sel, 'type') : forward && this.shape === 'line' && collapsed(sel) ? exit('forward') : undefined;
    // Android's keyboard sends no key for Enter, so the choice is made here.
    if (type === 'insertParagraph' && this.completeOpen()) return this.pickCompletion();
    switch (type) {
      case 'insertText':
        this.armed = true;
        return this.typed(e.data ?? '', sel);
      case 'insertReplacementText':
        return this.typed(e.data ?? e.dataTransfer?.getData('text/plain') ?? '', (target && this.rangeSel(target)) ?? sel, false);
      case 'insertParagraph':
        return this.enter(sel);
      case 'insertLineBreak': {
        // A line break in a paragraph, an item or a quote. A heading splits. A `line` fires `text-enter` with
        // `shift`.
        const [a] = ordered(sel);
        if (this.shape !== 'line' && ['p', 'li', 'quote'].includes(model[a.block].k)) return this.put(sel, [{ t: '\n' }]);
        return this.enter(sel, true);
      }
      case 'deleteContentBackward':
        return edit(backspace(model, sel, this.shape));
      case 'deleteContentForward':
        return edit(forwardDelete(model, sel), true);
      case 'insertFromPaste':
      case 'insertFromDrop': {
        const dt = e.dataTransfer;
        if (dt) this.paste(pasted(dt), (type === 'insertFromDrop' && target && this.rangeSel(target)) || sel);
        return;
      }
      case 'historyUndo':
      case 'historyRedo':
        this.dispatchEvent(new CustomEvent(type === 'historyUndo' ? 'docundo' : 'docredo', { bubbles: true, cancelable: true }));
        return;
    }
    if (DELETES.has(type)) {
      const range = (target && this.rangeSel(target)) ?? sel;
      if (!collapsed(range)) return edit(deleteSel(model, range));
      return /Forward/.test(type) ? edit(forwardDelete(model, sel), true) : edit(backspace(model, sel, this.shape));
    }
    if (FORMATS[type]) this.exec(FORMATS[type]);
  };

  /** Inserts typed text with the current marks. A space may complete a Markdown shortcut, and a straight quote becomes a curly one. */
  private typed(data: string, sel: Sel, marks = true) {
    data = wellFormed(data);
    const model = this.model;
    // A known ":name:" was completed: insert the ":", then replace the word with the icon or emoji. As two steps, an
    // undo gives the text back.
    const tr = data === ':' ? this.trigger(sel) : null;
    const named = tr && completeNamed(tr.query, this.iconsHere);
    if (tr && named) {
      const colon = insertRuns(model, sel, [{ t: ':', ...this.fmt }]);
      this.emit(colon.ops, colon.sel, 'type');
      const now = applyAll({ head: {}, blocks: model }, colon.ops).blocks;
      const r = insertRuns(now, { anchor: { block: tr.block, offset: tr.start }, focus: { block: tr.block, offset: tr.end + 1 } }, [this.completed(named)]);
      return this.emit(r.ops, r.sel, undefined, 'keep', false);
    }
    if (data === ' ') {
      const s = shortcut(model, sel, this.shape);
      // As two steps, the space and then the new kind, so an undo gives the marker back.
      if (s) {
        const sp = insertRuns(model, sel, [{ t: ' ', ...this.fmt }]);
        this.emit(sp.ops, sp.sel, 'type');
        return this.emit(s.ops, s.sel, undefined, 'keep', false);
      }
      // A space at the end of a link ends the link, and letters there extend it. A phone's keyboard has no other way
      // out of a link. A space inside a link stays in it.
      const [a] = ordered(sel);
      const link = collapsed(sel) && this.fmt.href ? this.linkSpan(a) : null;
      if (link && a.offset === link.sel.focus.offset) return this.put(sel, [{ t: ' ' }]);
    }
    let words = data;
    if (data === '"' || data === "'") {
      const [a] = ordered(sel);
      const b = model[a.block];
      words = smartQuote(data, isWords(b) ? charAt(b.runs, a.offset - 1) : '');
    }
    const e = typeRuns(model, sel, [{ t: words, ...(marks ? this.fmt : {}) }], marks ? this.held : null);
    this.emit(e.ops, e.sel, 'type');
  }
  private put(sel: Sel, runs: Run[]) {
    const e = insertRuns(this.model, sel, runs);
    this.emit(e.ops, e.sel, 'type');
  }
  private enter(sel: Sel, shift = false) {
    if (this.shape === 'line') return void this.dispatchEvent(new CustomEvent<{ shift: boolean }>('text-enter', { detail: { shift }, bubbles: true }));
    const e = splitAt(this.model, sel);
    this.emit(e.ops, e.sel);
  }
  private paste(data: { text: string; html: string }, sel: Sel) {
    // `kept` is false because emit settles the marks once the text is in place.
    let got = pasteFrom(data, this.shape, false);
    if (!got) return;
    if (this.marksOnly && 'runs' in got) got = { runs: got.runs.filter((r) => r.fn === undefined).map(({ href: _href, ...r }) => r) };
    const e = 'runs' in got ? insertRuns(this.model, sel, got.runs) : insertBlocks(this.model, sel, got.blocks);
    this.emit(e.ops, e.sel);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.ownEvent(e) || e.isComposing || this.composing) return;
    // Read-only: only Escape, which closes the bubble, and a host's Alt+Enter.
    if (this.locked) return void (e.key === 'Escape' ? this.escape(e) : runKey(e, CHANGE_KEYS, this));
    const chip = (e.target as HTMLElement).closest?.('.fn');
    if (chip && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      return this.askNote(chip as HTMLElement);
    }
    if (e.key === 'Escape') return this.escape(e);
    // In a `line`, Backspace at the start and Delete at the end belong to the host (text-exit). This is handled at
    // keydown because iOS Safari sends no beforeinput when there is nothing to delete. preventDefault stops the
    // beforeinput that other browsers send.
    if (this.shape === 'line' && (e.key === 'Backspace' || e.key === 'Delete') && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const sel = this.current();
      const at = collapsed(sel) ? sel.anchor : null;
      const dir =
        at && e.key === 'Backspace' && at.block === 0 && at.offset === 0
          ? 'back'
          : at && e.key === 'Delete' && at.block === this.model.length - 1 && at.offset >= blockLength(this.model[at.block])
            ? 'forward'
            : null;
      if (dir) {
        e.preventDefault();
        return void this.dispatchEvent(new CustomEvent<{ dir: 'back' | 'forward' }>('text-exit', { detail: { dir }, bubbles: true }));
      }
    }
    // The text commands (kit/text/text-commands.ts), then Alt+Enter where a host shows tracked changes.
    if (!runKey(e, TEXT_COMMANDS, this)) runKey(e, CHANGE_KEYS, this);
  };

  /* ---------- what the words' commands do (kit/text/text-commands.ts) ---------- */

  /** Moves the item and its children past its neighbor (Alt+Up/Down). False when there is none. */
  moveItem(by: -1 | 1): boolean {
    const r = moveItems(this.model, this.current(), by);
    if (r) this.emit(r.ops, r.sel, undefined, 'focus');
    return !!r;
  }
  /** Indents or outdents an item (Tab, Shift+Tab). False when it cannot move, so that Tab moves the focus. */
  shiftItem(by: -1 | 1): boolean {
    const model = this.model;
    const sel = this.current();
    const r = model[ordered(sel)[0].block].k === 'li' ? shiftItems(model, sel, by) : null;
    if (r) this.emit(r.ops, r.sel, undefined, 'focus');
    return !!r;
  }
  /** Fires "text-ghost" for the tracked change at the caret, or the nearest in its block (ghostNear). False when the block has none. */
  openChange(): boolean {
    const at = this._sel?.focus;
    const found = at && this.ghosts ? ghostNear(this.ghosts(at.block), at.offset) : null;
    if (!at || !found) return false;
    const el = [...(this.blockEls()[at.block]?.querySelectorAll<HTMLElement>('[data-ghost]') ?? [])].find((x) => x.dataset.ghost === found.id) ?? null;
    this.dispatchEvent(new CustomEvent<GhostAt>('text-ghost', { detail: { id: found.id, block: at.block, el }, bubbles: true }));
    return true;
  }
  /** Ticks a task item (Mod+Enter). False for any other block. */
  tick(e?: Event): boolean {
    const sel = this.current();
    if (!this.toggleDone(ordered(sel)[0].block, sel)) return false;
    e?.stopPropagation();
    return true;
  }
  /**
   * Mod+A. In a `doc` it selects the whole document itself, because the browser's stops at a card at either end. In a
   * `line` or `lines` the first press is left to the browser (false), and a press with everything selected fires
   * `text-selectall`.
   */
  selectAllKey(): boolean {
    if (this.shape === 'doc') return (this.selectAll(), true);
    const m = this.model;
    const [a, b] = ordered(this.current());
    if (!(a.offset === 0 && b.offset >= blockLength(m[m.length - 1]) && a.block === 0 && b.block === m.length - 1)) return false;
    this.dispatchEvent(new CustomEvent('text-selectall', { bubbles: true }));
    return true;
  }
  /** Copy or Cut from a button, with the same data as the keys. */
  copyOut(cut: boolean) {
    // Clamp the selection to the current blocks. A host that gives the element other blocks leaves the old selection
    // behind, and the kernel refuses an op on a range that does not exist.
    const sel = this.whole ? wholeSel(this.model) : this._sel && clampSel(this.model, this._sel);
    if (!sel || collapsed(sel)) return;
    void writeClip(copyData(this.model, sel));
    if (cut) {
      const d = deleteSel(this.model, sel);
      this.emit(d.ops, d.sel, undefined, 'focus');
    }
  }
  /** Paste from a button. If the browser refuses, a line under the bar says to use the keyboard. */
  async pasteIn() {
    const sel = this.span();
    const got = await readClip();
    if (!got) {
      const bub = this.bubble;
      if (bub) bub.hint = t('editor-this-browser-lets-page-paste');
      return;
    }
    this.paste(got, sel);
  }
  /** Whether the selection is whole blocks that can become a list, so the bubble offers lists. */
  listable(): boolean {
    return !!this._sel && this.wholeBlocks(this._sel);
  }
  /** Selects everything. An edit then replaces the cards too. */
  selectAll() {
    const m = this.model;
    this._sel = clampSel(m, wholeSel(m));
    this.whole = true;
    this.held = null;
    this.fmt = marksOf(m, this._sel);
    this.pendingSel = 'focus';
    if (this.hasUpdated && !this.isUpdatePending) this.flushSel();
    this.dispatchEvent(new CustomEvent<Sel | null>('text-select', { detail: this._sel, bubbles: true }));
  }
  /** Escape: closes a box, or collapses a selection, or fires `text-escape`. */
  private escape(e: KeyboardEvent) {
    if (this.closePops()) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const sel = this._sel;
    if (sel && !collapsed(sel)) {
      e.preventDefault();
      e.stopPropagation();
      this.sel = { anchor: sel.focus, focus: sel.focus };
      this.bubble?.hide();
      return;
    }
    this.dispatchEvent(new CustomEvent('text-escape', { bubbles: true, cancelable: true }));
  }
  /** Ticks or unticks a task item. False when the block is not a task. */
  private toggleDone(block: number, sel: Sel | null): boolean {
    const b = this.model[block];
    if (b?.k !== 'li' || b.done === undefined) return false;
    this.emit([{ op: 'splice', at: block, n: 1, blocks: [{ ...b, done: !b.done }] }], sel ?? caret(block, 0), undefined, sel ? 'keep' : null);
    return true;
  }
  private onClick = (e: MouseEvent) => {
    if (this.ownEvent(e)) return;
    const el = e.target as HTMLElement;
    const chip = el.closest?.('.fn');
    if (chip && this.tx.contains(chip)) return this.askNote(chip as HTMLElement);
    const card = el.closest?.('.tx-card');
    if (card && this.tx.contains(card)) {
      const block = this.blockEls().indexOf(card as HTMLElement);
      this.dispatchEvent(new CustomEvent<{ block: number }>('text-embed', { detail: { block }, bubbles: true }));
      return;
    }
    // A tap on a task's checkbox, which is drawn in the item's padding (text.css).
    const li = el.closest?.('li[data-done]') as HTMLElement | null;
    if (li && this.tx.contains(li) && e.clientX < li.getBoundingClientRect().left + parseFloat(getComputedStyle(li).paddingLeft)) {
      const block = this.blockEls().indexOf(li);
      const b = this.model[block];
      if (b?.k !== 'li' || b.done === undefined) return;
      e.preventDefault();
      this.emit([{ op: 'splice', at: block, n: 1, blocks: [{ ...b, done: !b.done }] }], this._sel ?? caret(block, 0), undefined, null);
    }
  };

  private onCopy = (e: ClipboardEvent) => {
    if (this.ownEvent(e)) return;
    const sel = this.whole ? wholeSel(this.model) : (this.readSel() ?? this._sel);
    if (!sel || collapsed(sel) || !e.clipboardData) return;
    e.preventDefault();
    const { text, html } = copyData(this.model, sel);
    e.clipboardData.setData('text/plain', text);
    e.clipboardData.setData('text/html', html);
    if (e.type === 'cut') {
      const d = deleteSel(this.model, sel);
      this.emit(d.ops, d.sel);
    }
  };
  private onPaste = (e: ClipboardEvent) => {
    if (this.ownEvent(e)) return;
    e.preventDefault();
    const dt = e.clipboardData;
    if (dt) this.paste(pasted(dt), this.span());
  };

  private onFocusOut = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (!to || !this.completePop?.contains(to)) this.endComplete();
    if (!to || !this.bubble?.contains(to)) this.bubble?.hide();
  };
  private onCompositionStart = () => {
    this.composing = true;
    this.composeHeld = this.heldAt(this._sel) ? this.held : null;
    this.composingEl = this.blockElOf(document.getSelection()?.anchorNode ?? null);
    this.closePops();
  };
  /** Reads the composed block back and emits one op that brings the model to it. */
  private onCompositionEnd = () => {
    this.composing = false;
    const el = this.composingEl ?? this.blockElOf(document.getSelection()?.anchorNode ?? null);
    this.composingEl = null;
    if (!el) return;
    const i = this.blockEls().indexOf(el);
    const b = this.model[i];
    if (i < 0 || !b || !isWords(b)) return;
    const runs = domToRuns(el);
    let op = runsDiff(i, b.runs, runs);
    // The caret is read against the composed block, which can be longer than the model's.
    const sel = this.readSel(this.model.map((x, k) => (k === i ? { ...b, runs } : x))) ?? caret(i, runLength(runs));
    const held = this.composeHeld;
    this.composeHeld = null;
    // Text composed just after spaces that lost their marks gets those marks, like typed text (typeRuns).
    if (op?.op === 'text' && held?.block === i && op.from === held.to && op.to === held.to) {
      const marked = op.runs.map((r): Run => (isAtomic(r) ? r : { ...r, ...this.fmt }));
      op = typeRuns(this.model, caret(i, held.to), marked, held).ops[0] ?? op;
    }
    this.fresh = i;
    this.armed = !!op;
    if (op) this.emit([op], sel, 'type');
    else {
      this._sel = sel;
      // Write a selection that the host set during the composition.
      if (this.pendingSel && !this.isUpdatePending) this.flushSel();
    }
  };

  /* ---------- commands ---------- */

  /** The linked text around a position, as a selection. Null when the position is not in a link. */
  private linkSpan(pos: Pos): { sel: Sel; href: string } | null {
    const b = this.model[pos.block];
    if (!isWords(b)) return null;
    const hit = (pos.offset > 0 ? runAt(b.runs, pos.offset - 1) : null) ?? runAt(b.runs, pos.offset);
    if (!hit?.run.href) return null;
    return { sel: { anchor: { block: pos.block, offset: hit.start }, focus: { block: pos.block, offset: hit.start + hit.run.t.length } }, href: hit.run.href };
  }

  /** Runs a command: a mark, a kind of block or an insertion. `arg` is a link's address, or an icon's name or an emoji. */
  exec(cmd: Command, arg?: string) {
    const model = this.model;
    const sel = this.current();
    const go = (e: { ops: Op[]; sel: Sel } | null) => e && this.emit(e.ops, e.sel, undefined, 'focus');
    switch (cmd) {
      case 'b':
      case 'i':
      case 'u':
      case 's':
      case 'h':
      case 'c':
        if (collapsed(sel)) {
          const fmt = { ...this.fmt };
          fmt[cmd as Mark] ? delete fmt[cmd as Mark] : (fmt[cmd as Mark] = true);
          this.fmt = fmt;
          this.focus();
          return void this.dispatchEvent(new CustomEvent<Sel | null>('text-select', { detail: sel, bubbles: true }));
        }
        return go(toggleMark(model, sel, cmd as Mark));
      case 'link': {
        const link = collapsed(sel) ? this.linkSpan(sel.anchor) : null;
        if (arg === undefined) return void (this.bubble?.hide(), this.linkPop.ask(this.selRect(link?.sel ?? sel), link?.href ?? ''));
        if (!arg) return go(setMark(model, link?.sel ?? sel, 'href', ''));
        if (link) return go(setMark(model, link.sel, 'href', arg));
        if (collapsed(sel)) return go(insertRuns(model, sel, [{ t: arg, href: arg }]));
        return go(setMark(model, sel, 'href', arg));
      }
      case 'unlink': {
        const link = collapsed(sel) ? this.linkSpan(sel.anchor) : null;
        return go(setMark(model, link?.sel ?? sel, 'href', ''));
      }
      case 'fn': {
        if (!this.notes || this.marksOnly) return;
        // With a selection, the footnote's mark goes after it. The host then opens the note.
        const [, a] = ordered(sel);
        const e = insertRuns(model, { anchor: a, focus: a }, [{ t: '', fn: '' }]);
        const b = model[a.block];
        const nth = isWords(b) ? b.runs.slice(0, runAt(b.runs, a.offset)?.index ?? b.runs.length).filter((r) => r.fn !== undefined).length : 0;
        this.bubble?.hide();
        this.emit(e.ops, e.sel, undefined, null);
        return void this.dispatchEvent(new CustomEvent<NoteAt>('text-note', { detail: { block: a.block, nth }, bubbles: true }));
      }
      case 'icon':
        // An icon's name inserts an icon. An emoji is inserted as text.
        return arg ? go(insertRuns(model, sel, [isIconName(arg) ? { t: '', ic: arg } : { t: arg, ...this.fmt }])) : undefined;
      case 'date':
        return go(insertRuns(model, sel, [{ t: dateString(new Date(), { dateStyle: 'long' }), ...this.fmt }]));
      case 'title':
      case 'h1':
      case 'h2':
      case 'p':
      case 'quote':
      case 'ul':
      case 'ol':
        return go(setKind(model, sel, cmd));
      case 'indent':
      case 'outdent': {
        // In a `doc`, indenting a paragraph makes it a quote, and outdenting a quote makes it a paragraph.
        const kind = kindAt(model, sel);
        if (this.shape === 'doc' && kind === (cmd === 'indent' ? 'p' : 'quote')) return go(setKind(model, sel, cmd === 'indent' ? 'quote' : 'p'));
        return go(shiftItems(model, sel, cmd === 'indent' ? 1 : -1));
      }
      case 'left':
      case 'center':
      case 'right':
      case 'justify':
        return go(align(model, sel, cmd));
    }
  }

  /* ---------- footnotes and links ---------- */

  /** Fires `text-note` for a footnote's mark, so the host opens its note. */
  private askNote(chip: HTMLElement) {
    const el = this.blockElOf(chip);
    if (!el) return;
    const block = this.blockEls().indexOf(el);
    const nth = [...el.querySelectorAll('.fn')].indexOf(chip);
    this.linkPop.hide();
    this.bubble?.hide();
    this.dispatchEvent(new CustomEvent<NoteAt>('text-note', { detail: { block, nth }, bubbles: true }));
  }
  /** Closes the link box and the bubble. Returns whether the link box was open. */
  private closePops(): boolean {
    const open = !!this.linkPop?.shown;
    this.endComplete();
    this.linkPop?.hide();
    this.bubble?.hide();
    return open;
  }
  /** Whether the selection is whole paragraphs, items or headings. */
  private wholeBlocks(sel: Sel): boolean {
    const m = this.model;
    const [a, b] = ordered(sel);
    if (a.offset !== 0 || b.offset < blockLength(m[b.block])) return false;
    for (let i = a.block; i <= b.block; i++) if (!['p', 'li', 'h'].includes(m[i].k) || !isWords(m[i])) return false;
    return true;
  }
  /** Shows the bubble when text is selected and the editor has the focus, and hides it otherwise. */
  private syncBubble() {
    this.syncComplete();
    const bub = this.bubble;
    if (!bub) return;
    // The host may have removed blocks under the selection.
    const sel = this._sel && clampSel(this.model, this._sel);
    const a = document.activeElement;
    const focused = this.hasFocus() || (!!a && bub.contains(a));
    // A DOM selection inside a card belongs to the card.
    const dom = !this.writing && !this.pendingSel ? document.getSelection() : null;
    const inCard = (n: Node | null | undefined) => !!(n && (n instanceof Element ? n : n.parentElement)?.closest('.tx-card'));
    if (this.noBubble || this.composing || !sel || collapsed(sel) || !focused || this.linkPop?.shown || inCard(dom?.anchorNode) || inCard(dom?.focusNode)) return bub.hide();
    // A read-only editor offers only Comment, where the host takes comments.
    const items = contextOf(this.locked ? [COMMENT] : TEXT_COMMANDS, this);
    if (!items.length) return bub.hide();
    bub.items = items;
    bub.reads = this.locked;
    bub.show(() => (this._sel && !collapsed(this._sel) && this.isConnected ? this.selRect(this._sel) : null));
  }
  /** A selection's place on the screen. */
  private selRect(sel: Sel): DOMRect {
    const a = this.domPoint(sel.anchor);
    const f = this.domPoint(sel.focus);
    const r = document.createRange();
    if (a && f) {
      const [s, e] = ordered(sel);
      const sp = this.domPoint(s)!;
      const ep = this.domPoint(e)!;
      r.setStart(sp[0], sp[1]);
      r.setEnd(ep[0], ep[1]);
      const rect = r.getBoundingClientRect();
      if (rect.height || rect.width) return rect;
      // An empty line has no text to measure, so its element is used.
      const line = sp[0] instanceof Element ? sp[0] : sp[0].parentElement;
      if (line) return line.getBoundingClientRect();
    }
    return this.tx.getBoundingClientRect();
  }
  /** Shows the link box when the caret is in a link. */
  private showLink() {
    const s = this._sel;
    const link = s && collapsed(s) ? this.linkSpan(s.anchor) : null;
    if (!link) return void this.linkPop.hide();
    if (this.linkPop.editing) return;
    this.linkPop.show(this.selRect(link.sel), link.href);
  }
  private onLinkSet = (e: CustomEvent<string>) => {
    e.stopPropagation();
    this.exec('link', e.detail);
    // An empty address where there was no link changes nothing, but the focus still returns to the text.
    if (!this.hasFocus()) this.onLinkCancel(e);
  };
  private onLinkRemove = (e: Event) => {
    e.stopPropagation();
    this.exec('unlink');
  };
  /** The address field was cancelled: return the focus and the selection to the text. */
  private onLinkCancel = (e: Event) => {
    e.stopPropagation();
    if (this._sel) this.sel = this._sel;
    else this.focus();
  };

  /* ---------- completing ":word" ---------- */

  /** Whether icons are allowed. A host with `marks-only` or `no-bubble` cannot store them. */
  private get iconsHere(): boolean {
    return !this.marksOnly && !this.noBubble;
  }
  /**
   * The ":word" before the caret: a ":" at the start of the block or after a space, then letters, digits or hyphens.
   * With `mentions`, also an "@", which may follow an opening bracket or quote.
   */
  private trigger(sel: Sel | null): Trigger | null {
    if (!sel || !collapsed(sel)) return null;
    const { block, offset } = sel.focus;
    const b = this.model[block];
    if (!b || !isWords(b)) return null;
    const before = b.runs
      .map((r) => (isAtomic(r) ? '\uFFFC' : r.t))
      .join('')
      .slice(0, offset);
    const m = /(?:^|\s):([A-Za-z0-9][A-Za-z0-9_-]*)$/.exec(before);
    if (m) return { block, start: offset - m[1].length - 1, end: offset, query: m[1].toLowerCase(), sigil: ':' };
    const at = this.mentions.length ? /(?:^|[\s(“"'])@([\p{L}\p{N}.'’-]*)$/u.exec(before) : null;
    return at ? { block, start: offset - at[1].length - 1, end: offset, query: at[1].toLowerCase(), sigil: '@' } : null;
  }
  private completeOpen(): boolean {
    return !!this.completing && !!this.completePop?.shown;
  }
  /** Opens the list after a letter is typed, keeps it while the caret is in the same ":word", and closes it otherwise. */
  private syncComplete() {
    // The text and the caret are not final yet.
    if (this.pendingSel || this.composing) return;
    const tr = this.hasFocus() ? this.trigger(this._sel) : null;
    const same = (a: Trigger | null) => !!a && !!tr && a.block === tr.block && a.start === tr.start;
    const armed = this.armed;
    this.armed = false;
    if (!tr) this.dismissed = null;
    if (!tr || same(this.dismissed) || (!same(this.completing) && !armed)) return this.endComplete();
    if (!this.completing) void loadCompletions().then(() => this.completing && this.showCompletions());
    this.completing = tr;
    this.showCompletions();
  }
  private showCompletions() {
    const pop = this.completePop;
    const tr = this.completing;
    if (!pop || !tr) return;
    const items: Completion[] =
      tr.sigil === '@'
        ? this.mentions
            .filter(
              (p) =>
                !tr.query ||
                `${p.name} ${p.detail ?? ''}`
                  .toLowerCase()
                  .split(/[\s@.]+/)
                  .some((w) => w.startsWith(tr.query)),
            )
            .map((p) => ({ kind: 'mention' as const, value: p.name, name: p.name, ...(p.detail ? { detail: p.detail } : {}) }))
        : completions(tr.query, this.iconsHere);
    if (!items.length) return this.ariaComplete(false);
    void pop.show(this.selRect({ anchor: { block: tr.block, offset: tr.start }, focus: { block: tr.block, offset: tr.end } }), items).then(() => this.ariaComplete(this.completeOpen()));
  }
  private ariaComplete(open: boolean) {
    const tx = this.tx;
    const pop = this.completePop;
    if (!tx) return;
    if (open && pop) {
      if (!pop.shown) return;
      window.addEventListener('keydown', this.onCompleteKey, true);
      tx.setAttribute('aria-autocomplete', 'list');
      tx.setAttribute('aria-controls', pop.uid);
      tx.setAttribute('aria-activedescendant', pop.activeId);
    } else {
      pop?.hide();
      window.removeEventListener('keydown', this.onCompleteKey, true);
      for (const a of ['aria-autocomplete', 'aria-controls', 'aria-activedescendant']) tx.removeAttribute(a);
    }
  }
  private endComplete() {
    this.completing = null;
    this.ariaComplete(false);
  }
  /**
   * The keys while the list is open: Up, Down, Enter, Tab and Escape. They are taken on the window in the capture
   * phase, before a host that moves between cells or rows with them.
   */
  private onCompleteKey = (e: KeyboardEvent) => {
    const pop = this.completePop;
    if (!pop || !this.completeOpen() || e.isComposing || this.composing || e.altKey || e.metaKey || e.ctrlKey) return;
    if (!(e.target instanceof Node) || !this.tx?.contains(e.target)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      pop.move(e.key === 'ArrowDown' ? 1 : -1);
      this.tx.setAttribute('aria-activedescendant', pop.activeId);
    } else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) this.pickCompletion();
    else if (e.key === 'Escape') {
      this.dismissed = this.completing;
      this.endComplete();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** What a choice inserts: an icon, or text with the current marks (an emoji, a person's name). */
  private completed(c: Completion): Run {
    return c.kind === 'icon' ? { t: '', ic: c.value } : { t: c.value, ...this.fmt };
  }
  /** Replaces the ":word" with the chosen row, by default the highlighted one, as one edit. */
  private pickCompletion(c = this.completePop?.current) {
    const tr = this.completing;
    this.endComplete();
    if (!tr || !c) return;
    const r = insertRuns(this.model, { anchor: { block: tr.block, offset: tr.start }, focus: { block: tr.block, offset: tr.end } }, [this.completed(c)]);
    this.emit(r.ops, r.sel, undefined, 'focus');
  }
  private onCompletePick = (e: CustomEvent<Completion>) => {
    e.stopPropagation();
    this.pickCompletion(e.detail);
  };
  private onCompleteCancel = (e: Event) => {
    e.stopPropagation();
    this.dismissed = this.completing;
    this.endComplete();
  };

  /* ---------- drawing ---------- */

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has('blocks')) {
      inherit(changed.get('blocks') as Block[] | undefined, this.blocks, this.fresh);
      this.fresh = -1;
    }
  }
  protected updated(changed: Map<string, unknown>) {
    this.flushSel();
    // New blocks can change the marks in the selection, so the host's bar is told.
    if (changed.has('blocks') && this._sel && this.hasUpdated && changed.get('blocks') !== undefined) {
      this.fmt = this.heldAt(this._sel) ?? marksOf(this.model, this._sel);
      this.dispatchEvent(new CustomEvent<Sel | null>('text-select', { detail: this._sel, bubbles: true }));
    }
    this.syncBubble();
  }

  private words(s: string): unknown[] {
    const out: unknown[] = [];
    s.split('\n').forEach((part, i) => {
      if (i) out.push(html`<br data-nl />`);
      if (part) out.push(part);
    });
    return out;
  }
  private renderRuns(runs: Run[], notes: () => number, ghosts: Ghost[] = []): unknown[] {
    if (ghosts.length) return this.withGhosts(runs, notes, ghosts);
    if (!runs.length) return [html`<br />`];
    const out: unknown[] = runs.map((r) => this.renderRun(r, notes));
    const last = runs[runs.length - 1];
    if (!isAtomic(last) && last.t.endsWith('\n')) out.push(html`<br />`);
    return out;
  }
  /** Draws a run: an icon, a footnote's mark, or text with marks. */
  private renderRun(r: Run, notes: () => number): unknown {
    if (r.ic) {
      // An icon outside the starter set loads the rest of Lucide and is drawn again. A name that no icon has is shown
      // as text.
      const node = iconNamed(r.ic);
      if (!node && !iconsComplete()) void loadIcons();
      return html`<span class="ic ${node ? '' : 'ic-name'}" data-icon=${r.ic} data-atomic contenteditable="false" role="img" aria-label=${r.ic}>${node ? icon(node, 16) : r.ic}</span>`;
    }
    if (r.fn !== undefined) {
      const n = notes();
      return html`<sup class="fn" data-fn=${r.fn} data-atomic contenteditable="false" tabindex="0" role="button" aria-label=${t('common-footnote-n', { n })}>${n}</sup>`;
    }
    let node: unknown = this.words(r.t);
    if (r.c) node = html`<code>${node}</code>`;
    if (r.h) node = html`<mark>${node}</mark>`;
    if (r.s) node = html`<s>${node}</s>`;
    if (r.u) node = html`<u>${node}</u>`;
    if (r.i) node = html`<i>${node}</i>`;
    if (r.b) node = html`<b>${node}</b>`;
    if (r.href) node = html`<a href=${r.href} rel="noopener">${node}</a>`;
    return node;
  }
  /** Draws a ghost, not editable and marked SAID. */
  private ghost(g: Ghost): TemplateResult {
    const inner = g.parts ? g.parts.map((p) => html`<span class=${p.cls ?? nothing} data-ghost=${p.id ?? nothing} title=${p.title ?? nothing} style=${p.style ?? nothing}>${p.text}</span>`) : g.text;
    if (g.block)
      return html`<span class="tx-ghost tx-ghost-block ${g.cls ?? ''}" data-said contenteditable="false" data-ghost=${g.id ?? nothing} title=${g.title ?? nothing} style=${g.style ?? nothing}>${inner}</span>`;
    return g.tag === 'span'
      ? html`<span class="tx-ghost ${g.cls ?? ''}" data-said contenteditable="false" data-ghost=${g.id ?? nothing} title=${g.title ?? nothing} style=${g.style ?? nothing}>${inner}</span>`
      : html`<del class="tx-ghost ${g.cls ?? ''}" data-said contenteditable="false" data-ghost=${g.id ?? nothing} title=${g.title ?? nothing} style=${g.style ?? nothing}>${inner}</del>`;
  }
  /** Draws runs with the ghosts at their offsets, splitting a run where needed. */
  private withGhosts(runs: Run[], notes: () => number, ghosts: Ghost[]): unknown[] {
    const sorted = ghosts
      .filter((g) => !(g.block && g.after))
      .map((g, i) => [g, i] as const)
      .sort(([a, i], [b, j]) => a.offset - b.offset || Number(!!b.block) - Number(!!a.block) || (a.order ?? i) - (b.order ?? j))
      .map(([g]) => g);
    const out: unknown[] = [];
    let g = 0;
    let at = 0;
    const flush = (upTo: number) => {
      while (g < sorted.length && sorted[g].offset <= upTo) out.push(this.ghost(sorted[g++]));
    };
    for (const r of runs) {
      if (isAtomic(r)) {
        flush(at);
        out.push(this.renderRun(r, notes));
        at += 1;
        continue;
      }
      let rest = r.t;
      let from = at;
      while (g < sorted.length && sorted[g].offset < from + rest.length) {
        const cut = Math.max(0, sorted[g].offset - from);
        if (cut) out.push(this.renderRun({ ...r, t: rest.slice(0, cut) }, notes));
        rest = rest.slice(cut);
        from += cut;
        flush(from);
      }
      if (rest) out.push(this.renderRun({ ...r, t: rest }, notes));
      at = from + rest.length;
    }
    flush(Infinity);
    const last = runs.at(-1);
    if (!last || (!isAtomic(last) && last.t.endsWith('\n'))) out.push(html`<br />`);
    for (const g of ghosts) if (g.block && g.after) out.push(this.ghost(g));
    return out;
  }
  private renderCard(b: Block, at: number): TemplateResult {
    const own = this.card?.(b, at);
    // A card holds no text, so its ghosts are drawn at its head.
    const ghosts = this.ghosts?.(at) ?? [];
    if (own && ghosts.length) return html`<div class="tx-card tx-card-own" data-k=${b.k} contenteditable="false" tabindex="0">${ghosts.map((g) => this.ghost(g))}${own}</div>`;
    if (own) return html`<div class="tx-card tx-card-own" data-k=${b.k} contenteditable="false" tabindex="0">${own}</div>`;
    switch (b.k) {
      case 'hr':
        return html`<div class="tx-card" data-k="hr" contenteditable="false" tabindex="0" role="separator"><hr /></div>`;
      case 'table':
        return html`<div class="tx-card" data-k="table" contenteditable="false" tabindex="0" role="group" aria-label=${t('common-table')}><span class="tx-card-kind">${t('common-table')}</span><span class="tx-card-gist">${b.cols.map((c) => c.name).join(' · ')} — ${t('editor-n-rows', { n: b.rows.length })}</span></div>`;
      case 'fence': {
        const def = b.lang ? lookup.appOf(b.lang) : undefined;
        const kind = def ? t('common-noun', { noun: def.noun }) : b.lang ? t('common-app-document', { app: b.lang }) : t('editor-code');
        // A locked document's body is its sealed link, which says nothing to a reader (kit/share/locked.ts).
        const gist = b.lang === 'locked' ? '' : (b.body.split('\n').find((l) => l.trim() && !/^---/.test(l)) ?? '');
        return html`<div class="tx-card" data-k="fence" contenteditable="false" tabindex="0" role="group" aria-label=${kind}><span class="tx-card-kind">${kind}</span><span class="tx-card-gist">${gist.slice(0, 80)}</span></div>`;
      }
      case 'edge':
        return html`<div class="tx-card" data-k="edge" contenteditable="false" tabindex="0" role="group" aria-label=${t('editor-connection')}><span class="tx-card-gist">${b.from} ${b.dir} ${b.to}${b.label ? `: ${b.label}` : ''}</span></div>`;
      default:
        return html`<div class="tx-card" contenteditable="false"></div>`;
    }
  }
  private renderBlock(b: Block, at: number, n: number | undefined, notes: () => number, place?: { pos: number; size: number }): TemplateResult {
    if (!isWords(b)) return this.renderCard(b, at);
    const cls = (b.a?.cls ?? []).filter((c) => c === 'center' || c === 'right' || c === 'justify' || c === 'title').join(' ');
    const inner = this.renderRuns(b.runs, notes, this.ghosts?.(at) ?? []);
    switch (b.k) {
      case 'h':
        if (b.level === 1) return hasClass(b, 'title') ? html`<h1 class="title ${cls}">${inner}</h1>` : html`<h1 class=${cls}>${inner}</h1>`;
        if (b.level === 2) return html`<h2 class=${cls}>${inner}</h2>`;
        if (b.level === 3) return html`<h3 class=${cls}>${inner}</h3>`;
        return html`<h4 class=${cls} data-level=${b.level}>${inner}</h4>`;
      case 'li':
        return html`<li
          role=${place ? 'listitem' : 'none'}
          aria-level=${place ? b.depth + 1 : nothing}
          aria-posinset=${place?.pos ?? nothing}
          aria-setsize=${place?.size ?? nothing}
          class=${cls}
          style=${`--d:${b.depth}`}
          data-n=${n ?? nothing}
          data-done=${b.done === undefined ? nothing : String(b.done)}
        >${b.done === undefined || !place ? nothing : html`<span class="sr-only" data-said contenteditable="false">${b.done ? t('editor-done-lowercase') : t('editor-not-done')} </span>`}${inner}</li>`;
      case 'quote':
        return html`<blockquote class=${cls}>${inner}</blockquote>`;
      default:
        return html`<p class=${cls}>${inner}</p>`;
    }
  }
  render() {
    const model = this.model;
    const numbers = listNumbers();
    let notes = this.noteStart;
    const next = () => ++notes;
    const blank = model.length === 1 && isWords(model[0]) && !model[0].runs.length;
    const locked = this.locked;
    // A `line` is one block, and its host draws any list around it.
    const places = this.shape === 'line' ? [] : listPlaces(model);
    // The blocks are drawn in order, because the numbers and the notes are counted, and then runs of items are put in
    // lists.
    const drawn = model.map((b, i) => this.renderBlock(b, i, numbers(b), next, places[i]));
    const parts: number[][] = [];
    model.forEach((_, i) => (places[i] && places[i - 1] ? parts[parts.length - 1].push(i) : parts.push([i])));
    const part = (p: number[]) =>
      places[p[0]]
        ? html`<div class=${LIST} role="list">${repeat(
            p,
            (i) => keyAt(model[i], i),
            (i) => drawn[i],
          )}</div>`
        : drawn[p[0]];
    // The box keeps white space, so the template must not add any.
    return html`<div
        class="tx ${blank ? 'blank' : ''}"
        contenteditable=${locked ? 'false' : 'true'}
        tabindex=${locked ? '0' : nothing}
        aria-readonly=${locked ? 'true' : nothing}
        role="textbox"
        aria-multiline=${this.shape === 'line' ? 'false' : 'true'}
        aria-label=${this.label || nothing}
        data-placeholder=${this.placeholder || nothing}
        aria-placeholder=${this.placeholder || nothing}
        spellcheck="true"
        autocapitalize="sentences"
        enterkeyhint=${this.shape === 'line' ? 'done' : 'enter'}
        @beforeinput=${this.onBeforeInput}
        @keydown=${this.onKeyDown}
        @focusout=${this.onFocusOut}
        @click=${this.onClick}
        @compositionstart=${this.onCompositionStart}
        @compositionend=${this.onCompositionEnd}
        @copy=${this.onCopy}
        @cut=${this.onCopy}
        @paste=${this.onPaste}
      >${repeat(parts, (p) => (places[p[0]] ? `list${keyAt(model[p[0]], p[0])}` : keyAt(model[p[0]], p[0])), part)}</div>
      <to-link-pop @link-set=${this.onLinkSet} @link-remove=${this.onLinkRemove} @link-cancel=${this.onLinkCancel}></to-link-pop>
      <to-complete @complete-pick=${this.onCompletePick} @complete-cancel=${this.onCompleteCancel}></to-complete>
      <to-context class="tx-bubble" .label=${t('common-format')}></to-context>`;
  }
}
if (!customElements.get('to-text')) customElements.define('to-text', ToText);

declare global {
  interface HTMLElementTagNameMap {
    'to-text': ToText;
  }
}
