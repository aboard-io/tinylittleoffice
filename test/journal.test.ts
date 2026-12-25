// The journal backend (backends/journal/journal.ts), which keeps encrypted entries in order without being able to read
// them: creating, writing with a token at the next seq, reading from the latest snapshot, long polls, refusals, and the
// SQLite statements that both platforms use. Also the client (src/kit/share/journal.ts) against the handler, a document
// shared by two writers and a reader (multiparty.ts), its history, and a person's store (sync.ts).
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import { handle, MAX_BYTES, MAX_ENTRY, SCHEMA, SqlStore, TTL, WAIT_MS, waiters, type Entry, type Store } from '../backends/journal/journal.ts';
import { sqlite } from '../backends/node/sqlite.ts';
import type { SQL } from '../backends/tinier/d1.ts';
import { Journal, journalAddress, newSecret, openEntry, PAD, parseAddress, readerAddressOf, readerKeys, sealEntry, verifierOf, writerKeys } from '../src/kit/share/journal.ts';
import { newShared, openShared, SNAPSHOT_EVERY, textAt, versions } from '../src/kit/share/multiparty.ts';
import { SyncStore } from '../src/kit/share/sync.ts';
import { fromBase64Url } from '../src/kit/core/codec.ts';
import { applyAll, parse, write, type Op } from '../src/doc/index.ts';
import { JournalMemStore as MemStore } from './memstore.ts';

const KEY = 'a-key-for-the-tests';
const NOW = 1_700_000_000_000;
const SITE = 'https://tinylittleoffice.com';
const SERVICE = 'https://journal.test/';
const nobody = waiters();

const req = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://journal.test${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4', origin: SITE, ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
/** A writer's keys and its encrypted entries, as a page makes them, against the handler with a store. */
async function writer(secret = newSecret()) {
  const keys = await writerKeys(secret);
  const bearer = { authorization: `Bearer ${keys.token}` };
  const entry = (seq: number, kind: 'ops' | 'snapshot', content: unknown) => sealEntry(keys, seq, kind, content);
  return { keys, secret, bearer, entry, path: `/j/${keys.id}` };
}
const made = async (store: Store, now = NOW) => {
  const w = await writer();
  const first = await w.entry(1, 'snapshot', { by: 'ann', at: now, app: 'write', text: 'Hello.\n' });
  const res = await handle(req('PUT', w.path, { verifier: await verifierOf(w.keys.token), entry: first }), store, KEY, now, SITE, nobody);
  expect(res.status).toBe(201);
  return { ...w, first };
};

test('a journal starts with a snapshot at seq 1 and is written at the next seq', async () => {
  const store = new MemStore();
  const w = await made(store);
  expect(store.journals.get(w.keys.id)).toMatchObject({ last: 1, snapshot: 1, exp: NOW + TTL, verifier: await verifierOf(w.keys.token) });
  const second = await w.entry(2, 'ops', { by: 'ann', at: NOW, client: 'c1', ops: [{ op: 'head', key: 'title', value: 'T' }] });
  expect((await handle(req('POST', w.path, second), store, KEY, NOW, SITE, nobody)).status).toBe(401);
  expect((await handle(req('POST', w.path, second, { authorization: 'Bearer ' + 'x'.repeat(43) }), store, KEY, NOW, SITE, nobody)).status).toBe(401);
  const ok = await handle(req('POST', w.path, second, w.bearer), store, KEY, NOW + 1, SITE, nobody);
  expect(ok.status).toBe(201);
  expect(await ok.json()).toEqual({ seq: 2 });
  // If the seq is taken, the write is refused and the newer entries are returned. If the seq is past the next one, the
  // writer has entries that the journal lacks, and none are returned.
  for (const seq of [2, 1, 5]) {
    const stale = await handle(req('POST', w.path, { ...second, seq }, w.bearer), store, KEY, NOW + 2, SITE, nobody);
    expect(stale.status, String(seq)).toBe(409);
    expect(((await stale.json()) as { entries: Entry[] }).entries.map((e) => e.seq)).toEqual(seq === 1 ? [1, 2] : seq === 2 ? [2] : []);
  }
  expect(store.journals.get(w.keys.id)!.last).toBe(2);
  // Reading: from the latest snapshot by default, from a seq, or after a seq.
  const all = (await (await handle(req('GET', w.path), store, KEY, NOW + 3, SITE, nobody)).json()) as { last: number; snapshot: number; entries: Entry[] };
  expect(all).toMatchObject({ last: 2, snapshot: 1 });
  expect(all.entries.map((e) => [e.seq, e.kind])).toEqual([
    [1, 'snapshot'],
    [2, 'ops'],
  ]);
  expect(((await (await handle(req('GET', `${w.path}?from=2`), store, KEY, NOW, SITE, nobody)).json()) as { entries: Entry[] }).entries.map((e) => e.seq)).toEqual([2]);
  expect(((await (await handle(req('GET', `${w.path}?after=2`), store, KEY, NOW, SITE, nobody)).json()) as { entries: Entry[] }).entries).toEqual([]);
  // After a snapshot is appended, reading starts there.
  const snap = await w.entry(3, 'snapshot', { by: 'ann', at: NOW, app: 'write', text: '---\ntitle: T\n---\nHello.\n' });
  expect((await handle(req('POST', w.path, snap, w.bearer), store, KEY, NOW, SITE, nobody)).status).toBe(201);
  const from3 = (await (await handle(req('GET', w.path), store, KEY, NOW, SITE, nobody)).json()) as { snapshot: number; entries: Entry[] };
  expect(from3.snapshot).toBe(3);
  expect(from3.entries.map((e) => e.seq)).toEqual([3]);
  // A read keeps the journal for another year, but the row is updated at most once a day.
  expect(store.journals.get(w.keys.id)!.exp).toBe(NOW + TTL);
  await handle(req('GET', w.path), store, KEY, NOW + 2 * 86_400_000, SITE, nobody);
  expect(store.journals.get(w.keys.id)!.exp).toBe(NOW + 2 * 86_400_000 + TTL);
});

test('a long poll answers when an entry comes or its time is up', async () => {
  const store = new MemStore();
  const wake = waiters();
  const w = await made(store);
  const held = handle(req('GET', `${w.path}?after=1&wait=1`), store, KEY, NOW, SITE, wake);
  let answered = false;
  void held.then(() => (answered = true));
  await new Promise((r) => setTimeout(r, 30));
  expect(answered).toBe(false);
  const e2 = await w.entry(2, 'ops', { by: 'ann', at: NOW, client: 'c1', ops: [] });
  await handle(req('POST', w.path, e2, w.bearer), store, KEY, NOW, SITE, wake);
  const got = (await (await held).json()) as { last: number; entries: Entry[] };
  expect(got.last).toBe(2);
  expect(got.entries.map((e) => e.seq)).toEqual([2]);
  // With no entry the wait ends by itself, after a short time in this test.
  const t = Date.now();
  const timed = waiters();
  await timed.wait('x', 20);
  expect(Date.now() - t).toBeGreaterThanOrEqual(15);
  expect(WAIT_MS).toBe(25_000);
});

test('an entry that comes while a long poll reads the journal answers it at once', async () => {
  // The database is slow: its answer is still on its way when the entry is written, so the wake-up comes before the
  // poll starts to wait.
  const store = new (class extends MemStore {
    async journal(id: string) {
      const j = await super.journal(id);
      await new Promise((r) => setTimeout(r, 20));
      return j;
    }
  })();
  const wake = waiters();
  const w = await made(store);
  const e2 = await w.entry(2, 'ops', { by: 'ann', at: NOW, client: 'c1', ops: [] });
  const held = handle(req('GET', `${w.path}?after=1&wait=1`), store, KEY, NOW, SITE, wake);
  await store.append(w.keys.id, e2, NOW + TTL);
  wake.wake(w.keys.id);
  const got = (await (await held).json()) as { last: number; entries: Entry[] };
  expect(got.last).toBe(2);
  expect(got.entries.map((e) => e.seq)).toEqual([2]);
});

test('on Cloudflare (wrangler, locally) the Worker does the same', async () => {
  const server = createTestHarness({
    root: fileURLToPath(new URL('..', import.meta.url)),
    workers: [{ configPath: 'backends/cloudflare/journal/wrangler.jsonc', secrets: { BRAKE_KEY: KEY } }],
  });
  try {
    const { url } = await server.listen();
    const { DB } = await server.getWorker<{ DB: SQL }>().getEnv();
    await DB.prepare(readFileSync(new URL('../backends/tinier/migrations/0002_brakes.sql', import.meta.url), 'utf8'))
      .bind()
      .run();
    const journal = new Journal(url.href, await writerKeys(newSecret()));
    const ops = (by: string) => ({ by, at: NOW, client: by, ops: [] });
    // Requested before it exists: nothing there, and it can be made afterwards.
    await expect(journal.read()).rejects.toThrow();
    await journal.make({ by: 'ann', at: NOW, app: 'write', text: 'Hello.\n' });
    await expect(journal.make({ by: 'ann', at: NOW, app: 'write', text: 'Again.\n' })).rejects.toThrow(/there already/);
    const held = journal.poll(1);
    expect(await journal.append(2, 'ops', ops('ann'))).toEqual({ seq: 2 });
    expect((await held).entries.map((e) => e.seq)).toEqual([2]);
    const at3 = await Promise.all(['a', 'b', 'c', 'd'].map((by) => journal.append(3, 'ops', ops(by))));
    expect(at3.filter((r) => 'seq' in r)).toEqual([{ seq: 3 }]);
    expect(await journal.append(4, 'snapshot', { by: 'ann', at: NOW, app: 'write', text: 'Whole.\n' })).toEqual({ seq: 4 });
    expect(await journal.read()).toMatchObject({ last: 4, snapshot: 4, entries: [{ seq: 4, kind: 'snapshot' }] });
    expect((await journal.read(1)).entries.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(await DB.prepare('SELECT n FROM brakes').bind().first()).toEqual({ n: 2 });
  } finally {
    await server.close();
  }
}, 60_000);

test('invalid bodies, sizes, ids, origins and paths are refused', async () => {
  const store = new MemStore();
  const w = await writer();
  const first = await w.entry(1, 'snapshot', { app: 'write', text: '' });
  const verifier = await verifierOf(w.keys.token);
  const put = (body: unknown, headers = {}) => handle(req('PUT', w.path, body, headers), store, KEY, NOW, SITE, nobody);
  expect((await put('not json')).status).toBe(400);
  expect((await put({ verifier, entry: { ...first, seq: 2 } })).status).toBe(400);
  expect((await put({ verifier, entry: { ...first, kind: 'ops' } })).status).toBe(400);
  expect((await put({ verifier: 'short', entry: first })).status).toBe(400);
  expect((await put({ verifier, entry: { ...first, iv: 'tooshort' } })).status).toBe(400);
  expect((await put({ verifier, entry: { ...first, c: 'A'.repeat(MAX_ENTRY + 1) } })).status).toBe(400);
  expect((await put({ verifier, entry: first }, { 'content-type': 'text/plain' })).status).toBe(400);
  expect((await put({ verifier, entry: first }, { origin: 'https://evil.example' })).status).toBe(400);
  expect(store.journals.size).toBe(0);
  expect(store.brakes.size).toBe(0);
  expect((await put({ verifier, entry: first })).status).toBe(201);
  expect((await put({ verifier, entry: first })).status).toBe(409);
  for (const path of ['/j/short', '/j/' + 'x'.repeat(23), '/', '/api', `/j/${w.keys.id}/more`]) expect((await handle(req('GET', path), store, KEY, NOW, SITE, nobody)).status, path).toBe(404);
  expect((await handle(req('DELETE', w.path), store, KEY, NOW, SITE, nobody)).status).toBe(404);
  // Anyone with the id can read, because the content is encrypted. Only the site's page may use the answer, which is
  // marked noindex.
  const read = await handle(req('GET', w.path, undefined, { origin: 'https://evil.example' }), store, KEY, NOW, SITE, nobody);
  expect(read.status).toBe(200);
  expect(read.headers.get('x-robots-tag')).toBe('noindex');
  expect(read.headers.get('access-control-allow-origin')).toBe(SITE);
  expect(read.headers.get('cache-control')).toBe('no-store');
  // A journal at MAX_BYTES takes no more entries.
  store.journals.get(w.keys.id)!.bytes = MAX_BYTES - 10;
  const big = await w.entry(2, 'ops', { ops: [], pad: 'x'.repeat(500) });
  expect((await handle(req('POST', w.path, big, w.bearer), store, KEY, NOW, SITE, nobody)).status).toBe(413);
  // After its time it is gone, and the sweep deletes it.
  store.journals.get(w.keys.id)!.exp = NOW - 1;
  expect((await handle(req('GET', w.path), store, KEY, NOW, SITE, nobody)).status).toBe(404);
  await store.sweep(NOW);
  expect(store.journals.size).toBe(0);
  // The preflight for a page that sends a token and JSON.
  const pre = await handle(req('OPTIONS', w.path), store, KEY, NOW, SITE, nobody);
  expect(pre.status).toBe(204);
  expect(pre.headers.get('access-control-allow-headers')).toBe('authorization, content-type');
});

test('one address can make a hundred journals each UTC day, with no limit on reads', async () => {
  const store = new MemStore();
  for (let i = 0; i < 100; i++) expect((await made(store)).keys.id).toBeTruthy();
  const w = await writer();
  const res = await handle(req('PUT', w.path, { verifier: await verifierOf(w.keys.token), entry: await w.entry(1, 'snapshot', {}) }), store, KEY, NOW, SITE, nobody);
  expect(res.status).toBe(429);
  expect(res.headers.get('retry-after')).toMatch(/^\d+$/);
  expect(store.journals.size).toBe(100);
  expect([...store.brakes.values()][0].n).toBe(101);
});

test('the SQLite rows: created, appended at the next seq, read, touched, swept', async () => {
  const db = new DatabaseSync(':memory:');
  for (const s of SCHEMA.split(';')) if (s.trim()) db.exec(s);
  const brakes = new MemStore();
  const store = new SqlStore(sqlite(db), brakes);
  const w = await made(store);
  const row = await store.journal(w.keys.id);
  expect(row).toMatchObject({ id: w.keys.id, last: 1, snapshot: 1, exp: NOW + TTL });
  const e2 = await w.entry(2, 'ops', { ops: [] });
  const e3 = await w.entry(3, 'ops', { ops: [] });
  expect(await store.append(w.keys.id, e3, NOW)).toBe(false);
  expect(await store.append(w.keys.id, e2, NOW + 5)).toBe(true);
  expect(await store.append(w.keys.id, e2, NOW + 5)).toBe(false);
  expect(await store.append(w.keys.id, e3, NOW + 6)).toBe(true);
  expect((await store.read(w.keys.id, 2)).map((e) => e.seq)).toEqual([2, 3]);
  expect((await store.journal(w.keys.id))!).toMatchObject({ last: 3, exp: NOW + 6, bytes: w.first.c.length + e2.c.length + e3.c.length });
  await store.touch(w.keys.id, NOW + 100);
  expect((await store.journal(w.keys.id))!.exp).toBe(NOW + 100);
  await store.sweep(NOW + 101);
  expect(await store.journal(w.keys.id)).toBeNull();
  expect(await store.read(w.keys.id, 1)).toEqual([]);
  // The whole handler with this store too.
  const again = await made(store, NOW + 200);
  expect((await (await handle(req('GET', again.path), store, KEY, NOW + 200, SITE, nobody)).json()) as object).toMatchObject({ last: 1, snapshot: 1 });
});

test('a secret gives the id, the read key and the token, and the read key no token', async () => {
  const secret = newSecret();
  expect(secret).toMatch(/^[A-Za-z0-9_~-]{43}$/);
  const w = await writerKeys(secret);
  const r = await readerKeys(w.read);
  expect(r.id).toBe(w.id);
  expect(r.token).toBeUndefined();
  expect(w.id).toMatch(/^[A-Za-z0-9_~-]{22}$/);
  expect(w.token).toMatch(/^[A-Za-z0-9_~-]{43}$/);
  expect(w.read).not.toBe(secret);
  expect(w.token).not.toBe(w.read);
  // The server keeps only a hash of the token, the verifier.
  const verifier = await verifierOf(w.token);
  expect(verifier).toMatch(/^[A-Za-z0-9_~-]{43}$/);
  expect(verifier).not.toBe(w.token);
  // Addresses.
  const writing = journalAddress(SERVICE, w.id, { secret });
  const reading = journalAddress(SERVICE, w.id, { read: w.read });
  expect(writing).toBe(`${SERVICE}j/${w.id}#w${secret}`);
  expect((await parseAddress(writing))!.keys.token).toBe(w.token);
  expect((await parseAddress(reading))!.keys.token).toBeUndefined();
  expect((await parseAddress(reading))!.id).toBe(w.id);
  expect(await readerAddressOf(writing)).toBe(reading);
  expect(await readerAddressOf(reading)).toBe(reading);
  // An address whose id does not match its key is refused.
  expect(await parseAddress(journalAddress(SERVICE, 'x'.repeat(22), { secret }))).toBeNull();
  expect(await readerAddressOf(journalAddress(SERVICE, 'x'.repeat(22), { secret }))).toBeNull();
  expect(await parseAddress('https://journal.test/j/short#w' + secret)).toBeNull();
  expect(await parseAddress('')).toBeNull();
});

test('an entry opens only at its own place, and its length is padded', async () => {
  const w = await writerKeys(newSecret());
  const r = await readerKeys(w.read);
  const content = { by: 'ann', at: 1, client: 'c', ops: [{ op: 'head', key: 'title', value: 'T' }] };
  const e = await sealEntry(w, 7, 'ops', content);
  expect(e).toMatchObject({ seq: 7, kind: 'ops' });
  expect(fromBase64Url(e.iv)).toHaveLength(12);
  expect((fromBase64Url(e.c).length - 16) % PAD).toBe(0);
  expect(await openEntry(w, e)).toEqual(content);
  expect(await openEntry(r, e)).toEqual(content);
  // It does not open at another place, under another journal's key, or if damaged.
  expect(await openEntry(w, { ...e, seq: 8 })).toBeNull();
  expect(await openEntry(w, { ...e, kind: 'snapshot' })).toBeNull();
  expect(await openEntry(await writerKeys(newSecret()), e)).toBeNull();
  expect(await openEntry(w, { ...e, c: e.c.slice(0, -2) + 'AA' })).toBeNull();
  // The same content encrypted twice differs (a new IV), and long content is padded to the next multiple.
  const again = await sealEntry(w, 7, 'ops', content);
  expect(again.c).not.toBe(e.c);
  const long = await sealEntry(w, 1, 'snapshot', { text: 'x'.repeat(PAD * 3) });
  expect((fromBase64Url(long.c).length - 16) % PAD).toBe(0);
  expect(fromBase64Url(long.c).length - 16).toBeGreaterThan(PAD * 3);
});

/**
 * Takes the place of the service: `handle` answers the client's fetches with `store`, as requests from the site's page.
 */
function served(store: Store, wake = waiters()) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const r = new Request(input, init);
    r.headers.set('cf-connecting-ip', '9.9.9.9');
    r.headers.set('origin', SITE);
    return handle(r, store, KEY, Date.now(), SITE, wake);
  }) as typeof fetch;
  return () => void (globalThis.fetch = real);
}

test('the client makes, appends, handles a stale seq, reads and polls', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const secret = newSecret();
    const w = new Journal(SERVICE, await writerKeys(secret));
    await w.make({ by: 'ann', at: 1, app: 'write', text: 'Hello.\n' });
    expect(await w.append(2, 'ops', { by: 'ann', at: 2, client: 'a', ops: [] })).toEqual({ seq: 2 });
    // A second writer that is behind gets what it missed.
    const other = new Journal(SERVICE, await writerKeys(secret));
    const stale = await other.append(2, 'ops', { by: 'bob', at: 3, client: 'b', ops: [] });
    expect('entries' in stale && stale.entries.map((e) => e.seq)).toEqual([2]);
    expect(await other.append(3, 'ops', { by: 'bob', at: 3, client: 'b', ops: [] })).toEqual({ seq: 3 });
    const read = await w.read();
    expect(read.last).toBe(3);
    expect(read.entries.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect((await w.read(3)).entries.map((e) => e.seq)).toEqual([3]);
    // A reader's address polls and is answered when the writer appends.
    const reader = new Journal(SERVICE, await readerKeys((await writerKeys(secret)).read));
    const polled = reader.poll(3);
    await new Promise((r) => setTimeout(r, 20));
    expect(await w.append(4, 'snapshot', { by: 'ann', at: 4, app: 'write', text: 'Hello.\n' })).toEqual({ seq: 4 });
    expect((await polled).entries.map((e) => e.seq)).toEqual([4]);
    await expect(reader.append(5, 'ops', {})).rejects.toThrow(/reader/);
    await expect(new Journal(SERVICE, await writerKeys(newSecret())).read()).rejects.toMatchObject({ status: 404 });
  } finally {
    done();
  }
});

const until = async (what: () => boolean, ms = 3000, said = 'never happened') => {
  const t = Date.now();
  while (!what()) {
    if (Date.now() - t > ms) throw new Error(said);
    await new Promise((r) => setTimeout(r, 5));
  }
};
const insert = (at: number, from: number, text: string): Op => ({ op: 'text', at, from, to: from, runs: [{ t: text }] });

test("two writers' changes at the same time end in one document for all", async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address, reader } = await newShared(SERVICE, 'write', 'One.\n\nTwo.\n', 'ann');
    expect(address).toMatch(/^https:\/\/journal\.test\/j\/[A-Za-z0-9_~-]{22}#w[A-Za-z0-9_~-]{43}$/);
    const a = (await openShared(address, 'ann'))!;
    const b = (await openShared(address, 'bob'))!;
    const r = (await openShared(reader, 'eve'))!;
    expect(a).toMatchObject({ app: 'write', text: 'One.\n\nTwo.\n', writes: true, seq: 1 });
    expect(r.writes).toBe(false);
    // Each side's document as its editor would have it: its own ops when made, the other's when received.
    const docs = { a: parse(a.text), b: parse(b.text), r: parse(r.text) };
    a.onRemote((ops) => (docs.a = applyAll(docs.a, ops)));
    b.onRemote((ops) => (docs.b = applyAll(docs.b, ops)));
    r.onRemote((ops) => (docs.r = applyAll(docs.r, ops)));
    const resets: string[] = [];
    for (const s of [a, b, r]) s.onReset((t) => resets.push(t));
    // At the same time, ann types at the end of the first paragraph and bob at the end of the second.
    const mine = [insert(0, 4, ' A')];
    const theirs = [insert(1, 4, ' B')];
    docs.a = applyAll(docs.a, mine);
    docs.b = applyAll(docs.b, theirs);
    a.changed(mine);
    b.changed(theirs);
    const settled = 'One. A\n\nTwo. B\n';
    await until(() => write(docs.a) === settled && write(docs.b) === settled && write(docs.r) === settled);
    expect(resets).toEqual([]);
    expect(store.journals.values().next().value!.last).toBe(3);
    // The journal's document is the same, and its history has the author of each entry, in order.
    expect(await textAt(address, 3)).toBe(settled);
    expect(await textAt(address, 2)).toMatch(/^One\. A\n\nTwo\.\n$|^One\.\n\nTwo\. B\n$/);
    expect((await versions(reader))!.map((v) => [v.seq, v.by, v.kind])).toEqual([
      [1, 'ann', 'snapshot'],
      [2, expect.any(String), 'ops'],
      [3, expect.any(String), 'ops'],
    ]);
    // A reader's changes are not written, and an address that is not a journal's does not open.
    r.changed([insert(0, 0, 'x')]);
    await new Promise((t) => setTimeout(t, 30));
    expect(store.journals.values().next().value!.last).toBe(3);
    expect(await openShared('https://journal.test/j/nothing#wx', 'eve')).toBeNull();
    expect(await versions('nothing')).toBeNull();
    for (const s of [a, b, r]) s.close();
  } finally {
    done();
  }
});

test('a change that was not taken is sent again, also when the page closes', async () => {
  const store = new MemStore();
  const done = served(store);
  const through = globalThis.fetch;
  let down = false;
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    if (down && init?.method === 'POST') throw new TypeError('Failed to fetch');
    return through(input, init);
  }) as typeof fetch;
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    const told: string[] = [];
    a.onStatus((s) => told.push(s));
    expect(a.status).toBe('saved');
    down = true;
    a.changed([insert(0, 0, 'last words')]);
    await until(() => a.status === 'failed');
    down = false;
    await until(() => a.status === 'saved', 5000, 'never sent again');
    expect(told).toEqual(['saving', 'failed', 'saving', 'saved']);
    expect(await textAt(address, a.seq)).toBe('last words.\n');
    a.changed([insert(0, 0, 'and ')]);
    await a.close();
    expect(a.status).toBe('saved');
    const b = (await openShared(address, 'bob'))!;
    expect(b.text).toBe('and last words.\n');
    await b.close();
  } finally {
    done();
  }
});

test('changes that are too long for one entry are sent in several', async () => {
  const store = new MemStore();
  const done = served(store);
  const through = globalThis.fetch;
  let down = true;
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    if (down && init?.method === 'POST') throw new TypeError('Failed to fetch');
    return through(input, init);
  }) as typeof fetch;
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    for (let i = 0; i < 500; i++) a.changed([insert(0, 0, 'x'.repeat(1000))]);
    await until(() => a.status === 'failed');
    down = false;
    await until(() => a.status === 'saved', 8000, 'never sent');
    expect(a.seq).toBeGreaterThan(3);
    expect(await textAt(address, a.seq)).toBe(`${'x'.repeat(500_000)}.\n`);
    await a.close();
  } finally {
    done();
  }
}, 20_000);

test('a writer makes a snapshot every SNAPSHOT_EVERY entries, and a bad replica is reset', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    // One change at a time, each confirmed before the next, because changes made while one is being sent share an
    // entry.
    for (let i = 0; i < SNAPSHOT_EVERY; i++) {
      a.changed([insert(0, i, 'x')]);
      await until(() => a.seq >= i + 2, 3000, `change ${i} never taken: seq ${a.seq}`);
    }
    const id = store.journals.keys().next().value!;
    await until(() => store.journals.get(id)!.last > SNAPSHOT_EVERY + 1, 3000, `no snapshot: last ${store.journals.get(id)!.last}`);
    expect(store.journals.get(id)!.snapshot).toBe(SNAPSHOT_EVERY + 2);
    expect(
      store.entries
        .get(id)!
        .filter((e) => e.kind === 'snapshot')
        .map((e) => e.seq),
    ).toEqual([1, SNAPSHOT_EVERY + 2]);
    // A person who opens it now reads from the snapshot and has the same document.
    const b = (await openShared(address, 'bob'))!;
    expect(b.text).toBe('x'.repeat(SNAPSHOT_EVERY) + '.\n');
    expect(b.seq).toBe(SNAPSHOT_EVERY + 2);
    // An entry whose ops do not apply (to a block that does not exist) is skipped by all replicas.
    const resets: string[] = [];
    b.onReset((t) => resets.push(t));
    const w = new Journal(SERVICE, (await parseAddress(address))!.keys);
    const bad: Op = { op: 'text', at: 9, from: 0, to: 0, runs: [] };
    expect(await w.append(SNAPSHOT_EVERY + 3, 'ops', { by: 'mallory', at: 0, client: 'm', ops: [bad] })).toEqual({ seq: SNAPSHOT_EVERY + 3 });
    await until(() => b.seq === SNAPSHOT_EVERY + 3, 3000, 'the entry never reached bob');
    expect(resets).toEqual([]);
    expect(await textAt(address, SNAPSHOT_EVERY + 3)).toBe('x'.repeat(SNAPSHOT_EVERY) + '.\n');
    // A writer whose own op would not apply is out of step with the journal, so it is reset and nothing is written.
    const own: string[] = [];
    a.onReset((t) => own.push(t));
    a.changed([bad]);
    await until(() => own.length > 0, 3000, 'the writer was never reset');
    expect(own[0]).toBe('x'.repeat(SNAPSHOT_EVERY) + '.\n');
    expect(a.status).toBe('dropped');
    expect(store.journals.get(id)!.last).toBe(SNAPSHOT_EVERY + 3);
    a.close();
    b.close();
  } finally {
    done();
  }
}, 30_000);

test("a person's store opens on another device and shows changes from both", async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const laptop = await SyncStore.make(SERVICE, 'ann');
    expect(laptop.address).toMatch(/^https:\/\/journal\.test\/j\/[A-Za-z0-9_~-]{22}#w[A-Za-z0-9_~-]{43}$/);
    expect(laptop.list()).toEqual([]);
    const note = await laptop.create(SERVICE, 'write', 'A note.\n', 'Note');
    expect(note).toMatchObject({ app: 'write', title: 'Note' });
    expect(note.address).toContain(`/j/${note.id}#w`);
    // The phone is given the address: it has the same index and gets the laptop's changes.
    const phone = (await SyncStore.open(laptop.address, 'ann'))!;
    expect(phone.list().map((d) => d.title)).toEqual(['Note']);
    const heard: string[][] = [];
    const stop = phone.watch((docs) => heard.push(docs.map((d) => d.title)));
    await laptop.rename(note.id, 'A note');
    await until(() => heard.length > 0);
    expect(heard[0]).toEqual(['A note']);
    // A document shared with ann is added to her store by its address. The phone writes too, and the laptop's next
    // write merges and does not overwrite.
    const theirs = await newShared(SERVICE, 'sheet', 'A | B\n--- | ---\n1 | 2\n', 'bob');
    await phone.add({ id: (await parseAddress(theirs.address))!.id, address: theirs.address, app: 'sheet', title: 'Bob’s sheet' });
    await laptop.remove(note.id);
    expect(laptop.list().map((d) => d.title)).toEqual(['Bob’s sheet']);
    await until(() => heard.at(-1)?.length === 1 && heard.at(-1)![0] === 'Bob’s sheet');
    // The document opens like any shared document.
    expect((await openShared(theirs.address, 'ann'))!.app).toBe('sheet');
    stop();
    phone.close();
    laptop.close();
    expect(await SyncStore.open('https://journal.test/j/nope#wx', 'ann')).toBeNull();
  } finally {
    done();
  }
});

test('a full journal drops what its latest snapshot covers, and goes on; its history then starts at that snapshot', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const late = (await openShared(address, 'late'))!;
    const a = (await openShared(address, 'ann'))!;
    const id = store.journals.keys().next().value!;
    a.changed([insert(0, 0, 'a')]);
    await until(() => a.seq === 2 && a.status === 'saved');
    // Full, with no snapshot but the first: the writer appends one, and its change after it.
    store.journals.get(id)!.bytes = MAX_BYTES;
    a.changed([insert(0, 0, 'b')]);
    await until(() => a.seq === 4 && a.status === 'saved', 3000, 'never taken');
    expect(store.entries.get(id)!.map((e) => [e.seq, e.kind])).toEqual([
      [3, 'snapshot'],
      [4, 'ops'],
    ]);
    // A page that had read up to an entry now gone takes the document again; the history says nothing of what is gone.
    const reset: string[] = [];
    late.onReset((t) => reset.push(t));
    await until(() => reset.length > 0);
    expect(reset).toEqual(['ba.\n']);
    expect((await versions(address))!.map((v) => v.seq)).toEqual([3, 4]);
    expect(await textAt(address, 2)).toBeNull();
    expect(await textAt(address, 3)).toBe('a.\n');
    expect(await textAt(address, 4)).toBe('ba.\n');
    await a.close();
    await late.close();
  } finally {
    done();
  }
});

test('a person’s store never fills: its older indexes go when the journal has no more room', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const mine = await SyncStore.make(SERVICE, 'ann');
    for (let i = 0; i < 150; i++) await mine.add({ id: String(i), address: 'x'.repeat(1600), app: 'write', title: `Note ${i}` });
    const id = store.journals.keys().next().value!;
    for (let i = 0; i < 40; i++) await mine.rename('0', `Name ${i}`);
    // The real limit, a little ahead.
    store.journals.get(id)!.bytes += MAX_BYTES;
    const there = store.entries.get(id)!.length;
    await mine.rename('0', 'Last name');
    await mine.remove('1');
    expect(store.entries.get(id)!.length).toBeLessThan(there);
    expect((await SyncStore.open(mine.address, 'ann'))!.list().map((d) => d.title)).toEqual(expect.arrayContaining(['Last name', 'Note 149']));
    expect(mine.list()).toHaveLength(149);
  } finally {
    done();
  }
}, 30_000);

test('others’ changes that come before anyone listens are told to the first who does, in order; a reset too', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    const b = (await openShared(address, 'bob'))!;
    for (const [i, c] of ['x', 'y', 'z'].entries()) {
      b.changed([insert(0, i, c)]);
      await until(() => b.seq === i + 2);
    }
    await new Promise((r) => setTimeout(r, 30));
    let doc = parse(a.text);
    a.onRemote((ops) => (doc = applyAll(doc, ops)));
    await until(() => write(doc) === 'xyz.\n', 1000, `never told: ${write(doc)}`);
    const c = (await openShared(address, 'cy'))!;
    const w = new Journal(SERVICE, (await parseAddress(address))!.keys);
    await w.append(5, 'snapshot', { by: 'mallory', at: 0, app: 'write', text: 'Other.\n' });
    await new Promise((r) => setTimeout(r, 30));
    const resets: string[] = [];
    c.onReset((t) => resets.push(t));
    await until(() => resets.length > 0);
    expect(resets).toEqual(['Other.\n']);
    for (const s of [a, b, c]) await s.close();
  } finally {
    done();
  }
});

test('one change past what an entry holds goes in several that make the same document, in any script, and what follows it goes too', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    let doc = parse(a.text);
    const change = async (op: Op) => {
      doc = applyAll(doc, [op]);
      a.changed([op]);
      await until(() => a.status !== 'saving', 30_000);
      expect(a.status).toBe('saved');
    };
    const paste = 'word '.repeat(60_000).trim();
    await change({ op: 'splice', at: 1, n: 0, blocks: [{ k: 'p', runs: [{ t: paste }] }] });
    await change({ op: 'splice', at: 0, n: 1, blocks: [{ k: 'h', level: 1, runs: [{ t: 'Small' }] }] });
    // Three bytes a character, and marks across the cuts.
    const han = [{ t: '漢字かな'.repeat(20_000), b: true as const }, { t: '😀 '.repeat(20_000) + 'end' }];
    await change({ op: 'text', at: 1, from: 4, to: 9, runs: han });
    await change({ op: 'splice', at: 0, n: 2, blocks: Array.from({ length: 300 }, (_, i) => ({ k: 'p', runs: [{ t: `${i} ${'é'.repeat(400)}` }] })) });
    expect((await textAt(address, a.seq)) === write(doc)).toBe(true);
    // A sheet's rows, with a formula and a lock.
    const rows = Array.from({ length: 5000 }, (_, i) => [`Row ${i} of a long table of them`, i ? String(i) : '=SUM(B2:B5000)']);
    const cols = [
      { name: 'A', type: 'text' as const },
      { name: 'B', type: 'number' as const },
    ];
    await change({ op: 'splice', at: 0, n: 300, blocks: [{ k: 'table', cols, rows, a: { kv: { lock: 'A1:A9' } } }] });
    await change({ op: 'cells', at: 0, r: 0, c: 0, values: rows.map((r) => [`${r[0]} again`]) });
    expect((await openShared(address, 'bob'))!.text === write(doc)).toBe(true);
    for (const e of [...store.entries.values()][0]) expect(e.c.length).toBeLessThanOrEqual(MAX_ENTRY);
    await a.close();
  } finally {
    done();
  }
}, 60_000);

test('an entry left before the first snapshot does not hide the history', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    for (let n = 0; n < SNAPSHOT_EVERY; n++) {
      a.changed([insert(0, 0, 'x')]);
      await until(() => a.status === 'saved' && a.seq >= n + 2);
    }
    await a.close();
    const [entries] = store.entries.values();
    const snapshot = entries.filter((e) => e.kind === 'snapshot').at(-1)!.seq;
    expect(snapshot).toBeGreaterThan(2);
    entries.splice(0, snapshot - 2);
    expect(entries[0]).toMatchObject({ seq: snapshot - 1, kind: 'ops' });
    expect((await versions(address))![0].seq).toBe(snapshot);
    expect(await textAt(address, snapshot)).toBe(`${'x'.repeat(SNAPSHOT_EVERY)}.\n`);
  } finally {
    done();
  }
});

test('changes wait while the journal is full and the document is too long for a snapshot', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    a.changed([insert(0, 0, 'k'.repeat(180_000))]);
    await until(() => a.status === 'saved');
    a.changed([insert(0, 0, 'm'.repeat(150_000))]);
    await until(() => a.status === 'saved');
    const row = [...store.journals.values()][0];
    row.bytes = MAX_BYTES;
    a.changed([insert(0, 0, 'one ')]);
    await until(() => a.status === 'failed');
    row.bytes = 0;
    await until(() => a.status === 'saved');
    expect(await textAt(address, a.seq)).toMatch(/^one m/);
    await a.close();
  } finally {
    done();
  }
});

test('a change no entry can hold is dropped and said so: the status, the document as the journal has it; the next change is taken', async () => {
  const store = new MemStore();
  const done = served(store);
  try {
    const { address } = await newShared(SERVICE, 'write', '.\n', 'ann');
    const a = (await openShared(address, 'ann'))!;
    const told: string[] = [];
    a.onStatus((s) => told.push(s));
    const resets: string[] = [];
    a.onReset((t) => resets.push(t));
    a.changed([{ op: 'splice', at: 0, n: 0, blocks: [{ k: 'fence', lang: '', body: 'x'.repeat(400_000) }] }]);
    await until(() => resets.length > 0);
    expect(resets).toEqual(['.\n']);
    await until(() => told.length === 2);
    expect(told).toEqual(['saving', 'dropped']);
    a.changed([insert(0, 0, 'on')]);
    await until(() => a.status === 'saved');
    expect(await textAt(address, a.seq)).toBe('on.\n');
    await a.close();
  } finally {
    done();
  }
});
