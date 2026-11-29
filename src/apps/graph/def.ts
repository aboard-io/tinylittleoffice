/**
 * The Graph Sketcher: GraphSketcher for the web (Robin Stewart, 2007; OmniGraphSketcher, The Omni Group, 2010; open
 * source, 2014). A graph sketched by hand or plotted from numbers, on axes that scale themselves: points, lines and
 * curves through them, filled areas, words, best-fit lines. The document is a table, a mark a row, the axes in the head
 * (model.ts); the drawing is view.ts; the editor editor.ts.
 */
import { ChartScatter } from 'lucide';
import { apply, parse, write } from '../../doc/index.ts';
import { defineApp, type Doc } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { graphText, readGraph, num } from './model.ts';
import { graphPage, graphToSvg } from './view.ts';

export const titleOf = (doc: Doc): string => parse(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(parse(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

/** The graph's points as a CSV: a row a point, which mark it is of and the mark's label beside it. */
function graphCsv(doc: Doc): string {
  const v = readGraph(parse(doc));
  const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = v.marks.flatMap((m, i) => m.pts.map(([x, y]) => [String(i + 1), m.k, cell(m.text), num(x), num(y)].join(',')));
  return [['mark', 'kind', 'label', cell(v.x.title || 'x'), cell(v.y.title || 'y')].join(','), ...rows].join('\n') + '\n';
}

export default defineApp({
  id: 'graph',
  get name() {
    return t('common-graph-sketcher');
  },
  get noun() {
    return t('graph-graph');
  },
  get group() {
    return t('common-numbers');
  },
  icon: ChartScatter,
  get blurb() {
    return t('graph-blurb');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  commands: () => import('./commands.ts'),
  title: titleOf,
  retitle,
  view: (doc) => [graphPage(parse(doc))],
  text: (doc) => graphText(readGraph(parse(doc))),
  exports: [
    { ext: 'svg', label: () => t('common-picture-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(graphToSvg(parse(doc))) },
    { ext: 'csv', label: () => t('graph-points-csv'), mime: 'text/csv;charset=utf-8', shows: 'text', build: graphCsv },
  ],
});
