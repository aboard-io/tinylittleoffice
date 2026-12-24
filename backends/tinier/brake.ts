/**
 * What the shortener, the cards and the journal share: the daily limit, the sites that may call (SITE), a bounded
 * read of a request's body, and the JSON answer with its headers.
 *
 * The limit: one address may make DAILY things a UTC day in each service. The count is stored under
 * base64url(sha256(key ‖ day ‖ address)). The key is a secret of each deployment (BRAKE_KEY). Without the key a row
 * does not reveal the address; whoever has it can test an address against the rows. The sweep keeps today's and
 * yesterday's counts.
 */

/** Adds one under `h` on `day` and returns the count, at most DAILY + 1. */
export interface Counter {
  count(h: string, day: number): Promise<number>;
}

/** The deployment's BRAKE_KEY. Throws without one, with a message that says how to set it. */
export function brakeKey(key: string | undefined, config = 'backends/cloudflare/tinier/wrangler.jsonc', dev = 'backends/cloudflare/tinier/.dev.vars', run = 'npm run tinier:dev'): string {
  if (!key) throw new Error(`BRAKE_KEY is not set. Run \`npx wrangler secret put BRAKE_KEY -c ${config}\`, or put BRAKE_KEY=… in ${dev} for \`${run}\`.`);
  return key;
}

/**
 * The site whose pages may call the services, and the only place a short link may lead. The variable SITE may list
 * several, separated by commas, the site's own first. Each is an origin, with a path when the copy is not at its
 * host's root, as the mirror is ("https://aboard-io.github.io/tinylittleoffice", docs/mirror.md).
 */
export const SITE = 'https://tinylittleoffice.com';

/** The sites in SITE, without a trailing "/". */
export const sitesOf = (site: string): string[] =>
  site
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

export const HSTS = 'max-age=31536000; includeSubDomains';
/** A JSON answer that pages of `site` may read. */
export const json = (body: unknown, site: string, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'access-control-allow-origin': site, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'strict-transport-security': HSTS },
  });

/** How many things one address may make in a UTC day. */
export const DAILY = 100;
export const DAY_MS = 86_400_000;
/** Days since 1970-01-01, UTC. */
export const dayOf = (now: number) => Math.floor(now / DAY_MS);

// The site's base64url (src/kit/core/codec.ts): "~" in place of "-", where a pasted link could break across lines.
export const b64 = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '~')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** The key an address is counted under. */
export async function brakeHash(key: string, day: number, address: string): Promise<string> {
  return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key}\n${day}\n${address}`)));
}

/** A request's body as text, or null when it is over `most` bytes or not UTF-8. It stops reading at the limit. */
export async function bodyText(req: Request, most: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return '';
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(all);
  } catch {
    return null;
  }
}

/**
 * Counts one for the asking address. Past DAILY, returns the seconds until the next UTC day (for Retry-After), else
 * null. Call it only when the request would make something.
 */
export async function braked(counter: Counter, key: string, req: Request, now: number): Promise<number | null> {
  const day = dayOf(now);
  if ((await counter.count(await brakeHash(key, day, req.headers.get('cf-connecting-ip') ?? ''), day)) <= DAILY) return null;
  return Math.ceil(((day + 1) * DAY_MS - now) / 1000);
}
