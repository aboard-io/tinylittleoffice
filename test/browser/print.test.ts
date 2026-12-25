// Printing (src/kit/file/exports.ts). The print page has a figure per page, each an SVG at its own size, and a rule in
// a text or a deck starts a new one. Print in the Download menu puts that page in a hidden frame, which is removed when
// the dialog closes.
import { test, expect, afterEach } from 'vitest';
import { cdp } from 'vitest/browser';
import { mount, until } from './helpers.ts';
import { apps, appOf } from '../../src/kit/core/apps.ts';
import { printHtml } from '../../src/kit/file/exports.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { routeHash } from '../../src/kit/core/route.ts';
import { pages as rules, parse } from '../../src/doc/index.ts';
import type { Page } from '../../src/kit/core/app.ts';
import { BASE, remScale } from '../../src/kit/ui/zoom.ts';

afterEach(() => history.replaceState(null, '', location.pathname));

/** Parses the print page, as the browser would. */
function printed(pages: Page[], title: string) {
  const dom = new DOMParser().parseFromString(printHtml(pages, title), 'text/html');
  return { dom, figures: [...dom.querySelectorAll('body > figure')], css: dom.querySelector('style')!.textContent! };
}

test("each app's first template prints a figure per page, at the page's size", async () => {
  for (const app of apps()) {
    const tpl = (await app.templates())[0];
    expect(tpl, `${app.id} has a template`).toBeTruthy();
    const pages = app.view(tpl.doc);
    expect(pages.length, app.id).toBeGreaterThan(0);
    const { dom, figures, css } = printed(pages, tpl.name);
    expect(dom.querySelector('parsererror'), app.id).toBeNull();
    expect(dom.title, app.id).toBe(tpl.name);
    expect(figures.length, app.id).toBe(pages.length);
    figures.forEach((f, i) => {
      const svgs = f.querySelectorAll(':scope > svg');
      expect(svgs.length, `${app.id} page ${i + 1}`).toBe(1);
      expect(svgs[0].getAttribute('viewBox'), `${app.id} page ${i + 1}`).toBe(`0 0 ${pages[i].w} ${pages[i].h}`);
      expect(svgs[0].getAttribute('role'), `${app.id} page ${i + 1}`).toBe('img');
    });
    const inches = (px: number) => String(Math.round((px / 96) * 100) / 100);
    expect(css, app.id).toMatch(new RegExp(`@page\\{size:${inches(pages[0].w)}in ${inches(pages[0].h)}in;margin:0\\}`));
    // There is a page break after each page except the last.
    expect(css, app.id).toContain('break-after:page');
  }
});

test('a rule starts a new page in a text, and a new slide in a deck', async () => {
  const write = appOf('write')!;
  const letter = (await write.templates())[0].doc;
  const text = `${letter.trimEnd()}\n\n---\n\nThe second page.\n\n---\n\nThe third.\n`;
  const ruled = rules(parse(text).blocks).length;
  expect(ruled).toBe(write.view(letter).length + 2);
  expect(printed(write.view(text), 'Letter').figures).toHaveLength(ruled);

  const deck = appOf('deck')!;
  const talk = (await deck.templates())[0].doc;
  const slides = rules(parse(talk).blocks).length;
  // The talk ends with a slide for its QR code. Without it, there is one slide more than there are rules.
  expect(printed(deck.view(talk), 'Talk').figures).toHaveLength(slides + 1);
  const bare = talk.replace(/^---\n/, '---\nqr: no\n');
  expect(printed(deck.view(bare), 'Talk').figures).toHaveLength(slides);
});

test('Print uses a hidden frame, which is removed when the dialog closes', async () => {
  const text = '# One\n\n---\n\n# Two\n';
  const shell = await mount(routeHash('write', encodeDoc(text)));
  await until(() => !!shell.querySelector('to-write-editor .tx'));
  const words = shell.querySelector<HTMLElement>('to-write-editor .tx')!;
  words.focus();
  // The browser's dialog cannot be used in a test, so the frame's print() is stubbed when the frame is made.
  const made = new Promise<HTMLIFrameElement>((found) => {
    new MutationObserver((_, obs) => {
      const f = document.querySelector<HTMLIFrameElement>('iframe.to-print');
      if (!f) return;
      obs.disconnect();
      f.addEventListener('load', () => Object.defineProperty(f.contentWindow!, 'print', { value: () => {} }), { capture: true, once: true });
      found(f);
    }).observe(document.body, { childList: true });
  });
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }));
  const frame = await made;
  await until(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.querySelectorAll('figure').length > 0);
  expect(frame.getAttribute('aria-hidden')).toBe('true');
  expect(frame.contentDocument!.querySelectorAll('figure')).toHaveLength(2);
  // The interface is drawn at the normal zoom (a rem is 1.3 × 16px), and the frame's page must not be.
  expect(remScale()).toBe(BASE);
  expect(getComputedStyle(frame.contentDocument!.documentElement).fontSize).toBe('16px');
  expect(getComputedStyle(frame).zoom).toBe('1');
  expect(frame.contentWindow!.devicePixelRatio).toBeCloseTo(window.devicePixelRatio, 4);
  frame.contentWindow!.dispatchEvent(new Event('afterprint'));
  await until(() => !document.querySelector('iframe.to-print'));
  // The frame takes the focus to print, and it must go back to where it was.
  expect(document.activeElement).toBe(words);
});

test("a page printed from the screen is not scaled by the interface's size", async () => {
  const root = document.documentElement;
  expect(root.style.getPropertyValue('--to-doc')).toBe(String(BASE));
  expect(getComputedStyle(root).fontSize).toBe(`${16 * BASE}px`);
  const session = cdp();
  await session.send('Emulation.setEmulatedMedia', { media: 'print' });
  try {
    expect(matchMedia('print').matches).toBe(true);
    // The @media print rule in page.css is !important, so it overrides the scales set on the root element.
    expect(root.style.getPropertyValue('--to-doc')).toBe(String(BASE));
    const look = getComputedStyle(root);
    expect(look.fontSize).toBe('16px');
    expect(look.getPropertyValue('--to-doc').trim()).toBe('1');
    expect(look.getPropertyValue('--to-nav').trim()).toBe('1');
  } finally {
    await session.send('Emulation.setEmulatedMedia', { media: '' });
  }
  expect(getComputedStyle(root).fontSize).toBe(`${16 * BASE}px`);
});
