// Copying from a drawn page (not from an editor) leaves out the theme's colors. Otherwise text copied from a dark slide
// pastes as white elsewhere. The shell puts plain text and plain paragraphs on the clipboard, with no styles.
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { mount, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';

test('a copy from a Display Link has the text and paragraphs without colors', async () => {
  await page.viewport(900, 700);
  const shell = await mount(`#/v1/deck/${encodeDoc('---\ntheme: midnight\n---\n## Midnight words\n\n- First line here\n- Second line here\n')}?d`);
  await until(() => !!shell.querySelector('.to-display-page svg text'));
  const texts = [...shell.querySelectorAll<SVGTextElement>('.to-display-page svg text')];
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  const range = document.createRange();
  range.setStartBefore(texts[0]);
  range.setEndAfter(texts[texts.length - 1]);
  sel.addRange(range);
  const dt = new DataTransfer();
  const e = new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true });
  texts[0].dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  const html = dt.getData('text/html');
  expect(dt.getData('text/plain')).toContain('Midnight words');
  expect(html).toContain('<p>Midnight words</p>');
  expect(html).toContain('First line here');
  for (const bad of ['style=', 'fill=', 'color', '<svg', '<text', 'font-']) expect(html).not.toContain(bad);
});

test("during a copy the page is light, so the browser's own copy is black on white", async () => {
  await page.viewport(900, 700);
  const shell = await mount(`#/v1/write/${encodeDoc('Dark words\n')}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
  document.documentElement.setAttribute('data-theme', 'dark');
  const p = shell.querySelector<HTMLElement>('to-write-editor to-text .tx p')!;
  const before = getComputedStyle(p).color;
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  const range = document.createRange();
  range.selectNodeContents(p);
  sel.addRange(range);
  let during = '';
  document.addEventListener('copy', () => (during = getComputedStyle(p).color), { once: true });
  const dt = new DataTransfer();
  p.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
  expect(during).toBe('rgb(0, 0, 0)');
  expect(document.documentElement.hasAttribute('data-copying')).toBe(true);
  await until(() => !document.documentElement.hasAttribute('data-copying'));
  expect(getComputedStyle(p).color).toBe(before);
  expect(before).not.toBe('rgb(0, 0, 0)');
  document.documentElement.removeAttribute('data-theme');
});
