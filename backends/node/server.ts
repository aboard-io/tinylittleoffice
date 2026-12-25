/**
 * The site, the shortener and the journal in one Node process, on three ports, without Cloudflare. It runs the same
 * handlers as the three Workers, with SQLite or Postgres for the rows and the build's files for the assets
 * (docs/self-host.md).
 *
 *   node backends/node/server.ts        after `npm run build` with VITE_TINIER set to the shortener's address
 *
 * The environment (.env.example):
 *
 *   BRAKE_KEY     the secret for the daily counts (required; any long random string)
 *   SITE          the site's address in a browser (http://localhost:8000), whose pages may call the services
 *   PORT          the site's port (8000)
 *   TINIER_PORT   the shortener's (8001)
 *   JOURNAL_PORT  the journal's (8002)
 *   HOST          where all three listen (0.0.0.0)
 *   DB            the SQLite file (data/tinier.sqlite), or a postgres:// address with `npm install --no-save pg`
 *   DIST          the built site (dist/)
 *   IP_HEADER     behind a proxy, the header with the client's address (x-forwarded-for), so the brake counts each reader
 *
 * It sweeps expired rows hourly. It logs only the addresses it listens on, and makes no requests.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sitesOf } from '../tinier/brake.ts';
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

/** Reads the options from the environment. Throws without BRAKE_KEY. */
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

/** The paths in `run_worker_first` of cloudflare/site/wrangler.jsonc. Every other path is a file. */
const WORKER_FIRST = /^\/(c\/|card$|card\/)/;

/** The stores, and how to close them. */
export interface Rows {
  store: Store;
  journals: JournalStore;
  close(): unknown;
}

/** Opens the rows at `db`: a Postgres address, or a SQLite file. Makes the tables. */
async function open(db: string): Promise<Rows> {
  if (POSTGRES.test(db)) {
    const module = 'pg';
    const { Pool } = (await import(module).catch(() => fail('DB is a Postgres address and node-postgres is not here: npm install --no-save pg.'))).default;
    const pool = new Pool({ connectionString: db });
    // The pool replaces a lost idle connection. Without a listener its error would end the process.
    pool.on('error', () => {});
    const store = await postgres(pool);
    return { store, journals: store, close: () => pool.end() };
  }
  if (db !== ':memory:') mkdirSync(dirname(db), { recursive: true });
  const file = new DatabaseSync(db);
  // Overwrites deleted rows in the file, so a copy of it does not hold them.
  file.exec('PRAGMA secure_delete = ON');
  migrate(file).exec(SCHEMA);
  // Links and journals share one file and one brakes table.
  const sql = sqlite(file);
  const store = new D1Store(sql);
  return { store, journals: new SqlStore(sql, store), close: () => file.close() };
}

/** Starts the three servers over the rows at `o.db`, or over `own`. A port of 0 takes any free one. */
export async function start(o: Options, own?: Rows): Promise<{ site: Server; tinier: Server; journal: Server; close(): Promise<void> }> {
  const rows = own ?? (await open(o.db));
  const { store, journals } = rows;
  const wake = waiters();
  const files = assets(o.dist);
  const page = readFileSync(resolve(ROOT, 'backends/tinier/page.html'), 'utf8');
  // The suffix keeps cards' counts apart from links'.
  const cardKey = `${o.key}\ncards`;
  // A proxy may end TLS, so a request's scheme is not known here. Its origin is the site's, by the Host it names.
  const origins = sitesOf(o.site).map((s) => new URL(s));
  const originOf = (host?: string) => (origins.find((u) => u.host === host) ?? origins[0]).origin;
  const listen = (port: number, answer: (req: Request) => Promise<Response>) =>
    new Promise<Server>((ready) => {
      const server = createServer(async (req, res) => {
        try {
          const request = await toRequest(req, originOf(req.headers.host), o.ipHeader);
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
  // Hourly, as the Worker's cron. A sweep that fails is tried again in an hour, and is not logged.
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
