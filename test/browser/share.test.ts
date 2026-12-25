// The Share dialog, section by section, the preview card posted with a link to a network, and the banner shown to a
// visitor who arrives by a short link.
import { test, expect, afterEach, onTestFinished, vi } from 'vitest';
import { page } from 'vitest/browser';
import { mount, tick, until, openShare, said } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { SHORT_LINK_MAX } from '../../src/kit/share/short.ts';
import { CHROME_URL_MAX, FIREFOX_URL_MAX } from '../../src/kit/share/limits.ts';
import { URL_LIMIT } from '../../src/kit/core/codec.ts';
import { QR_MAX_BYTES } from '../../src/kit/draw/qr.ts';
import { decodeDoc } from '../../src/kit/core/codec.ts';
import { keepLink, keptLinks, dropKept } from '../../src/kit/share/kept-links.ts';
import { lockWith } from '../../src/kit/share/privacy.ts';
import { pack } from '../../src/kit/share/crypt.ts';
import { setKeeping, store } from '../../src/kit/core/store.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToShare } from '../../src/kit/ui/share-dialog.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';

const DAY = 86_400_000;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setKeeping(false);
  store.remove('tinyoffice.shortTtl');
  store.remove('tinyoffice.links');
  store.remove('tinyoffice.preview');
  history.replaceState(null, '', location.pathname);
});

const dialogOf = (shell: HTMLElement) => shell.querySelector<ToDialog>('to-dialog.to-share-dialog')!;
async function open(shell: ToShell) {
  await openShare(shell);
  await until(() => dialogOf(shell).dialog.open && !!dialogOf(shell).querySelector('.to-share-links'));
  return dialogOf(shell);
}
async function written(shell: ToShell, doc = 'Hello\n') {
  const s = await mount(`#/b2/write/${encodeDoc(doc)}`);
  await until(() => !!s.querySelector('to-write-editor'));
  return s ?? shell;
}
/** Runs `body` and returns what copyText wrote to the clipboard. */
async function clipboard(body: (copied: () => string) => Promise<void>) {
  let copied = '';
  const clip = navigator.clipboard.writeText;
  navigator.clipboard.writeText = async (s: string) => void (copied = s);
  try {
    await body(() => copied);
  } finally {
    navigator.clipboard.writeText = clip;
  }
}

test('the head has the title, and says in one line where the link fits', async () => {
  const shell = await written(null!, '---\ntitle: Notes\n---\nFirst words.\n');
  const d = await open(shell);
  expect(d.querySelector('.to-dialog-head h2')!.textContent).toBe('Notes');
  expect(d.querySelector('.to-share-fit .to-fit-words')!.textContent!.trim()).toMatch(/^This link: [\d,]+ characters, (fits in a text message|too long for .+)$/);
  // The table of sizes is in a dialog of its own, Max Link Sizes, and not in Share.
  expect(d.querySelectorAll('table, dl').length).toBe(0);
  // The meter in the header opens Max Link Sizes without Share.
  d.close();
  await until(() => !shell.querySelector<ToShare>('to-share')!.sharing);
  const sizes = shell.querySelector<ToDialog>('to-dialog.to-rooms-dialog')!;
  shell.querySelector<HTMLButtonElement>('.to-meter')!.click();
  await until(() => sizes.dialog.open);
  expect(d.dialog.open).toBe(false);
  expect(sizes.querySelector('.to-dialog-head h2')!.textContent).toBe('Max Link Sizes');
  expect(sizes.querySelectorAll('.to-rooms tbody tr').length).toBe(15);
  // Opening Share closes Max Link Sizes.
  await shell.openShare();
  await until(() => d.dialog.open);
  expect(sizes.dialog.open).toBe(false);
  d.close();
});

test('Max Link Sizes lists each limit and whether this link fits', async () => {
  const shell = await written(null!, '---\ntitle: Notes\n---\nFirst words.\n');
  const d = await open(shell);
  const fmt = (x: number) => x.toLocaleString('en');
  const link = shell.link;
  // The table is drawn when the dialog opens.
  const sizes = shell.querySelector<ToDialog>('to-dialog.to-rooms-dialog')!;
  await shell.querySelector<ToShare>('to-share')!.showRooms();
  await until(() => !!shell.querySelector('.to-rooms table'));
  const table = shell.querySelector('.to-rooms table')!;
  expect(table.querySelector('caption')!.textContent).toBe(`This link: ${fmt(link.length)} characters, ${fmt(new TextEncoder().encode(link).length)} bytes`);
  expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Where', 'Limit', 'Fits?']);
  const rows = Object.fromEntries([...table.querySelectorAll('tbody tr')].map((tr) => [tr.getAttribute('data-target'), [...tr.children].map((c) => c.textContent)]));
  const left = (max: number) => `Yes, ${fmt(max - link.length)} left`;
  expect(rows.chrome).toEqual(['Chrome and Edge', `${fmt(CHROME_URL_MAX)} characters`, left(CHROME_URL_MAX)]);
  expect(rows.firefox).toEqual(['Firefox', `${fmt(FIREFOX_URL_MAX)} characters`, left(FIREFOX_URL_MAX)]);
  expect(rows.safari).toEqual(['Safari', 'None published', 'Yes']);
  expect(rows.short).toEqual(['a short link', `${fmt(SHORT_LINK_MAX)} bytes`, left(SHORT_LINK_MAX)]);
  expect(rows.qr).toEqual(['a QR code', `${fmt(QR_MAX_BYTES)} bytes`, left(QR_MAX_BYTES)]);
  expect(rows.link).toEqual(['older browsers', `${fmt(URL_LIMIT)} characters`, left(URL_LIMIT)]);
  expect(rows.mastodon).toEqual(['Mastodon', 'None published', 'Yes, counts as 23 of 500']);
  // The smallest limit is first, sites with no published limit come later, and browsers are last.
  const order = [...table.querySelectorAll('tbody tr')].map((tr) => tr.getAttribute('data-target'));
  expect(order.slice(0, 3)).toEqual(['sms', 'ntag215', 'ntag216']);
  expect(order.slice(-3)).toEqual(['firefox', 'chrome', 'safari']);
  expect(rows.sms).toEqual(['a text message', '160 characters', left(160)]);
  expect(table.querySelector('tr.over')).toBeNull();
  // On a phone each place is a line with its limit and the answer below it, and nothing scrolls sideways.
  const pop = shell.querySelector<HTMLElement>('.to-rooms')!;
  expect(pop.scrollWidth).toBeLessThanOrEqual(pop.clientWidth);
  sizes.close();
  // Random words do not compress, so this passes the 2,048 that the header's meter counts to. That row gives the excess
  // in red, and the browsers' limits still fit.
  d.close();
  // The wait is longer than usual, because opening a document of this size is slow on a loaded machine.
  const long = await mount(`#/b2/write/${encodeDoc(`${Array.from({ length: 900 }, () => Math.random().toString(36).slice(2, 8)).join(' ')}\n`)}`);
  await until(() => !!long.querySelector('to-write-editor'), 10_000);
  await long.querySelector<ToShare>('to-share')!.showRooms();
  await until(() => !!long.querySelector('.to-rooms tr[data-target="link"]'), 10_000);
  const big = long.link.length;
  expect(big).toBeGreaterThan(URL_LIMIT);
  const row = (id: string) => long.querySelector(`.to-rooms tr[data-target="${id}"]`)!;
  expect(row('link').classList.contains('over')).toBe(true);
  expect(row('link').querySelector('td:last-child')!.textContent).toBe(`No, ${fmt(big - URL_LIMIT)} over`);
  expect(row('chrome').classList.contains('over')).toBe(false);
  expect(row('chrome').querySelector('td:last-child')!.textContent).toBe(`Yes, ${fmt(CHROME_URL_MAX - big)} left`);
  expect(Object.keys(rows)).toHaveLength(15);
});

test('Edit link and Present link each copy their link and say where it opens', async () => {
  const shell = await written(null!);
  const d = await open(shell);
  const [link, display] = [d.querySelector<HTMLButtonElement>('.to-copy-link')!, d.querySelector<HTMLButtonElement>('.to-copy-display')!];
  expect(link.textContent).toContain('Edit link');
  expect(display.textContent).toContain('Present link');
  expect(link.querySelector('small')!.textContent).toBe('Opens in the editor');
  expect(display.querySelector('small')!.textContent).toBe('Opens as pages to read');
  // They are the same size. At 414 wide they are one under the other, so that no name wraps, and on a desktop side by
  // side.
  const [a, b] = [link.getBoundingClientRect(), display.getBoundingClientRect()];
  expect(Math.round(a.width)).toBe(Math.round(b.width));
  expect(a.bottom).toBeLessThanOrEqual(b.top);
  expect(Math.round(a.width)).toBe(Math.round(d.querySelector('.to-share-links')!.getBoundingClientRect().width));
  for (const btn of [link, display]) {
    const range = document.createRange();
    range.selectNodeContents(btn.querySelector('span')!.lastChild!);
    expect(range.getClientRects().length, btn.textContent!.trim()).toBe(1);
  }
  // The icon is beside the first line of a name that wraps.
  for (const b of [link, display]) {
    const words = b.querySelector('span')!.lastChild!;
    const range = document.createRange();
    range.selectNodeContents(words);
    const first = range.getClientRects()[0];
    const i = b.querySelector('svg')!.getBoundingClientRect();
    expect(Math.abs((i.top + i.bottom) / 2 - (first.top + first.bottom) / 2), b.textContent!.trim()).toBeLessThan(first.height / 4);
  }
  await clipboard(async (copied) => {
    display.click();
    await until(() => copied() === shell.displayLink);
    expect(copied().endsWith('?d')).toBe(true);
    link.click();
    await until(() => copied() === shell.link);
  });
  await until(() => said() === 'Link copied');
});

// A shared link is a copy and not a live document. Share says so in a sentence under the link.
test('Share says that a link is a copy, before the ways of sending it', async () => {
  const shell = await written(null!);
  const d = await open(shell);
  const line = d.querySelector<HTMLElement>('.to-share-copies')!;
  expect(line.textContent).toBe('Anyone who opens this link gets their own copy. Their changes won’t appear in yours. Ask them to send their link back.');
  expect(line.previousElementSibling!.matches('.to-share-fit')).toBe(true);
  expect(line.nextElementSibling!.matches('.to-share-links')).toBe(true);
});

test('the lifetimes are a row of choices, a week by default, and the choice is kept', async () => {
  let shell = await written(null!);
  let d = await open(shell);
  const radios = () => [...d.querySelectorAll<HTMLInputElement>('.to-share-short .to-ttl input[type=radio]')];
  expect(radios().map((r) => r.parentElement!.textContent)).toEqual(['An hour', 'A day', 'A week', 'A month']);
  expect(radios().find((r) => r.checked)!.value).toBe(String(7 * 86400));
  expect(shell.querySelector<ToShare>('to-share')!.shortTtl).toBe(7 * 86400);
  // One row.
  expect(new Set(radios().map((r) => Math.round(r.parentElement!.getBoundingClientRect().top))).size).toBe(1);
  radios()[3].click();
  await shell.updateComplete;
  expect(shell.querySelector<ToShare>('to-share')!.shortTtl).toBe(30 * 86400);
  expect(store.get('tinyoffice.shortTtl')).toBe(String(30 * 86400));
  // A new shell, for the next document, starts with that choice.
  shell = await written(null!);
  expect(shell.querySelector<ToShare>('to-share')!.shortTtl).toBe(30 * 86400);
  d = await open(shell);
  expect(radios().find((r) => r.checked)!.value).toBe(String(30 * 86400));
});

test('Make calls the short service and shows the link with Copy', async () => {
  const shell = await written(null!);
  const calls: { url: string; body: { ttl: number } }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ id: 'abcdefg', exp: Date.now() + 7 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } });
  });
  const d = await open(shell);
  // The section says that a short link cannot be changed or recalled, and how many can be made in a day.
  expect(d.querySelector('.to-share-short .to-short-fixed')!.textContent).toBe('A short link can’t be edited or deleted. It expires automatically.');
  expect(d.querySelector('.to-share-short .to-short-fixed + .to-hint')!.textContent).toBe(
    'Encrypted in your browser. Our server stores only the encrypted link and deletes it when it expires. Up to 100 short links a day per address.',
  );
  d.querySelector<HTMLButtonElement>('.to-make')!.click();
  await until(() => !!d.querySelector('.to-short-field'));
  expect(calls.length).toBe(1);
  expect(calls[0].url).toMatch(/\/api$/);
  expect(calls[0].body.ttl).toBe(7 * 86400);
  const field = d.querySelector<HTMLInputElement>('.to-short-field')!;
  expect(field.readOnly).toBe(true);
  const copy = field.parentElement!.querySelector<HTMLButtonElement>('button')!;
  expect(copy.textContent!.trim()).toBe('Copy');
  // Copy is at the right of the field, on the same line.
  expect(copy.getBoundingClientRect().left).toBeGreaterThanOrEqual(field.getBoundingClientRect().right);
  expect(d.querySelector('.to-short-expires')!.textContent).toMatch(/^Expires in 7 days \(/);
});

test("a document over the short link's limit disables Make and gives the numbers", async () => {
  // Under the limit Make is enabled and there is no hint.
  let shell = await written(null!);
  let d = await open(shell);
  expect(d.querySelector<HTMLButtonElement>('.to-make')!.disabled).toBe(false);
  expect(d.querySelector('.to-short-why')).toBeNull();
  expect(shell.querySelector('.to-meter')!.getAttribute('aria-label')).toMatch(/^[\d,]+ of [\d,]+ link characters left$/);
  // Too long for some browsers but not for a short link: the header gives the short link's limit.
  shell = await written(null!, `${Array.from({ length: 900 }, () => Math.random().toString(36).slice(2, 8)).join(' ')}\n`);
  expect(shell.querySelector('.to-meter')!.getAttribute('aria-label')).toMatch(/^[\d,]+ characters over the link limit; a short link holds 12,272$/);
  d = await open(shell);
  expect(d.querySelector<HTMLButtonElement>('.to-make')!.disabled).toBe(false);
  expect(d.querySelector('.to-short-why')).toBeNull();
  // Over the limit, with random words, which do not compress.
  const words = Array.from({ length: 4000 }, () => Math.random().toString(36).slice(2, 8)).join(' ');
  shell = await written(null!, `${words}\n`);
  d = await open(shell);
  const n = new TextEncoder().encode(shell.link).length;
  expect(n).toBeGreaterThan(SHORT_LINK_MAX);
  const fmt = (x: number) => x.toLocaleString('en');
  expect(d.querySelector<HTMLButtonElement>('.to-make')!.disabled).toBe(true);
  expect(d.querySelector('.to-short-why')!.textContent).toBe(
    `This document is ${fmt(n)} characters; a short link holds ${fmt(SHORT_LINK_MAX)}. Shorten it by ${fmt(n - SHORT_LINK_MAX)} and it will fit.`,
  );
  // Max Link Sizes, opened from the head line in place of Share, has the short link as too long.
  d.querySelector<HTMLButtonElement>('.to-fit-words')!.click();
  await until(() => !!shell.querySelector('.to-rooms tr'));
  const row = [...shell.querySelectorAll('.to-rooms tr')].find((r) => r.querySelector('th')?.textContent === 'a short link')!;
  expect(row.classList.contains('over')).toBe(true);
  expect(row.querySelector('td:last-child')!.textContent).toBe(`No, ${fmt(n - SHORT_LINK_MAX)} over`);
  // The header's meter names the short link, the roomiest place where the link does not fit.
  expect(shell.querySelector('.to-meter')!.getAttribute('aria-label')).toMatch(/^[\d,]+ characters over what a short link holds$/);
});

test('short links made here are listed, each with Remove', async () => {
  setKeeping(true);
  keepLink({ link: `https://tinier.tinylittleoffice.com/zzzzzzz#${'K'.repeat(43)}`, title: 'Old notes', made: Date.now() - DAY, expires: Date.now() + 3 * DAY });
  const shell = await written(null!, '---\ntitle: New notes\n---\nWords.\n');
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ id: 'abcdefg', exp: Date.now() + 7 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } }));
  const d = await open(shell);
  let kept = d.querySelector<HTMLDetailsElement>('.to-kept-list')!;
  expect(kept.querySelector('summary')!.textContent).toBe('1 short link saved here');
  expect(kept.open).toBe(false);
  kept.querySelector('summary')!.click();
  await until(() => kept.open);
  expect(kept.querySelector('li a')!.textContent).toBe('Old notes');
  expect(kept.querySelector('li small')!.textContent).toMatch(/^Expires in 3 days/);

  d.querySelector<HTMLButtonElement>('.to-make')!.click();
  await until(() => d.querySelector('.to-kept-list summary')?.textContent === '2 short links saved here');
  const made = keptLinks().find((l) => l.link.includes('/abcdefg#'))!;
  expect(made).toMatchObject({ title: 'New notes', link: d.querySelector<HTMLInputElement>('.to-short-field')!.value });
  // There is nothing about ownership, only the link.
  expect(d.querySelector('.to-owner, .to-keep, .to-update, .to-forget, .to-extend')).toBeNull();
  expect(Object.keys(made).sort()).toEqual(['expires', 'link', 'made', 'title']);
  // Remove one.
  kept = d.querySelector<HTMLDetailsElement>('.to-kept-list')!;
  kept.open = true;
  await tick();
  [...kept.querySelectorAll<HTMLButtonElement>('li button')].at(-1)!.click();
  await until(() => d.querySelector('.to-kept-list summary')?.textContent === '1 short link saved here');
  dropKept(made.link);
});

test('the QR code is drawn with PNG and SVG, or a sentence says why there is none', async () => {
  let shell = await written(null!);
  let d = await open(shell);
  const qr = () => d.querySelector('.to-share-qr')!;
  expect(qr().querySelector('.to-qr-code svg')).not.toBeNull();
  expect([...qr().querySelectorAll('button')].map((b) => b.textContent!.trim())).toContain('PNG');
  expect([...qr().querySelectorAll('button')].map((b) => b.textContent!.trim())).toContain('SVG');
  // Random words do not compress, so this is too much for any code.
  const words = Array.from({ length: 900 }, () => Math.random().toString(36).slice(2, 8)).join(' ');
  shell = await written(null!, `${words}\n`);
  expect(decodeDoc(location.hash.split('/').pop()!)).toContain(words.slice(0, 20));
  d = await open(shell);
  expect(qr().querySelector('.to-qr-code')).toBeNull();
  expect(qr().querySelector('.to-qr-why')!.textContent).toMatch(/^This document is [\d,]+ bytes; the largest QR code holds/);
});

/* ---------- the preview card for a link sent to a network ---------- */

/** Stubs the site's /card: records what is posted and answers with an id or a failure. */
function cards(answer: 'ok' | 'offline' | 429 = 'ok') {
  const posted: { url: string; body: { png: string; title: string; text: string; app: string } }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/card')) throw new Error(`unexpected fetch ${url}`);
    posted.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    if (answer === 429) return new Response(JSON.stringify({ error: 'A hundred previews a day from one address; try tomorrow.' }), { status: 429 });
    return new Response(JSON.stringify({ id: 'k8hwicw', exp: Date.now() + 30 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } });
  });
  return posted;
}
/** Presses a network's button, chooses Go in the link guard, and returns the address that opens. */
async function press(d: ToDialog, service: string, opened: { mock: { calls: unknown[][] } }) {
  const before = opened.mock.calls.length;
  d.querySelector<HTMLButtonElement>(`.to-post-${service}`)!.click();
  // The card is drawn and posted first, which takes seconds on GitHub's runner.
  await until(() => !!document.querySelector('to-dialog.to-link-guard dialog[open] .lg-go'), 20_000, 'the link guard never asked: the card is drawn and posted first');
  document.querySelector<HTMLButtonElement>('to-dialog.to-link-guard .lg-go')!.click();
  await until(() => opened.mock.calls.length > before);
  await until(() => !document.querySelector('to-dialog.to-link-guard dialog[open]'));
  return String(opened.mock.calls.at(-1)![0]);
}
/** The link in the address of a network's form. */
const linkIn = (compose: string) => /https?:\/\/\S+/.exec(new URL(compose).searchParams.get('text') ?? new URL(compose).searchParams.get('url') ?? '')![0];

/**
 * The link that a network gets, with the card's id in the path, /c/<id>, before the hash (withCardId in
 * kit/share/card.ts).
 */
const cardLink = (link: string, id: string) => {
  const u = new URL(link);
  return `${u.origin}${u.pathname.replace(/[^/]*$/, '')}c/${id}${u.hash}`;
};

test('with previews on, the first network uploads one card, and the next reuses it', async () => {
  const shell = await written(null!, '---\ntitle: Garden plan\n---\n# Garden plan\n\nTomatoes by the fence, beans on the trellis.\n');
  const posted = cards();
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  const d = await open(shell);
  const toggle = d.querySelector<HTMLInputElement>('.to-share-post .to-share-preview input[role=switch]')!;
  expect(toggle.checked).toBe(true);
  expect(d.querySelector('.to-share-preview')!.textContent).toContain('Show a preview of the first page');
  expect(d.querySelector('.to-share-preview small')!.textContent).toBe(
    'A picture of the first page and the title are kept readable on our server for a month so the network can fetch them. The document itself is not.',
  );
  // The switch is above the networks' buttons.
  expect(d.querySelector('.to-share-preview')!.compareDocumentPosition(d.querySelector('.to-post')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const bluesky = await press(d, 'bluesky', opened);
  expect(new URL(bluesky).host).toBe('bsky.app');
  expect(posted).toHaveLength(1);
  expect(posted[0].url).toBe(`${location.origin}${location.pathname.replace(/[^/]*$/, '')}card`);
  expect(posted[0].body).toMatchObject({ title: 'Garden plan', text: 'Tomatoes by the fence, beans on the trellis.', app: 'write' });
  // A PNG of 1200 by 630, the size the server accepts.
  const png = Uint8Array.from(atob(posted[0].body.png), (c) => c.charCodeAt(0));
  expect([...png.slice(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
  const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }));
  expect([bitmap.width, bitmap.height]).toEqual([1200, 630]);
  expect(png.length).toBeLessThanOrEqual(400 * 1024);
  const link = linkIn(bluesky);
  expect(link).toBe(cardLink(shell.link, 'k8hwicw'));
  // The same document to another network reuses the card.
  const x = await press(d, 'x', opened);
  expect(posted).toHaveLength(1);
  expect(new URL(x).searchParams.get('url')).toBe(link);
});

test('at 1100 wide the two links are side by side and the same size', async () => {
  await page.viewport(1100, 800);
  try {
    const shell = await written(null!);
    const d = await open(shell);
    const [link, display] = [d.querySelector<HTMLButtonElement>('.to-copy-link')!, d.querySelector<HTMLButtonElement>('.to-copy-display')!];
    const [a, b] = [link.getBoundingClientRect(), display.getBoundingClientRect()];
    expect(Math.round(a.top)).toBe(Math.round(b.top));
    expect(Math.round(a.width)).toBe(Math.round(b.width));
    expect(a.right).toBeLessThanOrEqual(b.left);
    for (const btn of [link, display]) {
      const range = document.createRange();
      range.selectNodeContents(btn.querySelector('span')!.lastChild!);
      expect(range.getClientRects().length, btn.textContent!.trim()).toBe(1);
    }
  } finally {
    await page.viewport(414, 896);
  }
});

test('with previews off nothing is uploaded, and the choice is kept', async () => {
  const shell = await written(null!, '---\ntitle: Quiet\n---\nNot for a feed.\n');
  const posted = cards();
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  let d = await open(shell);
  await clipboard(async (copied) => {
    d.querySelector<HTMLButtonElement>('.to-copy-link')!.click();
    await until(() => copied() === shell.link);
  });
  const mail = await press(d, 'email', opened);
  expect(mail).not.toContain('c%3D');
  expect(posted).toHaveLength(0);
  const toggle = d.querySelector<HTMLInputElement>('.to-share-preview input')!;
  toggle.click();
  await shell.updateComplete;
  expect(store.get('tinyoffice.preview')).toBe('0');
  const bluesky = await press(d, 'bluesky', opened);
  expect(posted).toHaveLength(0);
  expect(linkIn(bluesky)).toBe(shell.link);
  // The switch is off the next time Share opens.
  d.close();
  const again = await written(null!, '---\ntitle: Quieter\n---\nStill not.\n');
  d = await open(again);
  expect(d.querySelector<HTMLInputElement>('.to-share-preview input')!.checked).toBe(false);
  store.remove('tinyoffice.preview');
});

test('a failed upload shares without a preview and says why', async () => {
  for (const [answer, why] of [
    ['offline', 'the server could not be reached'],
    [429, 'a hundred previews a day from one address'],
  ] as const) {
    const shell = await written(null!, `---\ntitle: Failing ${answer}\n---\nWords.\n`);
    const posted = cards(answer);
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
    const d = await open(shell);
    const bluesky = await press(d, 'bluesky', opened);
    expect(posted).toHaveLength(1);
    expect(linkIn(bluesky)).toBe(shell.link);
    await until(() => said() === `Shared without a preview: ${why}`);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

/* ---------- a network's button while its card is made ---------- */

/** Stubs the site's /card so that the answer waits for `release`, and then succeeds or fails. */
function heldCards(answer: 'ok' | 'offline' = 'ok') {
  const posted: string[] = [];
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  vi.stubGlobal('fetch', async (url: string) => {
    posted.push(String(url));
    await held;
    if (answer === 'offline') throw new TypeError('Failed to fetch');
    return new Response(JSON.stringify({ id: 'k8hwicw', exp: Date.now() + 30 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } });
  });
  return { posted, release: () => release() };
}
/** Records each change of a button's text and aria-busy from now on. */
function watch(btn: HTMLElement) {
  const seen: string[] = [];
  const o = new MutationObserver(() => seen.push(`${btn.textContent!.trim()}|${btn.getAttribute('aria-busy')}`));
  o.observe(btn, { subtree: true, characterData: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
  onTestFinished(() => o.disconnect());
  return seen;
}
const guardOpen = () => !!document.querySelector('to-dialog.to-link-guard dialog[open] .lg-go');
const postButton = (d: ToDialog, s: string) => d.querySelector<HTMLButtonElement>(`.to-post-${s}`)!;

test("a network's button shows that it is working and ignores a second press", async () => {
  const shell = await written(null!, '---\ntitle: Slow card\n---\nOn a slow line.\n');
  const { posted, release } = heldCards();
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  const d = await open(shell);
  const bluesky = postButton(d, 'bluesky');
  const x = postButton(d, 'x');
  bluesky.focus();
  bluesky.click();
  await until(() => posted.length === 1 && bluesky.getAttribute('aria-busy') === 'true', 20_000, 'the card was never posted: it is drawn first, slowly under load');
  expect(bluesky.textContent!.trim()).toBe('Making the preview…');
  // It looks disabled but is not, so that it keeps the focus.
  expect(bluesky.disabled).toBe(false);
  expect(getComputedStyle(bluesky).opacity).toBe('0.5');
  expect(document.activeElement).toBe(bluesky);
  expect(x.textContent!.trim()).toBe('X');
  expect(x.hasAttribute('aria-busy')).toBe(false);
  // A press on another network or on Email opens and posts nothing.
  x.click();
  postButton(d, 'email').click();
  bluesky.click();
  await tick(50);
  expect(posted).toHaveLength(1);
  expect(guardOpen()).toBe(false);
  release();
  await until(guardOpen, 20_000, 'the link guard never asked after the upload was released');
  expect(document.querySelector('to-dialog.to-link-guard .lg-host')!.textContent).toBe('bsky.app');
  expect(document.querySelectorAll('to-dialog.to-link-guard dialog[open]')).toHaveLength(1);
  expect(bluesky.textContent!.trim()).toBe('Bluesky');
  expect(bluesky.hasAttribute('aria-busy')).toBe(false);
  document.querySelector<HTMLButtonElement>('to-dialog.to-link-guard .lg-cancel')!.click();
  await until(() => !guardOpen());
  await until(() => document.activeElement === bluesky, 3000, 'the focus did not come back to Bluesky');
  expect(opened).not.toHaveBeenCalled();
  expect(posted).toHaveLength(1);
});

test('Email, or a network with previews off, opens the guard at once', async () => {
  const shell = await written(null!, '---\ntitle: No card\n---\nPlain.\n');
  const { posted } = heldCards();
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  const d = await open(shell);
  const email = watch(postButton(d, 'email'));
  await press(d, 'email', opened);
  expect(email).toEqual([]);
  d.querySelector<HTMLInputElement>('.to-share-preview input')!.click();
  await shell.updateComplete;
  const bluesky = watch(postButton(d, 'bluesky'));
  const compose = await press(d, 'bluesky', opened);
  expect(linkIn(compose)).toBe(shell.link);
  expect(bluesky).toEqual([]);
  expect(posted).toHaveLength(0);
});

test('a failed upload shows a toast and opens the guard with the plain link', async () => {
  const shell = await written(null!, '---\ntitle: Offline card\n---\nNo line.\n');
  const { posted, release } = heldCards('offline');
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  const d = await open(shell);
  const bluesky = postButton(d, 'bluesky');
  bluesky.click();
  await until(() => posted.length === 1 && bluesky.getAttribute('aria-busy') === 'true', 20_000, 'the card was never posted: it is drawn first, slowly under load');
  expect(bluesky.textContent!.trim()).toBe('Making the preview…');
  release();
  await until(guardOpen, 20_000, 'the link guard never asked after the upload was released');
  await until(() => said() === 'Shared without a preview: the server could not be reached');
  expect(bluesky.textContent!.trim()).toBe('Bluesky');
  expect(bluesky.hasAttribute('aria-busy')).toBe(false);
  document.querySelector<HTMLButtonElement>('to-dialog.to-link-guard .lg-go')!.click();
  await until(() => opened.mock.calls.length === 1);
  expect(linkIn(String(opened.mock.calls[0][0]))).toBe(shell.link);
});

test('the share sheet gets the card, but a document with a password makes none', async () => {
  const shell = await written(null!, '---\ntitle: Sheet share\n---\nTo the phone.\n');
  const posted = cards();
  const sent: ShareData[] = [];
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => void sent.push(data) });
  onTestFinished(() => void delete (navigator as { share?: unknown }).share);
  const d = await open(shell);
  d.querySelector<HTMLButtonElement>('.to-share-native')!.click();
  await until(() => sent.length === 1, 20_000, 'the share sheet never got the link: the card is drawn and posted first, slowly under load');
  expect(posted).toHaveLength(1);
  expect(sent[0].url).toBe(cardLink(shell.link, 'k8hwicw'));
  d.close();
  const locked = await sealedSheet('Private sums');
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  const l = await open(locked);
  expect(l.querySelector('.to-share-preview')).toBeNull();
  const bluesky = await press(l, 'bluesky', opened);
  expect(posted).toHaveLength(1);
  expect(linkIn(bluesky)).toBe(locked.link);
});

/* ---------- a document with a password ---------- */

/** Opens a sheet locked with a password, so that the shell's link is ciphertext. */
async function sealedSheet(title: string) {
  const text = `---\ntitle: ${title}\n---\nName | Phone\n--- | ---\nAda | 555 0101\n`;
  const shell = await mount(`#/b2/sheet/${await pack(text, await lockWith('pw'))}`);
  await until(() => !!shell.querySelector('to-dialog.to-unlock-dialog dialog[open] .to-unlock-field'));
  const field = shell.querySelector<HTMLInputElement>('.to-unlock-field')!;
  field.value = 'pw';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  shell.querySelector<HTMLButtonElement>('.to-unlock-go')!.click();
  await until(() => !!shell.querySelector('to-sheet-editor'));
  return shell;
}

test('sharing a locked document gives away neither its title nor a picture', async () => {
  const shell = await sealedSheet('Mutual aid contacts');
  const sent: ShareData[] = [];
  // Stubs the device's share sheet, which takes files.
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => void sent.push(data) });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  onTestFinished(() => void (delete (navigator as { share?: unknown }).share, delete (navigator as { canShare?: unknown }).canShare));
  const d = await open(shell);
  expect(d.querySelector('.to-dialog-head h2')!.textContent).toBe('Locked document');
  d.querySelector<HTMLButtonElement>('.to-share-native')!.click();
  await until(() => sent.length === 1, 20_000, 'the share sheet never got the link: the card is drawn and posted first, slowly under load');
  expect(sent[0].files).toBeUndefined();
  expect(`${sent[0].title} ${sent[0].text}`).not.toContain('Mutual aid');
  expect(sent[0].url).toBe(shell.link);
  // Post: the text does not have the title.
  const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
  for (const cls of ['x', 'email']) {
    d.querySelector<HTMLButtonElement>(`.to-post-${cls}`)!.click();
    await until(() => !!document.querySelector('to-dialog.to-link-guard dialog[open] .lg-go'));
    document.querySelector<HTMLButtonElement>('to-dialog.to-link-guard .lg-go')!.click();
    await until(() => opened.mock.calls.length > 0);
    expect(decodeURIComponent(String(opened.mock.calls.pop()![0]))).not.toContain('Mutual aid');
    await tick(30);
  }
  // The QR code's file is named "document-qr".
  const names: string[] = [];
  const w = window as unknown as { showSaveFilePicker?: unknown };
  const had = w.showSaveFilePicker;
  w.showSaveFilePicker = async (o: { suggestedName: string }) => (names.push(o.suggestedName), { createWritable: async () => ({ write: async () => {}, close: async () => {} }) });
  try {
    [...d.querySelectorAll<HTMLButtonElement>('.to-share-qr button')].find((b) => b.textContent!.trim() === 'SVG')!.click();
    await until(() => names.length === 1);
  } finally {
    w.showSaveFilePicker = had;
  }
  expect(names).toEqual(['document-qr.svg']);
  // The embed code's frame does not have the title.
  await clipboard(async (copied) => {
    d.querySelector<HTMLButtonElement>('.to-copy-embed')!.click();
    await until(() => copied().includes('<iframe'));
    expect(copied()).not.toContain('Mutual aid');
  });
  // A short link kept on the device has no title.
  setKeeping(true);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ id: 'abcdefg', exp: Date.now() + 7 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } }));
  d.querySelector<HTMLButtonElement>('.to-make')!.click();
  await until(() => keptLinks().some((l) => l.link.includes('/abcdefg#')));
  const kept = keptLinks().find((l) => l.link.includes('/abcdefg#'))!;
  expect(kept.title).toBe('');
  dropKept(kept.link);
});

/* ---------- arriving by a short link ---------- */

async function arrive(days: number, extra = '', ready = 'to-write-editor', doc = '---\ntitle: Plans\n---\nWords.\n') {
  const now = new Date('2026-10-09T12:00:00Z').getTime();
  vi.useFakeTimers({ toFake: ['Date'], now });
  const shell = await mount(`#/b2/write/${encodeDoc(doc)}?s=abcdefg${extra}&x=${now + days * DAY}`);
  await until(() => !!shell.querySelector(ready));
  return shell;
}

test('the banner says how long the link has left, with a color for how soon', async () => {
  for (const [days, words, urgency] of [
    [12, 'This link expires in 12 days', 'ok'],
    [3, 'This link expires in 3 days', 'soon'],
    [3 / 24, 'This link expires in 3 hours', 'last'],
  ] as const) {
    const shell = await arrive(days);
    const banner = shell.querySelector<HTMLElement>('.to-arrival')!;
    expect(banner.querySelector('.to-arrival-words')!.textContent).toBe(words);
    expect(banner.classList.contains(urgency)).toBe(true);
    // It is large, above the bar and below the header.
    expect(parseFloat(getComputedStyle(banner.querySelector('.to-arrival-words')!).fontSize)).toBeGreaterThanOrEqual(20);
    expect(banner.compareDocumentPosition(shell.querySelector('to-bar')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const header = shell.querySelector('.to-header')!.getBoundingClientRect();
    expect(Math.round(banner.getBoundingClientRect().top)).toBe(Math.round(header.bottom));
    // There is no Extend, because a short link cannot be extended.
    expect(banner.querySelector('.to-arrival-extend')).toBeNull();
  }
  // The colors differ, and the text is readable on each.
  const colours: string[] = [];
  for (const days of [12, 3, 0.1]) {
    const b = (await arrive(days)).querySelector<HTMLElement>('.to-arrival')!;
    colours.push(getComputedStyle(b).backgroundColor);
  }
  expect(new Set(colours).size).toBe(3);
});

test('a plain document has no banner, and Close hides it for the visit', async () => {
  const plain = await written(null!);
  expect(plain.querySelector('.to-arrival')).toBeNull();
  const shell = await arrive(12);
  shell.querySelector<HTMLButtonElement>('.to-arrival-close')!.click();
  await until(() => !shell.querySelector('.to-arrival'));
});

test('Copy into a new document opens a copy in a new tab with a plain link', async () => {
  const shell = await arrive(12);
  const opened: string[] = [];
  vi.spyOn(window, 'open').mockImplementation((url?: string | URL) => (opened.push(String(url)), null));
  shell.querySelector<HTMLButtonElement>('.to-arrival-copy')!.click();
  expect(opened.length).toBe(1);
  const u = new URL(opened[0]);
  expect(u.hash).not.toContain('?');
  const doc = decodeDoc(u.hash.replace('#/b2/write/', ''));
  expect(doc).toContain('title: Copy of Plans');
  expect(doc).toContain('Words.');
  await until(() => said() === 'A copy opened in a new tab');
});

test('the Display Link has the banner at the top too', async () => {
  // "?s=…&d&x=…" is still read as a Display Link.
  const shell = await arrive(5, '&d', '.to-display');
  const banner = shell.querySelector<HTMLElement>('.to-arrival')!;
  expect(banner.classList.contains('soon')).toBe(true);
  expect(banner.querySelector('.to-arrival-copy')).not.toBeNull();
});

/* ---------- phones ---------- */

test('at 390px Share is a full-screen sheet with all its buttons on the screen', async () => {
  await page.viewport(390, 844);
  try {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ id: 'abcdefg', exp: Date.now() + 7 * DAY }), { status: 201, headers: { 'content-type': 'application/json' } }));
    const shell = await arrive(12);
    vi.useRealTimers();
    await tick(50);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    for (const b of shell.querySelectorAll<HTMLElement>('.to-arrival .to-btn')) expect(b.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    const d = await open(shell);
    await tick(50);
    const box = d.querySelector('dialog')!.getBoundingClientRect();
    expect(Math.round(box.left)).toBe(0);
    expect(Math.round(box.top)).toBe(0);
    expect(Math.round(box.width)).toBe(390);
    expect(Math.round(box.height)).toBe(844);
    const body = d.querySelector<HTMLElement>('.to-dialog-body')!;
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth);
    for (const el of d.querySelectorAll<HTMLElement>('button, input, .to-ttl label')) {
      if (!el.getClientRects().length || el.closest('details:not([open])')) continue;
      const r = el.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(390);
    }
  } finally {
    await page.viewport(1100, 800);
  }
});
