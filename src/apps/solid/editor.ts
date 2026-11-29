/**
 * <to-solid-editor>: a very small 3D editor. Solids are added from Add ▾ or by a letter, on top of the one in hand or
 * beside the rest; a drag on a solid moves it across the floor (Alt lifts it), snapping to half the grid; a drag on
 * empty space turns the camera round the model; Size and place says a solid's numbers exactly. The picture is
 * view.ts's, every face marked with its solid so a tap finds it. Every change is operations on the document's
 * table and head (model.ts).
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { cmdMenu, cmdTool } from '../../kit/ui/bar.ts';
import { runKey } from '../../kit/core/commands.ts';
import COMMANDS, { CANVAS_KEYS, own } from './commands.ts';
import { DocElement, type Entry } from '../../kit/core/element.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import { toast } from '../../kit/core/say.ts';
import { applyAll, parse, write, type Doc, type Op } from '../../doc/index.ts';
import {
  H,
  W,
  addSolids,
  axesOf,
  boundsOf,
  changeSolids,
  describeSolids,
  duplicateSolids,
  growSolids,
  lensOf,
  moveSolids,
  norm,
  num,
  placeFor,
  readSolids,
  removeSolids,
  setHead,
  setSolids,
  setView,
  solidsTable,
  turnSolids,
  type Color,
  type Lens,
  type ShapeKind,
  type Solid,
  type SolidView,
  type V3,
} from './model.ts';
import { facesOf, floorSvg, tagsSvg } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/menu.ts';
import '../../kit/ui/dialog.ts';
import './style.css';

export const tag = 'to-solid-editor';

type Drag = { mode: 'orbit'; from: [number, number]; az: number; el: number; moved: boolean } | { mode: 'move'; from: [number, number]; lift: boolean; moved: boolean };
interface Sel {
  before: number[];
  after: number[];
}

let copied: string | null = null;

export class ToSolidEditor extends DocElement<SolidView> {
  static properties: PropertyDeclarations = { picked: { state: true }, drag: { state: true }, live: { state: true }, cam: { state: true }, draft: { state: true } };
  declare picked: number[];
  declare drag: Drag | null;
  /** The document while a solid is dragged: written when the pointer lifts. */
  declare live: Doc | null;
  /** The camera while it is turned by a drag. */
  declare cam: { az: number; el: number } | null;
  /** Size and place's fields while it is open. */
  declare draft: Record<string, string> | null;
  /** The lens the drag began with: the picture holds still under the pointer. */
  private held: Lens | null = null;

  constructor() {
    super();
    this.picked = [];
    this.drag = null;
    this.live = null;
    this.cam = null;
    this.draft = null;
  }
  protected read(doc: Doc): SolidView {
    return readSolids(doc);
  }
  protected undone(entry: Entry, redo: boolean) {
    this.live = null;
    this.drag = null;
    const sel = entry.mark as Sel | undefined;
    const n = this.view.solids.length;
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
    this.querySelector<HTMLElement>('.solid-wrap')?.focus({ preventScroll: true });
  }

  /** The model as shown: the drag's, with the camera as it is being turned. */
  get shown(): SolidView {
    const v = this.live ? readSolids(this.live) : this.view;
    return this.cam ? { ...v, camera: { ...v.camera, az: this.cam.az, el: this.cam.el } } : v;
  }
  get lens(): Lens {
    return this.held ?? lensOf(this.shown);
  }
  get chosen(): number[] {
    const n = this.shown.solids.length;
    return this.picked.filter((i) => i >= 0 && i < n);
  }

  /* ---------- edits ---------- */

  private change(ops: Op[], after: number[] = this.chosen, key?: string) {
    if (!ops.length) return;
    this.edit(ops, key, { before: this.chosen, after } satisfies Sel);
    this.picked = after;
  }
  add(k: ShapeKind) {
    const v = this.view;
    const s = placeFor(v, k, this.chosen.length === 1 ? this.chosen[0] : -1);
    this.change(addSolids(this.doc, [s]), [v.solids.length]);
  }
  /** The labels of the solids in hand shown on the picture, or hidden when they all show already. */
  toggleTag() {
    const on = !this.chosen.every((i) => this.view.solids[i].tag);
    this.change(changeSolids(this.doc, this.chosen, (s) => ({ ...s, tag: on || undefined })));
  }
  recolor(color: Color | undefined) {
    this.change(changeSolids(this.doc, this.chosen, (s) => ({ ...s, color })));
  }
  removeSel() {
    this.change(removeSolids(this.doc, this.chosen), []);
  }
  duplicateSel() {
    const { ops, now } = duplicateSolids(this.doc, this.chosen);
    this.change(ops, now);
  }
  chooseAll() {
    this.picked = this.view.solids.map((_, i) => i);
  }
  stepOut(): boolean {
    if (!this.chosen.length) return false;
    this.picked = [];
    return true;
  }
  turnBy(deg: number) {
    this.change(turnSolids(this.doc, this.chosen, deg), this.chosen, `turn:${this.chosen.join(',')}`);
  }
  setHeadKey(key: string, value: string | undefined) {
    this.change(setHead(this.doc, key, value));
  }
  orbitBy(daz: number, del: number) {
    const c = this.view.camera;
    this.lookFrom(c.az + daz, c.el + del);
  }
  lookFrom(az: number, el: number) {
    this.change(setView(this.doc, az, el), this.chosen, 'view');
  }

  /**
   * The world's direction that an arrow means on screen: of x and y on the floor, the one whose picture points most
   * that way (so Right moves a solid to the right as it is seen, whichever side the camera is on).
   */
  private floorStep(dx: number, dy: number): V3 {
    const { right, up } = axesOf(this.view.camera);
    const cands: V3[] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
    ];
    const score = (c: V3) => (c[0] * right[0] + c[1] * right[1]) * dx + (c[0] * up[0] + c[1] * up[1]) * dy;
    return cands.reduce((a, b) => (score(b) > score(a) ? b : a));
  }
  moveKey(e: KeyboardEvent, grow: boolean): boolean {
    const g = this.view.grid;
    let d: V3 | null = null;
    if (e.key === 'PageUp' || e.key === 'PageDown') d = [0, 0, e.key === 'PageUp' ? 1 : -1];
    else {
      const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key] ?? [0, 0];
      if (dx || dy) d = this.floorStep(dx, dy);
    }
    if (!d) return false;
    // Half a step of the grid: a solid moves by it, or grows by it along the axis the key points (shrinks against it).
    const step: V3 = [(d[0] * g) / 2, (d[1] * g) / 2, (d[2] * g) / 2];
    if (grow) this.change(growSolids(this.doc, this.chosen, step), this.chosen, `grow:${this.chosen.join(',')}`);
    else this.change(moveSolids(this.doc, this.chosen, step), this.chosen, `move:${this.chosen.join(',')}`);
    return true;
  }

  /* ---------- the pointer ---------- */

  private at(e: PointerEvent): [number, number] {
    const box = this.querySelector('svg.solid-canvas')!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * W, ((e.clientY - box.top) / box.height) * H];
  }
  private onDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    const el = e.currentTarget as SVGSVGElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser does not know (a test's) is not held.
    }
    this.focusCanvas();
    const hit = (e.target as Element).closest?.('[data-i]');
    const i = hit ? Number(hit.getAttribute('data-i')) : -1;
    const from = this.at(e);
    this.held = lensOf(this.view);
    if (i >= 0) {
      if (e.shiftKey) this.picked = this.chosen.includes(i) ? this.chosen.filter((j) => j !== i) : [...this.chosen, i];
      else if (!this.chosen.includes(i)) this.picked = [i];
      this.drag = { mode: 'move', from, lift: e.altKey, moved: false };
    } else {
      const c = this.view.camera;
      this.drag = { mode: 'orbit', from, az: c.az, el: c.el, moved: false };
    }
  };
  private onMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    const p = this.at(e);
    const [dx, dy] = [p[0] - d.from[0], p[1] - d.from[1]];
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    if (d.mode === 'orbit') {
      this.held = null;
      this.cam = { az: d.az - dx * 0.5, el: Math.max(0, Math.min(89, d.el + dy * 0.4)) };
      return;
    }
    const lens = this.held ?? lensOf(this.view);
    const c = this.view.camera;
    const a = (c.az * Math.PI) / 180;
    const el = (c.el * Math.PI) / 180;
    const k = lens.scale;
    let move: V3;
    if (d.lift || e.altKey) move = [0, 0, -dy / (k * Math.max(0.2, Math.cos(el)))];
    else {
      // The screen's right is the camera's right on the floor; up on the screen is away from it, foreshortened.
      const ax = dx / k;
      const ay = -dy / (k * Math.max(0.2, Math.sin(el)));
      move = [ax * Math.cos(a) - ay * Math.sin(a), ax * Math.sin(a) + ay * Math.cos(a), 0];
    }
    // The first solid in hand lands on half a step of the grid; the others go with it.
    const first = this.view.solids[this.chosen[0]];
    if (first) {
      const g = this.view.grid / 2;
      const want = first.at.map((n, i) => Math.round((n + move[i]) / g) * g) as V3;
      move = [want[0] - first.at[0], want[1] - first.at[1], Math.max(0, want[2]) - first.at[2]];
    }
    this.live = applyAll(this.doc, moveSolids(this.doc, this.chosen, move));
  };
  private onUp = () => {
    const d = this.drag;
    this.drag = null;
    const live = this.live;
    this.live = null;
    this.held = null;
    if (!d) return;
    if (d.mode === 'orbit') {
      const cam = this.cam;
      this.cam = null;
      if (!d.moved) return void (this.picked = []);
      if (cam) this.lookFrom(cam.az, cam.el);
      return;
    }
    if (live) {
      const now = readSolids(live).solids;
      this.change(
        setSolids(
          this.doc,
          now.map((s, i) => [i, s] as [number, Solid]).filter(([i]) => this.chosen.includes(i)),
        ),
      );
    }
  };

  /* ---------- size and place ---------- */

  openPlace() {
    const s = this.view.solids[this.chosen[0]];
    if (!s || this.chosen.length !== 1) return;
    this.draft = { x: num(s.at[0]), y: num(s.at[1]), z: num(s.at[2]), w: num(s.size[0]), d: num(s.size[1]), h: num(s.size[2]), turn: String(s.turn[2]), label: s.text };
    void this.updateComplete.then(() => this.querySelector<ToDialog>('.solid-place-dialog')?.show());
  }
  private savePlace() {
    const f = this.draft;
    const i = this.chosen[0];
    const s = this.view.solids[i];
    if (!f || !s) return;
    const n = (v: string, was: number) => (isFinite(parseFloat(v)) ? parseFloat(v) : was);
    const next: Solid = {
      ...s,
      at: [n(f.x, s.at[0]), n(f.y, s.at[1]), Math.max(0, n(f.z, s.at[2]))],
      size: [Math.max(0.01, Math.abs(n(f.w, s.size[0]))), Math.max(0.01, Math.abs(n(f.d, s.size[1]))), Math.max(0.01, Math.abs(n(f.h, s.size[2])))],
      turn: [s.turn[0], s.turn[1], norm(n(f.turn, s.turn[2]))],
      text: f.label.replace(/\s+/g, ' ').trim(),
    };
    this.change(setSolids(this.doc, [[i, next]]));
    this.querySelector<ToDialog>('.solid-place-dialog')?.close();
  }

  /* ---------- the clipboard ---------- */

  copyOut(cut: boolean) {
    const solids = this.chosen.map((i) => this.view.solids[i]);
    if (!solids.length) return;
    copied = write({ head: {}, blocks: [solidsTable(solids)] });
    void navigator.clipboard?.writeText(copied).catch(() => undefined);
    if (cut) this.removeSel();
  }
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
  takeText(text: string): boolean {
    const solids = readSolids(parse(text.replace(/\r\n?/g, '\n'))).solids;
    if (!solids.length) return (toast(t('solid-nothing-to-paste')), false);
    const n = this.view.solids.length;
    this.change(
      addSolids(this.doc, solids),
      solids.map((_, j) => n + j),
    );
    return true;
  }
  private onClipboard = (e: ClipboardEvent) => {
    const at = document.activeElement;
    if (!at || !this.contains(at) || !at.classList.contains('solid-wrap')) return;
    if (e.type === 'paste') {
      e.preventDefault();
      this.takeText(e.clipboardData?.getData('text/plain') ?? '');
      return;
    }
    const solids = this.chosen.map((i) => this.view.solids[i]);
    if (!solids.length) return;
    e.preventDefault();
    copied = write({ head: {}, blocks: [solidsTable(solids)] });
    e.clipboardData?.setData('text/plain', copied);
    if (e.type === 'cut') this.removeSel();
  };

  private onKey = (e: KeyboardEvent) => {
    const at = e.composedPath()[0] as HTMLElement;
    if (e.defaultPrevented || !at.classList?.contains('solid-wrap')) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && ['c', 'x', 'v'].includes(e.key.toLowerCase())) return;
    runKey(e, CANVAS_KEYS, this);
  };

  /* ---------- drawing it ---------- */

  render() {
    return html`${this.renderBar()}
      <p class="solid-hint to-hint">${this.chosen.length ? t('solid-n-chosen-hint', { n: this.chosen.length }) : t('solid-hint')}</p>
      ${this.renderCanvas()} ${this.renderPlace()}`;
  }
  private renderBar() {
    return html`<to-bar class="solid-bar">
      ${cmdMenu(own('add'), this, COMMANDS, 'solid-add')} ${cmdMenu(own('color'), this, COMMANDS, 'solid-color')} ${cmdTool(own('place'), this)}
      ${cmdMenu(own('view'), this, COMMANDS, 'solid-view')} ${cmdMenu(own('arrange'), this, COMMANDS, 'solid-arrange')} ${this.undoTools()}
    </to-bar>`;
  }
  private renderCanvas() {
    const v = this.shown;
    const lens = this.lens;
    const faces = facesOf(v, lens, 20);
    const chosen = new Set(this.chosen);
    // Each chosen solid's box, its twelve edges in the accent colour.
    const boxes = [...chosen].map((i) => {
      const s = v.solids[i];
      if (!s) return nothing;
      const [lo, hi] = boundsOf(s);
      const c = (k: number): V3 => [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]];
      const edges = [
        [0, 1],
        [1, 3],
        [3, 2],
        [2, 0],
        [4, 5],
        [5, 7],
        [7, 6],
        [6, 4],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ];
      const d = edges
        .map(([a, b]) => {
          const [p, q] = [lens.px(c(a)), lens.px(c(b))];
          return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
        })
        .join('');
      return svg`<path d=${d} fill="none" stroke="var(--to-accent)" stroke-width="1.5" stroke-dasharray="5 3" pointer-events="none"/>`;
    });
    return html`<div class="solid-wrap" tabindex="0" role="application" aria-label=${t('solid-canvas-label')} aria-describedby="solid-said">
      <svg class="solid-canvas ${this.drag ? 'held' : ''}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label=${v.alt || describeSolids(v)}
        @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onUp} @dblclick=${() => this.openPlace()}>
        ${unsafeSVG(floorSvg(v, lens, 'var(--to-border)', 'var(--to-ink)'))}
        ${faces.map((f) => svg`<path class="face" data-i=${f.i} d=${f.d} fill=${f.fill} stroke=${f.fill} stroke-width="0.6" stroke-linejoin="round"/>`)}
        ${boxes} ${unsafeSVG(tagsSvg(v, lens, 'var(--to-ink)', 'var(--to-surface)'))}
      </svg>
      <p id="solid-said" class="sr-only">${describeSolids(v)} ${this.chosen.length ? t('solid-n-chosen', { n: this.chosen.length }) : ''}</p>
    </div>`;
  }
  private renderPlace() {
    const f = this.draft ?? {};
    const field = (key: string, words: string) =>
      html`<label class="solid-field"><span>${words}</span><input name=${key} inputmode=${key === 'label' ? nothing : 'decimal'} .value=${f[key] ?? ''} @input=${(e: Event) => (this.draft = { ...this.draft, [key]: (e.target as HTMLInputElement).value })} @keydown=${(
        e: KeyboardEvent,
      ) => {
        if (e.key === 'Enter' && !e.isComposing) (e.preventDefault(), this.savePlace());
      }} /></label>`;
    return html`<to-dialog class="solid-place-dialog" heading=${t('solid-size-and-place')} @to-close=${() => (this.draft = null)} .body=${html`
      ${field('label', t('solid-label'))}
      <fieldset class="solid-group"><legend>${t('solid-where')}</legend><div class="solid-three">${field('x', 'x')}${field('y', 'y')}${field('z', 'z')}</div></fieldset>
      <fieldset class="solid-group"><legend>${t('solid-size')}</legend><div class="solid-three">${field('w', t('solid-width'))}${field('d', t('solid-depth'))}${field('h', t('solid-height'))}</div></fieldset>
      ${field('turn', t('solid-turn-degrees'))}
      <div class="to-row"><button type="button" class="to-btn primary solid-place-done" @click=${() => this.savePlace()}>${icon(UI.check, 16)}<span>${t('common-done')}</span></button></div>`}></to-dialog>`;
  }
}

if (!customElements.get(tag)) customElements.define(tag, ToSolidEditor);
