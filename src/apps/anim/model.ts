/**
 * The Animator's model. A motion is the Drawing Tool's table of shapes (src/apps/draw/model.ts), with a second table
 * of keys:
 *
 *   ---
 *   frames: 24
 *   fps: 8
 *   loop: bounce
 *   ---
 *   Kind | X | Y | W | H | Style | Label
 *   --- | --- | --- | --- | --- | --- | ---
 *   i | 8 | 36 | 8 | 8 | 0b | rocket
 *
 *   Shape | Keys
 *   --- | ---
 *   0 | 0,0,0,0,1,0; 23,200,-200,100,1,-30,d
 *
 * A shape is numbered by its row, from 0. Its keys are separated by ";", each
 * `t,dx,dy,z,s,r[,fx[,p<corners>][,u<turn>]]`:
 *
 *   t       the frame
 *   dx, dy  the offset in px from where the shape was drawn
 *   z       the depth, -200 to 200. A higher one is drawn in front, and one below 0 is dimmed. The size stays the
 *           same.
 *   s       the size, 1 as drawn
 *   r       the spin in degrees, added to the drawing's own turn
 *   fx      letters of EFFECTS
 *   p       a pen shape's corners: "p0:0/100:50/0:100"
 *   u       the turn about the upright axis in degrees: "u180" is a card turned over
 *
 * Values between two keys are interpolated linearly. The head has `frames` (2 to 120, by default 24), `fps` (1 to 30,
 * by default 8) and `loop`: absent for forever, "once", a number of times, or "bounce" for forward and back.
 *
 * A plain drawing is also a valid motion in which nothing moves. Every command returns the operations that make the
 * change, and the keys follow their shapes.
 */
import { applyAll, column, columnsOf, plainText, type Block, type Doc, type Op, type Run, type TableBlock } from '../../doc/index.ts';
import {
  bounds,
  duplicate as drawDuplicate,
  readDrawing,
  removeShape as drawRemove,
  isLink,
  pasteShapes,
  ptsOf,
  ptsText,
  shapeCells,
  shapesTable,
  H,
  W,
  type DrawView,
  type Shape,
} from '../draw/model.ts';

export const DEFAULT_FRAMES = 24;
export const MIN_FRAMES = 2;
export const MAX_FRAMES = 120;
export const MIN_FPS = 1;
export const MAX_FPS = 30;
export const DEFAULT_FPS = 8;
/** How the motion repeats. 'bounce' plays forward and back, forever. */
export type Loop = 'forever' | 'once' | 'bounce' | number;
/** The greatest depth, either way. */
export const MAX_Z = 200;

/** The effects by letter, in the menu's order. `name` is a key for t(). */
export const EFFECTS: { letter: string; name: string }[] = [
  { letter: 'i', name: 'Impact' },
  { letter: '3', name: '3D' },
  { letter: 'd', name: 'Shadow' },
  { letter: 'n', name: 'Neon' },
  { letter: 'o', name: 'Outline' },
  { letter: 'g', name: 'Rainbow' },
  { letter: 'm', name: 'Mirror' },
  { letter: 'w', name: 'Wobble' },
  { letter: 'b', name: 'Blur' },
];

export interface Key {
  /** The frame. */
  t: number;
  /** The offset from where the shape was drawn, in px. */
  dx: number;
  dy: number;
  /** The depth. A higher one is in front. */
  z: number;
  /** The size, 1 as drawn. */
  s: number;
  /** The spin in the plane, in degrees. */
  r: number;
  /** The turn about the upright axis, in degrees. Absent for none. */
  u?: number;
  /** Letters of EFFECTS. */
  fx: string;
  /** A pen shape's corners, in hundredths of its box. Interpolated when the next key has as many. */
  pts?: number[];
}

/** A motion read from the document. */
export interface AnimView {
  frames: number;
  fps: number;
  loop: Loop;
  /** The document as the Drawing Tool reads it. */
  draw: DrawView;
  shapes: Shape[];
  /** Each shape's keys, by frame. Empty for a shape that does not move. */
  keys: Key[][];
  /** The keys table's block, or -1. */
  keysAt: number;
  alt: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A key that leaves the shape as drawn. */
export const restKey = (t: number): Key => ({ t, dx: 0, dy: 0, z: 0, s: 1, r: 0, fx: '' });

/** The opacity for a depth: 1 at 0 and in front, down to two thirds at the back. */
export const depthDim = (z: number) => (z < 0 ? Math.round((1 - Math.min(-z, MAX_Z) / MAX_Z / 3) * 100) / 100 : 1);
/** The width of a turned shape: cos(turn). It is 0 at 90° and negative, so mirrored, beyond. */
export const turnScale = (u: number | undefined) => {
  const c = Math.cos(((u ?? 0) * Math.PI) / 180);
  return Math.abs(c) < 1e-9 ? 0 : c;
};

const sortKeys = (keys: Key[]) => keys.sort((p, q) => p.t - q.t);
const letters = (fx: string) => [...new Set(fx.replace(/[^3dnogmwbi]/g, ''))].join('');

/** The keys table: the first table with a Keys column. */
export const keysAt = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table' && b.cols.some((c) => /^keys$/i.test(c.name.trim())));

/** The number of frames from the head, 2 to 120. */
const framesOf = (v: string | undefined) => {
  const n = parseInt(v ?? '', 10);
  return Number.isFinite(n) ? clamp(n, 2, MAX_FRAMES) : DEFAULT_FRAMES;
};
const fpsOf = (v: string | undefined) => {
  const n = parseInt(v ?? '', 10);
  return Number.isFinite(n) ? clamp(n, MIN_FPS, MAX_FPS) : DEFAULT_FPS;
};
/** The repeat from the head. "1" is once, and anything unknown is forever. */
export function loopOf(v: string | undefined): Loop {
  const w = (v ?? '').trim().toLowerCase();
  if (w === 'once' || w === '1') return 'once';
  if (w === 'bounce') return 'bounce';
  const n = parseInt(w, 10);
  return /^\d+$/.test(w) && n >= 2 ? Math.min(n, 99) : 'forever';
}
/** The repeat as the head writes it. Forever is absent. */
const loopText = (l: Loop): string | undefined => (l === 'forever' ? undefined : String(l));

/**
 * The frame to show after `f` frames' time, which may be a fraction, and whether the motion has ended. Once and a
 * number of times end on the last frame.
 */
export function playhead(frames: number, loop: Loop, f: number): { frame: number; done: boolean } {
  const n = Math.max(1, frames);
  if (loop === 'bounce') {
    const period = Math.max(1, 2 * (n - 1));
    const at = f % period;
    return { frame: at <= n - 1 ? at : period - at, done: false };
  }
  const times = loop === 'once' ? 1 : loop === 'forever' ? Infinity : loop;
  if (f >= n * times) return { frame: n - 1, done: true };
  return { frame: f % n, done: false };
}
/** The frames of one round, in order. For bounce they also go back, with each end shown once. */
export const frameOrder = (frames: number, loop: Loop): number[] => {
  const ahead = Array.from({ length: frames }, (_, i) => i);
  return loop === 'bounce' ? [...ahead, ...ahead.slice(1, -1).reverse()] : ahead;
};
/**
 * The loop count for a GIF's NETSCAPE block: 0 for forever, else the number of repeats after the first play. False
 * leaves the block out, and the GIF plays once.
 */
export const gifLoop = (loop: Loop): number | false => (loop === 'once' ? false : typeof loop === 'number' ? loop - 1 : 0);

/** A key as the cell writes it. */
const keyText = (k: Key) =>
  `${k.t},${k.dx},${k.dy},${k.z},${k.s},${k.r}${k.fx || k.pts || k.u ? `,${letters(k.fx)}` : ''}${k.pts ? `,p${ptsText(k.pts).replace(/;/g, '/')}` : ''}${k.u ? `,u${k.u}` : ''}`;

/** Reads a cell of keys, for a motion of `frames` frames. */
export function keysOf(cell: string, frames: number): Key[] {
  const out: Key[] = [];
  for (const part of cell.split(';')) {
    const [t, dx, dy, z, s, r, fx = '', ...more] = part.split(',').map((v) => v.trim());
    const n = (v: string | undefined, dflt: number) => (v !== undefined && Number.isFinite(parseFloat(v)) ? parseFloat(v) : dflt);
    if (!Number.isFinite(parseInt(t, 10))) continue;
    const at = clamp(Math.round(n(t, 0)), 0, frames - 1);
    const key: Key = {
      t: at,
      dx: Math.round(n(dx, 0)),
      dy: Math.round(n(dy, 0)),
      z: clamp(Math.round(n(z, 0)), -MAX_Z, MAX_Z),
      s: Math.max(0.1, Math.round(n(s, 1) * 10) / 10),
      r: Math.round(n(r, 0)),
      fx: letters(fx),
    };
    for (const m of more) {
      if (m.startsWith('p')) key.pts = ptsOf(m.slice(1).replace(/\//g, ';'));
      else if (m.startsWith('u') && Math.round(parseFloat(m.slice(1)))) key.u = Math.round(parseFloat(m.slice(1)));
    }
    const was = out.findIndex((k) => k.t === at);
    if (was >= 0) out.splice(was, 1);
    out.push(key);
  }
  return sortKeys(out);
}

export function readAnim(doc: Doc): AnimView {
  const draw = readDrawing(doc);
  const frames = framesOf(doc.head.frames);
  const keys: Key[][] = draw.shapes.map(() => []);
  const at = keysAt(doc);
  if (at >= 0) {
    const table = doc.blocks[at] as TableBlock;
    const [which, what] = columnsOf(table, /^shape$/, /^keys$/);
    for (const row of table.rows) {
      const i = parseInt(row[which] ?? '', 10);
      if (!keys[i]) continue;
      const more = keysOf(row[what] ?? '', frames);
      keys[i] = sortKeys([...keys[i].filter((k) => !more.some((q) => q.t === k.t)), ...more]);
    }
  }
  return { frames, fps: fpsOf(doc.head.fps), loop: loopOf(doc.head.loop), draw, shapes: draw.shapes, keys, keysAt: at, alt: draw.alt };
}

/** The keys table, with a row for each shape that has keys. Null when none has. */
function keysBlock(keys: Key[][]): TableBlock | null {
  const rows = keys.flatMap((ks, i) => (ks.length ? [[String(i), sortKeys(ks.slice()).map(keyText).join('; ')]] : []));
  return rows.length ? { k: 'table', cols: [column('Shape'), column('Keys')], rows } : null;
}

const sameTable = (a: Block | undefined, b: TableBlock | null) =>
  (!a && !b) || (!!a && !!b && a.k === 'table' && JSON.stringify(a.rows) === JSON.stringify(b.rows) && a.cols.map((c) => c.name).join('|') === b.cols.map((c) => c.name).join('|'));

/** Adds, replaces or removes the keys table. [] when nothing changes. */
function setKeys(doc: Doc, keys: Key[][]): Op[] {
  const at = keysAt(doc);
  const next = keysBlock(keys);
  if (sameTable(at >= 0 ? doc.blocks[at] : undefined, next)) return [];
  if (at < 0) return [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [next!] }];
  return [{ op: 'splice', at, n: 1, blocks: next ? [next] : [] }];
}

/** Adds `frames` and `fps` to the head when they are missing, as in a plain drawing. */
const headOps = (doc: Doc, frames: number, fps: number): Op[] => [
  ...(doc.head.frames === String(frames) ? [] : [{ op: 'head' as const, key: 'frames', value: String(frames) }]),
  ...(doc.head.fps === String(fps) ? [] : [{ op: 'head' as const, key: 'fps', value: String(fps) }]),
];

/** Shape `i` at a frame, which may be a fraction. Effects hold from a key until the next. */
export function stateAt(anim: AnimView, i: number, frame: number): Key {
  const keys = anim.keys[i] ?? [];
  if (!keys.length) return restKey(frame);
  if (frame <= keys[0].t) return { ...keys[0], t: frame };
  const last = keys[keys.length - 1];
  if (frame >= last.t) return { ...last, t: frame };
  let k = 0;
  while (keys[k + 1].t <= frame) k++;
  const p = keys[k];
  const q = keys[k + 1];
  const f = (frame - p.t) / (q.t - p.t);
  const mix = (m: number, n: number) => m + (n - m) * f;
  const out: Key = { t: frame, dx: mix(p.dx, q.dx), dy: mix(p.dy, q.dy), z: mix(p.z, q.z), s: mix(p.s, q.s), r: mix(p.r, q.r), fx: p.fx };
  if (p.u || q.u) out.u = mix(p.u ?? 0, q.u ?? 0);
  // Corners hold when the two keys have a different number of them.
  if (p.pts && q.pts && p.pts.length === q.pts.length) out.pts = p.pts.map((v, n) => mix(v, q.pts![n]));
  else if (p.pts) out.pts = p.pts;
  return out;
}

/** Whether shape `i` has a key at a frame. */
export const hasKey = (anim: AnimView, i: number, t: number) => !!anim.keys[i]?.some((k) => k.t === t);

/** A key rounded to the numbers the format keeps. */
const tidyKey = (key: Key): Key => {
  const k: Key = {
    t: Math.round(key.t),
    dx: Math.round(key.dx),
    dy: Math.round(key.dy),
    z: clamp(Math.round(key.z), -MAX_Z, MAX_Z),
    s: Math.max(0.1, Math.round(key.s * 10) / 10),
    r: Math.round(key.r),
    fx: letters(key.fx),
  };
  if (key.pts) k.pts = key.pts.map(Math.round);
  if (Math.round(key.u ?? 0)) k.u = Math.round(key.u!);
  return k;
};

/** The keys with one of shape `i`'s added or replaced. */
function keysWith(anim: AnimView, i: number, key: Key): Key[][] {
  const k = tidyKey(key);
  return anim.shapes.map((_, j) => (j === i ? sortKeys([...(anim.keys[j] ?? []).filter((q) => q.t !== k.t), k]) : (anim.keys[j] ?? [])));
}

/* ---------- commands: each returns operations ---------- */

/**
 * Sets keys for several shapes in one change. A shape whose first key is at a later frame also gets one at the start,
 * as it was drawn, so that it moves from there.
 */
export function withKeys(doc: Doc, list: { i: number; key: Key }[]): Op[] {
  const v = readAnim(doc);
  let keys = v.keys;
  for (const { i, key } of list) {
    const s = v.shapes[i];
    if (!s) continue;
    if (!keys[i]?.length && key.t > 0) keys = keysWith({ ...v, keys }, i, key.pts ? { ...restKey(0), pts: s.pts } : restKey(0));
    keys = keysWith({ ...v, keys }, i, key);
  }
  const ops = setKeys(doc, keys);
  return ops.length ? [...headOps(doc, v.frames, v.fps), ...ops] : [];
}

/** How far shape `i` may move and stay on the stage: [min dx, max dx, min dy, max dy]. */
export function room(anim: AnimView, i: number): [number, number, number, number] {
  const [x, y, w, h] = bounds(anim.shapes[i], anim.shapes);
  return [-x, W - x - w, -y, H - y - h];
}

/** Removes shape `i`'s key at frame `t`. */
export function removeKey(doc: Doc, i: number, t: number): Op[] {
  const v = readAnim(doc);
  return setKeys(
    doc,
    v.keys.map((ks, j) => (j === i ? ks.filter((k) => k.t !== t) : ks)),
  );
}

/** Sets the length and the speed, and removes the keys past the new end. */
export function setLength(doc: Doc, frames: number, fps: number): Op[] {
  const v = readAnim(doc);
  const f = clamp(Math.round(frames) || v.frames, MIN_FRAMES, MAX_FRAMES);
  const s = clamp(Math.round(fps) || v.fps, MIN_FPS, MAX_FPS);
  if (f === v.frames && s === v.fps && doc.head.frames && doc.head.fps) return [];
  return [
    ...headOps(doc, f, s),
    ...setKeys(
      doc,
      v.keys.map((ks) => ks.filter((k) => k.t < f)),
    ),
  ];
}

/**
 * Rearranges the frames: new frame n shows what old frame src[n] did. Keys move with their frames. Where two frames
 * that were not neighbors now are, the shapes get keys there, so that every frame looks as it did before.
 */
function reframe(doc: Doc, src: number[]): Op[] {
  const v = readAnim(doc);
  const last = src.length - 1;
  const keys = v.keys.map((ks, i) => {
    if (!ks.length) return ks;
    const out: Key[] = [];
    src.forEach((from, n) => {
      const own = ks.find((k) => k.t === from);
      const edge = (from > 0 && (n === 0 || src[n - 1] !== from - 1)) || (from < v.frames - 1 && (n === last || src[n + 1] !== from + 1));
      if (own) out.push({ ...own, t: n });
      else if (edge) out.push(tidyKey({ ...stateAt(v, i, from), t: n }));
    });
    return out;
  });
  return [...headOps(doc, src.length, v.fps), ...setKeys(doc, keys)];
}
const frameList = (doc: Doc) => Array.from({ length: readAnim(doc).frames }, (_, i) => i);

/** Shows frame `f` twice. [] at the greatest length. */
export function duplicateFrame(doc: Doc, f: number): Op[] {
  const src = frameList(doc);
  if (src.length >= MAX_FRAMES || !(f in src)) return [];
  src.splice(f, 0, f);
  return reframe(doc, src);
}

/** Removes frame `f`. [] at the smallest length. */
export function removeFrame(doc: Doc, f: number): Op[] {
  const src = frameList(doc);
  if (src.length <= MIN_FRAMES || !(f in src)) return [];
  src.splice(f, 1);
  return reframe(doc, src);
}

/** Swaps frame `f` with the one before (-1) or after (1). [] past either end. */
export function moveFrame(doc: Doc, f: number, by: -1 | 1): Op[] {
  const src = frameList(doc);
  const g = f + by;
  if (!(f in src) || !(g in src)) return [];
  [src[f], src[g]] = [src[g], src[f]];
  return reframe(doc, src);
}

/** Sets the repeat. */
export function setLoop(doc: Doc, loop: Loop): Op[] {
  const value = loopText(loop);
  return (doc.head.loop ?? undefined) === value ? [] : [{ op: 'head', key: 'loop', value }];
}

/**
 * A string for each shape to recognize it by after an edit: its row. For a join, the rows of the shapes it joins,
 * because their numbers change.
 */
function identities(shapes: Shape[]): string[] {
  const line = (s: Shape) => Object.values(shapeCells(s)).join('|');
  return shapes.map((s) => (isLink(s.k) ? `${s.k}|${shapeCells(s).label}|${shapes[s.x] ? line(shapes[s.x]) : s.x}|${shapes[s.y] ? line(shapes[s.y]) : s.y}` : line(s)));
}

/**
 * For each new shape, its old number, or -1 when it is new. Shapes that did not change are matched first, wherever
 * they moved, and the rest in order.
 */
export function follow(was: Shape[], now: Shape[]): number[] {
  const a = identities(was);
  const b = identities(now);
  const used = new Set<number>();
  const from = b.map((id) => {
    const j = a.findIndex((x, k) => x === id && !used.has(k));
    if (j >= 0) used.add(j);
    return j;
  });
  const left = a.map((_, j) => j).filter((j) => !used.has(j));
  return from.map((j) => (j >= 0 ? j : (left.shift() ?? -1)));
}

/** The keys table after the shapes changed, given `follow`'s map. */
const keysFollow = (after: Doc, keys: Key[][], map: number[]): Op[] =>
  setKeys(
    after,
    map.map((j) => (j >= 0 ? (keys[j] ?? []) : [])),
  );

/** Removes a shape, the joins to it and its keys. */
export function removeShape(doc: Doc, i: number): Op[] {
  const v = readAnim(doc);
  const ops = drawRemove(doc, i);
  if (!ops.length) return [];
  const after = applyAll(doc, ops);
  return [...ops, ...keysFollow(after, v.keys, follow(v.shapes, readDrawing(after).shapes))];
}

/** Copies a shape to the end, a little down and to the right, with its keys. */
export function duplicateShape(doc: Doc, i: number): Op[] {
  const v = readAnim(doc);
  const ops = drawDuplicate(doc, i);
  if (!ops.length) return [];
  const after = applyAll(doc, ops);
  return [...ops, ...setKeys(after, [...v.keys, (v.keys[i] ?? []).map((k) => ({ ...k }))])];
}

/** Removes several shapes, the last first, with the joins to them and their keys. */
export function removeShapes(doc: Doc, list: number[]): Op[] {
  const ops: Op[] = [];
  let now = doc;
  for (const i of [...new Set(list)].sort((a, b) => b - a)) {
    const step = removeShape(now, i);
    ops.push(...step);
    now = applyAll(now, step);
  }
  return ops;
}

/** Copies several shapes with their keys. `sel` is the copies' numbers. Joins are not copied. */
export function duplicateShapes(doc: Doc, list: number[]): { ops: Op[]; sel: number[] } {
  const ops: Op[] = [];
  const sel: number[] = [];
  let now = doc;
  for (const i of [...new Set(list)].sort((a, b) => a - b)) {
    const step = duplicateShape(now, i);
    if (!step.length) continue;
    ops.push(...step);
    now = applyAll(now, step);
    sel.push(readDrawing(now).shapes.length - 1);
  }
  return { ops, sel };
}

/** The listed shapes that can be a drawing of their own: a join stays only if the shapes it is attached to do. */
function keptOf(all: Shape[], list: number[]): number[] {
  const order = [...new Set(list)].filter((i) => all[i]).sort((a, b) => a - b);
  const there = (n: number) => n === -1 || (order.includes(n) && !isLink(all[n].k));
  return order.filter((i) => !isLink(all[i].k) || (there(all[i].x) && there(all[i].y) && all[i].x !== all[i].y));
}

/**
 * The listed shapes as a motion of their own, for the clipboard, with their keys, the length and the speed. The
 * Drawing Tool can paste it as a drawing.
 */
export function motionOf(doc: Doc, list: number[]): Doc | null {
  const v = readAnim(doc);
  const kept = keptOf(v.shapes, list);
  if (!kept.length) return null;
  const now = new Map(kept.map((old, n) => [old, n]));
  const shapes = kept.map((i) => (isLink(v.shapes[i].k) ? { ...v.shapes[i], x: now.get(v.shapes[i].x) ?? -1, y: now.get(v.shapes[i].y) ?? -1 } : v.shapes[i]));
  const keys = keysBlock(kept.map((i) => v.keys[i] ?? []));
  const head: Doc['head'] = { frames: String(v.frames), fps: String(v.fps) };
  if (loopText(v.loop)) head.loop = loopText(v.loop)!;
  return { head, blocks: keys ? [shapesTable(shapes), keys] : [shapesTable(shapes)] };
}

/**
 * Pastes a motion or a drawing: adds its shapes beside the originals' place, with their keys up to this motion's end.
 * `sel` is the new shapes without joins.
 */
export function pasteMotion(doc: Doc, pasted: Doc): { ops: Op[]; sel: number[] } {
  const from = readAnim(pasted);
  const kept = keptOf(
    from.shapes,
    from.shapes.map((_, i) => i),
  );
  if (!kept.length) return { ops: [], sel: [] };
  const now = new Map(kept.map((old, n) => [old, n]));
  const shapes = kept.map((i) => (isLink(from.shapes[i].k) ? { ...from.shapes[i], x: now.get(from.shapes[i].x) ?? -1, y: now.get(from.shapes[i].y) ?? -1 } : from.shapes[i]));
  const v = readAnim(doc);
  const base = v.shapes.length;
  const { ops } = pasteShapes(doc, shapes);
  if (!ops.length) return { ops: [], sel: [] };
  const after = applyAll(doc, ops);
  const keys = [...readAnim(after).shapes.map((_, j) => v.keys[j] ?? [])];
  kept.forEach((old, n) => (keys[base + n] = (from.keys[old] ?? []).filter((k) => k.t < v.frames)));
  const moving = keys.some((ks) => ks.length);
  const keyOps = setKeys(after, keys);
  return { ops: [...ops, ...(moving && keyOps.length ? headOps(after, v.frames, v.fps) : []), ...keyOps], sel: shapes.flatMap((s, n) => (isLink(s.k) ? [] : [base + n])) };
}

/** The drawing alone, for the Draw editor. */
export function drawingOf(doc: Doc): Doc {
  const at = readDrawing(doc).at;
  const head: Doc['head'] = {};
  if (doc.head.alt) head.alt = doc.head.alt;
  if (doc.head.tile) head.tile = doc.head.tile;
  return { head, blocks: at >= 0 ? [doc.blocks[at]] : [] };
}

/**
 * Puts back a drawing the Draw editor changed: its shapes, alt text and background tile. The keys follow their
 * shapes. Other fields, such as a pixel grid, are dropped.
 */
export function redraw(doc: Doc, drawing: Doc): Op[] {
  const v = readAnim(doc);
  const table = readDrawing(drawing).at >= 0 ? drawing.blocks[readDrawing(drawing).at] : null;
  const at = v.draw.at;
  const ops: Op[] = [];
  const same = at >= 0 && table && JSON.stringify(doc.blocks[at]) === JSON.stringify(table);
  if (!same) {
    if (at >= 0) ops.push({ op: 'splice', at, n: 1, blocks: table ? [table] : [] });
    else if (table) ops.push({ op: 'splice', at: 0, n: 0, blocks: [table] });
  }
  for (const key of ['alt', 'tile']) if ((doc.head[key] ?? '') !== (drawing.head[key] ?? '')) ops.push({ op: 'head', key, value: drawing.head[key] || undefined });
  if (!ops.length) return [];
  const after = applyAll(doc, ops);
  return [...ops, ...keysFollow(after, v.keys, follow(v.shapes, readDrawing(after).shapes))];
}

/**
 * Makes a motion from a document without a table of shapes: each line becomes a thing on the stage that moves from
 * left to right (":rocket:" alone is that icon), and a quote becomes the alt text. [] when there is a table, or no
 * lines.
 */
export function loosen(doc: Doc): Op[] {
  if (readDrawing(doc).at >= 0) return [];
  // An icon is written as its name between colons.
  const said = (runs: Run[]) => runs.map((r) => (r.ic ? `:${r.ic}:` : r.t)).join('');
  const words = doc.blocks
    .flatMap((b) => (b.k === 'li' ? [said(b.runs)] : b.k === 'p' || b.k === 'h' ? said(b.runs).split('\n') : []))
    .map((s) => s.trim())
    .filter(Boolean);
  if (!words.length) return [];
  const quote = doc.blocks.find((b) => b.k === 'quote');
  const shapes = words.map((l, i): Shape => {
    const ic = /^:([a-z][a-z0-9-]*):$/.exec(l);
    const y = Math.round((H * (i + 1)) / (words.length + 1) / 8) * 8 - 16;
    return ic ? { k: 'i', x: 80, y, w: 48, h: 48, f: 0, text: ic[1] } : { k: 't', x: 80, y, w: 160, h: 32, f: 0, text: l, z: 3 };
  });
  const cols = ['Kind', 'X', 'Y', 'W', 'H', 'Style', 'Label'];
  const table: TableBlock = {
    k: 'table',
    cols: cols.map(column),
    rows: shapes.map((s) => {
      const c = shapeCells(s);
      return [c.kind, c.x, c.y, c.w, c.h, c.style, c.label];
    }),
  };
  const keys = shapes.map(() => [restKey(0), { ...restKey(DEFAULT_FRAMES - 1), dx: Math.round(W * 0.6) }]);
  const ops: Op[] = [{ op: 'splice', at: 0, n: doc.blocks.length, blocks: [table, keysBlock(keys)!] }, ...headOps(doc, framesOf(doc.head.frames), fpsOf(doc.head.fps))];
  if (!doc.head.alt && quote?.k === 'quote') ops.push({ op: 'head', key: 'alt', value: plainText(quote.runs).replace(/\s+/g, ' ').trim() || undefined });
  return ops;
}
