/**
 * The site with the keyboard alone: Tab through the home page to an app and open it, type, use the Download menu, undo,
 * and open and close Share. The focus must be visible at each stop, and return to what opened each menu and dialog.
 * Only desktop Chromium, because a phone has no Tab key.
 *
 * PW_PORT=4423 npx playwright test e2e/keyboard.spec.ts --project=desktop
 */
import { test, expect, type Page } from '@playwright/test';
import { link } from './link.ts';

/** What has the focus: the element, or the one inside a shadow root. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    const h = el as HTMLElement | null;
    if (!h || h === document.body) return { what: 'body', ring: false };
    const cs = getComputedStyle(h);
    // In editable text the caret shows the focus. Elsewhere an outline or a shadow must.
    const ring = h.isContentEditable || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    return { what: `${h.tagName.toLowerCase()}.${[...h.classList].join('.')}|${h.getAttribute('aria-label') ?? h.textContent?.trim().slice(0, 40)}`, ring };
  });

/** Presses Tab (or Shift+Tab) until `want` has the focus, and checks at each stop that the focus is visible. */
async function tabTo(page: Page, want: (what: string) => boolean, back = false, most = 60) {
  for (let i = 0; i < most; i++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const f = await focused(page);
    if (f.what === 'body') continue;
    expect.soft(f.ring, `a ring on ${f.what}`).toBe(true);
    if (want(f.what)) return f.what;
  }
  throw new Error('never reached by Tab');
}

test('an app can be opened and used with the keyboard alone', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a phone has no Tab key');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await expect(page.locator('.to-app-open').first()).toBeVisible();

  // The home page: Tab reaches the first app, and Enter opens it blank.
  await tabTo(page, (w) => w.startsWith('a.to-app-open|') && w.includes('Word Processor'));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/b2\/write$/);
  const area = page.locator('to-write-editor to-text .tx');
  await expect(area).toBeVisible();

  // Tab into the editor, and type.
  await tabTo(page, (w) => w.startsWith('div.tx'));
  await page.keyboard.type('Typed without a mouse.');
  await expect(area.locator('p').first()).toHaveText('Typed without a mouse.');
  await expect.poll(() => link(page)).toMatch(/#\/b2\/write\/[wv]/);
  const typed = page.url();

  // Download by its key: the drawer opens with the table's first item focused, and arrows move in it. Escape closes the
  // table and focuses its row, and another Escape closes the drawer.
  const download = page.locator('to-menu.to-drawer-download button').first();
  await page.keyboard.press('ControlOrMeta+Shift+d');
  const items = page.locator('to-menu.to-drawer-download [role^=menuitem]');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(items.first()).toBeHidden();
  await expect(download).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.to-drawer')).toBeHidden();

  // Undo: back in the text, Mod+Z removes what was typed.
  await tabTo(page, (w) => w.startsWith('div.tx'), true);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(area.locator('p').first()).not.toHaveText('Typed without a mouse.');
  await expect.poll(() => link(page)).not.toBe(typed);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(area.locator('p').first()).toHaveText('Typed without a mouse.');

  // Share by its key: the focus is in the dialog, Tab stays inside, and Escape closes it.
  await page.keyboard.press('ControlOrMeta+Shift+s');
  const dialog = page.locator('dialog[open]').filter({ hasText: 'Edit link' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog[open]'))).toBe(true);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('dialog[open]') || document.activeElement === document.body)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // The menu button: Enter opens the drawer with the focus on Find, and Escape closes it and focuses the button.
  const burger = page.locator('.to-burger');
  await tabTo(page, (w) => w.startsWith('button.to-btn.to-tool.to-burger'), true);
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog.to-drawer')).toBeVisible();
  await expect(page.locator('.to-find')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.to-drawer')).toBeHidden();
  await expect(burger).toBeFocused();
  expect(errors).toEqual([]);
});
