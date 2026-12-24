/**
 * The journal on Cloudflare: one Durable Object for each journal. The object keeps the rows in its own SQLite
 * database and the held requests in memory, and its alarm deletes the journal when it expires. The Worker sends
 * `/j/<id>` to the object named `<id>`. The daily counts are in the shortener's D1 database.
 */
import { DurableObject } from 'cloudflare:workers';
import { brakeKey, SITE } from '../../tinier/brake.ts';
import { D1Store, sqliteAs } from '../../tinier/d1.ts';
import { handle, SCHEMA, SqlStore, waiters, type Store, type Wake } from '../../journal/journal.ts';

declare global {
  interface Env {
    /**
     * The secret for the daily counts: `wrangler secret put BRAKE_KEY -c backends/cloudflare/journal/wrangler.jsonc`,
     * or backends/cloudflare/journal/.dev.vars for local use.
     */
    BRAKE_KEY: string;
  }
}

const CONFIG = 'backends/cloudflare/journal/wrangler.jsonc';
const PATH = /^\/j\/([A-Za-z0-9_~-]{22})$/;

/** An empty store, for paths that name no journal. The handler answers those with 404. */
const none: Store = { journal: async () => null, make: async () => false, append: async () => false, read: async () => [], touch: async () => {}, sweep: async () => {}, count: async () => 1 };
const nobody = waiters();

export class JournalObject extends DurableObject<Env> {
  private store: Store;
  private wake: Wake = waiters();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    for (const statement of SCHEMA.split(';')) if (statement.trim()) ctx.storage.sql.exec(statement);
    const db = sqliteAs(
      (query, values) => ctx.storage.sql.exec(query, ...values).toArray(),
      (run) => ctx.storage.transactionSync(run),
    );
    this.store = new SqlStore(db, new D1Store(env.DB));
  }
  async fetch(req: Request): Promise<Response> {
    const res = await handle(req, this.store, brakeKey(this.env.BRAKE_KEY, CONFIG, 'backends/cloudflare/journal/.dev.vars', 'npm run journal:dev'), Date.now(), this.env.SITE || SITE, this.wake);
    // Sets the alarm to the journal's expiry, which a request may have moved.
    const row = this.ctx.storage.sql.exec('SELECT exp FROM journals').toArray()[0] as { exp: number } | undefined;
    if (row && (await this.ctx.storage.getAlarm()) !== row.exp) await this.ctx.storage.setAlarm(row.exp);
    return res;
  }
  /** Deletes an expired journal, or sets the alarm again. */
  async alarm(): Promise<void> {
    const row = this.ctx.storage.sql.exec('SELECT exp FROM journals').toArray()[0] as { exp: number } | undefined;
    if (!row || row.exp <= Date.now()) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(row.exp);
  }
}

export default {
  fetch(req, env) {
    const id = PATH.exec(new URL(req.url).pathname)?.[1];
    if (!id) return handle(req, none, 'none', Date.now(), env.SITE || SITE, nobody);
    return env.JOURNALS.get(env.JOURNALS.idFromName(id)).fetch(req);
  },
} satisfies ExportedHandler<Env>;
