// The self-hosted server (backends/node/): node:http with handlers written for the Fetch API, the built files with the
// headers of dist/_headers, and a short link, a preview card and a journal through the three ports, on an in-memory
// SQLite database and on Postgres if it is installed.
import { test, expect, afterAll, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fillHeaders } from '../scripts/headers.ts';
import { assets, MAX_BODY, send, toRequest } from '../backends/node/http.ts';
import { options, start } from '../backends/node/server.ts';
import { Journal, newSecret, writerKeys } from '../src/kit/share/journal.ts';
import { png as wholePng } from './png.ts';
import { postgresBin, startPostgres } from './postgres.ts';

/** A small built site: the real _headers, filled in as by the build, and a page or two. */
const dist = mkdtempSync(join(tmpdir(), 'tlo-selfhost-'));
const HEADERS = fillHeaders(readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'), { scripts: ["'sha256-x'"], tinier: 'http://localhost:8001/' });
const PAGE = (title: string) => `<!doctype html><title>${title}</title><meta property="og:title" content="Tiny Little Office"><meta property="og:image" content="/og.png">`;
writeFileSync(join(dist, '_headers'), HEADERS);
writeFileSync(join(dist, 'index.html'), PAGE('Home'));
writeFileSync(join(dist, '404.html'), PAGE('Not here'));
mkdirSync(join(dist, 'write'));
writeFileSync(join(dist, 'write', 'index.html'), PAGE('Word Processor'));
mkdirSync(join(dist, 'assets'));
writeFileSync(join(dist, 'assets', 'app-abc.js'), 'console.log(1)');
afterAll(() => rmSync(dist, { recursive: true, force: true }));

/** The policy for `/`, the first rule in the file, as a line of the file. */
const policy = (/^\s+Content-Security-Policy: (.+)$/m.exec(HEADERS) ?? [])[1];
const files = assets(dist);
const get = (path: string, init?: RequestInit) => files.fetch(new Request(`http://box${path}`, init));

test('pages are sent with the policy from dist/_headers, a missing one too', async () => {
  expect(policy).toMatch(/^default-src 'self'; script-src 'self' 'sha256-x';/);
  for (const path of ['/', '/write/', '/nowhere']) expect((await get(path)).headers.get('content-security-policy'), path).toBe(policy);
  // The build's own shortener is the one that the pages may reach, in place of ours.
  expect(policy).toMatch(/connect-src 'self' data: [^;]*http:\/\/localhost:8001;/);
  expect(policy).not.toContain('tinier.tinylittleoffice.com');
  const home = await get('/');
  expect(home.headers.get('cache-control')).toBe('no-cache, no-transform');
  expect(home.headers.get('x-content-type-options')).toBe('nosniff');
  expect(home.headers.get('content-type')).toBe('text/html; charset=utf-8');
  expect(await home.text()).toContain('<title>Home');
  expect((await get('/assets/app-abc.js')).headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
});

test('files are served as on Cloudflare: folders, 404.html, 304, and no _headers', async () => {
  const bare = await get('/write?x=1');
  expect(bare.status).toBe(307);
  expect(bare.headers.get('location')).toBe('/write/?x=1');
  const missing = await get('/nowhere');
  expect(missing.status).toBe(404);
  expect(await missing.text()).toContain('Not here');
  expect((await get('/_headers')).status).toBe(404);
  for (const path of ['//_headers', '/x/..%2F_headers', '/_redirects', '/./_headers']) expect((await get(path)).status, path).toBe(404);
  expect((await get('/%2e%2e/%2e%2e/etc/passwd')).status).toBe(404);
  expect((await get('/', { method: 'POST' })).status).toBe(404);
  const etag = (await get('/')).headers.get('etag')!;
  expect((await get('/', { headers: { 'if-none-match': etag } })).status).toBe(304);
});

/** A node server with one handler, through the adapters, and its address. */
async function through(answer: (req: Request) => Promise<Response>, ipHeader = ''): Promise<{ url: string; server: Server }> {
  const server = createServer(async (req, res) => {
    const request = await toRequest(req, 'http://box', ipHeader);
    await send(res, request ? await answer(request) : new Response('Too large', { status: 413 }), String(req.headers['accept-encoding'] ?? ''));
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}

test('the adapters pass requests and responses, compress, and find the real address', async () => {
  let seen: Request | undefined;
  const { url, server } = await through(async (req) => {
    seen = req;
    const body = await req.text();
    return new Response(JSON.stringify({ body }), { status: 201, headers: { 'content-type': 'application/json', 'x-one': 'a' } });
  });
  const res = await fetch(`${url}/api/x?y=1`, { method: 'POST', body: 'hello', headers: { 'cf-connecting-ip': '9.9.9.9', 'x-mine': 'yes' } });
  expect(res.status).toBe(201);
  expect(res.headers.get('x-one')).toBe('a');
  expect(res.headers.get('content-encoding')).toBe('gzip');
  expect(await res.json()).toEqual({ body: 'hello' });
  expect(seen!.url).toBe('http://box/api/x?y=1');
  expect(seen!.method).toBe('POST');
  expect(seen!.headers.get('x-mine')).toBe('yes');
  expect(seen!.headers.get('cf-connecting-ip')).toBe('127.0.0.1');
  // A body over the limit is refused before the handler runs.
  expect((await fetch(`${url}/`, { method: 'POST', body: 'x'.repeat(MAX_BODY + 1) })).status).toBe(413);
  server.close();
  // Behind a proxy that gives the reader's address.
  const proxied = await through(async (req) => new Response(req.headers.get('cf-connecting-ip')), 'x-forwarded-for');
  // The last address is the one the proxy saw and added. The first is whatever the client wrote.
  expect(await (await fetch(proxied.url, { headers: { 'x-forwarded-for': '5.6.7.8, 10.0.0.1' } })).text()).toBe('10.0.0.1');
  expect(await (await fetch(proxied.url, { headers: { 'x-forwarded-for': '10.0.0.2' } })).text()).toBe('10.0.0.2');
  proxied.server.close();
});

test('the environment: BRAKE_KEY is required, and the others have defaults', () => {
  expect(() => options({})).toThrow(/BRAKE_KEY is not set/);
  const o = options({ BRAKE_KEY: 'k' });
  expect(o).toMatchObject({ key: 'k', site: 'http://localhost:8000', port: 8000, tinierPort: 8001, journalPort: 8002, host: '0.0.0.0' });
  expect(o.db).toMatch(/data\/tinier\.sqlite$/);
  expect(options({ BRAKE_KEY: 'k', SITE: 'https://office.example.org/' }).site).toBe('https://office.example.org');
});

test('DB can be a Postgres address, and without node-postgres it says what to install', async () => {
  const db = 'postgres://me:secret@db.test/office';
  expect(options({ BRAKE_KEY: 'k', DB: db }).db).toBe(db);
  expect(options({ BRAKE_KEY: 'k', DB: 'postgres.sqlite' }).db).toMatch(/\/postgres\.sqlite$/);
  vi.doMock('pg', () => {
    throw new Error('Cannot find package');
  });
  await expect(start(options({ BRAKE_KEY: 'k', DB: db }))).rejects.toThrow(/npm install --no-save pg/);
  vi.doUnmock('pg');
});

/** A complete PNG of 1200 by 630, which the card's check accepts, as base64. */
const png = () => btoa(String.fromCharCode(...wholePng(1200, 630, 200)));

const BIN = postgresBin();
test.each(BIN ? ['SQLite', 'Postgres'] : ['SQLite'])(
  'one process, three listeners, over %s: a short link made and read back, its landing page, a preview card at /c/<id> on the app’s page, and a journal',
  async (kept) => {
    const SITE = 'http://office.test';
    const db = kept === 'SQLite' ? ':memory:' : 'postgres://db.test/office';
    if (kept === 'Postgres') {
      // A stand-in for node-postgres over the tests' own client: a Pool made with the address, with query and end.
      const real = await startPostgres(BIN!);
      const Pool = function (this: object, o: { connectionString: string }) {
        expect(o.connectionString).toBe(db);
        return { ...real, on: (event: string) => expect(event).toBe('error') };
      };
      vi.doMock('pg', () => ({ default: { Pool } }));
    }
    const running = await start({ ...options({ BRAKE_KEY: 'k', SITE }), port: 0, tinierPort: 0, journalPort: 0, host: '127.0.0.1', db, dist });
    const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    try {
      const tinier = at(running.tinier);
      const made = await fetch(`${tinier}/api`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ c: 'abc~_123', iv: 'xyz', ttl: 3600 }) });
      expect(made.status).toBe(201);
      expect(made.headers.get('access-control-allow-origin')).toBe(SITE);
      const { id } = (await made.json()) as { id: string };
      expect(await (await fetch(`${tinier}/api/${id}`)).json()).toMatchObject({ c: 'abc~_123', iv: 'xyz' });
      const landing = await fetch(`${tinier}/${id}`);
      expect(landing.status).toBe(200);
      expect(await landing.text()).toContain(SITE);
      expect((await fetch(`${tinier}/api/zzzzzzz`)).status).toBe(404);

      const site = at(running.site);
      expect(await (await fetch(`${site}/`)).text()).toContain('<title>Home');
      const card = await fetch(`${site}/card`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ png: png(), title: 'Our plan', text: 'Words.', app: 'write' }),
      });
      expect(card.status).toBe(201);
      const { id: cid } = (await card.json()) as { id: string };
      const shared = await fetch(`${site}/c/${cid}`);
      expect(shared.status).toBe(200);
      expect(shared.headers.get('content-security-policy')).toBe(policy);
      const html = await shared.text();
      expect(html).toContain('<title>Word Processor');
      expect(html).toContain('<meta property="og:title" content="Our plan">');
      expect((await fetch(`${site}/card/${cid}.png`)).headers.get('content-type')).toBe('image/png');
      // An unknown card redirects to the home page, where the hash still opens the document.
      expect((await fetch(`${site}/c/zzzzzzz`, { redirect: 'manual' })).status).toBe(302);

      // A journal in the same database: made with a snapshot, appended to, and read. The shortener's daily limit does
      // not apply to it.
      const journal = new Journal(`${at(running.journal)}/`, await writerKeys(newSecret()));
      await journal.make({ by: 'ann', at: 1, app: 'write', text: 'Hello.\n' });
      expect(await journal.append(2, 'ops', { by: 'ann', at: 2, client: 'c', ops: [] })).toEqual({ seq: 2 });
      expect((await journal.read()).entries.map((e) => e.seq)).toEqual([1, 2]);
      expect((await fetch(`${at(running.journal)}/j/${'z'.repeat(22)}`)).status).toBe(404);
    } finally {
      await running.close();
    }
  },
);

test('behind a proxy that ends TLS: the page’s own card is taken, and its addresses and redirects are the site’s, whatever Host and path a request names', async () => {
  const running = await start({ ...options({ BRAKE_KEY: 'k', SITE: 'https://office.test, https://copy.test' }), port: 0, tinierPort: 0, journalPort: 0, host: '127.0.0.1', db: ':memory:', dist });
  const { port } = running.site.address() as AddressInfo;
  // node:http, since fetch does not send a Host or a path as given.
  const ask = (method: string, path: string, headers: Record<string, string>, body = '') =>
    new Promise<{ status?: number; location?: string; text: string }>((done, fail) =>
      request({ port, host: '127.0.0.1', method, path, headers }, async (res) => done({ status: res.statusCode, location: res.headers.location, text: Buffer.concat(await res.toArray()).toString() }))
        .on('error', fail)
        .end(body),
    );
  const card = JSON.stringify({ png: png(), title: 'Our plan', text: 'Words.', app: 'write' });
  const from = (origin: string) => ({ host: new URL(origin).host, origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' });
  try {
    for (const site of ['https://office.test', 'https://copy.test']) {
      const made = await ask('POST', '/card', from(site), card);
      expect(made.status, site).toBe(201);
      const { id } = JSON.parse(made.text) as { id: string };
      expect((await ask('GET', `/c/${id}`, { host: new URL(site).host })).text).toContain(`<meta property="og:image" content="${site}/card/${id}.png">`);
      expect((await ask('GET', '/c/zzzzzzz', { host: new URL(site).host })).location).toBe(`${site}/`);
    }
    expect((await ask('POST', '/card', { ...from('https://evil.test'), 'sec-fetch-site': 'same-origin' }, card)).status).toBe(400);
    expect((await ask('GET', '/c/zzzzzzz', { host: 'evil.test' })).location).toBe('https://office.test/');
    // A path that reads as another host's address stays a path here.
    expect((await ask('GET', '//evil.test/c/zzzzzzz', { host: 'office.test' })).location).toBeUndefined();
  } finally {
    await running.close();
  }
});
