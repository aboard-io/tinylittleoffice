// The home page: the footer and its links, the templates dialog, the layout of apps, kept documents and the wordmark,
// the search, and presses that open the templates list.
import { afterEach, expect, test, vi } from 'vitest';
import { cdp, page } from 'vitest/browser';
import { setLanguage } from '../../src/kit/core/i18n.ts';
import { keepSize, SIZE_MAX } from '../../src/kit/ui/zoom.ts';
import { preloadTemplates, type ToTemplates } from '../../src/kit/ui/home.ts';
import { firstLines } from './firstline.ts';
import { mount, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';

afterEach(async () => {
  keepSize(1);
  await setLanguage(null);
  await page.viewport(1100, 800);
});

/** The footer's text and links. */
const foot = (shell: HTMLElement) => {
  const f = shell.querySelector<HTMLElement>('to-home footer.to-home-foot')!;
  return { f, lines: [...f.querySelectorAll('p')].map((p) => p.textContent!.trim()), links: [...f.querySelectorAll('a')] };
};

test('the footer has the project, the version, the source and an email link', async () => {
  const shell = await mount('');
  await until(() => !!shell.querySelector('to-home footer.to-home-foot'));
  const { f, lines, links } = foot(shell);
  // It is below the apps, last on the page.
  expect(f.previousElementSibling!.classList.contains('to-apps')).toBe(true);
  expect(f.nextElementSibling).toBeNull();
  expect(lines).toEqual(['An Aboard Foundry project. Made with respect in New York City. · Beta version · GitHub · Email']);
  expect(links.map((a) => [a.textContent, a.href, a.target, a.rel])).toEqual([
    ['Aboard Foundry', 'https://aboard.com/?utm_source=tlo', '_blank', 'noopener'],
    ['GitHub', 'https://github.com/aboard-io/tinylittleoffice', '_blank', 'noopener'],
    ['Email', 'mailto:hello+tlo@aboard.com', '', ''],
  ]);
  // It is in the muted color, smaller than an app's name, and starts at the same edge as the names.
  const style = getComputedStyle(f);
  const name = shell.querySelector<HTMLElement>('.to-app-name')!;
  expect(parseFloat(getComputedStyle(f.querySelector('p')!).fontSize)).toBeLessThan(parseFloat(getComputedStyle(name).fontSize));
  const probe = document.createElement('i');
  probe.style.color = 'var(--to-ink-3)';
  f.append(probe);
  expect(style.color).toBe(getComputedStyle(probe).color);
  probe.remove();
  const open = shell.querySelector<HTMLElement>('.to-app-open')!;
  expect(Math.abs(f.querySelector('p')!.getBoundingClientRect().left - (open.getBoundingClientRect().left + parseFloat(getComputedStyle(open).paddingLeft)))).toBeLessThan(1);
});

test('the footer is translated, except the names Aboard and GitHub', async () => {
  const shell = await mount('');
  await setLanguage('fr');
  await until(() => document.documentElement.lang === 'fr');
  await until(() => !foot(shell).lines[0].startsWith('An Aboard Foundry project.'));
  const { lines, links } = foot(shell);
  expect(lines).toEqual(['Un projet Aboard Foundry. Fait avec respect à New York. · Version bêta · GitHub · E-mail']);
  expect(links.map((a) => [a.textContent, a.href])).toEqual([
    ['Aboard Foundry', 'https://aboard.com/?utm_source=tlo'],
    ['GitHub', 'https://github.com/aboard-io/tinylittleoffice'],
    ['E-mail', 'mailto:hello+tlo@aboard.com'],
  ]);
});

test("the footer's own links skip the guard, and other links do not", async () => {
  const shell = await mount('');
  await until(() => !!shell.querySelector('to-home footer.to-home-foot'));
  const followed: boolean[] = [];
  // This listener runs after the guard's (on the document, in the capture phase). It records whether the browser would
  // follow the link, and then prevents it.
  const see = (e: Event) => (followed.push(!e.defaultPrevented), e.preventDefault());
  document.addEventListener('click', see);
  try {
    for (const a of foot(shell).links) a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(followed).toEqual([true, true]);
    expect(document.querySelector('to-dialog.to-link-guard dialog[open]')).toBeNull();
    // The same attribute on another link does not skip the guard.
    const forged = Object.assign(document.createElement('a'), { href: 'https://elsewhere.example/', target: '_blank' });
    forged.setAttribute('data-to-chrome', '');
    foot(shell).f.append(forged);
    forged.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    // The guard stops the click, so later listeners do not see it.
    expect(followed).toEqual([true, true]);
    await until(() => !!document.querySelector('to-dialog.to-link-guard dialog[open]'));
  } finally {
    document.removeEventListener('click', see);
    document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
  }
});

// In the templates dialog each preview is in the first column of its row, at the edge of the dialog's content and at
// the top beside the template's name. The Blank row has the same layout.
async function openTemplates(shell: HTMLElement, app: string) {
  await until(() => !!shell.querySelector('.to-app'));
  const tpl = shell.querySelector<HTMLElement>(`.to-app[aria-label="${app}"] to-templates`) as ToTemplates;
  tpl.show();
  // Blank is drawn at once, and the templates come with their file. Wait for all templates and their previews, or only
  // Blank may be measured.
  await until(() => {
    const options = tpl.querySelectorAll('dialog[open] [role=option]');
    return options.length > 1 && [...options].every((o) => !!o.querySelector('svg'));
  });
  // Load the site's fonts before measuring heights.
  await document.fonts.ready;
  return tpl;
}
/**
 * The distance of each preview from the heading's edge (left, or right in a right-to-left language) and from the top of
 * its name.
 */
function previews(tpl: ToTemplates) {
  const rtl = getComputedStyle(tpl.dialog).direction === 'rtl';
  const h = tpl.dialog.querySelector('h2')!.getBoundingClientRect();
  return [...tpl.dialog.querySelectorAll<HTMLElement>('[role=option]')].map((o) => {
    const thumb = o.querySelector('.to-thumb')!.getBoundingClientRect();
    const name = o.querySelector('.to-option-words > span')!.getBoundingClientRect();
    const blurb = o.querySelector('small')?.getBoundingClientRect().height ?? 0;
    return { edge: rtl ? h.right - thumb.right : thumb.left - h.left, top: thumb.top - name.top, long: blurb > thumb.height, blurb, thumb: thumb.height };
  });
}

for (const [w, h] of [
  [390, 844],
  [1100, 800],
] as const)
  test(`at ${w}px template previews line up at the left, beside the name`, async () => {
    await page.viewport(w, h);
    const tpl = await openTemplates(await mount(''), 'Word Processor');
    try {
      const rows = previews(tpl);
      // At least one blurb is taller than its preview, such as Cover letter's five lines on a phone.
      if (w === 390)
        expect(
          rows.some((r) => r.long),
          `no blurb taller than its preview: ${rows.map((r) => `${Math.round(r.blurb)}/${Math.round(r.thumb)}`).join(' ')}`,
        ).toBe(true);
      // On a phone there is one column, with all previews at the edge. On a wide screen there are two, and the first
      // column's are.
      const edges = rows.map((r) => Math.round(r.edge));
      if (w === 390) expect(edges.every((e) => Math.abs(e) < 1)).toBe(true);
      else expect(Math.abs(Math.min(...edges))).toBeLessThan(1);
      for (const r of rows) expect(Math.abs(r.top)).toBeLessThan(2);
    } finally {
      tpl.hide();
    }
  });

test('right to left, the previews are at the right, at the top of their rows', async () => {
  await page.viewport(390, 844);
  const shell = await mount('');
  await setLanguage('ar');
  await until(() => document.documentElement.dir === 'rtl');
  const name = (await import('../../src/kit/core/apps.ts')).apps().find((a) => a.id === 'write')!.name;
  const tpl = await openTemplates(shell, name);
  try {
    for (const r of previews(tpl)) {
      expect(Math.abs(r.edge)).toBeLessThan(1);
      expect(Math.abs(r.top)).toBeLessThan(2);
    }
  } finally {
    tpl.hide();
  }
});

// At 200% an app's name wraps, and its icon stays beside the first line.
test('at the largest size on a phone, a wrapped app name keeps its icon at the first line', async () => {
  await page.viewport(390, 844);
  keepSize(SIZE_MAX);
  const shell = await mount('');
  await until(() => !!shell.querySelector('.to-app-open'));
  const rows = firstLines(shell.querySelector('.to-apps')!);
  expect(rows.filter((r) => r.wraps && r.beside).length).toBeGreaterThan(0);
  expect(rows.filter((r) => !r.beside && !r.under)).toEqual([]);
});

// The home page has a search box only when Save in browser is on and a document is kept.
test('the search box shows only when documents are kept', async () => {
  const { keep, forgetAll } = await import('../../src/kit/share/library.ts');
  const { setKeeping, store } = await import('../../src/kit/core/store.ts');
  const doc = { id: 'a', app: 'write', title: 'Plans', hash: `#/b2/write/${encodeDoc('---\ntitle: Plans\n---\nGo.\n')}`, at: Date.now() };
  try {
    // Save in browser is off, but the list of documents is in the visit's memory, as an old version wrote it.
    setKeeping(false);
    store.set('tinyoffice.library', JSON.stringify([doc]));
    let shell = await mount('');
    await until(() => !!shell.querySelector('.to-app'));
    expect(shell.querySelector('.to-search')).toBeNull();
    expect(shell.querySelector('.to-drive')).toBeNull();
    // On, with nothing kept.
    setKeeping(true);
    forgetAll();
    shell = await mount('');
    await until(() => !!shell.querySelector('.to-app'));
    expect(shell.querySelector('.to-search')).toBeNull();
    // On, with one document.
    keep(doc);
    shell = await mount('');
    await until(() => !!shell.querySelector('.to-search'));
    expect(shell.querySelector<HTMLInputElement>('.to-search')!.placeholder).toBe('Search your documents');
  } finally {
    forgetAll();
    setKeeping(false);
  }
});

// Kept documents under an app line up with it: the preview with the app's icon, and the title with the app's name. "n
// more" lines up too.
async function drive(lang: string | null) {
  const { keep, forgetAll } = await import('../../src/kit/share/library.ts');
  const { setKeeping } = await import('../../src/kit/core/store.ts');
  setKeeping(true);
  forgetAll();
  for (let i = 0; i < 7; i++) keep({ id: `d${i}`, app: 'write', title: `Plan ${i}`, hash: `#/b2/write/${encodeDoc(`---\ntitle: Plan ${i}\n---\nGo.\n`)}`, at: Date.now() - i });
  const shell = await mount('');
  if (lang) {
    await setLanguage(lang);
    await until(() => document.documentElement.lang === lang);
  }
  await until(() => !!shell.querySelector('.to-drive-open to-preview'));
  await document.fonts.ready;
  const app = shell.querySelector<HTMLElement>('.to-app:has(.to-drive)')!;
  const rtl = getComputedStyle(app).direction === 'rtl';
  const box = (sel: string) => app.querySelector(sel)!.getBoundingClientRect();
  // The start edge (left, or right in a right-to-left language), and the gap between the end of `from` and the start of
  // `to`.
  const start = (r: DOMRect) => (rtl ? -r.right : r.left);
  const after = (from: DOMRect, to: DOMRect) => (rtl ? from.left - to.right : to.left - from.right);
  const ico = box('.to-app-open > .to-icon');
  const name = box('.to-app-name');
  const more = app.querySelector<HTMLElement>('.to-drive-more')!;
  const ms = getComputedStyle(more);
  const moreWords = start(more.getBoundingClientRect()) + parseFloat(rtl ? ms.paddingRight : ms.paddingLeft);
  const rows = [...app.querySelectorAll('.to-drive-open')].map((a) => ({
    preview: a.querySelector('to-preview')!.getBoundingClientRect(),
    words: a.querySelector('.to-drive-words')!.getBoundingClientRect(),
  }));
  return {
    shell,
    forget: () => (forgetAll(), setKeeping(false)),
    rows: rows.map((r) => ({ edge: start(r.preview) - start(ico), gap: after(r.preview, r.words) - after(ico, name) })),
    more: moreWords - start(ico),
  };
}

for (const [w, h, lang] of [
  [390, 844, null],
  [1100, 800, null],
  [390, 844, 'ar'],
] as const)
  test(`at ${w}px${lang ? `, in ${lang}` : ''}, a kept document's preview sits on its app's icon's edge, its words as far from it as the name from the icon, "n more" with them`, async () => {
    await page.viewport(w, h);
    const d = await drive(lang);
    try {
      expect(d.rows.length).toBe(5);
      for (const r of d.rows) {
        expect(Math.abs(r.edge), `preview ${r.edge}px off the icon`).toBeLessThan(1);
        expect(Math.abs(r.gap), `words ${r.gap}px off`).toBeLessThan(1);
      }
      expect(Math.abs(d.more), `"n more" ${d.more}px off`).toBeLessThan(1);
    } finally {
      d.forget();
    }
  });

// The wordmark's first letter lines up with the first app's icon at all widths. At 390 the header is still one row,
// with the wordmark beside the menu button.
for (const [w, h, lang] of [
  [1440, 900, null],
  [1100, 800, null],
  [900, 800, null],
  [390, 844, null],
  [1440, 900, 'ar'],
] as const)
  test(`at ${w}px${lang ? `, in ${lang}` : ''}, the wordmark's first letter stands on the first app's icon's edge, the header one row`, async () => {
    await page.viewport(w, h);
    const shell = await mount('');
    if (lang) {
      await setLanguage(lang);
      await until(() => document.documentElement.lang === lang);
    }
    await until(() => !!shell.querySelector('.to-app-open > .to-icon') && !!shell.querySelector('.to-header > .to-brand'));
    await document.fonts.ready;
    const brand = shell.querySelector<HTMLElement>('.to-header > .to-brand')!;
    const rtl = getComputedStyle(brand).direction === 'rtl';
    const text = document.createTreeWalker(brand, NodeFilter.SHOW_TEXT, (n) => (n.textContent!.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)).nextNode()!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const words = range.getBoundingClientRect();
    const ico = shell.querySelector('.to-app-open > .to-icon')!.getBoundingClientRect();
    const off = rtl ? ico.right - words.right : words.left - ico.left;
    expect(Math.abs(off), `the wordmark ${off}px off the icon's edge`).toBeLessThan(1);
    // The header is one row: as tall as its token says, with the text inside it and clear of the menu button.
    const header = shell.querySelector<HTMLElement>('.to-header')!;
    const probe = document.createElement('i');
    probe.style.cssText = 'position:absolute;display:block;height:var(--to-header-h)';
    header.append(probe);
    const rowH = probe.getBoundingClientRect().height;
    probe.remove();
    const hr = header.getBoundingClientRect();
    const burger = shell.querySelector('.to-burger')!.getBoundingClientRect();
    expect(Math.abs(hr.height - rowH), `header ${hr.height}px, a row ${rowH}px`).toBeLessThan(1);
    expect(words.top).toBeGreaterThanOrEqual(hr.top);
    expect(words.bottom).toBeLessThanOrEqual(hr.bottom);
    expect(rtl ? burger.right - words.left : words.right - burger.left, 'the wordmark runs under the menu button').toBeLessThanOrEqual(0);
  });

// When the templates list opens, its first rows are where the button was. For a moment, presses at that spot are
// ignored, so that a double or slow tap does not choose a template. The tests use real input events from the browser,
// with touch emulated, at points in this frame converted to the page's.
function onPage(x: number, y: number): { x: number; y: number } {
  const f = window.frameElement?.getBoundingClientRect();
  const s = f ? f.width / innerWidth : 1;
  return { x: (f?.left ?? 0) + x * s, y: (f?.top ?? 0) + y * s };
}
async function tap(x: number, y: number) {
  const p = onPage(x, y);
  await cdp().send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await cdp().send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function click(x: number, y: number, clickCount = 1) {
  const p = onPage(x, y);
  await cdp().send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount });
  await cdp().send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount });
}
/** The middle of an element, in this frame. */
const middle = (el: Element): [number, number] => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};
/**
 * A home page with the Outliner's templates ready to open by a finger or a mouse, and functions that read the result of
 * a press.
 */
async function underPress(w: number, h: number) {
  await page.viewport(w, h);
  const shell = await mount('');
  await until(() => !!shell.querySelector('.to-app'));
  const tpl = shell.querySelector<HTMLElement>('.to-app[aria-label="Outliner"] to-templates') as ToTemplates;
  // The templates are loaded before the press, so that the list does not grow while the test reads it.
  await preloadTemplates(tpl.app);
  return { tpl, open: () => tpl.dialog.open, hash: () => location.hash };
}
const touch = (on: boolean) => cdp().send('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });

test('390×844, touch: repeated taps on the templates button choose nothing', async () => {
  await touch(true);
  try {
    const { tpl, open, hash } = await underPress(390, 844);
    const [x, y] = middle(tpl.button);
    await tap(x, y);
    await until(open, 'the list never opened');
    const at = performance.now();
    // The option now at that spot (Blank, on a phone), which a second tap would choose.
    expect(document.elementFromPoint(x, y)?.closest('[role=option]'), 'no option under the button').toBeTruthy();
    for (const gap of [120, 300, 700]) {
      await until(() => performance.now() - at >= gap, 2000);
      await tap(x, y);
      await tick(40);
      expect(open(), `a tap ${gap} ms on closed the list`).toBe(true);
      expect(hash(), `a tap ${gap} ms on opened an app`).toBe('');
    }
    // After half a second the spot works again and a press chooses the option.
    await tick(600);
    await tap(x, y);
    await until(() => !open(), 'a tap 600 ms after the last chose nothing');
    expect(hash()).toMatch(/^#\/b2\/outline/);
  } finally {
    await touch(false);
    document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
  }
});

test('390×844, touch: a quick tap at least 40px away does choose an option', async () => {
  await touch(true);
  try {
    const { tpl, open, hash } = await underPress(390, 844);
    const [x, y] = middle(tpl.button);
    await tap(x, y);
    await until(open, 'the list never opened');
    const at = performance.now();
    // Use a template's row, not the one at the spot (Blank is wide enough for its middle to be that far away).
    const under = document.elementFromPoint(x, y)?.closest('[role=option]');
    const away = [...tpl.dialog.querySelectorAll('[role=option]')]
      .filter((o) => o !== under)
      .map(middle)
      .find(([ox, oy]) => Math.hypot(ox - x, oy - y) >= 40)!;
    await until(() => performance.now() - at >= 120, 2000);
    await tap(...away);
    await until(() => !open(), 'a tap away from the spot chose nothing');
    expect(hash()).toMatch(/^#\/b2\/outline\//);
  } finally {
    await touch(false);
  }
});

test('1100 wide, mouse: a double click on the templates button chooses nothing', async () => {
  const { tpl, open, hash } = await underPress(1100, 800);
  try {
    const [x, y] = middle(tpl.button);
    await click(x, y, 1);
    await click(x, y, 2);
    await tick(40);
    expect(open()).toBe(true);
    expect(hash()).toBe('');
    // A key is not ignored: Enter chooses the focused option at once.
    tpl.listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    tpl.listbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await until(() => !open(), 'Enter chose nothing');
    expect(hash()).toMatch(/^#\/b2\/outline/);
  } finally {
    document.querySelectorAll('dialog[open]').forEach((d) => (d as HTMLDialogElement).close());
  }
});

// This test is last, because the version is cached once read (kit/core/version.ts) and would then show in the footer in
// later tests.
test('the footer shows the version from /version.json, as a tag or a short commit', async () => {
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.endsWith('/version.json'))
      return new Response(JSON.stringify({ commit: 'abcdef0123456789abcdef0123456789abcdef01', tag: 'v9.9.9', built: '2026-10-12T00:00:00Z', csp: { scripts: [] } }), {
        headers: { 'content-type': 'application/json' },
      });
    return real(input, init);
  });
  try {
    const shell = await mount('');
    await until(() => foot(shell).lines[0].endsWith(' · v9.9.9'), 'the version never reached the foot');
    expect(foot(shell).lines[0]).toBe('An Aboard Foundry project. Made with respect in New York City. · Beta version · GitHub · Email · v9.9.9');
    expect(foot(shell).links.map((a) => a.textContent)).toEqual(['Aboard Foundry', 'GitHub', 'Email']);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('with documents of two apps, the newest five are listed above the apps', async () => {
  const { keep, forgetAll } = await import('../../src/kit/share/library.ts');
  const { setKeeping } = await import('../../src/kit/core/store.ts');
  const put = (id: string, app: string, ago: number) => keep({ id, app, title: id, hash: `#/v2/${app}/${encodeDoc(`---\ntitle: ${id}\n---\nGo.\n`)}`, at: Date.now() - ago });
  const titles = (shell: HTMLElement) => [...shell.querySelectorAll('.to-recent li')].map((x) => x.querySelector('.to-drive-words span')!.textContent);
  setKeeping(true);
  forgetAll();
  try {
    put('Letter', 'write', 5000);
    put('Essay', 'write', 9000);
    let shell = await mount('');
    await until(() => !!shell.querySelector('.to-drive'));
    expect(shell.querySelector('.to-recent')).toBeNull();
    put('Pitch', 'deck', 1000);
    for (let i = 0; i < 4; i++) put(`List ${i}`, 'outline', 6000 + i * 500);
    shell = await mount('');
    await until(() => !!shell.querySelector('.to-recent'));
    expect(shell.querySelector('.to-recent h2')!.textContent).toBe('Recent documents');
    expect(titles(shell)).toEqual(['Pitch', 'Letter', 'List 0', 'List 1', 'List 2']);
    expect(shell.querySelector('.to-recent small')!.textContent).toMatch(/^Slide Deck · |^Presentation Builder · /);
    // A document that is forgotten there is gone from all lists. A search hides the list.
    shell.querySelector<HTMLButtonElement>('.to-recent li button')!.click();
    await until(() => titles(shell)[0] === 'Letter');
    expect(shell.textContent).not.toContain('Pitch');
    const box = shell.querySelector<HTMLInputElement>('.to-search')!;
    box.value = 'essay';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => !!shell.querySelector('.to-found-docs'));
    expect(shell.querySelector('.to-recent')).toBeNull();
  } finally {
    forgetAll();
    setKeeping(false);
  }
});
