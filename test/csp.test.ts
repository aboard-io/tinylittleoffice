// The site's Content-Security-Policy allows the site itself and the hosts in src/kit/core/network.ts, each only in the
// directives listed for it.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fillHeaders, headersFor, sources } from '../scripts/headers.ts';
import { reaches, type Directive } from '../src/kit/core/network.ts';

const raw = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const filled = fillHeaders(raw, { scripts: ["'sha256-x'"] });
const policies = [...filled.matchAll(/Content-Security-Policy: (.+)/g)].map((m) => m[1]);
const csp = policies[0];
const directive = (csp: string, name: string) =>
  csp
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find((d) => d[0] === name)
    ?.slice(1);

test('img-src: the site, data: and blob:, and no host', () => {
  // data: is for pictures drawn here (a QR code, an icon, a page, a trip's map from MapLibre), and blob: for files made
  // and shown here.
  expect(directive(csp, 'img-src')).toEqual(["'self'", 'data:', 'blob:']);
  expect(directive(csp, 'script-src')).toContain("'sha256-x'");
  expect(fillHeaders(raw, { scripts: [] })).not.toMatch(/\{\{[\w-]+\}\}/);
});

test('neither policy has frame-src or media-src, so default-src applies', () => {
  expect(policies).toHaveLength(2);
  for (const p of policies) {
    expect(directive(p, 'frame-src')).toBeUndefined();
    expect(directive(p, 'media-src')).toBeUndefined();
    expect(directive(p, 'default-src')).toEqual(["'self'"]);
    expect(directive(p, 'img-src')).not.toContain('https:');
  }
});

test("each directive has the site and the registry's hosts for it, and no others", () => {
  const own: Record<Directive, string[]> = { img: ["'self'", 'data:', 'blob:'], connect: ["'self'", 'data:'] };
  for (const d of Object.keys(own) as Directive[]) {
    const want = [...own[d], ...reaches().flatMap((r) => (r.csp?.includes(d) ? [`https://${r.host}`] : []))];
    expect(directive(csp, `${d}-src`)!.sort(), d).toEqual([...new Set(want)].sort());
  }
  // Each host is in the directives that the registry gives it, and in no others.
  for (const r of reaches()) {
    if (r.host === '*') continue;
    const named = reaches().filter((o) => o.host === r.host);
    for (const d of ['img', 'connect'] as Directive[]) expect(sources(d).includes(`https://${r.host}`), `${r.host} ${d}`).toBe(named.some((o) => o.csp?.includes(d)));
  }
  // A trip's map, live and as a picture (OpenFreeMap's style, tiles, sprites and fonts, loaded by MapLibre).
  expect(directive(csp, 'connect-src')).toEqual(["'self'", 'data:', 'https://tiles.openfreemap.org', 'https://nominatim.openstreetmap.org', 'https://tinier.tinylittleoffice.com']);
});

test('font-src: only the site, which serves IBM Plex from public/fonts/', () => {
  expect(directive(csp, 'font-src')).toEqual(["'self'"]);
});

test('cache: hashed files for a year, fonts for a month, pages and the worker not at all', () => {
  const cache = (path: string) => headersFor(raw, path)['Cache-Control'];
  for (const f of ['app-AbCd12_-.js', 'app-AbCd12_-.css', 'templates-write-AbCd12_-.js', 'lang-pt-br-AbCd12_-.js']) expect(cache(`/assets/${f}`), f).toBe('public, max-age=31536000, immutable');
  for (const page of ['/', '/write/', '/embed/']) expect(cache(page), page).toBe('no-cache, no-transform');
  // The browser asks for the worker each time, so a new list of files is found on the first online visit after a
  // deploy.
  expect(cache('/sw.js')).toBe('no-cache');
  expect(cache('/fonts/IBMPlexSans-Regular.woff2')).toBe('public, max-age=2592000');
  // All pages and files have the site's policy.
  expect(headersFor(raw, '/sw.js')['Content-Security-Policy']).toContain("worker-src 'self'");
});
