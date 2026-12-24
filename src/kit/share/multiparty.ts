/**
 * A document several people edit at once, over a journal (backends/README.md, "Multiparty, over the journal"; the
 * sync rules are in docs/kernel.md §12). The text is the latest snapshot with the entries after it applied. A writer
 * appends its pending ops as one entry. When the journal answers that the seq is stale, the newer entries are carried
 * over the pending ops (`cross`), given to the editor, and the append is tried again.
 *
 * Every replica skips an entry whose ops do not apply, or that leaves a document its text would not keep. A replica
 * that finds it no longer matches the journal drops its pending ops and loads the document from the journal again (a
 * reset).
 */
import { applyAll, cross, keptDoc, parse, write, type Doc, type Op } from '../../doc/index.ts';
import { random } from './box.ts';
import { Journal, journalAddress, newSecret, openEntry, parseAddress, writerKeys, type Entry, type Kind } from './journal.ts';

/** An ops entry's content. `client` lets a writer recognize its own entries. */
export interface Ops {
  by: string;
  at: number;
  client: string;
  ops: Op[];
}
/** A snapshot entry's content: the app and the whole text. */
export interface Snapshot {
  by: string;
  at: number;
  app: string;
  text: string;
}
/** A writer appends a snapshot after this many entries, so a new reader loads only recent changes. */
export const SNAPSHOT_EVERY = 500;
/** The most characters of ops in one entry. Sealed, they stay under the server's MAX_ENTRY (backends/journal/journal.ts). */
const MOST = 150_000;

/** Whether the journal has every change made here. After `failed` they are sent again until it does. */
export type Status = 'saved' | 'saving' | 'failed';

/** An open shared document. */
export interface Shared {
  readonly app: string;
  /** The text when it was opened. */
  readonly text: string;
  /** False for a reader's address. */
  readonly writes: boolean;
  /** The last seq applied here. */
  readonly seq: number;
  /** Sends the editor's ops. */
  changed(ops: Op[]): void;
  /** Others' ops, already carried over the pending ones, for the editor's applyRemote. */
  onRemote(fn: (ops: Op[]) => void): () => void;
  /** The document was loaded again; the text is the editor's new value. */
  onReset(fn: (text: string) => void): () => void;
  /** A page that closes before this is `saved` loses the changes not yet sent. */
  readonly status: Status;
  onStatus(fn: (status: Status) => void): () => void;
  /** Stops following and tries once more to send what is left. Resolves after that try. */
  close(): Promise<void>;
}

const clientId = () => Array.from(random(6), (b) => b.toString(16).padStart(2, '0')).join('');
/** The document with `ops` applied, or null when they do not apply or the text would not keep the result. */
const applied = (doc: Doc, ops: Op[]): Doc | null => {
  try {
    const next = applyAll(doc, ops);
    keptDoc(next);
    return next;
  } catch {
    return null;
  }
};
const snapshotOf = (v: unknown): Snapshot | null => (v && typeof v === 'object' && typeof (v as Snapshot).text === 'string' && typeof (v as Snapshot).app === 'string' ? (v as Snapshot) : null);
const opsOf = (v: unknown): Ops | null => (v && typeof v === 'object' && Array.isArray((v as Ops).ops) ? (v as Ops) : null);

/** Makes a shared document at `service`, with a snapshot by `by` as its first entry. Returns the writer's address and the reader's. */
export async function newShared(service: string, app: string, text: string, by: string): Promise<{ address: string; reader: string }> {
  const secret = newSecret();
  const keys = await writerKeys(secret);
  await new Journal(service, keys).make({ by, at: Date.now(), app, text } satisfies Snapshot);
  return { address: journalAddress(service, keys.id, { secret }), reader: journalAddress(service, keys.id, { read: keys.read }) };
}

/** Opens a shared document. `by` is the name its changes carry. Null for an address that is not a journal's. */
export async function openShared(address: string, by: string): Promise<Shared | null> {
  const at = await parseAddress(address);
  if (!at) return null;
  const journal = new Journal(at.service, at.keys);
  /** Marks this replica's entries. It changes at each reset, so an entry sent before a reset comes back as someone else's and reaches the editor. */
  let client = clientId();
  let doc: Doc = { head: {}, blocks: [] };
  let app = '';
  let seq = 0;
  let snapshotAt = 0;
  /** Ops applied here and not yet in the journal, in order. */
  let pending: Op[] = [];
  let closed = false;
  const remotes = new Set<(ops: Op[]) => void>();
  const resets = new Set<(text: string) => void>();
  const statuses = new Set<(status: Status) => void>();
  let status: Status = 'saved';
  const now = (next: Status) => {
    if (next === status) return;
    status = next;
    for (const fn of statuses) fn(status);
  };
  /** The next try after a failure, and how long it waits. */
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wait = 1000;
  /** Whether a flush is already queued. It sends everything pending when it runs, so one is enough. */
  let flushing = false;
  const stop = new AbortController();
  /** Runs appends and polls one at a time. */
  let chain: Promise<unknown> = Promise.resolve();
  const serially = <T>(f: () => Promise<T>): Promise<T> => (chain = chain.then(f, f)) as Promise<T>;

  /** Loads the document from the journal: the latest snapshot and what follows. */
  const load = async (): Promise<void> => {
    const got = await journal.read();
    const first = got.entries[0];
    const snap = first && first.kind === 'snapshot' ? snapshotOf(await openEntry(at.keys, first)) : null;
    if (!snap) throw new Error('the journal does not open');
    let d = parse(snap.text);
    for (const e of got.entries.slice(1)) {
      const content = opsOf(await openEntry(at.keys, e));
      if (!content) throw new Error('the journal does not open');
      d = applied(d, content.ops) ?? d;
    }
    doc = d;
    app = snap.app;
    seq = got.last;
    snapshotAt = got.snapshot;
    pending = [];
    client = clientId();
  };
  /** Loads the document again and tells the page. */
  const reset = async (): Promise<void> => {
    await load();
    const text = write(doc);
    for (const fn of resets) fn(text);
  };
  /** Applies the entries past `seq`. Our own were already pending; others' are carried over what is pending. */
  const take = async (entries: Entry[]): Promise<void> => {
    for (const e of entries) {
      if (e.seq <= seq) continue;
      if (e.seq !== seq + 1) return reset();
      if (e.kind === 'snapshot') {
        // A snapshot must match the document here; if not, this replica no longer matches the journal.
        const snap = snapshotOf(await openEntry(at.keys, e));
        if (!snap || snap.text !== write(doc)) return reset();
        seq = e.seq;
        snapshotAt = e.seq;
        continue;
      }
      const content = opsOf(await openEntry(at.keys, e));
      if (!content) return reset();
      const next = applied(doc, content.ops);
      if (content.client === client) {
        // Our own entry, polled before the append's answer arrived.
        if (!next) return reset();
        pending = pending.slice(content.ops.length);
      } else if (next) {
        try {
          const [mine, passed] = cross(pending, content.ops);
          pending = mine;
          for (const fn of remotes) fn(passed);
        } catch {
          return reset();
        }
      }
      doc = next ?? doc;
      seq = e.seq;
    }
  };
  /** The pending ops for one entry: about MOST characters at most, or all of them if the first part does not apply alone. */
  const batch = (): Op[] => {
    let size = 0;
    const n = pending.findIndex((op) => (size += JSON.stringify(op).length) > MOST);
    const some = pending.slice(0, n < 0 ? undefined : Math.max(1, n));
    return applied(doc, some) ? some : pending.slice();
  };
  /** Appends everything pending, again after each stale answer. If the journal does not answer or refuses, tries again later. */
  const flush = (): Promise<void> => {
    flushing = true;
    clearTimeout(retry);
    return serially(async () => {
      flushing = false;
      if (!at.keys.token) return;
      try {
        while (pending.length) {
          now('saving');
          const ops = batch();
          // Ops that do not apply mean this replica no longer matches the journal.
          const next = applied(doc, ops);
          if (!next) {
            await reset();
            break;
          }
          const r = await journal.append(seq + 1, 'ops', { by, at: Date.now(), client, ops } satisfies Ops);
          if ('seq' in r) {
            seq = r.seq;
            pending = pending.slice(ops.length);
            doc = next;
            if (seq - snapshotAt >= SNAPSHOT_EVERY) {
              // A snapshot only makes opening faster, so a failure here loses nothing.
              const s = await journal.append(seq + 1, 'snapshot', { by, at: Date.now(), app, text: write(doc) } satisfies Snapshot).catch(() => null);
              if (s && 'seq' in s) ((seq = s.seq), (snapshotAt = s.seq));
            }
          } else if (r.entries.length) await take(r.entries);
          else await reset();
        }
        wait = 1000;
        now('saved');
      } catch {
        now('failed');
        if (closed) return;
        retry = setTimeout(() => void flush(), wait);
        wait = Math.min(wait * 2, 30_000);
      }
    });
  };
  /** Polls for entries until closed. After a failure it waits longer each time, up to 30 seconds. */
  const follow = async (): Promise<void> => {
    let pause = 1000;
    while (!closed) {
      try {
        const got = await journal.poll(seq, stop.signal);
        pause = 1000;
        if (got.entries.length) await serially(() => take(got.entries));
      } catch {
        if (closed) return;
        await new Promise((r) => setTimeout(r, pause));
        pause = Math.min(pause * 2, 30_000);
      }
    }
  };

  await load();
  const text = write(doc);
  void follow();
  return {
    app,
    text,
    writes: !!at.keys.token,
    get seq() {
      return seq;
    },
    changed(ops) {
      if (closed || !ops.length) return;
      pending = [...pending, ...ops];
      if (at.keys.token && status === 'saved') now('saving');
      if (!flushing) void flush();
    },
    onRemote: (fn) => (remotes.add(fn), () => void remotes.delete(fn)),
    onReset: (fn) => (resets.add(fn), () => void resets.delete(fn)),
    get status() {
      return status;
    },
    onStatus: (fn) => (statuses.add(fn), () => void statuses.delete(fn)),
    close() {
      closed = true;
      stop.abort();
      return flush();
    },
  };
}

/** One entry of a shared document's history. */
export interface Version {
  seq: number;
  by: string;
  at: number;
  kind: Kind;
}
/** Every entry from the first, opened. Null for an address that is not a journal's, or a journal that will not open. */
async function history(address: string): Promise<{ entries: Entry[]; contents: (Ops | Snapshot)[] } | null> {
  const at = await parseAddress(address);
  if (!at) return null;
  const { entries } = await new Journal(at.service, at.keys).read(1);
  const contents: (Ops | Snapshot)[] = [];
  for (const e of entries) {
    const c = e.kind === 'snapshot' ? snapshotOf(await openEntry(at.keys, e)) : opsOf(await openEntry(at.keys, e));
    if (!c) return null;
    contents.push(c);
  }
  return { entries, contents };
}
/** A shared document's history, oldest first. */
export async function versions(address: string): Promise<Version[] | null> {
  const h = await history(address);
  return h && h.entries.map((e, i) => ({ seq: e.seq, by: h.contents[i].by, at: h.contents[i].at, kind: e.kind }));
}
/** The document as it was after the entry at `seq`. */
export async function textAt(address: string, seq: number): Promise<string | null> {
  const h = await history(address);
  if (!h || !h.entries.length || !('text' in h.contents[0])) return null;
  let doc = parse(h.contents[0].text);
  for (const [i, c] of h.contents.entries()) {
    if (h.entries[i].seq > seq) break;
    doc = 'text' in c ? parse(c.text) : (applied(doc, c.ops) ?? doc);
  }
  return write(doc);
}
