import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { apps, icon, UI, type Template } from '../../../src/editors.ts';
import '../../../src/kit/ui/header.ts';
import '../../../src/kit/ui/search-box.ts';
import { templatesOf } from '../../support.ts';

type Loaded = { loaded: { tpl: Template } };
interface HeaderArgs {
  editable: boolean;
  search: boolean;
  /** A long title: the template's name and description. */
  long?: boolean;
}

/**
 * <to-header>: a page's header in the site's style, for a page without <to-shell> (docs/library.md, A page's header).
 * It has the way back up, the title, and the page's own search and actions in the `search` and `actions` slots. The
 * title is the Word Processor's first template's, and can be edited: Enter saves it ("titlechange") and Escape
 * restores it. When narrow, the search has a row of its own.
 */
const meta = {
  title: 'Kit/UI/Header',
  component: 'to-header',
  args: { editable: true, search: true },
  loaders: [async () => ({ tpl: (await templatesOf('write'))[0] })],
  render: (args, ctx) => {
    const { tpl } = (ctx as unknown as Loaded).loaded;
    const write = apps()[0];
    return html`<to-header
      .heading=${
        args.long
          ? `${tpl.name}: ${tpl.blurb}, ${apps()
              .slice(1, 4)
              .map((a) => a.name)
              .join(', ')}`
          : tpl.name
      }
      ?editable=${args.editable}
      .crumbs=${[{ label: 'Tiny Little Office', href: 'https://tinylittleoffice.com/' }, { label: write.name }]}
      @titlechange=${(e: CustomEvent) => action('titlechange')(e.detail.title)}
      @crumbpick=${(e: CustomEvent) => {
        e.preventDefault();
        action('crumbpick')(e.detail.index);
      }}
    >
      ${args.search ? html`<to-search slot="search" .search=${async () => []}></to-search>` : ''}
      <div slot="actions">
        <button type="button" class="to-btn to-tool" aria-label="Share" title="Share" @click=${action('share')}>${icon(UI.share)}</button>
        <button type="button" class="to-btn primary" @click=${action('new')}><span>New</span></button>
      </div>
    </to-header>`;
  },
} satisfies Meta<HeaderArgs>;
export default meta;

export const Header: StoryObj<HeaderArgs> = {};
/** The title as plain text, without a search. */
export const Plain: StoryObj<HeaderArgs> = { args: { editable: false, search: false } };
/** At a phone's width: the search is under the title and the actions. */
export const Narrow: StoryObj<HeaderArgs> = { decorators: [(story) => html`<div style="max-width: 22rem">${story()}</div>`] };
/** A long title on a wide page. The search beside it shrinks to its minimum first. Then the title wraps to two lines, and after that it is cut short. */
export const LongTitle: StoryObj<HeaderArgs> = { args: { editable: false, long: true } };
/** The long title as a one-line field. Its font shrinks to three quarters before the title is cut short. */
export const LongTitleEditable: StoryObj<HeaderArgs> = { args: { editable: true, long: true } };
