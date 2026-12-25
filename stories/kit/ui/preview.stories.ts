import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { apps, type Template } from '../../../src/editors.ts';
import { encodeDoc } from '../../../src/kit/core/codec.ts';
import { routeHash } from '../../../src/kit/core/route.ts';
import '../../../src/kit/ui/preview.ts';
import { templatesOf } from '../../support.ts';

type Loaded = { loaded: { firsts: { app: string; tpl: Template }[] } };

/**
 * <to-preview hash="#/v1/write/…">: a small 4:3 preview of a document's first page, drawn from its link when it
 * scrolls into view. Here it shows each app's first template.
 */
const meta = {
  title: 'Kit/UI/Preview',
  component: 'to-preview',
  loaders: [async () => ({ firsts: await Promise.all(apps().map(async (a) => ({ app: a.id, tpl: (await templatesOf(a.id))[0] }))) })],
} satisfies Meta;
export default meta;

export const EachApp: StoryObj = {
  render: (_args, ctx) =>
    html`<div class="sb-previews">
      ${(ctx as unknown as Loaded).loaded.firsts.map(
        ({ app, tpl }) => html`<figure>
          <to-preview hash=${routeHash(app, encodeDoc(tpl.doc))}></to-preview>
          <figcaption>${tpl.name}</figcaption>
        </figure>`,
      )}
    </div>`,
};
