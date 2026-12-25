/**
 * Helpers for drawing a document's pages as SVG, used by each app's view(): the shared colors and fonts, text
 * measuring and wrapping, and chart patterns. No DOM, because the build and the tests run it under node.
 */
import type { Page } from '../core/app.ts';

/** Words for XML: escaped, and without the characters that XML does not allow. */
export const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\p{Cs}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const PAPER = '#ffffff';
export const INK = '#18181b';
export const MUTED = '#52525b';
/**
 * The pages' font: IBM Plex Sans, the site's own (src/styles/fonts.css). The system's fonts follow it for a page read
 * outside the site (an exported SVG or web page).
 */
export const FONT = "'IBM Plex Sans', 'IBM Plex Sans Arabic', 'IBM Plex Sans Hebrew', 'IBM Plex Sans Devanagari', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
/** The font for code: IBM Plex Mono (tokens.css --to-font-mono), then the system's monospace font. */
export const MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', 'Courier New', monospace";

/** A page as a complete SVG document. It is an image named by its alt, unless `attrs` gives it another role and name. */
export function pageSvg(p: Page, attrs = ''): string {
  const alt = p.alt ? xml(p.alt) : '';
  const a = alt && !/(^|\s)role=/.test(attrs) ? `${attrs ? attrs + ' ' : ''}role="img" aria-label="${alt}"` : attrs;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.w} ${p.h}" width="${p.w}" height="${p.h}" font-family="${FONT}"${a ? ' ' + a : ''}>${alt ? `<title>${alt}</title>` : ''}<rect width="${p.w}" height="${p.h}" fill="${PAPER}"/>${p.svg}</svg>`;
}

/**
 * SVG attributes for a preview. Previews are all the same 4:3 box, whatever the page's shape, so that they line up in
 * a grid. The page is scaled to cover the box and cropped from the top center, so a portrait page shows its head and
 * a wide slide loses its sides. The stylesheet sets the box's size (.to-thumb, to-preview).
 */
export const CROPPED = 'preserveAspectRatio="xMidYMin slice"';

/** Several pages as one tall page. */
export function stack(pages: Page[], gap = 16): Page {
  if (pages.length === 1) return pages[0];
  const w = Math.max(...pages.map((p) => p.w));
  let y = 0;
  let svg = '';
  for (const p of pages) {
    svg += `<svg x="${(w - p.w) / 2}" y="${y}" width="${p.w}" height="${p.h}" viewBox="0 0 ${p.w} ${p.h}"><rect width="${p.w}" height="${p.h}" fill="${PAPER}"/>${p.svg}</svg>`;
    y += p.h + gap;
  }
  return { w, h: y - gap, svg: `<rect width="${w}" height="${y - gap}" fill="#f4f4f5"/>` + svg };
}

/**
 * Words as a file name that is safe on any filesystem: lowercase letters and digits of any script joined by hyphens,
 * with accents removed from Latin letters, and cut to a short length.
 */
export function slug(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/([A-Za-z])\p{M}+/gu, '$1')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
}

export const fileName = (title: string, fallback: string, ext: string) => `${slug(title) || fallback}.${ext}`;
export const utf8 = (s: string) => new TextEncoder().encode(s);

/* ---------- lines, shades and words on a page ---------- */

/** The lightest gray for words: 4.9:1 on white. */
export const FAINT = '#6b7280';
export const LINE = '#d4d4d8';
export const SHADE = '#f4f4f5';
export const ACCENT = '#4f46e5';

export const r = (n: number) => String(Math.round(n * 100) / 100);
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;

/**
 * The width of a character as a share of the font size, plain (400) and bold (600), by script. Measured in IBM Plex
 * for Latin, Cyrillic, Arabic and Devanagari, and in Noto for Bengali, Korean, Chinese and Japanese.
 * test/browser/metrics.test.ts checks that estimates are within a tenth. Vowel signs, viramas and harakat add no
 * width. Any other character, emoji included, counts its UTF-16 length at the Latin width.
 *
 * Urdu uses Arabic's widths, in Nastaliq too: Nastaliq is taller, not wider. Hebrew and Yiddish need no row, because
 * Plex Sans Hebrew's letters have the Latin width and their points are marks.
 */
const SCRIPTS: [RegExp, number, number][] = [
  [/[\p{M}\p{Cf}]/u, 0, 0],
  [/\p{Script=Hangul}/u, 0.9, 0.9],
  [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff01-\uff60]/u, 0.98, 0.98],
  [/\p{Script=Cyrillic}/u, 0.55, 0.57],
  [/\p{Script=Arabic}/u, 0.38, 0.4],
  [/\p{Script=Devanagari}/u, 0.71, 0.74],
  [/\p{Script=Bengali}/u, 0.72, 0.75],
];

/** The estimated width of text in px. It is estimated so that a page is drawn the same under node and in a browser. */
export const textWidth = (text: string, px: number, bold = false) => {
  const latin = bold ? 0.48 : 0.47;
  if (!/[\u0400-\uffff]/.test(text)) return text.length * px * latin;
  let em = 0;
  for (const c of text) {
    const s = c.charCodeAt(0) < 0x400 ? undefined : SCRIPTS.find(([re]) => re.test(c));
    em += s ? s[bold ? 2 : 1] : c.length * latin;
  }
  return em * px;
};

/** The width of code in px: each character is 0.6em wide in Plex Mono. */
export const monoWidth = (text: string, px: number) => [...text].length * px * 0.6;

/** How many characters from the start of a text fit a width: at least one, without splitting an emoji. */
function fitting(text: string, max: number, px: number, bold: boolean): number {
  // Few characters are narrower than a tenth of the font size, so only this much of a long text is measured.
  let [lo, hi] = [1, Math.min(text.length, Math.max(1, Math.ceil(max / (px * 0.1))))];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(text.slice(0, mid), px, bold) <= max) lo = mid;
    else hi = mid - 1;
  }
  return /[\ud800-\udbff]/.test(text[lo - 1]) && /[\udc00-\udfff]/.test(text[lo] ?? '') ? (lo > 1 ? lo - 1 : 2) : lo;
}

/** Cuts text to fit a width, with an ellipsis. */
export function clip(text: string, max: number, px: number, bold = false): string {
  if (textWidth(text, px, bold) <= max) return text;
  return text.slice(0, fitting(text, max - textWidth('…', px, bold), px, bold)).trimEnd() + '…';
}

/**
 * Wraps text to a width, breaking between words. A word too long for a line, such as a web address, is broken after a
 * "/", ".", "-", "?", "&", "=" or "_" near the end of the line, or else where the line ends.
 */
export function wrapText(content: string, max: number, px: number, bold = false): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of content.split(/(?<= )/).flatMap((w) => breakWord(w, max, px, bold))) {
    if (cur && textWidth(cur + word.trimEnd(), px, bold) > max) {
      out.push(cur.trimEnd());
      cur = '';
    }
    cur += word;
  }
  if (cur.trim() || !out.length) out.push(cur.trimEnd());
  return out;
}
function breakWord(word: string, max: number, px: number, bold: boolean): string[] {
  if (max <= 0 || textWidth(word.trimEnd(), px, bold) <= max) return [word];
  const out: string[] = [];
  let rest = word;
  while (rest) {
    const n = fitting(rest, max, px, bold);
    // All of it fits, or all but the space that ends a word.
    if (n >= rest.trimEnd().length) break;
    const soft = Math.max(...['/', '.', '-', '?', '&', '=', '_'].map((c) => rest.lastIndexOf(c, n - 1)));
    const at = soft >= Math.ceil(n * 0.66) ? soft + 1 : n;
    out.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  if (rest) out.push(rest);
  return out;
}

export interface TextStyle {
  px?: number;
  bold?: boolean;
  fill?: string;
  anchor?: 'start' | 'middle' | 'end';
}

/** One line of words. y is the baseline. */
export function text(x: number, y: number, content: string, style: TextStyle = {}): string {
  const { px = 16, bold = false, fill = INK, anchor = 'start' } = style;
  return `<text x="${r(x)}" y="${r(y)}" font-size="${px}"${bold ? ' font-weight="600"' : ''}${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''} fill="${fill}" xml:space="preserve">${xml(content)}</text>`;
}

/* ---------- the palette ---------- */

/**
 * Colors in the order that series take them. Each is distinct from the one before, also with color blindness: blue,
 * orange, green, purple and red are the Okabe–Ito colors, which differ in lightness as well as hue.
 */
export const SERIES = ['#0072b2', '#d55e00', '#009e73', '#a05ca8', '#56b4e9', '#e8b400', '#b3261e', '#18181b'];

/**
 * SVG defs of the patterns laid over each series after the first, so that bars and slices can be told apart in black
 * and white. patternFill names the one to use.
 */
export function patternDefs(id = 'p'): string {
  const marks = ['', 'M0 0L6 6M-1 5L1 7M5 -1L7 1', 'M3 0V6', 'M0 3H6', 'M0 6L6 0M-1 1L1 -1M5 7L7 5', 'M3 3m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0', 'M0 0L6 6M0 6L6 0', 'M0 3H6M3 0V6'];
  return marks
    .map((d, i) =>
      d
        ? `<pattern id="${id}${i}" width="6" height="6" patternUnits="userSpaceOnUse"><path d="${d}" stroke="#fff" stroke-width="1.2" fill="#fff" stroke-opacity="0.55" fill-opacity="0.55"/></pattern>`
        : '',
    )
    .join('');
}
export const patternFill = (i: number, id = 'p') => (i % 8 ? `url(#${id}${i % 8})` : '');
