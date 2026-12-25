/**
 * The Spreadsheet's model. A sheet is the document's first table; the lock and the chart are in the head. `readSheet`
 * adds what the grid draws: at least three columns, the computed values, the names and the headline (`{big=…}`).
 *
 * Every command returns the operations that make the change. The first edit of an empty document makes a table with
 * three columns, and columns past its edge are added when needed. Trailing blank rows are not written.
 */
import {
  COL_NAMES,
  COLUMN_TYPES,
  currencyOf,
  MAX_COLS,
  apply,
  atEnd,
  evaluateTable,
  firstTable,
  footRow,
  formatCell,
  inHead,
  lockText,
  mapRefs,
  nameKey,
  putCells,
  refText,
  refToRC,
  sortRows,
  tableAt,
  usedSize,
  withLock,
  withTable,
  type Cells,
  type CellValue,
  type Chart,
  type ColType,
  type Column,
  type Doc,
  type Op,
  type Range,
  type Table,
  ROWS,
} from '../../doc/index.ts';

/** The fewest columns a sheet shows. */
export const MIN_COLS = 3;

/** Matches a formula before the caret when a reference can go there. */
export const WANTS_REF = /[=+\-*/^(,:&<>]\s*$/;

/** Adds the closing brackets missing at the end of a formula: "=SUM(B1:B4" becomes "=SUM(B1:B4)". */
export function closed(raw: string): string {
  const bare = raw.replace(/"[^"]*"/g, '0');
  if (!raw.startsWith('=') || bare.includes('"') || !/[\w%)]\s*$/.test(bare)) return raw;
  return raw + ')'.repeat(Math.max(0, bare.split('(').length - bare.split(')').length));
}

/**
 * F4 in a formula: changes the reference at the caret from A1 to $A$1, A$1, $A1 and back. Both ends of a range change
 * together. Null when there is no reference there.
 */
export function holdRef(raw: string, caret: number): { raw: string; caret: number } | null {
  let end = -1;
  const next = mapRefs(raw, (a, b, at, whole) => {
    if (end >= 0 || caret < at || caret > at + whole.length) return null;
    const held = { fixR: a.fixR === a.fixC, fixC: !a.fixC };
    const ref = refText({ ...a, ...held }, b && { ...b, ...held });
    end = at + ref.length;
    return ref;
  });
  return end < 0 ? null : { raw: next, caret: end };
}

/** A sheet read from the document. */
export interface SheetView {
  /** The table's block index, or -1. */
  at: number;
  /** The table as it is in the document. It may have fewer columns than `cols`. */
  table: Table;
  /** The columns to draw, at least MIN_COLS. */
  cols: Column[];
  /** The computed values, `cols.length` wide. */
  values: CellValue[][];
  named: Map<string, [number, number]>;
  used: { rows: number; cols: number };
  /** The headline, from `{big=Payment}` or `{big=D4}`: its label and its value as shown. */
  big: { label: string; value: string } | null;
  /** The document's currency, for money columns that name none. */
  currency?: string;
}

/** A money column's currency: its own, or the document's. */
export const currencyAt = (v: Pick<SheetView, 'cols' | 'currency'>, c: number): string | undefined => v.cols[c]?.currency || v.currency || undefined;

const blankTable = (): Table => ({ cols: [], rows: [], lock: [], chart: '' });
/** The default name of a column: "ColA". */
export const letterName = (c: number): string => `Col${COL_NAMES[c]}`;
export const isLetterName = (name: string): boolean => /^Col[A-Z]$/.test(name);
/** The default name of a typed column: "Date", or "Money B" when that is taken. */
export function typeName(c: number, cols: Column[], type: ColType = cols[c]?.type ?? 'text'): string {
  if (type === 'text') return letterName(c);
  const name = COLUMN_TYPES.find((t) => t.id === type)?.name ?? type;
  return cols.slice(0, c).some((x) => x.type === type) ? `${name} ${COL_NAMES[c]}` : name;
}
/** Whether a column has a default name. Those follow the column's type and place. */
const isDefaultName = (c: number, cols: Column[]): boolean => isLetterName(cols[c].name) || cols[c].name === typeName(c, cols);
/** The type of a column that was not chosen: numbers in the second, text elsewhere. */
export const defaultType = (c: number): ColType => (c === 1 ? 'number' : 'text');
const col = (c: number, type: ColType = 'text'): Column => ({ name: letterName(c), type });

/** Reads a document's first table as a sheet. */
export function readSheet(doc: Doc): SheetView {
  const at = firstTable(doc);
  const table = (at >= 0 && tableAt(doc, at)) || blankTable();
  const cols = [...table.cols];
  while (cols.length < MIN_COLS) cols.push(col(cols.length, defaultType(cols.length)));
  const ev = evaluateTable(table);
  const values = ev.values.map((row) => cols.map((_, c) => row[c] ?? null));
  const used = usedSize(table);
  return { at, table, cols, values, named: ev.named, used, big: bigOf(doc, at, table, ev.values, ev.named), ...(doc.head.currency ? { currency: doc.head.currency } : {}) };
}

/** The headline cell, given by a name or a reference. */
function bigOf(doc: Doc, at: number, t: Table, values: CellValue[][], named: Map<string, [number, number]>): SheetView['big'] {
  const b = doc.blocks[at];
  const want = b?.k === 'table' ? b.a?.kv?.big : undefined;
  if (!want) return null;
  const rc = named.get(nameKey(want)) ?? refToRC(want.toUpperCase());
  if (!rc) return null;
  const [r, c] = rc;
  const nameCol = t.cols.findIndex((x) => x.type === 'name');
  return {
    label: named.has(nameKey(want)) ? (t.rows[r]?.[nameCol] ?? want) : refLabel(t, r, c, want),
    value: formatCell(values[r]?.[c] ?? null, t.cols[c]?.type, t.cols[c]?.currency || doc.head.currency),
  };
}

/**
 * The label of a headline given by reference: the column's name and the row's first words ("Raised so far, Oct 26"),
 * or the reference when the column has no name.
 */
function refLabel(t: Table, r: number, c: number, ref: string): string {
  const name = t.cols[c]?.name;
  if (!name || isLetterName(name)) return ref;
  const row = c > 0 ? (t.rows[r]?.[0] ?? '') : '';
  return row && !row.startsWith('=') ? `${name}, ${row}` : name;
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
  get at(): number {
    return firstTable(this.doc);
  }
  get table(): Table {
    return tableAt(this.doc, this.at)!;
  }
}

/** Adds a table when there is none, and columns up to `cols`. */
function ensure(b: Builder, cols = 0): Builder {
  if (b.at < 0)
    b.push({
      op: 'splice',
      at: b.doc.blocks.length,
      n: 0,
      blocks: [{ k: 'table', cols: Array.from({ length: Math.max(MIN_COLS, Math.min(MAX_COLS, cols)) }, (_, c) => col(c, defaultType(c))), rows: [] }],
    });
  const have = b.table.cols.length;
  if (cols > have) b.push(...atEnd(b.doc, { op: 'cols', at: b.at, c: have, n: 0, cols: Array.from({ length: Math.min(MAX_COLS, cols) - have }, (_, i) => col(have + i, defaultType(have + i))) }));
  return b;
}

/** Removes blank rows at the end. */
function trim(b: Builder): Builder {
  if (b.at < 0) return b;
  const t = b.table;
  let n = t.rows.length;
  while (n > 0 && t.rows[n - 1].every((v) => v === '')) n--;
  if (n < t.rows.length) b.push(...atEnd(b.doc, { op: 'rows', at: b.at, r: n, n: t.rows.length - n }));
  return b;
}

/** Renames columns named by a letter after they move. */
function reletter(b: Builder): Builder {
  if (b.at < 0) return b;
  b.table.cols.forEach((x, c) => {
    if (isLetterName(x.name) && x.name !== letterName(c)) b.push({ op: 'col', at: b.at, c, col: { ...x, name: letterName(c) } });
  });
  return b;
}

/** Writes one cell. A locked cell does not change. */
export function setCell(doc: Doc, r: number, c: number, raw: string): Op[] {
  const b = ensure(new Builder(doc), c + 1);
  if (b.table.rows[r]?.[c] === raw) return [];
  if (raw === '' && r >= b.table.rows.length) return [];
  b.push(...putCells(b.doc, b.at, r, c, [[raw]]));
  return trim(b).ops;
}

/** Writes a rectangle of cells. `force` ignores the lock, for a sort, which moves whole rows. */
export function putRect(doc: Doc, cells: Cells, force?: true): Op[] {
  const width = Math.max(0, ...cells.values.map((row) => row.length));
  const b = ensure(new Builder(doc), Math.min(MAX_COLS, cells.c + width));
  // Leave out blank rows past the table's end.
  let n = cells.values.length;
  const held = b.table.rows.length;
  while (n > 0 && cells.r + n - 1 >= held && cells.values[n - 1].every((v) => v === '')) n--;
  if (n > 0) b.push(...putCells(b.doc, b.at, cells.r, cells.c, cells.values.slice(0, n), force));
  return trim(b).ops;
}

/** Sorts the rows by column c. A total row and the rows under it stay at the bottom. */
export function sortBy(doc: Doc, c: number, descending = false): Op[] {
  const b = ensure(new Builder(doc), c + 1);
  return b.push(...putRect(b.doc, sortRows(b.table, c, descending, evaluateTable(b.table).values, footRow(b.table, true)), true)).ops;
}

/**
 * Inserts `n` blank rows before row r. Right above a total, or before the first row it adds up, they are included in
 * the total and in every other range over the same rows. A running total still ends at its own row.
 */
export function insertRows(doc: Doc, r: number, n: number): Op[] {
  const b = ensure(new Builder(doc));
  const was = b.table;
  if (r >= was.rows.length) return b.ops;
  b.push({ op: 'rows', at: b.at, r, n, rows: Array.from({ length: n }, () => []) });
  const foot = footRow(was);
  if (r > foot || foot === was.rows.length) return b.ops;
  /** The first and last row the total adds up. */
  let top = foot;
  was.rows[foot].forEach((v) => mapRefs(v, (p, q) => ((top = q?.r === foot - 1 ? Math.min(top, p.r) : top), null)));
  if (r !== top && r !== foot) return b.ops;
  b.table.rows.forEach((row, i) =>
    row.forEach((v, c) => {
      const wider = mapRefs(v, (p, q) => {
        if (!q || p.r !== (r === top ? r + n : top) || q.r !== foot - 1 + (r === top ? n : 0) || (q.r === i && !q.fixR)) return null;
        return r === top ? refText({ ...p, r }, q) : refText(p, { ...q, r: Math.min(ROWS - 1, q.r + n) });
      });
      if (wider !== v) b.push({ op: 'cells', at: b.at, r: i, c, values: [[wider]], force: true });
    }),
  );
  return b.ops;
}

/** Removes rows r0 to r1. */
export function deleteRows(doc: Doc, r0: number, r1: number): Op[] {
  const b = ensure(new Builder(doc));
  const last = Math.min(r1, b.table.rows.length - 1);
  if (r0 > last) return b.ops;
  return trim(b.push({ op: 'rows', at: b.at, r: r0, n: last - r0 + 1 })).ops;
}

/** Gives each row's new place after rows r0 to r1 move by `by`. */
export function rowsMoved(r0: number, r1: number, by: number): (r: number) => number {
  const n = r1 - r0 + 1;
  return (r) => {
    if (r >= r0 && r <= r1) return r + by;
    if (by < 0 && r >= r0 + by && r < r0) return r + n;
    if (by > 0 && r > r1 && r <= r1 + by) return r - n;
    return r;
  };
}

/**
 * Rewrites the references of a formula after rows moved. A cell's reference follows its row, and a range covers the
 * places its rows went to. A range that would then reach the formula's own row stops before it.
 */
export function reorderRefs(raw: string, to: (r: number) => number, own = -1): string {
  return mapRefs(raw, (a, b) => {
    if (!b) return refText({ ...a, r: to(a.r) });
    const [top, foot] = a.r > b.r ? [b, a] : [a, b];
    let at = Array.from({ length: foot.r - top.r + 1 }, (_, i) => to(top.r + i)).sort((x, y) => x - y);
    const me = to(own);
    if (own >= 0 && (own < top.r || own > foot.r) && me > at[0] && me < at[at.length - 1]) at = at.filter((r) => r < me);
    return refText({ ...top, r: at[0] }, { ...foot, r: at[at.length - 1] });
  });
}

/** Moves rows r0 to r1 by `by`. Nothing when they would leave the sheet. */
export function moveRows(doc: Doc, r0: number, r1: number, by: number): Op[] {
  if (!by || r0 + by < 0 || r1 + by >= ROWS) return [];
  const b = ensure(new Builder(doc));
  const t = b.table;
  const to = rowsMoved(r0, r1, by);
  const held = Math.max(t.rows.length, r1 + Math.max(0, by) + 1);
  const rows: string[][] = Array.from({ length: held }, () => t.cols.map(() => ''));
  for (let r = 0; r < held; r++) rows[to(r)] = t.cols.map((_, c) => reorderRefs(t.rows[r]?.[c] ?? '', to, r));
  // A locked range follows its rows. One that is split becomes several.
  const lock = t.lock.flatMap((g) => {
    const at = Array.from({ length: g.r1 - g.r0 + 1 }, (_, i) => to(g.r0 + i)).sort((x, y) => x - y);
    const runs: Range[] = [];
    for (const r of at) {
      const last = runs[runs.length - 1];
      if (last && last.r1 === r - 1) last.r1 = r;
      else runs.push({ ...g, r0: r, r1: r });
    }
    return runs;
  });
  b.push(...withTable(b.doc, b.at, { ...t, rows, lock }));
  return trim(b).ops;
}

/** Adds a column before column c. Null when the sheet has its most columns. */
export function addColumn(doc: Doc, c: number): Op[] | null {
  const b = ensure(new Builder(doc), c);
  if (b.table.cols.length >= MAX_COLS) return null;
  const op = { op: 'cols' as const, at: b.at, c, n: 0, cols: [col(c)] };
  b.push(...(c < b.table.cols.length ? [op] : atEnd(b.doc, op)));
  return reletter(b).ops;
}

/**
 * Whether column c can be removed: the table keeps one column, and a column that is only drawn can go while more than
 * three are shown.
 */
export function removable(view: SheetView, c: number): boolean {
  const { table } = view;
  if (c >= table.cols.length) return view.cols.length > MIN_COLS;
  return table.cols.length > 1;
}

/** Removes column c. References into it become #REF. */
export function removeColumn(doc: Doc, view: SheetView, c: number): Op[] {
  if (!removable(view, c) || c >= view.table.cols.length) return [];
  const b = new Builder(doc).push({ op: 'cols', at: view.at, c, n: 1 });
  return reletter(b).ops;
}

/**
 * Sets a column's type. A default name changes with it. `currency` is for money ("£", "GBP"), and '' uses the
 * document's.
 */
export function setType(doc: Doc, c: number, type: ColType, currency?: string): Op[] {
  const b = ensure(new Builder(doc), c + 1);
  const cols = b.table.cols;
  const name = isDefaultName(c, cols) ? typeName(c, cols, type) : cols[c].name;
  const money = type === 'money' && currency?.trim() ? currencyOf(currency) : null;
  if (cols[c].type === type && cols[c].name === name && (cols[c].currency ?? null) === money) return b.ops;
  return b.push({ op: 'col', at: b.at, c, col: money ? { name, type, currency: money } : { name, type } }).ops;
}

/** Names a column. '' gives it its default name again. */
export function rename(doc: Doc, c: number, name: string): Op[] {
  const b = ensure(new Builder(doc), c + 1);
  const cols = b.table.cols;
  const clean = name.replace(/[\t\n]/g, ' ').trim() || typeName(c, cols);
  if (cols[c].name === clean) return b.ops;
  return b.push({ op: 'col', at: b.at, c, col: { ...cols[c], name: clean } }).ops;
}

/**
 * Sets the chart. A new one goes above the table ("chart-at: top"); changing its kind keeps its place. In a sheet
 * document the chart is in the head, and for other tables in the table's attributes.
 */
export function setChart(doc: Doc, chart: Chart): Op[] {
  const b = ensure(new Builder(doc));
  const t = b.table;
  const above = !!chart && (t.chart ? !!t.above : true);
  if (t.chart === chart && !!t.above === above) return b.ops;
  if (!inHead(b.doc, b.at, 'chart')) return b.push(...withTable(b.doc, b.at, { ...t, chart, above: above || undefined })).ops;
  if (t.chart !== chart) b.push({ op: 'head', key: 'chart', value: chart || undefined });
  if (!!t.above !== above) b.push({ op: 'head', key: 'chart-at', value: above ? 'top' : undefined });
  return b.ops;
}

/** Locks the cells of `g`, or removes every lock that touches them. */
export function setLock(doc: Doc, g: Range, on: boolean): Op[] {
  const b = ensure(new Builder(doc), g.c1 + 1);
  const lock = withLock(b.table.lock, g, on);
  if (inHead(b.doc, b.at, 'lock')) return b.push({ op: 'head', key: 'lock', value: lockText(lock) || undefined }).ops;
  return b.push(...withTable(b.doc, b.at, { ...b.table, lock })).ops;
}
