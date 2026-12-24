/**
 * A document locked with a password, placed inside another. The outer document holds its sealed link in a "locked"
 * fence:
 *
 *   ```locked
 *   #/b2/write/e…
 *   ```
 *
 * It is drawn as a card with a lock and the app's icon and name. A sealed link shows the app and nothing of the
 * document. In an editor a tap asks for the password (kit/ui/locked-doc.ts); the card then draws the document. The
 * opened text stays in memory for the visit and is not written into the outer document. No DOM.
 */
import { Lock } from 'lucide';
import { lookup, type AppDef, type Page, type ViewOpts } from '../core/app.ts';
import { LINE, MUTED, INK, SHADE, rect, text } from '../draw/draw.ts';
import { t } from '../core/i18n.ts';
import { iconGlyph } from '../draw/icons.ts';
import { parseHash, routeHash } from '../core/route.ts';
import type { Block } from '../../doc/index.ts';

export const LOCKED_LANG = 'locked';

/** Shown when a password does not open a link. AES-GCM cannot tell a wrong password from a damaged link, so it names both. */
export const notOpened = () => t('locked-that-password-does-not-open');

/** The fence for a sealed document. */
export const lockedFence = (app: string, payload: string): Block => ({ k: 'fence', lang: LOCKED_LANG, body: routeHash(app, payload) });

/** A locked fence's app and sealed payload, or null when the body is not a sealed link of a known app. */
export function lockedOf(body: string): { app: string; payload: string } | null {
  const { app, payload, sealed } = parseHash(body.trim());
  return app && sealed && lookup.appOf(app) && app !== LOCKED_LANG ? { app, payload } : null;
}

/** The address a placed document opens at: a locked one's own link, or its text packed into one with `encode`. */
export const placedLink = (lang: string, body: string, encode: (text: string) => string, site = ''): string => site + (lang === LOCKED_LANG ? body.trim() : routeHash(lang, encode(body)));

/* ---------- opened this visit ---------- */

/** Documents opened this visit, by sealed payload. Kept in memory only. */
const opened = new Map<string, string>();
export const openedText = (payload: string): string | undefined => opened.get(payload);
/** Whether a locked fence's document has been opened this visit. */
export const isOpened = (body: string): boolean => {
  const it = lockedOf(body);
  return !!it && opened.has(it.payload);
};
export const setOpened = (payload: string, text: string) => void opened.set(payload, text);
export const forgetOpened = () => opened.clear();

/* ---------- the card ---------- */

/** The card's size, by app: the size of a blank document's small page. */
const sizes = new Map<string, { w: number; h: number }>();
function sizeOf(def: AppDef): { w: number; h: number } {
  let s = sizes.get(def.id);
  if (!s) {
    const p = def.view(def.blank(), { small: true })[0];
    s = p ? { w: p.w, h: p.h } : { w: 480, h: 320 };
    sizes.set(def.id, s);
  }
  return s;
}

/** The locked card: a lock, the words, and the app's icon and name. */
export function lockedCard(def: AppDef): Page {
  const { w, h } = sizeOf(def);
  const u = Math.max(0.5, Math.min(w, h) / 320);
  const words = t('common-with-password');
  const cy = h / 2;
  const lock = 40 * u;
  const appSize = 18 * u;
  const name = def.name;
  const nameW = name.length * 14 * u * 0.52;
  const rowW = appSize + 8 * u + nameW;
  const svg =
    rect(0, 0, w, h, SHADE) +
    rect(1, 1, w - 2, h - 2, 'none', `stroke="${LINE}" stroke-width="2" rx="${8 * u}"`) +
    iconGlyph(Lock, w / 2 - lock / 2, cy - lock - 24 * u, lock, INK) +
    text(w / 2, cy + 8 * u, words, { px: 18 * u, bold: true, anchor: 'middle' }) +
    iconGlyph(def.icon, w / 2 - rowW / 2, cy + 26 * u, appSize, MUTED) +
    text(w / 2 - rowW / 2 + appSize + 8 * u, cy + 26 * u + appSize * 0.75, name, { px: 14 * u, fill: MUTED });
  return { w, h, svg, alt: t('locked-app-document-locked-with-password', { app: name }) };
}

/** The card for a fence whose link cannot be read. */
function unreadableCard(): Page {
  const w = 480;
  const h = 200;
  const words = t('locked-this-document-cannot-be-read');
  return {
    w,
    h,
    svg: rect(0, 0, w, h, SHADE) + rect(1, 1, w - 2, h - 2, 'none', `stroke="${LINE}" stroke-width="2" rx="8"`) + text(w / 2, h / 2 + 6, words, { px: 16, fill: MUTED, anchor: 'middle' }),
    alt: words,
  };
}

/** Draws a locked fence: the card, or with `open` the document itself if it was opened this visit. */
export function lockedPage(body: string, opts: ViewOpts = {}): Page {
  const it = lockedOf(body);
  if (!it) return unreadableCard();
  const def = lookup.appOf(it.app)!;
  const text = opts.open ? openedText(it.payload) : undefined;
  if (text !== undefined) return def.view(text, { ...opts, open: false })[0] ?? lockedCard(def);
  return lockedCard(def);
}

/** A stand-in app definition, so code that draws placed documents can draw a locked one. */
export const lockedDoc: AppDef = {
  id: LOCKED_LANG,
  get name() {
    return t('common-locked-document');
  },
  get noun() {
    return t('locked-document');
  },
  group: '',
  icon: Lock,
  get blurb() {
    return t('locked-document-locked-with-password');
  },
  blank: () => '',
  templates: async () => [],
  editor: () => Promise.reject(new Error('A locked document is opened in its own app')),
  title: () => '',
  retitle: (doc) => doc,
  view: (body, opts) => [lockedPage(body, opts)],
  // Says only that it is locked.
  text: () => [{ k: 'p', runs: [{ t: t('common-locked-document') }] }],
};
