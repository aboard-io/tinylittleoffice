/**
 * Passwords on a phone (WebKit, 390 by 844): the unlock dialog of a locked link fits the screen, a wrong password gives
 * a message and the right one opens the document, and a locked document inside a text opens from its card. Run alone:
 *
 * PW_PORT=4420 npx playwright test e2e/privacy-phone.spec.ts --project=phone --workers=1
 */
import { test, expect } from '@playwright/test';
import { newLocker, seal } from '../src/kit/share/crypt.ts';
import { encodeDoc, packDoc } from '../src/kit/core/codec.ts';

test('on a phone the unlock dialog fits, and opens the document', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { flag, bytes } = packDoc('---\ntitle: Salaries\n---\nThe secret words.\n');
  const payload = await seal(await newLocker('correct horse'), flag, bytes);
  await page.goto(`/#/v1/write/${payload}`);
  const dialog = page.locator('to-dialog.to-unlock-dialog dialog');
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  const field = page.locator('.to-unlock-field');
  await expect(field).toBeFocused();
  expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  const go = page.locator('.to-unlock-go');
  expect((await go.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await go.boundingBox())!.x + (await go.boundingBox())!.width).toBeLessThanOrEqual(390);
  await expect(page).toHaveTitle('Locked document · Tiny Little Office');
  await field.fill('wrong horse');
  await go.tap();
  await expect(page.locator('.to-unlock-wrong')).toHaveText(/^That password doesn’t open this link\./, { timeout: 15_000 });
  await field.fill('correct horse');
  await go.tap();
  await expect(page.locator('to-text .tx p').first()).toHaveText('The secret words.', { timeout: 15_000 });
  await expect(dialog).toBeHidden();
  const zoom = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  expect(zoom).toBe(1);
  // The lock beside the title is large enough for a finger, and the header is one row.
  const pill = (await page.locator('.to-header .to-trust').boundingBox())!;
  expect(pill.height).toBeGreaterThanOrEqual(44);
  expect(pill.width).toBeGreaterThanOrEqual(44);
  const header = await page.evaluate(() => {
    const h = document.querySelector<HTMLElement>('.to-header')!;
    return {
      tops: new Set([...h.children].filter((el) => (el as HTMLElement).offsetWidth > 0).map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2))).size,
      right: Math.max(...[...h.children].map((el) => el.getBoundingClientRect().right)),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(header.tops).toBe(1);
  expect(header.right).toBeLessThanOrEqual(390);
  expect(header.wide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('on a phone a locked card in a text opens with its password', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { flag, bytes } = packDoc('---\ntitle: Salaries\n---\nThe secret words.\n');
  const payload = await seal(await newLocker('correct horse'), flag, bytes);
  await page.goto(`/#/v1/write/${encodeDoc(`Before\n\n\`\`\`locked\n#/v1/write/${payload}\n\`\`\`\n\nAfter\n`)}`);
  const card = page.locator('to-write-editor to-locked-doc');
  await expect(card.locator('.to-locked-open svg')).toBeVisible();
  const box = (await card.locator('.to-locked-open').boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await card.locator('.to-locked-open').tap();
  const field = page.locator('to-dialog.to-locked-unlock .to-unlock-field');
  await expect(field).toBeFocused();
  await field.fill('correct horse');
  await page.locator('to-dialog.to-locked-unlock .to-unlock-go').tap();
  await expect(card.locator('figcaption b')).toHaveText('Salaries', { timeout: 15_000 });
  await expect(card.locator('.to-locked-open')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('on a phone the whole password is visible, with Copy and Make another', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/#/v1/write');
  await expect(page.locator('to-write-editor to-text .tx')).toBeVisible();
  await page.locator('.to-burger').tap();
  await page.locator('.to-drawer-share').tap();
  await page.locator('.to-password-open').tap();
  const dialog = page.locator('to-dialog.to-password-dialog dialog[open]');
  await expect(dialog).toBeVisible();
  const made = dialog.locator('.to-password-made');
  await expect(made).toHaveValue(/^[^-]{5}(-[^-]{5}){4}$/);
  // The password is shown whole without scrolling, and its box is on the screen.
  const fit = await made.evaluate((el: HTMLInputElement) => ({ over: el.scrollWidth - el.clientWidth, size: parseFloat(getComputedStyle(el).fontSize), readOnly: el.readOnly }));
  expect(fit.over).toBeLessThanOrEqual(0);
  expect(fit.size).toBeGreaterThanOrEqual(16);
  expect(fit.readOnly).toBe(true);
  for (const b of [made, dialog.locator('.to-password-copy'), dialog.locator('.to-password-another'), dialog.locator('.to-password-set')]) {
    const r = (await b.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(390.5);
    expect(r.height).toBeGreaterThanOrEqual(44);
  }
  // A tap on the box does not zoom, because it cannot be edited.
  await made.tap();
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  const first = await made.inputValue();
  await dialog.locator('.to-password-another').tap();
  await expect(made).not.toHaveValue(first);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/password-phone.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
