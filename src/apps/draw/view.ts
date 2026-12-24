/**
 * Draws a drawing without a DOM: shapes as SVG, and the pixel grid as a picture. The editor draws its shapes with the
 * same `shapeSvg`.
 */
import type { Page } from '../../kit/core/app.ts';
import { INK, MONO, PAPER, SHADE, clip, pageSvg, r, rect, textWidth, wrapText, xml } from '../../kit/draw/draw.ts';
import { glyphNamed, iconNamed } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import { TILE_INKS, tilePattern, type Tile } from '../../kit/draw/tile.ts';
import { sliceRuns, type Doc, type Run } from '../../doc/index.ts';
import { COLORS, H, W, canTurn, describeDrawing, iconOf, isLine, labelLines, linkEnds, paint, pairs, readDrawing, turnedBounds, type DrawView, type Shape } from './model.ts';

export interface Theme {
  ink: string;
  paper: string;
  shade: string;
  /**
   * The color of words on a tint of `color`, for a theme where the color itself is too dark. By default the color
   * itself.
   */
  onTint?: (color: string) => string;
}
const PRINT: Theme = { ink: INK, paper: PAPER, shade: SHADE };

/** The highlighter's color, drawn behind the letters. */
const MARKER = '#facc15';

/** Runs as tspans with their marks. */
function runsSvg(runs: Run[], px: number): string {
  return runs
    .map((run) => {
      const deco = [run.u ? 'underline' : '', run.s ? 'line-through' : ''].filter(Boolean).join(' ');
      const attrs = `${run.b ? ' font-weight="600"' : ''}${run.i ? ' font-style="italic"' : ''}${run.c ? ` font-family="${xml(MONO)}"` : ''}${deco ? ` text-decoration="${deco}"` : ''}${run.h ? ` stroke="${MARKER}" stroke-opacity="0.55" stroke-width="${r(px * 0.9)}" stroke-linejoin="round" paint-order="stroke"` : ''}`;
      return attrs ? `<tspan${attrs}>${xml(run.t)}</tspan>` : xml(run.t);
    })
    .join('');
}

/** A shape's rotation as a transform, or ''. */
export const turnOf = (s: Shape): string => (s.rot && canTurn(s.k) ? `rotate(${s.rot} ${r(s.x + s.w / 2)} ${r(s.y + s.h / 2)})` : '');

/**
 * One shape as SVG. `all` is the whole drawing, which a join needs to find its shapes. `hit` adds an invisible wide
 * line, so that thin lines are easy to press.
 */
export function shapeSvg(s: Shape, all: Shape[] = [], th: Theme = PRINT, hit = false): string {
  const body = flatSvg(s, all, th, hit);
  const turn = turnOf(s);
  return turn && body ? `<g transform="${turn}">${body}</g>` : body;
}

function flatSvg(s: Shape, all: Shape[], th: Theme, hit: boolean): string {
  const p = paint(s, th.ink, th.paper, th.shade);
  if (th.onTint && s.f === 1 && s.c) p.text = th.onTint(p.text);
  const look = `fill="${p.fill}"${p.fillOpacity < 1 ? ` fill-opacity="${p.fillOpacity}"` : ''} stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"`;
  const { x: X, y: Y, w, h } = s;
  // Catches the pointer where a shape paints nothing.
  const hitBox = hit ? `<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="transparent"/>` : '';
  let body = '';
  let [tx, ty] = [X + w / 2, Y + h / 2];
  if (isLine(s.k)) {
    const ends = linkEnds(s, all);
    if (!ends) return '';
    const [x1, y1, x2, y2] = ends;
    [tx, ty] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const dash = s.f === 1 ? ' stroke-dasharray="6 4"' : s.f === 2 ? ' stroke-dasharray="2 3"' : '';
    const at = `x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}"`;
    body =
      (hit ? `<line ${at} stroke="transparent" stroke-width="14"/>` : '') +
      `<line ${at} stroke="${p.stroke}" stroke-width="2"${dash}${s.k === 'a' || s.k === 'k' ? ` marker-end="url(#${p.marker})"` : ''}/>`;
  } else if (s.k === 'r') body = `<rect x="${X}" y="${Y}" width="${w}" height="${h}" rx="2" ${look}/>`;
  else if (s.k === 'o') body = `<rect x="${X}" y="${Y}" width="${w}" height="${h}" rx="${r(Math.min(h / 2, 18))}" ${look}/>`;
  else if (s.k === 'e') body = `<ellipse cx="${X + w / 2}" cy="${Y + h / 2}" rx="${w / 2}" ry="${h / 2}" ${look}/>`;
  else if (s.k === 'd') body = `<polygon points="${X + w / 2},${Y} ${X + w},${Y + h / 2} ${X + w / 2},${Y + h} ${X},${Y + h / 2}" ${look}/>`;
  else if (s.k === 'h') {
    const i = Math.min(w * 0.22, h / 2);
    body = `<polygon points="${r(X + i)},${Y} ${r(X + w - i)},${Y} ${X + w},${Y + h / 2} ${r(X + w - i)},${Y + h} ${r(X + i)},${Y + h} ${X},${Y + h / 2}" ${look}/>`;
  } else if (s.k === 'p') {
    const i = Math.min(w * 0.2, 20);
    body = `<polygon points="${r(X + i)},${Y} ${X + w},${Y} ${r(X + w - i)},${Y + h} ${X},${Y + h}" ${look}/>`;
  } else if (s.k === 'v' || s.k === 'w') {
    // Corners in hundredths of the box. A stroke uses the same corners as an open line.
    const pts = s.pts && s.pts.length >= 4 ? s.pts : [0, 0, 100, 0, 100, 100, 0, 100];
    const points = pairs(pts)
      .map(([px, py]) => `${r(X + (px / 100) * w)},${r(Y + (py / 100) * h)}`)
      .join(' ');
    const dash = s.f === 1 ? ' stroke-dasharray="6 4"' : s.f === 2 ? ' stroke-dasharray="2 3"' : '';
    body =
      s.k === 'v'
        ? `<polygon points="${points}" ${look}/>`
        : (hit ? `<polyline points="${points}" fill="none" stroke="transparent" stroke-width="14"/>` : '') +
          `<polyline points="${points}" fill="none" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${dash}/>`;
  } else if (s.k === 'c') {
    const e = Math.min(h * 0.16, 12);
    body = `<path d="M${X} ${r(Y + e)}v${r(h - 2 * e)}a${w / 2} ${r(e)} 0 0 0 ${w} 0v${r(-(h - 2 * e))}" ${look}/><ellipse cx="${X + w / 2}" cy="${r(Y + e)}" rx="${w / 2}" ry="${r(e)}" ${look}/>`;
    ty += e / 2;
  } else if (s.k === 'n') {
    // A note, with a folded corner.
    const f = Math.min(14, w / 3, h / 3);
    body = `<path d="M${X} ${Y}h${r(w - f)}l${r(f)} ${r(f)}v${r(h - f)}h${-w}z" ${look}/><path d="M${r(X + w - f)} ${Y}v${r(f)}h${r(f)}" fill="none" stroke="${p.stroke}" stroke-width="2" stroke-linejoin="round"/>`;
  } else if (s.k === 't') body = hitBox;
  if (s.k === 'i') {
    const size = Math.max(8, Math.min(Math.abs(w), Math.abs(h)));
    return hitBox + glyphNamed(s.text, X + (w - size) / 2, Y + (h - size) / 2, size, p.stroke);
  }
  if (!s.text) return body;
  const halo = isLine(s.k) || s.k === 'w' ? ` stroke="${th.paper}" stroke-width="4" paint-order="stroke"` : '';
  const { icon, words, big, laid } = fitLabel(s, p.px);
  const fs = laid.px;
  const lh = fs * 1.25;
  const mark = big ? fs * big : 0;
  const wide = Math.max(...laid.lines.map((l) => textWidth(l.t, l.small ? fs * 0.8 : fs, l.strong)));
  // The icon and the words are aligned together.
  const al = s.k === 't' ? (s.al ?? 'l') : 'c';
  const both = wide + (mark ? mark + (words ? 6 : 0) : 0);
  const start = al === 'l' ? X + 4 : al === 'r' ? X + w - 4 - both : tx - both / 2;
  const textX = al === 'l' ? start + (mark ? mark + 6 : 0) : al === 'r' ? X + w - 4 : tx + (mark ? (mark + 6) / 2 : 0);
  const anchor = al === 'l' ? 'start' : al === 'r' ? 'end' : 'middle';
  const top = ty - ((laid.lines.length - 1) * lh) / 2;
  const out = laid.lines
    .map(
      (l, i) =>
        `<text x="${r(textX)}" text-anchor="${anchor}" y="${r(top + i * lh)}" dominant-baseline="middle" font-size="${r(l.small ? fs * 0.8 : fs)}"${l.strong ? ' font-weight="600"' : ''} fill="${p.text}"${l.small ? ' fill-opacity="0.75"' : ''}${halo}>${runsSvg(l.runs, l.small ? fs * 0.8 : fs)}</text>`,
    )
    .join('');
  return body + (mark ? glyphNamed(icon, start, ty - mark / 2, mark, p.text) : '') + out;
}

/** How a shape's words fit inside it: wrapped, then made smaller to 0.6 of their size, then cut with "…". */
export interface LabelFit {
  icon: string;
  words: string;
  /** The icon's size, or 0. */
  big: number;
  laid: { px: number; room: number; lines: { runs: Run[]; t: string; small: boolean; strong: boolean }[] };
  /** The scale the words are set at; 1 is their own size. */
  scale: number;
  /** Whether the last line was cut and ends in "…". */
  cut: boolean;
}

/** Fits a shape's words. shapeSvg draws the result and src/lint.ts checks it. `base` is the type's size. */
export function fitLabel(s: Shape, base: number = paint(s, INK, PAPER, SHADE).px): LabelFit {
  const { w, h } = s;
  // ":rocket Launch" is an icon and words. "Name | Role" is two lines; in a note or a text they look the same.
  const [icon, words] = iconOf(s.text);
  const parts = labelLines(words);
  const even = s.k === 'n' || s.k === 't';
  const plain = (runs: Run[]) => runs.map((x) => x.t).join('');
  // The width for words, less in a round or pointed shape.
  const inside = isLine(s.k) || s.k === 'w' ? Infinity : s.k === 'd' ? 0.55 : s.k === 'e' ? 0.72 : s.k === 'h' ? 0.8 : 1;
  const big = icon && iconNamed(icon) ? 1.35 : 0;
  type Line = { runs: Run[]; t: string; small: boolean; strong: boolean };
  const fit = (scale: number) => {
    const px = base * scale;
    const room = inside === Infinity ? Infinity : Math.max(24, w * inside - (s.k === 't' ? 8 : 16) - (big ? px * big + 6 : 0));
    const lines: Line[] = [];
    parts.forEach((part, i) => {
      const small = i > 0 && !even;
      const strong = !i && parts.length > 1 && !even;
      const text = plain(part);
      let from = 0;
      for (const line of room === Infinity ? [text] : wrapText(text, room, small ? px * 0.8 : px, strong || part.some((x) => x.b))) {
        const at = Math.max(from, text.indexOf(line, from));
        lines.push({ runs: sliceRuns(part, at, at + line.length), t: line, small, strong });
        from = at + line.length;
      }
    });
    return { px, lines, room };
  };
  let laid = fit(1);
  let cutShort = false;
  const tall = (l: typeof laid) => l.lines.length * l.px * 1.25;
  const height = isLine(s.k) || s.k === 't' || s.k === 'w' ? Infinity : h * (s.k === 'd' ? 0.6 : s.k === 'e' ? 0.8 : 1) - 6;
  for (let k = 0.9; tall(laid) > height && k >= 0.6; k -= 0.1) laid = fit(k);
  if (tall(laid) > height) {
    const keep = Math.max(1, Math.floor(height / (laid.px * 1.25)));
    const cut = laid.lines.slice(0, keep);
    const end = cut[keep - 1];
    const t = clip(end.t + '…', laid.room, end.small ? laid.px * 0.8 : laid.px, end.strong).replace(/……$/, '…');
    const n = t.endsWith('…') ? t.length - 1 : t.length;
    const runs = sliceRuns(end.runs, 0, n);
    const last = runs[runs.length - 1];
    cut[keep - 1] = { ...end, t, runs: [...runs, { ...(last ?? {}), t: t.slice(n) }] };
    laid = { ...laid, lines: cut };
    cutShort = true;
  }
  return { icon, words, big, laid, scale: laid.px / base, cut: cutShort };
}

/** One arrowhead per color. */
export const arrowDefs = (ink: string = INK) =>
  [['arrow', ink], ...Object.entries(COLORS).map(([c, hex]) => [`arrow-${c}`, hex])]
    .map(
      ([id, fill]) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${fill}"/></marker>`,
    )
    .join('');

/** The side of one repeat of a background tile, in px. */
export const TILE_SIDE = 64;

/**
 * The first `upTo` shapes as a page of any size, over a tile if there is one. The Diagram Maker and the Animator draw
 * through it too.
 */
export function shapesPage(shapes: Shape[], w = W, h = H, upTo = Infinity, tile: Tile | null = null): Page {
  const defs = `<defs>${arrowDefs()}${tile ? tilePattern(tile, 'tile', TILE_SIDE) : ''}</defs>`;
  const back = tile ? `<rect width="${w}" height="${h}" fill="url(#tile)"/>` : '';
  return { w, h, svg: `${defs}${back}<g>${shapes.map((s, i) => (i < upTo ? shapeSvg(s, shapes) : '')).join('')}</g>` };
}

/** The pixel grid as a 480 px picture. Each square is slightly wider than its cell, to hide the seams. */
function pixelPage(v: DrawView): Page {
  const n = v.pixels.n;
  const c = 480 / n;
  let svg = '';
  v.pixels.rows.forEach((row, y) => {
    for (let x = 0; x < n; x++) if (TILE_INKS[row[x]]) svg += rect(x * c, y * c, c + 0.5, c + 0.5, TILE_INKS[row[x]]);
  });
  const filled = v.pixels.rows.join('').replace(/\./g, '').length;
  return { w: 480, h: 480, svg, alt: v.alt || t('draw-pixel-art-n-by-n-filled-squares-filled', { n, filled }) };
}

/** A page cropped to a box. */
export const cropPage = (p: Page, x: number, y: number, w: number, h: number): Page =>
  x || y || w !== p.w || h !== p.h ? { ...p, w, h, svg: `<g transform="translate(${r(-x)} ${r(-y)})">${p.svg}</g>` } : p;

/** The box around the shapes with `pad` on each side, inside the canvas. The whole canvas when there are none. */
function shapesBox(shapes: Shape[], pad = 24): [number, number, number, number] {
  if (!shapes.length) return [0, 0, W, H];
  const boxes = shapes.map((s) => turnedBounds(s, shapes));
  const [x0, y0] = [Math.max(0, Math.min(...boxes.map((b) => b[0])) - pad), Math.max(0, Math.min(...boxes.map((b) => b[1])) - pad)];
  const [x1, y1] = [Math.min(W, Math.max(...boxes.map((b) => b[0] + b[2])) + pad), Math.min(H, Math.max(...boxes.map((b) => b[1] + b[3])) + pad)];
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, W, H];
}

/**
 * The drawing's page. A thumbnail is cropped to the shapes, so that a small drawing can be seen; one with a tile is
 * not cropped.
 */
export function drawingPage(doc: Doc, upTo = Infinity, thumb = false): Page {
  const v = readDrawing(doc);
  if (v.grid) return pixelPage(v);
  const page = { ...shapesPage(v.shapes, W, H, upTo, v.tile), alt: v.alt || describeDrawing(v.shapes) || t('draw-empty-drawing') };
  return thumb && !v.tile ? cropPage(page, ...shapesBox(v.shapes)) : page;
}

export const drawingToSvg = (doc: Doc) => '<?xml version="1.0" encoding="UTF-8"?>\n' + pageSvg(drawingPage(doc)) + '\n';
