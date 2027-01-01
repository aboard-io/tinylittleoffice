/**
 * The page's own commands (the registry's 'kit' scope, kit/core/commands.ts): undo and redo, find, keep, share,
 * download, print, the shortcuts, the size and the drawer's search. The shell handles their keys with `pageKey` on
 * the window, after every scope inside. The drawer and every bar's Undo and Redo are drawn from them.
 *
 * The shortcuts dialog (Mod+/) lists the open app's commands that have keys, then the words'
 * (kit/text/text-commands.ts), then the page's, with keys written for this device (⌘ on a Mac, Ctrl elsewhere).
 */
import { html, nothing, type TemplateResult } from 'lit';
import type { AppDef } from './app.ts';
import { command, inScope, keyboard, keysText, labelOf, register, runKey, type Command } from './commands.ts';
import { t } from './i18n.ts';
import { UI } from '../draw/icons.ts';
import { TEXT_COMMANDS } from '../text/text-commands.ts';
import { size, SIZE_MAX, SIZE_MIN, stepSize } from '../ui/zoom.ts';

/** What Undo and Redo act on. */
export interface HasEditor {
  editor: Element | null;
}
/** What the page's commands act on: the shell. */
export interface Page extends HasEditor {
  /** Brings the link up to date. A key with Alt or Mod may leave the page (Back, a new tab). */
  flush(): void;
  print(): void;
  shortcuts(): void;
  find(): void;
  keep(): void;
  /** Opens the Share dialog. */
  share(): void;
  download(): void;
  /** Opens the drawer with its search focused. */
  search(): void;
  /** `doc`: a document is open. `editing`: it is open in the editor, not as its pages. */
  doc: boolean;
  editing: boolean;
}

/** Sends undo or redo to the editor, from its bar or from a key typed inside it (or with nothing focused). */
const history = (which: 'docundo' | 'docredo') => (p: HasEditor, e?: Event) => {
  const editor = p.editor;
  if (!editor || (e instanceof KeyboardEvent && !fromEditor(e, editor))) return false;
  // The editor cancels the event when it handled it. Otherwise the key is left to the browser.
  return !editor.dispatchEvent(new CustomEvent(which, { cancelable: true, bubbles: true }));
};

export const UNDO = command<HasEditor>({
  id: 'kit.undo',
  scope: 'kit',
  label: 'bar-undo',
  icon: UI.undo,
  keys: 'Mod+Z',
  where: ['bar'],
  pinned: true,
  when: (p) => !!p.editor,
  does: history('docundo'),
});
export const REDO = command<HasEditor>({
  id: 'kit.redo',
  scope: 'kit',
  label: 'bar-redo',
  icon: UI.redo,
  keys: 'Mod+Shift+Z / Mod+Y',
  where: ['bar'],
  pinned: true,
  when: (p) => !!p.editor,
  does: history('docredo'),
});
export const SHARE = command<Page>({
  id: 'kit.share',
  scope: 'kit',
  label: 'common-share',
  words: 'search-share',
  icon: UI.share,
  keys: 'Mod+Shift+S',
  where: ['drawer'],
  document: true,
  takesFocus: true,
  when: (p) => p.editing,
  does: (p) => p.share(),
});
export const DOWNLOAD = command<Page>({
  id: 'kit.download',
  scope: 'kit',
  label: 'shell-download',
  words: 'search-download',
  icon: UI.download,
  keys: 'Mod+Shift+D',
  where: ['drawer'],
  document: true,
  takesFocus: true,
  when: (p) => p.editing,
  does: (p) => p.download(),
});
/** The size of everything (kit/ui/zoom.ts). It has no keys, since Ctrl+=, Ctrl+- and Ctrl+0 are the browser's zoom. */
export const LARGER = command<unknown>({
  id: 'kit.larger',
  scope: 'kit',
  label: 'keys-everything-larger',
  words: 'search-larger',
  icon: UI.plus,
  where: ['drawer'],
  disabled: () => size() >= SIZE_MAX,
  does: () => stepSize(1),
});
export const SMALLER = command<unknown>({
  id: 'kit.smaller',
  scope: 'kit',
  label: 'keys-everything-smaller',
  words: 'search-smaller',
  icon: UI.minus,
  where: ['drawer'],
  disabled: () => size() <= SIZE_MIN,
  does: () => stepSize(-1),
});
export const NORMAL_SIZE = command<unknown>({ id: 'kit.normal-size', scope: 'kit', label: 'keys-normal-size', icon: UI.view, where: ['drawer'], does: () => stepSize(0) });
/** Mod+K: the drawer's search, for an app, a document, a template or a command (kit/ui/drawer.ts). */
export const SEARCH = command<Pick<Page, 'search'>>({
  id: 'kit.search',
  scope: 'kit',
  label: 'common-find-app-doc-template-or',
  icon: UI.search,
  keys: 'Mod+K',
  where: ['keys-only'],
  takesFocus: true,
  does: (p) => p.search(),
});

/** In the order the dialog lists them. */
export const KIT_COMMANDS = register([
  UNDO,
  REDO,
  command<Page>({
    id: 'kit.find',
    scope: 'kit',
    label: 'common-in-this-document',
    words: 'search-find',
    icon: UI.search,
    keys: 'Mod+F',
    where: ['drawer'],
    takesFocus: true,
    when: (p) => p.editing && !!p.editor,
    does: (p) => p.find(),
  }),
  command<Page>({ id: 'kit.keep', scope: 'kit', label: 'keys-keep-this-document-on-device', icon: UI.device, keys: 'Mod+S', where: ['keys-only'], when: (p) => p.editing, does: (p) => p.keep() }),
  SHARE,
  DOWNLOAD,
  command<Page>({ id: 'kit.print', scope: 'kit', label: 'common-print-or-save-as-pdf', icon: UI.print, keys: 'Mod+P', where: ['keys-only'], when: (p) => p.doc, does: (p) => p.print() }),
  command<Page>({
    id: 'kit.shortcuts',
    scope: 'kit',
    label: 'keys-show-these-shortcuts',
    words: 'search-shortcuts',
    icon: UI.keys,
    keys: 'Mod+/',
    where: ['keys-only'],
    takesFocus: true,
    does: (p) => p.shortcuts(),
  }),
  LARGER,
  SMALLER,
  NORMAL_SIZE,
  SEARCH as Command<Page>,
]) as Command<Page>[];

/** The dialog's groups: the open app's, the words', then the page's. */
export function shortcutGroups(def?: AppDef): { heading: string; keys: Command[] }[] {
  const keyed = (cmds: Command[]) => cmds.filter((c) => c.keys);
  const own = def ? keyed(inScope(def.id)) : [];
  return [...(def && own.length ? [{ heading: def.name, keys: own }] : []), { heading: t('common-words'), keys: keyed(TEXT_COMMANDS) }, { heading: t('keys-this-page'), keys: keyed(KIT_COMMANDS) }];
}

/** The dialog's body, a table for each group. */
export function renderShortcuts(def?: AppDef): TemplateResult {
  return html`${shortcutGroups(def).map(
    (g) => html`<table class="to-table to-keys">
      <caption>${g.heading}</caption>
      <tbody>${g.keys.map((c) => html`<tr><th scope="row"><kbd>${keysText(c.keys!)}</kbd></th><td>${labelOf(c)}</td></tr>`)}</tbody>
    </table>`,
  )}${nothing}`;
}

/**
 * Handles the page's keys, last, from the window. A key with Alt or Mod first brings the link up to date. Undo and
 * redo go to the editor only when typed in it or with nothing focused; in a dialog, a popover, the header or one of
 * the kit's fields Mod+Z belongs to that field. During an IME composition nothing is handled.
 */
export function pageKey(e: KeyboardEvent, page: Page): void {
  // A phone's on-screen keyboard has no Ctrl, ⌘ or Alt, so this means a hardware keyboard: menus then show their
  // keys.
  if (e.metaKey || e.ctrlKey || e.altKey) keyboard.seen = true;
  if ((e.metaKey || e.ctrlKey || e.altKey) && !['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) page.flush();
  runKey(e, KIT_COMMANDS, page);
}

/** Whether a key was typed in the editor, or with nothing focused, and not in one of the kit's boxes or fields. */
function fromEditor(e: KeyboardEvent, editor: Element): boolean {
  const at = e.target as Element | null;
  if (!at || at === document.body || at === document.documentElement) return true;
  if (!(at instanceof Element) || !editor.contains(at)) return false;
  // An app's fields (a sheet's cells) leave undo to the app. The kit's (class to-…) keep their own.
  return !at.closest('dialog, [popover], to-dialog, to-drawer, to-link-pop, .to-header') && !at.matches('input[class*="to-"], textarea[class*="to-"]');
}
