// Layouts measure text with a table of character widths (textWidth in kit/draw/draw.ts), so that pages, PDFs and the
// lint work without a browser. These tests compare that table with Chromium: the text in the diagram and deck
// templates, drawn in the pages' font (FONT), must be within 10% of the table's width, plain and bold. With a larger
// error the lint would pass a label that is cut off on the page, or the reverse.
import { expect, test } from 'vitest';
import { FONT, textWidth } from '../../src/kit/draw/draw.ts';
import { appOf } from '../../src/kit/core/apps.ts';
import { parse, plainText } from '../../src/doc/index.ts';
import { layout } from '../../src/apps/diagram/view.ts';
import { slidesOf } from '../../src/apps/deck/model.ts';
import { fontIn } from './fonts.ts';
import { flatMessages } from '../../scripts/ftl.ts';
import urSource from '../../src/i18n/ur.ftl?raw';
import yiSource from '../../src/i18n/yi.ftl?raw';

const ur = flatMessages(urSource, 'ur');
const yi = flatMessages(yiSource, 'yi');

const words = async (): Promise<string[]> => {
  const out: string[] = [];
  for (const t of await appOf('diagram')!.templates()) for (const s of layout(parse(t.doc)).shapes) if (s.text) out.push(...s.text.replace(/^:[a-z0-9-]+\s*/, '').split(' | '));
  for (const t of await appOf('deck')!.templates()) for (const s of slidesOf(parse(t.doc))) out.push(plainText(s.title), ...s.items.map((it) => plainText(it.runs)));
  return out.map((w) => w.trim()).filter(Boolean);
};

test.each([
  ['plain', false],
  ['bold', true],
])('%s: the fallback metrics are within a tenth of Chromium’s', async (_, bold) => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `${bold ? 600 : 400} 14px ${FONT}`;
  const all = await words();
  expect(all.length).toBeGreaterThan(200);
  const real = all.reduce((a, w) => a + ctx.measureText(w).width, 0);
  const ours = all.reduce((a, w) => a + textWidth(w, 14, bold), 0);
  expect(ours / real).toBeGreaterThan(0.9);
  expect(ours / real).toBeLessThan(1.1);
});

// The same check for each language's script, with country, month and weekday names from Intl, measured in the script's
// font (test/browser/fonts.ts). Haitian Creole is left out, because Intl has no names for it and its script is Latin.
// Hebrew is measured at the Latin width, since SCRIPTS in kit/draw/draw.ts has no row for it. Chromium's Intl gives
// English for Yiddish, so Yiddish uses its own messages below.
const REGIONS =
  'US GB FR DE ES IT NL PT BR JP CN TW HK KR IN BD PK RU UA PL HT SA EG MX CA AU NG KE ZA AR CL CO PE VE CU DO JM TR IR IQ IL GR SE NO DK FI IE BE CH AT CZ HU RO BG RS HR GE AM KZ AF NP LK MM TH VN KH MY ID PH SG NZ'.split(
    ' ',
  );
const native = (lang: string): string[] => {
  const regions = new Intl.DisplayNames([lang], { type: 'region' });
  const month = new Intl.DateTimeFormat(lang, { month: 'long' });
  const weekday = new Intl.DateTimeFormat(lang, { weekday: 'long' });
  return [
    ...REGIONS.map((r) => regions.of(r)!),
    ...Array.from({ length: 12 }, (_, m) => month.format(new Date(2026, m, 3))),
    ...Array.from({ length: 7 }, (_, d) => weekday.format(new Date(2026, 0, 4 + d))),
  ];
};

for (const lang of ['ru', 'uk', 'pl', 'bn', 'hi', 'ur', 'ko', 'zh-hant', 'zh-hans', 'ja', 'ar', 'he'])
  test.each([
    ['plain', false],
    ['bold', true],
  ])(`${lang}, %s: the fallback metrics are within a tenth of Chromium’s in the script’s type`, (_, bold) => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = fontIn(lang, `${bold ? 600 : 400} 14px ${FONT}`);
    const all = native(lang);
    expect(all.some((w) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(w))).toBe(lang !== 'pl');
    const real = all.reduce((a, w) => a + ctx.measureText(w).width, 0);
    const ours = all.reduce((a, w) => a + textWidth(w, 14, bold), 0);
    expect(ours / real).toBeGreaterThan(0.9);
    expect(ours / real).toBeLessThan(1.1);
  });

// Urdu is drawn in Nastaliq, the stylesheet's first choice for :lang(ur). The messages of ur.ftl, measured in Noto
// Nastaliq Urdu, must be within 10% of the Arabic widths. Nastaliq is taller than Naskh but not wider.
test("ur: the interface's messages in Nastaliq are within 10% of the Arabic widths", () => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `400 14px 'Noto Nastaliq Urdu', ${FONT}`;
  const all = Object.values(ur).filter((w) => /\p{Script=Arabic}/u.test(w));
  expect(all.length).toBeGreaterThan(1000);
  const real = all.reduce((a, w) => a + ctx.measureText(w).width, 0);
  const ours = all.reduce((a, w) => a + textWidth(w, 14), 0);
  expect(ours / real).toBeGreaterThan(0.9);
  expect(ours / real).toBeLessThan(1.1);
});

// Yiddish: the messages of yi.ftl in Plex Sans Hebrew, points included, are within 10% too, plain and bold.
test.each([
  ['plain', false],
  ['bold', true],
])('yi, %s: the interface’s own words in Plex Sans Hebrew are within a tenth of the fallback', (_, bold) => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = fontIn('yi', `${bold ? 600 : 400} 14px ${FONT}`);
  const all = Object.values(yi).filter((w) => /\p{Script=Hebrew}/u.test(w));
  expect(all.length).toBeGreaterThan(1000);
  const real = all.reduce((a, w) => a + ctx.measureText(w).width, 0);
  const ours = all.reduce((a, w) => a + textWidth(w, 14, bold), 0);
  expect(ours / real).toBeGreaterThan(0.9);
  expect(ours / real).toBeLessThan(1.1);
});
