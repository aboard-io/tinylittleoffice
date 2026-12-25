/**
 * The stories that each app has (stories/apps/<id>.stories.ts): its editor over one of its templates, editable and
 * read-only; blank; two people sharing one document; and small previews of its templates, as on the home page. The
 * templates are the app's own (src/apps/<id>/templates.ts), in the current language, and the template control lists
 * their ids.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { appOf, type Template } from '../../src/editors.ts';
import { CROPPED, pageSvg } from '../../src/kit/draw/draw.ts';
import { editorBox, sharedBoxes, templatesOf } from '../support.ts';

export interface AppArgs {
  /** The id of the template to open. */
  template: string;
  readOnly: boolean;
}
type Loaded = { loaded: { templates: Template[] } };
export type AppStory = StoryObj<AppArgs>;

/** The story's document: the named template, or the first, or the app's blank. */
const docOf = (app: string, id: string, list: Template[]) => (list.find((t) => t.id === id) ?? list[0])?.doc ?? appOf(app)!.blank();

/**
 * The parts of an app's meta besides its title and component: the template control over `ids`, a loader for the
 * templates in the current language, and the editor over the chosen one. `start` is the first shown, for an app whose
 * list begins with its blanks. The ids are read when the file loads, and are the same in every language.
 */
export const appMeta = (app: string, ids: string[], start = ids[0] ?? ''): Partial<Meta<AppArgs>> => ({
  args: { template: start, readOnly: false },
  argTypes: {
    template: { control: 'select', options: ids, description: 'One of the app’s templates (src/apps/…/templates.ts)' },
    readOnly: { control: 'boolean', description: '`readOnly`: no bar, no typing; an item activated fires "docpick"' },
  },
  loaders: [async () => ({ templates: await templatesOf(app) })],
  render: (args, ctx) => editorBox(app, docOf(app, args.template, (ctx as unknown as Loaded).loaded.templates), { readOnly: args.readOnly }),
});

/** The editor over a template, editable. */
export const editable = (): AppStory => ({});
/** Read-only (docs/library.md, Read-only). */
export const readOnly = (): AppStory => ({ args: { readOnly: true } });
/** A new document: the app's blank. */
export const blank = (app: string): AppStory => ({
  argTypes: { template: { table: { disable: true } } },
  render: (args) => editorBox(app, appOf(app)!.blank(), { readOnly: args.readOnly }),
});
/** Two people editing one document. Each one's operations are applied to the other's editor (docops and applyRemote). */
export const shared = (app: string): AppStory => ({
  argTypes: { readOnly: { table: { disable: true } } },
  render: (args, ctx) => sharedBoxes(app, docOf(app, args.template, (ctx as unknown as Loaded).loaded.templates)),
});
/** Small previews of the templates, drawn by the app's `view` in the 4:3 preview box (kit/draw/draw.ts CROPPED). */
export const templates = (app: string): AppStory => ({
  argTypes: { template: { table: { disable: true } }, readOnly: { table: { disable: true } } },
  render: (_args, ctx) => {
    const def = appOf(app)!;
    return html`<div class="sb-row sb-templates">
      ${(ctx as unknown as Loaded).loaded.templates.map((t) => {
        const page = pageSvg(def.view(t.doc, { small: true, thumb: true })[0], CROPPED);
        return html`<figure class="sb-template" data-template=${t.id}>
          ${unsafeSVG(page)}
          <figcaption><strong>${t.name}</strong><br />${t.blurb}</figcaption>
        </figure>`;
      })}
    </div>`;
  },
});
