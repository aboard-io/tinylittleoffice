/**
 * <to-board-editor>: the Board, the app the library has and the site does not. docs/library.md describes its events,
 * attributes and callbacks.
 *
 * Lanes are columns side by side that scroll sideways. Where the board is narrower than two lanes (a phone, or a page
 * zoomed by a pinch) they stack, so words reflow and the page does not scroll sideways.
 *
 * A title shows its cell's words and is written back as words: 007 typed is stored as "'007", and =1+1 stays text. A
 * rich title column loses its marks when its title is edited.
 *
 * A lane is shaped in place: a double click or a tap on its head shows its width handles, color dots and buttons
 * (`inHand`). Each change is made at once, so leaving the lane saves nothing.
 *
 * Dragging uses pointer events, not HTML5 drag and drop. A mouse carries a card after 6px. A finger must first hold
 * still for a fifth of a second, so a finger that moves at once scrolls the page.
 *
 * `carry-only` lets a reader move cards and change nothing else. Its undo is a history of moves of its own (`backs`),
 * because every operation it reports has to be a move.
 */
import { ArrowDown, ArrowUp, CalendarDays, Copy } from 'lucide';
import { applyAll, COL_NAMES, parse, parseInline, plainText, transform, write, writeInline, type Block, type ColType, type Doc, type Op, type TableBlock } from '../../doc/index.ts';
import { DocElement, type DocPick, type Entry } from '../../kit/core/element.ts';
import { Rows, lastCopied, type RowItem, type RowRange, type RowSpan } from '../../kit/text/rows.ts';
import { UI, icon } from '../../kit/draw/icons.ts';
import { btn, cmdBar, cmdBtn, cmdTool } from '../../kit/ui/bar.ts';
import { caret } from '../../kit/text/textops.ts';
import { choicesOf } from '../../kit/text/columns.ts';
import { clipText, docToHtml, pasted, type Clip } from '../../kit/text/clipboard.ts';
import { drawnIn, runKey } from '../../kit/core/commands.ts';
import { host } from '../../kit/core/host.ts';
import { html, nothing, render, type PropertyDeclarations, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { reveal, scrollerOf } from '../../kit/ui/scroll.ts';
import { t } from '../../kit/core/i18n.ts';
import type { MenuItem, ToMenu } from '../../kit/ui/menu.ts';
import type { TextOps, ToText } from '../../kit/text/text.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import BOARD, { CHOSEN, WORDS } from './commands.ts';
import {
  addCard,
  addLane,
  boardOf,
  cardFieldsOf,
  cardsTable,
  duplicateCards,
  LANE_COLORS,
  LANE_MAX,
  LANE_MIN,
  LANE_REM,
  LANE_SNAP,
  laneRem,
  moveBack,
  moveCard,
  moveCards,
  moveLane,
  laneSum,
  moneyColumn,
  pasteCards,
  removeCard,
  removeCards,
  removeLane,
  renameLane,
  setCells,
  setLaneLook,
  setTitle,
  shapedLook,
  type BoardView,
  type Card,
  type CardField,
  type Field,
  type Lane,
  type LaneLook,
  type ShownField,
} from './model.ts';
import { dayShort, hueOf, initials, moneyShort } from './fields.ts';
import { columnNames } from './words.ts';
import '../../kit/text/text.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/context.ts';
import '../../kit/ui/dialog.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import './style.css';

export const tag = 'to-board-editor';

/** The detail of "docpick" for a card: the table's block and the card's row in it. */
export type PickedCard = { at: number; row: number };
/**
 * The board's events before a lane changes, each bubbling and cancelable. Positions count the named lanes. A page
 * calls `preventDefault()` to refuse the change or to make it itself.
 */
/** A lane's kind, from the page's `laneTone`. Any other name is drawn as `data-tone`, for the page's own rules. */
export type LaneTone = 'won' | 'lost' | 'neutral' | (string & {});
/**
 * A card's look beyond its fields, from the page's `cardLook`. `tone` is one of `LANE_COLORS` or a name of the page's
 * own, drawn as `data-tone`. `icon` is a picture's address, drawn before the title and hidden when it does not load.
 */
export interface CardLook {
  tone?: string | null;
  icon?: string | null;
}
/** The palette's colors for a lane's dots, as `--to-board-tone` in style.css has them in the light theme. */
const SWATCHES: Record<string, string> = {
  blue: 'hsl(220 70% 48%)',
  green: 'hsl(145 55% 38%)',
  amber: 'hsl(38 85% 46%)',
  red: 'hsl(0 70% 50%)',
  violet: 'hsl(270 60% 52%)',
  teal: 'hsl(175 60% 34%)',
  gray: 'hsl(220 8% 50%)',
};
/** The palette's color names, translated: the suite's words where it has them, the Board's for the rest. */
const COLOR_NAMES: Record<string, () => string> = {
  blue: () => t('common-blue'),
  green: () => t('common-green'),
  amber: () => t('board-amber'),
  red: () => t('common-red'),
  violet: () => t('board-violet'),
  teal: () => t('board-teal'),
  gray: () => t('board-gray'),
};
/** Two taps within this distance (CSS px) and time (ms) are a double tap. */
const TAP_PX = 24;
const TAP_MS = 400;
/** The side of a lane a handle is on, in the direction the language runs. */
type Edge = 'start' | 'end';
/** The step of Narrow lane and Widen lane, in rem. */
const STEP_REM = 2;
const KEY_REM = 1;
/** The commands drawn as buttons on the head of the lane being shaped (commands.ts). */
const HAND_TOOLS = ['board.lane.left', 'board.lane.right', 'board.lane.card', 'board.lane.delete'];
/** The root's rem in CSS px. The board's container query measures by it. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
export interface LaneEvents {
  lanerename: { from: string; to: string };
  laneadd: { name: string; at: number };
  lanemove: { name: string; from: number; to: number };
  lanedelete: { name: string; cards: number };
  /** `look` is the whole look the lane would then have. A field left out is unset; the width is in rem. */
  lanelook: { name: string; look: LaneLook };
}
export type LaneEvent<K extends keyof LaneEvents = keyof LaneEvents> = CustomEvent<LaneEvents[K]>;
/**
 * The selection when an edit began, kept in the history entry: cards chosen whole, or the caret in a card's title.
 */
type Mark = { range: RowRange<number> } | { row: number; offset: number };
/** Where a carried card would land: `pos` is its place among the lane's other cards. */
interface Over {
  lane: number;
  pos: number;
}
/**
 * A card open in its dialog. `touched` holds the columns the person changed, and Done writes only those, so an edit
 * synced to another field while the dialog was open is kept.
 */
interface Opened {
  row: number;
  values: Record<number, string>;
  touched: Set<number>;
  lane: string;
  rich: Map<number, Block>;
  back: 'rows' | number | 'end';
}
/**
 * Pointer thresholds, in CSS px and ms: how far a mouse and a finger move before a drag, how long a finger holds
 * before it may carry a card and before it chooses it, how near an edge scrolling starts, and its top speed.
 */
const SLOP = 6;
const TOUCH_SLOP = 8;
const PRESS = 200;
const HOLD = 500;
const EDGE = 48;
const SPEED = 18;
/**
 * A press on a card (`row`) or on a lane's head (`lane`, with row -1). `armed` is set once it may carry something.
 */
interface Press {
  id: number;
  x: number;
  y: number;
  row: number;
  lane: number;
  touch: boolean;
  armed: boolean;
  moved: boolean;
  held: boolean;
  timers: number[];
}
/** The on-screen keyboard a field asks for, by column type. */
const KEYBOARD: Partial<Record<ColType, string>> = { number: 'decimal', money: 'decimal', percent: 'decimal', date: 'numeric' };
/** Events refused on a carry-only board before anything handles them. */
const UNCHANGED = ['beforeinput', 'paste', 'cut', 'drop', 'dragstart'];
/**
 * An undo step of a carry-only board: the operations to apply to the board as it is, and the selection before the
 * move.
 */
interface Step {
  ops: Op[];
  mark?: unknown;
}
/**
 * Two sets of operations made on the same board, each rewritten to apply after the other (the kernel's `transform`).
 * Throws where they conflict, or where the other set removed what a step moves.
 */
function cross(mine: Op[], theirs: Op[]): [Op[], Op[]] {
  const passed: Op[] = [];
  for (const op of theirs) {
    let t: Op | null = op;
    const next: Op[] = [];
    for (const p of mine) {
      if (!t) {
        next.push(p);
        continue;
      }
      const moved = transform(p, t, 'right');
      t = transform(t, p, 'left');
      if (!moved) throw new RangeError('a move another took away');
      next.push(moved);
    }
    mine = next;
    if (t) passed.push(t);
  }
  return [mine, passed];
}
/**
 * A stack of steps rewritten to apply after someone else's operations, top first, because each step applies to the
 * board the steps above it leave.
 */
function carried(stack: Step[], theirs: Op[]): Step[] {
  const out = [...stack];
  for (let i = out.length - 1; i >= 0 && theirs.length; i--) {
    const [ops, passed] = cross(out[i].ops, theirs);
    out[i] = { ...out[i], ops };
    theirs = passed;
  }
  return out;
}
/** A checkbox cell that is ticked, by the same rule as the kernel's formulas. */
const TICKED = /^(x|y|yes|true|1|done|☑|✓|✔)$/i;
let boards = 0;

const words = (b: Block[]): string =>
  b
    .map((x) => ('runs' in x ? plainText(x.runs) : ''))
    .join(' ')
    .replace(/\n/g, ' ');
const plainBlock = (s: string): Block => ({ k: 'p', runs: s ? [{ t: s }] : [] });
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

export class ToBoardEditor extends DocElement<BoardView> {
  static properties: PropertyDeclarations = {
    pickable: { type: Boolean, reflect: true },
    carryOnly: { type: Boolean, attribute: 'carry-only', reflect: true },
    cur: { state: true },
    over: { state: true },
    ownLanes: { type: Boolean, attribute: 'own-lanes', reflect: true },
    cardFields: { attribute: false },
    laneTone: { attribute: false },
    laneLook: { attribute: false },
    cardLook: { attribute: false },
    carrying: { state: true },
    carryingLane: { state: true },
    overLane: { state: true },
    lifting: { state: true },
    inHand: { state: true },
    shaped: { state: true },
    opened: { state: true },
    renaming: { state: true },
    laneError: { state: true },
  };
  /** The attribute `pickable`: activating a card fires "docpick" while the board can still be edited. */
  declare pickable: boolean;
  /** The attribute `carry-only`: cards can be moved and nothing else changed. */
  declare carryOnly: boolean;
  /** The attribute `own-lanes`: the board only reports changes to lanes, and the page makes them. */
  declare ownLanes: boolean;
  /**
   * The fields a card shows, in order (model.ts `CardField`). Null, the default, picks them from the columns' types;
   * [] shows the title alone.
   */
  declare cardFields: CardField[] | null;
  /** Gives a lane's kind from its name. Null for none. */
  declare laneTone: ((name: string) => LaneTone | null | undefined) | null;
  /** Gives a lane's look from its name. Each field it sets overrides the document's `lane-looks:`. */
  declare laneLook: ((name: string) => LaneLook | null | undefined) | null;
  /** Gives a card's tone and icon. */
  declare cardLook: ((card: Card) => CardLook | null | undefined) | null;
  /** The index of the lane being dragged, or -1. */
  declare carryingLane: number;
  /** Where the dragged lane would land, among the other named lanes. */
  declare overLane: number | null;
  /** The row of the card a finger or pen has held long enough to carry, or -1. */
  declare lifting: number;
  /** The index of the lane whose name is being edited, or -1. */
  declare renaming: number;
  /** Why the typed name was refused, shown under it. */
  declare laneError: string;
  /** The lane `laneError` is about. */
  private errorAt = -1;
  /** The row of the card with the caret, or -1. */
  declare cur: number;
  /** The index of the lane with the caret, in its name or a card, or -1. */
  curLane = -1;
  /** The row of the card being dragged, or -1. */
  declare carrying: number;
  declare over: Over | null;
  /** The name of the lane being shaped, or ''. */
  declare inHand: string;
  /** The width and fold a handle's drag shows before it is released. */
  declare shaped: { width: number; collapsed: boolean } | null;
  /** The handle being dragged: where it was pressed, and the lane's width then in rem. */
  private grip: { id: number; edge: Edge; x: number; from: number; folded: boolean } | null = null;
  declare opened: Opened | null;
  private readonly uid = `to-board-${++boards}`;
  /** Where the card moved by the dialog's Done landed, so the focus can follow it. */
  private landed: number | null = null;
  /** The dragged card's or lane's picture under the pointer, on the page's body. */
  private ghost: HTMLElement | null = null;
  /**
   * A title or a lane's name as it is being typed, where the document does not hold it yet: a trailing space, or a
   * name not confirmed.
   */
  private drafts = new Map<string, Block>();
  private ones = new WeakMap<Block, Block[]>();
  private press: Press | null = null;
  /** A finger's last tap on a lane's name, to detect a double tap. */
  private tapped: { lane: number; x: number; y: number; at: number } | null = null;
  private point = { x: 0, y: 0 };
  private scrolling = 0;
  /** Set when a drag ends or a hold chooses a card: the click that follows is not a tap. */
  private dragged = false;
  /**
   * The undo and redo stacks of a carry-only board, moves only. DocElement's own history still records every move and
   * takes over when the board stops being carry-only.
   */
  private backs: Step[] = [];
  private agains: Step[] = [];
  /**
   * Cards chosen whole: their keys, the bar under them and the clipboard. Dragging a card is the board's own code,
   * because it crosses lanes.
   */
  readonly rows = new Rows<number>(this, {
    rows: () => this.rowItems(),
    box: () => this.querySelector<HTMLElement>('.board'),
    // Matches nothing: a card is dragged from anywhere on it.
    handle: '[data-board-handle]',
    label: t('board-chosen-cards'),
    contextClass: 'board-context',
    current: () => (this.cardAt(this.cur) ? this.cur : null),
    edit: (row, offset) => void this.focusTitle(row, offset),
    remove: (_s, ids) => void (this.carryOnly || this.deleteCards(ids)),
    canMove: (s, by) => !!this.runMove(s, by),
    move: (s, by) => this.moveRun(s, by),
    duplicate: (s): RowRange<number> | null => (this.carryOnly ? this.rows.range : this.duplicateRun(s)),
    copy: (s) => this.clip(s),
    paste: (data, s) => void (this.carryOnly || this.pasteData(data, s)),
    extra: () => drawnIn(CHOSEN, 'context', this),
  });

  constructor() {
    super();
    this.pickable = false;
    this.carryOnly = false;
    this.ownLanes = false;
    this.cardFields = null;
    this.laneTone = null;
    this.laneLook = null;
    this.cardLook = null;
    this.cur = -1;
    this.carrying = -1;
    this.carryingLane = -1;
    this.overLane = null;
    this.lifting = -1;
    this.renaming = -1;
    this.laneError = '';
    this.over = null;
    this.inHand = '';
    this.shaped = null;
    this.opened = null;
  }
  connectedCallback() {
    super.connectedCallback();
    // Captured first, so that a click that ends a drag or a hold is not handled as a pick or a choice.
    this.addEventListener('click', this.onClickAfter, true);
    this.addEventListener('pointerdown', this.down);
    this.addEventListener('pointermove', this.move);
    this.addEventListener('pointerup', this.up);
    this.addEventListener('pointercancel', this.stop);
    this.addEventListener('mousedown', this.onMouseDown);
    this.addEventListener('contextmenu', this.onContextMenu);
    // Not passive, so that a finger carrying a card can stop the page from scrolling.
    this.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.addEventListener('keydown', this.onKey);
    // Captured, so that Escape during a drag cancels it before anything else handles the key.
    this.addEventListener('keydown', this.onEscape, true);
    // Captured, before a title's own editor handles a paste.
    this.addEventListener('paste', this.onPaste, true);
    this.addEventListener('focusout', this.onFocusOut);
    // Captured, before the card, its title or the rows controller handles it.
    for (const type of ['click', 'keydown']) this.addEventListener(type, this.onPickCard, true);
    // Captured, before the rows controller, which drops the selection after any Delete.
    this.addEventListener('keydown', this.onKept, true);
    // On the window, before the rows controller, which listens for the clipboard on the document.
    for (const type of UNCHANGED) window.addEventListener(type, this.onUnchanged, true);
    for (const type of ['docundo', 'docredo']) this.addEventListener(type, this.onHistory, true);
    // A press or the focus outside the lane being shaped ends its shaping.
    for (const type of ['pointerdown', 'focusin']) document.addEventListener(type, this.onAway, true);
    this.addEventListener('keydown', this.onHandKey, true);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this.onClickAfter, true);
    this.removeEventListener('pointerdown', this.down);
    this.removeEventListener('pointermove', this.move);
    this.removeEventListener('pointerup', this.up);
    this.removeEventListener('pointercancel', this.stop);
    this.removeEventListener('mousedown', this.onMouseDown);
    this.removeEventListener('contextmenu', this.onContextMenu);
    this.removeEventListener('touchmove', this.onTouchMove);
    this.removeEventListener('keydown', this.onKey);
    this.removeEventListener('keydown', this.onEscape, true);
    this.removeEventListener('paste', this.onPaste, true);
    this.removeEventListener('focusout', this.onFocusOut);
    for (const type of ['click', 'keydown']) this.removeEventListener(type, this.onPickCard, true);
    this.removeEventListener('keydown', this.onKept, true);
    for (const type of UNCHANGED) window.removeEventListener(type, this.onUnchanged, true);
    for (const type of ['docundo', 'docredo']) this.removeEventListener(type, this.onHistory, true);
    for (const type of ['pointerdown', 'focusin']) document.removeEventListener(type, this.onAway, true);
    this.removeEventListener('keydown', this.onHandKey, true);
    this.stop();
  }

  protected read(doc: Doc): BoardView {
    return boardOf(doc);
  }

  /* ---------- undo: the caret or the chosen cards come back ---------- */

  private mark(): Mark | undefined {
    const r = this.rows.range;
    if (r) return { range: { ...r } };
    return this.cardAt(this.cur) ? { row: this.cur, offset: this.caretIn(this.cur) } : undefined;
  }
  /** Records the selection with every edit. A carry-only board writes nothing here; its moves go through `moved`. */
  edit(ops: Op[], key?: string, mark?: unknown) {
    if (this.carryOnly) return;
    super.edit(ops, key, mark ?? this.mark());
  }
  /** Moves one or more cards. This is the only edit a carry-only board writes, and it records how to undo it. */
  private moved(ops: Op[], mark?: unknown) {
    if (!ops.length || this.readOnly) return;
    const m = mark ?? this.mark();
    if (this.carryOnly) {
      this.backs.push({ ops: moveBack(this.doc, ops), mark: m });
      if (this.backs.length > 500) this.backs.shift();
      this.agains = [];
    }
    super.edit(ops, undefined, m);
  }
  protected willUpdate(changed: PropertyValues) {
    // A document from outside, or a change of `carryOnly`, clears the history of moves.
    if ((changed.has('value') && !this.ours(this.value)) || changed.has('carryOnly')) [this.backs, this.agains] = [[], []];
    super.willUpdate(changed);
    // `carryOnly` makes the titles read-only, as DocElement does for `readOnly`.
    if (changed.has('carryOnly') && this.hasUpdated) for (const x of this.querySelectorAll<ToText>('to-text')) x.requestUpdate();
  }
  /**
   * On a carry-only board, undo and redo use the board's own stacks and are handled before DocElement sees them.
   * Changes made before it became carry-only cannot be undone. Undo restores the selection; redo puts the caret in
   * the moved card.
   */
  private onHistory = (e: Event) => {
    if (!this.carryOnly) return;
    e.stopImmediatePropagation();
    const redo = e.type === 'docredo';
    const step = (redo ? this.agains : this.backs).pop();
    if (!step || this.readOnly) return;
    e.preventDefault();
    (redo ? this.backs : this.agains).push({ ops: moveBack(this.doc, step.ops), mark: step.mark });
    super.edit(step.ops, undefined, step.mark);
    if (!redo) return this.undone({ ops: step.ops, inverse: [], at: 0, mark: step.mark }, false);
    this.rows.release();
    const put = [...step.ops].reverse().find((o) => o.op === 'rows' && !!o.rows) ?? step.ops.find((o) => o.op === 'cells');
    if (put && (put.op === 'rows' || put.op === 'cells') && this.cardAt(put.r)) void this.focusTitle(put.r, 'end');
  };
  /** Rewrites the history of moves after someone else's operations, and clears it on a conflict. */
  protected followed(ops: Op[]) {
    try {
      this.backs = carried(this.backs, ops);
      this.agains = carried(this.agains, ops);
    } catch {
      [this.backs, this.agains] = [[], []];
    }
  }
  /**
   * On a carry-only board, refuses typing, paste, cut and drop anywhere on it or in its dialog. It also refuses the
   * clipboard when cards are chosen and the focus is on the body, where the rows controller would take it.
   */
  private onUnchanged = (e: Event) => {
    if (!this.carryOnly) return;
    const el = e.target;
    // With `own-lanes` a lane's name can still be typed; the page makes the change.
    if (e.type === 'beforeinput' && el instanceof Element && el.closest('.board-head.renaming')) return;
    const page = el === document.body || el === document.documentElement;
    if (!(el instanceof Node && this.contains(el)) && !(page && this.rows.range)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** On a carry-only board Delete and Backspace do nothing to chosen cards, which stay chosen. */
  private onKept = (e: KeyboardEvent) => {
    if (!this.carryOnly || !this.rows.range || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
    if ((e.composedPath()[0] as HTMLElement).closest?.('to-text, input, textarea, select, [popover], dialog')) return;
    e.preventDefault();
  };
  /**
   * After an undo the selection from before the edit comes back. After a redo, or without one, the caret goes to the
   * first card the change touched.
   */
  protected undone(entry: Entry, redo: boolean) {
    this.rows.release();
    const m = entry.mark as Mark | undefined;
    if (m && !redo && 'range' in m) {
      if (this.cardAt(m.range.anchor) && this.cardAt(m.range.focus)) return void this.updateComplete.then(() => this.rows.select(m.range));
    } else if (m && !redo && 'row' in m && this.cardAt(m.row)) return void this.focusTitle(m.row, m.offset);
    const op = entry.ops.find((o) => o.op === 'rows' || o.op === 'cells');
    const r = op && (op.op === 'rows' || op.op === 'cells') ? op.r : 0;
    const cards = [...this.view.cards].sort((a, b) => a.row - b.row);
    const card = cards.find((c) => c.row >= r) ?? cards[cards.length - 1];
    if (card) void this.focusTitle(card.row, 'end');
  }

  /* ---------- finding things ---------- */

  cardAt(row: number): Card | undefined {
    return row < 0 ? undefined : this.view.cards.find((c) => c.row === row);
  }
  private laneOf(card: Card): Lane {
    return this.view.lanes[card.lane];
  }
  private placeOf(card: Card): number {
    return this.laneOf(card).cards.indexOf(card);
  }
  private titleBox(row: number): ToText | null {
    return this.querySelector<ToText>(`.board-card[data-row="${row}"] to-text`);
  }
  /** The caret's offset in a card's title, or the title's length. */
  private caretIn(row: number): number {
    const x = this.titleBox(row);
    return x?.sel ? x.sel.focus.offset : words(x?.blocks ?? []).length;
  }
  /** A title for its editor. The draft is used while it reads the same as the card shows. */
  private titleBlocks(c: Card): Block[] {
    const key = `card:${c.row}`;
    let b = this.drafts.get(key);
    if (!b || flat(words([b])) !== c.title) this.drafts.set(key, (b = plainBlock(c.title)));
    return this.one(b);
  }
  /** A lane's name for its editor: the draft while it is being typed. */
  private laneBlocks(l: Lane): Block[] {
    const key = `lane:${l.name}`;
    let b = this.drafts.get(key);
    if (!b) this.drafts.set(key, (b = plainBlock(l.name)));
    return this.one(b);
  }
  private one(b: Block): Block[] {
    let a = this.ones.get(b);
    if (!a) this.ones.set(b, (a = [b]));
    return a;
  }

  /** Where editing starts: the end of the first card's title, or the first lane's name. Does not scroll the page. */
  async focusFirst() {
    await this.updateComplete;
    const first = this.view.cards[0];
    if (first) return this.focusTitle(first.row, 'end', false);
    if (!this.view.lanes.length) return this.querySelector<HTMLElement>('to-insert button')?.focus({ preventScroll: true });
    return this.focusLane(0, false, false);
  }
  /** Focuses a card's title once it is drawn. */
  async focusTitle(row: number, offset: number | 'end' = 'end', show = true) {
    this.cur = row;
    await this.updateComplete;
    const x = this.titleBox(row);
    if (!x) return;
    await x.updateComplete;
    const n = words(x.blocks).length;
    x.sel = caret(0, offset === 'end' ? n : Math.min(offset, n));
    if (show) reveal(x.closest('.board-card'), { inline: true });
  }
  /** Focuses a lane's name once it is drawn. With `rename` it is a field with its words selected. */
  async focusLane(i: number, rename = false, show = true) {
    this.curLane = i;
    if (rename) [this.renaming, this.laneError] = [i, ''];
    await this.updateComplete;
    const x = this.querySelector<ToText>(`.board-lane[data-lane="${i}"] .board-lane-name`);
    if (!x) return;
    await x.updateComplete;
    if (rename) {
      const n = words(x.blocks).length;
      x.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: n } };
    } else x.tx.focus({ preventScroll: true });
    if (show) reveal(x, { inline: true });
  }

  /* ---------- a card's title ---------- */

  private onTitleOps(e: CustomEvent<TextOps>, c: Card) {
    e.stopPropagation();
    const { ops, kind, before } = e.detail;
    const key = `card:${c.row}`;
    // A title is one line of plain text, so the result of the operations is read back as words.
    const now = words(applyAll({ head: {}, blocks: this.titleBlocks(c) }, ops).blocks);
    this.drafts.set(key, plainBlock(now));
    this.edit(setTitle(this.doc, c.row, now, columnNames()), kind ? key : undefined, { row: c.row, offset: before ? before.focus.offset : 0 });
    this.requestUpdate();
  }
  /** Enter in a title: a new card below at its end, a new card above at its start, and a split in the middle. */
  private onEnter(c: Card) {
    const lane = this.laneOf(c);
    const at = this.placeOf(c);
    const text = words(this.titleBlocks(c));
    const offset = this.caretIn(c.row);
    // One empty card at the end of a lane is enough.
    if (!flat(text) && at === lane.cards.length - 1) return;
    if (offset === 0 && flat(text)) {
      this.edit(addCard(this.doc, lane.name, '', at, columnNames()));
      return void this.focusTitle(this.view.lanes[c.lane].cards[at + 1]?.row ?? c.row, 0);
    }
    const head = setTitle(this.doc, c.row, text.slice(0, offset), columnNames());
    const ops = [...head, ...addCard(applyAll(this.doc, head), lane.name, text.slice(offset), at + 1, columnNames())];
    this.edit(ops);
    const made = this.view.lanes.find((l) => l.name === lane.name)?.cards[at + 1];
    if (made) void this.focusTitle(made.row, 0);
  }
  /**
   * Backspace at the start of a title, or Delete at its end. Backspace removes an empty card or joins the card to the
   * one before. Delete joins the next card in. A card that has other fields is not joined, because they would be
   * lost.
   */
  private onExit(c: Card, dir: 'back' | 'forward') {
    const lane = this.laneOf(c);
    const at = this.placeOf(c);
    const mine = words(this.titleBlocks(c));
    if (dir === 'back' && !flat(mine) && !c.fields.length) {
      this.edit(removeCard(this.doc, c.row));
      const left = this.view.lanes.find((l) => l.name === lane.name)?.cards ?? [];
      const to = left[Math.max(0, at - 1)];
      if (to) return void this.focusTitle(to.row, at > 0 ? 'end' : 0);
      return void this.focusLane(this.view.lanes.findIndex((l) => l.name === lane.name));
    }
    const [into, gone] = dir === 'back' ? [lane.cards[at - 1], c] : [c, lane.cards[at + 1]];
    if (!into || !gone || gone.fields.length) return;
    const first = into === c ? mine : into.title;
    const second = gone === c ? mine : gone.title;
    const ops = [...setTitle(this.doc, into.row, first + second, columnNames())];
    const all = [...ops, ...removeCard(applyAll(this.doc, ops), gone.row)];
    this.edit(all);
    const row = into.row < gone.row ? into.row : into.row - 1;
    void this.focusTitle(row, first.length);
  }

  /* ---------- the keys in a title (commands.ts) ---------- */

  /** The card whose title received the key, while its command runs. */
  here: Card | null = null;
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const target = e.composedPath()[0] as HTMLElement;
    if (target.closest?.('[popover], dialog')) return;
    // Only the board's own keys for chosen cards. The rows controller has the others.
    if (this.rows.range && !target.closest?.('to-text')) return void runKey(e, CHOSEN, this);
    const box = target.closest?.<HTMLElement>('.board-card');
    if (!box || !target.closest('to-text')) return;
    const card = this.cardAt(Number(box.dataset.row));
    if (!card) return;
    this.here = card;
    try {
      runKey(e, WORDS, this);
    } finally {
      this.here = null;
    }
  };
  /** The lane an arrow key points to: -1 the one before, 1 the one after. Mirrored right to left. */
  sideOf(key: string): -1 | 1 {
    const rtl = getComputedStyle(this).direction === 'rtl';
    return key.endsWith('Left') !== rtl ? -1 : 1;
  }
  /**
   * Left at a title's start or Right at its end: to the card at the same place in the next lane, or that lane's last
   * card, or its name. Elsewhere the arrow moves the caret.
   */
  besideCard(c: Card, side: -1 | 1): boolean {
    const x = this.titleBox(c.row);
    const s = x?.sel;
    const lane = this.view.lanes[c.lane + side];
    if (!x || !s || !lane || s.anchor.offset !== s.focus.offset || s.focus.offset !== (side < 0 ? 0 : words(x.blocks).length)) return false;
    const to = lane.cards[Math.min(this.placeOf(c), lane.cards.length - 1)];
    if (to) void this.focusTitle(to.row, side < 0 ? 'end' : 0);
    else void this.focusLane(c.lane + side);
    return true;
  }
  /** Up and Down in a title: to the card before or after, at the same offset. */
  stepCard(c: Card, by: -1 | 1): boolean {
    const to = this.laneOf(c).cards[this.placeOf(c) + by];
    if (!to) return false;
    void this.focusTitle(to.row, this.caretIn(c.row));
    return true;
  }
  /** Alt+Up/Down: moves the card past its neighbor. */
  moveOne(c: Card, by: -1 | 1): boolean {
    const lane = this.laneOf(c);
    const to = this.placeOf(c) + by;
    if (to < 0 || to >= lane.cards.length) return true;
    this.carry(c, c.lane, to);
    return true;
  }
  /** Mod+Alt+Left/Right: moves the card to the end of the lane beside it. */
  carryOne(c: Card, side: -1 | 1): boolean {
    const to = this.view.lanes[c.lane + side];
    if (to) this.carry(c, c.lane + side, to.cards.length);
    return true;
  }
  /** Mod+D: duplicates the card below it. */
  duplicateOne(c: Card): boolean {
    if (this.carryOnly) return true;
    const offset = this.caretIn(c.row);
    const at = this.placeOf(c);
    const name = this.laneOf(c).name;
    this.edit(duplicateCards(this.doc, [c.row]));
    const copy = this.view.lanes.find((l) => l.name === name)?.cards[at + 1];
    if (copy) void this.focusTitle(copy.row, offset);
    return true;
  }
  /** Moves a card into a lane, at place `pos` among its other cards. */
  private carry(c: Card, lane: number, pos: number, focus = true) {
    const name = this.view.lanes[lane]?.name;
    if (name === undefined) return;
    const offset = this.cur === c.row ? this.caretIn(c.row) : 'end';
    const ops = moveCard(this.doc, c.row, name, pos);
    if (!ops.length) return;
    this.moved(ops);
    const moved = this.view.lanes.find((l) => l.name === name)?.cards[pos];
    if (moved && focus) void this.focusTitle(moved.row, offset);
  }

  /* ---------- a lane's name ---------- */

  /**
   * Fires a lane event. True when the board should make the change: the page did not refuse it, does not make the
   * changes itself (`own-lanes`), and the board is not carry-only.
   */
  private tell<K extends keyof LaneEvents>(type: K, detail: LaneEvents[K]): boolean {
    const go = this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true, cancelable: true }));
    return go && !this.ownLanes && !this.carryOnly;
  }
  /** Whether lanes can be changed. On a carry-only board they can when the page makes the changes. */
  get lanesChange(): boolean {
    return !this.readOnly && (!this.carryOnly || this.ownLanes);
  }
  private onLaneOps(e: CustomEvent<TextOps>, l: Lane) {
    e.stopPropagation();
    // The name is a draft until it is confirmed, so the cards do not hold a half-typed name.
    this.drafts.set(`lane:${l.name}`, plainBlock(words(applyAll({ head: {}, blocks: this.laneBlocks(l) }, e.detail.ops).blocks)));
    this.laneError = '';
    this.requestUpdate();
  }
  /** Makes a lane's name a field with its words selected. Public, for a page's own control. */
  startRename(i: number) {
    const l = this.view.lanes[i];
    // A collapsed lane has no name to type in, so open it first.
    if (!this.lanesChange || !l || this.lookOf(l).collapsed) return;
    void this.focusLane(i, true);
  }
  /**
   * Confirms a lane's name (Enter, or the focus leaving). An empty name or another lane's is refused with a message:
   * with `stay` the field stays open, otherwise the old name comes back. Returns whether renaming ended.
   */
  private keepLane(i: number, stay: boolean): boolean {
    const l = this.view.lanes[i];
    if (!l || this.renaming !== i) return true;
    const key = `lane:${l.name}`;
    const typed = this.drafts.get(key);
    const name = typed ? flat(words([typed])) : l.name;
    const refused = !name ? t('board-lane-needs-a-name') : name !== l.name && this.view.lanes.some((x) => x.name === name) ? t('board-lane-name-taken', { lane: name }) : '';
    this.errorAt = i;
    if (refused && stay) {
      this.laneError = refused;
      return false;
    }
    this.drafts.delete(key);
    [this.renaming, this.laneError] = [-1, refused];
    // Follow the lane being shaped to its new name.
    if (!refused && this.inHand === l.name) this.inHand = name;
    if (!refused && name !== l.name && this.tell('lanerename', { from: l.name, to: name })) this.edit(renameLane(this.doc, l.name, name));
    this.requestUpdate();
    return true;
  }
  /** Escape in a lane's name: the old name comes back. */
  private resetLane(e: Event, l: Lane, i: number) {
    e.stopPropagation();
    e.preventDefault();
    if (this.renaming !== i) return;
    this.drafts.delete(`lane:${l.name}`);
    [this.renaming, this.laneError] = [-1, ''];
    void this.focusLane(i);
  }
  /** Enter in a lane's name: focuses the name again when it was accepted, even if the lane moved. */
  private laneEnter(l: Lane, i: number) {
    if (this.renaming !== i) return this.startRename(i);
    const from = l.name;
    if (!this.keepLane(i, true)) return;
    const typed = this.view.lanes.findIndex((x) => x.name === from);
    void this.focusLane(typed >= 0 ? typed : i);
  }
  /** Keys on a lane's name: Enter or F2 rename it, Down goes to its first card. */
  private laneKey(e: KeyboardEvent, i: number) {
    if (this.renaming === i || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented) return;
    if (!(e.target as HTMLElement).closest?.('.board-lane-name')) return;
    if (e.key === 'Enter' || e.key === 'F2') {
      if (!this.lanesChange) return;
      e.preventDefault();
      e.stopPropagation();
      this.startRename(i);
    } else if (e.key === 'ArrowDown' && this.view.lanes[i]?.cards[0]) {
      e.preventDefault();
      void this.focusTitle(this.view.lanes[i].cards[0].row, 'end');
    }
  }
  /** A double tap on a lane's name renames it. */
  private laneTap(e: PointerEvent, i: number) {
    if (e.pointerType === 'mouse' || this.renaming === i || !this.lanesChange) return;
    const now = performance.now();
    const was = this.tapped;
    this.tapped = { lane: i, x: e.clientX, y: e.clientY, at: now };
    if (was && was.lane === i && now - was.at < TAP_MS && Math.hypot(e.clientX - was.x, e.clientY - was.y) < TAP_PX) {
      this.tapped = null;
      this.startRename(i);
    }
  }
  /** How to rename a lane on this device, for the name's tooltip. */
  private renameHint(): string {
    const touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
    return touch ? t('board-double-tap-to-rename') : t('board-double-click-to-rename');
  }

  private onFocusOut = (e: FocusEvent) => {
    const from = (e.target as HTMLElement).closest?.('.board-lane-name');
    const i = from ? Number(from.closest<HTMLElement>('.board-lane')!.dataset.lane) : -1;
    if (i >= 0 && i === this.renaming && !(e.relatedTarget instanceof Node && from!.contains(e.relatedTarget))) this.keepLane(i, false);
    const to = e.relatedTarget as Node | null;
    if (!to || !this.contains(to)) this.cur = -1;
  };

  /* ---------- the bar and a lane's own ---------- */

  /** Insert ▾ Card: an empty card after the current one, or at the end of the current lane or the first. */
  insertCard() {
    const s = this.rows.range ? this.rows.span() : null;
    const card = s ? this.view.cards[s.to - 1] : this.cardAt(this.cur);
    this.rows.release();
    if (card) {
      const name = this.laneOf(card).name;
      const at = this.placeOf(card) + 1;
      this.edit(addCard(this.doc, name, '', at, columnNames()));
      const made = this.view.lanes.find((l) => l.name === name)?.cards[at];
      if (made) void this.focusTitle(made.row, 0);
      return;
    }
    const lane = this.view.lanes[this.curLane] ?? this.view.lanes[0];
    this.addToLane(lane?.name ?? t('board-to-do'));
  }
  addToLane(name: string) {
    this.rows.release();
    this.edit(addCard(this.doc, name, '', undefined, columnNames()));
    const made = this.view.lanes.find((l) => l.name === name)?.cards.at(-1);
    if (made) void this.focusTitle(made.row, 0);
  }
  /** Insert ▾ Lane: a new lane after the current one, or at the end, with its name selected. */
  insertLane(atEnd = false) {
    this.rows.release();
    const names = this.view.lanes.map((l) => l.name);
    const base = t('board-new-lane');
    let name = base;
    for (let n = 2; names.includes(name); n++) name = `${base} ${n}`;
    const at = !atEnd && this.curLane >= 0 && this.curLane < names.length ? this.curLane + 1 : names.length;
    if (!this.tell('laneadd', { name, at })) return;
    this.edit(addLane(this.doc, name, at));
    this.startRename(this.view.lanes.findIndex((l) => l.name === name));
  }
  /** Rename lane: shapes the lane too. */
  renameHandLane() {
    const i = this.handAt;
    if (!this.handLane) return;
    this.shape(i);
    this.startRename(i);
  }
  /** Opens the same table in the Spreadsheet, in a new tab. */
  openInSheet() {
    window.open(host.link('sheet', write(this.doc)), '_blank', 'noopener');
  }
  /** The index of the lane being shaped, or -1. */
  get shaping(): number {
    return this.inHand ? this.view.lanes.findIndex((l) => l.name === this.inHand) : -1;
  }
  /** The lane that lane commands act on: the one being shaped, or the one with the caret; -1 for none. */
  get handAt(): number {
    const i = this.shaping;
    return i >= 0 ? i : this.curLane;
  }
  /** The lane at `handAt`. */
  get handLane(): Lane | undefined {
    return this.view.lanes[this.handAt];
  }
  laneCanMove(by: -1 | 1): boolean {
    const l = this.handLane;
    return !!l && !!l.name && !!this.view.lanes[this.handAt + by]?.name;
  }
  /** Move left, Move right: moves the lane one place. */
  moveHandLane(by: -1 | 1) {
    const l = this.handLane;
    if (!l || !this.laneCanMove(by)) return;
    const at = this.view.lanes.filter((x) => x.name).indexOf(l);
    if (!this.tell('lanemove', { name: l.name, from: at, to: at + by })) return;
    this.edit(moveLane(this.doc, l.name, at + by));
  }
  /* ---------- a lane's look ---------- */

  /**
   * A lane's look, each field from the page's `laneLook` or else the document's `lane-looks:`. An older document's
   * width word becomes rem (`laneRem`).
   */
  lookOf(l: Lane): LaneLook {
    const own = l.name ? this.laneLook?.(l.name) : null;
    const look: LaneLook = { ...this.view.looks[l.name], ...own };
    for (const k of Object.keys(look) as (keyof LaneLook)[]) if (look[k] === undefined || look[k] === null) delete look[k];
    const width = laneRem(look.width);
    if (width === undefined) delete look.width;
    else look.width = width;
    return look;
  }
  /** A lane's `data-tone`: the page's `laneTone`, else the look's color. */
  private toneOf(l: Lane): string | null {
    return (l.name && this.laneTone?.(l.name)) || this.lookOf(l).color || null;
  }
  /** The look of `handLane`. */
  handLook(): LaneLook {
    const l = this.handLane;
    return l ? this.lookOf(l) : {};
  }
  /** The width of `handLane` in rem. */
  handWidth(): number {
    return this.widthOf(this.handAt);
  }
  /** A lane's width in rem: its look's, else as drawn, because the page's CSS may set it. */
  private widthOf(i: number): number {
    const l = this.view.lanes[i];
    const width = l ? this.lookOf(l).width : undefined;
    if (typeof width === 'number') return width;
    const box = this.querySelector<HTMLElement>(`.board-lane[data-lane="${i}"]:not([data-collapsed])`);
    const px = box?.getBoundingClientRect().width ?? 0;
    return px ? px / remPx() : LANE_REM.normal;
  }
  sizeHandLane(by: -1 | 1) {
    if (this.handLane) this.resize(this.handAt, by * STEP_REM);
  }
  /**
   * Changes a lane's width by `by` rem, for the keys and commands. Widths between the minimum and the snap width are
   * skipped, so one step from the minimum reaches the snap width. Widening a folded lane opens it; narrowing does not
   * fold it.
   */
  private resize(i: number, by: number) {
    const l = this.view.lanes[i];
    if (!l?.name) return;
    if (this.lookOf(l).collapsed) {
      if (by > 0) this.setLook(i, { collapsed: false, width: LANE_MIN });
      return;
    }
    const rem = this.widthOf(i) + by;
    this.setLook(i, { width: shapedLook(by > 0 ? Math.max(rem, LANE_SNAP) : Math.max(rem, LANE_MIN)).width });
  }
  /** Collapse lane, Expand lane. */
  foldHandLane() {
    if (this.handLane) this.setLook(this.handAt, { collapsed: !this.handLook().collapsed });
  }
  /** Lane color…: shapes the lane and focuses the dot of its color. */
  async colorHandLane() {
    const i = this.handAt;
    if (!this.handLane) return;
    if (this.lookOf(this.handLane).collapsed) this.setLook(i, { collapsed: false });
    this.shape(i);
    await this.updateComplete;
    const dots = this.querySelector<HTMLElement>(`.board-lane[data-lane="${i}"] .board-dots`);
    (dots?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? dots?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }
  /**
   * Merges `change` into a lane's look and writes it to `lane-looks:`, after "lanelook" gives the page the chance to
   * refuse. A width of none, `collapsed: false` or an empty color removes that field.
   */
  setLook(i: number, change: LaneLook) {
    const l = this.view.lanes[i];
    if (!l?.name) return;
    const next = { ...this.lookOf(l), ...change };
    const look: LaneLook = {};
    const width = laneRem(next.width);
    if (width !== undefined) look.width = width;
    if (next.collapsed) look.collapsed = true;
    if (next.color) look.color = next.color;
    if (!this.tell('lanelook', { name: l.name, look })) return;
    this.edit(setLaneLook(this.doc, l.name, look));
  }

  deleteHandLane() {
    const l = this.handLane;
    if (!l) return;
    const i = this.handAt;
    if (!this.tell('lanedelete', { name: l.name, cards: l.cards.length })) return;
    this.edit(removeLane(this.doc, l.name));
    this.unshape();
    const near = this.view.lanes[Math.min(i, this.view.lanes.length - 1)];
    if (near?.cards[0]) void this.focusTitle(near.cards[0].row, 'end');
    else if (near) void this.focusLane(this.view.lanes.indexOf(near));
    else void this.updateComplete.then(() => this.querySelector<HTMLElement>('to-insert button')?.focus({ preventScroll: true }));
  }

  /* ---------- shaping a lane ---------- */

  /**
   * Starts shaping a lane and stops shaping any other. Does nothing when lanes cannot be changed, or for the lane
   * with no name.
   */
  shape(i: number) {
    const l = this.view.lanes[i];
    if (!this.lanesChange || !l?.name || this.inHand === l.name) return;
    this.grip = null;
    [this.inHand, this.shaped] = [l.name, null];
  }
  /** Stops shaping. Nothing to save: each change was made at once. */
  unshape() {
    if (!this.inHand) return;
    this.grip = null;
    [this.inHand, this.shaped] = ['', null];
  }
  /** Whether `el` belongs to the lane being shaped, apart from its cards. */
  private inHandHas(el: Element | null): boolean {
    const box = this.querySelector<HTMLElement>(`.board-lane[data-lane="${this.shaping}"]`);
    return !!el && !!box?.contains(el) && !el.closest('.board-cards, .board-none');
  }
  private onAway = (e: Event) => {
    if (!this.inHand) return;
    const el = e.composedPath()[0];
    if (!this.inHandHas(el instanceof Element ? el : null)) this.unshape();
  };
  /** Escape stops shaping, unless a name is being edited or a handle dragged. Those have their own Escape. */
  private onHandKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.inHand || e.isComposing || this.press) return;
    if (this.grip) {
      [this.grip, this.shaped] = [null, null];
    } else if (this.renaming >= 0) return;
    else this.unshape();
    e.preventDefault();
    e.stopPropagation();
  };
  /**
   * A double click on a lane's head shapes it, and on its name also renames it. Buttons, dots, handles and a name
   * being edited are left out.
   */
  private headDouble(e: MouseEvent, i: number) {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest('button, [role="separator"]')) return;
    const name = !!el.closest('.board-lane-name');
    if (name && this.renaming === i) return;
    this.shape(i);
    if (name) this.startRename(i);
  }
  /** A tap on a lane's head shapes it. */
  private headTap(e: PointerEvent, i: number) {
    if (e.pointerType === 'mouse' || this.press?.moved || this.renaming === i) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest('button, [role="separator"]')) return;
    this.shape(i);
  }
  /** The sign that turns a pointer's movement to the right into a wider lane. Mirrored right to left. */
  private outward(edge: Edge): 1 | -1 {
    const rtl = getComputedStyle(this).direction === 'rtl';
    return (edge === 'end') !== rtl ? 1 : -1;
  }
  private gripDown(e: PointerEvent, i: number, edge: Edge) {
    if (e.button !== 0 || !e.isPrimary) return;
    const l = this.view.lanes[i];
    const box = this.querySelector<HTMLElement>(`.board-lane[data-lane="${i}"]`);
    if (!l || !box) return;
    e.preventDefault();
    e.stopPropagation();
    const folded = !!this.lookOf(l).collapsed;
    this.grip = { id: e.pointerId, edge, x: e.clientX, from: folded ? box.getBoundingClientRect().width / remPx() : this.widthOf(i), folded };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers in tests cannot be captured. The handle still gets events while the pointer is over it.
    }
  }
  /** Shows the lane at the pointer's width, snapped or folded (model.ts `shapedLook`). */
  private gripMove(e: PointerEvent) {
    const g = this.grip;
    if (!g || e.pointerId !== g.id) return;
    e.preventDefault();
    e.stopPropagation();
    const next = shapedLook(g.from + (this.outward(g.edge) * (e.clientX - g.x)) / remPx(), g.folded);
    if (this.shaped?.width !== next.width || this.shaped.collapsed !== next.collapsed) this.shaped = next;
  }
  /** Writes the width the drag gave. */
  private gripUp(e: PointerEvent, i: number) {
    const g = this.grip;
    if (!g || e.pointerId !== g.id) return;
    e.stopPropagation();
    const next = this.shaped;
    [this.grip, this.shaped] = [null, null];
    const l = this.view.lanes[i];
    const was = l ? this.lookOf(l) : null;
    // No change, so no event.
    if (!next || !was || (next.collapsed ? !!was.collapsed : !was.collapsed && was.width === next.width)) return;
    this.setLook(i, next.collapsed ? { collapsed: true } : { width: next.width, collapsed: false });
  }
  /** Left and Right on a handle move it one rem in the direction of the key. */
  private gripKey(e: KeyboardEvent, i: number, edge: Edge) {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    this.resize(i, (e.key === 'ArrowRight' ? 1 : -1) * this.outward(edge) * KEY_REM);
  }

  /* ---------- cards chosen whole (the kit's Rows) ---------- */

  /** The cards on screen for the rows controller, lane by lane. */
  private rowItems(): RowItem<number>[] {
    const host = this;
    return this.view.cards.map((c, k) => ({
      id: c.row,
      span: { from: k, to: k + 1 },
      get el() {
        return host.querySelector<HTMLElement>(`.board-card[data-row="${c.row}"]`)!;
      },
    }));
  }
  private chosenCards(s: RowSpan): Card[] {
    return this.view.cards.slice(s.from, s.to);
  }
  /** The lane beside the chosen cards, when they are all in one lane. */
  chosenLane(by: -1 | 1): Lane | undefined {
    const s = this.rows.range ? this.rows.span() : null;
    const cards = s ? this.chosenCards(s) : [];
    if (!cards.length || cards.some((c) => c.lane !== cards[0].lane)) return undefined;
    return this.view.lanes[cards[0].lane + by];
  }
  /** The card at the end of the selection where its focus is. Open opens this one. */
  chosenOne(): Card | undefined {
    const r = this.rows.range;
    return r ? this.cardAt(r.focus) : undefined;
  }
  /** Mod+Left/Right: moves the chosen cards to the end of the lane beside them. */
  carryChosen(by: -1 | 1) {
    const to = this.chosenLane(by);
    if (to) this.carryTo(this.view.lanes.indexOf(to));
  }
  /** Move to…: a menu of the lanes. */
  async moveToMenu() {
    await this.updateComplete;
    const menu = this.querySelector<ToMenu>('to-menu.board-moveto');
    const s = this.rows.range ? this.rows.span() : null;
    const first = s ? this.chosenCards(s)[0] : undefined;
    const from =
      this.querySelector<HTMLElement>(`.board-context button[aria-label="${t('board-move-to')}"]`) ?? (first ? this.querySelector<HTMLElement>(`.board-card[data-row="${first.row}"]`) : null);
    if (!menu || !from) return;
    await menu.updateComplete;
    menu.openAt(from);
  }
  /** The lanes for Move to…. The one that holds every chosen card is checked and disabled. */
  private moveToItems(): MenuItem[] {
    const s = this.rows.range ? this.rows.span() : null;
    const cards = s ? this.chosenCards(s) : [];
    const own = cards.length && cards.every((c) => c.lane === cards[0].lane) ? cards[0].lane : -1;
    return this.view.lanes.map((l, i) => ({ label: l.name || '–', checked: i === own, disabled: i === own || !cards.length, does: () => this.carryTo(i) }));
  }
  /** Moves the chosen cards to the end of a lane. */
  private carryTo(i: number) {
    const s = this.rows.range ? this.rows.span() : null;
    const to = this.view.lanes[i];
    if (!s || !to) return;
    const cards = this.chosenCards(s);
    const n = to.cards.filter((c) => !cards.includes(c)).length;
    this.moved(
      moveCards(
        this.doc,
        cards.map((c) => c.row),
        to.name,
        n,
      ),
    );
    const moved = this.view.lanes.find((l) => l.name === to.name)?.cards.slice(n, n + cards.length) ?? [];
    if (moved.length) void this.updateComplete.then(() => this.rows.select({ anchor: moved[0].row, focus: moved[moved.length - 1].row }));
  }
  /** Moves chosen cards of one lane by one place, by moving their neighbor to their other side. */
  private runMove(s: RowSpan, by: 1 | -1): { card: Card; to: number } | null {
    const cards = this.chosenCards(s);
    if (!cards.length || cards.some((c) => c.lane !== cards[0].lane)) return null;
    const lane = this.laneOf(cards[0]);
    const first = this.placeOf(cards[0]);
    const last = first + cards.length - 1;
    const card = lane.cards[by < 0 ? first - 1 : last + 1];
    return card ? { card, to: by < 0 ? last : first } : null;
  }
  private moveRun(s: RowSpan, by: 1 | -1): RowRange<number> | null {
    const r = this.rows.range;
    const m = this.runMove(s, by);
    if (!r || !m) return r;
    const lane = this.laneOf(m.card);
    const first = this.placeOf(this.chosenCards(s)[0]);
    const flip = this.view.cards.findIndex((c) => c.row === r.anchor) > this.view.cards.findIndex((c) => c.row === r.focus);
    this.moved(moveCard(this.doc, m.card.row, lane.name, m.to));
    const now = this.view.lanes.find((l) => l.name === lane.name)!.cards.slice(first + by, first + by + s.to - s.from);
    const [a, b] = [now[0].row, now[now.length - 1].row];
    return flip ? { anchor: b, focus: a } : { anchor: a, focus: b };
  }
  /** Duplicates the chosen cards after the last of them. The copies are chosen when they are all in one lane. */
  private duplicateRun(s: RowSpan): RowRange<number> | null {
    const cards = this.chosenCards(s);
    if (!cards.length) return null;
    const lane = this.laneOf(cards[cards.length - 1]);
    const one = cards.every((c) => c.lane === cards[0].lane);
    const at = this.placeOf(cards[cards.length - 1]) + 1;
    this.edit(
      duplicateCards(
        this.doc,
        cards.map((c) => c.row),
      ),
    );
    if (!one) return null;
    const copies = this.view.lanes.find((l) => l.name === lane.name)!.cards.slice(at, at + cards.length);
    return copies.length ? { anchor: copies[0].row, focus: copies[copies.length - 1].row } : null;
  }
  /** Removes cards. The caret goes to the card before the first of them, or the one after, or the lane's name. */
  deleteCards(rows: number[]) {
    const first = this.view.cards.find((c) => rows.includes(c.row));
    if (!first) return;
    const name = this.laneOf(first).name;
    const at = this.placeOf(first);
    this.edit(removeCards(this.doc, rows));
    const lane = this.view.lanes.findIndex((l) => l.name === name);
    const left = this.view.lanes[lane]?.cards ?? [];
    const to = left[Math.max(0, at - 1)];
    if (to) void this.focusTitle(to.row, at > 0 ? 'end' : 0);
    else if (lane >= 0) void this.focusLane(lane);
  }

  /* ---------- a card opened: its fields in a dialog ---------- */

  /** Opens a card's cells as fields in a dialog. On a carry-only board only the lane can be changed. */
  openCard(row: number): boolean {
    const c = this.cardAt(row);
    if (!c || this.readOnly) return false;
    const cells = (this.doc.blocks[this.view.at] as TableBlock).rows[row];
    const back = this.rows.range ? 'rows' : this.cur === row ? this.caretIn(row) : 'end';
    this.rows.release();
    this.opened = { row, values: Object.fromEntries(this.view.cols.map((_, i) => [i, cells[i] ?? ''])), touched: new Set(), lane: this.laneOf(c).name, rich: new Map(), back };
    void this.updateComplete.then(async () => {
      const dialog = this.querySelector<ToDialog>('to-dialog.board-dialog');
      if (!dialog) return;
      await dialog.show();
      await dialog.updateComplete;
      dialog.querySelector<HTMLElement>(this.carryOnly ? '.board-form select' : '.board-form input, .board-form select, .board-form to-text')?.focus({ preventScroll: true });
    });
    return true;
  }
  /** Records a typed field and marks its column as touched. Done writes it. */
  private put(c: number, value: string) {
    if (this.opened) this.opened = { ...this.opened, values: { ...this.opened.values, [c]: value }, touched: new Set(this.opened.touched).add(c) };
  }
  /** A rich cell keeps its marks here. */
  private onRichOps(e: CustomEvent<TextOps>, c: number) {
    e.stopPropagation();
    const o = this.opened;
    if (!o) return;
    const block = this.richBlock(c);
    const runs = applyAll({ head: {}, blocks: [block] }, e.detail.ops).blocks.flatMap((b) => ('runs' in b ? b.runs : []));
    o.rich.set(c, { k: 'p', runs });
    this.put(c, writeInline(runs));
  }
  private richBlock(c: number): Block {
    const o = this.opened!;
    let b = o.rich.get(c);
    if (!b) o.rich.set(c, (b = { k: 'p', runs: parseInline(o.values[c] ?? '') }));
    return b;
  }
  /** Done: writes the touched columns in one step, and moves the card to the end of its new lane. */
  private doneCard = () => {
    const o = this.opened;
    const c = o && this.cardAt(o.row);
    if (!o || !c) return this.querySelector<ToDialog>('to-dialog.board-dialog')?.close();
    const cells = this.carryOnly ? [] : setCells(this.doc, o.row, Object.fromEntries([...o.touched].map((k) => [k, o.values[k] ?? ''])));
    const lane = o.touched.has(this.view.laneCol) ? this.view.lanes.find((l) => l.name === o.lane) : undefined;
    const moved = lane && lane.name !== this.laneOf(c).name ? moveCard(applyAll(this.doc, cells), o.row, lane.name, lane.cards.length) : [];
    const mark = { row: o.row, offset: 0 };
    if (cells.length) this.edit([...cells, ...moved], undefined, mark);
    else if (moved.length) this.moved(moved, mark);
    this.landed = moved.length ? (this.view.lanes.find((l) => l.name === o.lane)?.cards.at(-1)?.row ?? o.row) : o.row;
    this.querySelector<ToDialog>('to-dialog.board-dialog')?.close();
  };
  /** The dialog's Delete. */
  deleteOpened() {
    const o = this.opened;
    if (!o) return;
    this.opened = null;
    this.querySelector<ToDialog>('to-dialog.board-dialog')?.close();
    this.deleteCards([o.row]);
  }
  /** Returns the focus to the card when the dialog closes. */
  private onDialogClose = () => {
    const o = this.opened;
    const row = this.landed ?? o?.row;
    this.opened = null;
    this.landed = null;
    if (!o || row === undefined || !this.cardAt(row)) return;
    if (o.back === 'rows') void this.updateComplete.then(() => this.rows.select({ anchor: row, focus: row }));
    else void this.focusTitle(row, row === o.row ? o.back : 'end');
  };
  /** Enter in a single-line field, or Mod+Enter anywhere in the dialog, is Done. */
  private formKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.altKey || e.shiftKey || e.isComposing) return;
    if (e.metaKey || e.ctrlKey || (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      this.doneCard();
    }
  };
  /**
   * One cell as a field: the lane as a list, a checkbox as a box, a rich cell as words, and the rest as a line with
   * the right keyboard. An option column suggests the values it holds.
   */
  private field(c: number, o: Opened) {
    const v = this.view;
    const col = v.cols[c];
    const name = col.name || (c === v.laneCol ? t('board-lane') : t('common-column-c', { c: COL_NAMES[c] ?? '' }));
    const value = o.values[c] ?? '';
    const id = `${this.uid}-f${c}`;
    if (c === v.laneCol)
      return html`<label class="board-field"><span>${name}</span><select @change=${(e: Event) => this.opened && (this.opened = { ...this.opened, lane: (e.target as HTMLSelectElement).value, touched: new Set(this.opened.touched).add(c) })}>
          ${v.lanes.map((l) => html`<option value=${l.name} ?selected=${l.name === o.lane}>${l.name || '–'}</option>`)}
        </select></label>`;
    if (col.type === 'check')
      return html`<label class="to-switch board-field board-check"><input type="checkbox" .checked=${TICKED.test(value.trim())} ?disabled=${this.carryOnly} @change=${(e: Event) => this.put(c, (e.target as HTMLInputElement).checked ? 'x' : '')} /><span class="to-switch-words">${name}</span></label>`;
    if (col.type === 'rich' && !value.startsWith('='))
      return html`<div class="board-field"><span>${name}</span><to-text
          shape="line"
          .blocks=${[this.richBlock(c)]}
          label=${name}
          @text-ops=${(e: CustomEvent<TextOps>) => this.onRichOps(e, c)}
          @text-enter=${(e: Event) => (e.stopPropagation(), this.doneCard())}
          @text-exit=${(e: Event) => e.stopPropagation()}
          @text-selectall=${(e: Event) => e.stopPropagation()}
        ></to-text></div>`;
    const choices = col.type === 'option' ? choicesOf((this.doc.blocks[v.at] as TableBlock).rows, c) : [];
    return html`<label class="board-field"><span>${name}</span><input
          type="text"
          autocomplete="off"
          ?readonly=${this.carryOnly}
          .value=${value}
          inputmode=${KEYBOARD[col.type] ?? 'text'}
          placeholder=${col.type === 'date' ? t('board-yyyy-mm-dd') : nothing}
          list=${choices.length ? id : nothing}
          @input=${(e: Event) => this.put(c, (e.target as HTMLInputElement).value)}
        />${choices.length ? html`<datalist id=${id}>${choices.map((x) => html`<option value=${x}></option>`)}</datalist>` : nothing}</label>`;
  }
  private renderDialog() {
    const o = this.opened;
    const c = o ? this.cardAt(o.row) : undefined;
    const close = () => this.querySelector<ToDialog>('to-dialog.board-dialog')?.close();
    const body =
      o && c
        ? html`<div class="board-form" ?readonly=${this.carryOnly} @keydown=${this.formKey}>
            ${this.view.cols.map((_, i) => this.field(i, o))}
            <div class="to-row board-actions">
              ${
                this.carryOnly
                  ? nothing
                  : cmdBtn(
                      BOARD.find((x) => x.id === 'board.card.delete')!,
                      this,
                      { cls: 'board-delete' },
                    )
              }
              ${btn({ label: t('common-cancel'), does: close })} ${btn({ label: t('common-done'), icon: UI.check, cls: 'primary', does: this.doneCard })}
            </div>
          </div>`
        : nothing;
    return html`<to-dialog class="board-dialog" heading=${c?.title || t('board-card')} @to-close=${this.onDialogClose} .body=${body}></to-dialog>`;
  }

  /* ---------- the clipboard ---------- */

  /** The clipboard for chosen cards: a table in TLO, and the suite's HTML, which a sheet pastes as a table. */
  private clip(s: RowSpan): Clip {
    const table = cardsTable(
      this.doc,
      this.chosenCards(s).map((c) => c.row),
    );
    return { text: write({ head: {}, blocks: [table] }), html: docToHtml([table]) };
  }
  /** Pastes cards over the chosen ones, or after the current card, or at the end of the first lane. */
  private pasteData(data: Clip, s: RowSpan | null) {
    const text = clipText(data);
    const chosen = s ? this.chosenCards(s) : [];
    const card = chosen[0] ?? this.cardAt(this.cur);
    const name = card ? this.laneOf(card).name : (this.view.lanes[0]?.name ?? t('board-to-do'));
    const at = card ? this.placeOf(card) + (chosen.length ? 0 : 1) : (this.view.lanes[0]?.cards.length ?? 0);
    const gone = chosen.length
      ? removeCards(
          this.doc,
          chosen.map((c) => c.row),
        )
      : [];
    const put = pasteCards(applyAll(this.doc, gone), name, at, text, columnNames());
    if (!put.n) return;
    this.edit([...gone, ...put.ops]);
    this.rows.release();
    const last = this.view.lanes.find((l) => l.name === name)?.cards[at + put.n - 1];
    if (last) void this.focusTitle(last.row, 'end');
  }
  /**
   * A paste in a card's title. Copied cards, a table or several lines become cards after it; other text goes into the
   * title.
   */
  private onPaste = (e: ClipboardEvent) => {
    const el = e.target as HTMLElement;
    const dt = e.clipboardData;
    if (!dt || this.rows.range || el.closest?.('dialog, [popover]')) return;
    const box = el.closest?.<HTMLElement>('.board-card');
    if (!box || !el.closest('to-text')) return;
    const { text, html } = pasted(dt);
    const mine = lastCopied();
    const data = { text, html: html || (mine?.text === text ? mine.html : '') };
    const got = parse(clipText(data));
    const lines = text.split('\n').filter((l) => l.trim()).length;
    if (!got.blocks.some((b) => b.k === 'table') && lines < 2) return;
    e.preventDefault();
    e.stopPropagation();
    this.cur = Number(box.dataset.row);
    this.pasteData(data, null);
  };

  /* ---------- dragging a card or a lane ---------- */

  /** The focused title or name that holds `el`. A press there places the caret. */
  private typing(el: Element): boolean {
    const words = el.closest<ToText>('to-text');
    return !!words && !words.locked && words.contains(document.activeElement);
  }
  /** The lanes with a name. "lanemove" and `moveLane` count positions among these. */
  private namedLanes(): Lane[] {
    return this.view.lanes.filter((l) => l.name);
  }
  /** Whether lane `i` can be dragged by its head. */
  private laneCarries(i: number): boolean {
    return this.lanesChange && !!this.view.lanes[i]?.name && this.namedLanes().length > 1;
  }
  /**
   * A press on a card or a lane's head. It may become a drag (`move`) or stay a click (`cardTap`). Controls, words
   * being typed and handles are left out.
   */
  private down = (e: PointerEvent) => {
    if (this.laneError && this.renaming < 0) this.laneError = '';
    if (e.button !== 0 || !e.isPrimary || this.readOnly || this.press) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest('button, a[href], input, select, textarea, [popover], dialog, [role="separator"]') || this.typing(el)) return;
    const box = el.closest<HTMLElement>('.board-card');
    const head = box ? null : el.closest<HTMLElement>('.board-head');
    const lane = head ? Number(head.closest<HTMLElement>('.board-lane')?.dataset.lane) : -1;
    const c = box && this.contains(box) ? this.cardAt(Number(box.dataset.row)) : undefined;
    if (!c && !(head && this.contains(head) && this.laneCarries(lane) && this.renaming !== lane)) return;
    this.dragged = false;
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const press: Press = { id: e.pointerId, x: e.clientX, y: e.clientY, row: c ? c.row : -1, lane: c ? -1 : lane, touch, armed: !touch, moved: false, held: false, timers: [] };
    if (touch)
      press.timers.push(
        // After a short hold a finger may carry the card, and no longer scrolls the page (`onTouchMove`).
        window.setTimeout(() => {
          if (this.press !== press || press.moved) return;
          press.armed = true;
          if (c) this.lifting = press.row;
        }, PRESS),
      );
    if (touch && c)
      press.timers.push(
        // After half a second the card is chosen, or the selection extended to it. It can still be carried.
        window.setTimeout(() => {
          if (this.press !== press || press.moved) return;
          press.held = true;
          this.dragged = true;
          this.rows.choose(press.row, true);
        }, HOLD),
      );
    this.press = press;
    this.point = { x: e.clientX, y: e.clientY };
  };
  /**
   * Stops the browser from placing a caret or selecting text, so the press can become a drag. `cardTap` places the
   * caret on a click.
   */
  private onMouseDown = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    if (this.press && !this.press.touch && el?.closest('.board-card, .board-head') && !this.typing(el)) e.preventDefault();
  };
  /** A finger that may carry a card does not scroll the page or open the browser's menu. */
  private onTouchMove = (e: TouchEvent) => {
    if (this.press?.armed && e.cancelable) e.preventDefault();
  };
  private onContextMenu = (e: Event) => {
    if (this.press?.touch) e.preventDefault();
  };
  private move = (e: PointerEvent) => {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    this.point = { x: e.clientX, y: e.clientY };
    if (!p.moved) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < (p.touch ? TOUCH_SLOP : SLOP)) return;
      // The finger moved before the hold ended, so it is scrolling.
      if (!p.armed) return this.stop();
      if (p.lane >= 0) this.carryLaneFrom(p);
      else this.carryFrom(p);
    }
    e.preventDefault();
    this.follow();
    this.aim();
    this.edges();
  };
  /** Starts dragging a lane. */
  private carryLaneFrom(p: Press) {
    for (const x of p.timers) clearTimeout(x);
    p.moved = true;
    const l = this.view.lanes[p.lane];
    const box = this.querySelector<HTMLElement>(`.board-lane[data-lane="${p.lane}"]`);
    if (!l || !box) return;
    if (this.contains(document.activeElement)) this.querySelector<HTMLElement>('.board')?.focus({ preventScroll: true });
    document.getSelection()?.removeAllRanges();
    this.rows.release();
    const r = box.getBoundingClientRect();
    const g = document.createElement('section');
    g.className = 'board-lane board-ghost board-lane-ghost';
    g.setAttribute('aria-hidden', 'true');
    if (box.dataset.tone) g.dataset.tone = box.dataset.tone;
    render(html`<header class="board-head"><div class="board-lane-name"><div class="tx">${l.name}</div></div><span class="board-count">${l.cards.length}</span></header>`, g);
    g.style.width = `${Math.round(r.width)}px`;
    this.ghostAt = { dx: p.x - r.left, dy: p.y - r.top };
    document.body.append(g);
    this.ghost = g;
    this.carryingLane = p.lane;
    this.overLane = this.namedLanes().indexOf(l);
    this.follow();
    try {
      this.querySelector<HTMLElement>('.board')?.setPointerCapture(p.id);
    } catch {
      // Synthetic pointers in tests cannot be captured. The board still gets events while the pointer is over it.
    }
  }
  /**
   * Finds where the dragged lane would land: after each named lane whose middle the pointer has passed. Measured
   * sideways, mirrored right to left, or downward where the lanes are stacked.
   */
  private aimLane() {
    const { x, y } = this.point;
    const board = this.querySelector<HTMLElement>('.board');
    if (!board) return;
    const stacked = getComputedStyle(board).flexDirection === 'column';
    const rtl = getComputedStyle(this).direction === 'rtl';
    let to = 0;
    this.view.lanes.forEach((l, i) => {
      if (!l.name || i === this.carryingLane) return;
      const r = this.querySelector<HTMLElement>(`.board-lane[data-lane="${i}"]`)?.getBoundingClientRect();
      if (!r) return;
      const passed = stacked ? y > r.top + r.height / 2 : rtl ? x < r.left + r.width / 2 : x > r.left + r.width / 2;
      if (passed) to++;
    });
    if (this.overLane !== to) this.overLane = to;
  }
  /** Which side of lane `i` shows the drop line. */
  private dropAt(i: number): 'before' | 'after' | null {
    if (this.carryingLane < 0 || this.overLane === null) return null;
    const others = this.view.lanes.filter((l, k) => l.name && k !== this.carryingLane);
    const at = others.indexOf(this.view.lanes[i]);
    if (at < 0) return null;
    if (at === this.overLane) return 'before';
    return this.overLane === others.length && at === others.length - 1 ? 'after' : null;
  }
  /** Starts dragging a card, with a slot of its size where it would land. */
  private carryFrom(p: Press) {
    for (const x of p.timers) clearTimeout(x);
    p.moved = true;
    const c = this.cardAt(p.row);
    const box = this.querySelector<HTMLElement>(`.board-card[data-row="${p.row}"]`);
    // Move the focus off any title being typed, so it keeps its text while the card moves.
    if (this.contains(document.activeElement)) this.querySelector<HTMLElement>('.board')?.focus({ preventScroll: true });
    document.getSelection()?.removeAllRanges();
    this.rows.release();
    this.slotHeight = box ? box.getBoundingClientRect().height : 0;
    this.lift(p.row, p.x, p.y);
    this.carrying = p.row;
    this.lifting = -1;
    if (c) this.over = { lane: c.lane, pos: this.placeOf(c) };
    try {
      this.querySelector<HTMLElement>('.board')?.setPointerCapture(p.id);
    } catch {
      // Synthetic pointers in tests cannot be captured. The board still gets events while the pointer is over it.
    }
  }
  /** The dragged card's height, for the slot. */
  private slotHeight = 0;
  /** Makes the ghost: a copy of the card's face, held at the point where the pointer took it. */
  private lift(row: number, x: number, y: number) {
    const card = this.querySelector<HTMLElement>(`.board-card[data-row="${row}"]`);
    const c = this.cardAt(row);
    if (!card || !c) return;
    const r = card.getBoundingClientRect();
    const g = document.createElement('div');
    g.className = 'board-card board-ghost';
    g.setAttribute('aria-hidden', 'true');
    if (card.dataset.tone) g.dataset.tone = card.dataset.tone;
    render(this.face(c, html`<div class="board-title"><div class="tx">${c.title || '–'}</div></div>`), g);
    g.style.width = `${Math.round(r.width)}px`;
    this.ghostAt = { dx: x - r.left, dy: y - r.top };
    document.body.append(g);
    this.ghost = g;
    this.follow();
  }
  private ghostAt = { dx: 0, dy: 0 };
  private follow() {
    if (!this.ghost) return;
    this.ghost.style.left = `${Math.round(this.point.x - this.ghostAt.dx)}px`;
    this.ghost.style.top = `${Math.round(this.point.y - this.ghostAt.dy)}px`;
  }
  /**
   * Finds where the dragged card would land: in the lane under the pointer, before the first card whose middle is
   * below it. Between lanes the last answer stays.
   */
  private aim() {
    if (this.carryingLane >= 0) return this.aimLane();
    const { x, y } = this.point;
    const lane = document
      .elementsFromPoint(x, y)
      .map((el) => el.closest<HTMLElement>('.board-lane'))
      .find((el) => el && this.contains(el));
    if (!lane) return;
    const i = Number(lane.dataset.lane);
    const cards = [...lane.querySelectorAll<HTMLElement>('.board-card')].filter((el) => Number(el.dataset.row) !== this.carrying);
    let pos = cards.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    if (pos < 0) pos = cards.length;
    if (this.over?.lane !== i || this.over.pos !== pos) this.over = { lane: i, pos };
  }
  /**
   * Scrolls when the pointer is near an edge, faster when nearer: the page up and down, the lanes sideways, and a
   * lane's cards when the page gives lanes a fixed height (`--to-board-lane-h`).
   */
  private edges() {
    if (this.scrolling) return;
    const board = this.querySelector<HTMLElement>('.board');
    const sc = scrollerOf(board);
    const speed = (d: number) => (d < EDGE ? Math.ceil(((EDGE - Math.max(0, d)) / EDGE) * SPEED) : 0);
    const step = () => {
      this.scrolling = 0;
      if ((this.carrying < 0 && this.carryingLane < 0) || !sc.isConnected || !board) return;
      const { x, y } = this.point;
      const r = sc === document.scrollingElement ? new DOMRect(0, 0, innerWidth, innerHeight) : sc.getBoundingClientRect();
      const b = board.getBoundingClientRect();
      const by = speed(y - r.top) ? -speed(y - r.top) : speed(r.bottom - y);
      const bx = board.scrollWidth > board.clientWidth ? (speed(x - b.left) ? -speed(x - b.left) : speed(b.right - x)) : 0;
      const list = document
        .elementsFromPoint(x, y)
        .map((el) => el.closest<HTMLElement>('.board-cards'))
        .find((el) => el && this.contains(el) && el.scrollHeight > el.clientHeight + 1);
      const l = list?.getBoundingClientRect();
      const ly = list && l ? (speed(y - l.top) ? -speed(y - l.top) : speed(l.bottom - y)) : 0;
      if (!by && !bx && !ly) return;
      const before = [sc.scrollTop, board.scrollLeft, list?.scrollTop ?? 0];
      sc.scrollTop += by;
      board.scrollLeft += bx;
      if (list) list.scrollTop += ly;
      if (sc.scrollTop !== before[0] || board.scrollLeft !== before[1] || (list?.scrollTop ?? 0) !== before[2]) this.aim();
      this.scrolling = requestAnimationFrame(step);
    };
    this.scrolling = requestAnimationFrame(step);
  }
  private up = (e: PointerEvent) => {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    const over = this.over;
    const overLane = this.overLane;
    this.stop();
    if (!p.moved) return;
    this.dragged = true;
    if (p.lane >= 0) return this.dropLane(p.lane, overLane);
    const c = this.cardAt(p.row);
    if (c && over) this.carry(c, over.lane, over.pos, false);
  };
  /** Drops the dragged lane at place `to` among the other named lanes. */
  private dropLane(i: number, to: number | null) {
    const l = this.view.lanes[i];
    const from = l ? this.namedLanes().indexOf(l) : -1;
    if (!l || from < 0 || to === null || to === from) return;
    if (!this.tell('lanemove', { name: l.name, from, to })) return;
    this.edit(moveLane(this.doc, l.name, to));
  }
  private stop = () => {
    if (this.press?.moved) this.dragged = true;
    for (const x of this.press?.timers ?? []) clearTimeout(x);
    this.press = null;
    this.ghost?.remove();
    this.ghost = null;
    this.carrying = -1;
    this.carryingLane = -1;
    this.lifting = -1;
    this.over = null;
    this.overLane = null;
    cancelAnimationFrame(this.scrolling);
    this.scrolling = 0;
  };
  private onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !this.press) return;
    e.preventDefault();
    e.stopPropagation();
    this.stop();
  };
  /** Ignores the click that ends a drag or a hold. */
  private onClickAfter = (e: MouseEvent) => {
    if (!this.dragged) return;
    this.dragged = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  /** The card a "docpick" reports. */
  protected pickOf(el: Element): PickedCard | null {
    const card = el.closest<HTMLElement>('.board-card');
    return card && this.contains(card) ? { at: this.view.at, row: Number(card.dataset.row) } : null;
  }
  /**
   * Fires "docpick" on a `pickable` board that can be edited; DocElement does it when read-only. A click on a card
   * picks it, except in a title that can be typed in. Enter picks from a title that is only shown, or from cards
   * chosen whole, which gives a board with typed titles a way to pick from the keyboard.
   */
  private onPickCard = (e: Event) => {
    if (!this.pickable || this.readOnly) return;
    if (e instanceof KeyboardEvent && (e.key !== 'Enter' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)) return;
    // Shift+click chooses the card instead.
    if (e instanceof MouseEvent && e.shiftKey) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest('a[href], dialog, [popover]')) return;
    const words = el.closest<ToText>('to-text');
    const chosen = e instanceof KeyboardEvent && this.rows.range && el.matches('.board') ? this.chosenOne() : undefined;
    if (!chosen && ((words && !words.locked) || (e instanceof KeyboardEvent && !words))) return;
    const pick = chosen ? { at: this.view.at, row: chosen.row } : this.pickOf(el);
    if (!pick) return;
    e.preventDefault();
    e.stopPropagation();
    this.dispatchEvent(new CustomEvent('docpick', { detail: pick, bubbles: true }) as DocPick);
  };
  /**
   * A click on a card. In an editable title it places the caret, because `onMouseDown` stopped the browser from doing
   * so. Elsewhere it chooses the card, and Shift extends the selection.
   */
  private cardTap(c: Card, e: MouseEvent) {
    const el = e.target as HTMLElement;
    const words = el.closest?.<ToText>('to-text');
    if (words && !words.locked) {
      if (!words.contains(document.activeElement)) void this.focusTitle(c.row, this.offsetAt(words, e.clientX, e.clientY), false);
      return;
    }
    if (el.closest?.('button, input, a, [popover], dialog')) return;
    // On a pickable board a plain click picks, so only Shift+click chooses.
    this.rows.choose(c.row, e.shiftKey && (!this.pickable || !!this.rows.range));
  }
  /** The offset in a title under a point, or 'end'. */
  private offsetAt(words: ToText, x: number, y: number): number | 'end' {
    const doc = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null };
    const hit =
      doc.caretPositionFromPoint?.(x, y) ??
      (() => {
        const r = document.caretRangeFromPoint?.(x, y);
        return r ? { offsetNode: r.startContainer, offset: r.startOffset } : null;
      })();
    const pos = hit && words.tx.contains(hit.offsetNode) ? words.readPos(hit.offsetNode, hit.offset) : null;
    return pos ? pos.offset : 'end';
  }

  /* ---------- drawing ---------- */

  /** The fields cards show, cached for one drawing. */
  private shown: { view: BoardView; given: CardField[] | null; fields: ShownField[] } | null = null;
  private shownFields(): ShownField[] {
    const v = this.view;
    if (this.shown?.view !== v || this.shown.given !== this.cardFields) this.shown = { view: v, given: this.cardFields, fields: cardFieldsOf(v, this.cardFields) };
    return this.shown.fields;
  }
  /** A column's currency: its own, the document's, or dollars. */
  private currencyOf(col: number): string {
    return this.view.cols[col]?.currency || this.doc.head.currency || '$';
  }
  /** One field on a card. The column's name is read to a screen reader where the card does not show it. */
  private chip(f: Field, as: ShownField['as']): TemplateResult {
    const said = html`<span class="sr-only">${f.name}: </span>`;
    if (as === 'money') {
      const v = typeof f.value === 'number' && isFinite(f.value) ? moneyShort(f.value, this.currencyOf(f.col)) : f.shown;
      return html`<span class="board-chip board-money" title=${`${f.name}: ${f.shown}`}>${said}${v}</span>`;
    }
    if (as === 'date') {
      const v = dayShort(f.value) ?? f.shown;
      return html`<span class="board-chip board-date" title=${`${f.name}: ${f.shown}`}>${icon(CalendarDays, 14)}${said}${v}</span>`;
    }
    if (as === 'person')
      return html`<span class="board-person" style=${`--to-board-hue: ${hueOf(f.shown)}`} title=${`${f.name}: ${f.shown}`}
        ><span aria-hidden="true">${initials(f.shown)}</span>${html`<span class="sr-only">${f.name}: ${f.shown}</span>`}</span
      >`;
    // A badge shows an option's words, a ticked box's column name, or a number with its column name.
    const type = this.view.cols[f.col]?.type;
    const bare = type === 'option' || type === 'text' || type === 'rich' || !type;
    const words = bare ? f.shown : type === 'check' ? (TICKED.test(f.raw.trim()) || f.value === 1 ? `✓ ${f.name}` : '') : `${f.name} ${f.shown}`;
    return words ? html`<span class="board-chip board-badge" title=${`${f.name}: ${f.shown}`}>${bare ? said : nothing}${words}</span>` : html``;
  }
  /**
   * A card's face, used by the board and by the ghost: the line under the title, the text fields, then a row with the
   * amount, the date, the badges and the people.
   */
  private face(c: Card, title: TemplateResult): TemplateResult {
    const by = new Map(c.fields.filter((f) => f.shown).map((f) => [f.col, f]));
    const got = this.shownFields().flatMap((s) => (by.has(s.col) ? [{ f: by.get(s.col)!, as: s.as }] : []));
    const line = got.find((x) => x.as === 'line');
    const texts = got.filter((x) => x.as === 'text');
    const meta = got.filter((x) => x.as === 'money' || x.as === 'date' || x.as === 'badge');
    const people = got.filter((x) => x.as === 'person');
    return html`${title}${line ? html`<p class="board-line">${line.f.shown}</p>` : nothing}${
      texts.length ? html`<dl class="board-fields">${texts.map(({ f }) => html`<div><dt>${f.name}</dt><dd>${f.shown}</dd></div>`)}</dl>` : nothing
    }${
      meta.length || people.length
        ? html`<div class="board-meta">${meta.map(({ f, as }) => this.chip(f, as))}${people.length ? html`<span class="board-people">${people.map(({ f }) => this.chip(f, 'person'))}</span>` : nothing}</div>`
        : nothing
    }`;
  }
  private card(l: Lane, c: Card, j: number, i: number) {
    const ranged = this.rows.has(c.row);
    const n = j + 1;
    const lane = l.name || '–';
    const title = html`<to-text
      class="board-title"
      shape="line"
      no-bubble
      .blocks=${this.titleBlocks(c)}
      label=${t('board-title-of-card-n', { n, lane })}
      placeholder=${t('common-title')}
      @text-ops=${(e: CustomEvent<TextOps>) => this.onTitleOps(e, c)}
      @text-enter=${(e: Event) => (e.stopPropagation(), this.onEnter(c))}
      @text-exit=${(e: CustomEvent<{ dir: 'back' | 'forward' }>) => (e.stopPropagation(), this.onExit(c, e.detail.dir))}
      @text-selectall=${(e: Event) => (e.stopPropagation(), this.rows.selectAll())}
    ></to-text>`;
    const look = this.cardLook?.(c);
    const titled = look?.icon
      ? html`<div class="board-titled">
          <img
            class="board-icon"
            src=${look.icon}
            alt=""
            loading="lazy"
            decoding="async"
            @load=${(e: Event) => ((e.currentTarget as HTMLImageElement).hidden = false)}
            @error=${(e: Event) => ((e.currentTarget as HTMLImageElement).hidden = true)}
          />${title}
        </div>`
      : title;
    return html`<li
      class="board-card ${c.row === this.cur ? 'sel' : ''} ${ranged ? 'ranged' : ''} ${c.row === this.carrying ? 'dragging' : ''} ${c.row === this.lifting ? 'lifting' : ''}"
      data-row=${c.row}
      data-tone=${look?.tone || nothing}
      ?readonly=${this.carryOnly}
      aria-label=${c.title || '–'}
      aria-description=${t('board-card-n-tap-chooses-it', { n, lane })}
      @focusin=${() => ((this.cur = c.row), (this.curLane = i))}
      @click=${(e: MouseEvent) => this.cardTap(c, e)}
      @dblclick=${(e: MouseEvent) => !this.pickable && !(e.target as HTMLElement).closest?.('to-text:not([readonly] *)') && this.openCard(c.row)}
    >
      ${this.face(c, titled)}
    </li>`;
  }
  /**
   * Which of a lane's other cards the slot is drawn before, or their count for the end; -1 when the card would not
   * land here.
   */
  private slotIn(l: Lane, i: number): number {
    if (this.carrying < 0 || this.over?.lane !== i) return -1;
    return Math.min(this.over.pos, l.cards.filter((c) => c.row !== this.carrying).length);
  }
  private lane(l: Lane, i: number) {
    const slot = this.slotIn(l, i);
    // The dragged card stays in the DOM, hidden, so that the element under the pointer is not replaced during the
    // drag.
    type Item = { card: Card; j: number } | 'slot';
    const items: Item[] = [];
    let k = 0;
    l.cards.forEach((card, j) => {
      if (card.row !== this.carrying && k++ === slot) items.push('slot');
      items.push({ card, j });
    });
    if (slot >= 0 && !items.includes('slot')) items.push('slot');
    const money = moneyColumn(this.view);
    const renaming = this.renaming === i;
    const sum = money >= 0 ? moneyShort(laneSum(this.view, i, money), this.currencyOf(money)) : '';
    const inHand = this.shaping === i;
    const look = inHand && this.shaped ? { ...this.lookOf(l), ...this.shaped } : this.lookOf(l);
    const width = typeof look.width === 'number' && !look.collapsed ? look.width : undefined;
    const tone = this.toneOf(l);
    // Add a card is under the cards of every open lane. In an empty lane a click anywhere under the head adds one
    // too.
    const adds = !this.readOnly && !this.carryOnly && !look.collapsed;
    const count = html`<span class="board-count" aria-label=${t('board-n-cards', { n: l.cards.length })}>${l.cards.length}</span>`;
    // A collapsed lane is a strip: a button with its name and count that opens it.
    const head = look.collapsed
      ? html`<header class="board-head folded" @focusin=${() => (this.curLane = i)}>
          <button type="button" class="board-unfold" title=${t('board-expand-lane')} @click=${() => this.setLook(i, { collapsed: false })}>
            <span class="board-folded-name">${l.name || t('board-lane')}</span>${count}
          </button>
          ${inHand ? this.handTools() : nothing}
        </header>`
      : html`<header
          class="board-head ${renaming ? 'renaming' : ''} ${this.laneCarries(i) ? 'carries' : ''}"
          ?readonly=${!renaming}
          @focusin=${() => (this.curLane = i)}
          @keydown=${(e: KeyboardEvent) => this.laneKey(e, i)}
          @dblclick=${(e: MouseEvent) => this.headDouble(e, i)}
          @pointerup=${(e: PointerEvent) => this.headTap(e, i)}
        >
        ${inHand ? this.dots(l, i, look) : nothing}
        <to-text
          class="board-lane-name"
          shape="line"
          no-bubble
          .blocks=${this.laneBlocks(l)}
          label=${renaming ? t('board-lane-name') : l.name || t('board-lane')}
          title=${this.lanesChange && !renaming ? this.renameHint() : nothing}
          placeholder=${t('board-lane-name')}
          @pointerup=${(e: PointerEvent) => this.laneTap(e, i)}
          @text-ops=${(e: CustomEvent<TextOps>) => this.onLaneOps(e, l)}
          @text-enter=${(e: Event) => (e.stopPropagation(), this.laneEnter(l, i))}
          @text-escape=${(e: Event) => this.resetLane(e, l, i)}
          @text-exit=${(e: Event) => e.stopPropagation()}
          @text-selectall=${(e: Event) => e.stopPropagation()}
        ></to-text>
        ${count}
        ${inHand ? this.handTools() : nothing}
        ${sum ? html`<span class="board-sum" title=${t('board-lane-total', { sum })}><span class="sr-only">${t('board-lane-total', { sum })}</span><span aria-hidden="true">${sum}</span></span>` : nothing}
      </header>`;
    return html`<section
      class="board-lane ${slot >= 0 ? 'over' : ''} ${i === this.carryingLane ? 'carried' : ''}"
      data-lane=${i}
      data-tone=${tone || nothing}
      data-width=${width ?? nothing}
      style=${width === undefined ? nothing : `--to-board-lane-w: ${width}rem`}
      ?data-collapsed=${!!look.collapsed}
      ?data-shaping=${inHand}
      data-drop=${this.dropAt(i) ?? nothing}
      aria-label=${l.name || t('board-lane')}
      @click=${(e: MouseEvent) => adds && !l.cards.length && (e.target === e.currentTarget || (e.target as Element).matches('.board-none')) && this.addToLane(l.name)}
    >
      ${inHand ? this.handle(l, i, 'start', width) : nothing}
      ${head}
      ${this.laneError && this.errorAt === i ? html`<p class="board-lane-error" role="alert">${this.laneError}</p>` : nothing}
      ${
        items.length
          ? html`<ol class="board-cards">
              ${repeat(
                items,
                (x) => (x === 'slot' ? 'slot' : x.card.row),
                (x) => (x === 'slot' ? html`<li class="board-slot" aria-hidden="true" style=${`height: ${Math.round(this.slotHeight)}px`}></li>` : this.card(l, x.card, x.j, i)),
              )}
            </ol>`
          : nothing
      }
      ${l.cards.some((c) => c.row !== this.carrying) || slot >= 0 ? nothing : html`<p class="to-hint board-none">${t('board-no-cards')}</p>`}
      ${adds ? html`<button type="button" class="to-btn board-add-card" @click=${() => this.addToLane(l.name)}>${icon(UI.plus, 16)}<span>${t('board-add-card')}</span></button>` : nothing}
      ${inHand ? this.handle(l, i, 'end', width) : nothing}
    </section>`;
  }
  /** A width handle: a separator with the width in rem as its value, or none while folded. */
  private handle(l: Lane, i: number, edge: Edge, width: number | undefined) {
    const now = width ?? (this.lookOf(l).collapsed ? undefined : Math.round(this.widthOf(i)));
    return html`<div
      class="board-handle"
      data-edge=${edge}
      role="separator"
      aria-orientation="vertical"
      tabindex="0"
      aria-label=${edge === 'start' ? t('board-lane-start-edge', { lane: l.name }) : t('board-lane-end-edge', { lane: l.name })}
      aria-valuemin=${LANE_MIN}
      aria-valuemax=${LANE_MAX}
      aria-valuenow=${now ?? nothing}
      @pointerdown=${(e: PointerEvent) => this.gripDown(e, i, edge)}
      @pointermove=${(e: PointerEvent) => this.gripMove(e)}
      @pointerup=${(e: PointerEvent) => this.gripUp(e, i)}
      @pointercancel=${() => ([this.grip, this.shaped] = [null, null])}
      @keydown=${(e: KeyboardEvent) => this.gripKey(e, i, edge)}
    ></div>`;
  }
  /** The color dots of the lane being shaped: no color, then the palette. The current one is pressed. */
  private dots(l: Lane, i: number, look: LaneLook) {
    const have = look.color ?? '';
    const dot = (color: string, label: string) =>
      html`<button
        type="button"
        class="board-dot"
        data-color=${color || nothing}
        style=${SWATCHES[color] ? `--to-board-dot: ${SWATCHES[color]}` : nothing}
        aria-label=${label}
        title=${label}
        aria-pressed=${String(have === color)}
        @click=${() => this.setLook(i, { color })}
      ></button>`;
    return html`<div class="board-dots" role="group" aria-label=${t('board-colors-of-lane', { lane: l.name })}>
      ${dot('', t('board-no-color'))}${LANE_COLORS.map((c) => dot(c, COLOR_NAMES[c]?.() ?? c))}
    </div>`;
  }
  /** The buttons of the lane being shaped (`HAND_TOOLS`). */
  private handTools() {
    return html`<span class="board-hand-tools">${HAND_TOOLS.map((id) =>
      cmdTool(
        BOARD.find((c) => c.id === id)!,
        this,
      ),
    )}</span>`;
  }
  /** The bar under chosen cards on a carry-only board: the commands that move them, Open, and Copy. */
  private carriedContext() {
    const s = this.rows.range ? this.rows.span() : null;
    const items = [
      { label: t('common-move-up'), icon: ArrowUp, keys: 'Alt+ArrowUp', disabled: !s || !this.runMove(s, -1), does: () => this.rows.move(-1) },
      { label: t('common-move-down'), icon: ArrowDown, keys: 'Alt+ArrowDown', disabled: !s || !this.runMove(s, 1), does: () => this.rows.move(1) },
      ...drawnIn(CHOSEN, 'context', this),
      '|',
      { label: t('common-copy'), icon: Copy, keys: 'Mod+C', does: () => this.rows.copyOut(false) },
    ];
    return html`<to-context class="to-rows-context board-context" .label=${t('board-chosen-cards')} .items=${items}></to-context>`;
  }
  render() {
    const v = this.view;
    return html`${
      this.readOnly || this.carryOnly
        ? nothing
        : html`<to-bar class="board-bar">
            ${cmdBar([[BOARD, this]])}
            <span class="to-hint board-total">${t('board-n-cards', { n: v.cards.length })}</span>
            ${this.undoTools()}
          </to-bar>`
    }
      <div class="board ${this.carrying >= 0 || this.carryingLane >= 0 ? 'carrying' : ''}" role="group" tabindex="-1" aria-label=${t('board-board')}>
        ${v.lanes.map((l, i) => this.lane(l, i))}
        ${this.lanesChange ? html`<button type="button" class="to-btn board-add-lane" @click=${() => this.insertLane(true)}>${icon(UI.plus, 18)}<span>${t('board-add-lane')}</span></button>` : nothing}
      </div>
      ${this.carryOnly ? this.carriedContext() : this.rows.renderContext()}
      <to-menu class="board-moveto" .label=${t('board-move-to')} .items=${this.moveToItems()}></to-menu>
      ${this.renderDialog()}`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToBoardEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-board-editor': ToBoardEditor;
  }
}
