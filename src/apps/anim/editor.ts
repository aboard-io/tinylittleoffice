/**
 * <to-anim-editor>: the Animator, a drawing whose shapes move. It has two modes. Draw mode holds the Drawing Tool's
 * own editor, given only the drawing; its changes replace the table of shapes here, and the keys follow their shapes
 * (model.ts). In Move mode a drag, a slider or an effect sets a key for the chosen shapes at the current frame.
 *
 * The undo history is this editor's in both modes. docs/editing.md, sections 5 and 8, describes the keys.
 */
import { html, nothing, svg, type PropertyDeclarations, type PropertyValues } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { live } from 'lit/directives/live.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { Pause, Play, Repeat, Sparkles } from 'lucide';
import { cmdBtn, cmdMenu, cmdTool } from '../../kit/ui/bar.ts';
import { contextOf, drawnIn, labelOf, runKey } from '../../kit/core/commands.ts';
import COMMANDS, { loopName } from './commands.ts';
import { DocElement, type DocChange, type Entry } from '../../kit/core/element.ts';
import { t } from '../../kit/core/i18n.ts';
import { type ContextEntry, type ToContext } from '../../kit/ui/context.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import { clipText, GENERATOR, docToHtml, htmlToBlocks, pasted } from '../../kit/text/clipboard.ts';
import { toast } from '../../kit/core/say.ts';
import { pinchZoom } from '../../kit/ui/pinch.ts';
import { applyAll, parse, write, type Doc, type Op } from '../../doc/index.ts';
import { GRID, H, W, bounds, isDrawn, isLink, shapesTable, type Shape } from '../draw/model.ts';
import { THEME } from '../draw/editor.ts';
import {
  MAX_FPS,
  MAX_FRAMES,
  MAX_Z,
  MIN_FPS,
  MIN_FRAMES,
  drawingOf,
  duplicateFrame,
  moveFrame,
  playhead,
  removeFrame,
  duplicateShapes,
  loosen,
  motionOf,
  pasteMotion,
  readAnim,
  redraw,
  removeKey,
  removeShapes,
  room,
  setLength,
  stateAt,
  withKeys,
  type AnimView,
  type Key as AnimKey,
} from './model.ts';
import { frameSvg, transformOf, altOf } from './view.ts';
import { turnOf } from '../draw/view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/menu.ts';
import '../../kit/ui/context.ts';
import '../../kit/ui/dialog.ts';
import './style.css';

export const tag = 'to-anim-editor';

/** How long Mod+C, X or V waits for the browser's own clipboard event, in ms. Safari's comes late or not at all. */
const CLIP_WAIT = 120;
/** A command of the Animator, by its name. */
const own = (id: string) => COMMANDS.find((c) => c.id === `anim.${id}`)!;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/**
 * A drag on the stage: shapes, a pen shape's corner or the size handle. Its operations are applied when the pointer
 * lifts.
 */
type Drag =
  | { mode: 'move'; from: { i: number; dx: number; dy: number }[]; x: number; y: number; ops: Op[]; tap?: { i: number; cx: number; cy: number } }
  | { mode: 'corner'; i: number; corner: number; ops: Op[] }
  | { mode: 'size'; i: number; cx: number; cy: number; d0: number; s0: number; ops: Op[] };

/** The chosen shapes before and after an edit in Move mode, for undo. */
interface Mark {
  before: number[];
  after: number[];
}

/** The Drawing Tool's editor as this one uses it: its value and its selection. */
type DrawEl = HTMLElement & { value: string; sel?: number; picked?: number[]; updateComplete: Promise<unknown>; performUpdate?: () => void };

/** The last shapes copied here, for when the page may not read the system clipboard. */
let copied: { text: string; html: string } | null = null;

/** Two taps on a shape within this time edit its words. WebKit sends no dblclick for a finger. */
const TWICE_MS = 400;
/** The size of a finger's target, in CSS px. */
const FINGER = 44;

export class ToAnimEditor extends DocElement<AnimView> {
  static properties: PropertyDeclarations = {
    mode: { state: true },
    frame: { state: true },
    sels: { state: true },
    playing: { state: true },
    clock: { state: true },
    live: { state: true },
    zoom: { state: true },
    held: { state: true },
  };
  declare mode: 'draw' | 'move';
  declare frame: number;
  /** The chosen shapes. The last one chosen is last. */
  declare sels: number[];
  declare playing: boolean;
  /** The current frame while playing, with a fraction. */
  declare clock: number;
  /** The motion shown during a drag. The document changes when the pointer lifts. */
  declare live: AnimView | null;
  /** The stage's zoom. 1 fits the page's width. */
  declare zoom: number;
  /** A drag is on, so the stage must not scroll. */
  declare held: boolean;
  /** The mode was chosen by hand, so a new document does not change it. */
  private chosen = false;
  private raf = 0;
  private drag: Drag | null = null;
  private thumbs: { of: AnimView; list: { at: number; svg: string }[] } | null = null;
  /** Changing this creates a new Draw editor, after an undo while its words were open or after a refused change. */
  private drawGen = 0;
  /** The shapes to select in Draw once it is drawn. */
  private handOver: number[] | null = null;
  /** The last tap on a shape, to detect two taps. */
  private lastTap: { i: number; at: number } | null = null;
  /** The last Mod+C, X or V on the stage. Either the browser's event or the timer handles it, not both. */
  private press: { clip: 'copy' | 'cut' | 'paste'; done: boolean; at: number } | null = null;
  /** Two fingers are on the stage, so kit/ui/pinch.ts handles the pointers. */
  private pinching = false;
  private unpinch: (() => void) | null = null;

  constructor() {
    super();
    this.mode = 'draw';
    this.frame = 0;
    this.sels = [];
    this.playing = false;
    this.clock = 0;
    this.live = null;
    this.zoom = 1;
    this.held = false;
  }
  protected read(doc: Doc): AnimView {
    return readAnim(doc);
  }
  protected willUpdate(changed: PropertyValues) {
    super.willUpdate(changed);
    // A new document: a list without a drawing is turned into one, as an edit that can be undone. The mode is Move
    // when there is a drawing, and Draw when the stage is empty.
    if (changed.has('value') && !this.canUndo && !this.canRedo) {
      this.edit(loosen(this.doc));
      if (!this.chosen) this.mode = this.view.shapes.length ? 'move' : 'draw';
    }
    this.frame = Math.min(this.frame, this.view.frames - 1);
    if (this.sels.some((i) => i >= this.view.shapes.length)) this.sels = this.sels.filter((i) => i < this.view.shapes.length);
  }
  protected updated(changed: PropertyValues) {
    super.updated(changed);
    // An empty animation needs its drawing tools at once, as the Drawing Tool does.
    this.dataset.bar = this.view.shapes.length ? '' : 'always';
    const draw = this.drawEl;
    if (draw && this.handOver) {
      const list = this.handOver;
      this.handOver = null;
      void draw.updateComplete.then(() => this.handDraw(list));
    }
    if (changed.has('frame') || changed.has('mode')) this.showFrame();
    const bar = this.querySelector<ToContext>('.anim-context');
    if (!bar) return;
    if (this.mode !== 'move' || !this.sels.length || this.playing || this.drag) return void (bar.isOpen && bar.hide());
    bar.show(() => this.selRect());
  }
  /** After an undo or a redo, restores the chosen shapes and focuses the stage or Draw's canvas. */
  protected undone(entry: Entry, redo: boolean) {
    this.live = null;
    this.drag = null;
    this.held = false;
    const mark = entry.mark as Mark | undefined;
    if (mark) this.sels = (redo ? mark.after : mark.before).filter((i) => i < this.view.shapes.length);
    if (this.mode === 'draw') {
      // Draw's words are open on a document that has changed under them, so create a new Draw editor.
      if (this.drawEl?.querySelector('.draw-words:not([hidden])')) this.drawGen++;
      this.handOver = [...this.sels];
      void this.updateComplete.then(() => this.drawEl?.querySelector<HTMLElement>('.draw-wrap')?.focus({ preventScroll: true }));
    } else void this.updateComplete.then(() => this.focusStage());
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onKey);
    // Captured, because the Draw editor's Undo and Redo must use this editor's history.
    this.addEventListener('docundo', this.onInnerHistory, true);
    this.addEventListener('docredo', this.onInnerHistory, true);
    // On the document, because with nothing selected some browsers send the event to the body.
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
    // A pinch on the stage, in Move mode. In Draw mode the Draw editor handles it.
    this.unpinch = pinchZoom(this, {
      frame: () => (this.mode === 'move' ? this.querySelector<HTMLElement>('.anim-wrap') : null),
      picture: () => this.stageEl,
      zoom: () => this.zoom,
      held: () => !!this.drag,
      start: () => {
        // A second finger cancels what the first one began.
        this.pinching = true;
        this.drag = null;
        this.live = null;
        this.held = false;
        this.lastTap = null;
      },
      set: (z) => {
        this.zoom = clamp(z, 1, 4);
        return this.updateComplete;
      },
      end: (z) => {
        this.pinching = false;
        this.zoom = clamp(Math.round(z * 4) / 4, 1, 4);
        return this.updateComplete;
      },
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onKey);
    this.removeEventListener('docundo', this.onInnerHistory, true);
    this.removeEventListener('docredo', this.onInnerHistory, true);
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener);
    this.unpinch?.();
    this.unpinch = null;
    this.querySelector<ToContext>('.anim-context')?.hide();
    cancelAnimationFrame(this.raf);
  }
  private onInnerHistory = (e: Event) => {
    if (e.target === this) return;
    e.stopPropagation();
    e.preventDefault();
    this.dispatchEvent(new CustomEvent(e.type, { cancelable: true }));
  };

  /** The motion as drawn: the document's, or the one being dragged. */
  private get anim(): AnimView {
    return this.live ?? this.view;
  }
  /** The shape chosen last, or -1. The scrubber shows its keys, and the sliders its values. */
  get sel(): number {
    return this.sels.length ? this.sels[this.sels.length - 1] : -1;
  }
  private get stageEl(): SVGSVGElement | null {
    return this.querySelector<SVGSVGElement>('svg.anim-stage');
  }
  private get drawEl(): DrawEl | null {
    return this.querySelector<DrawEl>('to-draw-editor');
  }
  /** Focuses the stage, or Draw's canvas in Draw mode. */
  async focusFirst() {
    await this.updateComplete;
    await this.drawEl?.updateComplete;
    if (this.mode === 'draw') this.drawEl?.querySelector<HTMLElement>('.draw-wrap')?.focus({ preventScroll: true });
    else this.focusStage();
  }
  /** The other mode has another stage. */
  protected focusLost() {
    void this.focusFirst();
  }
  private focusStage() {
    this.stageEl?.focus({ preventScroll: true });
  }

  /* ---------- time ---------- */

  seek(frame: number) {
    this.pause();
    this.frame = clamp(Math.round(frame), 0, this.view.frames - 1);
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.frame = Math.min(this.view.frames - 1, Math.round(this.clock));
  }
  /** Plays from the current frame, or from the start when it is the last one. */
  toggle() {
    if (this.playing) return this.pause();
    const from = this.frame >= this.view.frames - 1 ? 0 : this.frame;
    this.playing = true;
    const t0 = performance.now() - (from / this.view.fps) * 1000;
    const tick = () => {
      if (!this.playing) return;
      const at = playhead(this.view.frames, this.view.loop, ((performance.now() - t0) / 1000) * this.view.fps);
      this.clock = at.frame;
      if (at.done) return this.pause();
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  setMode(mode: 'draw' | 'move') {
    this.chosen = true;
    this.pause();
    this.lastTap = null;
    if (mode === this.mode) return;
    // Keep the selection when the mode changes.
    if (mode === 'move') this.sels = this.drawSelection().filter((i) => i < this.view.shapes.length);
    else this.handOver = [...this.sels];
    this.mode = mode;
  }
  private secs(frame: number) {
    return (frame / this.view.fps).toFixed(1);
  }

  /* ---------- Draw mode ---------- */

  private drawSelection(): number[] {
    const d = this.drawEl;
    if (!d) return [];
    if (Array.isArray(d.picked)) return d.picked.slice();
    return typeof d.sel === 'number' && d.sel >= 0 ? [d.sel] : [];
  }
  private handDraw(list: number[]) {
    const d = this.drawEl;
    if (!d) return;
    if (Array.isArray(d.picked)) d.picked = list.slice();
    else d.sel = list.length ? list[list.length - 1] : -1;
  }
  /** A change in Draw mode: puts the changed drawing into this document. Draw's undo steps are kept. */
  private onDrawChange(e: DocChange) {
    e.stopPropagation();
    const drawing = parse(e.detail);
    if (drawing.head.grid) {
      // A motion cannot hold pixel art, so give Draw the old drawing back.
      this.drawGen++;
      this.handOver = [...this.sels];
      this.requestUpdate();
      toast(t('anim-pixel-art-is-made-in'));
      return;
    }
    const before = [...this.sels];
    const after = this.drawSelection();
    const ops = redraw(this.doc, drawing);
    if (!ops.length) return;
    this.edit(ops, e.key && `draw:${e.key}`, { before, after } satisfies Mark);
    this.sels = after;
  }
  /** Edits the shape's words, in Draw mode. */
  editWords(i = this.sel) {
    const s = this.view.shapes[i];
    if (!s) return;
    this.sels = [i];
    this.setMode('draw');
    this.handOver = null;
    // Runs synchronously from the event's own handler, or a phone does not show the keyboard.
    this.performUpdate();
    const d = this.drawEl;
    if (!d) return;
    d.performUpdate?.();
    this.handDraw([i]);
    const wrap = d.querySelector<HTMLElement>('.draw-wrap');
    wrap?.focus({ preventScroll: true });
    wrap?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, composed: true }));
  }

  /* ---------- the chosen shapes ---------- */

  /** An edit in Move mode. It records the chosen shapes before and after, for undo. */
  act(ops: Op[], key?: string, after: number[] = this.sels) {
    this.lastTap = null;
    if (!ops.length) return;
    this.edit(ops, key, { before: [...this.sels], after: [...after] } satisfies Mark);
    this.sels = after;
  }
  /**
   * The frame that a move sets a key at: the current one. At the start, when no chosen shape has a key yet, it is the
   * last frame, so that a first drag makes a motion from where the shape was drawn to where it is dropped.
   */
  private goal(): number {
    const { keys, frames } = this.view;
    return this.frame === 0 && this.sels.every((i) => !keys[i]?.length) ? frames - 1 : this.frame;
  }
  /**
   * Sets a key for each chosen shape at the current frame. `change` is the same for all, or a function of the shape's
   * state. Changes with the same `burst` are one undo step. All but a change of depth use `goal`.
   */
  key(change: Partial<AnimKey> | ((at: AnimKey, i: number) => Partial<AnimKey>) = {}, burst?: string) {
    if (!this.sels.length) return;
    if (burst && burst !== 'z') this.frame = this.goal();
    const v = this.view;
    const list = this.sels.map((i) => {
      const at = stateAt(v, i, this.frame);
      return { i, key: { ...at, ...(typeof change === 'function' ? change(at, i) : change), t: this.frame } };
    });
    this.act(withKeys(this.doc, list), burst && `${burst}:${this.sels.join(',')}:${this.frame}`);
  }
  toggleFx(letter: string) {
    const on = stateAt(this.view, this.sel, this.frame).fx.includes(letter);
    this.key((at) => ({ fx: on ? at.fx.replace(letter, '') : at.fx.includes(letter) ? at.fx : at.fx + letter }));
  }
  /** Moves the chosen shapes, within the stage. */
  nudge(x: number, y: number) {
    const v = this.view;
    this.key((at, i) => {
      const [x0, x1, y0, y1] = room(v, i);
      return { dx: clamp(at.dx + x, Math.min(x0, at.dx), Math.max(x1, at.dx)), dy: clamp(at.dy + y, Math.min(y0, at.dy), Math.max(y1, at.dy)) };
    }, 'nudge');
  }
  /** Resizes the chosen shapes by a tenth. */
  grow(by: number) {
    this.key((at) => ({ s: clamp(Math.round((at.s + by) * 10) / 10, 0.2, 4) }), 'size');
  }
  removeKeyHere() {
    let doc = this.doc;
    const ops: Op[] = [];
    for (const i of this.sels) {
      const step = removeKey(doc, i, this.frame);
      ops.push(...step);
      doc = applyAll(doc, step);
    }
    this.act(ops);
  }
  removeSel() {
    if (!this.sels.length) return;
    this.act(removeShapes(this.doc, this.sels), undefined, []);
  }
  duplicateSel() {
    const { ops, sel } = duplicateShapes(this.doc, this.sels);
    this.act(ops, undefined, sel);
  }
  selectAll() {
    this.sels = this.view.shapes.map((_, i) => i);
  }

  /* ---------- the clipboard ---------- */

  /** The chosen shapes with their keys, as TLO and as the suite's HTML. Null when nothing can be copied. */
  private clip(): { text: string; html: string } | null {
    const m = this.sels.length ? motionOf(this.doc, this.sels) : null;
    return m ? (copied = { text: write(m), html: docToHtml(m.blocks) }) : null;
  }
  /**
   * Pastes shapes from a motion or a drawing beside the originals with their keys, or words as a text in the middle.
   */
  private pasteData(text: string, html = '') {
    const tlo = clipText({ text, html });
    let doc = tlo.trim() ? parse(tlo.replace(/\r\n?/g, '\n')) : null;
    if (!doc && html.includes(GENERATOR)) doc = { head: {}, blocks: htmlToBlocks(html) };
    if (!doc) return;
    let { ops, sel } = pasteMotion(this.doc, doc);
    if (!ops.length) {
      const words = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .join(' | ');
      if (!words) return;
      const s: Shape = { k: 't', x: Math.round((W / 2 - 80) / GRID) * GRID, y: Math.round((H / 2 - 16) / GRID) * GRID, w: 160, h: 32, f: 0, text: words };
      ({ ops, sel } = pasteMotion(this.doc, { head: {}, blocks: [shapesTable([s])] }));
    }
    this.act(ops, undefined, sel);
  }
  /** Copy, cut and paste while the stage has the focus. */
  private onClipboard = (e: ClipboardEvent) => {
    const stage = this.stageEl;
    if (this.mode !== 'move' || !stage || document.activeElement !== stage) return;
    // The browser's event came after the timer had already handled the key.
    const press = this.press;
    if (press && press.clip === e.type && performance.now() - press.at < 2000) {
      if (press.done && e.type === 'paste') return void e.preventDefault();
      press.done = true;
    }
    const dt = e.clipboardData;
    if (e.type === 'paste') {
      e.preventDefault();
      const { text, html } = pasted(dt);
      return this.pasteData(text, html);
    }
    const c = this.clip();
    if (!c || !dt) return;
    e.preventDefault();
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') this.removeSel();
  };
  /** The bar's Copy and Cut: writes to the system clipboard and to `copied`. */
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
    if (text) this.pasteData(text);
  }

  /* ---------- keys ---------- */

  /** The stage's keys in Move mode (commands.ts). In Draw mode the Draw editor handles the keys. */
  private onKey = (e: KeyboardEvent) => {
    if (this.mode !== 'move' || e.defaultPrevented || e.isComposing) return;
    const at = e.composedPath()[0] as Element;
    if (!at?.closest?.('svg.anim-stage')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.altKey && !e.shiftKey && (k === 'c' || k === 'x' || k === 'v')) {
      const clip = ({ c: 'copy', x: 'cut', v: 'paste' } as const)[k];
      if (!this.sels.length && clip !== 'paste') return;
      // Let the browser send its clipboard event. If none comes, the timer does the work.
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
    runKey(e, COMMANDS, this);
  };
  /**
   * The arrows: move the chosen shapes (Shift by five times as much) or resize them with Mod. With none chosen, Left
   * and Right step a frame.
   */
  arrowKey(e: KeyboardEvent): boolean {
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const mod = e.metaKey || e.ctrlKey;
    const any = this.sels.length > 0;
    if (!arrow) return false;
    if (any && mod) this.grow(arrow[0] + -arrow[1] > 0 ? 0.1 : -0.1);
    else if (any) this.nudge(arrow[0] * GRID * (e.shiftKey ? 5 : 1), arrow[1] * GRID * (e.shiftKey ? 5 : 1));
    else if (arrow[0] && !mod && !e.shiftKey) this.seek(this.frame + arrow[0]);
    else return false;
    return true;
  }
  /** Escape stops playing. Pressed again, it clears the selection. */
  stepOut(): boolean {
    if (this.playing) this.pause();
    else if (this.sels.length) this.sels = [];
    else return false;
    return true;
  }

  /* ---------- the stage ---------- */

  /** The pointer in stage units. The picture is centered in the stage's box, which can be wider than it. */
  private point(e: PointerEvent): [number, number] {
    const m = this.stageEl?.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  /** CSS px per stage unit. */
  private scale(): number {
    return this.stageEl?.getScreenCTM()?.a || 1;
  }
  /** The chosen shapes' box on the screen, for the bar under them. */
  private selRect(): DOMRect | null {
    const rects = [...this.querySelectorAll('.anim-stage .hit.sel > rect')].map((r) => r.getBoundingClientRect());
    if (!rects.length) return null;
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    return new DOMRect(left, top, Math.max(...rects.map((r) => r.right)) - left, Math.max(...rects.map((r) => r.bottom)) - top);
  }
  private onDown(e: PointerEvent) {
    if (e.button !== 0 || this.pinching || this.readOnly) return;
    const target = e.target as Element;
    const idx = target.closest('[data-idx]')?.getAttribute('data-idx');
    const corner = target.closest('[data-corner]')?.getAttribute('data-corner');
    const handle = !!target.closest('[data-handle]');
    this.pause();
    this.focusStage();
    const one = this.sels.length === 1 ? this.sel : -1;
    const [x, y] = this.point(e);
    if (one >= 0 && (corner != null || handle)) {
      e.preventDefault();
      if (corner != null) this.drag = { mode: 'corner', i: one, corner: +corner, ops: [] };
      else {
        // The size handle: the size follows the pointer's distance from the shape's center.
        const s = this.view.shapes[one];
        const at = stateAt(this.view, one, this.frame);
        const [bx, by, bw, bh] = bounds(s, this.view.shapes);
        const [cx, cy] = [bx + bw / 2 + at.dx, by + bh / 2 + at.dy];
        this.drag = { mode: 'size', i: one, cx, cy, d0: Math.max(1, Math.hypot(x - cx, y - cy)), s0: at.s, ops: [] };
      }
      this.held = true;
      this.stageEl?.setPointerCapture(e.pointerId);
      return;
    }
    if (idx == null) {
      this.sels = [];
      this.lastTap = null;
      return;
    }
    e.preventDefault();
    const i = parseInt(idx, 10);
    // Shift+tap adds a shape to the selection or removes it.
    if (e.shiftKey) {
      this.sels = this.sels.includes(i) ? this.sels.filter((j) => j !== i) : [...this.sels, i];
      this.lastTap = null;
      if (!this.sels.includes(i)) return;
    } else if (!this.sels.includes(i)) this.sels = [i];
    else this.sels = [...this.sels.filter((j) => j !== i), i];
    const from = this.sels.map((j) => {
      const at = stateAt(this.view, j, this.frame);
      return { i: j, dx: at.dx, dy: at.dy };
    });
    this.drag = { mode: 'move', from, x, y, ops: [], tap: e.shiftKey ? undefined : { i, cx: e.clientX, cy: e.clientY } };
    this.held = true;
    this.stageEl?.setPointerCapture(e.pointerId);
  }
  private onMove(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    // A tap becomes a drag only after a few px, because a finger trembles.
    if (d.mode === 'move' && d.tap) {
      if (Math.hypot(e.clientX - d.tap.cx, e.clientY - d.tap.cy) < 4) return;
      d.tap = undefined;
    }
    this.frame = this.goal();
    const [x, y] = this.point(e);
    const v = this.view;
    let list: { i: number; key: AnimKey }[];
    if (d.mode === 'corner') {
      // The corner in hundredths of the shape's box, as drawn, without its offset.
      const s = v.shapes[d.i];
      const at = stateAt(v, d.i, this.frame);
      const pts = (at.pts ?? s.pts ?? []).slice();
      pts[2 * d.corner] = Math.round(((x - at.dx - s.x) / s.w) * 100);
      pts[2 * d.corner + 1] = Math.round(((y - at.dy - s.y) / s.h) * 100);
      list = [{ i: d.i, key: { ...at, pts, t: this.frame } }];
    } else if (d.mode === 'size') {
      const at = stateAt(v, d.i, this.frame);
      list = [{ i: d.i, key: { ...at, s: clamp(Math.round(((d.s0 * Math.hypot(x - d.cx, y - d.cy)) / d.d0) * 10) / 10, 0.2, 4), t: this.frame } }];
    } else list = d.from.map((f) => ({ i: f.i, key: { ...stateAt(v, f.i, this.frame), dx: Math.round(f.dx + x - d.x), dy: Math.round(f.dy + y - d.y), t: this.frame } }));
    // `withKeys` also adds a key at the start for a shape that had none.
    d.ops = withKeys(this.doc, list);
    this.live = readAnim(applyAll(this.doc, d.ops));
  }
  private onUp(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    this.live = null;
    this.held = false;
    if (d?.ops.length) {
      this.lastTap = null;
      return this.act(d.ops);
    }
    // Two taps on one shape edit its words, in the tap's own handler.
    if (d?.mode !== 'move' || !d.tap || e.type !== 'pointerup') return void (this.lastTap = null);
    const i = d.tap.i;
    const twice = this.lastTap?.i === i && e.timeStamp - this.lastTap.at < TWICE_MS;
    this.lastTap = twice ? null : { i, at: e.timeStamp };
    if (twice && this.sels.length === 1 && !isLink(this.view.shapes[i].k)) this.editWords(i);
  }
  private onWheel(e: WheelEvent) {
    // Mod and the wheel zoom, and so does a trackpad's pinch. The wheel alone scrolls.
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.zoom = clamp(Math.round((this.zoom - Math.sign(e.deltaY) * 0.25) * 4) / 4, 1, 4);
  }

  /* ---------- the frames ---------- */

  /** Copies the current frame after itself and goes to the copy. */
  duplicateFrame() {
    const ops = duplicateFrame(this.doc, this.frame);
    if (!ops.length) return;
    this.act(ops);
    this.frame++;
  }
  /** Removes the current frame. */
  removeFrame() {
    this.act(removeFrame(this.doc, this.frame));
  }
  /** Moves the current frame a frame earlier or later. */
  moveFrame(by: -1 | 1) {
    const to = this.frame + by;
    if (to < 0 || to >= this.view.frames) return;
    // When the two frames look the same nothing is written, but the current frame still moves.
    this.act(moveFrame(this.doc, this.frame, by));
    this.frame = to;
  }
  /** Scrolls the strip, and not the column, to the current frame. */
  private showFrame() {
    const strip = this.querySelector<HTMLElement>('.anim-thumbs');
    const on = strip?.querySelector<HTMLElement>('.anim-frame.on');
    if (!strip || !on) return;
    const [l, r] = [on.offsetLeft - strip.offsetLeft, on.offsetLeft - strip.offsetLeft + on.offsetWidth];
    if (l < strip.scrollLeft) strip.scrollLeft = l;
    else if (r > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = r - strip.clientWidth;
  }

  /* ---------- settings ---------- */

  /** Opens Settings: the length, the speed and the repeat. */
  openSettings() {
    this.pause();
    void this.querySelector<ToDialog>('to-dialog.anim-settings')?.show();
  }
  /** Applies a number typed for the length or the speed, within its limits. */
  private setNumber(which: 'frames' | 'fps', input: HTMLInputElement) {
    const n = Math.round(parseFloat(input.value));
    const { frames, fps } = this.view;
    const ops = Number.isFinite(n) ? setLength(this.doc, which === 'frames' ? n : frames, which === 'fps' ? n : fps) : [];
    if (ops.length) this.act(ops);
    // Show the value in use, in case the typed one was refused.
    input.value = String(which === 'frames' ? this.view.frames : this.view.fps);
  }
  /** The bar under the chosen shapes (commands.ts). */
  private contextItems(): ContextEntry[] {
    return this.sels.length ? (contextOf(COMMANDS, this) as ContextEntry[]) : [];
  }

  /* ---------- drawing ---------- */

  render() {
    // Read-only, the Draw editor inside is read-only too, and neither has a bar.
    return html`${
      this.mode === 'draw'
        ? keyed(this.drawGen, html`<to-draw-editor class="anim-draw" data-shapes ?readonly=${this.readOnly} .value=${write(drawingOf(this.doc))} @docchange=${this.onDrawChange}></to-draw-editor>`)
        : html`${this.readOnly ? nothing : this.renderBar()} ${this.renderStage()}${this.renderTime()}${this.renderProps()}
            <to-context class="anim-context" .label=${t('anim-shapes-in-hand')} .items=${this.contextItems()}></to-context>
            ${this.renderSettings()}`
    }
      ${this.renderRow()}`;
  }

  private hint(): string {
    if (this.mode === 'draw') return t('anim-draw-shapes-move-sets-them');
    if (!this.view.shapes.length) return t('anim-nothing-here-yet-draw-something');
    if (this.sel < 0) return t('anim-tap-shape-then-drag-it');
    return t('anim-drag-it-to-where-it', { s: this.secs(this.goal()) });
  }

  private renderBar() {
    return html`<to-bar class="anim-bar">
      ${cmdTool(own('play'), this, { icon: this.playing ? Pause : Play })} ${cmdTool(own('settings'), this)} ${this.undoTools()}
    </to-bar>`;
  }

  /** The row above the bar: Draw and Move, and a hint for the mode. */
  private renderRow() {
    return html`<div class="anim-row">
      <span class="anim-modes" role="group" aria-label=${t('anim-mode')}>${cmdBtn(own('draw'), this, { keep: false })}${cmdBtn(own('move'), this, { keep: false })}</span>
      <p class="anim-hint" aria-live="polite">${this.hint()}</p>
    </div>`;
  }
  private renderStage() {
    const a = this.anim;
    const now = this.playing ? this.clock : this.frame;
    const one = this.sels.length === 1 ? this.sel : -1;
    // A corner's target in stage units: 44px for a finger, and its drawn size for a mouse.
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const reach = (drawn: number) => (coarse ? Math.max(drawn, FINGER / 2 / this.scale()) : drawn);
    return html`<div class="anim-wrap" data-spatial @wheel=${this.onWheel}>
      <svg class="anim-stage ${this.held ? 'held' : ''}" style=${this.zoom === 1 ? '' : `width:${this.zoom * 100}%;max-height:none;max-width:none`} viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="application" aria-label=${t('anim-stage-alt-arrow-keys-move', { alt: altOf(a) })} tabindex="0"
        @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp}>
        ${unsafeSVG(frameSvg(a, now, THEME))}
        ${
          this.playing
            ? nothing
            : a.shapes.map((s, i) => {
                const [x, y, w, h] = bounds(s, a.shapes);
                const k = stateAt(a, i, now);
                const chosen = this.sels.includes(i);
                const pts = isDrawn(s.k) && i === one ? (k.pts ?? s.pts ?? []) : [];
                const sized = i === one && !isLink(s.k);
                return svg`<g class="hit ${chosen ? 'sel' : ''}" data-idx=${i} transform=${transformOf(s, a.shapes, k, now)}><rect x=${x - 6} y=${y - 6} width=${w + 12} height=${h + 12} rx="4" transform=${turnOf(s) || nothing} />
                ${sized ? svg`<g class="handle" data-handle="1"><circle class="reach" cx=${x + w + 6} cy=${y + h + 6} r=${reach(8)} /><rect x=${x + w} y=${y + h} width="12" height="12" /></g>` : nothing}
                ${Array.from({ length: Math.floor(pts.length / 2) }, (_, c) => {
                  const [cx, cy] = [s.x + (pts[2 * c] / 100) * s.w, s.y + (pts[2 * c + 1] / 100) * s.h];
                  return svg`<g class="corner" data-corner=${c}><circle class="reach" cx=${cx} cy=${cy} r=${reach(7)} /><circle class="dot" cx=${cx} cy=${cy} r="7" /></g>`;
                })}</g>`;
              })
        }
      </svg>
    </div>`;
  }

  private renderProps() {
    if (this.sel < 0 || !this.view.shapes[this.sel]) return nothing;
    const at = stateAt(this.anim, this.sel, this.frame);
    // Each slider's tooltip says what it does.
    const slider = (label: string, tip: string, field: 'z' | 's' | 'r' | 'u', min: number, max: number, step: number, shown: string) =>
      html`<label class="anim-slider anim-${field}" title=${tip}><span>${label} <b>${shown}</b></span>
        <input type="range" min=${min} max=${max} step=${step} aria-description=${tip} .value=${String(at[field] ?? 0)} @input=${(e: Event) => this.key({ [field]: parseFloat((e.target as HTMLInputElement).value) }, field)} /></label>`;
    return html`<div class="anim-props">
      ${slider(t('anim-depth'), t('anim-which-shape-is-in-front'), 'z', -MAX_Z, MAX_Z, 1, `${Math.round(at.z)}`)}
      ${slider(t('common-size'), t('anim-how-large-shape-is-drawn'), 's', 0.2, 4, 0.1, `${at.s.toFixed(1)}×`)}
      ${slider(t('anim-spin'), t('anim-turns-shape-around-in-plane'), 'r', -360, 360, 1, `${Math.round(at.r)}°`)}
      ${slider(t('anim-turn'), t('anim-turns-shape-about-its-upright'), 'u', -360, 360, 1, `${Math.round(at.u ?? 0)}°`)}
      <to-menu class="anim-fx" keep .label=${labelOf(own('fx'), this)} .icon=${Sparkles} caret .items=${drawnIn(COMMANDS, 'menu:fx', this)}></to-menu>
    </div>`;
  }

  /** The Settings sheet: the frames, the frames per second, the repeat, and the length in seconds. */
  private renderSettings() {
    const { frames, fps, loop } = this.view;
    const field = (which: 'frames' | 'fps', label: string, value: number, min: number, max: number) =>
      html`<label class="anim-field anim-${which}"><span>${label}</span><input type="number" inputmode="numeric" min=${min} max=${max} step="1" .value=${live(String(value))}
        @change=${(e: Event) => this.setNumber(which, e.target as HTMLInputElement)}
        @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && !e.isComposing && (e.preventDefault(), this.setNumber(which, e.target as HTMLInputElement))} /></label>`;
    return html`<to-dialog class="anim-settings" heading=${t('anim-length-speed-and-repeat')} .body=${html`<div class="anim-length">
      ${field('frames', t('anim-frames'), frames, MIN_FRAMES, MAX_FRAMES)} ${field('fps', t('anim-frames-second'), fps, MIN_FPS, MAX_FPS)}
      <to-menu class="anim-loop" .label=${loopName(loop)} .icon=${Repeat} caret .items=${drawnIn(COMMANDS, 'menu:loop', this)}></to-menu>
      <p class="anim-secs to-hint" aria-live="polite">${t('anim-s-s', { s: (frames / fps).toFixed(1) })}</p>
    </div>`}></to-dialog>`;
  }

  /** A thumbnail of each frame, drawn again when the document changes. */
  private thumbnails() {
    const v = this.view;
    if (this.thumbs?.of !== v) this.thumbs = { of: v, list: Array.from({ length: v.frames }, (_, at) => ({ at, svg: frameSvg(v, at, THEME) })) };
    return this.thumbs.list;
  }

  /**
   * The filmstrip, with the current frame's menu, and the scrubber, with the last chosen shape's keys and the time.
   */
  private renderTime() {
    const { frames, fps } = this.view;
    const shown = this.playing ? Math.floor(this.clock) : this.frame;
    const keys = this.view.keys[this.sel] ?? [];
    // Tapping a frame or a key keeps the focus on the stage.
    const keep = (e: Event) => e.preventDefault();
    return html`<div class="anim-time">
      <div class="anim-strip">
        <div class="anim-thumbs" role="group" aria-label=${t('anim-moments')}>
          ${this.thumbnails().map(
            (
              m,
            ) => html`<button type="button" class="anim-frame ${m.at === shown ? 'on' : ''}" aria-label=${t('anim-frame-n-s-s', { n: m.at + 1, s: this.secs(m.at) })} aria-pressed=${String(m.at === shown)} @mousedown=${keep} @click=${() => this.seek(m.at)}>
              <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${unsafeSVG(m.svg)}</svg><span class="anim-n" aria-hidden="true">${m.at + 1}</span>
            </button>`,
          )}
        </div>
        ${cmdMenu(own('frame'), this, COMMANDS, 'anim-frame-menu')}
      </div>
      <div class="anim-scrub">
        <div class="anim-track">
          <input type="range" aria-label=${t('anim-time')} min="0" max=${frames - 1} step="1" .value=${String(shown)} @input=${(e: Event) => this.seek(parseInt((e.target as HTMLInputElement).value, 10))} />
          <div class="anim-keys">
            ${keys.map((k) => html`<button type="button" class=${k.t === this.frame && !this.playing ? 'key on' : 'key'} style="left:${(k.t / Math.max(1, frames - 1)) * 100}%" aria-label=${t('anim-key-at-s-s', { s: this.secs(k.t) })} @mousedown=${keep} @click=${() => this.seek(k.t)}></button>`)}
          </div>
        </div>
        <span class="anim-clock">${t('anim-now-s-of-all-s', { now: this.secs(shown), all: (frames / fps).toFixed(1) })}</span>
      </div>
    </div>`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToAnimEditor);
