/**
 * <to-privacy>: a document's password and the Privacy dialog (kit/ui/privacy-dialog.ts). Without `doc` it is the
 * drawer's dialog, which lists what this device stores, each with Forget. With `doc` it is the shell's, which also
 * has the document's password, and is the dialog that asks for it when a sealed link opens. A host that stores
 * documents under its own access control does not need this.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { action } from 'storybook/actions';
import { pack } from '../../src/kit/share/crypt.ts';
import { lockWith } from '../../src/kit/share/privacy.ts';
import type { ToPrivacy } from '../../src/kit/ui/privacy-dialog.ts';
import '../../src/kit/ui/privacy-dialog.ts';
import { templatesOf } from '../support.ts';
import { sampleOf, shown, siteMeta, type SiteArgs } from './site.ts';

/** The password of the Unlock story's document. */
const PASSWORD = 'tiny little office';

/** The element, opened by `open`. The Actions panel shows its events. */
function privacy(props: Partial<ToPrivacy>, open: (el: ToPrivacy) => unknown) {
  const el = Object.assign(document.createElement('to-privacy') as ToPrivacy, props);
  for (const name of ['to-unlock', 'to-lock', 'to-share-open']) el.addEventListener(name, (e) => action(name)((e as CustomEvent).detail));
  return html`${shown(el, open)}`;
}

const meta = { title: 'Site/Privacy', component: 'to-privacy', parameters: { page: true } } satisfies Meta;
export default meta;
type Story = StoryObj<SiteArgs>;

/** The Privacy dialog from the drawer: what this device stores. */
export const Device: Story = { render: () => privacy({}, (el) => el.show()) };
/** The shell's dialog for a document: its password, then what this device stores. */
export const Document: Story = { render: () => privacy({ doc: true }, (el) => el.show()) };
/** A sealed link to the app's first template, asking for its password. "tiny little office" opens it, and "to-unlock" has the text. */
export const Unlock: Story = {
  ...siteMeta(),
  loaders: [async ({ args }) => ({ sealed: await pack(sampleOf(args.app, { loaded: { templates: await templatesOf(args.app) } }), await lockWith(PASSWORD)) })],
  render: (_args, ctx) => privacy({ doc: true, sealed: (ctx.loaded as { sealed: string }).sealed }, (el) => el.askPassword()),
};
