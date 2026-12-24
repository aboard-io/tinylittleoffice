/**
 * The stores' SQL interface (backends/tinier/d1.ts) over node:sqlite, so the self-hosted process runs the same
 * statements as the Workers. The tables come from backends/tinier/migrations/, applied in order at every start; each
 * is safe to repeat.
 */
import { readdirSync, readFileSync } from 'node:fs';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { sqliteAs, type SQL } from '../tinier/d1.ts';

/** A node:sqlite database as the stores' SQL. Prepared statements are reused. */
export function sqlite(db: DatabaseSync): SQL {
  const kept = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const statement = (query: string) => kept.get(query) ?? kept.set(query, db.prepare(query)).get(query)!;
  return sqliteAs(
    (query, values) => statement(query).all(...(values as SQLInputValue[])),
    (run) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const done = run();
        db.exec('COMMIT');
        return done;
      } catch (e) {
        // Some errors (a full disk) have already rolled it back.
        if (db.isTransaction) db.exec('ROLLBACK');
        throw e;
      }
    },
  );
}

/** The migrations, applied by name as `wrangler d1 migrations apply` does. */
export const MIGRATIONS = new URL('../tinier/migrations/', import.meta.url);

/** Applies every migration, in order, and returns the database. */
export function migrate(db: DatabaseSync): DatabaseSync {
  for (const f of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  return db;
}
