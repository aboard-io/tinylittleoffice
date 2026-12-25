/** Replace, as operations on a document (for kit/ui/find.ts). Words are matched as Find matches them, ignoring case and accents. No DOM. */
import { applyAll, asWords, isAtomic, isText, noteRuns, parseInline, parseLiteral, sliceRuns, tableAt, writeInline, type Doc, type Op, type Run, type TextBlock } from '../../doc/index.ts';
import { isLocked } from '../../doc/table.ts';
import { fold } from '../share/search.ts';
import { settle } from './textops.ts';

/** Where `words` occurs in a text, without overlaps. */
function placesOf(text: string, words: string): number[] {
  const [f, w] = [fold(text), fold(words)];
  const out: number[] = [];
  for (let i = w ? f.indexOf(w) : -1; i >= 0; i = f.indexOf(w, i + w.length)) out.push(i);
  return out;
}
/** A plain text with every `words` replaced by `to`. */
export const putWords = (text: string, words: string, to: string): string => placesOf(text, words).reduceRight((s, i) => s.slice(0, i) + to + s.slice(i + words.length), text);

/** Where a match is: an offset in a block (for a footnote's text, the offset of its mark), or a table's cell. */
export type Spot = { at: number; offset: number } | { at: number; r: number; c: number };

/**
 * Replaces `words` in the blocks, footnotes and tables of a document, keeping the marks of the replaced words.
 * Returns the ops and the number of matches. Locked cells, formulas and embedded documents are not changed. `only`
 * limits it to some matches.
 */
export function replaceWords(doc: Doc, words: string, to: string, only: (s: Spot) => boolean = () => true): { ops: Op[]; n: number } {
  const text: Op[] = [];
  const cells: Op[] = [];
  let n = 0;
  const inRuns = (at: number, runs: Run[]) => {
    const found: [number, number, Run[]][] = [];
    // An icon or a footnote mark counts as one character, as in an offset.
    for (const i of placesOf(runs.map((r) => (isAtomic(r) ? '\ufffc' : r.t)).join(''), words))
      if (only({ at, offset: i })) found.push([i, i + words.length, to ? [{ ...sliceRuns(runs, i, i + 1)[0], t: to }] : []]);
    n += found.length;
    let offset = 0;
    for (const r of runs) {
      if (r.fn !== undefined && only({ at, offset })) {
        const inner = replaceInRuns(noteRuns(r.fn), words, to);
        if (inner.n) found.push([offset, offset + 1, [{ ...r, fn: writeInline(inner.runs) }]]);
        n += inner.n;
      }
      offset += isAtomic(r) ? 1 : r.t.length;
    }
    // From the last to the first, so the earlier offsets stay valid.
    for (const [from, end, put] of found.sort((a, b) => b[0] - a[0])) text.push({ op: 'text', at, from, to: end, runs: put });
  };
  doc.blocks.forEach((b, at) => {
    if (isText(b)) return inRuns(at, b.runs);
    if (b.k !== 'table') return;
    const { lock } = tableAt(doc, at)!;
    b.rows.forEach((row, r) =>
      row.forEach((raw, c) => {
        if (raw.startsWith('=') || isLocked(lock, r, c) || !only({ at, r, c })) return;
        const put = replaceInCell(raw, b.cols[c].type, words, to);
        if (put.n) cells.push({ op: 'cells', at, r, c, values: [[put.raw]] });
        n += put.n;
      }),
    );
  });
  return { ops: [...settle(doc.blocks, text).ops, ...cells], n };
}

/** Every `words` in some runs put as `to`: a footnote's, or a rich cell's. */
function replaceInRuns(runs: Run[], words: string, to: string): { runs: Run[]; n: number } {
  const doc: Doc = { head: {}, blocks: [{ k: 'p', runs }] };
  const { ops, n } = replaceWords(doc, words, to);
  return { runs: (applyAll(doc, ops).blocks[0] as TextBlock).runs, n };
}

/** Every `words` in a cell that is no formula put as `to`. Words stay words; a number may become another number; a check box has none. */
function replaceInCell(raw: string, type: string, words: string, to: string): { raw: string; n: number } {
  if (type === 'check') return { raw, n: 0 };
  if (type === 'rich') {
    const put = replaceInRuns(parseInline(raw), words, to);
    const md = writeInline(put.runs);
    return { raw: md.startsWith('=') ? `\\${md}` : md, n: put.n };
  }
  const value = parseLiteral(raw, type);
  const said = typeof value === 'string' ? value : raw;
  const next = putWords(said, words, to);
  return { raw: typeof value === 'string' || next.startsWith('=') ? asWords(next, type) : next, n: placesOf(said, words).length };
}
