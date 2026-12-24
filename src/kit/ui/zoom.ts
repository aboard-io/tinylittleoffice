/**
 * The size of everything, from 70% to 200%. It is set by a stepper and commands in the drawer (steps of 10%), and by
 * a pinch (kit/ui/pinch.ts), which is stored to the nearest 5%. There is no key for it, because Ctrl+=, Ctrl+- and
 * Ctrl+0 are the browser's zoom. It is stored even when Save in browser is off, like the language
 * (kit/core/store.ts), and read once per page, so another tab does not change this one.
 *
 * The size is two numbers on the root, which the stylesheets use (kit.css):
 * - `--to-doc` scales the document. It sets the root's font size, so lengths in rem follow it.
 * - `--to-nav` scales the bar, header, menus and dialogs, up to 120% (NAV_MAX). It sets each one's font size, so
 *   lengths in em inside follow it.
 *
 * CSS `zoom` is not used: under it, everything placed from page coordinates would have to divide by the zoom.
 *
 * 100% is drawn at BASE times the browser's default font size, so a browser set to larger type draws everything
 * larger. An iPhone's browser reports 16px whatever the device's text size is, so there the starting size comes from
 * the body text style (`deviceStart`). Print and exports do not use rem and are not affected.
 */
import { prefAt, store } from '../core/store.ts';

const KEY = 'tinyoffice.size';
/** Where the size is stored: the site's key, or the one keepSizeAt was given. */
let where: { get(): string | null; set(v: string): void; remove(): void } = { get: () => store.get(KEY), set: (v) => store.set(KEY, v), remove: () => store.remove(KEY) };
/** How many times the browser's default font size a rem is at 100%. */
export const BASE = 1.3;
export const SIZE_MIN = 0.7;
export const SIZE_MAX = 2;
/** The largest scale of the nav. A larger size enlarges only the document. */
export const NAV_MAX = 1.2;

/** The scale a size is drawn at, rounded. */
const drawn = (n: number) => Math.round(n * BASE * 10000) / 10000;

/** A size kept within 70% to 200%, and rounded. */
export const clampSize = (n: number) => Math.round(Math.min(SIZE_MAX, Math.max(SIZE_MIN, n)) * 1000) / 1000;

/** The size during a pinch, not yet stored. */
let live: number | null = null;
/** The stored size, once read. */
let kept: number | null = null;

/** The starting size on an iPhone, from its body text style in px (17 at the normal text size), to the nearest 5%. */
export const deviceStart = (px: number): number => (px > 0 ? clampSize(Math.round((px / 17) * 20) / 20) : 1);

/** The starting size on this device, once read. */
let start: number | null = null;
/**
 * The device's text size, used when no size is stored. On an iPhone or iPad a probe reads the body text style.
 * Elsewhere it is 1, because the root's font size already follows the browser.
 */
function fromDevice(): number {
  return (start ??= readDevice());
}
function readDevice(): number {
  if (typeof document === 'undefined') return 1;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // WebKit on other systems lacks this style, and the probe would read the root's size.
  if (!ios || !CSS.supports('font', '-apple-system-body')) return 1;
  const probe = document.createElement('span');
  probe.style.font = '-apple-system-body';
  document.documentElement.append(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return deviceStart(px);
}

/** Stores the size under the page's own `key` instead of "tinyoffice.size". Null keeps it for this visit only. Call it before `setup`. */
export function keepSizeAt(key: string | null) {
  where = prefAt(key);
  kept = null;
}

/** The current size. 1 is the normal size. */
export function size(): number {
  if (live !== null) return live;
  if (kept === null) {
    const n = Number(where.get());
    kept = Number.isFinite(n) && n > 0 ? clampSize(n) : fromDevice();
  }
  return kept;
}

/** The size the nav is drawn at. */
export const navSize = (): number => Math.min(size(), NAV_MAX);

/** Writes `--to-doc` and `--to-nav` to the root and fires `to-size` on the window. */
export function applySize() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--to-doc', String(drawn(size())));
  root.setProperty('--to-nav', String(drawn(navSize())));
  document.documentElement.toggleAttribute('data-large', size() > 1);
  window.dispatchEvent(new Event('to-size'));
}

/** Applies a size during a pinch without storing it. */
export function pinchSize(n: number): number {
  live = clampSize(n);
  applySize();
  return live;
}

/** Stores a size, rounded to the nearest 5%, and applies it. */
export function keepSize(n: number): number {
  live = null;
  const k = clampSize(Math.round(n * 20) / 20);
  kept = k;
  // The device's starting size is not stored. 100% is, on an iPhone set to larger text.
  if (k === fromDevice()) where.remove();
  else where.set(String(k));
  applySize();
  return k;
}

/** The next multiple of 10% above `n` (+1) or below it (-1), or the normal size (0). */
export function stepFrom(n: number, by: -1 | 0 | 1): number {
  if (by === 0) return 1;
  const tens = n * 10;
  const at = by > 0 ? Math.floor(tens + 1e-6) + 1 : Math.ceil(tens - 1e-6) - 1;
  return clampSize(at / 10);
}

/** Steps the size and stores it. */
export const stepSize = (by: -1 | 0 | 1): number => keepSize(stepFrom(size(), by));

/**
 * Screen pixels per document pixel (a sixteenth of a rem) at the current size. Divide a measured length by this to
 * store it, such as a sheet's column width.
 */
export const remScale = (): number => (typeof document === 'undefined' ? 1 : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
