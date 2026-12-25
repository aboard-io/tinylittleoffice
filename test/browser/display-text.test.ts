// The text of a Display Link. For screen readers it comes first, and the pages are hidden from them. The Text button
// shows the text instead of the pages and adds "&text" to the address, so that the link opens that way.
import { test, expect } from 'vitest';
import { mount, tick, until } from './helpers.ts';
import { apps } from '../../src/kit/core/apps.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';

const minutes = (
  await apps()
    .find((a) => a.id === 'write')!
    .templates()
).find((t) => t.id === 'minutes')!.doc;

test('the text comes first for screen readers, and the Text button shows it', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc(minutes)}?d`);
  await until(() => !!shell.querySelector('.to-display-page svg'));
  const main = shell.querySelector('main.to-display')!;
  const text = main.querySelector<HTMLElement>(':scope > .to-display-text')!;
  const pages = main.querySelector<HTMLElement>(':scope > .to-display-pages')!;
  expect(text).not.toBeNull();
  expect(text.compareDocumentPosition(pages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const tag of ['h1', 'p', 'ul', 'table']) expect(text.querySelector(tag), tag).not.toBeNull();
  expect(text.querySelector('table th')!.getAttribute('scope')).toBe('col');
  expect(text.getAttribute('lang')).toBe(document.documentElement.lang);
  expect(pages.getAttribute('aria-hidden')).toBe('true');
  // Visually hidden: only screen readers get it, and sighted people see the pages.
  expect(text.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  expect(pages.getBoundingClientRect().height).toBeGreaterThan(100);
  expect(main.hasAttribute('data-spatial')).toBe(true);

  const button = shell.querySelector<HTMLButtonElement>('.to-display-mode')!;
  expect(button.textContent!.trim()).toBe('Text');
  button.click();
  await until(() => location.hash.endsWith('&text'));
  await tick();
  const shown = shell.querySelector<HTMLElement>('main.to-display > .to-display-text')!;
  expect(shown.getBoundingClientRect().width).toBeGreaterThan(200);
  expect(shell.querySelector<HTMLElement>('main.to-display > .to-display-pages')!.hidden).toBe(true);
  // The text reflows, so a pinch changes the text size and does not zoom a picture.
  expect(shell.querySelector('main.to-display')!.hasAttribute('data-spatial')).toBe(false);
  expect(shell.querySelector('.to-display-mode')!.textContent!.trim()).toBe('Pages');
  // The heading uses the page's text color, in the theme.
  expect(getComputedStyle(shown.querySelector('h1')!).color).toBe(getComputedStyle(shell).color);

  // And back to the pages.
  shell.querySelector<HTMLButtonElement>('.to-display-mode')!.click();
  await until(() => !location.hash.includes('text'));
  await tick();
  expect(shell.querySelector<HTMLElement>('main.to-display > .to-display-pages')!.hidden).toBe(false);
  expect(location.hash).toMatch(/\?d$/);
});

test('"&text" in the link opens the text, and an embed has no text layer', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('# Hello\n\nSome words.\n')}?d&text`);
  await until(() => !!shell.querySelector('.to-display-text h1'));
  expect(shell.querySelector<HTMLElement>('.to-display-pages')!.hidden).toBe(true);
  expect(shell.querySelector('.to-display-text p')!.textContent).toBe('Some words.');
  const embed = await mount(`#/v1/write.embed/${encodeDoc('# Hello\n')}`);
  await until(() => !!embed.querySelector('.to-display-page svg'));
  expect(embed.querySelector('.to-display-text, .to-display-mode')).toBeNull();
});

test("a diagram's text lists its items and connections", async () => {
  const shell = await mount(`#/v1/diagram/${encodeDoc('---\nkind: net\n---\n- Shop\n- Warehouse\n~ Shop -> Warehouse: orders\n')}?d`);
  await until(() => !!shell.querySelector('.to-display-text h2'));
  expect([...shell.querySelectorAll('.to-display-text h2')].map((h) => h.textContent)).toEqual(['Shop', 'Warehouse', 'Connections']);
  expect(shell.querySelector('.to-display-text li')!.textContent).toBe('Shop → Warehouse: orders');
});

test('focusing a link in the hidden text shows the text', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('See [the site](https://example.com/).\n')}?d`);
  await until(() => !!shell.querySelector('.to-display-text a'));
  const words = shell.querySelector<HTMLElement>('.to-display-text')!;
  expect(words.getBoundingClientRect().width).toBeLessThanOrEqual(1);
  shell.querySelector<HTMLAnchorElement>('.to-display-text a')!.focus();
  await tick();
  expect(words.getBoundingClientRect().width).toBeGreaterThan(50);
});
