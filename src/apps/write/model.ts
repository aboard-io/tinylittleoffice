/**
 * Reads a document for the Word Processor, without a DOM: its paper, name, head fields, word count and tables. It
 * also has the commands for tables and cards; the kernel has those for words.
 */
import {
  applyAll,
  atEnd,
  evaluateTable,
  hasClass,
  isText,
  notesOf,
  noteRuns,
  plainText,
  putCells,
  tableAt,
  usedSize,
  type Block,
  type Cells,
  type ColType,
  type Doc,
  type Op,
  type TableBlock,
} from '../../doc/index.ts';
import type { SheetView } from '../sheet/model.ts';
import { addColumn, deleteRows, insertRows, isLetterName, letterName, putRect, rename, setType } from '../sheet/model.ts';

/** Paper sizes and margins in px, 96 per inch. The margins are 1in and 25 mm. */
export const PAPERS = { letter: { name: 'Letter', w: 816, h: 1056, m: 96 }, a4: { name: 'A4', w: 794, h: 1123, m: 94 } } as const;
export type Paper = keyof typeof PAPERS;
/** Letter where the browser's region uses it, else A4. Without a browser it is A4. */
export const defaultPaper = (): Paper => (typeof navigator === 'undefined' || /-(US|CA|MX|PR|PH|CL|CO|VE|GT|CR|PA|DO)$/i.test(navigator.language) ? 'letter' : 'a4');
/** The paper named in the head, or the reader's default. */
export const paperOf = (doc: Doc): Paper => (doc.head.paper && doc.head.paper in PAPERS ? (doc.head.paper as Paper) : defaultPaper());

/** Head fields that belong to the suite, not to the document. */
export const SHELL_KEYS = new Set(['title', 'by', 'created', 'app', 'paper', 'look']);
/** The document's own head fields, in order, such as an invoice's from and to. */
export const fieldsOf = (doc: Doc): [string, string][] => Object.entries(doc.head).filter(([k, v]) => !SHELL_KEYS.has(k) && v !== undefined);

/** The title: a level-1 heading with the class `title`. */
export const titleBlock = (doc: Doc): Extract<Block, { k: 'h' }> | undefined => doc.blocks.find((b): b is Extract<Block, { k: 'h' }> => b.k === 'h' && b.level === 1 && hasClass(b, 'title'));

const count = (s: string) => (s.match(/\S+/g) ?? []).length;
/** Counts the words in the text and its footnotes. */
export function wordCount(doc: Doc): number {
  let n = 0;
  for (const b of doc.blocks) n += blockWords(b);
  return n;
}
/** The count for each block. An edit replaces only the blocks it changes, so typing counts one block. */
const counted = new WeakMap<Block, number>();
function blockWords(b: Block): number {
  let n = counted.get(b);
  if (n === undefined) {
    n = isText(b) ? count(plainText(b.runs)) : 0;
    for (const fn of notesOf([b])) n += count(plainText(noteRuns(fn)));
    counted.set(b, n);
  }
  return n;
}

/** A table block as the Spreadsheet's renderer reads it, with computed values. */
export function tableView(doc: Doc, at: number): SheetView | null {
  const table = tableAt(doc, at);
  if (!table) return null;
  const ev = evaluateTable(table);
  const used = usedSize(table);
  return {
    at,
    table,
    cols: table.cols,
    values: ev.values.map((row) => table.cols.map((_, c) => row[c] ?? null)),
    named: ev.named,
    // Draw every named column, also an empty one.
    used: { rows: used.rows, cols: Math.max(used.cols, table.cols.length) },
    big: null,
    // The currency for money columns that name none.
    ...(doc.head.currency ? { currency: doc.head.currency } : {}),
  };
}

/** An empty table with three unnamed columns. */
export const blankTable = (): TableBlock => ({ k: 'table', cols: [0, 1, 2].map((c) => ({ name: letterName(c), type: 'text' })), rows: [] });

/** Writes one cell and adds the rows it needs. Trailing blank rows are removed, and a locked cell does not change. */
export function setCellAt(doc: Doc, at: number, r: number, c: number, raw: string): Op[] {
  const t = tableAt(doc, at);
  if (!t) return [];
  if ((t.rows[r]?.[c] ?? '') === raw) return [];
  if (raw === '' && r >= t.rows.length) return [];
  const ops = putCells(doc, at, r, c, [[raw]]);
  const after = applyAll(doc, ops);
  const { rows } = tableAt(after, at)!;
  let n = rows.length;
  while (n > 0 && rows[n - 1].every((v) => v === '')) n--;
  if (n < rows.length) ops.push(...atEnd(after, { op: 'rows', at, r: n, n: rows.length - n }));
  return ops;
}

/**
 * Runs one of the Spreadsheet's commands on the table at `at`. Those commands work on a document's first table, so
 * they get a document with only this block, and their operations are then moved to `at`.
 */
function onTable(doc: Doc, at: number, f: (one: Doc) => Op[] | null): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'table') return [];
  return (f({ head: {}, blocks: [b] }) ?? []).flatMap((op) => (op.op === 'head' ? [] : [{ ...op, at: op.at + at } as Op]));
}
/** Inserts `n` blank rows before row r. A sum over the range includes them. */
export const tableRowsIn = (doc: Doc, at: number, r: number, n = 1): Op[] => onTable(doc, at, (one) => insertRows(one, r, n));
/** Removes rows r0 to r1. */
export const tableRowsOut = (doc: Doc, at: number, r0: number, r1: number): Op[] => onTable(doc, at, (one) => deleteRows(one, r0, r1));
/** Inserts a column before column c, up to Z. */
export const tableColIn = (doc: Doc, at: number, c: number): Op[] => onTable(doc, at, (one) => addColumn(one, c));
/** Writes a rectangle of cells and adds the columns it needs. */
export const tablePut = (doc: Doc, at: number, cells: Cells): Op[] => onTable(doc, at, (one) => putRect(one, cells));
/** Names a column. '' gives it its letter again. */
export const tableRename = (doc: Doc, at: number, c: number, name: string): Op[] => onTable(doc, at, (one) => rename(one, c, name));
/** Sets a column's type, and a money column's currency. '' or none uses the head's `currency:`. */
export const tableSetType = (doc: Doc, at: number, c: number, type: ColType, currency?: string): Op[] => onTable(doc, at, (one) => setType(one, c, type, currency));
/** Removes a column, but not the last one. Columns named by their letter are renamed. */
export function tableColOut(doc: Doc, at: number, c: number): Op[] {
  const t = tableAt(doc, at);
  if (!t || t.cols.length < 2 || c >= t.cols.length) return [];
  const ops: Op[] = [{ op: 'cols', at, c, n: 1 }];
  t.cols
    .filter((_, i) => i !== c)
    .forEach((col, i) => {
      if (isLetterName(col.name) && col.name !== letterName(i)) ops.push({ op: 'col', at, c: i, col: { ...col, name: letterName(i) } });
    });
  return ops;
}

/* ---------- cards ---------- */

/** Moves a block up (-1) or down (1) one place, or null at the end. */
export function moveBlock(doc: Doc, at: number, by: 1 | -1): Op[] | null {
  const to = at + by;
  if (!doc.blocks[at] || to < 0 || to >= doc.blocks.length) return null;
  return [{ op: 'move', at, n: 1, to }];
}
export const duplicateBlock = (doc: Doc, at: number): Op[] => (doc.blocks[at] ? [{ op: 'splice', at: at + 1, n: 0, blocks: [structuredClone(doc.blocks[at])] }] : []);
export const removeBlock = (doc: Doc, at: number): Op[] => (doc.blocks[at] ? [{ op: 'splice', at, n: 1, blocks: [] }] : []);
/** Inserts blocks after the one at `at`. */
export const putAfter = (at: number, blocks: Block[]): Op[] => (blocks.length ? [{ op: 'splice', at: at + 1, n: 0, blocks }] : []);
