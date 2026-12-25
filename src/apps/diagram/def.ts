/**
 * The Diagram Maker's definition: mind map, org chart, family tree, swimlanes, timeline, Venn, seating chart and
 * network, each written as a list and connections (model.ts).
 */
import { Workflow } from 'lucide';
import { apply, parse, write, type Doc as Kernel, type TextNode } from '../../doc/index.ts';
import { defineApp, lookup, type Doc } from '../../kit/core/app.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { diagramToOutline, edgesOf, isTree, kindOf, linesOf, setKind, type KindId } from './model.ts';
import { diagramPage, diagramSvg, layout, toDrawing } from './view.ts';

const headOf = (doc: Doc): Kernel => parse(doc);
export const titleOf = (doc: Doc): string => headOf(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(headOf(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

const ARROWS = { '->': '→', '<-': '←', '<->': '↔', '--': '—' } as const;

/**
 * A diagram as text: a heading for each thing, by its depth in a tree, with the rest of its words under it, then the
 * connections as a list ("A → B: label").
 */
function diagramText(doc: Kernel): TextNode[] {
  const tree = isTree(kindOf(doc));
  const out: TextNode[] = [];
  for (const l of linesOf(doc)) {
    const [name, ...rest] = (l.key ? l.key.words : l.all.words).split('\n');
    const words = l.key ? l.words.words : rest.join('\n');
    const heading = name.trim() || (l.key ?? l.all).icon;
    if (heading) out.push({ k: 'h', level: (tree ? Math.min(4, l.depth + 2) : 2) as 2 | 3 | 4, runs: [{ t: heading }] });
    if (words.trim()) out.push({ k: 'p', runs: [{ t: words.trim() }] });
  }
  const edges = edgesOf(doc);
  if (edges.length)
    out.push(
      { k: 'h', level: 2, runs: [{ t: t('common-connections') }] },
      { k: 'list', ord: false, items: edges.map((e) => ({ runs: [{ t: `${e.from} ${ARROWS[e.dir]} ${e.to}${e.label ? `: ${e.label}` : ''}` }] })) },
    );
  return out;
}

export default defineApp({
  id: 'diagram',
  get name() {
    return t('common-diagram-maker');
  },
  get noun() {
    return t('diagram-diagram');
  },
  get group() {
    return t('common-design');
  },
  icon: Workflow,
  get blurb() {
    return t('diagram-mind-maps-org-charts-family');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  // The templates include a blank page for each kind, so there is no general Blank.
  blankInTemplates: true,
  editor: () => import('./editor.ts'),
  commands: () => import('./commands.ts'),
  title: titleOf,
  retitle,
  view: (doc, opts) => [diagramPage(parse(doc), opts?.upTo, opts?.thumb)],
  text: (doc) => diagramText(parse(doc)),
  // On a slide, one shape appears per step.
  steps: (doc) => {
    const d = layout(parse(doc));
    return d.steps?.length ?? d.shapes.length;
  },
  exports: [{ ext: 'svg', label: () => t('common-picture-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(diagramSvg(parse(doc))) }],
  // Another app may hand over a diagram and ask for a kind.
  takes: (doc, kind) => ((d) => write(setKind(d, kind as KindId).reduce(apply, d)))(parse(doc)),
  // The picture as shapes to edit by hand.
  handoffs: [
    { to: 'outline', label: () => t('outline-show-as-outline'), convert: (doc) => diagramToOutline(parse(doc)) },
    { to: 'draw', label: () => t('write-open-in-app', { app: lookup.appOf('draw')?.name ?? t('common-drawing-tool') }), convert: (doc) => toDrawing(parse(doc)) },
  ],
});
