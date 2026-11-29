/**
 * A model drawn, with no DOM and no GPU: the floor's grid, the solids' shadows straight down on it, then every face
 * of every solid seen from the camera, lit from over the viewer's shoulder and drawn back to front (the painter's
 * way: where two solids pass through each other, the nearer face's middle decides). Each face is one path, so the
 * picture is an SVG that prints, shows small and goes on a slide. The editor draws the same faces, each marked with
 * its solid, to be tapped.
 */
import type { Page } from '../../kit/core/app.ts';
import { pageSvg, r, xml } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import type { Doc } from '../../doc/index.ts';
import { COLORS, H, PLAIN, W, axesOf, boundsOf, describeSolids, floorOf, lensOf, lit, readSolids, shade, solidFaces, toCamera, type Lens, type SolidView, type V3 } from './model.ts';

/** A face as drawn: its solid, its path, its paint. */
export interface Drawn {
  i: number;
  d: string;
  fill: string;
}

const path = (pts: [number, number, number][]) => `M${pts.map(([x, y]) => `${r(x)} ${r(y)}`).join('L')}Z`;

/**
 * Every face the camera sees, back to front. The solids are put in order first: of two whose boxes lie apart along an
 * axis, the one on the camera's side of it is drawn after (a mug on a table is seen over the table's top, however big
 * the top's one face is); solids that pass through each other keep the order of their middles' depth. Within a solid
 * its faces go back to front. Turned away faces are not drawn.
 */
export function facesOf(v: SolidView, lens: Lens, n = 24): Drawn[] {
  const c = lens.camera;
  const { back } = axesOf(c);
  const boxes = v.solids.map(boundsOf);
  const depth = boxes.map(([lo, hi]) => lens.px([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2])[2]);
  const order = drawOrder(boxes, back, depth);
  const eye = c.perspective ? eyeOf(v, lens) : null;
  return order.flatMap((i) => {
    const s = v.solids[i];
    const base = s.color ? COLORS[s.color] : PLAIN;
    return solidFaces(s, n)
      .filter((f) => (eye ? -dotV(f.normal, sub(f.pts[0], eye)) : toCamera(f.normal, c)[2]) > 1e-6)
      .map((f) => {
        const px = f.pts.map(lens.px);
        return { i, d: path(px), fill: shade(base, lit(f.normal, c)), depth: px.reduce((a, p) => a + p[2], 0) / px.length };
      })
      .sort((a, b) => a.depth - b.depth)
      .map(({ i, d, fill }) => ({ i, d, fill }));
  });
}

/** The solids in the order they are drawn, farthest first (a topological order of "behind", ties by depth). */
function drawOrder(boxes: [V3, V3][], back: V3, depth: number[]): number[] {
  const n = boxes.length;
  const eps = 1e-6;
  /** Whether a is behind b: apart along an axis, a on the far side of it from the camera. */
  const behind = (a: number, b: number) => {
    const [alo, ahi] = boxes[a];
    const [blo, bhi] = boxes[b];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(back[k]) < eps) continue;
      if (ahi[k] <= blo[k] + eps && back[k] > 0) return true;
      if (alo[k] >= bhi[k] - eps && back[k] < 0) return true;
    }
    return false;
  };
  const after: number[][] = Array.from({ length: n }, () => []);
  const before = new Array(n).fill(0);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++)
      if (a !== b && behind(a, b) && !behind(b, a)) {
        after[a].push(b);
        before[b]++;
      }
  const out: number[] = [];
  const done = new Array(n).fill(false);
  while (out.length < n) {
    // Of the solids nothing is left behind, the farthest; on a cycle, the farthest of all those left.
    const free = [...Array(n).keys()].filter((i) => !done[i] && before[i] === 0);
    const pool = free.length ? free : [...Array(n).keys()].filter((i) => !done[i]);
    const i = pool.reduce((x, y) => (depth[y] < depth[x] ? y : x));
    done[i] = true;
    out.push(i);
    for (const j of after[i]) before[j]--;
  }
  return out;
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dotV = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where the eye is in perspective: back from the model's middle, three times its size. */
function eyeOf(v: SolidView, lens: Lens): V3 {
  const boxes = v.solids.map(boundsOf);
  const mid: V3 = boxes.length ? ([0, 1, 2].map((k) => (Math.min(...boxes.map((b) => b[0][k])) + Math.max(...boxes.map((b) => b[1][k]))) / 2) as V3) : [0, 0, 0];
  const size = boxes.length ? Math.max(...[0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k])) - Math.min(...boxes.map((b) => b[0][k])))) : 1;
  const a = (lens.camera.az * Math.PI) / 180;
  const e = (lens.camera.el * Math.PI) / 180;
  const back: V3 = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)];
  return [mid[0] + back[0] * size * 3, mid[1] + back[1] * size * 3, mid[2] + back[2] * size * 3];
}

/** The floor: its grid of the head's step, and each solid's shadow straight down on it (the hull of its corners). */
export function floorSvg(v: SolidView, lens: Lens, line = '#d4d4d8', shadow = '#18181b'): string {
  if (!v.floor) return '';
  const [a, , c] = floorOf(v);
  const step = v.grid;
  const lines: string[] = [];
  const steps = Math.min(200, Math.round((c[0] - a[0]) / step));
  for (let k = 0; k <= steps; k++) {
    const x = a[0] + k * step;
    lines.push(seg(lens.px([x, a[1], 0]), lens.px([x, c[1], 0])));
  }
  const rows = Math.min(200, Math.round((c[1] - a[1]) / step));
  for (let k = 0; k <= rows; k++) {
    const y = a[1] + k * step;
    lines.push(seg(lens.px([a[0], y, 0]), lens.px([c[0], y, 0])));
  }
  const shadows = v.solids
    .map((s) => hull(solidFaces(s, 16).flatMap((f) => f.pts.map((p) => lens.px([p[0], p[1], 0])))))
    .filter((h) => h.length > 2)
    .map((h) => `<path d="${path(h)}" fill="${shadow}" fill-opacity="0.12"/>`)
    .join('');
  return `<path d="${lines.join('')}" stroke="${line}" stroke-width="1" fill="none"/>${shadows}`;
}
const seg = (p: number[], q: number[]) => `M${r(p[0])} ${r(p[1])}L${r(q[0])} ${r(q[1])}`;

/** The convex hull of points on the page (Andrew's monotone chain). */
function hull(pts: [number, number, number][]): [number, number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: typeof p = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: typeof p = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** The faces as SVG: one path each, its own colour for an edge, so no seam shows between faces. */
const facesSvg = (faces: Drawn[]) => faces.map((f) => `<path d="${f.d}" fill="${f.fill}" stroke="${f.fill}" stroke-width="0.6" stroke-linejoin="round"/>`).join('');

/** The labels of the solids that show theirs (`tag`), each over the middle of its top, a halo of the paper behind it. */
export function tagsSvg(v: SolidView, lens: Lens, ink = '#18181b', paper = '#ffffff'): string {
  return v.solids
    .map((s) => {
      if (!s.tag || !s.text.trim()) return '';
      const [lo, hi] = boundsOf(s);
      const [x, y] = lens.px([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, hi[2]]);
      return `<text x="${r(x)}" y="${r(y - 10)}" font-size="13" font-weight="600" text-anchor="middle" fill="${ink}" stroke="${paper}" stroke-width="3" stroke-linejoin="round" paint-order="stroke" xml:space="preserve">${xml(s.text.trim())}</text>`;
    })
    .join('');
}

/** The model's one page, turned by `frame` steps of 15° when it spins. */
export function solidPage(doc: Doc, frame = 0, w = W, h = H): Page {
  const v0 = readSolids(doc);
  const v = frame ? { ...v0, camera: { ...v0.camera, az: v0.camera.az + frame * 15 } } : v0;
  const lens = lensOf(v, w, h);
  return { w, h, svg: floorSvg(v, lens) + facesSvg(facesOf(v, lens)) + tagsSvg(v, lens), alt: v.alt || describeSolids(v) || t('solid-empty-model') };
}

export const solidToSvg = (doc: Doc) => '<?xml version="1.0" encoding="UTF-8"?>\n' + pageSvg(solidPage(doc)) + '\n';
