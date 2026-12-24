/**
 * <to-diagram-editor>: the picture is the editor. Tap empty space and a new thing is made there (in a lane,
 * or in the circles tapped), its words offered and chosen; tap a thing and its words are typed where they are
 * drawn, in a <to-text> laid exactly over them (the Drawing Tool's overlay, placed by `wordsOver`), with the few
 * things to do to it underneath (one more like it, a picture, a connection, take it away); Enter starts the
 * next; drag a thing onto another to put it under or after it, into a set to move it there, and a swimlane's step
 * to the lane and the place it is let go (the others keep theirs; a tap's new step goes last). The
 * kind is a menu in the one bar. Every change is the kernel's operations (model.ts): a `text` op on the line
 * for the words typed, a `splice` when a thing comes or goes, a `move` when one moves; nothing else
 * touches the document.
 *
 * The thing open (or, with its words closed, the thing that has the focus) is the thing in hand: under the words a
 * <to-context> in the standard's order (Move up, Move down, the kind's own, Duplicate | Copy, Cut, Paste | Delete),
 * and the keys of docs/editing.md on a focused thing (arrows go to the nearest thing that way, Alt+Up/Down move it
 * past its neighbour, in a tree Tab and Shift+Tab indent it under the thing before it and bring it out to its grandparent
 * with its children, as the Outliner does, Mod+Alt+Left/Right into the next lane or table, Mod+D, Mod+C/X/V, Delete,
 * Enter). Where it cannot go further in or out Tab moves the focus on, so the keys are never trapped. The words are
 * plain (`no-bubble`, no marks), and plain whatever they hold: the line is written with its separators escaped
 * (model.ts `wordsInto`). Shift+Enter is a second line where the thing draws one ("Name | Role", a
 * date and what happened); a comma ending a thing of a list is the next, as Enter is, and a "+" ending a family's
 * name starts the partner's (anywhere else they are characters). Escape puts them back as they were when opened,
 * Enter or Mod+Enter or a tap elsewhere keeps them. No box ever holds the words apart from the picture (docs/editing.md §5). Undo brings
 * the focus back to the thing that changed.
 *
 * A seating chart's bar has Print place cards: a card a guest, their name large and their table small, eight to
 * a letter sheet with lines to cut along (view.ts `placeCards`), through the kit's print path.
 */
import { html, nothing, svg, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { apply, applyAll, family, normalRuns, parse, runLength, sliceRuns, write, type Block, type Doc, type Op, type Run } from '../../doc/index.ts';
import { cmdMenu, cmdTool, hintLine } from '../../kit/ui/bar.ts';
import { contextOf, drawnIn, runKey, typesOn } from '../../kit/core/commands.ts';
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
  joins,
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

/** The least share of its size a swimlane is drawn at, fitted to the column (a step's words some 11px at the usual size); wider, it scrolls. */
const READABLE = 0.6;
/** Each shape by the name Draw's Insert ▾ gives it. */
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
/** Each shape drawn small, as its button shows it; its kind's usual one an outline dashed. */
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

/** The page's own colours, so a diagram looks right in the dark too. */
/** The page's ink, paper and shade; words on a color's tint are in that color in the light, and in the page's ink in the dark, where a dark color on its dark tint is hard to read. */
const THEME: Theme = { ink: 'var(--to-ink)', paper: 'var(--to-surface)', shade: 'var(--to-surface-2)', onTint: (color) => `light-dark(${color}, var(--to-ink))` };

export interface DiagramView {
  kind: KindId;
  d: Diagram;
}

/**
 * What the words over the picture are editing: a thing of a line of the document (`at`; the characters of the
 * line its words take, `span`), or a name that is not one line's words (a lane, a thing only connections name, a
 * connection's words), written back wherever the name is.
 */
interface Target {
  hit: Hit;
  at: number;
  span: [number, number];
  /** A second line is kept, as the line's " | " (a timeline's event: its date, then ": " and what happened). */
  lines: boolean;
  dated: boolean;
  /** The name as it stands, for a name renamed wherever it is. */
  name: string;
}

type Drag = { i: number; hit: Hit; x: number; y: number; moved: boolean };

const OBJ = '￼';
const plain = (runs: Run[]) => charsOf(runs).split(OBJ).join('').replace(/\s+/g, ' ').trim();
/** What the words over the picture hold while nothing is open: they are always there, so a tap can focus them at once. */
const IDLE: Block[] = [{ k: 'p', runs: [] }];
const sameHit = (a: Hit | null | undefined, b: Hit | null | undefined) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

/** Where an edit leaves the thing in hand: before it (what undo comes back to) and after it (what redo does). */
interface Mark {
  before: Hit | null;
  after: Hit | null;
}

/** What this page last copied: the bar's Paste falls back on it when the system's clipboard may not be read. */
let copied: { text: string; html: string } | null = null;

/** Clipboard data as blocks: our own TLO whole (connections too); anything else as lines of words. */
function pastedBlocks(data: { text: string; html: string }): Block[] {
  if (data.html.includes(`content="${GENERATOR}"`)) return parse(data.text).blocks;
  const p = pasteFrom(data, 'lines');
  if (!p) return [];
  return 'blocks' in p ? p.blocks : [{ k: 'li', depth: 0, runs: p.runs }];
}

export class ToDiagramEditor extends DocElement<DiagramView> {
  static properties: PropertyDeclarations = { target: { state: true }, joining: { state: true }, zoom: { state: true } };
  /** The thing whose words are open, or null. */
  declare target: Target | null;
  /**
   * Joining, armed (the bar's Join, the thing's own Join): the name of the thing the connection starts from, and the
   * next thing tapped is its other end; '' while the first end is still to be tapped. Null when not joining.
   */
  declare joining: string | null;
  /** The picture's scale: 0 fits it to the width. */
  declare zoom: number;
  private drag: Drag | null = null;
  /** When a drag last ended: the click that follows it is not a tap. */
  private quietUntil = 0;
  /** Counts the times the words are opened: a burst of typing is one undo step within one opening only. */
  private session = 0;
  /** The document as it was when the words were opened (Escape puts it back), and the thing they were opened on. */
  private openText: string | null = null;
  private openHitAt: Hit | null = null;
  /** The words over the thing open, as <to-text> holds them: one block, its lines the thing's lines. */
  private wordsBlocks: Block[] = IDLE;
  /** Escape is taking the typing back: the undos it makes move nothing. */
  private restoring = false;
  /** A Mod+C, X or V whose clipboard event has not come (Safari sends none with nothing selected): done by hand. */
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
    // The picture as it would be with the next thing in it, every shape naming the document's own lines and
    // connections (those after the ghost one back by one), the ghost and the lines that reach it drawn as ghosts.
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
    // On the document: with nothing selected a browser may send the event to the body rather than the thing.
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener);
    document.addEventListener('pointerdown', this.onOutside, true);
    // Two fingers zoom the picture about them and pan it, read as every spatial canvas reads them.
    this.unpinch = pinchZoom(this, {
      frame: () => this.wrap,
      picture: () => this.querySelector('svg.dg-pic'),
      zoom: () => this.shown(),
      held: () => !!this.drag,
      start: () => {
        // A second finger: the drag the first began is let go, and the tap it would end in is not one.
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
  /** An edit that moves the thing in hand from `before` to `after`, so undo and redo can give it back. */
  change(ops: Op[], before: Hit | null, after: Hit | null = before, key?: string) {
    this.edit(ops, key, { before, after } satisfies Mark);
  }
  /** Undo or redo: the words close, and the focus goes to the thing that changed (where it was, else where the change begins). */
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
  /** The foot of the picture's frame: the things to do to a thing sit under it, off the picture. */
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
  /** The drawn thing for a hit (or, with none, for the line at `at`). */
  private gOf(hit: Hit | null, at = -1): SVGGElement | null {
    const shapes = this.view.d.shapes;
    let i = hit ? shapes.findIndex((s) => sameHit(s.hit, hit)) : -1;
    if (i < 0 && at >= 0) i = shapes.findIndex((s) => s.hit?.k === 'line' && s.hit.at === at);
    return i >= 0 ? this.querySelector<SVGGElement>(`.dg-pic g.dg-thing[data-i="${i}"]`) : null;
  }
  /** Where a person starts: the picture itself, nothing being edited. */
  async focusFirst() {
    await this.updateComplete;
    this.wrap?.focus({ preventScroll: true });
  }
  /** The focus on a thing once the picture is drawn again; on the picture itself when the thing is gone. */
  private async focusThing(hit: Hit | null, at = -1) {
    await this.updateComplete;
    (this.gOf(hit, at) ?? this.wrap)?.focus({ preventScroll: true });
  }

  /* ---------- the words, typed where they are drawn ---------- */

  private get wordsEl(): ToText | null {
    return this.querySelector<ToText>('to-text.dg-words');
  }
  /** What the words are called, and what they say while empty, for a target. */
  private wording(tg: Target | null): { label: string; placeholder: string } {
    const kind = this.view.kind;
    const h = tg?.hit;
    if (h?.k === 'edge') return { label: t('diagram-what-connection-says'), placeholder: t('diagram-what-connection-says') };
    if (h?.k === 'lane') return { label: t('diagram-lanes-name'), placeholder: t('diagram-who') };
    return { label: thingName(kind), placeholder: newWords(kind, h?.k === 'line' && typeof h.part === 'number') };
  }
  /**
   * A thing's words as a target and as the words over it show them: the part of its line the thing draws (an
   * icon in front left where it is, drawn on the thing), its " | " as line breaks; a timeline's date its first line.
   */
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
  /** The words over a line's thing, as its line writes them (model.ts `wordsInto`). */
  private lineRuns(tg: Target, runs: Run[]): Run[] {
    const b = this.doc.blocks[tg.at];
    return b?.k === 'li' && tg.hit.k === 'line' ? wordsInto(this.view.kind, lineOf(b, tg.at), tg.hit.part, runs) : runs;
  }

  /**
   * The words of a thing, over it, the caret (or a selection) at [from, to) of them, all of them chosen when none
   * is given. Focused here, synchronously, in the tap's, the key's or the menu's own handler, as the Drawing Tool's
   * are: iOS lets the focus in and raises the keyboard only so.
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
   * The words laid exactly over the thing's own (which it draws blank meanwhile): the same font at the size the
   * picture shows it, in the wrap's frame so they scroll with the picture.
   */
  private placeWords() {
    const el = this.wordsEl;
    const tg = this.target;
    const wrap = this.wrap;
    const pic = this.querySelector<SVGSVGElement>('.dg-pic');
    const { d } = this.view;
    // A connection's words open where they are drawn, beside its line, where it has any.
    const s = tg ? (d.shapes.find((x) => x.k === 't' && tg.hit.k === 'edge' && sameHit(x.hit, tg.hit)) ?? d.shapes[this.indexOf(tg)]) : undefined;
    if (!el || !s || !wrap || !pic) return;
    const r = pic.getBoundingClientRect();
    const box = wrap.getBoundingClientRect();
    // Measured on the screen, set in the wrap's own lengths, which are the screen's.
    // Beside an icon the words sit right of it, as Draw sets them: half the icon and its gap further on.
    const f = fitLabel(s);
    const by = f.big && s.k !== 't' ? ((f.laid.px * f.big + 6) / 2) * (r.width / d.w) : 0;
    // A lane's name is where it is held as the picture scrolls across (pinned, below).
    const held = this.pinned(s) ? this.pin * (r.width / d.w) : 0;
    const w = wordsOver(s, d.shapes, r.width / d.w, r.left - box.left + wrap.scrollLeft + by + held, r.top - box.top + wrap.scrollTop, THEME);
    Object.assign(el.style, w.style);
    el.classList.toggle('left', w.left);
    el.classList.toggle('wrap', w.wrap);
  }
  /**
   * A new thing: in the document at once, its words offered (the kind's "New idea", "Name", a table's next name)
   * and chosen, so the first letter typed replaces them; Escape takes it away again. The words open over it.
   */
  /** A draft's line with its words offered where none were given ("Step", "New idea"), and where they are. */
  private offered(d: Draft): { block: Extract<Block, { k: 'li' }>; sel: [number, number] } {
    const kind = this.view.kind;
    const [a, b] = d.sel;
    if (a !== b) return { block: d.block, sel: [a, b] };
    const words = newWords(kind, isListed(kind) && !!lineOf(d.block, d.at).key);
    const runs = normalRuns([...sliceRuns(d.block.runs, 0, a), { t: words }, ...sliceRuns(d.block.runs, a, runLength(d.block.runs))]);
    return { block: { ...d.block, runs }, sel: [a, a + words.length] };
  }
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
  /** The next thing offered as a ghost, the focus on it (where it adds one line; one more of a list is not offered). */
  private offerNext(d: Draft | null) {
    if (!d || d.n !== 0) return;
    this.ghost = { doc: this.doc, draft: d, block: this.offered(d).block };
    this.view = this.read(this.doc);
    this.requestUpdate();
    void this.updateComplete.then(() => this.querySelector<SVGGElement>('.dg-pic g.ghost[tabindex]')?.focus({ preventScroll: true }));
  }
  /** The ghost let go, if there is one: the picture as the document has it. */
  private dropGhost() {
    if (!this.ghost) return;
    this.ghost = null;
    this.view = this.read(this.doc);
    this.requestUpdate();
  }
  /** The ghost tapped (or Enter on it): made real, its words open and chosen. */
  private realize() {
    const g = this.ghost;
    if (!g) return;
    this.dropGhost();
    this.openDraft(g.draft);
  }
  /**
   * A swimlane's own line tapped: a connection in the document from now, its words open to be typed. Closed with
   * none, or with Escape, it is taken away again, and the document is as it was (Paul, 2026-10-18: "I cannot select a
   * connection between steps").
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
  /** Back to the document as it was (`text`), by undoing: the words' Escape, a tapped line left without words. */
  private restore(text: string) {
    this.restoring = true;
    try {
      for (let n = 0; n < 200 && this.canUndo && write(this.doc) !== text; n++) this.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
    } finally {
      this.restoring = false;
    }
  }
  /** The thing drawn for the characters [a, b) of line `at`: the smallest part of it that holds them. */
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
  /** Done with the words: hidden, and a list they leave tidied. */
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
      // The caret goes with them: Safari keeps it in the hidden words, where the picture's next Backspace would delete
      // what draws them, and nothing typed after shows (Paul, 2026-10-18).
      if (el.contains(getSelection()?.anchorNode ?? null)) getSelection()?.removeAllRanges();
      el.blocks = this.wordsBlocks;
    }
    this.ctx?.hide();
    const flow = this.flowEdge;
    this.flowEdge = null;
    // A swimlane's own line, tapped and given no words (nor a plain line in place of its arrow), goes back to being one.
    if (flow && tg.hit.k === 'edge' && tg.hit.at === flow.at) {
      const e = edgesOf(this.doc).find((x) => x.at === flow.at);
      if (e && !e.label && e.dir === '->') this.restore(flow.before);
    }
    if (tidyUp && tg.at >= 0) this.edit(tidy(this.doc, tg.at));
  }
  /** Done: the words kept, the focus back on the thing they were opened on. */
  shutAndFocus() {
    const hit = this.target?.hit ?? null;
    this.shut();
    void this.focusThing(hit);
  }

  private onOps = (e: CustomEvent<TextOps>) => {
    e.stopPropagation();
    this.applyWords(e.detail.ops, e.detail.kind);
  };
  /** The words' ops: applied to their block, handed back, and the thing's words written where they belong, so the picture follows. */
  private applyWords(ops: Op[], kind?: string) {
    const tg = this.target;
    const el = this.wordsEl;
    if (!tg || !el) return;
    const was = charsOf(this.wordsBlocks[0]?.k === 'p' ? this.wordsBlocks[0].runs : []);
    const blocks = applyAll({ head: {}, blocks: this.wordsBlocks }, ops).blocks;
    // One block of words: anything that came as more is folded into the first, a line break between.
    let runs: Run[] = blocks.flatMap((b, n) => [...(n ? [{ t: '\n' }] : []), ...('runs' in b ? b.runs : [])]);
    // The keys that act at the end of the words: a comma in a list is the next thing, as Enter is; a plus after a
    // family's name starts the partner's. Anywhere else they are the characters they are.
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
  /** Enter: the next thing like this one, made and its words open. Shift+Enter a second line, where the thing draws one. */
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
    // Enter is done with the words (Paul, 2026-10-18: "When I'm editing a node and hit return don't auto-add the next
    // node. Just let it sit"); after a new thing, the next is offered as a ghost, real only if it is tapped.
    if (this.fresh !== this.session || tg.hit.k === 'edge' || tg.hit.k === 'lane') return this.shutAndFocus();
    this.shut();
    this.offerNext(nextThing(this.doc, tg.hit));
  };
  /** Done with these words, and the next thing like this one made, its words open (Enter; a comma ending a thing of a list). */
  private next(tg: Target) {
    this.shut();
    const d = nextThing(this.doc, tg.hit);
    if (d) this.openDraft(d);
    else void this.focusThing(tg.hit);
  }
  /** Backspace at the start: a thing with no words left goes. */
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
  /** Escape, once <to-text> has closed its boxes and collapsed its words: the words as they were when opened (a new thing gone again), the thing still in hand. */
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
  /** Mod+A with the words already whole: there is no choosing every thing of a picture, so the words stay chosen. */
  private onSelectAll = (e: Event) => e.stopPropagation();
  /**
   * Keys in the words, before <to-text> sees them: Mod+Enter is done; the words are plain, so the marks' keys do
   * nothing; Mod+D, Alt+Up/Down and, in a tree, Tab and Shift+Tab act on the thing open, as they do on a focused one.
   */
  private onWordsKey = (e: KeyboardEvent) => {
    if (e.isComposing || !(e.target as Element).closest?.('to-text')) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (runKey(e, WORDS, this)) return void e.stopPropagation();
    if (mod && !e.altKey && (e.shiftKey ? k === 'x' || k === 'h' : k === 'b' || k === 'i' || k === 'u' || k === 'k')) return void (e.preventDefault(), e.stopPropagation());
  };
  /** The focus gone from the words by the keys (Tab) to somewhere not the picture, the things under them or a box of theirs: done with them. */
  private onWordsBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Element | null;
    if (!this.target || !to || this.contains(to) || to.closest?.('to-context, [popover], dialog')) return;
    this.shut();
  };

  private indexOf(tg: Target): number {
    return this.view.d.shapes.findIndex((s) => sameHit(s.hit, tg.hit));
  }

  /* ---------- the things to do to the thing open ---------- */

  /**
   * The thing Enter offers after a new one (Paul, 2026-10-18: "auto-add a ghost node. If I tap the ghost node next,
   * then make it real. If I don't, then remove it"): drawn, never in the document, for the document it was made for.
   */
  private ghost: { doc: Doc; draft: Draft; block: Extract<Block, { k: 'li' }> } | null = null;
  /** The session of words a new thing opened (a tap on empty space, Insert, Add, a ghost made real): Enter offers the next. */
  private fresh = -1;
  /** A swimlane's own line made a connection when tapped, to be given words: taken away again if it is given none. */
  private flowEdge: { at: number; before: string } | null = null;
  /** The thing whose shapes the row shows in place of its things to do, while it does (Shape). */
  private shaping: Extract<Hit, { k: 'line' }> | null = null;
  /**
   * Shape, from the thing's row: the row becomes the shapes, each drawn, the one it has pressed (Paul, 2026-10-18:
   * "preview shapes as a horizontal submenu"); one chosen, or Back, and the row is its things to do again.
   */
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
  /* ---------- the thing in hand: moved, duplicated, copied, pasted, taken away ---------- */

  /** The thing open, or the thing that has the focus. */
  private inHand(): Hit | null {
    const tg = this.target;
    if (tg) return tg.hit;
    const g = (document.activeElement as Element | null)?.closest?.('g.dg-thing');
    return g && this.contains(g) ? (this.view.d.shapes[+(g as SVGGElement).dataset.i!]?.hit ?? null) : null;
  }
  /** After an edit to the thing in hand: its words open on it again where it now is, or the focus on it. */
  private async reopenOn(hit: Hit | null, open: boolean, fresh = false, sel?: [number, number]) {
    if (!open || hit?.k !== 'line') return this.focusThing(hit);
    await this.updateComplete;
    if (!this.gOf(hit) || !this.targetFor(hit)) return this.focusThing(hit);
    this.open(hit, sel, fresh);
  }
  /** Past its neighbour (Alt+Up/Down, Move up/down); the words stay open on it if they were. */
  move(hit: Hit, by: 1 | -1) {
    const r = moveThing(this.doc, hit, by);
    if (!r) return;
    const open = !!this.target;
    this.change(r.ops, hit, r.hit);
    void this.reopenOn(r.hit, open);
  }
  /** Whether a tree's thing can go in under the thing before it (1) or out to its grandparent (-1). */
  canShift(hit: Hit, by: 1 | -1): boolean {
    return !!(by > 0 ? demoteThing : promoteThing)(this.doc, hit);
  }
  /**
   * Indent (Tab) or bring out (Shift+Tab) a tree's thing with its family. Open words are kept first, as Enter keeps
   * them, and opened again on the thing where it now is, the caret where it was; one undo step takes the move back.
   */
  shift(hit: Hit, by: 1 | -1) {
    const r = (by > 0 ? demoteThing : promoteThing)(this.doc, hit);
    if (!r) return;
    const open = !!this.target;
    const s = this.wordsEl?.sel;
    const sel: [number, number] | undefined = open && s ? [s.anchor.offset, s.focus.offset] : undefined;
    // A new thing is a new one still: Enter offers the next.
    const isNew = open && this.fresh === this.session;
    this.shut();
    this.change(r.ops, hit, r.hit);
    void this.reopenOn(r.hit, open, true, sel).then(() => isNew && (this.fresh = this.session));
  }
  /** Into the next lane or to the next table (Mod+Alt+Left/Right). */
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
  /** The thing as our clipboard carries it: TLO, and our HTML with the marker. */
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
  /** Copy, cut and paste from the keys while a thing (or the picture) has the focus; words being typed are <to-text>'s own. */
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
  /** The context bar's Copy and Cut: the system clipboard as the page may write it, and this page's own memory of it. */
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
  /** The context bar's Paste: the system clipboard if the page may read it, else what was last copied here. */
  async pasteIn(hit: Hit | null) {
    let data = { text: '', html: '' };
    try {
      data = await clipOfItems(await navigator.clipboard.read());
    } catch {
      try {
        data.text = await navigator.clipboard.readText();
      } catch {
        // Refused: this page's own copy.
      }
    }
    if (!data.text && copied) data = copied;
    const blocks = pastedBlocks(data);
    if (blocks.length) this.paste(hit, blocks);
  }

  /** The things to do to the thing open (commands.ts), in the standard's order: Move up, Move down, the kind's own, a tree's Indent and Bring out, Duplicate | Copy, Cut, Paste | Delete. */
  private contextItems(tg: Target | null): ContextEntry[] {
    if (tg?.hit && this.shaping && sameHit(this.shaping, tg.hit)) return this.shapeItems(this.shaping);
    return tg?.hit ? (contextOf(COMMANDS, this) as ContextEntry[]) : [];
  }
  /** A new thing, its words opened (Add under it, Add a step). */
  addFrom(d: Draft | null) {
    this.shut();
    if (d) this.openDraft(d);
  }
  /** Insert ▾'s thing: a new one, its words offered. */
  addThing() {
    this.shut();
    this.openDraft(newThing(this.doc));
  }
  setKindTo(k: KindId) {
    this.shut();
    this.change(setKind(this.doc, k), null);
    // Chosen once, never typed: into the link at once, not when typing would pause, so a reload straight after
    // keeps it (a reload follows the address as it was when it began; Paul, 2026-10-18: "I switch to swimlanes. It
    // works. I reload the URL, it's back to family tree").
    currentHash();
  }
  /** A connection drawn as a plain line or an arrow. */
  toggleArrow(hit: Hit, arrow: boolean) {
    if (hit.k === 'edge') this.change((hit.branch ? setBranch : setEdge)(this.doc, hit.at, { dir: arrow ? '--' : '->' }), hit);
  }
  printCards() {
    void printPages(placeCards(this.doc), this.doc.head.title || t('diagram-place-cards'));
  }
  /** A thing's name, for whether it can be joined from. */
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
  /** A tap on the picture: on a thing, its words (or the other end of a connection being made); on empty space, a new thing there. */
  /**
   * Read-only, a thing activated (a click, a tap, Enter on it) is picked (kit/core/element.ts "docpick"): its line's
   * block (`at`, -1 for a thing only connections or a lane name), what it is (`thing`: a line's `line`, a connection's
   * `edge`, a lane's `lane`, a name's `node`), its words as drawn (`words`), and for a line which of its parts (`part`:
   * the whole, its key, its words, or a thing of its list by place) and for a name or a lane the name (`name`).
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
  private onClick = (e: MouseEvent) => {
    if (performance.now() < this.quietUntil || (e.target as Element).closest('.dg-words')) return;
    const g = (e.target as Element).closest<SVGGElement>('g.dg-thing');
    const shape = g ? this.view.d.shapes[+g.dataset.i!] : undefined;
    const hit = shape?.hit;
    // The ghost tapped is made real; anything else tapped lets it go first (the hit is already the document's).
    if (shape?.ghost && this.ghost) return this.realize();
    this.dropGhost();
    if (this.target) return this.shut();
    if (shape?.flow && this.joining === null) return this.openFlow(shape.flow);
    if (this.joining !== null) return this.joinTo(hit);
    if (hit) return this.open(hit);
    const [x, y] = this.point(e);
    this.openDraft(newThing(this.doc, (this.view.kind === 'lanes' ? laneAt : regionAt)(this.view.d, x, y)));
  };
  /**
   * Join, from the bar or the thing's own row: armed from the thing in hand (open or focused), the next thing tapped
   * is joined to it; with nothing in hand, the next two tapped are joined. Pressed again, or Escape, disarms it.
   */
  armJoin() {
    if (this.joining !== null) return void (this.joining = null);
    const hit = this.inHand();
    const from = hit && hit.k !== 'edge' && hit.k !== 'lane' ? this.nameOf(hit) : '';
    this.shut();
    this.joining = from;
    // The focus on the picture, where Escape is heard.
    void this.focusThing(from ? hit : null);
  }
  /** A thing tapped (or Enter on it) while joining: the first end taken, or the connection made and joining done. */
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
      // A swimlane's step by its words, and its lane's where two steps have the same ones.
      return this.view.kind === 'lanes' ? stepName(linesOf(this.doc), lineOf(b, hit.at)) : lineOf(b, hit.at).all.words;
    }
    return hit.k === 'edge' ? '' : hit.name;
  }
  /** A press outside the words, the things under them, the picture and the bar: the words close (kept), as a menu's would. */
  private onOutside = (e: PointerEvent) => {
    const at = e.target as Element | null;
    // A press anywhere but the picture lets a ghost go (in the picture, the tap decides).
    if (this.ghost && at && !this.wrap?.contains(at)) this.dropGhost();
    if (!this.target) return;
    if (!at || this.wrap?.contains(at) || at.closest?.('to-context, dialog, [popover], to-bar')) return;
    this.shut();
  };
  /** The thing nearest the focused one in an arrow's direction. */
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
  /** The thing a key is typed on, while the commands answer it (commands.ts); null on the picture itself. */
  here: Hit | null = null;
  /** Keys on the picture (commands.ts): on a focused thing, the standard's (docs/editing.md §1, §5); on the picture, Escape stops a join. */
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const at = e.target as Element;
    // On the ghost, Enter or Space makes it real; so does a letter typed, which the words then take, as the focus
    // is in them before the key types (Paul, 2026-10-18: "and I start typing, make the ghost item real then too").
    // Any other key lets it go.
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
    // Select all: never the page's words under the picture.
    if (mod && !e.altKey && !e.shiftKey && k === 'a') return void e.preventDefault();
    const g = at.closest<SVGGElement>('g.dg-thing');
    const hit = g ? this.view.d.shapes[+g.dataset.i!]?.hit : undefined;
    const clip = mod && !e.altKey && !e.shiftKey ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[k as 'c' | 'x' | 'v'] : undefined;
    if (clip && (hit || clip === 'paste') && this.joining === null) {
      // Not prevented: the browser's own copy, cut or paste event follows and does it. If none comes, by hand.
      this.clipPending = clip;
      setTimeout(() => {
        if (this.clipPending !== clip) return;
        this.clipPending = null;
        if (clip === 'paste') void this.pasteIn(hit ?? null);
        else if (hit) this.copyOut(hit, clip === 'cut');
      });
      return;
    }
    // A character typed on a thing goes after its words, which take the key as the focus is in them before it types.
    if (hit && this.joining === null && typesOn(e)) return this.open(hit, [Infinity, Infinity]);
    this.here = g && hit ? hit : null;
    try {
      runKey(e, PICTURE, this);
    } finally {
      this.here = null;
    }
  };
  /** Enter or Space on a thing: its words open, or a join ends on it. */
  openKey(hit: Hit) {
    if (this.joining !== null) return this.joinTo(hit);
    this.open(hit);
  }
  /** An arrow on a thing: the nearest thing that way takes the focus. */
  nearestKey(e: KeyboardEvent): boolean {
    const g = (e.target as Element).closest<SVGGElement>('g.dg-thing');
    const to = g && this.nearest(g, e.key);
    to?.focus({ preventScroll: true });
    return !!g;
  }
  /** The first arrow on the picture goes in, to its first thing. */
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
      // A pointer the browser no longer knows of: the drag goes on without the capture.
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
   * Where a step of a swimlane let go at (x, y) would go: the lane under it, and before the nearest step to the right
   * of the point (in the column steps stand in side by side, the one nearest it up or down), as its sibling; past
   * the last, at the end. `slot` is that step's place among the others in their order, as placeStep takes it, the
   * dragged one's branches left out; `at` where the line that shows it is drawn, in the gap before that step.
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
  /** The thing under the pointer, the one being dragged aside. */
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

  /** Mod with the wheel (a trackpad's pinch is one) zooms the picture; the wheel alone scrolls. */
  /**
   * Swimlanes scrolled across: their names held at the frame's left edge, over a strip of their band, so the steps
   * far along still say whose they are (drawn last, over them; the stylesheet's .dg-pin moves them by --dg-pin).
   */
  private onScroll = () => {
    const pic = this.querySelector<SVGSVGElement>('.dg-pic');
    if (this.view.kind !== 'lanes' || !pic || !this.wrap) return;
    this.pin = (this.wrap.scrollLeft * this.view.d.w) / pic.getBoundingClientRect().width;
    pic.style.setProperty('--dg-pin', `${this.pin}px`);
    if (this.target?.hit.k === 'lane') this.placeWords();
  };
  /** How far across, in the picture's own units, swimlanes' names are held (onScroll). */
  private pin = 0;
  /** A swimlane's name, or the "+" of the band for a new one: held at the left as the picture scrolls. */
  private pinned(s: DShape): boolean {
    return this.view.kind === 'lanes' && s.k === 't' && (s.hit?.k === 'lane' || (!s.hit && s.text === '+'));
  }
  /** A pinned name over the left of its band: the surface, then the band's own colour, then the name. */
  private held(s: DShape, i: number, all: DShape[], on: Hit | null) {
    const band = all.find((b) => b.region !== undefined && b.y <= s.y && s.y <= b.y + b.h);
    const strip = band ? { ...band, w: s.x + s.w + 4 - band.x } : undefined;
    return svg`<g class="dg-pin">${strip ? svg`<rect x=${strip.x} y=${strip.y} width=${strip.w} height=${strip.h} fill="var(--to-surface)" />${unsafeSVG(shapeSvg(strip, all, THEME, false))}` : nothing}${this.thing(s, i, all, on)}</g>`;
  }
  private onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.zoomBy(-Math.sign(e.deltaY) * 0.25);
  };
  zoomBy(by: number) {
    this.zoom = Math.max(0.25, Math.min(3, Math.round((this.shown() + by) * 4) / 4));
  }
  /** The zoom as the picture is drawn: its own, or (fitted to the width) the width it has over its natural one. */
  private shown(): number {
    const pic = this.querySelector<SVGSVGElement>('svg.dg-pic');
    return this.zoom || (pic ? pic.getBoundingClientRect().width / (this.view.d.w * remScale()) : 1);
  }

  /* ---------- drawing ---------- */

  private thing(s: DShape, i: number, all: DShape[], on: Hit | null) {
    const hit = s.hit;
    // The thing whose words are being typed is drawn with them hidden (the stylesheet's .on text): the words over it
    // hold them, nothing doubles, and its icon stays drawn, a new one at once (Paul, 2026-10-18).
    const body = unsafeSVG(shapeSvg(s, all, THEME, !!hit || !!s.flow));
    // The ghost: drawn faint, a tap (or Enter) away from being real; the lines that reach it, faint with it.
    const box = !isLine(s.k) && s.k !== 'w' && s.k !== 'v' && s.k !== 't';
    if (s.ghost && box) return svg`<g class="dg-thing ghost" data-i=${i} tabindex="0" role="button" aria-label=${s.text}>${body}</g>`;
    if (s.ghost) return svg`<g class="ghost">${body}</g>`;
    // A swimlane's own line: tapped, a connection to give words to.
    if (s.flow) return svg`<g class="dg-thing edge" data-i=${i} tabindex="-1" role="button" aria-label=${t('diagram-connection')}>${body}</g>`;
    if (!hit) return svg`<g>${body}</g>`;
    const words = s.text.replace(/^:[a-z0-9-]+\s*/, '') || (isLink(s.k) || hit.k === 'edge' ? t('diagram-connection') : t('diagram-empty'));
    // A mind map's cross-link is a curve and its words beside it: one stop for the keys, the curve.
    const stop = hit.k === 'edge' && s.k === 't' ? '-1' : '0';
    // Every shape drawn for the thing open is it: a connection's line and its words alike (its words not twice).
    return svg`<g class="dg-thing ${hit.k === 'edge' ? 'edge' : ''} ${hit.k === 'edge' && hit.branch ? 'branch' : ''} ${sameHit(hit, on) ? 'on' : ''}" data-i=${i} tabindex=${stop} role="button" aria-label=${words}>${body}</g>`;
  }
  render() {
    const { kind, d } = this.view;
    const tg = this.target;
    const on = tg?.hit ?? null;
    const words = this.wording(tg);
    // Fitted to the column, but swimlanes no smaller than READABLE of their size: wider, the frame scrolls across (Paul,
    // 2026-10-18: "past four nodes in width it gets too small to read").
    const least = kind === 'lanes' ? `max(100%, ${Math.round(d.w * READABLE) / 16}rem)` : '100%';
    const width = this.zoom ? `width:${Math.round(d.w * this.zoom) / 16}rem;max-width:none` : `width:${least};max-width:${d.w / 16}rem`;
    const hint = this.joining === '' ? t('diagram-tap-first-thing-to-join') : this.joining !== null ? t('diagram-tap-thing-to-join-name', { name: this.joining }) : kindHint(kind);
    const own = (id: string) => COMMANDS.find((c) => c.id === `diagram.${id}`)!;
    return html`${
      this.readOnly
        ? nothing
        : html`<to-bar class="dg-bar">
            ${cmdMenu(own('kind'), this, COMMANDS, 'dg-kind', { words: true, caret: true, icon: KIND_ICON[kind] })}
            <to-insert .items=${drawnIn(COMMANDS, 'menu:insert', this)}></to-insert>
            ${joins(kind) ? cmdTool(own('join'), this) : nothing}
            ${cmdTool(own('cards'), this, { cls: 'dg-cards', keep: false })}
            ${cmdTool(own('zoomout'), this, { keep: false })} ${cmdTool(own('zoomin'), this, { keep: false })}
            ${this.undoTools()}
          </to-bar>`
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
