/**
 * A person's index of documents, kept in sync across their devices (backends/README.md, "Sync, over the journal"). It
 * is a journal whose every entry is the whole index: for each document its shared address (kit/share/multiparty.ts),
 * app, name and date. The person gives the store's address to each other device by hand. The server holds only
 * ciphertext.
 */
import { Journal, journalAddress, newSecret, openEntry, parseAddress, writerKeys, type Keys } from './journal.ts';
import { newShared } from './multiparty.ts';

/** A document in the index. */
export interface Kept {
  /** The document's journal id, the same on every device. */
  id: string;
  /** A writer's or a reader's address (kit/share/journal.ts journalAddress). */
  address: string;
  app: string;
  title: string;
  /** When it was last added, renamed or made, ms since the epoch. */
  at: number;
}
/** An entry's content: the whole index, who wrote it and when. */
interface Index {
  by: string;
  at: number;
  documents: Kept[];
}

/** An open store. */
export class SyncStore {
  readonly address: string;
  private journal: Journal;
  private keys: Keys;
  private by: string;
  private seq = 0;
  private documents: Kept[] = [];
  private watchers = new Set<(documents: Kept[]) => void>();
  private stop = new AbortController();
  private closed = false;
  private following = false;
  private constructor(address: string, service: string, keys: Keys, by: string) {
    this.address = address;
    this.journal = new Journal(service, keys);
    this.keys = keys;
    this.by = by;
  }

  /** Makes a store at `service` with an empty index. Keep its address, and give it to the next device. */
  static async make(service: string, by: string): Promise<SyncStore> {
    const secret = newSecret();
    const keys = await writerKeys(secret);
    const store = new SyncStore(journalAddress(service, keys.id, { secret }), service, keys, by);
    await store.journal.make({ by, at: Date.now(), documents: [] } satisfies Index);
    store.seq = 1;
    return store;
  }
  /** Opens a store at its address. Null for an address that is not a journal's. */
  static async open(address: string, by: string): Promise<SyncStore | null> {
    const at = await parseAddress(address);
    if (!at) return null;
    const store = new SyncStore(address, at.service, at.keys, by);
    await store.read();
    return store;
  }

  /** The documents, newest first. */
  list(): Kept[] {
    return [...this.documents].sort((a, b) => b.at - a.at);
  }
  /** Reads the latest index. */
  private async read(): Promise<void> {
    const got = await this.journal.read();
    const last = got.entries.at(-1);
    const index = last ? await openEntry<Index>(this.keys, last) : null;
    if (!index || !Array.isArray(index.documents)) throw new Error('the store does not open');
    this.documents = index.documents.filter((k) => k && typeof k.id === 'string' && typeof k.address === 'string');
    this.seq = last!.seq;
  }
  /** Writes the index changed by `change`. If another device wrote first, reads its index and changes that. */
  private async write(change: (documents: Kept[]) => Kept[]): Promise<void> {
    for (let tries = 0; tries < 8; tries++) {
      const documents = change(this.documents);
      const r = await this.journal.append(this.seq + 1, 'snapshot', { by: this.by, at: Date.now(), documents } satisfies Index);
      if ('seq' in r) {
        this.documents = documents;
        this.seq = r.seq;
        return;
      }
      await this.read();
    }
    throw new Error('the store is being written from elsewhere; try again');
  }
  /** Adds a document, or replaces the one with the same id. */
  add(kept: Omit<Kept, 'at'>): Promise<void> {
    return this.write((docs) => [...docs.filter((d) => d.id !== kept.id), { ...kept, at: Date.now() }]);
  }
  /** Removes a document from the index. Its journal stays, for others who have its address, until it expires. */
  remove(id: string): Promise<void> {
    return this.write((docs) => docs.filter((d) => d.id !== id));
  }
  rename(id: string, title: string): Promise<void> {
    return this.write((docs) => docs.map((d) => (d.id === id ? { ...d, title, at: Date.now() } : d)));
  }
  /** Makes a new shared document of `app` with `text`, and adds its writer's address here. */
  async create(service: string, app: string, text: string, title: string): Promise<Kept> {
    const { address } = await newShared(service, app, text, this.by);
    const id = (await parseAddress(address))!.id;
    await this.add({ id, address, app, title });
    return this.documents.find((d) => d.id === id)!;
  }
  /** Calls `fn` with the documents when another device writes the index. Returns a function that stops it. */
  watch(fn: (documents: Kept[]) => void): () => void {
    this.watchers.add(fn);
    if (!this.following) void this.follow().finally(() => (this.following = false));
    return () => void this.watchers.delete(fn);
  }
  private async follow(): Promise<void> {
    this.following = true;
    let pause = 1000;
    while (!this.closed && this.watchers.size) {
      try {
        const got = await this.journal.poll(this.seq, this.stop.signal);
        pause = 1000;
        if (got.last > this.seq) {
          await this.read();
          for (const fn of this.watchers) fn(this.list());
        }
      } catch {
        if (this.closed) return;
        await new Promise((r) => setTimeout(r, pause));
        pause = Math.min(pause * 2, 30_000);
      }
    }
  }
  close(): void {
    this.closed = true;
    this.stop.abort();
  }
}
