/**
 * Light, dark or the device's choice, written as data-theme on <html> for src/styles/tokens.css. The script in
 * index.html sets it before the first paint; this module changes it afterwards.
 *
 * The choice is stored even when Save in browser is off, like the language and the size (kit/core/store.ts). It is
 * read once per page, so a change in another tab does not alter this one.
 */
import { prefAt, store } from '../core/store.ts';
import { t } from '../core/i18n.ts';

export type Theme = 'auto' | 'light' | 'dark';
export const THEMES: Theme[] = ['auto', 'light', 'dark'];
const KEY = 'to-theme';
const dark = () => matchMedia('(prefers-color-scheme: dark)');

let chosen: Theme | null = null;
/** Where the choice is stored: the site's key, or the one keepThemeAt was given. */
let kept: { get(): string | null; set(v: string): void; remove(): void } = { get: () => store.get(KEY), set: (v) => store.set(KEY, v), remove: () => store.remove(KEY) };

/** Stores the theme under the page's own `key` instead of "to-theme". Null keeps it for this visit only. Call it before `setup`. */
export function keepThemeAt(key: string | null) {
  kept = prefAt(key);
  chosen = null;
}

export function theme(): Theme {
  if (chosen === null) {
    const v = kept.get();
    chosen = v === 'light' || v === 'dark' ? v : 'auto';
  }
  return chosen;
}

export const themeName = (th: Theme): string => (th === 'auto' ? t('drawer-match-device') : th === 'light' ? t('drawer-light') : t('drawer-dark'));

/** Puts the current theme on the page. */
export function applyTheme() {
  const th = theme();
  document.documentElement.dataset.theme = th === 'auto' ? (dark().matches ? 'dark' : 'light') : th;
}

export function setTheme(th: Theme) {
  chosen = th;
  if (th === 'auto') kept.remove();
  else kept.set(th);
  applyTheme();
}

/** Whether the page is drawn dark now. */
export const drawnDark = (): boolean => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

/** Calls `fn` each time the page's theme changes, by a choice or by the device. Returns a function that stops it. */
export function onTheme(fn: () => void): () => void {
  const watch = new MutationObserver(fn);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => watch.disconnect();
}

/** Applies the stored choice, and follows the device's changes while the choice is "auto". */
export function initTheme() {
  applyTheme();
  dark().addEventListener('change', applyTheme);
}
