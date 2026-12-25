/**
 * A journal's client (backends/journal/journal.ts is the server): the keys, sealing and opening an entry, and the
 * four requests. The page supplies the service's address. The site does not use a journal.
 *
 * The secret is 32 random bytes. HKDF-SHA-256 derives the read key (AES-256-GCM, seals and opens every entry) and the
 * write token (the bearer the server checks). The id is a hash of the read key. A writer's address carries the secret
 * (`#w…`); a reader's carries the read key (`#r…`), from which the token cannot be derived. An entry is JSON padded
 * to a multiple of PAD. Its additional data names the journal, the seq and the kind, so an entry moved elsewhere does
 * not open.
 *
 * docs/crypto/journal.md gives the layout, and test/crypto-vectors.test.ts checks it.
 */
import * as box from './box.ts';
import { fromBase64Url, toBase64Url } from '../core/codec.ts';

export type Kind = 'ops' | 'snapshot';
export interface Entry {
  seq: number;
  kind: Kind;
  iv: string;
  c: string;
}
/** What an address gives: the id, the read key, and for a writer the token. */
export interface Keys {
  id: string;
  key: CryptoKey;
  token?: string;
}

const NAME = 'tinylittleoffice journal';
/** An entry's plaintext is padded to a multiple of this many bytes, to hide its length. */
export const PAD = 256;
/** The longest ciphertext the service takes in an entry, in characters (MAX_ENTRY in backends/journal/journal.ts). */
export const MAX_ENTRY = 350_000;
const SECRET = /^[A-Za-z0-9_~-]{43}$/;

const derive = (secret: Uint8Array, use: 'read' | 'write') => box.hkdfBytes(secret, new Uint8Array(0), `${NAME} ${use} v1`);

/** A new secret: 32 random bytes, as base64url. */
export const newSecret = (): string => toBase64Url(box.random(32));

/** The id for a read key: the first 22 characters of base64url(SHA-256(name ‖ key)). */
const idOf = async (read: Uint8Array): Promise<string> => toBase64Url(await box.sha256(new Uint8Array([...box.utf8(`${NAME} id v1`), ...read]))).slice(0, 22);

/** A writer's keys from the secret. `read` is the read key as text, for a reader's address. */
export async function writerKeys(secret: string): Promise<Keys & { token: string; read: string }> {
  if (!SECRET.test(secret)) throw new Error('not a journal secret');
  const bytes = fromBase64Url(secret);
  const read = await derive(bytes, 'read');
  return { id: await idOf(read), key: await box.keyOf(read), token: toBase64Url(await derive(bytes, 'write')), read: toBase64Url(read) };
}
/** A reader's keys from the read key, without a token. */
export async function readerKeys(read: string): Promise<Keys> {
  if (!SECRET.test(read)) throw new Error('not a journal key');
  const bytes = fromBase64Url(read);
  return { id: await idOf(bytes), key: await box.keyOf(bytes) };
}
/** What the server stores of a token: base64url(SHA-256(token)). */
export const verifierOf = async (token: string): Promise<string> => toBase64Url(await box.sha256(box.utf8(token)));

/** A journal's address: the service, the id, then `#w` and the secret or `#r` and the read key. */
export const journalAddress = (service: string, id: string, part: { secret: string } | { read: string }): string => `${service}j/${id}#${'secret' in part ? `w${part.secret}` : `r${part.read}`}`;
const ADDRESS = /^(https?:\/\/[^#?]*\/)j\/([A-Za-z0-9_~-]{22})#([wr])([A-Za-z0-9_~-]{43})$/;
/** Whether an address has a journal's shape. */
export const isJournalAddress = (address: string): boolean => ADDRESS.test(address.trim());
/** Reads an address. Null when it is not a journal's, or its id does not match its key. */
export async function parseAddress(address: string): Promise<{ service: string; id: string; keys: Keys } | null> {
  const m = ADDRESS.exec(address.trim());
  if (!m) return null;
  const keys = m[3] === 'w' ? await writerKeys(m[4]) : await readerKeys(m[4]);
  return keys.id === m[2] ? { service: m[1], id: m[2], keys } : null;
}
/** The reader's address for a writer's or a reader's; null for neither. */
export async function readerAddressOf(address: string): Promise<string | null> {
  const m = ADDRESS.exec(address.trim());
  if (!m) return null;
  if (m[3] === 'r') return address.trim();
  const keys = await writerKeys(m[4]);
  return keys.id === m[2] ? journalAddress(m[1], keys.id, { read: keys.read }) : null;
}

const aad = (id: string, seq: number, kind: Kind) => box.utf8(`${NAME} v1\n${id}\n${seq}\n${kind}`);

/** Seals an entry for its place: the JSON's length, the JSON, and padding, under a fresh IV. */
export async function sealEntry(keys: Keys, seq: number, kind: Kind, content: unknown): Promise<Entry> {
  const json = box.utf8(JSON.stringify(content));
  const plain = new Uint8Array(Math.ceil((json.length + 4) / PAD) * PAD);
  new DataView(plain.buffer).setUint32(0, json.length);
  plain.set(json, 4);
  const { iv, c } = await box.seal(keys.key, plain, aad(keys.id, seq, kind));
  return { seq, kind, iv: toBase64Url(iv), c: toBase64Url(c) };
}
/** Opens an entry at its place. Null when it belongs to another journal or place, or is damaged. */
export async function openEntry<T = unknown>(keys: Keys, entry: Entry): Promise<T | null> {
  try {
    const plain = await box.open(keys.key, { iv: fromBase64Url(entry.iv), c: fromBase64Url(entry.c) }, aad(keys.id, entry.seq, entry.kind));
    if (!plain) return null;
    const n = new DataView(plain.buffer).getUint32(0);
    return JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + n))) as T;
  } catch {
    return null;
  }
}

/** The answer to a read. */
export interface Read {
  last: number;
  snapshot: number;
  entries: Entry[];
}
/** The answer to an append: the seq it took, or the newer entries when the seq was stale. */
export type Appended = { seq: number } | { entries: Entry[] };

export class JournalError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'JournalError';
    this.status = status;
  }
}
const failed = async (res: Response): Promise<never> => {
  let said = '';
  try {
    said = String(((await res.json()) as { error?: string }).error ?? '');
  } catch {
    // Not JSON: the status is enough.
  }
  throw new JournalError(res.status, said || `the journal answered ${res.status}`);
};

/** The four requests to the journal `keys` name, at `service` (an address ending in "/"). */
export class Journal {
  readonly service: string;
  readonly keys: Keys;
  constructor(service: string, keys: Keys) {
    this.service = service;
    this.keys = keys;
  }
  private get url() {
    return `${this.service}j/${this.keys.id}`;
  }
  private headers(json: boolean): Record<string, string> {
    return { ...(json ? { 'content-type': 'application/json' } : {}), ...(this.keys.token ? { authorization: `Bearer ${this.keys.token}` } : {}) };
  }
  /** Seals an entry. One too long for the service is refused here as the service would refuse it. */
  private async seal(seq: number, kind: Kind, content: unknown): Promise<Entry> {
    const entry = await sealEntry(this.keys, seq, kind, content);
    if (entry.c.length > MAX_ENTRY) throw new JournalError(400, 'too much for one entry of a journal');
    return entry;
  }
  /** Makes the journal with a snapshot as its first entry. */
  async make(content: unknown): Promise<void> {
    if (!this.keys.token) throw new JournalError(401, 'a reader cannot make a journal');
    const entry = await this.seal(1, 'snapshot', content);
    const res = await fetch(this.url, { method: 'PUT', headers: this.headers(true), body: JSON.stringify({ verifier: await verifierOf(this.keys.token), entry }) });
    if (res.status !== 201) await failed(res);
  }
  /** Appends `content` at `seq`, or returns the newer entries when `seq` was not the next. */
  async append(seq: number, kind: Kind, content: unknown): Promise<Appended> {
    if (!this.keys.token) throw new JournalError(401, 'a reader cannot write');
    const entry = await this.seal(seq, kind, content);
    const res = await fetch(this.url, { method: 'POST', headers: this.headers(true), body: JSON.stringify(entry) });
    if (res.status === 201 || res.status === 409) return (await res.json()) as Appended;
    return failed(res);
  }
  /** The entries from the latest snapshot, or from `from`. */
  async read(from?: number): Promise<Read> {
    const res = await fetch(from === undefined ? this.url : `${this.url}?from=${from}`, { headers: this.headers(false) });
    return res.ok ? ((await res.json()) as Read) : failed(res);
  }
  /** The entries past `after`. The service holds the request until one comes or `signal` aborts it. */
  async poll(after: number, signal?: AbortSignal): Promise<Read> {
    const res = await fetch(`${this.url}?after=${after}&wait=1`, { headers: this.headers(false), signal });
    return res.ok ? ((await res.json()) as Read) : failed(res);
  }
}
