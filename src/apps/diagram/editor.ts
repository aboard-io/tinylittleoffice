/**
 * <to-diagram-editor>: the Diagram Maker. A tap on empty space makes a thing there, and a tap on a thing opens its
 * words in a <to-text> laid exactly over them. As in the Drawing Tool, that has to happen inside the event's own
 * handler, or a phone does not show its keyboard.
 *
 * Commands act on the thing whose words are open, or else the focused one. Every change is operations from model.ts.
 * The words are plain text with separators escaped (`wordsInto`), so a comma typed inside a name stays part of the
 * name; only one typed at the end of a list's item starts the next. docs/editing.md, sections 5 and 8, describes the
 * keys.
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { apply, applyAll, family, normalRuns, parse, runLength, sliceRuns, write, type Block, type Doc, type Op, type Run } from '../../doc/index.ts';
import { cmdBar, cmdMenu, hintLine } from '../../kit/ui/bar.ts';
import { contextOf, runKey, typesOn } from '../../kit/core/commands.ts';
import COMMANDS, { PICTURE, WORDS } from './commands.ts';
import { GENERATOR, docToHtml, pasteFrom, clipOfItems, pasted } from '../../kit/text/clipboard.ts';
import { type ContextEntry, type ToContext } from '../../kit/ui/context.ts';
import { DocElement, firstAt, type Entry, type Picked } from '../../kit/core/element.ts';
import { t } from '../../kit/core/i18n.ts';
import { currentHash } from '../../kit/core/route.ts';
import type { TextOps, ToText } from '../../kit/text/text.ts';
import { caret, insertRuns } from '../../kit/text/textops.ts';
import { isLine, isLink, wordsOver } from '../draw/model.ts';
import { arrowDefs, fitLabel, shapeSvg, type Theme } from '../draw/view.ts';
import { KIND_ICON, kindHint, kindName, newWords, thingName } from './kinds.ts';
import {
  charsOf,
  commitDraft,
  connect,
  dropIn,
  dropOn,
  duplicateThing,
  edgesOf,
  follow,
  isListed,
  kindOf,
  lineOf,
  linesOf,
  demoteThing,
  moveAcross,
  moveThing,
  nextThing,
  placeStep,
  stepName,
  newThing,
  partFor,
  promoteThing,
  hasLines,
  isDated,
  wordsInto,
  wordsOn,
  pasteThings,
  removeThing,
  rename,
  setEdge,
  setKind,
  setShape,
  setBranch,
  branchOf,
  shapeOf,
  SHAPES,
  type ShapeName,
  thingBlocks,
  tidy,
  withIcon,
  type Draft,
  type Hit,
  type KindId,
} from './model.ts';
import { laneAt, layout, placeCards, regionAt, type DShape, type Diagram } from './view.ts';
import { printPages } from '../../kit/file/exports.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/context.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import { ArrowLeft } from 'lucide';
import type { IconNode } from '../../kit/draw/icons.ts';

/**
 * The smallest scale swimlanes are drawn at to fit the column, which makes a step's words about 11px. A wider diagram
 * scrolls.
 */
const READABLE = 0.6;
/** The shapes' names in the Drawing Tool. */
const SHAPE_NAME: Record<ShapeName, string> = {
  rectangle: 'draw-rectangle',
  rounded: 'draw-rounded-box',
  ellipse: 'draw-ellipse',
  diamond: 'draw-diamond',
  hexagon: 'draw-hexagon',
  parallelogram: 'draw-parallelogram',
  cylinder: 'draw-cylinder',
  note: 'common-note',
};
/** The shapes as small icons for their buttons. The usual one is a dashed outline. */
const SHAPE_ICON: Record<ShapeName | 'usual', IconNode> = {
  usual: [['rect', { x: 3, y: 6, width: 18, height: 12, rx: 4, 'stroke-dasharray': '3 3' }]],
  rectangle: [['rect', { x: 3, y: 6, width: 18, height: 12, rx: 1 }]],
  rounded: [['rect', { x: 3, y: 6, width: 18, height: 12, rx: 5 }]],
  ellipse: [['ellipse', { cx: 12, cy: 12, rx: 9, ry: 6.5 }]],
  diamond: [['path', { d: 'M12 3 21 12 12 21 3 12Z' }]],
  hexagon: [['path', { d: 'M7.5 5h9l4.5 7-4.5 7h-9L3 12Z' }]],
  parallelogram: [['path', { d: 'M7 6h14l-4 12H3Z' }]],
  cylinder: [
    ['ellipse', { cx: 12, cy: 6, rx: 8, ry: 3 }],
    ['path', { d: 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6' }],
  ],
  note: [
    ['path', { d: 'M4 4h16v11l-5 5H4Z' }],
    ['path', { d: 'M15 20v-5h5' }],
  ],
};
import '../../kit/text/text.ts';
import { remScale } from '../../kit/ui/zoom.ts';
import { pinchZoom } from '../../kit/ui/pinch.ts';
import './style.css';

export const tag = 'to-diagram-editor';

/**
 * The page's colors. Words on a tint take the page's ink in the dark theme, where a dark color on its own tint is
 * hard to read.
 */
const THEME: Theme = { ink: 'var(--to-ink)', paper: 'var(--to-surface)', shade: 'var(--to-surface-2)', onTint: (color) => `light-dark(${color}, var(--to-ink))` };

export interface DiagramView {
  kind: KindId;
  d: Diagram;
}

/**
 * What the open words belong to: characters `span` of the line at `at`, or a name that is not one line's words (a
 * lane, a thing only connections name, a connection's label).
 */
interface Target {
  hit: Hit;
  at: number;
  span: [number, number];
  /** Whether a second line can be typed. */
  lines: boolean;
  dated: boolean;
  /** The current name, for one that is renamed wherever it appears. */
  name: string;
}

type Drag = { i: number; hit: Hit; x: number; y: number; moved: boolean };

const OBJ = '￼';
const plain = (runs: Run[]) => charsOf(runs).split(OBJ).join('').replace(/\s+/g, ' ').trim();
/** The words editor stays in the page while nothing is open, so that a tap can focus it at once. */
const IDLE: Block[] = [{ k: 'p', runs: [] }];
const sameHit = (a: Hit | null | undefined, b: Hit | null | undefined) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

/** The current thing before and after an edit, for undo and redo. */
interface Mark {
  before: Hit | null;
  after: Hit | null;
}

/** The last thing copied here, for when the page may not read the system clipboard. */
let copied: { text: string; html: string } | null = null;

/** Pasted data as blocks: TLO as it is, anything else as lines of words. */
function pastedBlocks(data: { text: string; html: string }): Block[] {
  if (data.html.includes(`content="${GENERATOR}"`)) return parse(data.text).blocks;
  const p = pasteFrom(data, 'lines');
  if (!p) return [];
  return 'blocks' in p ? p.blocks : [{ k: 'li', depth: 0, runs: p.runs }];
}

export class ToDiagramEditor extends DocElement<DiagramView> {
  static properties: PropertyDeclarations = { target: { state: true }, joining: { state: true }, zoom: { state: true } };
  /** What the open words belong to, or null. */
  declare target: Target | null;
  /**
   * The name of the thing a new connection starts from; '' while waiting for it to be tapped, and null when not
   * joining.
   */
  declare joining: string | null;
  /** 0 fits the picture to the width. */
  declare zoom: number;
  private drag: Drag | null = null;
  /** When a drag last ended, to ignore the click that follows. */
  private quietUntil = 0;
  /** Counts the times words are opened, so that typing in each is its own undo step. */
  private session = 0;
  /** The document when the words were opened, for Escape, and what they were opened on. */
  private openText: string | null = null;
  private openHitAt: Hit | null = null;
  /** The open words, as the one block <to-text> holds. */
  private wordsBlocks: Block[] = IDLE;
  /** Set while Escape undoes the typing, so that those undos do not move the focus. */
  private restoring = false;
  /**
   * A Mod+C, X or V waiting for its clipboard event. Safari sends none with nothing selected, and then the editor
   * does the work.
   */
  private clipPending: 'copy' | 'cut' | 'paste' | null = null;
  private unpinch: (() => void) | null = null;

  constructor() {
    super();
    this.target = null;
    this.joining = null;
    this.zoom = 0;
  }

  protected read(doc: Doc): DiagramView {
    const kind = kindOf(doc);
    const g = this.ghost;
    if (!g || g.doc !== doc) {
      this.ghost = null;
      return { kind, d: layout(doc, true) };
    }
    // Lay out the document with the suggested thing in it, then map the shapes' blocks back to the real document.
    const at = g.draft.at;
    const d = layout(applyAll(doc, commitDraft(g.draft, g.block)), true);
    const back = (n: number) => (n > at ? n - 1 : n);
    const shapes = d.shapes.map((x): DShape => {
      if (((x.hit?.k === 'line' || (x.hit?.k === 'edge' && x.hit.branch)) && x.hit.at === at) || x.flow?.includes(at)) return { ...x, hit: undefined, flow: undefined, ghost: true };
      const hit = x.hit && (x.hit.k === 'line' || x.hit.k === 'edge') ? { ...x.hit, at: back(x.hit.at) } : x.hit;
      return { ...x, hit, ...(x.flow ? { flow: [back(x.flow[0]), back(x.flow[1])] as [number, number] } : {}) };
    });
    return { kind, d: { ...d, shapes } };
  }
  connectedCallback() {
    super.connectedCallback();
    // On the document, because with nothing selected a browser may send the event to the body.
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
    document.addEventListener('pointerdown', this.onOutside, true);
    // Two fingers zoom and pan the picture.
    this.unpinch = pinchZoom(this, {
      frame: () => this.wrap,
      picture: () => this.querySelector('svg.dg-pic'),
      zoom: () => this.shown(),
      held: () => !!this.drag,
      start: () => {
        // A second finger cancels the drag the first began, and its tap.
        this.onCancel();
        this.quietUntil = Infinity;
      },
      set: (z) => {
        this.zoom = Math.max(0.25, Math.min(3, z));
        return this.updateComplete;
      },
      end: (z) => {
        this.quietUntil = performance.now() + 400;
        this.zoom = Math.max(0.25, Math.min(3, Math.round(z * 4) / 4));
        return this.updateComplete;
      },
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener);
    document.removeEventListener('pointerdown', this.onOutside, true);
    this.unpinch?.();
    this.unpinch = null;
    this.ctx?.hide();
  }
  /** Makes an edit and records the current thing before and after it. */
  change(ops: Op[], before: Hit | null, after: Hit | null = before, key?: string) {
    this.edit(ops, key, { before, after } satisfies Mark);
  }
  /** Undo and redo close the words and focus the thing that changed. */
  protected undone(entry: Entry, redo: boolean) {
    if (this.restoring) return;
    this.shut(false);
    const m = entry.mark as Mark | undefined;
    void this.focusThing((redo ? m?.after : m?.before) ?? null, firstAt(entry));
  }
  protected updated(changed: Map<string, unknown>) {
    super.updated(changed);
    if (this.target) this.placeWords();
    this.syncContext();
  }
  /** The bottom of the picture's frame. The context bar goes below it. */
  private foot = (): DOMRect | null => {
    const r = this.wrap?.getBoundingClientRect();
    return r ? new DOMRect(r.left, r.bottom, r.width, 0) : null;
  };
  private syncContext() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.target && !this.wordsEl?.hidden) {
      if (!ctx.isOpen) ctx.show(this.foot);
      else ctx.refresh();
    } else ctx.hide();
  }
  private get ctx(): ToContext | null {
    return this.querySelector<ToContext>('to-context.dg-context');
  }
  private get wrap(): HTMLElement | null {
    return this.querySelector<HTMLElement>('.dg-wrap');
  }
  /** The element drawn for a hit, or for the line at `at`. */
  private gOf(hit: Hit | null, at = -1): SVGGElement | null {
    const shapes = this.view.d.shapes;
    let i = hit ? shapes.findIndex((s) => sameHit(s.hit, hit)) : -1;
    if (i < 0 && at >= 0) i = shapes.findIndex((s) => s.hit?.k === 'line' && s.hit.at === at);
    return i >= 0 ? this.querySelector<SVGGElement>(`.dg-pic g.dg-thing[data-i="${i}"]`) : null;
  }
  async focusFirst() {
    await this.updateComplete;
    this.wrap?.focus({ preventScroll: true });
  }
  /** Focuses a thing once it is drawn, or the picture when the thing is gone. */
  private async focusThing(hit: Hit | null, at = -1) {
    await this.updateComplete;
    (this.gOf(hit, at) ?? this.wrap)?.focus({ preventScroll: true });
  }

  /** The suggested thing had the focus and is gone: another key was pressed. */
  protected focusLost() {
    void this.focusThing(null);
  }

  /* ---------- the words, typed over the picture ---------- */

  private get wordsEl(): ToText | null {
    return this.querySelector<ToText>('to-text.dg-words');
  }
  /** The label and placeholder of the words editor. */
  private wording(tg: Target | null): { label: string; placeholder: string } {
    const kind = this.view.kind;
    const h = tg?.hit;
    if (h?.k === 'edge') return { label: t('diagram-what-connection-says'), placeholder: t('diagram-what-connection-says') };
    if (h?.k === 'lane') return { label: t('diagram-lanes-name'), placeholder: t('diagram-who') };
    return { label: thingName(kind), placeholder: newWords(kind, h?.k === 'line' && typeof h.part === 'number') };
  }
  /** The words of a thing for the editor. An icon at the start is left out, because the picture still draws it. */
  private targetFor(hit: Hit): { tg: Target; runs: Run[] } | null {
    if (hit.k !== 'line') {
      const name = hit.k !== 'edge' ? hit.name : hit.branch ? branchOf(this.doc, hit.at).label : (edgesOf(this.doc).find((e) => e.at === hit.at)?.label ?? '');
      return { tg: { hit, at: -1, span: [0, 0], lines: false, dated: false, name }, runs: name ? [{ t: name }] : [] };
    }
    const b = this.doc.blocks[hit.at];
    if (b?.k !== 'li') return null;
    const l = lineOf(b, hit.at);
    const p = partFor(l, hit.part);
    if (!p) return null;
    let from = p.from;
    while (from < p.to && (/\s/.test(l.chars[from]) || (l.chars[from] === OBJ && sliceRuns(l.runs, from, from + 1)[0]?.ic))) from++;
    const kind = this.view.kind;
    const tg: Target = { hit, at: hit.at, span: [from, p.to], lines: hasLines(hit.part), dated: isDated(kind, hit.part), name: '' };
    return { tg, runs: wordsOn(kind, l, hit.part, from, p.to) };
  }
  /** The typed words as the line writes them (model.ts `wordsInto`). */
  private lineRuns(tg: Target, runs: Run[]): Run[] {
    const b = this.doc.blocks[tg.at];
    return b?.k === 'li' && tg.hit.k === 'line' ? wordsInto(this.view.kind, lineOf(b, tg.at), tg.hit.part, runs) : runs;
  }

  /**
   * Opens a thing's words, with [from, to) selected or all of them. Runs synchronously from the event's own handler,
   * or iOS does not show the keyboard.
   */
  open(hit: Hit, sel?: [number, number], fresh = true) {
    const found = this.targetFor(hit);
    const el = this.wordsEl;
    if (!found || !el || this.readOnly) return;
    if (fresh) {
      this.session++;
      this.openText = write(this.doc);
      this.openHitAt = hit;
    }
    this.target = found.tg;
    this.wordsBlocks = [{ k: 'p', runs: found.runs }];
    el.blocks = this.wordsBlocks;
    Object.assign(el, this.wording(found.tg));
    el.hidden = false;
    this.placeWords();
    el.tx?.focus({ preventScroll: true });
    const end = runLength(found.runs);
    const [from, to] = sel?.map((n) => Math.min(n, end)) ?? [0, end];
    el.sel = { anchor: { block: 0, offset: from }, focus: { block: 0, offset: to } };
  }
  /**
   * Lays the editor over the thing's words, which the picture hides meanwhile. It is placed in the scrolling frame,
   * so it scrolls with the picture.
   */
  private placeWords() {
    const el = this.wordsEl;
    const tg = this.target;
    const wrap = this.wrap;
    const pic = this.querySelector<SVGSVGElement>('.dg-pic');
    const { d } = this.view;
    // A connection's words open where its label is drawn, if it has one.
    const s = tg ? (d.shapes.find((x) => x.k === 't' && tg.hit.k === 'edge' && sameHit(x.hit, tg.hit)) ?? d.shapes[this.indexOf(tg)]) : undefined;
    if (!el || !s || !wrap || !pic) return;
    const r = pic.getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    // Measured on the screen; the frame's lengths are the same as the screen's. Beside an icon the words start
    // further right, as in the Drawing Tool.
    const f = fitLabel(s);
    const by = f.big && s.k !== 't' ? ((f.laid.px * f.big + 6) / 2) * (r.width / d.w) : 0;
    // A lane's name stays at the left as the picture scrolls (`pinned`).
    const held = this.pinned(s) ? this.pin * (r.width / d.w) : 0;
    const w = wordsOver(s, d.shapes, r.width / d.w, r.left - box.left + wrap.scrollLeft + by + held, r.top - box.top + wrap.scrollTop, THEME);
    Object.assign(el.style, w.style);
    el.classList.toggle('left', w.left);
    el.classList.toggle('wrap', w.wrap);
  }
  /** A new line with suggested words where it has none, and their selection. */
  private offered(d: Draft): { block: Extract<Block, { k: 'li' }>; sel: [number, number] } {
    const kind = this.view.kind;
    const [a, b] = d.sel;
    if (a !== b) return { block: d.block, sel: [a, b] };
    const words = newWords(kind, isListed(kind) && !!lineOf(d.block, d.at).key);
    const runs = normalRuns([...sliceRuns(d.block.runs, 0, a), { t: words }, ...sliceRuns(d.block.runs, a, runLength(d.block.runs))]);
    return { block: { ...d.block, runs }, sel: [a, a + words.length] };
  }
  /** Adds a new thing with suggested words selected, so that typing replaces them. Escape removes it. */
  openDraft(d: Draft) {
    const {
      block,
      sel: [a, b],
    } = this.offered(d);
    this.session++;
    this.openText = write(this.doc);
    const mark: Mark = { before: null, after: null };
    this.edit(commitDraft(d, block), `line:${d.at}:${this.session}`, mark);
    const hit = (mark.after = this.hitOn(d.at, a, b));
    this.openHitAt = hit;
    const tg = this.targetFor(hit)?.tg;
    const at = tg ? tg.span[0] : 0;
    this.open(hit, [Math.max(0, a - at), Math.max(0, b - at)], false);
    this.fresh = this.session;
  }
  /** Shows the next thing as a ghost and focuses it. An item of a list is not suggested. */
  private offerNext(d: Draft | null) {
    if (!d || d.n !== 0) return;
    this.ghost = { doc: this.doc, draft: d, block: this.offered(d).block };
    this.view = this.read(this.doc);
    this.requestUpdate();
    void this.updateComplete.then(() => this.querySelector<SVGGElement>('.dg-pic g.ghost[tabindex]')?.focus({ preventScroll: true }));
  }
  private dropGhost() {
    if (!this.ghost) return;
    this.ghost = null;
    this.view = this.read(this.doc);
    this.requestUpdate();
  }
  /** Turns the ghost into a real thing and opens its words. */
  private realize() {
    const g = this.ghost;
    if (!g) return;
    this.dropGhost();
    this.openDraft(g.draft);
  }
  /**
   * Turns a line of the swimlane's own flow into a connection and opens its words. If it is closed without any, the
   * connection is removed again.
   */
  private openFlow([from, to]: [number, number]) {
    const lines = linesOf(this.doc);
    const [a, b] = [lines.find((l) => l.at === from), lines.find((l) => l.at === to)];
    if (!a || !b) return;
    const before = write(this.doc);
    const at = this.doc.blocks.length;
    this.change([{ op: 'splice', at, n: 0, blocks: [{ k: 'edge', from: stepName(lines, a), to: stepName(lines, b), dir: '->' }] }], null);
    this.open({ k: 'edge', at });
    this.openText = before;
    this.flowEdge = { at, before };
  }
  /** Undoes until the document is `text` again. */
  private restore(text: string) {
    this.restoring = true;
    try {
      for (let n = 0; n < 200 && this.canUndo && write(this.doc) !== text; n++) this.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
    } finally {
      this.restoring = false;
    }
  }
  /** The smallest part of a line that holds the characters [a, b). */
  private hitOn(at: number, a: number, b: number): Hit {
    const blk = this.doc.blocks[at];
    let best: Hit = { k: 'line', at, part: 'all' };
    if (blk?.k !== 'li') return best;
    const l = lineOf(blk, at);
    let size = Infinity;
    for (const s of this.view.d.shapes) {
      const h = s.hit;
      if (h?.k !== 'line' || h.at !== at) continue;
      const p = partFor(l, h.part);
      if (p && p.from <= a && p.to >= b && p.to - p.from < size) [best, size] = [h, p.to - p.from];
    }
    return best;
  }
  /** Closes the words and tidies the list they were in. */
  shut(tidyUp = true) {
    const tg = this.target;
    if (!tg) return;
    this.target = null;
    this.shaping = null;
    this.openText = null;
    this.wordsBlocks = IDLE;
    const el = this.wordsEl;
    if (el) {
      el.hidden = true;
      // Safari leaves the caret in the hidden words, where the next Backspace would delete the elements that draw
      // them. Remove it.
      if (el.contains(getSelection()?.anchorNode ?? null)) getSelection()?.removeAllRanges();
      el.blocks = this.wordsBlocks;
    }
    this.ctx?.hide();
    const flow = this.flowEdge;
    this.flowEdge = null;
    // A flow line that was given no words and no change goes back to being part of the flow.
    if (flow && tg.hit.k === 'edge' && tg.hit.at === flow.at) {
      const e = edgesOf(this.doc).find((x) => x.at === flow.at);
      if (e && !e.label && e.dir === '->') this.restore(flow.before);
    }
    if (tidyUp && tg.at >= 0) this.edit(tidy(this.doc, tg.at));
  }
  /** Closes the words and focuses their thing. */
  shutAndFocus() {
    const hit = this.target?.hit ?? null;
    this.shut();
    void this.focusThing(hit);
  }

  private onOps = (e: CustomEvent<TextOps>) => {
    e.stopPropagation();
    this.applyWords(e.detail.ops, e.detail.kind);
  };
  /** Applies the words editor's operations and writes the result into the line. */
  private applyWords(ops: Op[], kind?: string) {
    const tg = this.target;
    const el = this.wordsEl;
    if (!tg || !el) return;
    const was = charsOf(this.wordsBlocks[0]?.k === 'p' ? this.wordsBlocks[0].runs : []);
    const blocks = applyAll({ head: {}, blocks: this.wordsBlocks }, ops).blocks;
    // The words are one block, so other blocks are joined to the first with line breaks.
    let runs: Run[] = blocks.flatMap((b, n) => [...(n ? [{ t: '\n' }] : []), ...('runs' in b ? b.runs : [])]);
    // At the end of the words, a comma in a list starts the next item, and a plus after a family's name starts the
    // partner's. Elsewhere they are characters.
    let after: number | null = null;
    if (kind === 'type' && tg.hit.k === 'line') {
      const now = charsOf(runs);
      const head = was.split('\n')[0];
      if (typeof tg.hit.part === 'number' && isListed(this.view.kind) && now === was + ',' && was.trim()) return this.next(tg);
      if (this.view.kind === 'family' && tg.hit.part === 'all' && now === head + '+' + was.slice(head.length) && head.trim() && !head.trimEnd().endsWith('+')) {
        after = head.trimEnd().length + 3;
        runs = normalRuns([...sliceRuns(runs, 0, head.trimEnd().length), { t: ' + ' }, ...sliceRuns(runs, head.length + 1, now.length)]);
      }
    }
    this.wordsBlocks = [{ k: 'p', runs }];
    el.blocks = this.wordsBlocks;
    if (after !== null) el.sel = caret(0, after);
    if (tg.at >= 0) {
      const before = this.doc;
      const put = this.lineRuns(tg, runs);
      const op: Op = { op: 'text', at: tg.at, from: tg.span[0], to: tg.span[1], runs: put };
      this.target = { ...tg, span: [tg.span[0], tg.span[0] + runLength(put)] };
      this.change([op, ...follow(before, apply(before, op), tg.at)], tg.hit, tg.hit, kind ? `line:${tg.at}:${this.session}` : undefined);
      return;
    }
    const now = plain(runs);
    const done = rename(this.doc, tg.hit, tg.name, now);
    const hit: Hit = tg.hit.k === 'lane' && done.length ? { k: 'lane', name: now } : tg.hit.k === 'node' && done.length ? { k: 'node', name: now } : tg.hit;
    this.target = { ...tg, name: done.length || tg.hit.k === 'edge' ? now : tg.name, hit };
    this.change(done, tg.hit, hit, `name:${tg.hit.k}:${this.session}`);
  }
  /** Enter closes the words. Shift+Enter breaks the line, where the thing has a second one. */
  private onEnter = (e: CustomEvent<{ shift: boolean }>) => {
    e.stopPropagation();
    const tg = this.target;
    const el = this.wordsEl;
    if (!tg) return;
    if (e.detail?.shift && tg.lines && el) {
      const runs = this.wordsBlocks[0]?.k === 'p' ? this.wordsBlocks[0].runs : [];
      const r = insertRuns(this.wordsBlocks, el.sel ?? caret(0, runLength(runs)), [{ t: '\n' }]);
      this.applyWords(r.ops, 'type');
      el.sel = r.sel;
      return;
    }
    // Only after a new thing does Enter suggest the next one, as a ghost.
    if (this.fresh !== this.session || tg.hit.k === 'edge' || tg.hit.k === 'lane') return this.shutAndFocus();
    this.shut();
    this.offerNext(nextThing(this.doc, tg.hit));
  };
  /** Closes these words and adds the next thing. */
  private next(tg: Target) {
    this.shut();
    const d = nextThing(this.doc, tg.hit);
    if (d) this.openDraft(d);
    else void this.focusThing(tg.hit);
  }
  /** Backspace at the start removes a thing with no words. */
  private onExit = (e: Event) => {
    e.stopPropagation();
    const tg = this.target;
    if (tg?.hit.k !== 'line') return;
    const b = this.doc.blocks[tg.at];
    const p = b?.k === 'li' ? partFor(lineOf(b, tg.at), tg.hit.part) : null;
    if (p && !p.words && !p.icon) {
      const ops = removeThing(this.doc, tg.hit);
      this.shut(false);
      this.change(ops, tg.hit, null);
      void this.focusThing(null);
    }
  };
  /**
   * Escape puts the old words back, or removes a new thing. <to-text> uses Escape first, for its own boxes and
   * selection.
   */
  private onEscape = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    const was = this.openText;
    const hit = this.openHitAt;
    if (was !== null && write(this.doc) !== was) this.restore(was);
    this.flowEdge = null;
    this.shut(false);
    void this.focusThing(hit);
  };
  /** There is no way to choose every thing, so Mod+A stops at the words. */
  private onSelectAll = (e: Event) => e.stopPropagation();
  /** Keys in the words that are the diagram's. The keys for marks do nothing, because the words are plain. */
  private onWordsKey = (e: KeyboardEvent) => {
    if (e.isComposing || !(e.target as Element).closest?.('to-text')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (runKey(e, WORDS, this)) return void e.stopPropagation();
    if (mod && !e.altKey && (e.shiftKey ? k === 'x' || k === 'h' : k === 'b' || k === 'i' || k === 'u' || k === 'k')) return void (e.preventDefault(), e.stopPropagation());
  };
  /** Closes the words when the focus leaves them, the context bar and the picture. */
  private onWordsBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Element | null;
    if (!this.target || !to || this.contains(to) || to.closest?.('to-context, [popover], dialog')) return;
    this.shut();
  };

  private indexOf(tg: Target): number {
    return this.view.d.shapes.findIndex((s) => sameHit(s.hit, tg.hit));
  }

  /* ---------- the context bar ---------- */

  /**
   * The next thing suggested after a new one, and the document it was made for. It is drawn but is not in the
   * document until it is tapped.
   */
  private ghost: { doc: Doc; draft: Draft; block: Extract<Block, { k: 'li' }> } | null = null;
  /** The `session` in which a new thing was opened. Enter in that session suggests the next. */
  private fresh = -1;
  /** A flow line that became a connection when tapped, and the document before that. */
  private flowEdge: { at: number; before: string } | null = null;
  /** The thing whose shapes the context bar shows. */
  private shaping: Extract<Hit, { k: 'line' }> | null = null;
  /** Shape: the context bar shows the shapes until one is chosen or Back is pressed. */
  chooseShape(hit: Hit) {
    if (hit.k !== 'line') return;
    this.shaping = hit;
    this.requestUpdate();
  }
  private shapeItems(hit: Extract<Hit, { k: 'line' }>): ContextEntry[] {
    const now = shapeOf(this.doc, hit.at);
    const done = () => {
      this.shaping = null;
      this.requestUpdate();
    };
    const to = (name: ShapeName | null) => () => {
      done();
      this.change(setShape(this.doc, hit.at, name), hit);
    };
    return [
      { label: t('deck-back'), icon: ArrowLeft, does: done },
      { label: t('diagram-shape-usual'), icon: SHAPE_ICON.usual, pressed: !now, does: to(null) },
      ...(Object.keys(SHAPES) as ShapeName[]).map((name) => ({ label: t(SHAPE_NAME[name]), icon: SHAPE_ICON[name], pressed: now === name, does: to(name) })),
    ];
  }

  async iconFor(hit: Hit) {
    const { chooseIcon } = await import('../../kit/ui/icons-picker.ts');
    const name = await chooseIcon({ emoji: false, none: true });
    if (name === null) return;
    this.change(withIcon(this.doc, hit, name), hit);
  }
  /* ---------- the current thing: moving, duplicating, copying, pasting, removing ---------- */

  /** The thing whose words are open, or the focused one. */
  private inHand(): Hit | null {
    const tg = this.target;
    if (tg) return tg.hit;
    const g = (document.activeElement as Element | null)?.closest?.('g.dg-thing');
    return g && this.contains(g) ? (this.view.d.shapes[+(g as SVGGElement).dataset.i!]?.hit ?? null) : null;
  }
  /** After an edit, opens the thing's words again or focuses it. */
  private async reopenOn(hit: Hit | null, open: boolean, fresh = false, sel?: [number, number]) {
    if (!open || hit?.k !== 'line') return this.focusThing(hit);
    await this.updateComplete;
    if (!this.gOf(hit) || !this.targetFor(hit)) return this.focusThing(hit);
    this.open(hit, sel, fresh);
  }
  /** Moves a thing past its neighbor. */
  move(hit: Hit, by: 1 | -1) {
    const r = moveThing(this.doc, hit, by);
    if (!r) return;
    const open = !!this.target;
    this.change(r.ops, hit, r.hit);
    void this.reopenOn(r.hit, open);
  }
  /** Whether a thing can be indented (1) or moved out (-1). */
  canShift(hit: Hit, by: 1 | -1): boolean {
    return !!(by > 0 ? demoteThing : promoteThing)(this.doc, hit);
  }
  /**
   * Indents a thing or moves it out, with its family. Open words are saved first and opened again with the caret in
   * place. One undo takes the move back.
   */
  shift(hit: Hit, by: 1 | -1) {
    const r = (by > 0 ? demoteThing : promoteThing)(this.doc, hit);
    if (!r) return;
    const open = !!this.target;
    const s = this.wordsEl?.sel;
    const sel: [number, number] | undefined = open && s ? [s.anchor.offset, s.focus.offset] : undefined;
    // Still a new thing, so Enter still suggests the next.
    const isNew = open && this.fresh === this.session;
    this.shut();
    this.change(r.ops, hit, r.hit);
    void this.reopenOn(r.hit, open, true, sel).then(() => isNew && (this.fresh = this.session));
  }
  /** Moves a thing to the next lane or table. */
  across(hit: Hit, by: 1 | -1) {
    const r = moveAcross(this.doc, hit, by);
    if (!r) return;
    const open = !!this.target;
    this.change(r.ops, hit, r.hit);
    void this.reopenOn(r.hit, open);
  }
  duplicate(hit: Hit) {
    const r = duplicateThing(this.doc, hit);
    if (!r.ops.length) return;
    this.shut();
    this.change(r.ops, hit, r.hit);
    void this.focusThing(r.hit);
  }
  removeHit(hit: Hit) {
    const ops = removeThing(this.doc, hit);
    this.shut(false);
    this.change(ops, hit, null);
    void this.focusThing(null);
  }
  /** A thing for the clipboard, as TLO and as the suite's HTML. */
  private clip(hit: Hit): { text: string; html: string } | null {
    const blocks = thingBlocks(this.doc, hit);
    if (!blocks.length) return null;
    return (copied = { text: write({ head: {}, blocks }), html: docToHtml(blocks) });
  }
  private paste(hit: Hit | null, blocks: Block[]) {
    const r = pasteThings(this.doc, hit, blocks);
    if (!r.ops.length) return;
    this.shut();
    this.change(r.ops, hit, r.hit);
    void this.focusThing(r.hit);
  }
  /** The browser's clipboard events, while a thing or the picture has the focus. <to-text> has its own. */
  private onClipboard = (e: ClipboardEvent) => {
    const active = document.activeElement as Element | null;
    const wrap = this.wrap;
    if (!wrap || !active || this.target || !wrap.contains(active)) return;
    this.clipPending = null;
    const hit = this.inHand();
    const dt = e.clipboardData;
    if (e.type === 'paste') {
      const blocks = pastedBlocks(pasted(dt));
      if (!blocks.length) return;
      e.preventDefault();
      return this.paste(hit, blocks);
    }
    const c = hit ? this.clip(hit) : null;
    if (!hit || !c || !dt) return;
    e.preventDefault();
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') this.removeHit(hit);
  };
  /** The context bar's Copy and Cut. Also keeps the thing in `copied`. */
  copyOut(hit: Hit, cut: boolean) {
    const c = this.clip(hit);
    if (!c) return;
    const plainText = () => navigator.clipboard?.writeText(c.text).catch(() => undefined);
    try {
      void navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([c.text], { type: 'text/plain' }), 'text/html': new Blob([c.html], { type: 'text/html' }) })]).catch(plainText);
    } catch {
      void plainText();
    }
    if (cut) this.removeHit(hit);
  }
  /** The context bar's Paste: the system clipboard if the page may read it, else `copied`. */
  async pasteIn(hit: Hit | null) {
    let data = { text: '', html: '' };
    try {
      data = await clipOfItems(await navigator.clipboard.read());
    } catch {
      try {
        data.text = await navigator.clipboard.readText();
      } catch {
        // Refused, so use `copied`.
      }
    }
    if (!data.text && copied) data = copied;
    const blocks = pastedBlocks(data);
    if (blocks.length) this.paste(hit, blocks);
  }

  /** The context bar's items (commands.ts). */
  private contextItems(tg: Target | null): ContextEntry[] {
    if (tg?.hit && this.shaping && sameHit(this.shaping, tg.hit)) return this.shapeItems(this.shaping);
    return tg?.hit ? (contextOf(COMMANDS, this) as ContextEntry[]) : [];
  }
  /** Adds a new thing from the context bar and opens its words. */
  addFrom(d: Draft | null) {
    this.shut();
    if (d) this.openDraft(d);
  }
  /** Insert ▾: adds a new thing. */
  addThing() {
    this.shut();
    this.openDraft(newThing(this.doc));
  }
  setKindTo(k: KindId) {
    this.shut();
    this.change(setKind(this.doc, k), null);
    // Write the address now, without waiting for a pause in typing, so that a reload right after the choice keeps it.
    currentHash();
  }
  /** Changes a connection between a plain line and an arrow. */
  toggleArrow(hit: Hit, arrow: boolean) {
    if (hit.k === 'edge') this.change((hit.branch ? setBranch : setEdge)(this.doc, hit.at, { dir: arrow ? '--' : '->' }), hit);
  }
  printCards() {
    void printPages(placeCards(this.doc), this.doc.head.title || t('diagram-place-cards'));
  }
  /** The name to join a thing by, or ''. */
  nameOfHit(hit: Hit): string {
    return this.nameOf(hit);
  }

  /* ---------- tapping, joining and dragging on the picture ---------- */

  private point(e: { clientX: number; clientY: number }): [number, number] {
    const el = this.querySelector<SVGSVGElement>('.dg-pic');
    const m = el?.getScreenCTM();
    if (!el || !m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  /**
   * The detail of "docpick" on a read-only diagram: the block (`at`, or -1), the kind of thing (`thing`), its words,
   * and `part` for a line or `name` for a name or lane.
   */
  protected pickOf(el: Element): Picked | null {
    const g = el.closest<SVGGElement>('g.dg-thing[data-i]');
    const s = g && this.contains(g) ? this.view.d.shapes[Number(g.dataset.i)] : undefined;
    const hit = s?.hit;
    if (!hit) return null;
    const words = s.text.replace(/^:[a-z0-9-]+\s*/, '');
    if (hit.k === 'line') return { at: hit.at, thing: 'line', part: hit.part, words };
    if (hit.k === 'edge') return { at: hit.at, thing: 'edge', words };
    return { at: -1, thing: hit.k, name: hit.name, words: words || hit.name };
  }
  /** A tap on a thing opens its words or ends a join. A tap on empty space makes a new thing there. */
  private onClick = (e: MouseEvent) => {
    if (performance.now() < this.quietUntil || (e.target as Element).closest('.dg-words')) return;
    const g = (e.target as Element).closest<SVGGElement>('g.dg-thing');
    const shape = g ? this.view.d.shapes[+g.dataset.i!] : undefined;
    const hit = shape?.hit;
    // A tap on the ghost makes it real. Any other tap removes it first; the hit already refers to the document.
    if (shape?.ghost && this.ghost) return this.realize();
    this.dropGhost();
    if (this.target) return this.shut();
    if (shape?.flow && this.joining === null) return this.openFlow(shape.flow);
    if (this.joining !== null) return this.joinTo(hit);
    if (hit) return this.open(hit);
    const [x, y] = this.point(e);
    this.openDraft(newThing(this.doc, (this.view.kind === 'lanes' ? laneAt : regionAt)(this.view.d, x, y)));
  };
  /** Join: starts from the current thing, or from the next one tapped. Pressed again, it stops. */
  armJoin() {
    if (this.joining !== null) return void (this.joining = null);
    const hit = this.inHand();
    const from = hit && hit.k !== 'edge' && hit.k !== 'lane' ? this.nameOf(hit) : '';
    this.shut();
    this.joining = from;
    // The focus has to be on the picture for Escape to work.
    void this.focusThing(from ? hit : null);
  }
  /** Takes the first end of a connection, or makes the connection. */
  private joinTo(hit: Hit | undefined) {
    const from = this.joining;
    const name = hit && hit.k !== 'edge' && hit.k !== 'lane' ? this.nameOf(hit) : '';
    if (from === '' && name) return void (this.joining = name);
    this.joining = null;
    if (from && name) this.change(connect(this.doc, from, name), hit!);
  }
  private nameOf(hit: Hit): string {
    if (hit.k === 'line') {
      const b = this.doc.blocks[hit.at];
      if (b?.k !== 'li') return '';
      // A step by its words, with its lane where two steps have the same ones.
      return this.view.kind === 'lanes' ? stepName(linesOf(this.doc), lineOf(b, hit.at)) : lineOf(b, hit.at).all.words;
    }
    return hit.k === 'edge' ? '' : hit.name;
  }
  /** A press outside the words, their bar and the picture closes the words and keeps them. */
  private onOutside = (e: PointerEvent) => {
    const at = e.target as Element | null;
    // Inside the picture, the tap decides about the ghost.
    if (this.ghost && at && !this.wrap?.contains(at)) this.dropGhost();
    if (!this.target) return;
    if (!at || this.wrap?.contains(at) || at.closest?.('to-context, dialog, [popover], to-bar')) return;
    this.shut();
  };
  /** The nearest thing in an arrow key's direction. */
  private nearest(from: Element, key: string): SVGGElement | null {
    const r = from.getBoundingClientRect();
    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
    const [dx, dy] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : [0, 1];
    let best: SVGGElement | null = null;
    let score = Infinity;
    for (const g of this.querySelectorAll<SVGGElement>('.dg-pic g.dg-thing:not(.edge)')) {
      if (g === from) continue;
      const q = g.getBoundingClientRect();
      const [x, y] = [q.left + q.width / 2 - cx, q.top + q.height / 2 - cy];
      const along = x * dx + y * dy;
      if (along <= 1) continue;
      const s = along + 2 * Math.abs(x * dy + y * dx);
      if (s < score) [best, score] = [g, s];
    }
    return best;
  }
  /** The thing a key was typed on, while its command runs. Null on the picture itself. */
  here: Hit | null = null;
  /** Keys on the picture (commands.ts). */
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const at = e.target as Element;
    // On the ghost, Enter, Space or a letter makes it real. The letter goes into the words, because the focus moves
    // before the browser inserts it. Any other key removes the ghost.
    if (this.ghost) {
      if (at.closest?.('g.ghost') && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        return this.realize();
      }
      if (at.closest?.('g.ghost') && e.key.length === 1 && !e.ctrlKey && !e.metaKey) return this.realize();
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.dropGhost();
      return;
    }
    if (at.closest('input, textarea, select, [contenteditable], to-text, dialog, [popover], to-bar, button')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    // Stops the browser from selecting the page's text.
    if (mod && !e.altKey && !e.shiftKey && k === 'a') return void e.preventDefault();
    const g = at.closest<SVGGElement>('g.dg-thing');
    const hit = g ? this.view.d.shapes[+g.dataset.i!]?.hit : undefined;
    const clip = mod && !e.altKey && !e.shiftKey ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[k as 'c' | 'x' | 'v'] : undefined;
    if (clip && (hit || clip === 'paste') && this.joining === null) {
      // The default is not prevented, so the browser's clipboard event normally follows. The timer does the work if
      // it does not.
      this.clipPending = clip;
      setTimeout(() => {
        if (this.clipPending !== clip) return;
        this.clipPending = null;
        if (clip === 'paste') void this.pasteIn(hit ?? null);
        else if (hit) this.copyOut(hit, clip === 'cut');
      });
      return;
    }
    // Typing on a thing adds to the end of its words. The first key goes in because the focus moves before the
    // browser inserts it.
    if (hit && this.joining === null && typesOn(e)) return this.open(hit, [Infinity, Infinity]);
    this.here = g && hit ? hit : null;
    try {
      runKey(e, PICTURE, this);
    } finally {
      this.here = null;
    }
  };
  /** Enter or Space on a thing: opens its words, or ends a join. */
  openKey(hit: Hit) {
    if (this.joining !== null) return this.joinTo(hit);
    this.open(hit);
  }
  nearestKey(e: KeyboardEvent): boolean {
    const g = (e.target as Element).closest<SVGGElement>('g.dg-thing');
    const to = g && this.nearest(g, e.key);
    to?.focus({ preventScroll: true });
    return !!g;
  }
  /** The first arrow on the picture focuses the first thing. */
  focusFirstThing() {
    this.querySelector<SVGGElement>('.dg-pic g.dg-thing')?.focus({ preventScroll: true });
  }
  private onDown = (e: PointerEvent) => {
    const g = (e.target as Element).closest<SVGGElement>('g.dg-thing');
    const i = g ? +g.dataset.i! : -1;
    const hit = this.view.d.shapes[i]?.hit;
    if (e.button !== 0 || !g || !hit || hit.k === 'edge' || hit.k === 'lane' || this.target || this.readOnly) return;
    const [x, y] = this.point(e);
    this.drag = { i, hit, x, y, moved: false };
    try {
      g.setPointerCapture(e.pointerId);
    } catch {
      // The browser may no longer know this pointer. The drag works without the capture.
    }
  };
  private onMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    const [x, y] = this.point(e);
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 6) return;
    d.moved = true;
    const g = this.querySelector<SVGGElement>(`.dg-pic g[data-i="${d.i}"]`);
    g?.setAttribute('transform', `translate(${x - d.x} ${y - d.y})`);
    g?.classList.add('dragging');
    if (this.view.kind === 'lanes') return this.showSlot(x, y, d.i);
    const over = this.overAt(e, g);
    this.querySelectorAll('.dg-pic g.over').forEach((el) => el !== over && el.classList.remove('over'));
    over?.classList.add('over');
  };
  /**
   * Where a dragged step would go: the lane under it, before the nearest step to the right of the point, or at the
   * end. `slot` counts the other steps, without the dragged one's branches, as `placeStep` does. `at` is where to
   * draw the marker.
   */
  private slotAt(x: number, y: number, i: number): { lane: string | undefined; slot: number; at: number; band?: DShape } {
    const shapes = this.view.d.shapes;
    const me = shapes[i]?.hit;
    const from = me?.k === 'line' ? me.at : -1;
    const end = from >= 0 ? family(this.doc, from) : -1;
    const at = (s: DShape) => (s.hit?.k === 'line' ? s.hit.at : -1);
    const others = shapes.filter((s) => s.hit?.k === 'line' && (at(s) < from || at(s) >= end)).sort((a, b) => at(a) - at(b));
    const right = others.filter((s) => s.x + s.w / 2 > x);
    const near = Math.min(...right.map((s) => s.x));
    const next = right.filter((s) => s.x === near).sort((a, b) => Math.abs(a.y + a.h / 2 - y) - Math.abs(b.y + b.h / 2 - y))[0];
    const gap = 14;
    const line = next ? next.x - gap : others.length ? Math.max(...others.map((s) => s.x + s.w)) + gap : x;
    const lane = laneAt(this.view.d, x, y);
    return { lane, slot: next ? others.indexOf(next) : others.length, at: line, band: shapes.find((s) => s.region !== undefined && s.region === lane) };
  }
  private showSlot(x: number, y: number, i: number) {
    const line = this.querySelector<SVGLineElement>('.dg-slot');
    const { at, band } = this.slotAt(x, y, i);
    if (!line) return;
    line.toggleAttribute('hidden', !band);
    if (band) for (const [k, v] of Object.entries({ x1: at, x2: at, y1: band.y, y2: band.y + band.h })) line.setAttribute(k, String(v));
  }
  /** The thing under the pointer, other than the dragged one. */
  private overAt(e: PointerEvent, dragged: Element | null): SVGGElement | null {
    return (
      (document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((el) => el.closest('g.dg-thing:not(.edge)'))
        .find((el) => el && el !== dragged) as SVGGElement | null) ?? null
    );
  }
  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!d || !d.moved) return;
    this.quietUntil = performance.now() + 400;
    const g = this.querySelector<SVGGElement>(`.dg-pic g[data-i="${d.i}"]`);
    g?.removeAttribute('transform');
    g?.classList.remove('dragging');
    if (this.view.kind === 'lanes') {
      this.querySelector('.dg-slot')?.setAttribute('hidden', '');
      const [x, y] = this.point(e);
      const { lane, slot } = this.slotAt(x, y, d.i);
      if (lane !== undefined && d.hit.k === 'line') this.change(placeStep(this.doc, d.hit.at, lane, slot), d.hit, null);
      return;
    }
    const over = this.overAt(e, g);
    this.querySelectorAll('.dg-pic g.over').forEach((el) => el.classList.remove('over'));
    const onto = over ? this.view.d.shapes[+over.dataset.i!]?.hit : undefined;
    if (onto && onto.k !== 'lane' && onto.k !== 'edge') return void this.change(dropOn(this.doc, d.hit, onto), d.hit, null);
    const [x, y] = this.point(e);
    const key = regionAt(this.view.d, x, y);
    if (key !== undefined) this.change(dropIn(this.doc, d.hit, key), d.hit, null);
  };
  private onCancel = () => {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    const g = this.querySelector<SVGGElement>(`.dg-pic g[data-i="${d.i}"]`);
    g?.removeAttribute('transform');
    g?.classList.remove('dragging');
    this.querySelector('.dg-slot')?.setAttribute('hidden', '');
  };

  /* ---------- the bar ---------- */

  /** Keeps the lanes' names at the left edge as the picture scrolls sideways (.dg-pin in the stylesheet). */
  private onScroll = () => {
    const pic = this.querySelector<SVGSVGElement>('.dg-pic');
    if (this.view.kind !== 'lanes' || !pic || !this.wrap) return;
    this.pin = (this.wrap.scrollLeft * this.view.d.w) / pic.getBoundingClientRect().width;
    pic.style.setProperty('--dg-pin', `${this.pin}px`);
    if (this.target?.hit.k === 'lane') this.placeWords();
  };
  /** How far the lanes' names are moved, in the picture's units. */
  private pin = 0;
  /** Whether a shape stays at the left: a lane's name, or the "+" of the band for a new one. */
  private pinned(s: DShape): boolean {
    return this.view.kind === 'lanes' && s.k === 't' && (s.hit?.k === 'lane' || (!s.hit && s.text === '+'));
  }
  /** A pinned name, with a patch of the surface and the band's color behind it. */
  private held(s: DShape, i: number, all: DShape[], on: Hit | null) {
    const band = all.find((b) => b.region !== undefined && b.y <= s.y && s.y <= b.y + b.h);
    const strip = band ? { ...band, w: s.x + s.w + 4 - band.x } : undefined;
    return svg`<g class="dg-pin">${strip ? svg`<rect x=${strip.x} y=${strip.y} width=${strip.w} height=${strip.h} fill="var(--to-surface)" />${unsafeSVG(shapeSvg(strip, all, THEME, false))}` : nothing}${this.thing(s, i, all, on)}</g>`;
  }
  /** Ctrl or ⌘ and the wheel zoom. A trackpad's pinch arrives as the same event. */
  private onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.zoomBy(-Math.sign(e.deltaY) * 0.25);
  };
  zoomBy(by: number) {
    this.zoom = Math.max(0.25, Math.min(3, Math.round((this.shown() + by) * 4) / 4));
  }
  /** The scale as drawn. When fitted, the drawn width over the natural one. */
  private shown(): number {
    const pic = this.querySelector<SVGSVGElement>('svg.dg-pic');
    return this.zoom || (pic ? pic.getBoundingClientRect().width / (this.view.d.w * remScale()) : 1);
  }

  /* ---------- drawing ---------- */

  private thing(s: DShape, i: number, all: DShape[], on: Hit | null) {
    const hit = s.hit;
    // The stylesheet hides the words being typed (.on text), because the editor shows them. The icon stays.
    const body = unsafeSVG(shapeSvg(s, all, THEME, !!hit || !!s.flow));
    // The ghost and the lines that reach it are drawn faint.
    const box = !isLine(s.k) && s.k !== 'w' && s.k !== 'v' && s.k !== 't';
    if (s.ghost && box) return svg`<g class="dg-thing ghost" data-i=${i} tabindex="0" role="button" aria-label=${s.text}>${body}</g>`;
    if (s.ghost) return svg`<g class="ghost">${body}</g>`;
    // A flow line. A tap turns it into a connection.
    if (s.flow) return svg`<g class="dg-thing edge" data-i=${i} tabindex="-1" role="button" aria-label=${t('diagram-connection')}>${body}</g>`;
    if (!hit) return svg`<g>${body}</g>`;
    const words = s.text.replace(/^:[a-z0-9-]+\s*/, '') || (isLink(s.k) || hit.k === 'edge' ? t('diagram-connection') : t('diagram-empty'));
    // A cross-link is a curve and a text. Only the curve is a tab stop.
    const stop = hit.k === 'edge' && s.k === 't' ? '-1' : '0';
    // Mark every shape of the open thing, such as a connection's line and its label.
    return svg`<g class="dg-thing ${hit.k === 'edge' ? 'edge' : ''} ${hit.k === 'edge' && hit.branch ? 'branch' : ''} ${sameHit(hit, on) ? 'on' : ''}" data-i=${i} tabindex=${stop} role="button" aria-label=${words}>${body}</g>`;
  }
  render() {
    const { kind, d } = this.view;
    const tg = this.target;
    const on = tg?.hit ?? null;
    const words = this.wording(tg);
    // Fit the column, but keep swimlanes readable and let them scroll.
    const least = kind === 'lanes' ? `max(100%, ${Math.round(d.w * READABLE) / 16}rem)` : '100%';
    const width = this.zoom ? `width:${Math.round(d.w * this.zoom) / 16}rem;max-width:none` : `width:${least};max-width:${d.w / 16}rem`;
    const hint = this.joining === '' ? t('diagram-tap-first-thing-to-join') : this.joining !== null ? t('diagram-tap-thing-to-join-name', { name: this.joining }) : kindHint(kind);
    const own = (id: string) => COMMANDS.find((c) => c.id === `diagram.${id}`)!;
    return html`${
      this.readOnly
        ? nothing
        : html`<to-bar class="dg-bar">${cmdBar([[COMMANDS, this]], {
            'diagram.kind': () => cmdMenu(own('kind'), this, COMMANDS, '', { words: true, caret: true, icon: KIND_ICON[kind] }),
          })}${this.undoTools()}</to-bar>`
    }
      ${this.readOnly ? nothing : hintLine(hint, 'dg-hint')}
      <div class="dg-wrap ${this.joining !== null ? 'joining' : ''}" data-spatial tabindex="-1" @click=${this.onClick} @keydown=${this.onKey} @wheel=${this.onWheel} @scroll=${this.onScroll}>
        <svg class="dg-pic" viewBox="0 0 ${d.w} ${d.h}" style=${kind === 'lanes' ? `${width};--dg-pin:${this.pin}px` : width} xmlns="http://www.w3.org/2000/svg" role="group" aria-label=${kindName(kind)}
          @pointerdown=${this.onDown} @pointermove=${this.onMove} @pointerup=${this.onUp} @pointercancel=${this.onCancel}>
          <defs>${unsafeSVG(arrowDefs('var(--to-ink)'))}</defs>
          ${d.shapes.map((s, i) => (this.pinned(s) ? nothing : this.thing(s, i, d.shapes, on)))}
          ${d.shapes.map((s, i) => (this.pinned(s) ? this.held(s, i, d.shapes, on) : nothing))}
          ${kind === 'lanes' ? svg`<line class="dg-slot" hidden />` : nothing}
        </svg>
        ${d.shapes.length ? nothing : html`<p class="dg-empty to-hint">${t('diagram-tap-here-to-add-first', { thing: thingName(kind).toLowerCase() })}</p>`}
        <to-text class="dg-words" hidden shape="line" no-bubble .blocks=${this.wordsBlocks} .label=${words.label} .placeholder=${words.placeholder}
          @keydown=${{ handleEvent: this.onWordsKey, capture: true }} @focusout=${this.onWordsBlur}
          @text-ops=${this.onOps} @text-enter=${this.onEnter} @text-exit=${this.onExit} @text-escape=${this.onEscape} @text-selectall=${this.onSelectAll}></to-text>
      </div>
      <to-context class="dg-context ${this.shaping ? 'shaping' : ''}" .label=${t('diagram-this-thing')} .items=${this.contextItems(tg)}></to-context>`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToDiagramEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-diagram-editor': ToDiagramEditor;
  }
}
