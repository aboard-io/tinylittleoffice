/**
 * A table block as a sheet: typed columns, rows of raw cells, the lock and the chart. It holds A1 addressing, how
 * formulas and the lock follow rows and columns that move, and what the sheet's commands write (copy, paste, fill,
 * clear, sort). All the kernel's code for A1 references is here.
 *
 * The lock and the chart are not fields of the table block. A sheet document (its first table) keeps them in the
 * header; any other table keeps them in its attributes. tableAt reads them and withTable writes them back where they
 * were. A chart is drawn under its table unless `chart-at: top` beside `chart` puts it above.
 */
import { attr, type Attrs, type Column, type Doc, type TableBlock } from './model.ts';
import type { Op } from './ops.ts';

/** The most rows a reference may name. */
export const ROWS = 1000;
/** The most columns, A to Z. */
export const MAX_COLS = 26;
/** The columns' letters. */
export const COL_NAMES = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const CHARTS = ['bar', 'line', 'pie', 'sankey'] as const;
/** The chart a table asks for, or none. */
export type Chart = '' | (typeof CHARTS)[number];

/** A table block as a sheet sees it. */
export interface Table {
  cols: Column[];
  /** The rows the block holds, each `cols.length` wide. */
  rows: string[][];
  /** From "lock:" (head or attribute): the cells a reader should not change. */
  lock: Range[];
  chart: Chart;
  /** From "chart-at: top": the chart is drawn above the table. */
  above?: true;
}

/** A rectangle of cells, corners included. */
export interface Range {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

/* ---------- days ---------- */

/** Day number (days since 1970-01-01) of a civil date, time zone free. */
export const ymdToDay = (y: number, m: number, d: number): number => Math.floor(Date.UTC(y, m - 1, d) / 86400000);
/** The civil date of a day number; wd is 0 for Sunday. */
export function dayToYmd(day: number): { y: number; m: number; d: number; wd: number } {
  const dt = new Date(day * 86400000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: dt.getUTCDay() };
}
/** "2027-03-01". */
export const ymdString = (y: number, m: number, d: number): string => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/* ---------- A1 ---------- */

/** "B3" as [row, column], both from 0. Null when it is not a cell. */
export function refToRC(ref: string): [number, number] | null {
  const m = /^([A-Z])(\d+)$/.exec(ref);
  if (!m) return null;
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || row >= ROWS) return null;
  return [row, m[1].charCodeAt(0) - 65];
}
/** [row, column] as "B3". */
export const rcToRef = (row: number, col: number): string => COL_NAMES[col] + (row + 1);
/** The rectangle with these two corners. */
export const rangeOf = (a: [number, number], b: [number, number] = a): Range => ({ r0: Math.min(a[0], b[0]), c0: Math.min(a[1], b[1]), r1: Math.max(a[0], b[0]), c1: Math.max(a[1], b[1]) });
/** A rectangle as "A1:B3", or "A1" for one cell. */
export const rangeRef = (g: Range): string => (g.r0 === g.r1 && g.c0 === g.c1 ? rcToRef(g.r0, g.c0) : `${rcToRef(g.r0, g.c0)}:${rcToRef(g.r1, g.c1)}`);
const inGrid = (r: number, c: number) => r >= 0 && r < ROWS && c >= 0 && c < MAX_COLS;

/* ---------- the lock ---------- */

/** The locked ranges read from "B6:D9, F2". Anything that is not a range is left out. */
export function lockedRanges(lock: string): Range[] {
  return lock
    .split(/[,\s]+/)
    .map((part) => {
      const m = /^([A-Z]\d+)(?::([A-Z]\d+))?$/i.exec(part);
      const a = m && refToRC(m[1].toUpperCase());
      const b = m?.[2] ? refToRC(m[2].toUpperCase()) : a;
      return a && b ? rangeOf(a, b) : null;
    })
    .filter((g): g is Range => !!g);
}
/** The lock as it is written: "B6:D9, F2". */
export const lockText = (lock: Range[]): string => lock.map(rangeRef).join(', ');
/** Whether a cell is locked. */
export const isLocked = (lock: Range[], r: number, c: number): boolean => lock.some((g) => r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1);
/** The lock with these cells locked or, when `on` is false, without the ranges that touch them. */
export function withLock(lock: Range[], g: Range, on: boolean): Range[] {
  const kept = lock.filter((x) => on || x.r1 < g.r0 || x.r0 > g.r1 || x.c1 < g.c0 || x.c0 > g.c1);
  return on ? [...kept, g] : kept;
}

/* ---------- rows and columns that move ---------- */

/** Where a row or column is after a change, or null when it was taken out. */
export type Moved = (i: number) => number | null;
/** The map for rows or columns that did not change. */
export const stays: Moved = (i) => i;
/** Where each row or column is once n are put in before `at`. */
export const movedIn =
  (at: number, n: number): Moved =>
  (i) =>
    i >= at ? i + n : i;
/** Where each row or column is once `a` to `b` are taken out: null for those. */
export const movedOut =
  (a: number, b: number): Moved =>
  (i) =>
    i < a ? i : i > b ? i - (b - a + 1) : null;

/** One end of a reference: its cell, and whether a "$" holds its row or column ("B$3"). */
interface Corner {
  r: number;
  c: number;
  fixR: boolean;
  fixC: boolean;
}
/** Quoted words, or a reference to a cell or range. */
const REFS = /"[^"]*"|(?<![\w$])(\$?)([A-Za-z])(\$?)(\d{1,4})(?::(\$?)([A-Za-z])(\$?)(\d{1,4}))?(?![\w$])/g;

/**
 * A formula with each reference replaced by what `to` returns for it, or kept if that is null. `to` gets the cell, or a
 * range's two ends in the order written, then the reference's place in the formula and its text. Quoted words and text
 * that names no cell are left alone.
 */
export function mapRefs(raw: string, to: (a: Corner, b: Corner | undefined, at: number, whole: string) => string | null): string {
  if (!raw.startsWith('=')) return raw;
  const corner = (fixC: string, col: string, fixR: string, row: string): Corner | null => {
    const at = refToRC(col.toUpperCase() + row);
    return at && { r: at[0], c: at[1], fixR: !!fixR, fixC: !!fixC };
  };
  return raw.replace(REFS, (whole: string, ...m: any[]) => {
    const a = m[1] === undefined ? null : corner(m[0], m[1], m[2], m[3]);
    const b = m[5] === undefined ? undefined : corner(m[4], m[5], m[6], m[7]);
    return (a && b !== null ? to(a, b, m[8], whole) : null) ?? whole;
  });
}
/** A reference as text, with its "$"s: "B$3", "$A1:$A9". #REF if an end is off the sheet. */
export const refText = (a: Corner, b?: Corner): string => {
  const say = (k: Corner) => `${k.fixC ? '$' : ''}${COL_NAMES[k.c]}${k.fixR ? '$' : ''}${k.r + 1}`;
  return !inGrid(a.r, a.c) || (b && !inGrid(b.r, b.c)) ? '#REF' : b ? `${say(a)}:${say(b)}` : say(a);
};

/** A formula filled or copied by (dr, dc): its references move with it, except a row or column held by a "$". */
export function shiftFormula(raw: string, dr: number, dc: number): string {
  if (!dr && !dc) return raw;
  const by = (k: Corner): Corner => ({ ...k, r: k.r + (k.fixR ? 0 : dr), c: k.c + (k.fixC ? 0 : dc) });
  return mapRefs(raw, (a, b) => refText(by(a), b && by(b)));
}

/**
 * A formula's references after rows or columns move: `rows(r)` is where row r is now, `cols(c)` where column c is,
 * null if taken out. A range grows over rows put in inside it and shrinks over rows taken out. One that ends at the
 * last row or column a reference may name still ends there. A reference to a row or column that was taken out becomes
 * #REF. Quoted words stay as they are.
 * A "$" makes no difference here, since the cell itself has moved.
 */
export function remapRefs(raw: string, rows: Moved, cols: Moved, gone: { rows?: [number, number]; cols?: [number, number] } = {}): string {
  /** One end of a range: where its row or column went, or the nearest one left. */
  const end = (to: Moved, at: number, taken: [number, number] | undefined, first: boolean) => to(at) ?? (taken ? taken[0] - (first ? 0 : 1) : at);
  /** The far end, held at the grid's last line, unless the whole range from `near` was taken out. */
  const far = (to: Moved, near: number, at: number, taken: [number, number] | undefined, last: number) => {
    const now = end(to, at, taken, false);
    return at === last && !(taken && near >= taken[0] && at <= taken[1]) ? last : Math.min(now, last);
  };
  return mapRefs(raw, (a, b) => {
    if (!b) return refText({ ...a, r: rows(a.r) ?? -1, c: cols(a.c) ?? -1 });
    const [top, foot] = a.r > b.r ? [b, a] : [a, b];
    const [left, right] = a.c > b.c ? [b, a] : [a, b];
    const p = { r: end(rows, top.r, gone.rows, true), fixR: top.fixR, c: end(cols, left.c, gone.cols, true), fixC: left.fixC };
    const q = { r: far(rows, top.r, foot.r, gone.rows, ROWS - 1), fixR: foot.fixR, c: far(cols, left.c, right.c, gone.cols, MAX_COLS - 1), fixC: right.fixC };
    return q.r < p.r || q.c < p.c ? '#REF' : refText(p, q);
  });
}

/** The lock after rows or columns move (movedIn, movedOut). Each range keeps what is left of it, and is dropped when nothing is. */
export function remapLock(lock: Range[], rows: Moved, cols: Moved = stays): Range[] {
  const kept = (a: number, b: number, to: Moved, most: number) => Array.from({ length: b - a + 1 }, (_, i) => to(a + i)).filter((x): x is number => x !== null && x < most);
  return lock.flatMap((g) => {
    const r = kept(g.r0, g.r1, rows, ROWS);
    const c = kept(g.c0, g.c1, cols, MAX_COLS);
    return r.length && c.length ? [{ r0: r[0], r1: r[r.length - 1], c0: c[0], c1: c[c.length - 1] }] : [];
  });
}

/* ---------- the table in the document ---------- */

/** The index of the document's first table block, or -1. */
export const firstTable = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table');

/** Whether the table at `at` keeps its lock or chart in the head: the document's first table, with no such attribute. */
export const inHead = (doc: Doc, at: number, key: 'lock' | 'chart'): boolean => attr(doc.blocks[at], key) === undefined && firstTable(doc) === at;

/** Block `at` as a table, or null. Its lock and chart come from its attributes, or from the head for the document's first table. */
export function tableAt(doc: Doc, at: number): Table | null {
  const b = doc.blocks[at];
  if (b?.k !== 'table') return null;
  const read = (key: 'lock' | 'chart') => (inHead(doc, at, key) ? doc.head[key] : attr(b, key)) ?? '';
  const chart = read('chart').toLowerCase();
  const above = (inHead(doc, at, 'chart') ? doc.head['chart-at'] : attr(b, 'chart-at')) === 'top';
  return { cols: b.cols, rows: b.rows, lock: lockedRanges(read('lock')), chart: (CHARTS as readonly string[]).includes(chart) ? (chart as Chart) : '', ...(above ? { above: true as const } : {}) };
}

/** The ops that write `t` to block `at`: cells and columns to the block, the lock and chart where they were read from. */
export function withTable(doc: Doc, at: number, t: Table): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'table') return [];
  const ops: Op[] = [];
  const kv = { ...b.a?.kv };
  for (const [key, value, home] of [
    ['lock', lockText(t.lock), 'lock'],
    ['chart', t.chart, 'chart'],
    ['chart-at', t.chart && t.above ? 'top' : '', 'chart'],
  ] as const) {
    if (inHead(doc, at, home)) {
      // Written only when it changes, so a table without a chart's place gains no op.
      if (key !== 'chart-at' || (doc.head[key] ?? '') !== value) ops.push({ op: 'head', key, value: value || undefined });
    } else value ? (kv[key] = value) : delete kv[key];
  }
  const a: Attrs = { ...b.a, kv };
  if (!Object.keys(kv).length) delete a.kv;
  const block: TableBlock = { k: 'table', cols: t.cols, rows: t.rows.map((r) => t.cols.map((_, c) => r[c] ?? '')), ...(a.id || a.cls || a.kv ? { a } : {}) };
  return [{ op: 'splice', at, n: 1, blocks: [block] }, ...ops];
}

/** How much of a table is in use: rows to the last non-empty one, columns to the last with a value, a name or a set type. */
export function usedSize(t: { cols: Column[]; rows: string[][] }): { rows: number; cols: number } {
  let rows = 0;
  let cols = 0;
  t.rows.forEach((row, r) =>
    row.forEach((v, c) => {
      if (v === '') return;
      rows = Math.max(rows, r + 1);
      cols = Math.max(cols, c + 1);
    }),
  );
  t.cols.forEach((col, c) => (col.name.trim() || col.type !== 'text') && (cols = Math.max(cols, c + 1)));
  return { rows, cols };
}

/** A name as a formula writes it: upper case, with "_" for anything but a letter or a digit ("One-off gifts" is ONE_OFF_GIFTS). */
export const nameKey = (s: string): string =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

/** The named cells: each cell of a `name` column names the cell to its right. The first of a repeated name wins. */
export function namedCells(t: { cols: Column[]; rows: string[][] }): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  t.cols.forEach((col, c) => {
    if (col.type !== 'name' || c + 1 >= t.cols.length) return;
    t.rows.forEach((row, r) => {
      const key = nameKey(row[c] ?? '');
      if (key && !out.has(key)) out.set(key, [r, c + 1]);
    });
  });
  return out;
}

/* ---------- rectangles of cells: what the sheet's commands write ---------- */

/** A rectangle of cells for a `cells` op: its top left and its values. */
export interface Cells {
  r: number;
  c: number;
  values: string[][];
}

const cellAt = (t: { rows: string[][] }, r: number, c: number) => t.rows[r]?.[c] ?? '';

/** A range as text, as spreadsheets put it on the clipboard: tabs between cells, newlines between rows. */
export function copyCells(t: { rows: string[][] }, g: Range): string {
  const rows: string[] = [];
  for (let r = g.r0; r <= g.r1; r++) rows.push(Array.from({ length: g.c1 - g.c0 + 1 }, (_, i) => cellAt(t, r, g.c0 + i)).join('\t'));
  return rows.join('\n');
}

/** The range with every cell emptied. */
export const clearCells = (g: Range): Cells => ({ r: g.r0, c: g.c0, values: Array.from({ length: g.r1 - g.r0 + 1 }, () => Array<string>(g.c1 - g.c0 + 1).fill('')) });

/**
 * Tab-and-newline text pasted at (r, c), as the cells it writes. `moved` shifts formula references, for a copy within
 * the sheet. `into` repeats a single value over a selection. Anything past the last column or row 1000 is dropped.
 */
export function pasteCells(t: { cols: Column[] }, r: number, c: number, text: string, moved?: { dr: number; dc: number }, into?: Range): Cells & { range: Range } {
  const rows = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => line.split('\t'));
  const single = rows.length === 1 && rows[0].length === 1;
  const g: Range = single && into ? into : { r0: r, c0: c, r1: Math.min(ROWS - 1, r + rows.length - 1), c1: Math.min(t.cols.length - 1, c + Math.max(...rows.map((x) => x.length)) - 1) };
  const values: string[][] = [];
  for (let y = g.r0; y <= g.r1; y++) {
    const row: string[] = [];
    for (let x = g.c0; x <= g.c1; x++) {
      const raw = single ? rows[0][0] : (rows[y - r]?.[x - c] ?? '');
      // Each copy of a single cell shifts by its distance from the original.
      row.push(moved ? shiftFormula(raw, moved.dr + (single ? y - r : 0), moved.dc + (single ? x - c : 0)) : raw);
    }
    values.push(row);
  }
  return { r: g.r0, c: g.c0, values, range: g };
}

/** An amount as typed without its "$" and the commas between its thousands. Other commas stay, so "0,125" is no number. */
export const bareNumber = (s: string): string => s.replace(/^([+-]?)\$/, '$1').replace(/^[+-]?[1-9]\d*(,\d{3})+(?![\d,])/, (n) => n.replace(/,/g, ''));

/** A value a sort treats as a number: one worked out, or words that write one ("$1,200", "6%"). Else NaN. */
const numberIn = (v: string | number) => {
  if (typeof v === 'number') return v;
  const n = bareNumber(v.trim());
  return /^[+-]?(\d+\.?\d*|\.\d+)%?$/.test(n) ? parseFloat(n) / (n.endsWith('%') ? 100 : 1) : NaN;
};

/**
 * The sort order of two non-empty cells: numbers by value, before words; words as a reader orders them, ignoring case
 * and accents, "Item 2" before "Item 10". The caller places blanks. Used by sortRows and a host's table
 * (kit/ui/table-model.ts).
 */
export function compareCells(x: string | number, y: string | number): number {
  const nx = numberIn(x),
    ny = numberIn(y);
  return !isNaN(nx) && !isNaN(ny)
    ? nx - ny
    : isNaN(nx) === isNaN(ny)
      ? (words ??= new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })).compare(String(x), String(y))
      : isNaN(nx)
        ? 1
        : -1;
}
/** Made once: `localeCompare` with options builds a collator on each call, which is slow over thousands of rows. */
let words: Intl.Collator | null = null;

/**
 * A formula's references to cells of row `from`, its own, once that row is row `to`: a cell, a range within the row, and
 * the end of a range that a "$" starts elsewhere ("B$1:B3" in row 3, a running total). A row held by a "$" stays.
 */
const ownRow = (raw: string, from: number, to: number): string =>
  from === to
    ? raw
    : mapRefs(raw, (a, b) => {
        const own = (k: Corner) => !k.fixR && k.r === from;
        const by = (k: Corner): Corner => (own(k) ? { ...k, r: to } : k);
        const ends = b ? [a, b] : [a];
        return ends.some(own) && ends.every((k) => k.fixR || own(k)) ? refText(by(a), b && by(b)) : null;
      });

/** The columns a formula in row `r` reads in its own row, and those it reads in other rows. A row held by a "$" is neither. */
function readsOf(raw: string, r: number): { own: string; other: Set<number> } {
  const own = new Set<number>();
  const other = new Set<number>();
  mapRefs(raw, (a, b = a) => {
    const at = [a, b].some((k) => !k.fixR && k.r !== r) ? other : [a, b].some((k) => !k.fixR) ? own : null;
    for (let c = Math.min(a.c, b.c); at && c <= Math.max(a.c, b.c); c++) at.add(c);
    return null;
  });
  return { own: [...own].sort().join(), other };
}

/**
 * The columns whose cells a sort leaves in place, and the first row it moves. Such a column is one formula copied down
 * that reads other rows, as a balance does (=F1+D2-E2); its first cell may differ. A balance runs from its first cell,
 * so the rows above that stay, and that row too unless its formula reads the same cells of its row as the ones below.
 */
function inPlace(t: { cols: Column[]; rows: string[][] }, used: number): { cols: Set<number>; from: number } {
  const cols = new Set<number>();
  let from = 0;
  t.cols.forEach((_, c) => {
    const [top, step, ...rest] = Array.from({ length: used }, (_, r) => r).filter((r) => cellAt(t, r, c) !== '');
    if (step === undefined || !cellAt(t, step, c).startsWith('=')) return;
    const as = (r: number) => shiftFormula(cellAt(t, step, c), r - step, 0) === cellAt(t, r, c);
    const { own, other } = readsOf(cellAt(t, step, c), step);
    if (!other.size || !rest.every(as) || (!rest.length && !as(top))) return;
    cols.add(c);
    if (other.has(c)) from = Math.max(from, readsOf(cellAt(t, top, c), top).own === own ? top : top + 1);
  });
  return { cols, from };
}

/**
 * The rows in order of column `c`, numbers before words, blanks last, as
 * the cells to write from the top. (The names above the columns are not a
 * row.) A cell goes by its value, where `values` (evaluateTable) gives them, and a formula
 * that reads cells of its own row reads them there still; what it names in
 * other rows, a sum's range above all, stays as it is. A column that runs
 * down the rows, such as a balance, stays in place (inPlace). The rows from
 * `used` on (a total: formula.ts footRow) are left where they are.
 */
export function sortRows(t: { cols: Column[]; rows: string[][] }, c: number, descending = false, values?: (string | number | null)[][], used = usedSize(t).rows): Cells {
  const key = (row: string[], i: number) => (values ? values[i]?.[c] : row[c]) ?? '';
  const { cols, from } = inPlace(t, used);
  const sorted = t.rows
    .slice(0, used)
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      if (a.i < from || b.i < from) return a.i - b.i;
      const x = key(a.row, a.i),
        y = key(b.row, b.i);
      if (x === '' || y === '') return x === '' ? (y === '' ? a.i - b.i : 1) : -1;
      const d = compareCells(x, y);
      return (descending && x !== '' && y !== '' ? -d : d) || a.i - b.i;
    })
    .map(({ row, i }, to) => row.map((v, k) => (cols.has(k) ? t.rows[to][k] : ownRow(v, i, to))));
  return { r: 0, c: 0, values: sorted };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The step between numbers when it is the same throughout, else null. */
const evenStep = (v: number[]) => (v.length >= 2 && v.every((x, k) => k === 0 || Math.abs(x - v[k - 1] - (v[1] - v[0])) < 1e-9) ? v[1] - v[0] : null);

/**
 * How a run of cells continues when dragged further: the k-th cell, counted from the first and negative before it, or
 * null when the run is not a series. Series are numbers in even steps; dates by even days, or by whole months on the
 * same day (a lone date goes a day at a time); words ending in a number ("Week 1", "Q1"); and month and weekday
 * names, full or three letters.
 */
export function seriesOf(seed: string[]): ((k: number) => string) | null {
  const cells = seed.map((s) => s.trim());
  if (!cells.length || cells.some((c) => !c || c.startsWith('='))) return null;
  const n = cells.length;
  // Numbers, with or without thousands commas.
  const nums = cells.map((c) => (/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(c) && /\d/.test(c) ? parseFloat(c.replace(/,/g, '')) : NaN));
  if (nums.every((v) => !isNaN(v))) {
    const step = evenStep(nums);
    return step === null ? null : (k) => String(Math.round((nums[0] + step * k) * 1e10) / 1e10);
  }
  // Dates.
  const ymd = cells.map((c) => /^(\d{4})-(\d\d)-(\d\d)$/.exec(c));
  if (ymd.every(Boolean)) {
    const parts = ymd.map((m) => [+m![1], +m![2], +m![3]]);
    const days = parts.map(([y, m, d]) => ymdToDay(y, m, d));
    const months = parts.map(([y, m]) => y * 12 + m - 1);
    const monthStep = n >= 2 && parts.every((p) => p[2] === parts[0][2]) ? evenStep(months) : null;
    if (monthStep) {
      return (k) => {
        const total = months[0] + monthStep * k;
        const [y, m] = [Math.floor(total / 12), (total % 12) + 1];
        const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
        return ymdString(y, m, Math.min(parts[0][2], last));
      };
    }
    const step = n === 1 ? 1 : evenStep(days);
    if (step === null) return null;
    return (k) => {
      const { y, m, d } = dayToYmd(days[0] + step * k);
      return ymdString(y, m, d);
    };
  }
  // Month and weekday names.
  for (const names of [MONTH_NAMES, DAY_NAMES]) {
    const short = cells.every((c) => c.length === 3);
    const idx = cells.map((c) => names.findIndex((x) => (short ? x.slice(0, 3) : x).toLowerCase() === c.toLowerCase()));
    if (idx.every((i) => i >= 0)) {
      const step = n === 1 ? 1 : evenStep(idx);
      if (step === null) return null;
      const upper = cells[0] === cells[0].toUpperCase();
      return (k) => {
        const name = names[(((idx[0] + step * k) % names.length) + names.length) % names.length];
        const word = short ? name.slice(0, 3) : name;
        return upper ? word.toUpperCase() : cells[0][0] === cells[0][0].toLowerCase() ? word.toLowerCase() : word;
      };
    }
  }
  // Words ending in a number, all with the same words before it.
  const tails = cells.map((c) => /^(.*?\D)(\d+)$/.exec(c));
  if (tails.every(Boolean) && tails.every((t) => t![1] === tails[0]![1])) {
    const v = tails.map((t) => +t![2]);
    const step = n === 1 ? 1 : evenStep(v);
    if (step === null) return null;
    const width = tails[0]![2].startsWith('0') ? tails[0]![2].length : 0;
    return (k) => {
      const at = v[0] + step * k;
      return at < 0 ? cells[((k % n) + n) % n] : tails[0]![1] + String(at).padStart(width, '0');
    };
  }
  return null;
}

/**
 * Drag-fill: `src` extended to `dest`, which contains it and extends it one way. Returns the whole of `dest`. A
 * series continues (seriesOf), formulas shift their references, and anything else repeats.
 */
export function fillCells(t: { rows: string[][] }, src: Range, dest: Range): Cells {
  const values = Array.from({ length: dest.r1 - dest.r0 + 1 }, (_, y) => Array.from({ length: dest.c1 - dest.c0 + 1 }, (_, x) => cellAt(t, dest.r0 + y, dest.c0 + x)));
  const down = dest.r0 < src.r0 || dest.r1 > src.r1;
  const n = down ? src.r1 - src.r0 + 1 : src.c1 - src.c0 + 1;
  for (let line = down ? src.c0 : src.r0; line <= (down ? src.c1 : src.r1); line++) {
    const at = (k: number): [number, number] => (down ? [src.r0 + k, line] : [line, src.c0 + k]);
    const seed = Array.from({ length: n }, (_, k) => cellAt(t, ...at(k)));
    // A lone number is copied, as spreadsheets do. Any other series continues.
    const series = n === 1 && /^[+-]?[\d,.]+$/.test(seed[0].trim()) ? null : seriesOf(seed);
    for (let k = (down ? dest.r0 : dest.c0) - (down ? src.r0 : src.c0); k <= (down ? dest.r1 : dest.c1) - (down ? src.r0 : src.c0); k++) {
      if (k >= 0 && k < n) continue;
      const from = ((k % n) + n) % n;
      const [r, c] = at(k);
      values[r - dest.r0][c - dest.c0] = series ? series(k) : shiftFormula(seed[from], down ? k - from : 0, down ? 0 : k - from);
    }
  }
  return { r: dest.r0, c: dest.c0, values };
}
