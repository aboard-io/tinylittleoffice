import type { Meta } from '@storybook/web-components-vite';
import { templates as list } from '../../src/apps/diagram/templates.ts';
import type { Template } from '../../src/editors.ts';
import { editorBox } from '../support.ts';
import { appMeta, blank, editable, readOnly, shared, templates, type AppArgs, type AppStory } from './app.ts';

/** The Diagram Maker: diagrams from a few lines of text, in eight kinds (mind map, org chart, swimlanes, Venn…). */
const meta = {
  title: 'Apps/Diagram Maker',
  component: 'to-diagram-editor',
  ...appMeta(
    'diagram',
    list().map((t) => t.id),
    'mind-launch',
  ),
} satisfies Meta<AppArgs>;
export default meta;

export const Editable = editable();
export const ReadOnly = readOnly();
export const Blank = blank('diagram');
export const Shared = shared('diagram');
export const Templates = templates('diagram');

type Loaded = { loaded: { templates: Template[] } };
const docOf = (ctx: unknown, id: string) => (ctx as Loaded).loaded.templates.find((t) => t.id === id)!;

/**
 * Read-only, as on a host's page: without a bar or an editing hint. Choosing a thing (a click, a tap, Enter) fires
 * "docpick" with its block, its kind and its words, which the Actions panel shows. This is a network, whose words
 * must be light in the dark theme.
 */
export const ReadOnlyNetwork: AppStory = {
  args: { template: 'net-webapp', readOnly: true },
};
/** A mind map with a long middle idea (the launch plan's name and description). Its words wrap in their box, and the first branches start outside it. */
export const LongMiddleIdea: AppStory = {
  args: { template: 'mind-launch', readOnly: true },
  render: (args, ctx) => {
    const tpl = docOf(ctx, 'mind-launch');
    return editorBox('diagram', tpl.doc.replace('- Launch :rocket:', `- ${tpl.name}: ${tpl.blurb} :rocket:`), { readOnly: args.readOnly });
  },
};
