/**
 * Editors on a page that is not the site (docs/library.md): `setup` prepares the page once, `editorTag` loads an
 * app's element, and `mount` draws an editor holding a document. Both entry points, `tinylittleoffice/editors` and
 * `tinylittleoffice/kit`, export these.
 */
import type { DocChange, Editor } from './app.ts';
import { appOf } from './apps.ts';
import type { DocElement, DocOps, OwnTools } from './element.ts';
import type { Op } from '../../doc/index.ts';
import { pageKey, type Page } from './keys.ts';
import { register, runKey, type Command } from './commands.ts';
import { initLanguage } from './i18n.ts';
import { installPlainCopy } from '../text/clipboard.ts';
import { pinchSizes } from '../ui/pinch.ts';
import { initTheme } from '../ui/theme.ts';
import { toastAnywhere } from '../ui/toast.ts';
import { applySize } from '../ui/zoom.ts';

let ready: Promise<void> | null = null;
/**
 * Prepares the page before an editor is drawn: the theme, the size, pinch zoom outside the spatial canvases, plain
 * copy from drawn text, a toast for a page without one (kit/ui/toast.ts toastAnywhere), and the language. Every mount
 * awaits it, and only the first call does anything.
 */
export function setup(): Promise<void> {
  return (ready ??= (async () => {
    toastAnywhere();
    initTheme();
    applySize();
    pinchSizes();
    installPlainCopy();
    await initLanguage();
  })());
}

/** Loads an app's editor and commands. Returns the element's tag, "to-write-editor". */
export async function editorTag(app: string): Promise<string> {
  const def = appOf(app);
  if (!def) throw new Error(`no app "${app}"`);
  const [{ tag }, cmds] = await Promise.all([def.editor(), def.commands?.()]);
  if (cmds) register(cmds.default);
  return tag;
}

/**
 * What a page may give `mount`:
 *
 * - `commands` and `context`: the page's own commands. Their keys are answered inside the editor, and those with
 *   `where: ['bar']` are drawn in its bar before Undo and Redo.
 * - `onOps`: hears each change's operations before `onChange` (kit/core/element.ts DocOps), for a shared document.
 * - `readOnly`: shows the document without editing. Activating an item fires "docpick".
 * - `fill`: the document is part of the page, so it fills its box from the start edge instead of
 *   being centered as a page (the element's `data-fill`).
 */
export interface Own<C> {
  commands?: readonly Command<C>[];
  context?: C;
  onOps?: (ops: Op[], base: number) => void;
  readOnly?: boolean;
  fill?: boolean;
}

/** A mounted editor: the element, and `applyRemote` for another's ops (kit/core/element.ts). */
export interface Mounted {
  editor: Editor;
  applyRemote(ops: Op[]): void;
}

/**
 * Draws an editor of `app` holding `text` in `into`. `onChange` gets the new text on every edit. Undo and redo keys
 * are answered inside the editor, then the page's own commands. Other page keys (find, share, print) go on to the
 * browser.
 */
export async function mount<C>(app: string, text: string, into: Element, onChange: (text: string) => void, own?: Own<C>): Promise<Mounted> {
  await setup();
  const tag = await editorTag(app);
  const editor = document.createElement(tag) as Editor;
  editor.classList.add('to-editor');
  editor.value = text;
  if (own?.readOnly) editor.readOnly = true;
  if (own?.fill) editor.setAttribute('data-fill', '');
  // The element takes a page's commands of any context type (OwnTools<never>), hence the cast.
  if (own?.commands?.length) (editor as unknown as DocElement<unknown>).own = { commands: own.commands, context: own.context } as unknown as OwnTools<never>;
  const onOps = own?.onOps;
  if (onOps) editor.addEventListener('docops', (e) => onOps((e as DocOps).detail.ops, (e as DocOps).detail.base));
  editor.addEventListener('docchange', (e) => onChange((e as DocChange).detail));
  into.append(editor);
  // False means the key was not handled here, so it goes on (kit/core/commands.ts runKey).
  const none = () => false;
  const page: Page = { flush: () => {}, print: none, shortcuts: none, find: none, keep: none, share: none, download: none, search: none, doc: true, editing: true, editor };
  // The editor's own listeners were added when it was connected, so they run first.
  editor.addEventListener('keydown', (e) => {
    pageKey(e, page);
    if (own?.commands) runKey(e, own.commands, own.context as C);
  });
  await (editor as Editor & { updateComplete?: Promise<unknown> }).updateComplete;
  // Every app's editor is a DocElement.
  const el = editor as unknown as DocElement<unknown>;
  return { editor, applyRemote: (ops) => el.applyRemote(ops) };
}
