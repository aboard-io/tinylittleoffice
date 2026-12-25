// A document locked with a password inside another document (kit/share/locked.ts). It is stored as its encrypted link,
// unchanged by the text, and is drawn as a locked card. A link that cannot be read is drawn as "cannot be read".
import { test, expect, beforeAll } from 'vitest';
import '../src/kit/core/apps.ts';
import { appOf } from '../src/kit/core/apps.ts';
import { lookup } from '../src/kit/core/app.ts';
import { encodeDoc, packDoc } from '../src/kit/core/codec.ts';
import { newLocker, seal, unseal } from '../src/kit/share/crypt.ts';
import { linkToFence } from '../src/kit/text/clipboard.ts';
import { forgetOpened, LOCKED_LANG, lockedFence, lockedOf, lockedPage, notOpened, setOpened } from '../src/kit/share/locked.ts';
import { LINK, routeHash } from '../src/kit/core/route.ts';
import { parse, write, type Block } from '../src/doc/index.ts';
import { fenceLink } from '../src/apps/write/view.ts';

let sealed = '';
const inner = '---\ntitle: Salaries\n---\nThe secret words\n';
beforeAll(async () => {
  const { flag, bytes } = packDoc(inner);
  sealed = await seal(await newLocker('pw'), flag, bytes);
});
const link = () => `https://tinylittleoffice.com/${routeHash('write', sealed)}`;
const outer = () => write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'Before' }] }, linkToFence(link())!, { k: 'p', runs: [{ t: 'After' }] }] });

test('an encrypted link is stored in a "locked" fence, unchanged by the text', () => {
  const f = linkToFence(link()) as Extract<Block, { k: 'fence' }>;
  expect(f).toEqual({ k: 'fence', lang: LOCKED_LANG, body: `${LINK}write/${sealed}` });
  expect(f).toEqual(lockedFence('write', sealed));
  expect(lockedOf(f.body)).toEqual({ app: 'write', payload: sealed });
  const text = outer();
  expect(text).toContain(`\`\`\`locked\n${LINK}write/e`);
  expect(write(parse(text))).toBe(text);
  // The outer document has nothing of its content, not even the title.
  expect(text).not.toContain('Salaries');
  expect(text).not.toContain('secret');
  // Its address is its own link.
  expect(fenceLink(f.lang, f.body, 'https://tinylittleoffice.com/')).toBe(link());
});

test("the locked card shows the lock, the text and the app at the app's small size", () => {
  const page = lockedPage(`#/v1/sheet/${sealed}`, { small: true });
  const blank = appOf('sheet')!.view(appOf('sheet')!.blank(), { small: true })[0];
  expect([page.w, page.h]).toEqual([blank.w, blank.h]);
  expect(page.svg).toContain('Locked with a password');
  expect(page.svg).toContain('Spreadsheet');
  expect(page.alt).toBe('A Spreadsheet document, locked with a password');
  // A link that is not a complete locked document of a known app is shown as unreadable.
  expect(lockedPage('#/v1/write/').svg).toContain('This document cannot be read.');
  expect(lockedPage(`#/v1/nope/${sealed}`).svg).toContain('This document cannot be read.');
});

test('after its password is given it is drawn open only in an editor', () => {
  setOpened(sealed, inner);
  try {
    const body = `#/v1/write/${sealed}`;
    expect(lockedPage(body, { small: true, open: true }).svg).toContain('The secret words');
    expect(lockedPage(body, { small: true }).svg).toContain('Locked with a password');
    // The Word Processor's pages, its web page and a slide.
    const text = outer();
    const pages = appOf('write')!
      .view(text)
      .map((p) => p.svg)
      .join('');
    expect(pages).toContain('Locked with a password');
    expect(pages).toContain('Locked document');
    expect(pages).not.toContain('secret');
    const deck = write({ head: {}, blocks: [{ k: 'h', level: 2, runs: [{ t: 'Numbers' }] }, lockedFence('write', sealed)] });
    const slides = appOf('deck')!
      .view(deck)
      .map((p) => p.svg)
      .join('');
    expect(slides).toContain('Locked with a password');
    expect(slides).not.toContain('secret');
  } finally {
    forgetOpened();
  }
});

test('the registry knows the fence, and a plain link still becomes its text', () => {
  expect(lookup.appOf(LOCKED_LANG)?.name).toBe('Locked document');
  expect(appOf(LOCKED_LANG)).toBeUndefined();
  const plain = linkToFence(`https://tinylittleoffice.com/${routeHash('write', encodeDoc('Hello\n'))}`);
  expect(plain).toEqual({ k: 'fence', lang: 'write', body: 'Hello\n' });
});

test('a link that was cut says so, and not that the password is wrong', async () => {
  const cut = sealed.slice(0, -10);
  expect(await unseal('pw', sealed)).not.toBeNull();
  expect(await unseal('pw', cut)).toBeNull();
  expect(notOpened()).toBe('That password doesn’t open this link. If you’re sure it’s right, the link may have been cut off when it was copied. Ask for it again, or for a short link.');
  expect(notOpened()).not.toMatch(/^Wrong password/);
});
