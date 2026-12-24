/**
 * Shared editing by operational transformation. docs/kernel.md §12 gives the design and the rules a server and its
 * clients keep. A server puts everyone's ops in one order; every replica applies that order.
 *
 * transform(a, b, side) is `a` as it applies once `b` has, both made against one document. `side` is a's place in the
 * order: the server transforms an op it receives as 'right' over each op appended after its version, and a client
 * transforms the server's op as 'left' over its pending ones. Where both set one thing, right (the later) wins. Where
 * both insert at one place, left's comes first. Null means b removed what a acts on. Blocks have no ids, so
 * everything is by index: blocks, characters (an icon or a footnote counts one), rows and columns.
 *
 * For every pair, a then transform(b, a, 'right') equals b then transform(a, b, 'left') (TP1, tested in
 * test/doc/sync.test.ts), except for the two differences §12 lists.
 *
 *   head × head        different keys: independent. The same key: the left becomes a write of the right's value.
 *   block op × splice  (text, cells, rows, cols, col) after the splice's span: shifts by blocks in less blocks out.
 *                      Inside the span: null.
 *   block op × move    follows its block. Ops on different blocks are independent.
 *   text × text        on one block, each replaces a range [from, to) with its runs. The right op's ends are carried
 *                      over the left's: an end before the left's range stays, one after it shifts, one strictly inside
 *                      goes to the far edge of the left's new words (a start to their end, an end to their start), one
 *                      at an edge stays outside, and a start where the left only inserted goes after the insertion. So
 *                      the right op replaces the left's words when its range held the left's whole range, and
 *                      otherwise sits beside them, clipped to the characters still there.
 *                      The left op becomes: empty, when the right's range held its range; else the characters of its
 *                      range outside the right's, with its words before or after the right's; or, when those characters
 *                      lie on both sides, a range over the right's words whose runs put them back after its own.
 *   splice × splice    the same over blocks, except that a left splice whose span the right's held is null.
 *   splice × move      a splice that only inserts: inside the moved span it goes with it; elsewhere, edges included, it
 *                      stays among the rest; where the span lands, side decides. A splice that removes blocks follows
 *                      them: inside the span, with it; holding the span where it lands among the splice's blocks,
 *                      unchanged (and the move is null); apart, it shifts.
 *   move × splice      the span grows by blocks inserted inside it and shrinks by blocks removed, null when none are
 *                      left. Its target shifts; where a splice inserts at the target, side decides.
 *   move × move        the same span: the right's target. One span inside the other: the inner goes with the outer, and
 *                      the outer moves what is left of itself, or the whole when the inner lands inside it. Apart: each
 *                      follows the other's blocks, and a span that lands inside the other's goes along with it. A move
 *                      that moves nothing stays one that moves nothing.
 *   cells × cells      different cells: independent. The same cell: a forced write beats an unforced one (an undo is
 *                      forced: invert in ops.ts), else right wins. The loser drops the cell where it ends a row of its
 *                      rectangle, and elsewhere writes the winner's value.
 *   cells × rows/cols  lines inserted before the rectangle move it; inside, they open a gap (an empty row, or '' in a
 *                      column). Lines removed drop their cells, null when none are left. Its formulas are remapped.
 *   rows × rows        as a splice of rows, except that rows inserted strictly inside removed rows are null (one op
 *   cols × cols        cannot remove rows on both sides of others) and the removal grows over them. Inserted rows
 *                      have their formulas remapped.
 *   rows × cols        inserted rows gain or lose a cell for each column.
 *   col × cols         follows its column; null when it is removed. col × col on one column: right wins.
 *
 * Pairs that cannot be reconciled with one op on each side throw Conflict: a splice across the edge of a moved span,
 * or that a moved span lands inside; two moves whose spans partly overlap, or that each land inside the other.
 */
import { apply, runLength, type Op } from './ops.ts';
import type { Doc } from './model.ts';
import { movedIn, movedOut, remapRefs, stays, type Moved } from './table.ts';

/** An operation as a client sends it. `base` is the version it was made against: the number of ops before it. */
export interface Edit {
  id: string;
  author: string;
  base: number;
  op: Op;
}
/** An edit as the server appended it, transformed over everything before it. `seq` is its place in the order, from 1. */
export type Ordered = Edit & { seq: number };

/** Thrown for two ops whose spans cross: one op on each side cannot bring the two orders to one document. */
export class Conflict extends Error {
  constructor(a: Op, b: Op) {
    super(`a ${a.op} and a ${b.op} cross: the server refuses the later`);
    this.name = 'Conflict';
  }
}

type Side = 'left' | 'right';
type Of<K extends Op['op']> = Extract<Op, { op: K }>;
type Move = Of<'move'>;
type Splice = Of<'splice'>;
type Cells = Of<'cells'>;
type TableOp = Cells | Of<'rows'> | Of<'cols'> | Of<'col'>;

const KINDS = new Set(['head', 'splice', 'move', 'text', 'cells', 'rows', 'cols', 'col']);

/**
 * `a` as it applies once `b` has, both made against one document. Null when `b` removed what `a` acts on. Throws
 * Conflict where their spans cross, and a TypeError for an unknown op.
 */
export function transform(a: Op, b: Op, side: Side): Op | null {
  for (const op of [a, b]) if (!op || typeof op !== 'object' || !KINDS.has(op.op)) throw new TypeError(`unknown op ${String((op as { op?: unknown } | null)?.op)}`);
  switch (b.op) {
    case 'head':
      return a.op === 'head' && a.key === b.key && side === 'left' ? { op: 'head', key: a.key, ...(b.value === undefined ? {} : { value: b.value }) } : a;
    case 'splice':
      if (a.op === 'head') return a;
      if (a.op === 'splice') return spliceOver(a, b, side);
      if (a.op === 'move') return moveOverSplice(a, b, side);
      return a.at < b.at ? a : a.at >= b.at + b.n ? { ...a, at: a.at + b.blocks.length - b.n } : null;
    case 'move':
      if (a.op === 'head') return a;
      if (a.op === 'splice') return spliceOverMove(a, b, side);
      if (a.op === 'move') return moveOverMove(a, b, side);
      return { ...a, at: blockTo(a.at, b) };
    case 'text':
      return a.op === 'text' && a.at === b.at ? textOver(a, b, side) : a;
    default:
      return a.op !== 'head' && a.op !== 'splice' && a.op !== 'move' && a.op !== 'text' && a.at === b.at ? overTable(a, b, side) : a;
  }
}

/**
 * Carries two lists of ops made on one document past each other. `mine` is a client's pending ops, or an undo's;
 * `theirs` is the server's. Returns mine as they apply after theirs, and theirs as they apply after mine. Each of
 * theirs passes over all of mine in turn, so later ones of mine meet it at the indexes earlier ones left. Ops that
 * come out null are dropped. Throws Conflict as transform does.
 */
export function cross(mine: Op[], theirs: Op[]): [Op[], Op[]] {
  const passed: Op[] = [];
  for (const op of theirs) {
    let t: Op | null = op;
    const next: Op[] = [];
    for (const p of mine) {
      if (!t) {
        next.push(p);
        continue;
      }
      const moved = transform(p, t, 'right');
      t = transform(t, p, 'left');
      if (moved) next.push(moved);
    }
    mine = next;
    if (t) passed.push(t);
  }
  return [mine, passed];
}

/** A client's pending ops as they apply after the server's ops `over`: the first half of `cross`. */
export const rebase = (pending: Op[], over: Op[]): Op[] => cross(pending, over)[0];

/** A snapshot with the ordered edits after it applied. */
export const applyEdits = (doc: Doc, edits: Edit[]): Doc => edits.reduce((d, e) => apply(d, e.op), doc);

/* ---------- ranges: characters in a block, blocks in a document ---------- */

/** A range [from, to) of a sequence, replaced by `len` new items. */
interface Span {
  from: number;
  to: number;
  len: number;
}

/** The right op's range once the left's has been applied (text × text in the header). */
function rightOver(r: Span, l: Span): [number, number] {
  const shift = l.len - (l.to - l.from);
  const start = (p: number) => (p < l.from ? p : p === l.from ? (l.from === l.to ? p + l.len : p) : p < l.to ? l.from + l.len : p + shift);
  const end = (p: number) => (p <= l.from ? p : p < l.to ? l.from : p + shift);
  const s = start(r.from);
  return [s, Math.max(s, end(r.to))];
}

/**
 * The left op's range once the right's has been applied. Null when the right's range held it, unless it is an
 * insertion at an edge. `holds` means the left's characters lie on both sides of the right's new ones, which the
 * range then includes.
 */
function leftOver(l: Span, r: Span): { from: number; to: number; holds: boolean } | null {
  const insert = l.from === l.to;
  if (r.from <= l.from && l.to <= r.to && !(insert && (l.from === r.from || l.from === r.to))) return null;
  const shift = r.len - (r.to - r.from);
  // Where an end outside the right's range goes. An end at the right's start stays before its new items, except that
  // an insertion there pushes the start of a range that is not an insertion.
  const at = (p: number) => (p < r.from || (p === r.from && !(r.from === r.to && !insert)) ? p : p + shift);
  const before = l.from < Math.min(l.to, r.from);
  const after = Math.max(l.from, r.to) < l.to;
  if (before && after) return { from: l.from, to: at(l.to), holds: true };
  if (before) return { from: l.from, to: Math.min(l.to, r.from), holds: false };
  if (after) return { from: at(Math.max(l.from, r.to)), to: at(l.to), holds: false };
  return { from: at(l.from), to: at(l.from), holds: false };
}

function textOver(a: Of<'text'>, b: Of<'text'>, side: Side): Of<'text'> {
  const sa = { from: a.from, to: a.to, len: runLength(a.runs) };
  const sb = { from: b.from, to: b.to, len: runLength(b.runs) };
  if (side === 'right') {
    const [from, to] = rightOver(sa, sb);
    return { ...a, from, to };
  }
  const l = leftOver(sa, sb);
  if (!l) return { ...a, from: b.from, to: b.from, runs: [] };
  return { ...a, from: l.from, to: l.to, runs: l.holds ? [...a.runs, ...b.runs] : a.runs };
}

function spliceOver(a: Splice, b: Splice, side: Side): Splice | null {
  const sa = { from: a.at, to: a.at + a.n, len: a.blocks.length };
  const sb = { from: b.at, to: b.at + b.n, len: b.blocks.length };
  if (side === 'right') {
    const [from, to] = rightOver(sa, sb);
    return { ...a, at: from, n: to - from };
  }
  const l = leftOver(sa, sb);
  if (!l) return null;
  return { ...a, at: l.from, n: l.to - l.from, blocks: l.holds ? [...a.blocks, ...b.blocks] : a.blocks };
}

/* ---------- moves ---------- */

/** Whether a move leaves every block where it was. Transformed, it still moves nothing. */
const still = (m: Move): boolean => m.n === 0 || m.to === m.at;
const nothing = (m: Move): Move => ({ ...m, at: 0, n: 0, to: 0 });

/** Where block i is once `m` has moved its span. */
function blockTo(i: number, m: Move): number {
  if (i >= m.at && i < m.at + m.n) return m.to + i - m.at;
  const r = i < m.at ? i : i - m.n;
  return r < m.to ? r : r + m.n;
}

/**
 * Where a gap between blocks is once `m` has moved its span. Inside the span it goes with it; elsewhere, edges
 * included, it stays. Where the span lands, `first` puts the gap before it.
 */
function placeTo(g: number, m: Move, first: boolean): number {
  if (g > m.at && g < m.at + m.n) return m.to + g - m.at;
  const r = g <= m.at ? g : g - m.n;
  return r < m.to || (r === m.to && first) ? r : r + m.n;
}

/**
 * How a splice that removes blocks sits against a move: inside the moved span, holding it where it lands among the
 * splice's blocks, apart from it, or across it.
 */
function relate(s: Splice, m: Move): 'inside' | 'holds' | 'apart' | 'across' {
  const end = s.at + s.n;
  if (s.at >= m.at && end <= m.at + m.n) return 'inside';
  if (m.at >= s.at && m.at + m.n <= end) return m.to >= s.at && m.to <= s.at + s.n - m.n ? 'holds' : 'across';
  if (end <= m.at || s.at >= m.at + m.n) {
    const r = s.at < m.at ? s.at : s.at - m.n;
    return m.to > r && m.to < r + s.n ? 'across' : 'apart';
  }
  return 'across';
}

function spliceOverMove(a: Splice, b: Move, side: Side): Splice {
  if (still(b)) return a;
  if (!a.n) return { ...a, at: placeTo(a.at, b, side === 'left') };
  switch (relate(a, b)) {
    case 'inside':
      return { ...a, at: b.to + a.at - b.at };
    case 'holds':
      return a;
    case 'apart':
      return { ...a, at: blockTo(a.at, b) };
    case 'across':
      throw new Conflict(a, b);
  }
}

function moveOverSplice(a: Move, b: Splice, side: Side): Move | null {
  if (still(a)) return nothing(a);
  const put = b.blocks.length;
  if (!b.n) {
    if (b.at > a.at && b.at < a.at + a.n) return { ...a, n: a.n + put };
    const r = b.at <= a.at ? b.at : b.at - a.n;
    return { ...a, at: b.at <= a.at ? a.at + put : a.at, to: r < a.to || (r === a.to && side === 'right') ? a.to + put : a.to };
  }
  switch (relate(b, a)) {
    case 'inside': {
      const n = a.n - b.n + put;
      return n ? { ...a, n } : null;
    }
    case 'holds':
      return null;
    case 'apart': {
      const r = b.at < a.at ? b.at : b.at - a.n;
      return { ...a, at: b.at < a.at ? a.at - b.n + put : a.at, to: a.to <= r ? a.to : a.to - b.n + put };
    }
    case 'across':
      throw new Conflict(a, b);
  }
}

function moveOverMove(a: Move, b: Move, side: Side): Move {
  if (still(a)) return nothing(a);
  if (still(b)) return a;
  const [a0, a1, b0, b1] = [a.at, a.at + a.n, b.at, b.at + b.n];
  if (a0 === b0 && a1 === b1) return { ...a, at: b.to, to: side === 'right' ? a.to : b.to };
  // a's span is inside b's, so it goes with b.
  if (a0 >= b0 && a1 <= b1) return { ...a, at: b.to + a0 - b0, to: placeTo(a.to, { ...b, n: b.n - a.n }, side === 'left') };
  if (b0 >= a0 && b1 <= a1) {
    // b's span is inside a's. If it lands inside what is left of a's, a moves the whole; else a moves what is left.
    const rest = a.n - b.n;
    if (b.to > a0 && b.to < a0 + rest) return a;
    const g = b.to <= a0 ? b.to : b.to - rest;
    return { ...a, at: b.to <= a0 ? a0 + b.n : a0, n: rest, to: a.to < g || (a.to === g && side === 'left') ? a.to : a.to + b.n };
  }
  if (a1 <= b0 || b1 <= a0) {
    const ar = a0 < b0 ? a0 : a0 - b.n;
    const br = b0 < a0 ? b0 : b0 - a.n;
    const bIn = b.to > ar && b.to < ar + a.n;
    if (bIn && a.to > br && a.to < br + b.n) throw new Conflict(a, b);
    if (bIn) return { ...a, at: blockTo(a0, b), n: a.n + b.n, to: a.to <= br ? a.to : a.to - b.n };
    return { ...a, at: blockTo(a0, b), to: placeTo(a.to, { ...b, at: br, to: b.to <= ar ? b.to : b.to - a.n }, side === 'left') };
  }
  throw new Conflict(a, b);
}

/* ---------- tables ---------- */

/** Rows or columns inserted (k of them before p) or removed ([p, p + k)). */
interface Lines {
  p: number;
  k: number;
  put: boolean;
}
const rowsOf = (o: Of<'rows'>): Lines => ({ p: o.r, k: o.rows ? o.rows.length : o.n, put: !!o.rows });
const colsOf = (o: Of<'cols'>): Lines => ({ p: o.c, k: o.cols ? o.cols.length : o.n, put: !!o.cols });

/** Lines `a` once lines `b` have been inserted or removed. */
function linesOver(a: Lines, b: Lines, side: Side): Lines | null {
  if (a.put && b.put) return a.p < b.p || (a.p === b.p && side === 'left') ? a : { ...a, p: a.p + b.k };
  if (a.put) return a.p <= b.p ? a : a.p >= b.p + b.k ? { ...a, p: a.p - b.k } : null;
  if (b.put) return b.p <= a.p ? { ...a, p: a.p + b.k } : b.p >= a.p + a.k ? a : { ...a, k: a.k + b.k };
  const lost = Math.max(0, Math.min(a.p + a.k, b.p + b.k) - Math.max(a.p, b.p));
  return lost === a.k ? null : { ...a, p: a.p < b.p ? a.p : Math.max(b.p, a.p - b.k), k: a.k - lost };
}

/** Remaps formulas over inserted or removed lines, as `apply` does for the table (remapRefs). */
function remap(values: string[][], l: Lines, axis: 'r' | 'c'): string[][] {
  const moved: Moved = l.put ? movedIn(l.p, l.k) : movedOut(l.p, l.p + l.k - 1);
  const gone = l.put ? {} : axis === 'r' ? { rows: [l.p, l.p + l.k - 1] as [number, number] } : { cols: [l.p, l.p + l.k - 1] as [number, number] };
  return values.map((row) => row.map((v) => (axis === 'r' ? remapRefs(v, moved, stays, gone) : remapRefs(v, stays, moved, gone))));
}

const blank = (k: number): string[] => Array.from({ length: k }, () => '');
const some = (values: string[][]): boolean => values.some((row) => row.length);

/** A rectangle without empty rows at either end. */
function trim(o: Cells): Cells {
  let { r, values } = o;
  while (values.length && !values[0].length) [r, values] = [r + 1, values.slice(1)];
  while (values.length && !values[values.length - 1].length) values = values.slice(0, -1);
  return { ...o, r, values };
}

function cellsOverLines(a: Cells, l: Lines, axis: 'r' | 'c'): Cells | null {
  let { r, c, values } = a;
  if (axis === 'r' && l.put) {
    if (l.p <= r) r += l.k;
    else if (l.p < r + values.length) values = [...values.slice(0, l.p - r), ...Array.from({ length: l.k }, (): string[] => []), ...values.slice(l.p - r)];
  } else if (axis === 'r') {
    values = values.filter((_, i) => r + i < l.p || r + i >= l.p + l.k);
    r = r < l.p ? r : Math.max(l.p, r - l.k);
  } else if (l.put) {
    if (l.p <= c) c += l.k;
    else values = values.map((row) => (l.p - c < row.length ? [...row.slice(0, l.p - c), ...blank(l.k), ...row.slice(l.p - c)] : row));
  } else {
    values = values.map((row) => row.filter((_, j) => c + j < l.p || c + j >= l.p + l.k));
    c = c < l.p ? c : Math.max(l.p, c - l.k);
  }
  if (some(a.values) && !some(values)) return null;
  return trim({ ...a, r, c, values: remap(values, l, axis) });
}

function cellsOverCells(a: Cells, b: Cells, side: Side): Cells {
  if (!a.force !== !b.force ? a.force : side === 'right') return a;
  const wrote = (r: number, c: number): string | undefined => (r >= b.r && c >= b.c ? b.values[r - b.r]?.[c - b.c] : undefined);
  const values = a.values.map((row, i) => {
    let end = row.length;
    while (end && wrote(a.r + i, a.c + end - 1) !== undefined) end--;
    return row.slice(0, end).map((v, j) => wrote(a.r + i, a.c + j) ?? v);
  });
  return trim({ ...a, values });
}

function overTable(a: TableOp, b: TableOp, side: Side): Op | null {
  switch (b.op) {
    case 'rows': {
      if (a.op === 'cells') return cellsOverLines(a, rowsOf(b), 'r');
      if (a.op !== 'rows') return a;
      const [la, lb] = [rowsOf(a), rowsOf(b)];
      const moved = linesOver(la, lb, side);
      if (!moved) return null;
      // Inserted rows get their formulas remapped as the table's are when b applies after them.
      return a.rows ? { ...a, r: moved.p, n: moved.k, rows: remap(a.rows, linesOver(lb, la, side === 'left' ? 'right' : 'left')!, 'r') } : { ...a, r: moved.p, n: moved.k };
    }
    case 'cols': {
      const l = colsOf(b);
      if (a.op === 'cells') return cellsOverLines(a, l, 'c');
      if (a.op === 'rows') {
        if (!a.rows) return a;
        const rows = a.rows.map((row) => (l.put ? (l.p < row.length ? [...row.slice(0, l.p), ...blank(l.k), ...row.slice(l.p)] : row) : [...row.slice(0, l.p), ...row.slice(l.p + l.k)]));
        return { ...a, rows: remap(rows, l, 'c') };
      }
      if (a.op === 'cols') {
        const moved = linesOver(colsOf(a), l, side);
        return moved && { ...a, c: moved.p, n: moved.k };
      }
      if (l.put) return a.c >= l.p ? { ...a, c: a.c + l.k } : a;
      return a.c < l.p ? a : a.c >= l.p + l.k ? { ...a, c: a.c - l.k } : null;
    }
    case 'cells':
      return a.op === 'cells' ? cellsOverCells(a, b, side) : a;
    case 'col':
      return a.op === 'col' && a.c === b.c && side === 'left' ? { ...a, col: b.col } : a;
    default:
      throw new TypeError(`unknown op ${String((b as { op: unknown }).op)}`);
  }
}
