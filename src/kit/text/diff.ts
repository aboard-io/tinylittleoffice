/**
 * Compares two documents block by block, for the compare view, the API and the command line. Blocks are equal when
 * their TLO is. Each head field ("title: Budget") counts as a block. No DOM.
 */
import { parse, writeBlock } from '../../doc/index.ts';

export type Change = { kind: ' ' | '-' | '+'; line: string };

/**
 * The most cells of the table for the longest common subsequence (16 MB). Its size is the product of the two lengths,
 * so anything larger is treated as fully replaced.
 */
const MOST = 4_000_000;

/** Compares two lists of strings. Each is kept (' '), removed ('-') or added ('+'). The common start and end are matched first, which keeps the rest small. */
export function diffLines(x: string[], y: string[]): Change[] {
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const kept = (lines: string[]): Change[] => lines.map((line) => ({ kind: ' ', line }));
  return [...kept(x.slice(0, head)), ...between(x.slice(head, x.length - tail), y.slice(head, y.length - tail)), ...kept(x.slice(x.length - tail))];
}

/** The changes between two lists that share no start or end, by their longest common subsequence. */
function between(x: string[], y: string[]): Change[] {
  const n = x.length;
  const m = y.length;
  if (!n || !m || n * m > MOST) return [...x.map((line): Change => ({ kind: '-', line })), ...y.map((line): Change => ({ kind: '+', line }))];
  const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: Change[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) (out.push({ kind: ' ', line: x[i++] }), j++);
    else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) out.push({ kind: '-', line: x[i++] });
    else out.push({ kind: '+', line: y[j++] });
  }
  return out;
}

/** A document's text as the units compared: one per head field, then one per block. */
export function blocksOf(text: string): string[] {
  const doc = parse(text);
  return [...Object.entries(doc.head).map(([k, v]) => `${k}: ${v}`), ...doc.blocks.map((b) => writeBlock(b))];
}

/** Compares two documents' texts block by block. */
export const diff = (a: string, b: string): Change[] => diffLines(blocksOf(a), blocksOf(b));

/** How many blocks were removed and added. */
export const tally = (changes: Change[]) => ({ removed: changes.filter((c) => c.kind === '-').length, added: changes.filter((c) => c.kind === '+').length });
