/**
 * <to-graph-editor>: GraphSketcher for the web. A graph on axes that scale themselves, sketched with the tools in the
 * bar (a letter each) or plotted from numbers pasted in: points, straight and curved lines through them, lines drawn
 * by hand and smoothed, filled areas, words, and the least-squares line through any of them. Marks that share a point
 * move together, as GraphSketcher's vertices do; a drag snaps to the points already there, then to the grid. Every
 * change is operations on the document's table and head (model.ts); the picture is view.ts's, in the page's colours.
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { cmdMenu, cmdTool } from '../../kit/ui/bar.ts';
import { runKey } from '../../kit/core/commands.ts';
import COMMANDS, { CANVAS_KEYS, TOOLS, own, type Tool } from './commands.ts';
import { DocElement, type Entry } from '../../kit/core/element.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import { toast } from '../../kit/core/say.ts';
import { applyAll, parse, write, type Doc, type Op } from '../../doc/index.ts';
import {
  H,
  W,
  addMark,
  addMarks,
  describeGraph,
  duplicateMarks,
  fitAxes,
  fitMarks,
  fitOf,
  fixRanges,
  frameOf,
  marksTable,
  moveMarks,
  moveVertex,
  num,
  patchMarks,
  plotSeries,
  readGraph,
  removeMarks,
  removeVertex,
  restack,
  same,
  segDist,
  seriesOf,
  setHead,
  setLog,
  setMarks,
  simplify,
  snapValue,
  stepOf,
  type Frame,
  type GraphView,
  type Mark,
  type Pt,
} from './model.ts';
import { axesSvg, fitPoints, markSvg, markerPx, pathThrough, textPx, type Theme } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/menu.ts';
import '../../kit/ui/dialog.ts';
import './style.css';

export const tag = 'to-graph-editor';

/** The page's own colours, so a graph looks right in the dark too. */
export const THEME: Theme = { ink: 'var(--to-ink)', paper: 'var(--to-surface)', faint: 'var(--to-border)', muted: 'var(--to-ink-2)' };

/** How near, in px, a point must be to snap to another, or to be hit. */
const NEAR = 10;
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

type Drag =
  | { mode: 'vertex'; i: number; j: number; alone: boolean }
  | { mode: 'move'; picked: number[]; from: Pt; moved: boolean }
  | { mode: 'marquee'; from: Pt; to: Pt; base: number[] }
  | { mode: 'stroke'; px: Pt[] }
  | { mode: 'segment'; from: Pt; to: Pt };

/** What an edit remembers of the selection: the marks chosen before it and after. */
interface Sel {
  before: number[];
  after: number[];
}

/** The marks last copied here, for a paste when the system clipboard is refused. */
let copied: string | null = null;

export class ToGraphEditor extends DocElement<GraphView> {
  static properties: PropertyDeclarations = {
    tool: { state: true },
    picked: { state: true },
    pen: { state: true },
    hover: { state: true },
    drag: { state: true },
    live: { state: true },
    snap: { state: true },
    editing: { state: true },
    draft: { state: true },
    axesDraft: { state: true },
    plotDraft: { state: true },
  };
  declare tool: Tool;
  /** The chosen marks, in the order chosen. */
  declare picked: number[];
  /** A line, curve or fill being drawn: its points so far, in the graph's numbers. */
  declare pen: Pt[];
  /** Where the pointer is while a line is drawn (the rubber band's end), in px. */
  declare hover: Pt | null;
  declare drag: Drag | null;
  /** The document while a drag is on: written when the pointer lifts. */
  declare live: Doc | null;
  /** Points made and moved snap to the grid (half a tick) as well as to each other. */
  declare snap: boolean;
  /** The mark whose words are being typed (-1 none), or a new text at a place (`draft.at`). */
  declare editing: number;
  declare draft: { at: Pt | null; text: string } | null;
  declare axesDraft: Record<string, string> | null;
  declare plotDraft: { text: string; connect: boolean } | null;
  /** The frame the drag began in: the axes hold still under the pointer until it lifts. */
  private held: Frame | null = null;
  private svgEl: SVGSVGElement | null = null;
  private lastTap = { i: -1, at: 0 };

  constructor() {
    super();
    this.tool = 'select';
    this.picked = [];
    this.pen = [];
    this.hover = null;
    this.drag = null;
    this.live = null;
    this.snap = true;
    this.editing = -1;
    this.draft = null;
    this.axesDraft = null;
    this.plotDraft = null;
  }
  protected read(doc: Doc): GraphView {
    return readGraph(doc);
  }
  protected undone(entry: Entry, redo: boolean) {
    this.closeWords(false);
    this.live = null;
    this.drag = null;
    const sel = entry.mark as Sel | undefined;
    const n = this.view.marks.length;
    this.picked = (sel ? (redo ? sel.after : sel.before) : []).filter((i) => i >= 0 && i < n);
    void this.updateComplete.then(() => this.focusCanvas());
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onKey);
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onKey);
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener);
  }
  focusFirst() {
    this.focusCanvas();
  }
  focusCanvas() {
    this.querySelector<HTMLElement>('.graph-wrap')?.focus({ preventScroll: true });
  }

  /** The graph as shown now: the drag's, or the document's. */
  get shown(): GraphView {
    return this.live ? readGraph(this.live) : this.view;
  }
  /** The frame the graph is drawn in: held still while a drag is on. */
  get frame(): Frame {
    return this.held ?? frameOf(this.view);
  }
  get chosen(): number[] {
    const n = this.shown.marks.length;
    return this.picked.filter((i) => i >= 0 && i < n);
  }
  /** A best-fit line can be drawn through the marks in hand: two different xs among their points. */
  get canFit(): boolean {
    const v = this.view;
    return !!fitOf(this.chosen.filter((i) => v.marks[i].k !== 'fit').flatMap((i) => v.marks[i].pts));
  }

  /* ---------- edits ---------- */

  /** An edit, with the marks chosen before and after, and the ranges written first so the axes hold still once a person sketches. */
  private change(ops: Op[], after: number[] = this.chosen, key?: string, hold = true) {
    if (!ops.length) return;
    // The ranges as they showed before the change, written first (head ops: every block index still holds), so the marks are placed on the axes the person saw.
    const fixed = hold ? fixRanges(this.doc) : [];
    this.edit([...fixed, ...ops], key, { before: this.chosen, after } satisfies Sel);
    this.picked = after;
  }
  restyle(patch: Partial<Mark>) {
    const c = this.chosen;
    if (c.length) this.change(patchMarks(this.doc, c, patch), c, undefined, false);
  }
  removeSel() {
    const c = this.chosen;
    if (c.length) this.change(removeMarks(this.doc, c), [], undefined, false);
  }
  duplicateSel() {
    const { ops, now } = duplicateMarks(this.doc, this.chosen);
    this.change(ops, now);
  }
  reorder(front: boolean) {
    const { ops, now } = restack(this.doc, this.chosen, front);
    this.change(ops, now, undefined, false);
  }
  fitSel() {
    const { ops, now } = fitMarks(this.doc, this.chosen);
    if (ops.length) this.change(ops, [now], undefined, false);
  }
  chooseAll() {
    this.picked = this.view.marks.map((_, i) => i);
  }
  scaleToFit() {
    this.change(fitAxes(this.doc), this.chosen, undefined, false);
  }
  toggleLog(axis: 'x' | 'y') {
    this.change(setLog(this.doc, axis, !this.view[axis].log), this.chosen, undefined, false);
  }
  setAxesHead(key: string, value: string | undefined) {
    this.change(setHead(this.doc, key, value), this.chosen, undefined, false);
  }
  pickTool(id: Tool) {
    this.finishPen();
    this.tool = id;
    if (id !== 'select') this.picked = [];
  }
  /** Escape: a line being drawn finished (or let go), then the chosen marks, then the tool back to Select. */
  stepOut(): boolean {
    if (this.pen.length) this.finishPen();
    else if (this.chosen.length) this.picked = [];
    else if (this.tool !== 'select') this.tool = 'select';
    else return false;
    return true;
  }
  nudgeKey(e: KeyboardEvent): boolean {
    const v = this.view;
    const k = e.shiftKey ? 1 : 0.1;
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [0, 0];
    if (!dx && !dy) return false;
    const mx = (p: number) => (v.x.log ? p * 10 ** (dx * k) : p + dx * k * stepOf(v.x));
    const my = (p: number) => (v.y.log ? p * 10 ** (dy * k) : p + dy * k * stepOf(v.y));
    this.change(
      moveMarks(this.doc, this.chosen, ([x, y]) => [+mx(x).toPrecision(10), +my(y).toPrecision(10)]),
      this.chosen,
      `nudge:${this.chosen.join(',')}`,
    );
    return true;
  }

  /* ---------- drawing ---------- */

  /** The pointer's place on the canvas, in px of the page. */
  private at(e: PointerEvent | MouseEvent): Pt {
    const box = (this.svgEl ?? this.querySelector('svg.graph-canvas'))!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H];
  }
  /** A place on the page as a point of the graph: on a point already there when near one, else on the grid (when snapping), inside the axes. */
  snapped(px: Pt, skip?: [number, number]): Pt {
    const v = this.shown;
    const f = this.frame;
    let best: Pt | null = null;
    let near = NEAR * (coarse() ? 2 : 1);
    v.marks.forEach((m, i) => {
      if (m.k === 'fit') return;
      m.pts.forEach((p, j) => {
        if (skip && skip[0] === i && skip[1] === j) return;
        const q = f.px(p);
        const d = Math.hypot(q[0] - px[0], q[1] - px[1]);
        if (d < near) ((near = d), (best = p));
      });
    });
    if (best) return best;
    const { box } = f;
    const clamped: Pt = [Math.max(box.x, Math.min(box.x + box.w, px[0])), Math.max(box.y, Math.min(box.y + box.h, px[1]))];
    const [x, y] = f.data(clamped);
    const ax = this.held ? readGraph(this.doc) : v;
    return this.snap ? [snapValue(ax.x, x), snapValue(ax.y, y)] : [+x.toPrecision(4), +y.toPrecision(4)];
  }
  /** The mark under a place, top first: -1 for none. A point's markers and a line's points are hit before its body. */
  hitMark(px: Pt): number {
    const v = this.shown;
    const f = this.frame;
    const reach = coarse() ? 16 : 8;
    for (let i = v.marks.length - 1; i >= 0; i--) {
      const m = v.marks[i];
      const pts = (m.k === 'fit' ? fitPoints(m, f) : m.pts.map(f.px)) as Pt[];
      if (m.k === 'point' || m.k === 'text') {
        if (pts.some((p) => Math.hypot(p[0] - px[0], p[1] - px[1]) < (m.k === 'text' ? Math.max(reach, textPx(m)) + m.text.length * 3 : reach + markerPx(m)))) return i;
      } else if (m.k === 'fill') {
        if (inside(px, pts)) return i;
      } else for (let j = 1; j < pts.length; j++) if (segDist(px, pts[j - 1], pts[j]) < reach) return i;
    }
    return -1;
  }
  /** The point of a chosen mark under a place (a handle), or of any point mark: [mark, point], or null. */
  hitVertex(px: Pt): [number, number] | null {
    const v = this.shown;
    const f = this.frame;
    const reach = coarse() ? 18 : 9;
    const order = [...this.chosen].reverse();
    for (const i of order) {
      const m = v.marks[i];
      for (let j = m.pts.length - 1; j >= 0; j--) {
        const q = f.px(m.pts[j]);
        if (Math.hypot(q[0] - px[0], q[1] - px[1]) < reach) return [i, j];
      }
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button > 0 || this.editing >= 0 || this.draft) return;
    this.svgEl = e.currentTarget as SVGSVGElement;
    try {
      this.svgEl.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser does not know (a test's) is not held: the moves still come to the canvas.
    }
    this.focusCanvas();
    const px = this.at(e);
    this.held = frameOf(this.view);
    const tool = this.tool;
    if (tool === 'select') {
      const vx = this.hitVertex(px);
      if (vx) return void (this.drag = { mode: 'vertex', i: vx[0], j: vx[1], alone: e.altKey });
      const i = this.hitMark(px);
      if (i >= 0) {
        // A second tap on a mark, soon, edits its words (a double click does with a mouse).
        const now = Date.now();
        if (e.pointerType !== 'mouse' && this.lastTap.i === i && now - this.lastTap.at < 450) {
          this.held = null;
          return void this.openWords(i);
        }
        this.lastTap = { i, at: now };
        if (e.shiftKey) this.picked = this.chosen.includes(i) ? this.chosen.filter((j) => j !== i) : [...this.chosen, i];
        else if (!this.chosen.includes(i)) this.picked = [i];
        // A point alone is dragged by its place, so it snaps and carries the lines on it.
        const m = this.view.marks[i];
        if (m.k === 'point' && m.pts.length === 1 && this.chosen.length === 1) return void (this.drag = { mode: 'vertex', i, j: 0, alone: e.altKey });
        return void (this.drag = { mode: 'move', picked: this.chosen, from: px, moved: false });
      }
      return void (this.drag = { mode: 'marquee', from: px, to: px, base: e.shiftKey ? this.chosen : [] });
    }
    if (tool === 'draw') return void (this.drag = { mode: 'stroke', px: [px] });
    if (tool === 'text') {
      // Not the mousedown's own focus, which would take it from the words' field as it opens.
      e.preventDefault();
      this.held = null;
      return void this.openDraft(this.snapped(px));
    }
    if (tool === 'point') {
      const p = this.snapped(px);
      this.held = null;
      this.change(addMark(this.doc, { k: 'point', pts: [p], text: '' }), [this.view.marks.length]);
      return;
    }
    // A line, a curve, a fill: a tap a point; a drag from nothing a straight line at once.
    const p = this.snapped(px);
    if (this.pen.length && same(p, this.pen[this.pen.length - 1])) return void this.finishPen();
    if (this.pen.length > 2 && tool === 'fill' && same(p, this.pen[0])) return void this.finishPen();
    if (!this.pen.length && tool !== 'fill') this.drag = { mode: 'segment', from: px, to: px };
    this.pen = [...this.pen, p];
  };
  private onMove = (e: PointerEvent) => {
    const px = this.at(e);
    const d = this.drag;
    if (!d) {
      if (this.pen.length) this.hover = px;
      return;
    }
    if (d.mode === 'vertex') {
      const to = this.snapped(px, d.alone ? undefined : [d.i, d.j]);
      this.live = applyAll(this.doc, moveVertex(this.doc, d.i, d.j, to, d.alone || e.altKey));
    } else if (d.mode === 'move') {
      if (!d.moved && Math.hypot(px[0] - d.from[0], px[1] - d.from[1]) < 3) return;
      d.moved = true;
      this.live = applyAll(this.doc, moveMarks(this.doc, d.picked, this.mover(d.from, px)));
    } else if (d.mode === 'marquee') {
      this.drag = { ...d, to: px };
      const [x0, x1] = [Math.min(d.from[0], px[0]), Math.max(d.from[0], px[0])];
      const [y0, y1] = [Math.min(d.from[1], px[1]), Math.max(d.from[1], px[1])];
      const f = this.frame;
      const hit = this.view.marks.flatMap((m, i) => (m.pts.map(f.px).some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1) ? [i] : []));
      this.picked = [...new Set([...d.base, ...hit])];
    } else if (d.mode === 'stroke') {
      const last = d.px[d.px.length - 1];
      if (Math.hypot(px[0] - last[0], px[1] - last[1]) >= 2) this.drag = { ...d, px: [...d.px, px] };
    } else if (d.mode === 'segment') {
      this.drag = { ...d, to: px };
      this.hover = px;
    }
  };
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    const live = this.live;
    this.live = null;
    if (!d) return void (this.held = null);
    if ((d.mode === 'vertex' || d.mode === 'move') && live) {
      const ops = diffOps(this.doc, live);
      this.held = null;
      this.change(ops, this.chosen.length ? this.chosen : [d.mode === 'vertex' ? d.i : 0]);
    } else if (d.mode === 'vertex' && e.type === 'pointerup') {
      // A tap on a point alone chooses it.
      this.picked = e.shiftKey ? this.chosen : [d.i];
    } else if (d.mode === 'stroke') this.endStroke(d.px);
    else if (d.mode === 'segment' && Math.hypot(d.to[0] - d.from[0], d.to[1] - d.from[1]) > NEAR) {
      const end = this.snapped(d.to);
      const start = this.pen[0];
      this.pen = [];
      this.hover = null;
      this.held = null;
      if (!same(start, end)) this.change(addMark(this.doc, { k: 'line', pts: [start, end], text: '', ...(this.tool === 'curve' ? { curve: true as const } : {}) }), [this.view.marks.length]);
    }
    this.held = null;
  };
  /** A move of the marks from one place to another: by the difference on a linear axis, by the ratio on a log one, the first point snapped. */
  private mover(from: Pt, to: Pt): (p: Pt) => Pt {
    const f = this.frame;
    const v = readGraph(this.doc);
    const a = f.data(from);
    const b = f.data(to);
    const first = v.marks[this.chosen[0]]?.pts[0];
    let [dx, dy] = [v.x.log ? b[0] / a[0] : b[0] - a[0], v.y.log ? b[1] / a[1] : b[1] - a[1]];
    if (first && this.snap) {
      const moved: Pt = [v.x.log ? first[0] * dx : first[0] + dx, v.y.log ? first[1] * dy : first[1] + dy];
      const s: Pt = [snapValue(v.x, moved[0]), snapValue(v.y, moved[1])];
      [dx, dy] = [v.x.log ? s[0] / first[0] : s[0] - first[0], v.y.log ? s[1] / first[1] : s[1] - first[1]];
    }
    const clean = (n: number) => +n.toPrecision(10);
    return ([x, y]) => [clean(v.x.log ? x * dx : x + dx), clean(v.y.log ? y * dy : y + dy)];
  }
  /** A stroke drawn by hand made a line: a few points kept, curved through when there are more than two. */
  private endStroke(px: Pt[]) {
    this.held = frameOf(this.view);
    const kept = simplify(px, 7);
    if (kept.length < 2 || Math.hypot(kept[0][0] - kept[kept.length - 1][0], kept[0][1] - kept[kept.length - 1][1]) < NEAR) {
      this.held = null;
      return;
    }
    const pts = kept.map((p, i) => (i === 0 || i === kept.length - 1 ? this.snapped(p) : (this.frame.data(p).map((n) => +n.toPrecision(4)) as Pt)));
    this.held = null;
    this.change(addMark(this.doc, { k: 'line', pts, text: '', ...(pts.length > 2 ? { curve: true as const } : {}) }), [this.view.marks.length]);
  }
  /** The line, curve or fill being drawn made a mark (when it has points enough), and the pen let go. */
  finishPen() {
    const pts = this.pen;
    this.pen = [];
    this.hover = null;
    const k = this.tool === 'fill' ? 'fill' : 'line';
    if (pts.length < (k === 'fill' ? 3 : 2)) return;
    this.change(addMark(this.doc, { k, pts, text: '', ...(this.tool === 'curve' ? { curve: true as const } : {}) }), [this.view.marks.length]);
  }
  penBack() {
    this.pen = this.pen.slice(0, -1);
  }
  private onDouble = (e: MouseEvent) => {
    if (this.pen.length) return this.finishPen();
    if (this.tool !== 'select') return;
    const px = this.at(e);
    // A double click on a line's point takes it out; on a mark, its words.
    const vx = this.hitVertex(px);
    const m = vx ? this.view.marks[vx[0]] : null;
    if (vx && m && m.k !== 'point' && m.k !== 'text' && e.altKey) return void this.change(removeVertex(this.doc, vx[0], vx[1]), [vx[0]]);
    const i = this.hitMark(px);
    if (i >= 0) this.openWords(i);
  };

  /* ---------- words ---------- */

  /** The words of the one mark in hand opened on it. */
  openWords(i = this.chosen[0]) {
    if (i === undefined || !this.view.marks[i]) return;
    this.picked = [i];
    this.editing = i;
    this.draft = { at: null, text: this.view.marks[i].text };
    void this.updateComplete.then(() => this.querySelector<HTMLInputElement>('.graph-words')?.select());
  }
  private openDraft(at: Pt) {
    this.editing = -1;
    this.draft = { at, text: '' };
    void this.updateComplete.then(() => this.querySelector<HTMLInputElement>('.graph-words')?.focus());
  }
  /** The words put down (`keep`) or let go. A new text with no words is no text. */
  closeWords(keep: boolean) {
    const d = this.draft;
    const i = this.editing;
    this.draft = null;
    this.editing = -1;
    if (!d || !keep) return;
    const text = d.text.replace(/\s+/g, ' ').trim();
    if (d.at) {
      if (text) this.change(addMark(this.doc, { k: 'text', pts: [d.at], text }), [this.view.marks.length]);
    } else if (i >= 0 && this.view.marks[i] && text !== this.view.marks[i].text) {
      const m = this.view.marks[i];
      this.change(m.k === 'text' && !text ? removeMarks(this.doc, [i]) : setMarks(this.doc, [[i, { ...m, text }]]), m.k === 'text' && !text ? [] : [i], undefined, false);
    }
    void this.updateComplete.then(() => this.focusCanvas());
  }
  private onWordsKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Enter') (e.preventDefault(), this.closeWords(true));
    else if (e.key === 'Escape') (e.preventDefault(), this.closeWords(false));
  };
  /** Where the words' field goes: over the mark's label, or at the new text's place. */
  private wordsPlace(): Pt {
    const f = this.frame;
    const d = this.draft;
    if (d?.at) return f.px(d.at);
    const m = this.view.marks[this.editing];
    if (!m) return [W / 2, H / 2];
    const pts = m.k === 'fit' ? fitPoints(m, f) : m.pts.map(f.px);
    return pts[m.k === 'text' ? 0 : pts.length - 1] ?? [W / 2, H / 2];
  }

  /* ---------- the clipboard ---------- */

  /** The marks in hand as a graph of their own (the clipboard's text), cut out if asked. */
  copyOut(cut: boolean) {
    const v = this.view;
    const marks = this.chosen.map((i) => v.marks[i]);
    if (!marks.length) return;
    const text = write({ head: {}, blocks: [marksTable(marks)] });
    copied = text;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    if (cut) this.removeSel();
  }
  /** What the clipboard holds put in: marks from a graph, or numbers to plot. */
  async pasteIn(text?: string) {
    let got = text;
    if (got === undefined) {
      try {
        got = await navigator.clipboard.readText();
      } catch {
        got = copied ?? '';
      }
    }
    this.takeText(got || copied || '');
  }
  /** Text taken in: a table of marks is those marks, a step along; rows of numbers are plotted; else nothing, said. */
  takeText(text: string): boolean {
    const marks = readGraph(parse(text.replace(/\r\n?/g, '\n'))).marks;
    if (marks.length) {
      const n = this.view.marks.length;
      this.change(
        addMarks(this.doc, marks),
        marks.map((_, j) => n + j),
      );
      return true;
    }
    const data = seriesOf(text);
    if (data) return (this.plot(data, false), true);
    toast(t('graph-nothing-to-paste'));
    return false;
  }
  private onClipboard = (e: ClipboardEvent) => {
    const at = document.activeElement;
    if (!at || !this.contains(at) || !at.classList.contains('graph-wrap')) return;
    if (e.type === 'paste') {
      e.preventDefault();
      this.takeText(e.clipboardData?.getData('text/plain') ?? '');
      return;
    }
    const marks = this.chosen.map((i) => this.view.marks[i]);
    if (!marks.length) return;
    e.preventDefault();
    const text = write({ head: {}, blocks: [marksTable(marks)] });
    copied = text;
    e.clipboardData?.setData('text/plain', text);
    if (e.type === 'cut') this.removeSel();
  };

  /* ---------- plotting numbers ---------- */

  openPlot() {
    this.plotDraft = { text: '', connect: false };
    void this.updateComplete.then(() => this.querySelector<ToDialog>('.graph-plot-dialog')?.show());
  }
  private plot(data: NonNullable<ReturnType<typeof seriesOf>>, connect: boolean) {
    const { ops, now } = plotSeries(this.doc, data, connect);
    const d = applyAll(this.doc, ops);
    this.change([...ops, ...fitAxes(d)], now, undefined, false);
  }
  private savePlot() {
    const d = this.plotDraft;
    if (!d) return;
    const data = seriesOf(d.text);
    if (!data) return void toast(t('graph-no-numbers-found'));
    this.plot(data, d.connect);
    this.querySelector<ToDialog>('.graph-plot-dialog')?.close();
  }

  /* ---------- the axes ---------- */

  openAxes() {
    const v = this.view;
    this.axesDraft = {
      x: v.x.title,
      y: v.y.title,
      xmin: num(v.x.min),
      xmax: num(v.x.max),
      ymin: num(v.y.min),
      ymax: num(v.y.max),
      xstep: v.x.step ? num(v.x.step) : '',
      ystep: v.y.step ? num(v.y.step) : '',
      alt: v.alt,
    };
    void this.updateComplete.then(() => this.querySelector<ToDialog>('.graph-axes-dialog')?.show());
  }
  private saveAxes() {
    const a = this.axesDraft;
    if (!a) return;
    const v = this.view;
    const range = (lo: string, hi: string, was: { min: number; max: number; fixed: boolean }) => {
      const [p, q] = [parseFloat(lo), parseFloat(hi)];
      if (!isFinite(p) || !isFinite(q) || p === q) return was.fixed ? `${num(was.min)} ${num(was.max)}` : undefined;
      if (!was.fixed && num(Math.min(p, q)) === num(was.min) && num(Math.max(p, q)) === num(was.max)) return undefined;
      return `${num(Math.min(p, q))} ${num(Math.max(p, q))}`;
    };
    const step = (s: string) => (parseFloat(s) > 0 ? num(parseFloat(s)) : undefined);
    let d = this.doc;
    const ops: Op[] = [];
    for (const [key, value] of [
      ['x', a.x],
      ['y', a.y],
      ['x-range', range(a.xmin, a.xmax, v.x)],
      ['y-range', range(a.ymin, a.ymax, v.y)],
      ['x-step', step(a.xstep)],
      ['y-step', step(a.ystep)],
      ['alt', a.alt],
    ] as [string, string | undefined][]) {
      const o = setHead(d, key, value?.replace(/\n/g, ' '));
      d = applyAll(d, o);
      ops.push(...o);
    }
    this.change(ops, this.chosen, undefined, false);
    this.querySelector<ToDialog>('.graph-axes-dialog')?.close();
  }

  /* ---------- keys ---------- */

  private onKey = (e: KeyboardEvent) => {
    const at = e.composedPath()[0] as HTMLElement;
    if (e.defaultPrevented || !at.classList?.contains('graph-wrap')) return;
    const mod = e.metaKey || e.ctrlKey;
    // Copy, cut and paste are the browser's own events (onClipboard); the keys are left to it.
    if (mod && !e.altKey && !e.shiftKey && ['c', 'x', 'v'].includes(e.key.toLowerCase())) return;
    runKey(e, CANVAS_KEYS, this);
  };

  /* ---------- drawing it ---------- */

  render() {
    return html`${this.renderBar()}
      <p class="graph-hint to-hint">${this.hint()}</p>
      ${this.renderCanvas()} ${this.renderAxes()} ${this.renderPlot()}`;
  }
  private hint(): string {
    const tool = TOOLS.find((x) => x.id === this.tool)!;
    if (this.pen.length) return this.tool === 'fill' ? t('graph-fill-going', { n: this.pen.length }) : t('graph-line-going', { n: this.pen.length });
    if (this.tool === 'select' && this.chosen.length) {
      const v = this.view;
      const fit = this.chosen.length === 1 && v.marks[this.chosen[0]].k === 'fit' ? fitOf(v.marks[this.chosen[0]].pts) : null;
      return fit ? `${t('graph-n-chosen', { n: 1 })} r² = ${num(+fit.r2.toFixed(3))}` : t('graph-n-chosen', { n: this.chosen.length });
    }
    return t(tool.hint);
  }
  private renderBar() {
    return html`<to-bar class="graph-bar">
      ${TOOLS.map((x) => cmdTool(own(`tool.${x.id}`), this, { keep: false }))}
      ${cmdMenu(own('color'), this, COMMANDS, 'graph-color')} ${this.chosen.length ? cmdMenu(own('style'), this, COMMANDS, 'graph-style') : cmdTool(own('style'), this)}
      ${cmdMenu(own('axes'), this, COMMANDS, 'graph-axes', { words: true, caret: true })} ${cmdTool(own('plot'), this)} ${cmdTool(own('fit'), this)}
      ${cmdMenu(own('arrange'), this, COMMANDS, 'graph-arrange')} ${this.undoTools()}
    </to-bar>`;
  }
  private renderCanvas() {
    const v = this.shown;
    const f = this.frame;
    const d = this.drag;
    const chosen = new Set(this.chosen);
    const pen = this.pen.map(f.px);
    const band = this.hover && pen.length ? [...pen, this.hover] : pen;
    const editingAt = this.draft ? this.wordsPlace() : null;
    const marks = v.marks.map((m, i) => {
      const shown = i === this.editing ? { ...m, text: '' } : m;
      return svg`<g class="mark" data-i=${i}>${unsafeSVG(markSvg(shown, f, THEME))}</g>`;
    });
    const handles = [...chosen].map((i) => {
      const m = v.marks[i];
      if (!m) return nothing;
      const path = m.k === 'fit' ? fitPoints(m, f) : m.pts.map(f.px);
      const outline =
        m.k === 'line' || m.k === 'fit' || m.k === 'fill'
          ? svg`<path d=${pathThrough(path, m.k === 'line' && !!m.curve, m.k === 'fill')} fill="none" stroke="var(--to-accent)" stroke-width="7" stroke-opacity="0.25" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>`
          : nothing;
      return svg`${outline}${m.pts.map(f.px).map(([x, y]) => svg`<rect class="handle" x=${x - 5} y=${y - 5} width="10" height="10" fill="var(--to-surface)" stroke="var(--to-accent)" stroke-width="2"/>`)}`;
    });
    const label = v.alt || describeGraph(v);
    const [wx, wy] = editingAt ?? [0, 0];
    return html`<div class="graph-wrap" tabindex="0" role="application" aria-label=${t('graph-canvas-label')} aria-describedby="graph-said">
      <div class="graph-stage">
        <svg class="graph-canvas ${this.tool === 'select' ? '' : 'tool'} ${d ? 'held' : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label=${label}
          @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp} @pointerleave=${() => (this.hover = null)} @dblclick=${this.onDouble}>
          ${unsafeSVG(axesSvg(v, f, THEME))}
          <defs><clipPath id="graph-edit-plot"><rect x=${f.box.x - 8} y=${f.box.y - 8} width=${f.box.w + 16} height=${f.box.h + 16} /></clipPath></defs>
          <g clip-path="url(#graph-edit-plot)">${marks}</g>
          ${handles}
          ${band.length > 1 ? svg`<path d=${pathThrough(band, this.tool === 'curve', this.tool === 'fill')} fill=${this.tool === 'fill' ? 'var(--to-accent)' : 'none'} fill-opacity="0.12" stroke="var(--to-accent)" stroke-width="2" stroke-dasharray="6 4" pointer-events="none"/>` : nothing}
          ${pen.map(([x, y]) => svg`<circle cx=${x} cy=${y} r="4" fill="var(--to-surface)" stroke="var(--to-accent)" stroke-width="2" pointer-events="none"/>`)}
          ${d?.mode === 'stroke' ? svg`<polyline points=${d.px.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--to-accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pointer-events="none"/>` : nothing}
          ${
            d?.mode === 'marquee' && Math.hypot(d.to[0] - d.from[0], d.to[1] - d.from[1]) >= 4
              ? svg`<rect x=${Math.min(d.from[0], d.to[0])} y=${Math.min(d.from[1], d.to[1])} width=${Math.abs(d.to[0] - d.from[0])} height=${Math.abs(d.to[1] - d.from[1])} fill="var(--to-accent)" fill-opacity="0.08" stroke="var(--to-accent)" stroke-dasharray="5 4" pointer-events="none"/>`
              : nothing
          }
        </svg>
        ${
          this.draft
            ? html`<input class="graph-words" type="text" aria-label=${t('graph-label-words')} placeholder=${t('graph-label-words')} style="left:${(wx / W) * 100}%;top:${(wy / H) * 100}%" .value=${this.draft.text}
                @input=${(e: Event) => (this.draft = { ...this.draft!, text: (e.target as HTMLInputElement).value })} @keydown=${this.onWordsKey} @blur=${() => this.closeWords(true)} />`
            : nothing
        }
      </div>
      <p id="graph-said" class="sr-only">${v.marks.length ? t('graph-n-marks', { n: v.marks.length }) : t('graph-empty-graph')} ${this.chosen.length ? t('graph-n-chosen', { n: this.chosen.length }) : ''}</p>
    </div>`;
  }
  private renderAxes() {
    const a = this.axesDraft ?? {};
    const field = (key: string, words: string, type = 'text') =>
      html`<label class="graph-field"><span>${words}</span><input type=${type} inputmode=${type === 'text' ? nothing : 'decimal'} name=${key} .value=${a[key] ?? ''} @input=${(e: Event) => (this.axesDraft = { ...this.axesDraft, [key]: (e.target as HTMLInputElement).value })} @keydown=${(
        e: KeyboardEvent,
      ) => {
        if (e.key === 'Enter' && !e.isComposing) (e.preventDefault(), this.saveAxes());
      }} /></label>`;
    return html`<to-dialog class="graph-axes-dialog" heading=${t('graph-axes-and-titles')} @to-close=${() => (this.axesDraft = null)} .body=${html`
      <fieldset class="graph-axis"><legend>${t('graph-horizontal-axis')}</legend>${field('x', t('common-title'))}<div class="graph-range">${field('xmin', t('graph-from'), 'number')}${field('xmax', t('graph-to'), 'number')}${field('xstep', t('graph-step'), 'number')}</div></fieldset>
      <fieldset class="graph-axis"><legend>${t('graph-vertical-axis')}</legend>${field('y', t('common-title'))}<div class="graph-range">${field('ymin', t('graph-from'), 'number')}${field('ymax', t('graph-to'), 'number')}${field('ystep', t('graph-step'), 'number')}</div></fieldset>
      ${field('alt', t('graph-what-it-shows'))}
      <p class="to-hint">${t('graph-axes-dialog-hint')}</p>
      <div class="to-row"><button type="button" class="to-btn primary graph-axes-done" @click=${() => this.saveAxes()}>${icon(UI.check, 16)}<span>${t('common-done')}</span></button></div>`}></to-dialog>`;
  }
  private renderPlot() {
    const d = this.plotDraft ?? { text: '', connect: false };
    return html`<to-dialog class="graph-plot-dialog" heading=${t('graph-plot-data')} @to-close=${() => (this.plotDraft = null)} .body=${html`
      <label class="graph-field"><span>${t('graph-plot-data-hint')}</span>
        <textarea rows="8" spellcheck="false" placeholder=${'x\ty\n1\t2.5\n2\t3.1\n3\t4.8'} .value=${d.text} @input=${(e: Event) => (this.plotDraft = { ...d, text: (e.target as HTMLTextAreaElement).value })}></textarea></label>
      <label class="graph-check"><input type="checkbox" .checked=${d.connect} @change=${(e: Event) => (this.plotDraft = { ...d, connect: (e.target as HTMLInputElement).checked })} /> <span>${t('graph-connect-points')}</span></label>
      <div class="to-row"><button type="button" class="to-btn primary graph-plot-done" @click=${() => this.savePlot()}>${icon(UI.check, 16)}<span>${t('graph-plot')}</span></button></div>`}></to-dialog>`;
  }
}

/** Whether a place is inside a polygon (even–odd). */
function inside([x, y]: Pt, poly: Pt[]): boolean {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
}

/** The ops that make `to`'s marks of `from`'s: the cells of each row that changed (a drag changes points only). */
function diffOps(from: Doc, to: Doc): Op[] {
  const a = readGraph(from);
  const b = readGraph(to);
  return setMarks(
    from,
    b.marks.map((m, i) => [i, m] as [number, Mark]).filter(([i, m]) => a.marks[i] && m.pts !== a.marks[i].pts),
  );
}

if (!customElements.get(tag)) customElements.define(tag, ToGraphEditor);
