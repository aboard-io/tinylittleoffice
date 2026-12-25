// The bar: a single row that scrolls sideways and fades at an edge where there is more.
import { test, expect } from 'vitest';
import { render, html } from 'lit';
import { cdp, page } from 'vitest/browser';
import { tool, btn, cmdMenu, cmdTool } from '../../src/kit/ui/bar.ts';
import { command } from '../../src/kit/core/commands.ts';
import '../../src/kit/ui/menu.ts';
import { REDO, UNDO } from '../../src/kit/core/keys.ts';
import { keyboard } from '../../src/kit/core/commands.ts';
import { UI } from '../../src/kit/draw/icons.ts';
import { until } from './helpers.ts';
import '../../src/styles.css';

test('a bar wider than its box fades at the edges that have more', async () => {
  document.body.innerHTML = '<div style="width:200px"><to-bar></to-bar></div>';
  const bar = document.querySelector<HTMLElement>('to-bar')!;
  render(html`${Array.from({ length: 12 }, (_, i) => tool({ label: `Tool ${i}`, icon: UI.bold }))}`, bar);
  await until(() => bar.hasAttribute('data-fade-end'));
  expect(bar.hasAttribute('data-fade-start')).toBe(false);
  expect(bar.getAttribute('role')).toBe('toolbar');
  bar.scrollLeft = 100;
  await until(() => bar.hasAttribute('data-fade-start'));
  expect(bar.hasAttribute('data-fade-end')).toBe(true);
  bar.scrollLeft = 10_000;
  await until(() => !bar.hasAttribute('data-fade-end'));
  // With enough room there is no fade.
  bar.parentElement!.style.width = '2000px';
  await until(() => !bar.hasAttribute('data-fade-start') && !bar.hasAttribute('data-fade-end'));
});

test('a bar that gets narrower fades in the same frame', async () => {
  document.body.innerHTML = '<div style="width:2000px"><to-bar></to-bar></div>';
  const bar = document.querySelector<HTMLElement>('to-bar')!;
  render(html`${Array.from({ length: 12 }, (_, i) => tool({ label: `Tool ${i}`, icon: UI.bold }))}`, bar);
  await until(() => bar.scrollWidth > 0 && !bar.hasAttribute('data-fade-end'));
  // Wait until no fade is pending from the first draw. A pending one would run first in the next frame and hide the
  // behavior under test.
  await until(() => (bar as unknown as { soon: number }).soon === 0, 'a fade put off never came');
  // This observer is created after the bar's, so it runs just after it in the same frame.
  const faded = new Promise<boolean>((ok) => {
    const seen = new ResizeObserver(() => {
      if (bar.clientWidth > 300) return;
      seen.disconnect();
      ok(bar.hasAttribute('data-fade-end'));
    });
    seen.observe(bar);
  });
  bar.parentElement!.style.width = '200px';
  expect(await faded).toBe(true);
});

test('tool() and btn() make named buttons, 44px under a finger', () => {
  document.body.innerHTML = '<to-bar></to-bar>';
  let pressed = false;
  render(html`${tool({ label: 'Bold', icon: UI.bold, keys: 'Mod+B', pressed, does: () => (pressed = true) })}${btn({ label: 'Insert', icon: UI.plus })}`, document.querySelector('to-bar')!);
  const [t, b] = [...document.querySelectorAll<HTMLButtonElement>('button')];
  expect(t.getAttribute('aria-label')).toBe('Bold');
  expect(t.title).toMatch(/^Bold \((⌘|Ctrl\+)B\)$/);
  expect(t.getAttribute('aria-pressed')).toBe('false');
  expect(t.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  expect(t.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
  t.click();
  expect(pressed).toBe(true);
  expect(b.textContent!.trim()).toBe('Insert');
  expect(b.hasAttribute('aria-pressed')).toBe(false);
});

test('a label in the bar stays on one line, and its hint is a tooltip', async () => {
  document.body.innerHTML = '<div style="width:120px"><to-bar></to-bar></div>';
  const bar = document.querySelector<HTMLElement>('to-bar')!;
  render(html`${btn({ label: 'Background', hint: 'Use as background', icon: UI.image })}${btn({ label: 'Two words' })}`, bar);
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button')];
  for (const b of buttons) {
    const span = b.querySelector('span')!;
    expect(getComputedStyle(span).whiteSpace).toBe('nowrap');
    // As tall as one line of its type.
    expect(span.getBoundingClientRect().height).toBeLessThan(parseFloat(getComputedStyle(span).fontSize) * 2);
  }
  expect(buttons[0].title).toBe('Use as background');
  expect(buttons[0].textContent!.trim()).toBe('Background');
  expect(buttons[1].hasAttribute('title')).toBe(false);
});

// Under a finger Undo and Redo (`pinned` in kit/core/keys.ts) stay at the bar's inline end while it scrolls, and on a
// bar under 360px only Undo does. Under a mouse they scroll with the rest.
test('under a finger Undo and Redo stay in view while the bar scrolls', async () => {
  const pinnedIn = async (width: number) => {
    document.body.innerHTML = `<div style="width:${width}px"><to-bar></to-bar></div>`;
    const bar = document.querySelector<HTMLElement>('to-bar')!;
    bar.style.margin = '0';
    const here = { editor: document.createElement('div') };
    render(html`${Array.from({ length: 14 }, (_, i) => tool({ label: `Tool ${i}`, icon: UI.bold }))}${cmdTool(UNDO, here)}${cmdTool(REDO, here)}`, bar);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const shown = (sel: string) => {
      const b = bar.getBoundingClientRect();
      const r = bar.querySelector(sel)!.getBoundingClientRect();
      return r.left >= b.left - 1 && r.right <= b.right + 1;
    };
    const out: Record<string, boolean>[] = [];
    for (const to of [0, 120, 100_000]) {
      bar.scrollLeft = to;
      await new Promise(requestAnimationFrame);
      out.push({ undo: shown('.cmd-kit-undo'), redo: shown('.cmd-kit-redo') });
    }
    return out;
  };
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    expect(matchMedia('(pointer: coarse)').matches).toBe(true);
    expect(await pinnedIn(390)).toEqual([
      { undo: true, redo: true },
      { undo: true, redo: true },
      { undo: true, redo: true },
    ]);
    // Under 360px only Undo is pinned. Redo scrolls with the rest and shows at the bar's end.
    expect(await pinnedIn(340)).toEqual([
      { undo: true, redo: false },
      { undo: true, redo: false },
      { undo: true, redo: true },
    ]);
  } finally {
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
  }
  expect(matchMedia('(pointer: coarse)').matches).toBe(false);
  expect(await pinnedIn(390)).toEqual([
    { undo: false, redo: false },
    { undo: false, redo: false },
    { undo: true, redo: true },
  ]);
  expect(getComputedStyle(document.querySelector('.cmd-kit-undo')!).position).toBe('static');
});

// A tooltip shows a command's keys only where there is a keyboard: under a mouse, or under a finger once a key has been
// pressed (chords in commands.ts). aria-keyshortcuts has the keys in both cases.
test('a tooltip shows keys only under a mouse or once a keyboard is used', async () => {
  const undo = () => {
    document.body.innerHTML = '<to-bar></to-bar>';
    render(html`${cmdTool(UNDO, { editor: document.createElement('div') })}`, document.querySelector('to-bar')!);
    return document.querySelector<HTMLButtonElement>('.cmd-kit-undo')!;
  };
  keyboard.seen = false;
  expect(undo().title).toMatch(/^Undo \((⌘|Ctrl\+)Z\)$/);
  expect(undo().getAttribute('aria-keyshortcuts')).toMatch(/^(Control|Meta)\+Z\b/);
  await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    const b = undo();
    expect(b.title).toBe('Undo');
    expect(b.title).not.toMatch(/Ctrl|⌘/);
    expect(b.getAttribute('aria-keyshortcuts')).toMatch(/^(Control|Meta)\+Z\b/);
    keyboard.seen = true;
    expect(undo().title).toMatch(/^Undo \((⌘|Ctrl\+)Z\)$/);
  } finally {
    keyboard.seen = false;
    await cdp().send('Emulation.setTouchEmulationEnabled', { enabled: false });
  }
});

test('tool() draws its icon at a given size, 20px by default', () => {
  document.body.innerHTML = '<to-bar></to-bar>';
  render(html`${tool({ label: 'New', icon: UI.plus, size: 24 })}${tool({ label: 'Bold', icon: UI.bold })}${btn({ label: 'Menu', icon: UI.menu, size: 24 })}`, document.querySelector('to-bar')!);
  expect([...document.querySelectorAll('button svg')].map((s) => s.getAttribute('width'))).toStrictEqual(['24', '20', '24']);
});

test('cmdMenu draws nothing for a command whose `when` is false', async () => {
  const sharing = { shared: false };
  const share = command<typeof sharing>({ id: 'host.sharemenu', scope: 'host', label: () => 'Share', icon: UI.share, menu: 'sharing', where: ['bar'], when: (p) => p.shared, does: () => undefined });
  const copy = command<typeof sharing>({ id: 'host.sharemenu.copy', scope: 'host', label: () => 'Copy link', where: ['menu:sharing'], does: () => undefined });
  const draw = () => {
    document.body.innerHTML = '<to-bar></to-bar>';
    render(html`${cmdMenu(share, sharing, [share, copy])}${cmdTool(share, sharing)}`, document.querySelector('to-bar')!);
    return document.querySelector<HTMLElement & { items: { label: string }[] }>('to-menu');
  };
  expect(draw()).toBeNull();
  expect(document.querySelector('button')).toBeNull();
  sharing.shared = true;
  const menu = draw()!;
  expect(menu.items.map((i) => i.label)).toStrictEqual(['Copy link']);
});

test('on a phone-sized page (.to-page.foot) Undo and Redo are pinned under a mouse too', async () => {
  const pinned = async (cls: string) => {
    document.body.innerHTML = `<div class="${cls}" style="width:390px"><to-bar style="margin:0"></to-bar></div>`;
    const here = { editor: document.createElement('div') };
    render(html`${Array.from({ length: 14 }, (_, i) => tool({ label: `Tool ${i}`, icon: UI.bold }))}${cmdTool(UNDO, here)}${cmdTool(REDO, here)}`, document.querySelector('to-bar')!);
    await new Promise(requestAnimationFrame);
    return getComputedStyle(document.querySelector('.cmd-kit-undo')!).position;
  };
  await page.viewport(700, 800);
  try {
    expect(matchMedia('(pointer: coarse)').matches).toBe(false);
    expect(await pinned('to-page foot')).toBe('sticky');
    expect(await pinned('to-page')).toBe('static');
    await page.viewport(900, 800);
    expect(await pinned('to-page foot')).toBe('static');
  } finally {
    await page.viewport(414, 896);
  }
});
