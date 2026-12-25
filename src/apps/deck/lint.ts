/**
 * Finds what would look wrong on a deck's slides, from the layout's own numbers, without drawing (src/lint.ts runs
 * it).
 *
 *   fence-bullets  a slide with a document and bullets: only the document is drawn
 *   title-cut      a headline too long for its lines, so its end is not drawn
 *   title-small    a headline at its smallest size
 *   body-over      words that run off the slide at their smallest size
 *   body-small     words at their smallest size
 */
import { parse, plainText, type Block } from '../../doc/index.ts';
import { settingsOf, slidesOf, type Slide } from './model.ts';
import { layoutSlide } from './view.ts';
import type { Found } from '../../lint.ts';

const quote = (s: string, n = 48) => `"${s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s}"`;
const said = (s: Slide) => [...s.items, ...s.right].filter((it) => plainText(it.runs).trim() || it.runs.some((r) => r.ic));

/** What a slide's document is called: "the diagram", "the chart", "the table". */
function subName(b: Block | undefined): string {
  if (!b) return 'the document';
  if (b.k === 'fence') return /^chart:/m.test(b.body) ? 'the chart' : `the ${b.lang || 'document'}`;
  return b.a?.kv?.chart ? 'the chart' : 'the table';
}

/** The block to report for a slide: its headline, or its first block. */
const blockOf = (s: Slide) => (s.head >= 0 ? s.head : s.from);

export function lintDeck(text: string): Found[] {
  const doc = parse(text);
  const printed = !!settingsOf(doc).format;
  const out: Found[] = [];
  slidesOf(doc).forEach((s) => {
    const bullets = said(s);
    if (s.sub >= 0 && bullets.length) {
      const what = subName(doc.blocks[s.sub]);
      out.push({
        block: blockOf(s),
        kind: 'fence-bullets',
        words: `the slide shows ${what} alone; the ${bullets.length === 1 ? 'line' : `${bullets.length} lines`} beside it (${quote(plainText(bullets[0].runs).trim(), 32)}${bullets.length > 1 ? ', …' : ''}) ${bullets.length === 1 ? 'is' : 'are'} not drawn`,
        fix: `put ${bullets.length === 1 ? 'it' : 'them'} in the notes (> lines) or on a slide of ${bullets.length === 1 ? 'its' : 'their'} own`,
      });
    }
    // A printed page has its own sizes.
    if (printed) return;
    const L = layoutSlide(s);
    const title = plainText(s.title).trim();
    if (L.fit.title.cut)
      out.push({
        block: blockOf(s),
        kind: 'title-cut',
        words: `the headline ${quote(title)} is cut after ${L.title.lines.length} line${L.title.lines.length === 1 ? '' : 's'}: ${L.fit.title.cut} more ${L.fit.title.cut === 1 ? 'is' : 'are'} not drawn`,
        fix: 'a headline of a few words; the rest goes in a bullet or the notes',
      });
    else if (L.fit.title.smallest)
      out.push({
        block: blockOf(s),
        kind: 'title-small',
        words: `the headline ${quote(title)} is set at its smallest size, ${Math.round(L.titlePx)}px, to fit`,
        fix: 'a shorter headline is set larger',
      });
    if (L.fit.body.over > 0)
      out.push({
        block: blockOf(s),
        kind: 'body-over',
        words: `the words run ${Math.ceil(L.fit.body.over)}px past the foot of the slide, at their smallest size (${Math.round(L.bodyPx)}px)`,
        fix: 'fewer or shorter lines, or a second slide',
      });
    else if (L.fit.body.smallest)
      out.push({
        block: blockOf(s),
        kind: 'body-small',
        words: `the words are set at their smallest size, ${Math.round(L.bodyPx)}px, to fit`,
        fix: 'fewer or shorter lines are set larger, or a second slide',
      });
  });
  return out;
}

/** A slide's sizes and lines as the layout set them, and what was left out. */
export interface SlideMeasure {
  slide: number;
  layout: string;
  title: { px: number; lines: number; smallest: boolean; cut: number };
  body: { px: number; lines: number; smallest: boolean; over: number };
  /** The lines written. When the slide shows a document, none of them is drawn. */
  bullets: number;
  hidden: number;
  /** The app of the slide's document, 'table' for a table, or ''. */
  shows: string;
  notes: number;
}

export function measureDeck(text: string): SlideMeasure[] {
  const doc = parse(text);
  return slidesOf(doc).map((s, i) => {
    const L = layoutSlide(s);
    const b = s.sub >= 0 ? doc.blocks[s.sub] : undefined;
    const bullets = said(s).length;
    const lines = L.cols.reduce((a, c) => a + c.items.reduce((n, it) => n + it.lines.length, 0), 0);
    return {
      slide: i + 1,
      layout: s.layout || 'bullets',
      title: { px: Math.round(L.titlePx * 10) / 10, lines: L.title.lines.length, smallest: L.fit.title.smallest, cut: L.fit.title.cut },
      body: { px: Math.round(L.bodyPx * 10) / 10, lines, smallest: L.fit.body.smallest, over: Math.ceil(L.fit.body.over) },
      bullets,
      hidden: s.sub >= 0 ? bullets : 0,
      shows: !b ? '' : b.k === 'fence' ? b.lang || 'text' : b.k === 'table' ? 'table' : '',
      notes: s.noteLines.length,
    };
  });
}
