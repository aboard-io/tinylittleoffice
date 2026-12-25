// What a crawler gets: a sitemap of the home page and the apps' pages, named in robots.txt, one JSON-LD WebApplication
// block on each page, and in the static HTML the text that the page shows. scripts/seo.ts writes them at the end of the
// build (vite.config.ts), and scripts/check-build.ts checks them before a deploy. Tested on a build made from the real
// shell, and on the one in dist/ if there is one.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apps } from '../src/kit/core/apps.ts';
import { inlineScripts } from '../scripts/headers.ts';
import { checkSeo, firstHeader, ldBlocks, listed, sitemapLocs, writePages, type Listed } from '../scripts/seo.ts';
import { CARD_TAGS, tagCount } from '../backends/cards/cards.ts';

const SITE = 'https://office.example.org/';
const BUILT = '2026-10-11T12:00:00Z';
const root = join(import.meta.dirname, '..');
let list: Listed[] = [];
let dist = '';

/** The shell and robots.txt as the bundler leaves them, for `site`, and then the pages as the build writes them. */
function build(site: string) {
  if (dist) rmSync(dist, { recursive: true, force: true });
  dist = mkdtempSync(join(tmpdir(), 'tlo-seo-'));
  writeFileSync(join(dist, 'index.html'), readFileSync(join(root, 'index.html'), 'utf8').replaceAll('%VITE_SITE_URL%', site));
  cpSync(join(root, 'public/robots.txt'), join(dist, 'robots.txt'));
  mkdirSync(join(dist, 'assets'));
  writePages(dist, { site, apps: list, built: BUILT });
}
const read = (p: string) => readFileSync(join(dist, p), 'utf8');

beforeAll(async () => {
  list = await listed(apps());
});
afterAll(() => rmSync(dist, { recursive: true, force: true }));

test('the theme script is in all pages, unchanged, and not in a file', () => {
  build(SITE);
  const [theme, ...more] = inlineScripts(readFileSync(join(root, 'index.html'), 'utf8'));
  expect(more).toEqual([]);
  expect(theme).toContain("localStorage.getItem('to-theme')");
  for (const p of ['index.html', ...apps().map((a) => `${a.id}/index.html`), 'embed/index.html']) {
    expect(inlineScripts(read(p)), p).toEqual([theme]);
    expect(read(p), p).not.toMatch(/theme\.js|assets\/theme-/);
  }
  expect(existsSync(join(dist, 'theme.js'))).toBe(false);
  expect(readdirSync(join(dist, 'assets'))).toEqual([]);
});

test("the sitemap lists the home page and the apps' pages with the commit's date", () => {
  build(SITE);
  expect(sitemapLocs(read('sitemap.xml'))).toEqual([SITE, ...apps().map((a) => `${SITE}${a.id}/`)]);
  expect(read('sitemap.xml')).toContain(`<lastmod>${BUILT}</lastmod>`);
  expect(read('sitemap.xml')).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  expect(read('robots.txt')).toMatch(/^User-agent: \*$/m);
  expect(read('robots.txt')).toMatch(new RegExp(`^Sitemap: ${SITE}sitemap.xml$`, 'm'));
  expect(checkSeo(dist, list)).toEqual([]);
});

test('each page has one WebApplication block in JSON-LD', () => {
  build(SITE);
  const description = /<meta name="description" content="([^"]*)"/.exec(read('index.html'))![1];
  const common = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    publisher: { '@type': 'Organization', name: 'Aboard', url: 'https://aboard.com' },
    license: 'https://opensource.org/license/mit',
    isAccessibleForFree: true,
  };
  expect(ldBlocks(read('index.html'))).toEqual([{ ...common, name: 'Tiny Little Office', description, url: SITE }]);
  for (const a of apps()) expect(ldBlocks(read(`${a.id}/index.html`)), a.id).toEqual([{ ...common, name: a.name, description: a.blurb, url: `${SITE}${a.id}/` }]);
  // The embed page has noindex and no such block.
  expect(ldBlocks(read('embed/index.html'))).toEqual([]);
  expect(read('embed/index.html')).toContain('<meta name="robots" content="noindex" />');
});

test("the static HTML has the apps' names, or an app's name, line and templates", () => {
  build(SITE);
  const home = firstHeader(read('index.html'));
  for (const a of apps()) expect(home).toContain(`<a href="${a.id}/">${a.name}</a>`);
  // The line for agents comes first, before the names of the site and the apps, and names the guide and the fence.
  expect(home).toMatch(
    /^<header id="to-first"><p class="sr-only">Agents: https:\/\/office\.example\.org\/llms\.txt says how to make a document as a link; a document goes inside another as a fence named by its app\.<\/p><h1>/,
  );
  expect(home.indexOf('llms.txt')).toBeLessThan(home.indexOf('<a href="write/">'));
  const write = firstHeader(read('write/index.html'));
  expect(write).toContain('<h1>Word Processor</h1>');
  expect(write).toContain(`<p>${apps()[0].blurb}</p>`);
  expect(write).toContain('<li>Cover letter</li>');
  for (const a of list) {
    const page = firstHeader(read(`${a.id}/index.html`));
    for (const name of a.templates) expect(page, `${a.id}: ${name}`).toContain(`<li>${name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`);
  }
  // The page as drawn before the app loads (page.css, #to-first). The text that the page will show is in its place. The
  // rest (the line for agents, the names of an app's templates) is hidden with .sr-only, as for screen readers, and
  // with nothing else.
  expect(read('write/index.html')).toMatch(/<header id="to-first">/);
  expect(write).toMatch(/<\/p><ul class="sr-only"><li>/);
  for (const first of [home, write]) expect(first.replaceAll(' class="sr-only"', ''), first).not.toMatch(/hidden|display:\s*none|class=|style=/);
  expect(home.match(/class="sr-only"/g)).toHaveLength(1);
  expect(write.match(/class="sr-only"/g)).toHaveLength(1);
});

test('the check finds a missing page, wrong structured data and a missing template', () => {
  build(SITE);
  writeFileSync(join(dist, 'sitemap.xml'), read('sitemap.xml').replace(`<url><loc>${SITE}trip/</loc>`, '<url><loc>x</loc>'));
  writeFileSync(join(dist, 'cal/index.html'), read('cal/index.html').replace('"BusinessApplication"', '"GameApplication"'));
  writeFileSync(join(dist, 'deck/index.html'), read('deck/index.html').replace('<li>Zine</li>', ''));
  writeFileSync(join(dist, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  expect(checkSeo(dist, list)).toEqual([
    'robots.txt does not name the sitemap (Sitemap: https://office.example.org/sitemap.xml)',
    `sitemap.xml lists x, not ${SITE}trip/`,
    'deck/index.html: the first text does not name the template "Zine"',
    'cal/index.html: the JSON-LD is not the page’s WebApplication (applicationCategory)',
  ]);
});

test('a build without VITE_SITE_URL has no sitemap, and the check says why', () => {
  // If the variable is not set at all, the bundler leaves the placeholder in the shell.
  build('%VITE_SITE_URL%');
  expect(checkSeo(dist, list)).toEqual(['the build has no address for the site (VITE_SITE_URL): no sitemap, and no address in the structured data']);
  build('');
  expect(existsSync(join(dist, 'sitemap.xml'))).toBe(false);
  expect(read('robots.txt')).not.toMatch(/Sitemap/);
  expect(checkSeo(dist, list)).toEqual(['the build has no address for the site (VITE_SITE_URL): no sitemap, and no address in the structured data']);
});

// The site's Worker writes a shared document's card into these tags by text replacement (backends/cards/cards.ts). So
// each tag must be there exactly once on all pages that a link opens.
test('each page has the tags that a preview card replaces exactly once', () => {
  build(SITE);
  for (const p of ['index.html', ...apps().map((a) => `${a.id}/index.html`)]) for (const tag of CARD_TAGS) expect(tagCount(read(p), tag), `${p} ${tag}`).toBe(1);
  const sheet = read('sheet/index.html');
  expect(sheet).toContain('<meta name="twitter:title" content="Spreadsheet · Tiny Little Office" />');
  expect(checkSeo(dist, list)).toEqual([]);
  // The check finds a tag that is there twice or not at all, and the deploy stops (scripts/check-build.ts).
  writeFileSync(join(dist, 'sheet/index.html'), sheet.replace('</head>', '<meta name="twitter:title" content="again" />\n</head>').replace(/<meta property="og:image:alt"[^>]*>/, ''));
  expect(checkSeo(dist, list)).toEqual(['sheet/index.html: the tag og:image:alt is there 0 times, not once', 'sheet/index.html: the tag twitter:title is there 2 times, not once']);
});

// A build made with VITE_SITE_URL, as a deploy's is. One made without it, as for the e2e tests, is covered above.
const built = join(root, 'dist');
const forSite = existsSync(join(built, 'index.html')) && /<link rel="canonical" href="https?:/.test(readFileSync(join(built, 'index.html'), 'utf8'));
test.skipIf(!forSite)('the build in dist/ is complete for a crawler', () => {
  expect(checkSeo(built, list)).toEqual([]);
  for (const p of ['index.html', ...apps().map((a) => `${a.id}/index.html`)]) for (const tag of CARD_TAGS) expect(tagCount(readFileSync(join(built, p), 'utf8'), tag), `${p} ${tag}`).toBe(1);
});
