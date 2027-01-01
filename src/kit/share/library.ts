/**
 * The library: the documents this device has made or opened, kept so they can be found again without their
 * links (the home page lists them under their apps). Kept through kit/core/store.ts and only while the device is
 * Saved: under Private the list is empty and nothing is written. Nothing here leaves the device; a document
 * is still, entirely, its link.
 */
import { keeping, store } from '../core/store.ts';
import { language, t } from '../core/i18n.ts';
import { dateString } from '../core/dates.ts';
import type { AppDef } from '../core/app.ts';
import { isSealed } from '../core/codec.ts';
import { parseHash } from '../core/route.ts';
import { toast } from '../core/say.ts';

export interface Kept {
  /** What makes it the same document after a change: made at its first keep, carried in the tab's history.state. */
  id: string;
  app: string;
  title: string;
  /** The link's "#/v1/<app>/<payload>" part: the whole document, and nothing else of the address. */
  hash: string;
  /** When it was last kept, ms since the epoch. */
  at: number;
}

const KEY = 'tinyoffice.library';
/** Whether a kept link is sealed under a password. */
const sealedAt = (hash: string) => isSealed(parseHash(hash).payload);

const valid = (k: Kept) => !!k && typeof k.id === 'string' && typeof k.app === 'string' && typeof k.hash === 'string' && typeof k.at === 'number';

/** Every kept document, newest first; nothing under Private. */
export function library(): Kept[] {
  if (!keeping()) return [];
  try {
    const all = JSON.parse(store.get(KEY) ?? '[]');
    return Array.isArray(all) ? all.filter(valid).sort((a, b) => b.at - a.at) : [];
  } catch {
    return [];
  }
}

/** Writes one entry per link, newest first. Returns false when the browser's storage is full, and then the stored list is unchanged. */
function write(all: Kept[]): boolean {
  const seen = new Set<string>();
  const list = all.sort((a, b) => b.at - a.at).filter((k) => !seen.has(k.hash) && !!seen.add(k.hash));
  if (list.length) return store.set(KEY, JSON.stringify(list));
  store.remove(KEY);
  return true;
}

/** Keeps a document, or the newer state of the one with the same id. Returns false when storage is full and it was not kept. */
export function keep(entry: Kept): boolean {
  if (!keeping()) return true;
  const all = library();
  const was = all.find((k) => k.id === entry.id);
  if (was && was.hash === entry.hash && was.title === entry.title) return true;
  return write([entry, ...all.filter((k) => k.id !== entry.id)]);
}

/**
 * Keeps several documents in one write (from a zip, kit/file/open.ts). The first is the newest, and each is a
 * millisecond older than the one before. Links already kept are skipped. Returns how many were kept, which is
 * fewer than were new when storage fills.
 */
export function keepAll(entries: Omit<Kept, 'id' | 'at'>[], now = Date.now()): number {
  if (!keeping()) return 0;
  const all = library();
  const seen = new Set(all.map((k) => k.hash));
  const fresh = entries.filter((e) => !seen.has(e.hash) && !!seen.add(e.hash)).map((e, i) => ({ ...e, id: crypto.randomUUID(), at: now - i }));
  let n = fresh.length;
  while (n && !write([...fresh.slice(0, n), ...all])) n--;
  if (n < fresh.length) toast(t('shell-storage-is-full'));
  return n;
}

export function forget(id: string) {
  if (keeping()) write(library().filter((k) => k.id !== id));
}

export function forgetAll() {
  if (keeping()) store.remove(KEY);
}

/** A document's first words, for one with no name: the first line that says something, marks and front matter left out. */
export function firstWords(doc: string, most = 60): string {
  const body = doc.replace(/^---\n[\s\S]*?\n---\n/, '');
  for (const raw of body.split('\n')) {
    const line = raw
      .replace(/\{[^}]*\}\s*$/, '')
      .replace(/^\s*(?:#+|[-*+>]|\d+[.)]|\|)\s*(?:\[[ xX]\]\s*)?/, '')
      .replace(/[*_~`|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (/\p{L}|\p{N}/u.test(line)) return line.length > most ? line.slice(0, most).replace(/\s+\S*$/, '') + '…' : line;
  }
  return '';
}

/** When, said as people say it: "2 hours ago", "yesterday"; older than a week, the day. */
export function ago(at: number, lang?: string, now = Date.now()): string {
  const s = Math.round((at - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang || undefined, { numeric: 'auto' });
  if (Math.abs(s) < 60) return rtf.format(0, 'second');
  if (Math.abs(s) < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (Math.abs(s) < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (Math.abs(s) < 7 * 86400) return rtf.format(Math.round(s / 86400), 'day');
  const d = new Date(at);
  return dateString(d, { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }, lang || language());
}

/** A day as "2026-10-09", in the device's own time zone. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The first number from 1 that no title of the form `name` takes, `name` holding "{n}" where the number
 * goes ("New Spreadsheet 2026-10-09 #{n}"): how a new document is named so that it is told apart from the
 * others of its app made that day (Paul, 2026-10-09).
 */
export function firstFree(titles: string[], name: string): number {
  const [before, after = ''] = name.split('{n}');
  const taken = new Set(
    titles
      .filter((s) => s.startsWith(before) && s.endsWith(after) && s.length > before.length + after.length)
      .map((s) => s.slice(before.length, s.length - after.length))
      .filter((n) => /^\d+$/.test(n))
      .map(Number),
  );
  let n = 1;
  while (taken.has(n)) n++;
  return n;
}

/**
 * One tab's entry in the library. A change is written 800 ms later (`soon`), or at once by `flush` (leaving the
 * document or the page, Mod+S). history.state carries the entry's id (`state`), so a reload keeps the same entry.
 */
export class Keeper {
  /** The open document's entry: its id, and its hash as this tab last read or wrote it. */
  private at: { id: string | null; seen: string } = { id: null, seen: '' };
  /** Documents the page left before their link was written, by id, while Save in browser is off or storage is full. */
  private away = new Map<string, Kept>();
  /** Whether the last keep failed because storage is full. The person is told once, not at every change. */
  full = false;
  private pending: Kept | null = null;
  /** `told` is called after each keep, whether or not it worked. */
  constructor(private told = () => {}) {}
  private timer = 0;
  get id() {
    return this.at.id;
  }
  /** The entry history.state names, if it is newer than the address: a reload does not wait for the link to be written. */
  newest(): Kept | null {
    const { kept, linked = 0 } = (history.state ?? {}) as { kept?: string; linked?: number };
    const [entry] = [...library(), ...this.away.values()].filter((k) => k.id === kept && k.at >= linked).sort((a, b) => b.at - a.at);
    return entry ?? null;
  }
  /** Finds this document's entry: the one in history.state, else the one kept with this link. */
  adopt(hash: string) {
    const kept = (history.state as { kept?: unknown } | null)?.kept;
    const entry = library().find((k) => (typeof kept === 'string' ? k.id === kept : k.hash === hash));
    this.at = { id: typeof kept === 'string' ? kept : (entry?.id ?? null), seen: entry?.hash ?? '' };
  }
  /** What history.state holds: the entry's id, and when the address was last known to hold the document. */
  state = () => (this.id ? { kept: this.id, linked: Date.now() } : null);
  /** Names the entry at a document's first change, so a reload finds it before its link is written. */
  begin() {
    if ((history.state as { kept?: string } | null)?.kept) return;
    this.at.id ??= crypto.randomUUID();
    history.replaceState(this.state(), '');
  }
  soon(entry: Omit<Kept, 'id' | 'at'>, wait = 800) {
    this.at.id ??= crypto.randomUUID();
    this.pending = { ...entry, id: this.at.id, at: Date.now() };
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.flush, wait);
  }
  flush = () => {
    clearTimeout(this.timer);
    const entry = this.pending;
    this.pending = null;
    if (!entry) return;
    this.put(this.at, entry);
    if (this.at.id !== entry.id) history.replaceState(this.state(), '');
  };
  /** Takes the open document's entry as the page leaves it, to keep its last words once they are ready. */
  leave(): (entry: Omit<Kept, 'id' | 'at'>) => void {
    clearTimeout(this.timer);
    const at = this.at;
    const pending = this.pending;
    this.pending = null;
    if (pending) this.put(at, pending);
    return (entry) => {
      const last = { ...entry, id: (at.id ??= crypto.randomUUID()), at: Date.now() };
      if (!keeping() || !this.put(at, last)) this.away.set(at.id, { ...last, id: at.id });
    };
  }
  /**
   * Writes an entry, and returns whether there was room. If another tab has changed it since this one read it, this one
   * becomes an entry of its own.
   */
  private put(at: { id: string | null; seen: string }, entry: Kept): boolean {
    const stored = library().find((k) => k.id === entry.id);
    if (stored && stored.hash !== at.seen && stored.hash !== entry.hash) at.id = crypto.randomUUID();
    const was = this.full;
    const put = () => keep({ ...entry, id: at.id!, at: Date.now() });
    this.full = !put();
    // A document given a password must not leave its unlocked copy behind, whether or not the locked one fits.
    if (this.full && stored && stored.id === at.id && sealedAt(entry.hash) && !sealedAt(stored.hash)) {
      forget(stored.id);
      this.full = !put();
    }
    if (!this.full) at.seen = entry.hash;
    else if (!was) toast(t('shell-storage-is-full'));
    this.told();
    return !this.full;
  }
}

/** A new document's name, at once: "New Spreadsheet 2026-10-09 #2", the app's noun, today, and the first number the library leaves free (Paul, 2026-10-09). */
export function newName(def: AppDef): string {
  const lang = document.documentElement.lang || undefined;
  const noun = def.noun.charAt(0).toLocaleUpperCase(lang) + def.noun.slice(1);
  const name = t('share-new-noun-date-n', { noun, date: localDay() });
  const n = firstFree(
    library()
      .filter((k) => k.app === def.id)
      .map((k) => k.title),
    name,
  );
  return name.replace('{n}', String(n));
}
