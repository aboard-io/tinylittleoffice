/**
 * The link shortener. The site encrypts the long link with a key that stays in the short link's fragment, which
 * browsers do not send. The server stores the ciphertext until it expires. The page at /<id> fetches it, decrypts it
 * and goes there. A short link cannot be changed or deleted.
 *
 *   POST /api          {c, iv, ttl}  -> 201 {id, exp}
 *   GET  /api/<id>                   -> {c, iv, exp}   (404 once gone)
 *   GET  /<id>         the page that decrypts and redirects
 *   GET  /             what this is
 *   GET  /robots.txt   allows everything
 *
 * Any other path or method is a 404. Only a page of the site may make a link, as JSON. Every answer has
 * `X-Robots-Tag: noindex`. robots.txt allows everything because the preview fetchers of X and Facebook obey it.
 *
 * The server holds ciphertext, an IV, an expiry, and a daily count for each address under a keyed hash (brake.ts).
 * The hourly sweep also deletes expired preview cards (cards.ts), which are in the same database.
 */
import { bodyText, braked, HSTS, json, SITE, sitesOf, type Counter } from './brake.ts';
import { newId, type CardStore } from '../cards/cards.ts';

export interface Link {
  c: string;
  iv: string;
  /** When it expires, ms since the epoch. */
  exp: number;
}

export interface Store extends Counter, CardStore {
  get(id: string): Promise<Link | null>;
  /** Stores a link under a new id. False if the id is taken. */
  put(id: string, link: Link): Promise<boolean>;
  drop(id: string): Promise<void>;
  /** Deletes expired links and cards, and the counts of every day but `now`'s and the one before. */
  sweep(now: number): Promise<void>;
}

/** The most ciphertext in a link, in base64url characters. A test keeps SHORT_MAX in src/kit/share/short.ts equal to it. */
export const MAX_BYTES = 16 * 1024;
/** The lifetimes offered, in seconds: an hour, a day, a week, 30 days. */
export const TTLS = new Set([3600, 86400, 7 * 86400, 30 * 86400]);
const B64 = /^[A-Za-z0-9_~-]+$/;

const valid = (s: string) => /^[a-z0-9]{7}$/.test(s);

const bad = (site: string) => json({ error: 'Bad request' }, site, 400);
const gone = (site: string) => json({ error: 'No such link, or it has expired.' }, site, 404);
const html = (page: string, status = 200) =>
  new Response(page, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // no-transform stops Cloudflare adding its analytics script, which the policy below would block.
      'cache-control': 'no-store, no-transform',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'strict-transport-security': HSTS,
      'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    },
  });

/** A link that has not expired, or null. Deletes an expired one. */
async function read(store: Store, id: string, now: number): Promise<Link | null> {
  const link = await store.get(id);
  if (!link) return null;
  if (link.exp < now) {
    await store.drop(id);
    return null;
  }
  return link;
}

/** The body as JSON, or null when it is not sent as JSON, is not JSON, or is too big. */
async function body(req: Request): Promise<Record<string, unknown> | null> {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') ?? '')) return null;
  const text = await bodyText(req, MAX_BYTES * 2);
  if (text === null) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const cipher = (c: unknown, iv: unknown): c is string => typeof c === 'string' && typeof iv === 'string' && B64.test(c) && B64.test(iv) && c.length <= MAX_BYTES && iv.length <= 32;

const ROBOTS = `# Every page and answer here says "X-Robots-Tag: noindex": a short link is a person's, and no search engine's.
# Nothing is disallowed, so a site that draws a shared link's preview may still read it.
User-agent: *
Allow: /
`;

/** Answers one request. `key` is the brake's secret (BRAKE_KEY). `page` is the landing page, where "{{id}}", "{{site}}" and "{{sites}}" are filled in. */
export async function handle(req: Request, store: Store, key: string, page: string, now = Date.now(), site = SITE): Promise<Response> {
  const res = await answer(req, store, key, page, now, site);
  res.headers.set('x-robots-tag', 'noindex');
  return res;
}

async function answer(req: Request, store: Store, key: string, page: string, now: number, sites: string): Promise<Response> {
  const url = new URL(req.url);
  const all = sitesOf(sites);
  const site = all[0] ?? SITE;
  page = page.replaceAll('{{sites}}', all.join(',')).replaceAll('{{site}}', site);
  // The origin allowed to read the answer: the asking page's when it is one of the sites, else the site's own.
  const origins = all.map((s) => new URL(s).origin);
  const asking = req.headers.get('origin');
  const allow = asking && origins.includes(asking) ? asking : new URL(site).origin;
  const res = await api(req, url, store, key, now, allow, !asking || origins.includes(asking));
  if (res) {
    if (origins.length > 1) res.headers.set('vary', 'origin');
    return res;
  }
  if (req.method === 'GET' && url.pathname === '/robots.txt') return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
  if (req.method === 'GET' && url.pathname === '/') return html(page.replace('{{id}}', ''));
  if (req.method === 'GET' && valid(url.pathname.slice(1))) {
    const id = url.pathname.slice(1);
    const link = await read(store, id, now);
    return html(page.replace('{{id}}', link ? id : ''), link ? 200 : 404);
  }
  return html(page.replace('{{id}}', ''), 404);
}

/** Answers OPTIONS and everything under /api; null for any other request. `fromSite` is false when a page of another site asks. */
async function api(req: Request, url: URL, store: Store, key: string, now: number, site: string, fromSite: boolean): Promise<Response | null> {
  if (req.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: { 'access-control-allow-origin': site, 'access-control-allow-methods': 'POST, GET', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' },
    });

  if (req.method === 'POST' && url.pathname === '/api') {
    if (!fromSite) return bad(site);
    const b = await body(req);
    if (!b) return bad(site);
    const { c, iv, ttl } = b;
    if (!cipher(c, iv) || typeof ttl !== 'number' || !TTLS.has(ttl)) return bad(site);
    // Counted only when the request would make a link.
    const wait = await braked(store, key, req, now);
    if (wait !== null) {
      const res = json({ error: 'A hundred links a day from one address; try tomorrow.' }, site, 429);
      res.headers.set('retry-after', String(wait));
      return res;
    }
    const exp = now + ttl * 1000;
    // 32^7 is 34 billion ids, so a clash is unlikely.
    for (let tries = 0; tries < 5; tries++) {
      const id = newId();
      if (await store.put(id, { c, iv: iv as string, exp })) return json({ id, exp }, site, 201);
    }
    return json({ error: 'Could not make a link; try again.' }, site, 503);
  }

  // Anything else under /api is a 404.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const id = url.pathname.slice(5);
    const link = req.method === 'GET' && valid(id) ? await read(store, id, now) : null;
    return link ? json({ c: link.c, iv: link.iv, exp: link.exp }, site) : gone(site);
  }
  return null;
}
