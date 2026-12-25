import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import type { Template } from '../../../src/editors.ts';
import { encodeDoc } from '../../../src/kit/core/codec.ts';
import { routeHash } from '../../../src/kit/core/route.ts';
import { askDocLink } from '../../../src/kit/ui/insert-dialogs.ts';
import { templatesOf } from '../../support.ts';

type Loaded = { loaded: { tpl: Template } };

/**
 * The dialog behind Insert ▾, Tiny Little Office Doc: a <to-dialog> with an address field and, once a link is typed
 * or pasted, a small preview of its document. `askDocLink()` resolves to the fence that embeds it, or null. The host
 * decides which links it reads (`host.read`); here they are the site's, so paste the link below.
 */
const meta = {
  title: 'Kit/UI/Insert dialogs',
  component: 'to-dialog',
  loaders: [async () => ({ tpl: (await templatesOf('sheet'))[0] })],
} satisfies Meta;
export default meta;

export const AskDocLink: StoryObj = {
  render: (_args, ctx) => {
    const { tpl } = (ctx as unknown as Loaded).loaded;
    const link = `https://tinylittleoffice.com/${routeHash('sheet', encodeDoc(tpl.doc))}`;
    return html`<button type="button" class="to-btn" @click=${async () => action('fence')(await askDocLink())}><span>Insert a Tiny Little Office Doc</span></button>
      <p class="sb-caption">A link to paste (the Spreadsheet’s ${tpl.name}):</p>
      <code class="sb-link-sample">${link}</code>`;
  },
};
