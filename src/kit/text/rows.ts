/**
 * Selects, moves and copies whole rows in a list (docs/editing.md, sections 3 and 6): the Outliner's items, the Trip
 * Planner's stops, the Presentation Builder's slides. The app draws the rows, and this controller keeps the selected
 * range and handles the pointer, the keys and the clipboard.
 *
 *   const rows = new Rows<number>(this, {
 *     rows: () => [...{ id, el, span: { from, to } }],   // the rows on screen in order; a span is a row's blocks with its children
 *     box: () => this.querySelector('.list'),            // takes the focus while rows are selected (tabindex=-1)
 *     handle: '.my-handle',                              // a tap selects, a drag moves
 *     nests: true,                                       // allows Indent, Bring out and a drop under a row
 *     edit: (id, offset) => …,                           // puts the caret in a row's words ('end' or an offset)
 *     remove, move, canMove, shift, canShift, duplicate, // operations on a span; move, shift and duplicate
 *     copy: (span) => ({ text, html }), paste,           //   return the range to select afterwards, or null
 *     drop: (id, to, how) => …, extra: (span) => […],    // a dragged row under or after another; extra bar items
 *   });
 *
 * The host marks a selected row with `rows.has(id)` (class `ranged`, and aria-pressed on its handle, because a list
 * item cannot have aria-selected). It puts `rows.renderContext()` in its template and calls `rows.choose`,
 * `rows.selectAll` and `rows.release`. The handle needs the class `.to-rows-handle` (kit.css), which sets
 * `touch-action: none`.
 *
 * The clipboard listeners are on the document and act only while the host has the focus, or nothing has.
 * `lastCopied()` is a copy kept in this page, for when the browser refuses the system clipboard.
 */
import { remScale } from '../ui/zoom.ts';
import { scrollerOf } from '../ui/scroll.ts';
import { html, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { SEP, type ContextEntry, type ToContext } from '../ui/context.ts';
import { contextOf, labelOf, runKey } from '../core/commands.ts';
import { ROWS_COMMANDS } from './rows-commands.ts';
import { t } from '../core/i18n.ts';
import { pasted, type Clip } from './clipboard.ts';
import '../ui/context.ts';

/** The blocks [from, to) of a row with its children, or of several rows. */
export interface RowSpan {
  from: number;
  to: number;
}
export interface RowItem<Id> {
  id: Id;
  el: HTMLElement;
  span: RowSpan;
}
export interface RowRange<Id> {
  anchor: Id;
  focus: Id;
}
/** The clipboard's type, exported again for users of rows. */
export type { Clip } from './clipboard.ts';
export type DropHow = 'under' | 'after';
export interface RowDrag<Id> {
  id: Id;
  over: Id | null;
  how: DropHow;
}

export interface RowsOptions<Id> {
  /** The rows on screen, in order. */
  rows(): RowItem<Id>[];
  /** The element that takes the focus while rows are selected, so that keys go to it. */
  box(): HTMLElement | null;
  /** A selector for the handle inside a row's element. */
  handle: string;
  /** Rows can nest. Indent and Bring out are offered, and a drop on the right half of a row goes under it. */
  nests?: boolean;
  /** Whether Shift+Up, Shift+Down and Escape in a row's words select the row. True by default. */
  fromWords?: boolean;
  /** The row the caret is in, from which Shift+tap extends. */
  current?(): Id | null;
  /** The span of some rows. The default runs from the first row's block to the furthest end. */
  span?(rows: RowItem<Id>[]): RowSpan | null;
  /** Puts the caret in a row's words. */
  edit(id: Id, offset: number | 'end'): void;
  remove(span: RowSpan, ids: Id[]): void;
  move(span: RowSpan, by: 1 | -1): RowRange<Id> | null | void;
  canMove(span: RowSpan, by: 1 | -1): boolean;
  shift?(span: RowSpan, by: 1 | -1): RowRange<Id> | null | void;
  canShift?(span: RowSpan, by: 1 | -1): boolean;
  duplicate(span: RowSpan): RowRange<Id> | null | void;
  copy(span: RowSpan): Clip;
  /** Pastes rows in place of the span. With null, the host decides where. */
  paste(data: Clip, span: RowSpan | null): void;
  /** Moves a dragged row, with its children, under or after another. */
  drop?(id: Id, to: Id, how: DropHow): void;
  /** The app's own items in the context bar, after Move down. */
  extra?(span: RowSpan): ContextEntry[];
  /** What scrolls when a drag is near its edge. The default is the box's nearest scrolling ancestor. */
  scroller?(): HTMLElement | null;
  /** The context bar's name and class. */
  label?: string;
  contextClass?: string;
}

/** The rows last copied in this page, for when the browser refuses the system clipboard. */
let copied: Clip | null = null;
export const lastCopied = (): Clip | null => copied;

const EDGE = 48;
const SLOP = 6;
/** How long a finger must hold a handle to extend the range to its row, in ms. */
const HOLD = 500;

type Host = ReactiveControllerHost & HTMLElement;
type Press<Id> = { id: Id; pointer: number; x: number; y: number; moved: boolean; shift: boolean; el: HTMLElement; hold: number; held: boolean };

export class Rows<Id = number> implements ReactiveController {
  /** The selected rows, or null. */
  range: RowRange<Id> | null = null;
  /** The drag in progress. */
  drag: RowDrag<Id> | null = null;
  private press: Press<Id> | null = null;
  /** A pointer tap has selected the row, so the click that follows is ignored. */
  private tapped = false;
  private point = { x: 0, y: 0 };
  private scrolling = 0;
  private target: HTMLElement | null = null;

  constructor(
    private host: Host,
    readonly o: RowsOptions<Id>,
  ) {
    host.addController(this);
  }

  hostConnected() {
    const h = this.host;
    h.addEventListener('keydown', this.onKey);
    h.addEventListener('text-escape', this.onTextEscape);
    h.addEventListener('focusin', this.onFocusIn);
    h.addEventListener('pointerdown', this.onDown);
    h.addEventListener('pointermove', this.onMove);
    h.addEventListener('pointerup', this.onUp);
    h.addEventListener('pointercancel', this.onCancel);
    h.addEventListener('click', this.onClick);
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener, true);
    document.addEventListener('pointerdown', this.onOutside, true);
  }
  hostDisconnected() {
    if (this.press) clearTimeout(this.press.hold);
    this.press = null;
    const h = this.host;
    h.removeEventListener('keydown', this.onKey);
    h.removeEventListener('text-escape', this.onTextEscape);
    h.removeEventListener('focusin', this.onFocusIn);
    h.removeEventListener('pointerdown', this.onDown);
    h.removeEventListener('pointermove', this.onMove);
    h.removeEventListener('pointerup', this.onUp);
    h.removeEventListener('pointercancel', this.onCancel);
    h.removeEventListener('click', this.onClick);
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener, true);
    document.removeEventListener('pointerdown', this.onOutside, true);
    this.endDrag();
  }
  hostUpdated() {
    // The range's rows are gone, after an edit or a fold.
    if (this.range && !this.chosen().length) {
      this.range = null;
      this.host.requestUpdate();
    }
    const bar = this.bar();
    if (!bar) return;
    // On touch the bar is above the range, which leaves the rows below free for the hold that extends it.
    if (this.range) bar.show(() => this.rect(), matchMedia('(pointer: coarse)').matches ? 'above' : 'below');
    else if (bar.isOpen) bar.hide();
  }

  /* ---------- the range ---------- */

  private set(r: RowRange<Id> | null) {
    this.range = r;
    this.host.requestUpdate();
  }
  /** The selected rows, in order. */
  chosen(): RowItem<Id>[] {
    const r = this.range;
    if (!r) return [];
    const vis = this.o.rows();
    const a = vis.findIndex((x) => x.id === r.anchor);
    const f = vis.findIndex((x) => x.id === r.focus);
    return a < 0 || f < 0 ? [] : vis.slice(Math.min(a, f), Math.max(a, f) + 1);
  }
  /** The blocks of the selected rows, with their children. */
  span(): RowSpan | null {
    const rows = this.chosen();
    if (!rows.length) return null;
    if (this.o.span) return this.o.span(rows);
    return { from: Math.min(...rows.map((r) => r.span.from)), to: Math.max(...rows.map((r) => r.span.to)) };
  }
  /** Whether a row is in the range, which includes a selected row's children. */
  has(id: Id): boolean {
    const s = this.range && this.span();
    if (!s) return false;
    const row = this.o.rows().find((x) => x.id === id);
    return !!row && row.span.from >= s.from && row.span.from < s.to;
  }
  /** Selects a row, or extends the range to it. */
  choose(id: Id, extend = false) {
    const vis = this.o.rows();
    if (!vis.some((x) => x.id === id)) return;
    const cur = this.o.current?.() ?? null;
    const from = this.range?.anchor ?? (cur !== null && vis.some((x) => x.id === cur) ? cur : id);
    this.set(extend ? { anchor: from, focus: id } : { anchor: id, focus: id });
    document.getSelection()?.removeAllRanges();
    this.o.box()?.focus({ preventScroll: true });
  }
  /** Extends the range to the next row after its children (Shift+Down), or to the row before (Shift+Up). */
  extend(by: 1 | -1) {
    const r = this.range;
    if (!r) return;
    const vis = this.o.rows();
    const a = vis.findIndex((x) => x.id === r.anchor);
    const f = vis.findIndex((x) => x.id === r.focus);
    let to: RowItem<Id> | undefined;
    if (by < 0) to = vis[f - 1];
    else if (f < a) to = vis[f + 1];
    else to = vis.find((x) => x.span.from >= vis[f].span.to);
    if (to) this.set({ ...r, focus: to.id });
  }
  /** Selects every row on screen. */
  selectAll() {
    const vis = this.o.rows();
    if (!vis.length) return;
    this.choose(vis[0].id);
    this.set({ anchor: vis[0].id, focus: vis[vis.length - 1].id });
  }
  /** Restores a range, after an undo. */
  select(r: RowRange<Id>) {
    this.set(r);
    document.getSelection()?.removeAllRanges();
    this.o.box()?.focus({ preventScroll: true });
  }
  /** Clears the range. With an id, puts the caret in that row. */
  release(id?: Id, offset: number | 'end' = 'end') {
    this.set(null);
    if (id !== undefined) this.o.edit(id, offset);
  }
  /** The selected rows' box on the screen. */
  rect(): DOMRect | null {
    const s = this.span();
    const els = s
      ? this.o
          .rows()
          .filter((x) => x.span.from >= s.from && x.span.from < s.to)
          .map((x) => x.el)
      : [];
    if (!els.length) return null;
    const a = els[0].getBoundingClientRect();
    const b = els[els.length - 1].getBoundingClientRect();
    const left = Math.min(a.left, b.left);
    return new DOMRect(left, a.top, Math.max(a.right, b.right) - left, b.bottom - a.top);
  }

  /* ---------- the operations ---------- */

  /** Selects the range that an operation returned, or clears it. */
  private after(r: RowRange<Id> | null | void) {
    this.set(r ?? null);
    if (r) this.o.box()?.focus({ preventScroll: true });
  }
  remove() {
    const s = this.span();
    if (!s) return;
    const ids = this.chosen().map((x) => x.id);
    this.o.remove(s, ids);
    if (this.range) this.set(null);
  }
  move(by: 1 | -1) {
    const s = this.span();
    if (s && this.o.canMove(s, by)) this.after(this.o.move(s, by));
  }
  shift(by: 1 | -1) {
    const s = this.span();
    if (s && this.o.shift && (this.o.canShift?.(s, by) ?? true)) this.after(this.o.shift(s, by));
  }
  duplicate() {
    const s = this.span();
    if (s) this.after(this.o.duplicate(s));
  }
  /** The selected rows for the clipboard, also kept in this page. */
  private clip(s: RowSpan): Clip {
    return (copied = this.o.copy(s));
  }
  /** Copy and Cut from the bar. */
  copyOut(cut: boolean) {
    const s = this.span();
    if (!s) return;
    const c = this.clip(s);
    const plain = () => navigator.clipboard?.writeText(c.text).catch(() => undefined);
    try {
      void navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([c.text], { type: 'text/plain' }), 'text/html': new Blob([c.html], { type: 'text/html' }) })]).catch(plain);
    } catch {
      void plain();
    }
    if (cut) this.remove();
  }
  /** Paste from the bar: the system clipboard, or the rows last copied here if the browser refuses. */
  async pasteIn() {
    const s = this.span();
    let text = '';
    try {
      text = (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n');
    } catch {
      // Refused: use this page's own copy.
    }
    const data = text ? { text, html: copied?.text === text ? copied.html : '' } : copied;
    if (!data) return;
    this.o.paste(data, s);
    this.set(null);
  }

  /* ---------- the context bar ---------- */

  private bar(): ToContext | null {
    return this.host.querySelector<ToContext>(`to-context.to-rows-context`);
  }
  /** The context bar's items (kit/text/rows-commands.ts), with the app's own after Move down. */
  contextItems(): ContextEntry[] {
    const s = this.range ? this.span() : null;
    if (!s) return [];
    const items = contextOf(ROWS_COMMANDS, this as Rows<unknown>) as ContextEntry[];
    const down = items.findIndex((it) => it !== SEP && it.label === labelOf(ROWS_COMMANDS.find((c) => c.id === 'rows.down')!));
    items.splice(down + 1, 0, ...(this.o.extra?.(s) ?? []));
    return items;
  }
  /** The context bar, for the host's template. */
  renderContext(): TemplateResult {
    return html`<to-context class="to-rows-context ${this.o.contextClass ?? ''}" .label=${this.o.label ?? t('common-chosen-items')} .items=${this.contextItems()}></to-context>`;
  }

  /* ---------- keys ---------- */

  private rowOf(el: Element | null): RowItem<Id> | undefined {
    if (!el) return undefined;
    return this.o.rows().find((x) => x.el.contains(el));
  }
  private inWords(el: HTMLElement): boolean {
    return !!el.closest?.('to-text, input, textarea, [contenteditable="true"]');
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const el = e.composedPath()[0] as HTMLElement;
    if (el.closest?.('[popover], dialog')) return;
    if (this.inWords(el)) return this.onWordsKey(e, el);
    if (!this.range) return;
    this.onRangeKey(e);
  };
  /** Shift+Up and Shift+Down in a row's words select the row. */
  private onWordsKey(e: KeyboardEvent, el: HTMLElement) {
    if (this.o.fromWords === false || !el.closest('to-text')) return;
    const row = this.rowOf(el);
    if (!row) return;
    const mod = e.metaKey || e.ctrlKey;
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && !mod && !e.altKey) {
      e.preventDefault();
      this.choose(row.id);
    }
  }
  /** Escape in a row's words selects the row, once <to-text> has closed its boxes and collapsed its selection. */
  private onTextEscape = (e: Event) => {
    if (this.o.fromWords === false || e.defaultPrevented) return;
    const row = this.rowOf(e.target as Element);
    if (!row) return;
    e.preventDefault();
    this.choose(row.id);
  };
  /** Handles a key while rows are selected (kit/text/rows-commands.ts). True when it was used. */
  private onRangeKey(e: KeyboardEvent): boolean {
    return runKey(e, ROWS_COMMANDS, this as Rows<unknown>);
  }
  /** A plain arrow key returns the caret to the words before the range (Up, Left) or after it (Down, Right). */
  leave(key: string) {
    const rows = this.chosen();
    if (!rows.length) return;
    if (key === 'ArrowLeft' || key === 'ArrowRight') return this.release(key === 'ArrowLeft' ? rows[0].id : rows[rows.length - 1].id, key === 'ArrowLeft' ? 0 : 'end');
    const up = key === 'ArrowUp';
    const s = this.span();
    const vis = this.o.rows();
    const first = vis.findIndex((x) => x.id === rows[0].id);
    const to = up ? (vis[first - 1] ?? rows[0]) : (vis.find((x) => s && x.span.from >= s.to) ?? rows[rows.length - 1]);
    this.release(to.id, up ? 'end' : 0);
  }
  /** Focus in a row's words clears the range. */
  private onFocusIn = (e: FocusEvent) => {
    if (this.range && this.inWords(e.target as HTMLElement)) this.set(null);
  };
  /** A tap outside the host and its bar clears the range. */
  private onOutside = (e: PointerEvent) => {
    if (!this.range) return;
    const el = e.target as Node | null;
    if (!el || this.host.contains(el)) return;
    this.set(null);
  };

  /* ---------- the clipboard ---------- */

  /** Whether a clipboard event is for the range: in the host, or on the page's body, while rows are selected. */
  private mine(target: EventTarget | null): boolean {
    if (!this.range) return false;
    const el = target as HTMLElement | null;
    if (!el) return false;
    if (el === document.body || el === document.documentElement) return true;
    return this.host.contains(el) && !el.closest?.('dialog, [popover], input, textarea, to-text');
  }
  private onClipboard = (e: ClipboardEvent) => {
    if (!this.mine(e.target)) return;
    const dt = e.clipboardData;
    const s = this.span();
    if (!s || !dt) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'paste') {
      const data = pasted(dt);
      this.o.paste(data, s);
      return this.set(null);
    }
    const c = this.clip(s);
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') this.remove();
  };

  /* ---------- the handle: a tap chooses, a drag moves ---------- */

  private handleOf(e: Event): HTMLElement | null {
    const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(this.o.handle);
    return el && this.host.contains(el) ? el : null;
  }
  /** A tap on a handle selects its row, and with Shift extends the range. */
  private tap(id: Id, shift: boolean) {
    this.choose(id, shift);
  }
  private onClick = (e: MouseEvent) => {
    const h = this.handleOf(e);
    if (!h) return;
    if (this.tapped) return void (this.tapped = false);
    const row = this.rowOf(h);
    if (row) this.tap(row.id, e.shiftKey);
  };
  private onDown = (e: PointerEvent) => {
    const h = this.handleOf(e);
    if (!h || e.button !== 0 || !e.isPrimary) return;
    const row = this.rowOf(h);
    if (!row) return;
    this.tapped = false;
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    const press: Press<Id> = { id: row.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false, shift: e.shiftKey, el: h, hold: 0, held: false };
    // On touch, holding a handle extends the range to its row. A second tap starts a new range, as with a mouse.
    if (touch)
      press.hold = window.setTimeout(() => {
        if (this.press !== press || press.moved) return;
        press.held = true;
        this.tapped = true;
        this.choose(press.id, true);
      }, HOLD);
    this.press = press;
    this.point = { x: e.clientX, y: e.clientY };
    try {
      h.setPointerCapture(e.pointerId);
    } catch {
      // A simulated pointer (in a test) cannot be captured. The handle still gets its events while it is over it.
    }
  };
  private onMove = (e: PointerEvent) => {
    const p = this.press;
    if (!p || e.pointerId !== p.pointer) return;
    this.point = { x: e.clientX, y: e.clientY };
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < SLOP) return;
    e.preventDefault();
    if (!p.moved) {
      clearTimeout(p.hold);
      if (p.held) return;
      if (!this.o.drop) return;
      p.moved = true;
      this.drag = { id: p.id, over: null, how: 'after' };
      if (this.range) this.set(null);
      this.host.requestUpdate();
    }
    this.aim();
    this.edges();
  };
  private onUp = (e: PointerEvent) => {
    const p = this.press;
    if (!p || e.pointerId !== p.pointer) return;
    this.press = null;
    clearTimeout(p.hold);
    const d = this.drag;
    this.endDrag();
    // A tap that did not move selects the row, unless a hold already did. The click that follows is ignored.
    this.tapped = true;
    setTimeout(() => (this.tapped = false), 400);
    if (p.held) return;
    if (!p.moved) return this.tap(p.id, p.shift || e.shiftKey);
    if (d && d.over !== null) this.o.drop?.(d.id, d.over, d.how);
  };
  private onCancel = () => {
    if (this.press) clearTimeout(this.press.hold);
    this.press = null;
    this.endDrag();
  };
  private endDrag() {
    if (this.scrolling) cancelAnimationFrame(this.scrolling);
    this.scrolling = 0;
    this.target?.remove();
    this.target = null;
    if (this.drag) {
      this.drag = null;
      this.host.requestUpdate();
    }
  }
  /** Works out where the dragged row would go: after the row under the pointer, or under it on its right half when rows nest. */
  private aim() {
    const d = this.drag;
    if (!d) return;
    const { x, y } = this.point;
    const vis = this.o.rows();
    const from = vis.find((r) => r.id === d.id);
    const hit = document.elementFromPoint(x, y);
    let row = hit ? vis.find((r) => r.el.contains(hit)) : undefined;
    if (!row && vis.length) {
      // Between rows or past the ends, use the nearest row.
      const last = vis[vis.length - 1];
      const box = last.el.getBoundingClientRect();
      if (y > box.bottom) row = last;
      else
        row = vis.find((r) => {
          const b = r.el.getBoundingClientRect();
          return y >= b.top && y <= b.bottom;
        });
    }
    // A row cannot go inside its own children.
    if (!row || !from || (row.span.from >= from.span.from && row.span.from < from.span.to)) return this.draw(null, 'after');
    const r = row.el.getBoundingClientRect();
    const how: DropHow = this.o.nests && x - r.left > r.width * 0.5 ? 'under' : 'after';
    this.draw(row, how);
  }
  /** Draws the insertion line below the row, indented when the drop is under it. */
  private draw(row: RowItem<Id> | null, how: DropHow) {
    const d = this.drag!;
    const over = row ? row.id : null;
    if (d.over !== over || d.how !== how) {
      this.drag = { ...d, over, how };
      this.host.requestUpdate();
    }
    if (!row) {
      if (this.target) this.target.hidden = true;
      return;
    }
    if (!this.target) {
      this.target = document.createElement('div');
      this.target.className = 'to-rows-target';
      this.target.setAttribute('aria-hidden', 'true');
      document.body.append(this.target);
    }
    // Measured on the screen. The indent is 1.5rem at the current size.
    const r = row.el.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(row.el).paddingLeft) || 0;
    const step = how === 'under' ? 24 * remScale() : 0;
    const left = r.left + pad + step;
    Object.assign(this.target.style, { left: `${Math.round(left)}px`, top: `${Math.round(r.bottom - 1)}px`, width: `${Math.max(24, Math.round(r.right - left - 8))}px` });
    this.target.dataset.how = how;
    this.target.hidden = false;
  }
  /** Scrolls while the pointer is near the top or bottom of what scrolls (kit/ui/scroll.ts). */
  private edges() {
    if (this.scrolling) return;
    const sc = this.o.scroller?.() ?? scrollerOf(this.o.box() ?? null);
    const step = () => {
      this.scrolling = 0;
      if (!this.drag || !sc.isConnected) return;
      const page = sc === document.scrollingElement || sc === document.documentElement;
      const top = page ? 0 : sc.getBoundingClientRect().top;
      const bottom = page ? (window.visualViewport?.height ?? window.innerHeight) : sc.getBoundingClientRect().bottom;
      const { y } = this.point;
      const by = y < top + EDGE ? -12 : y > bottom - EDGE ? 12 : 0;
      if (!by) return;
      const before = sc.scrollTop;
      sc.scrollTop += by;
      if (sc.scrollTop !== before) this.aim();
      this.scrolling = requestAnimationFrame(step);
    };
    this.scrolling = requestAnimationFrame(step);
  }
}
