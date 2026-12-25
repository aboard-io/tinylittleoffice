/**
 * Words kept in a table's cell by an app whose cells are never worked out (a shape's label, a stop's name). Words that
 * begin with "=" are written "'=…", as the Spreadsheet writes them, so the kernel does not take them for a formula and
 * renumber its cells when rows move.
 */
import { asWords, type Op, type TableBlock } from '../../doc/index.ts';

/** Words as a cell holds them. */
export const toCell = (words: string): string => (/^'*=/.test(words) ? asWords(words) : words);
/** A cell's words; a bare "=" is read too. */
export const fromCell = (raw: string): string => (/^'+=/.test(raw) ? raw.slice(1) : raw);

/** The ops that write a bare "=…" in these columns of table `at` as words, for before its rows move. */
export const keepWords = (table: TableBlock, at: number, cols: number[]): Op[] =>
  table.rows.flatMap((row, r) => cols.flatMap((c): Op[] => (row[c]?.startsWith('=') ? [{ op: 'cells', at, r, c, values: [[toCell(row[c])]] }] : [])));
