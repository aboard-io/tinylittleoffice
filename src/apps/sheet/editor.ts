/**
 * <to-sheet-editor>: the Spreadsheet, a grid of <input>s over a document's table (model.ts). docs/editing.md, section
 * 4, describes the keys.
 *
 * A cell shows its value, and its formula only while it is edited in place (`typing`), so a screen reader reads the
 * value when the focus arrives. The strip above the grid always shows the formula. While a formula expects a value, a
 * tap on another cell inserts its reference instead of moving there. A rich cell is a <to-text>, and the grid's keys
 * are handled before it sees them.
 *
 * The table scrolls in its own box, and cells are focused without scrolling the page. Column widths are a view
 * setting and are not saved in the document.
 *
 * On a phone with the keyboard open the page's header hides (kit/ui/chrome.ts `editing`), and the selected cell is
 * kept in view as the box shrinks. Each column asks for a suitable keyboard, and the bar's ABC switches a number
 * column to letters.
 */
import { html, nothing, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { ArrowDown, ArrowUp, MoveHorizontal, Trash2 } from 'lucide';
import { cmdBar, cmdMenu } from '../../kit/ui/bar.ts';
import { contextOf, drawnIn, runKey } from '../../kit/core/commands.ts';
import COMMANDS from './commands.ts';
import type { TextOps, ToText, Sel } from '../../kit/text/text.ts';
import { type ChartKind } from '../../kit/draw/chart.ts';
import { clipText, docToHtml, GENERATOR, htmlToBlocks, clipOfItems, pasted } from '../../kit/text/clipboard.ts';
import { type ContextEntry, type ToContext } from '../../kit/ui/context.ts';
import { DocElement, type Entry, type Picked } from '../../kit/core/element.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import type { MenuItem, ToMenu } from '../../kit/ui/menu.ts';
import { toast } from '../../kit/core/say.ts';
import type { Found } from '../../kit/ui/find.ts';
import { fold } from '../../kit/share/search.ts';
import {
  COL_NAMES,
  FUNCTIONS,
  cellLink,
  MAX_COLS,
  ROWS,
  applyAll,
  clearCells,
  columnText,
  copyCells,
  fillCells,
  isError,
  isLocked,
  isText,
  parse,
  parseInline,
  pasteCells,
  plainText,
  rangeOf,
  rangeRef,
  rcToRef,
  runLength,
  writeInline,
  type Block,
  type ColType,
  type Column,
  type Doc,
  type Op,
  type Range,
  type Run,
} from '../../doc/index.ts';
import {
  MIN_COLS,
  WANTS_REF,
  closed,
  defaultType,
  holdRef,
  addColumn,
  currencyAt,
  deleteRows,
  insertRows,
  isLetterName,
  moveRows,
  putRect,
  readSheet,
  removable,
  removeColumn,
  rename,
  setCell,
  setChart,
  setLock,
  setType,
  sortBy,
  typeName,
  type SheetView,
} from './model.ts';
import { COLUMN_KINDS, choicesOf, kindItems } from '../../kit/text/columns.ts';
import { cellText, chartOf } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/context.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import '../../kit/text/text.ts';
import { remScale } from '../../kit/ui/zoom.ts';
import { reveal } from '../../kit/ui/scroll.ts';
import './style.css';

export const tag = 'to-sheet-editor';

/** A small badge that a page adds to a read-only sheet, such as a count of comments. It is not in the document. */
export interface SheetMark {
  /** The row, from 0, as in "docpick". */
  row: number;
  /** The column, from 0. Without it, the row's first cell. */
  col?: number;
  text: string;
  title?: string;
}

const MIN_COL = 48;
const ARROWS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** The width of an added column, when widths have been set by hand. */
const NEW_COL = 120;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** The selection before an edit, or the cells it wrote, for undo. */
type Mark = { sel: [number, number]; end: [number, number] | null };
/** Copied cells, as tab-separated text and as the suite's HTML. */
type ClipData = { text: string; html: string };
/** The caret in the cell being typed in, for the grid's keys. The cell is an <input> or a <to-text>. */
type Caret = { rich: boolean; atStart: boolean; atEnd: boolean; all: boolean; empty: boolean; selectAll(): void; toEnd(): void };
const flat = (s: string) => s.replace(/[\t\n]+/g, ' ');
const tsv = (rows: string[][]) => rows.map((row) => row.map(flat).join('\t')).join('\n');
/** A table's cells as text, with its column names as the first row. */
const tableCells = (b: Block) => (b.k === 'table' ? tsv([b.cols.map((c) => columnText(c.name, c.type, c.currency)), ...b.rows]) : '');

const typeOf = (id: ColType) => COLUMN_KINDS.find((x) => x.id === id) ?? COLUMN_KINDS[0];
/** The on-screen keyboard for a column type. */
const KEYBOARD: Partial<Record<ColType, 'decimal' | 'numeric'>> = { number: 'decimal', money: 'decimal', percent: 'decimal', date: 'numeric' };
/** Whether a cell is drawn as a <to-text>. A formula in a rich column is not. */
const isRich = (type: ColType, raw: string) => type === 'rich' && !raw.startsWith('=');
/** A selection of all the words of a rich cell. */
const whole = (runs: Run[]): Sel => ({ anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: runLength(runs) } });
let sheets = 0;

/** Follows a pointer until it lifts. */
function follow(el: HTMLElement, move: (e: PointerEvent) => void, done = () => {}) {
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    done();
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

export class ToSheetEditor extends DocElement<SheetView> {
  static properties: PropertyDeclarations = {
    sel: { state: true },
    end: { state: true },
    focused: { state: true },
    typing: { state: true },
    pointed: { state: true },
    rowsShown: { state: true },
    colsShown: { state: true },
    fillTo: { state: true },
    widths: { state: true },
    menuRow: { state: true },
    menuCol: { state: true },
    letters: { state: true },
    marks: { attribute: false },
  };
  /** The page's badges. An editable sheet does not draw them. */
  declare marks: SheetMark[];
  /** The selected cell. */
  declare sel: [number, number];
  /** The far corner of the selected block. The other corner is `sel`. */
  declare end: [number, number] | null;
  declare focused: boolean;
  /** The cell being edited in place, which shows its formula. All other cells show values. */
  declare typing: [number, number] | null;
  /** The rows drawn: those in use and a few more. It grows on the way down, up to ROWS. */
  declare rowsShown: number;
  /** Columns drawn past the table's own. They enter the document when something is typed in them. */
  declare colsShown: number;
  /** The block the fill handle would fill, while it is dragged. */
  declare fillTo: Range | null;
  /** Column widths in px, or null to fit the page. */
  declare widths: number[] | null;
  /** The row and the column whose menus are open. */
  declare menuRow: number;
  declare menuCol: number;
  /** Columns switched to the letters keyboard with ABC, until the page is left. */
  declare letters: ReadonlySet<number>;
  private dragging = false;
  /** The scroll box the ResizeObserver watches. */
  private watched: Element | null = null;
  /** A press on a cell without the focus. Its click selects the whole cell, where the browser would place a caret. */
  private pressed = false;
  /** A press on the cell with the focus. Its click edits the cell in place. */
  private again = false;
  /** The last thing copied from this sheet. Pasting it back moves the references in its formulas. */
  private clip: (ClipData & { r: number; c: number; cut: boolean }) | null = null;
  /** The selected cell's text when it got the focus, for Escape. */
  entered: { r: number; c: number; raw: string } | null = null;
  /** The reference last inserted by a tap, so that the next tap can replace it. */
  private picked: { r: number; c: number; start: number; end: number; from: [number, number]; to: [number, number] } | null = null;
  /** The mouse is down on a cell that was pointed at. Dragging makes a range. */
  private pointDrag = false;
  /** The cells a formula was last pointed at, highlighted until the caret moves away from the reference. */
  declare pointed: Range | null;
  /** The caret's place when the selected cell lost the focus. */
  private caret: { r: number; c: number; pos: number } | null = null;
  /** Makes the ids of this sheet's <datalist>s unique on the page. */
  private readonly uid = `sheet-${++sheets}`;
  /**
   * Each rich cell's paragraph as its editor last had it, reused while the cell has the same words so that the caret
   * stays.
   */
  private drafts = new Map<string, Block>();
  private ones = new WeakMap<Block, Block[]>();

  constructor() {
    super();
    this.sel = [0, 0];
    this.end = null;
    this.focused = false;
    this.typing = null;
    this.pointed = null;
    this.rowsShown = 30;
    this.colsShown = MIN_COLS;
    this.fillTo = null;
    this.widths = null;
    this.menuRow = 0;
    this.menuCol = 0;
    this.letters = new Set();
    this.marks = [];
  }

  protected read(doc: Doc): SheetView {
    return readSheet(doc);
  }

  /* ---------- what is drawn ---------- */

  /** The number of columns shown, at least three. */
  get cols(): number {
    return Math.max(this.view.cols.length, this.colsShown);
  }
  /** The columns to draw. Those past the table's edge have default types. */
  columns(): Column[] {
    const cols = [...this.view.cols];
    while (cols.length < this.cols) cols.push({ name: `Col${COL_NAMES[cols.length]}`, type: defaultType(cols.length) });
    return cols;
  }
  private get drawn(): number {
    return Math.min(ROWS, Math.max(this.rowsShown, this.view.used.rows + 6));
  }
  raw(r: number, c: number): string {
    return this.view.table.rows[r]?.[c] ?? '';
  }
  val(r: number, c: number) {
    return this.view.values[r]?.[c] ?? null;
  }
  /** Whether a cell is locked, by the document or because the sheet is read-only. */
  locked(r: number, c: number): boolean {
    return this.readOnly || isLocked(this.view.table.lock, r, c);
  }
  /** The detail of "docpick" on a read-only sheet: the table's block, and the cell's row and column from 0. */
  protected pickOf(el: Element): Picked | null {
    const td = el.closest<HTMLElement>('td[data-r]');
    return td && this.contains(td) ? { at: this.view.at, row: Number(td.dataset.r), col: Number(td.dataset.c) } : null;
  }
  private typingIn(r: number, c: number): boolean {
    return !!this.typing && this.typing[0] === r && this.typing[1] === c;
  }
  /** Starts editing a cell in place, with the caret at `pos` or at the end. */
  private typeIn(r: number, c: number, pos?: number) {
    this.typing = [r, c];
    void this.caretTo(pos ?? this.raw(r, c).length, this.querySelector<HTMLInputElement>(`#c${r}_${c}`));
  }
  /**
   * A cell's new text after typing. Until it is edited in place the input holds the value, not the formula, so what
   * was typed (`typed`) replaces everything.
   */
  private typedValue(r: number, c: number, input: HTMLInputElement, typed: string | null | undefined): string {
    return this.typingIn(r, c) ? input.value : (typed ?? input.value);
  }
  /** Writes a cell and starts editing it in place. */
  private typed(r: number, c: number, value: string) {
    this.typing = [r, c];
    this.setCell(r, c, value);
  }
  /** Records what a cell held when the focus arrived, for Escape. */
  private remember(r: number, c: number) {
    if (!this.entered || this.entered.r !== r || this.entered.c !== c) this.entered = { r, c, raw: this.raw(r, c) };
  }
  /** Forgets it when the focus leaves both the cell and the formula strip. */
  private forget(e: FocusEvent, r: number, c: number) {
    const to = e.relatedTarget;
    if (to instanceof HTMLElement && (to.matches('.sheet-fx .fx') || to.closest(`#c${r}_${c}`))) return;
    this.finish();
  }
  /** When a cell is left, closes a bracket missing at the end of its formula. */
  private finish() {
    const was = this.entered;
    this.entered = null;
    if (!was) return;
    const raw = this.raw(was.r, was.c);
    if (raw !== was.raw && closed(raw) !== raw) this.setCell(was.r, was.c, closed(raw));
  }
  /** Ticks a checkbox cell from a tap. The focus stays where it was, so no keyboard opens. */
  private toggleTick(r: number, c: number) {
    this.sel = [r, c];
    this.end = null;
    this.setCell(r, c, this.val(r, c) ? '' : 'x');
  }
  /** The nearest cell on the sheet. */
  onSheet(r: number, c: number): [number, number] {
    return [clamp(r, 0, ROWS - 1), clamp(c, 0, this.cols - 1)];
  }
  /** The selected block, at least one cell. */
  get range(): Range {
    return rangeOf(this.sel, this.end ?? this.sel);
  }
  get many(): boolean {
    return !!this.end && (this.end[0] !== this.sel[0] || this.end[1] !== this.sel[1]);
  }
  private cellAt(x: number, y: number): [number, number] | null {
    const td = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('td[data-r]');
    return td && this.contains(td) ? [Number(td.dataset.r), Number(td.dataset.c)] : null;
  }

  /* ---------- commands ---------- */

  /** Records the selection with every edit, for undo. */
  edit(ops: Op[], key?: string, mark?: unknown) {
    super.edit(ops, key, mark ?? ({ sel: [...this.sel], end: this.end && [...this.end] } satisfies Mark));
  }
  /** Undo and redo select the cells the edit touched. */
  protected undone(entry: Entry) {
    const m = entry.mark as Mark | undefined;
    if (!m) return;
    const [r, c] = m.sel;
    this.end = m.end;
    this.focusCell(r, c, true);
    this.entered = { r, c, raw: this.raw(r, c) };
  }
  /** The mark for a block of cells. */
  private markOf(g: Range): Mark {
    return { sel: [g.r0, g.c0], end: g.r0 === g.r1 && g.c0 === g.c1 ? null : [g.r1, g.c1] };
  }

  setCell(r: number, c: number, raw: string) {
    if (this.locked(r, c)) return;
    this.edit(setCell(this.doc, r, c, raw), `cell:${r}:${c}`);
  }
  /** The on-screen keyboard for a cell. Letters for a formula, or when ABC is on. */
  keyboard(r: number, c: number): 'decimal' | 'numeric' | 'text' {
    const want = KEYBOARD[this.columns()[c]?.type ?? 'text'];
    return !want || this.letters.has(c) || this.raw(r, c).startsWith('=') ? 'text' : want;
  }
  /** Whether ABC applies to the selected cell. */
  get numeric(): boolean {
    const [r, c] = this.sel;
    return !!KEYBOARD[this.columns()[c]?.type ?? 'text'] && !this.raw(r, c).startsWith('=');
  }
  /** ABC: switches the column between the letters and the numbers keyboard. The focus stays in the cell. */
  toggleLetters() {
    const c = this.sel[1];
    const next = new Set(this.letters);
    if (!next.delete(c)) next.add(c);
    this.letters = next;
  }
  /** Locks or unlocks the selected cells. */
  toggleLock() {
    const g = this.range;
    this.edit(setLock(this.doc, g, !this.locked(g.r0, g.c0)));
  }
  chart(kind: ChartKind | '') {
    this.edit(setChart(this.doc, kind));
  }
  /**
   * Fills the block down from its first row, or right from its first column. A single cell is filled from the one
   * above or to its left.
   */
  fill(down: boolean) {
    let g = this.range;
    if (!this.many) {
      if (down ? g.r0 === 0 : g.c0 === 0) return;
      g = down ? { ...g, r0: g.r0 - 1 } : { ...g, c0: g.c0 - 1 };
    }
    this.edit(putRect(this.doc, fillCells(this.view.table, down ? { ...g, r1: g.r0 } : { ...g, c1: g.c0 }, g)), undefined, this.markOf(this.range));
  }
  clear() {
    const g = this.range;
    this.edit(putRect(this.doc, clearCells(g)), undefined, this.markOf(g));
  }
  private rename(c: number, name: string) {
    this.edit(rename(this.doc, c, name));
  }

  /* ---------- clipboard ---------- */

  /**
   * A block for the clipboard: the raw cells as text, so that a paste here keeps formulas, and the shown values as an
   * HTML table for other programs.
   */
  private clipData(g: Range): ClipData {
    const text = copyCells(this.view.table, g);
    const cols = this.columns();
    const shown: string[][] = [];
    for (let r = g.r0; r <= g.r1; r++) shown.push(Array.from({ length: g.c1 - g.c0 + 1 }, (_, i) => cellText(this.val(r, g.c0 + i), cols[g.c0 + i]?.type, currencyAt(this.view, g.c0 + i))));
    const [head, ...rows] = shown;
    return { text, html: docToHtml([{ k: 'table', cols: head.map((name) => ({ name, type: 'text' })), rows }]) };
  }
  /**
   * Copies the block, and empties it for a cut. Writes to `data` in a clipboard event, else to the system clipboard.
   */
  copyOut(cut: boolean, data?: DataTransfer | null) {
    const g = this.range;
    const d = this.clipData(g);
    this.clip = { ...d, r: g.r0, c: g.c0, cut };
    if (data) {
      data.setData('text/plain', d.text);
      data.setData('text/html', d.html);
    } else {
      const plain = () => navigator.clipboard?.writeText(d.text).catch(() => undefined);
      try {
        void navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([d.text], { type: 'text/plain' }), 'text/html': new Blob([d.html], { type: 'text/html' }) })]).catch(plain);
      } catch {
        void plain();
      }
    }
    if (cut) this.clear();
  }

  /** Whether a clipboard event is in a column's name, where the browser handles it. */
  private inName = (e: ClipboardEvent) => (e.target as HTMLElement | null)?.closest?.('thead input.cn') != null;

  /** Captured, before a rich cell's editor. Selected words in a cell are left to the browser or that editor. */
  private onCopy = (e: ClipboardEvent) => {
    if (this.inName(e)) return;
    const input = e.target as HTMLInputElement;
    const some = !(input instanceof HTMLInputElement) || (input.selectionStart !== input.selectionEnd && !(input.selectionStart === 0 && input.selectionEnd === input.value.length));
    // When part of a cell's text is selected, the browser copies the text.
    if (!this.many && some) return;
    e.preventDefault();
    e.stopPropagation();
    this.copyOut(e.type === 'cut', e.clipboardData);
  };

  /**
   * A paste as cells. A copy from this sheet keeps its place, so that formulas can move. A table from another
   * document has its names as the first row, and words become a row per line.
   */
  private asCells(data: ClipData): { text: string; ours: ToSheetEditor['clip'] } {
    const text = data.text.replace(/\r\n?/g, '\n');
    const ours = this.clip && this.clip.text === text.replace(/\n$/, '') ? this.clip : null;
    if (ours) return { text, ours };
    const html = data.html ?? '';
    const table = /<table[\s>]/i.test(html);
    if (html.includes(`content="${GENERATOR}"`)) {
      const blocks = parse(clipText({ text, html })).blocks;
      const t = blocks.find((b) => b.k === 'table');
      if (t) return { text: tableCells(t), ours: null };
      // The text of a copy from another sheet is cells already.
      if (table) return { text, ours: null };
      const words = blocks.filter(isText).map((b) => plainText(b.runs));
      return { text: words.length ? words.map(flat).join('\n') : text, ours: null };
    }
    const t = table ? htmlToBlocks(html).find((b) => b.k === 'table') : undefined;
    return { text: t ? tableCells(t) : text, ours: null };
  }

  /** Pastes at the selected cell, or one value over the whole block. */
  private pasteIn(text: string, ours: ToSheetEditor['clip']) {
    const g = this.range;
    // A copy shifts its formulas' references by the distance moved. A cut keeps them.
    const moved = ours && !ours.cut ? { dr: g.r0 - ours.r, dc: g.c0 - ours.c } : undefined;
    const block = /[\t\n]/.test(text.replace(/\n$/, ''));
    // A block wider than the sheet adds columns, up to Z.
    const widest = Math.max(
      ...text
        .replace(/\n$/, '')
        .split('\n')
        .map((line) => line.split('\t').length),
    );
    const cols = this.columns();
    while (block && cols.length < Math.min(MAX_COLS, g.c0 + widest)) cols.push({ name: `Col${COL_NAMES[cols.length]}`, type: defaultType(cols.length) });
    const done = pasteCells({ cols }, g.r0, g.c0, text, moved, this.many ? g : undefined);
    this.edit(putRect(this.doc, done), undefined, this.markOf(done.range));
    this.colsShown = Math.max(this.colsShown, done.range.c1 + 1);
    this.end = [done.range.r1, done.range.c1];
    this.focusCell(done.range.r0, done.range.c0, true);
  }

  private onPaste = (e: ClipboardEvent) => {
    if (this.inName(e)) return;
    const { text, ours } = this.asCells(pasted(e.clipboardData));
    const block = /[\t\n]/.test(text.replace(/\n$/, ''));
    // A single value goes into the cell as ordinary text.
    if (!block && !ours && !this.many) return;
    e.preventDefault();
    e.stopPropagation();
    this.pasteIn(text, ours);
  };

  /** The bar's Paste: the system clipboard if the page may read it, else `clip`. */
  async pasteFromClipboard() {
    let data: ClipData | null = null;
    try {
      data = await clipOfItems(await navigator.clipboard.read());
    } catch {
      try {
        data = { text: await navigator.clipboard.readText(), html: '' };
      } catch {
        // Refused, so use `clip`.
      }
    }
    if (!data?.text && !data?.html) data = this.clip;
    if (!data) return;
    const { text, ours } = this.asCells(data);
    if (text) this.pasteIn(text, ours);
  }

  /* ---------- the bar under a block ---------- */

  /** The commands in the bar under a block. */
  private contextItems(): ContextEntry[] {
    return contextOf(COMMANDS, this) as ContextEntry[];
  }
  /** The block's box on the screen. */
  private blockRect(): DOMRect | null {
    const g = this.range;
    const a = this.querySelector(`td[data-r="${g.r0}"][data-c="${g.c0}"]`)?.getBoundingClientRect();
    const b = this.querySelector(`td[data-r="${g.r1}"][data-c="${g.c1}"]`)?.getBoundingClientRect();
    return a && b ? new DOMRect(a.left, a.top, b.right - a.left, b.bottom - a.top) : null;
  }
  /**
   * Keeps the selected cell in view when the scroll box changes height, for example when a phone's keyboard opens.
   */
  private boxWatch = new ResizeObserver(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const at = document.activeElement;
    const td = at instanceof HTMLElement && this.contains(at) ? at.closest('td') : null;
    if (!td) return;
    this.reveal(at as HTMLElement);
    // Scroll the box itself into view too (kit/ui/scroll.ts).
    reveal(td);
  });
  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('selectionchange', this.onSelectionChange);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.boxWatch.disconnect();
    document.removeEventListener('selectionchange', this.onSelectionChange);
  }
  /** Removes the highlight of pointed cells once the caret is no longer right after the reference. */
  private onSelectionChange = () => {
    if (!this.pointed) return;
    const ed = this.editor();
    if (!ed || !this.pointing(ed)) this.pointed = null;
  };
  protected updated(changed: Map<PropertyKey, unknown>) {
    super.updated(changed);
    const box = this.querySelector('.sheet-scroll');
    if (box && box !== this.watched) {
      this.boxWatch.disconnect();
      this.boxWatch.observe(box);
      this.watched = box;
    }
    const bar = this.querySelector<ToContext>('.sheet-context');
    if (!bar) return;
    // Shows the bar while a block is selected. Under a finger it goes above the block, to keep the fill handle clear.
    if (this.many && !this.fillTo) bar.show(() => this.blockRect(), matchMedia('(pointer: coarse)').matches ? 'above' : 'below');
    else bar.hide();
  }

  /* ---------- fill handle ---------- */

  private onFillDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    const src = this.range;
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      /* The pointer is already gone. The listeners below still work. */
    }
    if (e.pointerType !== 'mouse') {
      // Under a finger the handle extends the selection, because dragging across cells scrolls. The bar has Fill.
      this.sel = [src.r0, src.c0];
      follow(handle, (ev) => {
        const at = this.cellAt(ev.clientX, ev.clientY);
        if (at) this.end = at;
      });
      return;
    }
    const move = (ev: PointerEvent) => {
      const at = this.cellAt(ev.clientX, ev.clientY);
      if (!at) return;
      // Fill in one direction: the one the pointer has moved furthest in.
      const dr = at[0] > src.r1 ? at[0] - src.r1 : at[0] < src.r0 ? at[0] - src.r0 : 0;
      const dc = at[1] > src.c1 ? at[1] - src.c1 : at[1] < src.c0 ? at[1] - src.c0 : 0;
      this.fillTo =
        !dr && !dc ? null : Math.abs(dr) >= Math.abs(dc) ? { ...src, r0: Math.min(src.r0, at[0]), r1: Math.max(src.r1, at[0]) } : { ...src, c0: Math.min(src.c0, at[1]), c1: Math.max(src.c1, at[1]) };
    };
    follow(handle, move, () => {
      const dest = this.fillTo;
      this.fillTo = null;
      if (!dest) return;
      this.edit(putRect(this.doc, fillCells(this.view.table, src, dest)), undefined, this.markOf(dest));
      this.sel = [dest.r0, dest.c0];
      this.end = [dest.r1, dest.c1];
    });
  };

  /* ---------- adding and removing rows ---------- */

  /** The rows a row command acts on: the selected ones if they include r, else r. */
  rowsFor(r = this.sel[0]): [number, number] {
    const g = this.range;
    return r >= g.r0 && r <= g.r1 ? [g.r0, g.r1] : [r, r];
  }
  insertRowsAt(below: boolean, r?: number) {
    const [r0, r1] = this.rowsFor(r);
    const n = r1 - r0 + 1;
    if (this.view.used.rows + n > ROWS) return void toast(t('sheet-is-full-its-last-rows'));
    const at = below ? r1 + 1 : r0;
    this.edit(insertRows(this.doc, at, n));
    // Select the new rows, ready to type in.
    this.sel = [at, this.sel[1]];
    this.end = n > 1 ? [at + n - 1, this.sel[1]] : null;
    this.focusCell(at, this.sel[1], n > 1);
  }
  deleteRowsAt(r?: number) {
    const [r0, r1] = this.rowsFor(r);
    this.edit(deleteRows(this.doc, r0, r1));
    this.end = null;
    this.focusCell(Math.min(r0, ROWS - 1), this.sel[1]);
  }
  /** Moves the selected rows, or row r, and the selection with them. */
  moveRowsBy(by: number, r?: number) {
    const [r0, r1] = this.rowsFor(r);
    const ops = moveRows(this.doc, r0, r1, by);
    if (!ops.length) return;
    this.edit(ops);
    this.end = this.end && [this.end[0] + by, this.end[1]];
    this.focusCell(this.sel[0] + by, this.sel[1], true);
  }
  /** A tap on a row's number selects the row and opens its menu. */
  private async openRowMenu(r: number, from: HTMLElement) {
    const [r0, r1] = this.rowsFor(r);
    if (r0 === r1) {
      this.sel = [r, 0];
      this.end = [r, this.cols - 1];
    }
    this.menuRow = r;
    await this.updateComplete;
    const menu = this.querySelector<ToMenu>('.sheet-rowmenu')!;
    await menu.updateComplete;
    menu.openAt(from);
  }
  /* ---------- adding and removing columns ---------- */

  /** Adds a column before column `at`. */
  addColumn(at: number) {
    if (this.cols >= MAX_COLS) return void toast(t('sheet-is-as-wide-as-it'));
    if (at >= this.view.table.cols.length) {
      // Past the table's edge the column is only drawn until something is typed in it.
      this.colsShown = Math.max(this.colsShown, at + 1);
    } else {
      const ops = addColumn(this.doc, at);
      if (!ops) return;
      this.edit(ops);
    }
    if (this.widths) this.widths = [...this.widths.slice(0, at), NEW_COL, ...this.widths.slice(at)];
    this.focusCell(this.sel[0], at);
  }
  private removeColumn(c: number) {
    if (!removable(this.view, c)) return;
    if (c >= this.view.table.cols.length) this.colsShown = Math.max(MIN_COLS, this.cols - 1);
    else this.edit(removeColumn(this.doc, this.view, c));
    this.colsShown = Math.max(MIN_COLS, Math.min(this.colsShown, this.cols - 1));
    if (this.widths) this.widths = this.widths.filter((_, i) => i !== c);
    this.focusCell(this.sel[0], Math.min(c, this.cols - 1));
  }
  /** A tap on a column's letter selects the column and opens its menu. */
  private async openColMenu(c: number, from: HTMLElement) {
    const g = this.range;
    if (!this.many || c < g.c0 || c > g.c1) {
      this.sel = [0, c];
      this.end = [Math.max(1, this.view.used.rows) - 1, c];
    }
    this.menuCol = c;
    await this.updateComplete;
    const menu = this.querySelector<ToMenu>('.sheet-colmenu')!;
    await menu.updateComplete;
    menu.openAt(from);
  }
  /** A column's menu: its type, sorting, a new column, removing it. */
  private colItems(): MenuItem[] {
    const c = this.menuCol;
    const cols = this.columns();
    const letter = COL_NAMES[c];
    const may = removable(this.view, c);
    return [
      ...kindItems(cols[c], t('common-column-c-holds', { c: letter }), (type, currency) => this.edit(setType(this.doc, c, type, currency))),
      { group: t('sheet-sort-rows-by-it'), label: t('sheet-low-to-high'), icon: ArrowDown, does: () => this.edit(sortBy(this.doc, c, false)) },
      { group: t('sheet-sort-rows-by-it'), label: t('sheet-high-to-low'), icon: ArrowUp, does: () => this.edit(sortBy(this.doc, c, true)) },
      { group: t('common-columns'), label: t('sheet-fit-this-column-to-its'), icon: MoveHorizontal, does: () => this.fitColumn(c) },
      { group: t('common-columns'), label: t('common-add-column-after'), icon: UI.plus, disabled: this.cols >= MAX_COLS, does: () => this.addColumn(c + 1) },
      {
        group: t('common-columns'),
        label: t('common-remove-this-column'),
        icon: Trash2,
        disabled: !may,
        hint: may ? undefined : c < this.view.table.cols.length ? t('sheet-keeps-one-column') : t('sheet-three-at-least'),
        does: () => this.removeColumn(c),
      },
    ];
  }

  /* ---------- Insert ▾ and the chart ---------- */

  /** Insert ▾: the commands, then the functions of the formula language. */
  private inserts(): MenuItem[] {
    return [
      ...drawnIn(COMMANDS, 'menu:insert', this),
      ...FUNCTIONS.map(([name, args, what]) => ({ group: t('sheet-function'), label: `${name}(${args})`, hint: what, does: () => this.insertFunction(name) })),
    ];
  }
  /** Makes every column as wide as its text. */
  showAll() {
    this.widths = this.columns().map((_, c) => this.naturalWidth(c));
  }

  /* ---------- rich cells ---------- */

  /** A rich cell's words as the paragraph its <to-text> edits. The same array while the words are the same. */
  private richBlocks(r: number, c: number): Block[] {
    const key = `${r}:${c}`;
    const raw = this.raw(r, c);
    let b = this.drafts.get(key);
    if (b?.k !== 'p' || writeInline(b.runs) !== raw) this.drafts.set(key, (b = { k: 'p', runs: parseInline(raw) }));
    let one = this.ones.get(b);
    if (!one) this.ones.set(b, (one = [b]));
    return one;
  }
  /** Writes what was typed in a rich cell. Typing in one cell is one undo step. A locked cell does not change. */
  private onRichOps(e: CustomEvent<TextOps>, r: number, c: number) {
    e.stopPropagation();
    if (this.locked(r, c)) return void this.requestUpdate();
    const { ops, kind } = e.detail;
    const runs = applyAll({ head: {}, blocks: this.richBlocks(r, c) }, ops).blocks.flatMap((b) => (isText(b) ? b.runs : []));
    const block: Block = { k: 'p', runs };
    this.drafts.set(`${r}:${c}`, block);
    this.edit(setCell(this.doc, r, c, writeInline(runs)), kind === 'type' ? `cell:${r}:${c}` : undefined);
    this.requestUpdate();
  }
  /** The caret in a rich cell. */
  private richCaret(x: ToText): Caret {
    const runs = (x.blocks[0] as { runs?: Run[] } | undefined)?.runs ?? [];
    const len = runLength(runs);
    const s = x.sel;
    const [a, b] = s ? [Math.min(s.anchor.offset, s.focus.offset), Math.max(s.anchor.offset, s.focus.offset)] : [len, len];
    return {
      rich: true,
      atStart: b === 0,
      atEnd: a === len,
      all: a === 0 && b === len,
      empty: !len,
      selectAll: () => (x.sel = whole(runs)),
      toEnd: () => (x.sel = { anchor: { block: 0, offset: len }, focus: { block: 0, offset: len } }),
    };
  }
  /** The caret in a cell's <input>. */
  private inputCaret(input: HTMLInputElement): Caret {
    const [a, b, len] = [input.selectionStart ?? 0, input.selectionEnd ?? 0, input.value.length];
    return {
      rich: false,
      atStart: a === 0 && b === 0,
      atEnd: a === len && b === len,
      all: a === 0 && b === len,
      empty: !len,
      selectAll: () => input.select(),
      toEnd: () => input.setSelectionRange(len, len),
    };
  }
  /** Selects the cell that got the focus. */
  private entering(r: number, c: number, el: HTMLElement) {
    if (r !== this.sel[0] || c !== this.sel[1]) this.end = null;
    if (!this.typingIn(r, c)) this.typing = null;
    this.sel = [r, c];
    this.focused = true;
    this.remember(r, c);
    this.reveal(el);
  }
  private leaving(e: FocusEvent, r: number, c: number) {
    const x = e.currentTarget as HTMLElement;
    // The focus is still in the cell's link or note box.
    if (e.relatedTarget instanceof Node && x.contains(e.relatedTarget)) return;
    this.focused = false;
    this.typing = null;
    this.forget(e, r, c);
  }

  /* ---------- Find in this document (kit/ui/find.ts) ---------- */

  /** Finds the cells that contain every word, as typed or as shown. */
  find(terms: string[]): Found {
    const cols = this.columns();
    const hits: [number, number][] = [];
    for (let r = 0; r < this.view.used.rows; r++)
      for (let c = 0; c < cols.length; c++) {
        const raw = this.raw(r, c);
        if (!raw) continue;
        const words = fold(`${raw} ${cellText(this.val(r, c), cols[c]?.type, currencyAt(this.view, c))}`);
        if (terms.every((term) => words.includes(term))) hits.push([r, c]);
      }
    // Selects and shows a match. The focus stays in the find bar until it closes.
    const go = (i: number) => {
      const [r, c] = hits[i] ?? [];
      if (r === undefined) return;
      if (r >= this.drawn - 2) this.rowsShown = Math.min(ROWS, r + 20);
      this.end = null;
      this.entered = null;
      this.typing = null;
      this.sel = [r, c];
      void this.updateComplete.then(() => {
        const el = this.querySelector<HTMLElement>(`#c${r}_${c}`);
        if (el) this.reveal(el);
      });
    };
    return { count: hits.length, go, leave: () => this.focusCell(...this.sel) };
  }

  /* ---------- focus and the caret ---------- */

  /** Focuses A1. */
  focusFirst() {
    this.focusCell(0, 0);
  }
  focusCell(row: number, col: number, keepBlock = false) {
    const [r, c] = this.onSheet(row, col);
    // Draw more rows near the bottom.
    if (r >= this.drawn - 2) this.rowsShown = Math.min(ROWS, this.drawn + 20);
    if (!keepBlock) this.end = null;
    if (r !== this.sel[0] || c !== this.sel[1]) this.finish();
    // Moving to a cell ends editing in place.
    this.typing = null;
    this.sel = [r, c];
    void this.updateComplete.then(async () => {
      const el = this.querySelector<HTMLElement>(`#c${r}_${c}`);
      if (!el) return;
      if (el.localName === 'to-text') {
        // Select a rich cell's words, so that typing replaces them. This also focuses its editor.
        const x = el as ToText;
        await x.updateComplete;
        x.sel = whole((x.blocks[0] as { runs?: Run[] } | undefined)?.runs ?? []);
        this.reveal(x);
        return;
      }
      const input = el as HTMLInputElement;
      // `focus()` would scroll the page too. `reveal` scrolls only the table's box.
      input.focus({ preventScroll: true });
      input.select();
      this.reveal(input);
    });
  }

  /** Scrolls the table's box to show a cell clear of the sticky headers. */
  private reveal(el: HTMLElement) {
    const box = this.querySelector<HTMLElement>('.sheet-scroll');
    const td = el.closest('td');
    if (!box || !td) return;
    const b = box.getBoundingClientRect();
    const td0 = td.getBoundingClientRect();
    const head = this.querySelector('table.sheet thead')?.getBoundingClientRect().height ?? 0;
    const side = this.querySelector('table.sheet th.row')?.getBoundingClientRect().width ?? 0;
    if (td0.top < b.top + head) box.scrollTop -= b.top + head - td0.top;
    else if (td0.bottom > b.bottom) box.scrollTop += td0.bottom - b.bottom;
    if (td0.left < b.left + side) box.scrollLeft -= b.left + side - td0.left;
    else if (td0.right > b.right) box.scrollLeft += td0.right - b.right;
  }

  /** The <input> being typed in: a cell or the formula strip. */
  private editor(): HTMLInputElement | null {
    const a = document.activeElement;
    if (!(a instanceof HTMLInputElement) || !this.contains(a)) return null;
    if (a.matches('.sheet-fx .fx')) return a;
    // A cell that is not edited in place shows its value, so nothing is being typed there.
    const td = a.closest<HTMLElement>('td[data-r]');
    return td && this.typingIn(Number(td.dataset.r), Number(td.dataset.c)) ? a : null;
  }

  /** Sets the caret in a field once its new value is drawn. */
  private async caretTo(pos: number, ed?: HTMLInputElement | null) {
    await this.updateComplete;
    const [r, c] = this.sel;
    const el = ed ?? this.querySelector<HTMLInputElement>(`#c${r}_${c}`);
    if (!el) return;
    el.focus({ preventScroll: true });
    // Wait for the cell to show its formula.
    await this.updateComplete;
    el.setSelectionRange(pos, pos);
  }

  /**
   * Inserts a cell's reference at the caret while a formula expects one, replacing the one inserted just before.
   * `stretch` makes that one a range to this cell. False when the formula does not expect a value.
   */
  private point(ed: HTMLInputElement, r: number, c: number, stretch = false): boolean {
    const [sr, sc] = this.sel;
    const val = this.raw(sr, sc);
    if (!val.startsWith('=') || (r === sr && c === sc)) return false;
    let start = ed.selectionStart ?? val.length;
    const end = ed.selectionEnd ?? start;
    const p = this.pointing(ed);
    if (p) start = p.start;
    else if (!WANTS_REF.test(val.slice(0, start))) return false;
    const from: [number, number] = stretch && p ? p.from : [r, c];
    const over = rangeOf(from, [r, c]);
    const ref = rangeRef(over);
    this.setCell(sr, sc, val.slice(0, start) + ref + val.slice(end));
    this.picked = { r: sr, c: sc, start, end: start + ref.length, from, to: [r, c] };
    this.pointed = null;
    // Set the highlight after the caret has moved, or `onSelectionChange` would remove it.
    void this.caretTo(start + ref.length, ed).then(() => (this.pointed = this.pointing(ed) ? over : null));
    return true;
  }

  /** The reference last inserted, if the caret is still right after it. */
  private pointing(ed: HTMLInputElement) {
    const [sr, sc] = this.sel;
    const p = this.picked;
    const at = ed.selectionStart;
    return p && p.r === sr && p.c === sc && at === p.end && ed.selectionEnd === p.end && p.end <= this.raw(sr, sc).length ? p : null;
  }

  /** Tapping a cell while a formula expects a value inserts its reference. */
  private onCellDown(e: MouseEvent, r: number, c: number) {
    // The click after a pointing tap or a Shift+click must not select or edit the cell.
    this.pressed = this.again = false;
    const ed = this.editor();
    if (ed && this.point(ed, r, c, e.shiftKey)) {
      e.preventDefault();
      this.pointDrag = true;
      window.addEventListener('mouseup', () => (this.pointDrag = false), { once: true });
      return;
    }
    if (e.shiftKey) {
      // Shift+click extends the block. The first cell keeps the focus.
      e.preventDefault();
      this.end = [r, c];
      return;
    }
    this.end = null;
    // A press on the cell with the focus is a second tap.
    const cell = (e.currentTarget as HTMLElement).querySelector(`#c${r}_${c}`);
    this.again = !!cell && cell.contains(document.activeElement);
    this.pressed = !this.again;
    this.dragging = true;
    window.addEventListener('mouseup', () => (this.dragging = false), { once: true });
  }

  /** Dragging the mouse across cells selects a block, or extends a pointed reference to a range. */
  private onCellOver(e: MouseEvent, r: number, c: number) {
    const ed = this.pointDrag && e.buttons === 1 ? this.editor() : null;
    if (ed && this.pointing(ed)) return void this.point(ed, r, c, true);
    if (!this.dragging || e.buttons !== 1) return;
    if (r === this.sel[0] && c === this.sel[1] && !this.end) return;
    this.end = [r, c];
    getSelection()?.removeAllRanges();
  }

  /**
   * The arrow keys point at cells as a tap does, while a formula expects a value. Shift extends to a range. Left and
   * Right do so only at the end of the formula, so that they can still move the caret inside it.
   */
  private pointWithKey(e: KeyboardEvent): boolean {
    const move = ARROWS[e.key];
    const ed = this.editor();
    if (!move || !ed || e.altKey || e.ctrlKey || e.metaKey) return false;
    const [sr, sc] = this.sel;
    const val = this.raw(sr, sc);
    const at = ed.selectionStart ?? 0;
    const p = this.pointing(ed);
    if (!val.startsWith('=') || (!p && (e.shiftKey || !WANTS_REF.test(val.slice(0, at))))) return false;
    if (move[1] !== 0 && at !== val.length) return false;
    const [fr, fc] = p ? p.to : [sr, sc];
    e.preventDefault();
    this.point(ed, ...this.onSheet(fr + move[0], fc + move[1]), e.shiftKey);
    return true;
  }

  private insertFunction(name: string) {
    const [r, c] = this.sel;
    const val = this.raw(r, c);
    const text = name + '(';
    if (!val.startsWith('=')) {
      this.typed(r, c, '=' + text);
      void this.caretTo(text.length + 1);
      return;
    }
    const pos = this.caret && this.caret.r === r && this.caret.c === c ? Math.min(this.caret.pos, val.length) : val.length;
    this.typed(r, c, val.slice(0, pos) + text + val.slice(pos));
    void this.caretTo(pos + text.length);
  }

  /* ---------- column widths ---------- */

  /** The width that shows every value in column c, in the sheet's px. */
  naturalWidth(c: number): number {
    const sample = this.querySelector<HTMLInputElement>('table.sheet td input');
    const ctx = document.createElement('canvas').getContext('2d');
    if (!sample || !ctx) return 120;
    const cs = getComputedStyle(sample);
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    let w = 0;
    const type = this.columns()[c].type;
    for (let r = 0; r < this.view.used.rows; r++) w = Math.max(w, ctx.measureText(cellText(this.val(r, c), type, currencyAt(this.view, c))).width);
    return Math.max(MIN_COL, Math.ceil((w + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) / remScale() + 6));
  }
  private currentWidths(): number[] {
    if (this.widths) return this.widths.slice();
    // Measured on the screen, then converted to the sheet's px.
    const k = remScale();
    return [...this.querySelectorAll<HTMLElement>('table.sheet thead th[scope=col]')].slice(0, this.cols).map((th) => th.getBoundingClientRect().width / k);
  }
  private onGripDown(e: PointerEvent, c: number) {
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    const base = this.currentWidths();
    const x0 = e.clientX;
    const z = remScale();
    grip.setPointerCapture(e.pointerId);
    follow(grip, (ev) => {
      const w = base.slice();
      w[c] = Math.max(MIN_COL, Math.round(base[c] + (ev.clientX - x0) / z));
      this.widths = w;
    });
  }
  /** The width handle's keys: Left and Right change the width, Enter fits the text. */
  private onGripKey(e: KeyboardEvent, c: number) {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === 'Enter') this.fitColumn(c);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const w = this.currentWidths();
      w[c] = Math.max(MIN_COL, Math.round(w[c] + (e.key === 'ArrowLeft' ? -step : step)));
      this.widths = w;
    } else return;
    e.preventDefault();
  }
  private fitColumn(c: number) {
    const w = this.currentWidths();
    w[c] = this.naturalWidth(c);
    this.widths = w;
  }

  /* ---------- keys ---------- */

  /** Selects everything from A1 to the last row in use. */
  selectAll() {
    this.end = [Math.max(1, this.view.used.rows) - 1, this.cols - 1];
    this.focusCell(0, 0, true);
  }

  /**
   * Keys in a column's name. Enter keeps it and Escape restores it. Both move the focus to the column's first cell.
   */
  private nameKey(e: KeyboardEvent, c: number, was: string) {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') (e.target as HTMLInputElement).value = was;
    this.focusCell(0, c);
  }
  /** Escape in a cell: restores its text and keeps the focus there. */
  cancelEdit(r: number, c: number) {
    const b = this.entered;
    if (b && b.r === r && b.c === c && this.raw(r, c) !== b.raw) this.setCell(r, c, b.raw);
    this.entered = { r, c, raw: this.raw(r, c) };
    this.focusCell(r, c);
  }

  /** The cell a key was typed in and its caret, while the key's command runs. */
  here: { r: number; c: number; at: Caret | null } | null = null;
  /**
   * The grid's keys. They are handled before a rich cell's editor, except for the ones it uses itself: marks, Escape
   * and Select All.
   */
  private onKey(e: KeyboardEvent, r: number, c: number, at: Caret) {
    if (e.defaultPrevented || e.isComposing) return;
    if (this.pointWithKey(e)) return;
    // The cell shows its value. A key that moves the caret starts editing in place, with the caret where the key
    // would have put it in the formula.
    if (!at.rich && !this.typingIn(r, c) && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key;
      const pos = k === 'Home' || (k === 'ArrowLeft' && !at.atStart) ? 0 : k === 'End' || (k === 'ArrowRight' && !at.atEnd) ? this.raw(r, c).length : null;
      if (pos !== null) {
        e.preventDefault();
        this.typeIn(r, c, pos);
        return;
      }
    }
    this.here = { r, c, at };
    try {
      if (runKey(e, COMMANDS, this)) return;
    } finally {
      this.here = null;
    }
    // The keys for marks work only in rich cells. Elsewhere, stop the browser's own action.
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && ['b', 'i', 'u', 'k'].includes(e.key.toLowerCase()) && !at.rich) e.preventDefault();
  }
  /** Mod+A: selects the cell's text, then the whole sheet. */
  selectAllKey(): boolean {
    const at = this.here?.at;
    if (!at || at.rich || (!this.many && !at.all && !at.empty)) return false;
    this.selectAll();
    return true;
  }
  /** Mod+Enter: ends editing and stays on the cell. */
  doneHere() {
    const h = this.here;
    if (!h?.at) return false;
    this.entered = { r: h.r, c: h.c, raw: this.raw(h.r, h.c) };
    // Select the value once it is drawn.
    this.typing = null;
    const at = h.at;
    void this.updateComplete.then(() => at.selectAll());
  }
  /** F2: edits the cell in place, with the caret at the end. */
  editHere(): boolean {
    const h = this.here;
    if (!h?.at) return false;
    if (h.at.rich) h.at.toEnd();
    else this.typeIn(h.r, h.c);
    return true;
  }
  /** F4: cycles the "$"s of the reference at the caret (`holdRef`). */
  holdHere(): boolean {
    const ed = this.editor();
    const next = ed && holdRef(ed.value, ed.selectionEnd ?? ed.value.length);
    if (!next) return false;
    const [r, c] = this.sel;
    if (!isLocked(this.view.table.lock, r, c)) this.setCell(r, c, next.raw);
    void this.caretTo(next.caret, ed);
    return true;
  }
  /** Tab and Shift+Tab: the next or previous cell, row by row. At the ends of the sheet the focus leaves it. */
  tabKey(back: boolean): boolean {
    const h = this.here;
    if (!h) return false;
    const { r, c } = h;
    const last = this.cols - 1;
    const to: [number, number] | null = back ? (c > 0 ? [r, c - 1] : r > 0 ? [r - 1, last] : null) : c < last ? [r, c + 1] : r < ROWS - 1 ? [r + 1, 0] : null;
    if (!to) return false;
    this.focusCell(...to);
    return true;
  }
  /** Shift+arrows extend the block. Sideways they do so only when no text in the cell is selected. */
  stretch(arrow: [number, number] | undefined): boolean {
    const at = this.here?.at;
    if (!arrow || !(arrow[0] !== 0 || at?.all || this.many)) return false;
    const [fr, fc] = this.end ?? this.sel;
    this.end = this.onSheet(fr + arrow[0], fc + arrow[1]);
    return true;
  }
  /** Space ticks a checkbox cell. */
  tickHere(): boolean {
    const h = this.here;
    if (!h || this.columns()[h.c].type !== 'check' || this.raw(h.r, h.c).startsWith('=')) return false;
    this.setCell(h.r, h.c, this.val(h.r, h.c) ? '' : 'x');
    return true;
  }
  /**
   * Escape in a cell. When there is nothing to restore the key goes on, for example to close a dialog that holds the
   * sheet. A rich cell's editor handles it first and then fires `text-escape`.
   */
  cancelHere(): boolean {
    const h = this.here;
    if (!h || h.at?.rich || (!this.typingIn(h.r, h.c) && (!this.entered || this.entered.raw === this.raw(h.r, h.c)))) return false;
    this.cancelEdit(h.r, h.c);
    return true;
  }
  /** Enter, Shift+Enter and the arrows. Left and Right leave the cell only from the ends of its text. */
  moveKey(e: KeyboardEvent): boolean {
    const h = this.here;
    if (!h?.at) return false;
    const { r, c, at } = h;
    const k = e.key;
    const move: [number, number] | null =
      k === 'Enter'
        ? e.shiftKey
          ? [r - 1, c]
          : [r + 1, c]
        : k === 'ArrowDown'
          ? [r + 1, c]
          : k === 'ArrowUp'
            ? [r - 1, c]
            : k === 'ArrowLeft' && at.atStart
              ? [r, c - 1]
              : k === 'ArrowRight' && at.atEnd
                ? [r, c + 1]
                : null;
    if (!move) return false;
    this.focusCell(move[0], move[1]);
    return true;
  }

  /* ---------- drawing ---------- */

  render() {
    const v = this.view;
    const [sr, sc] = this.sel;
    const cols = this.columns();
    const n = cols.length;
    const w = this.widths;
    const picking = this.raw(sr, sc).startsWith('=');
    const g = this.range;
    const fill = this.fillTo;
    const locked = this.locked(sr, sc);
    // The strip shows a rich cell's words as plain text and is read-only.
    const richSel = isRich(cols[sc]?.type ?? 'text', this.raw(sr, sc));
    const chart = chartOf(v);
    const figure = chart
      ? html`<figure class="sheet-chart ${v.table.above ? 'above' : ''}"><svg viewBox="0 0 ${chart.w} ${chart.h}" role="img" aria-label=${chart.alt ?? t('sheet-chart-of-table')}>${unsafeSVG(chart.svg)}</svg></figure>`
      : nothing;
    // The row numbers' column is as wide as the widest number.
    const gutter = `--sheet-row-w: calc(${String(this.drawn).length}ch + 0.5rem);`;
    const own = (id: string) => COMMANDS.find((x) => x.id === `sheet.${id}`)!;
    // A command that does not apply is disabled instead of hidden, so that the bar does not move under a finger.
    return html`${
      this.readOnly
        ? nothing
        : html`<to-bar class="sheet-bar">${cmdBar([[COMMANDS, this]], {
            'sheet.insert': () => html`<to-insert .items=${this.inserts()}></to-insert>`,
            'sheet.chart': () => cmdMenu(own('chart'), this, COMMANDS, '', { words: true, caret: true }),
          })}${this.undoTools()}</to-bar>`
    }
      ${v.big ? html`<div class="sheet-big"><b>${v.big.value}</b><span>${v.big.label}</span></div>` : nothing}
      ${v.table.above ? figure : nothing}
      <div class="sheet-fx">
        <span class="ref" aria-label=${t('sheet-selected-cells')}>${rangeRef(g)}</span>
        <input
          class="fx"
          aria-label=${t('sheet-formula')}
          .value=${richSel ? cellText(this.raw(sr, sc), 'rich') : this.raw(sr, sc)}
          placeholder="="
          autocomplete="off"
          spellcheck="false"
          ?readonly=${locked || richSel}
          @focus=${() => this.remember(sr, sc)}
          @input=${(e: InputEvent) => !e.isComposing && this.setCell(sr, sc, (e.target as HTMLInputElement).value)}
          @compositionend=${(e: Event) => this.setCell(sr, sc, (e.target as HTMLInputElement).value)}
          @keydown=${(e: KeyboardEvent) => {
            if (e.isComposing || this.pointWithKey(e)) return;
            if (e.key === 'F4' && this.holdHere()) e.preventDefault();
            else if (e.key === 'Enter') {
              e.preventDefault();
              this.focusCell(sr + (e.shiftKey ? -1 : 1), sc);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              this.cancelEdit(sr, sc);
            }
          }}
          @blur=${(e: FocusEvent) => {
            this.caret = { r: sr, c: sc, pos: (e.target as HTMLInputElement).selectionStart ?? 0 };
            this.forget(e, sr, sc);
          }}
        />
      </div>
      <div class="sheet-scroll">
        <table class="sheet ${w ? 'sized' : ''} ${picking ? 'picking' : ''} ${this.many ? 'selecting' : ''}" @copy=${{ handleEvent: this.onCopy, capture: true }} @cut=${{ handleEvent: this.onCopy, capture: true }} @paste=${{ handleEvent: this.onPaste, capture: true }} style=${gutter + (w ? `width: calc(var(--sheet-row-w) + var(--sheet-add-w) + ${w.slice(0, n).reduce((a, b) => a + b, 0) / 16}rem)` : `--cols: ${n}`)}>
          <colgroup>
            <col class="gutter" />
            ${cols.map((_, c) => html`<col style=${w ? `width:${(w[c] ?? NEW_COL) / 16}rem` : ''} />`)}
            <col class="add" />
          </colgroup>
          <thead>
            <tr>
              <td class="corner"></td>
              ${cols.map(
                (col, c) => html`<th scope="col">
                  <button type="button" class="col-head" aria-label=${t('sheet-column-c-type-what-it', { c: COL_NAMES[c], type: typeOf(col.type).name() })} title=${t('sheet-what-it-holds-sort-columns')} aria-haspopup="menu" aria-expanded="false" @click=${(e: Event) => void this.openColMenu(c, e.currentTarget as HTMLElement)}>
                    <span class="cl">${COL_NAMES[c]}</span>${isLetterName(col.name) ? nothing : html`<span class="nm">${col.name}</span>`}${icon(UI.down, 12)}
                  </button>
                  <span class="grip" role="separator" tabindex="0" aria-orientation="vertical" aria-valuenow=${Math.round(w?.[c] ?? NEW_COL)} aria-label=${t('sheet-resize-column-c', { c: COL_NAMES[c] })} title=${t('sheet-drag-to-resize-double-click')} @pointerdown=${(e: PointerEvent) => this.onGripDown(e, c)} @dblclick=${() => this.fitColumn(c)} @keydown=${(e: KeyboardEvent) => this.onGripKey(e, c)}></span>
                </th>`,
              )}
              <td class="add-col" rowspan="2">
                <button type="button" class="add-col-btn" aria-label=${t('common-add-column')} title=${t('common-add-column')} ?disabled=${n >= MAX_COLS} @click=${() => this.addColumn(n)}>${icon(UI.plus, 16)}</button>
              </td>
            </tr>
            <tr class="names">
              <td class="corner"></td>
              ${cols.map(
                (col, c) => html`<th scope="col">
                  <input class="cn" aria-label=${t('common-name-of-column-c', { c: COL_NAMES[c] })} placeholder=${typeName(c, cols)} .value=${isLetterName(col.name) ? '' : col.name} autocomplete="off" spellcheck="false" ?readonly=${this.readOnly}
                    @change=${(e: Event) => this.rename(c, (e.target as HTMLInputElement).value)}
                    @keydown=${(e: KeyboardEvent) => this.nameKey(e, c, isLetterName(col.name) ? '' : col.name)} />
                </th>`,
              )}
            </tr>
          </thead>
          <tbody>
            ${Array.from({ length: this.drawn }, (_, r) => this.renderRow(r, cols, g, fill))}
          </tbody>
        </table>
        ${this.drawn < ROWS ? html`<button type="button" class="sheet-more" @click=${() => (this.rowsShown = Math.min(ROWS, this.drawn + 50))}>${icon(UI.plus, 14)} ${t('sheet-50-more-rows')} <span class="to-hint">${t('sheet-n-of-max-shown', { n: this.drawn, max: ROWS })}</span></button>` : nothing}
      </div>
      ${v.table.above ? nothing : figure}
      ${cols.map((col, c) => (col.type === 'option' ? html`<datalist id="${this.uid}-o${c}">${this.choices(c).map((x) => html`<option value=${x}></option>`)}</datalist>` : nothing))}
      <to-context class="sheet-context" .label=${t('sheet-cells-in-hand')} .items=${this.contextItems()}></to-context>
      <to-menu class="sheet-rowmenu" .label=${t('common-row-n', { n: this.menuRow + 1 })} .items=${drawnIn(COMMANDS, 'menu:row', this)}></to-menu>
      <to-menu class="sheet-colmenu" .label=${t('common-column-c', { c: COL_NAMES[this.menuCol] })} .items=${this.colItems()}></to-menu>`;
  }

  /** The different values an option column already holds, in order, without formulas. */
  private choices(c: number): string[] {
    return choicesOf(this.view.table.rows, c);
  }
  /** Opens an option cell's list, where the browser supports it. */
  private async openChoices(r: number, c: number) {
    this.focusCell(r, c);
    await this.updateComplete;
    const input = this.querySelector<HTMLInputElement>(`#c${r}_${c}`);
    try {
      input?.showPicker();
    } catch {
      // Not supported. The browser still suggests values while typing.
    }
  }

  /** The page's badges on one cell. Each is read out by its title. */
  private renderMarks(marks: SheetMark[]) {
    return html`<span class="sheet-marks">${marks.map((m) => html`<span class="sheet-mark" role="note" aria-label=${m.title ?? m.text} title=${m.title ?? nothing}>${m.text}</span>`)}</span>`;
  }

  private renderRow(r: number, cols: Column[], g: Range, fill: Range | null) {
    const [sr, sc] = this.sel;
    return html`<tr>
      <th class="row" scope="row"><button type="button" class="row-num" aria-label=${t('common-row-n-insert-or-delete', { n: r + 1 })} aria-haspopup="menu" aria-expanded="false" @click=${(e: Event) => void this.openRowMenu(r, e.currentTarget as HTMLElement)}>${r + 1}</button></th>
      ${cols.map((col, c) => {
        const raw = this.raw(r, c);
        const isSel = this.focused && r === sr && c === sc;
        const v = this.val(r, c);
        const type = col.type;
        const locked = this.locked(r, c);
        const inBlock = this.many && r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1;
        const inFill = !!fill && r >= fill.r0 && r <= fill.r1 && c >= fill.c0 && c <= fill.c1;
        const fillHandle =
          r === g.r1 && c === g.c1
            ? html`<span class="fill" role="button" aria-label=${t('common-fill-drag-to-carry-these')} title=${t('common-drag-to-fill')} @pointerdown=${this.onFillDown}></span>`
            : nothing;
        const pointed = !!this.pointed && this.focused && isLocked([this.pointed], r, c);
        // The page's badges on this cell.
        const marks = this.readOnly && this.marks.length ? this.marks.filter((m) => m.row === r && (m.col ?? 0) === c) : [];
        const td = (inner: unknown) =>
          html`<td data-r=${r} data-c=${c} class="${r === sr && c === sc ? 'sel' : ''} ${inBlock ? 'in' : ''} ${inFill ? 'filling' : ''} ${pointed ? 'pointed' : ''}" @mousedown=${(e: MouseEvent) => this.onCellDown(e, r, c)} @mouseover=${(e: MouseEvent) => this.onCellOver(e, r, c)}>${marks.length ? html`${inner}${this.renderMarks(marks)}` : inner}${fillHandle}</td>`;
        if (isRich(type, raw)) {
          // A rich cell. The grid's keys are handled before its editor.
          return td(html`<to-text
            id="c${r}_${c}"
            class="rich ${locked ? 'locked' : ''}"
            shape="line"
            .blocks=${this.richBlocks(r, c)}
            label=${rcToRef(r, c)}
            title=${locked ? t('sheet-locked-part-of-model') : nothing}
            @keydown=${{ handleEvent: (e: KeyboardEvent) => this.onKey(e, r, c, this.richCaret(e.currentTarget as ToText)), capture: true }}
            @focusin=${(e: FocusEvent) => this.entering(r, c, e.currentTarget as HTMLElement)}
            @focusout=${(e: FocusEvent) => this.leaving(e, r, c)}
            @click=${(e: Event) => {
              if (!this.pressed) return;
              this.pressed = false;
              // The first tap selects the words, so that typing replaces them. The second places the caret.
              const x = e.currentTarget as ToText;
              x.sel = whole((x.blocks[0] as { runs?: Run[] } | undefined)?.runs ?? []);
            }}
            @text-ops=${(e: CustomEvent<TextOps>) => this.onRichOps(e, r, c)}
            @text-enter=${(e: CustomEvent<{ shift: boolean }>) => (e.stopPropagation(), this.focusCell(r + (e.detail.shift ? -1 : 1), c))}
            @text-exit=${(e: Event) => e.stopPropagation()}
            @text-escape=${(e: Event) => (e.stopPropagation(), this.cancelEdit(r, c))}
            @text-selectall=${(e: Event) => (e.stopPropagation(), this.selectAll())}
          ></to-text>`);
        }
        // The formula while it is edited in place, else the value.
        const shown = isSel && this.typingIn(r, c) ? raw : cellText(v, type, currencyAt(this.view, c));
        const link = type === 'url' ? cellLink(v) : '';
        // A tap ticks a checkbox cell. One with a formula is typed into instead.
        const tick = type === 'check' && !locked && !raw.startsWith('=');
        const option = type === 'option' && !locked;
        const cls =
          (typeof v === 'number' && type !== 'check' ? 'num' : isError(v) ? 'err' : '') +
          (link && !isSel ? ' link' : '') +
          (tick ? ' tick' : '') +
          (option ? ' option' : '') +
          (locked ? ' locked' : '') +
          (type === 'name' ? ' named' : '');
        return td(html`<input
            id="c${r}_${c}"
            class=${cls}
            aria-label=${rcToRef(r, c)}
            .value=${shown}
            list=${option ? `${this.uid}-o${c}` : nothing}
            title=${locked ? t('sheet-locked-part-of-model') : raw.startsWith('=') ? raw : nothing}
            placeholder=${isSel && type === 'date' ? 'YYYY-MM-DD' : nothing}
            inputmode=${this.keyboard(r, c)}
            ?readonly=${locked}
            autocomplete="off"
            @focus=${(e: Event) => {
              this.entering(r, c, e.target as HTMLElement);
              // The first tap selects the cell, so that typing replaces it.
              (e.target as HTMLInputElement).select();
            }}
            @click=${(e: Event) => {
              if (!this.pressed) {
                // The second tap edits in place. The caret goes where it landed when the cell showed its own text, or
                // to the end of a formula.
                if (this.again && !this.typingIn(r, c)) {
                  if ((e.target as HTMLInputElement).value === raw) this.typing = [r, c];
                  else this.typeIn(r, c);
                }
                this.again = false;
                return;
              }
              this.pressed = false;
              const input = e.target as HTMLInputElement;
              input.select();
              // WebKit on a phone places its caret just after the click, so select again unless something was typed.
              setTimeout(() => document.activeElement === input && !this.typingIn(r, c) && input.selectionStart === input.selectionEnd && input.select(), 0);
            }}
            @blur=${(e: FocusEvent) => {
              // Only a caret in the formula is worth keeping, not one in the shown value.
              this.caret = this.typingIn(r, c) ? { r, c, pos: (e.target as HTMLInputElement).selectionStart ?? 0 } : null;
              this.leaving(e, r, c);
            }}
            @input=${(e: InputEvent) => !e.isComposing && this.typed(r, c, this.typedValue(r, c, e.target as HTMLInputElement, (e.inputType ?? '').startsWith('delete') ? '' : (e.data ?? e.dataTransfer?.getData('text/plain'))))}
            @compositionend=${(e: CompositionEvent) => this.typed(r, c, this.typedValue(r, c, e.target as HTMLInputElement, e.data))}
            @keydown=${(e: KeyboardEvent) => this.onKey(e, r, c, this.inputCaret(e.target as HTMLInputElement))}
          />
          ${
            tick
              ? html`<button type="button" class="tick-btn" tabindex="-1" aria-label=${t('sheet-check-ref', { ref: rcToRef(r, c) })} aria-pressed=${String(!!v)} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.toggleTick(r, c)}>
                <span class="box" aria-hidden="true">${v ? icon(UI.check, 18) : nothing}</span>
              </button>`
              : nothing
          }
          ${option ? html`<button type="button" class="opt-btn" tabindex="-1" aria-label=${t('sheet-choices-for-ref', { ref: rcToRef(r, c) })} title=${t('sheet-choices')} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => void this.openChoices(r, c)}>${icon(UI.down, 14)}</button>` : nothing}
          ${link ? html`<a class="go" href=${link} target="_blank" rel="noopener" aria-label=${t('sheet-open-link', { link })} tabindex="-1">${icon(UI.link, 12)}</a>` : nothing}`);
      })}
    </tr>`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToSheetEditor);
