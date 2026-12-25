/**
 * <to-draw-editor>: the Drawing Tool, for shapes on a 640 by 400 canvas and, in pixel mode, pixel art on a grid. The
 * document is a table of shapes (model.ts), and every change is operations on it.
 *
 * A shape's words are typed in a <to-text> laid over the shape. Opening it has to happen inside the tap's or key's
 * own handler, or a phone does not show its keyboard. The Animator puts this editor on its page.
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { cmdBar, cmdClass, hintLine } from '../../kit/ui/bar.ts';
import { type Command, contextOf, labelOf, phone, run, runKey, typesOn } from '../../kit/core/commands.ts';
import COMMANDS, { ALIGN_KEYS, CANVAS_KEYS, PIXEL_INKS, PIXEL_KEYS, TURN_STEP, TYPING, type Tool } from './commands.ts';
import { DocElement, type Entry } from '../../kit/core/element.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import { type ContextEntry, type ToContext } from '../../kit/ui/context.ts';
import { docToHtml, htmlToBlocks, pasted } from '../../kit/text/clipboard.ts';
import { textWidth } from '../../kit/draw/draw.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import { toast } from '../../kit/core/say.ts';
import { pinchZoom } from '../../kit/ui/pinch.ts';
import { TILE_INKS, tileCss, tileFilled, tilePattern, tileRef } from '../../kit/draw/tile.ts';
import { applyAll, runLength, write, type Block, type Doc, type Op, type Run } from '../../doc/index.ts';
import type { TextOps, ToText } from '../../kit/text/text.ts';
import { caret, insertRuns } from '../../kit/text/textops.ts';
import {
  GRID,
  H,
  TEXT_PX,
  W,
  addShape,
  alignOp,
  attach,
  bounds,
  canTurn,
  describeDrawing,
  duplicateShapes,
  endsOf,
  floodSquare,
  iconOf,
  isLine,
  isLink,
  labelLines,
  labelPlain,
  labelText,
  linkEnds,
  normRot,
  paintSquare,
  pasteShapes,
  patchShape,
  patchShapes,
  pickShapes,
  readDrawing,
  removeShape,
  removeShapes,
  restackShapes,
  setAlt,
  setGrid,
  setPixels,
  setTile,
  shapeAt,
  shapesFromText,
  shapesTable,
  shapesToTlo,
  shapesWithin,
  shifted,
  simplify,
  strokeShape,
  turnPoint,
  turnedBounds,
  withEnds,
  wordsOver,
  type Align,
  type DrawView,
  type Kind,
  type Place,
  type Shape,
} from './model.ts';
import { TILE_SIDE, arrowDefs, shapeSvg, turnOf, type Theme } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import '../../kit/ui/dialog.ts';
import '../../kit/ui/context.ts';
import '../../kit/text/text.ts';
import './style.css';

export const tag = 'to-draw-editor';

const snap = (n: number) => Math.round(n / GRID) * GRID;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The page's own colors, so a drawing follows the dark theme. */
export const THEME: Theme = { ink: 'var(--to-ink)', paper: 'var(--to-surface)', shade: 'var(--to-surface-2)' };

type Drag =
  | { mode: 'draw'; from: Place; shape: Shape }
  | { mode: 'move'; idx: number; from: Place; orig: Shape; twice: boolean }
  | { mode: 'resize'; idx: number; orig: Shape }
  | { mode: 'end'; idx: number; end: 0 | 1; orig: Shape }
  | { mode: 'turn'; idx: number; orig: Shape }
  | { mode: 'marquee'; from: [number, number]; to: [number, number]; base: number[] }
  | { mode: 'free'; pts: [number, number][] };

/**
 * How long, in ms, Mod+C, X or V waits for the browser's clipboard event before the editor does the work itself.
 * Safari's comes late or not at all.
 */
const CLIP_WAIT = 120;

/** A label as the one block its editor holds, with line breaks for " | ". */
function wordsBlock(words: string): Block {
  const lines = labelLines(words);
  return { k: 'p', runs: lines.flatMap((runs, i) => (i ? [{ t: '\n' }, ...runs] : runs)).filter((r) => r.t || r.ic) };
}
/** That block as a label again. */
export function blockWords(b: Block | undefined): string {
  const runs: Run[] = b && 'runs' in b ? b.runs : [];
  const lines: Run[][] = [[]];
  for (const r of runs) {
    r.t.split('\n').forEach((part, i) => {
      if (i) lines.push([]);
      if (part || r.ic) lines[lines.length - 1].push({ ...r, t: part });
    });
  }
  while (lines.length > 1 && !lines[lines.length - 1].some((r) => r.t.trim())) lines.pop();
  return labelText(lines.map((l) => l.filter((r) => r.t))).replace(/^( \| )+|( \| )+$/g, '');
}

/** The chosen shapes before and after an edit, for undo and redo. */
interface Mark {
  before: number[];
  after: number[];
}
/** The size of the hit area around a handle, in CSS px. It is 44 for a finger. */
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** The last shapes copied here, for when the page may not read the system clipboard. */
let copied: { text: string; html: string } | null = null;

/** A shape at the default size, for a tap or Insert. */
function sized(s: Shape): Shape {
  return s.k === 'l' || s.k === 'a' ? { ...s, w: 96, h: 0 } : s.k === 't' ? { ...s, w: 96, h: 24 } : s.k === 'i' ? { ...s, w: 48, h: 48 } : { ...s, w: 96, h: 48 };
}

export class ToDrawEditor extends DocElement<DrawView> {
  static properties: PropertyDeclarations = {
    tool: { state: true },
    picked: { state: true },
    joinFrom: { state: true },
    pen: { state: true },
    drag: { state: true },
    live: { state: true },
    zoom: { state: true },
    ink: { state: true },
    pmode: { state: true },
    cursor: { state: true },
    altDraft: { state: true },
    editing: { state: true },
  };
  declare tool: Tool;
  /** The chosen shapes, in the order they were chosen. */
  declare picked: number[];
  /** The first shape of a join made with the keyboard, or -1. */
  declare joinFrom: number;
  /** The pen's corners so far, in px. */
  declare pen: [number, number][];
  declare drag: Drag | null;
  /** The shapes as shown during a drag. The document is written when the pointer lifts. */
  declare live: Shape[] | null;
  /** 1 fits the page's width. */
  declare zoom: number;
  /** Pixel mode: the current ink ('.' is the eraser) and tool. */
  declare ink: string;
  declare pmode: 'pen' | 'fill';
  /** Pixel mode: the keyboard's square. */
  declare cursor: [number, number];
  /** The alt text in its open dialog, or null. */
  declare altDraft: string | null;
  /** The shape whose words are being typed, or -1. */
  declare editing: number;
  /** That shape as it was, for Escape, and its icon, which the words' editor does not show. */
  private wordsFrom: Shape | null = null;
  private wordsIcon = '';
  /** Counts the times words are opened, so that each is its own undo step. */
  private wordsTimes = 0;
  /**
   * The last Mod+C, X or V. Either the browser's clipboard event or the timer does the work, and `done` stops the
   * other from doing it again.
   */
  press: { clip: 'copy' | 'cut' | 'paste'; done: boolean; at: number } | null = null;
  /** The words being typed, as the one block <to-text> holds. */
  private wordsBlocks: Block[] = [];
  /** The icon the next tap will place. */
  stamp = '';
  private svgEl: SVGSVGElement | null = null;
  /** The last tap on a shape by a finger or pen. A second one soon after edits its words. */
  private lastTap = { idx: -1, at: 0 };
  /** Two fingers are down, so the tools ignore the pointer (kit/ui/pinch.ts zooms). */
  private pinching = false;
  private unpinch: (() => void) | null = null;
  /** Counts the pixel strokes, so that each is its own undo step. */
  private strokes = 0;
  private painting = false;

  constructor() {
    super();
    this.tool = 'select';
    this.picked = [];
    this.joinFrom = -1;
    this.pen = [];
    this.drag = null;
    this.live = null;
    this.zoom = 1;
    this.ink = 'a';
    this.pmode = 'pen';
    this.cursor = [0, 0];
    this.altDraft = null;
    this.editing = -1;
  }
  protected read(doc: Doc): DrawView {
    return readDrawing(doc);
  }
  /** Undo and redo choose the changed shapes again and focus the canvas. */
  protected undone(entry: Entry, redo: boolean) {
    if (this.editing >= 0) this.closeWords(false, false);
    this.live = null;
    this.drag = null;
    const mark = entry.mark as Mark | undefined;
    const n = this.view.shapes.length;
    this.picked = (mark ? (redo ? mark.after : mark.before) : []).filter((i) => i >= 0 && i < n);
    void this.updateComplete.then(() => this.focusCanvas());
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onKey);
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    // On the document, because with nothing selected a browser may send the event to the body.
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
    // Two fingers zoom and pan the canvas.
    this.unpinch = pinchZoom(this, {
      frame: () => this.querySelector<HTMLElement>('.draw-wrap[data-spatial]'),
      picture: () => this.querySelector('svg.draw-canvas'),
      zoom: () => this.zoom,
      held: () => !!this.drag && this.drag.mode !== 'marquee',
      start: () => {
        // A second finger cancels what the first one began.
        this.pinching = true;
        this.drag = null;
        this.live = null;
      },
      set: (z) => {
        this.zoom = clamp(z, 0.5, 4);
        return this.updateComplete;
      },
      end: (z) => {
        this.pinching = false;
        this.zoomTo(z);
        return this.updateComplete;
      },
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onKey);
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener);
    this.unpinch?.();
    this.unpinch = null;
    this.querySelector<ToContext>('.draw-context')?.hide();
    this.querySelector<ToContext>('.draw-words to-context')?.hide();
  }
  protected willUpdate(changed: Map<string, unknown>) {
    super.willUpdate(changed);
    // The document was replaced or is in pixel mode, so the open words no longer have a shape.
    if (this.editing >= 0 && (this.view.grid || !this.view.shapes[this.editing])) this.closeWords(false, false);
  }
  /** The mode last drawn: 0 for shapes, else the grid's side. */
  private drawnGrid?: number;
  /** Whether the focus was here, or was lost to the body when a focused button was removed. */
  private hadFocus = false;
  private onFocusIn = () => (this.hadFocus = true);
  private onFocusOut = (e: FocusEvent) => (this.hadFocus = !e.relatedTarget || this.contains(e.relatedTarget as Node));
  protected updated(changed: Map<string, unknown>) {
    super.updated(changed);
    // The two modes have different bars, so a focused button can disappear. Move the focus to the new canvas, because
    // on a phone the bar closes when the focus is on the body.
    const grid = this.view.grid;
    const at = document.activeElement;
    if (this.hadFocus && this.drawnGrid !== grid && (!at || at === document.body || !at.isConnected)) this.focusCanvas();
    this.drawnGrid = grid;
    // On a phone the bar is hidden until a tap in the document, but an empty drawing needs its tools at once.
    this.dataset.bar = this.shapes.length || grid ? '' : 'always';
    if (this.editing >= 0) this.placeWords();
    const bar = this.querySelector<ToContext>('.draw-context');
    if (!bar) return;
    const s = this.shapes[this.editing >= 0 ? this.editing : this.sel];
    // With a drawing tool chosen the bar would cover the canvas.
    if (!s || this.view.grid || this.drag || this.tool !== 'select') return void (bar.isOpen && bar.hide());
    const words = this.wordsEl;
    bar.show(this.editing >= 0 && words ? words : () => this.shapeRect());
  }

  /** The shapes to draw: the document's, or the ones being dragged. */
  get shapes(): Shape[] {
    return this.live ?? this.view.shapes;
  }
  /** The chosen shapes that still exist. */
  get chosen(): number[] {
    return this.picked.filter((i) => i >= 0 && i < this.shapes.length);
  }
  /** The last chosen shape, or -1. Setting it chooses that shape alone. */
  get sel(): number {
    const c = this.chosen;
    return c.length ? c[c.length - 1] : -1;
  }
  set sel(i: number) {
    this.picked = i >= 0 ? [i] : [];
  }
  get selected(): Shape | null {
    return this.sel >= 0 ? (this.shapes[this.sel] ?? null) : null;
  }

  /* ---------- commands ---------- */

  /** Makes an edit and records the chosen shapes before and after it. */
  private change(ops: Op[], after: number[] = this.chosen, key?: string) {
    if (!ops.length) return;
    const mark: Mark = { before: this.chosen, after };
    this.edit(ops, key, mark);
    this.picked = after;
  }
  /** Changes every chosen shape the same way. */
  patchSel(p: Partial<Shape>, key?: string) {
    const c = this.chosen;
    if (!c.length) return;
    this.change(
      patchShapes(
        this.doc,
        c.map((i) => [i, p]),
      ),
      c,
      key,
    );
  }
  /** Aligns the chosen texts, in one step. False when none is a text. */
  alignSel(al: Align | '', which = this.chosen): boolean {
    if (!which.some((i) => this.shapes[i]?.k === 't')) return false;
    this.change(alignOp(this.doc, which, al), this.chosen);
    return true;
  }
  /** Adds a shape, chooses it and returns to the Select tool. */
  private add(s: Shape) {
    this.change(addShape(this.doc, s), [this.view.shapes.length]);
    this.tool = 'select';
  }
  /** Insert: a shape of the default size in the middle, offset from the ones already there. */
  insert(k: Kind, text = '') {
    const n = this.view.shapes.length;
    const s = sized({ k, x: 0, y: 0, w: 0, h: 0, f: 0, text });
    // Pasted words set the width of their box.
    if (k === 't' && text) s.w = Math.max(s.w, Math.min(W - GRID * 2, Math.ceil((textWidth(text, TEXT_PX[2]) + 8) / GRID) * GRID));
    this.add({ ...s, x: snap(clamp(W / 2 - s.w / 2 + (n % 5) * GRID * 2, 0, W - s.w)), y: snap(clamp(H / 2 - s.h / 2 + (n % 5) * GRID * 2, 0, H - s.h)) });
    if (k === 't' && !text) this.openWords();
  }
  removeSel() {
    if (!this.chosen.length) return;
    this.change(removeShapes(this.doc, this.chosen), []);
  }
  duplicateSel() {
    const { ops, sel } = duplicateShapes(this.doc, this.chosen);
    this.change(ops, sel);
  }
  /** Moves the chosen shapes in the stack: front, back, or one place. */
  reorder(how: boolean | 1 | -1) {
    if (!this.chosen.length) return;
    const { ops, at } = restackShapes(this.doc, this.chosen, how === true ? 'front' : how === false ? 'back' : how);
    this.change(ops, at);
  }
  /** Joins two shapes. Neither may be a join. */
  join(from: number, to: number) {
    const [a, b] = [this.view.shapes[from], this.view.shapes[to]];
    if (!a || !b || from === to || isLink(a.k) || isLink(b.k)) return;
    this.add({ k: 'k', x: from, y: to, w: 0, h: 0, f: 0, text: '' });
  }
  /** The two chosen shapes, when exactly two are chosen and neither is a join. */
  get pair(): [number, number] | null {
    const c = this.chosen;
    return c.length === 2 && c.every((i) => !isLink(this.shapes[i].k)) ? [c[0], c[1]] : null;
  }
  /**
   * Moves or resizes the chosen shapes from the keyboard, inside the canvas. Of a join, only the free end moves. A
   * run of presses is one undo step.
   */
  private nudge(dx: number, dy: number, resize: boolean): boolean {
    const c = this.chosen.filter((i) => !isLink(this.shapes[i].k) || endsOf(this.shapes[i]).some(Array.isArray));
    if (!c.length) return false;
    const patches: [number, Partial<Shape>][] = c.map((i) => {
      const s = this.shapes[i];
      const line = isLine(s.k);
      if (isLink(s.k)) return [i, { w: clamp(s.w + dx, 0, W), h: clamp(s.h + dy, 0, H) }];
      if (resize) {
        const w = line ? clamp(s.w + dx, -s.x, W - s.x) : clamp(s.w + dx, GRID, W - s.x);
        const h = line ? clamp(s.h + dy, -s.y, H - s.y) : clamp(s.h + dy, GRID, H - s.y);
        return [i, { w, h }];
      }
      const [x0, x1] = [Math.max(0, -s.w), Math.min(W, W - s.w)];
      const [y0, y1] = [Math.max(0, -s.h), Math.min(H, H - s.h)];
      return [i, { x: clamp(s.x + dx, x0, Math.max(x0, x1)), y: clamp(s.y + dy, y0, Math.max(y0, y1)) }];
    });
    this.change(patchShapes(this.doc, patches), this.chosen, `${resize ? 'size' : 'nudge'}:${this.chosen.join(',')}`);
    return true;
  }
  /** Turns the chosen shapes by `deg` about their own centers. A run of presses is one undo step. */
  turnBy(deg: number) {
    const c = this.chosen.filter((i) => canTurn(this.shapes[i].k));
    if (!c.length) return false;
    this.change(
      patchShapes(
        this.doc,
        c.map((i) => [i, { rot: normRot((this.shapes[i].rot ?? 0) + deg) }]),
      ),
      this.chosen,
      `turn:${this.chosen.join(',')}`,
    );
    return true;
  }
  get turnable(): boolean {
    return this.chosen.some((i) => canTurn(this.shapes[i].k));
  }
  /** Makes a shape from the pen's corners. */
  closePen() {
    const pts = this.pen;
    this.pen = [];
    if (pts.length >= 3) this.stroke(pts, true);
  }
  private stroke(pts: [number, number][], closed = false) {
    const s = strokeShape(pts, closed);
    if (s) this.add(s);
  }
  /** Zooms by `d`, between half size and four times. */
  zoomBy(d: number) {
    this.zoomTo(this.zoom + d);
  }
  private zoomTo(z: number) {
    this.zoom = clamp(Math.round(z * 4) / 4, 0.5, 4);
  }
  /** The Icon button. A chosen shape gets the icon before its label; otherwise the next tap places the icon. */
  async pickIcon() {
    const { chooseIcon } = await import('../../kit/ui/icons-picker.ts');
    const s = this.selected;
    const name = await chooseIcon({ emoji: false, current: s ? iconOf(s.text)[0] : undefined, none: !!s && !!iconOf(s.text)[0] && s.k !== 'i' });
    if (name === null) return;
    this.focusCanvas();
    const i = this.sel;
    if (s && s.k === 'i') this.change(patchShape(this.doc, i, { text: name || s.text }), [i]);
    else if (s && !isLink(s.k)) this.change(patchShape(this.doc, i, { text: `${name ? `:${name} ` : ''}${iconOf(s.text)[1]}`.trimEnd() }), [i]);
    else if (name) {
      this.stamp = name;
      this.tool = 'i';
    }
  }

  /* ---------- the pointer on the canvas ---------- */

  /** The pointer's place on the canvas, kept inside its edges. */
  private point(e: PointerEvent): Place {
    const b = this.svgEl!.getBoundingClientRect();
    return [clamp(((e.clientX - b.left) * W) / b.width, 0, W), clamp(((e.clientY - b.top) * H) / b.height, 0, H)];
  }
  async focusFirst() {
    await this.updateComplete;
    this.focusCanvas();
  }
  private focusCanvas() {
    // Do not scroll, because a drag may have just begun.
    this.querySelector<HTMLElement>('.draw-wrap')?.focus({ preventScroll: true });
  }

  private onDown(e: PointerEvent) {
    if (e.button !== 0 || this.readOnly) return;
    // Stops the mouse events that follow a touch. Their mousedown would take the focus from words this tap opened.
    e.preventDefault();
    if (this.pinching) return;
    // A tap elsewhere ends typing. If that removed an empty text, the tap does nothing more.
    if (this.editing >= 0 && this.closeWords(false)) return;
    this.svgEl = e.currentTarget as SVGSVGElement;
    const [x, y] = this.point(e);
    const target = e.target as Element;
    const idxAttr = target.closest('[data-idx]')?.getAttribute('data-idx');
    try {
      this.svgEl.setPointerCapture(e.pointerId);
    } catch {
      // The browser may no longer count this pointer as down. The drag works without the capture.
    }
    this.focusCanvas();
    if (this.tool === 'f') {
      this.drag = { mode: 'free', pts: [[x, y]] };
      return;
    }
    if (this.tool === 'v') {
      // The pen adds a corner per tap. Tapping the first corner closes the shape.
      const first = this.pen[0];
      if (first && this.pen.length > 2 && Math.hypot(first[0] - x, first[1] - y) < 10) return this.closePen();
      this.pen = [...this.pen, [snap(x), snap(y)]];
      return;
    }
    if (this.tool === 'k') {
      // Joining: press on one shape, release on another.
      const from = idxAttr ? parseInt(idxAttr, 10) : -1;
      if (from >= 0 && !isLink(this.shapes[from].k)) this.drag = { mode: 'draw', from: [x, y], shape: { k: 'k', x: from, y: -1, w: x, h: y, f: 0, text: '' } };
      return;
    }
    if (this.tool === 'select') {
      const idx = idxAttr != null ? parseInt(idxAttr, 10) : -1;
      if (target.closest('.rotor') && this.chosen.length === 1) {
        this.drag = { mode: 'turn', idx: this.sel, orig: this.shapes[this.sel] };
      } else if (target.classList.contains('handle') && this.chosen.length === 1) {
        const end = target.getAttribute('data-end');
        const [idx, orig] = [this.sel, this.shapes[this.sel]];
        this.drag = end ? { mode: 'end', idx, end: end === '0' ? 0 : 1, orig } : { mode: 'resize', idx, orig };
      } else if (idx >= 0 && e.shiftKey) {
        // Shift+tap adds the shape to the chosen ones, or removes it.
        this.picked = this.chosen.includes(idx) ? this.chosen.filter((i) => i !== idx) : [...this.chosen, idx];
      } else if (idx >= 0) {
        // A finger's second tap edits the words. A touch screen may not send dblclick.
        const twice = (e.pointerType === 'touch' || e.pointerType === 'pen') && this.lastTap.idx === idx && e.timeStamp - this.lastTap.at < 400 && this.sel === idx;
        this.lastTap = { idx, at: e.timeStamp };
        // Keep the others chosen, so that a drag moves them together.
        if (!this.chosen.includes(idx)) this.sel = idx;
        const s = this.shapes[idx];
        this.drag = { mode: 'move', idx, from: [x, y], orig: s, twice };
      } else {
        // On empty canvas a tap clears the choice and a drag draws a box that chooses the shapes inside it.
        const base = e.shiftKey ? this.chosen : [];
        if (!e.shiftKey) this.sel = -1;
        this.drag = { mode: 'marquee', from: [x, y], to: [x, y], base };
      }
      return;
    }
    const shape: Shape = { k: this.tool, x: snap(x), y: snap(y), w: 0, h: 0, f: 0, text: this.tool === 't' ? t('common-text') : this.tool === 'i' ? this.stamp : '' };
    this.drag = { mode: 'draw', from: [x, y], shape };
  }

  private onMove(e: PointerEvent) {
    if (this.pinching || !this.drag) return;
    const [x, y] = this.point(e);
    const d = this.drag;
    if (d.mode === 'free') {
      const last = d.pts[d.pts.length - 1];
      if (Math.hypot(x - last[0], y - last[1]) >= 2) this.drag = { ...d, pts: [...d.pts, [x, y]] };
    } else if (d.mode === 'draw') {
      const s = d.shape;
      const [sx, sy] = d.from.map(snap);
      let w = snap(x) - sx;
      let h = snap(y) - sy;
      if (isLine(s.k)) {
        // Shift keeps a line horizontal or vertical. An end attaches to the shape under it, unless Ctrl or ⌘ is down.
        const to: Place = !e.shiftKey ? [x, y] : Math.abs(w) > Math.abs(h) ? [x, d.from[1]] : [d.from[0], y];
        this.drag = { ...d, shape: withEnds(s, attach(e.ctrlKey || e.metaKey ? [] : this.view.shapes, d.from, to)) };
      } else {
        // Shift makes a square or a circle.
        if (e.shiftKey) {
          const m = Math.max(Math.abs(w), Math.abs(h));
          [w, h] = [(w < 0 ? -1 : 1) * m, (h < 0 ? -1 : 1) * m];
        }
        this.drag = { ...d, shape: { ...s, x: Math.min(sx, sx + w), y: Math.min(sy, sy + h), w: Math.abs(w), h: Math.abs(h) } };
      }
    } else if (d.mode === 'move') {
      // Move by whole grid steps. A join follows its shapes; only its free end moves.
      const [dx, dy] = [snap(x - d.from[0]), snap(y - d.from[1])];
      const moving = new Set(this.chosen.includes(d.idx) ? this.chosen : [d.idx]);
      this.live = dx || dy ? this.view.shapes.map((s, i) => (moving.has(i) ? shifted(s, dx, dy) : s)) : null;
    } else if (d.mode === 'marquee') {
      this.drag = { ...d, to: [x, y] };
      if (Math.hypot(x - d.from[0], y - d.from[1]) >= 4) this.picked = [...new Set([...d.base, ...shapesWithin(this.view.shapes, d.from[0], d.from[1], x, y)])];
    } else if (d.mode === 'turn') {
      // The angle from the shape's center to the pointer, 0 pointing up. Shift rounds it to 15°.
      const s = d.orig;
      const [cx, cy] = [s.x + s.w / 2, s.y + s.h / 2];
      let deg = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / TURN_STEP) * TURN_STEP;
      const rot = normRot(deg) || undefined;
      this.live = this.view.shapes.map((sh, i) => (i === d.idx ? { ...sh, rot } : sh));
    } else if (d.mode === 'resize') {
      const s = d.orig;
      // Turn the pointer back about the shape's center, to resize in the shape's own frame.
      const [px, py] = s.rot ? turnPoint(x, y, s.x + s.w / 2, s.y + s.h / 2, -s.rot) : [x, y];
      const [w, h] = [Math.max(GRID, snap(px) - s.x), Math.max(GRID, snap(py) - s.y)];
      this.live = this.view.shapes.map((sh, i) => (i === d.idx ? { ...sh, w, h } : sh));
    } else if (d.mode === 'end') {
      // An end of a line attaches to a shape, or stays where it is released.
      const all = this.view.shapes;
      const ends = endsOf(d.orig);
      const other = ends[1 - d.end];
      const o = typeof other === 'number' ? all[other] : null;
      const at = e.ctrlKey || e.metaKey ? -1 : shapeAt(all, [x, y], o ? [o.x + o.w / 2, o.y + o.h / 2] : (other as Place));
      ends[d.end] = at >= 0 ? at : [snap(x), snap(y)];
      this.live = all.map((s, i) => (i === d.idx ? withEnds(s, ends) : s));
    }
  }

  private onUp() {
    if (this.pinching) return;
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.mode === 'free') return this.stroke(simplify(d.pts));
    if (d.mode === 'marquee') return;
    if (d.mode === 'draw') {
      let s = d.shape;
      // A join needs a shape at both ends.
      if (this.tool === 'k' && endsOf(s).some(Array.isArray)) return;
      // A tap without a drag makes a shape of the default size.
      if (!isLink(s.k) && Math.abs(s.w) < GRID && Math.abs(s.h) < GRID) s = sized(s);
      if (!isLine(s.k)) s = { ...s, x: Math.min(s.x, W - s.w), y: Math.min(s.y, H - s.h) };
      this.add(s);
      // Here, because a phone shows its keyboard only when the focus moves in the pointer's own handler.
      if (s.k === 't') this.openWords();
      return;
    }
    // Write the move or resize as one step.
    const live = this.live;
    this.live = null;
    if (d.mode === 'resize') {
      const r = live?.[d.idx];
      if (r) this.change(patchShape(this.doc, d.idx, { w: r.w, h: r.h }), [d.idx]);
      return;
    }
    if (d.mode === 'end') return this.change(patchShape(this.doc, d.idx, live?.[d.idx] ?? {}), [d.idx]);
    if (d.mode === 'turn') {
      const r = live?.[d.idx];
      if (r && (r.rot ?? 0) !== (d.orig.rot ?? 0)) this.change(patchShape(this.doc, d.idx, { rot: r.rot ?? 0 }), [d.idx]);
      return;
    }
    const patches: [number, Partial<Shape>][] = (live ?? []).flatMap((s, i): [number, Partial<Shape>][] => {
      const was = this.view.shapes[i];
      return was && s !== was ? [[i, s]] : [];
    });
    if (patches.length) this.change(patchShapes(this.doc, patches));
    // Here, for the phone's keyboard, as above.
    else if (d.twice) this.openWords(d.idx);
  }

  /* ---------- keys ---------- */

  /** The canvas's keys (commands.ts). Keys in a button, a field, a dialog or the words are not the canvas's. */
  private onKey = (e: KeyboardEvent) => {
    const at = e.composedPath()[0] as HTMLElement;
    if (e.defaultPrevented || !at.classList?.contains('draw-wrap')) return;
    if (this.view.grid) return void runKey(e, PIXEL_KEYS, this);
    const mod = e.metaKey || e.ctrlKey;
    // Typing with one shape chosen edits its words. The first key goes into them because the focus moves before the
    // browser inserts it.
    if (typesOn(e) && this.tool === 'select' && this.chosen.length === 1 && this.selected?.k !== 'i' && !this.readOnly) return this.openWords(this.sel, true);
    const lower = e.key.toLowerCase();
    const clip = mod && !e.altKey && !e.shiftKey ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[lower as 'c' | 'x' | 'v'] : undefined;
    if (clip && !this.pen.length && (this.chosen.length || clip === 'paste')) {
      // The default is not prevented, so the browser's clipboard event normally follows. The timer does the work if
      // it does not.
      const press = { clip, done: false, at: performance.now() };
      this.press = press;
      setTimeout(() => {
        if (press.done) return;
        press.done = true;
        if (clip === 'paste') void this.pasteIn();
        else this.copyOut(clip === 'cut');
      }, CLIP_WAIT);
      return;
    }
    runKey(e, CANVAS_KEYS, this);
  };
  /**
   * Escape undoes one thing per press: a join begun, then the choice, then the tool. False when there is nothing
   * left.
   */
  stepOut(): boolean {
    if (this.drag?.mode === 'draw') this.drag = null;
    else if (this.joinFrom >= 0) this.joinFrom = -1;
    else if (this.chosen.length) this.sel = -1;
    else if (this.tool !== 'select') {
      this.tool = 'select';
      this.stamp = '';
    } else return false;
    return true;
  }
  /** Chooses a tool. K with two shapes chosen joins them instead. */
  pickTool(id: Tool, e?: Event) {
    const pair = this.pair;
    if (id === 'k' && pair && e instanceof KeyboardEvent) return this.join(pair[0], pair[1]);
    this.tool = id;
    if (e instanceof KeyboardEvent) this.joinFrom = -1;
  }
  chooseAll() {
    this.tool = 'select';
    this.picked = this.shapes.map((_, i) => i);
  }
  /**
   * Arrows move by one grid step, Shift+arrows by five, and Mod+arrows resize by one. False when nothing could move.
   */
  nudgeKey(e: KeyboardEvent): boolean {
    const arrow: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = arrow[e.key];
    const mod = e.metaKey || e.ctrlKey;
    const by = GRID * (e.shiftKey && !mod ? 5 : 1);
    return !!step && this.nudge(step[0] * by, step[1] * by, mod);
  }
  /** Pixel mode with n squares a side, or 0 for shapes. */
  setMode(n: number) {
    this.edit(setGrid(this.doc, n));
  }
  removeTile() {
    this.edit(setTile(this.doc, ''));
  }
  /** Chooses the pencil or the fill. The eraser changes to black. */
  paintWith(mode: 'pen' | 'fill') {
    this.pmode = mode;
    if (this.ink === '.') this.ink = 'a';
  }
  /** The Join tool from the keyboard: arrows go from shape to shape, and Enter picks each end. */
  joinKey(e: KeyboardEvent): boolean {
    const ends = this.shapes.flatMap((s, i) => (isLink(s.k) ? [] : [i]));
    if (!ends.length) return false;
    const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (by) {
      const now = ends.indexOf(this.sel);
      this.sel = ends[now < 0 ? (by > 0 ? 0 : ends.length - 1) : (now + by + ends.length) % ends.length];
      return true;
    }
    if (e.key !== 'Enter' || !ends.includes(this.sel)) return false;
    if (this.joinFrom < 0 || this.joinFrom === this.sel) this.joinFrom = this.sel;
    else {
      const from = this.joinFrom;
      this.joinFrom = -1;
      this.join(from, this.sel);
    }
    return true;
  }

  /* ---------- the words, typed on the shape ---------- */

  private get wordsEl(): ToText | null {
    return this.querySelector<ToText>('to-text.draw-words');
  }
  /** CSS px per canvas unit. */
  private scale(): number {
    const svg = this.querySelector<SVGSVGElement>('svg.draw-canvas');
    return svg ? svg.getBoundingClientRect().width / W : 1;
  }
  /** The chosen shapes' box on the screen, turned, with the rotate handle. The context bar goes under it. */
  private shapeRect(): DOMRect | null {
    const c = this.chosen;
    const svg = this.querySelector<SVGSVGElement>('svg.draw-canvas');
    if (!c.length || !svg) return null;
    const r = svg.getBoundingClientRect();
    const k = r.width / W;
    const boxes = c.map((i) => turnedBounds(this.shapes[i], this.shapes));
    const [x, y] = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1]))];
    const [x1, y1] = [Math.max(...boxes.map((b) => b[0] + b[2])), Math.max(...boxes.map((b) => b[1] + b[3]))];
    return new DOMRect(r.left + (x - 4) * k, r.top + (y - 4) * k, (x1 - x + 10) * k, (y1 - y + 10) * k);
  }
  /**
   * Opens the editor over a shape's words, with all of them selected, or with the caret at the end for `add`. An icon
   * shape opens the icon picker. Runs synchronously from the event's own handler, or iOS does not show the keyboard.
   */
  openWords(i = this.sel, add = false) {
    const s = this.view.shapes[i];
    const el = this.wordsEl;
    if (!s || !el || this.view.grid) return;
    if (s.k === 'i') return void this.pickIcon();
    const [ic, words] = iconOf(s.text);
    this.sel = i;
    this.editing = i;
    this.wordsFrom = s;
    this.wordsIcon = ic;
    this.wordsTimes++;
    this.wordsBlocks = [wordsBlock(words)];
    el.blocks = this.wordsBlocks;
    el.hidden = false;
    this.placeWords();
    // The focus has to move now, for iOS. The selection waits until the words are drawn.
    el.tx?.focus({ preventScroll: true });
    const end = runLength(this.wordsBlocks[0].k === 'p' ? this.wordsBlocks[0].runs : []);
    el.sel = { anchor: { block: 0, offset: add ? end : 0 }, focus: { block: 0, offset: end } };
  }
  /** Lays the editor exactly over the shape's words (model.ts `wordsOver`). */
  private placeWords() {
    const el = this.wordsEl;
    const s = this.shapes[this.editing];
    const svg = this.querySelector<SVGSVGElement>('svg.draw-canvas');
    const stage = svg?.parentElement;
    if (!el || !s || !svg || !stage) return;
    const r = svg.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    // Measured on the screen. The stage's lengths are the same as the screen's.
    const w = wordsOver(s, this.shapes, r.width / W, r.left - sr.left, r.top - sr.top, THEME);
    Object.assign(el.style, w.style);
    el.classList.toggle('left', w.left);
    el.classList.toggle('wrap', w.wrap);
  }
  /** The editor's words as a label, with the icon back in front. */
  private wordsText(): string {
    const words = blockWords(this.wordsBlocks[0]);
    const ic = this.wordsIcon;
    return ic ? (words ? `:${ic} ${words}` : `:${ic}`) : words;
  }
  /** Applies the words editor's operations and writes the label. A text's box grows to hold its words. */
  private onWordsOps = (e: CustomEvent<TextOps>) => {
    e.stopPropagation();
    this.applyWords(e.detail.ops);
  };
  private applyWords(ops: Op[]) {
    const el = this.wordsEl;
    const i = this.editing;
    const s = this.view.shapes[i];
    if (!s || !el) return;
    const blocks = applyAll({ head: {}, blocks: this.wordsBlocks }, ops).blocks;
    // A label is one block, so other blocks are joined to the first with line breaks.
    const runs = blocks.flatMap((b, n) => [...(n ? [{ t: '\n' }] : []), ...('runs' in b ? b.runs : [])]);
    this.wordsBlocks = [{ k: 'p', runs }];
    el.blocks = this.wordsBlocks;
    const patch: Partial<Shape> = { text: this.wordsText() };
    if (s.k === 't' && this.wordsFrom) {
      const range = document.createRange();
      range.selectNodeContents(el.tx);
      const k = this.scale();
      const wide = range.getBoundingClientRect().width / k + 8;
      const lines = Math.max(1, (patch.text!.match(/ \| /g)?.length ?? 0) + 1);
      const tall = lines * TEXT_PX[s.z ?? 2] * 1.25 + 6;
      const up = (n: number) => Math.ceil(n / GRID) * GRID;
      const w = Math.max(this.wordsFrom.w, Math.min(W - s.x, up(wide)));
      const h = Math.max(this.wordsFrom.h, up(tall));
      if (w !== s.w) patch.w = w;
      if (h !== s.h) patch.h = h;
    }
    this.change(patchShape(this.doc, i, patch), [i], `label:${i}:${this.wordsTimes}`);
  }
  /** Enter ends typing. Shift+Enter breaks the line, which the label keeps as " | ". */
  private onWordsEnter = (e: CustomEvent<{ shift: boolean }>) => {
    e.stopPropagation();
    const el = this.wordsEl;
    if (!e.detail.shift || !el) return void this.closeWords();
    const runs = this.wordsBlocks[0]?.k === 'p' ? this.wordsBlocks[0].runs : [];
    const r = insertRuns(this.wordsBlocks, el.sel ?? caret(0, runLength(runs)), [{ t: '\n' }]);
    this.applyWords(r.ops);
    el.sel = r.sel;
  };
  /**
   * Escape puts the old words back, in the same undo step as the typing. <to-text> uses Escape first, for its own
   * boxes and selection.
   */
  private onWordsKey = (e: KeyboardEvent) => {
    if (!e.isComposing && runKey(e, ALIGN_KEYS, this)) return void e.stopPropagation();
    if (e.isComposing || e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    const was = this.wordsFrom;
    const i = this.editing;
    if (was && this.view.shapes[i]) this.change(patchShape(this.doc, i, { text: was.text, w: was.w, h: was.h }), [i], `label:${i}:${this.wordsTimes}`);
    this.closeWords(true, false);
  };
  /** Ends typing when the focus leaves, except for the words' own bubble or link box. */
  private onWordsBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (this.editing < 0 || (to && this.wordsEl?.contains(to))) return;
    this.closeWords(false);
  };
  /** Ends typing. Removes a text left empty, and then returns true. */
  private closeWords(back = true, tidy = true): boolean {
    const i = this.editing;
    if (i < 0) return false;
    this.editing = -1;
    this.wordsFrom = null;
    this.wordsBlocks = [];
    const el = this.wordsEl;
    if (el) {
      el.querySelector<ToContext>('to-context')?.hide();
      el.hidden = true;
      // Safari leaves the caret in the hidden words, where the next Backspace would delete the elements that draw
      // them. Remove it.
      if (el.contains(getSelection()?.anchorNode ?? null)) getSelection()?.removeAllRanges();
      el.blocks = this.wordsBlocks;
    }
    const s = this.view.shapes[i];
    const gone = tidy && s?.k === 't' && !labelPlain(s.text).trim();
    if (gone) this.change(removeShape(this.doc, i), []);
    if (back) this.focusCanvas();
    return gone;
  }

  /* ---------- the clipboard ---------- */

  /** The chosen shapes as a drawing in TLO and as the suite's HTML, or null. */
  private clip(): { text: string; html: string } | null {
    if (!this.chosen.length) return null;
    const shapes = pickShapes(this.view.shapes, this.chosen);
    if (!shapes.length) return null;
    return (copied = { text: shapesToTlo(shapes), html: docToHtml([shapesTable(shapes)]) });
  }
  /** Pastes shapes beside where they were, or other text as a text in the middle. */
  private pasteText(text: string) {
    const shapes = shapesFromText(text);
    if (shapes.length) {
      const { ops, all } = pasteShapes(this.doc, shapes);
      this.change(ops, all);
      this.tool = 'select';
      return;
    }
    const words = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' | ');
    if (words) this.insert('t', words);
  }
  /** The browser's clipboard events, while the canvas has the focus. */
  private onClipboard = (e: ClipboardEvent) => {
    const wrap = this.querySelector<HTMLElement>('.draw-wrap');
    if (!wrap || this.view.grid || this.editing >= 0 || document.activeElement !== wrap) return;
    // The timer already pasted, because the event came late.
    const press = this.press;
    if (press && press.clip === e.type && performance.now() - press.at < 2000) {
      if (press.done && e.type === 'paste') return void e.preventDefault();
      press.done = true;
    }
    const dt = e.clipboardData;
    if (e.type === 'paste') {
      // Use the text first, because a copied drawing is TLO there. HTML alone is read as blocks, so a table from
      // another program works.
      const got = pasted(dt);
      const html = got.html;
      let text = got.text;
      if (!text.trim() && html) text = write({ head: {}, blocks: htmlToBlocks(html) });
      if (!text.trim()) return;
      e.preventDefault();
      return this.pasteText(text);
    }
    const c = this.clip();
    if (!c || !dt) return;
    e.preventDefault();
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') this.removeSel();
  };
  /** The bar's Copy and Cut. Also keeps the shapes in `copied`. */
  copyOut(cut: boolean) {
    const c = this.clip();
    if (!c) return;
    const plain = () => navigator.clipboard?.writeText(c.text).catch(() => undefined);
    try {
      void navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([c.text], { type: 'text/plain' }), 'text/html': new Blob([c.html], { type: 'text/html' }) })]).catch(plain);
    } catch {
      void plain();
    }
    if (cut) this.removeSel();
  }
  /** The bar's Paste: the system clipboard if the page may read it, else `copied`. */
  async pasteIn() {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Refused, so use `copied`.
    }
    text ||= copied?.text ?? '';
    if (text) this.pasteText(text);
  }

  /* ---------- pixel mode ---------- */

  paint(x: number, y: number, flood = false) {
    const p = this.view.pixels;
    const next = flood ? floodSquare(p, x, y, this.ink) : paintSquare(p, x, y, this.ink);
    if (next !== p) this.edit(setPixels(this.doc, next), flood || !this.painting ? undefined : `pixels:${this.strokes}`);
  }
  /** The square under the pointer, or null off the grid. */
  private square(e: PointerEvent): [number, number] | null {
    const el = e.currentTarget as SVGSVGElement;
    const b = el.getBoundingClientRect();
    const n = this.view.pixels.n;
    const x = Math.floor(((e.clientX - b.left) / b.width) * n);
    const y = Math.floor(((e.clientY - b.top) / b.height) * n);
    return x >= 0 && x < n && y >= 0 && y < n ? [x, y] : null;
  }
  private onPixelPointer(e: PointerEvent) {
    const at = this.square(e);
    if (e.type === 'pointerdown') {
      if (e.button !== 0 || !at) return;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      this.focusCanvas();
      this.cursor = at;
      // Each stroke is its own undo step.
      this.strokes++;
      this.painting = true;
      this.paint(at[0], at[1], this.pmode === 'fill');
    } else if (e.type === 'pointermove' && e.buttons && at && this.pmode === 'pen') this.paint(at[0], at[1]);
    else if (e.type === 'pointerup' || e.type === 'pointercancel') this.painting = false;
  }
  /** Moves the keyboard's square. */
  moveCursor(key: string): boolean {
    const n = this.view.pixels.n;
    const [x, y] = this.cursor;
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!step[key]) return false;
    this.cursor = [clamp(x + step[key][0], 0, n - 1), clamp(y + step[key][1], 0, n - 1)];
    return true;
  }
  /** Paints or fills the keyboard's square. */
  paintHere() {
    const [x, y] = this.cursor;
    this.paint(x, y, this.pmode === 'fill');
  }
  clearPixels() {
    this.edit(setPixels(this.doc, { n: this.view.pixels.n, rows: this.view.pixels.rows.map((r) => '.'.repeat(r.length)) }));
  }
  /** Writes the grid into the head as a background tile and returns to shapes. */
  useAsBackground() {
    const p = this.view.pixels;
    if (!tileFilled(p)) return;
    this.edit([...setTile(this.doc, tileRef(p)), ...setGrid(this.doc, 0)]);
    toast(t('draw-grid-is-now-background-download'));
  }

  /* ---------- menus ---------- */

  /** The items of the context bar: for the chosen shapes, or for words being typed. */
  private contextItems(): ContextEntry[] {
    const s = this.shapes[this.editing >= 0 ? this.editing : this.sel];
    if (!s || this.view.grid) return [];
    return contextOf(this.editing >= 0 ? TYPING : COMMANDS, this) as ContextEntry[];
  }

  /* ---------- drawing ---------- */

  /** A line under the bar that says what the tool does. It is always there, so the layout does not move. */
  private hint(): string {
    if (this.view.grid) return t('draw-tap-or-drag-to-paint');
    if (this.tool === 'v' || this.pen.length) return t('draw-tap-each-corner-tap-first');
    if (this.tool === 'f') return t('draw-drag-to-draw-end-where');
    if (this.tool === 'k') return this.joinFrom >= 0 ? t('draw-now-other-shape-tap-it') : t('draw-press-on-one-shape-and-let-go-on-another');
    if (this.tool === 'i') return t('draw-tap-where-icon-goes');
    if (this.tool !== 'select') return t('draw-drag-on-canvas-to-draw');
    if (this.editing >= 0) return t('draw-type-words-enter-is-done');
    if (this.chosen.length > 1) return t('draw-drag-to-move-them-together');
    if (this.selected) return isLine(this.selected.k) ? t('draw-drag-end-onto-shape') : t('draw-drag-to-move-corner-handle');
    return this.shapes.length ? t('draw-tap-shape-to-select-it') : t('draw-pick-a-tool');
  }

  render() {
    const v = this.view;
    return html`${this.readOnly ? nothing : v.grid ? this.renderPixelBar() : this.renderBar()}
      ${hintLine(this.hint(), 'draw-hint')}
      ${v.grid ? this.renderPixels() : this.renderCanvas()}
      <to-context class="draw-context" .label=${t('draw-shape-in-hand')} .items=${this.contextItems()}></to-context>
      ${this.renderAlt()}`;
  }

  private renderBar() {
    // The current tool stays in the bar even if it belongs under More. On a phone it replaces Freehand.
    const now = this.tool === 'i' ? 'draw.icon' : `draw.tool.${this.tool}`;
    const over: Record<string, () => unknown> = phone() && this.tool !== 'select' && this.tool !== 'f' ? { 'draw.tool.f': () => nothing } : {};
    return html`<to-bar class="draw-bar">${cmdBar([[COMMANDS, this]], over, now)}${this.undoTools()}</to-bar>`;
  }

  private renderPixelBar() {
    const ink = (c: Command) =>
      html`<button type="button" class="to-btn to-tool draw-swatch ${cmdClass(c.id)}" aria-label=${labelOf(c)} title=${labelOf(c)} aria-pressed=${String(c.pressed!(this))} @click=${() => run(c, this)}><span class="to-swatch" style="--swatch:${c.swatch!()}" aria-hidden="true"></span></button>`;
    const over = Object.fromEntries(COMMANDS.filter((c) => c.swatch && c.where.includes('bar')).map((c) => [c.id, () => ink(c)]));
    return html`<to-bar class="draw-bar">${cmdBar([[COMMANDS, this]], over)}${this.undoTools()}</to-bar>`;
  }

  /** Draws a shape with the same code as every other output (view.ts). */
  private renderShape(s: Shape, i: number, ghost = false) {
    // Leave out the words being typed, because the overlay shows them.
    const drawn = i >= 0 && i === this.editing ? { ...s, text: '' } : s;
    return svg`<g data-idx=${i} class=${ghost ? '' : 'shape'} opacity=${ghost ? 0.6 : 1}>${unsafeSVG(shapeSvg(drawn, this.shapes, THEME, true))}</g>`;
  }
  /** Outlines the chosen shapes. A single one has handles. */
  private renderSelection() {
    const c = this.chosen;
    const marks = c.map((i) => {
      const s = this.shapes[i];
      if (isLine(s.k)) {
        const ends = linkEnds(s, this.shapes);
        return ends
          ? svg`<line x1=${ends[0]} y1=${ends[1]} x2=${ends[2]} y2=${ends[3]} stroke="var(--to-accent)" stroke-width="6" stroke-linecap="round" opacity="0.35" pointer-events="none" />`
          : nothing;
      }
      const [x, y, w, h] = bounds(s, this.shapes);
      // The outline turns with its shape.
      return svg`<rect x=${x - 3} y=${y - 3} width=${w + 6} height=${h + 6} transform=${turnOf(s) || nothing} fill="none" stroke="var(--to-accent)" stroke-dasharray="4 3" pointer-events="none" />`;
    });
    const s = c.length === 1 ? this.shapes[c[0]] : null;
    if (!s) return marks;
    const hit = coarse() ? 44 / this.scale() : 0;
    const handle = (
      x: number,
      y: number,
      size = hit,
      end?: number,
    ) => svg`${size > 12 ? svg`<rect class="handle handle-hit" data-end=${end ?? nothing} x=${x - size / 2} y=${y - size / 2} width=${size} height=${size} fill="transparent" />` : nothing}
      <rect class="handle" data-end=${end ?? nothing} x=${x - 6} y=${y - 6} width="12" height="12" fill="var(--to-surface)" stroke="var(--to-accent)" stroke-width="2" />`;
    if (isLine(s.k)) {
      // A line's handles reach at most half of its length, so its middle can still be dragged.
      const e = linkEnds(s, this.shapes);
      const reach = e ? Math.min(hit, Math.hypot(e[2] - e[0], e[3] - e[1]) / 2) : 0;
      return e ? svg`${marks}${handle(e[0], e[1], reach, 0)}${handle(e[2], e[3], reach, 1)}` : marks;
    }
    // One handle resizes, at the far corner. The round one above the top rotates.
    const [rx, ry] = [s.x + s.w / 2, s.y - 22];
    return svg`${marks}<g transform=${turnOf(s) || nothing}>${handle(s.x + s.w, s.y + s.h)}
      <g class="rotor" role="presentation"><line x1=${rx} y1=${s.y - 3} x2=${rx} y2=${ry + 6} stroke="var(--to-accent)" stroke-width="1.5" pointer-events="none" />
          ${hit > 12 ? svg`<circle class="rotor-hit" cx=${rx} cy=${ry} r=${hit / 2} fill="transparent" />` : nothing}
          <circle cx=${rx} cy=${ry} r="6" fill="var(--to-surface)" stroke="var(--to-accent)" stroke-width="2" /></g></g>`;
  }
  /** Rings around the shapes a line being drawn or dragged will attach to. */
  private renderTargets() {
    const d = this.drag;
    const s = d?.mode === 'draw' ? d.shape : d?.mode === 'end' ? this.shapes[d.idx] : null;
    if (!s || !isLink(s.k)) return nothing;
    return endsOf(s).map((e) => {
      const at = typeof e === 'number' ? this.shapes[e] : undefined;
      return at ? svg`<rect class="draw-target" x=${at.x - 3} y=${at.y - 3} width=${at.w + 6} height=${at.h + 6} rx="4" transform=${turnOf(at) || nothing} />` : nothing;
    });
  }

  private renderCanvas() {
    const v = this.view;
    const d = this.drag;
    const tile = v.tile;
    return html`<div class="draw-wrap" data-spatial tabindex="0" role="application" aria-label=${t('draw-drawing-canvas-v-selects-r')} @wheel=${(e: WheelEvent) => {
      // Ctrl and the wheel zoom. A trackpad's pinch arrives as the same event.
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      this.zoomBy(-Math.sign(e.deltaY) * 0.25);
    }}>
      <div class="draw-stage" style="--zoom:${this.zoom}">
      <svg class="draw-canvas ${this.tool === 'select' ? '' : 'tool'} ${d ? 'held' : ''} ${this.zoom <= 1 ? 'fit' : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label=${v.alt || describeDrawing(v.shapes) || t('draw-empty-drawing')}
        @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp}
        @dblclick=${() => (this.pen.length ? this.closePen() : this.editing < 0 && this.chosen.length === 1 && this.openWords())}>
        <defs>
          <pattern id="draw-grid" width=${GRID * 2} height=${GRID * 2} patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.8" fill="var(--to-border-strong)" /></pattern>
          ${unsafeSVG(arrowDefs('var(--to-ink)'))}
          ${tile ? unsafeSVG(tilePattern(tile, 'draw-tile', TILE_SIDE)) : nothing}
        </defs>
        ${tile ? svg`<rect width=${W} height=${H} fill="url(#draw-tile)" />` : nothing}
        <rect width=${W} height=${H} fill="url(#draw-grid)" />
        ${
          this.pen.length
            ? svg`<polyline points=${this.pen.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--to-accent)" stroke-width="2" stroke-dasharray="6 4"/>
              ${this.pen.map(([px, py], i) => svg`<circle cx=${px} cy=${py} r=${i === 0 ? 7 : 4} fill=${i === 0 ? 'var(--to-accent)' : 'var(--to-surface)'} stroke="var(--to-accent)" stroke-width="2"/>`)}`
            : nothing
        }
        ${this.shapes.map((sh, i) => this.renderShape(sh, i))}
        ${d?.mode === 'draw' ? this.renderShape(d.shape, -1, true) : nothing}
        ${d?.mode === 'free' ? svg`<polyline points=${d.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--to-accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>` : nothing}
        ${this.renderSelection()} ${this.renderTargets()}
        ${
          d?.mode === 'marquee' && Math.hypot(d.to[0] - d.from[0], d.to[1] - d.from[1]) >= 4
            ? svg`<rect class="draw-marquee" x=${Math.min(d.from[0], d.to[0])} y=${Math.min(d.from[1], d.to[1])} width=${Math.abs(d.to[0] - d.from[0])} height=${Math.abs(d.to[1] - d.from[1])} fill="var(--to-accent)" fill-opacity="0.08" stroke="var(--to-accent)" stroke-dasharray="5 4" pointer-events="none" />`
            : nothing
        }
      </svg>
      <to-text class="draw-words" hidden shape="line" marks-only label=${t('draw-words-of-shape')} .blocks=${this.wordsBlocks}
        @text-ops=${this.onWordsOps} @text-enter=${this.onWordsEnter} @text-selectall=${(e: Event) => e.stopPropagation()} @text-exit=${(e: Event) => e.stopPropagation()} @keydown=${this.onWordsKey} @focusout=${this.onWordsBlur}></to-text>
      </div>
    </div>`;
  }

  private renderPixels() {
    const p = this.view.pixels;
    const n = p.n;
    const [cx, cy] = this.cursor;
    const cells: unknown[] = [];
    p.rows.forEach((row, y) => {
      for (let x = 0; x < n; x++) if (TILE_INKS[row[x]]) cells.push(svg`<rect x=${x} y=${y} width="1.02" height="1.02" fill=${TILE_INKS[row[x]]} />`);
    });
    return html`<div class="draw-wrap draw-pixel-wrap" tabindex="0" role="application" aria-label=${t('draw-pixel-grid-n-by-n', { n })} aria-describedby="draw-cursor">
      <svg class="draw-pixels ${this.pmode}" viewBox="0 0 ${n} ${n}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label=${this.view.alt || t('draw-pixel-art-n-by-n', { n })}
        @pointerdown=${this.onPixelPointer} @pointermove=${this.onPixelPointer} @pointerup=${this.onPixelPointer} @pointercancel=${this.onPixelPointer}>
        <defs><pattern id="draw-cells" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0V1H0" fill="none" stroke="var(--to-border)" stroke-width=${0.6 / (640 / n)} /></pattern></defs>
        <rect width=${n} height=${n} fill="var(--to-surface)" />
        ${cells}
        <rect width=${n} height=${n} fill="url(#draw-cells)" />
        <rect class="draw-cursor" x=${cx} y=${cy} width="1" height="1" fill="none" stroke="var(--to-accent)" stroke-width=${2 / (640 / n)} />
      </svg>
      <span id="draw-cursor" class="sr-only">${t('draw-row-y-column-x-ink', { y: cy + 1, x: cx + 1, ink: ((ink) => (ink ? t(ink.name) : t('draw-clear')))(PIXEL_INKS.find((i) => i.k === p.rows[cy]?.[cx])) })}</span>
      <div class="draw-tile-preview" style="background-image:${tileCss(p, 64)}" role="img" aria-label=${t('draw-as-repeating-background')}></div>
    </div>`;
  }

  /* ---------- alt text ---------- */

  openAlt() {
    this.altDraft = this.view.alt;
    void this.updateComplete.then(() => this.querySelector<ToDialog>('.draw-alt-dialog')?.show());
  }
  private saveAlt() {
    if (this.altDraft === null) return;
    this.edit(setAlt(this.doc, this.altDraft));
    this.querySelector<ToDialog>('.draw-alt-dialog')?.close();
  }
  /** The alt text dialog. */
  private renderAlt() {
    const draft = this.altDraft ?? '';
    const suggestion = describeDrawing(this.view.shapes);
    return html`<to-dialog class="draw-alt-dialog" heading=${t('draw-alt-text')} @to-close=${() => (this.altDraft = null)} .body=${html`
      <label class="draw-alt-field"><span>${t('draw-what-does-this-drawing-show')}</span>
        <textarea rows="3" .value=${draft} placeholder=${suggestion || t('draw-diagram-of')} @input=${(e: Event) => (this.altDraft = (e.target as HTMLTextAreaElement).value)} @keydown=${(
          e: KeyboardEvent,
        ) => {
          // Enter is Done. Shift+Enter is left to the field.
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
          e.preventDefault();
          this.saveAlt();
        }}></textarea>
      </label>
      <p class="to-hint">${t('draw-read-aloud-to-people-who')}</p>
      <div class="to-row">
        ${suggestion ? html`<button type="button" class="to-btn" @click=${() => (this.altDraft = suggestion)}>${t('draw-describe-from-shapes')}</button>` : nothing}
        <button type="button" class="to-btn primary draw-alt-done" @click=${() => this.saveAlt()}>${icon(UI.check, 16)}<span>${t('common-done')}</span></button>
      </div>`}></to-dialog>`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToDrawEditor);
