/**
 * The journal on Cloudflare: one Durable Object for each journal. The object keeps the rows in its own SQLite
 * database and the held requests in memory, and its alarm deletes the journal when it expires. The Worker sends
 * `/j/<id>` to the object named `<id>`. The daily counts are in the shortener's D1 database.
 */
import { DurableObject } from 'cloudflare:workers';
import { brakeKey, SITE, type Counter } from '../../tinier/brake.ts';
import { D1Store, sqliteAs } from '../../tinier/d1.ts';
import { handle, SCHEMA, SqlStore, waiters, type Entry, type Journal, type Store, type Wake } from '../../journal/journal.ts';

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
const none: Store = {
  journal: async () => null,
  make: async () => false,
  append: async () => false,
  trim: async () => {},
  read: async () => [],
  touch: async () => {},
  sweep: async () => {},
  count: async () => 1,
};
const nobody = waiters();

/**
 * The object's journal. Its tables are made with the journal, not before, since an object that has written anything is
 * stored, and paid for, until it is deleted: a request for an id that names no journal leaves nothing behind.
 */
class ObjectStore extends SqlStore {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectState, counter: Counter) {
    super(
      sqliteAs(
        (query, values) => ctx.storage.sql.exec(query, ...values).toArray(),
        (run) => ctx.storage.transactionSync(run),
      ),
      counter,
    );
    this.sql = ctx.storage.sql;
  }
  /** When the journal expires, or undefined when there is none. */
  expiry(): number | undefined {
    if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'journals'").toArray().length) return undefined;
    return (this.sql.exec('SELECT exp FROM journals').toArray()[0] as { exp: number } | undefined)?.exp;
  }
  async journal(id: string) {
    return this.expiry() === undefined ? null : super.journal(id);
  }
  async make(journal: Journal, first: Entry) {
    for (const statement of SCHEMA.split(';')) if (statement.trim()) this.sql.exec(statement);
    return super.make(journal, first);
  }
}

export class JournalObject extends DurableObject<Env> {
  private store: ObjectStore;
  private wake: Wake = waiters();
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.store = new ObjectStore(ctx, new D1Store(env.DB));
  }
  async fetch(req: Request): Promise<Response> {
    const res = await handle(req, this.store, brakeKey(this.env.BRAKE_KEY, CONFIG, 'backends/cloudflare/journal/.dev.vars', 'npm run journal:dev'), Date.now(), this.env.SITE || SITE, this.wake);
    // Sets the alarm to the journal's expiry, which a request may have moved.
    const exp = this.store.expiry();
    if (exp !== undefined && (await this.ctx.storage.getAlarm()) !== exp) await this.ctx.storage.setAlarm(exp);
    return res;
  }
  /** Deletes an expired journal, or sets the alarm again. */
  async alarm(): Promise<void> {
    const exp = this.store.expiry();
    if (exp === undefined || exp <= Date.now()) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(exp);
  }
}

export default {
  fetch(req, env) {
    const id = PATH.exec(new URL(req.url).pathname)?.[1];
    if (!id) return handle(req, none, 'none', Date.now(), env.SITE || SITE, nobody);
    return env.JOURNALS.get(env.JOURNALS.idFromName(id)).fetch(req);
  },
} satisfies ExportedHandler<Env>;
