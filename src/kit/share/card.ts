/**
 * A preview card: the picture and words a network shows for a shared link. It is made only when the person shares to
 * Bluesky, Mastodon, X, LinkedIn or the share sheet with 'Show a preview of the first page' on. Copy link, Email and
 * documents with a password never make one.
 *
 * The app draws the first page (or a sheet's chart, by ViewOpts.card) as a 1200 by 630 PNG. It is posted with the
 * title and the first words to the site's /card (backends/cards/cards.ts), which keeps them readable for a month. The
 * document is not sent. The shared link then has the path /c/<id>, a page with the card's tags
 * (backends/cards/site.ts). Cards are kept in memory by link, so sharing one document to two networks uploads one
 * card.
 */
import type { AppDef, Doc } from '../core/app.ts';
import { textWords } from '../../doc/index.ts';
import { textLayer } from '../text/text-layer.ts';
import { cardSvg, CARD_H, CARD_W, GROUND } from '../draw/card.ts';
import { raster } from '../draw/raster.ts';
import { t } from '../core/i18n.ts';
import { store } from '../core/store.ts';

/**
 * Whether this build makes cards. They need the site's Worker, so a static copy is built with VITE_CARDS=0
 * (docs/mirror.md): it shows no switch and shares plain links.
 */
export const CARDS = import.meta.env?.VITE_CARDS !== '0';

/** The switch's setting: '0' is off, and it is on by default. */
const PREVIEW_KEY = 'tinyoffice.preview';
export const previewOn = () => store.get(PREVIEW_KEY) !== '0';
export const setPreview = (on: boolean) => store.set(PREVIEW_KEY, on ? '1' : '0');

/** The server's limits. test/cards.test.ts keeps them equal to those in backends/cards/cards.ts. */
export const CARD_PNG_MAX = 400 * 1024;
export const CARD_TITLE_MAX = 120;
/** How many characters of the document are sent. The server takes up to 300. */
export const CARD_TEXT = 200;

const clipped = (s: string, most: number) => {
  const chars = [...s];
  return chars.length <= most
    ? s
    : chars
        .slice(0, most - 1)
        .join('')
        .replace(/\s+\S*$/, '') + '…';
};

/** The card's words: the title and the first words after it, or the app's description when there are none. */
export function cardWords(def: AppDef, doc: Doc, title: string): { title: string; text: string } {
  let words = textWords(textLayer(def, doc));
  if (title && words.startsWith(title)) words = words.slice(title.length).trim();
  return { title: clipped(title.trim(), CARD_TITLE_MAX), text: words ? clipped(words, CARD_TEXT) : def.blurb };
}

/** The card as a PNG, or null when the browser could not draw it. */
function drawCard(def: AppDef, doc: Doc): Promise<Uint8Array | null> {
  const page = def.view(doc, { still: true, card: true })[0];
  return page ? raster(cardSvg(page), CARD_W, CARD_H, 1, GROUND) : Promise.resolve(null);
}

const base64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** The link with the card's id in its path: `<site>c/<id>` before the "#". `site` ends in "/". */
export function withCardId(link: string, id: string, site: string): string {
  return `${site}c/${id}${new URL(link).hash}`;
}

const made = new Map<string, Promise<string>>();

/** The card's id for this link, made and posted to `at` the first time. A failure's message says why, and the next call tries again. */
export function cardFor(at: string, link: string, def: AppDef, doc: Doc, title: string): Promise<string> {
  let id = made.get(link);
  if (!id) {
    id = upload(at, def, doc, title);
    made.set(link, id);
    id.catch(() => made.delete(link));
  }
  return id;
}

async function upload(at: string, def: AppDef, doc: Doc, title: string): Promise<string> {
  const png = await drawCard(def, doc);
  if (!png) throw new Error(t('share-page-could-not-be-drawn'));
  if (png.length > CARD_PNG_MAX) throw new Error(t('share-picture-is-over-400-kb'));
  let res: Response;
  try {
    res = await fetch(at, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ png: base64(png), ...cardWords(def, doc, title), app: def.id }) });
  } catch {
    throw new Error(t('share-server-could-not-be-reached'));
  }
  if (res.status === 429) throw new Error(t('share-hundred-previews-day-from-one'));
  if (!res.ok) throw new Error(res.status === 400 ? t('share-server-refused-picture') : t('share-server-could-not-be-reached'));
  return ((await res.json()) as { id: string }).id;
}
