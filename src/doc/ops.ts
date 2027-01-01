/**
 * Edits as operations on a document: eight primitives and the composed edits editors share. `apply` returns a new
 * document that shares every block the operation did not touch, so a view redraws only what changed. `invert` returns
 * the operations that undo one. A composed edit (Enter, Backspace, moving or indenting list items) returns a list of
 * primitives, so undo and tests handle primitives only.
 *
 * Row, column and cell edits update formulas and the lock (table.ts), and skip locked cells unless the op has
 * `force`. An op that cannot apply throws (a text op on a table, a column past Z). A rectangle of cells is clipped to
 * the table.
 */
import { attr, isAtomic, isText, normalRuns, type Attrs, type Block, type Column, type Doc, type Run, type TableBlock, type TextBlock } from './model.ts';
import { inHead, isLocked, lockText, MAX_COLS, movedIn, movedOut, remapLock, remapRefs, stays, tableAt, type Moved } from './table.ts';
import { checkBlock, fitColumn, fitRuns, keptHead, MAX_ROWS } from './json.ts';
import { oneLine } from './tlo.ts';

/** One of the eight edits, told apart by `op`. Every index counts from 0: `at` a block, `r` a table's row (the first under its header is 0), `c` a column, `from` and `to` characters. */
export type Op =
  /** Set a head key (title, by, an app's setting), or take it out (no value). A key that is new goes before the key `before`, or last without one. */
  | { op: 'head'; key: string; value?: string; before?: string }
  /** Blocks put in (n is 0), taken out (blocks is empty) or replaced, from `at`. */
  | { op: 'splice'; at: number; n: number; blocks: Block[] }
  /** `n` blocks from `at` moved before index `to`, counted in the document without them. */
  | { op: 'move'; at: number; n: number; to: number }
  /** In the text block `at`, the characters from `from` to before `to` replaced with runs; an icon or a footnote counts 1, an emoji 2 or more (UTF-16). */
  | { op: 'text'; at: number; from: number; to: number; runs: Run[] }
  /** Cells of the table at `at` written as a rectangle of rows from (r, c). What falls past the table's edge is left out, so put rows in first; a locked cell is left as it is unless `force`. */
  | { op: 'cells'; at: number; r: number; c: number; values: string[][]; force?: true }
  /** Rows put in before `r` (`rows`, their cells; `n` how many), or, with no `rows`, `n` rows taken out from `r`. Formulas follow. */
  | { op: 'rows'; at: number; r: number; n: number; rows?: string[][] }
  /** Columns put in before `c` (`cols`; `n` how many), or, with no `cols`, `n` columns taken out from `c`. Formulas follow. */
  | { op: 'cols'; at: number; c: number; n: number; cols?: Column[] }
  /** Column `c` renamed or given another type. */
  | { op: 'col'; at: number; c: number; col: Column };

/** The length of some runs in characters. An icon or a footnote mark counts one. */
export const runLength = (runs: Run[]): number => runs.reduce((n, r) => n + (r.ic || r.fn !== undefined ? 1 : r.t.length), 0);

/** Whether a character position falls between the two halves of a surrogate pair. */
export function cutsPair(runs: Run[], at: number): boolean {
  let start = 0;
  for (const r of runs) {
    const n = isAtomic(r) ? 1 : r.t.length;
    if (at > start && at < start + n) return /^[\ud800-\udbff][\udc00-\udfff]$/.test(r.t.slice(at - start - 1, at - start + 1));
    start += n;
  }
  return false;
}

/** The runs between two character positions, cutting a run where a position falls inside it. */
export function sliceRuns(runs: Run[], from: number, to: number): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const r of runs) {
    const len = r.ic || r.fn !== undefined ? 1 : r.t.length;
    const a = Math.max(from, at);
    const b = Math.min(to, at + len);
    if (a < b) out.push(len === 1 && r.t === '' ? r : { ...r, t: r.t.slice(a - at, b - at) });
    at += len;
  }
  return out;
}

/** The offset of the first line break among the runs, or -1. */
export function lineEnd(runs: Run[]): number {
  let at = 0;
  for (const r of runs) {
    if (isAtomic(r)) at += 1;
    else {
      const i = r.t.indexOf('\n');
      if (i >= 0) return at + i;
      at += r.t.length;
    }
  }
  return -1;
}

const table = (doc: Doc, at: number): TableBlock => {
  const b = doc.blocks[at];
  if (b?.k !== 'table') throw new RangeError(`no table at ${at}`);
  return b;
};
const withBlock = (doc: Doc, at: number, b: Block): Doc => ({ head: doc.head, blocks: doc.blocks.map((x, i) => (i === at ? b : x)) });

/** A table's rows with every formula remapped after rows or columns moved. */
const remapped = (rows: string[][], r: Moved, c: Moved, gone: { rows?: [number, number]; cols?: [number, number] }) => rows.map((row) => row.map((v) => remapRefs(v, r, c, gone)));

/** The doc with the table at `at` replaced by `b`, and its lock remapped, in the head or the attributes, where its ranges change. */
function withMovedTable(doc: Doc, at: number, b: TableBlock, r: Moved, c: Moved): Doc {
  const lock = tableAt(doc, at)!.lock;
  const moved = remapLock(lock, r, c);
  if (lockText(moved) === lockText(lock)) return withBlock(doc, at, b);
  const text = lockText(moved);
  if (inHead(doc, at, 'lock')) {
    const head = { ...doc.head };
    text ? (head.lock = text) : delete head.lock;
    return { head, blocks: withBlock(doc, at, b).blocks };
  }
  const kv = { ...b.a?.kv };
  text ? (kv.lock = text) : delete kv.lock;
  const a: Attrs = { ...b.a, kv };
  if (!Object.keys(kv).length) delete a.kv;
  // Rebuilt without the old attributes, so `a` goes when the lock was its only entry and nothing of the lock is left.
  const { a: _old, ...bare } = b;
  return withBlock(doc, at, { ...bare, ...(a.id || a.cls || a.kv ? { a } : {}) });
}

/* ---------- what an op may be ---------- */

const say = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v) : Array.isArray(v) ? 'a list' : v === null ? 'null' : typeof v === 'object' ? 'an object' : String(v));

const whole = (n: unknown, what: string): number => {
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new RangeError(`${what} is ${say(n)}, not a whole number`);
  return n;
};
/** Checks that a value is a list of rows of strings, none wider than a table may be. */
function grid(v: unknown, what: string, most: number): string[][] {
  if (!Array.isArray(v) || v.length > most) throw new RangeError(`${what} is ${Array.isArray(v) ? `${v.length} rows, past ${most}` : say(v)}`);
  v.forEach((row, i) => {
    if (!Array.isArray(row) || row.length > MAX_COLS || row.some((x) => typeof x !== 'string')) throw new RangeError(`${what}[${i}] is not a row of at most ${MAX_COLS} strings`);
  });
  return v as string[][];
}
/**
 * Throws a RangeError or TypeError naming the fault unless `apply` can do `op` to `doc`: a known kind, indexes inside
 * the document, and content that fits the schema and the kernel's bounds (json.ts checkBlock, keptHead). `apply` and
 * `invert` call it first, so an op from another client or a program either applies or changes nothing. It does not
 * check that the text would keep the result: an editor's edit may pass through a block the text would not keep, so
 * json.ts keptDoc checks that once the ops are applied.
 */
export function checkOp(doc: Doc, op: Op): void {
  if (!op || typeof op !== 'object') throw new TypeError(`an op is an object, not ${say(op)}`);
  const n = doc.blocks.length;
  switch (op.op) {
    case 'head':
      keptHead(op.key, op.value);
      if (op.before !== undefined) keptHead(op.before, undefined);
      return;
    case 'splice': {
      const at = whole(op.at, 'at');
      const k = whole(op.n, 'n');
      if (at + k > n) throw new RangeError(`a splice of ${k} at ${at} is past the ${n} blocks`);
      if (!Array.isArray(op.blocks)) throw new RangeError(`blocks is ${say(op.blocks)}, not a list`);
      op.blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`));
      return;
    }
    case 'move': {
      const at = whole(op.at, 'at');
      const k = whole(op.n, 'n');
      const to = whole(op.to, 'to');
      if (at + k > n || to > n - k) throw new RangeError(`a move of ${k} at ${at} to ${to} is outside the ${n} blocks`);
      return;
    }
    case 'text': {
      const at = whole(op.at, 'at');
      const from = whole(op.from, 'from');
      const to = whole(op.to, 'to');
      const b = doc.blocks[at];
      if (!b || !isText(b)) throw new RangeError(`no text at ${at}`);
      const len = runLength(b.runs);
      if (from > to || to > len) throw new RangeError(`[${from}, ${to}) is outside the block's ${len} characters`);
      if (cutsPair(b.runs, from) || cutsPair(b.runs, to)) throw new RangeError(`[${from}, ${to}) cuts a character in two: an emoji counts 2 or more, as in JavaScript`);
      if (fitRuns(op.runs, 'runs').some((r) => /\p{Cs}/u.test(r.t))) throw new RangeError('runs holds half a character');
      return;
    }
    case 'cells': {
      table(doc, whole(op.at, 'at'));
      const r = whole(op.r, 'r');
      const c = whole(op.c, 'c');
      // A paste past the edge writes what fits, so this refuses only positions no table can have.
      if (r > MAX_ROWS || c >= MAX_COLS) throw new RangeError(`(${r}, ${c}) is outside any table`);
      if (op.force !== undefined && op.force !== true) throw new RangeError(`force is ${say(op.force)}`);
      grid(op.values, 'values', MAX_ROWS);
      return;
    }
    case 'rows': {
      const b = table(doc, whole(op.at, 'at'));
      const r = whole(op.r, 'r');
      if (op.rows !== undefined) {
        const rows = grid(op.rows, 'rows', MAX_ROWS);
        if (r > b.rows.length || b.rows.length + rows.length > MAX_ROWS) throw new RangeError(`${rows.length} rows at ${r} do not fit a table of ${b.rows.length}`);
        return;
      }
      const k = whole(op.n, 'n');
      if (k < 1 || r + k > b.rows.length) throw new RangeError(`${k} rows at ${r} are not the table's: it has ${b.rows.length}`);
      return;
    }
    case 'cols': {
      const b = table(doc, whole(op.at, 'at'));
      const c = whole(op.c, 'c');
      if (op.cols !== undefined) {
        if (!Array.isArray(op.cols) || c > b.cols.length || b.cols.length + op.cols.length > MAX_COLS)
          throw new RangeError(`${Array.isArray(op.cols) ? op.cols.length : say(op.cols)} columns at ${c} do not fit a table of ${b.cols.length}`);
        op.cols.forEach((col, i) => fitColumn(col, `cols[${i}]`));
        return;
      }
      const k = whole(op.n, 'n');
      if (k < 1 || c + k > b.cols.length) throw new RangeError(`${k} columns at ${c} are not the table's to take: it has ${b.cols.length}`);
      if (b.cols.length - k < 1) throw new RangeError('a table keeps a column');
      return;
    }
    case 'col': {
      const b = table(doc, whole(op.at, 'at'));
      const c = whole(op.c, 'c');
      if (c >= b.cols.length) throw new RangeError(`no column ${c} in a table of ${b.cols.length}`);
      fitColumn(op.col, 'col');
      return;
    }
    default:
      throw new TypeError(`unknown op ${say((op as { op: unknown }).op)}`);
  }
}

/** A head with its last key, `key`, moved before the key `before`, or left last if there is no such key. */
function placed(head: Doc['head'], key: string, before: string): Doc['head'] {
  const rest = Object.entries(head).filter(([k]) => k !== key);
  const at = rest.findIndex(([k]) => k === before);
  return at < 0 ? head : Object.fromEntries([...rest.slice(0, at), [key, head[key]!], ...rest.slice(at)]);
}

/** The document with one operation applied. Pure: untouched blocks are the same objects. Throws as checkOp does. */
export function apply(doc: Doc, op: Op): Doc {
  checkOp(doc, op);
  switch (op.op) {
    case 'head': {
      const head = { ...doc.head };
      op.value === undefined ? delete head[op.key] : (head[op.key] = oneLine(op.value));
      return { head: op.before === undefined || op.value === undefined || Object.hasOwn(doc.head, op.key) ? head : placed(head, op.key, op.before), blocks: doc.blocks };
    }
    case 'splice':
      return { head: doc.head, blocks: [...doc.blocks.slice(0, op.at), ...op.blocks, ...doc.blocks.slice(op.at + op.n)] };
    case 'move': {
      const span = doc.blocks.slice(op.at, op.at + op.n);
      const rest = [...doc.blocks.slice(0, op.at), ...doc.blocks.slice(op.at + op.n)];
      return { head: doc.head, blocks: [...rest.slice(0, op.to), ...span, ...rest.slice(op.to)] };
    }
    case 'text': {
      const b = doc.blocks[op.at];
      if (!b || !isText(b)) throw new RangeError(`no text at ${op.at}`);
      const runs = normalRuns([...sliceRuns(b.runs, 0, op.from), ...op.runs, ...sliceRuns(b.runs, op.to, runLength(b.runs))]);
      return withBlock(doc, op.at, { ...b, runs });
    }
    case 'cells': {
      const b = table(doc, op.at);
      const lock = tableAt(doc, op.at)!.lock;
      let changed = false;
      const rows = b.rows.map((row, r) => {
        const given = op.values[r - op.r];
        if (r < op.r || !given) return row;
        const next = row.map((v, c) => (c < op.c || given[c - op.c] === undefined || (!op.force && isLocked(lock, r, c)) ? v : given[c - op.c]));
        if (next.every((v, c) => v === row[c])) return row;
        changed = true;
        return next;
      });
      return changed ? withBlock(doc, op.at, { ...b, rows }) : doc;
    }
    case 'rows': {
      const b = table(doc, op.at);
      if (op.rows) {
        const put = op.rows.map((row) => b.cols.map((_, c) => row[c] ?? ''));
        const moved = movedIn(op.r, put.length);
        return withMovedTable(doc, op.at, { ...b, rows: [...remapped(b.rows.slice(0, op.r), moved, stays, {}), ...put, ...remapped(b.rows.slice(op.r), moved, stays, {})] }, moved, stays);
      }
      const last = op.r + op.n - 1;
      const moved = movedOut(op.r, last);
      return withMovedTable(doc, op.at, { ...b, rows: remapped([...b.rows.slice(0, op.r), ...b.rows.slice(last + 1)], moved, stays, { rows: [op.r, last] }) }, moved, stays);
    }
    case 'cols': {
      const b = table(doc, op.at);
      if (op.cols) {
        if (b.cols.length + op.cols.length > MAX_COLS) throw new RangeError('no column past Z');
        const moved = movedIn(op.c, op.cols.length);
        const put = (row: string[]) => [...row.slice(0, op.c), ...op.cols!.map(() => ''), ...row.slice(op.c)];
        return withMovedTable(doc, op.at, { ...b, cols: [...b.cols.slice(0, op.c), ...op.cols, ...b.cols.slice(op.c)], rows: remapped(b.rows.map(put), stays, moved, {}) }, stays, moved);
      }
      const last = op.c + op.n - 1;
      if (b.cols.length - op.n < 1) throw new RangeError('a table keeps a column');
      const cut = <T>(row: T[]) => [...row.slice(0, op.c), ...row.slice(last + 1)];
      const moved = movedOut(op.c, last);
      return withMovedTable(doc, op.at, { ...b, cols: cut(b.cols), rows: remapped(b.rows.map(cut), stays, moved, { cols: [op.c, last] }) }, stays, moved);
    }
    case 'col': {
      const b = table(doc, op.at);
      return withBlock(doc, op.at, { ...b, cols: b.cols.map((c, i) => (i === op.c ? op.col : c)) });
    }
    default:
      throw new TypeError(`unknown op ${say((op as { op: unknown }).op)}`);
  }
}

/** Applies operations one after another. */
export const applyAll = (doc: Doc, ops: Op[]): Doc => ops.reduce(apply, doc);

/** The op that puts a head key back as it is in `doc`: its value, and its place if `after` no longer has it. */
function headBack(doc: Doc, key: string, after: Doc): Op {
  const keys = Object.keys(doc.head);
  const before = Object.hasOwn(after.head, key) || !keys.includes(key) ? undefined : keys[keys.indexOf(key) + 1];
  return { op: 'head', key, value: doc.head[key], ...(before === undefined ? {} : { before }) };
}

/**
 * The operations that undo `op` on `doc`, usually one. For rows or columns the old table block is put back, with the
 * head's lock if it changed, because a formula that lost its reference cannot be remapped back.
 */
export function invert(doc: Doc, op: Op): Op[] {
  checkOp(doc, op);
  switch (op.op) {
    case 'head':
      return [headBack(doc, op.key, apply(doc, op))];
    case 'splice':
      return [{ op: 'splice', at: op.at, n: op.blocks.length, blocks: doc.blocks.slice(op.at, op.at + op.n) }];
    case 'move':
      return [{ op: 'move', at: op.to, n: op.n, to: op.at }];
    case 'text': {
      const b = doc.blocks[op.at];
      if (!b || !isText(b)) throw new RangeError(`no text at ${op.at}`);
      return [{ op: 'text', at: op.at, from: op.from, to: op.from + runLength(op.runs), runs: sliceRuns(b.runs, op.from, op.to) }];
    }
    case 'cells': {
      const b = table(doc, op.at);
      const values = b.rows.slice(op.r, op.r + op.values.length).map((row, i) => row.slice(op.c, op.c + (op.values[i]?.length ?? 0)));
      return values.length && values.some((r) => r.length) ? [{ op: 'cells', at: op.at, r: op.r, c: op.c, values, force: true }] : [];
    }
    case 'rows':
    case 'cols': {
      const b = table(doc, op.at);
      const after = apply(doc, op);
      const back: Op[] = [{ op: 'splice', at: op.at, n: 1, blocks: [b] }];
      if (after.head.lock !== doc.head.lock) back.push(headBack(doc, 'lock', after));
      return back;
    }
    case 'col':
      return [{ op: 'col', at: op.at, c: op.c, col: table(doc, op.at).cols[op.c] }];
    default:
      throw new TypeError(`unknown op ${say((op as { op: unknown }).op)}`);
  }
}

/** The operations that undo a list applied in order: the inverses, last first. */
export function invertAll(doc: Doc, ops: Op[]): Op[] {
  const back: Op[] = [];
  for (const op of ops) {
    back.unshift(...invert(doc, op));
    doc = apply(doc, op);
  }
  return back;
}

/* ---------- composed edits ---------- */

/** Replaces the blocks [from, to) with one splice. */
export const replaceSpan = (_doc: Doc, from: number, to: number, blocks: Block[]): Op[] => [{ op: 'splice', at: from, n: to - from, blocks }];

/**
 * Enter: splits text block `at` at `offset`. A list item keeps its depth and kind, and a task's new item is not done.
 * A heading's second half is a paragraph.
 */
export function splitBlock(doc: Doc, at: number, offset: number): Op[] {
  const b = doc.blocks[at];
  if (!b || !isText(b)) return [];
  const left = sliceRuns(b.runs, 0, offset);
  const right = sliceRuns(b.runs, offset, runLength(b.runs));
  const first: Block = { ...b, runs: left };
  const second: Block =
    b.k === 'li'
      ? { k: 'li', depth: b.depth, ...(b.ord ? { ord: true } : {}), ...(b.done === undefined ? {} : { done: false }), runs: right }
      : b.k === 'h'
        ? { k: 'p', runs: right }
        : { k: b.k, runs: right };
  return [{ op: 'splice', at, n: 1, blocks: [first, second] }];
}

/** Backspace at the start of `at`: joins it to the text block before (see `joined`). Empty when either is not text. */
export function joinBlocks(doc: Doc, at: number): Op[] {
  const prev = doc.blocks[at - 1];
  const b = doc.blocks[at];
  if (!prev || !b || !isText(prev) || !isText(b)) return [];
  return [{ op: 'splice', at: at - 1, n: 2, blocks: joined(prev, b) }];
}

/**
 * Joins two text blocks. The first keeps its kind and takes the second's words. A heading is one line, all the format
 * can write, so it takes only the second's first line; the second block keeps the rest.
 */
export function joined(first: TextBlock, second: TextBlock): TextBlock[] {
  const nl = first.k === 'h' ? lineEnd(second.runs) : -1;
  if (nl < 0) return [{ ...first, runs: normalRuns([...first.runs, ...second.runs]) }];
  return [
    { ...first, runs: normalRuns([...first.runs, ...sliceRuns(second.runs, 0, nl)]) },
    { ...second, runs: sliceRuns(second.runs, nl + 1, runLength(second.runs)) },
  ];
}

/** A block's nesting depth: a list item's `depth`, the `{depth=N}` of any other block, or -1. */
export const depthOf = (b: Block): number => (b.k === 'li' ? b.depth : Number.isFinite(Number(attr(b, 'depth'))) && attr(b, 'depth') !== undefined ? Number(attr(b, 'depth')) : -1);

/** Where item i's family (the deeper items after it) ends. `depths` may be the caller's: a lines app counts heading levels. */
export function family(doc: Doc, i: number, depths = doc.blocks.map(depthOf)): number {
  if (depths[i] < 0) return i + 1;
  let j = i + 1;
  while (j < doc.blocks.length && depths[j] > depths[i]) j++;
  return j;
}

/** A block with its depth changed by `d`. A block with no depth is returned as it is. */
function deeper(b: Block, d: number): Block {
  if (b.k === 'li') return d ? { ...b, depth: Math.max(0, b.depth + d) } : b;
  const at = attr(b, 'depth');
  return at === undefined || !d ? b : { ...b, a: { ...b.a, kv: { ...b.a?.kv, depth: String(Math.max(0, Number(at) + d)) } } };
}

/** Indents (1) or outdents (-1) item i with its family. An item goes at most one deeper than the item above it. Null when it cannot move. */
export function shiftFamily(doc: Doc, i: number, by: 1 | -1, depths = doc.blocks.map(depthOf)): Op[] | null {
  if (depths[i] < 0) return null;
  if (by > 0 && (i === 0 || depths[i - 1] < 0 || depths[i] > depths[i - 1])) return null;
  const end = family(doc, i, depths);
  const span = doc.blocks.slice(i, end);
  if (by < 0 && span.some((b) => depthOf(b) === 0)) return null;
  return [{ op: 'splice', at: i, n: end - i, blocks: span.map((b) => deeper(b, by)) }];
}

/**
 * Moves item i's family past the family before or after it at its level, as one `move`. A lone item with no neighbor
 * at its level steps past a block that has a depth but is not a list item (a heading in a lines app), so a line can
 * cross from one section to the next. It never passes its parent.
 */
export function moveFamily(doc: Doc, i: number, by: 1 | -1, depths = doc.blocks.map(depthOf)): Op[] | null {
  const end = family(doc, i, depths);
  const n = end - i;
  const lone = n === 1;
  if (by < 0) {
    let p = i - 1;
    while (p >= 0 && depths[p] > depths[i]) p--;
    if (p < 0 || depths[p] < depths[i]) p = lone && i > 0 && depths[i - 1] >= 0 && doc.blocks[i - 1].k !== 'li' ? i - 1 : -1;
    return p < 0 ? null : [{ op: 'move', at: i, n, to: p }];
  }
  if (end >= doc.blocks.length) return null;
  const next = depths[end] === depths[i] ? family(doc, end, depths) : lone && depths[end] >= 0 && doc.blocks[end].k !== 'li' ? end + 1 : -1;
  return next < 0 ? null : [{ op: 'move', at: i, n, to: next - n }];
}

/**
 * A drag: puts item i's family under item `to` as its last child, or after `to`'s family at `to`'s level. Null when
 * `to` is inside the family. A block that is not an item has no children, so "under" it means after it.
 */
export function placeFamily(doc: Doc, i: number, to: number, how: 'under' | 'after', depths = doc.blocks.map(depthOf)): Op[] | null {
  const end = family(doc, i, depths);
  if (to >= i && to < end) return null;
  const n = end - i;
  const rest: Doc = { head: doc.head, blocks: [...doc.blocks.slice(0, i), ...doc.blocks.slice(end)] };
  const restDepths = [...depths.slice(0, i), ...depths.slice(end)];
  const at = to < i ? to : to - n;
  if (!rest.blocks[at]) return null;
  if (how === 'under' && restDepths[at] < 0) how = 'after';
  const depth = how === 'under' ? restDepths[at] + 1 : Math.max(0, restDepths[at]);
  const d = depth - Math.max(0, depths[i]);
  const where = family(rest, at, restDepths);
  return [
    { op: 'splice', at: i, n, blocks: doc.blocks.slice(i, end).map((b) => deeper(b, d)) },
    { op: 'move', at: i, n, to: where },
  ];
}

/** Removes item i. Its family comes out a level. */
export function removeItem(doc: Doc, i: number, depths = doc.blocks.map(depthOf)): Op[] {
  const end = family(doc, i, depths);
  return [{ op: 'splice', at: i, n: end - i, blocks: doc.blocks.slice(i + 1, end).map((b) => deeper(b, -1)) }];
}

/**
 * Blank rows or columns put in or taken out at a table's end, where nothing a person sees moves: the op, then every
 * formula and the lock it would carry along written as they were. A sum of A1:A4 over two rows is still of A1:A4 once a
 * third is typed.
 */
export function atEnd(doc: Doc, op: Extract<Op, { op: 'rows' | 'cols' }>): Op[] {
  const next = apply(doc, op);
  const now = table(next, op.at).rows;
  const back = table(doc, op.at).rows.flatMap((row, r) =>
    row.flatMap((v, c): Op[] => (v.startsWith('=') && (now[r]?.[c] ?? v) !== v ? [{ op: 'cells', at: op.at, r, c, values: [[v]], force: true }] : [])),
  );
  const lock = lockText(tableAt(doc, op.at)!.lock);
  if (lockText(tableAt(next, op.at)!.lock) === lock) return [op, ...back];
  const b = applyAll(next, back).blocks[op.at];
  // No op sets a block's attributes alone: a table that keeps its own lock is put in again.
  return [op, ...back, inHead(doc, op.at, 'lock') ? { op: 'head', key: 'lock', value: lock } : { op: 'splice', at: op.at, n: 1, blocks: [{ ...b, a: { ...b.a, kv: { ...b.a?.kv, lock } } }] }];
}

/** A rectangle of cells written at (r, c), the table given the rows it needs first (atEnd): `rows` then `cells`. */
export function putCells(doc: Doc, at: number, r: number, c: number, values: string[][], force?: true): Op[] {
  const held = table(doc, at).rows.length;
  const need = r + values.length - held;
  return [...(need > 0 ? atEnd(doc, { op: 'rows', at, r: held, n: need, rows: Array.from({ length: need }, () => []) }) : []), { op: 'cells', at, r, c, values, ...(force ? { force } : {}) }];
}
