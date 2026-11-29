/**
 * The Graph Sketcher's document and its geometry, with no DOM. A remake for the web of GraphSketcher (Robin Stewart,
 * 2007; OmniGraphSketcher, The Omni Group, 2010; open source under the Omni Source License 2007, MIT-style, 2014):
 * a graph sketched by hand or plotted from numbers, on axes that scale themselves. The document is the kernel's: the
 * axes in the head, a table with a row per mark, every place in the graph's own numbers (not the page's):
 *
 *   ---
 *   title: Supply and demand
 *   x: Quantity
 *   y: Price
 *   x-range: 0 10
 *   y-range: 0 10
 *   ---
 *   Kind | Points | Style | Label
 *   --- | --- | --- | ---
 *   line | 1,9 5,5 9,1 | blue curve | Demand
 *   line | 1,1 9,9 | red | Supply
 *   point | 5,5 | | Equilibrium
 *
 * The head: `x` and `y` are the axes' titles; `x-range` and `y-range` two numbers each (absent: the range fits the
 * marks, as GraphSketcher's Scale to Fit does, enclosing them in whole ticks and taking in zero when it is near);
 * `x-scale` and `y-scale` `log` for a logarithmic axis; `x-step` and `y-step` the spacing of the ticks (absent: a
 * round one, chosen); `grid: yes` draws the grid; `axes: origin` puts the axes through zero where it is in range
 * (absent: along the bottom and the left edge), `axes: none` hides them; `alt` what the graph shows, in words.
 *
 * Kinds: `point` (one or more markers sharing a style; a series' label sits by its last), `line` (through its
 * points, straight or `curve`d), `fill` (the area inside its points), `text` (its label, at its one point), and
 * `fit` (the least-squares line through its points: the points stay, the line is drawn across them). Points are
 * `x,y` pairs with spaces between. Style is words in any order, written in this one: a colour (red, orange, green,
 * blue, purple; ink when none), a marker (dot is the default; ring, square, triangle, diamond, x, plus, star),
 * small or large, thin or thick, curve, dashed or dotted, an arrow (`->`, `<-`, `<->`), `dots` (a line's points
 * drawn as markers too), `equation` (a fit's equation by its line), and where a point's label sits (above, below,
 * left; right is the default).
 *
 * The marks share their points as GraphSketcher's vertices are shared: points at the same place move together, so a
 * line drawn from a point stays on it. Every command here is pure: the document and what to do, the `Op[]` that does it.
 */
import { apply, columnsOf, plainText, type Column, type Doc, type Op, type TableBlock, type TextNode } from '../../doc/index.ts';
import { t } from '../../kit/core/i18n.ts';

/** The page, in px. */
export const W = 640;
export const H = 400;
/** The plot inside it: room on the left and below for the numbers and the titles. */
const PLOT = { left: 64, right: 24, top: 24, bottom: 52 };

export const KINDS = ['point', 'line', 'fill', 'text', 'fit'] as const;
export type Kind = (typeof KINDS)[number];
export const COLORS = { red: '#b3261e', orange: '#d55e00', green: '#009e73', blue: '#0072b2', purple: '#a05ca8' } as const;
export type Color = keyof typeof COLORS;
export const MARKERS = ['dot', 'ring', 'square', 'triangle', 'diamond', 'x', 'plus', 'star'] as const;
export type Marker = (typeof MARKERS)[number];
export type Arrow = '->' | '<-' | '<->';
export type Dash = 'dashed' | 'dotted';
export type Place = 'above' | 'below' | 'left';

export type Pt = [number, number];

export interface Mark {
  k: Kind;
  pts: Pt[];
  text: string;
  color?: Color;
  /** A point's marker; absent for a dot. */
  marker?: Marker;
  /** A marker's or a text's size: absent for the middle one. */
  size?: 'small' | 'large';
  /** A line's weight: absent for the middle one. */
  weight?: 'thin' | 'thick';
  curve?: true;
  dash?: Dash;
  arrow?: Arrow;
  /** A line's points drawn as markers too. */
  dots?: true;
  /** A fit's equation drawn by its line. */
  equation?: true;
  /** Where a point's label sits; absent for the right. */
  place?: Place;
}

export interface Axis {
  title: string;
  min: number;
  max: number;
  /** The range as written in the head (false: fitted to the marks). */
  fixed: boolean;
  log: boolean;
  /** The ticks' spacing as written, 0 for a chosen one. */
  step: number;
}

export interface GraphView {
  /** The table of marks, -1 while there is none. */
  at: number;
  marks: Mark[];
  /** The row of each mark (a row that is no mark is skipped and left alone). */
  rows: number[];
  cols: Cols;
  x: Axis;
  y: Axis;
  grid: boolean;
  axes: 'edge' | 'origin' | 'none';
  alt: string;
}

/* ---------- numbers ---------- */

/** A number as the document writes it: at most six significant digits, no trailing zeros, no "-0". */
export function num(n: number): string {
  if (!isFinite(n)) return '0';
  if (Math.abs(n) < 1e-12) return '0';
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-6) return (+n.toPrecision(6)).toExponential().replace('e+', 'e');
  return String(+n.toPrecision(6));
}
/** A number as an axis labels it: as few digits as the step needs. */
export function tickText(v: number, step: number, log = false): string {
  if (Math.abs(v) < 1e-12) return '0';
  if (log || Math.abs(v) >= 1e7 || Math.abs(v) < 1e-4) {
    const p = Math.round(Math.log10(Math.abs(v)));
    if (Math.abs(v - Math.sign(v) * 10 ** p) < 1e-9 * Math.abs(v) && (Math.abs(p) >= 4 || log))
      return Math.abs(p) < 4 ? num(v) : `${v < 0 ? '-' : ''}10${String(p).replace(/./g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)])}`;
  }
  const digits = Math.max(0, Math.min(10, -Math.floor(Math.log10(step) + 1e-9)));
  return Number(v.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits, useGrouping: false });
}

/* ---------- reading ---------- */

const FIELDS = ['kind', 'points', 'style', 'label'] as const;
type Field = (typeof FIELDS)[number];
const NAMES: Record<Field, string> = { kind: 'Kind', points: 'Points', style: 'Style', label: 'Label' };
const PATTERNS: Record<Field, RegExp> = { kind: /^kind$/, points: /^(points?|at|xy|data)$/, style: /^(style|look)$/, label: /^(label|text|name)$/ };
export type Cols = Record<Field, number>;
const colsOf = (table: { cols: Column[] }): Cols => Object.fromEntries(FIELDS.map((f, i) => [f, columnsOf(table, ...FIELDS.map((g) => PATTERNS[g]))[i]])) as Cols;
const NONE: Cols = { kind: -1, points: -1, style: -1, label: -1 };

/** Kinds by other names, for a table written by hand. */
const NAMED: Record<string, Kind> = {
  p: 'point',
  points: 'point',
  dot: 'point',
  scatter: 'point',
  l: 'line',
  curve: 'line',
  f: 'fill',
  area: 'fill',
  t: 'text',
  label: 'text',
  r: 'fit',
  regression: 'fit',
  trend: 'fit',
  'best fit': 'fit',
};

/** The points in a cell: "1,2 3,4", read leniently ("(1, 2); (3, 4)" too). */
export function ptsOf(text: string): Pt[] {
  const nums = (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  const out: Pt[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  return out;
}
export const ptsText = (pts: Pt[]) => pts.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');

/** A style cell read: its words, any order, any case; the ones it does not know are let go. */
export function styleOf(text: string, k: Kind): Partial<Mark> {
  const s: Partial<Mark> = {};
  for (const w of text
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean)) {
    if (w in COLORS) s.color = w as Color;
    else if ((MARKERS as readonly string[]).includes(w)) s.marker = w === 'dot' ? undefined : (w as Marker);
    else if (w === 'circle') s.marker = 'ring';
    else if (w === 'small' || w === 'large') s.size = w;
    else if (w === 'thin' || w === 'thick') s.weight = w;
    else if (w === 'curve' || w === 'curved' || w === 'smooth') s.curve = true;
    else if (w === 'dashed' || w === 'dotted') s.dash = w;
    else if (w === '->' || w === '<-' || w === '<->') s.arrow = w;
    else if (w === 'dots' || w === 'markers') s.dots = true;
    else if (w === 'equation') s.equation = true;
    else if (w === 'above' || w === 'below' || w === 'left') s.place = w;
  }
  // What a kind cannot show is not kept.
  if (k !== 'point' && !(k === 'line' && s.dots)) delete s.marker;
  if (k === 'text' || k === 'point') (delete s.curve, delete s.dash, delete s.arrow, delete s.weight);
  if (k !== 'line') (delete s.dots, k !== 'fit' && delete s.arrow);
  if (k !== 'fit') delete s.equation;
  if (k !== 'point') delete s.place;
  if (k === 'fill') (delete s.curve, delete s.arrow, delete s.size);
  if (k === 'fit') (delete s.curve, delete s.size, delete s.arrow);
  return s;
}
/** A mark's style as written: its words in one order. */
export function styleText(m: Mark): string {
  const s = styleOf([m.color, m.marker, m.size, m.weight, m.curve && 'curve', m.dash, m.arrow, m.dots && 'dots', m.equation && 'equation', m.place].filter(Boolean).join(' '), m.k);
  return [s.color, s.marker, s.size, s.weight, s.curve && 'curve', s.dash, s.arrow, s.dots && 'dots', s.equation && 'equation', s.place].filter(Boolean).join(' ');
}

/** A row as a mark; null for a row that is none (or has no point to be at). */
function rowMark(row: string[], cols: Cols): Mark | null {
  const get = (f: Field) => (cols[f] >= 0 ? (row[cols[f]] ?? '').trim() : '');
  const word = get('kind').toLowerCase();
  const k = ((KINDS as readonly string[]).includes(word) ? word : NAMED[word]) as Kind | undefined;
  if (!k) return null;
  const pts = ptsOf(get('points'));
  if (!pts.length) return null;
  const style = styleOf(get('style') + (word === 'curve' ? ' curve' : ''), k);
  return { k, pts: k === 'text' ? pts.slice(0, 1) : pts, text: get('label'), ...style };
}

const marksAt = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table' && b.cols.some((c) => /^kind$/i.test(c.name.trim())));

/** Two numbers from "0 10", "0..10", "0 to 10", "0, 10". */
function rangeOf(text: string | undefined): [number, number] | null {
  const n = (text ?? '').match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
  return n.length >= 2 && isFinite(n[0]) && isFinite(n[1]) && n[0] !== n[1] ? [Math.min(n[0], n[1]), Math.max(n[0], n[1])] : null;
}

export function readGraph(doc: Doc): GraphView {
  const at = marksAt(doc);
  const b = at >= 0 ? (doc.blocks[at] as TableBlock) : null;
  const cols = b ? colsOf(b) : NONE;
  const marks: Mark[] = [];
  const rows: number[] = [];
  b?.rows.forEach((row, r) => {
    const m = rowMark(row, cols);
    if (m) (marks.push(m), rows.push(r));
  });
  const h = doc.head;
  const yes = (v: string | undefined) => /^(yes|on|true|1|both|x|y)$/i.test((v ?? '').trim());
  const axes = /^(origin|zero|cross)$/i.test(h.axes ?? '') ? 'origin' : /^(none|no|off|hidden)$/i.test(h.axes ?? '') ? 'none' : 'edge';
  const x = axisOf(
    h['x'],
    h['x-range'],
    h['x-scale'],
    h['x-step'],
    marks.flatMap((m) => m.pts.map((p) => p[0])),
  );
  const y = axisOf(
    h['y'],
    h['y-range'],
    h['y-scale'],
    h['y-step'],
    marks.flatMap((m) => m.pts.map((p) => p[1])),
  );
  return { at, marks, rows, cols, x, y, grid: yes(h.grid), axes, alt: h.alt ?? '' };
}

/** An axis from its head keys, fitted to these values where no range is written. */
function axisOf(title: string | undefined, range: string | undefined, scale: string | undefined, step: string | undefined, values: number[]): Axis {
  let log = /^(log|logarithmic|log10)$/i.test((scale ?? '').trim());
  const r = rangeOf(range);
  const s = Math.abs(parseFloat(step ?? '')) || 0;
  if (log && r && r[0] <= 0) log = false;
  if (r) return { title: title ?? '', min: r[0], max: r[1], fixed: true, log, step: s };
  const [min, max] = fitRange(values, log);
  return { title: title ?? '', min, max, fixed: false, log, step: s };
}

/* ---------- the axes' arithmetic ---------- */

/** The share of the range under which a range near zero takes zero in (GraphSketcher's 38%). */
const NEAR_ZERO = 0.38;

/** A round spacing for ticks across this range: 1, 2 or 5 times a power of ten, five to ten ticks or so. */
export function autoStep(min: number, max: number): number {
  const range = Math.abs(max - min) || 1;
  const base = 10 ** Math.floor(Math.log10(range));
  const n = range / base; // 1 to 10
  return n < 1.5 ? base / 5 : n < 3.5 ? base / 2 : n < 7.5 ? base : base * 2;
}

/** The range that holds these values in whole ticks, from zero where zero is near; 0 to 10 for none. */
export function fitRange(values: number[], log = false): [number, number] {
  const vs = values.filter((v) => isFinite(v) && (!log || v > 0));
  if (!vs.length) return log ? [1, 1000] : [0, 10];
  let lo = Math.min(...vs);
  let hi = Math.max(...vs);
  if (log) {
    const a = 10 ** Math.floor(Math.log10(lo) + 1e-9);
    const b = 10 ** Math.ceil(Math.log10(hi) - 1e-9);
    return a === b ? [a, a * 10] : [a, b];
  }
  if (lo === hi) [lo, hi] = lo > 0 ? [0, lo] : lo < 0 ? [lo, 0] : [0, 10];
  if (lo >= 0 && lo / (hi - lo) < NEAR_ZERO) lo = 0;
  if (hi <= 0 && hi / (hi - lo) > -NEAR_ZERO) hi = 0;
  const step = autoStep(lo, hi);
  const a = Math.floor(lo / step + 1e-9) * step;
  const b = Math.ceil(hi / step - 1e-9) * step;
  return a === b ? [a, a + step] : [clean(a), clean(b)];
}
/** A sum's float noise taken off (0.30000000000000004 is 0.3). */
const clean = (n: number) => +n.toPrecision(12);

/** The spacing the axis's ticks are drawn at: as written, if it leaves between one and two hundred of them. */
export function stepOf(a: Axis): number {
  if (a.log) return 1;
  const range = a.max - a.min;
  if (a.step && range / a.step >= 1 && range / a.step <= 200) return a.step;
  return autoStep(a.min, a.max);
}

/** The values the axis has a tick at; on a log axis every power of ten (and its 2 and 5 where there are few). */
export function ticksOf(a: Axis): number[] {
  if (a.log) {
    const lo = Math.floor(Math.log10(a.min) - 1e-9);
    const hi = Math.ceil(Math.log10(a.max) + 1e-9);
    const few = hi - lo <= 2;
    const out: number[] = [];
    for (let p = lo; p <= hi; p++) for (const m of few ? [1, 2, 5] : [1]) out.push(clean(m * 10 ** p));
    return out.filter((v) => v >= a.min * (1 - 1e-9) && v <= a.max * (1 + 1e-9));
  }
  const step = stepOf(a);
  const out: number[] = [];
  for (let i = Math.ceil(a.min / step - 1e-9); i * step <= a.max + step * 1e-9 && out.length <= 200; i++) out.push(clean(i * step));
  return out;
}

/** Where a value falls along an axis, 0 at its min to 1 at its max (a log axis by its logarithm). */
export function fraction(a: Axis, v: number): number {
  if (a.log) return (Math.log10(Math.max(v, 1e-300)) - Math.log10(a.min)) / (Math.log10(a.max) - Math.log10(a.min));
  return (v - a.min) / (a.max - a.min);
}
/** The value at a fraction of the axis: fraction()'s inverse. */
function valueAt(a: Axis, f: number): number {
  if (a.log) return 10 ** (Math.log10(a.min) + f * (Math.log10(a.max) - Math.log10(a.min)));
  return a.min + f * (a.max - a.min);
}

/** The plot's box on a page of this size. */
const plotBox = (w = W, h = H) => ({ x: PLOT.left, y: PLOT.top, w: w - PLOT.left - PLOT.right, h: h - PLOT.top - PLOT.bottom });

/** The graph's numbers to the page's px and back. */
export interface Frame {
  px(p: Pt): Pt;
  data(p: Pt): Pt;
  box: { x: number; y: number; w: number; h: number };
}
export function frameOf(v: Pick<GraphView, 'x' | 'y'>, w = W, h = H): Frame {
  const box = plotBox(w, h);
  return {
    box,
    px: ([x, y]) => [box.x + fraction(v.x, x) * box.w, box.y + (1 - fraction(v.y, y)) * box.h],
    data: ([px, py]) => [valueAt(v.x, (px - box.x) / box.w), valueAt(v.y, 1 - (py - box.y) / box.h)],
  };
}

/** A value put on the nearest step of the axis's ticks cut in `parts` (a log axis: on one of 1, 2 … 9 times a power of ten). */
export function snapValue(a: Axis, v: number, parts = 2): number {
  if (a.log) {
    if (v <= 0) return a.min;
    const p = 10 ** Math.floor(Math.log10(v));
    return clean(Math.max(1, Math.min(10, Math.round(v / p))) * p);
  }
  const s = stepOf(a) / parts;
  return clean(Math.round(v / s) * s);
}

/* ---------- curves and fits ---------- */

/**
 * The cubic Bézier pieces of the smooth curve through these points, as GraphSketcher draws a curved line: it passes
 * through every point, in order. A centripetal Catmull–Rom spline, so points close together (a line drawn by hand)
 * make no loop or kink, the ends' neighbours reflected. Each piece is [c1, c2, end], beginning where the one before ended.
 */
export function splinePieces(p: Pt[]): [Pt, Pt, Pt][] {
  const n = p.length - 1;
  if (n < 1) return [];
  if (n === 1) return [[p[0], p[1], p[1]]];
  const at = (i: number): Pt => (i < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : i > n ? [2 * p[n][0] - p[n - 1][0], 2 * p[n][1] - p[n - 1][1]] : p[i]);
  const gap = (a: Pt, b: Pt) => Math.max(1e-9, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  return Array.from({ length: n }, (_, i) => {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const [d1, d2, d3] = [gap(p0, p1), gap(p1, p2), gap(p2, p3)];
    const c1 = [0, 1].map((k) => (d1 * d1 * p2[k] - d2 * d2 * p0[k] + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1[k]) / (3 * d1 * (d1 + d2))) as Pt;
    const c2 = [0, 1].map((k) => (d3 * d3 * p1[k] - d2 * d2 * p3[k] + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2[k]) / (3 * d3 * (d3 + d2))) as Pt;
    return [c1, c2, p2];
  });
}

/** A point along a cubic Bézier at time u. */
export const bezierAt = (a: Pt, b: Pt, c: Pt, d: Pt, u: number): Pt => {
  const v = 1 - u;
  return [v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1]];
};

/** The least-squares line through points: y = slope × x + intercept, and r² how well it fits (1 for a perfect line). Null for fewer than two different xs. */
export function fitOf(pts: Pt[]): { slope: number; intercept: number; r2: number } | null {
  const n = pts.length;
  if (n < 2) return null;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}
/** A fit's equation as a person reads it: "y = 1.5x + 2". */
export function equationText(f: { slope: number; intercept: number }): string {
  const s = num(+f.slope.toPrecision(3));
  const b = +f.intercept.toPrecision(3);
  return `y = ${s === '1' ? '' : s === '-1' ? '-' : s}x${b ? ` ${b < 0 ? '−' : '+'} ${num(Math.abs(b))}` : ''}`.replace(/^y = 0x/, 'y = 0');
}

/**
 * A stroke drawn by hand made a few points, as GraphSketcher's freehand tool makes a curve of a scribble: the
 * Ramer–Douglas–Peucker simplification at `tolerance` px, so the curve through what is left keeps the stroke's shape.
 */
export function simplify(pts: Pt[], tolerance = 6): Pt[] {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1;
    let most = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = segDist(pts[i], pts[a], pts[b]);
      if (d > most) ((most = d), (far = i));
    }
    if (far >= 0) ((keep[far] = 1), stack.push([a, far], [far, b]));
  }
  // Points bunched together (a hand that slowed) are one: the curve through them would kink.
  const kept = pts.filter((_, i) => keep[i]);
  const out = [kept[0]];
  for (let i = 1; i < kept.length - 1; i++) if (Math.hypot(kept[i][0] - out[out.length - 1][0], kept[i][1] - out[out.length - 1][1]) >= tolerance * 4) out.push(kept[i]);
  if (out.length > 1 && Math.hypot(kept[kept.length - 1][0] - out[out.length - 1][0], kept[kept.length - 1][1] - out[out.length - 1][1]) < tolerance * 4) out.pop();
  out.push(kept[kept.length - 1]);
  return out;
}
/** How far p is from the segment a–b. */
export function segDist(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = dx * dx + dy * dy;
  const u = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - (a[0] + u * dx), p[1] - (a[1] + u * dy));
}

/* ---------- numbers pasted in ---------- */

/**
 * Rows of numbers pasted or typed (a sheet's columns, a CSV, lines of "x y") as series: the first column the x's, each
 * other column a series of its own; one column alone is y's at x = 1, 2, 3. A first row of words names the series.
 * Null when there are not two rows of numbers.
 */
export function seriesOf(text: string): { names: string[]; series: Pt[][] } | null {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const split = (l: string) =>
    (l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : l.includes(',') && !/\d,\d{3}\b/.test(l) ? l.split(',') : l.split(/\s+/)).map((c) => c.trim().replace(/^\|+|\|+$/g, ''));
  let rows = lines.map(split).map((r) => r.filter((c) => c !== ''));
  rows = rows.filter((r) => !r.every((c) => /^:?-+:?$/.test(c)));
  const numeric = (c: string) => /^[-+]?[$€£¥]?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/i.test(c.replace(/\s/g, ''));
  const toNum = (c: string) => parseFloat(c.replace(/[$€£¥,%\s]/g, ''));
  let names: string[] = [];
  if (rows.length && !rows[0].every(numeric)) names = rows.shift()!;
  const data = rows.filter((r) => r.length && r.every(numeric)).map((r) => r.map(toNum));
  if (data.length < 2) return null;
  const width = Math.max(...data.map((r) => r.length));
  if (width === 1) return { names: names.slice(0, 1), series: [data.map((r, i) => [i + 1, r[0]] as Pt)] };
  const series: Pt[][] = [];
  for (let c = 1; c < width; c++) series.push(data.filter((r) => r.length > c).map((r) => [r[0], r[c]] as Pt));
  return { names: names.slice(1), series };
}

/* ---------- editing ---------- */

const ORDER: Color[] = ['blue', 'orange', 'green', 'purple', 'red'];

/** A mark's cells, by field. */
const markCells = (m: Mark): Record<Field, string> => ({ kind: m.k, points: ptsText(m.pts), style: styleText(m), label: m.text.replace(/\n/g, ' ') });

/** The table a graph is born with: the four columns, these rows. */
export const marksTable = (marks: Mark[]): TableBlock => ({
  k: 'table',
  cols: FIELDS.map((f) => ({ name: NAMES[f], type: 'text' as const })),
  rows: marks.map((m) => FIELDS.map((f) => markCells(m)[f])),
});

/** Ops collected against the document they leave, so each is written for the one before it. */
class Builder {
  ops: Op[] = [];
  doc: Doc;
  constructor(doc: Doc) {
    this.doc = doc;
  }
  push(...ops: Op[]) {
    for (const op of ops) ((this.doc = apply(this.doc, op)), this.ops.push(op));
    return this;
  }
  get view() {
    return readGraph(this.doc);
  }
}

/** The table there, with every column a mark needs: born where there is none, a missing column added. */
function ensure(b: Builder): Builder {
  let v = b.view;
  if (v.at < 0) return b.push({ op: 'splice', at: b.doc.blocks.length, n: 0, blocks: [marksTable([])] });
  for (const f of FIELDS) {
    v = b.view;
    if (v.cols[f] >= 0) continue;
    const table = b.doc.blocks[v.at] as TableBlock;
    b.push({ op: 'cols', at: v.at, c: table.cols.length, n: 1, cols: [{ name: NAMES[f], type: 'text' }] });
  }
  return b;
}
const rowOf = (b: Builder, m: Mark): string[] => {
  const v = b.view;
  const table = b.doc.blocks[v.at] as TableBlock;
  const row = table.cols.map(() => '');
  const cells = markCells(m);
  for (const f of FIELDS) if (v.cols[f] >= 0) row[v.cols[f]] = cells[f];
  return row;
};

/** Marks added at the end (the top of the stack). */
export function addMarks(doc: Doc, marks: Mark[]): Op[] {
  if (!marks.length) return [];
  const b = ensure(new Builder(doc));
  const table = b.doc.blocks[b.view.at] as TableBlock;
  return b.push({ op: 'rows', at: b.view.at, r: table.rows.length, n: marks.length, rows: marks.map((m) => rowOf(b, m)) }).ops;
}
export const addMark = (doc: Doc, m: Mark): Op[] => addMarks(doc, [m]);

/** Marks changed, each to what it is given: the cells of their rows that differ. */
export function setMarks(doc: Doc, changes: [number, Mark][]): Op[] {
  const b = ensure(new Builder(doc));
  for (const [i, m] of changes) {
    const v = b.view;
    if (!v.marks[i]) continue;
    const r = v.rows[i];
    const row = (b.doc.blocks[v.at] as TableBlock).rows[r];
    const want = rowOf(b, m);
    for (let c = 0; c < want.length; c++) if ((row[c] ?? '') !== want[c] && FIELDS.some((f) => v.cols[f] === c)) b.push({ op: 'cells', at: v.at, r, c, values: [[want[c]]] });
  }
  return b.ops;
}
/** Marks changed in part: each a patch on what it is (a key given as undefined takes that word of its style away). */
export function patchMarks(doc: Doc, picked: number[], patch: Partial<Mark>): Op[] {
  const v = readGraph(doc);
  return setMarks(
    doc,
    picked.filter((i) => v.marks[i]).map((i) => [i, { ...v.marks[i], ...patch }]),
  );
}

/** Marks taken out, from the last, so every row number still holds. */
export function removeMarks(doc: Doc, picked: number[]): Op[] {
  const v = readGraph(doc);
  const b = new Builder(doc);
  for (const i of [...new Set(picked)].filter((i) => v.marks[i]).sort((a, c) => c - a)) b.push({ op: 'rows', at: v.at, r: v.rows[i], n: 1 });
  return b.ops;
}

/** Marks brought to the top of the stack (`front`) or sent to the bottom; their order among themselves kept. */
export function restack(doc: Doc, picked: number[], front: boolean): { ops: Op[]; now: number[] } {
  const v = readGraph(doc);
  const pick = [...new Set(picked)].filter((i) => v.marks[i]).sort((a, c) => a - c);
  if (!pick.length) return { ops: [], now: [] };
  const moved = pick.map((i) => v.marks[i]);
  const ops = removeMarks(doc, pick);
  let d = ops.reduce(apply, doc);
  const left = readGraph(d);
  const b = new Builder(d);
  const table = d.blocks[left.at] as TableBlock;
  const r = front ? table.rows.length : (left.rows[0] ?? 0);
  b.push({ op: 'rows', at: left.at, r, n: moved.length, rows: moved.map((m) => rowOf(b, m)) });
  d = b.doc;
  const n = readGraph(d).marks.length;
  const now = front ? moved.map((_, j) => n - moved.length + j) : moved.map((_, j) => j);
  return { ops: [...ops, ...b.ops], now };
}

/** Whether two places are the one point (as the document writes them). */
export const same = (a: Pt, b: Pt) => num(a[0]) === num(b[0]) && num(a[1]) === num(b[1]);

/**
 * One point of mark `i` moved to `to`, and every point of every mark that was at the same place with it: the marks
 * share their points, as GraphSketcher's vertices are shared. `alone` moves this one only (Alt while dragging).
 */
export function moveVertex(doc: Doc, i: number, j: number, to: Pt, alone = false): Op[] {
  const v = readGraph(doc);
  const from = v.marks[i]?.pts[j];
  if (!from) return [];
  const changes: [number, Mark][] = [];
  v.marks.forEach((m, k) => {
    const hit = m.pts.map((p, q) => (k === i && q === j) || (!alone && same(p, from)));
    if (hit.some(Boolean)) changes.push([k, { ...m, pts: m.pts.map((p, q) => (hit[q] ? to : p)) }]);
  });
  return setMarks(doc, changes);
}

/** Marks moved by (dx, dy) in the graph's numbers, each point through `move` (an axis may be logarithmic). */
export function moveMarks(doc: Doc, picked: number[], move: (p: Pt) => Pt): Op[] {
  const v = readGraph(doc);
  return setMarks(
    doc,
    picked.filter((i) => v.marks[i]).map((i) => [i, { ...v.marks[i], pts: v.marks[i].pts.map(move) }]),
  );
}

export const least = (k: Kind) => (k === 'line' || k === 'fit' ? 2 : k === 'fill' ? 3 : 1);
export function removeVertex(doc: Doc, i: number, j: number): Op[] {
  const m = readGraph(doc).marks[i];
  if (!m || !m.pts[j]) return [];
  if (m.pts.length <= least(m.k)) return removeMarks(doc, [i]);
  return setMarks(doc, [[i, { ...m, pts: m.pts.filter((_, q) => q !== j) }]]);
}

/** Marks copied at the end, each a step to the right and down (in the axes' own steps), so the copy shows. */
export function duplicateMarks(doc: Doc, picked: number[]): { ops: Op[]; now: number[] } {
  const v = readGraph(doc);
  const pick = picked.filter((i) => v.marks[i]);
  const [sx, sy] = [stepOf(v.x) / 2, stepOf(v.y) / 2];
  const shift = (p: Pt): Pt => [v.x.log ? p[0] * 1.2 : clean(p[0] + sx), v.y.log ? p[1] / 1.2 : clean(p[1] - sy)];
  const copies = pick.map((i) => ({ ...v.marks[i], pts: v.marks[i].pts.map(shift) }));
  const n = v.marks.length;
  return { ops: addMarks(doc, copies), now: copies.map((_, j) => n + j) };
}

/** The best-fit line through every point of the chosen marks, added in the colour of the first, with its equation. */
export function fitMarks(doc: Doc, picked: number[]): { ops: Op[]; now: number } {
  const v = readGraph(doc);
  const chosen = picked.filter((i) => v.marks[i] && v.marks[i].k !== 'fit');
  const pts = chosen.flatMap((i) => v.marks[i].pts);
  if (!fitOf(pts)) return { ops: [], now: -1 };
  const color = chosen.map((i) => v.marks[i].color).find(Boolean);
  return { ops: addMark(doc, { k: 'fit', pts, text: '', equation: true, dash: 'dashed', ...(color ? { color } : {}) }), now: v.marks.length };
}

/** Numbers pasted in, plotted: a series a mark of points, each its own colour, its name its label; the axes fit them unless their range is written. */
export function plotSeries(doc: Doc, data: { names: string[]; series: Pt[][] }, connect = false): { ops: Op[]; now: number[] } {
  const v = readGraph(doc);
  const used = new Set(v.marks.map((m) => m.color));
  const free = ORDER.filter((c) => !used.has(c));
  const marks: Mark[] = data.series.map((pts, s) => {
    const color = free[s] ?? ORDER[(v.marks.length + s) % ORDER.length];
    return connect ? { k: 'line', pts, text: data.names[s] ?? '', color, dots: true } : { k: 'point', pts, text: data.names[s] ?? '', color };
  });
  return { ops: addMarks(doc, marks), now: marks.map((_, j) => v.marks.length + j) };
}

/** A head key set, or taken out when the value is empty or undefined. */
export const setHead = (doc: Doc, key: string, value: string | undefined): Op[] => ((doc.head[key] ?? '') === (value ?? '').trim() ? [] : [{ op: 'head', key, value: value?.trim() || undefined }]);

/** An axis's range written so it stays as it shows now (before a person drags or zooms it), or let go so it fits the marks again. */
export function fixRanges(doc: Doc): Op[] {
  const v = readGraph(doc);
  return [...setHead(doc, 'x-range', `${num(v.x.min)} ${num(v.x.max)}`), ...setHead(doc, 'y-range', `${num(v.y.min)} ${num(v.y.max)}`)];
}
/** Scale to Fit: both ranges let go, so they fit the marks. */
export const fitAxes = (doc: Doc): Op[] => [...setHead(doc, 'x-range', undefined), ...setHead(doc, 'y-range', undefined)];

/** One axis made logarithmic or linear; a range that has zero or less in it is let go, since a log axis cannot hold it. */
export function setLog(doc: Doc, axis: 'x' | 'y', log: boolean): Op[] {
  const v = readGraph(doc);
  const a = v[axis];
  const ops = setHead(doc, `${axis}-scale`, log ? 'log' : undefined);
  if (log && a.fixed && a.min <= 0) ops.push(...setHead(doc, `${axis}-range`, undefined));
  if (log) ops.push(...setHead(doc, `${axis}-step`, undefined));
  return ops;
}

/* ---------- in words ---------- */

/** A mark in words, for a screen reader and the text layer. */
function markWords(m: Mark): string {
  const at = m.pts.map(([x, y]) => `(${num(x)}, ${num(y)})`).join(', ');
  const label = m.text.trim();
  const fit = m.k === 'fit' ? fitOf(m.pts) : null;
  const what =
    m.k === 'point'
      ? t('graph-points-at', { n: m.pts.length, at })
      : m.k === 'line'
        ? m.curve
          ? t('graph-curve-through', { at })
          : t('graph-line-through', { at })
        : m.k === 'fill'
          ? t('graph-area-inside', { at })
          : m.k === 'fit'
            ? fit
              ? t('graph-fit-of', { n: m.pts.length, equation: equationText(fit), r2: num(+fit.r2.toFixed(3)) })
              : t('graph-fit-of-none')
            : t('graph-text-at', { at });
  return label && m.k !== 'text' ? `${label}: ${what}` : m.k === 'text' ? `${label} ${what}`.trim() : what;
}

/** What the graph shows, made from its axes and marks, when nobody wrote it. */
export function describeGraph(v: GraphView): string {
  const ax = (a: Axis, name: string) => `${a.title || name} ${t('graph-from-to', { min: num(a.min), max: num(a.max) })}${a.log ? ` (${t('graph-logarithmic')})` : ''}`;
  const head = t('graph-a-graph-of', { x: ax(v.x, 'x'), y: ax(v.y, 'y') });
  const named = v.marks.map((m) => m.text.trim()).filter(Boolean);
  return named.length ? `${head} ${t('graph-showing', { things: named.join(', ') })}` : head;
}

/** The graph as a reader takes it in: what it shows, then each mark. */
export function graphText(v: GraphView): TextNode[] {
  const alt = v.alt.trim() || describeGraph(v);
  return [{ k: 'p', runs: [{ t: alt }] }, ...(v.marks.length ? [{ k: 'list' as const, ord: false, items: v.marks.map((m) => ({ runs: [{ t: markWords(m) }] })) }] : [])];
}

/** A mark's label as plain words (the kernel keeps a cell's words as written). */
export const labelOf = (m: Mark): string => plainText([{ t: m.text }]);
