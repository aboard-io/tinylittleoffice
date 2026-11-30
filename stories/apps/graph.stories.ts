import type { Meta } from '@storybook/web-components-vite';
import { templates as list } from '../../src/apps/graph/templates.ts';
import { appMeta, blank, editable, readOnly, shared, templates, type AppArgs } from './app.ts';

/** The Graph Sketcher: a graph sketched by hand or plotted from numbers, on axes that scale themselves; points, lines, curves, fills, words and best-fit lines. */
const meta = {
  title: 'Apps/Graph Sketcher',
  component: 'to-graph-editor',
  ...appMeta(
    'graph',
    list().map((t) => t.id),
  ),
} satisfies Meta<AppArgs>;
export default meta;

export const Editable = editable();
export const ReadOnly = readOnly();
export const Blank = blank('graph');
export const Shared = shared('graph');
export const Templates = templates('graph');
