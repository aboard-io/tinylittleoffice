/**
 * The fonts in which label-widths and metrics measure each language. Latin and Cyrillic text is measured in the slot's
 * own font, which starts with IBM Plex Sans. Arabic, Hebrew, Yiddish and Hindi use the Plex fonts for their scripts,
 * which the site serves. Other scripts use the Noto font that Android and ChromeOS have, which must be installed here
 * (fonts-noto-core, fonts-noto-cjk, fonts-noto-extra), because fontconfig's own choice differs by machine (FreeSans for
 * Bengali, WenQuanYi for Korean). Urdu uses Nastaliq, as iOS does.
 *
 * Importing this file loads the stylesheet and waits for all Plex fonts (`plex`). Without the wait, text would be
 * measured in the fallback shown while a font loads (font-display: swap).
 */
import '../../src/styles.css';
import { languageName } from '../../src/kit/core/i18n.ts';

/** The first family of a CSS font ("600 13.6px 'IBM Plex Sans', system-ui" → IBM Plex Sans). */
export const firstFamily = (font: string): string =>
  font
    .replace(/^.*?\d[\d.]*px(?:\s*\/\s*[^\s,]+)?\s+/, '')
    .split(',')[0]
    .trim()
    .replace(/["']/g, '');

/** Waits for a frame, for loops that check a condition again. */
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Loads the fonts that draw `sample`. If the stylesheet's fonts are not registered yet, document.fonts.load finds none
 * and resolves at once, and the text is then measured in the fallback. So this first waits for them, and fails with the
 * family's name if one of our families loads nothing.
 */
export async function loadFont(font: string, sample: string): Promise<void> {
  const family = firstFamily(font);
  const ours = (f: FontFace) => f.family.replace(/["']/g, '') === family;
  for (let i = 0; family.startsWith('IBM Plex') && ![...document.fonts].some(ours); i++) {
    if (i > 600) throw new Error(`the stylesheet's ${family} faces never joined the document's fonts`);
    await frame();
  }
  const faces = await document.fonts.load(font, sample);
  if (family.startsWith('IBM Plex') && !faces.length) throw new Error(`no face of ${family} loaded for "${font}" and "${sample}"`);
}

/** Loads all IBM Plex fonts in the stylesheet, with the Cyrillic that Russian and Ukrainian need. */
export const plex: Promise<unknown> = Promise.all(
  [
    "400 16px 'IBM Plex Sans'",
    "italic 400 16px 'IBM Plex Sans'",
    "600 16px 'IBM Plex Sans'",
    "italic 600 16px 'IBM Plex Sans'",
    "400 16px 'IBM Plex Serif'",
    "italic 400 16px 'IBM Plex Serif'",
    "600 16px 'IBM Plex Serif'",
    "italic 600 16px 'IBM Plex Serif'",
    "400 16px 'IBM Plex Mono'",
    "600 16px 'IBM Plex Mono'",
  ]
    .map((font) => loadFont(font, 'Aa Жж'))
    .concat(
      ['400', '600'].flatMap((w) => [loadFont(`${w} 16px 'IBM Plex Sans Arabic'`, 'ع'), loadFont(`${w} 16px 'IBM Plex Sans Hebrew'`, 'א'), loadFont(`${w} 16px 'IBM Plex Sans Devanagari'`, 'क')]),
    ),
).then(() => document.fonts.ready);
await plex;

/** The family for each script other than Latin and Cyrillic. */
export const FAMILY: Record<string, string> = {
  ja: 'Noto Sans CJK JP',
  'zh-hans': 'Noto Sans CJK SC',
  'zh-hant': 'Noto Sans CJK TC',
  ko: 'Noto Sans CJK KR',
  ar: 'IBM Plex Sans Arabic',
  he: 'IBM Plex Sans Hebrew',
  yi: 'IBM Plex Sans Hebrew',
  ur: 'Noto Nastaliq Urdu',
  hi: 'IBM Plex Sans Devanagari',
  bn: 'Noto Sans Bengali',
};

/** Puts the language's family first in a CSS font (a computed `font`, or "600 14px system-ui, …"). */
export const fontIn = (lang: string, font: string): string => {
  const family = FAMILY[lang] ?? FAMILY[lang.split('-')[0]];
  return !family ? font : font.replace(/(\d[\d.]*px(?:\s*\/\s*[^\s,]+)?\s+)/, `$1'${family}', `);
};

/** Whether the machine has a family: its text has a different width from the monospace fallback. */
export function installed(family: string, sample: string): boolean {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = '16px monospace';
  const fallback = ctx.measureText(sample).width;
  ctx.font = `16px '${family}', monospace`;
  return ctx.measureText(sample).width !== fallback;
}

/** The families that the measuring tests use, each with sample text: a language's name in its own script. */
export const FAMILIES: [string, string][] = Object.entries(FAMILY).map(([lang, family]): [string, string] => [family, languageName(lang)]);
