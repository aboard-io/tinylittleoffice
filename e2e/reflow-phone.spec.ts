/**
 * At the largest size (SIZE_MAX, 200%) on a phone (WebKit, 390 by 844), as a reader with low vision may use it, no word
 * is split across lines. Checked on the home page and each app's first template: each word (from Intl.Segmenter) in the
 * page's main must have one client rect. It is one test with soft assertions, so that a run names all apps that fail.
 * Run alone:
 *
 * PW_PORT=4424 npx playwright test e2e/reflow-phone.spec.ts --project=phone
 */
import { test, expect, type Page } from '@playwright/test';
import { apps } from '../src/kit/core/apps.ts';
import { encodeDoc } from '../src/kit/core/codec.ts';
import { routeHash } from '../src/kit/core/route.ts';

/** Waits until the editor's element is defined and drawn, and the fonts are loaded. */
async function drawn(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('main > *');
    return !!el && (!customElements.get(el.localName) || !!(el.shadowRoot ?? el).childElementCount);
  });
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
}

/**
 * The words in main that are split although the row could have wrapped: a word that would fit whole in its box, or one
 * in a box narrower than 3em. A word longer than its widest possible box, as deep in an outline, may be split.
 */
const split = (page: Page) =>
  page.evaluate(() => {
    const words = new Intl.Segmenter(document.documentElement.lang || 'en', { granularity: 'word' });
    const out: string[] = [];
    const walk = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      // Text in an SVG or on a slide belongs to a picture and does not reflow, so it is not checked.
      if (n.parentElement?.closest('svg')) continue;
      let box = n.parentElement!;
      while (getComputedStyle(box).display.startsWith('inline') || getComputedStyle(box).display === 'contents') box = box.parentElement!;
      const cs = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const em = parseFloat(getComputedStyle(n.parentElement!).fontSize);
      for (const s of words.segment(n.data)) {
        if (!s.isWordLike) continue;
        const r = document.createRange();
        r.setStart(n, s.index);
        r.setEnd(n, s.index + s.segment.length);
        const rects = [...r.getClientRects()].filter((b) => b.width > 0.5 && b.height > 0.5);
        if (new Set(rects.map((b) => Math.round(b.top))).size < 2) continue;
        // A line breaks between spaces, so what is measured is the text between two spaces ("you@" with the rest of the
        // address).
        const from = n.data.slice(0, s.index).search(/\S*$/);
        const to = s.index + s.segment.length + n.data.slice(s.index + s.segment.length).search(/\s|$/);
        r.setStart(n, from);
        r.setEnd(n, to);
        const wide = [...r.getClientRects()].reduce((sum, b) => sum + b.width, 0);
        if (wide <= room + 1 || room < 3 * em) out.push(`"${s.segment}" (${Math.round(wide)}px) in a box of ${Math.round(room)}px: "${n.data.trim().slice(0, 40)}"`);
      }
    }
    return [...new Set(out)];
  });

test('at 200% on a phone, no word on the home page or in an app is split', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // about:blank has no storage, so set the size on the site's own page.
  await page.addInitScript(() => location.protocol.startsWith('http') && (localStorage.setItem('tinyoffice.keep', '1'), localStorage.setItem('tinyoffice.size', '2')));
  await page.goto('/');
  await expect(page.locator('.to-app-open').first()).toBeVisible();
  await drawn(page);
  expect.soft(await split(page), 'home').toEqual([]);
  for (const app of apps()) {
    const tpl = (await app.templates())[0];
    await page.goto('about:blank');
    await page.goto(`/${routeHash(app.id, encodeDoc(tpl.doc))}`);
    await drawn(page);
    expect.soft(await split(page), `${app.id} (${tpl.name})`).toEqual([]);
  }
  expect(errors).toEqual([]);
});
