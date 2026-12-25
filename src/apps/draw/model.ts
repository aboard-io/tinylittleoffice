/**
 * The Drawing Tool's model. A drawing is a table with a row per shape; its alt text is in the head:
 *
 *   ---
 *   alt: A browser asks a server.
 *   ---
 *   Kind | X | Y | W | H | Style | Label
 *   --- | --- | --- | --- | --- | --- | ---
 *   o | 4 | 6 | 16 | 8 | 1b | Browser
 *   o | 32 | 6 | 16 | 8 | 1b | Server
 *   k | 0 | 1 | 0 | 0 | 0 | asks
 *
 * - Coordinates are in grid units of 8 px. For a line or arrow, W and H are the distance to its end.
 * - Kinds: r rectangle, o rounded box, e ellipse, d diamond, h hexagon, p parallelogram, c cylinder, n note, t text,
 *   i icon (its label is the icon's name), l line, a arrow, v free shape, w stroke, k joining arrow, j joining line.
 *   A name in words ("rectangle") is read too, and columns may be in any order.
 * - A join's X and Y are the numbers of the two shapes, counting rows from 0. -1 means that end is free, at W, H.
 * - Style is the fill (0 to 2), then an optional color letter and text size: "1", "2b", "0r3". A text may add "=" for
 *   centered or ">" for right: "1b3=".
 * - Rot (whole degrees clockwise) and Points (corners of v and w, in hundredths of the box) are columns only while a
 *   shape uses them.
 * - A label may start with an icon, ":rocket Launch". " | " starts a second line. Each line is inline Markdown.
 *
 * In pixel mode (`grid: 8|16|32|64` in the head) the first paragraph is the grid: a line per row and a letter per
 * square, a to h for the inks and "." for clear. "Use as background" writes the grid into the head as `tile:`
 * (kit/draw/tile.ts).
 *
 * Every command returns the operations that make the change. Because joins refer to shapes by number, any command
 * that adds, removes or reorders shapes also renumbers the joins.
 */
import { apply, columnsOf, parse, parseInline, plainText, write, writeInline, type Block, type Column, type Doc, type Op, type Run, type TableBlock, type TextNode } from '../../doc/index.ts';
import { t } from '../../kit/core/i18n.ts';
import { fromCell, keepWords, toCell } from '../../kit/text/words.ts';
import { TILE_INKS, TILE_SIDES, parseTile, tileOf, type Tile } from '../../kit/draw/tile.ts';

export const W = 640;
export const H = 400;
export const GRID = 8;

export const KINDS = ['r', 'o', 'e', 'd', 'h', 'p', 'c', 'n', 'i', 'l', 'a', 't', 'k', 'j', 'v', 'w'] as const;
export type Kind = (typeof KINDS)[number];

/** A label's icon and words: ":rocket Launch" is ['rocket', 'Launch']. */
export function iconOf(label: string): [string, string] {
  const m = /^:([a-z0-9-]+)(?:\s+|$)(.*)$/.exec(label);
  return m ? [m[1], m[2]] : ['', label];
}

/** A label's words as lines of runs. Links and notes become plain words. */
export function labelLines(words: string): Run[][] {
  return words.split(' | ').map((part) => parseInline(part).flatMap((r): Run[] => (r.fn !== undefined ? [] : r.ic ? [{ t: `:${r.ic}:` }] : [plainRun(r)])));
}
/** A run without its link. */
function plainRun(r: Run): Run {
  if (!r.href) return r;
  const out = { ...r };
  delete out.href;
  return out;
}
/** Lines of runs as a label's words. */
export const labelText = (lines: Run[][]): string => lines.map((runs) => writeInline(runs.map((r) => plainRun({ ...r, t: r.t.replace(/\n/g, ' ') })))).join(' | ');
/** A label as plain words, for reading aloud and measuring. */
export const labelPlain = (text: string): string => {
  const [ic, words] = iconOf(text);
  const plain = labelLines(words)
    .map((runs) => runs.map((r) => r.t).join(''))
    .join(' | ');
  return ic ? (plain ? `:${ic} ${plain}` : `:${ic}`) : plain;
};

/** Kinds that join two shapes. */
export const isLink = (k: Kind) => k === 'k' || k === 'j';
/** Kinds drawn as a line, with no inside. */
export const isLine = (k: Kind) => k === 'l' || k === 'a' || isLink(k);
/** Kinds that can be turned. */
export const canTurn = (k: Kind) => !isLine(k);
/** Kinds with corners in Points. */
export const isDrawn = (k: Kind) => k === 'v' || k === 'w';
export type Fill = 0 | 1 | 2;
export type Color = 'r' | 'o' | 'g' | 'b' | 'p';
export type TextSize = 1 | 2 | 3 | 4;
/** A text's alignment: 'c' centered, 'r' right, absent for left. */
export type Align = 'c' | 'r';
export interface Shape {
  k: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  f: Fill;
  text: string;
  /** Absent for the default ink. */
  c?: Color;
  /** Absent for the normal size, 2. */
  z?: TextSize;
  /** Only for a text; absent for left. */
  al?: Align;
  /** For 'v' and 'w': corners as x, y pairs in hundredths of the box. */
  pts?: number[];
  /** Whole degrees clockwise about the center, 0 to 359. */
  rot?: number;
}

/** Rounds degrees and brings them into 0 to 359. */
export const normRot = (deg: number): number => ((Math.round(deg) % 360) + 360) % 360;

/** A flat list of numbers as x, y pairs. An odd last number is dropped. */
export const pairs = (pts: number[]): [number, number][] => Array.from({ length: Math.floor(pts.length / 2) }, (_, i) => [pts[2 * i], pts[2 * i + 1]]);
/** Points as the document writes them: "12:0;100:50;0:100". */
export const ptsText = (pts: number[]) =>
  pairs(pts)
    .map(([x, y]) => `${Math.round(x)}:${Math.round(y)}`)
    .join(';');
export const ptsOf = (text: string): number[] =>
  text
    .split(';')
    .flatMap((p) => p.split(':').map((n) => +n))
    .filter((n) => isFinite(n));

/** The kit's palette by letter, chosen for color blind readers too. */
export const COLORS: Record<Color, string> = { r: '#b3261e', o: '#d55e00', g: '#009e73', b: '#0072b2', p: '#a05ca8' };
export const TEXT_PX: Record<TextSize, number> = { 1: 11, 2: 14, 3: 20, 4: 30 };

/** How a shape is painted, from the theme's ink, paper and gray. */
export function paint(s: Shape, ink: string, paper: string, shade: string) {
  const color = s.c ? COLORS[s.c] : ink;
  const closed = !isLine(s.k) && s.k !== 't' && s.k !== 'i' && s.k !== 'w';
  return {
    stroke: color,
    fill: s.f === 2 ? color : s.f === 1 ? (s.c ? color : shade) : paper,
    // With a color, the gray fill is a tint of it.
    fillOpacity: s.f === 1 && s.c ? 0.16 : 1,
    text: s.f === 2 && closed ? paper : color,
    px: TEXT_PX[s.z ?? 2],
    marker: s.c ? `arrow-${s.c}` : 'arrow',
  };
}

/** Alt text made from the shapes, for a drawing without any: what is labeled, and what joins what. */
export function describeDrawing(shapes: Shape[]): string {
  if (!shapes.length) return '';
  const words = (s: Shape | undefined) => iconOf(labelPlain(s?.text ?? ''))[1].trim();
  // A shape with no words is named by its icon.
  const named = (i: number) => words(shapes[i]) || iconOf(shapes[i]?.text ?? '')[0];
  const things = shapes.map((s, i) => (isLink(s.k) ? '' : named(i))).filter(Boolean);
  const joins = shapes
    .filter((s) => isLink(s.k) && named(s.x) && named(s.y))
    .map((s) => (s.k === 'k' ? t('draw-leads-to-b', { a: named(s.x), b: named(s.y) }) : t('draw-joins-b', { a: named(s.x), b: named(s.y) })) + (words(s) ? ` (${words(s)})` : ''));
  const head = things.length ? t('draw-drawing-of-things', { things: things.join(', ') }) : t('draw-drawing-of-n-unlabeled-shapes', { n: shapes.length });
  return joins.length ? `${head} ${joins.join('; ')}.` : head;
}

/* ---------- reading ---------- */

/** Kinds by name, for a table written by hand. */
const NAMED: Record<string, Kind> = {
  rect: 'r',
  rectangle: 'r',
  box: 'o',
  rounded: 'o',
  ellipse: 'e',
  circle: 'e',
  oval: 'e',
  diamond: 'd',
  hexagon: 'h',
  parallelogram: 'p',
  cylinder: 'c',
  database: 'c',
  note: 'n',
  icon: 'i',
  line: 'l',
  arrow: 'a',
  text: 't',
  shape: 'v',
  stroke: 'w',
  freehand: 'w',
  join: 'k',
  link: 'j',
};
const FIELDS = ['kind', 'x', 'y', 'w', 'h', 'style', 'label', 'points', 'rot'] as const;
type Field = (typeof FIELDS)[number];
const NAMES: Record<Field, string> = { kind: 'Kind', x: 'X', y: 'Y', w: 'W', h: 'H', style: 'Style', label: 'Label', points: 'Points', rot: 'Rot' };
const PATTERNS: Record<Field, RegExp> = { kind: /^kind$/, x: /^x$/, y: /^y$/, w: /^w$/, h: /^h$/, style: /^style$/, label: /^label$/, points: /^points$/, rot: /^(rot|rotate|rotation|angle)$/ };

/** The index of each field's column, or -1. */
export type Cols = Record<Field, number>;
const colsOf = (table: { cols: Column[] }): Cols => Object.fromEntries(FIELDS.map((f, i) => [f, columnsOf(table, ...FIELDS.map((g) => PATTERNS[g]))[i]])) as Cols;

/** The index of the first table with a Kind column, or -1. */
const shapesAt = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table' && b.cols.some((c) => /^kind$/i.test(c.name.trim())));
/** The index of the pixel grid's paragraph, the first one, or -1. */
export const pixelsAt = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'p');

/** A row as a shape, or null. */
function rowShape(row: string[], cols: Cols): Shape | null {
  const get = (f: Field) => (cols[f] >= 0 ? (row[cols[f]] ?? '').trim() : '');
  const word = get('kind').toLowerCase();
  const k = ((KINDS as readonly string[]).includes(word) ? word : Object.hasOwn(NAMED, word) ? NAMED[word] : undefined) as Kind | undefined;
  if (!k) return null;
  const n = (f: Field) => Math.round(parseFloat(get(f))) || 0;
  const style = get('style');
  // A text's "=" or ">" may be anywhere in the cell. The rest is fill, color, size.
  const f = style.replace(/[=>]/g, '');
  const look = /^([0-2])([a-z]?)([1-4]?)$/.exec(f);
  const shape: Shape = {
    k,
    // A join's x and y are shape numbers.
    x: n('x') * (isLink(k) ? 1 : GRID),
    y: n('y') * (isLink(k) ? 1 : GRID),
    w: n('w') * GRID,
    h: n('h') * GRID,
    f: (look ? +look[1] : Math.min(2, Math.max(0, parseInt(f, 10) || 0))) as Fill,
    // Not trimmed: an escaped space at an end was typed by a person.
    text: cols.label >= 0 ? fromCell(row[cols.label] ?? '') : '',
  };
  if (isDrawn(k)) shape.pts = ptsOf(get('points'));
  if (look && look[2] in COLORS) shape.c = look[2] as Color;
  if (look && look[3] && look[3] !== '2') shape.z = +look[3] as TextSize;
  if (k === 't' && style !== f) shape.al = style.includes('=') ? 'c' : 'r';
  const rot = canTurn(k) ? normRot(parseFloat(get('rot')) || 0) : 0;
  if (rot) shape.rot = rot;
  return shape;
}

/** A table's shapes. `rows` holds the row of each, because rows that are not shapes are skipped. */
function tableShapes(b: TableBlock): { shapes: Shape[]; rows: number[] } {
  const cols = colsOf(b);
  const shapes: Shape[] = [];
  const rows: number[] = [];
  b.rows.forEach((row, r) => {
    const s = rowShape(row, cols);
    if (s) (shapes.push(s), rows.push(r));
  });
  return { shapes, rows };
}

/** A shape's cells, by field. */
export function shapeCells(s: Shape): Record<Field, string> {
  const g = (n: number) => String(Math.round(n / GRID));
  return {
    kind: s.k,
    x: isLink(s.k) ? String(s.x) : g(s.x),
    y: isLink(s.k) ? String(s.y) : g(s.y),
    w: g(s.w),
    h: g(s.h),
    style: `${s.f}${s.c ?? ''}${s.z && s.z !== 2 ? s.z : ''}${s.k === 't' && s.al ? ALIGN_MARK[s.al] : ''}`,
    label: toCell(s.text.replace(/\n/g, ' ')),
    points: isDrawn(s.k) ? ptsText(s.pts ?? []) : '',
    rot: s.rot && canTurn(s.k) ? String(normRot(s.rot)) : '',
  };
}

const ALIGN_MARK: Record<Align, string> = { c: '=', r: '>' };

/** A drawing read from the document. */
export interface DrawView {
  /** The table's block index, or -1. */
  at: number;
  /** `rows[i]` is the row of `shapes[i]`. Rows that are not shapes are skipped and left alone. */
  shapes: Shape[];
  rows: number[];
  cols: Cols;
  alt: string;
  /** The pixel grid's side (8, 16, 32 or 64), or 0 for shapes. */
  grid: number;
  /** The pixel grid, and the index of its block or -1. */
  pixels: Tile;
  pixelsAt: number;
  /** The background tile, if the head has one. */
  tile: Tile | null;
}

const EMPTY: Cols = { kind: -1, x: -1, y: -1, w: -1, h: -1, style: -1, label: -1, points: -1, rot: -1 };

/** "16" as 16. Anything that is not a valid side is 0. */
const gridOf = (value: string | undefined): number => {
  const n = parseInt(value ?? '', 10);
  return (TILE_SIDES as readonly number[]).includes(n) ? n : 0;
};

export function readDrawing(doc: Doc): DrawView {
  const at = shapesAt(doc);
  const b = at >= 0 ? (doc.blocks[at] as TableBlock) : null;
  const { shapes, rows } = b ? tableShapes(b) : { shapes: [], rows: [] };
  const grid = gridOf(doc.head.grid);
  const pAt = pixelsAt(doc);
  const lines =
    pAt >= 0
      ? plainText((doc.blocks[pAt] as Extract<Block, { k: 'p' }>).runs)
          .split('\n')
          .map((l) => l.trim())
      : [];
  const side = grid || 16;
  return { at, shapes, rows, cols: b ? colsOf(b) : EMPTY, alt: doc.head.alt ?? '', grid, pixels: tileOf(side, lines), pixelsAt: pAt, tile: doc.head.tile ? parseTile(doc.head.tile) : null };
}

/**
 * The grid as its paragraph is written: without clear squares at the ends of rows or empty rows at the end. An empty
 * row is ".".
 */
function pixelText(p: Tile): string {
  const rows = p.rows.map((row) => row.replace(/\.+$/, ''));
  while (rows.length && !rows[rows.length - 1]) rows.pop();
  return rows.map((row) => row || '.').join('\n');
}

/* ---------- geometry the editor and the view share ---------- */

/** A place on the canvas, in px. */
export type Place = [number, number];
/** An end of a line: a shape's number, or a place. */
export type End = number | Place;

/** A line's two ends, the start first. */
export const endsOf = (s: Shape): [End, End] =>
  isLink(s.k)
    ? [s.x < 0 ? [s.w, s.h] : s.x, s.y < 0 ? [s.w, s.h] : s.y]
    : [
        [s.x, s.y],
        [s.x + s.w, s.y + s.h],
      ];

/** A line with new ends. It is a join while either end is a shape. */
export function withEnds(s: Shape, [p, q]: [End, End]): Shape {
  const arrow = s.k === 'a' || s.k === 'k';
  if (typeof p !== 'number' && typeof q !== 'number') return { ...s, k: arrow ? 'a' : 'l', x: p[0], y: p[1], w: q[0] - p[0], h: q[1] - p[1] };
  const [w, h] = typeof p !== 'number' ? p : typeof q !== 'number' ? q : [0, 0];
  return { ...s, k: arrow ? 'k' : 'j', x: typeof p === 'number' ? p : -1, y: typeof q === 'number' ? q : -1, w, h };
}

/** A shape moved by (dx, dy). Of a join, only the free end moves. */
export const shifted = (s: Shape, dx: number, dy: number): Shape => (!isLink(s.k) ? { ...s, x: s.x + dx, y: s.y + dy } : s.x < 0 || s.y < 0 ? { ...s, w: s.w + dx, h: s.h + dy } : s);

/** Whether a place is in a shape's turned box, or within `by` px of it. */
function holds(s: Shape, [px, py]: Place, by = 0): boolean {
  const [x, y] = turnPoint(px, py, s.x + s.w / 2, s.y + s.h / 2, -(s.rot ?? 0));
  return x >= s.x - by && x <= s.x + s.w + by && y >= s.y - by && y <= s.y + s.h + by;
}

/**
 * The front shape at a place, or within a grid step of it; -1 for none. A shape that also contains the line's other
 * end is skipped, so that a line drawn inside a box stays free.
 */
export function shapeAt(all: Shape[], at: Place, other: Place): number {
  for (const by of [0, GRID]) {
    const i = all.flatMap((s, n) => (!isLine(s.k) && s.k !== 'w' && holds(s, at, by) && !holds(s, other) ? [n] : [])).pop();
    if (i !== undefined) return i;
  }
  return -1;
}

/** The ends of a line drawn between two places: a shape where there is one, else a place on the grid. */
export function attach(all: Shape[], from: Place, to: Place): [End, End] {
  const [p, q] = [shapeAt(all, from, to), shapeAt(all, to, from)];
  const free = p === q;
  return [free || p < 0 ? onGrid(from) : p, free || q < 0 ? onGrid(to) : q];
}
const onGrid = ([x, y]: Place): Place => [Math.round(x / GRID) * GRID, Math.round(y / GRID) * GRID];

/** Where a line runs. A join goes from the edge of one box to the edge of the other. Null if a shape is missing. */
export function linkEnds(s: Shape, all: Shape[]): [number, number, number, number] | null {
  if (!isLink(s.k)) return [s.x, s.y, s.x + s.w, s.y + s.h];
  // A free end is a box with no size.
  const free: Shape = { ...s, k: 't', x: s.w, y: s.h, w: 0, h: 0 };
  const a = s.x === -1 ? free : all[s.x];
  const b = s.y === -1 ? free : all[s.y];
  if (!a || !b || a === b || isLink(a.k) || isLink(b.k)) return null;
  const mid = (q: Shape): [number, number] => [q.x + q.w / 2, q.y + q.h / 2];
  const [ax, ay] = mid(a);
  const [bx, by] = mid(b);
  // From a box's center toward the other center, as far as the box's edge.
  const edge = (q: Shape, cx: number, cy: number, tx: number, ty: number): [number, number] => {
    const dx = tx - cx;
    const dy = ty - cy;
    if (q === free || (!dx && !dy)) return [cx, cy];
    const k = Math.min(dx ? (Math.abs(q.w) / 2 + 3) / Math.abs(dx) : Infinity, dy ? (Math.abs(q.h) / 2 + 3) / Math.abs(dy) : Infinity, 1);
    return [cx + dx * k, cy + dy * k];
  };
  return [...edge(a, ax, ay, bx, by), ...edge(b, bx, by, ax, ay)];
}

/** A shape's box [x, y, w, h], never negative, before it is turned. */
export function bounds(s: Shape, all: Shape[]): [number, number, number, number] {
  const [x1, y1, x2, y2] = linkEnds(s, all) ?? [0, 0, 0, 0];
  return [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)];
}

/** The width for words inside a shape, as the view wraps them. */
function wordsRoom(s: Shape): number {
  const inside = s.k === 'd' ? 0.55 : s.k === 'e' ? 0.72 : s.k === 'h' ? 0.8 : 1;
  return Math.max(24, Math.abs(s.w) * inside - 16);
}

/**
 * The CSS that lays a words editor exactly over a shape's words. `k` is CSS px per canvas unit, and (`ox`, `oy`) the
 * picture's corner in the editor's frame. Below 16px the editor is set at 16 and scaled down, because iOS zooms into
 * smaller fields. The Diagram Maker uses it too.
 */
export function wordsOver(s: Shape, all: Shape[], k: number, ox: number, oy: number, th: { ink: string; paper: string; shade: string; onTint?: (color: string) => string }) {
  const px = TEXT_PX[s.z ?? 2] * k;
  const font = Math.max(16, px);
  const shrink = px / font;
  const left = s.k === 't';
  const al = left ? (s.al ?? 'l') : 'c';
  let [cx, cy] = [s.x + s.w / 2, s.y + s.h / 2];
  let room = wordsRoom(s);
  if (isLine(s.k) || s.k === 'w') {
    const [x, y, w, h] = bounds(s, all);
    [cx, cy] = [x + w / 2, y + h / 2];
    room = 48;
  } else if (s.k === 'c') cy += Math.min(s.h * 0.16, 12) / 2;
  else if (left) [cx, room] = [al === 'c' ? s.x + s.w / 2 : al === 'r' ? s.x + s.w - 4 : s.x + 4, Math.max(24, s.w - 8)];
  // The words turn about the shape's center.
  const turn = s.rot && canTurn(s.k) ? s.rot : 0;
  const [tx, ty] = turn ? [s.x + s.w / 2 - cx, s.y + s.h / 2 - cy] : [0, 0];
  const wrap = !left && !isLine(s.k) && s.k !== 'w';
  const about = turn ? `translate(${tx * k}px, ${ty * k}px) rotate(${turn}deg) translate(${-tx * k}px, ${-ty * k}px) ` : '';
  const minWidth = `${(room * k) / shrink}px`;
  return {
    style: {
      left: `${ox + cx * k}px`,
      top: `${oy + cy * k}px`,
      fontSize: `${font}px`,
      transform: `${about}scale(${shrink}) translate(${al === 'l' ? '0' : al === 'r' ? '-100%' : '-50%'}, -50%)`,
      textAlign: al === 'l' ? 'left' : al === 'r' ? 'right' : 'center',
      minWidth,
      // A little wider than the drawn words, because a browser sets them slightly wider and would break a word that
      // fits.
      maxWidth: wrap ? `${((room + 10) * k) / shrink}px` : '',
      color: th.onTint && s.f === 1 && s.c ? th.onTint(paint(s, th.ink, th.paper, th.shade).text) : paint(s, th.ink, th.paper, th.shade).text,
    },
    left,
    wrap,
  };
}

/** Aligns the texts among `picked`. */
export function alignOp(doc: Doc, picked: number[], al: Align | ''): Op[] {
  const shapes = readDrawing(doc).shapes;
  return patchShapes(
    doc,
    picked.filter((i) => shapes[i]?.k === 't' && (shapes[i].al ?? '') !== al).map((i) => [i, { al: al || undefined }]),
  );
}
/** The next alignment, for the button that cycles through them. */
export const nextAlign = (al: Align | undefined): Align | '' => (!al ? 'c' : al === 'c' ? 'r' : '');

/** A point turned `deg` degrees clockwise about (cx, cy). */
export function turnPoint(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const [dx, dy] = [x - cx, y - cy];
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}
/** The box around a shape as it is turned. */
export function turnedBounds(s: Shape, all: Shape[]): [number, number, number, number] {
  const b = bounds(s, all);
  if (!s.rot || !canTurn(s.k)) return b;
  const [x, y, w, h] = b;
  const [cx, cy] = [x + w / 2, y + h / 2];
  const pts = [turnPoint(x, y, cx, cy, s.rot), turnPoint(x + w, y, cx, cy, s.rot), turnPoint(x, y + h, cx, cy, s.rot), turnPoint(x + w, y + h, cx, cy, s.rot)];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
}

/** The shapes inside a box, and the joins whose two ends are, in the drawing's order. */
export function shapesWithin(all: Shape[], x0: number, y0: number, x1: number, y1: number): number[] {
  const [l, t, r, b] = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
  const within = (x: number, y: number, w = 0, h = 0) => x >= l && y >= t && x + w <= r && y + h <= b;
  const inside = all.map((s) => !isLink(s.k) && within(...turnedBounds(s, all)));
  const taken = (e: End) => (typeof e === 'number' ? inside[e] : within(...e));
  return all.flatMap((s, i) => (inside[i] || (isLink(s.k) && endsOf(s).every(taken)) ? [i] : []));
}

/** Removes points that barely change a path (Ramer–Douglas–Peucker), to smooth a hand's wobble. */
export function simplify(pts: [number, number][], eps = 2.5): [number, number][] {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  pts.forEach((p, i) => {
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) ((far = d), (at = i));
  });
  return far > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, b];
}

/**
 * Drawn points (px) as a shape: closed, or an open stroke. A stroke that ends near its start is closed too. Null for
 * too few points.
 */
export function strokeShape(pts: [number, number][], closed = false): Shape | null {
  if (pts.length < 2) return null;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const shut = closed || (pts.length >= 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 14);
  if (shut && !closed) pts = pts.slice(0, -1);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const [w, h] = [Math.max(GRID, x1 - x0), Math.max(GRID, y1 - y0)];
  return { k: shut ? 'v' : 'w', x: x0, y: y0, w, h, f: shut ? 1 : 0, text: '', pts: pts.flatMap(([px, py]) => [((px - x0) / w) * 100, ((py - y0) / h) * 100]) };
}

/* ---------- commands: each returns operations ---------- */

/** Collects operations and applies each one to a working copy, so the next is made against the result. */
class Builder {
  ops: Op[] = [];
  doc: Doc;
  constructor(doc: Doc) {
    this.doc = doc;
  }
  push(...ops: Op[]) {
    for (const op of ops) {
      this.doc = apply(this.doc, op);
      this.ops.push(op);
    }
    return this;
  }
  get view(): DrawView {
    return readDrawing(this.doc);
  }
  get table(): TableBlock {
    return this.doc.blocks[this.view.at] as TableBlock;
  }
}

const col = (f: Field): Column => ({ name: NAMES[f], type: 'text' });
const BASE: Field[] = ['kind', 'x', 'y', 'w', 'h', 'style', 'label'];
/** The columns these shapes need. */
const needOf = (shapes: Shape[]): Field[] => [...BASE, ...(shapes.some((s) => isDrawn(s.k)) ? (['points'] as const) : []), ...(shapes.some((s) => s.rot && canTurn(s.k)) ? (['rot'] as const) : [])];

/** Adds the table and any missing columns. */
function ensure(b: Builder, need: Field[] = BASE): Builder {
  if (b.view.at < 0) b.push({ op: 'splice', at: b.doc.blocks.length, n: 0, blocks: [{ k: 'table', cols: BASE.map(col), rows: [] }] });
  const have = b.view.cols;
  const missing = need.filter((f) => have[f] < 0);
  if (missing.length) b.push({ op: 'cols', at: b.view.at, c: b.table.cols.length, n: 0, cols: missing.map(col) });
  return b;
}

/** A shape as a row of the table. Columns that are not the drawing's are blank. */
function rowOf(b: Builder, s: Shape): string[] {
  const cells = shapeCells(s);
  const cols = b.view.cols;
  const row = b.table.cols.map(() => '');
  for (const f of FIELDS) if (cols[f] >= 0) row[cols[f]] = cells[f];
  return row;
}

/** Writes the cells of row r that differ, one operation per run of columns. */
function patchRow(b: Builder, r: number, s: Shape): Builder {
  const cells = shapeCells(s);
  const cols = b.view.cols;
  const row = b.table.rows[r];
  const want = row.slice();
  for (const f of FIELDS) if (cols[f] >= 0) want[cols[f]] = cells[f];
  let c = 0;
  while (c < want.length) {
    if (want[c] === row[c]) {
      c++;
      continue;
    }
    let end = c;
    while (end < want.length && want[end] !== row[end]) end++;
    b.push({ op: 'cells', at: b.view.at, r, c, values: [want.slice(c, end)] });
    c = end;
  }
  return b;
}

/** Removes the Points column once no shape needs it, and the table once it is empty. */
function tidy(b: Builder): Builder {
  const v = b.view;
  if (v.at < 0) return b;
  if (!v.shapes.length && b.table.rows.length === 0) return b.push({ op: 'splice', at: v.at, n: 1, blocks: [] });
  if (v.cols.points >= 0 && !v.shapes.some((s) => isDrawn(s.k)) && b.table.rows.every((row) => !row[v.cols.points])) b.push({ op: 'cols', at: v.at, c: v.cols.points, n: 1 });
  const w = b.view;
  if (w.cols.rot >= 0 && !w.shapes.some((s) => s.rot) && b.table.rows.every((row) => !(row[w.cols.rot] ?? '').trim())) b.push({ op: 'cols', at: w.at, c: w.cols.rot, n: 1 });
  return b;
}

/** Renumbers the joins. `now(old)` is a shape's new number, or undefined if it is gone. */
function renumber(b: Builder, now: (old: number) => number | undefined): Builder {
  const v = b.view;
  for (let i = v.shapes.length - 1; i >= 0; i--) {
    const s = v.shapes[i];
    if (!isLink(s.k)) continue;
    const [x, y] = [now(s.x), now(s.y)];
    if (x === undefined || y === undefined) b.push({ op: 'rows', at: v.at, r: v.rows[i], n: 1 });
    else if (x !== s.x || y !== s.y) patchRow(b, v.rows[i], { ...s, x, y });
  }
  return b;
}

export function addShape(doc: Doc, s: Shape): Op[] {
  const b = ensure(new Builder(doc), needOf([s]));
  return b.push({ op: 'rows', at: b.view.at, r: b.table.rows.length, n: 1, rows: [rowOf(b, s)] }).ops;
}

/** Changes shape i. */
export function patchShape(doc: Doc, i: number, patch: Partial<Shape>): Op[] {
  const v = readDrawing(doc);
  const s = v.shapes[i];
  if (!s) return [];
  const next = { ...s, ...patch };
  if (next.rot !== undefined) next.rot = canTurn(next.k) ? normRot(next.rot) || undefined : undefined;
  const b = ensure(new Builder(doc), needOf([next]));
  return tidy(patchRow(b, v.rows[i], next)).ops;
}

/** Removes shape i and the joins to it. */
export const removeShape = (doc: Doc, i: number): Op[] => removeShapes(doc, [i]);

/** Removes shapes and every join to them. */
export function removeShapes(doc: Doc, picked: number[]): Op[] {
  const v = readDrawing(doc);
  const pick = new Set(picked.filter((i) => v.shapes[i]));
  if (!pick.size) return [];
  // The rows to remove, last first so that the numbers stay valid.
  const gone = [...new Set([...pick, ...v.shapes.flatMap((s, j) => (isLink(s.k) && (pick.has(s.x) || pick.has(s.y)) ? [j] : []))])].sort((a, b) => b - a);
  const b = new Builder(doc).push(...keepWords(doc.blocks[v.at] as TableBlock, v.at, [v.cols.label]));
  for (const j of gone) b.push({ op: 'rows', at: v.at, r: v.rows[j], n: 1 });
  // New numbers for the shapes that stay.
  const now = (old: number) => (gone.includes(old) ? undefined : old - gone.filter((g) => g < old).length);
  return tidy(renumber(b, now)).ops;
}

/** Changes several shapes, each by its own patch. */
export function patchShapes(doc: Doc, patches: [number, Partial<Shape>][]): Op[] {
  const out: Op[] = [];
  let d = doc;
  for (const [i, p] of patches) {
    const ops = patchShape(d, i, p);
    for (const op of ops) d = apply(d, op);
    out.push(...ops);
  }
  return out;
}

/** Moves shape i to place `to` in the stack. 0 is the back. */
export function restackTo(doc: Doc, i: number, to: number): Op[] {
  const v = readDrawing(doc);
  const s = v.shapes[i];
  const n = v.shapes.length;
  const at = Math.max(0, Math.min(n - 1, to));
  if (!s || at === i) return [];
  const b = new Builder(doc).push(...keepWords(doc.blocks[v.at] as TableBlock, v.at, [v.cols.label]));
  // A row moves by being removed and inserted again.
  b.push({ op: 'rows', at: v.at, r: v.rows[i], n: 1 });
  const after = b.view;
  const r = at < after.rows.length ? after.rows[at] : (after.rows[after.rows.length - 1] ?? -1) + 1;
  b.push({ op: 'rows', at: v.at, r, n: 1, rows: [rowOf(b, s)] });
  const now = (old: number) => (old === i ? at : i < at ? (old > i && old <= at ? old - 1 : old) : old >= at && old < i ? old + 1 : old);
  return renumber(b, now).ops;
}

/** Moves shapes in the stack together, in the same order. Also returns their new numbers. */
export function restackShapes(doc: Doc, picked: number[], how: 'front' | 'back' | 1 | -1): { ops: Op[]; at: number[] } {
  const n = readDrawing(doc).shapes.length;
  const order = [...new Set(picked)].filter((i) => i >= 0 && i < n).sort((a, b) => a - b);
  const up = how === 'front' || how === 1;
  // Start from the shapes nearest the destination, so that a move does not shift the ones still to come.
  if (up) order.reverse();
  let limit = up ? n - 1 : 0;
  const out: Op[] = [];
  const at: number[] = [];
  let d = doc;
  for (const i of order) {
    const to = how === 'front' || how === 'back' ? limit : up ? Math.min(i + 1, limit) : Math.max(i - 1, limit);
    const ops = restackTo(d, i, to);
    for (const op of ops) d = apply(d, op);
    out.push(...ops);
    at.push(to);
    limit = up ? to - 1 : to + 1;
  }
  return { ops: out, at: at.sort((a, b) => a - b) };
}

/** Moves shape i to the front or the back. Also returns its new number. */
export function restack(doc: Doc, i: number, toFront: boolean): { ops: Op[]; at: number } {
  const n = readDrawing(doc).shapes.length;
  const at = toFront ? n - 1 : 0;
  return i >= 0 && i < n ? { ops: restackTo(doc, i, at), at } : { ops: [], at: i };
}

/** Copies shape i, offset, at the end. */
export function duplicate(doc: Doc, i: number): Op[] {
  const s = readDrawing(doc).shapes[i];
  return s && !isLink(s.k) ? addShape(doc, { ...s, x: s.x + GRID * 2, y: s.y + GRID * 2 }) : [];
}

/** Copies shapes and the joins among them, offset, at the end. `sel` is the copies. */
export function duplicateShapes(doc: Doc, picked: number[]): { ops: Op[]; sel: number[] } {
  const v = readDrawing(doc);
  const shapes = pickShapes(v.shapes, picked);
  if (!shapes.some((s) => !isLink(s.k))) return { ops: [], sel: [] };
  const { ops, all } = pasteShapes(doc, shapes, GRID * 2);
  return { ops, sel: all };
}

export const setAlt = (doc: Doc, alt: string): Op[] => {
  const said = alt.replace(/\s+/g, ' ').trim();
  return (doc.head.alt ?? '') === said ? [] : [{ op: 'head', key: 'alt', value: said || undefined }];
};

/** Sets the pixel grid's side, or 0 for shapes. */
export const setGrid = (doc: Doc, side: number): Op[] => (gridOf(doc.head.grid) === side ? [] : [{ op: 'head', key: 'grid', value: side ? String(side) : undefined }]);

/** Sets the background tile; '' for none. */
export const setTile = (doc: Doc, ref: string): Op[] => ((doc.head.tile ?? '') === ref ? [] : [{ op: 'head', key: 'tile', value: ref || undefined }]);

/** Writes the pixel grid's paragraph, or removes it when the grid is empty. */
export function setPixels(doc: Doc, p: Tile): Op[] {
  const at = pixelsAt(doc);
  const text = pixelText(p);
  if (!text) return at >= 0 ? [{ op: 'splice', at, n: 1, blocks: [] }] : [];
  const block: Block = { k: 'p', runs: [{ t: text }] };
  return at >= 0 ? [{ op: 'splice', at, n: 1, blocks: [block] }] : [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [block] }];
}

/** Paints one square; '.' clears it. */
export function paintSquare(p: Tile, x: number, y: number, ink: string): Tile {
  if (!(ink === '.' || ink in TILE_INKS) || p.rows[y]?.[x] === undefined || p.rows[y][x] === ink) return p;
  return { n: p.n, rows: p.rows.map((row, ry) => (ry === y ? row.slice(0, x) + ink + row.slice(x + 1) : row)) };
}

/** Fills the area of one ink that contains (x, y). */
export function floodSquare(p: Tile, x: number, y: number, ink: string): Tile {
  const was = p.rows[y]?.[x];
  if (was === undefined || was === ink) return p;
  const grid = p.rows.map((r) => r.split(''));
  const stack = [[x, y]];
  while (stack.length) {
    const [cx, cy] = stack.pop()!;
    if (grid[cy]?.[cx] !== was) continue;
    grid[cy][cx] = ink;
    stack.push([cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]);
  }
  return { n: p.n, rows: grid.map((r) => r.join('')) };
}

/* ---------- the clipboard: shapes as a drawing ---------- */

/** Drops joins that miss a shape, and renumbers the rest. One end may be free. */
function keepJoins(shapes: Shape[]): Shape[] {
  const ok = (n: number) => n === -1 || (!!shapes[n] && !isLink(shapes[n].k));
  const keep = shapes.map((s) => !isLink(s.k) || (ok(s.x) && ok(s.y) && s.x !== s.y));
  const now: number[] = [];
  let n = 0;
  keep.forEach((k, i) => (now[i] = k ? n++ : -1));
  return shapes.flatMap((s, i) => (!keep[i] ? [] : isLink(s.k) ? [{ ...s, x: now[s.x] ?? -1, y: now[s.y] ?? -1 }] : [s]));
}

/** Some of a drawing's shapes as a drawing of their own, in order. */
export function pickShapes(all: Shape[], picked: number[]): Shape[] {
  const order = [...new Set(picked)].filter((i) => all[i]).sort((a, b) => a - b);
  // -1 is a free end and stays. A shape that was not picked maps to NaN, so `keepJoins` drops its joins.
  const now = new Map([[-1, -1], ...order.map((old, i) => [old, i] as const)]);
  return keepJoins(order.map((i) => (isLink(all[i].k) ? { ...all[i], x: now.get(all[i].x) ?? NaN, y: now.get(all[i].y) ?? NaN } : all[i])));
}

/** Shapes as a table. */
export function shapesTable(shapes: Shape[]): TableBlock {
  const fields = needOf(shapes);
  return { k: 'table', cols: fields.map(col), rows: shapes.map((s) => fields.map((f) => shapeCells(s)[f])) };
}

/** Shapes as a drawing in TLO, for the clipboard. */
export const shapesToTlo = (shapes: Shape[]): string => write({ head: {}, blocks: [shapesTable(shapes)] });

/** Shapes from pasted text, or []. */
export function shapesFromText(text: string): Shape[] {
  const doc = parse(text.replace(/\r\n?/g, '\n'));
  const at = shapesAt(doc);
  return at < 0 ? [] : keepJoins(tableShapes(doc.blocks[at] as TableBlock).shapes);
}

/**
 * Pastes shapes at the end, offset by a grid step, and by more while one already sits there. `sel` is the last pasted
 * shape that is not a join.
 */
export function pasteShapes(doc: Doc, shapes: Shape[], step = GRID): { ops: Op[]; sel: number; all: number[] } {
  const kept = keepJoins(shapes);
  if (!kept.length) return { ops: [], sel: -1, all: [] };
  const have = readDrawing(doc).shapes;
  const base = have.length;
  const first = kept.find((s) => !isLink(s.k));
  let d = step;
  while (first && have.some((s) => !isLink(s.k) && s.k === first.k && s.x === first.x + d && s.y === first.y + d)) d += GRID;
  const on = (n: number) => (n < 0 ? n : n + base);
  const moved = kept.map((s) => (isLink(s.k) ? { ...shifted(s, d, d), x: on(s.x), y: on(s.y) } : shifted(s, d, d)));
  const b = ensure(new Builder(doc), needOf(moved));
  b.push({ op: 'rows', at: b.view.at, r: b.table.rows.length, n: moved.length, rows: moved.map((s) => rowOf(b, s)) });
  let last = moved.length - 1;
  while (last > 0 && isLink(moved[last].k)) last--;
  return { ops: b.ops, sel: base + last, all: moved.map((_, i) => base + i) };
}

/**
 * A drawing as text, used by the Animator too: its alt text or a description, then the label of each shape that has
 * words. Joins and icons are left out.
 */
export function drawingText(v: DrawView): TextNode[] {
  const said = (text: string) =>
    iconOf(text)[1]
      .split(' | ')
      .map((part) => plainText(parseInline(part).filter((r) => !r.ic && r.fn === undefined)))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  const labels = v.shapes
    .filter((s) => !isLink(s.k) && s.k !== 'i')
    .map((s) => said(s.text))
    .filter(Boolean);
  const alt = v.alt.trim() || describeDrawing(v.shapes);
  return [...(alt ? [{ k: 'p' as const, runs: [{ t: alt }] }] : []), ...(labels.length ? [{ k: 'list' as const, ord: false, items: labels.map((t) => ({ runs: [{ t }] })) }] : [])];
}
