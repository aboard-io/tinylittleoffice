// What leaves the browser (docs/threat-model.md, "Checking it yourself"). The hosts named in the source must be in one
// list (src/kit/core/network.ts), and src/ may name a host only through that list. No analytics, error-reporting, font
// CDN or tag-manager host may appear. docs/network.md and /network must match the list. This reads the source and not a
// build.
import { test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { hostMatches, listed, reaches } from '../src/kit/core/network.ts';
import { networkDoc, networkPage } from '../scripts/network-doc.ts';

const root = join(import.meta.dirname, '..');
const TEXT = /\.(?:ts|js|mjs|html|css|json|svg|txt|webmanifest)$/;
const files = (dir: string): string[] =>
  (readdirSync(join(root, dir), { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
    .filter((f) => f.isFile() && TEXT.test(f.name) && !f.name.endsWith('.d.ts'))
    .map((f) => relative(root, join(f.parentPath, f.name)).replaceAll('\\', '/'));

/** Tests have made-up addresses (example.com, x.y) and do not ship. */
const isTest = (path: string) => /(^|\/)tests\/|\.test\.ts$/.test(path);
/** XML namespaces in SVG, .docx, .pptx, .xlsx and .gpx files, which are not fetched. */
const NAMESPACES = ['www.w3.org', 'schemas.openxmlformats.org', 'purl.org', 'www.topografix.com'];
const LOCAL = ['localhost', '127.0.0.1'];
/** The link dictionary is text from documents, with a template's link in it, and is not fetched. */
const WORDS = 'src/kit/core/dictionary-v2.ts';

/** The source without its comments: line comments, block comments, HTML comments, and a trailing " // …". */
const code = (text: string) =>
  text
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => !/^\s*(?:\/\/|\/\*|\*)/.test(line))
    .map((line) => line.replace(/\s\/\/\s.*$/, ''))
    .join('\n');
const hosts = (text: string) => [...text.matchAll(/https?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+|localhost)/gi)].map((m) => m[1].toLowerCase());

const source = [...files('src'), ...files('backends')];

test('the hosts in the source are in the list, localhost or a namespace', () => {
  const stray: string[] = [];
  for (const path of source) {
    if (isTest(path)) continue;
    for (const host of hosts(code(readFileSync(join(root, path), 'utf8')))) if (!listed(host) && !LOCAL.includes(host) && !NAMESPACES.includes(host)) stray.push(`${path}: ${host}`);
  }
  expect(stray).toEqual([]);
});

test('src/ names a host only through src/kit/core/network.ts', () => {
  const named: string[] = [];
  for (const path of files('src')) {
    if (isTest(path) || path === 'src/kit/core/network.ts' || path === WORDS) continue;
    for (const host of hosts(code(readFileSync(join(root, path), 'utf8')))) if (!LOCAL.includes(host) && !NAMESPACES.includes(host)) named.push(`${path}: ${host}`);
  }
  expect(named).toEqual([]);
});

test('the allowed namespaces are all still used', () => {
  const all = source.filter((p) => !isTest(p)).flatMap((p) => hosts(readFileSync(join(root, p), 'utf8')));
  for (const ns of NAMESPACES) expect(all, ns).toContain(ns);
});

/** Hosts for analytics, error reporting, fonts, tag managers and session recording, none of which may appear. */
const DENY = [
  'google-analytics.com',
  'googletagmanager.com',
  'doubleclick.net',
  'sentry.io',
  'sentry-cdn.com',
  'segment.com',
  'segment.io',
  'plausible.io',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'use.typekit.net',
  'hotjar.com',
  'mixpanel.com',
  'amplitude.com',
  'posthog.com',
  'fullstory.com',
  'clarity.ms',
  'bugsnag.com',
  'logrocket.com',
  'nr-data.net',
  'datadoghq.com',
  'cloudflareinsights.com',
];

test('no host for analytics, error reporting, fonts or tag managers is used', () => {
  const everywhere = [...source, ...files('public'), 'index.html', 'vite.config.ts', 'backends/cloudflare/site/wrangler.jsonc'];
  const found: string[] = [];
  for (const path of everywhere) {
    const text = readFileSync(join(root, path), 'utf8').toLowerCase();
    for (const host of DENY) if (text.includes(host)) found.push(`${path}: ${host}`);
  }
  expect(found).toEqual([]);
  for (const r of reaches())
    expect(
      DENY.some((d) => r.host.endsWith(d)),
      r.host,
    ).toBe(false);
});

test('each entry says what, when, why and how to stop it, and none is a picture or frame', () => {
  for (const r of reaches()) for (const k of ['host', 'what', 'carries', 'stops', 'by'] as const) expect(r[k], `${r.host} ${k}`).toMatch(/\S/);
  for (const r of reaches()) for (const d of r.csp ?? []) expect(['img', 'connect'], r.host).toContain(d);
  // No host serves pictures. A map's picture is drawn here (apps/trip/picture.ts) from what MapLibre loads.
  expect(
    reaches()
      .filter((r) => r.csp?.includes('img'))
      .map((r) => r.host),
  ).toEqual([]);
});

test('hostMatches: a "*." name, "*" and an exact name', () => {
  // A "*." name matches the hosts under it and not the name itself. Case is ignored.
  expect(hostMatches('*.example.org', 'a.example.org')).toBe(true);
  expect(hostMatches('*.example.org', 'A.B.EXAMPLE.ORG')).toBe(true);
  expect(hostMatches('*.example.org', 'example.org')).toBe(false);
  expect(hostMatches('*.example.org', 'badexample.org')).toBe(false);
  // "*" matches no host, and an exact name only itself.
  for (const h of ['*', 'example.org', '']) expect(hostMatches('*', h), h).toBe(false);
  expect(hostMatches('tiles.openfreemap.org', 'TILES.openfreemap.org')).toBe(true);
  expect(hostMatches('tiles.openfreemap.org', 'x.tiles.openfreemap.org')).toBe(false);
  expect(listed('tiles.openfreemap.org')).toBe(true);
  // OpenStreetMap's own tile servers are not used, because their policy does not allow this kind of use.
  expect(listed('tile.openstreetmap.org')).toBe(false);
  expect(listed('upload.wikimedia.org')).toBe(false);
});

// test/lints.test.ts checks that docs/network.md and public/network.html are up to date (npm run docs:network writes
// them).
test('docs/network.md and public/network.html name all hosts', () => {
  // The page has no script and requests only the site's icon.
  expect(networkPage()).not.toMatch(/<script/i);
  for (const r of reaches()) if (r.host !== '*') expect(networkDoc(), r.host).toContain(r.host);
});
