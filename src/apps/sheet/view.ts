/**
 * A sheet drawn, with no DOM: the table as a picture (the names over the columns shaded, numbers to the
 * right), the grid as a spreadsheet looks (letters, row numbers, grey lines: the thumbnail, and a table
 * inside a text), the chart it asks for, the CSV, and the web page. What `def.ts` builds its pages and
 * files on, and what Write may draw a table block with.
 */
import { chartData, chartPage, type ChartData } from '../../kit/draw/chart.ts';
import { csv, csvSeparator } from '../../kit/file/csv.ts';
import { ACCENT, FONT, INK, LINE, MONO, MUTED, SHADE, clip, monoWidth, pageSvg, r as px2, rect, text, textWidth, wrapText, xml } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { sheetHeadings } from '../../kit/file/xlsx.ts';
import { cellLink, formatCell, parse, parseInline, plainText, type CellValue, type Doc } from '../../doc/index.ts';
import type { Page } from '../../kit/core/app.ts';
import { currencyAt, readSheet, type SheetView } from './model.ts';

/** The names over the used columns, or null when every column goes by its letter alone. */
export const headings = (v: SheetView): string[] | null => sheetHeadings(v.table, v.used.cols);

/** A value as its column shows it, in words: a rich cell's words without their marks, money in its currency. */
export const cellText = (v: CellValue, type?: string, currency?: string): string => (type === 'rich' && typeof v === 'string' ? plainText(parseInline(v)) : formatCell(v, type, currency));

/** The used cells as shown: computed values. */
export function shown(v: SheetView): string[][] {
  return Array.from({ length: v.used.rows }, (_, r) => Array.from({ length: v.used.cols }, (_, c) => cellText(v.values[r]?.[c] ?? null, v.cols[c]?.type, currencyAt(v, c))));
}

/** A rich cell drawn as one line with its marks (bold, italic, underline, strike, code), or its words alone, cut, when they do not fit. */
function richText(x: number, y: number, raw: string, max: number, size: number): string {
  const runs = parseInline(raw);
  const words = plainText(runs);
  if (runs.reduce((w, run) => w + (run.c ? monoWidth(run.t, size) : textWidth(run.t, size)), 0) > max) return text(x, y, clip(words, max, size), { px: size });
  const spans = runs.map((run) => {
    const deco = [run.u || run.href ? 'underline' : '', run.s ? 'line-through' : ''].filter(Boolean).join(' ');
    const attrs = `${run.b ? ' font-weight="600"' : ''}${run.i ? ' font-style="italic"' : ''}${run.c ? ` font-family="${xml(MONO)}"` : ''}${deco ? ` text-decoration="${deco}"` : ''}`;
    return attrs ? `<tspan${attrs}>${xml(run.t)}</tspan>` : xml(run.t);
  });
  return `<text x="${px2(x)}" y="${px2(y)}" font-size="${size}" fill="${INK}" xml:space="preserve">${spans.join('')}</text>`;
}

/** The names over the columns, if any, then the used cells as shown. */
export function lines(v: SheetView): string[][] {
  const head = headings(v);
  return [...(head ? [head] : []), ...shown(v)];
}

/** The table as a CSV: the names over the columns, if any, then the computed values. */
export const sheetToCsv = (doc: Doc, sep = csvSeparator()): string => csv(lines(readSheet(doc)), sep);

/** The used cells as a table: the names over the columns in its head, a number to the right of its cell, an address a link. */
function tableHtml(v: SheetView): string {
  const head = headings(v);
  const cell = (plain: string, r: number, c: number) => {
    const value = v.values[r]?.[c] ?? null;
    const link = v.cols[c]?.type === 'url' ? cellLink(value) : '';
    return `<td${typeof value === 'number' ? ' class="n"' : ''}>${link ? `<a href="${xml(link)}">${xml(plain)}</a>` : xml(plain)}</td>`;
  };
  const rows = shown(v).map((row, r) => `<tr>${row.map((x, c) => cell(x, r, c)).join('')}</tr>`);
  return `<table>${head ? `<thead><tr>${head.map((h) => `<th scope="col">${xml(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.join('')}</tbody></table>`;
}

/**
 * The sheet as a standalone web page: the table a table, whose numbers a reader can select, copy and sort, with the
 * headline over it and the chart where it asks to be. In place of the kit's pictures of the pages
 * (kit/file/exports.ts `htmlOf`), which hold the sheet's own table only where no one sees it (`.sr-only`), so a
 * reader is left a picture of their numbers. A Link column's address is a plain <a>, as everywhere else.
 */
export function sheetToHtml(v: SheetView, title: string, link = ''): string {
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en';
  const dir = typeof document === 'undefined' ? '' : document.documentElement.dir;
  const open = t('common-open-in-tiny-little-office');
  const chart = chartOf(v);
  const figure = chart ? `<figure>${pageSvg(chart)}</figure>` : '';
  // A sheet is as wide as it is: the rows scroll inside their own box, by finger or by keyboard, and the page never does.
  const table = v.used.rows ? `<div class="rows" tabindex="0">${tableHtml(v)}</div>` : `<p>${xml(t('sheet-empty-sheet'))}</p>`;
  const big = v.big ? `<p class="big">${xml(v.big.value)}<small>${xml(v.big.label)}</small></p>` : '';
  return `<!doctype html>
<html lang="${lang}"${dir ? ` dir="${xml(dir)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xml(title)}</title>
<meta name="generator" content="TinyLittleOffice">
<meta property="og:title" content="${xml(title)}">${link ? `\n<link rel="alternate" href="${xml(link)}" title="${xml(open)}">` : ''}
<style>body{font:17px/1.6 ${FONT};color:${INK};max-width:46em;margin:2em auto;padding:0 1em}
.rows{overflow-x:auto;margin:0 0 1em}table{border-collapse:collapse;font-size:.95em}th{background:${SHADE};text-align:left;font-size:.85em;padding:.4em .7em;border:1px solid ${LINE}}td{padding:.4em .7em;border:1px solid ${LINE}}td.n{text-align:right;font-variant-numeric:tabular-nums}
.big{font-size:2.4em;line-height:1.1;margin:0 0 1em}.big small{display:block;font-size:.3em;letter-spacing:.06em;text-transform:uppercase;color:${MUTED}}
a{color:${ACCENT}}figure{margin:1em 0}figure svg{display:block;max-width:100%;height:auto;border:1px solid ${LINE};border-radius:8px}footer{color:${MUTED};font-size:.85em}</style>
</head>
<body>
<main>
<h1>${xml(title)}</h1>
${big}${v.table.above ? figure + table : table + figure}
</main>${link ? `\n<footer><p><a href="${xml(link)}">${xml(open)}</a></p></footer>` : ''}
</body>
</html>
`;
}

/** The table as a chart reads it: numbers where a column holds numbers, words (dates, links, ticks) elsewhere; each series named by its column. */
export function chartOfSheet(v: SheetView): ChartData {
  const counts = ['text', 'name', 'number', 'money', 'percent'];
  return chartData(
    v.values
      .slice(0, v.used.rows)
      .map((row) =>
        row.map((x, c) => (v.cols[c]?.type === 'rich' ? cellText(x, 'rich') : counts.includes(v.cols[c]?.type) || typeof x !== 'number' ? x : formatCell(x, v.cols[c]?.type, currencyAt(v, c)))),
      ),
    v.cols.map((c) => c.name),
  );
}

/** The chart the sheet asks for, drawn; null when it asks for none. */
export const chartOf = (v: SheetView, w = 720, h = 440): Page | null => (v.table.chart ? chartPage(chartOfSheet(v), v.table.chart, '', w, h) : null);

/**
 * The table as a picture: the headline large above it if there is one, the names over the columns, if
 * any, shaded, then the rows. `upTo` of its filled cells have their contents, in reading order. A Link
 * column's address is a link (an SVG <a>, asked about by the link guard like any other), in the accent.
 *
 * Alone (the Spreadsheet's page, a card) a column is at most 240 wide and a cell one line, cut short. Placed
 * in a text `fit` wide (the Word Processor's page), the columns take the room they need up to that width, the
 * widest given up first, and a cell too long for its column wraps onto more lines rather than being cut
 * (Paul, 2026-11-30: "They truncate oddly").
 */
export function tablePage(v: SheetView, upTo = Infinity, fit = 0): Page {
  const head = headings(v);
  const rows = lines(v);
  const big = v.big;
  const top = big ? 96 : 24;
  if (!rows.length) return { w: 480, h: 120, svg: text(240, 66, t('sheet-empty-sheet'), { px: 16, fill: MUTED, anchor: 'middle' }), alt: t('sheet-empty-sheet') };
  const PX = 15;
  const H = 30;
  /** A line's height in a wrapped cell: a one-line row is H tall, each line more adds this. */
  const LH = 20;
  const natural = Array.from({ length: rows[0].length }, (_, c) => Math.max(64, ...rows.map((row) => textWidth(row[c], PX) + 24)));
  const widths = fit ? fitWidths(natural, fit - 48) : natural.map((x) => Math.min(240, x));
  const w = Math.max(
    widths.reduce((a, b) => a + b, 0),
    big ? textWidth(big.value, 40, true) + 24 : 0,
  );
  let svg = '';
  if (big) svg += text(24, 52, clip(big.value, w, 40, true), { px: 40, bold: true }) + text(24, 76, clip(big.label, w, 14), { px: 14, fill: MUTED });
  let filled = 0;
  let y = top;
  rows.forEach((row, i) => {
    const names = !!head && i === 0;
    const r = i - (head ? 1 : 0);
    const raws = row.map((_, c) => (names ? '' : (v.table.rows[r]?.[c] ?? '')));
    const rich = (c: number) => v.cols[c]?.type === 'rich' && raws[c] !== '' && !raws[c].startsWith('=');
    // Placed in a text, a cell's words wrap to its column; alone, they are one line.
    const wrapped = row.map((cell, c) => (fit && !rich(c) && cell !== '' ? wrapText(cell, widths[c] - 20, PX, names) : [cell]));
    const h = H + LH * (Math.max(...wrapped.map((x) => x.length)) - 1);
    let at = 24;
    row.forEach((cell, c) => {
      const num = !names && typeof v.values[r]?.[c] === 'number';
      svg += rect(at, y, widths[c], h, names ? SHADE : 'none', `stroke="${LINE}"`);
      if (cell !== '' && (names || filled++ < upTo)) {
        const link = !names && v.cols[c]?.type === 'url' ? cellLink(v.values[r]?.[c]) : '';
        const style = { px: PX, bold: names, anchor: num ? ('end' as const) : ('start' as const), ...(link ? { fill: ACCENT } : {}) };
        const x = num ? at + widths[c] - 12 : at + 12;
        const words = rich(c)
          ? richText(at + 12, y + 20, raws[c], widths[c] - 20, PX)
          : fit
            ? wrapped[c].map((l, n) => text(x, y + 20 + n * LH, l, style)).join('')
            : text(x, y + 20, clip(cell, widths[c] - 20, PX, names), style);
        svg += link ? `<a href="${xml(link)}">${words.replace(/<text /g, '<text text-decoration="underline" ')}</a>` : words;
      }
      at += widths[c];
    });
    y += h;
  });
  const alt = (big ? `${big.label}: ${big.value}. ` : '') + rows.map((row) => row.filter(Boolean).join(', ')).join('; ');
  return { w: w + 48, h: y + 24, svg, alt };
}

/**
 * Columns' widths that fit `room`: each its natural width while they all fit, else the widest given up first,
 * down to one cap they share (none under 64), so the narrow columns keep their words on one line.
 */
function fitWidths(natural: number[], room: number): number[] {
  if (natural.reduce((a, b) => a + b, 0) <= room) return natural;
  const sorted = [...natural].sort((a, b) => a - b);
  let left = room;
  let cap = 64;
  for (let i = 0; i < sorted.length; i++) {
    const share = left / (sorted.length - i);
    if (sorted[i] > share) {
      cap = Math.max(64, share);
      break;
    }
    left -= sorted[i];
  }
  return natural.map((x) => Math.min(x, cap));
}

/** The columns a thumbnail of the grid holds at most: about six read at 96 pixels wide. */
const THUMB_COLS = 6;

/**
 * The table as a spreadsheet looks: a strip of column letters along the top, the names under them in
 * bold, row numbers down the side, grey grid lines, words at an ordinary size, numbers to the right. The
 * thumbnail, and what a table in a text being written is. As a thumbnail (`thumb`) it is a landscape
 * page, four by three, holding what can be read at that size: the first six columns at most, each at most
 * 120 wide, and the rows that fit under them.
 */
export function gridPage(v: SheetView, thumb = false): Page {
  const head = headings(v);
  const rowsShown = lines(v);
  const PX = 13;
  const H = 24;
  const HEAD = 22;
  const NUM = 34;
  const top = head ? 1 : 0;
  const across = thumb ? Math.min(THUMB_COLS, Math.max(3, v.used.cols)) : Math.max(3, v.used.cols);
  const widths = Array.from({ length: across }, (_, c) => Math.min(thumb ? 120 : 200, Math.max(72, ...rowsShown.map((row) => textWidth(row[c] ?? '', PX) + 18))));
  const w = NUM + widths.reduce((a, b) => a + b, 0);
  // A thumbnail is as tall as three quarters of its width, and holds the rows that fit; a page every used row (five at least).
  const n = thumb ? Math.floor((Math.round((w * 3) / 4) - HEAD) / H) - top : Math.max(5, v.used.rows);
  const h = thumb ? Math.round((w * 3) / 4) : HEAD + (n + top) * H;
  let svg = rect(0, 0, w, h, '#fff');
  // The strips: letters along the top, numbers down the side.
  svg += rect(0, 0, w, HEAD, SHADE) + rect(0, 0, NUM, h, SHADE);
  let x = NUM;
  widths.forEach((cw, c) => {
    svg += text(x + cw / 2, 15, String.fromCharCode(65 + c), { px: 11, fill: MUTED, anchor: 'middle' });
    x += cw;
  });
  for (let r = 0; r < n; r++) svg += text(NUM / 2, HEAD + (r + top) * H + 16, String(r + 1), { px: 11, fill: MUTED, anchor: 'middle' });
  // The names, then the cells.
  rowsShown.slice(0, n + top).forEach((row, i) => {
    let at = NUM;
    const names = !!head && i === 0;
    widths.forEach((cw, c) => {
      const cell = row[c] ?? '';
      const num = !names && typeof v.values[i - top]?.[c] === 'number';
      if (cell !== '') svg += text(num ? at + cw - 8 : at + 8, HEAD + i * H + 16.5, clip(cell, cw - 14, PX, names), { px: PX, bold: names, anchor: num ? 'end' : 'start', fill: INK });
      at += cw;
    });
  });
  // Grid lines over it all.
  let grid = '';
  for (let r = 0; r <= n + top; r++) grid += `M0 ${HEAD + r * H}H${w}`;
  x = NUM;
  grid += `M${NUM} 0V${h}`;
  for (const cw of widths) grid += `M${(x += cw)} 0V${h}`;
  svg += `<path d="${grid}" stroke="${LINE}" stroke-width="1" fill="none"/><rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="none" stroke="${LINE}"/>`;
  return { w, h, svg, alt: rowsShown.length ? rowsShown.map((row) => row.filter(Boolean).join(', ')).join('; ') : t('sheet-empty-sheet') };
}

/** A sheet document's pages: the table (its headline above it) and its chart, the chart first when it is drawn above the table; drawn small, the grid alone (or the chart), as a thumbnail the grid's corner; as a card, the chart where there is one, else the table. */
export function sheetPages(text: string, small = false, thumb = false, card = false): Page[] {
  const v = readSheet(parse(text));
  const chart = chartOf(v);
  if (small) return [chart ?? gridPage(v, thumb)];
  if (card) return [chart ?? tablePage(v)];
  if (!chart) return [tablePage(v)];
  return v.table.above ? [chart, tablePage(v)] : [tablePage(v), chart];
}
