/**
 * Tiny Little Office on one machine, without Cloudflare: one Node process (node:http, node:sqlite, nothing else) on
 * three ports, the site, its short-link service and the journal, running the very code the three Workers run
 * (backends/cards/site.ts, backends/tinier/tinier.ts and backends/journal/journal.ts) over a SQLite file in place of D1
 * and the Durable Objects (backends/node/sqlite.ts), or Postgres, and the build's files in place of the ASSETS binding (backends/node/http.ts). Paul (issue #7, 2026-10-15): "the smallest possible stack … ideally it would just
 * all be JS + sqlite instead of something heavy like nginx."
 *
 *   node backends/node/server.ts        after `npm run build` with VITE_TINIER set to the shortener's address
 *
 * The environment (.env.example):
 *   BRAKE_KEY    the secret the daily counts are kept under (required; any long random string, kept nowhere else)
 *   SITE         the site's address as a browser reaches it (http://localhost:8000): the one origin the shortener answers
 *   PORT         the site's port (8000);  TINIER_PORT  the shortener's (8001);  JOURNAL_PORT  the journal's (8002)
 *   HOST         where all three listen (0.0.0.0)
 *   DB           the SQLite file (data/tinier.sqlite): the links, the preview cards, the journals and the daily counts;
 *                or a postgres:// address, with node-postgres installed beside it (npm install --no-save pg)
 *   DIST         the built site (dist/)
 *   IP_HEADER    behind a proxy, the header that names the client's address (x-forwarded-for), so the brake counts
 *                each reader rather than the proxy
 *
 * What the Workers keep at the edge (caches.default) is not kept here: every card page is read from the file. The
 * hourly sweep runs in the process. Nothing is logged but the three addresses it listens on, and nothing is fetched.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { D1Store } from '../tinier/d1.ts';
import { handle, type Store } from '../tinier/tinier.ts';
import { handle as handleJournal, SCHEMA, SqlStore, waiters, type Store as JournalStore } from '../journal/journal.ts';
import { handleSite } from '../cards/site.ts';
import { noEdge } from '../cards/cards.ts';
import { postgres } from '../postgres/postgres.ts';
import { assets, send, toRequest } from './http.ts';
import { migrate, sqlite } from './sqlite.ts';

export interface Options {
  key: string;
  site: string;
  port: number;
  tinierPort: number;
  journalPort: number;
  host: string;
  db: string;
  dist: string;
  ipHeader: string;
}

const ROOT = resolve(import.meta.dirname, '../..');
const fail = (why: string): never => {
  throw new Error(why);
};

const POSTGRES = /^postgres(ql)?:/;

/** The options from the environment; without BRAKE_KEY it throws, saying what to set. */
export function options(env: Record<string, string | undefined>): Options {
  return {
    key: env.BRAKE_KEY || fail('BRAKE_KEY is not set: put a long random string in .env (openssl rand -base64 32 makes one), or in the environment docker compose is run in.'),
    site: (env.SITE || `http://localhost:${env.PORT || 8000}`).replace(/\/+$/, ''),
    port: Number(env.PORT || 8000),
    tinierPort: Number(env.TINIER_PORT || 8001),
    journalPort: Number(env.JOURNAL_PORT || 8002),
    host: env.HOST || '0.0.0.0',
    db: POSTGRES.test(env.DB ?? '') ? env.DB! : resolve(ROOT, env.DB || 'data/tinier.sqlite'),
    dist: resolve(ROOT, env.DIST || 'dist'),
    ipHeader: (env.IP_HEADER || '').toLowerCase(),
  };
}

/** The paths the site's Worker runs first for (wrangler.jsonc run_worker_first); every other path is the files alone. */
const WORKER_FIRST = /^\/(c\/|card$|card\/)/;

/** Where the process keeps its rows, and how it lets go of them. */
export interface Rows {
  store: Store;
  journals: JournalStore;
  close(): unknown;
}

/** The rows at `db`: a Postgres address by the host's own node-postgres, else a SQLite file, its tables made. */
async function open(db: string): Promise<Rows> {
  if (POSTGRES.test(db)) {
    const module = 'pg';
    const { Pool } = (await import(module).catch(() => fail('DB is a Postgres address and node-postgres is not here: npm install --no-save pg.'))).default;
    const pool = new Pool({ connectionString: db });
    // A connection lost while idle is the pool's to replace; unheard, its error would end the process.
    pool.on('error', () => {});
    const store = await postgres(pool);
    return { store, journals: store, close: () => pool.end() };
  }
  if (db !== ':memory:') mkdirSync(dirname(db), { recursive: true });
  const file = new DatabaseSync(db);
  // A row the sweep deletes is overwritten in the file, not left in its free pages for whoever copies it.
  file.exec('PRAGMA secure_delete = ON');
  migrate(file).exec(SCHEMA);
  // The journals' rows beside the links' in the one file, their daily counts in the brakes table under a key of their own.
  const sql = sqlite(file);
  const store = new D1Store(sql);
  return { store, journals: new SqlStore(sql, store), close: () => file.close() };
}

/** The three listeners, started over the rows at `o.db`, or a host's `own`; `close()` stops them and lets go of the rows. A port of 0 takes any free one. */
export async function start(o: Options, own?: Rows): Promise<{ site: Server; tinier: Server; journal: Server; close(): Promise<void> }> {
  const rows = own ?? (await open(o.db));
  const { store, journals } = rows;
  const wake = waiters();
  const files = assets(o.dist);
  const page = readFileSync(resolve(ROOT, 'backends/tinier/page.html'), 'utf8');
  // The cards' counts beside the links' in one table, under a key of their own, as the two Workers' two secrets keep them apart.
  const cardKey = `${o.key}\ncards`;
  const listen = (port: number, answer: (req: Request) => Promise<Response>) =>
    new Promise<Server>((ready) => {
      const server = createServer(async (req, res) => {
        try {
          const request = await toRequest(req, `http://${req.headers.host || 'localhost'}`, o.ipHeader);
          await send(res, request ? await answer(request) : new Response('Too large', { status: 413 }), String(req.headers['accept-encoding'] ?? ''));
        } catch {
          if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
          res.end('Something went wrong.');
        }
      });
      server.listen(port, o.host, () => ready(server));
    });
  const site = await listen(o.port, (req) =>
    WORKER_FIRST.test(new URL(req.url).pathname) ? handleSite(req, { assets: files, store, key: cardKey, edge: noEdge, now: Date.now() }) : files.fetch(req),
  );
  const tinier = await listen(o.tinierPort, (req) => handle(req, store, o.key, page, Date.now(), o.site));
  const journal = await listen(o.journalPort, (req) => handleJournal(req, journals, `${o.key}\njournal`, Date.now(), o.site, wake));
  // The Worker's cron, "17 * * * *": expired links, cards and journals, and the counts of days before yesterday.
  // A sweep that fails (a full disk) is tried again in an hour; nothing is logged, by design, and the process stays up.
  const sweeping = () => Promise.all([store.sweep(Date.now()), journals.sweep(Date.now())]).catch(() => {});
  const sweep = setInterval(() => void sweeping(), 3_600_000);
  sweep.unref();
  void sweeping();
  return {
    site,
    tinier,
    journal,
    async close() {
      clearInterval(sweep);
      await Promise.all([site, tinier, journal].map((s) => new Promise((done) => (s.close(done), s.closeAllConnections()))));
      await rows.close();
    },
  };
}

if (import.meta.main) {
  const o = options(process.env);
  const running = await start(o);
  console.log(
    `Tiny Little Office: the site on http://${o.host}:${o.port}/ (as ${o.site}), the short links on http://${o.host}:${o.tinierPort}/, the journal on http://${o.host}:${o.journalPort}/, kept in ${POSTGRES.test(o.db) ? 'Postgres' : o.db}`,
  );
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void running.close().then(() => process.exit(0)));
}
