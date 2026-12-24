/**
 * The text layer: what a document says, in reading order, as a small tree of nodes. It serves a screen reader on a
 * Display Link, the Display Link's Text view, the .html export (kit/file/exports.ts htmlOf) and agents (src/api.ts
 * `text`).
 *
 * textOf builds it from the blocks the text apps share. A spatial app builds its own in the same shape
 * (kit/core/app.ts AppDef.text). textMarkdown writes the nodes as Markdown through the kernel's writer, so reading
 * the result and writing it again gives the same bytes. docs/kernel.md §10 has the details.
 */
import { plainText, type Block, type Doc, type Run } from './model.ts';
import { parseInline, write } from './tlo.ts';
import { noteRuns, referenceNotes } from './notes.ts';
import { tableAt } from './table.ts';
import { evaluateTable, formatCell, type CellValue } from './formula.ts';
import { imageOf, isImage } from './image.ts';

/** Words with their marks. A footnote's mark is its number (`t`), with the note's words in `note` as inline Markdown. */
export type TextRun = Omit<Run, 'ic' | 'fn'> & { note?: string };

/** A list item: its words, its state if it is a task, and the list under it. */
export interface TextItem {
  runs: TextRun[];
  done?: boolean;
  list?: TextList;
}
export interface TextList {
  k: 'list';
  ord: boolean;
  items: TextItem[];
}

/** One node of the text layer. */
export type TextNode =
  | { k: 'h'; level: 1 | 2 | 3 | 4; runs: TextRun[] }
  | { k: 'p'; runs: TextRun[] }
  | { k: 'quote'; runs: TextRun[] }
  | TextList
  | { k: 'table'; head: string[]; rows: string[][] }
  | { k: 'pre'; lang: string; body: string }
  /** A document inside this one: its app's name, its title and its nodes. */
  | { k: 'doc'; app: string; title: string; nodes: TextNode[] }
  /** The footnotes, numbered from 1. */
  | { k: 'notes'; notes: TextRun[][] }
  /** The next page or slide. */
  | { k: 'break' };

export interface TextOptions {
  /** Reads a fence that names an app as that app's document. Undefined leaves the fence as written. */
  inner?: (lang: string, body: string) => TextNode | undefined;
}

const ARROWS: Record<string, string> = { '->': '→', '<-': '←', '<->': '↔', '--': '—' };
/** Columns whose cells are shown as typed unless they hold a formula. */
const WORDS = new Set(['text', 'long', 'name', 'option', 'url', 'icon']);

/** Runs for reading: icons left out, a footnote's mark its number, neighbors with the same marks merged, the ends trimmed. */
function readable(runs: Run[], notes: string[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (r.ic) continue;
    const next: TextRun = r.fn !== undefined ? { t: String(notes.push(r.fn)), note: r.fn } : { ...r };
    const last = out[out.length - 1];
    if (last && last.note === undefined && next.note === undefined && same(last, next)) out[out.length - 1] = { ...last, t: last.t + next.t };
    else if (next.t) out.push(next);
  }
  const first = out[0],
    end = out[out.length - 1];
  if (first && first.note === undefined) out[0] = { ...first, t: first.t.trimStart() };
  if (end && end.note === undefined) out[out.length - 1] = { ...out[out.length - 1], t: out[out.length - 1].t.trimEnd() };
  return out.filter((r) => r.t);
}
const same = (a: TextRun, b: TextRun) => a.b === b.b && a.i === b.i && a.u === b.u && a.s === b.s && a.h === b.h && a.c === b.c && a.href === b.href;

/** A table as a reader sees it: cells worked out and formatted, empty rows and nameless empty columns left out. */
function tableNode(doc: Doc, at: number): TextNode {
  const b = doc.blocks[at] as Extract<Block, { k: 'table' }>;
  const table = tableAt(doc, at)!;
  let values: CellValue[][] = [];
  try {
    values = evaluateTable(table).values;
  } catch {
    // A table that cannot be worked out is shown as written.
  }
  const shown = b.rows.map((row, r) =>
    b.cols.map((col, c) => {
      const raw = row[c] ?? '';
      if (col.type === 'rich') return plainText(parseInline(raw));
      const v = values[r]?.[c];
      // "007" stays "007", and the apostrophe that keeps a cell as words is dropped ("'=SUM(1)": see asWords).
      if (!raw.trim().startsWith('=') && WORDS.has(col.type)) return typeof v === 'string' ? v : raw;
      return v === undefined ? raw : formatCell(v, col.type, col.currency || doc.head.currency);
    }),
  );
  const keep = b.cols.map((col, c) => !!col.name.trim() || shown.some((row) => row[c].trim()));
  return {
    k: 'table',
    head: b.cols.filter((_, c) => keep[c]).map((col) => col.name),
    rows: shown.filter((row) => row.some((x) => x.trim())).map((row) => row.filter((_, c) => keep[c])),
  };
}

/** The text layer of a document's blocks. */
export function textOf(doc: Doc, opts: TextOptions = {}): TextNode[] {
  const out: TextNode[] = [];
  const notes: string[] = [];
  // The list open at each depth while list items follow one another, deepest last.
  let open: { depth: number; list: TextList }[] = [];
  let edges: TextList | null = null;
  doc.blocks.forEach((b, at) => {
    if (b.k !== 'li') open = [];
    if (b.k !== 'edge') edges = null;
    switch (b.k) {
      case 'h': {
        const runs = readable(b.runs, notes);
        if (runs.length) out.push({ k: 'h', level: Math.min(4, b.level) as 1 | 2 | 3 | 4, runs });
        return;
      }
      case 'p': {
        const runs = readable(b.runs, notes);
        if (runs.length) out.push({ k: 'p', runs });
        return;
      }
      case 'quote': {
        const runs = readable(b.runs, notes);
        if (runs.length) out.push({ k: 'quote', runs });
        return;
      }
      case 'li': {
        const item: TextItem = { runs: readable(b.runs, notes), ...(b.done !== undefined ? { done: b.done } : {}) };
        while (open.length && open[open.length - 1].depth > b.depth) open.pop();
        const top = open[open.length - 1];
        if (!top) {
          const list: TextList = { k: 'list', ord: !!b.ord, items: [item] };
          out.push(list);
          open = [{ depth: b.depth, list }];
        } else if (top.depth === b.depth) top.list.items.push(item);
        else {
          const parent = top.list.items[top.list.items.length - 1];
          parent.list ??= { k: 'list', ord: !!b.ord, items: [] };
          parent.list.items.push(item);
          open.push({ depth: b.depth, list: parent.list });
        }
        return;
      }
      case 'hr':
        return void out.push({ k: 'break' });
      case 'table':
        return void out.push(tableNode(doc, at));
      case 'fence': {
        // A host-kept picture (image.ts) reads as its alt words; one with no alt is skipped.
        if (isImage(b)) {
          const alt = imageOf(b)?.alt.trim();
          return void (alt && out.push({ k: 'p', runs: [{ t: alt }] }));
        }
        return void out.push((b.lang && opts.inner?.(b.lang, b.body)) || { k: 'pre', lang: b.lang, body: b.body });
      }
      case 'edge': {
        const item: TextItem = { runs: [{ t: `${b.from.trim()} ${ARROWS[b.dir]} ${b.to.trim()}${b.label?.trim() ? `: ${b.label.trim()}` : ''}` }] };
        if (edges) edges.items.push(item);
        else out.push((edges = { k: 'list', ord: false, items: [item] }));
        return;
      }
    }
  });
  if (notes.length) out.push({ k: 'notes', notes: notes.map((n) => readable(noteRuns(n), [])) });
  return out;
}

/* ---------- as Markdown ---------- */

/** Runs for the writer: a footnote's number turned back into its note. */
const kernelRuns = (runs: TextRun[]): Run[] => runs.map(({ note, ...r }) => (note !== undefined ? { t: '', fn: note } : r));

function blocksOf(nodes: TextNode[]): Block[] {
  const out: Block[] = [];
  const items = (list: TextList, depth: number) => {
    for (const it of list.items) {
      out.push({ k: 'li', depth, ...(list.ord ? { ord: true as const } : {}), ...(it.done !== undefined ? { done: it.done } : {}), runs: kernelRuns(it.runs) });
      if (it.list) items(it.list, depth + 1);
    }
  };
  for (const n of nodes) {
    if (n.k === 'h') out.push({ k: 'h', level: n.level, runs: kernelRuns(n.runs) });
    else if (n.k === 'p' || n.k === 'quote') out.push({ k: n.k, runs: kernelRuns(n.runs) });
    else if (n.k === 'list') items(n, 0);
    else if (n.k === 'table') out.push({ k: 'table', cols: n.head.map((name) => ({ name, type: 'text' })), rows: n.rows });
    else if (n.k === 'pre') out.push({ k: 'fence', lang: n.lang, body: n.body });
    else if (n.k === 'doc') out.push(...blocksOf(n.nodes));
    else if (n.k === 'break') out.push({ k: 'hr' });
    // The notes are in the runs; textMarkdown writes them at the end in Markdown's reference form.
  }
  return out;
}

/** The text layer as Markdown, with footnotes in the reference form. */
export const textMarkdown = (nodes: TextNode[]): string => write(referenceNotes({ head: {}, blocks: blocksOf(nodes) }));

/* ---------- counted ---------- */

const wordsIn = (s: string) => s.match(/\S+/g)?.length ?? 0;
const runWords = (runs: TextRun[]) => wordsIn(runs.map((r) => (r.note === undefined ? r.t : ' ')).join(''));

/** How many words a reader hears, and how many headings they can jump between. */
export function textCounts(nodes: TextNode[]): { words: number; headings: number } {
  let words = 0,
    headings = 0;
  const list = (l: TextList) => l.items.forEach((it) => ((words += runWords(it.runs)), it.list && list(it.list)));
  const walk = (ns: TextNode[]) => {
    for (const n of ns) {
      if (n.k === 'h') headings++;
      if (n.k === 'h' || n.k === 'p' || n.k === 'quote') words += runWords(n.runs);
      else if (n.k === 'list') list(n);
      else if (n.k === 'table') words += wordsIn([...n.head, ...n.rows.flat()].join(' '));
      else if (n.k === 'pre') words += wordsIn(n.body);
      else if (n.k === 'doc') walk(n.nodes);
      else if (n.k === 'notes') n.notes.forEach((r) => (words += runWords(r)));
    }
  };
  walk(nodes);
  return { words, headings };
}

/** The words a reader hears, in order, one space between them. Footnote marks and notes are left out. Used for a preview card's text (kit/share/card.ts). */
export function textWords(nodes: TextNode[]): string {
  const out: string[] = [];
  const said = (runs: TextRun[]) => out.push(runs.map((r) => (r.note === undefined ? r.t : '')).join(''));
  const list = (l: TextList) => l.items.forEach((it) => (said(it.runs), it.list && list(it.list)));
  const walk = (ns: TextNode[]) => {
    for (const n of ns) {
      if (n.k === 'h' || n.k === 'p' || n.k === 'quote') said(n.runs);
      else if (n.k === 'list') list(n);
      else if (n.k === 'table') out.push([...n.head, ...n.rows.flat()].join(' '));
      else if (n.k === 'pre') out.push(n.body);
      else if (n.k === 'doc') walk(n.nodes);
    }
  };
  walk(nodes);
  return out.join(' ').replace(/\s+/g, ' ').trim();
}
