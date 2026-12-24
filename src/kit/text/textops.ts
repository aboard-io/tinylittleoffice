/**
 * The editor's edits as pure functions, with no DOM. A position is a block and an offset in its characters, where an
 * icon, a footnote mark and a line break count as one. A selection is two positions. Each edit takes the blocks and
 * the selection and returns operations (docs/kernel.md §3) and the selection after them. `settle` adjusts the
 * operations so that the result is what TLO can hold.
 */
import {
  apply,
  applyAll,
  cutsPair,
  hasClass,
  isAtomic,
  isText as holdsRuns,
  normalRuns,
  plainText,
  rule,
  runLength,
  sayableRuns,
  sliceRuns,
  splitBlock,
  type Attrs,
  type Block,
  type Doc,
  type Op,
  type Run,
  type TextBlock,
} from '../../doc/index.ts';
import { joined, lineEnd } from '../../doc/ops.ts';

/** Whether a block holds text the caret can be in. Any other block is a card. */
export const isWords = holdsRuns;
const isText = isWords;

export interface Pos {
  block: number;
  offset: number;
}
export interface Sel {
  anchor: Pos;
  focus: Pos;
}
/** What the editor's `exec` can do. Some commands take an argument, such as a link's address. */
export type Command =
  'b' | 'i' | 'u' | 's' | 'h' | 'c' | 'link' | 'unlink' | 'fn' | 'icon' | 'date' | 'title' | 'h1' | 'h2' | 'p' | 'quote' | 'ul' | 'ol' | 'indent' | 'outdent' | 'left' | 'center' | 'right' | 'justify';
export type Mark = 'b' | 'i' | 'u' | 's' | 'h' | 'c';
/** The marks that the next letter typed will have. */
export type Fmt = Partial<Pick<Run, Mark | 'href'>>;
export type Shape = 'doc' | 'lines' | 'line';
/** An edit: its operations, and the selection after them. */
export interface Edit {
  ops: Op[];
  sel: Sel;
}

export const MARKS: Mark[] = ['b', 'i', 'u', 's', 'h', 'c'];
const MAX_DEPTH = 3;
const ALIGNS = ['center', 'right', 'justify'];

/* ---------- positions ---------- */

export const cmp = (a: Pos, b: Pos): number => a.block - b.block || a.offset - b.offset;
const samePos = (a: Pos, b: Pos): boolean => cmp(a, b) === 0;
export const collapsed = (s: Sel): boolean => samePos(s.anchor, s.focus);
/** The selection's two ends in document order. */
export const ordered = (s: Sel): [Pos, Pos] => (cmp(s.anchor, s.focus) <= 0 ? [s.anchor, s.focus] : [s.focus, s.anchor]);
export const caret = (block: number, offset: number): Sel => ({ anchor: { block, offset }, focus: { block, offset } });
export const sameSel = (a: Sel | null, b: Sel | null): boolean => (!a && !b) || (!!a && !!b && samePos(a.anchor, b.anchor) && samePos(a.focus, b.focus));

/** The number of characters in a block. 0 for a block that is not text. */
export const blockLength = (b: Block | undefined): number => (b && isText(b) ? runLength(b.runs) : 0);

/** The position moved inside the blocks and the text. */
export function clampPos(blocks: Block[], p: Pos): Pos {
  const block = Math.max(0, Math.min(p.block, blocks.length - 1));
  const b = blocks[block];
  const offset = Math.max(0, Math.min(p.offset, blockLength(b)));
  return { block, offset: isText(b) && cutsPair(b.runs, offset) ? offset - 1 : offset };
}
/** The selection moved inside the blocks, and off any card. */
export const clampSel = (blocks: Block[], s: Sel): Sel => ({ anchor: skipCard(blocks, s.anchor), focus: skipCard(blocks, s.focus) });

/**
 * The selection after ops that someone else made (docs/kernel.md §12). It moves with its block and with text inserted
 * or deleted before it. Text inserted exactly at a position goes after it. A position inside replaced text goes to
 * the end of the replacement, and one inside removed blocks goes to what follows them. Use `clampSel` afterwards.
 */
export function carrySel(s: Sel, ops: Op[]): Sel {
  const carry = (p: Pos): Pos => {
    for (const op of ops) {
      if (op.op === 'splice') {
        if (p.block >= op.at + op.n) p = { block: p.block + op.blocks.length - op.n, offset: p.offset };
        else if (p.block >= op.at && p.block >= op.at + op.blocks.length) p = { block: op.at + op.blocks.length, offset: 0 };
      } else if (op.op === 'move') {
        let b = p.block;
        if (b >= op.at && b < op.at + op.n) b = op.to + b - op.at;
        else {
          if (b >= op.at + op.n) b -= op.n;
          if (b >= op.to) b += op.n;
        }
        p = { block: b, offset: p.offset };
      } else if (op.op === 'text' && op.at === p.block && p.offset > op.from) {
        const put = runLength(op.runs);
        p = { block: p.block, offset: p.offset >= op.to ? p.offset + put - (op.to - op.from) : op.from + put };
      }
    }
    return p;
  };
  return { anchor: carry(s.anchor), focus: carry(s.focus) };
}

/** The nearest text block at or after `i` (dir 1), or at or before it (dir -1). -1 if there is none. */
function textBlock(blocks: Block[], i: number, dir: 1 | -1): number {
  for (let j = i; j >= 0 && j < blocks.length; j += dir) if (isText(blocks[j])) return j;
  return -1;
}

/** A position on a card, moved to the start of the next text block or the end of the previous one. */
export function skipCard(blocks: Block[], p: Pos, dir: 1 | -1 = 1): Pos {
  if (!blocks.length || isText(blocks[Math.min(p.block, blocks.length - 1)])) return clampPos(blocks, p);
  let j = textBlock(blocks, p.block, dir);
  if (j < 0) j = textBlock(blocks, p.block, dir === 1 ? -1 : 1);
  if (j < 0) return { block: 0, offset: 0 };
  return { block: j, offset: j > p.block ? 0 : blockLength(blocks[j]) };
}

/** The run that holds the character at `offset`, and where the run starts. */
export function runAt(runs: Run[], offset: number): { run: Run; start: number; index: number } | null {
  let at = 0;
  for (let i = 0; i < runs.length; i++) {
    const len = isAtomic(runs[i]) ? 1 : runs[i].t.length;
    if (offset >= at && offset < at + len) return { run: runs[i], start: at, index: i };
    at += len;
  }
  return null;
}

/** The marks at the caret: those of the text before it, or after it at the start of a block. An atomic run has none. */
export function marksAt(runs: Run[], offset: number): Fmt {
  const r = (offset > 0 ? runAt(runs, offset - 1) : null)?.run ?? runAt(runs, offset)?.run;
  if (!r || isAtomic(r)) return {};
  const out: Fmt = {};
  for (const m of MARKS) if (r[m]) out[m] = true;
  if (r.href) out.href = r.href;
  return out;
}

/**
 * The runs that decide a selection's marks. Spaces are ignored unless there is nothing else, because TLO has no mark
 * on a space at the edge of one (sayableRuns).
 */
const judged = (runs: Run[]): Run[] => (runs.some((r) => r.t.trim()) ? runs.filter((r) => r.t.trim()) : runs);

/** A selection's marks: at a caret, those of the text before it. Over a range, those that all the text has. */
export function marksOf(blocks: Block[], sel: Sel): Fmt {
  const [a] = ordered(sel);
  const b = blocks[a.block];
  if (!b || !isText(b)) return {};
  if (collapsed(sel)) return marksAt(b.runs, a.offset);
  // A piece of a longer text stays text. A linked word alone would otherwise count as a card.
  const picked = judged(
    sliceBlocks(blocks, sel)
      .flatMap((x) => (holdsRuns(x) ? x.runs : []))
      .filter((r) => !isAtomic(r) && r.t),
  );
  if (!picked.length) return {};
  const out: Fmt = {};
  for (const m of MARKS) if (picked.every((r) => r[m])) out[m] = true;
  if (picked[0].href && picked.every((r) => r.href === picked[0].href)) out.href = picked[0].href;
  return out;
}

/** The character at `offset`, or '' for an atomic run or past the end. */
export function charAt(runs: Run[], offset: number): string {
  const hit = runAt(runs, offset);
  return !hit || isAtomic(hit.run) ? '' : hit.run.t[offset - hit.start];
}

const text = (b: Block): TextBlock => {
  if (!isText(b)) throw new RangeError('not words');
  return b;
};

/** The blocks in a selection, with the first and last cut at their offsets. A card is included whole. */
export function sliceBlocks(blocks: Block[], sel: Sel): Block[] {
  const [a, b] = ordered(sel);
  const out: Block[] = [];
  for (let i = a.block; i <= b.block && i < blocks.length; i++) {
    const blk = blocks[i];
    if (!isText(blk)) {
      out.push(blk);
      continue;
    }
    const from = i === a.block ? a.offset : 0;
    const to = i === b.block ? b.offset : runLength(blk.runs);
    out.push({ ...blk, runs: sliceRuns(blk.runs, from, to) });
  }
  return out;
}

/* ---------- edits ---------- */

/**
 * Replaces the selection with `runs`: one `text` op within a block, or one `splice` that joins the first and last
 * blocks. The caret goes after the inserted runs.
 */
export function insertRuns(blocks: Block[], sel: Sel, runs: Run[]): Edit {
  const [a, b] = ordered(sel);
  const after = caret(a.block, a.offset + runLength(runs));
  if (a.block === b.block && isText(blocks[a.block])) return { ops: [{ op: 'text', at: a.block, from: a.offset, to: b.offset, runs }], sel: after };
  const first = baseOf(blocks, a, b);
  const last = blocks[b.block];
  const left = sliceRuns(first.runs, 0, a.offset);
  const right = isText(last) ? sliceRuns(last.runs, b.offset, runLength(last.runs)) : [];
  return { ops: [{ op: 'splice', at: a.block, n: b.block - a.block + 1, blocks: [{ ...first, runs: normalRuns([...left, ...runs, ...right]) }] }], sel: after };
}

export const deleteSel = (blocks: Block[], sel: Sel): Edit => insertRuns(blocks, sel, []);

/**
 * The whole document as a selection. Its ends may be on a card, which clampSel would move. insertRuns, insertBlocks
 * and splitAt then remove those cards too and leave one text block.
 */
export const wholeSel = (blocks: Block[]): Sel => ({ anchor: { block: 0, offset: 0 }, focus: { block: Math.max(0, blocks.length - 1), offset: blockLength(blocks[blocks.length - 1]) } });
/** The block that an edit from `a` to `b` leaves: the first block's text, or an empty paragraph when that is a card or the edit takes the whole document. */
function baseOf(blocks: Block[], a: Pos, b: Pos): TextBlock {
  const first = blocks[a.block];
  const all = a.block === 0 && a.offset === 0 && b.block === blocks.length - 1 && b.offset >= blockLength(blocks[b.block]) && blocks.length > 1;
  return first && isText(first) && !all ? first : { k: 'p', runs: [] };
}

/** Pastes blocks at the selection. The first joins the block at the caret and the last joins the text after it. A single text block is inserted as text. */
export function insertBlocks(blocks: Block[], sel: Sel, put: Block[]): Edit {
  if (!put.length) return { ops: [], sel };
  const [a, b] = ordered(sel);
  const first = put[0];
  const last = put[put.length - 1];
  // A paragraph that is only a web address is a card, so it is not joined.
  if (put.length === 1 && isWords(first)) return insertRuns(blocks, sel, first.runs);
  const cur = baseOf(blocks, a, b);
  const end = blocks[b.block];
  const left = sliceRuns(cur.runs, 0, a.offset);
  const right = isText(end) ? sliceRuns(end.runs, b.offset, runLength(end.runs)) : [];
  const out: Block[] = [];
  let from = 0;
  let to = put.length;
  if (isWords(first)) {
    // In an empty block the pasted block keeps its kind.
    out.push(cur.runs.length ? { ...cur, runs: normalRuns([...left, ...first.runs]) } : first);
    from = 1;
  } else if (left.length) out.push({ ...cur, runs: left });
  let tail: TextBlock;
  if (isWords(last) && put.length > 1) {
    to = put.length - 1;
    tail = { ...last, runs: normalRuns([...last.runs, ...right]) };
  } else tail = { k: 'p', runs: right };
  out.push(...put.slice(from, to));
  const at = a.block + out.length;
  out.push(tail);
  return { ops: [{ op: 'splice', at: a.block, n: b.block - a.block + 1, blocks: out }], sel: caret(at, runLength(tail.runs) - runLength(right)) };
}

/** What an empty item or quote becomes on Enter: an item one level out, or a paragraph. */
const unlist = (b: Extract<Block, { k: 'li' | 'quote' }>): Block => (b.k === 'li' && b.depth > 0 ? { ...b, depth: b.depth - 1 } : { k: 'p', runs: b.runs, ...(b.a ? { a: b.a } : {}) });

/** Enter: splits the block at the caret. An empty item moves out of its list, and an empty quote becomes a paragraph. */
export function splitAt(blocks: Block[], sel: Sel): Edit {
  const [a, b] = ordered(sel);
  const cur = collapsed(sel) ? text(blocks[a.block]) : baseOf(blocks, a, b);
  if (collapsed(sel) && (cur.k === 'li' || cur.k === 'quote') && !cur.runs.length) return { ops: [{ op: 'splice', at: a.block, n: 1, blocks: [unlist(cur)] }], sel };
  // At the start of a block that is not an item, insert an empty paragraph above, so a heading stays a heading.
  if (collapsed(sel) && a.offset === 0 && cur.k !== 'li' && cur.runs.length) return { ops: [{ op: 'splice', at: a.block, n: 0, blocks: [{ k: 'p', runs: [] }] }], sel: caret(a.block + 1, 0) };
  const end = blocks[b.block];
  const joined: TextBlock = { ...cur, runs: normalRuns([...sliceRuns(cur.runs, 0, a.offset), ...(isText(end) ? sliceRuns(end.runs, b.offset, runLength(end.runs)) : [])]) };
  const halves = splitBlock({ head: {}, blocks: [joined] }, 0, a.offset);
  let two = halves[0]?.op === 'splice' ? halves[0].blocks : [joined];
  // At the end of an item with children, the new item is the first child.
  const next = blocks[b.block + 1];
  if (collapsed(sel) && cur.k === 'li' && a.offset === runLength(cur.runs) && next?.k === 'li' && next.depth === cur.depth + 1 && two.length === 2)
    two = [two[0], { k: 'li', depth: next.depth, ...(next.ord ? { ord: true } : {}), ...(next.done !== undefined ? { done: false } : {}), runs: [] }];
  return { ops: [{ op: 'splice', at: a.block, n: b.block - a.block + 1, blocks: two }], sel: caret(a.block + 1, 0) };
}

/** Text with "�" in place of half a surrogate pair, which a link cannot encode. */
export const wellFormed = (s: string): string => s.replace(/\p{Cs}/gu, '�');

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** A block's characters, with an atomic run as one. */
const charsIn = (runs: Run[]) => runs.map((r) => (isAtomic(r) ? '\ufffc' : r.t)).join('');

/** Where the character before an offset starts. An emoji is deleted whole. An accent is deleted before its letter, as in browsers. */
function charStart(runs: Run[], offset: number): number {
  const chars = charsIn(runs).slice(0, offset);
  const word = chars.slice(Math.max(chars.lastIndexOf(' '), chars.lastIndexOf('\n')) + 1);
  const last = [...GRAPHEMES.segment(word)].at(-1)?.segment ?? '';
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(last)) return offset - last.length;
  return offset - ([...chars.slice(-2)].at(-1)?.length ?? 0);
}
/** Where the character after an offset ends, including its accents. */
function charEnd(runs: Run[], offset: number): number {
  const [next] = GRAPHEMES.segment(charsIn(runs).slice(offset, offset + 64));
  return offset + (next?.segment.length ?? 0);
}

/**
 * Backspace at a caret: deletes a character or an atomic run. At the start of a block it moves an item out of its
 * list, removes a card before it, or joins the previous block. 'exit' at the very start of an editor that is not a
 * `doc`. Null when there is nothing to do.
 */
export function backspace(blocks: Block[], sel: Sel, shape: Shape): Edit | 'exit' | null {
  if (!collapsed(sel)) return deleteSel(blocks, sel);
  const { block, offset } = sel.anchor;
  const cur = text(blocks[block]);
  if (offset > 0) {
    const from = charStart(cur.runs, offset);
    return { ops: [{ op: 'text', at: block, from, to: offset, runs: [] }], sel: caret(block, from) };
  }
  // In a `line`, the host decides what Backspace at the start does.
  if (shape === 'line') return 'exit';
  // An empty item with children is removed, and its children move out one level.
  const under = blocks[block + 1];
  if (cur.k === 'li' && !cur.runs.length && under?.k === 'li' && under.depth > cur.depth) {
    let end = block + 1;
    while (blocks[end]?.k === 'li' && (blocks[end] as Extract<Block, { k: 'li' }>).depth > cur.depth) end++;
    const out = blocks.slice(block + 1, end).map((x) => (x.k === 'li' ? { ...x, depth: Math.max(0, x.depth - 1) } : x));
    const prev = textBlock(blocks, block - 1, -1);
    return { ops: [{ op: 'splice', at: block, n: end - block, blocks: out }], sel: prev >= 0 ? caret(prev, blockLength(blocks[prev])) : caret(block, 0) };
  }
  if (cur.k === 'li') return { ops: [{ op: 'splice', at: block, n: 1, blocks: [unlist(cur)] }], sel };
  if (block === 0) return shape === 'doc' ? null : 'exit';
  const prev = blocks[block - 1];
  if (!isText(prev)) return { ops: [{ op: 'splice', at: block - 1, n: 1, blocks: [] }], sel: caret(block - 1, 0) };
  return join(block - 1, prev, cur, caret(block - 1, runLength(prev.runs)));
}

/** Delete at a caret: deletes a character or an atomic run. At the end of a block it joins the next block or removes a card. */
export function forwardDelete(blocks: Block[], sel: Sel): Edit | null {
  if (!collapsed(sel)) return deleteSel(blocks, sel);
  const { block, offset } = sel.anchor;
  const cur = text(blocks[block]);
  if (offset < runLength(cur.runs)) return { ops: [{ op: 'text', at: block, from: offset, to: charEnd(cur.runs, offset), runs: [] }], sel };
  const next = blocks[block + 1];
  if (!next) return null;
  if (!isText(next)) return { ops: [{ op: 'splice', at: block + 1, n: 1, blocks: [] }], sel };
  return join(block, cur, next, sel);
}

/**
 * Joins two text blocks. If one is empty it is removed, so the other keeps its kind and its element. Otherwise the
 * first keeps its kind. A heading takes only the second's first line, because it can hold only one (the kernel's
 * `joined`). The caret goes where they met.
 */
function join(at: number, first: TextBlock, second: TextBlock, sel: Sel): Edit {
  if (!first.runs.length) return { ops: [{ op: 'splice', at, n: 1, blocks: [] }], sel: caret(at, 0) };
  if (!second.runs.length) return { ops: [{ op: 'splice', at: at + 1, n: 1, blocks: [] }], sel };
  return { ops: [{ op: 'splice', at, n: 2, blocks: joined(first, second) }], sel };
}

/** The runs that decide the marks of a selection. */
function selectedRuns(blocks: Block[], sel: Sel): Run[] {
  return judged(
    sliceBlocks(blocks, sel)
      .flatMap((b) => (isText(b) ? b.runs : []))
      .filter((r) => !isAtomic(r) && r.t),
  );
}

/** Puts a mark on the selection, or removes it if all the text has it. One `text` op per block. */
export function toggleMark(blocks: Block[], sel: Sel, m: Mark): Edit {
  const picked = selectedRuns(blocks, sel);
  const on = !!picked.length && picked.every((r) => r[m]);
  return setMark(blocks, sel, m, !on);
}

/** Sets or removes a mark on the selection. */
export function setMark(blocks: Block[], sel: Sel, m: Mark | 'href', value: boolean | string): Edit {
  const [a, b] = ordered(sel);
  const ops: Op[] = [];
  for (let i = a.block; i <= b.block; i++) {
    const blk = blocks[i];
    if (!blk || !isText(blk)) continue;
    const from = i === a.block ? a.offset : 0;
    const to = i === b.block ? b.offset : runLength(blk.runs);
    if (from >= to) continue;
    const runs = sliceRuns(blk.runs, from, to).map((r) => {
      if (isAtomic(r)) return r;
      const out: Run = { ...r };
      if (m === 'href') typeof value === 'string' && value ? (out.href = value) : delete out.href;
      else value ? (out[m] = true) : delete out[m];
      return out;
    });
    ops.push({ op: 'text', at: i, from, to, runs });
  }
  return { ops, sel };
}

/** The first and last block of the selection. */
const spanOf = (sel: Sel): [number, number] => {
  const [a, b] = ordered(sel);
  return [a.block, b.block + 1];
};

/** A block with these attributes, leaving out empty ones, as TLO reads them back. */
const withAttrs = (b: Block, a: Attrs | undefined): Block => {
  const out = { ...b } as Block & { a?: Attrs };
  const kept: Attrs = { ...(a?.id ? { id: a.id } : {}), ...(a?.cls?.length ? { cls: a.cls } : {}), ...(a?.kv && Object.keys(a.kv).length ? { kv: a.kv } : {}) };
  if (Object.keys(kept).length) out.a = kept;
  else delete out.a;
  return out;
};

/** Changes the kind of the selected blocks. Asking for a list where there already is one makes paragraphs. */
export function setKind(blocks: Block[], sel: Sel, kind: 'p' | 'h1' | 'h2' | 'title' | 'quote' | 'ul' | 'ol'): Edit {
  const [from, to] = spanOf(sel);
  const span = blocks.slice(from, to);
  const items = span.filter(isText);
  const already =
    kind === 'ul' ? items.every((b) => b.k === 'li' && !b.ord) : kind === 'ol' ? items.every((b) => b.k === 'li' && !!b.ord) : kind === 'quote' ? items.every((b) => b.k === 'quote') : false;
  const want = already ? 'p' : kind;
  // A heading is one line in TLO. A block with several lines becomes a heading of its first line, and a paragraph of
  // the rest. The selection moves accordingly.
  const heading = want === 'h1' || want === 'h2' || want === 'title';
  const out: Block[] = [];
  const splits: number[] = [];
  span.forEach((b, i) => {
    if (!isText(b)) return void out.push(b);
    const a = notTitle(b.a);
    const nl = heading ? lineEnd(b.runs) : -1;
    const runs = nl < 0 ? b.runs : sliceRuns(b.runs, 0, nl);
    switch (want) {
      case 'p':
        return void out.push(withAttrs({ k: 'p', runs: b.runs }, a));
      case 'quote':
        return void out.push(withAttrs({ k: 'quote', runs: b.runs }, a));
      case 'h1':
        out.push(withAttrs({ k: 'h', level: 1, runs }, a));
        break;
      case 'h2':
        out.push(withAttrs({ k: 'h', level: 2, runs }, a));
        break;
      case 'title':
        out.push(withAttrs({ k: 'h', level: 1, runs }, { ...a, cls: [...(a.cls ?? []), 'title'] }));
        break;
      case 'ul':
      case 'ol':
        return void out.push(withAttrs({ k: 'li', depth: b.k === 'li' ? b.depth : 0, ...(want === 'ol' ? { ord: true } : {}), runs: b.runs }, a));
    }
    if (nl >= 0) {
      out.push(linesAfter(b, nl));
      splits.push(from + i);
    }
  });
  const moved = (p: Pos): Pos => {
    const before = splits.filter((at) => at < p.block).length;
    const here = splits.includes(p.block) ? lineEnd((blocks[p.block] as TextBlock).runs) : -1;
    if (here >= 0 && p.offset > here) return { block: p.block + before + 1, offset: p.offset - here - 1 };
    return { block: p.block + before, offset: here >= 0 ? Math.min(p.offset, here) : p.offset };
  };
  return { ops: [{ op: 'splice', at: from, n: to - from, blocks: out }], sel: splits.length ? { anchor: moved(sel.anchor), focus: moved(sel.focus) } : sel };
}

/** A block's attributes without the title's class. */
const notTitle = (a: Attrs | undefined): Attrs => ({ ...a, cls: (a?.cls ?? []).filter((c) => c !== 'title') });

/** The lines of a block after the first line break (`nl`), as a paragraph. It keeps the alignment and classes, but not the title's class or the id. */
const linesAfter = (b: TextBlock, nl: number): Block => withAttrs({ k: 'p', runs: sliceRuns(b.runs, nl + 1, runLength(b.runs)) }, { ...notTitle(b.a), id: undefined });

/** The kind of the first selected block, for a bar's pressed states. */
export function kindAt(blocks: Block[], sel: Sel): 'p' | 'h1' | 'h2' | 'title' | 'ul' | 'ol' | 'quote' | null {
  const b = blocks[ordered(sel)[0].block];
  if (!b || !isText(b)) return null;
  if (b.k === 'h') return hasClass(b, 'title') ? 'title' : b.level === 1 ? 'h1' : 'h2';
  if (b.k === 'li') return b.ord ? 'ol' : 'ul';
  return b.k;
}

/** Aligns the selected blocks. Left is written as no class. */
export function align(blocks: Block[], sel: Sel, how: 'left' | 'center' | 'right' | 'justify'): Edit {
  const [from, to] = spanOf(sel);
  const out = blocks.slice(from, to).map((b): Block => {
    if (!isText(b)) return b;
    const cls = (b.a?.cls ?? []).filter((c) => !ALIGNS.includes(c));
    if (how !== 'left') cls.push(how);
    return withAttrs(b, { ...b.a, cls });
  });
  return { ops: [{ op: 'splice', at: from, n: to - from, blocks: out }], sel };
}

/** The alignment of the first selected block. */
export function alignAt(blocks: Block[], sel: Sel): 'left' | 'center' | 'right' | 'justify' {
  const b = blocks[ordered(sel)[0].block];
  return ((b && ALIGNS.find((c) => hasClass(b, c))) as 'center' | 'right' | 'justify' | undefined) ?? 'left';
}

/** Moves the selected items a level deeper (1) or shallower (-1), at most one deeper than the item above and to MAX_DEPTH. Null when nothing moves. */
export function shiftItems(blocks: Block[], sel: Sel, by: 1 | -1): Edit | null {
  const [from, to] = spanOf(sel);
  let moved = false;
  const out = blocks.slice(from, to).map((b, j): Block => {
    if (b.k !== 'li') return b;
    const above = blocks[from + j - 1];
    const limit = above?.k === 'li' ? above.depth + 1 : 0;
    const depth = Math.max(0, Math.min(MAX_DEPTH, limit, b.depth + by));
    if (depth === b.depth) return b;
    moved = true;
    return { ...b, depth };
  });
  return moved ? { ops: [{ op: 'splice', at: from, n: to - from, blocks: out }], sel } : null;
}

/** Where an item's children end: the first block after `i` that is not a deeper item. */
function familyEnd(blocks: Block[], i: number): number {
  const b = blocks[i];
  let j = i + 1;
  if (b?.k !== 'li') return j;
  while (blocks[j]?.k === 'li' && (blocks[j] as Extract<Block, { k: 'li' }>).depth > b.depth) j++;
  return j;
}

/**
 * Moves the selected items with their children past the previous (-1) or next (1) item at their level, within the
 * same parent. One splice. Null when there is nowhere to go.
 */
export function moveItems(blocks: Block[], sel: Sel, by: 1 | -1): Edit | null {
  const [a, z] = ordered(sel);
  const first = blocks[a.block];
  if (first?.k !== 'li') return null;
  const d = first.depth;
  let end = a.block;
  while (end <= z.block) end = familyEnd(blocks, end);
  for (let i = a.block; i < end; i++) {
    const x = blocks[i];
    if (x.k !== 'li' || x.depth < d) return null;
  }
  const level = (i: number) => blocks[i]?.k === 'li' && (blocks[i] as Extract<Block, { k: 'li' }>).depth === d;
  const move = (from: number, mid: number, to: number, shift: number): Edit => ({
    ops: [{ op: 'splice', at: from, n: to - from, blocks: [...blocks.slice(mid, to), ...blocks.slice(from, mid)] }],
    sel: { anchor: { ...sel.anchor, block: sel.anchor.block + shift }, focus: { ...sel.focus, block: sel.focus.block + shift } },
  });
  if (by > 0) {
    if (!level(end)) return null;
    const after = familyEnd(blocks, end);
    return move(a.block, end, after, after - end);
  }
  let p = a.block - 1;
  while (p >= 0 && blocks[p].k === 'li' && (blocks[p] as Extract<Block, { k: 'li' }>).depth > d) p--;
  if (p < 0 || !level(p)) return null;
  return move(p, a.block, end, p - a.block);
}

/* ---------- typing ---------- */

const OPENERS = /[\s(\[{‘“« ]|^$/;
/** The curly quote for a straight one: opening after a space or an opening bracket, closing or an apostrophe otherwise. */
export function smartQuote(q: '"' | "'", before: string): string {
  const open = OPENERS.test(before.slice(-1));
  return q === '"' ? (open ? '“' : '”') : open ? '‘' : '’';
}

/**
 * The op for a Markdown shortcut at the start of a paragraph, as its space is typed: "- ", "1. ", "# ", "> ", and "[
 * ] " or "[x] " for a task. Null if there is none.
 */
export function shortcut(blocks: Block[], sel: Sel, shape: Shape): Edit | null {
  if (!collapsed(sel)) return null;
  const { block, offset } = sel.anchor;
  const b = blocks[block];
  if (b?.k !== 'li' && (b?.k !== 'p' || shape === 'line')) return null;
  const head = sliceRuns(b.runs, 0, offset);
  if (head.length !== 1 || isAtomic(head[0]) || head[0].href) return null;
  const words = head[0].t;
  const rest = sliceRuns(b.runs, offset, runLength(b.runs));
  const a = b.a;
  // A slide's text (`lines`) has no checkboxes.
  const box = shape === 'lines' ? null : /^\[([ xX]?)\]$/.exec(words);
  if (box) return { ops: [{ op: 'splice', at: block, n: 1, blocks: [{ depth: 0, ...b, k: 'li', done: /x/i.test(box[1]), runs: rest }] }], sel: caret(block, 0) };
  if (b.k === 'li') return null;
  // "---" alone on a line becomes a rule, with an empty paragraph after it for the caret.
  if (shape === 'doc' && words === '---' && !rest.length) return { ops: [{ op: 'splice', at: block, n: 1, blocks: [rule(), { k: 'p', runs: [], ...(a ? { a } : {}) }] }], sel: caret(block + 1, 0) };
  let made: Block | null = null;
  if (/^[-*+]$/.test(words)) made = { k: 'li', depth: 0, runs: rest, ...(a ? { a } : {}) };
  else if (/^1[.)]$/.test(words)) made = { k: 'li', depth: 0, ord: true, runs: rest, ...(a ? { a } : {}) };
  else if (shape === 'doc' && words === '>') made = { k: 'quote', runs: rest, ...(a ? { a } : {}) };
  else if (shape === 'doc' && /^#{1,6}$/.test(words)) made = { k: 'h', level: words.length as 1 | 2 | 3 | 4 | 5 | 6, runs: rest, ...(a ? { a } : {}) };
  return made ? { ops: [{ op: 'splice', at: block, n: 1, blocks: [made] }], sel: caret(block, 0) } : null;
}

/** One `text` op that turns a block's runs into others, as after a composition. The common start and end are left alone. Null when they are the same. */
export function runsDiff(at: number, from: Run[], to: Run[]): Op | null {
  const a = normalRuns(from);
  const b = normalRuns(to);
  const la = runLength(a);
  const lb = runLength(b);
  const same = (i: number, j: number) => {
    const x = runAt(a, i);
    const y = runAt(b, j);
    if (!x || !y) return false;
    if (isAtomic(x.run) || isAtomic(y.run)) return x.run === y.run || (x.run.ic === y.run.ic && x.run.fn === y.run.fn && (!!x.run.ic || x.run.fn !== undefined));
    return x.run.t[i - x.start] === y.run.t[j - y.start] && MARKS.every((m) => x.run[m] === y.run[m]) && x.run.href === y.run.href;
  };
  let head = 0;
  while (head < la && head < lb && same(head, head)) head++;
  // Two emoji may share half a surrogate pair, so move the boundary to a whole character.
  if (cutsPair(a, head) || cutsPair(b, head)) head--;
  let tail = 0;
  while (tail < la - head && tail < lb - head && same(la - 1 - tail, lb - 1 - tail)) tail++;
  if (cutsPair(a, la - tail) || cutsPair(b, lb - tail)) tail--;
  if (head === la && la === lb) return null;
  return { op: 'text', at, from: head, to: la - tail, runs: sliceRuns(b, head, lb - tail) };
}

/* ---------- what the format keeps ---------- */

/** A text block as TLO holds it (sayableRuns). Any other block is returned as it is. */
export function sayableBlock<B extends Block>(b: B): B {
  if (!isText(b)) return b;
  const runs = sayableRuns(b.runs, b.k === 'quote');
  return runs === b.runs ? b : { ...b, runs };
}

/**
 * Marks removed from the spaces just before the caret, because a mark in TLO cannot end on a space (sayableRuns).
 * `from` and `to` are the spaces, and `fmt` the marks. The next letter typed gets `fmt`, and the spaces get back the
 * marks they share with it (`typeRuns`), so a bold word, a space and a bold word are one bold "a b".
 */
export interface Held {
  block: number;
  from: number;
  to: number;
  fmt: Fmt;
}

/** What a character has besides its letter: marks, link, icon or note. */
const marksKey = (r: Run): string => [...MARKS.map((m) => (r[m] ? m : '')), r.href ?? '', r.ic ?? '', r.fn ?? ''].join('\u0000');

/** The range where two runs of the same text have different marks. Null when there is none. */
function marksDiffer(a: Run[], b: Run[]): [number, number] | null {
  const keys = (runs: Run[]) => runs.flatMap((r) => Array<string>(isAtomic(r) ? 1 : r.t.length).fill(marksKey(r)));
  const x = keys(a);
  const y = keys(b);
  if (x.length !== y.length) return [0, Math.max(x.length, y.length)];
  let lo = 0;
  while (lo < x.length && x[lo] === y[lo]) lo++;
  if (lo === x.length) return null;
  let hi = x.length;
  while (hi > lo && x[hi - 1] === y[hi - 1]) hi--;
  return [lo, hi];
}

/** One op, adjusted so that its result is what TLO holds. `made` is the document after the op. Null when it then changes nothing. */
function settleOp(doc: Doc, made: Doc, op: Op): Op | null {
  if (op.op === 'splice') {
    const put = op.blocks.map(sayableBlock);
    return put.every((b, i) => b === op.blocks[i]) ? op : { ...op, blocks: put };
  }
  if (op.op !== 'text') return op;
  const block = made.blocks[op.at] as TextBlock;
  const said = sayableBlock(block);
  if (said === block) return op;
  const span = marksDiffer(block.runs, said.runs);
  if (!span) return op;
  // The text is the same, so the op is widened to cover the marks that were removed.
  const put = runLength(op.runs);
  const from = Math.min(op.from, span[0]);
  const end = Math.max(op.from + put, span[1]);
  const before = (doc.blocks[op.at] as TextBlock).runs;
  if (runLength(before) === runLength(said.runs) && plainText(before) === plainText(said.runs) && !marksDiffer(before, said.runs)) return null;
  return { op: 'text', at: op.at, from, to: op.to + end - op.from - put, runs: normalRuns(sliceRuns(said.runs, from, end)) };
}

/** The spaces before a caret that lost their marks between `made` and `kept`. */
function heldAt(made: Block[], kept: Block[], sel: Sel): Held | null {
  if (!collapsed(sel)) return null;
  const { block, offset } = sel.anchor;
  const u = made[block];
  const s = kept[block];
  if (!u || !s || !isText(u) || !isText(s)) return null;
  let from = offset;
  while (from > 0 && /^[^\S\n]$/.test(charAt(u.runs, from - 1))) from--;
  if (from === offset) return null;
  const typed = marksAt(u.runs, offset);
  const fmt = marksAt(s.runs, offset);
  const lost = MARKS.filter((m) => typed[m] && !fmt[m]);
  if (!lost.length) return null;
  for (const m of lost) fmt[m] = true;
  return { block, from, to: offset, fmt };
}

/**
 * Splits a heading that an op would leave with a line break, because a heading is one line. The heading keeps its
 * first line, and the rest becomes a paragraph after it. This is part of the ops, so a server that applies them has
 * the same document as the editor. `after` is `before` with `op` applied. `splits` collects each heading split: its
 * block, and the end of its first line.
 */
function oneLine(before: Doc, after: Doc, op: Op, splits: [number, number][]): Op[] {
  if (op.op === 'text') {
    const b = after.blocks[op.at] as TextBlock;
    const nl = b.k === 'h' ? lineEnd(b.runs) : -1;
    if (nl < 0) return [op];
    splits.push([op.at, nl]);
    const from = Math.min(op.from, nl);
    return [
      { op: 'text', at: op.at, from, to: blockLength(before.blocks[op.at]), runs: sliceRuns(b.runs, from, nl) },
      { op: 'splice', at: op.at + 1, n: 0, blocks: [linesAfter(b, nl)] },
    ];
  }
  if (op.op !== 'splice') return [op];
  const blocks = op.blocks.flatMap((b, j): Block[] => {
    const nl = b.k === 'h' ? lineEnd(b.runs) : -1;
    if (b.k !== 'h' || nl < 0) return [b];
    splits.push([op.at + j, nl]);
    return [{ ...b, runs: sliceRuns(b.runs, 0, nl) }, linesAfter(b, nl)];
  });
  return blocks.length === op.blocks.length ? [op] : [{ ...op, blocks }];
}

/**
 * Adjusts an edit's ops so that the result is what TLO can hold (docs/kernel.md §2): the editor's blocks equal
 * `parse(write(blocks))`, and a server that stores the text and applies the ops has the same document. Marks are
 * removed from spaces at their edges, and a heading with a line break is split (`oneLine`). `sel` is moved to match.
 * `held` is the marks removed just before the caret.
 */
export function settle<S extends Sel | undefined>(blocks: Block[], ops: Op[], sel?: S): { ops: Op[]; held: Held | null; sel: S } {
  let kept: Doc = { head: {}, blocks };
  let made = kept;
  const out: Op[] = [];
  const splits: [number, number][] = [];
  for (const op of ops) {
    made = apply(kept, op);
    const said = settleOp(kept, made, op);
    if (!said) continue;
    const after = said === op ? made : apply(kept, said);
    const one = oneLine(kept, after, said, splits);
    out.push(...one);
    kept = one[0] === said ? after : applyAll(kept, one);
  }
  let held = sel ? heldAt(made.blocks, kept.blocks, sel) : null;
  // Moves the selection for the split headings, from the last to the first, so the earlier positions stay valid.
  let at: Sel | undefined = sel;
  for (const [i, nl] of splits.sort((x, y) => y[0] - x[0])) {
    const moved = (p: Pos): Pos => (p.block > i ? { ...p, block: p.block + 1 } : p.block === i && p.offset > nl ? { block: i + 1, offset: p.offset - nl - 1 } : p);
    if (at) at = { anchor: moved(at.anchor), focus: moved(at.focus) };
    if (held && held.block >= i) held = null;
  }
  return { ops: out, held, sel: at as S };
}

/**
 * Inserts typed text with its marks. If marks were removed just before the caret (`held`), the spaces there get back
 * those they share with the text, so a bold word, a space and a bold word are written "**a b**". If only spaces are
 * typed, settle removes the marks again.
 */
export function typeRuns(blocks: Block[], sel: Sel, runs: Run[], held: Held | null): Edit {
  const at = held && collapsed(sel) && held.block === sel.anchor.block && held.to === sel.anchor.offset ? held : null;
  const b = at ? blocks[at.block] : null;
  const first = runs.find((r) => isAtomic(r) || r.t.trim());
  if (!at || !b || !isText(b) || !first || isAtomic(first)) return insertRuns(blocks, sel, runs);
  const keep = MARKS.filter((m) => at.fmt[m] && first[m]);
  const between = sliceRuns(b.runs, at.from, at.to);
  if (!keep.length || between.some((r) => isAtomic(r) || r.t.trim() || r.t.includes('\n'))) return insertRuns(blocks, sel, runs);
  const spaces = between.map((r): Run => Object.assign({ ...r }, ...keep.map((m) => ({ [m]: true }))));
  return insertRuns(blocks, { anchor: { block: at.block, offset: at.from }, focus: sel.anchor }, [...spaces, ...runs]);
}
