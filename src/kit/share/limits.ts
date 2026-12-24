/**
 * How long a link may be in the places links are pasted. Most places count every character or byte of a link. A post
 * on Mastodon, Bluesky or X counts any link as a few characters, so for those the link's own length is compared with
 * the service's longest link, if it publishes one. The Share dialog shows the table, and one line for the tightest
 * place (fitLine).
 *
 * Each limit is defined here or read from the file that enforces it.
 */
import { t } from '../core/i18n.ts';
import { URL_LIMIT } from '../core/codec.ts';
import { QR_MAX_BYTES } from '../draw/qr.ts';
import { SHORT_LINK_MAX } from './short.ts';

/** The longest URL in Chromium browsers: kMaxURLChars in Chromium's url/url_constants.h. */
export const CHROME_URL_MAX = 2 * 1024 * 1024;
/** Firefox's longest http(s) URL: network.standard-url.max-length in modules/libpref/init/StaticPrefList.yaml. */
export const FIREFOX_URL_MAX = 1024 * 1024;

export interface Target {
  id: string;
  /** The longest link the place takes, or Infinity when none is published. */
  max: number;
  /** What a link uses of `max`, or of `post` for a post. */
  cost(url: string): number;
  /** The place's name, as it ends "too long for …". */
  where: () => string;
  /** The size of a post, where the service counts any link as a few characters. `max` is then the service's longest link. fitLine skips these. */
  post?: number;
  /** A browser's own URL limit. Shown last. */
  browser?: boolean;
  /** What `max` and the cost count. */
  unit: 'characters' | 'bytes';
}

const full = (url: string) => url.length;
/** A browser counts the parsed URL, with non-ASCII characters written as %XX. */
const parsed = (url: string) => {
  try {
    return new URL(url).href.length;
  } catch {
    return url.length;
  }
};
const bytes = (url: string) => new TextEncoder().encode(url).length;

/** Bluesky's app shows and counts a link as its host plus at most 16 characters of path. The post still holds the full address. */
export function blueskyCost(url: string): number {
  try {
    const u = new URL(url);
    const path = (u.pathname === '/' ? '' : u.pathname) + u.search + u.hash;
    return u.host.length + Math.min(path.length, 16);
  } catch {
    return url.length;
  }
}

/** Every place. `shown` orders them for the table. */
export const TARGETS: Target[] = [
  { id: 'chrome', max: CHROME_URL_MAX, cost: parsed, where: () => t('share-chrome-and-edge'), unit: 'characters', browser: true },
  { id: 'firefox', max: FIREFOX_URL_MAX, cost: parsed, where: () => 'Firefox', unit: 'characters', browser: true },
  // WebKit publishes no longest URL, and its URL class (Source/WTF/wtf/URL.h) sets none.
  { id: 'safari', max: Infinity, cost: parsed, where: () => 'Safari', unit: 'characters', browser: true },
  // The longest link whose ciphertext fits in the shortener's 16 KiB.
  { id: 'short', max: SHORT_LINK_MAX, cost: bytes, where: () => t('share-a-short-link'), unit: 'bytes' },
  // Google Docs keeps the first 4,096 characters of a link put on words (Insert, Link).
  { id: 'gdocs', max: 4096, cost: full, where: () => t('share-link-in-google-docs'), unit: 'characters' },
  { id: 'telegram', max: 4096, cost: full, where: () => t('share-telegram-message'), unit: 'characters' },
  // A QR code of version 40 at the lowest correction holds 2,953 bytes (kit/draw/qr.ts).
  { id: 'qr', max: QR_MAX_BYTES, cost: bytes, where: () => t('share-a-qr-code'), unit: 'bytes' },
  // URL_LIMIT (kit/core/codec.ts), which the header's meter uses. No current browser stops at 2,048, but older ones
  // did (Internet Explorer at 2,083), and much software that passes links on still does.
  { id: 'link', max: URL_LIMIT, cost: full, where: () => t('share-some-browsers'), unit: 'characters' },
  { id: 'discord', max: 2000, cost: full, where: () => t('share-discord-message'), unit: 'characters' },
  // An NFC tag holds a link as an NDEF record: 7 bytes of framing, with "https://" packed into one byte.
  { id: 'ntag216', max: 888, cost: (u) => bytes(u) - 7 + 7, where: () => t('share-nfc-sticker'), unit: 'bytes' },
  { id: 'ntag215', max: 504, cost: (u) => bytes(u) - 7 + 7, where: () => t('share-small-nfc-sticker'), unit: 'bytes' },
  { id: 'sms', max: 160, cost: full, where: () => t('share-text-message'), unit: 'characters' },
  // Mastodon counts a link as 23 characters. X does too: it wraps links in t.co, which takes up to 4,096 characters
  // (its documentation). Mastodon and Bluesky publish no longest link.
  { id: 'mastodon', max: Infinity, post: 500, cost: () => 23, where: () => 'Mastodon', unit: 'characters' },
  { id: 'bluesky', max: Infinity, post: 300, cost: blueskyCost, where: () => 'Bluesky', unit: 'characters' },
  { id: 'x', max: 4096, post: 280, cost: () => 23, where: () => 'X', unit: 'characters' },
];

/** The browsers, in the table's order. */
const BROWSERS = ['firefox', 'chrome', 'safari'];

/** The table's order: places from the tightest up, then those with no published limit, then the browsers from the tightest up. */
export function shown(rooms: Room[]): Room[] {
  const rank = (r: Room) => (r.target.browser ? 2 : Number.isFinite(r.target.max) ? 0 : 1);
  const by = (r: Room) => (r.target.browser ? BROWSERS.indexOf(r.target.id) : r.target.max);
  return [...rooms].sort((a, b) => rank(a) - rank(b) || by(a) - by(b));
}

export interface Room {
  target: Target;
  used: number;
  /** Negative when the link does not fit. */
  left: number;
}

export function roomFor(url: string): Room[] {
  return TARGETS.map((target) => {
    const used = target.cost(url);
    // For a post, `max` applies to the link's own length, not to what it uses of the post.
    return { target, used, left: target.max - (target.post ? (target.unit === 'bytes' ? bytes(url) : url.length) : used) };
  });
}

/** A place's limit in words: "2,953 bytes", "4,096 characters", or that none is published. */
export function limitWords(r: Room): string {
  const max = r.target.max;
  if (!Number.isFinite(max)) return t('share-no-published-limit');
  return r.target.unit === 'bytes' ? t('share-n-bytes', { n: max }) : t('share-n-characters', { n: max });
}

/** Whether the link fits: "Yes, 848 left", "No, 300 over", or for a post "Yes, counts as 36 of 300". */
export function fitWords(r: Room): string {
  if (r.left < 0) return t('share-no-n-over', { n: -r.left });
  if (r.target.post) return t('share-yes-counts-as-n-of-max', { n: r.used, max: r.target.post });
  if (!Number.isFinite(r.left)) return t('share-yes');
  return t('share-yes-n-left', { n: r.left });
}

/**
 * "This link: 1,240 characters, too long for an NFC sticker". Names the first place, from the roomiest to the
 * tightest, that the link does not fit, or says that it fits in a text message. Posts are skipped.
 */
export function fitLine(url: string): string {
  const n = url.length;
  const over = roomFor(url)
    .filter((r) => !r.target.post)
    .sort((a, b) => b.target.max - a.target.max)
    .find((r) => r.left < 0);
  return over ? t('share-this-link-n-characters-too', { n, where: over.target.where() }) : t('share-this-link-n-characters-fits', { n });
}
