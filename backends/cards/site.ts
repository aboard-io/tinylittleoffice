/**
 * The site's Worker as a function of a request. The built site is static files; this answers only the preview cards'
 * paths (cards.ts). On Cloudflare every other path skips the Worker (`run_worker_first` in
 * cloudflare/site/wrangler.jsonc), so page views do not count against the plan's daily requests.
 */
import { cardPage, cardPng, postCard, type CardStore, type Edge } from './cards.ts';

export interface Site {
  /** The built files (the ASSETS binding). */
  assets: { fetch(req: Request): Promise<Response> };
  store: CardStore;
  /** The secret for the daily counts (brake.ts). */
  key: string;
  edge: Edge;
  now: number;
}

const none = () => new Response('No such card, or it has expired.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleSite(req: Request, { assets, store, key, edge, now }: Site): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === '/card') return req.method === 'POST' ? postCard(req, store, key, now) : none();
  if (url.pathname.startsWith('/card/')) {
    const id = /^\/card\/([a-z0-9]{7,12})\.png$/.exec(url.pathname)?.[1];
    return id && req.method === 'GET' ? cardPng(req, id, store, edge, now) : none();
  }
  const shared = /^\/c\/([a-z0-9]{7,12})$/.exec(url.pathname)?.[1];
  if (shared && req.method === 'GET')
    return cardPage(req, shared, store, edge, now, `${url.origin}/card/${shared}.png`, (app) => assets.fetch(new Request(`${url.origin}/${app}/`, req)), `${url.origin}/`);
  return assets.fetch(req);
}
