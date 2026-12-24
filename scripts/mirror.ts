/**
 * Changes a finished build for a host other than Cloudflare, such as the mirror on GitHub Pages (docs/mirror.md).
 * Without these settings the build is not changed:
 *
 *   - VITE_SITE_URL with a path ("/tinylittleoffice/"). Pages name files relatively, so only the manifest's id needs the
 *     path. Left as "/", the installed app would claim every page of the host.
 *   - VITE_CSP_META=1, for a host that sends no headers. Each page gets its Content-Security-Policy from _headers as a
 *     <meta>, without the directives a <meta> cannot carry (scripts/headers.ts metaPolicy).
 */
import { readFileSync, readdirSync, writeFileSync, type Dirent } from 'node:fs';
import { relative, resolve } from 'node:path';
import { headersFor, metaPolicy, pagePath } from './headers.ts';

/** The build's host, from the environment: the site's address, whether the policy goes in a <meta>, and the shortener's address (docs/self-host.md). */
export const hostOf = (env: Record<string, string | undefined>) => ({ site: env.VITE_SITE_URL ?? '', cspMeta: env.VITE_CSP_META === '1', tinier: env.VITE_TINIER ?? '' });

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** A page with the policy as a <meta> after its charset, before anything the policy governs. */
export function withPolicyMeta(page: string, policy: string): string {
  const charset = '<meta charset="utf-8" />';
  if (!page.includes(charset)) throw new Error('a page without <meta charset="utf-8" /> first: nowhere to put its policy');
  return page.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${attr(metaPolicy(policy))}" />`);
}

/** Changes the build in `dist` for its host. */
export function forHost(dist: string, { site, cspMeta }: { site: string; cspMeta: boolean }) {
  const path = /^https?:\/\//.test(site) ? new URL(site).pathname : '/';
  if (path !== '/') {
    const file = resolve(dist, 'manifest.webmanifest');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"id": "\/"/, `"id": ${JSON.stringify(path)}`));
  }
  if (!cspMeta) return;
  const headers = readFileSync(resolve(dist, '_headers'), 'utf8');
  const pages = (readdirSync(dist, { recursive: true, withFileTypes: true }) as Dirent[])
    .filter((f) => f.isFile() && f.name.endsWith('.html'))
    .map((f) => relative(dist, resolve(f.parentPath, f.name)).replaceAll('\\', '/'));
  for (const f of pages) {
    const policy = headersFor(headers, pagePath(f))['Content-Security-Policy'];
    if (policy) writeFileSync(resolve(dist, f), withPolicyMeta(readFileSync(resolve(dist, f), 'utf8'), policy));
  }
}
