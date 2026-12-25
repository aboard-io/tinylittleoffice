import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { apps, type SearchHit, type SearchKind, type Searcher } from '../../../src/editors.ts';
import { encodeDoc } from '../../../src/kit/core/codec.ts';
import { routeHash } from '../../../src/kit/core/route.ts';
import { fold } from '../../../src/kit/share/search.ts';
import '../../../src/kit/ui/search-box.ts';
import { templatesOf } from '../../support.ts';

/** The apps that this page can open, in NowhereToOpen. */
const OPENS = ['write', 'sheet', 'deck'];
type Loaded = { loaded: { hits: SearchHit[]; kinds: Record<string, SearchKind> } };
interface SearchArgs {
  dialog: boolean;
  hotkey: boolean;
  /** How the page's search answers. */
  answer: 'at once' | 'slowly' | 'failing';
  /** Only the Word Processor, the Spreadsheet and the Presentation Builder can be opened. The rest are listed but cannot be chosen. */
  nowhere?: boolean;
}

/**
 * <to-search>: one search over all of a host's things (docs/library.md, A search box). Here they are the suite's apps
 * and their templates, each a link to the template on tinylittleoffice.com: type "plan" or "week". The page's search
 * is called a moment after the last key, and the one before is aborted through its signal, which the Actions panel
 * shows. The results are grouped by kind, with counts, and the page offers to start a document from the words typed.
 * Down and Up move, Enter chooses ("searchpick"), and Escape closes and then clears. It is a field in a header, or a
 * button that opens a dialog, with Mod+K.
 */
const meta = {
  title: 'Kit/Data/Search',
  component: 'to-search',
  args: { dialog: false, hotkey: true, answer: 'at once' },
  argTypes: { answer: { control: 'inline-radio', options: ['at once', 'slowly', 'failing'], description: 'How the page’s `search` answers' } },
  loaders: [
    async () => {
      const hits: SearchHit[] = [];
      for (const a of apps())
        for (const tpl of await templatesOf(a.id))
          hits.push({ kind: a.id, id: `${a.id}/${tpl.id}`, title: tpl.name, subtitle: tpl.blurb, href: `https://tinylittleoffice.com/${routeHash(a.id, encodeDoc(tpl.doc))}` });
      return { hits, kinds: Object.fromEntries(apps().map((a) => [a.id, { label: a.name, icon: a.icon }])) };
    },
  ],
  render: (args, ctx) => {
    const { hits, kinds } = (ctx as unknown as Loaded).loaded;
    const search: Searcher = (q, signal) =>
      new Promise((ok, no) => {
        signal.addEventListener('abort', () => action('aborted')(q));
        const words = fold(q).split(/\s+/).filter(Boolean);
        const found = hits
          .filter((h) => words.every((w) => fold(`${h.title} ${h.subtitle ?? ''}`).includes(w)))
          .slice(0, 30)
          .map((h) => (args.nowhere && !OPENS.includes(h.kind) ? { ...h, href: undefined, disabled: true } : h));
        if (args.answer === 'failing') setTimeout(() => no(new Error('down')), 300);
        else setTimeout(() => ok(found), args.answer === 'slowly' ? 1200 : 0);
      });
    return html`<div style="max-width: 30rem">
      <to-search
        .search=${search}
        .kinds=${kinds}
        .create=${(q: string) => [{ id: 'write', label: `Start “${q}” as a document`, icon: apps()[0].icon }]}
        placeholder="Search templates"
        ?dialog=${args.dialog}
        ?hotkey=${args.hotkey}
        @searchpick=${(e: CustomEvent) => {
          e.preventDefault();
          action('searchpick')(e.detail);
        }}
      ></to-search>
    </div>`;
  },
} satisfies Meta<SearchArgs>;
export default meta;

export const Inline: StoryObj<SearchArgs> = {};
/** A button that opens the search in a dialog. Mod+K opens it too. */
export const Dialog: StoryObj<SearchArgs> = { args: { dialog: true } };
/** A slow search: the box says that it is searching. */
export const Slow: StoryObj<SearchArgs> = { args: { answer: 'slowly' } };
/** A failed search: the box says so. */
export const Failing: StoryObj<SearchArgs> = { args: { answer: 'failing' } };
/**
 * A page that can open only some kinds. The other templates are listed, so that a person sees they exist, but cannot
 * be chosen (`disabled`): they are dimmed, and the keys and clicks skip them. Type "plan".
 */
export const NowhereToOpen: StoryObj<SearchArgs> = { args: { nowhere: true } };
