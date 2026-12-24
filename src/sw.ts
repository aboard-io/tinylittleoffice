/**
 * The service worker, which makes the site open offline. It is registered only while Save in browser is on, and
 * removed with its caches when that is turned off (kit/share/offline.ts). A private visit has none.
 *
 * - At install it caches this build's files: the pages, the app file, the stylesheet, the manifest, the icons and the
 *   Latin fonts. scripts/sw-manifest.ts writes the list and the cache's name into dist/sw.js.
 * - A file with a hash in its name (the app file, templates, a language) and a font are cached when first requested,
 *   and served from the cache after that. A hashed file does not change.
 * - Pages and the site's other files are fetched from the network first, so that an online visit is up to date, and
 *   from the cache when that fails. Only the pages in the list are cached, by their address without a query. A shared
 *   link's "/c/<id>" page contains a card's words, so it is not cached. No part of a document is cached: it is after
 *   the "#", which does not reach the worker.
 * - A new build has a new sw.js, because the list and the cache's name change. The browser installs it on the next
 *   online visit, and it then deletes the older builds' caches.
 *
 * It has no imports, because it is built as its own entry (vite.config.ts) and registered as a classic worker.
 */

interface Waiting extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface Fetching extends Waiting {
  request: Request;
  respondWith(r: Promise<Response>): void;
}
interface WorkerScope {
  addEventListener(type: 'install' | 'activate', listener: (e: Waiting) => void): void;
  addEventListener(type: 'fetch', listener: (e: Fetching) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  registration: { scope: string };
  location: { origin: string };
}
const scope = self as unknown as WorkerScope;

/** This build's cache and the files to cache at install, relative to the site's root. scripts/sw-manifest.ts fills it in. */
const BUILD: { cache: string; files: string[] } = JSON.parse('{"cache":"tlo-dev","files":[]}');
/** The prefix of the caches' names. The kit deletes every cache with it when Save in browser is turned off. */
const PREFIX = 'tlo-';

const root = scope.registration.scope;
/** The addresses of the pages in the list. */
const pages = new Set(BUILD.files.filter((f) => f === '' || f.endsWith('/')).map((f) => new URL(f, root).href));
/** A file that does not change under its name: one with a hash, or a font. */
const lasting = (url: URL) => /-[\w-]{8}\.(?:js|css)$/.test(url.pathname) || /\/fonts\/[^/]+\.woff2$/.test(url.pathname);

scope.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(BUILD.cache)
      .then((cache) => cache.addAll(BUILD.files.map((f) => new URL(f, root).href)))
      .then(() => scope.skipWaiting()),
  );
});

scope.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== BUILD.cache).map((k) => caches.delete(k))))
      .then(() => scope.clients.claim()),
  );
});

/** From the cache, or else from the network and then cached. */
async function cacheFirst(request: Request): Promise<Response> {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await (await caches.open(BUILD.cache)).put(request, response.clone());
  return response;
}

/** From the network, or else the cache. A page in the list is cached again, by its address without a query. */
async function networkFirst(request: Request, url: URL): Promise<Response> {
  const page = url.origin + url.pathname;
  try {
    const response = await fetch(request);
    if (response.ok && !url.search && pages.has(page)) await (await caches.open(BUILD.cache)).put(page, response.clone());
    return response;
  } catch (err) {
    const kept = await caches.match(pages.has(page) ? page : request);
    if (kept) return kept;
    throw err;
  }
}

scope.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.location.origin) return;
  e.respondWith(lasting(url) ? cacheFirst(request) : networkFirst(request, url));
});
