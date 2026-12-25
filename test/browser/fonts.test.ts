// The site's own IBM Plex files (src/styles/fonts.css, public/fonts/) load and are used: Sans, Serif, Mono, Arabic,
// Hebrew and Devanagari. A font counts as used when the text's width differs from the fallback's.
import { test, expect } from 'vitest';
import './helpers.ts';
import '../../src/apps/write/style.css';
import { plex } from './fonts.ts';

const first = (el: Element) => getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '');
/** Whether `sample` has a different width in the family than in the fallback, so the font is loaded. */
const draws = (family: string, sample: string, weight = 400) => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `${weight} 16px monospace`;
  const fallback = ctx.measureText(sample).width;
  ctx.font = `${weight} 16px '${family}', monospace`;
  return ctx.measureText(sample).width !== fallback;
};

test('the body is in IBM Plex Sans', async () => {
  await plex;
  await document.fonts.ready;
  expect(first(document.body)).toBe('IBM Plex Sans');
  expect(document.fonts.check("16px 'IBM Plex Sans'")).toBe(true);
  expect(document.fonts.check("600 16px 'IBM Plex Sans'")).toBe(true);
  expect(document.fonts.check("italic 16px 'IBM Plex Sans'")).toBe(true);
  for (const weight of [400, 600]) expect(draws('IBM Plex Sans', 'Tiny Little Office', weight), `Plex Sans ${weight}`).toBe(true);
});

test('the Serif look uses IBM Plex Serif, and code IBM Plex Mono', async () => {
  document.body.innerHTML = '<div class="write-page" data-look="serif"><div class="tx"><p>Words</p></div></div><p><code>let x = 1</code></p>';
  await plex;
  expect(first(document.querySelector('.write-page .tx p')!)).toBe('IBM Plex Serif');
  expect(first(document.querySelector('code')!)).toBe('IBM Plex Mono');
  expect(document.fonts.check("16px 'IBM Plex Serif'")).toBe(true);
  expect(document.fonts.check("16px 'IBM Plex Mono'")).toBe(true);
  expect(draws('IBM Plex Serif', 'A bookish serif')).toBe(true);
  expect(draws('IBM Plex Mono', 'Monospace, ragged')).toBe(true);
  document.body.innerHTML = '';
});

test('Arabic, Hebrew and Devanagari text each use their own Plex font', async () => {
  await plex;
  expect(document.fonts.check("16px 'IBM Plex Sans Arabic'", 'العربية')).toBe(true);
  expect(document.fonts.check("16px 'IBM Plex Sans Hebrew'", 'עברית ייִדיש')).toBe(true);
  expect(document.fonts.check("16px 'IBM Plex Sans Devanagari'", 'हिन्दी')).toBe(true);
  expect(draws('IBM Plex Sans Arabic', 'العربية')).toBe(true);
  // Hebrew, and Yiddish with its points and ligature (ײַ, אָ).
  expect(draws('IBM Plex Sans Hebrew', 'עברית')).toBe(true);
  expect(draws('IBM Plex Sans Hebrew', 'ייִדיש ײַ אָ')).toBe(true);
  expect(draws('IBM Plex Sans Devanagari', 'हिन्दी')).toBe(true);
  // The Latin font has no Arabic, and its unicode-range leaves Arabic to the other font.
  const latin = [...document.fonts].find((f) => f.family.replace(/["']/g, '') === 'IBM Plex Sans' && f.weight === '400' && f.style === 'normal')!;
  expect(latin.unicodeRange).not.toMatch(/U\+6/);
});
