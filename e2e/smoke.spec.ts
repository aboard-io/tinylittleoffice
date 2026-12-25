/**
 * A quick check of the built site, on a desktop (Chromium) and at iPhone size (WebKit, 390 by 844): the home page
 * loads, the Word Processor opens from it, its Display Link shows, nothing throws, nothing is wider than the screen,
 * and axe finds nothing. With SHOTS set, a screenshot of each is saved there.
 *
 * Also the number of requests, read from the page's own timing in Chromium, which reports the first paint. The home
 * page and each app's page request at most five files before the first paint of a first visit: the page, the app file,
 * the stylesheet and the two Latin fonts. A second page in the same visit loads none of them again, because hashed
 * files are cached for a year (public/_headers). A page in French loads only the French file in addition.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { link } from './link.ts';

const SHOTS = process.env.SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()!.width}.png`, fullPage: false });
}
// The theme script turns off zooming on iOS, so that a tap in a field does not zoom. iOS still allows a pinch. axe's
// meta-viewport rule cannot know that, so it is left out on the phone.
const axe = (page: Page) => new AxeBuilder({ page }).disableRules(['meta-viewport']).analyze();
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the home page loads, the Word Processor opens, and axe finds nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.locator('.to-app-name').first()).toHaveText('Word Processor');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'home');
  expect((await axe(page)).violations).toEqual([]);

  await page.locator('.to-app-open').first().click();
  await expect(page).toHaveURL(/#\/b2\/write$/);
  const area = page.locator('to-write-editor to-text .tx');
  await expect(area).toBeVisible();
  await area.click();
  await page.keyboard.type('A line written on the phone.');
  await expect.poll(() => link(page)).toMatch(/#\/b2\/write\/[wv]/);
  await expect(area.locator('p')).toHaveText('A line written on the phone.');
  // Done on the phone's keyboard: the text loses the focus, and the header shows again (kit/ui/chrome.ts).
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // A new document is named by its first words.
  await expect(page.locator('.to-title')).toHaveValue('A line written on the phone.');
  await page.locator('.to-title').fill('Hello');
  await page.locator('.to-title').press('Enter');
  await expect(page).toHaveTitle('Hello · Tiny Little Office');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'write');
  expect((await axe(page)).violations).toEqual([]);

  // The Insert menu opens on the screen, and Escape closes it. On a phone the bar shows only with the focus in the
  // document and is otherwise inert (indoc in kit/ui/chrome.ts), so tap the text first.
  await area.click();
  await page.getByRole('button', { name: 'Insert' }).click();
  await expect(page.locator('to-insert [role=menu]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('to-insert [role=menu]')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Insert' })).toBeFocused();

  // The Display Link has the pages and no editor, and nothing is wider than the screen. A tap on Edit goes back.
  const editing = page.url();
  await page.goto(`${editing}?d`);
  await page.reload();
  await expect(page.locator('.to-display-page svg')).toBeVisible();
  await expect(page.locator('to-write-editor')).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'display');
  expect((await axe(page)).violations).toEqual([]);
  await page.locator('.to-display-edit').click();
  await expect(area).toBeVisible();
  await expect(area.locator('p')).toHaveText('A line written on the phone.');

  // The drawer opens, and the Theme select turns the page dark.
  await page.locator('.to-burger').click();
  await expect(page.locator('dialog.to-drawer')).toBeVisible();
  await shot(page, 'drawer');
  await page.locator('.to-drawer select').nth(1).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.keyboard.press('Escape');
  await shot(page, 'write-dark');
  expect(errors).toEqual([]);
});

test('a link that leaves the site asks first, in a dialog on the screen', async ({ page }) => {
  // "Read [the report](https://reports.example/q3) today." as a link in the codec's uncompressed form: "r" and
  // base64url.
  await page.goto(`/#/v1/write/r${Buffer.from('Read [the report](https://reports.example/q3) today.\n').toString('base64url')}`);
  const link = page.locator('to-write-editor to-text .tx a').first();
  await expect(link).toBeVisible();
  await link.click();
  await page.getByRole('button', { name: 'Open link' }).click();
  const dialog = page.locator('to-dialog.to-link-guard dialog[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.lg-host')).toHaveText('reports.example');
  await expect(dialog.locator('.lg-cancel')).toBeFocused();
  const box = (await dialog.locator('.to-dialog-inner').boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'link-guard');
  expect((await axe(page)).violations).toEqual([]);
  await dialog.locator('.lg-cancel').click();
  await expect(dialog).toHaveCount(0);
});

test("the browser's own font size counts: at 20px a rem is 20 × 1.3", async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the default size is set through Chromium');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 20, fixed: 13 } });
  await page.goto('/');
  await expect(page.locator('.to-app-name').first()).toHaveText('Word Processor');
  const px = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  // BASE in kit/ui/zoom.ts: the normal size is 1.3 times the browser's default.
  expect(await px('html')).toBeCloseTo(26, 1);
  expect(await px('.to-header')).toBeCloseTo(26, 1);
});

interface Fetched {
  /** The files requested before the first paint, by path, with what requested each. */
  beforePaint: { path: string; by: string }[];
  /**
   * The files that the page has requested so far, by path, and whether each came over the network and not from a cache.
   */
  all: { path: string; network: boolean }[];
}
const fetched = (page: Page): Promise<Fetched> =>
  page.evaluate(() => {
    const paint = performance.getEntriesByName('first-paint')[0]?.startTime ?? Infinity;
    const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const path = (r: PerformanceResourceTiming) => new URL(r.name).pathname;
    return {
      beforePaint: files.filter((r) => r.startTime < paint).map((r) => ({ path: path(r), by: r.initiatorType })),
      all: files.map((r) => ({ path: path(r), network: r.transferSize > 0 })),
    };
  });

/** Waits until the page is drawn: the shell has removed the static text. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('#to-first')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('a first visit loads at most five files before the first paint, a second page none', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'paint timing is read in Chromium');
  const pages = ['/', '/write/', '/outline/', '/deck/', '/sheet/', '/calc/', '/draw/', '/diagram/', '/anim/', '/cal/', '/trip/'];
  for (const url of pages) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await open(page, url);
    const f = await fetched(page);
    // The page itself and at most four more, which must be named in the page's head by a script or a link. A file
    // imported by a stylesheet or a script would load later.
    expect(f.beforePaint.length, `${url}: ${JSON.stringify(f.beforePaint)}`).toBeLessThanOrEqual(4);
    for (const r of f.beforePaint) expect(['script', 'link'], `${url}: ${r.path}`).toContain(r.by);
    expect(f.beforePaint.map((r) => r.path)).toEqual(expect.arrayContaining([expect.stringMatching(/^\/assets\/app-[\w-]{8}\.js$/), expect.stringMatching(/^\/assets\/app-[\w-]{8}\.css$/)]));
    // A second page of the site in the same visit loads nothing from the network that the first did.
    const had = new Set(f.all.map((r) => r.path));
    await open(page, url === '/' ? '/write/' : '/');
    expect(
      (await fetched(page)).all.filter((r) => r.network && had.has(r.path)).map((r) => r.path),
      url,
    ).toEqual([]);
    await context.close();
  }
});

test('a page in French loads only the page and the French file', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'read in Chromium, as above');
  await open(page, '/');
  const had = new Set((await fetched(page)).all.map((r) => r.path));
  await open(page, '/write/#/v1/write?lang=fr');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const f = await fetched(page);
  expect(f.all.filter((r) => r.network && (had.has(r.path) || /^\/assets\//.test(r.path))).map((r) => r.path)).toEqual([expect.stringMatching(/^\/assets\/lang-fr-[\w-]{8}\.js$/)]);
});

/** The positions of a page's text, in the same order for the static page and for the page that the shell draws. */
interface Placed {
  at: number;
  words: { what: string; x: number; y: number }[];
  /** The fonts that were still loading when the text was measured. */
  loading: string[];
}

/**
 * The static page that is shown before the app must look like the page that the shell draws (kit.css, #to-first), with
 * the device's fonts scaled to Plex's size (src/styles/fonts.css), so that nothing moves while the app and the fonts
 * load. Measured on the home page and the Word Processor's, at a phone's width and a desktop's, over 1.5 Mbps with 150
 * ms of latency:
 * - The layout shifts that Chromium reports (`layout-shift` entries, none after an input), added up until the shell and
 *   its fonts have loaded, are under 0.05. Google calls 0.1 good. Chromium does not count the replacement of the static
 *   page as a shift, so this measures the change of fonts.
 * - The text of the static page in its last frame, compared with the same text once the shell and the fonts are drawn
 *   (the wordmark and the apps' names, or an app's name in the title box and its description), has moved by at most two
 *   pixels.
 *
 * The test's annotations have the measured values.
 */
test('on a slow line, nothing moves while the app and the fonts load', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'layout shifts are reported in Chromium');
  test.setTimeout(180_000);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1100, height: 800 },
  ])
    for (const url of ['/', '/write/']) {
      const context = await browser.newContext({ viewport });
      await context.addInitScript(() => {
        const w = window as unknown as { shifts: { value: number; at: number }[]; before: Placed | null };
        w.shifts = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; startTime: number }[])
            if (!e.hadRecentInput) w.shifts.push({ value: e.value, at: Math.round(e.startTime) });
        }).observe({ type: 'layout-shift', buffered: true });
        // Records in each frame where the static page's text is. The last frame is the one that the shell replaces.
        w.before = null;
        const rect = (el: Element, what: string) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const b = r.getBoundingClientRect();
          return { what, x: b.left, y: b.top + b.height / 2 };
        };
        const sample = () => {
          const first = document.getElementById('to-first');
          if (!first && document.querySelector('to-chrome')) return;
          if (first?.querySelector('h1')) {
            const line = first.querySelector('h1 + p');
            const lineAt = line && {
              what: 'line',
              x: line.getBoundingClientRect().left + parseFloat(getComputedStyle(line).paddingLeft),
              y: line.getBoundingClientRect().top + parseFloat(getComputedStyle(line).paddingTop),
            };
            w.before = {
              at: Math.round(performance.now()),
              words: [rect(first.querySelector('h1')!, 'title'), ...(lineAt ? [lineAt] : [...first.querySelectorAll('li > a')].map((a) => rect(a, a.textContent!)))],
              loading: [...document.fonts].filter((f) => f.status === 'loading').map((f) => `${f.family} ${f.weight} ${f.style}`),
            };
          }
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.5 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
      await page.goto(url, { waitUntil: 'commit' });
      await expect(page.locator('#to-first')).toHaveCount(0, { timeout: 60_000 });
      if (url === '/write/') await expect(page.locator('to-write-editor to-text .tx')).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
      const { shifts, painted, before, after } = await page.evaluate(() => {
        const w = window as unknown as { shifts: { value: number; at: number }[]; before: Placed | null };
        const rect = (el: Element, what: string) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          const b = r.getBoundingClientRect();
          return { what, x: b.left, y: b.top + b.height / 2 };
        };
        const title = document.querySelector<HTMLInputElement>('.to-title');
        const tx = document.querySelector('to-write-editor .tx');
        const words = title
          ? [
              (() => {
                const s = getComputedStyle(title);
                const r = title.getBoundingClientRect();
                return { what: 'title', x: r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), y: r.top + r.height / 2 };
              })(),
              ...(tx ? [{ what: 'line', x: tx.getBoundingClientRect().left, y: tx.getBoundingClientRect().top }] : []),
            ]
          : [rect(document.querySelector('.to-brand')!, 'title'), ...[...document.querySelectorAll('.to-app-name')].map((n) => rect(n, n.textContent!))];
        return { shifts: w.shifts, before: w.before, after: words, painted: Math.round(performance.getEntriesByName('first-paint')[0]?.startTime ?? -1) };
      });
      const sum = shifts.reduce((n, s) => n + s.value, 0);
      const off = (before?.words ?? []).map((b, i) => ({ what: b.what, dx: Math.round((b.x - after[i]?.x) * 10) / 10, dy: Math.round((b.y - after[i]?.y) * 10) / 10 }));
      test.info().annotations.push({
        type: 'first paint',
        description: `${url} at ${viewport.width}: first paint at ${painted} ms; layout shift ${sum.toFixed(4)}; the shell's words against the page before it (last seen at ${before?.at} ms, faces on their way then: ${before?.loading.join(', ') || 'none'}): ${JSON.stringify(off)}`,
      });
      expect(sum, `${url} at ${viewport.width}: ${JSON.stringify(shifts)}`).toBeLessThan(0.05);
      expect(before, `${url} at ${viewport.width}: the page before the app was never drawn`).not.toBeNull();
      expect(before!.words.map((b) => b.what)).toEqual(after.map((a) => a.what));
      for (const o of off) expect(Math.max(Math.abs(o.dx), Math.abs(o.dy)), `${url} at ${viewport.width}: ${o.what} moved ${o.dx}, ${o.dy}`).toBeLessThanOrEqual(2);
      await context.close();
    }
});
