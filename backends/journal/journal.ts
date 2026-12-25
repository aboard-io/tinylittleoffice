/**
 * The journal: encrypted entries in order, under an id. Shared documents (src/kit/share/multiparty.ts) and a person's
 * store (src/kit/share/sync.ts) use it. The server holds ciphertext, the order, sizes and expiry. The requests,
 * limits and rules are in backends/README.md, "The journal"; docs/crypto/journal.md lays out an entry.
 *
 *   PUT  /j/<id>                      {verifier, entry}            201 {seq: 1}    a new journal; its first entry is a snapshot
 *   POST /j/<id>                      Bearer token; {seq, kind, iv, c}
 *                                                                  201 {seq}       appended
 *                                                                  409 {entries}   seq was not the next: the newer entries
 *   GET  /j/<id>[?from=<seq>]         200 {last, snapshot, entries}                from the latest snapshot, or from `from`
 *   GET  /j/<id>?after=<seq>&wait=1   the same, held up to WAIT_MS until there is an entry past `after`
 *
 * An id is a hash of the read key, so anyone with the id can read only ciphertext. The verifier is a hash of the
 * write token, so what the server stores cannot be used to write. An entry is accepted only at the next seq, so its
 * writer had seen every entry before it (docs/kernel.md §12). SqlStore keeps the rows in SQLite; postgres/ keeps them
 * in Postgres.
 */
import { bodyText, braked, json, SITE, sitesOf, type Counter } from '../tinier/brake.ts';
import type { SQL } from '../tinier/d1.ts';

export type Kind = 'ops' | 'snapshot';
export interface Entry {
  seq: number;
  kind: Kind;
  iv: string;
  c: string;
}
/** A journal's row: the verifier, the expiry, the last seq, the latest snapshot's seq, and the size. */
export interface Journal {
  id: string;
  verifier: string;
  exp: number;
  last: number;
  snapshot: number;
  bytes: number;
}

export interface Store extends Counter {
  journal(id: string): Promise<Journal | null>;
  /** Stores a new journal with its first entry. False when the id is taken. */
  make(journal: Journal, first: Entry): Promise<boolean>;
  /** Appends `entry` if its seq is the next, and updates the row, in one transaction. False when it is not the next. */
  append(id: string, entry: Entry, exp: number): Promise<boolean>;
  /** Deletes the entries before the latest snapshot, and takes their size off the row, in one transaction. */
  trim(id: string): Promise<void>;
  /** The entries from `from` on, in order. */
  read(id: string, from: number): Promise<Entry[]>;
  /** Moves the journal's expiry to `exp`. */
  touch(id: string, exp: number): Promise<void>;
  /** Deletes expired journals and their entries. */
  sweep(now: number): Promise<void>;
}

/** The held GETs, in memory: one per process or Durable Object. */
export interface Wake {
  wait(id: string, ms: number): Promise<void>;
  wake(id: string): void;
}
export function waiters(): Wake {
  const held = new Map<string, Set<() => void>>();
  return {
    wait: (id, ms) =>
      new Promise((done) => {
        const set = held.get(id) ?? held.set(id, new Set()).get(id)!;
        const timer = setTimeout(() => (set.delete(go), set.size || held.delete(id), done()), ms);
        const go = () => (clearTimeout(timer), done());
        set.add(go);
      }),
    wake: (id) => {
      const set = held.get(id);
      held.delete(id);
      set?.forEach((go) => go());
    },
  };
}

/** The longest ciphertext of an entry, in base64url characters (about 256 KB). */
export const MAX_ENTRY = 350_000;
/**
 * The most ciphertext in a journal, in characters. A journal that reaches it drops the entries its latest snapshot
 * covers. A snapshot is taken even then, because it covers all the others: they go at the next append.
 */
export const MAX_BYTES = 32 * 1024 * 1024;
/** A journal expires a year after it was last written or read. */
export const TTL = 365 * 86_400_000;
/** How long a GET with wait=1 is held. */
export const WAIT_MS = 25_000;
/** The SQLite tables. */
export const SCHEMA = `CREATE TABLE IF NOT EXISTS journals (id TEXT PRIMARY KEY, verifier TEXT NOT NULL, exp INTEGER NOT NULL, last INTEGER NOT NULL, snapshot INTEGER NOT NULL, bytes INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS journals_exp ON journals (exp);
CREATE TABLE IF NOT EXISTS entries (id TEXT NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL, iv TEXT NOT NULL, c TEXT NOT NULL, PRIMARY KEY (id, seq));`;

const ID = /^[A-Za-z0-9_~-]{22}$/;
const B64 = /^[A-Za-z0-9_~-]+$/;
const DIGEST = /^[A-Za-z0-9_~-]{43}$/;
const KINDS = new Set<string>(['ops', 'snapshot']);
const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

const said = (error: string, site: string, status: number) => json({ error }, site, status);
const gone = (site: string) => said('No such journal, or it has expired.', site, 404);

/** The body as a JSON object, or null when it is over `most` bytes or is not one. */
async function body(req: Request, most: number): Promise<Record<string, unknown> | null> {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return null;
  const text = await bodyText(req, most);
  if (text === null) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
/** An entry from a request, or null. */
function entryOf(v: unknown): Entry | null {
  if (!v || typeof v !== 'object') return null;
  const { seq, kind, iv, c } = v as Record<string, unknown>;
  if (!whole(seq) || seq < 1 || typeof kind !== 'string' || !KINDS.has(kind) || typeof iv !== 'string' || !/^[A-Za-z0-9_~-]{16}$/.test(iv)) return null;
  if (typeof c !== 'string' || !c || c.length > MAX_ENTRY || !B64.test(c)) return null;
  return { seq, kind: kind as Kind, iv, c };
}

const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '~')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
/** Whether the request's token matches the verifier. The comparison takes the same time wherever they differ. */
async function mayWrite(req: Request, verifier: string): Promise<boolean> {
  const token = /^Bearer ([A-Za-z0-9_~-]{43})$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return false;
  const a = b64(await digest(token));
  let differ = a.length ^ verifier.length;
  for (let i = 0; i < a.length; i++) differ |= a.charCodeAt(i) ^ (verifier.charCodeAt(i) || 0);
  return differ === 0;
}

/** Answers one request. `key` is the brake's secret. `site` lists the sites whose pages may write, separated by commas. */
export async function handle(req: Request, store: Store, key: string, now: number, site: string, wake: Wake): Promise<Response> {
  const url = new URL(req.url);
  const origins = sitesOf(site).map((s) => new URL(s).origin);
  const asking = req.headers.get('origin');
  const allow = asking && origins.includes(asking) ? asking : (origins[0] ?? SITE);
  const res = await answer(req, url, store, key, now, allow, !asking || origins.includes(asking), wake);
  res.headers.set('x-robots-tag', 'noindex');
  if (origins.length > 1) res.headers.set('vary', 'origin');
  return res;
}

async function answer(req: Request, url: URL, store: Store, key: string, now: number, site: string, fromSite: boolean, wake: Wake): Promise<Response> {
  if (req.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': site,
        'access-control-allow-methods': 'GET, POST, PUT',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '86400',
      },
    });
  const m = /^\/j\/([^/]+)$/.exec(url.pathname);
  if (!m || !ID.test(m[1])) return gone(site);
  const id = m[1];
  // A page of another site may not write. Refused before the body is read.
  if (req.method !== 'GET' && !fromSite) return said('Bad request', site, 400);

  if (req.method === 'PUT') {
    const b = await body(req, MAX_ENTRY + 1024);
    const first = b && entryOf(b.entry);
    if (!b || !first || first.seq !== 1 || first.kind !== 'snapshot' || typeof b.verifier !== 'string' || !DIGEST.test(b.verifier)) return said('Bad request', site, 400);
    const wait = await braked(store, key, req, now);
    if (wait !== null) {
      const res = said('A hundred journals a day from one address; try tomorrow.', site, 429);
      res.headers.set('retry-after', String(wait));
      return res;
    }
    const made = await store.make({ id, verifier: b.verifier, exp: now + TTL, last: 1, snapshot: 1, bytes: first.c.length }, first);
    return made ? json({ seq: 1 }, site, 201) : said('That journal is there already.', site, 409);
  }

  const journal = await store.journal(id);
  if (!journal || journal.exp < now) return gone(site);

  if (req.method === 'POST') {
    if (!(await mayWrite(req, journal.verifier))) return said('Not this journal’s writer.', site, 401);
    const b = await body(req, MAX_ENTRY + 1024);
    const entry = b && entryOf(b);
    if (!entry) return said('Bad request', site, 400);
    const next = entry.seq === journal.last + 1;
    if (next && journal.bytes + entry.c.length > MAX_BYTES) {
      await store.trim(id);
      const { bytes } = (await store.journal(id)) ?? journal;
      if (entry.kind !== 'snapshot' && bytes + entry.c.length > MAX_BYTES) return said('This journal is full.', site, 413);
    }
    if (!next || !(await store.append(id, entry, now + TTL))) {
      // Stale: returns the entries the writer has not seen.
      return json({ entries: await store.read(id, Math.min(entry.seq, journal.last + 1)) }, site, 409);
    }
    wake.wake(id);
    return json({ seq: entry.seq }, site, 201);
  }

  if (req.method === 'GET') {
    const after = url.searchParams.get('after');
    const from = url.searchParams.get('from');
    let start = journal.snapshot;
    if (after !== null) {
      const n = Number(after);
      if (!whole(n)) return said('Bad request', site, 400);
      start = n + 1;
      if (url.searchParams.get('wait') === '1' && journal.last <= n) {
        // Starts waiting before it looks again, so an entry that arrives in between is not missed.
        const woken = wake.wait(id, WAIT_MS);
        if (((await store.journal(id))?.last ?? 0) <= n) await woken;
      }
    } else if (from !== null) {
      const n = Number(from);
      if (!whole(n) || n < 1) return said('Bad request', site, 400);
      start = n;
    }
    // Reading extends the expiry, written at most once a day.
    if (journal.exp - now < TTL - 86_400_000) await store.touch(id, now + TTL);
    const fresh = after !== null ? await store.journal(id) : journal;
    const entries = await store.read(id, start);
    return json({ last: fresh?.last ?? journal.last, snapshot: fresh?.snapshot ?? journal.snapshot, entries }, site);
  }
  return gone(site);
}

/** The rows in SQLite. `counter` keeps the daily counts, which on Cloudflare are in D1. */
export class SqlStore implements Store {
  private db: SQL;
  private counter: Counter;
  constructor(db: SQL, counter: Counter) {
    this.db = db;
    this.counter = counter;
  }
  count(h: string, day: number) {
    return this.counter.count(h, day);
  }
  async journal(id: string) {
    return (await this.db.prepare('SELECT id, verifier, exp, last, snapshot, bytes FROM journals WHERE id = ?').bind(id).first<Journal>()) ?? null;
  }
  // The entry and the row are written in one transaction, each under the same condition. The entry goes first, while
  // the row still meets it.
  async make(j: Journal, first: Entry) {
    const [, row] = await this.db.batch([
      this.db.prepare('INSERT INTO entries (id, seq, kind, iv, c) SELECT ?, 1, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM journals WHERE id = ?)').bind(j.id, first.kind, first.iv, first.c, j.id),
      this.db.prepare('INSERT OR IGNORE INTO journals (id, verifier, exp, last, snapshot, bytes) VALUES (?, ?, ?, 1, 1, ?)').bind(j.id, j.verifier, j.exp, first.c.length),
    ]);
    return row.meta.changes === 1;
  }
  async append(id: string, e: Entry, exp: number) {
    const [, row] = await this.db.batch([
      this.db.prepare('INSERT INTO entries (id, seq, kind, iv, c) SELECT id, ?, ?, ?, ? FROM journals WHERE id = ? AND last = ?').bind(e.seq, e.kind, e.iv, e.c, id, e.seq - 1),
      this.db
        .prepare("UPDATE journals SET last = ?, snapshot = CASE WHEN ? = 'snapshot' THEN ? ELSE snapshot END, bytes = bytes + ?, exp = ? WHERE id = ? AND last = ?")
        .bind(e.seq, e.kind, e.seq, e.c.length, exp, id, e.seq - 1),
    ]);
    return row.meta.changes === 1;
  }
  async trim(id: string) {
    const covered = 'id = ? AND seq < (SELECT snapshot FROM journals WHERE id = ?)';
    await this.db.batch([
      this.db.prepare(`UPDATE journals SET bytes = bytes - (SELECT COALESCE(SUM(LENGTH(c)), 0) FROM entries WHERE ${covered}) WHERE id = ?`).bind(id, id, id),
      this.db.prepare(`DELETE FROM entries WHERE ${covered}`).bind(id, id),
    ]);
  }
  async read(id: string, from: number) {
    return (await this.db.prepare('SELECT seq, kind, iv, c FROM entries WHERE id = ? AND seq >= ? ORDER BY seq').bind(id, from).all<Entry>()).results;
  }
  async touch(id: string, exp: number) {
    await this.db.prepare('UPDATE journals SET exp = ? WHERE id = ?').bind(exp, id).run();
  }
  async sweep(now: number) {
    await this.db.batch([this.db.prepare('DELETE FROM entries WHERE id IN (SELECT id FROM journals WHERE exp < ?)').bind(now), this.db.prepare('DELETE FROM journals WHERE exp < ?').bind(now)]);
  }
}
