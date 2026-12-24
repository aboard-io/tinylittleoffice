/** Links, cards and daily counts in SQLite: Cloudflare's D1, or any other through `sqliteAs`. The tables are in backends/tinier/migrations/. */
import { DAILY, dayOf } from './brake.ts';
import type { Card } from '../cards/cards.ts';
import type { Link, Store } from './tinier.ts';

type Value = string | number | Uint8Array;
interface Bound {
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
  all<T>(): Promise<{ results: T[] }>;
}
/** The calls of D1 the stores use. */
export interface SQL {
  prepare(query: string): { bind(...values: Value[]): Bound };
  /** Runs the statements in order as one transaction. */
  batch(statements: Bound[]): Promise<{ meta: { changes: number } }[]>;
}

/**
 * Gives a synchronous SQLite (node's, a Durable Object's) D1's calls. `exec` runs a statement and returns its rows;
 * `atomically` runs a function in a transaction.
 */
export function sqliteAs(exec: (query: string, values: Value[]) => unknown[], atomically: <T>(run: () => T) => T): SQL {
  type Now = Bound & { now(): { meta: { changes: number } } };
  return {
    prepare: (query) => ({
      bind: (...values): Now => {
        // changes() counts rows. A Durable Object's rowsWritten counts index rows too.
        const now = () => (exec(query, values), { meta: { changes: (exec('SELECT changes() AS n', [])[0] as { n: number }).n } });
        return { now, run: async () => now(), first: async <T>() => (exec(query, values)[0] as T | undefined) ?? null, all: async <T>() => ({ results: exec(query, values) as T[] }) };
      },
    }),
    batch: async (statements) => atomically(() => (statements as Now[]).map((s) => s.now())),
  };
}

export class D1Store implements Store {
  private db: SQL;
  constructor(db: SQL) {
    this.db = db;
  }
  async get(id: string) {
    return (await this.db.prepare('SELECT c, iv, exp FROM links WHERE id = ?').bind(id).first<Link>()) ?? null;
  }
  async put(id: string, { c, iv, exp }: Link) {
    const r = await this.db.prepare('INSERT OR IGNORE INTO links (id, c, iv, exp) VALUES (?, ?, ?, ?)').bind(id, c, iv, exp).run();
    return r.meta.changes === 1;
  }
  async drop(id: string) {
    await this.db.prepare('DELETE FROM links WHERE id = ?').bind(id).run();
  }
  /** One statement, so two requests at once are both counted. At the limit nothing is written. */
  async count(h: string, day: number) {
    const row = await this.db
      .prepare('INSERT INTO brakes (h, n, day) VALUES (?, 1, ?) ON CONFLICT (h) DO UPDATE SET n = n + 1 WHERE brakes.n < ? RETURNING n')
      .bind(h, day, DAILY)
      .first<{ n: number }>();
    return row?.n ?? DAILY + 1;
  }
  async card(id: string) {
    return (await this.db.prepare('SELECT app, title, text, exp FROM cards WHERE id = ?').bind(id).first<Card>()) ?? null;
  }
  /** D1 returns a BLOB as an array of bytes, node's SQLite as a Uint8Array. */
  async cardPng(id: string) {
    const row = await this.db.prepare('SELECT png, exp FROM cards WHERE id = ?').bind(id).first<{ png: ArrayLike<number> | ArrayBuffer; exp: number }>();
    return row ? { png: new Uint8Array(row.png as ArrayLike<number>), exp: row.exp } : null;
  }
  async putCard(id: string, { app, title, text, png, exp }: Card & { png: Uint8Array }) {
    const r = await this.db.prepare('INSERT OR IGNORE INTO cards (id, app, title, text, png, exp) VALUES (?, ?, ?, ?, ?, ?)').bind(id, app, title, text, png, exp).run();
    return r.meta.changes === 1;
  }
  async sweep(now: number) {
    const today = dayOf(now);
    await this.db.prepare('DELETE FROM links WHERE exp < ?').bind(now).run();
    await this.db.prepare('DELETE FROM cards WHERE exp < ?').bind(now).run();
    await this.db
      .prepare('DELETE FROM brakes WHERE day NOT IN (?, ?)')
      .bind(today, today - 1)
      .run();
  }
}
