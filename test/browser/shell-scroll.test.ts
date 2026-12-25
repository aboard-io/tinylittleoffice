// Scrolling a long document in the shell (kit/ui/chrome.ts): the header, the bar and a short link's banner stay in
// place while the column scrolls. Also editing the title, which on a phone opens a row across the header, and the
// widths of the column on a desktop.
import { test, expect, afterEach, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { mount, until, settled } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { localDay } from '../../src/kit/share/library.ts';
import { remScale } from '../../src/kit/ui/zoom.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';

/**
 * Converts a length on the screen to stylesheet pixels (sixteenths of a rem). At the normal size a rem is BASE × 16px
 * (kit/ui/zoom.ts).
 */
const css = (px: number) => px / remScale();

afterEach(() => {
  vi.useRealTimers();
  history.replaceState(null, '', location.pathname);
});

const LONG = `---\ntitle: Long\n---\n${Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}, long enough to take a line or two of the page.`).join('\n\n')}\n`;
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const column = (shell: ToShell) => shell.querySelector<HTMLElement>('.to-main')!;
async function long(shell?: ToShell, hash = `#/v1/write/${encodeDoc(LONG)}`) {
  const s = shell ?? (await mount(hash));
  await until(() => !!s.querySelector('to-write-editor to-bar') && column(s).scrollHeight > innerHeight * 2);
  return s;
}
/** Scrolls the column to `y`. */
async function scrollTo(shell: ToShell, y: number) {
  column(shell).scrollTop = y;
  await frame();
}

test('the header, the bar and the menu button stay while the column scrolls', async () => {
  await page.viewport(390, 700);
  const shell = await long();
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  const bar = shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
  const burger = shell.querySelector<HTMLElement>('.to-burger')!;
  const at = () => [header, bar, burger].map((el) => Math.round(el.getBoundingClientRect().top));
  const before = at();
  expect(before[0]).toBe(0);
  expect(before[1]).toBe(Math.round(header.getBoundingClientRect().bottom));
  await scrollTo(shell, header.offsetHeight + 600);
  expect(column(shell).scrollTop).toBeGreaterThan(600);
  expect(at()).toEqual(before);
  expect(window.scrollY).toBe(0);
  expect(burger.getBoundingClientRect().right).toBeGreaterThan(390 - 60);
  await page.viewport(414, 896);
});

test("a short link's banner stays under the header while the column scrolls", async () => {
  const now = new Date('2026-10-09T12:00:00Z').getTime();
  vi.useFakeTimers({ toFake: ['Date'], now });
  const shell = await long(undefined, `#/v1/write/${encodeDoc(LONG)}?s=abcdefg&x=${now + 3 * 86_400_000}`);
  const banner = shell.querySelector<HTMLElement>('.to-arrival')!;
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  expect(Math.round(banner.getBoundingClientRect().top)).toBe(Math.round(header.getBoundingClientRect().bottom));
  await scrollTo(shell, 1200);
  expect(Math.round(banner.getBoundingClientRect().top)).toBe(Math.round(header.getBoundingClientRect().bottom));
  const bar = shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
  expect(Math.round(bar.getBoundingClientRect().top)).toBe(Math.round(banner.getBoundingClientRect().bottom));
});

test('on the home page the header stays while the column scrolls', async () => {
  await page.viewport(390, 500);
  const shell = await mount('');
  // Make the content taller than the window, whatever the home page has.
  shell.querySelector<HTMLElement>('to-home')!.style.minHeight = '2000px';
  await scrollTo(shell, 200);
  expect(column(shell).scrollTop).toBe(200);
  expect(shell.querySelector('.to-header')!.getBoundingClientRect().top).toBe(0);
  expect(window.scrollY).toBe(0);
  shell.querySelector<HTMLElement>('to-home')!.style.minHeight = '';
  await page.viewport(414, 896);
});

test('focusing the title opens a wide row, and Enter keeps the new title', async () => {
  const shell = await mount('#/v1/write');
  await until(() => !!shell.querySelector('to-write-editor'));
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  const field = shell.querySelector<HTMLInputElement>('input.to-title')!;
  const small = field.getBoundingClientRect();
  expect(header.classList.contains('titling')).toBe(false);
  field.focus();
  await until(() => header.classList.contains('titling'));
  await settled();
  const r = field.getBoundingClientRect();
  expect(css(r.height)).toBeCloseTo(44, 0);
  expect(css(parseFloat(getComputedStyle(field).fontSize))).toBeCloseTo(20, 1);
  expect(r.width).toBeGreaterThan(small.width + 40);
  expect(r.top).toBeGreaterThanOrEqual(small.bottom);
  // The row is as wide as the header without its margins. The other controls stay in the first row.
  expect(r.width).toBeGreaterThanOrEqual(header.clientWidth - 2 * 16 - 1);
  expect(shell.querySelector('.to-here')!.getBoundingClientRect().bottom).toBeLessThanOrEqual(r.top);
  expect(css(header.getBoundingClientRect().height)).toBeCloseTo(56 + 8 + 44, 0);
  expect(field.value).toBe(`New Document ${localDay()} #1`);
  expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe(field.value);

  await userEvent.keyboard('Minutes{Enter}');
  await until(() => !header.classList.contains('titling'));
  expect(document.activeElement).not.toBe(field);
  await shell.updateComplete;
  expect(shell.querySelector<HTMLInputElement>('input.to-title')!.value).toBe('Minutes');
  expect((shell as unknown as { doc: string }).doc).toContain('title: Minutes');
});

test('on a wide screen the title is edited in place, with no second row', async () => {
  await page.viewport(1280, 800);
  const shell = await mount('#/v1/write');
  await until(() => !!shell.querySelector('to-write-editor'));
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  const field = shell.querySelector<HTMLInputElement>('input.to-title')!;
  const before = field.getBoundingClientRect();
  const headerBefore = header.getBoundingClientRect().height;
  field.focus();
  await until(() => header.classList.contains('titling'));
  await settled();
  const after = field.getBoundingClientRect();
  expect(after.top).toBeCloseTo(before.top, 0);
  expect(after.height).toBeCloseTo(before.height, 0);
  expect(header.getBoundingClientRect().height).toBeCloseTo(headerBefore, 0);
  await userEvent.keyboard('{Escape}');
  await until(() => !header.classList.contains('titling'));
  await page.viewport(414, 896);
});

test('Escape restores the title and closes the row, and a tap elsewhere closes it', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('---\ntitle: Plans\n---\nWords.\n')}`);
  await until(() => !!shell.querySelector('to-write-editor'));
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  const field = shell.querySelector<HTMLInputElement>('input.to-title')!;
  field.focus();
  await until(() => header.classList.contains('titling'));
  // A title that the person gave is not selected, so the caret goes where it is placed.
  expect(field.selectionEnd! - field.selectionStart!).toBe(0);
  await userEvent.keyboard('{Control>}a{/Control}Something else{Escape}');
  await until(() => !header.classList.contains('titling'));
  expect(field.value).toBe('Plans');
  expect((shell as unknown as { doc: string }).doc).toContain('title: Plans');

  field.focus();
  await until(() => header.classList.contains('titling'));
  field.blur();
  await until(() => !header.classList.contains('titling'));
  await settled();
  expect(css(header.getBoundingClientRect().height)).toBeCloseTo(56, 0);
});

test('Enter or Escape in the title returns the focus to where it was, or the document', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('---\ntitle: Plans\n---\nWords.\n')}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const words = shell.querySelector<HTMLElement>('to-write-editor to-text .tx')!;
  words.focus();
  const field = shell.querySelector<HTMLInputElement>('input.to-title')!;
  field.focus();
  await userEvent.keyboard('{Escape}');
  expect(document.activeElement).toBe(words);
  field.focus();
  await userEvent.keyboard('{Enter}');
  expect(document.activeElement).toBe(words);
  // If the body had the focus before, the column gets it, since it holds the document.
  (document.activeElement as HTMLElement).blur();
  field.focus();
  await userEvent.keyboard('{Escape}');
  expect(document.activeElement).toBe(column(shell));
});

// On a desktop the editor and its bar are as wide as the window, less the gutter. The Word Processor's paper is too,
// with its text at the page's width.
test('desktop: the editor is as wide as the window, and its bar does not scroll', async () => {
  await page.viewport(1280, 800);
  const shell = await long();
  const main = column(shell);
  const bar = shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
  expect(main.getBoundingClientRect().width).toBe(document.documentElement.clientWidth);
  expect(Math.round(main.getBoundingClientRect().left)).toBe(0);
  // The bar's box is as wide as the window, and its buttons start at the gutter.
  expect(Math.round(bar.getBoundingClientRect().left)).toBe(0);
  expect(Math.round(bar.getBoundingClientRect().width)).toBe(document.documentElement.clientWidth);
  expect(Math.round(css((bar.firstElementChild as HTMLElement).getBoundingClientRect().left))).toBe(16);
  expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
  const top = bar.getBoundingClientRect().top;
  await scrollTo(shell, 1200);
  expect(bar.getBoundingClientRect().top).toBe(top);
  expect(bar.getBoundingClientRect().right).toBeLessThanOrEqual(document.documentElement.clientWidth + 0.5);
  await page.viewport(414, 896);
});

test('desktop: the paper is as wide as the window, with its text centered', async () => {
  await page.viewport(1280, 800);
  const shell = await long();
  const paper = shell.querySelector<HTMLElement>('.write-page')!.getBoundingClientRect();
  const words = shell.querySelector<HTMLElement>('.write-page .write-text')!.getBoundingClientRect();
  const w = document.documentElement.clientWidth;
  expect(Math.round(paper.left)).toBe(0);
  expect(Math.round(paper.width)).toBe(w);
  // A letter page is 816px with an inch (96px) on each side, so 624px of text, centered in the window.
  expect(css(words.width)).toBeLessThanOrEqual(624.5);
  expect(css(words.width)).toBeGreaterThan(600);
  expect(Math.abs(words.left + words.width / 2 - w / 2)).toBeLessThanOrEqual(1);
  await page.viewport(414, 896);
});

test('desktop: the home page keeps a narrower column, centered', async () => {
  await page.viewport(1600, 900);
  const shell = await mount('');
  const main = column(shell);
  expect(main.classList.contains('to-wide')).toBe(false);
  expect(getComputedStyle(document.documentElement).getPropertyValue('--to-max-w').trim()).toBe('67.5rem');
  // The scrolling box is as wide as the window. Its content is as wide as the column less a gutter on each side,
  // centered.
  expect(main.getBoundingClientRect().width).toBe(document.documentElement.clientWidth);
  const home = shell.querySelector<HTMLElement>('to-home')!.getBoundingClientRect();
  expect(css(home.width)).toBeCloseTo(Math.min(1080, css(main.clientWidth)) - 2 * 16, 0);
  expect(Math.abs(home.left + home.width / 2 - main.clientWidth / 2)).toBeLessThanOrEqual(1);
  await page.viewport(414, 896);
});
