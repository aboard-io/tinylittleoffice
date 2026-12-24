/**
 * The site's fonts for pictures that scripts draw (scripts/make-cards.ts, scripts/icons.ts, scripts/sample-cards.ts).
 * The font files are inlined, so nothing is fetched and the machine's own fonts are not used.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../..');

/** The @font-face rules of src/styles/fonts.css that name a file, with each file as a data: URL. The local() fallbacks are left out. */
export function plexFaces(): string {
  const css = readFileSync(join(root, 'src/styles/fonts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/@font-face\s*\{[^}]*\}/g)]
    .filter((m) => m[0].includes("url('/fonts/"))
    .map((m) => m[0].replace(/url\('\/fonts\/([^']+)'\)/, (_, file: string) => `url('data:font/woff2;base64,${readFileSync(join(root, 'public/fonts', file)).toString('base64')}')`))
    .join('\n');
}

/**
 * Draws each page (1200 by 630) in Chromium and returns the pages as drawn. Requests are blocked except to the
 * origins in `from`. `prepare` may change a page first. A file name of '' draws nothing.
 */
export async function shoot(pages: [html: string, file: string][], prepare?: (tab: import('playwright').Page) => Promise<void>, from: string[] = []): Promise<string[]> {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await tab.route('**/*', (r) =>
    r.request().url().startsWith('data:') ||
    from.some((o) =>
      r
        .request()
        .url()
        .startsWith(o + '/'),
    )
      ? r.continue()
      : r.abort(),
  );
  const drawn: string[] = [];
  try {
    for (const [html, file] of pages) {
      await tab.setContent(html, { waitUntil: 'load' });
      await tab.evaluate(() => document.fonts.ready.then(() => undefined));
      if (from.length) await tab.waitForLoadState('networkidle');
      if (prepare) await prepare(tab);
      if (file) await tab.screenshot({ path: file, type: 'png' });
      drawn.push(await tab.content());
    }
  } finally {
    await browser.close();
  }
  return drawn;
}
