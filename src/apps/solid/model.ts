/**
 * The 3D Builder's document and its geometry, with no DOM: a model built of solids, as toy blocks are, drawn by a
 * renderer of its own (view.ts) that needs no GPU, so a model prints, shows on a slide and makes a file as every
 * other document does. The document is the kernel's: a table, a solid a row, the camera in the head:
 *
 *   ---
 *   title: Desk
 *   view: 35 25
 *   ---
 *   Shape | At | Size | Turn | Style | Label
 *   --- | --- | --- | --- | --- | ---
 *   box | 0,0,0.75 | 1.6,0.8,0.05 |  | orange | Top
 *   cylinder | 0.4,0.2,0.8 | 0.08,0.08,0.15 |  | blue | Mug
 *
 * At is x,y,z of the middle of the solid's bottom (z is up), so a solid on the floor has z 0 and one on another has
 * the other's top; Size is its width, depth and height (x, y, z); Turn its turn in whole degrees, about its own
 * middle: one number about the vertical, or x,y,z. Shapes: box, sphere, cylinder, cone, pyramid, wedge, torus.
 * Style is a colour (red orange yellow green blue purple gray white; a light gray when none), and `tag` to draw the
 * solid's label over it in the picture. The head: `view:` the
 * camera's turn round the model and its height, in degrees (absent: 35 25); `perspective: yes`; `floor: no` takes the
 * floor's grid and the shadows away; `grid:` the floor's step and the snap (absent: 1); `spin: yes` turns the model
 * when it is presented (a frame every 15°); `alt:` what it shows. The picture always fits the page.
 *
 * Every command here is pure: the document and what to do, the `Op[]` that does it.
 */
import { apply, columnsOf, type Column, type Doc, type Op, type TableBlock, type TextNode } from '../../doc/index.ts';
import { t } from '../../kit/core/i18n.ts';

export const W = 640;
export const H = 400;

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'wedge', 'torus'] as const;
export type ShapeKind = (typeof SHAPES)[number];
export const COLORS = { red: '#d1453b', orange: '#e8833a', yellow: '#e9c23b', green: '#3f9e6b', blue: '#3b7dd8', purple: '#8e5cc4', gray: '#8a8f98', white: '#f2f2ef' } as const;
export type Color = keyof typeof COLORS;
/** A solid with no colour: a light gray that shades well. */
export const PLAIN = '#c9ccd2';

export type V3 = [number, number, number];

export interface Solid {
  k: ShapeKind;
  /** The middle of its bottom. */
  at: V3;
  /** Width, depth, height. */
  size: V3;
  /** Degrees about x, y, z. */
  turn: V3;
  color?: Color;
  /** Its label drawn over it in the picture (the Style word `tag`). */
  tag?: true;
  text: string;
}

export interface Camera {
  /** Degrees round the model, and above it. */
  az: number;
  el: number;
  perspective: boolean;
}

export interface SolidView {
  at: number;
  solids: Solid[];
  rows: number[];
  cols: Cols;
  camera: Camera;
  floor: boolean;
  grid: number;
  spin: boolean;
  alt: string;
}

/* ---------- numbers ---------- */

/** A number as the document writes it: at most four decimals, no trailing zeros, no "-0". */
export const num = (n: number): string => (Math.abs(n) < 1e-9 || !isFinite(n) ? '0' : String(+n.toFixed(4)));
const nums = (text: string): number[] => (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number).filter(isFinite);
const v3Text = (v: V3) => v.map(num).join(',');
/** A turn as written: none, the one number about the vertical, or all three. */
const turnText = (v: V3) => (v.every((n) => !norm(n)) ? '' : !norm(v[0]) && !norm(v[1]) ? String(norm(v[2])) : v.map(norm).join(','));
/** Degrees as kept: whole, -179 to 180. */
export const norm = (deg: number): number => {
  const d = ((Math.round(deg) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
};

/* ---------- reading ---------- */

const FIELDS = ['shape', 'at', 'size', 'turn', 'style', 'label'] as const;
type Field = (typeof FIELDS)[number];
const NAMES: Record<Field, string> = { shape: 'Shape', at: 'At', size: 'Size', turn: 'Turn', style: 'Style', label: 'Label' };
const PATTERNS: Record<Field, RegExp> = {
  shape: /^(shape|kind|solid)$/,
  at: /^(at|position|place|xyz)$/,
  size: /^(size|dimensions?)$/,
  turn: /^(turn|rotation|rotate|rot)$/,
  style: /^(style|color|colour)$/,
  label: /^(label|name|text)$/,
};
export type Cols = Record<Field, number>;
const colsOf = (table: { cols: Column[] }): Cols => Object.fromEntries(FIELDS.map((f, i) => [f, columnsOf(table, ...FIELDS.map((g) => PATTERNS[g]))[i]])) as Cols;
const NONE: Cols = { shape: -1, at: -1, size: -1, turn: -1, style: -1, label: -1 };
const NAMED: Record<string, ShapeKind> = {
  cube: 'box',
  block: 'box',
  ball: 'sphere',
  cylinder: 'cylinder',
  tube: 'cylinder',
  disc: 'cylinder',
  ramp: 'wedge',
  ring: 'torus',
  donut: 'torus',
  doughnut: 'torus',
};

function rowSolid(row: string[], cols: Cols): Solid | null {
  const get = (f: Field) => (cols[f] >= 0 ? (row[cols[f]] ?? '').trim() : '');
  const word = get('shape').toLowerCase();
  const k = ((SHAPES as readonly string[]).includes(word) ? word : NAMED[word]) as ShapeKind | undefined;
  if (!k) return null;
  const a = nums(get('at'));
  const s = nums(get('size')).map(Math.abs);
  const r = nums(get('turn'));
  const size: V3 = s.length >= 3 ? [s[0], s[1], s[2]] : s.length === 1 ? [s[0], s[0], s[0]] : [1, 1, 1];
  const color = get('style')
    .toLowerCase()
    .split(/[\s,]+/)
    .find((w) => w in COLORS || w === 'grey') as Color | 'grey' | undefined;
  return {
    k,
    at: [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0],
    size: size.map((n) => n || 1) as V3,
    turn: r.length >= 3 ? [norm(r[0]), norm(r[1]), norm(r[2])] : [0, 0, norm(r[0] ?? 0)],
    ...(color ? { color: color === 'grey' ? 'gray' : color } : {}),
    ...(/(^|[\s,])tag($|[\s,])/i.test(get('style')) ? { tag: true as const } : {}),
    text: get('label'),
  };
}

const solidsAt = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table' && b.cols.some((c) => PATTERNS.shape.test(c.name.trim().toLowerCase())));

export function readSolids(doc: Doc): SolidView {
  const at = solidsAt(doc);
  const b = at >= 0 ? (doc.blocks[at] as TableBlock) : null;
  const cols = b ? colsOf(b) : NONE;
  const solids: Solid[] = [];
  const rows: number[] = [];
  b?.rows.forEach((row, r) => {
    const s = rowSolid(row, cols);
    if (s) (solids.push(s), rows.push(r));
  });
  const h = doc.head;
  const v = nums(h.view ?? '');
  const no = (x: string | undefined) => /^(no|off|false|0|none|hidden)$/i.test((x ?? '').trim());
  const yes = (x: string | undefined) => /^(yes|on|true|1)$/i.test((x ?? '').trim());
  const grid = Math.abs(parseFloat(h.grid ?? '')) || 1;
  return {
    at,
    solids,
    rows,
    cols,
    camera: { az: norm(v[0] ?? 35), el: Math.max(-89, Math.min(89, Math.round(v[1] ?? 25))), perspective: yes(h.perspective) },
    floor: !no(h.floor),
    grid,
    spin: yes(h.spin),
    alt: h.alt ?? '',
  };
}

/* ---------- vectors ---------- */

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rad = (d: number) => (d * Math.PI) / 180;
/** A point turned about x, then y, then z, in degrees. */
export function turned(p: V3, [rx, ry, rz]: V3): V3 {
  let [x, y, z] = p;
  if (rx) [y, z] = [y * Math.cos(rad(rx)) - z * Math.sin(rad(rx)), y * Math.sin(rad(rx)) + z * Math.cos(rad(rx))];
  if (ry) [x, z] = [x * Math.cos(rad(ry)) + z * Math.sin(rad(ry)), -x * Math.sin(rad(ry)) + z * Math.cos(rad(ry))];
  if (rz) [x, y] = [x * Math.cos(rad(rz)) - y * Math.sin(rad(rz)), x * Math.sin(rad(rz)) + y * Math.cos(rad(rz))];
  return [x, y, z];
}

/* ---------- meshes ---------- */

/** A face: its corners in order, and a point inside the solid, to turn its normal outward. */
export interface Face {
  pts: V3[];
  inside: V3;
}

const ring = (n: number, f: (a: number, i: number) => V3): V3[] => Array.from({ length: n }, (_, i) => f((2 * Math.PI * i) / n, i));

/** A solid's faces in its own frame: the middle of its bottom at the origin, a unit wide, deep and high. Round ones in `n` steps. */
function unitFaces(k: ShapeKind, n = 24): Face[] {
  const C: V3 = [0, 0, 0.5];
  const quad = (a: V3, b: V3, c: V3, d: V3, inside = C): Face => ({ pts: [a, b, c, d], inside });
  switch (k) {
    case 'box': {
      const p = (x: number, y: number, z: number): V3 => [x - 0.5, y - 0.5, z];
      return [
        quad(p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0)),
        quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)),
        quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)),
        quad(p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)),
        quad(p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1)),
        quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)),
      ];
    }
    case 'wedge': {
      // A ramp: its full height at the back (y = 0.5), down to nothing at the front.
      const p = (x: number, y: number, z: number): V3 => [x - 0.5, y - 0.5, z];
      const inside: V3 = [0, 0.2, 0.3];
      return [
        { pts: [p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0)], inside },
        { pts: [p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1)], inside },
        { pts: [p(0, 0, 0), p(1, 0, 0), p(1, 1, 1), p(0, 1, 1)], inside },
        { pts: [p(0, 0, 0), p(0, 1, 0), p(0, 1, 1)], inside },
        { pts: [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], inside },
      ];
    }
    case 'pyramid': {
      const top: V3 = [0, 0, 1];
      const b: V3[] = [
        [-0.5, -0.5, 0],
        [0.5, -0.5, 0],
        [0.5, 0.5, 0],
        [-0.5, 0.5, 0],
      ];
      const inside: V3 = [0, 0, 0.25];
      return [{ pts: b, inside }, ...b.map((p, i) => ({ pts: [p, b[(i + 1) % 4], top], inside }))];
    }
    case 'cylinder':
    case 'cone': {
      const bottom = ring(n, (a) => [Math.cos(a) / 2, Math.sin(a) / 2, 0]);
      const cone = k === 'cone';
      const inside: V3 = [0, 0, cone ? 0.25 : 0.5];
      const top = ring(n, (a) => [Math.cos(a) / 2, Math.sin(a) / 2, 1]);
      const sides = bottom.map((p, i): Face => (cone ? { pts: [p, bottom[(i + 1) % n], [0, 0, 1]], inside } : { pts: [p, bottom[(i + 1) % n], top[(i + 1) % n], top[i]], inside }));
      return [{ pts: bottom, inside }, ...(cone ? [] : [{ pts: top, inside }]), ...sides];
    }
    case 'sphere': {
      const lat = Math.max(6, Math.round(n / 2.4));
      const at = (i: number, j: number): V3 => {
        const th = (Math.PI * i) / lat;
        const ph = (2 * Math.PI * j) / n;
        return [(Math.sin(th) * Math.cos(ph)) / 2, (Math.sin(th) * Math.sin(ph)) / 2, 0.5 - Math.cos(th) / 2];
      };
      const out: Face[] = [];
      for (let i = 0; i < lat; i++)
        for (let j = 0; j < n; j++) {
          const pts = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
          out.push({ pts: i === 0 ? [pts[0], pts[2], pts[3]] : i === lat - 1 ? [pts[0], pts[1], pts[2]] : pts, inside: C });
        }
      return out;
    }
    case 'torus': {
      // The tube as thick as the solid is high; the ring as wide as the rest. Each face turned out from the tube's own middle.
      const r = 0.25;
      const R = 0.5 - r;
      const m = Math.max(8, Math.round(n / 2));
      const at = (u: number, v: number): V3 => [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), 0.5 + r * Math.sin(v) * 2];
      const out: Face[] = [];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const [u0, u1] = [(2 * Math.PI * i) / n, (2 * Math.PI * (i + 1)) / n];
          const [v0, v1] = [(2 * Math.PI * j) / m, (2 * Math.PI * (j + 1)) / m];
          const um = (u0 + u1) / 2;
          out.push({ pts: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], inside: [R * Math.cos(um), R * Math.sin(um), 0.5] });
        }
      return out;
    }
  }
}

/** A solid's faces in the world: sized, turned about its middle, placed; each with its outward normal. */
export function solidFaces(s: Solid, n = 24): { pts: V3[]; normal: V3 }[] {
  const [w, d, h] = s.size;
  const mid: V3 = [0, 0, h / 2];
  const place = (p: V3): V3 => {
    const q = turned(sub([p[0] * w, p[1] * d, p[2] * h], mid), s.turn);
    return [q[0] + mid[0] + s.at[0], q[1] + mid[1] + s.at[1], q[2] + mid[2] + s.at[2]];
  };
  return unitFaces(s.k, n).map((f) => {
    const pts = f.pts.map(place);
    let normal = newell(pts);
    const centre = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length] as V3, [0, 0, 0] as V3);
    if (dot(normal, sub(centre, place(f.inside))) < 0) normal = [-normal[0], -normal[1], -normal[2]];
    return { pts, normal };
  });
}
/** A polygon's unit normal (Newell's method: right for any flat polygon, however it is wound). */
function newell(pts: V3[]): V3 {
  const n: V3 = [0, 0, 0];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** The box a solid fills in the world: [min, max]. */
export function boundsOf(s: Solid): [V3, V3] {
  const pts = solidFaces(s, 12).flatMap((f) => f.pts);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) ((lo[i] = Math.min(lo[i], p[i])), (hi[i] = Math.max(hi[i], p[i])));
  return [lo, hi];
}

/* ---------- the camera ---------- */

/** The camera's three directions in the world: to its right, its up, and back toward it (az 0 looks from the front, -y, toward +y). */
export function axesOf(c: Camera): { right: V3; up: V3; back: V3 } {
  const a = rad(c.az);
  const e = rad(c.el);
  return {
    right: [Math.cos(a), Math.sin(a), 0],
    up: [-Math.sin(a) * Math.sin(e), Math.cos(a) * Math.sin(e), Math.cos(e)],
    back: [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)],
  };
}
/** A point in the camera's frame: x to the right, y up, z toward the viewer. */
export function toCamera(p: V3, c: Camera): V3 {
  const { right, up, back } = axesOf(c);
  return [dot(p, right), dot(p, up), dot(p, back)];
}

/** The page's view of the model: where a world point lands, in px, and how deep it is (larger is nearer). */
export interface Lens {
  px(p: V3): [number, number, number];
  /** px per unit of the world at the model's middle. */
  scale: number;
  camera: Camera;
}

/**
 * A lens that fits the solids (and the floor under them) on a page of this size, with a margin. In perspective the
 * camera stands three times the model's size away. `fit` gives the points to fit, where the editor holds the lens still.
 */
export function lensOf(v: Pick<SolidView, 'solids' | 'camera' | 'floor' | 'grid'>, w = W, h = H, pad = 28): Lens {
  const c = v.camera;
  const pts = fitPoints(v);
  const cam = pts.map((p) => toCamera(p, c));
  const lo = [0, 1, 2].map((i) => Math.min(...cam.map((q) => q[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...cam.map((q) => q[i])));
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6);
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const dist = size * 3;
  const persp = (q: V3) => (c.perspective ? dist / (dist - (q[2] - mid[2])) : 1);
  // The model's projected extent, as it will be drawn, decides the scale.
  const flat = cam.map((q) => [(q[0] - mid[0]) * persp(q), (q[1] - mid[1]) * persp(q)]);
  const fw = Math.max(...flat.map((f) => f[0])) - Math.min(...flat.map((f) => f[0])) || 1;
  const fh = Math.max(...flat.map((f) => f[1])) - Math.min(...flat.map((f) => f[1])) || 1;
  const cx = (Math.max(...flat.map((f) => f[0])) + Math.min(...flat.map((f) => f[0]))) / 2;
  const cy = (Math.max(...flat.map((f) => f[1])) + Math.min(...flat.map((f) => f[1]))) / 2;
  const scale = Math.min((w - 2 * pad) / fw, (h - 2 * pad) / fh);
  return {
    scale,
    camera: c,
    px: (p) => {
      const q = toCamera(p, c);
      const k = persp(q);
      return [w / 2 + ((q[0] - mid[0]) * k - cx) * scale, h / 2 - ((q[1] - mid[1]) * k - cy) * scale, q[2]];
    },
  };
}
/** The points a picture must hold: every solid's corners, and the floor's square under them. */
function fitPoints(v: Pick<SolidView, 'solids' | 'floor' | 'grid'>): V3[] {
  if (!v.solids.length) return [...floorSquare([-2, -2, 0], [2, 2, 0], v.grid)];
  const boxes = v.solids.map(boundsOf);
  const lo: V3 = [Math.min(...boxes.map((b) => b[0][0])), Math.min(...boxes.map((b) => b[0][1])), Math.min(0, ...boxes.map((b) => b[0][2]))];
  const hi: V3 = [Math.max(...boxes.map((b) => b[1][0])), Math.max(...boxes.map((b) => b[1][1])), Math.max(...boxes.map((b) => b[1][2]))];
  const corners = boxes.flatMap(([a, b]) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]] as V3));
  return v.floor ? [...corners, ...floorSquare(lo, hi, v.grid)] : corners;
}
/** The floor's square: the solids' footprint, out to the next whole step of the grid and one more. */
function floorSquare(lo: V3, hi: V3, step: number): [V3, V3, V3, V3] {
  const a = Math.floor(lo[0] / step - 0.5) * step;
  const b = Math.floor(lo[1] / step - 0.5) * step;
  const c = Math.ceil(hi[0] / step + 0.5) * step;
  const d = Math.ceil(hi[1] / step + 0.5) * step;
  return [
    [a, b, 0],
    [c, b, 0],
    [c, d, 0],
    [a, d, 0],
  ];
}
/** The floor's square for these solids. */
export function floorOf(v: Pick<SolidView, 'solids' | 'grid'>): [V3, V3, V3, V3] {
  if (!v.solids.length) return floorSquare([-2, -2, 0], [2, 2, 0], v.grid);
  const boxes = v.solids.map(boundsOf);
  return floorSquare([Math.min(...boxes.map((b) => b[0][0])), Math.min(...boxes.map((b) => b[0][1])), 0], [Math.max(...boxes.map((b) => b[1][0])), Math.max(...boxes.map((b) => b[1][1])), 0], v.grid);
}

/** The light, from over the viewer's left shoulder, in the camera's frame: the same look from every side. */
const LIGHT: V3 = (() => {
  const l: V3 = [-0.45, 0.65, 0.62];
  const n = Math.hypot(...l);
  return [l[0] / n, l[1] / n, l[2] / n];
})();
/** How lit a face is, 0.45 in shadow to 1 in full light. */
export const lit = (normal: V3, c: Camera): number => 0.45 + 0.55 * Math.max(0, dot(toCamera(normal, c), LIGHT));
/** A colour lit: each channel times the light. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

/* ---------- editing ---------- */

const ORDER: Color[] = ['blue', 'orange', 'green', 'purple', 'red', 'yellow'];
const solidCells = (s: Solid): Record<Field, string> => ({
  shape: s.k,
  at: v3Text(s.at),
  size: v3Text(s.size),
  turn: turnText(s.turn),
  style: [s.color, s.tag && 'tag'].filter(Boolean).join(' '),
  label: s.text.replace(/\n/g, ' '),
});

/** The table a model is born with: the six columns, these rows. */
export const solidsTable = (solids: Solid[]): TableBlock => ({
  k: 'table',
  cols: FIELDS.map((f) => ({ name: NAMES[f], type: 'text' as const })),
  rows: solids.map((s) => FIELDS.map((f) => solidCells(s)[f])),
});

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
    return readSolids(this.doc);
  }
}
function ensure(b: Builder): Builder {
  if (b.view.at < 0) return b.push({ op: 'splice', at: b.doc.blocks.length, n: 0, blocks: [solidsTable([])] });
  for (const f of FIELDS) {
    const v = b.view;
    if (v.cols[f] >= 0) continue;
    b.push({ op: 'cols', at: v.at, c: (b.doc.blocks[v.at] as TableBlock).cols.length, n: 1, cols: [{ name: NAMES[f], type: 'text' }] });
  }
  return b;
}
const rowOf = (b: Builder, s: Solid): string[] => {
  const v = b.view;
  const row = (b.doc.blocks[v.at] as TableBlock).cols.map(() => '');
  const cells = solidCells(s);
  for (const f of FIELDS) if (v.cols[f] >= 0) row[v.cols[f]] = cells[f];
  return row;
};

export function addSolids(doc: Doc, solids: Solid[]): Op[] {
  if (!solids.length) return [];
  const b = ensure(new Builder(doc));
  const r = (b.doc.blocks[b.view.at] as TableBlock).rows.length;
  return b.push({ op: 'rows', at: b.view.at, r, n: solids.length, rows: solids.map((s) => rowOf(b, s)) }).ops;
}
/** Solids changed, each to what it is given: the cells of their rows that differ. */
export function setSolids(doc: Doc, changes: [number, Solid][]): Op[] {
  const b = ensure(new Builder(doc));
  for (const [i, s] of changes) {
    const v = b.view;
    if (!v.solids[i]) continue;
    const r = v.rows[i];
    const row = (b.doc.blocks[v.at] as TableBlock).rows[r];
    const want = rowOf(b, s);
    for (let c = 0; c < want.length; c++) if ((row[c] ?? '') !== want[c] && FIELDS.some((f) => v.cols[f] === c)) b.push({ op: 'cells', at: v.at, r, c, values: [[want[c]]] });
  }
  return b.ops;
}
/** The chosen solids, each made what `change` makes of it. */
export function changeSolids(doc: Doc, picked: number[], change: (s: Solid) => Solid): Op[] {
  const v = readSolids(doc);
  return setSolids(
    doc,
    picked.filter((i) => v.solids[i]).map((i) => [i, change(v.solids[i])]),
  );
}
export function removeSolids(doc: Doc, picked: number[]): Op[] {
  const v = readSolids(doc);
  const b = new Builder(doc);
  for (const i of [...new Set(picked)].filter((i) => v.solids[i]).sort((a, c) => c - a)) b.push({ op: 'rows', at: v.at, r: v.rows[i], n: 1 });
  return b.ops;
}

/** Numbers kept clean of a sum's noise, to four places. */
const clean = (n: number) => +n.toFixed(4);
/** Solids moved by d. */
export const moveSolids = (doc: Doc, picked: number[], d: V3): Op[] =>
  changeSolids(doc, picked, (s) => ({ ...s, at: [clean(s.at[0] + d[0]), clean(s.at[1] + d[1]), clean(Math.max(0, s.at[2] + d[2]))] }));
/** Solids grown (or shrunk) by d, never below a hundredth. */
export const growSolids = (doc: Doc, picked: number[], d: V3): Op[] => changeSolids(doc, picked, (s) => ({ ...s, size: s.size.map((n, i) => clean(Math.max(0.01, n + d[i]))) as V3 }));
/** Solids turned about the vertical by `deg`. */
export const turnSolids = (doc: Doc, picked: number[], deg: number): Op[] => changeSolids(doc, picked, (s) => ({ ...s, turn: [s.turn[0], s.turn[1], norm(s.turn[2] + deg)] }));

/** Where a new solid goes: on top of the one in hand, else on the floor beside the rest. */
export function placeFor(v: SolidView, k: ShapeKind, on: number): Solid {
  // A new solid is a step of the grid each way (a ring flatter), so it suits the model's scale.
  const g = v.grid;
  const size: V3 = k === 'torus' ? [g, g, clean(g * 0.4)] : [g, g, g];
  const base = v.solids[on];
  if (base) {
    const [lo, hi] = boundsOf(base);
    return { k, at: [clean((lo[0] + hi[0]) / 2), clean((lo[1] + hi[1]) / 2), clean(hi[2])], size, turn: [0, 0, 0], text: '', color: ORDER[v.solids.length % ORDER.length] };
  }
  const right = v.solids.length ? Math.max(...v.solids.map((s) => boundsOf(s)[1][0])) : -0.5 - v.grid;
  const x = Math.ceil((right + 0.5 + v.grid * 0.5) / v.grid) * v.grid;
  return { k, at: [clean(x), 0, 0], size, turn: [0, 0, 0], text: '', color: ORDER[v.solids.length % ORDER.length] };
}

/** Solids copied, each a step of the grid to the right, so the copy shows. */
export function duplicateSolids(doc: Doc, picked: number[]): { ops: Op[]; now: number[] } {
  const v = readSolids(doc);
  const pick = picked.filter((i) => v.solids[i]);
  const copies = pick.map((i) => {
    const s = v.solids[i];
    const [lo, hi] = boundsOf(s);
    return { ...s, at: [clean(s.at[0] + Math.max(v.grid, Math.ceil((hi[0] - lo[0]) / v.grid) * v.grid)), s.at[1], s.at[2]] as V3 };
  });
  return { ops: addSolids(doc, copies), now: copies.map((_, j) => v.solids.length + j) };
}

/** A head key set, or taken out when the value is empty or undefined. */
export const setHead = (doc: Doc, key: string, value: string | undefined): Op[] => ((doc.head[key] ?? '') === (value ?? '').trim() ? [] : [{ op: 'head', key, value: value?.trim() || undefined }]);
/** The camera put where it is looked from: written as two whole degrees (the default's 35 25 is left out). */
export function setView(doc: Doc, az: number, el: number): Op[] {
  const text = `${norm(az)} ${Math.max(-89, Math.min(89, Math.round(el)))}`;
  return setHead(doc, 'view', text === '35 25' ? undefined : text);
}

/* ---------- in words ---------- */

/** The solid another one sits on: its bottom at the other's top, over it. -1 for the floor or nothing. */
export function restsOn(solids: Solid[], i: number): number {
  const [lo, hi] = boundsOf(solids[i]);
  if (lo[2] < 1e-3) return -1;
  let best = -1;
  solids.forEach((o, j) => {
    if (j === i) return;
    const [a, b] = boundsOf(o);
    const over = lo[0] < b[0] && hi[0] > a[0] && lo[1] < b[1] && hi[1] > a[1];
    if (over && Math.abs(b[2] - lo[2]) < Math.max(0.02, (hi[2] - lo[2]) * 0.05)) best = j;
  });
  return best;
}

const SHAPE_WORDS: Record<ShapeKind, () => string> = {
  box: () => t('solid-shape-box'),
  sphere: () => t('solid-shape-sphere'),
  cylinder: () => t('solid-shape-cylinder'),
  cone: () => t('solid-shape-cone'),
  pyramid: () => t('solid-shape-pyramid'),
  wedge: () => t('solid-shape-wedge'),
  torus: () => t('solid-shape-torus'),
};
const COLOR_WORDS: Record<Color, () => string> = {
  red: () => t('solid-color-red'),
  orange: () => t('solid-color-orange'),
  yellow: () => t('solid-color-yellow'),
  green: () => t('solid-color-green'),
  blue: () => t('solid-color-blue'),
  purple: () => t('solid-color-purple'),
  gray: () => t('solid-color-gray'),
  white: () => t('solid-color-white'),
};
/** A solid as a person says it: "a blue cylinder, Mug, on Top". */
function solidWords(solids: Solid[], i: number): string {
  const s = solids[i];
  const what = SHAPE_WORDS[s.k]();
  const named = s.text.trim();
  const under = restsOn(solids, i);
  const head = s.color ? t('solid-colored-thing', { color: COLOR_WORDS[s.color](), thing: what }) : what;
  const size = s.size.map(num).join(' × ');
  const base = `${head}${named ? `, ${named}` : ''} (${size})`;
  if (under < 0) return s.at[2] < 1e-3 ? t('solid-on-the-floor', { thing: base }) : base;
  const other = solids[under];
  return t('solid-on-top-of', { thing: base, other: other.text.trim() || SHAPE_WORDS[other.k]() });
}
/** What the model shows, made from its solids, when nobody wrote it. */
export function describeSolids(v: SolidView): string {
  if (!v.solids.length) return t('solid-empty-model');
  const named = v.solids.map((s) => s.text.trim()).filter(Boolean);
  return named.length ? t('solid-model-of', { n: v.solids.length, things: named.join(', ') }) : t('solid-model-of-n', { n: v.solids.length });
}
export function solidText(v: SolidView): TextNode[] {
  return [
    { k: 'p', runs: [{ t: v.alt.trim() || describeSolids(v) }] },
    ...(v.solids.length ? [{ k: 'list' as const, ord: false, items: v.solids.map((_, i) => ({ runs: [{ t: solidWords(v.solids, i) }] })) }] : []),
  ];
}

/* ---------- files ---------- */

/** The model as triangles, every face fanned from its first corner. */
function triangles(v: SolidView): { normal: V3; pts: [V3, V3, V3] }[] {
  return v.solids.flatMap((s) => solidFaces(s, 32).flatMap((f) => f.pts.slice(1, -1).map((p, i) => ({ normal: f.normal, pts: [f.pts[0], p, f.pts[i + 2]] as [V3, V3, V3] }))));
}
/** An STL file, ASCII, for a 3D printer's slicer: every triangle wound so its normal faces out. */
export function toStl(v: SolidView, name = 'model'): string {
  const f = (n: number) => (+n.toFixed(5)).toString();
  const out = [`solid ${name.replace(/\s+/g, '_') || 'model'}`];
  for (const tr of triangles(v)) {
    const [a, b, c] = tr.pts;
    const n = newell([a, b, c]);
    const [p, q, r] = dot(n, tr.normal) < 0 ? [a, c, b] : [a, b, c];
    out.push(`  facet normal ${tr.normal.map(f).join(' ')}`, '    outer loop', ...[p, q, r].map((x) => `      vertex ${x.map(f).join(' ')}`), '    endloop', '  endfacet');
  }
  out.push(`endsolid ${name.replace(/\s+/g, '_') || 'model'}`);
  return out.join('\n') + '\n';
}
/** A Wavefront OBJ file: an object a solid, each face as it is, wound outward. */
export function toObj(v: SolidView): string {
  const out = ['# Tiny Little Office, 3D Builder'];
  let at = 1;
  v.solids.forEach((s, i) => {
    out.push(`o ${(s.text.trim() || `${s.k}${i + 1}`).replace(/\s+/g, '_')}`);
    for (const face of solidFaces(s, 32)) {
      const pts = dot(newell(face.pts), face.normal) < 0 ? [...face.pts].reverse() : face.pts;
      for (const p of pts) out.push(`v ${p.map((n) => (+n.toFixed(5)).toString()).join(' ')}`);
      out.push(`f ${pts.map((_, k) => at + k).join(' ')}`);
      at += pts.length;
    }
  });
  return out.join('\n') + '\n';
}
