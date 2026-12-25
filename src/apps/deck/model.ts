/**
 * The Presentation Builder's model. A deck is a document with "---" between slides:
 *
 *   ## :rocket: Headline {.title}    the icon, the headline and the layout: .title, .two or .icon
 *   - A bullet                       items are bullets, paragraphs are prose
 *     - Under it
 *   |                                where the right column starts
 *   ```sheet                         another document shown on the slide (or a table)
 *   > Say this first                 speaker notes, not shown on the slide
 *
 * The head holds the settings: "theme: midnight", "transition: cut", "color: red" (icons), "qr: no" (no closing QR
 * slide) and "format: zine". A format is a printed thing, whose pages have another shape (view.ts); it may add
 * "sides: 2" and "pages: 12".
 *
 * A slide records its span of blocks, so that the editor can put a <to-text> over them. Every command returns the
 * operations that make the change.
 */
import { isInnerDoc, isText, listNumbers, notesOf, pages, plainText, type Attrs, type Block, type Doc, type Op, type Run } from '../../doc/index.ts';
import { t } from '../../kit/core/i18n.ts';
import { ICON_COLORS, THEMES, themeOf } from './theme.ts';

/** '' bullets, 't' title, '2' two columns, 'i' large icon. */
export type Layout = '' | 't' | '2' | 'i';
export const LAYOUTS: { id: Layout; name: () => string }[] = [
  { id: '', name: () => t('deck-bullets') },
  { id: 't', name: () => t('common-title') },
  { id: '2', name: () => t('deck-two-columns') },
  { id: 'i', name: () => t('deck-big-icon') },
];
/** The headline's class for each layout. */
const CLASS_OF: Record<Layout, string> = { '': '', t: 'title', '2': 'two', i: 'icon' };
const LAYOUT_OF: Record<string, Layout> = { title: 't', two: '2', icon: 'i' };

/** '' is the default, a fade. */
export type Transition = '' | 'cut' | 'slide' | 'zoom';
export const TRANSITIONS: { id: Transition; name: () => string }[] = [
  { id: '', name: () => t('deck-fade') },
  { id: 'cut', name: () => t('deck-cut') },
  { id: 'slide', name: () => t('deck-slide') },
  { id: 'zoom', name: () => t('deck-zoom') },
];

/** '' is a deck of slides, and the others are printed. */
export type Format = '' | 'zine' | 'booklet' | 'brochure' | 'comic' | 'poster' | 'badges';
export const FORMATS: { id: Format; name: () => string }[] = [
  { id: '', name: () => t('deck-slides') },
  { id: 'zine', name: () => t('deck-zine') },
  { id: 'booklet', name: () => t('deck-booklet') },
  { id: 'brochure', name: () => t('deck-brochure') },
  { id: 'comic', name: () => t('deck-comic') },
  { id: 'poster', name: () => t('deck-poster') },
  { id: 'badges', name: () => t('deck-name-badges') },
];

/** One line of words on a slide. */
export interface Item {
  runs: Run[];
  depth: number;
  /** Its number, in a numbered list. */
  n?: number;
  /** A paragraph, drawn without a bullet. */
  para?: boolean;
}

/** A slide read from its blocks, with where each part is in the document. */
export interface Slide {
  /** The slide's blocks are [from, to), without the rules. */
  from: number;
  to: number;
  /** The headline's block, or -1. */
  head: number;
  layout: Layout;
  /** The icon at the start of the headline, or ''. */
  icon: string;
  /** The headline without its icon. */
  title: Run[];
  /** The blocks of the words, between the headline and the notes. */
  words: [number, number];
  /** The "|" paragraph that starts the right column, or -1. */
  pipe: number;
  items: Item[];
  right: Item[];
  /** The block of the document or table the slide shows, or -1. */
  sub: number;
  /** The speaker notes: the quote blocks at the end, [from, to). */
  notes: [number, number];
  /** The notes as plain lines. */
  noteLines: string[];
}

/** The settings in the head. */
export interface Settings {
  theme: string;
  transition: Transition;
  /** A key of ICON_COLORS, or '' for the theme's accent. */
  color: string;
  qr: boolean;
  format: Format;
  /** Printed on both sides. */
  two: boolean;
  /** The pages the head asks for, or 0. */
  pages: number;
}

const PIPE = (b: Block) => b.k === 'p' && b.runs.length === 1 && b.runs[0].t === '|';
/** Whether a block is a document or a table. */
const isSub = (b: Block) => b.k === 'table' || isInnerDoc(b);

/** A headline's icon and words. */
function splitHeadline(runs: Run[]): { icon: string; title: Run[] } {
  const [first, ...rest] = runs;
  if (!first?.ic) return { icon: '', title: runs };
  const title = rest.length && !rest[0].ic && rest[0].fn === undefined ? [{ ...rest[0], t: rest[0].t.replace(/^ /, '') }, ...rest.slice(1)] : rest;
  return { icon: first.ic, title: title.filter((r) => r.t || r.ic || r.fn !== undefined) };
}
/** The reverse of `splitHeadline`. */
export const joinHeadline = (icon: string, title: Run[]): Run[] => {
  if (!icon) return title;
  if (!title.length) return [{ t: '', ic: icon }];
  const [first, ...rest] = title;
  return [{ t: '', ic: icon }, ...(first && !first.ic && first.fn === undefined ? [{ ...first, t: ' ' + first.t }, ...rest] : [{ t: ' ' }, ...title])];
};

function itemsOf(blocks: Block[], from: number, to: number): Item[] {
  const out: Item[] = [];
  const number = listNumbers();
  for (let i = from; i < to; i++) {
    const b = blocks[i];
    const n = number(b);
    if (b.k === 'li') out.push({ runs: b.runs, depth: Math.min(3, b.depth), ...(n ? { n } : {}) });
    else if (b.k === 'p' && !PIPE(b)) out.push({ runs: b.runs, depth: 0, para: true });
    else if (b.k === 'h') out.push({ runs: b.runs, depth: 0, para: true });
    else if (b.k === 'fence' && !b.lang) out.push(...b.body.split('\n').map((l) => ({ runs: [{ t: l }], depth: 0, para: true })));
  }
  return out;
}

/** Reads a slide from blocks [from, to). */
function slideOf(blocks: Block[], from: number, to: number): Slide {
  let head = -1;
  for (let i = from; i < to && head < 0; i++) if (blocks[i].k === 'h') head = i;
  let notesFrom = to;
  while (notesFrom > from && blocks[notesFrom - 1].k === 'quote') notesFrom--;
  const start = head >= 0 ? head + 1 : from;
  let pipe = -1;
  let sub = -1;
  for (let i = start; i < notesFrom; i++) {
    if (pipe < 0 && PIPE(blocks[i])) pipe = i;
    if (sub < 0 && isSub(blocks[i])) sub = i;
  }
  const h = head >= 0 ? blocks[head] : null;
  const { icon, title } = h && isText(h) ? splitHeadline(h.runs) : { icon: '', title: [] };
  let layout: Layout = (h?.a?.cls ?? []).map((c) => LAYOUT_OF[c]).find(Boolean) ?? '';
  // A "|" makes a slide without a layout two columns. With another layout the columns are joined.
  if (pipe >= 0 && !layout) layout = '2';
  const items = itemsOf(blocks, start, pipe >= 0 && layout === '2' ? pipe : notesFrom);
  const right = pipe >= 0 && layout === '2' ? itemsOf(blocks, pipe + 1, notesFrom) : [];
  if (pipe >= 0 && layout !== '2') items.push(...itemsOf(blocks, pipe + 1, notesFrom));
  const noteLines = blocks
    .slice(notesFrom, to)
    .flatMap((b) => (isText(b) ? plainText(b.runs).split('\n') : []))
    .filter((l) => l.trim());
  return { from, to, head, layout, icon, title, words: [start, notesFrom], pipe, items, right, sub, notes: [notesFrom, to], noteLines };
}

/** The slides of a document. An empty document has one blank slide. */
export function slidesOf(doc: Doc): Slide[] {
  const out: Slide[] = [];
  let from = 0;
  for (const page of pages(doc.blocks)) {
    out.push(slideOf(doc.blocks, from, from + page.length));
    from += page.length + 1;
  }
  return out;
}

/** Whether a slide has no words and no document. */
export const isBlank = (s: Slide): boolean =>
  !s.icon &&
  !plainText(s.title).trim() &&
  s.sub < 0 &&
  !s.items.some((it) => plainText(it.runs).trim() || it.runs.some((r) => r.ic)) &&
  !s.right.some((it) => plainText(it.runs).trim()) &&
  !s.noteLines.length;

/** A slide's footnotes in the order their marks are drawn. */
export const slideNotes = (s: Slide): string[] => (s.sub >= 0 ? notesOf([{ runs: s.title }]) : notesOf([{ runs: s.title }, ...s.items, ...s.right]));

/** A slide's words as plain lines. */
export const slideText = (s: Slide): string[] => [plainText(s.title), ...[...s.items, ...s.right].map((it) => plainText(it.runs))].map((l) => l.trim()).filter(Boolean);

/* ---------- the head ---------- */

export function settingsOf(doc: Doc): Settings {
  const h = doc.head;
  const theme = (h.theme ?? '').trim().toLowerCase();
  const tr = (h.transition ?? '').trim().toLowerCase();
  const color = (h.color ?? '').trim().toLowerCase();
  const format = (h.format ?? '').trim().toLowerCase();
  return {
    theme: Object.hasOwn(THEMES, theme) ? theme : '',
    transition: TRANSITIONS.some((x) => x.id === tr) ? (tr as Transition) : '',
    color: Object.hasOwn(ICON_COLORS, color) ? color : '',
    qr: !/^(no|false|off)$/i.test(h.qr ?? ''),
    format: FORMATS.some((f) => f.id === format) ? (format as Format) : '',
    two: h.sides === '2',
    pages: Math.max(0, parseInt(h.pages ?? '0', 10) || 0),
  };
}
/** The icons' color as hex. */
export const iconHex = (s: Pick<Settings, 'theme' | 'color'>): string => ICON_COLORS[s.color]?.hex ?? themeOf(s.theme).accent;

/** Sets a head field. A default value ('') removes it. */
export const setHead = (key: string, value: string): Op[] => [{ op: 'head', key, value: value || undefined }];

/* ---------- commands, as operations ---------- */

/** The blocks of a new slide. The default layout has none; the others need a headline for their class. */
const blankSlideBlocks = (layout: Layout = ''): Block[] =>
  layout ? [{ k: 'h', level: 2, runs: [], a: { cls: [CLASS_OF[layout]] } }, ...(layout === '2' ? [{ k: 'p', runs: [{ t: '|' }] } as Block] : [])] : [];

/** Adds a slide after slide `after` (-1 for the start), and returns its index. */
export function addSlide(doc: Doc, after: number, layout: Layout = '', blocks: Block[] = blankSlideBlocks(layout)): { ops: Op[]; at: number } {
  const slides = slidesOf(doc);
  if (after < 0) return { ops: [{ op: 'splice', at: 0, n: 0, blocks: [...blocks, { k: 'hr' }] }], at: 0 };
  const s = slides[Math.min(after, slides.length - 1)];
  return { ops: [{ op: 'splice', at: s.to, n: 0, blocks: [{ k: 'hr' }, ...blocks] }], at: Math.min(after, slides.length - 1) + 1 };
}

/** Removes slides i to j with a rule. When that is every slide, it empties the document. */
export function removeSlide(doc: Doc, i: number, j = i): Op[] {
  const slides = slidesOf(doc);
  const a = slides[i];
  const b = slides[j];
  if (!a || !b || j < i) return [];
  if (i === 0 && j === slides.length - 1) return b.to > a.from ? [{ op: 'splice', at: a.from, n: b.to - a.from, blocks: [] }] : [];
  // With the rule before them, or for the first slide the rule after.
  return i > 0 ? [{ op: 'splice', at: a.from - 1, n: b.to - a.from + 1, blocks: [] }] : [{ op: 'splice', at: a.from, n: b.to - a.from + 1, blocks: [] }];
}

/** The blocks of slides i to j, with the rules between them. */
export const slideBlocks = (doc: Doc, i: number, j = i): Block[] => {
  const slides = slidesOf(doc);
  return slides[i] && slides[j] ? doc.blocks.slice(slides[i].from, slides[j].to) : [];
};

/** Copies slides i to j after j, and returns the first copy's index. */
export function duplicateSlides(doc: Doc, i: number, j = i): { ops: Op[]; at: number } {
  const slides = slidesOf(doc);
  if (!slides[i] || !slides[j] || j < i) return { ops: [], at: -1 };
  return { ops: [{ op: 'splice', at: slides[j].to, n: 0, blocks: [{ k: 'hr' }, ...slideBlocks(doc, i, j)] }], at: j + 1 };
}

/** Moves slide i to place j. The blocks are the same objects, so the editor does not draw them again. */
export function moveSlide(doc: Doc, i: number, j: number): Op[] {
  const slides = slidesOf(doc);
  if (i === j || !slides[i] || !slides[j]) return [];
  const [lo, hi] = i < j ? [i, j] : [j, i];
  const order = slides.map((_, k) => k);
  order.splice(j, 0, ...order.splice(i, 1));
  const span = (k: number) => doc.blocks.slice(slides[k].from, slides[k].to);
  const blocks = order.slice(lo, hi + 1).flatMap((k, n) => (n ? [{ k: 'hr' } as Block, ...span(k)] : span(k)));
  return [{ op: 'splice', at: slides[lo].from, n: slides[hi].to - slides[lo].from, blocks }];
}

/** Writes the headline's words and layout. Adds the headline if there is none. */
function headlineOps(doc: Doc, s: Slide, runs: Run[], layout: Layout): Op[] {
  const was = s.head >= 0 ? doc.blocks[s.head] : null;
  const cls = [...(was?.a?.cls ?? []).filter((c) => !LAYOUT_OF[c]), ...(CLASS_OF[layout] ? [CLASS_OF[layout]] : [])];
  const a: Attrs = { ...(was?.a?.id ? { id: was.a.id } : {}), ...(was?.a?.kv ? { kv: was.a.kv } : {}), ...(cls.length ? { cls } : {}) };
  const h: Block = { k: 'h', level: was?.k === 'h' ? was.level : 2, runs, ...(Object.keys(a).length ? { a } : {}) };
  return s.head >= 0 ? [{ op: 'splice', at: s.head, n: 1, blocks: [h] }] : [{ op: 'splice', at: s.from, n: 0, blocks: [h] }];
}

/** Sets a slide's layout. Two columns adds a "|" to the words, and any other layout removes it. */
export function setLayout(doc: Doc, s: Slide, layout: Layout): Op[] {
  const ops = headlineOps(doc, s, joinHeadline(s.icon, s.title), layout);
  // A new headline moves the words by one block.
  const shift = s.head < 0 ? 1 : 0;
  if (layout === '2' && s.pipe < 0) ops.push({ op: 'splice', at: s.words[1] + shift, n: 0, blocks: [{ k: 'p', runs: [{ t: '|' }] }] });
  if (layout !== '2' && s.pipe >= 0) ops.push({ op: 'splice', at: s.pipe + shift, n: 1, blocks: [] });
  return ops;
}

/** Sets or removes a slide's icon. */
export const setIcon = (doc: Doc, s: Slide, icon: string): Op[] => (icon === s.icon ? [] : headlineOps(doc, s, joinHeadline(icon, s.title), s.layout));

/** Puts a document on a slide, or replaces the one there. */
export function setSub(s: Slide, block: Block | null): Op[] {
  if (s.sub >= 0) return [{ op: 'splice', at: s.sub, n: 1, blocks: block ? [block] : [] }];
  return block ? [{ op: 'splice', at: s.words[1], n: 0, blocks: [block] }] : [];
}

/**
 * Adds rules to Markdown without any, so that each heading starts a slide. A "# Title" above "##" headings becomes
 * the title slide.
 */
export function loosen(doc: Doc): Doc {
  const heads = doc.blocks.filter((b): b is Extract<Block, { k: 'h' }> => b.k === 'h');
  if (doc.blocks.some((b) => b.k === 'hr') || heads.length < 2) return doc;
  const top = heads[0].level === 1 && !heads.slice(1).some((h) => h.level === 1) ? heads[0] : null;
  const blocks: Block[] = [];
  for (const b of doc.blocks) {
    if (b.k === 'h' && blocks.length) blocks.push({ k: 'hr' });
    blocks.push(b === top && !b.a?.cls?.length ? { ...b, a: { ...b.a, cls: ['title'] } } : b);
  }
  return { ...doc, blocks };
}

/* ---------- a comic's panels ---------- */

/**
 * A comic's panel, written as a bullet: ":dog: Walk? | Monday, noon." is its picture, what is said and the caption.
 */
export interface Panel {
  glyph: string;
  said: string;
  caption: string;
}
export function panelOf(item: Item): Panel {
  const { icon, title } = splitHeadline(item.runs);
  const [said = '', caption = ''] = plainText(title)
    .split('|')
    .map((p) => p.trim());
  return { glyph: icon, said, caption };
}
