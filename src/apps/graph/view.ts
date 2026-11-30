/**
 * A graph drawn, with no DOM: the grid, the axes with their ticks, numbers and titles, then the marks (fills at
 * the back, then lines and fits, then points and words). What def.ts builds its page and its SVG on; the editor
 * draws with the same functions, in the page's own colours, and puts its handles over them.
 */
import type { Page } from '../../kit/core/app.ts';
import { FAINT, INK, LINE, PAPER, pageSvg, r, xml } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import type { Doc } from '../../doc/index.ts';
import { COLORS, H, W, bezierAt, describeGraph, equationText, fitOf, frameOf, readGraph, splinePieces, stepOf, tickText, ticksOf, type Frame, type GraphView, type Mark, type Pt } from './model.ts';

export interface Theme {
  ink: string;
  paper: string;
  /** The grid's and the ticks' faint colour. */
  faint: string;
  /** The numbers' colour. */
  muted: string;
}
export const PRINT: Theme = { ink: INK, paper: PAPER, faint: LINE, muted: FAINT };

export const colorOf = (m: Mark, th: Theme) => (m.color ? COLORS[m.color] : th.ink);
const widthOf = (m: Mark) => (m.weight === 'thin' ? 1.25 : m.weight === 'thick' ? 4 : 2.25);
export const markerPx = (m: Mark) => (m.size === 'small' ? 3 : m.size === 'large' ? 7 : 4.5);
export const textPx = (m: Mark) => (m.size === 'small' ? 11 : m.size === 'large' ? 20 : 14);

/** A marker at (x, y), `s` its radius. */
function markerSvg(kind: Mark['marker'], x: number, y: number, s: number, color: string, paper: string): string {
  const [X, Y] = [r(x), r(y)];
  const solid = `fill="${color}"`;
  const hollow = `fill="${paper}" stroke="${color}" stroke-width="1.75"`;
  const pathOf = (pts: Pt[], look: string) => `<path d="M${pts.map(([a, b]) => `${r(a)} ${r(b)}`).join('L')}Z" ${look}/>`;
  switch (kind) {
    case 'ring':
      return `<circle cx="${X}" cy="${Y}" r="${r(s)}" ${hollow}/>`;
    case 'square':
      return `<rect x="${r(x - s * 0.9)}" y="${r(y - s * 0.9)}" width="${r(s * 1.8)}" height="${r(s * 1.8)}" ${solid}/>`;
    case 'triangle':
      return pathOf(
        [
          [x, y - s * 1.2],
          [x + s * 1.1, y + s * 0.8],
          [x - s * 1.1, y + s * 0.8],
        ],
        solid,
      );
    case 'diamond':
      return pathOf(
        [
          [x, y - s * 1.25],
          [x + s * 1.1, y],
          [x, y + s * 1.25],
          [x - s * 1.1, y],
        ],
        solid,
      );
    case 'x':
    case 'plus': {
      const d = kind === 'x' ? s * 0.95 : s * 1.25;
      const lines =
        kind === 'x' ? `M${r(x - d)} ${r(y - d)}L${r(x + d)} ${r(y + d)}M${r(x - d)} ${r(y + d)}L${r(x + d)} ${r(y - d)}` : `M${r(x - d)} ${Y}L${r(x + d)} ${Y}M${X} ${r(y - d)}L${X} ${r(y + d)}`;
      return `<path d="${lines}" stroke="${color}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
    }
    case 'star': {
      const pts: Pt[] = Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 ? s * 0.6 : s * 1.45;
        return [x + Math.cos(a) * k, y + Math.sin(a) * k];
      });
      return pathOf(pts, solid);
    }
    default:
      return `<circle cx="${X}" cy="${Y}" r="${r(s)}" ${solid}/>`;
  }
}

/** The path through points on the page: straight, or the smooth curve through them. */
export function pathThrough(px: Pt[], curve = false, closed = false): string {
  if (!px.length) return '';
  const head = `M${r(px[0][0])} ${r(px[0][1])}`;
  if (!curve || px.length < 3)
    return (
      head +
      px
        .slice(1)
        .map(([x, y]) => `L${r(x)} ${r(y)}`)
        .join('') +
      (closed ? 'Z' : '')
    );
  return (
    head +
    splinePieces(px)
      .map(([a, b, c]) => `C${r(a[0])} ${r(a[1])} ${r(b[0])} ${r(b[1])} ${r(c[0])} ${r(c[1])}`)
      .join('') +
    (closed ? 'Z' : '')
  );
}

/** The ends of a fit's line, as drawn: across its points' xs, sampled so a log axis bends it as it should. */
export function fitPoints(m: Mark, f: Frame): Pt[] {
  const fit = fitOf(m.pts);
  if (!fit) return [];
  const xs = m.pts.map((p) => p[0]);
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const n = 24;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / n;
    return f.px([x, fit.slope * x + fit.intercept]);
  });
}

/** An arrowhead at `tip`, pointing away from `from`. */
function arrowHead(tip: Pt, from: Pt, w: number, color: string): string {
  const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
  const l = 8 + w * 2;
  const s = 4 + w;
  const p = (d: number, side: number): Pt => [tip[0] - Math.cos(a) * d - Math.sin(a) * side, tip[1] - Math.sin(a) * d + Math.cos(a) * side];
  const [b, c] = [p(l, s), p(l, -s)];
  return `<path d="M${r(tip[0])} ${r(tip[1])}L${r(b[0])} ${r(b[1])}L${r(c[0])} ${r(c[1])}Z" fill="${color}"/>`;
}

/** The direction a curve leaves and reaches its ends, for the arrows (a point just inside each end). */
function nearEnds(px: Pt[], curve: boolean): [Pt, Pt] {
  if (!curve || px.length < 3) return [px[1], px[px.length - 2]];
  const pieces = splinePieces(px);
  const first = pieces[0];
  const last = pieces[pieces.length - 1];
  const before = pieces.length > 1 ? pieces[pieces.length - 2][2] : px[0];
  return [bezierAt(px[0], first[0], first[1], first[2], 0.08), bezierAt(before, last[0], last[1], last[2], 0.92)];
}

const dashOf = (m: Mark) =>
  m.dash === 'dashed' ? ` stroke-dasharray="${r(widthOf(m) * 3.5)} ${r(widthOf(m) * 2.5)}"` : m.dash === 'dotted' ? ` stroke-dasharray="0.1 ${r(widthOf(m) * 2.4)}" stroke-linecap="round"` : '';

/** Words at a place: a halo of the paper behind them, so a line under them does not cut them. */
function words(x: number, y: number, s: string, px: number, color: string, paper: string, anchor: 'start' | 'middle' | 'end' = 'start', extra = ''): string {
  return s
    ? `<text x="${r(x)}" y="${r(y)}" font-size="${px}" fill="${color}" stroke="${paper}" stroke-width="3" stroke-linejoin="round" paint-order="stroke"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${extra} xml:space="preserve">${xml(s)}</text>`
    : '';
}

/** Where a point's label goes, by its place: right is the default. */
function labelAt(m: Mark, p: Pt): [number, number, 'start' | 'middle' | 'end'] {
  const d = markerPx(m) + 5;
  return m.place === 'above'
    ? [p[0], p[1] - d - 2, 'middle']
    : m.place === 'below'
      ? [p[0], p[1] + d + 11, 'middle']
      : m.place === 'left'
        ? [p[0] - d, p[1] + 5, 'end']
        : [p[0] + d, p[1] + 5, 'start'];
}

/** One mark as SVG on the page through this frame. */
export function markSvg(m: Mark, f: Frame, th: Theme = PRINT): string {
  const color = colorOf(m, th);
  const px = m.pts.map(f.px);
  const w = widthOf(m);
  if (m.k === 'fill')
    return `<path d="${pathThrough(px, false, true)}" fill="${color}" fill-opacity="${m.color ? 0.28 : 0.16}" stroke="none"/>${m.text ? words(...centroid(px), m.text, 14, color, th.paper, 'middle') : ''}`;
  if (m.k === 'text') return words(px[0][0], px[0][1] + textPx(m) * 0.35, m.text, textPx(m), color, th.paper, 'middle');
  if (m.k === 'point') {
    const dots = px.map(([x, y]) => markerSvg(m.marker, x, y, markerPx(m), color, th.paper)).join('');
    if (!m.text) return dots;
    const [lx, ly, anchor] = labelAt(m, px[px.length - 1]);
    return dots + words(lx, ly, m.text, 13, color, th.paper, anchor);
  }
  const line = m.k === 'fit' ? fitPoints(m, f) : px;
  if (line.length < 2) return '';
  const curve = m.k === 'line' && !!m.curve;
  let out = `<path d="${pathThrough(line, curve)}" fill="none" stroke="${color}" stroke-width="${r(w)}" stroke-linejoin="round"${m.dash === 'dotted' ? '' : ' stroke-linecap="round"'}${dashOf(m)}/>`;
  if (m.arrow) {
    const [a, b] = nearEnds(line, curve);
    if (m.arrow !== '->') out += arrowHead(line[0], a, w, color);
    if (m.arrow !== '<-') out += arrowHead(line[line.length - 1], b, w, color);
  }
  if (m.dots) out += px.map(([x, y]) => markerSvg(m.marker, x, y, markerPx(m), color, th.paper)).join('');
  const fit = m.k === 'fit' ? fitOf(m.pts) : null;
  const said = [m.text, m.equation && fit ? equationText(fit) : ''].filter(Boolean).join('  ');
  if (said) {
    const end = line[line.length - 1];
    const before = line[line.length - 2];
    const up = end[1] <= before[1];
    out += words(end[0] - 4, end[1] + (up ? -10 : 18), said, 13, color, th.paper, 'end');
  }
  return out;
}
const centroid = (px: Pt[]): [number, number] => [px.reduce((s, p) => s + p[0], 0) / px.length, px.reduce((s, p) => s + p[1], 0) / px.length + 5];

/** Where the axes cross: the bottom and the left edge, or zero where it is in range (`axes: origin`). */
export function crossing(v: GraphView, f: Frame): Pt {
  const { box } = f;
  let [x, y] = [box.x, box.y + box.h];
  if (v.axes === 'origin') {
    if (!v.x.log && v.x.min < 0 && v.x.max > 0) x = f.px([0, 1])[0];
    if (!v.y.log && v.y.min < 0 && v.y.max > 0) y = f.px([1, 0])[1];
  }
  return [x, y];
}

/** The grid, the axes, their ticks and numbers, and their titles. */
export function axesSvg(v: GraphView, f: Frame, th: Theme = PRINT): string {
  const { box } = f;
  const xt = ticksOf(v.x);
  const yt = ticksOf(v.y);
  const [cx, cy] = crossing(v, f);
  let out = '';
  if (v.grid) {
    const lines = [
      ...xt.map((x) => f.px([x, v.y.min])[0]).map((x) => `M${r(x)} ${r(box.y)}V${r(box.y + box.h)}`),
      ...yt.map((y) => f.px([v.x.min, y])[1]).map((y) => `M${r(box.x)} ${r(y)}H${r(box.x + box.w)}`),
    ];
    out += `<path d="${lines.join('')}" stroke="${th.faint}" stroke-width="1" fill="none"/>`;
  }
  if (v.axes !== 'none') {
    out += `<path d="M${r(box.x)} ${r(cy)}H${r(box.x + box.w)}M${r(cx)} ${r(box.y)}V${r(box.y + box.h)}" stroke="${th.ink}" stroke-width="1.5" fill="none" stroke-linecap="square"/>`;
    const xs = stepOf(v.x);
    const ys = stepOf(v.y);
    const ticks: string[] = [];
    for (const x of xt) {
      const X = f.px([x, 1])[0];
      ticks.push(`M${r(X)} ${r(cy)}v5`);
      // At the crossing, zero is said once (by the y axis) or not at all.
      if (v.axes === 'origin' && Math.abs(X - cx) < 0.5 && x === 0 && cx > box.x) continue;
      out += `<text x="${r(X)}" y="${r(cy + 19)}" font-size="12" fill="${th.muted}" text-anchor="middle">${xml(tickText(x, xs, v.x.log))}</text>`;
    }
    for (const y of yt) {
      const Y = f.px([1, y])[1];
      ticks.push(`M${r(cx)} ${r(Y)}h-5`);
      if (v.axes === 'origin' && Math.abs(Y - cy) < 0.5 && y === 0 && cy < box.y + box.h) continue;
      out += `<text x="${r(cx - 9)}" y="${r(Y + 4)}" font-size="12" fill="${th.muted}" text-anchor="end">${xml(tickText(y, ys, v.y.log))}</text>`;
    }
    out += `<path d="${ticks.join('')}" stroke="${th.ink}" stroke-width="1.25" fill="none"/>`;
  }
  if (v.x.title) out += `<text x="${r(box.x + box.w / 2)}" y="${r(box.y + box.h + 44)}" font-size="14" font-weight="600" fill="${th.ink}" text-anchor="middle">${xml(v.x.title)}</text>`;
  if (v.y.title)
    out += `<text transform="translate(${r(box.x - 48)} ${r(box.y + box.h / 2)}) rotate(-90)" font-size="14" font-weight="600" fill="${th.ink}" text-anchor="middle">${xml(v.y.title)}</text>`;
  return out;
}

/** The marks, back to front: fills, then lines and fits, then points and words, each in the order written. Out of the plot they are cut off. */
function marksSvg(v: GraphView, f: Frame, th: Theme = PRINT, clipId = 'graph-plot'): string {
  const { box } = f;
  const pad = 8;
  const order = (m: Mark) => (m.k === 'fill' ? 0 : m.k === 'line' || m.k === 'fit' ? 1 : 2);
  const sorted = [0, 1, 2].flatMap((o) => v.marks.filter((m) => order(m) === o));
  const clip = `<clipPath id="${clipId}"><rect x="${r(box.x - pad)}" y="${r(box.y - pad)}" width="${r(box.w + 2 * pad)}" height="${r(box.h + 2 * pad)}"/></clipPath>`;
  return `<defs>${clip}</defs><g clip-path="url(#${clipId})">${sorted.map((m) => markSvg(m, f, th)).join('')}</g>`;
}

/** The graph's one page. */
export function graphPage(doc: Doc, w = W, h = H): Page {
  const v = readGraph(doc);
  const f = frameOf(v, w, h);
  return { w, h, svg: axesSvg(v, f) + marksSvg(v, f), alt: v.alt || describeGraph(v) || t('graph-empty-graph') };
}

export const graphToSvg = (doc: Doc) => '<?xml version="1.0" encoding="UTF-8"?>\n' + pageSvg(graphPage(doc)) + '\n';
