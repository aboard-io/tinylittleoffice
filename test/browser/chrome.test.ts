// The page is as tall as the visible window, and the document scrolls in a column (kit/ui/chrome.ts, kit/ui/scroll.ts).
// On iOS the keyboard shrinks only the visual viewport, so the column takes that height. The bar is under the header on
// a wide screen and at the bottom of the column under a finger, where it stays above the keyboard. On a phone the
// header hides while a box has the focus, and the menu button floats at the top. Phone tests run at 390×844 with
// emulated touch, others at 1440×900.
import { test, expect, afterEach, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { mount, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { keyboard } from '../../src/kit/core/commands.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import type { ToDrawer } from '../../src/kit/ui/drawer.ts';
import type { ToChrome } from '../../src/kit/ui/chrome.ts';
import { render, html } from 'lit';
import { trustButton } from '../../src/kit/ui/privacy-dialog.ts';
import { redrawCaret } from '../../src/kit/ui/scroll.ts';

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const BIG = `---\ntitle: Long\n---\n${Array.from({ length: 300 }, (_, i) => `Paragraph ${i + 1}, long enough to take a line or two of the page when it is drawn.`).join('\n\n')}\n`;

/** Emulate touch, so that `(pointer: coarse)` matches in the stylesheet and the code. */
async function coarse(on: boolean) {
  await cdp().send('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
}
const REAL = window.visualViewport!;
let faked = false;
/** A stub visual viewport whose height the test sets, as a keyboard would. */
function fakeViewport() {
  const real = REAL;
  faked = true;
  const vv = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, width: real.width, height: real.height, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  return vv;
}

afterEach(async () => {
  await coarse(false);
  if (faked) Object.defineProperty(window, 'visualViewport', { configurable: true, value: REAL });
  faked = false;
  history.replaceState(null, '', location.pathname);
  await page.viewport(414, 896);
});

async function write(hash = `#/b2/write/${encodeDoc(BIG)}`): Promise<{ shell: ToShell; text: ToText; main: HTMLElement; chrome: ToChrome }> {
  const shell = await mount(hash);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx') && !!shell.querySelector('.to-editor to-bar button'));
  const text = shell.querySelector<ToText>('to-write-editor to-text')!;
  await text.updateComplete;
  await frame();
  await settled();
  return { shell, text, main: shell.querySelector<HTMLElement>('.to-main')!, chrome: shell.querySelector<ToChrome>('to-chrome')! };
}
/** Waits for the bar to be in place. On a phone it slides in and out with the focus. */
async function settled() {
  await frame();
  await until(() => !document.querySelector('to-chrome[gliding]') && document.getAnimations().every((a) => a.playState !== 'running'));
}
/** A person's tap in the text, which shows the bar on a phone. The focus a document opens with does not. */
async function tapWords(text: ToText) {
  text.tx.blur();
  await userEvent.click(text.tx.querySelector('p, h1, h2')!);
  await until(() => !!document.querySelector('to-chrome[indoc]'));
  await settled();
}

for (const [w, h, finger] of [
  [390, 844, true],
  [1440, 900, false],
] as const) {
  test(`${w}×${h}: the column scrolls and not the window, and the caret stays visible`, async () => {
    await page.viewport(w, h);
    await coarse(finger);
    const { text, main } = await write();
    // The page is as tall as the window, so it cannot scroll.
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(innerHeight);
    window.scrollTo(0, 3000);
    expect(window.scrollY).toBe(0);
    text.tx.focus();
    text.sel = { anchor: { block: text.blocks.length - 1, offset: 5 }, focus: { block: text.blocks.length - 1, offset: 5 } };
    await text.updateComplete;
    await userEvent.keyboard('more');
    await until(() => main.scrollTop > 1000);
    await frame();
    // Typing shows the bar on a phone, and the column animates to make room. The caret is visible after that.
    await settled();
    expect(window.scrollY).toBe(0);
    // keepCaretVisible (kit/ui/scroll.ts) keeps the caret in the column's box, clear of the bar and the header.
    const caret = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
    const box = main.getBoundingClientRect();
    expect(caret.top).toBeGreaterThanOrEqual(box.top);
    expect(caret.bottom).toBeLessThanOrEqual(box.bottom);
    const bar = document.querySelector<HTMLElement>('.to-editor to-bar')!.getBoundingClientRect();
    expect(caret.bottom <= bar.top || caret.top >= bar.bottom).toBe(true);
  });
}

test('390×844, touch: a keyboard of 300px makes the column 300px shorter', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const vv = fakeViewport();
  const { chrome, text } = await write();
  await tapWords(text);
  const bar = () => document.querySelector<HTMLElement>('.to-editor to-bar')!.getBoundingClientRect();
  const full = chrome.getBoundingClientRect().height;
  expect(full).toBeCloseTo(vv.height, 0);
  expect(bar().bottom).toBeCloseTo(vv.height, 0);
  vv.height -= 300;
  vv.dispatchEvent(new Event('resize'));
  // The column's height is animated, for a fifth of a second.
  await until(() => Math.abs(chrome.getBoundingClientRect().height - (full - 300)) < 0.5 && !chrome.hasAttribute('gliding'));
  expect(chrome.getBoundingClientRect().height).toBeCloseTo(full - 300, 0);
  expect(bar().bottom).toBeCloseTo(vv.offsetTop + vv.height, 0);
  // One row, as wide as the screen.
  expect(bar().width).toBeCloseTo(390, 0);
  // The old custom properties, --to-vv-top and --to-stuck-h, are set nowhere.
  const style = (el: Element) => (el as HTMLElement).style?.cssText ?? '';
  expect([document.documentElement, document.body, ...document.querySelectorAll('*')].some((el) => style(el).includes('--to-vv-top') || style(el).includes('--to-stuck-h'))).toBe(false);
  vv.height += 300;
  vv.dispatchEvent(new Event('resize'));
  await until(() => Math.abs(bar().bottom - full) < 0.5 && !chrome.hasAttribute('gliding'));
  expect(bar().bottom).toBeCloseTo(full, 0);
});

test('390×844, touch: a tap in the text hides the header, a tap outside shows it', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text, main, chrome } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const header = chrome.querySelector<HTMLElement>('.to-header')!;
  const burger = chrome.querySelector<HTMLElement>('.to-burger')!;
  // The document opens with the focus in the text, which raises no keyboard, so the header stays.
  await until(() => text.hasFocus());
  await tick(100);
  expect(chrome.editing).toBe(false);
  expect(header.getBoundingClientRect().height).toBeGreaterThan(0);
  // The menu button is at the inline end, here the right, in the header's row.
  expect(burger.getBoundingClientRect().right).toBeGreaterThan(390 - 60);
  expect(burger.getBoundingClientRect().bottom).toBeLessThanOrEqual(header.getBoundingClientRect().bottom);
  // A tap in the text starts editing.
  text.tx.blur();
  await userEvent.click(text.tx.querySelector('p')!);
  await until(() => chrome.editing);
  await frame();
  await settled();
  expect(getComputedStyle(header).display).toBe('none');
  const b = burger.getBoundingClientRect();
  expect(b.width).toBeGreaterThan(0);
  expect(b.top).toBeGreaterThanOrEqual(0);
  expect(b.top).toBeLessThan(20);
  expect(b.right).toBeGreaterThan(390 - 60);
  expect(getComputedStyle(burger).boxShadow).not.toBe('none');
  const bar = document.querySelector<HTMLElement>('.to-editor to-bar')!.getBoundingClientRect();
  expect(bar.bottom).toBeCloseTo(chrome.getBoundingClientRect().bottom, 0);
  expect(bar.top).toBeGreaterThanOrEqual(main.getBoundingClientRect().bottom - 1);
  // A tap on the bar changes nothing. A tap outside the box shows the header.
  await userEvent.click(main, { position: { x: 5, y: main.clientHeight - 5 } });
  await until(() => !chrome.editing);
  await frame();
  expect(getComputedStyle(header).display).not.toBe('none');
});

// A caret scrolled into view must stop above the bar at the bottom, because the area behind the bar does not count as
// visible (`inner` in kit/ui/scroll.ts).
test('390×844, touch, keyboard: a new last row in the outline is above the bar', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const vv = fakeViewport();
  const rows = Array.from({ length: 40 }, (_, i) => `- Row ${i + 1}`).join('\n') + '\n';
  const shell = await mount(`#/b2/outline/${encodeDoc(rows)}`);
  await until(() => shell.querySelectorAll('.ol-row to-text').length === 40 && !!shell.querySelector('to-outline-editor to-bar'));
  const last = shell.querySelectorAll<HTMLElement>('.ol-row to-text')[39];
  await userEvent.click(last);
  vv.height = 844 - 300;
  vv.dispatchEvent(new Event('resize'));
  await until(() => !shell.querySelector('to-chrome')!.hasAttribute('gliding') && shell.querySelector('to-chrome')!.getBoundingClientRect().height <= 545);
  await userEvent.keyboard('{End}');
  await userEvent.keyboard('{Enter}');
  await until(() => shell.querySelectorAll('.ol-row to-text').length === 41);
  await tick();
  await tick();
  const bar = shell.querySelector<HTMLElement>('to-outline-editor to-bar')!.getBoundingClientRect();
  const focused = (document.activeElement as HTMLElement).getBoundingClientRect();
  const caret = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
  // The bar is at the bottom of the shorter column, with the new row and its caret above it.
  expect(Math.round(bar.bottom)).toBeLessThanOrEqual(545);
  expect(bar.top).toBeGreaterThan(400);
  expect(Math.max(focused.bottom, caret.bottom)).toBeLessThanOrEqual(bar.top + 0.5);
});

test('390×844, touch, keyboard: a window that iOS scrolled is put back', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const vv = fakeViewport();
  const rows = Array.from({ length: 40 }, (_, i) => `- Row ${i + 1}`).join('\n') + '\n';
  const shell = await mount(`#/b2/outline/${encodeDoc(rows)}`);
  await until(() => shell.querySelectorAll('.ol-row to-text').length === 40 && !!shell.querySelector('to-outline-editor to-bar'));
  const row = shell.querySelectorAll<HTMLElement>('.ol-row to-text')[12];
  await userEvent.click(row);
  vv.height = 844 - 336;
  vv.dispatchEvent(new Event('resize'));
  await until(() => !shell.querySelector('to-chrome')!.hasAttribute('gliding') && shell.querySelector('to-chrome')!.getBoundingClientRect().height <= 509);
  // Scroll the column so that the caret's row is behind the bar and the keyboard. Then scroll the window, as Safari
  // does to reveal a caret, with no event from the visual viewport.
  const main = shell.querySelector<HTMLElement>('.to-main')!;
  main.scrollTop -= 600 - document.getSelection()!.getRangeAt(0).getBoundingClientRect().top;
  await frame();
  expect(document.getSelection()!.getRangeAt(0).getBoundingClientRect().top).toBeGreaterThan(508);
  document.documentElement.style.height = 'calc(100% + 336px)';
  try {
    document.scrollingElement!.scrollTop = 300;
    await until(() => document.scrollingElement!.scrollTop === 0);
    await frame();
    const bar = shell.querySelector<HTMLElement>('to-outline-editor to-bar')!.getBoundingClientRect();
    const caret = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
    expect(caret.top).toBeGreaterThanOrEqual(0);
    expect(caret.bottom).toBeLessThanOrEqual(bar.top + 0.5);
  } finally {
    document.documentElement.style.height = '';
  }
});

test('390×844, touch, keyboard: Enter at the end of a long text does not jump to the top', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const vv = fakeViewport();
  const shell = await mount(`#/b2/write/${encodeDoc(BIG)}`);
  await until(() => !!shell.querySelector('to-write-editor to-bar') && shell.querySelectorAll('to-write-editor p').length > 100);
  const last = [...shell.querySelectorAll<HTMLElement>('to-write-editor to-text p')].pop()!;
  await userEvent.click(last);
  vv.height = 844 - 300;
  vv.dispatchEvent(new Event('resize'));
  await until(() => !shell.querySelector('to-chrome')!.hasAttribute('gliding') && shell.querySelector('to-chrome')!.getBoundingClientRect().height <= 545);
  await userEvent.keyboard('{End}');
  const main = shell.querySelector<HTMLElement>('.to-main')!;
  const before = main.scrollTop;
  await userEvent.keyboard('{Enter}');
  await until(() => shell.querySelectorAll('to-write-editor to-text p').length > 300);
  await tick();
  await tick();
  const bar = shell.querySelector<HTMLElement>('to-write-editor to-bar')!.getBoundingClientRect();
  const caret = document.getSelection()!.getRangeAt(0);
  const block = (caret.startContainer instanceof Element ? caret.startContainer : caret.startContainer.parentElement!).closest('p')!.getBoundingClientRect();
  expect(main.scrollTop).toBeGreaterThan(before - 50);
  expect(block.bottom).toBeLessThanOrEqual(bar.top + 0.5);
  expect(block.top).toBeGreaterThanOrEqual(0);
});

// A document that the person creates by a tap opens ready for typing: the first box focused, the bar shown and the
// header hidden. A document opened by a link is shown for reading.
test('390×844, touch: a new document opens for editing, a link for reading', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const shell = await mount('');
  await until(() => !!shell.querySelector('a.to-app-open[href="#/b2/write"]'));
  await userEvent.click(shell.querySelector<HTMLElement>('a.to-app-open[href="#/b2/write"]')!);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  await until(() => document.activeElement?.classList.contains('tx') === true);
  const chrome = shell.querySelector('to-chrome')!;
  await until(() => chrome.hasAttribute('indoc'));
  expect(chrome.hasAttribute('editing')).toBe(true);
  expect(document.querySelector('.to-keyboard-hold')).toBeNull();
  // The space for the menu button at the top of the column is an element and not padding, because iOS places the caret
  // as if the scrolling column had no top padding, until the first key.
  const main = shell.querySelector<HTMLElement>('.to-column > main')!;
  expect(getComputedStyle(main).paddingTop).toBe('0px');
  const room = parseFloat(getComputedStyle(main, '::before').height);
  expect(room).toBeGreaterThan(40);
  const words = shell.querySelector<HTMLElement>('to-write-editor to-text .tx')!.getBoundingClientRect();
  expect(words.top).toBeGreaterThanOrEqual(main.getBoundingClientRect().top + room - 1);
  const opened = await mount(`#/b2/write/${encodeDoc('Words\n')}`);
  await until(() => document.activeElement?.classList.contains('tx') === true);
  await tick();
  await tick();
  expect(opened.querySelector('to-chrome')!.hasAttribute('indoc')).toBe(false);
});

test('1440×900: the header stays while editing, with the bar under it', async () => {
  await page.viewport(1440, 900);
  const { text, main, chrome } = await write();
  await userEvent.click(text.tx.querySelector('p')!);
  await until(() => chrome.editing);
  await frame();
  await settled();
  const header = chrome.querySelector<HTMLElement>('.to-header')!.getBoundingClientRect();
  const bar = document.querySelector<HTMLElement>('.to-editor to-bar')!.getBoundingClientRect();
  expect(header.height).toBeGreaterThan(0);
  expect(bar.top).toBeCloseTo(header.bottom, 0);
  expect(main.getBoundingClientRect().top).toBeCloseTo(bar.bottom, 0);
  // The column scrolls under the bar, which does not move.
  main.scrollTop = 2000;
  await frame();
  expect(document.querySelector<HTMLElement>('.to-editor to-bar')!.getBoundingClientRect().top).toBeCloseTo(bar.top, 0);
  // The menu button is at the inline end of the header.
  expect(chrome.querySelector<HTMLElement>('.to-burger')!.getBoundingClientRect().right).toBeGreaterThan(1440 - 80);
});

test('the drawer has Share and Download only when a document is open', async () => {
  await page.viewport(390, 844);
  const { shell } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const drawer = shell.querySelector<ToDrawer>('to-drawer')!;
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => drawer.dialog.open && !!drawer.querySelector('.to-drawer-doc'));
  const doc = drawer.querySelector<HTMLElement>('.to-drawer-doc')!;
  expect(doc.textContent).toContain('This document');
  expect(doc.querySelector('.to-drawer-share')!.textContent).toContain('Share…');
  expect(doc.querySelector('to-menu.to-drawer-download')!.textContent).toContain('Download');
  // They come after the search and the apps.
  expect(drawer.querySelector('.to-drawer-apps')!.compareDocumentPosition(doc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // The drawer slides in from the menu button's side.
  expect(drawer.dialog.getBoundingClientRect().right).toBeCloseTo(390, 0);
  doc.querySelector<HTMLButtonElement>('.to-drawer-share')!.click();
  await until(() => !!shell.querySelector('to-dialog.to-share-dialog dialog[open]'));
  expect(drawer.dialog.open).toBe(false);
  shell.querySelector<HTMLElement>('to-dialog.to-share-dialog')!.querySelector<HTMLButtonElement>('.to-dialog-head button')!.click();

  location.hash = '';
  await until(() => !!shell.querySelector('to-home'));
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => drawer.dialog.open && !!drawer.querySelector('.to-drawer-apps'));
  expect(drawer.querySelector('.to-drawer-doc')).toBeNull();
  drawer.close();
});

test("dragging an outline row to the column's edge scrolls the column", async () => {
  await page.viewport(390, 844);
  const items = Array.from({ length: 80 }, (_, i) => `- Item ${i + 1}`).join('\n');
  const shell = await mount(`#/b2/outline/${encodeDoc(`${items}\n`)}`);
  await until(() => shell.querySelectorAll('to-outline-editor .ol-handle').length > 40);
  await frame();
  const main = shell.querySelector<HTMLElement>('.to-main')!;
  expect(main.scrollTop).toBe(0);
  const handle = shell.querySelector<HTMLElement>('to-outline-editor .ol-handle')!;
  const h = handle.getBoundingClientRect();
  const bottom = main.getBoundingClientRect().bottom;
  const fire = (type: string, x: number, y: number) =>
    handle.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 7,
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  fire('pointerdown', h.left + 4, h.top + 4);
  fire('pointermove', h.left + 4, h.top + 40);
  fire('pointermove', h.left + 4, bottom - 8);
  await until(() => main.scrollTop > 0);
  fire('pointerup', h.left + 4, bottom - 8);
  expect(window.scrollY).toBe(0);
});

test('presenting a deck covers the header, the menu button and the bar', async () => {
  await page.viewport(390, 844);
  const shell = await mount(`#/b2/deck/${encodeDoc('# One\n\n---\n\n# Two\n')}`);
  await until(() => !!shell.querySelector('to-deck-editor button.cmd-deck-present'));
  shell.querySelector<HTMLButtonElement>('to-deck-editor button.cmd-deck-present')!.click();
  await until(() => !!shell.querySelector('.deck-show'));
  await tick(50);
  const show = shell.querySelector<HTMLElement>('.deck-show')!;
  const r = show.getBoundingClientRect();
  expect(r.top).toBe(0);
  expect(r.left).toBe(0);
  expect(r.width).toBeCloseTo(innerWidth, 0);
  expect(r.height).toBeCloseTo(innerHeight, 0);
  for (const sel of ['.to-burger', '.to-header .to-here', '.to-editor to-bar']) {
    const b = shell.querySelector<HTMLElement>(sel)!.getBoundingClientRect();
    expect(show.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))).toBe(true);
  }
  await userEvent.keyboard('{Escape}');
  await until(() => !shell.querySelector('.deck-show'));
});

/* ---------- the bar and header on a phone ---------- */

const barOf = () => document.querySelector<HTMLElement>('.to-editor to-bar')!;

test('390×844, touch: the column animates for the keyboard and the bar fades meanwhile', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const vv = fakeViewport();
  const { chrome, text } = await write();
  await tapWords(text);
  const full = chrome.getBoundingClientRect().height;
  expect(getComputedStyle(barOf()).opacity).toBe('1');
  vv.height -= 300;
  vv.dispatchEvent(new Event('resize'));
  await frame();
  const look = getComputedStyle(chrome);
  expect(look.transitionProperty).toContain('height');
  expect(parseFloat(look.transitionDuration)).toBeGreaterThan(0.1);
  expect(parseFloat(look.transitionDuration)).toBeLessThanOrEqual(0.3);
  // Halfway through the animation.
  expect(chrome.getBoundingClientRect().height).toBeGreaterThan(full - 299);
  // The bar is invisible while the column moves.
  let least = 1;
  const end = performance.now() + 600;
  while (performance.now() < end && least > 0.02) {
    least = Math.min(least, parseFloat(getComputedStyle(barOf()).opacity));
    await new Promise((r) => requestAnimationFrame(r));
  }
  expect(least).toBeLessThan(0.05);
  // It returns at the keyboard's top when the column stops.
  await until(() => getComputedStyle(barOf()).opacity === '1' && !chrome.hasAttribute('gliding'));
  expect(chrome.getBoundingClientRect().height).toBeCloseTo(full - 300, 0);
  expect(barOf().getBoundingClientRect().bottom).toBeCloseTo(full - 300, 0);
});

test('390×844, touch, reduced motion: the column changes height at once', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  await cdp().send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    const vv = fakeViewport();
    const { chrome, text } = await write();
    await tapWords(text);
    const full = chrome.getBoundingClientRect().height;
    vv.height -= 300;
    vv.dispatchEvent(new Event('resize'));
    await frame();
    expect(chrome.getBoundingClientRect().height).toBeCloseTo(full - 300, 0);
    await until(() => !chrome.hasAttribute('gliding') && getComputedStyle(barOf()).opacity === '1');
  } finally {
    await cdp().send('Emulation.setEmulatedMedia', { features: [] });
  }
});

for (const [w, h] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`${w}×${h}: the header has the title and no Share or Download`, async () => {
    await page.viewport(w, h);
    const { chrome } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
    const header = chrome.querySelector<HTMLElement>('.to-header')!;
    expect(header.querySelector('.to-share, .to-download, to-menu')).toBeNull();
    const title = header.querySelector<HTMLElement>('.to-title')!;
    // The rest of the row: the app's icon, the trust badge and the meter, whichever are shown.
    const look = getComputedStyle(header);
    const inner = header.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight);
    const others = [...header.children].filter((el) => el !== title && (el as HTMLElement).getBoundingClientRect().width > 0 && getComputedStyle(el).position !== 'absolute');
    const gap = parseFloat(look.columnGap);
    const rest = others.reduce((sum, el) => sum + el.getBoundingClientRect().width + gap, 0);
    expect(title.getBoundingClientRect().width).toBeGreaterThanOrEqual(inner - rest - 1);
    // The title is wider by the two buttons that are not there, 44px each plus their gaps.
    expect(title.getBoundingClientRect().width).toBeGreaterThan(w === 390 ? 150 : 900);
  });
}

test('390×844, touch: while editing the menu button is translucent in the corner', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text, main, chrome } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const burger = chrome.querySelector<HTMLElement>('.to-burger')!;
  const em = parseFloat(getComputedStyle(burger).fontSize);
  const home = burger.getBoundingClientRect();
  expect(getComputedStyle(burger).opacity).toBe('1');
  expect(getComputedStyle(burger).transitionProperty).toMatch(/top|inset|transform|all/);
  text.tx.blur();
  await userEvent.click(text.tx.querySelector('p')!);
  await until(() => chrome.editing);
  await until(() => burger.getBoundingClientRect().top <= 0.5 * em && 390 - burger.getBoundingClientRect().right <= 0.5 * em && parseFloat(getComputedStyle(burger).opacity) < 0.7, 2000);
  const b = burger.getBoundingClientRect();
  // It is still 44px.
  expect(b.width).toBeGreaterThanOrEqual(44);
  expect(b.height).toBeGreaterThanOrEqual(44);
  await userEvent.click(main, { position: { x: 5, y: main.clientHeight - 5 } });
  await until(() => !chrome.editing);
  await until(() => Math.abs(burger.getBoundingClientRect().top - home.top) < 0.5 && getComputedStyle(burger).opacity === '1', 2000);
  expect(burger.getBoundingClientRect().right).toBeCloseTo(home.right, 0);
});

test('390×844, touch: the drawer has a This document section of full-width rows', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  keyboard.seen = false;
  const { shell } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const drawer = shell.querySelector<ToDrawer>('to-drawer')!;
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => drawer.dialog.open && !!drawer.querySelector('.to-drawer-doc'));
  await frame();
  // On a touch screen the dialog takes the focus, not the search, which would open the keyboard. It draws no focus
  // ring.
  expect(document.activeElement).toBe(drawer.dialog);
  expect(getComputedStyle(drawer.dialog).outlineStyle).toBe('none');
  // A thin line against the backdrop, with the panel flush with the dialog's edge.
  const inner = drawer.querySelector<HTMLElement>('.to-drawer-inner')!;
  expect(inner.getBoundingClientRect().left).toBeCloseTo(drawer.dialog.getBoundingClientRect().left, 0);
  expect(getComputedStyle(inner).borderInlineStartWidth).toBe('1px');
  expect(drawer.dialog.getBoundingClientRect().right).toBeCloseTo(390, 0);
  const doc = drawer.querySelector<HTMLElement>('.to-drawer-doc')!;
  const head = doc.querySelector<HTMLElement>('.to-drawer-head3')!.getBoundingClientRect();
  const fresh = doc.querySelector<HTMLElement>('.to-drawer-new')!.getBoundingClientRect();
  const share = doc.querySelector<HTMLElement>('.to-drawer-share')!.getBoundingClientRect();
  const download = doc.querySelector<HTMLElement>('.to-drawer-download > button')!.getBoundingClientRect();
  expect(head.bottom).toBeLessThanOrEqual(fresh.top + 0.5);
  expect(fresh.bottom).toBeLessThanOrEqual(share.top + 0.5);
  expect(share.bottom).toBeLessThanOrEqual(download.top + 0.5);
  // The rows are as wide as the drawer without its gutters.
  const d = drawer.dialog.getBoundingClientRect();
  for (const row of [fresh, share, download]) {
    expect(row.width).toBeGreaterThan(d.width - 3 * parseFloat(getComputedStyle(doc).fontSize));
    expect(row.left).toBeCloseTo(share.left, 0);
    expect(row.right).toBeCloseTo(share.right, 0);
    expect(row.height).toBeGreaterThanOrEqual(44);
  }
  // The heading starts at the same edge as the rows' text.
  expect(head.left).toBeLessThan(share.left + d.width / 4);
  // The order: the head, the search and the apps, then This document.
  expect(drawer.querySelector('.to-find')!.compareDocumentPosition(doc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(drawer.querySelector('.to-drawer-head')!.compareDocumentPosition(doc) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // On a touch screen with no keyboard used, the rows show no keys. aria-keyshortcuts has them.
  expect(doc.querySelector('.to-drawer-share kbd')).toBeNull();
  expect(doc.querySelector('.to-drawer-download kbd')).toBeNull();
  expect(doc.querySelector('.to-drawer-share')!.getAttribute('aria-keyshortcuts')).toMatch(/Shift\+S$/);
  expect(doc.querySelector('.to-drawer-download > button')!.getAttribute('aria-keyshortcuts')).toMatch(/Shift\+D$/);
  drawer.close();
});

test('Mod+Shift+S opens Share, and Mod+Shift+D opens Download in the drawer', async () => {
  await page.viewport(1440, 900);
  const { shell } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  press('S');
  await until(() => !!shell.querySelector('to-dialog.to-share-dialog dialog[open]'));
  shell.querySelector<HTMLElement>('to-dialog.to-share-dialog')!.querySelector<HTMLButtonElement>('.to-dialog-head button')!.click();
  await until(() => !shell.querySelector('to-dialog.to-share-dialog dialog[open]'));
  press('D');
  const drawer = shell.querySelector<ToDrawer>('to-drawer')!;
  await until(() => drawer.dialog.open && !!drawer.querySelector('.to-drawer-download [popover]:popover-open'));
  // Opened by a key, so the first item has the focus.
  await until(() => drawer.querySelector('.to-drawer-download [popover]')!.contains(document.activeElement));
  drawer.querySelector<HTMLElement>('.to-drawer-download [popover]')!.hidePopover();
  drawer.close();
});

test('390×844, touch, editing: the menu button is opaque on hover, focus or when open', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { shell, text, chrome } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
  const burger = chrome.querySelector<HTMLElement>('.to-burger')!;
  const opacity = () => parseFloat(getComputedStyle(burger).opacity);
  text.tx.blur();
  await userEvent.click(text.tx.querySelector('p')!);
  await until(() => chrome.editing && opacity() < 0.7, 2000);
  // It is opaque on hover, and translucent again afterwards.
  await userEvent.hover(burger);
  await until(() => opacity() === 1, 2000);
  await userEvent.unhover(burger);
  await until(() => opacity() < 0.7, 2000);
  // It is opaque when focused by a key, at once if the transition is ignored, before the header returns.
  burger.style.transition = 'none';
  await userEvent.keyboard('{Shift>}{Shift}'); // the last input was a key
  burger.focus();
  expect(burger.matches(':focus-visible')).toBe(true);
  expect(chrome.editing).toBe(true);
  expect(opacity()).toBe(1);
  burger.style.transition = '';
  // With the drawer open the focus is in a dialog, so the page is still in editing mode, and the button under it is
  // opaque.
  text.tx.blur();
  await userEvent.click(text.tx.querySelector('p')!);
  await until(() => chrome.editing && opacity() < 0.7, 2000);
  const drawer = shell.querySelector<ToDrawer>('to-drawer')!;
  burger.click();
  await until(() => drawer.dialog.open);
  await frame();
  expect(chrome.editing).toBe(true);
  await until(() => opacity() === 1, 2000);
  drawer.close();
  await until(() => !drawer.dialog.open);
});

test('390×844, touch, reduced motion: the menu button moves at once', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  await cdp().send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  try {
    const { text, main, chrome } = await write(`#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`);
    const burger = chrome.querySelector<HTMLElement>('.to-burger')!;
    const em = parseFloat(getComputedStyle(burger).fontSize);
    const home = burger.getBoundingClientRect();
    // The transitions on its position last 0s.
    const look = getComputedStyle(burger);
    expect(look.transitionDuration.split(',').every((d) => parseFloat(d) === 0)).toBe(true);
    text.tx.blur();
    await userEvent.click(text.tx.querySelector('p')!);
    await until(() => chrome.editing);
    await chrome.updateComplete;
    // In the first frame of editing it is already in the corner.
    const b = burger.getBoundingClientRect();
    expect(b.top).toBeLessThanOrEqual(0.5 * em);
    expect(390 - b.right).toBeLessThanOrEqual(0.5 * em);
    await userEvent.click(main, { position: { x: 5, y: main.clientHeight - 5 } });
    await until(() => !chrome.editing);
    await chrome.updateComplete;
    expect(burger.getBoundingClientRect().top).toBeCloseTo(home.top, 0);
    expect(burger.getBoundingClientRect().right).toBeCloseTo(home.right, 0);
  } finally {
    await cdp().send('Emulation.setEmulatedMedia', { features: [] });
  }
});

test('390×844, touch: the caret is scrolled into view after the column stops moving', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { text, main, chrome } = await write();
  text.tx.focus();
  const last = text.blocks.length - 1;
  text.sel = { anchor: { block: last, offset: 5 }, focus: { block: last, offset: 5 } };
  await text.updateComplete;
  await frame();
  // Placing the caret may have scrolled the column, so scroll it back to the top. The caret is then far below the
  // visible part.
  main.scrollTop = 0;
  await frame();
  expect(main.scrollTop).toBe(0);
  // While it moves, an edit at the end of 300 paragraphs does not scroll the column (gliding() in kit/text/text.ts).
  chrome.setAttribute('gliding', '');
  await userEvent.keyboard('more');
  await until(() => chrome.editing && text.tx.textContent!.includes('Paragmoreraph 300'), 2000);
  await frame();
  expect(main.scrollTop).toBeLessThan(100);
  // When the height transition ends, the caret is scrolled into view (settle() in kit/ui/chrome.ts).
  chrome.dispatchEvent(new TransitionEvent('transitionend', { propertyName: 'height' }));
  expect(chrome.hasAttribute('gliding')).toBe(false);
  await until(() => main.scrollTop > 1000);
  const caret = document.getSelection()!.getRangeAt(0).getBoundingClientRect();
  const box = main.getBoundingClientRect();
  expect(caret.top).toBeGreaterThanOrEqual(box.top);
  expect(caret.bottom).toBeLessThanOrEqual(box.bottom);
});

test('390×844, touch: focusing a button in the hidden bar does not scroll the page', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { shell, chrome } = await write();
  const header = shell.querySelector<HTMLElement>('.to-header')!;
  const top = header.getBoundingClientRect().top;
  shell.querySelector<HTMLElement>('to-write-editor to-bar button')!.focus();
  await frame();
  expect(chrome.scrollTop).toBe(0);
  expect(shell.querySelector<HTMLElement>('.to-column')!.scrollTop).toBe(0);
  expect(header.getBoundingClientRect().top).toBe(top);
});

test('390×844, touch: a hidden bar is inert, so it cannot be focused', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { shell, text, chrome } = await write();
  const bar = shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
  // While reading, the bar is hidden and inert.
  expect(chrome.hasAttribute('indoc')).toBe(false);
  expect(bar.inert).toBe(true);
  await tapWords(text);
  expect(bar.inert).toBe(false);
  // With the context row over it the bar is hidden and inert, and it returns when the row closes.
  document.documentElement.setAttribute('data-context-row', '');
  await until(() => bar.inert);
  document.documentElement.removeAttribute('data-context-row');
  await until(() => !bar.inert);
  // On a desktop with a mouse the bar is always shown.
  await coarse(false);
  await page.viewport(1440, 900);
  const desk = await write();
  expect(desk.shell.querySelector<HTMLElement>('to-write-editor to-bar')!.inert).toBe(false);
});

test('390×844, touch: a dialog opened from the bar returns the focus to its button', async () => {
  await page.viewport(390, 844);
  await coarse(true);
  const { shell, text, chrome } = await write();
  await tapWords(text);
  const button = shell.querySelector<HTMLElement>('to-write-editor to-bar button')!;
  button.focus();
  // A modal appended to the body, as kit/ui/doc-dialog.ts does, so the focus leaves the column and returns.
  const dialog = document.createElement('dialog');
  dialog.innerHTML = '<button type="button">Done</button>';
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('button')!.focus();
  await frame();
  expect(chrome.hasAttribute('indoc')).toBe(true);
  expect(shell.querySelector<HTMLElement>('to-write-editor to-bar')!.inert).toBe(false);
  dialog.close();
  dialog.remove();
  await frame();
  expect(document.activeElement).toBe(button);
  expect(chrome.hasAttribute('indoc')).toBe(true);
});

test('a narrow header still shows the lock of a document with a password', async () => {
  await mount('#/');
  const header = document.createElement('div');
  header.className = 'to-header';
  header.style.width = '280px';
  document.body.append(header);
  render(html`${trustButton(false, true, () => {})}${trustButton(false, false, () => {})}`, header);
  const all = header.querySelectorAll<HTMLElement>('.to-trust');
  expect(all.length).toBe(1);
  expect(all[0].offsetWidth).toBeGreaterThan(0);
  header.remove();
});

// Share is just before the menu button in all documents, one touch target away, and the header's text ends before both.
// The home page has no Share, nor does a locked document until it is opened.
test('Share is beside the menu button in a document, and not on the home page', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('.to-share-btn') && !!shell.querySelector('.to-burger'));
  const share = shell.querySelector<HTMLButtonElement>('.to-share-btn')!;
  const burger = shell.querySelector<HTMLElement>('.to-burger')!;
  const [s, b] = [share.getBoundingClientRect(), burger.getBoundingClientRect()];
  expect(s.width).toBeCloseTo(b.width, 0);
  expect(s.top).toBeCloseTo(b.top, 0);
  expect(s.right).toBeLessThanOrEqual(b.left);
  expect(b.left - s.right).toBeLessThan(12);
  expect(share.getAttribute('aria-label')).toBe('Share…');
  // The header's text ends before Share.
  const title = shell.querySelector<HTMLElement>('.to-header input.to-title')!;
  expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(s.left);
  share.click();
  await until(() => !!shell.querySelector('to-dialog.to-share-dialog dialog[open]'));
  shell.querySelector<HTMLElement>('to-dialog.to-share-dialog')!.querySelector<HTMLButtonElement>('.to-dialog-head button')!.click();
  await until(() => !shell.querySelector('to-dialog.to-share-dialog dialog[open]'));
  location.hash = '#/';
  await until(() => !!shell.querySelector('.to-header > .to-brand'));
  expect(shell.querySelector('.to-share-btn')).toBeNull();
});

// After the window scrolls back or the header hides, iOS leaves the caret where it first drew it. Setting the same
// selection again makes it draw the caret in the right place (redrawCaret in kit/ui/scroll.ts).
test('redrawCaret sets the same selection again, only inside a text box', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
  const text = shell.querySelector<ToText>('to-text')!;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  await text.updateComplete;
  await until(() => !!document.getSelection()?.rangeCount && text.contains(document.getSelection()!.focusNode));
  const before = document.getSelection()!;
  const [node, offset] = [before.focusNode, before.focusOffset];
  const added = vi.spyOn(Selection.prototype, 'addRange');
  try {
    expect(redrawCaret(text)).toBe(true);
    expect(added).toHaveBeenCalledTimes(1);
    const after = document.getSelection()!;
    expect(after.focusNode).toBe(node);
    expect(after.focusOffset).toBe(offset);
    expect(after.isCollapsed).toBe(true);
    // The title box is not a text box in this sense, so nothing is set.
    const title = shell.querySelector<HTMLInputElement>('input.to-title')!;
    title.focus();
    expect(redrawCaret(title)).toBe(false);
    expect(added).toHaveBeenCalledTimes(1);
  } finally {
    added.mockRestore();
  }
});
