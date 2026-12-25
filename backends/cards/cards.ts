/**
 * Preview cards: the picture and words a network shows for a shared link. When a person shares with a preview, the
 * browser draws the document's first page as a PNG of 1200 by 630 (src/kit/share/card.ts) and posts it here with the
 * title and the first words. The document is not sent. A card is readable by anyone with its id, for a month.
 *
 *   POST /card            {png, title, text, app}  -> 201 {id, exp}   (from the site's own page, as JSON)
 *   GET  /card/<id>.png   the picture                                 (404 once gone)
 *   GET  /c/<id>          the page of the card's app, with the card's tags
 *
 * The PNG's chunks and checksums are checked before it is kept. Pictures and cards read from the database are also
 * kept in `Edge` (caches.default on Cloudflare) for the card's life. A page is not: it names the build's files.
 */
import { bodyText, braked, type Counter } from '../tinier/brake.ts';

/** What a page's tags show. */
export interface Card {
  app: string;
  title: string;
  text: string;
  /** When it expires, ms since the epoch. */
  exp: number;
}

export interface CardStore extends Counter {
  card(id: string): Promise<Card | null>;
  cardPng(id: string): Promise<{ png: Uint8Array; exp: number } | null>;
  /** Stores a card under a new id. False if the id is taken. */
  putCard(id: string, card: Card & { png: Uint8Array }): Promise<boolean>;
}

/** A cache in front of the database: caches.default on Cloudflare. */
export interface Edge {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, res: Response): Promise<void>;
}
export const noEdge: Edge = { match: async () => undefined, put: async () => {} };

/** 30 days, the longest life of a short link too. */
export const CARD_TTL = 30 * 86_400_000;
export const CARD_W = 1200;
export const CARD_H = 630;
export const CARD_PNG_MAX = 400 * 1024;
export const CARD_TITLE_MAX = 120;
export const CARD_TEXT_MAX = 300;
/** The length of a card's id: 60 random bits. Nobody types one, and anyone with the id can read the card. */
export const CARD_ID = 12;

/** Letters and digits without the look-alikes l, 1, o and 0. A short link's id has seven, since people type those. */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export const newId = (n = 7) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHABET[b % 32]).join('');

const said = (error: string, status: number) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** PNG's CRC-32. */
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A PNG's width and height, or null when the bytes are not a whole PNG: its first eight bytes, then chunks with correct CRCs, IHDR first and IEND last. */
function pngSize(png: Uint8Array): { w: number; h: number } | null {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 8 + 25 + 12 || sig.some((b, i) => png[i] !== b)) return null;
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let at = 8;
  let size: { w: number; h: number } | null = null;
  while (at + 12 <= png.length) {
    const len = v.getUint32(at);
    const type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);
    if (at + 12 + len > png.length || crc32(png.subarray(at + 4, at + 8 + len)) !== v.getUint32(at + 8 + len)) return null;
    if (!size) {
      if (type !== 'IHDR' || len !== 13) return null;
      size = { w: v.getUint32(at + 8), h: v.getUint32(at + 12) };
    }
    at += 12 + len;
    if (type === 'IEND') return at === png.length ? size : null;
  }
  return null;
}

/** Reads and checks a POST. Returns the card, or a sentence that says what is wrong. */
async function readCard(req: Request): Promise<(Card & { png: Uint8Array }) | string> {
  // Only the site's own page may post, as JSON. Otherwise another site's page could make requests that count against
  // its reader's address.
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return 'Bad request';
  const origin = req.headers.get('origin');
  const from = req.headers.get('sec-fetch-site');
  if ((origin && origin !== new URL(req.url).origin) || (from && from !== 'same-origin' && from !== 'none')) return 'Bad request';
  // The PNG's base64 and the words, with room for the JSON around them.
  const text = await bodyText(req, Math.ceil(CARD_PNG_MAX / 3) * 4 + 4 * (CARD_TITLE_MAX + CARD_TEXT_MAX) + 1024);
  if (text === null) return 'The picture is over 400 KB.';
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text);
  } catch {
    return 'Bad request';
  }
  if (!b || typeof b !== 'object') return 'Bad request';
  const { png, title, text: words, app } = b;
  if (typeof png !== 'string' || typeof title !== 'string' || typeof words !== 'string' || typeof app !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(app)) return 'Bad request';
  if ([...title].length > CARD_TITLE_MAX) return 'The title is over 120 characters.';
  if ([...words].length > CARD_TEXT_MAX) return 'The text is over 300 characters.';
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  } catch {
    return 'Bad request';
  }
  if (bytes.length > CARD_PNG_MAX) return 'The picture is over 400 KB.';
  const size = pngSize(bytes);
  if (!size || size.w !== CARD_W || size.h !== CARD_H) return 'A card is a PNG of 1200 by 630.';
  // Removes U+0000, which Postgres refuses in text.
  const clean = (s: string) => s.replaceAll('\0', '').trim();
  return { app, title: clean(title), text: clean(words), png: bytes, exp: 0 };
}

/** POST /card: 201 with the new id, 400 with a sentence when it breaks a limit, 429 past the day's hundred. */
export async function postCard(req: Request, store: CardStore, key: string, now: number): Promise<Response> {
  const card = await readCard(req);
  if (typeof card === 'string') return said(card, 400);
  const wait = await braked(store, key, req, now);
  if (wait !== null) {
    const res = said('A hundred previews a day from one address; try tomorrow.', 429);
    res.headers.set('retry-after', String(wait));
    return res;
  }
  const exp = now + CARD_TTL;
  for (let tries = 0; tries < 5; tries++) {
    const id = newId(CARD_ID);
    if (await store.putCard(id, { ...card, exp })) return new Response(JSON.stringify({ id, exp }), { status: 201, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }
  return said('Could not keep the card; try again.', 503);
}

const IMMUTABLE = 'public, max-age=31536000, immutable';

const forItsLife = (exp: number, now: number) => `public, max-age=${Math.max(0, Math.floor((exp - now) / 1000))}`;

/**
 * The cached answer for an address, or what `fill` returns, which is then cached. A hit is copied, because its
 * headers cannot be changed on Cloudflare.
 */
async function fromEdge(url: string, edge: Edge, fill: () => Promise<Response | null>): Promise<Response | null> {
  const key = new Request(url);
  const hit = await edge.match(key);
  if (hit) return new Response(hit.body, hit);
  const res = await fill();
  if (res) await edge.put(key, res.clone());
  return res;
}

/** GET /card/<id>.png. The cache keeps it for the card's life; the client may keep it for a year. */
export async function cardPng(req: Request, id: string, store: CardStore, edge: Edge, now: number): Promise<Response> {
  const headers = { 'content-type': 'image/png', 'x-content-type-options': 'nosniff' };
  const res = await fromEdge(req.url, edge, async () => {
    const row = await store.cardPng(id);
    return row && row.exp >= now ? new Response(row.png.slice(), { headers: { ...headers, 'cache-control': forItsLife(row.exp, now) } }) : null;
  });
  if (!res) return new Response('No such card, or it has expired.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  res.headers.set('cache-control', IMMUTABLE);
  return res;
}

/** The tags a card replaces. The build writes each once in every page (index.html, scripts/seo.ts). */
export const CARD_TAGS = [
  'og:title',
  'og:description',
  'og:image',
  'og:image:width',
  'og:image:height',
  'og:image:alt',
  'twitter:card',
  'twitter:title',
  'twitter:description',
  'twitter:image',
] as const;

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tag = (name: string) => new RegExp(`(<meta (?:property|name)="${name.replace(/[.:]/g, '\\$&')}" content=")[^"]*(")`, 'g');
/** How many times a page has a tag. */
export const tagCount = (page: string, name: string) => [...page.matchAll(tag(name))].length;

/** A page with its tags changed to the card's. */
export function tagged(page: string, card: Card, image: string): string {
  const values: Record<(typeof CARD_TAGS)[number], string> = {
    'og:title': card.title,
    'og:description': card.text,
    'og:image': image,
    'og:image:width': String(CARD_W),
    'og:image:height': String(CARD_H),
    'og:image:alt': card.title,
    'twitter:card': 'summary_large_image',
    'twitter:title': card.title,
    'twitter:description': card.text,
    'twitter:image': image,
  };
  for (const name of CARD_TAGS) page = page.replace(tag(name), (_, a: string, b: string) => `${a}${attr(values[name])}${b}`);
  return page;
}

/**
 * GET /c/<id>: the page of the card's app (`pageOf(app)`) with the card's tags. The document stays in the fragment,
 * and the shell moves the address to the app's page. It is asked for each time, since its scripts' names change with a
 * deploy; the card's words are kept in `edge`, under an address the site does not answer. An unknown or expired card redirects to `home`; a 302 keeps the
 * fragment, so the document still opens. no-transform stops Cloudflare adding its analytics script to the page.
 */
export async function cardPage(id: string, store: CardStore, edge: Edge, now: number, image: string, pageOf: (app: string) => Promise<Response>, home: string): Promise<Response> {
  const kept = await fromEdge(image.replace(/png$/, 'json'), edge, async () => {
    const card = await store.card(id);
    return card && card.exp >= now ? new Response(JSON.stringify(card), { headers: { 'cache-control': forItsLife(card.exp, now) } }) : null;
  });
  const card = kept && ((await kept.json()) as Card);
  const page = card && (await pageOf(card.app));
  if (!page || page.status !== 200 || !(page.headers.get('content-type') ?? '').startsWith('text/html')) return Response.redirect(home, 302);
  const headers = new Headers(page.headers);
  headers.set('cache-control', 'no-cache, no-transform');
  for (const h of ['content-length', 'etag', 'last-modified']) headers.delete(h);
  return new Response(tagged(await page.text(), card, image), { status: 200, headers });
}
