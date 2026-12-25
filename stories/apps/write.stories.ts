import type { Meta } from '@storybook/web-components-vite';
import { templates as list } from '../../src/apps/write/templates.ts';
import { host } from '../../src/kit/core/host.ts';
import { editorBox } from '../support.ts';
import { appMeta, blank, editable, readOnly, shared, templates, type AppArgs, type AppStory } from './app.ts';

/** The Word Processor: rich text, tables with formulas, footnotes and embedded documents. */
const meta = {
  title: 'Apps/Word Processor',
  component: 'to-write-editor',
  ...appMeta(
    'write',
    list().map((t) => t.id),
  ),
} satisfies Meta<AppArgs>;
export default meta;

export const Editable = editable();
export const ReadOnly = readOnly();
export const Blank = blank('write');
export const Shared = shared('write');
export const Templates = templates('write');
/** A text with a table that adds up (the invoice). The table is a <to-write-table>, edited cell by cell. */
export const Table = { args: { template: 'invoice' }, parameters: { covers: ['to-write-table'] } } satisfies AppStory;
/** The contract, which Kit/Text/Changes uses to show tracked changes. */
export const Contract = { args: { template: 'contract' } } satisfies AppStory;

/** A text with a picture kept by the host (src/doc/image.ts). The fence has the host's reference, not a web address. */
const PICTURED = '# The stoop sale\n\nEverything must go.\n\n```image {alt="A table of records on the stoop" w=640 h=480}\nstory:stoop\n```\n\nCome early.\n';

/** A picture for the stub host: an SVG served from a blob: address, so the story fetches nothing. */
const stoop = () =>
  new Blob(
    [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="#fde68a"/><rect x="120" y="260" width="400" height="120" fill="#92400e"/><circle cx="220" cy="230" r="40" fill="#1f2937"/><circle cx="320" cy="230" r="40" fill="#1f2937"/><circle cx="420" cy="230" r="40" fill="#1f2937"/></svg>',
    ],
    { type: 'image/svg+xml' },
  );

/**
 * A page whose host keeps pictures (docs/library.md, Images, where the host keeps them). A stub `host.images` keeps
 * each file in this tab, so Insert ▾ lists Picture… and a picture file can be pasted or dropped. The stub is removed
 * when the story closes, because the other stories have none, as on the site.
 */
export const Pictures = {
  argTypes: { template: { table: { disable: true } } },
  beforeEach: () => {
    const kept = new Map<string, Blob>([['story:stoop', stoop()]]);
    const urls = new Map<string, string>();
    Object.assign(host, {
      images: {
        maxBytes: 4 * 1024 * 1024,
        put: async (file: Blob) => {
          const ref = `story:${kept.size + 1}`;
          kept.set(ref, file);
          return { ref };
        },
        url: (ref: string) => {
          const blob = kept.get(ref);
          if (!blob) return '';
          if (!urls.has(ref)) urls.set(ref, URL.createObjectURL(blob));
          return urls.get(ref)!;
        },
        bytes: async (ref: string) => new Uint8Array(await (kept.get(ref) ?? new Blob()).arrayBuffer()),
      },
    });
    return () => {
      delete (host as { images?: unknown }).images;
      for (const u of urls.values()) URL.revokeObjectURL(u);
    };
  },
  render: (args) => editorBox('write', PICTURED, { readOnly: args.readOnly }),
} satisfies AppStory;
/** The same text without a host that keeps pictures, as on the site: the picture is a card with its description, and nothing is fetched. */
export const PicturesNotKept = {
  argTypes: { template: { table: { disable: true } } },
  render: (args) => editorBox('write', PICTURED, { readOnly: args.readOnly }),
} satisfies AppStory;
