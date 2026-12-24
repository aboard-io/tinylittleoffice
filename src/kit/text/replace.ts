/**
 * Replace: every place some words are in a document put as others, as operations (the find box's Replace and Replace all,
 * kit/ui/find.ts). Words are matched as Find matches them, case and accents aside. No DOM.
 */
import { applyAll, isAtomic, isText, noteRuns, sliceRuns, tableAt, writeInline, type Doc, type Op, type Run, type TextBlock } from '../../doc/index.ts';
import { isLocked } from '../../doc/table.ts';
import { fold } from '../share/search.ts';
import { settle } from './textops.ts';

/** Where `words` starts in a text, each place after the end of the one before. */
function placesOf(text: string, words: string): number[] {
  const [f, w] = [fold(text), fold(words)];
  const out: number[] = [];
  for (let i = w ? f.indexOf(w) : -1; i >= 0; i = f.indexOf(w, i + w.length)) out.push(i);
  return out;
}
/** Every `words` in a plain text put as `to`. */
export const putWords = (text: string, words: string, to: string): string => placesOf(text, words).reduceRight((s, i) => s.slice(0, i) + to + s.slice(i + words.length), text);

/** Where words being replaced are: in a block at an offset (a footnote's are at its mark), or in a cell of a table. */
export type Spot = { at: number; offset: number } | { at: number; r: number; c: number };

/**
 * Every `words` in a document's blocks, footnotes and tables put as `to`, with the marks of the words they replace: the
 * ops, and how many places. A locked cell, a formula and a document placed in this one are left as they are. `only`
 * says which spots to change.
 */
export function replaceWords(doc: Doc, words: string, to: string, only: (s: Spot) => boolean = () => true): { ops: Op[]; n: number } {
  const text: Op[] = [];
  const cells: Op[] = [];
  let n = 0;
  const inRuns = (at: number, runs: Run[]) => {
    const found: [number, number, Run[]][] = [];
    // An icon or a footnote's mark is one character, as an offset counts it.
    for (const i of placesOf(runs.map((r) => (isAtomic(r) ? '\ufffc' : r.t)).join(''), words))
      if (only({ at, offset: i })) found.push([i, i + words.length, to ? [{ ...sliceRuns(runs, i, i + 1)[0], t: to }] : []]);
    n += found.length;
    let offset = 0;
    for (const r of runs) {
      if (r.fn !== undefined && only({ at, offset })) {
        const note: Doc = { head: {}, blocks: [{ k: 'p', runs: noteRuns(r.fn) }] };
        const inner = replaceWords(note, words, to);
        if (inner.n) found.push([offset, offset + 1, [{ ...r, fn: writeInline((applyAll(note, inner.ops).blocks[0] as TextBlock).runs) }]]);
        n += inner.n;
      }
      offset += isAtomic(r) ? 1 : r.t.length;
    }
    // The last first, so each leaves the places of those before it.
    for (const [from, end, put] of found.sort((a, b) => b[0] - a[0])) text.push({ op: 'text', at, from, to: end, runs: put });
  };
  doc.blocks.forEach((b, at) => {
    if (isText(b)) return inRuns(at, b.runs);
    if (b.k !== 'table') return;
    const { lock } = tableAt(doc, at)!;
    b.rows.forEach((row, r) =>
      row.forEach((raw, c) => {
        const k = raw.startsWith('=') || isLocked(lock, r, c) || !only({ at, r, c }) ? 0 : placesOf(raw, words).length;
        if (k) cells.push({ op: 'cells', at, r, c, values: [[putWords(raw, words, to)]] });
        n += k;
      }),
    );
  });
  return { ops: [...settle(doc.blocks, text).ops, ...cells], n };
}
