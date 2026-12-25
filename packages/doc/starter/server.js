/**
 * Documents people and assistants edit together, in one process: the page, an API for it, and an MCP server at /mcp.
 * `npm start`, then http://localhost:3000. It listens to this machine only. Before you open it to others, give it a sign-in
 * (`personOf`) and HTTPS.
 */
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apps, documentTools } from 'tinylittleoffice';
import { open, storeFor } from './documents.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
const PAGE = fileURLToPath(new URL('page.html', import.meta.url));
/** The package's built files: the editors, their stylesheet, languages and fonts. */
const OFFICE = dirname(fileURLToPath(import.meta.resolve('tinylittleoffice')));
const MOST = 2_000_000;

/** Who is asking. Replace this with your own sign-in, and answer undefined for a stranger. */
const personOf = (request) => (request ? 'me' : undefined);

/** Starts the server. `url` is its address as a browser reaches it, behind a proxy for example. */
export async function start({ port = 3000, url = '', file = 'documents.sqlite' } = {}) {
  const documents = open(file);
  const ids = (await apps()).map((a) => a.id);

  async function answer(request, response) {
    const json = (status, body) => response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    // Another site's page may not use this server through its visitor's browser: not from its own address, nor through a
    // name of its own that leads here.
    const { host, origin = here } = request.headers;
    if (`${new URL(here).protocol}//${host}` !== here || origin !== here) return json(403, { error: `Use it at ${here}` });
    const person = personOf(request);
    if (!person) return json(401, { error: 'Sign in first' });

    const { pathname, searchParams } = new URL(request.url, 'http://x');
    const [, top, kind, id, what] = pathname.split('/');
    const asked = `${request.method} /${[top, kind, id && ':id', what].filter(Boolean).join('/')}`;

    if (asked === 'GET /' || (request.method === 'GET' && top === 'd')) return send(response, PAGE);
    if (request.method === 'GET' && top === 'office') {
      const path = normalize(join(OFFICE, decodeURIComponent(pathname.slice('/office/'.length))));
      return path.startsWith(OFFICE + sep) ? send(response, path) : json(404, { error: 'No such file' });
    }

    if (asked === 'POST /mcp') {
      const said = await (await documentTools(storeFor(documents, person), { title: 'Documents' })).mcp(await body(request));
      return said ? response.writeHead(200, { 'content-type': 'application/json' }).end(said) : response.writeHead(202).end();
    }
    if (top === 'mcp') return json(405, { error: 'POST only' });

    if (asked === 'GET /api/documents') return json(200, documents.list(searchParams.get('q') ?? ''));
    if (asked === 'POST /api/documents') {
      const { app, text } = JSON.parse(await body(request));
      if (!ids.includes(app) || typeof text !== 'string') return json(400, { error: 'An app and a text' });
      return json(201, documents.add(app, text));
    }
    const doc = id && documents.get(id);
    if (top !== 'api' || kind !== 'documents' || !doc) return json(404, { error: 'Not found' });
    if (asked === 'GET /api/documents/:id') return json(200, doc);
    if (asked === 'POST /api/documents/:id/changes') {
      const { base, batch, ops } = JSON.parse(await body(request));
      if (typeof batch !== 'string' || !Array.isArray(ops)) return json(400, { error: 'A base, a batch and ops' });
      documents.change(id, base, batch, ops);
      return json(200, {});
    }
    if (asked === 'GET /api/documents/:id/changes') {
      // Server-sent events: first what the page missed, then each change as it lands. A browser that lost the line asks
      // again by itself, and names the last change it had.
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const tell = (c) => response.write(`id: ${c.n}\ndata: ${JSON.stringify(c)}\n\n`);
      documents.since(id, Number(request.headers['last-event-id'] ?? searchParams.get('after')) || 0).forEach(tell);
      response.write(': here\n\n');
      return void request.on('close', documents.follow(id, tell));
    }
    json(404, { error: 'Not found' });
  }

  const server = createServer((request, response) => {
    answer(request, response).catch((e) => {
      if (response.headersSent) return response.end();
      response.writeHead(e.code === 'ENOENT' ? 404 : 409, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }));
    });
  });
  await new Promise((up) => server.listen(port, '127.0.0.1', up));
  const here = new URL(url || `http://localhost:${server.address().port}`).origin;
  return {
    url: `${here}/`,
    documents,
    close: () => (server.closeAllConnections(), new Promise((down) => server.close(down)).then(documents.close)),
  };
}

async function send(response, path) {
  if (!(await stat(path)).isFile()) throw Object.assign(new Error('No such file'), { code: 'ENOENT' });
  response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff' });
  createReadStream(path).pipe(response);
}

async function body(request) {
  let text = '';
  for await (const chunk of request.setEncoding('utf8')) if ((text += chunk).length > MOST) throw new Error('Too long');
  return text;
}

if (import.meta.main) {
  const { url } = await start({ port: Number(process.env.PORT ?? 3000), url: process.env.URL, file: process.env.DB ?? 'documents.sqlite' });
  console.log(`Documents: ${url}\nFor an assistant: ${url}mcp`);
}
