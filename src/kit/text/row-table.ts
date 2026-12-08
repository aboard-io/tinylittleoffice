/**
 * A document whose things are the rows of one table (a graph's marks, a model's solids): the table found by one of
 * its columns, its columns found by their names however a person or a model wrote them, each row read as a thing
 * (a row that is none skipped and left alone), and the edits as the kernel's operations: things added at the end
 * (the table born where there is none, a missing column put in), changed in place (the cells that differ, and only
 * the app's own columns, so a column a person added stays), taken out, brought to the front or sent to the back. An
 * app says its columns and how a row reads and writes (`RowSchema`); everything else is here. No DOM.
 */
import { apply, columnsOf, type Column, type Doc, type Op, type TableBlock } from '../../doc/index.ts';

export interface RowSchema<T, F extends string> {
  /** The columns, in the order a new table has them. */
  fields: readonly F[];
  /** Each column's name in a new table. */
  names: Record<F, string>;
  /** Each column found by its name, lower case, however written ("points", "xy"). */
  patterns: Record<F, RegExp>;
  /** The column that says a table is this app's (its first table with it). */
  key: F;
  /** A row as a thing; null for a row that is none. `get` gives a column's cell, trimmed ('' where the table has none). */
  read(get: (f: F) => string, row: string[]): T | null;
  /** A thing's cells, by column. */
  cells(t: T): Record<F, string>;
}

/** What a document holds of the things: the table's place (-1 for none), each thing and the row it is in, the columns. */
export interface RowsView<T, F extends string> {
  at: number;
  items: T[];
  rows: number[];
  cols: Record<F, number>;
}

/** Ops written one after another, each against the document the ones before it leave. */
class OpBuilder {
  ops: Op[] = [];
  doc: Doc;
  constructor(doc: Doc) {
    this.doc = doc;
  }
  push(...ops: Op[]) {
    for (const op of ops) ((this.doc = apply(this.doc, op)), this.ops.push(op));
    return this;
  }
}

/** A head key set, or taken out when the value is empty or undefined; nothing where it already says so. */
export const setHead = (doc: Doc, key: string, value: string | undefined): Op[] => ((doc.head[key] ?? '') === (value ?? '').trim() ? [] : [{ op: 'head', key, value: value?.trim() || undefined }]);

export function rowTable<T, F extends string>(s: RowSchema<T, F>) {
  const none = Object.fromEntries(s.fields.map((f) => [f, -1])) as Record<F, number>;
  const colsOf = (table: { cols: Column[] }): Record<F, number> => {
    const at = columnsOf(table, ...s.fields.map((f) => s.patterns[f]));
    return Object.fromEntries(s.fields.map((f, i) => [f, at[i]])) as Record<F, number>;
  };
  const locate = (doc: Doc): number => doc.blocks.findIndex((b) => b.k === 'table' && b.cols.some((c) => s.patterns[s.key].test(c.name.trim().toLowerCase())));

  /** The things a document holds. */
  function read(doc: Doc): RowsView<T, F> {
    const at = locate(doc);
    const b = at >= 0 ? (doc.blocks[at] as TableBlock) : null;
    const cols = b ? colsOf(b) : none;
    const items: T[] = [];
    const rows: number[] = [];
    b?.rows.forEach((row, r) => {
      const t = s.read((f) => (cols[f] >= 0 ? (row[cols[f]] ?? '').trim() : ''), row);
      if (t) (items.push(t), rows.push(r));
    });
    return { at, items, rows, cols };
  }
  /** A new table of these things, every column the app's. */
  const table = (items: T[]): TableBlock => ({
    k: 'table',
    cols: s.fields.map((f) => ({ name: s.names[f], type: 'text' as const })),
    rows: items.map((t) => s.fields.map((f) => s.cells(t)[f])),
  });
  /** The table there, with every column the app's: born where there is none, a missing column added at its end. */
  function ensure(b: OpBuilder): OpBuilder {
    if (read(b.doc).at < 0) return b.push({ op: 'splice', at: b.doc.blocks.length, n: 0, blocks: [table([])] });
    for (const f of s.fields) {
      const v = read(b.doc);
      if (v.cols[f] >= 0) continue;
      b.push({ op: 'cols', at: v.at, c: (b.doc.blocks[v.at] as TableBlock).cols.length, n: 1, cols: [{ name: s.names[f], type: 'text' }] });
    }
    return b;
  }
  /** A thing's row in the table as it is: its cells in the app's columns, the others empty. */
  function rowOf(doc: Doc, t: T): string[] {
    const v = read(doc);
    const row = (doc.blocks[v.at] as TableBlock).cols.map(() => '');
    const cells = s.cells(t);
    for (const f of s.fields) if (v.cols[f] >= 0) row[v.cols[f]] = cells[f];
    return row;
  }
  /** Things added at the end (the front of the stack). */
  function add(doc: Doc, items: T[]): Op[] {
    if (!items.length) return [];
    const b = ensure(new OpBuilder(doc));
    const at = read(b.doc).at;
    return b.push({ op: 'rows', at, r: (b.doc.blocks[at] as TableBlock).rows.length, n: items.length, rows: items.map((t) => rowOf(b.doc, t)) }).ops;
  }
  /** Things changed, each to what it is given: the cells of its row, in the app's columns, that differ. */
  function set(doc: Doc, changes: [number, T][]): Op[] {
    const b = ensure(new OpBuilder(doc));
    for (const [i, t] of changes) {
      const v = read(b.doc);
      if (!v.items[i]) continue;
      const r = v.rows[i];
      const row = (b.doc.blocks[v.at] as TableBlock).rows[r];
      const want = rowOf(b.doc, t);
      const mine = new Set(s.fields.map((f) => v.cols[f]));
      for (let c = 0; c < want.length; c++) if ((row[c] ?? '') !== want[c] && mine.has(c)) b.push({ op: 'cells', at: v.at, r, c, values: [[want[c]]] });
    }
    return b.ops;
  }
  /** The chosen things, each made what `f` makes of it. */
  function change(doc: Doc, picked: number[], f: (t: T) => T): Op[] {
    const v = read(doc);
    return set(
      doc,
      picked.filter((i) => v.items[i]).map((i) => [i, f(v.items[i])]),
    );
  }
  /** Things taken out, from the last, so every row number still holds. */
  function remove(doc: Doc, picked: number[]): Op[] {
    const v = read(doc);
    const b = new OpBuilder(doc);
    for (const i of [...new Set(picked)].filter((i) => v.items[i]).sort((a, c) => c - a)) b.push({ op: 'rows', at: v.at, r: v.rows[i], n: 1 });
    return b.ops;
  }
  /** Things brought to the front (the end of the table: drawn last) or sent to the back, their order among themselves kept; `now`, where they are after. */
  function restack(doc: Doc, picked: number[], front: boolean): { ops: Op[]; now: number[] } {
    const v = read(doc);
    const pick = [...new Set(picked)].filter((i) => v.items[i]).sort((a, c) => a - c);
    if (!pick.length) return { ops: [], now: [] };
    const moved = pick.map((i) => v.items[i]);
    const b = new OpBuilder(doc).push(...remove(doc, pick));
    const left = read(b.doc);
    const r = front ? (b.doc.blocks[left.at] as TableBlock).rows.length : (left.rows[0] ?? 0);
    b.push({ op: 'rows', at: left.at, r, n: moved.length, rows: moved.map((t) => rowOf(b.doc, t)) });
    const n = read(b.doc).items.length;
    return { ops: b.ops, now: moved.map((_, j) => (front ? n - moved.length + j : j)) };
  }
  return { read, table, add, set, change, remove, restack };
}
