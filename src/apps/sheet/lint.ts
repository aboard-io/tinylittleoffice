/**
 * Finds formulas whose value is an error, in every table of a document (src/lint.ts runs it). It reports the cell
 * where an error starts, not the cells that read it, and suggests a fix.
 *
 *   formula-error  the table, the cell, the formula, the error and what to do
 */
import { parse, plainText, type Doc } from '../../doc/index.ts';
import { evaluateTable, formulaReads, isError, type CellValue } from '../../doc/formula.ts';
import { mapRefs, rcToRef, refText, tableAt } from '../../doc/table.ts';
import type { Found } from '../../lint.ts';

/** A formula that fails: its cell, its text and its error. */
export interface FormulaError {
  cell: string;
  formula: string;
  error: string;
}

/** A checked table: its place, the number of formulas and the errors. */
interface Checked {
  block: number;
  formulas: number;
  errors: (FormulaError & { fix: string })[];
}

const key = (r: number, c: number) => `${r},${c}`;

/** A name for a table that a person would recognize: the heading above it, the document's title, or its columns. */
function tableName(doc: Doc, at: number): string {
  for (let i = at - 1; i >= 0; i--) {
    const b = doc.blocks[i];
    if (b.k === 'h') return `the table "${plainText(b.runs).trim()}"`;
    if (b.k === 'table' || b.k === 'hr') break;
  }
  const b = doc.blocks[at];
  return doc.head.title ? `the table "${doc.head.title}"` : `the table (${b.k === 'table' ? b.cols.map((c) => c.name).join(' | ') : ''})`;
}

/**
 * A range that wrongly includes the formula's own cell, corrected. When the range ends on the cell's row, the person
 * probably counted the header, so it moves up one row; otherwise it ends before the cell.
 */
function rangeOff(raw: string, r: number, c: number): string | null {
  let done = false;
  const out = mapRefs(raw, (p, q) => {
    if (done || !q) return null;
    let [r0, r1, c0, c1] = [Math.min(p.r, q.r), Math.max(p.r, q.r), Math.min(p.c, q.c), Math.max(p.c, q.c)];
    if (r < r0 || r > r1 || c < c0 || c > c1) return null;
    if (r1 === r && r0 >= 1) [r0, r1] = [r0 - 1, r1 - 1];
    else if (r1 === r && r0 < r) r1 = r - 1;
    else if (r0 === r && r1 > r) r0 = r + 1;
    else if (c1 === c && c0 < c) c1 = c - 1;
    else if (c0 === c && c1 > c) c0 = c + 1;
    else return null;
    done = true;
    return refText({ ...p, r: r0, c: c0 }, { ...q, r: r1, c: c1 });
  });
  return done ? out : null;
}

/** Evaluates every table and finds where each error starts. */
function check(doc: Doc): Checked[] {
  const out: Checked[] = [];
  doc.blocks.forEach((_, at) => {
    const t = tableAt(doc, at);
    if (!t) return;
    const { values, named } = evaluateTable(t);
    const reads = new Map<string, ReturnType<typeof formulaReads>>();
    t.rows.forEach((row, r) => row.forEach((raw, c) => raw.startsWith('=') && reads.set(key(r, c), formulaReads(raw, named))));
    /** The cells on a circular path from (r, c) back to itself, or null. */
    const loop = (r: number, c: number): string[] | null => {
      const from = new Map<string, string>();
      const queue = [key(r, c)];
      while (queue.length) {
        const at = queue.shift()!;
        for (const [rr, cc] of reads.get(at)?.cells ?? []) {
          const k = key(rr, cc);
          if (k === key(r, c)) {
            const path: string[] = [];
            for (let p = at; p !== key(r, c); p = from.get(p)!) path.unshift(p);
            return path.map((p) => rcToRef(...(p.split(',').map(Number) as [number, number])));
          }
          if (!from.has(k) && reads.has(k)) (from.set(k, at), queue.push(k));
        }
      }
      return null;
    };
    const checked: Checked = { block: at, formulas: reads.size, errors: [] };
    t.rows.forEach((row, r) =>
      row.forEach((raw, c) => {
        const error = values[r][c];
        const read = reads.get(key(r, c));
        if (!read || !isError(error)) return;
        const through = error === '#CIRC' ? loop(r, c) : null;
        // The error comes from another cell, so report it there.
        if (error === '#CIRC' ? !through : read.cells.some(([rr, cc]) => isError(values[rr]?.[cc] ?? null))) return;
        const fix = fixFor(error, raw, r, c, through ?? [], read, (rr, cc) => values[rr]?.[cc] ?? null);
        checked.errors.push({ cell: rcToRef(r, c), formula: raw, error, fix });
      }),
    );
    out.push(checked);
  });
  return out;
}

function fixFor(error: string, raw: string, r: number, c: number, through: string[], read: ReturnType<typeof formulaReads>, value: (r: number, c: number) => CellValue): string {
  switch (error) {
    case '#CIRC': {
      if (through.length) return `the formula comes back to its own cell through ${through.join(', ')}: point one of them at another cell`;
      const off = rangeOff(raw, r, c);
      return off ? `the range includes the cell itself; rows count from the first data row: ${off}` : 'the formula reads its own cell: point it at another';
    }
    case '#NAME':
      return `no function or named cell is called ${read.unknown.join(', ') || 'that'}: use a function of the engine's (SUM, AVG, IF…), or a name from a Name column with its spaces written _`;
    case '#VALUE': {
      const words = read.cells.filter(([rr, cc]) => typeof value(rr, cc) === 'string').map(([rr, cc]) => rcToRef(rr, cc));
      return `${words.length ? `${words.slice(0, 3).join(', ')} ${words.length === 1 ? 'holds' : 'hold'} words` : 'it is given words'} where a number is wanted: point it at numbers, or give the column a number type`;
    }
    case '#DIV/0':
      return 'it divides by zero (or averages no numbers): divide by a cell with a number in it, or guard it, as in =IF(B1=0, 0, A1/B1)';
    case '#REF':
      return 'it names a cell past the table’s reach (columns A to Z, rows 1 to 1000): point it at a cell of the table';
    case '#N/A':
      return 'the lookup finds nothing: check the words and the range it looks in, or say what to show instead, as in =XLOOKUP(A1, B1:B9, C1:C9, "")';
    case '#NUM':
      return 'no number answers it (a square root of a negative, a rate of return whose flows never change sign): check the numbers it is given';
    default:
      return 'the formula cannot be read: check its brackets, quotes and operators, as in =SUM(B1:B7)';
  }
}

export function lintSheet(text: string): Found[] {
  const doc = parse(text);
  return check(doc).flatMap((t) =>
    t.errors.map(({ cell, formula, error, fix }) => ({ block: t.block, kind: 'formula-error', words: `${tableName(doc, t.block)}: ${cell}, ${formula}, is ${error}`, fix })),
  );
}

/** For each table, by block: the number of formulas and the ones that fail. */
export function measureSheet(text: string): { block: number; formulas: number; errors: FormulaError[] }[] {
  return check(parse(text)).map(({ block, formulas, errors }) => ({ block, formulas, errors: errors.map(({ cell, formula, error }) => ({ cell, formula, error })) }));
}
