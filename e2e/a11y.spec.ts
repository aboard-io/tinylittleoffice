/**
 * Axe over every app at phone size (WebKit, 390 by 844), in light and in dark: the home page, then each app
 * of the registry opened on its first template. One test with soft assertions, so a run reports every app
 * and theme that fails rather than the first. (The smoke's axe covers the home, a text and the Display Link
 * at both sizes; the diagram spec, its own pages.)
 *
 *   PW_PORT=4423 npx playwright test e2e/a11y.spec.ts --project=phone
 */
import { test, expect, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import AxeBuilder from '@axe-core/playwright';
import { apps } from '../src/kit/core/apps.ts';
import { encodeDoc } from '../src/kit/core/codec.ts';
import { routeHash } from '../src/kit/core/route.ts';

// The theme script in the page tells iOS alone that the page may not zoom (see smoke.spec.ts), which axe's
// meta-viewport rule cannot know.
const axe = (page: Page) => new AxeBuilder({ page }).disableRules(['meta-viewport']).analyze();
/** A violation in a line: the rule, and where. */
const said = (v: Awaited<ReturnType<typeof axe>>['violations'][number]) =>
  `${v.id} (${v.impact}): ${v.nodes
    .slice(0, 3)
    .map((n) => `${n.target.map(String).join(' >> ')}${n.any[0]?.message ? ` [${n.any[0].message}]` : ''}`)
    .join(', ')}${v.nodes.length > 3 ? ` and ${v.nodes.length - 3} more` : ''}`;

/** Until the editor's element is defined and drawn, and the fonts are in. */
async function drawn(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('main.to-main > *');
    return !!el && !!customElements.get(el.localName) && !!(el.shadowRoot ?? el).childElementCount;
  });
  await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
}

/**
 * Until the page is the one asked for and its theme is written: the theme script in the page before the first paint,
 * kit/ui/theme.ts after it. Under load a look at <html> came while the page was still on its way (an empty document, no data-theme
 * for five seconds): the wait is for the page to have read its head, with Playwright's own patience, then the theme.
 */
async function themed(page: Page, scheme: 'light' | 'dark') {
  await page.waitForFunction(() => document.readyState !== 'loading' && !!document.documentElement.dataset.theme && location.protocol !== 'about:');
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
}

test('axe finds nothing in any app, at phone size, light and dark', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'at phone size');
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    await themed(page, scheme);
    await expect(page.locator('.to-app-open').first()).toBeVisible();
    expect.soft((await axe(page)).violations.map(said), `home, ${scheme}`).toEqual([]);
    for (const app of apps()) {
      const tpl = (await app.templates())[0];
      // A fresh load each time, so nothing of the app before is on the page.
      await page.goto('about:blank');
      await page.goto(`/${routeHash(app.id, encodeDoc(tpl.doc))}`);
      await themed(page, scheme);
      await drawn(page);
      expect.soft((await axe(page)).violations.map(said), `${app.id} (${tpl.name}), ${scheme}`).toEqual([]);
    }
  }
  expect(errors).toEqual([]);
});

test('axe finds nothing in the bar’s More ▾, open, nor in a menu within it', async ({ page }, info) => {
  const menu = () => new AxeBuilder({ page }).include('.to-editor to-bar').analyze();
  for (const [id, within] of [
    ['write', 'write-look'],
    ['draw', 'draw-mode'],
  ] as const) {
    const tpl = (
      await apps()
        .find((a) => a.id === id)!
        .templates()
    )[0];
    await page.goto('about:blank');
    await page.goto(`/${routeHash(id, encodeDoc(tpl.doc))}`);
    await drawn(page);
    // On a phone the bar comes with the focus in the document (kit/ui/chrome.ts).
    const surface = page.locator(id === 'write' ? 'to-write-editor to-text .tx' : 'svg.draw-canvas').first();
    if (info.project.use.hasTouch) await surface.tap({ position: { x: 4, y: 4 } });
    const more = page.locator('.to-editor .to-more');
    await more.locator('> button').click();
    await expect(more.locator('.to-menu')).toBeVisible();
    await settled(page);
    expect.soft((await menu()).violations.map(said), `${id}: More`).toEqual([]);
    await more.locator(`.cmd-${within}`).click();
    await expect(more.locator('.to-menu-back')).toBeVisible();
    await settled(page);
    expect.soft((await menu()).violations.map(said), `${id}: ${within} under More`).toEqual([]);
  }
});

// What VoiceOver is given for the Word Processor's words (WebKit, phone size): the first template's paragraphs as
// they are written, and a template's lists as lists, each item with its level, a task with its state before its words.
test('the Word Processor’s words, as a screen reader is given them', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'WebKit at phone size');
  const write = apps().find((a) => a.id === 'write')!;
  const open = async (doc: string) => {
    await page.goto('about:blank');
    await page.goto(`/${routeHash('write', encodeDoc(doc))}`);
    await drawn(page);
    return page.locator('to-write-editor to-text .tx').first();
  };
  await expect(await open((await write.templates())[0].doc)).toMatchAriaSnapshot(`
    - textbox "Document":
      - paragraph: Your name Street and number City, state and ZIP code you@example.com
      - paragraph: The date
      - paragraph: Dear …,
      - paragraph: Why you are writing, in a sentence.
      - paragraph: What you have to say, in order.
      - paragraph: What happens next, and by when.
      - paragraph: Sincerely,
      - paragraph
      - paragraph: Your name
  `);
  await expect(await open((await write.templates()).find((tp) => tp.id === 'meeting')!.doc)).toMatchAriaSnapshot(`
    - textbox "Document":
      - heading "Meeting" [level=1]
      - paragraph: The date · where · who came
      - heading "Agenda" [level=2]
      - list:
        - listitem [level=1]: First item
        - listitem [level=1]: Second item
      - heading "Notes" [level=2]
      - paragraph: What was said, briefly.
      - heading "Decisions" [level=2]
      - list:
        - listitem [level=1]: What was decided.
      - heading "Actions" [level=2]
      - list:
        - listitem [level=1]: not done Who does what, by when
  `);
  // The places Playwright's snapshot leaves out: each item's position and how many.
  const items = page.locator('to-write-editor to-text .tx li');
  expect(await items.evaluateAll((li) => li.map((l) => `${l.getAttribute('aria-posinset')}/${l.getAttribute('aria-setsize')}`))).toEqual(['1/2', '2/2', '1/1', '1/1']);
});

// What VoiceOver is given for a Display Link (WebKit, phone size): the document's words, its headings, its table and
// its list, not pictures of its pages (Paul, 2026-10-11: "Deal with the Display Link"); the pages are hidden from it.
test('a Display Link, as a screen reader is given it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'WebKit at phone size');
  const minutes = (
    await apps()
      .find((a) => a.id === 'write')!
      .templates()
  ).find((tp) => tp.id === 'minutes')!.doc;
  await page.goto(`/${routeHash('write', encodeDoc(minutes), '', true)}`);
  await expect(page.locator('.to-display-page svg').first()).toBeVisible();
  await expect(page.locator('main.to-display')).toMatchAriaSnapshot(`
    - main "Minutes":
      - heading "Minutes" [level=1]
      - paragraph:
        - emphasis: The date · where
      - paragraph:
        - strong: "Present:"
        - emphasis: Who came
        - strong: "Absent:"
        - emphasis: Who sent regrets
      - heading "1. The last minutes" [level=2]
      - paragraph:
        - emphasis: Agreed, or changed.
      - heading "2. Treasurer's report" [level=2]
      - paragraph:
        - emphasis: What the treasurer reported.
      - table:
        - rowgroup:
          - row "Item Amount":
            - columnheader "Item"
            - columnheader "Amount"
        - rowgroup:
          - row "Balance on 1 September $1,240.00":
            - cell "Balance on 1 September"
            - cell "$1,240.00"
          - row "Dues received $315.00":
            - cell "Dues received"
            - cell "$315.00"
          - row "Printing and postage -$62.00":
            - cell "Printing and postage"
            - cell "-$62.00"
          - row "Hall rental -$40.00":
            - cell "Hall rental"
            - cell "-$40.00"
          - row "Balance on 30 September $1,453.00":
            - cell "Balance on 30 September"
            - cell "$1,453.00"
      - heading "3. An item" [level=2]:
        - text: "3."
        - emphasis: An item
      - paragraph:
        - strong: "Motion:"
        - emphasis: What it asks; who proposed it.
      - table:
        - rowgroup:
          - row "For Against Abstained":
            - columnheader "For"
            - columnheader "Against"
            - columnheader "Abstained"
        - rowgroup:
          - row "22 1 3":
            - cell "22"
            - cell "1"
            - cell "3"
      - paragraph:
        - emphasis: Carried or lost.
      - heading "4. Actions" [level=2]
      - list:
        - listitem:
          - text: not done
          - emphasis: Who does what, by when
      - paragraph:
        - strong: "Next meeting:"
        - emphasis: When, where
  `);
  expect(await page.locator('main.to-display > .to-display-pages').getAttribute('aria-hidden')).toBe('true');
  expect((await axe(page)).violations.map(said)).toEqual([]);
});
