/**
 * Helpers for the stories: an app's editor mounted as a page mounts one (kit/core/mount.ts `mount`), with its events
 * in Storybook's Actions panel; two editors sharing a document; and an app's templates (src/apps/<id>/templates.ts),
 * which are the sample documents of the stories.
 */
import { action } from 'storybook/actions';
import { appOf, mount, type DocPick, type Mounted, type Template } from '../src/editors.ts';
import type { Op } from '../src/doc/index.ts';

/** A story's box, sized by its class in .storybook/preview.css. */
export function box(cls = 'sb-box'): HTMLDivElement {
  const el = document.createElement('div');
  el.className = cls;
  return el;
}

/** Logs a failed mount in the console, where scripts/check-stories.ts finds it. */
const failed = (what: string) => (e: unknown) => console.error(`${what} failed`, e);

/**
 * `app`'s editor over `text`, in a box that is returned at once, because a story renders synchronously and the
 * editor's module loads later. The Actions panel shows its "docchange", "docops" and "docpick". `ready` gets the
 * mounted editor.
 */
export function editorBox(app: string, text: string, opts: { readOnly?: boolean; ready?: (m: Mounted) => void } = {}): HTMLDivElement {
  const el = box();
  el.dataset.app = app;
  el.addEventListener('docpick', (e) => action('docpick')((e as DocPick).detail));
  mount(app, text, el, action('docchange'), { readOnly: opts.readOnly, onOps: action('docops') })
    .then((m) => {
      el.dataset.ready = '';
      opts.ready?.(m);
    })
    .catch(failed(`mounting ${app}`));
  return el;
}

/**
 * Two editors of `app` over one document, side by side, as two people would share it: each one's operations (`onOps`)
 * go to the other's `applyRemote` (docs/library.md, Shared editing from a page). They arrive at once, so nothing has
 * to be rebased, as it would with a server between two browsers. Each editor's undo takes back only its own changes.
 */
export function sharedBoxes(app: string, text: string): HTMLDivElement {
  const row = box('sb-row');
  const mounted: (Mounted | null)[] = [null, null];
  for (const i of [0, 1]) {
    const who = i ? 'B' : 'A';
    const el = box();
    el.dataset.app = app;
    el.dataset.person = who;
    const col = box('');
    col.append(Object.assign(document.createElement('p'), { className: 'sb-caption', textContent: `Person ${who}` }), el);
    row.append(col);
    mount(app, text, el, action(`docchange ${who}`), {
      onOps: (ops: Op[], base) => {
        action(`docops ${who}`)({ ops, base });
        mounted[1 - i]?.applyRemote(ops);
      },
    })
      .then((m) => {
        mounted[i] = m;
        el.dataset.ready = '';
      })
      .catch(failed(`mounting ${app}`));
  }
  return row;
}

/** An app's templates in the current language. */
export async function templatesOf(app: string): Promise<Template[]> {
  const def = appOf(app);
  if (!def) throw new Error(`no app "${app}"`);
  return def.templates();
}
