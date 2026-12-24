// The Board in each language of the suite, on a bare page. Each language file (src/i18n/) must have every message
// English has, in the same form, and the mounted Board must show them. In right-to-left languages the lanes and arrow
// keys are mirrored.
import { afterAll, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { parse } from '../../../doc/index.ts';
import { languages, setLanguage, t } from '../../../kit/core/i18n.ts';
import def from '../def.ts';
import { boardOf } from '../model.ts';
import { board, until } from './page.ts';

afterAll(() => setLanguage(null));

/** The language files by code ("en", "pt-br"). The Board's messages are a group in each. */
const words: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../../../i18n/*.ftl', { query: '?raw', import: 'default', eager: true })).map(([path, source]) => [path.replace(/^.*\/([^/]+)\.ftl$/, '$1'), source]),
);

/**
 * A file's messages by id. The value is set when the message is one line with no placeable, and empty for plurals and
 * sentences with a name in them.
 */
function messagesOf(source: string): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const line of source.split('\n')) {
    const m = /^(board-[a-z0-9-]+) = ?(.*)$/.exec(line);
    if (m) out.set(m[1], m[2] && !m[2].includes('{') ? m[2] : null);
  }
  return out;
}
const english = messagesOf(words.en);

test("each language has exactly the Board's messages that English has", () => {
  expect(Object.keys(words).sort()).toStrictEqual([...languages()].sort());
  expect(english.size).toBe(51);
  for (const [code, source] of Object.entries(words)) {
    const here = messagesOf(source);
    expect([...here.keys()].sort(), code).toStrictEqual([...english.keys()].sort());
    // A message has a placeable or a plural exactly when the English one does.
    for (const [id, value] of english) expect(here.get(id) === null, `${code} ${id}`).toBe(value === null);
  }
});

test("a blank board and the mounted Board use each language's words", async () => {
  for (const code of Object.keys(words)) {
    await setLanguage(code === 'en' ? null : code);
    const here = messagesOf(words[code]);
    for (const [id, value] of here) if (value !== null) expect(t(id), `${code} ${id}`).toBe(value);
    expect(t('board-n-cards', { n: 3 }), code).not.toBe('board-n-cards');
    expect([def.name, def.noun, def.blurb]).toStrictEqual([here.get('board-board'), here.get('board-board-lowercase'), here.get('board-cards-in-lanes-by-status')]);
    // A blank board: its lanes and status column use the Board's words, its title column the suite's word for a title.
    const blank = boardOf(parse(def.blank()));
    expect(
      blank.lanes.map((l) => l.name),
      code,
    ).toStrictEqual([here.get('board-to-do'), here.get('board-doing'), here.get('board-done')]);
    expect(blank.cols.map((c) => [c.name, c.type])).toStrictEqual([
      [t('common-title'), 'text'],
      [here.get('board-status'), 'option'],
    ]);
    // The mounted board: its lanes, count, bar and name, with the suite's Insert.
    const { el } = await board(def.blank());
    await until(() => el.querySelectorAll('.board-lane').length === 3, `${code}: the lanes were never drawn`);
    expect([...el.querySelectorAll('.board-lane')].map((l) => l.getAttribute('aria-label'))).toStrictEqual(blank.lanes.map((l) => l.name));
    expect(el.querySelector('.board')!.getAttribute('aria-label')).toBe(here.get('board-board'));
    expect(el.querySelector('.board-total')!.textContent).toBe(t('board-n-cards', { n: 0 }));
    expect(el.querySelector('.board-none')!.textContent).toBe(here.get('board-no-cards'));
    expect(el.querySelector('to-bar button[aria-label]:not(to-insert *)')!.getAttribute('aria-label')).toBe(here.get('board-open-cards-in-spreadsheet'));
    expect(el.querySelector('to-insert > button')!.textContent!.trim()).toBe(t('common-insert'));
  }
});

test('in a right-to-left language lanes start at the right and Left goes to the next', async () => {
  // The page must be wide enough for lanes to sit side by side, or there is no order to measure. Afterwards the size
  // goes back to Vitest's default, 414 by 896, which the other tests use.
  await page.viewport(1100, 800);
  try {
    const mounted = async () => {
      const { el } = await board(def.blank());
      const [a, b] = [...el.querySelectorAll<HTMLElement>('.board-lane')].map((l) => l.getBoundingClientRect());
      expect(Math.round(b.top), 'the lanes side by side').toBe(Math.round(a.top));
      return { el, a, b };
    };
    for (const code of ['ar', 'he', 'ur', 'yi']) {
      await setLanguage(code);
      const { el, a, b } = await mounted();
      expect(getComputedStyle(el).direction, code).toBe('rtl');
      expect(a.left, `${code}: the first lane on the right`).toBeGreaterThan(b.right);
      expect([el.sideOf('ArrowLeft'), el.sideOf('ArrowRight')]).toStrictEqual([1, -1]);
    }
    await setLanguage(null);
    const { el, a, b } = await mounted();
    expect([getComputedStyle(el).direction, el.sideOf('ArrowLeft')]).toStrictEqual(['ltr', -1]);
    expect(b.left, 'left to right: the first lane on the left').toBeGreaterThan(a.right);
  } finally {
    await page.viewport(414, 896);
  }
});
