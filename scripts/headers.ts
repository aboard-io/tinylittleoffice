/**
 * Fills the placeholders in public/_headers at the end of a build (vite.config.ts): {{scripts}} is the hash of every
 * script the pages carry, and {{img}} and {{connect}} are the hosts in src/kit/core/network.ts. Also reads _headers
 * as the host does.
 */
import { createHash } from 'node:crypto';
import { origin, reaches, type Directive } from '../src/kit/core/network.ts';

/** A script's hash as the policy writes it: 'sha256-…'. */
export const scriptHash = (code: string) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`;

/** The inline scripts of a page that run: every <script> without a src that is not JSON-LD and not empty. */
export const inlineScripts = (page: string): string[] =>
  [...page.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/(?:ld\+)?json")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((code) => code.trim());

/** The sources network.ts allows for a directive, as "https://host". */
export function sources(directive: Directive): string[] {
  return reaches()
    .filter((r) => r.csp?.includes(directive))
    .map((r) => `https://${r.host}`)
    .filter((s, i, all) => all.indexOf(s) === i);
}

/**
 * The headers file with its placeholders filled. When `tinier` (VITE_TINIER) is an address, the policy allows it in
 * place of tinier.tinylittleoffice.com, for a copy with its own shortener (docs/self-host.md).
 */
export function fillHeaders(text: string, { scripts, tinier }: { scripts: string[]; tinier?: string }): string {
  const own = tinier && /^https?:\/\//.test(tinier) ? new URL(tinier).origin : '';
  const connect = sources('connect').map((s) => (own && s === origin('tinier') ? own : s));
  // Each source with a space before it, so an empty list adds nothing.
  const after = (list: string[]) => list.map((s) => ` ${s}`).join('');
  return text
    .replaceAll(' {{scripts}}', after(scripts))
    .replaceAll(' {{img}}', after(sources('img')))
    .replaceAll(' {{connect}}', after(connect));
}

/**
 * The headers _headers gives a path, as Cloudflare reads it. Every rule that matches applies, in order: "*" matches
 * the rest of the path and ":name" one segment. Repeated values are joined with ", ", and "! Name" removes a header.
 */
export function headersFor(text: string, path: string): Record<string, string> {
  const out: Record<string, string> = {};
  let on = false;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = line
        .trim()
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/:\w+/g, '[^/]+');
      on = new RegExp(`^${pattern}$`).test(path);
    } else if (on) {
      const drop = /^\s*!\s*(.+)$/.exec(line);
      const set = /^\s*([^:]+):\s*(.*)$/.exec(line);
      if (drop) delete out[drop[1].trim()];
      else if (set) out[set[1]] = out[set[1]] ? `${out[set[1]]}, ${set[2]}` : set[2];
    }
  }
  return out;
}

/** The directives a browser ignores in a <meta> policy (CSP Level 3, §3.3). */
export const NOT_IN_META = ['frame-ancestors', 'report-uri', 'sandbox'];

/** A policy without those directives. */
export const metaPolicy = (policy: string): string =>
  policy
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !NOT_IN_META.includes(d.split(/\s+/)[0]))
    .join('; ');

/** The policy in a page's own <meta>, or null. */
export const pageMetaPolicy = (page: string): string | null =>
  /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/
    .exec(page)?.[1]
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&') ?? null;

/** The path a built page is served at: "index.html" at "/", "write/index.html" at "/write/". */
export const pagePath = (file: string): string => `/${file.replace(/(^|\/)index\.html$/, '$1')}`;
