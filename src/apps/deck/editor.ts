/**
 * <to-deck-editor>: the Presentation Builder. The current slide is drawn at its real shape, with a <to-text> for each
 * part: the headline, the words (two for two columns) and the speaker notes. Each <to-text> holds a span of the
 * document's blocks, so its operations are moved by the span's start before they are applied (`offset`).
 *
 * The thumbnails are rows of the kit's rows controller (kit/text/rows.ts). The show, its own keys and the presenter's
 * window are here too. docs/editing.md, sections 6 and 8, describes the keys.
 */
import { html, nothing, type PropertyValues } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { motion, reducedMotion } from '../../kit/draw/motion.ts';
import { pinchZoom } from '../../kit/ui/pinch.ts';
import { AppWindow, ChevronDown, ChevronUp, GripVertical, StickyNote } from 'lucide';
import { applyAll, parse, plainText, write, type Block, type Doc, type Op } from '../../doc/index.ts';
import { lookup } from '../../kit/core/app.ts';
import { cmdBar, tool } from '../../kit/ui/bar.ts';
import { coarse, runKey } from '../../kit/core/commands.ts';
import { FORMAT, INDENT, OUTDENT } from '../../kit/text/text-commands.ts';
import COMMANDS, { EDIT, SHOW } from './commands.ts';
import { docToHtml, linkToFence, pasteFrom, plainOf, pasted } from '../../kit/text/clipboard.ts';
import { editFence, editTable, makeDoc, newTable } from '../../kit/ui/doc-dialog.ts';
import { pageSvg } from '../../kit/draw/draw.ts';
import { DocElement, firstAt, type Entry, type Picked } from '../../kit/core/element.ts';
import { icon, iconNamed, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import { toast } from '../../kit/core/say.ts';
import { noteMarks, type NoteMark, type ToNotes } from '../../kit/draw/notes.ts';
import { askDocLink } from '../../kit/ui/insert-dialogs.ts';
import type { MenuItem, ToMenu } from '../../kit/ui/menu.ts';
import { LOCKED_LANG, isOpened } from '../../kit/share/locked.ts';
import { host } from '../../kit/core/host.ts';
import { OPENED_EVENT, openPlaced } from '../../kit/ui/locked-doc.ts';
import { Rows, type Clip, type RowItem, type RowRange, type RowSpan } from '../../kit/text/rows.ts';
import type { Sel } from '../../kit/text/textops.ts';
import type { NoteAt, TextOps, ToText } from '../../kit/text/text.ts';
import {
  addSlide,
  duplicateSlides,
  isBlank,
  joinHeadline,
  loosen,
  moveSlide,
  removeSlide,
  setHead,
  slideBlocks,
  setIcon,
  setLayout,
  setSub,
  settingsOf,
  slidesOf,
  type Format,
  type Layout,
  type Settings,
  type Slide,
} from './model.ts';
import { closingPage, emptySlide, wantsClosing, geometryOf, layoutSlide, lookOf, pageCount, pageOf, pageSize, sheetsOf, SH, slidePage, slideSteps, subPage, SW, type Look } from './view.ts';
import { Presenter } from './presenter.ts';
import { PLAIN_ON_DARK } from './theme.ts';
import { drawnDark, onTheme } from '../../kit/ui/theme.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/doc-dialog.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import '../../kit/draw/notes.ts';
import '../../kit/text/text.ts';
import './style.css';
import { qrBlock } from '../../kit/draw/qr-picture.ts';
import { chooseImageFile, imagesKept, putImage } from '../../kit/draw/image-picture.ts';

export const tag = 'to-deck-editor';

/** The parts of a slide that can be typed in. */
type Field = 'title' | 'words' | 'right' | 'notes';
/** The selection before an edit, for undo: the slide, and the slides chosen or the caret in a part. */
interface Mark {
  slide: number;
  range?: RowRange<number>;
  field?: Field;
  sel?: Sel | null;
  /** The footnote that was typed in, so that undo returns to it. */
  note?: number;
}
/** Two clicks within this many ms show the whole slide at once. */
const FAST = 350;

/** Moves operations on a span to the span's place in the document. */
export function offset(ops: Op[], by: number): Op[] {
  return ops.map((op) => {
    if (op.op === 'head') return op;
    if (op.op === 'move') return { ...op, at: op.at + by, to: op.to + by };
    return { ...op, at: op.at + by };
  });
}

export class ToDeckEditor extends DocElement<Slide[]> {
  static properties = {
    cur: { state: true },
    showing: { state: true },
    shown: { state: true },
    leaving: { state: true },
    noting: { state: true },
    sheets: { state: true },
    subMenu: { state: true },
  };
  /** The slide being edited. */
  declare cur: number;
  /** The slide being presented, or -1. */
  declare showing: number;
  /** How many steps of it have been revealed. */
  declare shown: number;
  /** The slide being left during a transition, or -1. */
  declare leaving: number;
  /** Whether the show has its speaker notes open. */
  declare noting: boolean;
  /** Whether a printed format shows its sheets instead of its pages. */
  declare sheets: boolean;
  /** Whether the menu of the slide's document is open. */
  declare subMenu: boolean;
  /** The speaker's own window while presenting. */
  private presenter: Presenter | null = null;
  /** Set when a show link ("?show") started the show. The exit button then says "Edit this deck". */
  private fromLink = false;
  /** The last selection reported, and its part of the slide. */
  private sel: Sel | null = null;
  private field: Field = 'title';
  private forwards = true;
  private settle = 0;
  private lastClick = 0;
  /** The show's zoom, 1 to 4, set by a pinch (--deck-zoom). */
  private showZoom = 1;
  /** When a pinch in the show last ended, to ignore the tap that may follow. */
  private pinched = 0;
  private unpinch: (() => void) | null = null;
  private unTheme: (() => void) | null = null;
  /** Where a finger went down on the show, and when a swipe last turned a slide. */
  private swipe: { x: number; y: number } | null = null;
  private swiped = 0;
  /** What to focus after the next draw. */
  private focusNext: { field: Field; at: 'start' | 'end' | Sel } | null = null;
  /** Whether a document has been read yet. */
  private loaded = false;

  /** Slides chosen whole, on the rail. */
  readonly rows = new Rows<number>(this, {
    rows: () => this.rowItems(),
    box: () => this.querySelector<HTMLElement>('.deck-rail'),
    handle: '.deck-grip',
    fromWords: false,
    current: () => (this.cur < this.slides.length ? this.cur : null),
    // Includes the rule after the last slide, so that an empty slide is inside the span.
    span: (rows) => ({ from: this.slides[rows[0].id].from, to: this.slides[rows[rows.length - 1].id].to + 1 }),
    edit: (id, offset) => {
      this.go(id);
      this.focusBox('title', offset === 0 ? 'start' : 'end');
    },
    remove: (span) => this.removeRange(span),
    canMove: (span, by) => {
      const [lo, hi] = this.idsOf(span);
      return by < 0 ? lo > 0 : hi + 1 < this.count;
    },
    move: (span, by) => this.moveRange(span, by),
    duplicate: (span) => this.duplicateRange(span),
    copy: (span) => this.copyRange(span),
    paste: (data, span) => this.pasteSlides(data, span ? this.idsOf(span)[1] : this.cur),
    drop: (id, to) => this.dropSlide(id, to),
    label: t('deck-chosen-slides'),
    contextClass: 'deck-context',
  });

  constructor() {
    super();
    this.cur = 0;
    this.showing = -1;
    this.shown = 0;
    this.leaving = -1;
    // On a phone the notes would cover the slide, so they start hidden. The Notes button and N show them.
    this.noting = !coarse();
    this.sheets = false;
    this.subMenu = false;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    // Added after the rows controller's listener, so that a key it handles is not handled twice.
    this.addEventListener('keydown', this.onEditKey);
    this.addEventListener('text-escape', this.onTextEscape);
    this.addEventListener('text-selectall', this.onSelectAll);
    // Captured, so that a pasted picture goes to the slide before the words or the rail handle it.
    this.addEventListener('paste', this.onPicturePaste, true);
    this.addEventListener('dragover', this.onPictureOver);
    this.addEventListener('drop', this.onPictureDrop);
    window.addEventListener('keydown', this.onShowKey);
    window.addEventListener(OPENED_EVENT, this.onOpened);
    // The thumbnails follow the page's theme.
    this.unTheme = onTheme(() => this.requestUpdate());
    // Two fingers zoom the show in place, and the zoom snaps to quarters when they lift.
    const zoomTo = (z: number) => {
      this.showZoom = Math.min(4, Math.max(1, z));
      const show = this.querySelector<HTMLElement>('.deck-show');
      show?.style.setProperty('--deck-zoom', String(this.showZoom));
      // When zoomed, a finger pans in every direction. Otherwise a sideways drag is a swipe (style.css).
      show?.toggleAttribute('data-zoomed', this.showZoom > 1);
    };
    this.unpinch = pinchZoom(this, {
      frame: () => this.querySelector<HTMLElement>('.deck-show[data-spatial]'),
      picture: () => this.querySelector('.deck-show > .frame'),
      zoom: () => this.showZoom,
      start: () => (this.pinched = Infinity),
      set: zoomTo,
      end: (z) => {
        zoomTo(Math.round(z * 4) / 4);
        this.pinched = performance.now();
      },
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.presenter?.close();
    this.presenter = null;
    this.removeEventListener('keydown', this.onEditKey);
    this.removeEventListener('text-escape', this.onTextEscape);
    this.removeEventListener('text-selectall', this.onSelectAll);
    this.removeEventListener('paste', this.onPicturePaste, true);
    this.removeEventListener('dragover', this.onPictureOver);
    this.removeEventListener('drop', this.onPictureDrop);
    window.removeEventListener('keydown', this.onShowKey);
    window.removeEventListener(OPENED_EVENT, this.onOpened);
    this.unpinch?.();
    this.unpinch = null;
    this.unTheme?.();
    this.unTheme = null;
    clearTimeout(this.settle);
  }
  protected read(doc: Doc): Slide[] {
    return slidesOf(doc);
  }

  /* ---------- the document ---------- */

  get slides(): Slide[] {
    return this.view ?? slidesOf(this.doc);
  }
  get settings(): Settings {
    return settingsOf(this.doc);
  }
  /** The number of pages to edit. A printed format can have more than are written. */
  get count(): number {
    return Math.max(1, pageCount(this.doc, this.settings, this.slides.length));
  }
  /** The current slide, or an empty one for a page not written yet. */
  get slide(): Slide {
    return this.slides[this.cur] ?? emptySlide(this.doc.blocks.length);
  }
  text(field: Field): ToText | null {
    return this.querySelector<ToText>(`to-text.deck-${field}`);
  }
  /** The part last typed in, for the bar's buttons. */
  get current(): ToText | null {
    return this.text(this.field) ?? this.text('words') ?? this.text('title');
  }
  /**
   * The blocks of each part, cached per document and slide, so that <to-text> gets the same arrays and draws only
   * what changed.
   */
  private spans: { doc: Doc; cur: number; title: Block[]; words: Block[]; right: Block[]; notes: Block[] } | null = null;
  private boxes(s: Slide): { title: Block[]; words: Block[]; right: Block[]; notes: Block[] } {
    if (this.spans && this.spans.doc === this.doc && this.spans.cur === this.cur) return this.spans;
    const b = this.doc.blocks;
    const written = this.cur < this.slides.length;
    this.spans = {
      doc: this.doc,
      cur: this.cur,
      // The headline without its icon, which is a button beside it. `onOps` puts the icon back.
      title: written && s.head >= 0 ? [{ ...(b[s.head] as Extract<Block, { k: 'h' }>), runs: s.title }] : [],
      words: written ? b.slice(s.words[0], s.layout === '2' && s.pipe >= 0 ? s.pipe : s.words[1]) : [],
      right: written && s.layout === '2' && s.pipe >= 0 ? b.slice(s.pipe + 1, s.words[1]) : [],
      notes: written ? b.slice(s.notes[0], s.notes[1]) : [],
    };
    return this.spans;
  }

  protected willUpdate(changed: PropertyValues<this>) {
    const loosened = changed.has('value') || !this.loaded ? this.take(this.value ?? '') : [];
    super.willUpdate(changed);
    this.arrive(loosened);
    if (this.cur >= this.count) this.cur = this.count - 1;
    // The current slide follows the slides chosen.
    const r = this.rows.range;
    if (r && r.focus !== this.seenFocus && r.focus < this.count) this.cur = r.focus;
    this.seenFocus = r?.focus ?? null;
  }
  /** The slide the selection last reached, so that the current slide follows only when it moves. */
  private seenFocus: number | null = null;
  /**
   * Takes a value from outside. The same blocks with another head are recorded as an edit. Another document may be
   * written loosely, without rules between slides; then this returns the operations that fix it, which are not an
   * undo step.
   */
  private take(text: string): Op[] {
    if (this.loaded && (this.ours(text) || text === write(this.doc))) return [];
    const parsed = parse(text);
    if (this.loaded && parsed.blocks.length === this.doc.blocks.length && write({ head: {}, blocks: parsed.blocks }) === write({ head: {}, blocks: this.doc.blocks })) {
      const keys = new Set([...Object.keys(this.doc.head), ...Object.keys(parsed.head)]);
      this.edit([...keys].filter((k) => this.doc.head[k] !== parsed.head[k]).map((key): Op => ({ op: 'head', key, value: parsed.head[key] })));
      return [];
    }
    if (this.loaded) this.cur = 0;
    this.loaded = true;
    const next = loosen(parsed);
    return next === parsed ? [] : [{ op: 'splice', at: 0, n: parsed.blocks.length, blocks: next.blocks }];
  }
  /** The selection now, to record with an edit. */
  private mark(): Mark {
    const r = this.rows.range;
    return r ? { slide: this.cur, range: { ...r } } : { slide: this.cur, field: this.field, sel: this.sel };
  }
  /** Makes an edit and records the selection for undo. */
  change(ops: Op[], key?: string, mark: Mark = this.mark()) {
    this.edit(ops, key, mark);
  }
  /** After undo, shows the slide that changed and restores the selection. */
  protected undone(entry: Entry) {
    const m = entry.mark as Mark | undefined;
    const at = firstAt(entry);
    if (!m && at < 0) return;
    const slide = m ? m.slide : this.slideAt(at);
    this.rows.release();
    this.go(slide);
    if (m?.range) {
      const r = m.range;
      void this.updateComplete.then(() => (r.anchor < this.slides.length && r.focus < this.slides.length ? this.rows.select(r) : undefined));
    } else if (m?.note !== undefined) void this.updateComplete.then(() => this.notesEl?.focusNote(m.note!));
    else if (m?.field && m.sel) this.focusNext = { field: m.field, at: m.sel };
    else this.focusNext = { field: 'title', at: 'end' };
    this.requestUpdate();
  }
  private slideAt(at: number): number {
    const i = this.slides.findIndex((s) => at <= s.to);
    return i < 0 ? this.slides.length - 1 : i;
  }
  /** The operations that write slide i when the document does not have it yet, and where it then starts. */
  private ensure(i: number): { ops: Op[]; start: number } {
    const n = this.slides.length;
    if (i < n) return { ops: [], start: -1 };
    const hrs = Array.from({ length: i - n + 1 }, () => ({ k: 'hr' }) as Block);
    return { ops: [{ op: 'splice', at: this.doc.blocks.length, n: 0, blocks: hrs }], start: this.doc.blocks.length + hrs.length };
  }
  /** Operations from one of the slide's parts. */
  private onOps(field: Field, e: CustomEvent<TextOps>) {
    e.stopPropagation();
    const { ops, before, kind } = e.detail;
    this.boxOps(field, ops, kind ? `type:${this.cur}:${field}` : undefined, { slide: this.cur, field, sel: before });
  }
  /** Applies operations on a part of the slide. */
  private boxOps(field: Field, ops: Op[], key: string | undefined, mark: Mark) {
    const s = this.slide;
    const made = this.ensure(this.cur);
    if (field === 'title') {
      // The headline's editor does not have the icon, so apply its operations to the words and write the block with
      // the icon in front.
      const was = s.head >= 0 ? (this.doc.blocks[s.head] as Extract<Block, { k: 'h' }>) : null;
      const next = applyAll({ head: {}, blocks: this.boxes(s).title }, ops).blocks[0];
      const runs = next && 'runs' in next ? next.runs : [];
      const h: Block = { k: 'h', level: was?.level ?? 2, runs: joinHeadline(s.icon, runs), ...(was?.a ? { a: was.a } : {}) };
      const put: Op = was ? { op: 'splice', at: s.head, n: 1, blocks: [h] } : { op: 'splice', at: made.start >= 0 ? made.start : s.from, n: 0, blocks: [h] };
      this.change([...made.ops, put], key, mark);
      return;
    }
    const start = made.start >= 0 ? made.start : field === 'words' ? s.words[0] : field === 'right' ? s.pipe + 1 : s.notes[0];
    let moved = offset(ops, start);
    const first = moved[0];
    // An empty part first inserts a paragraph. Make it the kind of block this part needs.
    if (first?.op === 'splice' && first.n === 0 && first.blocks.length === 1 && first.blocks[0].k === 'p' && !first.blocks[0].runs.length)
      moved = [{ ...first, blocks: [this.born(field, s)] }, ...moved.slice(1)];
    this.change([...made.ops, ...moved], key, mark);
  }

  /* ---------- the footnotes, at the slide's foot ---------- */

  /** The slide's footnote marks in order, each with its part. */
  private marks(s: Slide = this.slide): { field: Field; m: NoteMark }[] {
    const b = this.boxes(s);
    const fields: Field[] = s.sub >= 0 ? ['title'] : ['title', 'words', 'right'];
    return fields.flatMap((field) => noteMarks(b[field]).map((m) => ({ field, m })));
  }
  get notesEl(): ToNotes | null {
    return this.querySelector<ToNotes>('to-notes.deck-fn');
  }
  /** Moves the caret to a footnote's words. */
  private onNote(field: Field, e: CustomEvent<NoteAt>) {
    e.stopPropagation();
    const first = this.marks().findIndex((x) => x.field === field && x.m.block === e.detail.block);
    if (first >= 0) void this.updateComplete.then(() => this.notesEl?.focusNote(first + e.detail.nth));
  }
  private onNoteChange = (e: CustomEvent<{ nth: number; fn: string }>) => {
    const x = this.marks()[e.detail.nth];
    if (!x || x.m.fn === e.detail.fn) return;
    this.boxOps(x.field, [{ op: 'text', at: x.m.block, from: x.m.offset, to: x.m.offset + 1, runs: [{ t: '', fn: e.detail.fn }] }], `note:${this.cur}:${e.detail.nth}`, {
      slide: this.cur,
      note: e.detail.nth,
    });
  };
  /** Returns the caret to just after the footnote's mark. */
  private onNoteBack = (e: CustomEvent<{ nth: number }>) => {
    const x = this.marks()[e.detail.nth];
    if (x) this.focusBox(x.field, { anchor: { block: x.m.block, offset: x.m.offset + 1 }, focus: { block: x.m.block, offset: x.m.offset + 1 } });
  };
  /** Removes the mark of a footnote left empty. */
  private onNoteRemove = (e: CustomEvent<{ nth: number; back: boolean }>) => {
    const x = this.marks()[e.detail.nth];
    if (!x) return;
    const at = { block: x.m.block, offset: x.m.offset };
    this.boxOps(x.field, [{ op: 'text', at: x.m.block, from: x.m.offset, to: x.m.offset + 1, runs: [] }], undefined, { slide: this.cur, field: x.field, sel: { anchor: at, focus: at } });
    if (e.detail.back) this.focusBox(x.field, { anchor: at, focus: at });
  };
  /** The block that the first words in an empty part make. */
  private born(field: Field, s: Slide): Block {
    if (field === 'title') return { k: 'h', level: 2, runs: [] };
    if (field === 'notes') return { k: 'quote', runs: [] };
    const prose = !!this.settings.format && this.settings.format !== 'comic' && !s.layout;
    return prose ? { k: 'p', runs: [] } : { k: 'li', depth: 0, runs: [] };
  }
  /** Records a part's selection, for the bar's pressed states. */
  private onSelect(field: Field, e: CustomEvent<Sel | null>) {
    e.stopPropagation();
    if (e.detail) this.field = field;
    this.sel = e.detail;
    const box = this.sel ? this.current : null;
    if (this.selectionMoved(`${this.field} ${!!box} ${box?.kind} ${JSON.stringify(box?.marks ?? {})}`)) this.requestUpdate();
  }
  /** Focuses the end of the first slide's headline. */
  focusFirst() {
    this.go(0);
    this.focusBox('title', 'end');
  }
  /** Focuses a part of the slide. */
  focusBox(field: Field, at: 'start' | 'end' | Sel = 'end') {
    this.focusNext = { field, at };
    this.requestUpdate();
  }
  private placeFocus() {
    const f = this.focusNext;
    if (!f) return;
    this.focusNext = null;
    const box = this.text(f.field);
    if (!box) return;
    const model = box.model;
    const last = model.length - 1;
    const len = (b: Block) => ('runs' in b ? b.runs.reduce((n, r) => n + (r.ic || r.fn !== undefined ? 1 : r.t.length), 0) : 0);
    if (typeof f.at === 'object') box.sel = f.at;
    else {
      const pos = f.at === 'start' ? { block: 0, offset: 0 } : { block: last, offset: len(model[last]) };
      box.sel = { anchor: pos, focus: pos };
    }
    box.focus({ preventScroll: true });
  }

  /* ---------- slides ---------- */

  go(i: number) {
    this.cur = Math.max(0, Math.min(this.count - 1, i));
    this.sheets = false;
  }
  /** The detail of "docpick" on a read-only deck: the slide's first block and its number, from 1. */
  protected pickOf(el: Element): Picked | null {
    const thumb = el.closest<HTMLElement>('.deck-thumb[data-i]');
    if (!thumb || !this.contains(thumb)) return null;
    const i = Number(thumb.dataset.i);
    return { at: this.slides[i]?.from ?? this.doc.blocks.length, slide: i + 1 };
  }
  /** It is shown too. */
  protected chose(pick: Picked) {
    this.go(Number(pick.slide) - 1);
  }
  /** Adds a slide after this one and focuses its headline. */
  newSlide(layout: Layout = '', blocks?: Block[]) {
    const g = geometryOf(this.settings.format);
    if (g?.grow && this.count >= g.grow) return;
    const made = this.ensure(this.cur);
    const doc = applyAll(this.doc, made.ops);
    const added = addSlide(doc, this.cur, layout, blocks);
    this.change([...made.ops, ...added.ops]);
    this.cur = added.at;
    this.focusBox('title');
  }
  deleteSlide() {
    if (this.cur >= this.slides.length) return;
    this.change(removeSlide(this.doc, this.cur));
    this.cur = Math.max(0, Math.min(this.cur, this.count - 1));
  }
  move(by: 1 | -1) {
    const j = this.cur + by;
    if (j < 0 || j >= this.count) return;
    // Write the missing pages first, so that both slides exist.
    const made = this.ensure(Math.max(j, this.cur));
    const doc = applyAll(this.doc, made.ops);
    this.change([...made.ops, ...moveSlide(doc, this.cur, j)]);
    this.cur = j;
  }
  /* ---------- slides chosen whole (kit/text/rows.ts) ---------- */

  /** The thumbnails of the written slides, for the rows controller. */
  private rowItems(): RowItem<number>[] {
    const els = this.querySelectorAll<HTMLElement>('.deck-slot');
    const out: RowItem<number>[] = [];
    this.slides.forEach((s, i) => els[i] && out.push({ id: i, el: els[i], span: { from: s.from, to: s.to } }));
    return out;
  }
  /** The first and last slide in a span. */
  private idsOf(span: RowSpan): [number, number] {
    const ids = this.slides.flatMap((s, i) => (s.from >= span.from && s.from < span.to ? [i] : []));
    return [ids[0] ?? this.cur, ids[ids.length - 1] ?? this.cur];
  }
  /** Removes the chosen slides and focuses the thumbnail in their place. */
  private removeRange(span: RowSpan) {
    const [lo, hi] = this.idsOf(span);
    this.change(removeSlide(this.doc, lo, hi));
    this.cur = Math.max(0, Math.min(lo, this.count - 1));
    void this.updateComplete.then(() => this.querySelectorAll<HTMLElement>('.deck-thumb')[this.cur]?.focus({ preventScroll: true }));
  }
  /** Moves the chosen slides past a neighbor. */
  private moveRange(span: RowSpan, by: 1 | -1): RowRange<number> | null {
    const [lo, hi] = this.idsOf(span);
    const r = this.rows.range;
    if (by < 0 ? lo === 0 : hi + 1 >= this.count) return null;
    // Write the missing pages first, so that both slides exist.
    const made = this.ensure(hi + 1);
    const doc = applyAll(this.doc, made.ops);
    this.change([...made.ops, ...(by < 0 ? moveSlide(doc, lo - 1, hi) : moveSlide(doc, hi + 1, lo))]);
    this.cur += by;
    return r ? { anchor: r.anchor + by, focus: r.focus + by } : { anchor: lo + by, focus: hi + by };
  }
  /** Duplicates the chosen slides and chooses the copies. */
  private duplicateRange(span: RowSpan): RowRange<number> | null {
    const [lo, hi] = this.idsOf(span);
    const d = duplicateSlides(this.doc, lo, hi);
    if (!d.ops.length) return null;
    this.change(d.ops);
    return { anchor: d.at, focus: d.at + hi - lo };
  }
  /** Mod+D in a slide's words: duplicates the slide and focuses the copy's headline. */
  duplicateSlide() {
    if (this.cur >= this.slides.length) return;
    const d = duplicateSlides(this.doc, this.cur);
    this.change(d.ops);
    this.cur = d.at;
    this.focusBox('title');
  }
  /** The chosen slides for the clipboard, with rules between them, as TLO and as the suite's HTML. */
  private copyRange(span: RowSpan): Clip {
    const [lo, hi] = this.idsOf(span);
    const blocks = slideBlocks(this.doc, lo, hi);
    return { text: plainOf(blocks), html: docToHtml(blocks) };
  }
  /** Pastes slides after slide `after`. Anything that is not a copy of slides becomes one slide. */
  private pasteSlides(data: Clip, after: number) {
    const got = pasteFrom(data, 'doc');
    if (!got) return;
    const blocks: Block[] = 'runs' in got ? [{ k: 'h', level: 2, runs: got.runs }] : got.blocks;
    if (!blocks.length) return;
    const made = this.ensure(after);
    const doc = applyAll(this.doc, made.ops);
    const added = addSlide(doc, after, '', blocks);
    this.change([...made.ops, ...added.ops]);
    this.cur = added.at;
  }
  /** Moves a dragged slide to after the one it was dropped on. */
  private dropSlide(id: number, to: number) {
    const j = id < to ? to : to + 1;
    if (j === id) return;
    this.change(moveSlide(this.doc, id, j));
    this.cur = j;
  }

  /** The current slide, with the operations that write it if it does not exist yet. */
  private existing(): { ops: Op[]; doc: Doc; s: Slide } {
    const made = this.ensure(this.cur);
    const doc = applyAll(this.doc, made.ops);
    return { ops: made.ops, doc, s: made.start >= 0 ? emptySlide(made.start) : this.slide };
  }
  setLayout(layout: Layout) {
    const { ops, doc, s } = this.existing();
    this.change([...ops, ...setLayout(doc, s, layout)]);
  }
  /** Opens the icon picker, which suggests icons from the slide's words. */
  async pickIcon() {
    const s = this.slide;
    const { chooseIcon } = await import('../../kit/ui/icons-picker.ts');
    const { suggestIcons } = await import('../../kit/draw/icons-search.ts');
    const name = await chooseIcon({
      emoji: false,
      current: s.icon,
      none: true,
      suggested: suggestIcons(
        plainText(s.title),
        s.items.map((it) => plainText(it.runs)),
      ),
    });
    if (name === null) return;
    const made = this.existing();
    this.change([...made.ops, ...setIcon(made.doc, made.s, name)]);
  }
  /** Puts a document on this slide if it has no words, else on a new slide after it. */
  private putSub(block: Block) {
    const s = this.slide;
    const words = [...s.items, ...s.right].some((it) => it.runs.some((r) => r.t.trim() || r.ic || r.fn !== undefined));
    const cover = s.layout === 't' && !!plainText(s.title).trim();
    if (this.cur < this.slides.length && (s.sub >= 0 || words || cover)) return this.newSlide('', [block]);
    const made = this.existing();
    // Remove empty bullets and an empty column.
    const [from, to] = made.s.words;
    const kept = made.doc.blocks.slice(from, to).filter((b) => !(b.k === 'li' || b.k === 'p') || !/^\|?$/.test(plainText(b.runs).trim()));
    this.change([...made.ops, { op: 'splice', at: from, n: to - from, blocks: [...kept, block] }]);
    this.focusBox('title');
  }
  private subItems(): MenuItem[] {
    const s = this.slide;
    const b = s.sub >= 0 ? this.doc.blocks[s.sub] : null;
    if (!b) return [];
    const remove = { label: t('deck-remove-from-slide'), icon: UI.trash, does: () => this.change(setSub(s, null)) };
    if (b.k === 'fence' && b.lang) {
      const known = !!lookup.appOf(b.lang);
      return [
        ...(known ? [{ label: t('common-edit'), icon: UI.pen, does: () => void this.editSub() }] : []),
        { label: t('common-open-in-new-tab'), icon: UI.open, does: () => void window.open(host.link(b.lang, b.body), '_blank', 'noopener') },
        remove,
      ];
    }
    if (b.k === 'table') return [{ label: t('common-edit'), icon: UI.pen, does: () => void this.editSub() }, remove];
    return [remove];
  }
  /** Edits the slide's document or table in its app, in a dialog. Done is one undo step. */
  private async editSub() {
    const s = this.slide;
    const b = s.sub >= 0 ? this.doc.blocks[s.sub] : null;
    let next: Block | null = null;
    if (b?.k === 'table') next = await editTable(b);
    else if (b?.k === 'fence' && b.lang) next = await editFence(b);
    if (next && this.doc.blocks[s.sub] === b) this.change(setSub(this.slide, next));
    void this.updateComplete.then(() => this.querySelector<HTMLElement>('.deck-sub')?.focus({ preventScroll: true }));
  }
  /** A locked document was opened, so draw the slide again. */
  private onOpened = () => this.requestUpdate();
  private openSubMenu = (e: Event) => {
    // A locked document asks for its password first (kit/ui/locked-doc.ts).
    const b = this.slide.sub >= 0 ? this.doc.blocks[this.slide.sub] : null;
    if (b?.k === 'fence' && b.lang === LOCKED_LANG && !isOpened(b.body)) return void openPlaced(b.body);
    this.subMenu = true;
    const card = e.currentTarget as HTMLElement;
    void this.updateComplete.then(async () => {
      const menu = this.querySelector<ToMenu>('to-menu.deck-submenu');
      if (!menu) return;
      await menu.updateComplete;
      menu.openAt(card);
    });
  };

  /* ---------- putting things on the slide ---------- */

  async insertDocument() {
    const fence = await askDocLink();
    if (fence) this.putSub(fence);
  }
  /** Inserts a table, opened in the Spreadsheet first. Cancel inserts it empty. */
  async insertTable() {
    const blank = newTable();
    this.putSub((await editTable(blank)) ?? blank);
  }
  /** Makes a document in another app's editor, in a dialog, and inserts it on Done. */
  async insertApp(id: string) {
    const fence = await makeDoc(id);
    if (fence) this.putSub(fence);
  }
  /** Insert ▾ QR code: a code of this document's link. */
  insertQr() {
    this.putSub(qrBlock());
  }
  /** Insert ▾ Picture. The host stores the file, so this is offered only where a host keeps images. */
  async insertImage() {
    const file = await chooseImageFile();
    if (file) await this.putPicture(file);
  }
  /** Stores a picture with the host and puts it on this slide if it is empty, else on a new one. */
  private async putPicture(file: File) {
    const b = await putImage(file, file.name);
    if (b) this.putSub(b);
  }
  /** The picture file in a paste or a drop, if the host keeps images and the deck is being edited. */
  private pictureIn(e: Event, dt: DataTransfer | null): File | null {
    if (!dt || !imagesKept() || this.readOnly || this.showing >= 0 || (e.target as Element | null)?.closest?.('.deck-show')) return null;
    return [...(dt.files ?? [])].find((f) => f.type.startsWith('image/')) ?? null;
  }
  /** A picture pasted anywhere in the editor goes on the slide. */
  private onPicturePaste = (e: ClipboardEvent) => {
    const file = this.pictureIn(e, e.clipboardData);
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    void this.putPicture(file);
  };
  /** Allows a picture to be dropped on the editor. */
  private onPictureOver = (e: DragEvent) => {
    if (imagesKept() && !this.readOnly && [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file' && i.type.startsWith('image/'))) e.preventDefault();
  };
  private onPictureDrop = (e: DragEvent) => {
    const file = this.pictureIn(e, e.dataTransfer);
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    void this.putPicture(file);
  };
  /** Adds four pages, one folded sheet. */
  morePages() {
    const g = geometryOf(this.settings.format);
    if (g?.grow) this.change(setHead('pages', String(Math.min(g.grow, this.count + (g.by ?? 4)))));
  }

  /* ---------- the menus ---------- */

  setFormat(format: Format) {
    this.change([...setHead('format', format), ...setHead('sides', ''), ...setHead('pages', '')]);
    this.sheets = false;
  }

  /* ---------- presenting ---------- */

  /** The closing QR slide. */
  private get end() {
    return closingPage(this.value || write(this.doc), this.doc, this.settings);
  }
  private total(): number {
    return this.slides.length + (this.end ? 1 : 0);
  }
  steps(i = this.showing): number {
    return i < this.slides.length ? slideSteps(this.slides[i], this.doc) : 0;
  }
  show(i: number, shown = 0) {
    clearTimeout(this.settle);
    this.leaving = i >= 0 && this.showing >= 0 && i !== this.showing ? this.showing : -1;
    this.forwards = i >= this.showing;
    if (this.leaving >= 0) this.settle = window.setTimeout(() => (this.leaving = -1), 650);
    const was = this.showing;
    if (i < 0) this.fromLink = false;
    // Leaving the show opens the slide that was being shown.
    if (i < 0 && was >= 0) this.go(was);
    this.showing = i;
    this.shown = shown;
    // A new slide starts without a zoom.
    if (i !== was) {
      this.showZoom = 1;
      this.querySelector<HTMLElement>('.deck-show')?.style.removeProperty('--deck-zoom');
      this.querySelector<HTMLElement>('.deck-show')?.removeAttribute('data-zoomed');
    }
    // Move the focus into the show, so that keys do not reach the editor behind it.
    if (i >= 0 && was < 0) {
      this.rows.release();
      void this.updateComplete.then(() => this.querySelector<HTMLElement>('.deck-show')?.focus({ preventScroll: true }));
    }
    // Return the focus to the Present button.
    if (i < 0 && was >= 0) void this.updateComplete.then(() => this.querySelector<HTMLButtonElement>('button.cmd-deck-present')?.focus({ preventScroll: true }));
  }
  /** Presents from the first slide. A show link ("…?show", kit/core/route.ts) calls it. */
  present(fromLink = false) {
    this.fromLink = fromLink;
    if (this.slides.length) this.show(0);
  }
  /** Opens or closes the presenter's window (presenter.ts), and says so when the browser blocks it. */
  togglePresenter() {
    const was = this.presenter;
    was?.close();
    this.presenter = was ? null : Presenter.open(this.onShowKey, () => ((this.presenter = null), this.requestUpdate()));
    if (!was && !this.presenter) toast(t('deck-presenter-blocked'));
    this.requestUpdate();
  }
  private drawPresenter() {
    if (!this.presenter) return;
    if (this.showing < 0) return this.togglePresenter();
    const look = lookOf(this.settings);
    const page = (i: number, shown?: number) => (i < this.slides.length ? slidePage(this.doc, this.slides[i], look, shown) : i < this.total() ? this.end : null);
    this.presenter.draw({
      now: page(this.showing, this.shown)!,
      next: this.shown < this.steps() ? page(this.showing, this.shown + 1) : page(this.showing + 1, 0),
      notes: this.slides[this.showing]?.noteLines ?? [],
      place: t('deck-slide-n-of-total', { n: this.showing + 1, total: this.total() }),
      controls: this.turns(),
    });
  }
  /** The show's Previous and Next buttons. */
  private turns = () =>
    html`${tool({ label: t('common-previous'), icon: ChevronUp, disabled: this.showing === 0 && this.shown === 0, does: () => this.back() })}
    ${tool({ label: t('common-next'), icon: ChevronDown, does: () => this.forward() })}`;
  forward() {
    if (this.shown < this.steps()) this.shown++;
    else if (this.showing + 1 < this.total()) this.show(this.showing + 1);
    else this.show(-1);
  }
  back() {
    if (this.shown > 0) this.shown--;
    else if (this.showing > 0) this.show(this.showing - 1, this.steps(this.showing - 1));
  }
  private onShowClick = () => {
    const now = performance.now();
    // Ignore the click that follows a pinch or a swipe.
    if (now - this.pinched < 300 || now - this.swiped < 300) return;
    // A fast second click shows the whole slide.
    if (now - this.lastClick < FAST) this.shown = this.steps();
    else this.forward();
    this.lastClick = now;
  };
  /**
   * A finger dragged sideways turns the slide: more than 40px, and more across than down. Mirrored right to left. Not
   * on the controls, the notes or a live document, and not while zoomed, when a finger pans.
   */
  private onShowDown = (e: PointerEvent) => {
    const off = e.pointerType === 'mouse' || !e.isPrimary || (e.target as Element).closest?.('.ctl, .notes, .deck-live');
    this.swipe = off ? null : { x: e.clientX, y: e.clientY };
  };
  private onShowUp = (e: PointerEvent) => {
    const from = this.swipe;
    this.swipe = null;
    if (!from || !e.isPrimary || this.showZoom > 1 || performance.now() - this.pinched < 300) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (Math.abs(dx) <= 40 || Math.abs(dx) <= Math.abs(dy)) return;
    this.swiped = performance.now();
    if (dx < 0 !== (getComputedStyle(this).direction === 'rtl')) this.forward();
    else this.back();
  };
  /** The show's keys (commands.ts SHOW). They do not reach the editor behind it. */
  private onShowKey = (e: KeyboardEvent) => {
    if (!this.isConnected || this.showing < 0) return;
    // Enter or Space on a live document's button loads it.
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest?.('.deck-live')) return;
    if (runKey(e, SHOW, this)) return;
    if (e.key.length === 1 && !(e.metaKey || e.ctrlKey)) e.preventDefault();
  };
  /** The editor's own keys, after the words and the rows controller have handled theirs. */
  private onEditKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || this.showing >= 0) return;
    const el = e.target as HTMLElement;
    if (el.closest?.('dialog, [popover], input, textarea, select, to-bar, to-context, .deck-show')) return;
    if (this.rows.range && !el.closest?.('to-text')) return;
    runKey(e, EDIT, this);
  };
  private inTitle(e?: Event): boolean {
    return !!(e?.target as HTMLElement | null)?.closest?.('to-text')?.classList.contains('deck-title');
  }
  /** Moves the slide up or down. From a key, only in the headline. */
  moveKey(by: 1 | -1, e?: Event): boolean | void {
    if (!(e instanceof KeyboardEvent)) return this.move(by);
    if (!this.inTitle(e)) return false;
    const sel = this.text('title')?.sel ?? null;
    if (this.cur + by < 0 || this.cur + by >= this.count) return false;
    this.move(by);
    this.focusNext = { field: 'title', at: sel ?? 'end' };
  }
  /** Mod+Enter in the headline: moves to the words. */
  ontoWords(e?: Event): boolean | void {
    if (!this.inTitle(e)) return false;
    this.focusBox(this.slide.sub >= 0 ? 'notes' : 'words', 'start');
  }
  /** Mod+D: duplicates the slide. */
  duplicateKey(e?: Event): boolean | void {
    const el = e?.target as HTMLElement | null;
    if (!el?.closest?.('to-text') && !el?.closest?.('.deck-canvas')) return false;
    this.duplicateSlide();
  }
  /** PageUp and PageDown on the rail: the slide before or after. */
  railStep(e?: Event): boolean | void {
    if (!(e instanceof KeyboardEvent) || !(e.target as HTMLElement).closest?.('.deck-rail')) return false;
    this.rows.release();
    this.go(this.cur + (e.key === 'PageDown' ? 1 : -1));
    void this.updateComplete.then(() => this.querySelectorAll<HTMLElement>('.deck-thumb')[this.cur]?.focus({ preventScroll: true }));
  }
  /** Escape in the words, after <to-text> has used it for its own boxes and selection: chooses the slide. */
  private onTextEscape = (e: Event) => {
    if (e.defaultPrevented || this.cur >= this.slides.length) return;
    e.preventDefault();
    this.rows.choose(this.cur);
  };
  /** Select All when everything in the words is already selected: chooses every slide. */
  private onSelectAll = (e: Event) => {
    e.stopPropagation();
    this.rows.selectAll();
  };
  /**
   * Going to another slide by its thumbnail while a part of the slide has the focus. The press's default is prevented
   * so that the focus and a phone's keyboard stay, and the tap is handled when the finger lifts, because WebKit then
   * sends no click. Chromium still sends one, which is ignored. A finger that moves is scrolling the rail.
   */
  private jumping: { field: Field; x: number; y: number } | null = null;
  private jumped = false;
  private onThumbDown = (e: PointerEvent) => {
    this.jumping = null;
    this.jumped = false;
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const at = document.activeElement;
    if (!at || !this.querySelector('.deck-stage')?.contains(at)) return;
    this.jumping = { field: this.field, x: e.clientX, y: e.clientY };
    e.preventDefault();
  };
  private onThumbUp(i: number, e: PointerEvent) {
    const j = this.jumping;
    this.jumping = null;
    if (!j || Math.hypot(e.clientX - j.x, e.clientY - j.y) > 6 || i >= this.slides.length) return;
    this.jumped = true;
    this.rows.release();
    this.go(i);
    const s = this.slides[i];
    this.focusBox(j.field === 'right' && s.layout !== '2' ? 'words' : j.field === 'words' && s.sub >= 0 ? 'title' : j.field);
  }
  /** A tap on a thumbnail shows its slide and chooses it. */
  private onThumb(i: number, e: MouseEvent) {
    if (this.jumped) {
      this.jumped = false;
      return;
    }
    this.go(i);
    if (i < this.slides.length) this.rows.choose(i, e.shiftKey);
  }
  /** Keys on the rail. The rows controller handles the ones for a chosen slide, so choose the slide first. */
  private onRailKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const mod = e.metaKey || e.ctrlKey;
    if (
      runKey(
        e,
        EDIT.filter((c) => c.id === 'deck.rail'),
        this,
      )
    )
      return;
    const thumb = (e.target as HTMLElement).closest?.<HTMLElement>('.deck-thumb');
    if (!thumb || this.rows.range) return;
    const i = Number(thumb.dataset.i);
    if (e.key === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      this.go(i);
      this.focusBox('title');
      return;
    }
    if (i >= this.slides.length) return;
    const k = e.key.toLowerCase();
    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const takes = e.key === 'Delete' || e.key === 'Backspace' || (vertical && (e.altKey || e.shiftKey) && !mod) || (mod && !e.altKey && ['a', 'c', 'd', 'v', 'x'].includes(k));
    if (takes) this.rows.choose(i);
  };
  /** Backspace at the start of an empty slide removes it. Delete at the headline's end moves to the words. */
  private onTitleExit(e: CustomEvent<{ dir: 'back' | 'forward' }>) {
    e.stopPropagation();
    const s = this.slide;
    if (e.detail.dir === 'forward') return this.focusBox(s.sub >= 0 ? 'notes' : 'words', 'start');
    if (this.cur === 0 || this.cur >= this.slides.length || !isBlank(s) || s.layout) return;
    this.change(removeSlide(this.doc, this.cur));
    this.go(this.cur - 1);
    this.focusBox(this.slide.sub >= 0 ? 'title' : 'words', 'end');
  }
  /** A Tiny Little Office link pasted into empty words puts its document on the slide. */
  private onWordsPaste = {
    capture: true,
    handleEvent: (e: ClipboardEvent) => {
      const text = pasted(e.clipboardData).text.trim();
      const box = this.text('words');
      const fence = /^https?:\/\/\S+$/.test(text) ? linkToFence(text) : null;
      if (!fence || !box || box.model.some((b) => 'runs' in b && plainText(b.runs).trim())) return;
      e.preventDefault();
      e.stopPropagation();
      const made = this.existing();
      this.change([...made.ops, ...setSub(made.s, fence)]);
    },
  };
  /** Delete removes the slide's document, and Enter or Space opens its menu. */
  private onSubKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.openSubMenu(e);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.change(setSub(this.slide, null));
      this.focusBox('title');
    }
  };

  /* ---------- drawing ---------- */

  /**
   * The canvas's style: the theme's colors and decoration, and the layout's sizes in units of the canvas's width. The
   * slide keeps its shape at any width, so on a phone the type is small and nothing is cut.
   */
  private canvasStyle(s: Slide, look: Look, size: { w: number; h: number }): string {
    const loud = this.settings.format === 'poster' ? 2 : this.settings.format && s.layout === 't' ? 1.6 : 1;
    const L = layoutSlide(s, { w: size.w, h: size.h, loud });
    const T = look.theme;
    const deco =
      look.themed && T.deco
        ? `--deck-deco:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.w} ${size.h}">${T.deco(size.w, size.h)}</svg>`)}");`
        : '';
    const colours = look.themed ? `--deck-paper:${T.paper};--deck-ink:${T.ink};--deck-muted:${T.muted};--deck-accent:${T.accent};` : '';
    const px = (n: number) => `${Math.round((n / size.w) * 10000) / 100}cqw`;
    return `--deck-w:${size.w};--deck-h:${size.h};--deck-title:${px(L.titlePx || 40)};--deck-body:${px(L.bodyPx || 20)};--deck-icon:${look.icon};${colours}${deco}`;
  }
  private renderCanvas(s: Slide, look: Look) {
    const st = this.settings;
    const g = geometryOf(st.format);
    const size = pageSize(st);
    const n = this.count;
    const { title: titleBlocks, words: wordsBlocks, right: rightBlocks, notes: noteBlocks } = this.boxes(s);
    const marks = this.marks(s);
    const titleNotes = marks.filter((x) => x.field === 'title').length;
    const leftNotes = marks.filter((x) => x.field === 'words').length;
    const notes = marks.map((x) => x.m.fn);
    const sub = s.sub >= 0 ? subPage(this.doc, s, undefined, true) : null;
    const prose = !!st.format && st.format !== 'comic' && !s.layout;
    const wordsHint =
      st.format === 'comic'
        ? t('deck-panel-line-what-is-said')
        : prose
          ? t('deck-what-this-page-says-type')
          : s.layout === 't'
            ? t('deck-line-or-two-under-title')
            : t('deck-one-bullet-line-tab-steps');
    const foot = g ? g.name(this.cur, n) : t('deck-n-total', { n: this.cur + 1, total: n });
    const pickLabel = s.icon ? t('common-change-icon') : t('deck-add-icon');
    // Without an icon the button is a plus in a dashed box. An example icon would look like the slide's own.
    const pick = html`<button type="button" class="deck-pick ${s.icon ? '' : 'empty'}" aria-label=${pickLabel} title=${pickLabel} @click=${() => void this.pickIcon()}>${s.icon && iconNamed(s.icon) ? icon(iconNamed(s.icon)!, 32) : icon(UI.plus, 20)}</button>`;
    return html`<div class="deck-canvas lay-${s.layout || 'b'} ${look.themed ? 'themed' : ''} ${look.theme.dark ? 'dark' : ''} ${sub ? 'has-sub' : ''} ${prose ? 'prose' : ''}" style=${this.canvasStyle(s, look, size)} data-format=${st.format || 'deck'}>
        <div class="deck-head">
          ${s.layout === 'i' ? nothing : pick}
          <to-text class="deck-title" shape="line" notes .blocks=${titleBlocks} label=${t('deck-headline')} placeholder=${s.layout === 't' || (g && this.cur === 0) ? t('common-title') : t('deck-headline')} @text-ops=${(e: CustomEvent<TextOps>) => this.onOps('title', e)} @focusin=${() => (this.field = 'title')} @text-select=${(e: CustomEvent<Sel | null>) => this.onSelect('title', e)} @text-enter=${() => this.focusBox(sub ? 'notes' : 'words', 'start')} @text-exit=${(e: CustomEvent<{ dir: 'back' | 'forward' }>) => this.onTitleExit(e)} @text-note=${(e: CustomEvent<NoteAt>) => this.onNote('title', e)}></to-text>
        </div>
        ${
          sub
            ? html`<figure class="deck-sub" tabindex="0" role="group" aria-label=${sub.alt || t('deck-document-on-slide')} @click=${this.openSubMenu} @keydown=${this.onSubKey}>
              <svg viewBox="0 0 ${sub.w} ${sub.h}" aria-hidden="true">${unsafeSVG(sub.svg)}</svg>
            </figure>`
            : html`<div class="deck-words-row">
              <to-text class="deck-words" shape="lines" notes @paste=${this.onWordsPaste} .blocks=${wordsBlocks} note-start=${titleNotes} label=${s.layout === '2' ? t('deck-left-column') : t('common-words')} placeholder=${wordsHint} @text-ops=${(e: CustomEvent<TextOps>) => this.onOps('words', e)} @focusin=${() => (this.field = 'words')} @text-select=${(e: CustomEvent<Sel | null>) => this.onSelect('words', e)} @text-exit=${() => this.focusBox('title')} @text-note=${(e: CustomEvent<NoteAt>) => this.onNote('words', e)}></to-text>
              ${
                s.layout === '2'
                  ? html`<to-text class="deck-right" shape="lines" notes .blocks=${rightBlocks} note-start=${titleNotes + leftNotes} label=${t('deck-right-column')} placeholder=${t('deck-one-bullet-line')} @text-ops=${(e: CustomEvent<TextOps>) => this.onOps('right', e)} @focusin=${() => (this.field = 'right')} @text-select=${(e: CustomEvent<Sel | null>) => this.onSelect('right', e)} @text-exit=${() => this.focusBox('words')} @text-note=${(e: CustomEvent<NoteAt>) => this.onNote('right', e)}></to-text>`
                  : s.layout === 'i'
                    ? html`<button type="button" class="deck-big ${s.icon ? '' : 'empty'}" aria-label=${pickLabel} @click=${() => void this.pickIcon()}>${s.icon && iconNamed(s.icon) ? icon(iconNamed(s.icon)!, 120) : html`${icon(UI.plus, 40)}<span>${t('deck-pick-icon')}</span>`}</button>`
                    : nothing
              }
            </div>`
        }
        ${
          notes.length
            ? html`<to-notes class="deck-fn" role="group" aria-label=${t('common-footnotes')} .notes=${notes} @note-change=${this.onNoteChange} @note-back=${this.onNoteBack} @note-remove=${this.onNoteRemove}></to-notes>`
            : nothing
        }
        <span class="deck-num">${foot}</span>
      </div>
      <h3 class="deck-notes-head" id="deck-notes-head">${t('deck-speaker-notes')}</h3>
      <to-text class="deck-notes" shape="lines" .blocks=${noteBlocks} label=${t('deck-speaker-notes')} @text-ops=${(e: CustomEvent<TextOps>) => this.onOps('notes', e)} @focusin=${() => (this.field = 'notes')} @text-select=${(e: CustomEvent<Sel | null>) => this.onSelect('notes', e)} @text-exit=${() => this.focusBox(sub ? 'title' : 'words')}></to-text>`;
  }
  private renderRail(look: Look) {
    const st = this.settings;
    const g = geometryOf(st.format);
    const n = this.count;
    const slides = this.slides;
    const end = g ? null : this.end;
    const d = this.rows.drag;
    // The thumbnails do not animate, and a map on one does not load tiles from OpenStreetMap. A deck without a theme
    // on a dark page is drawn in the dark colors, like the slide itself.
    const still: Look = { ...look, ...(!look.themed && drawnDark() ? { theme: PLAIN_ON_DARK } : {}), still: true, thumb: true };
    return html`<nav class="deck-rail" tabindex="-1" aria-label=${g ? t('common-pages') : t('deck-slides')} data-covers @keydown=${this.onRailKey}>
      ${Array.from({ length: n }, (_, i) => {
        const s = slides[i];
        const p = pageOf(this.doc, i, st, slides, still);
        const words = s ? plainText(s.title).trim() || plainText(s.items[0]?.runs ?? []).trim() : '';
        const name = (g ? g.name(i, n) : t('deck-slide-n', { n: i + 1 })) + (words ? `: ${words}` : '');
        const ranged = !!s && this.rows.has(i);
        return html`<div class="deck-slot ${ranged ? 'ranged' : ''} ${d?.id === i ? 'dragging' : ''}">
          <button type="button" class="deck-thumb" data-i=${i} aria-label=${name} aria-current=${i === this.cur ? 'true' : 'false'} aria-pressed=${s ? String(ranged) : nothing} @pointerdown=${this.onThumbDown} @pointerup=${(e: PointerEvent) => this.onThumbUp(i, e)} @pointercancel=${() => (this.jumping = null)} @click=${(e: MouseEvent) => this.onThumb(i, e)} @dblclick=${() => (this.rows.release(), this.go(i), this.focusBox('title'))}><span class="n">${i + 1}</span><svg viewBox="0 0 ${p.w} ${p.h}" aria-hidden="true">${unsafeSVG(p.svg)}</svg></button>
          ${s ? html`<button type="button" class="deck-grip to-rows-handle" tabindex="-1" aria-label=${t('deck-move-this-slide-drag-it')} title=${t('common-drag-to-move')}>${icon(GripVertical, 14)}</button>` : nothing}
        </div>`;
      })}
      ${
        end
          ? html`<div class="deck-end" role="img" aria-label=${t('deck-last-slide-added-for-you')} title=${t('deck-ends-with-qr-code-of')}>${icon(UI.qr, 28)}<span>${t('deck-qr-code-of-this-deck')}</span></div>`
          : !g && wantsClosing(this.doc, st)
            ? html`<div class="deck-end deck-end-long">${icon(UI.qr, 28)}<span>${t('common-too-long-for-qr-code')}</span></div>`
            : nothing
      }
    </nav>`;
  }
  private renderSheets() {
    const st = this.settings;
    const g = geometryOf(st.format)!;
    return html`<div class="deck-sheets">
      <p class="to-hint">${g.how(st.two)}</p>
      ${sheetsOf(this.doc, st).map((p, i) => html`<div class="deck-sheet">${unsafeSVG(pageSvg(p, `role="img" aria-label="${t('deck-sheet-side-n', { n: i + 1 })}"`))}</div>`)}
    </div>`;
  }
  private renderShow(look: Look) {
    const slides = this.slides;
    const end = this.end;
    const total = slides.length + (end ? 1 : 0);
    const page = (i: number, shown = Infinity) => (i < slides.length ? slidePage(this.doc, slides[i], look, shown) : end!);
    const p = page(this.showing, this.shown);
    const s = slides[this.showing];
    const motion = `tr-${this.settings.transition || 'fade'} ${this.forwards ? '' : 'back'}`;
    return html`<div class="deck-show" data-spatial role="dialog" aria-modal="true" tabindex="-1" aria-label=${t('deck-presentation')} @click=${this.onShowClick} @pointerdown=${this.onShowDown} @pointerup=${this.onShowUp} @pointercancel=${() => (this.swipe = null)}>
      ${this.leaving >= 0 && this.leaving < total ? keyed(this.leaving, html`<div class="was ${motion}" aria-hidden="true"><svg viewBox="0 0 ${SW} ${SH}">${unsafeSVG(page(this.leaving).svg)}</svg></div>`) : nothing}
      ${keyed(this.showing, html`<div class="frame ${motion}"><svg viewBox="0 0 ${SW} ${SH}" role="img" aria-label=${p.alt || ''}>${unsafeSVG(p.svg)}</svg></div>`)}
      <p class="sr-only" aria-live="polite">${t('deck-slide-n-of-total', { n: this.showing + 1, total })}: ${p.alt ?? ''}</p>
      <div class="ctl" role="group" aria-label=${t('deck-presentation')} @click=${(e: Event) => e.stopPropagation()}>
        ${this.turns()}
        ${coarse() ? nothing : tool({ label: t('deck-presenter-window'), icon: AppWindow, keys: 'P', pressed: !!this.presenter, does: () => this.togglePresenter() })}
        ${s?.noteLines.length ? tool({ label: t('common-notes'), icon: StickyNote, keys: 'N', pressed: this.noting, does: () => (this.noting = !this.noting) }) : nothing}
        ${tool({ label: this.fromLink ? t('deck-edit-this-deck') : t('common-stop-presenting'), icon: UI.close, keys: 'Esc', does: () => this.show(-1) })}
      </div>
      <span class="pos">${this.showing + 1} / ${total}</span>
      ${s?.noteLines.length && this.noting && !this.presenter ? html`<div class="notes" @click=${(e: Event) => e.stopPropagation()}><b>${t('common-notes')}</b> ${s.noteLines.map((ln) => html`<p>${ln}</p>`)}${coarse() ? nothing : html`<small>${t('deck-n-hides-them')}</small>`}</div>` : nothing}
    </div>`;
  }

  render() {
    const st = this.settings;
    const look = lookOf(st);
    const g = geometryOf(st.format);
    const s = this.slide;
    const size = pageSize(st);
    return html`${
      this.readOnly
        ? nothing
        : html`<to-bar class="deck-bar">${cmdBar([
            [COMMANDS, this],
            [[...FORMAT, OUTDENT, INDENT], this.current],
          ])}${this.undoTools()}</to-bar>`
    }
      ${
        this.sheets && g
          ? this.renderSheets()
          : html`<div class="deck-body">
            <div class="deck-stage" style=${`--deck-w:${size.w};--deck-h:${size.h}`} data-format=${st.format || 'deck'}>${this.renderCanvas(s, look)}</div>
            ${this.renderRail(look)}
          </div>`
      }
      ${this.showing >= 0 ? this.renderShow(look) : nothing}
      ${this.rows.renderContext()}
      <to-menu class="deck-submenu" .label=${t('common-this-document')} .items=${this.subMenu ? this.subItems() : []}></to-menu>`;
  }
  protected updated(changed: PropertyValues<this>) {
    this.drawPresenter();
    if (this.focusNext) void this.updateComplete.then(() => this.placeFocus());
    // Starts the animations of the slide that arrives and pauses the one that leaves. With reduced motion they rest
    // at their end (kit/draw/motion.ts).
    const show = this.querySelector('.deck-show');
    if (show && changed.has('showing')) {
      const was = show.querySelector('.was');
      if (was) motion(was, false);
      motion(show.querySelector('.frame') ?? show, true);
    } else if (reducedMotion()) motion(this, true);
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToDeckEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-deck-editor': ToDeckEditor;
  }
}
