/**
 * Draws a sheet without a DOM: the table as a picture, the grid with letters and row numbers for thumbnails, the
 * chart, and the CSV. The Word Processor draws its tables with it too.
 */
import { chartData, chartPage, type ChartData } from '../../kit/draw/chart.ts';
import { csv, csvSeparator } from '../../kit/file/csv.ts';
import { ACCENT, INK, LINE, MONO, MUTED, SHADE, clip, monoWidth, r as px2, rect, text, textWidth, wrapText, xml } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { sheetHeadings } from '../../kit/file/xlsx.ts';
import { cellLink, footRow, formatCell, parse, parseInline, plainText, type CellValue, type Doc } from '../../doc/index.ts';
import type { Page } from '../../kit/core/app.ts';
import { currencyAt, readSheet, type SheetView } from './model.ts';

/** The column names, or null when no column was named. */
export const headings = (v: SheetView): string[] | null => sheetHeadings(v.table, v.used.cols);

/** A value as its column shows it. A rich cell loses its marks. */
export const cellText = (v: CellValue, type?: string, currency?: string): string => (type === 'rich' && typeof v === 'string' ? plainText(parseInline(v)) : formatCell(v, type, currency));

/** The used cells as text. */
export function shown(v: SheetView): string[][] {
  return Array.from({ length: v.used.rows }, (_, r) => Array.from({ length: v.used.cols }, (_, c) => cellText(v.values[r]?.[c] ?? null, v.cols[c]?.type, currencyAt(v, c))));
}

/** A rich cell on one line. When it does not fit, its plain words are cut. */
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

/** The column names, if any, then the used cells as shown. */
export function lines(v: SheetView): string[][] {
  const head = headings(v);
  return [...(head ? [head] : []), ...shown(v)];
}

/** The table as CSV, with computed values. */
export const sheetToCsv = (doc: Doc, sep = csvSeparator()): string => csv(lines(readSheet(doc)), sep);

/** The table's data for a chart, without a total row and what is under it. */
export function chartOfSheet(v: SheetView): ChartData {
  const counts = ['text', 'name', 'number', 'money', 'percent'];
  return chartData(
    v.values
      .slice(0, footRow(v.table))
      .map((row) =>
        row.map((x, c) => (v.cols[c]?.type === 'rich' ? cellText(x, 'rich') : counts.includes(v.cols[c]?.type) || typeof x !== 'number' ? x : formatCell(x, v.cols[c]?.type, currencyAt(v, c)))),
      ),
    v.cols.map((c) => c.name),
  );
}

export const chartOf = (v: SheetView, w = 720, h = 440): Page | null => (v.table.chart ? chartPage(chartOfSheet(v), v.table.chart, '', w, h) : null);

/**
 * The table as a picture, with the headline above it. `upTo` is how many filled cells have their contents, for
 * presenting.
 *
 * Without `fit`, a column is at most 240 wide and long text is cut. With `fit`, the width of the text around it,
 * columns share that width and long cells wrap.
 */
export function tablePage(v: SheetView, upTo = Infinity, fit = 0): Page {
  const head = headings(v);
  const rows = lines(v);
  const big = v.big;
  const top = big ? 96 : 24;
  if (!rows.length) return { w: 480, h: 120, svg: text(240, 66, t('sheet-empty-sheet'), { px: 16, fill: MUTED, anchor: 'middle' }), alt: t('sheet-empty-sheet') };
  const PX = 15;
  const H = 30;
  /** The height each extra line adds to a row. */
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
    // With `fit`, words wrap; otherwise each cell is one line.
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

/** Widths that fit `room`. The widest columns are reduced first, to a common limit of at least 64. */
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

/** The most columns in a thumbnail. Six can be read at 96px wide. */
const THUMB_COLS = 6;

/**
 * The table as a spreadsheet: column letters, names, row numbers and grid lines. A thumbnail is a 4:3 page of the
 * first six columns, each at most 120 wide, with the rows that fit.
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
  // A thumbnail shows the rows that fit, and a page all the used ones, at least five.
  const n = thumb ? Math.floor((Math.round((w * 3) / 4) - HEAD) / H) - top : Math.max(5, v.used.rows);
  const h = thumb ? Math.round((w * 3) / 4) : HEAD + (n + top) * H;
  let svg = rect(0, 0, w, h, '#fff');
  // The letters along the top and the numbers down the side.
  svg += rect(0, 0, w, HEAD, SHADE) + rect(0, 0, NUM, h, SHADE);
  let x = NUM;
  widths.forEach((cw, c) => {
    svg += text(x + cw / 2, 15, String.fromCharCode(65 + c), { px: 11, fill: MUTED, anchor: 'middle' });
    x += cw;
  });
  for (let r = 0; r < n; r++) svg += text(NUM / 2, HEAD + (r + top) * H + 16, String(r + 1), { px: 11, fill: MUTED, anchor: 'middle' });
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
  let grid = '';
  for (let r = 0; r <= n + top; r++) grid += `M0 ${HEAD + r * H}H${w}`;
  x = NUM;
  grid += `M${NUM} 0V${h}`;
  for (const cw of widths) grid += `M${(x += cw)} 0V${h}`;
  svg += `<path d="${grid}" stroke="${LINE}" stroke-width="1" fill="none"/><rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="none" stroke="${LINE}"/>`;
  return { w, h, svg, alt: rowsShown.length ? rowsShown.map((row) => row.filter(Boolean).join(', ')).join('; ') : t('sheet-empty-sheet') };
}

/**
 * The pages of a sheet document: the table and its chart, in the order they are shown. `small` gives the grid or the
 * chart alone, and `card` the chart if there is one.
 */
export function sheetPages(text: string, small = false, thumb = false, card = false): Page[] {
  const v = readSheet(parse(text));
  const chart = chartOf(v);
  if (small) return [chart ?? gridPage(v, thumb)];
  if (card) return [chart ?? tablePage(v)];
  if (!chart) return [tablePage(v)];
  return v.table.above ? [chart, tablePage(v)] : [tablePage(v), chart];
}
