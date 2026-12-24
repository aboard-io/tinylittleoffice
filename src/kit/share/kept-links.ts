/**
 * The short links made on this device, with their titles (none for a locked document) and expiry. Kept through
 * kit/core/store.ts: for the visit under Private, on the device under Saved. Expired links are left out when the list
 * is read.
 */
import { store } from '../core/store.ts';

const KEY = 'tinyoffice.links';

export interface KeptLink {
  link: string;
  title: string;
  /** When it was made, ms since the epoch. */
  made: number;
  /** When it expires, ms since the epoch, as the service reported. */
  expires: number;
}

const read = (l: Partial<KeptLink>): KeptLink | null =>
  typeof l.link === 'string' && typeof l.expires === 'number' ? { link: l.link, title: String(l.title ?? ''), made: Number(l.made) || 0, expires: l.expires } : null;

/** The links that have not expired, newest first. */
export function keptLinks(now = Date.now()): KeptLink[] {
  try {
    const all = JSON.parse(store.get(KEY) ?? '[]') as Partial<KeptLink>[];
    return all
      .map((l) => (l && typeof l === 'object' ? read(l) : null))
      .filter((l): l is KeptLink => !!l && l.expires > now)
      .sort((a, b) => b.made - a.made);
  } catch {
    return [];
  }
}

export function keepLink(link: KeptLink) {
  const rest = keptLinks().filter((l) => l.link !== link.link);
  store.set(KEY, JSON.stringify([link, ...rest]));
}

/** Removes a link from the list. The short link itself keeps working until it expires. */
export function dropKept(link: string) {
  const rest = keptLinks().filter((l) => l.link !== link);
  if (rest.length) store.set(KEY, JSON.stringify(rest));
  else store.remove(KEY);
}
