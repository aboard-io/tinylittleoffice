/**
 * Save in browser, passwords, and the list of what the device holds, for the shell and <to-privacy>
 * (kit/ui/privacy-dialog.ts).
 *
 *   - Save in browser is off by default (Private). The device then keeps only the size of everything and the theme
 *     (kit/core/store.ts), and there are no cookies. The browser's own history still holds every link opened, and the site
 *     cannot clear it.
 *   - When it is on (Saved), the device keeps preferences, the library (kit/share/library.ts), short links made here
 *     (kit/share/kept-links.ts) and the site's files for offline use (kit/share/offline.ts). Turning it off removes them all.
 *   - A password is never stored. The key that opened a document stays in memory for the visit.
 */
import { forgetOpened } from './locked.ts';
import { keeping, setKeeping, store } from '../core/store.ts';
import { newLocker, reopenWith, unlock as opened, type Locker } from './crypt.ts';
import { forgetAll, keepAll, library, type Kept } from './library.ts';
import { keptLinks } from './kept-links.ts';
import { keepOffline } from './offline.ts';

/** The preferences this site may keep. `copiesSaid` lists the documents the reader was told are copies (kit/core/shell.ts). */
export const PREFS = ['to-theme', 'tinyoffice.shortTtl', 'tinyoffice.size', 'tinyoffice.copiesSaid'];
/** The key for short links made here. */
const LINKS = 'tinyoffice.links';

const listeners = new Set<() => void>();
export function onPrivacy(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const changed = () => {
  for (const cb of listeners) cb();
};

export { keeping };

/** Turns Save in browser off or on. Turning it off also forgets this visit's password keys and the texts they opened. */
export async function setPrivate(privately: boolean) {
  setKeeping(!privately);
  if (privately) {
    lockers.length = 0;
    forgetOpened();
  }
  changed();
  await keepOffline(!privately);
}

export const prefsKept = (): number => PREFS.filter((k) => store.get(k) !== null).length;

/* ---------- the password ---------- */

/** Keys that opened documents this visit. Kept in memory only. */
const lockers: Locker[] = [];

export const lockWith = (password: string): Promise<Locker> => newLocker(password);

/** Tries a password on a sealed payload (crypt.ts unlock) and keeps its key for the visit. */
export async function unlock(password: string, payload: string): Promise<{ text: string; locker: Locker } | null> {
  const r = await opened(password, payload);
  if (r) lockers.push(r.locker);
  return r;
}

/** Opens a sealed payload with a password already given this visit, or returns null. */
export async function reopen(payload: string): Promise<{ text: string; locker: Locker } | null> {
  for (const locker of lockers) {
    const text = await reopenWith(locker, payload);
    if (text !== null) return { text, locker };
  }
  return null;
}
/** Keeps the key of a password set here, so its document opens again this visit. */
export const remember = (locker: Locker) => void (lockers.includes(locker) || lockers.push(locker));

/* ---------- what the device holds ---------- */

export interface Holdings {
  /** How many preferences are set. */
  prefs: number;
  documents: number;
  /** How many short links made here have not expired. */
  links: number;
}

export async function holdings(): Promise<Holdings> {
  return { prefs: prefsKept(), documents: library().length, links: keptLinks().length };
}

export function forgetPrefs() {
  for (const k of PREFS) store.remove(k);
  changed();
}
export function forgetDocuments() {
  forgetAll();
  changed();
}
/** Keeps several documents at once (from a zip, kit/file/open.ts). Returns how many were new. */
export function keepDocuments(entries: Omit<Kept, 'id' | 'at'>[]): number {
  const n = keepAll(entries);
  changed();
  return n;
}
export function forgetLinks() {
  store.remove(LINKS);
  changed();
}
/** Forgets everything kept here and turns Save in browser off. */
export async function forgetEverything() {
  for (const k of store.keys()) store.remove(k);
  await setPrivate(true);
}
