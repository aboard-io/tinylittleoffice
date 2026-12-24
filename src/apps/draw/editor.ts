/**
 * <to-draw-editor>: a little diagram tool, and pixel art as a grid mode. Shapes are drawn on a 640 by 400
 * canvas by tools in the bar (a key each), moved and resized by hand, their words typed on the shape itself (a
 * double tap, or Enter) in a one-line <to-text> whose bubble has the marks (the label keeps them as inline Markdown);
 * a shape in hand has the contextual bar under it (inks, style, text size, a text's alignment, rotate, edit, duplicate, front/back, copy,
 * cut, paste, delete), a round handle above it that rotates it ([ and ] rotate it by 15°), and a drag on empty canvas
 * chooses every shape inside its box. The clipboard carries shapes as a drawing of their own (TLO and our HTML).
 * Every change is operations on the document's table (model.ts).
 * In pixel mode (the Shapes/Pixels menu) the canvas is a grid of squares, painted with a pencil or a fill in
 * one of eight inks, and Background makes the grid the drawing's repeating tile.
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { Accessibility, Grid2x2, Layers, Shapes } from 'lucide';
import { cmdBtn, cmdMenu, cmdTool, hintLine } from '../../kit/ui/bar.ts';
import { contextOf, drawnIn, labelOf, run, runKey } from '../../kit/core/commands.ts';
import COMMANDS, { ALIGN_KEYS, CANVAS_KEYS, PIXEL_INKS, PIXEL_KEYS, TOOLS, TURN_STEP, TYPING, type Tool } from './commands.ts';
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

/** The page's own colours, so a drawing looks right in the dark too. */
export const THEME: Theme = { ink: 'var(--to-ink)', paper: 'var(--to-surface)', shade: 'var(--to-surface-2)' };

type Drag =
  | { mode: 'draw'; from: Place; shape: Shape }
  | { mode: 'move'; idx: number; from: Place; orig: Shape; twice: boolean }
  | { mode: 'resize'; idx: number; orig: Shape }
  | { mode: 'end'; idx: number; end: 0 | 1; orig: Shape }
  | { mode: 'turn'; idx: number; orig: Shape }
  | { mode: 'marquee'; from: [number, number]; to: [number, number]; base: number[] }
  | { mode: 'free'; pts: [number, number][] };

/** A key that types on the shape in hand: a character (not a space; [ and ] rotate it), a dead key, or an input method's. */
const TYPED = /^([^\s[\]]|Dead|Process)$/u;

/** How long a Mod+C, X or V waits for the browser's own clipboard event before doing it by hand (Safari's comes late, or never). */
const CLIP_WAIT = 120;

/** A label's lines of runs as the one block the words editor holds: a line break between lines. */
function wordsBlock(words: string): Block {
  const lines = labelLines(words);
  return { k: 'p', runs: lines.flatMap((runs, i) => (i ? [{ t: '\n' }, ...runs] : runs)).filter((r) => r.t || r.ic) };
}
/** The words editor's block back as a label's words: its line breaks are the label's " | ". */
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

/** What an edit remembers of the selection: the shapes chosen before it, and after (undo and redo choose them again). */
interface Mark {
  before: number[];
  after: number[];
}
/** The size of the hit area round a handle, in CSS pixels: 44 under a finger. */
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** The last shapes copied here, so a paste in this page finds them when the system clipboard is refused. */
let copied: { text: string; html: string } | null = null;

/** A shape of the default size, for a tap or an Insert. */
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
  /** The chosen shapes, in the order they were chosen (Shift+tap adds one; Mod+A takes them all). */
  declare picked: number[];
  /** The Join tool from the keys: the shape the join starts from, chosen with the arrows and Enter; -1 for none yet. */
  declare joinFrom: number;
  /** The pen's corners so far, in px; the shape is made when the pen is closed (Enter, a double tap, or the first corner again). */
  declare pen: [number, number][];
  declare drag: Drag | null;
  /** The shapes as shown while one is being moved or resized; the document is written when the pointer lifts. */
  declare live: Shape[] | null;
  /** How large the canvas is shown: 1 fits the page's width. */
  declare zoom: number;
  /** Pixel mode: the ink in hand ('.' is the eraser) and what a tap does. */
  declare ink: string;
  declare pmode: 'pen' | 'fill';
  /** Pixel mode: the square the keyboard is on. */
  declare cursor: [number, number];
  /** The alt text being written, while its dialog is open; null when it is closed. */
  declare altDraft: string | null;
  /** The shape whose words are being typed on it, -1 for none. */
  declare editing: number;
  /** The shape as it was when its words were opened (Escape puts it back), and the icon kept out of the overlay. */
  private wordsFrom: Shape | null = null;
  private wordsIcon = '';
  /** Counts the times words are opened, so each time's typing is its own undo step. */
  private wordsTimes = 0;
  /**
   * The last Mod+C, X or V on the canvas: done by the browser's own clipboard event when it comes, or by hand when
   * it does not; whichever is first marks it done, so the other never does it again (a paste is one paste).
   */
  press: { clip: 'copy' | 'cut' | 'paste'; done: boolean; at: number } | null = null;
  /** The words being typed on a shape, as the one block <to-text> holds. */
  private wordsBlocks: Block[] = [];
  /** The icon the next tap will place, when the icon tool is armed. */
  stamp = '';
  private svgEl: SVGSVGElement | null = null;
  /** The last tap on a shape by a finger or a pen, so a second one soon after on the same shape edits its words. */
  private lastTap = { idx: -1, at: 0 };
  /** Two fingers are on the canvas: the pinch is kit/ui/pinch.ts's, and the pointers are not the tools'. */
  private pinching = false;
  private unpinch: (() => void) | null = null;
  /** Counts the pixel strokes, so each stroke is one undo step. */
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
  /** After an undo or a redo: the shapes the change was made to are chosen again, and the canvas has the focus. */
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
    // On the document: with nothing selected a browser may send the event to the body rather than the canvas.
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
    // Two fingers zoom the canvas about them and pan it, read as every spatial canvas reads them.
    this.unpinch = pinchZoom(this, {
      frame: () => this.querySelector<HTMLElement>('.draw-wrap[data-spatial]'),
      picture: () => this.querySelector('svg.draw-canvas'),
      zoom: () => this.zoom,
      start: () => {
        // A second finger: whatever the first one began is let go.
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
    // A new document from outside, or pixel mode: the words in hand are let go.
    if (this.editing >= 0 && (this.view.grid || !this.view.shapes[this.editing])) this.closeWords(false, false);
  }
  /** The mode last drawn (0 for shapes, else the grid's side). */
  private drawnGrid?: number;
  /** The focus is here, or left here for nowhere (the body). */
  private hadFocus = false;
  private onFocusIn = () => (this.hadFocus = true);
  private onFocusOut = (e: FocusEvent) => (this.hadFocus = !e.relatedTarget || this.contains(e.relatedTarget as Node));
  protected updated(changed: Map<string, unknown>) {
    super.updated(changed);
    // The other mode draws another bar and surface, so the focused button (the mode's menu, Background, Undo) went with
    // the old bar: the focus goes to the new surface rather than to the body, where on a phone the bar would go with it.
    const grid = this.view.grid;
    const at = document.activeElement;
    if (this.hadFocus && this.drawnGrid !== grid && (!at || at === document.body || !at.isConnected)) this.focusCanvas();
    this.drawnGrid = grid;
    if (this.editing >= 0) this.placeWords();
    const bar = this.querySelector<ToContext>('.draw-context');
    if (!bar) return;
    const s = this.shapes[this.editing >= 0 ? this.editing : this.sel];
    // (A tool in hand draws on the canvas, so the bar is off it.)
    if (!s || this.view.grid || this.drag || this.tool !== 'select') return void (bar.isOpen && bar.hide());
    const words = this.wordsEl;
    bar.show(this.editing >= 0 && words ? words : () => this.shapeRect());
  }

  /** The shapes as drawn right now: the document's, or the ones in motion under the pointer. */
  get shapes(): Shape[] {
    return this.live ?? this.view.shapes;
  }
  /** The chosen shapes that are there. */
  get chosen(): number[] {
    return this.picked.filter((i) => i >= 0 && i < this.shapes.length);
  }
  /** The one shape in hand: the last chosen; -1 for none. Set, it is the only one chosen. */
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

  /** An edit, with the shapes chosen before it and after it (the ones chosen now, unless said), so undo and redo choose them again. */
  private change(ops: Op[], after: number[] = this.chosen, key?: string) {
    if (!ops.length) return;
    const mark: Mark = { before: this.chosen, after };
    this.edit(ops, key, mark);
    this.picked = after;
  }
  /** Every chosen shape changed the same way (a colour, a style, a size). */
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
  /** The texts in hand (or those given) set left, centred or right, as one step; false when none is a text. */
  alignSel(al: Align | '', which = this.chosen): boolean {
    if (!which.some((i) => this.shapes[i]?.k === 't')) return false;
    this.change(alignOp(this.doc, which, al), this.chosen);
    return true;
  }
  /** A new shape, chosen, and the select tool back in hand. */
  private add(s: Shape) {
    this.change(addShape(this.doc, s), [this.view.shapes.length]);
    this.tool = 'select';
  }
  /** A shape of the default size in the middle of the canvas (a little along for each one already there), from Insert. */
  insert(k: Kind, text = '') {
    const n = this.view.shapes.length;
    const s = sized({ k, x: 0, y: 0, w: 0, h: 0, f: 0, text });
    // Words pasted on their own make the box as wide as they are.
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
  /** The chosen shapes to the front or the back, or a place forward or back (Alt+Up/Down), together. */
  reorder(how: boolean | 1 | -1) {
    if (!this.chosen.length) return;
    const { ops, at } = restackShapes(this.doc, this.chosen, how === true ? 'front' : how === false ? 'back' : how);
    this.change(ops, at);
  }
  /** A join from one shape to another (neither a join, not the same). */
  join(from: number, to: number) {
    const [a, b] = [this.view.shapes[from], this.view.shapes[to]];
    if (!a || !b || from === to || isLink(a.k) || isLink(b.k)) return;
    this.add({ k: 'k', x: from, y: to, w: 0, h: 0, f: 0, text: '' });
  }
  /** The two chosen shapes, when exactly two shapes (no joins) are chosen. */
  get pair(): [number, number] | null {
    const c = this.chosen;
    return c.length === 2 && c.every((i) => !isLink(this.shapes[i].k)) ? [c[0], c[1]] : null;
  }
  /** The chosen shapes moved by the keys (by dx, dy) or resized (by dw, dh), never off the canvas; of a join, its free end. A run of presses is one undo step. */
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
  /** The chosen shapes turned by `deg` about their own centres (lines and joins stay as they are); a run of presses is one undo step. */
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
  /** Whether any chosen shape can be turned. */
  get turnable(): boolean {
    return this.chosen.some((i) => canTurn(this.shapes[i].k));
  }
  /** The pen's corners become a shape: its box is theirs, its points hundredths of it. */
  closePen() {
    const pts = this.pen;
    this.pen = [];
    if (pts.length >= 3) this.stroke(pts, true);
  }
  private stroke(pts: [number, number][], closed = false) {
    const s = strokeShape(pts, closed);
    if (s) this.add(s);
  }
  /** Zoom in steps of a quarter, between half size and four times. */
  zoomBy(d: number) {
    this.zoomTo(this.zoom + d);
  }
  private zoomTo(z: number) {
    this.zoom = clamp(Math.round(z * 4) / 4, 0.5, 4);
  }
  /** The Icon button: on a selected shape the icon goes before its label (or is the icon, for an icon shape); with none selected, the next tap places it on its own. */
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

  /** The pointer on the canvas, held to its edges: nothing is drawn or dragged out of reach. */
  private point(e: PointerEvent): Place {
    const b = this.svgEl!.getBoundingClientRect();
    return [clamp(((e.clientX - b.left) * W) / b.width, 0, W), clamp(((e.clientY - b.top) * H) / b.height, 0, H)];
  }
  /** Where a person starts: the canvas, with the select tool and nothing chosen. */
  async focusFirst() {
    await this.updateComplete;
    this.focusCanvas();
  }
  private focusCanvas() {
    // (Without scrolling: the page must not jump under a drag that has just begun.)
    this.querySelector<HTMLElement>('.draw-wrap')?.focus({ preventScroll: true });
  }

  private onDown(e: PointerEvent) {
    if (e.button !== 0 || this.readOnly) return;
    // No mouse events after a touch: their mousedown would take the focus from words just opened by this tap.
    e.preventDefault();
    if (this.pinching) return;
    // A tap away from words being typed is the end of them; if that took out an empty text, it is all the tap does.
    if (this.editing >= 0 && this.closeWords(false)) return;
    this.svgEl = e.currentTarget as SVGSVGElement;
    const [x, y] = this.point(e);
    const target = e.target as Element;
    const idxAttr = target.closest('[data-idx]')?.getAttribute('data-idx');
    try {
      this.svgEl.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer counts as down (a synthetic one, a finger already lifted): the drag goes on without the capture.
    }
    this.focusCanvas();
    if (this.tool === 'f') {
      this.drag = { mode: 'free', pts: [[x, y]] };
      return;
    }
    if (this.tool === 'v') {
      // The pen: a corner a tap; tapping the first corner again closes it.
      const first = this.pen[0];
      if (first && this.pen.length > 2 && Math.hypot(first[0] - x, first[1] - y) < 10) return this.closePen();
      this.pen = [...this.pen, [snap(x), snap(y)]];
      return;
    }
    if (this.tool === 'k') {
      // Joining: press on one shape, let go on another.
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
        // Shift+tap: the shape added to the chosen ones, or taken away from them.
        this.picked = this.chosen.includes(idx) ? this.chosen.filter((i) => i !== idx) : [...this.chosen, idx];
      } else if (idx >= 0) {
        // A second tap by a finger on the shape in hand edits its words (a touch screen may send no dblclick).
        const twice = (e.pointerType === 'touch' || e.pointerType === 'pen') && this.lastTap.idx === idx && e.timeStamp - this.lastTap.at < 400 && this.sel === idx;
        this.lastTap = { idx, at: e.timeStamp };
        // A shape among the chosen keeps them all in hand, so a drag moves them together.
        if (!this.chosen.includes(idx)) this.sel = idx;
        const s = this.shapes[idx];
        this.drag = { mode: 'move', idx, from: [x, y], orig: s, twice };
      } else {
        // On nothing: a tap lets the shapes go; a drag draws a box, and the shapes inside it are chosen (Shift adds them).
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
        // Shift holds a line to an axis. An end on a shape attaches to it, unless Ctrl or ⌘ is down.
        const to: Place = !e.shiftKey ? [x, y] : Math.abs(w) > Math.abs(h) ? [x, d.from[1]] : [d.from[0], y];
        this.drag = { ...d, shape: withEnds(s, attach(e.ctrlKey || e.metaKey ? [] : this.view.shapes, d.from, to)) };
      } else {
        // Shift makes a box a square, an ellipse a circle.
        if (e.shiftKey) {
          const m = Math.max(Math.abs(w), Math.abs(h));
          [w, h] = [(w < 0 ? -1 : 1) * m, (h < 0 ? -1 : 1) * m];
        }
        this.drag = { ...d, shape: { ...s, x: Math.min(sx, sx + w), y: Math.min(sy, sy + h), w: Math.abs(w), h: Math.abs(h) } };
      }
    } else if (d.mode === 'move') {
      // The shapes in hand go together, by whole grid steps. (A join goes where its shapes go; its free end is moved.)
      const [dx, dy] = [snap(x - d.from[0]), snap(y - d.from[1])];
      const moving = new Set(this.chosen.includes(d.idx) ? this.chosen : [d.idx]);
      this.live = dx || dy ? this.view.shapes.map((s, i) => (moving.has(i) ? shifted(s, dx, dy) : s)) : null;
    } else if (d.mode === 'marquee') {
      this.drag = { ...d, to: [x, y] };
      if (Math.hypot(x - d.from[0], y - d.from[1]) >= 4) this.picked = [...new Set([...d.base, ...shapesWithin(this.view.shapes, d.from[0], d.from[1], x, y)])];
    } else if (d.mode === 'turn') {
      // The angle from the shape's centre to the pointer, 0 straight up; Shift holds it to 15° steps.
      const s = d.orig;
      const [cx, cy] = [s.x + s.w / 2, s.y + s.h / 2];
      let deg = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / TURN_STEP) * TURN_STEP;
      const rot = normRot(deg) || undefined;
      this.live = this.view.shapes.map((sh, i) => (i === d.idx ? { ...sh, rot } : sh));
    } else if (d.mode === 'resize') {
      const s = d.orig;
      // A turned shape is resized in its own frame: the pointer turned back about its centre first.
      const [px, py] = s.rot ? turnPoint(x, y, s.x + s.w / 2, s.y + s.h / 2, -s.rot) : [x, y];
      const [w, h] = [Math.max(GRID, snap(px) - s.x), Math.max(GRID, snap(py) - s.y)];
      this.live = this.view.shapes.map((sh, i) => (i === d.idx ? { ...sh, w, h } : sh));
    } else if (d.mode === 'end') {
      // One end of a line: onto a shape it attaches, elsewhere it is let go there.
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
      // Join wants a shape at either end; let go elsewhere, it makes nothing.
      if (this.tool === 'k' && endsOf(s).some(Array.isArray)) return;
      // A tap without a drag drops a default-sized shape.
      if (!isLink(s.k) && Math.abs(s.w) < GRID && Math.abs(s.h) < GRID) s = sized(s);
      if (!isLine(s.k)) s = { ...s, x: Math.min(s.x, W - s.w), y: Math.min(s.y, H - s.h) };
      this.add(s);
      // (Here, in the pointer's own handler, so a phone lets the focus go to the words and brings up its keyboard.)
      if (s.k === 't') this.openWords();
      return;
    }
    // A move or a resize: what was shown is written, as one step.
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
    // (Here, in the pointer's own handler, so a phone lets the focus go to the words and brings up its keyboard.)
    else if (d.twice) this.openWords(d.idx);
  }

  /* ---------- keys ---------- */

  /** The canvas's keys (commands.ts), for the canvas alone: never from a bar button, a field, a popover, a dialog or the words. */
  private onKey = (e: KeyboardEvent) => {
    const at = e.composedPath()[0] as HTMLElement;
    if (e.defaultPrevented || !at.classList?.contains('draw-wrap')) return;
    if (this.view.grid) return void runKey(e, PIXEL_KEYS, this);
    const mod = e.metaKey || e.ctrlKey;
    // A letter typed with one shape in hand is its words'. They take the key itself, as the focus is in them before it types.
    if (!mod && !e.altKey && TYPED.test(e.key) && this.tool === 'select' && this.chosen.length === 1 && this.selected?.k !== 'i' && !this.readOnly) return this.openWords(this.sel, true);
    const lower = e.key.toLowerCase();
    const clip = mod && !e.altKey && !e.shiftKey ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[lower as 'c' | 'x' | 'v'] : undefined;
    if (clip && !this.pen.length && (this.chosen.length || clip === 'paste')) {
      // Not prevented: the browser's own copy, cut or paste event follows and does it. If none comes, by hand; never both.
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
  /** Escape, one step out per press: a join begun, then the chosen shapes, then the tool back to Select; false with nothing to step out of. */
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
  /** A tool's letter (or its button): K with two shapes chosen joins them; otherwise the tool is in hand. */
  pickTool(id: Tool, e?: Event) {
    const pair = this.pair;
    if (id === 'k' && pair && e instanceof KeyboardEvent) return this.join(pair[0], pair[1]);
    this.tool = id;
    if (e instanceof KeyboardEvent) this.joinFrom = -1;
  }
  /** Mod+A: every shape chosen, the tool back to Select. */
  chooseAll() {
    this.tool = 'select';
    this.picked = this.shapes.map((_, i) => i);
  }
  /** The arrows nudge the shapes in hand by a grid step, Shift+Arrows by five; Mod+Arrows resize by one. False where they cannot move. */
  nudgeKey(e: KeyboardEvent): boolean {
    const arrow: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = arrow[e.key];
    const mod = e.metaKey || e.ctrlKey;
    const by = GRID * (e.shiftKey && !mod ? 5 : 1);
    return !!step && this.nudge(step[0] * by, step[1] * by, mod);
  }
  /** Shapes or a pixel grid of n squares. */
  setMode(n: number) {
    this.edit(setGrid(this.doc, n));
  }
  removeTile() {
    this.edit(setTile(this.doc, ''));
  }
  /** The pencil or the fill, an ink in hand (the eraser gives way to black). */
  paintWith(mode: 'pen' | 'fill') {
    this.pmode = mode;
    if (this.ink === '.') this.ink = 'a';
  }
  /** The Join tool from the keys: the arrows go from shape to shape, Enter takes the first end and then the other, which makes the join. */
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
  /** The canvas's scale: CSS pixels to a canvas unit. */
  private scale(): number {
    const svg = this.querySelector<SVGSVGElement>('svg.draw-canvas');
    return svg ? svg.getBoundingClientRect().width / W : 1;
  }
  /** The chosen shapes' box on the screen (as they show, turned), the handle with it: where the contextual bar goes under. */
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
   * The shape's words in the editor over it, focused and all selected (or, `add`, the caret after them), synchronously: called from the tap's,
   * the key's or the button's own handler, so iOS lets the focus in and raises the keyboard. An icon shape
   * opens the icon picker instead.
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
    // The focus now, in this handler (a phone's keyboard comes up only so); the selection once the words are drawn.
    el.tx?.focus({ preventScroll: true });
    const end = runLength(this.wordsBlocks[0].k === 'p' ? this.wordsBlocks[0].runs : []);
    el.sel = { anchor: { block: 0, offset: add ? end : 0 }, focus: { block: 0, offset: end } };
  }
  /**
   * The editor put exactly over the shape's words: the same font at the size the canvas shows it, centred in
   * the shape (from the left, for a text), turned with it. Below 16px it is set at 16 and scaled down, so iOS does not zoom.
   */
  private placeWords() {
    const el = this.wordsEl;
    const s = this.shapes[this.editing];
    const svg = this.querySelector<SVGSVGElement>('svg.draw-canvas');
    const stage = svg?.parentElement;
    if (!el || !s || !svg || !stage) return;
    const r = svg.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    // Measured on the screen, set in the stage's own lengths, which are the screen's.
    const w = wordsOver(s, this.shapes, r.width / W, r.left - sr.left, r.top - sr.top, THEME);
    Object.assign(el.style, w.style);
    el.classList.toggle('left', w.left);
    el.classList.toggle('wrap', w.wrap);
  }
  /** The editor's words as the label writes them: lines joined by " | ", the marks as inline Markdown, the icon put back in front. */
  private wordsText(): string {
    const words = blockWords(this.wordsBlocks[0]);
    const ic = this.wordsIcon;
    return ic ? (words ? `:${ic} ${words}` : `:${ic}`) : words;
  }
  /** The words editor's ops: applied to its block, handed back, and the shape's label (and a text's box, grown to hold its words) written, so the picture follows. */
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
    // One line of words: anything that came as more blocks is folded into the first, a line break between.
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
  /** Enter is done; Shift+Enter a line break, which the label keeps as " | ". */
  private onWordsEnter = (e: CustomEvent<{ shift: boolean }>) => {
    e.stopPropagation();
    const el = this.wordsEl;
    if (!e.detail.shift || !el) return void this.closeWords();
    const runs = this.wordsBlocks[0]?.k === 'p' ? this.wordsBlocks[0].runs : [];
    const r = insertRuns(this.wordsBlocks, el.sel ?? caret(0, runLength(runs)), [{ t: '\n' }]);
    this.applyWords(r.ops);
    el.sel = r.sel;
  };
  /** Escape, once <to-text> has closed its boxes and let a range go: the words as they were when editing began, in the same undo step as the typing. */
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
  /** The focus gone from the words (not into their own bubble or link box): done with them. */
  private onWordsBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (this.editing < 0 || (to && this.wordsEl?.contains(to))) return;
    this.closeWords(false);
  };
  /** Done with the words: the editor hidden, a text left with no words taken out (true then), the focus back on the canvas. */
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
      // The caret goes with them: Safari keeps it in the hidden words, where the picture's next Backspace would delete
      // what draws them, and nothing typed after shows (Paul, 2026-10-18).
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

  /** What copy puts on the clipboard for the shape in hand: the drawing of it in TLO, and our HTML of that table. Null when nothing can be copied. */
  private clip(): { text: string; html: string } | null {
    if (!this.chosen.length) return null;
    const shapes = pickShapes(this.view.shapes, this.chosen);
    if (!shapes.length) return null;
    return (copied = { text: shapesToTlo(shapes), html: docToHtml([shapesTable(shapes)]) });
  }
  /** Pasted text into the drawing: shapes (a drawing's table) beside where they were, or a line of words as a text in the middle. */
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
  /** Copy, cut and paste from the keys, while the canvas has the focus (the overlay's words are the browser's own). */
  private onClipboard = (e: ClipboardEvent) => {
    const wrap = this.querySelector<HTMLElement>('.draw-wrap');
    if (!wrap || this.view.grid || this.editing >= 0 || document.activeElement !== wrap) return;
    // The key's paste already done by hand (the browser's event came late): not again.
    const press = this.press;
    if (press && press.clip === e.type && performance.now() - press.at < 2000) {
      if (press.done && e.type === 'paste') return void e.preventDefault();
      press.done = true;
    }
    const dt = e.clipboardData;
    if (e.type === 'paste') {
      // The text first (ours is the drawing in TLO); HTML alone is read as blocks, so a table pasted from elsewhere comes in too.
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
  /** The bar's Copy and Cut: the system clipboard as the page may write it, and this page's own memory of it. */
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
  /** The bar's Paste: the system clipboard's words if the page may read them, else what was last copied here. */
  async pasteIn() {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Refused: this page's own copy.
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
      // Each stroke is its own undo step, however long it takes and however soon the next one comes.
      this.strokes++;
      this.painting = true;
      this.paint(at[0], at[1], this.pmode === 'fill');
    } else if (e.type === 'pointermove' && e.buttons && at && this.pmode === 'pen') this.paint(at[0], at[1]);
    else if (e.type === 'pointerup' || e.type === 'pointercancel') this.painting = false;
  }
  /** The pixel grid's cursor moved by an arrow. */
  moveCursor(key: string): boolean {
    const n = this.view.pixels.n;
    const [x, y] = this.cursor;
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!step[key]) return false;
    this.cursor = [clamp(x + step[key][0], 0, n - 1), clamp(y + step[key][1], 0, n - 1)];
    return true;
  }
  /** Enter or Space: the square under the cursor painted (filled, with the fill in hand). */
  paintHere() {
    const [x, y] = this.cursor;
    this.paint(x, y, this.pmode === 'fill');
  }
  clearPixels() {
    this.edit(setPixels(this.doc, { n: this.view.pixels.n, rows: this.view.pixels.rows.map((r) => '.'.repeat(r.length)) }));
  }
  /** The grid becomes the drawing's background: written into the head as a tile, and the shapes are shown over it. */
  useAsBackground() {
    const p = this.view.pixels;
    if (!tileFilled(p)) return;
    this.edit([...setTile(this.doc, tileRef(p)), ...setGrid(this.doc, 0)]);
    toast(t('draw-grid-is-now-background-download'));
  }

  /* ---------- menus ---------- */

  /** The bar under the shape in hand (commands.ts), or under its words while they are typed. */
  private contextItems(): ContextEntry[] {
    const s = this.shapes[this.editing >= 0 ? this.editing : this.sel];
    if (!s || this.view.grid) return [];
    return contextOf(this.editing >= 0 ? TYPING : COMMANDS, this) as ContextEntry[];
  }

  /* ---------- drawing ---------- */

  /** One line under the bar saying what the hand in play does; always there, so nothing jumps. */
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
    return t('draw-tap-shape-to-select-it');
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
    const v = this.view;
    const own = (id: string) => COMMANDS.find((c) => c.id === `draw.${id}`)!;
    const alt = own('alt');
    const arrange = ['front', 'back', 'duplicate', 'delete'].map(own);
    return html`<to-bar class="draw-bar">
      <to-insert .items=${drawnIn(COMMANDS, 'menu:insert', this)}></to-insert>
      ${cmdMenu(own('mode'), this, COMMANDS, 'draw-mode', { words: true, caret: true, icon: v.grid ? Grid2x2 : Shapes })}
      ${TOOLS.map((x) => cmdTool(own(`tool.${x.id}`), this, { keep: false }))}
      ${cmdTool(own('icon'), this)}
      <to-menu class="draw-arrange" icon-only .label=${labelOf(own('arrange'), this)} .icon=${Layers} .items=${drawnIn(arrange, 'menu:arrange', this).map((it) => ({ ...it, disabled: it.disabled || !this.selected }))}></to-menu>
      <button type="button" class="to-btn draw-alt ${v.alt ? 'has' : ''}" aria-label=${labelOf(alt, this)} title=${labelOf(alt, this)} @click=${() => run(alt, this)}>${v.alt ? icon(UI.check, 16) : icon(Accessibility, 18)}<span>${t('draw-alt')}</span></button>
      ${cmdTool(own('zoomout'), this, { keep: false })} ${cmdTool(own('zoomin'), this, { keep: false })}
      ${this.undoTools()}
    </to-bar>`;
  }

  private renderPixelBar() {
    const own = (id: string) => COMMANDS.find((c) => c.id === `draw.${id}`)!;
    return html`<to-bar class="draw-bar">
      ${cmdMenu(own('mode'), this, COMMANDS, 'draw-mode', { words: true, caret: true, icon: Grid2x2 })}
      ${PIXEL_INKS.map((ink) => {
        const c = own(`pixel.${ink.k}`);
        return html`<button type="button" class="to-btn to-tool draw-swatch cmd-draw-pixel-${ink.k}" aria-label=${labelOf(c)} title=${labelOf(c)} aria-pressed=${String(this.ink === ink.k)} @click=${() => run(c, this)}><span class="to-swatch" style="--swatch:${TILE_INKS[ink.k]}" aria-hidden="true"></span></button>`;
      })}
      ${['eraser', 'pencil', 'bucket', 'clear'].map((id) => cmdTool(own(id), this, { keep: false }))}
      ${cmdBtn(own('background'), this, { keep: false })}
      ${this.undoTools()}
    </to-bar>`;
  }

  /** Drawn by the same code that makes the picture everywhere else (view.ts). */
  private renderShape(s: Shape, i: number, ghost = false) {
    // The shape whose words are being typed is drawn without them: the overlay holds them, nothing doubles.
    const drawn = i >= 0 && i === this.editing ? { ...s, text: '' } : s;
    return svg`<g data-idx=${i} class=${ghost ? '' : 'shape'} opacity=${ghost ? 0.6 : 1}>${unsafeSVG(shapeSvg(drawn, this.shapes, THEME, true))}</g>`;
  }
  /** Each chosen shape outlined; one alone has its handle (with a 44px hit area round it under a finger). */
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
      // A turned shape's outline turns with it.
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
      // A line has a handle at each end, their reach no more than half of it, so its middle still moves it.
      const e = linkEnds(s, this.shapes);
      const reach = e ? Math.min(hit, Math.hypot(e[2] - e[0], e[3] - e[1]) / 2) : 0;
      return e ? svg`${marks}${handle(e[0], e[1], reach, 0)}${handle(e[2], e[3], reach, 1)}` : marks;
    }
    // The handle is at the shape's far corner; the round one above its top's middle turns it.
    const [rx, ry] = [s.x + s.w / 2, s.y - 22];
    return svg`${marks}<g transform=${turnOf(s) || nothing}>${handle(s.x + s.w, s.y + s.h)}
      <g class="rotor" role="presentation"><line x1=${rx} y1=${s.y - 3} x2=${rx} y2=${ry + 6} stroke="var(--to-accent)" stroke-width="1.5" pointer-events="none" />
          ${hit > 12 ? svg`<circle class="rotor-hit" cx=${rx} cy=${ry} r=${hit / 2} fill="transparent" />` : nothing}
          <circle cx=${rx} cy=${ry} r="6" fill="var(--to-surface)" stroke="var(--to-accent)" stroke-width="2" /></g></g>`;
  }
  /** The shapes the line being drawn (or the end being dragged) is attached to, ringed while the pointer is down. */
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
      // Ctrl (or a pinch on a trackpad) and the wheel zoom; the wheel alone scrolls as usual.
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
  /** The alt text dialog: what the drawing shows, written once, read wherever the drawing goes. */
  private renderAlt() {
    const draft = this.altDraft ?? '';
    const suggestion = describeDrawing(this.view.shapes);
    return html`<to-dialog class="draw-alt-dialog" heading=${t('draw-alt-text')} @to-close=${() => (this.altDraft = null)} .body=${html`
      <label class="draw-alt-field"><span>${t('draw-what-does-this-drawing-show')}</span>
        <textarea rows="3" .value=${draft} placeholder=${suggestion || t('draw-diagram-of')} @input=${(e: Event) => (this.altDraft = (e.target as HTMLTextAreaElement).value)} @keydown=${(
          e: KeyboardEvent,
        ) => {
          // Enter is Done (the alt text is one paragraph); Shift+Enter is left to the field.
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
