/**
 * Every service's rows in Postgres: the links, the cards and the daily counts (tinier/tinier.ts Store) and the journals
 * (journal/journal.ts Store), one class for both. The host brings the client: anything whose `query(text, params)`
 * answers `{rows}`, as node-postgres's Client and Pool do, so there is no package here.
 *
 * Each method is one statement, and a statement is a transaction: no BEGIN is sent, which a pool would give to one
 * connection and the next statement to another, so any pool, pgbouncer in any mode and the drivers over HTTP all serve.
 * What must be written together (a journal's row and its entry) is written by one statement in two parts, the second
 * reading what the first returned. Two writers at one seq meet at the journal's row: the second waits for the first,
 * looks again (READ COMMITTED, Postgres's default) and finds the seq taken.
 */
import { DAILY, dayOf } from '../tinier/brake.ts';
import type { Card } from '../cards/cards.ts';
import type { Entry, Journal, Store as JournalStore } from '../journal/journal.ts';
import type { Link, Store as LinkStore } from '../tinier/tinier.ts';

export interface Client {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * The tables, made where they are not: one statement, so all of them or none, and one process at a time (the lock), so
 * several may start at once. A time is ms since the epoch, past an INTEGER's reach. An entry goes with its journal.
 */
const SCHEMA = `DO $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('tinylittleoffice'));
  CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, c TEXT NOT NULL, iv TEXT NOT NULL, exp BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS links_exp ON links (exp);
  CREATE TABLE IF NOT EXISTS brakes (h TEXT PRIMARY KEY, n INTEGER NOT NULL, day INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, app TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, png BYTEA NOT NULL, exp BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS cards_exp ON cards (exp);
  CREATE TABLE IF NOT EXISTS journals (id TEXT PRIMARY KEY, verifier TEXT NOT NULL, exp BIGINT NOT NULL, last BIGINT NOT NULL, snapshot BIGINT NOT NULL, bytes BIGINT NOT NULL);
  CREATE INDEX IF NOT EXISTS journals_exp ON journals (exp);
  CREATE TABLE IF NOT EXISTS entries (id TEXT NOT NULL REFERENCES journals ON DELETE CASCADE, seq BIGINT NOT NULL, kind TEXT NOT NULL, iv TEXT NOT NULL, c TEXT NOT NULL, PRIMARY KEY (id, seq));
END $$`;

/** The stores over `db`, its tables made. */
export async function postgres(db: Client): Promise<PgStore> {
  await db.query(SCHEMA);
  return new PgStore(db);
}

/** A row's BIGINTs as numbers: a client hands them back as strings, since one could pass 2^53; none here does. */
const numbers = <T>(row: Record<string, unknown> | undefined, ...names: (keyof T & string)[]) => (row ? ({ ...row, ...Object.fromEntries(names.map((n) => [n, Number(row[n])])) } as T) : null);

class PgStore implements LinkStore, JournalStore {
  private db: Client;
  constructor(db: Client) {
    this.db = db;
  }
  private async rows(text: string, ...params: unknown[]) {
    return (await this.db.query(text, params)).rows;
  }

  async get(id: string) {
    return numbers<Link>((await this.rows('SELECT c, iv, exp FROM links WHERE id = $1', id))[0], 'exp');
  }
  async put(id: string, { c, iv, exp }: Link) {
    return (await this.rows('INSERT INTO links (id, c, iv, exp) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING id', id, c, iv, exp)).length === 1;
  }
  async drop(id: string) {
    await this.rows('DELETE FROM links WHERE id = $1', id);
  }
  async count(h: string, day: number) {
    const [row] = await this.rows('INSERT INTO brakes (h, n, day) VALUES ($1, 1, $2) ON CONFLICT (h) DO UPDATE SET n = brakes.n + 1 WHERE brakes.n < $3 RETURNING n', h, day, DAILY);
    return row ? Number(row.n) : DAILY + 1;
  }
  async card(id: string) {
    return numbers<Card>((await this.rows('SELECT app, title, text, exp FROM cards WHERE id = $1', id))[0], 'exp');
  }
  async cardPng(id: string) {
    const [row] = await this.rows('SELECT png, exp FROM cards WHERE id = $1', id);
    return row ? { png: new Uint8Array(row.png as Uint8Array), exp: Number(row.exp) } : null;
  }
  async putCard(id: string, { app, title, text, png, exp }: Card & { png: Uint8Array }) {
    const made = await this.rows('INSERT INTO cards (id, app, title, text, png, exp) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id', id, app, title, text, png, exp);
    return made.length === 1;
  }

  async journal(id: string) {
    return numbers<Journal>((await this.rows('SELECT id, verifier, exp, last, snapshot, bytes FROM journals WHERE id = $1', id))[0], 'exp', 'last', 'snapshot', 'bytes');
  }
  async make(j: Journal, first: Entry) {
    const made = await this.rows(
      `WITH made AS (INSERT INTO journals (id, verifier, exp, last, snapshot, bytes) VALUES ($1, $2, $3, 1, 1, $4) ON CONFLICT DO NOTHING RETURNING id)
       INSERT INTO entries (id, seq, kind, iv, c) SELECT id, 1, $5::text, $6::text, $7::text FROM made RETURNING id`,
      ...[j.id, j.verifier, j.exp, first.c.length, first.kind, first.iv, first.c],
    );
    return made.length === 1;
  }
  async append(id: string, e: Entry, exp: number) {
    const appended = await this.rows(
      `WITH moved AS (
         UPDATE journals SET last = $2::bigint, snapshot = CASE WHEN $3::text = 'snapshot' THEN $2::bigint ELSE snapshot END, bytes = bytes + $6::bigint, exp = $7
         WHERE id = $1 AND last = $2::bigint - 1 RETURNING id)
       INSERT INTO entries (id, seq, kind, iv, c) SELECT id, $2::bigint, $3::text, $4::text, $5::text FROM moved RETURNING id`,
      ...[id, e.seq, e.kind, e.iv, e.c, e.c.length, exp],
    );
    return appended.length === 1;
  }
  async read(id: string, from: number) {
    return (await this.rows('SELECT seq, kind, iv, c FROM entries WHERE id = $1 AND seq >= $2 ORDER BY seq', id, from)).map((row) => numbers<Entry>(row, 'seq')!);
  }
  async touch(id: string, exp: number) {
    await this.rows('UPDATE journals SET exp = $2 WHERE id = $1', id, exp);
  }

  /** Both services' sweep: every link, card and journal past its time, and the counts of every day but today and yesterday. */
  async sweep(now: number) {
    await this.rows(
      `WITH l AS (DELETE FROM links WHERE exp < $1), c AS (DELETE FROM cards WHERE exp < $1), b AS (DELETE FROM brakes WHERE day < $2 OR day > $2 + 1)
       DELETE FROM journals WHERE exp < $1`,
      now,
      dayOf(now) - 1,
    );
  }
}
