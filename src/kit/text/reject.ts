/**
 * Makes the operations that reject tracked changes (docs/library.md, Tracked changes and comments for a host). Its
 * input is what kit/text/changes.ts tracked, the editor's blocks now, and the ids of the changes. The host applies
 * the result as an ordinary edit, and the tracking then shows a rejection. No DOM and no state.
 *
 * - Added words and blocks are removed. Deleted ones return to their place with their marks. Restyled words and
 *   blocks get their old marks, kind and look. A card (a table, a rule, an embedded document) returns whole to what
 *   it was before its open changes.
 * - Rejecting a restoration deletes the words again, unless the deletion it undid is also rejected.
 * - A restyling with a later one over it can be rejected only together with that one.
 * - The operations run from the end of the document to the start, so earlier positions stay valid.
 *
 * The result is null when the tracked words are no longer in the editor, when a later restyling is still there, or
 * for a change that the tracking could not place (OTHER).
 */
import type { Block, Op, Run } from '../../doc/index.ts';
import { blockFrom, isHead, kindTo, lookTo, OTHER, restylings, runOf, textOf, type Tok, type Tracked, type Under } from './changes.ts';
import { diffLines } from './diff.ts';

/** The kinds of block whose tokens are text in the editor. */
const TEXT = /^(p|h[1-6]|li\d+o?|quote)$/;

/** The text of a tracked block without its deleted words. */
const standing = (b: Tracked) =>
  b.toks
    .filter((x) => !x.del)
    .map((x) => x.t)
    .join('');

/** Pairs the tracked blocks that still stand, by index, with the editor's blocks that have the same text. */
function align(tracked: readonly Tracked[], blocks: readonly Block[]): Map<number, number> {
  const up = tracked.flatMap((b, i) => (!b.del && !isHead(b) ? [i] : []));
  const out = new Map<number, number>();
  let i = 0;
  let j = 0;
  for (const c of diffLines(
    up.map((k) => standing(tracked[k])),
    blocks.map((b) => textOf(b)),
  )) {
    if (c.kind === ' ') out.set(up[i++], j++);
    else if (c.kind === '-') i++;
    else j++;
  }
  return out;
}

/**
 * What a stack of restylings (latest first) returns to when the changes in `of` are rejected. Null when the top one
 * is not rejected. False when one below it is, because it cannot be rejected alone.
 */
function restyledBack(levels: readonly Under[], of: (id?: string) => boolean): Under | null | false {
  let back: Under | null = null;
  for (let i = 0; i < levels.length && of(levels[i].fmtId); i++) back = levels[i];
  if (!back && levels.some((u) => of(u.fmtId))) return false;
  return back;
}

/** Words with the marks they had before the rejected restylings. Null when one cannot be rejected. */
function asWas(toks: readonly Tok[], of: (id?: string) => boolean): Tok[] | null {
  const out: Tok[] = [];
  for (const x of toks) {
    const back = restyledBack(restylings(x), of);
    if (back === false) return null;
    out.push(back ? { ...x, m: back.was ?? '' } : x);
  }
  return out;
}

/** Words as runs, joining neighbors with the same marks. */
function runsOf(toks: readonly Tok[]): Run[] {
  const out: Run[] = [];
  const plain = (x: Run) => !x.ic && x.fn === undefined;
  for (const tok of toks) {
    const r = runOf(tok.t, tok.m ?? '');
    const last = out.at(-1);
    if (last && plain(r) && plain(last) && JSON.stringify({ ...last, t: '' }) === JSON.stringify({ ...r, t: '' })) last.t += r.t;
    else out.push(r);
  }
  return out;
}

/** A deleted block as it was: its kind, look and words, without the rejected changes inside it. */
function blockBack(b: Tracked, of: (id?: string) => boolean): Block | null {
  // A card returns as written, or as it was before its own changes if those are rejected too.
  if (b.src !== undefined) {
    const own = restylings(b).some((u) => of(u.fmtId)) || b.toks.some((x) => of(x.insId) || of(x.delId) || restylings(x).some((u) => of(u.fmtId)));
    return blockFrom(own && b.wasSrc !== undefined ? b.wasSrc : b.src) ?? null;
  }
  const restyled = restyledBack(restylings(b), of);
  if (restyled === false) return null;
  const kind = restyled ? (restyled.wasKind ?? b.kind) : b.kind;
  const look = restyled ? (restyled.wasLook ?? '') : (b.look ?? '');
  const words = asWas(
    b.toks.filter((x) => !of(x.insId) && (!x.del || x.delId === b.delId || of(x.delId))),
    of,
  );
  if (!words) return null;
  const text = words.map((x) => x.t).join('');
  let block: Block;
  if (kind.startsWith('fence:')) block = { k: 'fence', lang: kind.slice(6), body: text };
  else if (kind === 'hr') block = { k: 'hr' };
  else block = kindTo({ k: 'p', runs: runsOf(words) }, kind);
  return lookTo(block, look);
}

/** One operation and where it acts, for sorting. */
type Placed = { block: number; from: number; ti: number; op: Op };

/**
 * The operations on `blocks` (the editor's blocks now) that reject the changes `ids` of `tracked`. Null when they
 * cannot be made (see the header). Rejecting every change of a version gives the version before it. Rejecting some
 * leaves the other changes, except in a card, which returns whole.
 */
export function rejectOps(tracked: readonly Tracked[], blocks: readonly Block[], ids: readonly string[]): Op[] | null {
  const of = (x?: string) => !!x && ids.includes(x);
  const at = align(tracked, blocks);
  const ops: Placed[] = [];
  for (const [ti, b] of tracked.entries()) {
    if (isHead(b)) {
      if (!restylings(b).some((u) => of(u.fmtId))) continue;
      if (b.kind === OTHER) return null;
      const back = restyledBack(restylings(b), of);
      if (back === false) return null;
      if (back) ops.push({ ti, block: Infinity, from: 0, op: { op: 'head', key: b.kind.slice(5), value: back.wasLook || undefined } });
      continue;
    }
    // A deleted block: insert it before the next standing block, unless its addition is rejected too.
    if (b.del && of(b.delId)) {
      if (of(b.insId)) continue;
      const back = blockBack(b, of);
      if (!back) return null;
      const next = [...at.entries()].find(([t]) => t > ti);
      const where = next ? next[1] : blocks.length;
      ops.push({ ti, block: where, from: -1, op: { op: 'splice', at: where, n: 0, blocks: [back] } });
      continue;
    }
    if (b.del) continue;
    const ei = at.get(ti);
    if (ei === undefined) {
      if (of(b.insId) || of(b.fmtId) || b.toks.some((x) => of(x.insId) || of(x.delId) || of(x.fmtId))) return null;
      continue;
    }
    // A restored block: delete it again, unless the deletion it undid is rejected too.
    if (b.restored && of(b.insId) && !of(b.from?.delId)) {
      ops.push({ ti, block: ei, from: Infinity, op: { op: 'splice', at: ei, n: 1, blocks: [] } });
      continue;
    }
    // An added block: delete it. For a restored one, not if the deletion it undid is rejected too.
    if (of(b.insId) && !(b.restored && of(b.from?.delId)) && b.toks.every((x) => of(x.insId) || x.del)) {
      ops.push({ ti, block: ei, from: Infinity, op: { op: 'splice', at: ei, n: 1, blocks: [] } });
      continue;
    }
    // A changed card: put it back as it was before its open changes.
    if (!TEXT.test(b.kind) && (restylings(b).some((u) => of(u.fmtId)) || b.toks.some((x) => of(x.insId) || of(x.delId) || restylings(x).some((u) => of(u.fmtId))))) {
      const was = b.wasSrc !== undefined ? blockFrom(b.wasSrc) : undefined;
      if (!was) return null;
      ops.push({ ti, block: ei, from: Infinity, op: { op: 'splice', at: ei, n: 1, blocks: [was] } });
      continue;
    }
    // A restyled block: its old kind and look, with its words as they are.
    const restyled = restyledBack(restylings(b), of);
    if (restyled === false) return null;
    if (restyled) ops.push({ ti, block: ei, from: Infinity, op: { op: 'splice', at: ei, n: 1, blocks: [lookTo(kindTo(blocks[ei], restyled.wasKind ?? b.kind), restyled.wasLook ?? '')] } });
    let off = 0;
    // Words deleted together are inserted together, with their marks.
    let back: { from: number; toks: Tok[] } | null = null;
    let stuck = false;
    const putBack = () => {
      const words = back && asWas(back.toks, of);
      if (back && !words) stuck = true;
      if (back && words) ops.push({ ti, block: ei, from: back.from, op: { op: 'text', at: ei, from: back.from, to: back.from, runs: runsOf(words) } });
      back = null;
    };
    for (const tok of b.toks) {
      const n = tok.t.length;
      if (tok.del) {
        // Insert it, unless its addition is rejected too.
        if (of(tok.delId) && !of(tok.insId)) back = back ? { from: back.from, toks: [...back.toks, tok] } : { from: off, toks: [tok] };
        continue;
      }
      putBack();
      // Restored words: delete them again, unless the deletion they undid is rejected too.
      if (of(tok.insId) && !(tok.restored && tok.from && (of(tok.from.delId) || !tok.from.delId))) ops.push({ ti, block: ei, from: off, op: { op: 'text', at: ei, from: off, to: off + n, runs: [] } });
      else if (of(tok.insId)) {
        // Restored, and the deletion rejected too: the words stay, with the marks they had before it.
        if ((tok.from?.m ?? '') !== (tok.m ?? '')) ops.push({ ti, block: ei, from: off, op: { op: 'text', at: ei, from: off, to: off + n, runs: [runOf(tok.t, tok.from?.m ?? '')] } });
      } else {
        const was = restyledBack(restylings(tok), of);
        if (was === false) return null;
        if (was) ops.push({ ti, block: ei, from: off, op: { op: 'text', at: ei, from: off, to: off + n, runs: [runOf(tok.t, was.was ?? '')] } });
      }
      off += n;
    }
    putBack();
    if (stuck) return null;
  }
  // From the end to the start. At one position, deletions come before insertions. Blocks inserted at one position go
  // in last first, which keeps their order.
  const goesBack = (x: Placed) => Number(x.op.op === 'text' && x.op.from === x.op.to);
  return ops.sort((a, b) => b.block - a.block || b.from - a.from || b.ti - a.ti || goesBack(a) - goesBack(b)).map((x) => x.op);
}
