/**
 * <to-table>: a host's records as a typed table. docs/library.md (A typed table) has its properties, columns and
 * events. The page owns the rows. The table fires events and does not change a row.
 *
 * - **Edits.** An edit shows at once and fires a cancelable `rowchange`. It goes back if the page prevents the event,
 *   or if the promise given to `wait` rejects or resolves to false. Otherwise it shows until the page sets `rows`
 *   again.
 * - **Editors.** Enter, F2, a double click or a click on the active cell opens one. Enter or leaving keeps the edit
 *   and Escape drops it, but a record is kept only when it is chosen. A status opens the kit's menu on the first
 *   click, because a script can open the browser's dropdown only in some cases.
 * - **Checkboxes** toggle themselves and the state follows. If a handler cancels the click, Safari restores the old
 *   box after the table has drawn the new one. `live` bindings correct a box that differs from the state.
 * - **Drawing.** Only the rows in view are drawn (test/browser/table.test.ts measures 5,000). Every row has the
 *   height `--to-dt-row-h`, unless a column has `wrap`. Rows then have their own heights, measured where drawn and
 *   estimated from their words elsewhere.
 * - **The first column** sticks to the start. Once the box is scrolled sideways (`scrolled`) it narrows to
 *   `--to-dt-pin-w`, and its words are cut at a word, with the whole text in `title`.
 * - **Keys** are an ARIA grid's: one cell takes Tab, and the arrows, Home, End, Page Up and Page Down move. Space
 *   ticks a row. Shift+F10 or the menu key opens a row's actions.
 */
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { ArrowDown, ArrowUp, Columns3, Ellipsis } from 'lucide';
import { icon, UI, type IconNode } from '../draw/icons.ts';
import { onLanguage, t } from '../core/i18n.ts';
import { pasted } from '../text/clipboard.ts';
import { type MenuItem, type ToMenu } from './menu.ts';
import './menu.ts';
import { hueOf, initial } from './initials.ts';
import { RecordPicking } from './record-pick.ts';
import { reveal } from './scroll.ts';
import { Slots } from './slots.ts';
import {
  canEdit,
  cellWords,
  fits,
  inputOf,
  isEmpty,
  linkOf,
  nextSort,
  optionOf,
  parseInput,
  recordOf,
  sameValue,
  searchRows,
  sortRows,
  trackOf,
  typeOf,
  valueOf,
  type LinkValue,
  type RecordOption,
  type SortBy,
  type TableColumn,
  type TableRow,
} from './table-model.ts';

/** The detail of "rowchange" (cancelable): an edit that the page keeps or refuses. */
export interface RowChange<R extends TableRow = TableRow> {
  id: R['id'];
  column: string;
  /** The new value, as the row would hold it (table-model.ts parseInput). */
  value: unknown;
  /** The old value. */
  before: unknown;
  row: R;
  /** For a record column, the record chosen (`value` is its id), or null when the cell was emptied. */
  record?: RecordOption | null;
  /** Pass a promise when the answer comes later. The cell goes back if it rejects or resolves to false. */
  wait(answer: Promise<unknown>): void;
}

/** One action in a row's menu. `danger` draws it in the danger color. */
export interface RowAction {
  id: string;
  label: string;
  icon?: IconNode;
  danger?: boolean;
  disabled?: boolean;
}

/** The detail of "rowaction": the row and the action chosen. */
export interface RowActionPick<R extends TableRow = TableRow> {
  id: R['id'];
  action: string;
  row: R;
}

/** The fonts of a table's cells and headings for a canvas, the root's rem, and a wrapped line's height, in CSS pixels. */
interface Fonts {
  cell: string;
  head: string;
  chip: string;
  px: number;
  lineH: number;
}

/** How many extra rows are drawn above and below the view, for quick scrolls. */
const OVER = 8;
/** A row's height before one is measured, in CSS pixels (2.75rem at the browser's default). */
const ROW_GUESS = 44;
/** The widest a `fit` column gets without a `width`, in rem. */
const FIT_MAX = 24;
/** Measures words for `fit` columns and rows that grow. Every table shares the one canvas. */
let ruler: CanvasRenderingContext2D | null = null;
const widthOf = (words: string, font: string): number => {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return words.length * 8;
  ruler.font = font;
  return ruler.measureText(words).width;
};
/**
 * The width of a sticky column once the box is scrolled sideways: at most `--to-dt-pin-w` for the first column
 * (host.css), its own width for the checkboxes. A probe in the cell reads the value, because it depends on the box's
 * width.
 */
const pinWidth = (el: HTMLElement): number => {
  if (!el.classList.contains('to-dt-gives')) return el.offsetWidth;
  const probe = document.createElement('span');
  probe.style.cssText = 'position: absolute; visibility: hidden; display: block; box-sizing: border-box; inline-size: var(--to-dt-pin-w); block-size: 0; padding: 0; border: 0';
  el.append(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return px > 0 ? Math.min(el.offsetWidth, px) : el.offsetWidth;
};

let n = 0;

export class ToTable<R extends TableRow = TableRow> extends LitElement {
  static properties = {
    rows: { attribute: false },
    columns: { attribute: false },
    sort: { attribute: false },
    query: {},
    filter: { attribute: false },
    hiddenColumns: { attribute: false },
    selected: { attribute: false },
    selectable: { type: Boolean },
    addable: { type: Boolean },
    filterable: { type: Boolean },
    hideable: { type: Boolean },
    rowActions: { attribute: false },
    label: {},
    addLabel: { attribute: 'add-label' },
    empty: {},
    active: { state: true },
    editing: { state: true },
    top: { state: true },
  };
  declare rows: R[];
  declare columns: TableColumn<R>[];
  declare sort: SortBy[];
  declare query: string;
  declare filter: ((row: R) => boolean) | null;
  /** The keys of the hidden columns. Undefined uses each column's own `hidden`. */
  declare hiddenColumns: string[] | undefined;
  declare selected: R['id'][];
  declare selectable: boolean;
  declare addable: boolean;
  declare filterable: boolean;
  declare hideable: boolean;
  /** Returns a row's actions, for the menu at its end. Null for no menus. */
  declare rowActions: ((row: R) => RowAction[]) | null;
  /** The table's name for a screen reader ("People"). */
  declare label: string;
  /** The Add row button's words ("Add a person"). */
  declare addLabel: string;
  /** What an empty table shows ("No people yet"). */
  declare empty: string;
  /**
   * The active cell: its row among those shown (-1 for the headings) and its column in the grid, where the checkboxes
   * are the first column if there are any.
   */
  declare active: { r: number; c: number };
  /** The cell being edited, and what its editor starts with. */
  declare editing: { r: number; c: number; start: string } | null;
  /** How far the box is scrolled, in CSS pixels. */
  declare top: number;

  readonly uid = `to-table-${++n}`;
  private slots = new Slots(this);
  /** The rows shown, filtered and sorted. */
  private view: R[] = [];
  private shown: TableColumn<R>[] = [];
  /** Each row's searchable text, folded. Kept until the columns shown or the language change. */
  private words = new WeakMap<R, string>();
  /** Edits that show until the page sets `rows` again, by row and column. */
  private kept = new Map<string, unknown>();
  /** The row last ticked, where Shift+click starts its range. */
  private anchor: R['id'] | null = null;
  private rowH = ROW_GUESS;
  private headH = ROW_GUESS;
  private boxH = 0;
  /** The box's width when growing rows were last measured. */
  private boxW = 0;
  private sized: ResizeObserver | null = null;
  private frame = 0;
  /** The measured widths of `fit` columns in CSS pixels, by key. */
  private fitPx = new Map<string, number>();
  /** Each growing row's height, measured or estimated, and where each row begins. */
  private grown = new WeakMap<R, number>();
  private guessed = new WeakMap<R, number>();
  private offsets: number[] | null = null;
  /** The column widths at which the heights were measured. Other widths mean measuring again. */
  private widthsAt = '';
  private menuRow: R | null = null;
  /** The status cell whose menu is open. */
  private choosing: { r: number; c: number } | null = null;
  /** The picker of the record cell being edited (kit/ui/record-pick.ts). */
  private picker = new RecordPicking(this);
  /** The cells' fonts, read once per update. */
  private fontsNow: Fonts | null = null;
  private unlisten = () => {};

  constructor() {
    super();
    this.rows = [];
    this.columns = [];
    this.sort = [];
    this.query = '';
    this.filter = null;
    this.hiddenColumns = undefined;
    this.selected = [];
    this.selectable = false;
    this.addable = false;
    this.filterable = false;
    this.hideable = false;
    this.rowActions = null;
    this.label = '';
    this.addLabel = '';
    this.empty = '';
    this.active = { r: 0, c: 0 };
    this.editing = null;
    this.top = 0;
  }
  createRenderRoot() {
    this.slots.take();
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    // A new language changes the dates and the kit's words, so the searchable text is read again.
    this.unlisten = onLanguage(() => {
      this.words = new WeakMap();
      this.fitPx.clear();
      this.requestUpdate();
    });
    this.sized = new ResizeObserver(() => this.measure());
    void this.updateComplete.then(() => this.box && this.sized?.observe(this.box));
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.sized?.disconnect();
    this.sized = null;
    this.unlisten();
    cancelAnimationFrame(this.frame);
    this.picker.end();
  }

  /** The element that scrolls. */
  get box(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope .to-dt-box');
  }
  /** The rows shown, filtered and sorted. */
  get shownRows(): readonly R[] {
    return this.view;
  }
  /** How many grid columns come before the data: 1 with checkboxes, else 0. */
  private get off(): number {
    return this.selectable ? 1 : 0;
  }
  /** The number of grid columns: the checkboxes, the columns shown and the rows' actions. */
  private get cols(): number {
    return this.off + this.shown.length + (this.rowActions ? 1 : 0);
  }
  /** The grid column of the rows' actions, or -1. */
  private get actsC(): number {
    return this.rowActions ? this.off + this.shown.length : -1;
  }
  /** Whether a column shown wraps, so rows grow. */
  private get grows(): boolean {
    return this.shown.some((c) => c.wrap);
  }
  private keyOf = (id: R['id'], col: string) => `${id}\u0000${col}`;
  /** A row's value in a column, or a pending edit's. */
  private valueAt(col: TableColumn<R>, row: R): unknown {
    const k = this.keyOf(row.id, col.key);
    return this.kept.has(k) ? this.kept.get(k) : valueOf(col, row);
  }

  protected willUpdate(changed: PropertyValues<this>) {
    this.fontsNow = null;
    if (changed.has('rows')) this.kept.clear();
    if (changed.has('columns') || changed.has('hiddenColumns')) {
      const off = new Set(this.hiddenColumns ?? this.columns.filter((c) => c.hidden).map((c) => c.key));
      this.shown = this.columns.filter((c) => !off.has(c.key));
      this.words = new WeakMap();
    }
    if (changed.has('rows') || changed.has('columns') || changed.has('hiddenColumns')) this.fitPx.clear();
    if (['rows', 'columns', 'hiddenColumns', 'sort', 'query', 'filter', 'rowActions', 'selectable'].some((k) => changed.has(k as keyof ToTable<R>))) {
      const kept = this.filter ? this.rows.filter(this.filter) : this.rows;
      this.view = sortRows(searchRows(kept, this.shown, this.query, this.words), this.columns, this.sort);
      const cols = this.cols;
      this.active = { r: Math.min(this.active.r, this.view.length - 1), c: Math.min(this.active.c, Math.max(0, cols - 1)) };
      if (this.editing && (this.editing.r >= this.view.length || this.editing.c >= cols)) this.editing = null;
      this.offsets = null;
    }
    if (this.isConnected && this.shown.some(fits) && !this.fitPx.size) this.fit();
  }
  protected updated() {
    this.measure();
    this.refit();
    if (this.grows) this.measureRows();
    this.picker.place(this.querySelector('.to-dt-pick'));
  }

  // ---- widths and heights ----

  /** The fonts of the cells and of the headings, which are smaller (host.css). */
  private fonts(): Fonts {
    if (this.fontsNow) return this.fontsNow;
    const cs = getComputedStyle(this);
    const px = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const font = (size: number, weight = cs.fontWeight) => `${weight} ${size}px ${cs.fontFamily}`;
    const size = parseFloat(cs.fontSize) || px;
    return (this.fontsNow = { cell: font(size), head: font(0.8125 * px), chip: font(0.75 * px), px, lineH: 1.4 * size });
  }
  /** Measures each `fit` column: the widest words of all its rows and its heading, plus the space around them in a cell. */
  private fit() {
    const f = this.fonts();
    for (const col of this.shown.filter(fits)) {
      const type = typeOf(col);
      const chip = type === 'enum' || type === 'tags';
      let widest = 0;
      for (const row of this.rows) {
        const v = this.valueAt(col, row);
        if (isEmpty(v)) continue;
        const words = type === 'tags' && Array.isArray(v) ? v.map(String) : [cellWords(col, row, v)];
        const w = words.reduce((sum, word) => sum + widthOf(word, chip ? f.chip : f.cell) + (chip ? 1.25 * f.px : 0), 0);
        widest = Math.max(widest, w + (type === 'person' ? 1.875 * f.px : 0));
      }
      const head = widthOf(col.label, f.head) + (col.sortable === false ? 0 : 1.5 * f.px);
      const bounds = typeof col.fit === 'object' ? col.fit : {};
      const least = (bounds.min ?? trackOf({ type: col.type }).min) * f.px;
      const most = (bounds.max ?? FIT_MAX) * f.px;
      this.fitPx.set(col.key, Math.ceil(Math.min(most, Math.max(least, widest + 1.25 * f.px + 2, head + 1.25 * f.px + 2))));
    }
  }
  /** Widens a `fit` column when a drawn cell needs more, as with the page's own `render`. */
  private refit() {
    if (!this.fitPx.size) return;
    let wider = false;
    for (const col of this.shown.filter(fits)) {
      const c = this.off + this.shown.indexOf(col);
      const at = this.fitPx.get(col.key) ?? 0;
      const bounds = typeof col.fit === 'object' ? col.fit : {};
      const most = (bounds.max ?? FIT_MAX) * this.fonts().px;
      for (const cell of this.querySelectorAll<HTMLElement>(`.to-dt-body [data-c="${c}"]`)) {
        const want = Math.min(most, cell.scrollWidth + 1);
        if (want > at + 1 && want > (this.fitPx.get(col.key) ?? 0)) {
          this.fitPx.set(col.key, Math.ceil(want));
          wider = true;
        }
      }
    }
    if (wider) this.requestUpdate();
  }
  /** A column's grid track: its measured width, its own `width` or its type's default. */
  private trackFor(col: TableColumn<R>): { min: number; track: string } {
    const px = this.fitPx.get(col.key);
    if (px === undefined || !fits(col)) return trackOf(col);
    return { min: px / 16, track: `${px}px` };
  }
  /** A row's height: measured at the current widths, or estimated from its words. All rows have one height when nothing wraps. */
  private heightOf(row: R): number {
    if (!this.grows) return this.rowH;
    const got = this.grown.get(row);
    if (got !== undefined) return got;
    let h = this.guessed.get(row);
    if (h === undefined) {
      const f = this.fonts();
      const lineH = f.lineH;
      let lines = 1;
      for (const col of this.shown) {
        if (!col.wrap) continue;
        const head = this.querySelector<HTMLElement>(`#${this.uid}-h-${this.off + this.shown.indexOf(col)}`);
        const room = Math.max(40, (head?.offsetWidth || trackOf(col).min * f.px) - 1.25 * f.px - 2);
        lines = Math.max(lines, Math.ceil(widthOf(cellWords(col, row, this.valueAt(col, row)), f.cell) / room));
      }
      h = Math.max(this.rowH, Math.ceil(lines * lineH + 1.25 * f.px + 1));
      this.guessed.set(row, h);
    }
    return h;
  }
  /** Where each row begins below the headings. One more entry than there are rows: the last is the body's height. */
  private placesOf(): number[] {
    if (this.offsets) return this.offsets;
    const at = [0];
    for (const row of this.view) at.push(at[at.length - 1] + this.heightOf(row));
    return (this.offsets = at);
  }
  private offsetOf(r: number): number {
    return this.grows ? (this.placesOf()[r] ?? 0) : r * this.rowH;
  }
  /** The row at `y` below the headings. */
  private rowAtY(y: number): number {
    if (!this.grows) return Math.floor(y / this.rowH);
    const at = this.placesOf();
    let [lo, hi] = [0, this.view.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (at[mid + 1] <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  /** Reads the drawn rows' heights at the current widths, and moves the rows after any that differ from the estimate. */
  private measureRows() {
    const widths = [...this.querySelectorAll<HTMLElement>('.to-dt-head > [role=columnheader]')].map((h) => h.offsetWidth).join(' ');
    if (widths !== this.widthsAt) {
      this.widthsAt = widths;
      this.grown = new WeakMap();
      this.guessed = new WeakMap();
      this.offsets = null;
    }
    let moved = false;
    for (const el of this.querySelectorAll<HTMLElement>('.to-dt-body > [role=row]')) {
      const row = this.view[Number(el.dataset.r)];
      if (!row) continue;
      const h = el.offsetHeight;
      if (h && this.grown.get(row) !== h) {
        if (Math.abs((this.grown.get(row) ?? this.heightOf(row)) - h) > 0.5) moved = true;
        this.grown.set(row, h);
      }
    }
    if (moved) {
      this.offsets = null;
      this.requestUpdate();
    }
  }

  /** Reads the heights of a row, the headings and the box, and measures growing rows again after a change of width. */
  private measure() {
    const box = this.box;
    if (!box) return;
    const row = box.querySelector<HTMLElement>('.to-dt-body > [role=row]');
    const head = box.querySelector<HTMLElement>('.to-dt-head');
    // With growing rows this is the least height of a row.
    const rowH = (row && (this.grows ? parseFloat(getComputedStyle(row).minHeight) : row.offsetHeight)) || this.rowH;
    const headH = head?.offsetHeight || this.headH;
    const boxH = box.clientHeight;
    if (rowH !== this.rowH || headH !== this.headH || boxH !== this.boxH) {
      [this.rowH, this.headH, this.boxH] = [rowH, headH, boxH];
      this.offsets = null;
      this.requestUpdate();
    }
    // The box's width changed (a panel opened beside it), so the drawn rows have wrapped again. They are measured and
    // moved in this same frame. Waiting for the next update would show overlaps or gaps.
    const boxW = box.clientWidth;
    if (this.grows && boxW !== this.boxW) {
      this.boxW = boxW;
      this.measureRows();
    }
  }
  /** Updates which rows are drawn, and `scrolled`, at most once a frame. */
  private onScroll = {
    passive: true,
    handleEvent: () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        const box = this.box;
        if (!box) return;
        box.toggleAttribute('scrolled', Math.abs(box.scrollLeft) >= 1);
        if (Math.abs(box.scrollTop - this.top) >= this.rowH / 2) this.top = box.scrollTop;
      });
    },
  };
  /** The indexes of the rows drawn: those in view, OVER more on each side, and the active row, so it keeps the focus. */
  private windowOf(): number[] {
    const sight = this.boxH || 20 * this.rowH;
    const from = Math.max(0, this.rowAtY(this.top - this.headH) - OVER);
    const to = Math.min(this.view.length, this.rowAtY(this.top + sight) + 1 + OVER);
    const at = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
    const r = this.active.r;
    // The active row stays in row order. Moving a focused element in the DOM would lose its focus.
    if (r >= 0 && r < this.view.length && (r < from || r >= to)) at.splice(r < from ? 0 : at.length, 0, r);
    return at;
  }

  // ---- what the person does ----

  private say<T>(type: string, detail: T, cancelable = false): boolean {
    return this.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true, cancelable }));
  }
  /** Sorts by a column: ascending, then descending, then not. `add` (Shift) sorts by it after the others. */
  sortBy(key: string, add = false) {
    this.sort = nextSort(this.sort, key, add);
    this.say('sortchange', { sort: this.sort });
  }
  private toggleColumn(key: string) {
    const now = new Set(this.hiddenColumns ?? this.columns.filter((c) => c.hidden).map((c) => c.key));
    if (now.has(key)) now.delete(key);
    else if (this.columns.length - now.size > 1) now.add(key);
    this.hiddenColumns = this.columns.filter((c) => now.has(c.key)).map((c) => c.key);
    this.say('columnschange', { hidden: this.hiddenColumns });
  }
  private setSelected(ids: R['id'][]) {
    this.selected = ids;
    this.say('selection', { ids });
  }
  /** Ticks or unticks a row. With `range`, sets every row from the last one ticked to this one. */
  private tick(row: R, range = false) {
    const on = new Set(this.selected);
    const turn = !on.has(row.id);
    const ids = this.view.map((r) => r.id);
    const from = range && this.anchor !== null ? ids.indexOf(this.anchor) : -1;
    const to = ids.indexOf(row.id);
    const span = from >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [row.id];
    for (const id of span) {
      if (turn) on.add(id);
      else on.delete(id);
    }
    this.anchor = row.id;
    this.setSelected(this.rows.map((r) => r.id).filter((id) => on.has(id)));
  }
  private tickAll() {
    const on = new Set(this.selected);
    const all = this.view.length > 0 && this.view.every((r) => on.has(r.id));
    for (const r of this.view) {
      if (all) on.delete(r.id);
      else on.add(r.id);
    }
    this.setSelected(this.rows.map((r) => r.id).filter((id) => on.has(id)));
  }
  private pick(row: R) {
    this.say('rowpick', { id: row.id, row });
  }

  /** Shows an edit, fires "rowchange", and puts the old value back if the page refuses. For a record, the detail has its id and the cell shows `record`. */
  private commit(col: TableColumn<R>, row: R, value: unknown, record?: RecordOption | null) {
    const isRecord = typeOf(col) === 'record';
    const before = isRecord ? (recordOf(col, row, this.valueAt(col, row))?.id ?? null) : this.valueAt(col, row);
    if (sameValue(value, before)) return;
    const k = this.keyOf(row.id, col.key);
    const had = this.kept.has(k);
    const was = this.kept.get(k);
    const shown = isRecord ? (record ?? null) : value;
    this.kept.set(k, shown);
    const back = () => {
      if (this.kept.get(k) !== shown) return;
      if (had) this.kept.set(k, was);
      else this.kept.delete(k);
      this.requestUpdate();
    };
    const change: RowChange<R> = {
      id: row.id,
      column: col.key,
      value,
      before,
      row,
      ...(isRecord ? { record: record ?? null } : {}),
      wait: (answer) => void answer.then((ok) => ok === false && back(), back),
    };
    if (!this.say('rowchange', change, true)) back();
    this.requestUpdate();
  }
  /** Opens a cell's editor. A checkbox is toggled instead. */
  edit(r = this.active.r, c = this.active.c) {
    const col = this.shown[c - this.off];
    const row = this.view[r];
    if (!col || !row || !canEdit(col, row)) return;
    if (typeOf(col) === 'boolean') return this.commit(col, row, !this.valueAt(col, row));
    // A status opens the kit's menu, because a script can open the browser's dropdown only in some cases.
    if (typeOf(col) === 'enum') return void this.openChoice(r, c);
    this.active = { r, c };
    this.editing = { r, c, start: inputOf({ ...col, value: (x: R) => this.valueAt(col, x) }, row) };
    if (typeOf(col) === 'record') this.picker.begin(col.search);
    void this.updateComplete.then(() => {
      const field = this.querySelector<HTMLInputElement>('.to-dt-editor');
      field?.focus({ preventScroll: true });
      if (field instanceof HTMLInputElement && field.type === 'text') field.select();
    });
  }
  /** Closes the editor, keeping the edit or not, and focuses the cell. */
  private endEdit(keep: boolean, field?: HTMLInputElement | HTMLSelectElement) {
    const at = this.editing;
    if (!at) return;
    this.editing = null;
    this.picker.end();
    if (keep && field) {
      const col = this.shown[at.c - this.off];
      const row = this.view[at.r];
      const value = parseInput(col, field.value);
      if (value !== undefined && col && row) this.commit(col, row, value);
    }
    void this.focusCell();
  }
  private onEditorKey = (e: KeyboardEvent) => {
    const field = e.currentTarget as HTMLInputElement | HTMLSelectElement;
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (field instanceof HTMLInputElement && parseInput(this.shown[this.editing!.c - this.off], field.value) === undefined) {
        field.setAttribute('aria-invalid', 'true');
        return;
      }
      this.endEdit(true, field);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.endEdit(false);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const c = this.active.c + (e.shiftKey ? -1 : 1);
      this.endEdit(true, field);
      this.moveTo(this.active.r, c);
    }
    e.stopPropagation();
  };

  // ---- a record's picker ----

  /** Keeps the record chosen in the picker (null when the field was emptied) and focuses the cell. */
  private choose(option: RecordOption | null) {
    const at = this.editing;
    if (!at) return;
    const col = this.shown[at.c - this.off];
    const row = this.view[at.r];
    this.editing = null;
    this.picker.end();
    if (col && row) this.commit(col, row, option ? option.id : null, option);
    void this.focusCell();
  }
  private onPickInput = (e: Event) => this.picker.type((e.currentTarget as HTMLInputElement).value);
  private onPickKey = (e: KeyboardEvent) => {
    const p = this.picker.state;
    if (!p || e.isComposing) return;
    const field = e.currentTarget as HTMLInputElement;
    const held = this.picker.held;
    switch (e.key) {
      case 'ArrowDown':
        this.picker.move(1);
        break;
      case 'ArrowUp':
        this.picker.move(-1);
        break;
      case 'Enter':
        // Keep the current record, or none if the field is empty. Words that found nothing leave the editor open.
        if (held) this.choose(held);
        else if (!field.value.trim()) this.choose(null);
        else return void e.preventDefault();
        break;
      case 'Escape':
        this.endEdit(false);
        break;
      case 'Tab': {
        const c = this.active.c + (e.shiftKey ? -1 : 1);
        if (held && p.q === field.value.trim()) this.choose(held);
        else this.endEdit(false);
        this.moveTo(this.active.r, c);
        break;
      }
      default:
        e.stopPropagation();
        return;
    }
    e.preventDefault();
    e.stopPropagation();
    void this.updateComplete.then(() => reveal(this.querySelector(`#${this.uid}-o${this.picker.state?.at ?? -1}`)));
  };
  /** Leaving the field keeps nothing, because a record is kept only when it is chosen. */
  private onPickBlur = () => {
    if (this.editing && this.picker.state) this.endEdit(false);
  };

  // ---- a status's options ----

  /** Opens the options of the status cell at `r`, `c` as a menu beside it, with the current one checked. */
  async openChoice(r: number, c: number) {
    this.active = { r, c };
    this.choosing = { r, c };
    this.requestUpdate();
    await this.updateComplete;
    const menu = this.querySelector<ToMenu>(':scope to-menu.to-dt-choice');
    await menu?.updateComplete;
    const anchor = this.cellAt(r, c);
    if (anchor) menu?.openAt(anchor);
  }
  private choiceItems(): MenuItem[] {
    const at = this.choosing;
    const col = at && this.shown[at.c - this.off];
    const row = at && this.view[at.r];
    if (!col || !row) return [];
    const now = this.valueAt(col, row);
    return (col.options ?? []).map((o) => ({
      label: o.label ?? String(o.value),
      ...(o.color ? { swatch: o.color } : {}),
      checked: o.value === now,
      does: () => this.commit(col, row, o.value),
    }));
  }

  // ---- a row's actions ----

  /** Opens row `r`'s menu beside `from`, or beside its button. */
  async openActions(r: number, from?: HTMLElement | null) {
    const row = this.view[r];
    if (!row || !this.rowActions) return;
    this.menuRow = row;
    this.requestUpdate();
    await this.updateComplete;
    const anchor = from ?? this.cellAt(r, this.actsC)?.querySelector<HTMLElement>('button') ?? this.cellAt(r, this.actsC);
    const menu = this.querySelector<ToMenu>(':scope to-menu.to-dt-menu');
    await menu?.updateComplete;
    if (anchor) menu?.openAt(anchor);
  }
  private actionItems(): MenuItem[] {
    const row = this.menuRow;
    if (!row || !this.rowActions) return [];
    return this.rowActions(row).map((a) => ({
      label: a.label,
      icon: a.icon,
      danger: a.danger,
      disabled: a.disabled,
      does: () => this.say<RowActionPick<R>>('rowaction', { id: row.id, action: a.id, row }),
    }));
  }

  private onEditorBlur = (e: FocusEvent) => {
    // Leaving the editor keeps the edit if it can be parsed.
    if (!this.editing) return;
    const field = e.currentTarget as HTMLInputElement | HTMLSelectElement;
    this.endEdit(parseInput(this.shown[this.editing.c - this.off], field.value) !== undefined, field);
  };

  /** Enter or a click on a cell opens its editor, toggles its box, follows its link or picks the row. */
  private activate(r: number, c: number, e?: Event) {
    const row = this.view[r];
    if (!row) return;
    if (c < this.off) return this.tick(row, e instanceof MouseEvent && e.shiftKey);
    if (c === this.actsC) return void this.openActions(r);
    const col = this.shown[c - this.off];
    if (!col) return;
    if (canEdit(col, row)) return this.edit(r, c);
    // Enter follows the cell's link. A click on the link itself does that, and a click elsewhere in the cell picks
    // the row.
    const link = this.cellAt(r, c)?.querySelector<HTMLElement>('a, button');
    if (link && !e) return link.click();
    if (!(e?.target instanceof Element && e.target.closest('a, button'))) this.pick(row);
  }
  private cellAt(r: number, c: number): HTMLElement | null {
    return this.querySelector<HTMLElement>(`#${this.uid}-${r < 0 ? 'h' : r}-${c}`);
  }
  /** Scrolls the active cell clear of the headings and sticky columns, and focuses it. */
  async focusCell() {
    await this.updateComplete;
    const box = this.box;
    const { r, c } = this.active;
    if (box && r >= 0) {
      const y = this.headH + this.offsetOf(r);
      const h = this.view[r] ? this.heightOf(this.view[r]) : this.rowH;
      if (y < box.scrollTop + this.headH) box.scrollTop = y - this.headH;
      else if (y + h > box.scrollTop + box.clientHeight) box.scrollTop = y + h - box.clientHeight;
      this.top = box.scrollTop;
      await this.updateComplete;
    }
    const cell = this.cellAt(r, c);
    if (!cell || !box) return;
    // The cell scrolls under the sticky columns. Their width is taken as it will be once the box is scrolled
    // sideways.
    if (!cell.classList.contains('to-dt-pin') && !cell.classList.contains('to-dt-acts')) {
      const pinned = [...(cell.parentElement?.querySelectorAll<HTMLElement>('.to-dt-pin') ?? [])].reduce((w, el) => w + (getComputedStyle(el).position === 'sticky' ? pinWidth(el) : 0), 0);
      const rtl = getComputedStyle(box).direction === 'rtl';
      const left = rtl ? box.scrollWidth - cell.offsetLeft - cell.offsetWidth : cell.offsetLeft;
      const from = Math.abs(box.scrollLeft);
      let to = from;
      if (left < from + pinned) to = Math.max(0, left - pinned);
      else if (left + cell.offsetWidth > from + box.clientWidth) to = left + cell.offsetWidth - box.clientWidth;
      if (to !== from) box.scrollLeft = rtl ? -to : to;
    }
    cell.focus({ preventScroll: true });
  }
  /** Makes a cell active, kept inside the grid. The headings are row -1. */
  moveTo(r: number, c: number) {
    const cols = this.cols;
    this.active = { r: Math.max(-1, Math.min(this.view.length - 1, r)), c: Math.max(0, Math.min(cols - 1, c)) };
    void this.focusCell();
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || this.editing || !(e.target as Element).closest?.('[role=gridcell], [role=columnheader]')) return;
    const { r, c } = this.active;
    const mod = e.metaKey || e.ctrlKey;
    const page = Math.max(1, Math.floor((this.boxH - this.headH) / this.rowH) - 1);
    const col = this.shown[c - this.off];
    const row = this.view[r];
    switch (e.key) {
      case 'ArrowDown':
        this.moveTo(r + 1, c);
        break;
      case 'ArrowUp':
        this.moveTo(r - 1, c);
        break;
      case 'ArrowRight':
      case 'ArrowLeft': {
        const rtl = getComputedStyle(this).direction === 'rtl';
        this.moveTo(r, c + ((e.key === 'ArrowRight') !== rtl ? 1 : -1));
        break;
      }
      case 'Home':
        this.moveTo(mod ? 0 : r, 0);
        break;
      case 'End':
        this.moveTo(mod ? this.view.length - 1 : r, Infinity);
        break;
      case 'PageDown':
        this.moveTo(r + page, c);
        break;
      case 'PageUp':
        this.moveTo(Math.max(0, r - page), c);
        break;
      case 'Enter':
        if (r < 0) {
          if (col && col.sortable !== false) this.sortBy(col.key, e.shiftKey);
          else if (c < this.off) this.tickAll();
        } else this.activate(r, c);
        break;
      case 'ContextMenu':
      case 'F10':
        if (r < 0 || !this.rowActions || (e.key === 'F10' && !e.shiftKey)) return;
        void this.openActions(r);
        break;
      case 'F2':
        if (r >= 0) this.edit(r, c);
        break;
      case ' ':
        if (r < 0) {
          if (c < this.off) this.tickAll();
          else if (col && col.sortable !== false) this.sortBy(col.key, e.shiftKey);
        } else if (col && row && canEdit(col, row) && typeOf(col) === 'boolean') this.edit(r, c);
        else if (c === this.actsC) void this.openActions(r);
        else if (this.selectable && row) this.tick(row, e.shiftKey);
        else return;
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };
  /**
   * Pastes into the active cell with no editor open, as if typed and entered. It takes one line, since the editor is
   * one line. A status matches an option's value or label. Words the column's type cannot parse are ignored. A
   * checkbox or a record cell takes no paste.
   */
  private onPaste = (e: ClipboardEvent) => {
    if (e.defaultPrevented || this.editing || !(e.target as Element).closest?.('[role=gridcell]')) return;
    const { r, c } = this.active;
    const col = this.shown[c - this.off];
    const row = this.view[r];
    if (r < 0 || !col || !row || !canEdit(col, row)) return;
    const type = typeOf(col);
    if (type === 'boolean' || type === 'record') return;
    const line = pasted(e.clipboardData).text.split('\n')[0]?.trim() ?? '';
    const option = type === 'enum' ? (col.options ?? []).find((o) => o.value === line || (o.label ?? o.value).toLowerCase() === line.toLowerCase()) : null;
    const value = type === 'enum' ? option?.value : parseInput(col, line);
    if (value === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    this.commit(col, row, value);
  };
  private onClick = (e: MouseEvent) => {
    const cell = (e.target as Element).closest<HTMLElement>('[role=gridcell]');
    if (!cell || this.editing) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    const was = this.active.r === r && this.active.c === c && this.contains(document.activeElement);
    this.active = { r, c };
    const col = this.shown[c - this.off];
    const row = this.view[r];
    const editable = !!col && !!row && canEdit(col, row);
    if (c < this.off) this.tick(row, e.shiftKey);
    else if (c === this.actsC) {
      if (!(e.target as Element).closest('button')) void this.openActions(r);
      return;
    } else if (editable && typeOf(col) === 'boolean') this.edit(r, c);
    else if (editable) {
      // Edit on a click in the active cell, or on the first click in a status cell. A click on a link follows it.
      if ((was || typeOf(col) === 'enum') && !(e.target as Element).closest('a, button')) this.edit(r, c);
    } else this.activate(r, c, e);
    if (!this.editing) void this.focusCell();
  };
  private onDblClick = (e: MouseEvent) => {
    const cell = (e.target as Element).closest<HTMLElement>('[role=gridcell]');
    if (cell && !this.editing) this.edit(Number(cell.dataset.r), Number(cell.dataset.c));
  };

  // ---- drawing ----

  /** A link's or a person's cell. Without an address, a tap fires `cellpick`. */
  private linkCell(col: TableColumn<R>, row: R, v: unknown, link: LinkValue = linkOf(col, row, v)): TemplateResult | string {
    const { label, href } = link;
    if (!label) return '';
    const person = typeOf(col) === 'person';
    const words = html`${person ? html`<span class="to-dt-initial" aria-hidden="true" style=${`--to-av-hue: ${hueOf(label)}`}>${initial(label)}</span>` : nothing}<span>${label}</span>`;
    if (href) return html`<a class="to-dt-link" href=${href} tabindex="-1">${words}</a>`;
    return html`<button type="button" class="to-dt-link" tabindex="-1" @click=${() => this.say('cellpick', { id: row.id, column: col.key, value: v, row })}>${words}</button>`;
  }
  /** A cell's contents, by its column's type. */
  private face(col: TableColumn<R>, row: R): unknown {
    const v = this.valueAt(col, row);
    if (col.render) return col.render(v, row);
    if (isEmpty(v)) return nothing;
    switch (typeOf(col)) {
      case 'boolean':
        return html`<input type="checkbox" class="to-dt-check" tabindex="-1" aria-label=${col.label} .checked=${live(!!v)} ?disabled=${!canEdit(col, row)} />`;
      case 'enum': {
        const o = optionOf(col, v);
        return html`<span class="to-chip tint" style=${o.color ? `--chip: ${o.color}` : nothing}>${o.label ?? o.value}</span>`;
      }
      case 'tags':
        return (Array.isArray(v) ? v : [v]).map((w) => html`<span class="to-chip quiet">${String(w)}</span>`);
      case 'link':
      case 'person':
        return this.linkCell(col, row, v);
      case 'record': {
        const rec = recordOf(col, row, v);
        return rec ? this.linkCell(col, row, rec, rec) : nothing;
      }
      default:
        return cellWords(col, row, v);
    }
  }
  /** A record's editor: a search field over the host's records, with a list under it (kit/ui/record-pick.ts). */
  private recordEditor(col: TableColumn<R>): TemplateResult {
    return html`<input
        class="to-dt-editor to-dt-pick"
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        aria-label=${col.label}
        aria-expanded="true"
        aria-controls="${this.uid}-pick"
        aria-autocomplete="list"
        aria-activedescendant=${this.picker.active(this.uid)}
        placeholder=${t('search-label')}
        .value=${this.editing!.start}
        @input=${this.onPickInput}
        @keydown=${this.onPickKey}
        @blur=${this.onPickBlur}
      />
      ${this.picker.list(this.uid, col.label, (o) => this.choose(o))}`;
  }
  /** The cell's editor: a field for its type. */
  private editor(col: TableColumn<R>): TemplateResult {
    const start = this.editing!.start;
    const on = { key: this.onEditorKey, blur: this.onEditorBlur };
    const type = typeOf(col);
    if (type === 'record') return this.recordEditor(col);
    const kind = type === 'date' ? 'date' : type === 'datetime' ? 'datetime-local' : 'text';
    const numeric = type === 'number' || type === 'money';
    return html`<input
      class="to-dt-editor"
      type=${kind}
      inputmode=${numeric ? 'decimal' : nothing}
      aria-label=${col.label}
      .value=${start}
      @input=${(e: Event) => (e.currentTarget as HTMLElement).removeAttribute('aria-invalid')}
      @keydown=${on.key}
      @blur=${on.blur}
    />`;
  }
  private headCell(col: TableColumn<R>, c: number): TemplateResult {
    const at = this.sort.findIndex((s) => s.key === col.key);
    const dir = at >= 0 ? this.sort[at].dir : null;
    const sortable = col.sortable !== false;
    const ariaSort = at === 0 ? (dir === 'asc' ? 'ascending' : 'descending') : sortable ? 'none' : nothing;
    const num = typeOf(col) === 'number' || typeOf(col) === 'money';
    return html`<div
      role="columnheader"
      id="${this.uid}-h-${c}"
      class="to-dt-cell ${num ? 'to-dt-num' : ''} ${c === this.off ? 'to-dt-pin to-dt-gives' : ''}"
      aria-colindex=${c + 1}
      aria-sort=${ariaSort}
      tabindex=${this.active.r === -1 && this.active.c === c ? 0 : -1}
      @focus=${() => (this.active = { r: -1, c })}
      @click=${sortable ? (e: MouseEvent) => e.target === e.currentTarget && this.sortBy(col.key, e.shiftKey) : nothing}
    >
      ${
        sortable
          ? html`<button type="button" class="to-dt-sort" tabindex="-1" title=${t('table-sort-hint')} @click=${(e: MouseEvent) => this.sortBy(col.key, e.shiftKey)}>
            <span>${col.label}</span>${dir ? html`${icon(dir === 'asc' ? ArrowUp : ArrowDown, 14)}${this.sort.length > 1 ? html`<small aria-hidden="true">${at + 1}</small>` : nothing}` : nothing}
          </button>`
          : html`<span>${col.label}</span>`
      }
    </div>`;
  }
  private bodyRow(row: R, r: number): TemplateResult {
    const on = this.selected.includes(row.id);
    const first = this.shown[0];
    const name = first ? cellWords(first, row, this.valueAt(first, row)) : String(row.id);
    const at = (c: number) => this.active.r === r && this.active.c === c;
    const acts = this.actsC;
    return html`<div role="row" class="to-dt-row" data-r=${r} aria-rowindex=${r + 2} aria-selected=${this.selectable ? String(on) : nothing} style=${this.grows ? `top: ${this.offsetOf(r)}px` : `--i: ${r}`}>
      ${
        this.selectable
          ? html`<div role="gridcell" id="${this.uid}-${r}-0" class="to-dt-cell to-dt-pin to-dt-box-cell" data-r=${r} data-c="0" aria-colindex="1" tabindex=${at(0) ? 0 : -1}>
            <input type="checkbox" class="to-dt-check" tabindex="-1" aria-label=${t('table-select-name', { name })} .checked=${live(on)} />
          </div>`
          : nothing
      }
      ${this.shown.map((col, i) => {
        const c = i + this.off;
        const editing = this.editing?.r === r && this.editing.c === c;
        const type = typeOf(col);
        const num = type === 'number' || type === 'money';
        // The first column's words get a span, which is cut at a word when the column narrows (host.css).
        const face = editing ? this.editor(col) : this.face(col, row);
        return html`<div
          role="gridcell"
          id="${this.uid}-${r}-${c}"
          class="to-dt-cell to-dt-t-${type} ${num ? 'to-dt-num' : ''} ${i === 0 ? 'to-dt-pin to-dt-gives' : ''} ${editing ? 'to-dt-editing' : ''} ${col.wrap ? 'to-dt-wrap' : ''}"
          title=${i === 0 && name ? name : nothing}
          data-r=${r}
          data-c=${c}
          aria-colindex=${c + 1}
          aria-readonly=${canEdit(col, row) ? nothing : 'true'}
          tabindex=${at(c) ? 0 : -1}
        >
          ${i === 0 && typeof face === 'string' && face ? html`<span class="to-dt-words">${face}</span>` : face}
        </div>`;
      })}
      ${
        acts >= 0
          ? html`<div role="gridcell" id="${this.uid}-${r}-${acts}" class="to-dt-cell to-dt-acts" data-r=${r} data-c=${acts} aria-colindex=${acts + 1} tabindex=${at(acts) ? 0 : -1}>
              <button
                type="button"
                class="to-btn to-tool to-dt-acts-btn"
                tabindex="-1"
                aria-haspopup="menu"
                aria-label=${t('table-actions-for-name', { name })}
                title=${t('table-row-actions')}
                @click=${(e: Event) => void this.openActions(r, e.currentTarget as HTMLElement)}
              >
                ${icon(Ellipsis, 18)}
              </button>
            </div>`
          : nothing
      }
    </div>`;
  }
  private bar(): TemplateResult | typeof nothing {
    const toolbar = this.slots.get('toolbar');
    if (!toolbar.length && !this.filterable && !this.hideable && !this.addable) return nothing;
    const off = new Set(this.hiddenColumns ?? this.columns.filter((c) => c.hidden).map((c) => c.key));
    const items: MenuItem[] = this.columns.map((c) => ({ label: c.label, checked: !off.has(c.key), does: () => this.toggleColumn(c.key) }));
    return html`<div class="to-dt-bar">
      ${toolbar}
      ${
        this.filterable
          ? html`<label class="to-dt-filter">${icon(UI.search, 16)}<input
              type="search"
              placeholder=${t('table-filter-rows')}
              aria-label=${t('table-filter-rows')}
              aria-controls=${this.uid}
              .value=${live(this.query)}
              @input=${(e: Event) => (this.query = (e.currentTarget as HTMLInputElement).value)}
          /></label>`
          : nothing
      }
      ${this.hideable ? html`<to-menu class="to-dt-columns" icon-only .label=${t('common-columns')} .icon=${Columns3} .items=${items}></to-menu>` : nothing}
      ${this.addable ? html`<button type="button" class="to-btn to-dt-add" @click=${() => this.say('rowadd', {})}>${icon(UI.plus)}<span>${this.addLabel || t('table-add-row')}</span></button>` : nothing}
    </div>`;
  }
  render() {
    const cols = this.cols;
    const acts = this.rowActions ? 2.75 : 0;
    const tracks = [...(this.selectable ? ['2.75rem'] : []), ...this.shown.map((c) => this.trackFor(c).track), ...(acts ? ['2.75rem'] : [])].join(' ');
    const least = (this.selectable ? 2.75 : 0) + this.shown.reduce((w, c) => w + this.trackFor(c).min, 0) + acts;
    const all = this.view.length > 0 && this.view.every((r) => this.selected.includes(r.id));
    const some = !all && this.view.some((r) => this.selected.includes(r.id));
    const drawn = this.windowOf().map((r) => ({ r, row: this.view[r] }));
    return html`<div class="to-dt">
      ${this.bar()}
      <div class="to-dt-box" @scroll=${this.onScroll}>
        <div
          role="grid"
          id=${this.uid}
          class="to-dt-grid ${this.grows ? 'to-dt-grow' : ''}"
          aria-label=${this.label || nothing}
          aria-rowcount=${this.view.length + 1}
          aria-colcount=${cols}
          aria-multiselectable=${this.selectable ? 'true' : nothing}
          style="--to-dt-cols: ${tracks}; --to-dt-least: ${least}rem; --to-dt-n: ${this.view.length}"
          @keydown=${this.onKey}
          @paste=${this.onPaste}
          @click=${this.onClick}
          @dblclick=${this.onDblClick}
          @focusin=${(e: FocusEvent) => {
            const cell = (e.target as Element).closest<HTMLElement>('[role=gridcell]');
            if (cell && !this.editing) this.active = { r: Number(cell.dataset.r), c: Number(cell.dataset.c) };
          }}
        >
          <div role="row" class="to-dt-head" aria-rowindex="1">
            ${
              this.selectable
                ? html`<div
                  role="columnheader"
                  id="${this.uid}-h-0"
                  class="to-dt-cell to-dt-pin to-dt-box-cell"
                  aria-colindex="1"
                  tabindex=${this.active.r === -1 && this.active.c === 0 ? 0 : -1}
                  @focus=${() => (this.active = { r: -1, c: 0 })}
                >
                  <input
                    type="checkbox"
                    class="to-dt-check"
                    tabindex="-1"
                    aria-label=${t('table-select-all-rows')}
                    .checked=${live(all)}
                    .indeterminate=${some}
                    ?disabled=${!this.view.length}
                    @click=${() => this.tickAll()}
                  />
                </div>`
                : nothing
            }
            ${this.shown.map((col, i) => this.headCell(col, i + this.off))}
            ${
              acts
                ? html`<div role="columnheader" id="${this.uid}-h-${this.actsC}" class="to-dt-cell to-dt-acts" aria-colindex=${this.actsC + 1} tabindex=${this.active.r === -1 && this.active.c === this.actsC ? 0 : -1} @focus=${() => (this.active = { r: -1, c: this.actsC })}>
                    <span class="sr-only">${t('table-row-actions')}</span>
                  </div>`
                : nothing
            }
          </div>
          <div role="rowgroup" class="to-dt-body" style=${this.grows ? `height: ${this.offsetOf(this.view.length)}px` : nothing}>
            ${repeat(
              drawn,
              (d) => d.row.id,
              (d) => this.bodyRow(d.row, d.r),
            )}
          </div>
        </div>
        ${this.view.length ? nothing : html`<p class="to-dt-empty" role="status">${this.rows.length ? t('table-no-rows-match') : this.empty || t('table-no-rows')}</p>`}
      </div>
      ${this.rowActions ? html`<to-menu class="to-dt-menu" buttonless .label=${t('table-row-actions')} .items=${this.actionItems()}></to-menu>` : nothing}
      <to-menu class="to-dt-choice" buttonless .label=${this.choosing ? (this.shown[this.choosing.c - this.off]?.label ?? '') : ''} .items=${this.choiceItems()}></to-menu>
    </div>`;
  }
}
customElements.define('to-table', ToTable);
