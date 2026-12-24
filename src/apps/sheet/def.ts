/** The Spreadsheet's definition. The document is one table, with the chart and the lock in the head. */
import { Table2 } from 'lucide';
import { apply, asWords, parse, write, type Doc as Kernel } from '../../doc/index.ts';
import { defineApp, type Doc } from '../../kit/core/app.ts';
import { utf8, pageSvg } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { drawn, raster } from '../../kit/draw/raster.ts';
import { tableToXlsx } from '../../kit/file/xlsx.ts';
import { readSheet } from './model.ts';
import { cellText, chartOf, sheetPages, sheetToCsv } from './view.ts';
import { sheetToCal } from './convert.ts';

const headOf = (doc: Doc): Kernel => parse(doc);
export const titleOf = (doc: Doc): string => headOf(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(headOf(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

export default defineApp({
  id: 'sheet',
  get name() {
    return t('common-spreadsheet');
  },
  get noun() {
    return t('sheet-spreadsheet-lowercase');
  },
  get group() {
    return t('common-numbers');
  },
  icon: Table2,
  get blurb() {
    return t('sheet-spreadsheet-with-formulas-named-cells');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: titleOf,
  retitle,
  view: (doc, opts) => sheetPages(doc, opts?.small, opts?.thumb, opts?.card),
  exports: [
    { ext: 'xlsx', label: () => t('sheet-excel-xlsx'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', shows: null, build: (doc) => xlsx(doc) },
    // The byte order mark tells Excel the CSV is UTF-8.
    { ext: 'csv', label: () => t('common-csv'), mime: 'text/csv;charset=utf-8', shows: 'text', build: (doc) => utf8('\ufeff' + sheetToCsv(parse(doc))) },
    { ext: 'chart.svg', label: () => t('sheet-chart-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => chartSvg(doc) },
    {
      ext: 'chart.png',
      label: () => t('sheet-chart-png'),
      mime: 'image/png',
      shows: 'own',
      build: async (doc) => {
        const p = chartPage(doc);
        return drawn(await raster(pageSvg(p), p.w, p.h, 2));
      },
    },
  ],
  commands: () => import('./commands.ts'),
  handoffs: [{ to: 'cal', label: () => t('sheet-put-dated-rows-on-calendar'), convert: sheetToCal }],
});

/**
 * The sheet as a workbook. A rich cell's words are written as text, so that one that begins with "=" is not read as a
 * formula.
 */
function xlsx(doc: Doc): Uint8Array {
  const v = readSheet(parse(doc));
  const words = (r: number, c: number) => v.cols[c]?.type === 'rich' && !(v.table.rows[r]?.[c] ?? '').startsWith('=');
  const rows = v.table.rows.map((row, r) => row.map((x, c) => (words(r, c) ? asWords(cellText(x, 'rich')) : x)));
  const values = v.values.map((row, r) => row.map((x, c) => (words(r, c) && typeof x === 'string' ? cellText(x, 'rich') : x)));
  return tableToXlsx({ ...v.table, rows }, { values, named: v.named }, null, v.currency);
}

/** The chart, or the sheet when it has none. */
const chartPage = (doc: Doc) => chartOf(readSheet(parse(doc))) ?? sheetPages(doc, true)[0];
const chartSvg = (doc: Doc): Uint8Array => utf8(pageSvg(chartPage(doc)));
