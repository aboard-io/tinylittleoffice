// What tinier.ts, cards.ts and journal.ts need from a store, tested on each kind: Maps (the model), node's SQLite,
// Cloudflare's D1 as wrangler runs it locally, and Postgres (test/postgres.ts). After that, random operations must give
// the same answers as the Maps. To test another kind of store, add a line to STORES.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { writeSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { createTestHarness } from 'wrangler';
import { CARD_PNG_MAX } from '../backends/cards/cards.ts';
import { MAX_ENTRY, SCHEMA, SqlStore, type Entry, type Journal, type Store as JournalStore } from '../backends/journal/journal.ts';
import { migrate, sqlite } from '../backends/node/sqlite.ts';
import { postgres } from '../backends/postgres/postgres.ts';
import { DAILY, dayOf, DAY_MS } from '../backends/tinier/brake.ts';
import { D1Store, type SQL } from '../backends/tinier/d1.ts';
import type { Store as LinkStore } from '../backends/tinier/tinier.ts';
import { JournalMemStore } from './memstore.ts';
import { postgresBin, startPostgres } from './postgres.ts';

/** The two stores over one empty database. */
interface Rows {
  links: LinkStore;
  journals: JournalStore;
}
interface Kind {
  name: string;
  /** Returns a new empty database each time it is called, and a function to call afterwards. */
  start(): Promise<{ empty(): Promise<Rows>; stop(): Promise<unknown> | void }>;
  /** The number of runs of the model, by the store's speed. */
  runs: number;
  /** Maps accept anything. A database refuses a row with a missing column, which is the failure used below. */
  refuses?: false;
}
const TABLES = ['entries', 'journals', 'cards', 'links', 'brakes'];
const overSql = (db: SQL): Rows => {
  const links = new D1Store(db);
  return { links, journals: new SqlStore(db, links) };
};

const BIN = postgresBin();
const STORES: Kind[] = [
  {
    name: 'Maps',
    runs: 20,
    refuses: false,
    start: async () => ({
      empty: async () => {
        const store = new JournalMemStore();
        return { links: store, journals: store };
      },
      stop() {},
    }),
  },
  {
    name: 'node:sqlite',
    runs: 200,
    start: async () => ({
      empty: async () => {
        const db = migrate(new DatabaseSync(':memory:'));
        db.exec(SCHEMA);
        return overSql(sqlite(db));
      },
      stop() {},
    }),
  },
  {
    name: 'D1',
    runs: 10,
    start: async () => {
      const server = createTestHarness({
        root: fileURLToPath(new URL('..', import.meta.url)),
        workers: [{ configPath: 'backends/cloudflare/tinier/wrangler.jsonc', secrets: { BRAKE_KEY: 'k' } }],
      });
      await server.listen();
      const worker = server.getWorker<{ DB: SQL }>();
      await worker.applyD1Migrations('DB' as never);
      const { DB } = await worker.getEnv();
      for (const s of SCHEMA.split(';')) if (s.trim()) await DB.prepare(s).bind().run();
      const empty = async () => {
        for (const t of TABLES) await DB.prepare(`DELETE FROM ${t}`).bind().run();
        return overSql(DB);
      };
      return { empty, stop: () => server.close() };
    },
  },
];
if (BIN)
  STORES.push({
    name: 'Postgres',
    runs: 100,
    start: async () => {
      const db = await startPostgres(BIN);
      // As when several processes start at once on an empty database.
      const [store] = await Promise.all([postgres(db), postgres(db), postgres(db)]);
      const empty = async () => {
        await db.query(`TRUNCATE ${TABLES.join(', ')}`);
        return { links: store, journals: store };
      };
      return { empty, stop: () => db.end() };
    },
  });
else {
  const missing = 'POSTGRES WAS NOT TESTED: no initdb on the path, in PG_BIN or in /usr/lib/postgresql (apt-get install postgresql)';
  if (process.env.PG_REQUIRED) throw new Error(missing);
  // Written to the terminal directly, because some reporters hide the console output of a file that passes.
  writeSync(2, `\n*** ${missing} ***\n`);
  test.skip(missing, () => {});
}

const NOW = 1_800_000_000_000;
const TODAY = dayOf(NOW);
const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);
const entry = (seq: number, c = `c${seq}`, kind: Entry['kind'] = seq === 1 ? 'snapshot' : 'ops'): Entry => ({ seq, kind, iv: 'i'.repeat(16), c });
const journal = (id: string, exp = NOW, verifier = 'v'): Journal => ({ id, verifier, exp, last: 1, snapshot: 1, bytes: 2 });

// D1 answers through workerd, which takes some milliseconds for each statement, and more on a loaded machine.
describe.each(STORES)('$name', { timeout: 60_000 }, ({ start, runs, refuses }) => {
  let db: Awaited<ReturnType<Kind['start']>>;
  let links: LinkStore;
  let journals: JournalStore;
  beforeAll(async () => {
    db = await start();
  }, 90_000);
  beforeEach(async () => ({ links, journals } = await db.empty()), 60_000);
  afterAll(() => db?.stop());

  /** A journal's row must agree with its entries: they have all seqs from 1 to its last, and their sizes add up. */
  const whole = async (id: string) => {
    const row = await journals.journal(id);
    const entries = await journals.read(id, 1);
    expect(entries.map((e) => e.seq)).toEqual(range(row?.last ?? 0));
    if (row) expect(row.bytes).toBe(entries.reduce((n, e) => n + e.c.length, 0));
    return { row, entries };
  };

  test('a link is kept unchanged, its id is not reused, and a deleted one is null', async () => {
    const link = { c: 'abc~_', iv: 'iv', exp: NOW };
    expect(await links.get('aaaaaaa')).toBeNull();
    expect(await links.put('aaaaaaa', link)).toBe(true);
    expect(await links.put('aaaaaaa', { ...link, c: 'other' })).toBe(false);
    expect(await links.get('aaaaaaa')).toEqual(link);
    expect(await links.get('AAAAAAA')).toBeNull();
    // Ten at once with the same id: one is kept.
    expect((await Promise.all(range(10).map((i) => links.put('bbbbbbb', { ...link, c: `c${i}` })))).filter(Boolean)).toHaveLength(1);
    await links.drop('aaaaaaa');
    await links.drop('aaaaaaa');
    expect(await links.get('aaaaaaa')).toBeNull();
  });

  test('a card keeps its text and its picture byte for byte, up to the largest size', async () => {
    const card = { app: 'deck', title: 'Ünï “q” ‘’ 日本 \u{1F600} \\ $1 ?', text: '', exp: NOW };
    const png = Uint8Array.from({ length: CARD_PNG_MAX }, (_, i) => (i * 7 + (i >> 8)) % 256);
    expect(await links.putCard('c1', { ...card, png })).toBe(true);
    expect(await links.putCard('c1', { ...card, title: 'Other', png: new Uint8Array(3) })).toBe(false);
    expect(await links.card('c1')).toEqual(card);
    const back = (await links.cardPng('c1'))!;
    expect(back.exp).toBe(NOW);
    expect(back.png).toBeInstanceOf(Uint8Array);
    expect(Buffer.compare(back.png, png)).toBe(0);
    expect(await links.putCard('c2', { ...card, png: new Uint8Array() })).toBe(true);
    expect((await links.cardPng('c2'))!.png).toHaveLength(0);
    expect(await links.card('c3')).toBeNull();
    expect(await links.cardPng('c3')).toBeNull();
  });

  test('the daily limit counts requests made at once exactly', async () => {
    const counts = await Promise.all(range(DAILY + 30).map(() => links.count('h', TODAY)));
    expect(counts.filter((n) => n <= DAILY).sort((a, b) => a - b)).toEqual(range(DAILY));
    expect(await links.count('h', TODAY)).toBeGreaterThan(DAILY);
    expect(await journals.count('h', TODAY)).toBeGreaterThan(DAILY);
    expect(await links.count('another', TODAY)).toBe(1);
  });

  test('the sweep deletes what has expired and keeps the counts of two days', async () => {
    for (const [id, exp] of Object.entries({ past: NOW - 1, now: NOW, later: NOW + 1 })) {
      await links.put(id, { c: 'c', iv: 'iv', exp });
      await links.putCard(id, { app: 'a', title: 't', text: 'x', png: new Uint8Array(1), exp });
      await journals.make(journal(id, exp), entry(1));
      await journals.append(id, entry(2), exp);
    }
    for (const day of [TODAY - 2, TODAY - 1, TODAY, TODAY + 1]) await links.count(`day${day - TODAY}`, day);
    await links.sweep(NOW);
    await journals.sweep(NOW);
    for (const id of ['past', 'now', 'later']) {
      const there = id !== 'past';
      expect([!!(await links.get(id)), !!(await links.card(id)), !!(await links.cardPng(id)), !!(await whole(id)).row], id).toEqual([there, there, there, there]);
    }
    for (const [day, n] of Object.entries({ '-2': 1, '-1': 2, 0: 2, 1: 1 })) expect(await links.count(`day${day}`, TODAY), day).toBe(n);
    // An id that was swept is free again, and nothing of its old content comes back.
    expect(await journals.make(journal('past'), entry(1, 'new'))).toBe(true);
    expect((await whole('past')).entries).toEqual([entry(1, 'new')]);
  });

  test('of many journals made at once with one id, one is made', async () => {
    const made = await Promise.all(range(10).map((i) => journals.make(journal('j', NOW + i, `v${i}`), entry(1, 'c'.repeat(i)))));
    expect(made.filter(Boolean)).toHaveLength(1);
    const i = made.indexOf(true) + 1;
    const { row, entries } = await whole('j');
    expect(row).toEqual({ id: 'j', verifier: `v${i}`, exp: NOW + i, last: 1, snapshot: 1, bytes: i });
    expect(entries).toEqual([entry(1, 'c'.repeat(i))]);
    expect(await journals.journal('k')).toBeNull();
  });

  test('an entry is appended only at the next seq of an existing journal', async () => {
    await journals.make(journal('j'), entry(1));
    for (const seq of [0, 1, 3, 2 ** 53 - 1]) expect(await journals.append('j', entry(seq), NOW + 9), String(seq)).toBe(false);
    expect(await journals.append('k', entry(2), NOW + 9)).toBe(false);
    expect((await journals.journal('j'))!.exp).toBe(NOW);
    expect(await journals.append('j', entry(2), NOW + 1)).toBe(true);
    expect(await journals.append('j', entry(3, 'whole', 'snapshot'), NOW + 2)).toBe(true);
    expect(await journals.append('j', entry(4, 'x'.repeat(MAX_ENTRY)), NOW + 3)).toBe(true);
    expect((await whole('j')).row).toMatchObject({ last: 4, snapshot: 3, exp: NOW + 3 });
    expect(await journals.read('j', 3)).toEqual([entry(3, 'whole', 'snapshot'), entry(4, 'x'.repeat(MAX_ENTRY))]);
    expect(await journals.read('j', 2 ** 53)).toEqual([]);
    expect(await journals.read('k', 1)).toEqual([]);
    await journals.touch('j', NOW + 50);
    await journals.touch('k', NOW + 50);
    expect((await journals.journal('j'))!.exp).toBe(NOW + 50);
    expect(await journals.journal('k')).toBeNull();
  });

  test('a trim removes what the latest snapshot covers, and the next seq stays', async () => {
    await journals.make(journal('j'), entry(1));
    await journals.make(journal('k'), entry(1));
    await journals.append('j', entry(2, 'covered'), NOW);
    await journals.trim('j');
    expect((await whole('j')).row).toMatchObject({ last: 2, snapshot: 1 });
    await journals.append('j', entry(3, 'whole', 'snapshot'), NOW + 1);
    await journals.append('j', entry(4, 'after'), NOW + 2);
    await Promise.all([journals.trim('j'), journals.trim('j')]);
    await journals.trim('nothing');
    const kept = [entry(3, 'whole', 'snapshot'), entry(4, 'after')];
    expect(await journals.read('j', 1)).toEqual(kept);
    expect(await journals.journal('j')).toEqual({ ...journal('j', NOW + 2), last: 4, snapshot: 3, bytes: 10 });
    expect(await journals.append('j', entry(4), NOW)).toBe(false);
    expect(await journals.append('j', entry(5), NOW)).toBe(true);
    expect((await whole('k')).row).toMatchObject({ last: 1 });
  });

  test('a trim while others write: the size stays that of the entries there', async () => {
    await journals.make(journal('j'), entry(1));
    for (const round of range(Math.min(runs, 40))) {
      const { last } = (await journals.journal('j'))!;
      await Promise.all([journals.trim('j'), journals.append('j', entry(last + 1, 'x'.repeat(round), round % 3 ? 'ops' : 'snapshot'), NOW), journals.trim('j')]);
      const row = (await journals.journal('j'))!;
      const entries = await journals.read('j', 1);
      expect(row).toMatchObject({ last: last + 1, bytes: entries.reduce((n, e) => n + e.c.length, 0) });
      expect(entries.at(-1)!.seq).toBe(last + 1);
      expect(entries[0].seq).toBeLessThanOrEqual(row.snapshot);
    }
  });

  test('with many writers at one seq, one entry is appended', async () => {
    await journals.make(journal('j'), entry(1));
    for (const seq of range(5, 2)) {
      const won = await Promise.all(range(12).map((w) => journals.append('j', entry(seq, `by${w}`), NOW)));
      expect(won.filter(Boolean)).toHaveLength(1);
      expect(await journals.read('j', seq)).toEqual([entry(seq, `by${won.indexOf(true) + 1}`)]);
    }
    // Writers who retry until they succeed: each entry is there once.
    const all = range(4).flatMap((w) => range(3).map((n) => `w${w}n${n}`));
    const writer = async (w: number) => {
      for (const n of range(3)) while (!(await journals.append('j', entry((await journals.journal('j'))!.last + 1, `w${w}n${n}`), NOW)));
    };
    await Promise.all(range(4).map(writer));
    expect(
      (await whole('j')).entries
        .slice(6)
        .map((e) => e.c)
        .sort(),
    ).toEqual(all.sort());
  });

  test.skipIf(refuses === false)('all or nothing: an entry the database refuses leaves its journal as it was, and one it refuses at the making leaves none', async () => {
    const refused = (seq: number) => ({ ...entry(seq), iv: null as unknown as string });
    await expect(journals.make(journal('j'), refused(1))).rejects.toThrow(/null/i);
    expect(await journals.journal('j')).toBeNull();
    expect(await journals.make(journal('j'), entry(1))).toBe(true);
    await expect(journals.append('j', refused(2), NOW + 9)).rejects.toThrow(/null/i);
    expect((await whole('j')).row).toMatchObject({ last: 1, exp: NOW });
    expect(await journals.append('j', entry(2), NOW + 9)).toBe(true);
    await whole('j');
  });

  test('after a sweep during writes, a journal has its entries or is gone with them', async () => {
    for (const round of range(runs)) {
      const id = `j${round}`;
      await journals.make(journal(id, NOW - 1), entry(1));
      await Promise.all([journals.append(id, entry(2), round % 2 ? NOW - 1 : NOW + 1), journals.sweep(NOW), journals.touch(id, NOW + 1), journals.append(id, entry(2), NOW - 1), journals.sweep(NOW)]);
      await whole(id);
    }
  });

  /** Random operations on a few ids must give the same answers here as on the Maps. */
  test('random operations give the same answers as on the Maps', async () => {
    const id = fc.constantFrom('a', 'b', 'A');
    const at = fc.integer({ min: NOW - 3, max: NOW + 3 });
    const day = fc.integer({ min: TODAY - 3, max: TODAY + 2 });
    // Any Unicode except U+0000, which Postgres text columns refuse and no service sends (readCard in cards.ts).
    const words = fc.string({ unit: 'binary', maxLength: 12 }).map((s) => s.replaceAll('\0', ''));
    const some = fc.record({ seq: fc.integer({ min: 1, max: 6 }), kind: fc.constantFrom('ops' as const, 'snapshot' as const), iv: words, c: words });
    type Op = (r: Rows) => Promise<unknown>;
    const op: fc.Arbitrary<{ said: string; run: Op }> = fc.oneof(
      ...(
        [
          fc.tuple(id, words, words, at).map(
            ([i, c, iv, exp]) =>
              (r) =>
                r.links.put(i, { c, iv, exp }),
          ),
          id.map((i) => (r) => r.links.get(i)),
          id.map((i) => (r) => r.links.drop(i)),
          fc.tuple(id, day).map(
            ([h, d]) =>
              (r) =>
                r.links.count(h, d),
          ),
          fc.tuple(id, words, words, fc.uint8Array({ maxLength: 40 }), at).map(
            ([i, title, text, png, exp]) =>
              (r) =>
                r.links.putCard(i, { app: 'write', title, text, png, exp }),
          ),
          id.map((i) => (r) => r.links.card(i)),
          id.map((i) => async (r) => r.links.cardPng(i)),
          fc.tuple(id, words, some, at).map(
            ([i, v, e, exp]) =>
              (r) =>
                r.journals.make(journal(i, exp, v), { ...e, seq: 1 }),
          ),
          // Mostly the next seq, so that journals grow.
          fc.tuple(id, some, at, fc.boolean()).map(
            ([i, e, exp, next]) =>
              async (r) =>
                r.journals.append(i, next ? { ...e, seq: ((await r.journals.journal(i))?.last ?? 0) + 1 } : e, exp),
          ),
          id.map((i) => (r) => r.journals.journal(i)),
          id.map((i) => (r) => r.journals.trim(i)),
          fc.tuple(id, fc.integer({ min: 0, max: 6 })).map(
            ([i, from]) =>
              (r) =>
                r.journals.read(i, from),
          ),
          fc.tuple(id, at).map(
            ([i, exp]) =>
              (r) =>
                r.journals.touch(i, exp),
          ),
          fc.tuple(at, fc.constantFrom(0, DAY_MS)).map(
            ([t, on]) =>
              async (r) => (await r.links.sweep(t + on), await r.journals.sweep(t + on)),
          ),
        ] as fc.Arbitrary<Op>[]
      ).map((a) => a.map((run) => ({ said: String(run), run }))),
    );
    await fc.assert(
      fc.asyncProperty(fc.array(op, { maxLength: 40 }), async (ops) => {
        const model = new JournalMemStore();
        const maps = { links: model, journals: model };
        const store = await db.empty();
        for (const { run } of ops) expect(await run(store)).toEqual(await run(maps));
      }),
      { numRuns: runs },
    );
  });
});
