/**
 * A shorter link, from tinier.tinylittleoffice.com, that expires. The long link is encrypted here with a key kept
 * in the short link's fragment, which browsers never send; the server holds only the ciphertext, and only until
 * the time chosen. The one thing it learns is that a link was made. A short link cannot be changed or recalled
 * once made (Paul, 2026-10-11): it expires on its own, an hour to a month after it was made, and one address may
 * make a hundred a day.
 */
import * as box from './box.ts';
import { toBase64Url, fromBase64Url } from '../core/codec.ts';
import { language, t } from '../core/i18n.ts';
import { dateString } from '../core/dates.ts';
import { origin } from '../core/network.ts';

// The dev server sets VITE_TINIER (.env.development) to its own /tinier/, which it hands on to the shortener on this machine.
const local = import.meta.env?.VITE_TINIER as string | undefined;
export const TINIER = local && typeof location !== 'undefined' ? new URL(local, location.href).href : `${origin('tinier')}/`;
/** The most ciphertext a short link may hold, in base64url characters: tinier's MAX_BYTES (backends/tinier/tinier.ts), which a test holds equal to this. */
export const SHORT_MAX = 16 * 1024;
export const EXPIRIES: { seconds: number; name: () => string }[] = [
  { seconds: 3600, name: () => t('share-hour') },
  { seconds: 86400, name: () => t('share-day') },
  { seconds: 7 * 86400, name: () => t('share-week') },
  { seconds: 30 * 86400, name: () => t('share-month') },
];

/** What a short link lives for unless the person chose otherwise (and Saved remembers): a week. */
export const DEFAULT_TTL = 7 * 86400;

const HOUR = 3600_000,
  DAY = 24 * HOUR;
/** How long a short link has left, in the largest unit that says it, and how urgently: over a week, within one, the last day. */
export interface Left {
  n: number;
  unit: 'day' | 'hour' | 'minute';
  urgency: 'ok' | 'soon' | 'last';
}
export function timeLeft(expires: number, now = Date.now()): Left {
  const ms = Math.max(0, expires - now);
  // A day link just made has a breath under 24 hours: said as "1 day", and red, its last day.
  if (Math.round(ms / HOUR) >= 24) {
    const n = Math.round(ms / DAY);
    return { n, unit: 'day', urgency: n >= 7 ? 'ok' : ms < DAY ? 'last' : 'soon' };
  }
  if (ms >= HOUR) return { n: Math.round(ms / HOUR), unit: 'hour', urgency: 'last' };
  return { n: Math.max(1, Math.round(ms / 60_000)), unit: 'minute', urgency: 'last' };
}
/** "This link expires in 12 days": the arrival banner's words. */
export function expiresSentence(expires: number, now = Date.now()): string {
  const { n, unit } = timeLeft(expires, now);
  return unit === 'day' ? t('share-this-link-expires-in-n', { n }) : unit === 'hour' ? t('share-this-link-expires-in-n-hours', { n }) : t('share-this-link-expires-in-n-minutes', { n });
}
/** "Expires in 7 days (16 October)": the Share dialog's words under a short link. */
export function expiresLine(expires: number, now = Date.now(), lang?: string): string {
  const { n, unit } = timeLeft(expires, now);
  const date = dateString(expires, { day: 'numeric', month: 'long' }, lang || language());
  return unit === 'day' ? t('share-expires-in-n-days-date', { n, date }) : unit === 'hour' ? t('share-expires-in-n-hours-date', { n, date }) : t('share-expires-in-n-minutes-date', { n, date });
}

export interface Shortened {
  /** The link to share: …/<id>#<key>. */
  short: string;
  id: string;
  /** When it expires, ms since the epoch. */
  expires: number;
}

/** A short link: the service, its id, and the key after "#". */
export const shortLink = (id: string, key: string, at = TINIER) => `${at}${id}#${key}`;
/** The longest link a short link holds, in characters (bytes, past ASCII): what fits in SHORT_MAX base64url characters of ciphertext, less AES-GCM's 16-byte tag. */
export const SHORT_LINK_MAX = Math.floor((SHORT_MAX * 3) / 4) - 16;

function failed(res: Response): Error {
  if (res.status === 429) return new Error(t('share-hundred-links-day-from-one'));
  return new Error(t('share-could-not-shorten-link'));
}

/** A new short link for `link`, good for `seconds`. */
export async function shorten(link: string, seconds: number, at = TINIER): Promise<Shortened> {
  const raw = box.random(32);
  const sealed = await box.seal(await box.keyOf(raw), box.utf8(link));
  const [c, iv] = [toBase64Url(sealed.c), toBase64Url(sealed.iv)];
  if (c.length > SHORT_MAX) throw new Error(t('share-this-document-is-too-long'));
  const res = await fetch(at + 'api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ c, iv, ttl: seconds }) });
  if (!res.ok) throw failed(res);
  const { id, exp } = (await res.json()) as { id: string; exp: number };
  return { short: shortLink(id, toBase64Url(raw), at), id, expires: exp };
}

/** The long link a short link's ciphertext holds, opened with its key; null when it does not open. */
export async function unshorten(c: string, iv: string, key: string): Promise<string | null> {
  try {
    const plain = await box.open(await box.keyOf(fromBase64Url(key)), { iv: fromBase64Url(iv), c: fromBase64Url(c) });
    return plain && new TextDecoder().decode(plain);
  } catch {
    return null; // Not base64url, or a key of another length.
  }
}
