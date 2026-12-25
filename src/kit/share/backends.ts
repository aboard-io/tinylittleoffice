/**
 * Where a document can live, for a page that holds an editor (backends/README.md, "Five backends, one shape"). `open`
 * finds the backend from the address and returns the document and what to do with each change. `place` puts an opened
 * document in an editor. A person's store (kit/share/sync.ts) is an index of documents and has its own class.
 */
import type { Op } from '../../doc/index.ts';
import { decodeDoc, encodeDoc } from '../core/codec.ts';
import { mount, type Mounted, type Own } from '../core/mount.ts';
import { parseHash, routeHash } from '../core/route.ts';
import { pack, unlock } from './crypt.ts';
import { openShared, type Status } from './multiparty.ts';
import { isJournalAddress } from './journal.ts';
import { unshorten } from './short.ts';

export interface Ask {
  /** A sealed document's password; null when the person gives none. */
  password?(): Promise<string | null>;
  /** The name a shared document's changes carry. */
  by?: string;
}

/** An open document. */
export interface Opened {
  app: string;
  text: string;
  /** The address opened. For a link the address changes with every edit (see `changed`). */
  address: string;
  /** A reader's address: show it, do not edit it. */
  readOnly?: boolean;
  /** Keeps a change, given as its ops and the text after them. Returns the address that now holds the document. */
  changed(ops: Op[], text: string): Promise<string>;
  /** Others' ops, for the editor's applyRemote. */
  remote?(fn: (ops: Op[]) => void): () => void;
  /** The document was loaded again; the text is the editor's new value. */
  reset?(fn: (text: string) => void): () => void;
  /** Whether changes have reached the place that keeps them, where that takes a request: told now, and each time it changes. */
  status?(fn: (status: Status) => void): () => void;
  /** Stop: resolves once what was left to send has been tried. */
  close(): Promise<void>;
}

export interface Backend {
  name: 'link' | 'sealed' | 'short' | 'multiparty';
  /** Whether this backend handles an address. */
  owns(address: string): boolean;
  /** Opens the document, or returns null when it cannot (a wrong password, an expired link). */
  open(address: string, ask?: Ask): Promise<Opened | null>;
}

/** An address as its fragment and what comes before it. */
const split = (address: string): { before: string; hash: string } => {
  const i = address.indexOf('#');
  return i < 0 ? { before: address, hash: '' } : { before: address.slice(0, i), hash: address.slice(i) };
};
const still = { close: async () => {} };

/** The document in its link. */
export const link: Backend = {
  name: 'link',
  owns: (address) => {
    const { app, sealed } = parseHash(split(address).hash);
    return !!app && !sealed;
  },
  async open(address) {
    const { before, hash } = split(address);
    const { app, payload, sealed } = parseHash(hash);
    if (!app || sealed) return null;
    const text = decodeDoc(payload);
    if (payload && !text) return null;
    return { app, text, address, changed: async (_ops, next) => before + routeHash(app, encodeDoc(next)), ...still };
  },
};

/** The document in its link, sealed with a password (docs/crypto/password.md). */
export const sealed: Backend = {
  name: 'sealed',
  owns: (address) => {
    const { app, sealed } = parseHash(split(address).hash);
    return !!app && sealed;
  },
  async open(address, ask) {
    const { before, hash } = split(address);
    const { app, payload, sealed } = parseHash(hash);
    if (!app || !sealed) return null;
    const password = await ask?.password?.();
    const opened = password ? await unlock(password, payload) : null;
    if (!opened) return null;
    return { app, text: opened.text, address, changed: async (_ops, next) => before + routeHash(app, await pack(next, opened.locker)), ...still };
  },
};

const SHORT = /^(https?:\/\/[^#?]*\/)([a-z0-9]{7})#([A-Za-z0-9_~-]{43})$/;
/** A short link: fetches and opens the long link, then uses that link's backend (docs/crypto/short-links.md). */
export const short: Backend = {
  name: 'short',
  owns: (address) => SHORT.test(address.trim()),
  async open(address, ask) {
    const m = SHORT.exec(address.trim());
    if (!m) return null;
    const res = await fetch(`${m[1]}api/${m[2]}`);
    if (!res.ok) return null;
    const { c, iv } = (await res.json()) as { c: string; iv: string };
    const long = await unshorten(c, iv, m[3]);
    return long === null ? null : open(long, ask);
  },
};

/** A document several people edit at once, in a journal (kit/share/multiparty.ts). */
export const multiparty: Backend = {
  name: 'multiparty',
  owns: isJournalAddress,
  async open(address, ask) {
    const shared = await openShared(address, ask?.by ?? '');
    if (!shared) return null;
    return {
      app: shared.app,
      text: shared.text,
      address,
      readOnly: !shared.writes,
      changed: async (ops) => (shared.changed(ops), address),
      remote: (fn) => shared.onRemote(fn),
      reset: (fn) => shared.onReset(fn),
      status: (fn) => (fn(shared.status), shared.onStatus(fn)),
      close: () => shared.close(),
    };
  },
};

/** In the order an address is tried. */
export const backends: readonly Backend[] = [short, sealed, link, multiparty];

/** Opens the document at an address. Null when no backend handles it or it will not open. */
export function open(address: string, ask?: Ask): Promise<Opened | null> {
  const backend = backends.find((b) => b.owns(address));
  return backend ? backend.open(address, ask) : Promise.resolve(null);
}

/** A mounted editor (kit/core/mount.ts), and `close` to stop following changes. */
export interface Placement extends Mounted {
  close(): Promise<void>;
}
/**
 * Mounts an opened document and connects the editor and the backend. `moved` is called when the document's address
 * changes, which for a link is every edit. `own` is passed to `mount`.
 */
export async function place<C>(opened: Opened, into: Element, moved?: (address: string) => void, own?: Own<C>): Promise<Placement> {
  let at = opened.address;
  /** The changes the editor makes while it is mounted (a loosely written deck is settled), kept once it is there. */
  let early: Op[] | null = [];
  /** How many changes were made, and the latest whose address was told: an earlier one's may be ready after it. */
  let made = 0;
  let told = 0;
  const keep = (ops: Op[]) => {
    const turn = ++made;
    void opened.changed(ops, mounted.editor.value).then(
      (address) => {
        if (turn < told) return;
        told = turn;
        if (address !== at) moved?.((at = address));
      },
      () => {},
    );
  };
  const mounted = await mount(opened.app, opened.text, into, () => {}, {
    ...own,
    readOnly: own?.readOnly || opened.readOnly,
    onOps: (ops, base) => {
      own?.onOps?.(ops, base);
      if (early) early.push(...ops);
      else keep(ops);
    },
  });
  const offRemote = opened.remote?.(mounted.applyRemote) ?? (() => {});
  const offReset = opened.reset?.((text) => void (mounted.editor.value = text)) ?? (() => {});
  const settled = early;
  early = null;
  if (settled.length) keep(settled);
  return {
    ...mounted,
    close() {
      offRemote();
      offReset();
      return opened.close();
    },
  };
}
