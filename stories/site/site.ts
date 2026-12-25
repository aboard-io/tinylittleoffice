/**
 * Shared by the Site stories (stories/site/): the site's own page parts, drawn with the site's page.css
 * (`parameters.page`), for an app chosen by a control, with one of its templates. A host does not use these parts. It
 * has its own page and gives an editor its text with `mount` (Kit/Core/Mount).
 */
import type { Meta } from '@storybook/web-components-vite';
import { apps, appOf, type AppDef, type Template } from '../../src/editors.ts';
import { templatesOf } from '../support.ts';

export interface SiteArgs {
  /** The app's id. */
  app: string;
}
export type Loaded = { loaded: { templates: Template[] } };

/** The app control over the suite's apps, and a loader for the app's templates in the current language. */
export const siteMeta = (start = 'write'): Partial<Meta<SiteArgs>> => ({
  args: { app: start },
  argTypes: { app: { control: 'select', options: apps().map((a) => a.id), description: 'The app, by its id' } },
  parameters: { page: true },
  loaders: [async ({ args }) => ({ templates: await templatesOf((args as SiteArgs).app) })],
});

/** The app's definition. */
export const defOf = (app: string): AppDef => appOf(app)!;
/** The story's document: the app's first template, or its blank. */
export const sampleOf = (app: string, ctx: unknown): string => (ctx as Loaded).loaded.templates[0]?.doc ?? defOf(app).blank();
/** The name of the story's document. */
export const sampleName = (ctx: unknown): string => (ctx as Loaded).loaded.templates[0]?.name ?? '';
/** Runs `then` on an element after it is in the page and has updated once, for example to call a dialog's show(). */
export function shown<E extends HTMLElement & { updateComplete?: Promise<unknown> }>(el: E, then: (el: E) => unknown): E {
  queueMicrotask(async () => {
    await el.updateComplete;
    await then(el);
  });
  return el;
}
