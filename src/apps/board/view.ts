/**
 * Draws a board without a DOM, and gives it as words for screen readers and the API. A page is landscape Letter with
 * four lanes, as tall as its longest lane needs, and shows every card whole. Drawn small, for a slide or a thumbnail,
 * it is one page of the first four lanes with the titles that fit.
 */
import { textOf, type Doc, type TextNode } from '../../doc/index.ts';
import { LINE, MUTED, PAPER, SHADE, clip, rect, text, wrapText } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import type { Page } from '../../kit/core/app.ts';
import { boardOf, type Card, type Field, type Lane } from './model.ts';

/** A card's fields that show something. An empty formula result does not. */
export const shownFields = (c: Card): Field[] => c.fields.filter((f) => f.shown);

/** A landscape Letter page at 96 per inch. */
const PAGE = { w: 1056, h: 816 };
const M = 24;
const GAP = 12;
const LANE = 240;
/** The lanes on one page. */
const ACROSS = Math.floor((PAGE.w - 2 * M + GAP) / (LANE + GAP));
const TITLE_PX = 14;
const FIELD_PX = 12;
const HEAD = 48;

const laneName = (l: Lane) => l.name || '–';

/** One card at (x, y), and its height. Small, it is the first line of the title. */
function cardSvg(c: Card, x: number, y: number, small: boolean): { svg: string; h: number } {
  const w = LANE - 16;
  const lines = small ? [clip(c.title || '–', w - 24, TITLE_PX)] : wrapText(c.title || '–', w - 24, TITLE_PX, true);
  const fields = small ? [] : shownFields(c).flatMap((f) => wrapText(`${f.name}: ${f.shown}`, w - 24, FIELD_PX));
  const h = 14 + lines.length * 19 + fields.length * 17 + 6;
  let svg = rect(x, y, w, h, PAPER, `rx="6" stroke="${LINE}"`);
  lines.forEach((l, k) => (svg += text(x + 12, y + 26 + k * 19, l, { px: TITLE_PX, bold: !small })));
  fields.forEach((l, k) => (svg += text(x + 12, y + 20 + lines.length * 19 + k * 17, l, { px: FIELD_PX, fill: MUTED })));
  return { svg, h };
}

/** Lanes side by side, with the cards that fit above `room`. */
function lanesSvg(lanes: Lane[], room: number, small: boolean): { svg: string; tall: number } {
  let back = '';
  let svg = '';
  let tall = 0;
  lanes.forEach((l, i) => {
    const x = M + i * (LANE + GAP);
    svg += text(x + 12, M + 26, clip(laneName(l), LANE - 64, 15, true), { px: 15, bold: true }) + text(x + LANE - 12, M + 26, String(l.cards.length), { px: 13, fill: MUTED, anchor: 'end' });
    let y = M + HEAD;
    for (const c of l.cards) {
      const made = cardSvg(c, x + 8, y, small);
      if (y + made.h > room) break;
      svg += made.svg;
      y += made.h + 8;
    }
    tall = Math.max(tall, y);
    back += `<rect x="${x}" y="${M}" width="${LANE}" height="__H__" rx="10" fill="${SHADE}"/>`;
  });
  return { svg: back + svg, tall };
}

/** A page's alt text. */
const altOf = (lanes: Lane[]) => lanes.map((l) => `${laneName(l)} (${l.cards.length}): ${l.cards.map((c) => c.title || '–').join(', ')}`).join('. ');

/** The board's pages. Small, it is a single 4:3 page. */
export function boardPages(doc: Doc, small = false): Page[] {
  const v = boardOf(doc);
  if (!v.lanes.length) return [{ w: 480, h: 120, svg: text(240, 66, t('board-no-cards'), { px: 16, fill: MUTED, anchor: 'middle' }), alt: t('board-no-cards') }];
  if (small) {
    const lanes = v.lanes.slice(0, ACROSS);
    const w = 2 * M + Math.max(3, lanes.length) * (LANE + GAP) - GAP;
    const h = Math.round((w * 3) / 4);
    const made = lanesSvg(lanes, h - M, true);
    return [{ w, h, svg: rect(0, 0, w, h, PAPER) + made.svg.replaceAll('__H__', String(h - 2 * M)), alt: altOf(lanes) }];
  }
  const pages: Page[] = [];
  for (let i = 0; i < v.lanes.length; i += ACROSS) {
    const lanes = v.lanes.slice(i, i + ACROSS);
    const made = lanesSvg(lanes, Infinity, false);
    const h = Math.max(PAGE.h, made.tall + 2 * M);
    pages.push({ w: PAGE.w, h, svg: rect(0, 0, PAGE.w, h, PAPER) + made.svg.replaceAll('__H__', String(h - 2 * M)), alt: altOf(lanes) });
  }
  return pages;
}

/** The board as words. A document with no board gives its own text. */
export function boardText(doc: Doc): TextNode[] {
  const v = boardOf(doc);
  if (v.at < 0 && !v.lanes.length) return textOf(doc);
  return v.lanes.flatMap((l): TextNode[] => [
    { k: 'h', level: 2, runs: [{ t: laneName(l) }] },
    ...(l.cards.length
      ? [
          {
            k: 'list' as const,
            ord: false,
            items: l.cards.map((c) => {
              const fields = shownFields(c)
                .map((f) => `${f.name}: ${f.shown}`)
                .join(', ');
              return { runs: [{ t: c.title || '–', b: true as const }, ...(fields ? [{ t: ` · ${fields}` }] : [])] };
            }),
          },
        ]
      : [{ k: 'p' as const, runs: [{ t: t('board-no-cards') }] }]),
  ]);
}
