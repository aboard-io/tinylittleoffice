/**
 * <to-shell>: the site's page, which controls the address (kit/core/shell.ts). In a story it uses the hash of the
 * story's own frame, and keeps the frame's query, which names the story, so the Storybook's address does not change.
 * Its links home lead to the frame's root, which is the Storybook's. A host does not use it: it stores the document
 * itself and mounts an editor with `mount` (Kit/Core/Mount), and `host` says where links go.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { routeHash } from '../../src/kit/core/route.ts';
import '../../src/kit/core/shell.ts';
import { sampleOf, siteMeta, type SiteArgs } from './site.ts';

/** A shell that shows `hash` in this frame. */
function shellAt(hash: string): HTMLElement {
  history.replaceState(null, '', location.pathname + location.search + hash);
  return document.createElement('to-shell');
}

const meta = {
  title: 'Site/Shell',
  component: 'to-shell',
  ...siteMeta(),
  parameters: { page: true, layout: 'fullscreen' },
} satisfies Meta<SiteArgs>;
export default meta;
type Story = StoryObj<SiteArgs>;

/** The site with a document open: the header, the editor, and the drawer behind the menu button. */
export const Document: Story = { render: (args, ctx) => shellAt(routeHash(args.app, encodeDoc(sampleOf(args.app, ctx)))) };
/** The same document as its Present link: its pages, to read or print, with Edit. */
export const Display: Story = { render: (args, ctx) => shellAt(routeHash(args.app, encodeDoc(sampleOf(args.app, ctx)), '', true)) };
/** The home page, with a row for each app. */
export const Home: Story = { argTypes: { app: { table: { disable: true } } }, render: () => shellAt('') };
