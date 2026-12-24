/**
 * Writes docs/network.md and public/network.html (the site's /network) from src/kit/core/network.ts: every request
 * the site can make, when, what it carries and what stops it. The words around the list are PROSE, below. The page is
 * plain HTML with no script.
 *
 *   node scripts/network-doc.ts           write both
 *   node scripts/network-doc.ts --check   write nothing; fail if either is stale
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NETWORK, reaches, type Reach } from '../src/kit/core/network.ts';
import { generate } from './generated.ts';

const CSP: Record<string, string> = { connect: 'connect-src', img: 'img-src' };

const hostWords = (r: Reach) => (r.host === '*' ? 'any https address' : `\`${r.host}\``);
const allowedBy = (r: Reach) => (r.csp ? r.csp.map((d) => `\`${CSP[d]}\``).join(', ') : r.host === NETWORK.site.host ? "`'self'`" : 'none: it opens in a new tab');

const PROSE = `# What leaves your browser

Tiny Little Office keeps a document in its link. Opening one asks the site for its own files. This page lists every
request the site can make: when it happens, what it carries, and what stops it. The Content-Security-Policy in
\`public/_headers\` allows only the hosts listed here, so the browser refuses any other.

## Every request the site can make

{{requests}}

A document fetches nothing from another site except a trip's map. A picture kept by a host (an \`image\` fence,
src/doc/image.ts) is drawn on the site as a card with its words, and nothing is fetched. A page built on the library
fetches such a picture from its own host, if that page's own policy allows it.

## More about each

- **The map.** OpenFreeMap needs no key and sets no limit. MapLibre draws the map in the browser. It is a file of the
  site's own, fetched with the first map. The Trip Planner asks for the map while it is on the screen. A trip drawn on
  a slide, a page, an outline's item, a card or an export becomes a picture, made once a visit from only the tiles it
  needs. That picture is written into the file made from it (a card, a PDF, a PNG, a PowerPoint).
- **Short links.** The service holds ciphertext it cannot read. The key is in the short link's fragment, which browsers
  never send (backends/tinier/tinier.ts).
- **A preview.** The shared link carries the card's id in its path (\`/c/<id>\`, before the "#"). That page is the app's
  page with the card's tags. The card is deleted after a month (backends/cards/cards.ts).
- **Sharing to a service.** Share's Bluesky, Mastodon, X and LinkedIn open that service's own compose box in a new tab.
  No script of theirs runs here. The link is the document, so whoever reads the post can read the document.
- **Fonts and icons.** The site serves them itself. The policy's \`font-src\` is \`'self'\`.
- **Offline.** The service worker (\`src/sw.ts\`) asks only the site, and only for its files. When it is installed it
  keeps the home page, a page for each app, the app file, its stylesheet, the manifest, the icons and the Latin fonts.
  Later it keeps each file a page fetches. It asks the network for a page first, so a visit online is never stale. It
  never keeps a document, or a shared link's \`/c/<id>\` page.
- **Links.** A link in a document that leaves the site opens only after the reader sees where it goes and chooses Go
  (kit/ui/link-guard.ts). It opens in a new tab with no referrer.

## Telemetry

There is none: no analytics, no error reporting, no fonts or scripts from a CDN and no tag manager.
\`test/network.test.ts\` reads the source and fails on any such host.

## How this page is kept true

\`scripts/network-doc.ts\` (\`npm run docs:network\`) writes it from \`src/kit/core/network.ts\`. Every module that asks the
web takes its host from that list. \`test/network.test.ts\` fails when the source names a host that is not on the list,
or when this page is stale. \`scripts/headers.ts\` writes the policy's \`connect-src\` and \`img-src\` from the same list,
and \`test/csp.test.ts\` checks them.
`;

/* ---------- Markdown ---------- */

const cell = (s: string) => s.replace(/\|/g, '\\|');

function requestsMd(): string {
  const rows = reaches().map((r) => `| ${hostWords(r)} | ${cell(r.what)} | ${r.when} | ${cell(r.carries)} | ${cell(r.stops)} | ${cell(r.by)} | ${allowedBy(r)} |`);
  return ['| Host | What | When | What it carries | What stops it | Made by | Allowed by |', '| --- | --- | --- | --- | --- | --- | --- |', ...rows].join('\n');
}

export function networkDoc(): string {
  const head = '<!-- Generated from src/kit/core/network.ts by scripts/network-doc.ts (npm run docs:network). Do not edit: change the list or the script. -->\n\n';
  return head + PROSE.replace('{{requests}}', requestsMd());
}

/* ---------- The page ---------- */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The prose's inline marks: `code` and **bold**. */
const inline = (s: string) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

function requestsHtml(): string {
  return reaches()
    .map(
      (r) => `<section class="reach">
<h3>${r.host === '*' ? 'Any https address' : `<code>${esc(r.host)}</code>`}</h3>
<p>${esc(r.what)}.</p>
<dl>
<dt>When</dt><dd>${esc(r.when)}</dd>
<dt>Carries</dt><dd>${esc(r.carries)}</dd>
<dt>Stopped by</dt><dd>${esc(r.stops)}</dd>
<dt>Made by</dt><dd><code>${esc(r.by)}</code></dd>
<dt>Allowed by</dt><dd>${inline(allowedBy(r))}</dd>
</dl>
</section>`,
    )
    .join('\n');
}

/** The prose as HTML: headings, paragraphs, lists of "- " items, and the generated list. */
function proseHtml(): string {
  return PROSE.trim()
    .split(/\n{2,}/)
    .map((block) => {
      if (block === '{{requests}}') return requestsHtml();
      const h = /^(#{1,3}) (.+)$/.exec(block);
      if (h) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      if (block.startsWith('- '))
        return `<ul>\n${block
          .split(/\n(?=- )/)
          .map((li) => `<li>${inline(li.slice(2).replace(/\s*\n\s*/g, ' '))}</li>`)
          .join('\n')}\n</ul>`;
      return `<p>${inline(block.replace(/\s*\n\s*/g, ' '))}</p>`;
    })
    .join('\n');
}

/** The three faces this page needs, from the site's own files. */
const FACES = [
  ['IBM Plex Sans', 'IBMPlexSans-Regular', 400],
  ['IBM Plex Sans', 'IBMPlexSans-SemiBold', 600],
  ['IBM Plex Mono', 'IBMPlexMono-Regular', 400],
]
  .map(([family, file, weight]) => `@font-face{font-family:'${family}';src:url(./fonts/${file}.woff2) format('woff2');font-weight:${weight};font-display:swap}`)
  .join('\n');

const STYLE = `${FACES}
:root{--bg:hsl(0 0% 97.5%);--surface:hsl(0 0% 100%);--border:hsl(240 4.9% 83.9%);--ink:hsl(240 5.9% 10%);--ink-2:hsl(240 5.3% 26.1%);--ink-3:hsl(240 5.2% 33.9%);--accent:hsl(243.4 75.4% 58.6%);--code:hsl(240 4.8% 95.9%);color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:hsl(240 6% 8%);--surface:hsl(240 5.1% 15%);--border:hsl(240 5.3% 58%);--ink:hsl(240 9.1% 91.8%);--ink-2:hsl(240 7.3% 84%);--ink-3:hsl(240 5.6% 73%);--accent:hsl(229.4 100% 78.3%);--code:hsl(240 5.7% 18.2%)}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%}
main{max-width:760px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:1.75rem;line-height:1.2;margin:.5rem 0 1rem}
h2{font-size:1.25rem;margin:2.25rem 0 .75rem}
h3{font-size:1rem;margin:0 0 .25rem;overflow-wrap:anywhere}
a{color:var(--accent)}
code{font:.9em 'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);padding:.05em .3em;border-radius:4px;overflow-wrap:anywhere}
ul{padding-left:1.25rem}
li{margin:.4rem 0}
.home{font-size:.95rem}
.reach{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:12px 16px;margin:12px 0}
.reach p{margin:0 0 .5rem;color:var(--ink-2)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:0;font-size:.95rem}
dt{color:var(--ink-3)}
dd{margin:0}
@media (max-width:480px){dl{grid-template-columns:1fr}dd{margin-bottom:6px}}
.note{color:var(--ink-3);font-size:.9rem}`;

export function networkPage(): string {
  return `<!doctype html>
<!-- Generated from src/kit/core/network.ts by scripts/network-doc.ts (npm run docs:network). Do not edit. -->
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>What leaves your browser · Tiny Little Office</title>
<meta name="description" content="Every request Tiny Little Office can make: when, what it carries, and what stops it." />
<link rel="icon" href="favicon.svg" type="image/svg+xml" />
<style>
${STYLE}
</style>
</head>
<body>
<main>
<p class="home"><a href="./">Tiny Little Office</a></p>
${proseHtml()}
<p class="note">Written from <code>src/kit/core/network.ts</code>. The same page is <code>docs/network.md</code> in the repository.</p>
</main>
</body>
</html>
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate({ 'docs/network.md': networkDoc(), 'public/network.html': networkPage() }, 'npm run docs:network');
