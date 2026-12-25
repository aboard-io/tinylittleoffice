// The site serves its own fonts, IBM Plex. The files named in src/styles/fonts.css must be in public/fonts/ with IBM's
// license, and those files must be the ones listed in docs/dependencies.md (FONTS in scripts/dependencies.ts). Each
// font loads only for its unicode-range. The font stacks start with Plex.
import { test, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { FONTS } from '../scripts/dependencies.ts';
import { fontBytes, readBudgets } from '../scripts/budgets.ts';
import { FONT, text } from '../src/kit/draw/draw.ts';
import { STACKS } from '../src/apps/write/look.ts';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const css = read('src/styles/fonts.css').replace(/\/\*[\s\S]*?\*\//g, '');
const declared = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
  const prop = (name: string) => new RegExp(`(?<![\\w-])${name}:\\s*([^;]+);`).exec(m[1])?.[1].trim().replace(/\s+/g, ' ') ?? '';
  return {
    family: prop('font-family').replace(/['"]/g, ''),
    weight: prop('font-weight'),
    style: prop('font-style'),
    src: prop('src'),
    range: prop('unicode-range'),
    display: prop('font-display'),
    adjust: ['size-adjust', 'ascent-override', 'descent-override', 'line-gap-override'].map(prop),
  };
});
/** The fonts that the site serves, and the device's fonts used as fallbacks while they load. */
const faces = declared.filter((f) => !f.src.startsWith('local('));
const fallbacks = declared.filter((f) => f.src.startsWith('local('));
/**
 * The home page's wordmark is drawn before the app loads in the Serif's fallback, under its own name (page.css,
 * #to-first).
 */
const wordmark = fallbacks.find((f) => f.family === 'IBM Plex Serif Stand-in');
// While a font loads, text is drawn in a fallback from the device, scaled to Plex's size so that nothing moves when
// Plex arrives. The fallback is declared just before the Plex font with the same family, weight, style and characters,
// because the browser tries the last declared font first.
test('each Sans, Serif and Mono font has a scaled local fallback before it', () => {
  const plexFamilies = ['IBM Plex Sans', 'IBM Plex Serif', 'IBM Plex Mono'];
  expect(fallbacks).toHaveLength(11);
  // The wordmark's is the Serif's fallback under another name.
  const serif = fallbacks.find((f) => f.family === 'IBM Plex Serif' && f.weight === '400' && f.style === 'normal');
  expect({ ...wordmark, family: 'IBM Plex Serif' }).toEqual(serif);
  for (const [i, f] of declared.entries()) {
    if (!plexFamilies.includes(f.family) || f.src.startsWith('local(')) continue;
    const before = declared
      .slice(0, i)
      .filter((d) => d !== wordmark)
      .at(-1)!;
    expect(before.src, `${f.family} ${f.weight} ${f.style}`).toMatch(/^local\(/);
    expect([before.family, before.weight, before.style, before.range]).toEqual([f.family, f.weight, f.style, f.range]);
  }
  for (const f of fallbacks) {
    const names = [...f.src.matchAll(/local\('([^']+)'\)/g)].map((m) => m[1]);
    expect(f.src).toBe(names.map((n) => `local('${n}')`).join(', '));
    expect(names.join(), f.family).not.toMatch(/Plex/);
    // The size and the three metrics are percentages. Fonts on the device need no font-display.
    for (const v of f.adjust) expect(v, `${f.family} ${f.weight} ${f.style}`).toMatch(/^\d+(\.\d+)?%$/);
    expect(f.display).toBe('');
  }
  // The device's Sans, Serif and Mono fonts with equal widths (Arial, Helvetica and Liberation Sans; Times and
  // Liberation Serif; Menlo, Courier New and Liberation Mono), so that one size fits each group.
  const first = (family: string) => fallbacks.find((f) => f.family === family)!.src;
  expect(first('IBM Plex Sans')).toMatch(/^local\('Arial'\).*local\('Helvetica'\).*local\('Liberation Sans'\)/);
  expect(first('IBM Plex Serif')).toMatch(/^local\('Times New Roman'\).*local\('Times'\).*local\('Liberation Serif'\)/);
  expect(first('IBM Plex Mono')).toMatch(/^local\('Menlo Regular'\).*local\('Courier New'\).*local\('Liberation Mono'\)/);
});

const fileOf = (src: string) => /url\(['"]?\/fonts\/([^'")]+)['"]?\)/.exec(src)?.[1];

test('the fonts: Plex for Latin, Arabic, Hebrew and Devanagari, in 400 and 600', () => {
  const by = (family: string) => faces.filter((f) => f.family === family).map((f) => `${f.weight} ${f.style}`);
  const four = ['400 normal', '400 italic', '600 normal', '600 italic'];
  expect(by('IBM Plex Sans')).toEqual(four);
  expect(by('IBM Plex Serif')).toEqual(four);
  expect(by('IBM Plex Mono')).toEqual(['400 normal', '600 normal']);
  expect(by('IBM Plex Sans Arabic')).toEqual(['400 normal', '600 normal']);
  expect(by('IBM Plex Sans Hebrew')).toEqual(['400 normal', '600 normal']);
  expect(by('IBM Plex Sans Devanagari')).toEqual(['400 normal', '600 normal']);
  expect(faces).toHaveLength(16);
  for (const f of faces) {
    expect(f.display, f.family).toBe('swap');
    // A font is downloaded only if the page has characters in its range, so other scripts download nothing.
    expect(f.range, f.family).toMatch(/^U\+/);
    expect(f.src, f.family).toMatch(/format\(['"]woff2['"]\)$/);
  }
  const range = (family: string) => faces.find((f) => f.family === family)!.range;
  expect(range('IBM Plex Sans Arabic')).toContain('U+0600-06FF');
  expect(range('IBM Plex Sans Devanagari')).toContain('U+0900-097F');
  // The Hebrew range has Yiddish's points and ligatures (ײַ, U+05F0-05F2) and the presentation forms of its spelling
  // (אַ, אָ, ײַ).
  expect(range('IBM Plex Sans Hebrew')).toBe('U+0590-05FF, U+FB1D-FB4F');
  // Latin, Greek and Cyrillic are in the main fonts, which have no Arabic, Hebrew, Devanagari or CJK.
  for (const family of ['IBM Plex Sans', 'IBM Plex Serif', 'IBM Plex Mono']) expect(range(family)).not.toMatch(/U\+0[569]|U\+FB[1-4]|U\+[34]E00/);
});

test("public/fonts/ has exactly the files the CSS names, and IBM's license", () => {
  const named = faces.map((f) => fileOf(f.src));
  expect(named.every(Boolean)).toBe(true);
  const shipped = readdirSync(new URL('public/fonts/', root)).filter((f) => f.endsWith('.woff2'));
  expect([...named].sort()).toEqual(shipped.sort());
  for (const f of named) expect(existsSync(new URL(`public/fonts/${f}`, root)), f).toBe(true);
  expect(read('public/fonts/LICENSE.txt')).toMatch(/SIL Open Font License, Version 1\.1/);
  expect(read('public/fonts/LICENSE.txt')).toMatch(/IBM Corp\./);
  // docs/dependencies.md lists the same files, each from IBM's own release.
  expect(FONTS.flatMap((f) => f.files).sort()).toEqual(shipped.sort());
  for (const f of FONTS) expect(f.from).toMatch(/^@ibm\/plex-/);
});

test('the font stacks start with Plex', () => {
  const tokens = read('src/styles/tokens.css');
  const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)![1];
  expect(token('--to-font')).toMatch(/^'IBM Plex Sans', 'IBM Plex Sans Arabic', 'IBM Plex Sans Hebrew', 'IBM Plex Sans Devanagari', system-ui, /);
  expect(token('--to-font-serif')).toMatch(/^'IBM Plex Serif', /);
  expect(token('--to-font-mono')).toMatch(/^'IBM Plex Mono', ui-monospace, /);
  // The pages (kit/draw/draw.ts) and Write's looks (look.ts) use the same stacks as the stylesheet.
  expect(token('--to-font')).toBe(FONT);
  expect(STACKS.sans).toBe(FONT);
  expect(token('--to-font-serif')).toBe(STACKS.serif);
  expect(token('--to-font-mono')).toBe(STACKS.mono);
  // Bold text on a page is weight 600, which the site has.
  expect(text(0, 0, 'x', { bold: true })).toContain('font-weight="600"');
  // The fonts are in the site's stylesheet, and only Plex Sans Regular and SemiBold, which all pages use first, are
  // preloaded.
  expect(read('src/styles.css')).toMatch(/@import '\.\/styles\/fonts\.css';/);
  const preloads = [...read('index.html').matchAll(/<link rel="preload"[^>]*>/g)].map((m) => m[0]);
  expect(preloads).toEqual([
    '<link rel="preload" href="./fonts/IBMPlexSans-Regular.woff2" as="font" type="font/woff2" crossorigin />',
    '<link rel="preload" href="./fonts/IBMPlexSans-SemiBold.woff2" as="font" type="font/woff2" crossorigin />',
  ]);
});

test('the stylesheets use only weights 400 and 600', () => {
  const sheets = [...readdirSync(new URL('src/styles/', root)).map((f) => `src/styles/${f}`), ...readdirSync(new URL('src/apps/', root)).map((a) => `src/apps/${a}/style.css`)].filter(
    (f) => f.endsWith('.css') && existsSync(new URL(f, root)),
  );
  const odd: string[] = [];
  for (const f of sheets) {
    const text = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(/font-weight:\s*([^;}]+)/g)) if (!['400', '600', 'normal', 'inherit'].includes(m[1].trim())) odd.push(`${f}: font-weight ${m[1].trim()}`);
    for (const m of text.matchAll(/\bfont:\s*(\d{3})\s/g)) if (!['400', '600'].includes(m[1])) odd.push(`${f}: font ${m[1]}`);
  }
  expect(odd).toEqual([]);
});

test('the font files are within the fonts budget in budgets.json', () => {
  const bytes = fontBytes(new URL('public/fonts/', root).pathname);
  expect(bytes).toBeGreaterThan(500_000);
  expect(bytes).toBeLessThanOrEqual(readBudgets().fonts!);
});
