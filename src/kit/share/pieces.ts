/**
 * One op as several smaller ones, for a journal's entry, which has a largest size (kit/share/multiparty.ts). Applied
 * in order the pieces make the document the op makes, and each leaves a document whose text keeps it.
 */
import { apply, applyAll, cutsPair, isAtomic, isText, runLength, sliceRuns, write, type Doc, type Op, type Run } from '../../doc/index.ts';

/** An op's size in an entry: its JSON's bytes. */
export const opBytes = (op: Op): number => new TextEncoder().encode(JSON.stringify(op)).length;

/** Two letters or digits, between which words may be cut: a text does not keep a space at a line's end. */
const LETTERS = /^[\p{L}\p{N}]{2}$/u;
/** Where to cut some runs: between two letters, as near the middle as there are any. 0 or the end when there is no place. */
function middle(runs: Run[]): number {
  const words = runs.map((r) => (isAtomic(r) ? '\ufffc' : r.t)).join('');
  const mid = words.length >> 1;
  for (let d = 0; d < mid; d++) for (const at of [mid + d, mid - d]) if (LETTERS.test(words.slice(at - 1, at + 1))) return at;
  return cutsPair(runs, mid) ? mid + 1 : mid;
}

/** An op as two that do the same, or null for one that has no halves. */
function halves(op: Op): [Op, Op] | null {
  const cellsOf = (values: string[][], r: number): Op => ({ op: 'cells', at: (op as { at: number }).at, r, c: 0, values, force: true });
  const blank = (rows: string[][]) => rows.map((row) => row.map(() => ''));
  const filled = (rows: string[][]) => rows.some((row) => row.some(Boolean));
  if (op.op === 'text') {
    const [cut, n] = [middle(op.runs), runLength(op.runs)];
    if (!cut || cut === n) return null;
    return [
      { ...op, runs: sliceRuns(op.runs, 0, cut) },
      { ...op, from: op.from + cut, to: op.from + cut, runs: sliceRuns(op.runs, cut, n) },
    ];
  }
  if (op.op === 'cells' && op.values.length > 1) {
    const cut = op.values.length >> 1;
    return [
      { ...op, values: op.values.slice(0, cut) },
      { ...op, r: op.r + cut, values: op.values.slice(cut) },
    ];
  }
  // Rows go in empty and are filled after, so no formula is changed by rows that come later.
  if (op.op === 'rows' && op.rows && filled(op.rows)) return [{ ...op, rows: blank(op.rows) }, cellsOf(op.rows, op.r)];
  if (op.op !== 'splice') return null;
  if (op.blocks.length > 1) {
    const cut = op.blocks.length >> 1;
    return [
      { ...op, blocks: op.blocks.slice(0, cut) },
      { ...op, at: op.at + cut, n: 0, blocks: op.blocks.slice(cut) },
    ];
  }
  const b = op.blocks[0];
  if (b?.k === 'table' && filled(b.rows)) return [{ ...op, blocks: [{ ...b, rows: blank(b.rows) }] }, cellsOf(b.rows, 0)];
  if (!b || !isText(b)) return null;
  // The block goes in with its first words, and the rest are typed after them.
  const [cut, n] = [middle(b.runs), runLength(b.runs)];
  if (!cut || cut === n) return null;
  return [
    { ...op, blocks: [{ ...b, runs: sliceRuns(b.runs, 0, cut) }] },
    { op: 'text', at: op.at, from: cut, to: cut, runs: sliceRuns(b.runs, cut, n) },
  ];
}

const cut = (op: Op, most: number): Op[] => {
  const two = opBytes(op) > most ? halves(op) : null;
  return two ? two.flatMap((half) => cut(half, most)) : [op];
};
/** `op`, which applies to `doc`, as ops of at most `most` bytes. An op that cannot be made smaller stays as it is. */
export function pieces(doc: Doc, op: Op, most: number): Op[] {
  const some = cut(op, most);
  if (some.length === 1) return some;
  try {
    return write(applyAll(doc, some)) === write(apply(doc, op)) ? some : [op];
  } catch {
    return [op];
  }
}
