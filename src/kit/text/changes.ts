/**
 * Tracks who added, deleted and restyled each word of a document that several people write (docs/library.md, Tracked
 * changes and comments for a host). The host gives its versions in order, each with its author. Each version is
 * compared with the one before, by block and then by word. No DOM and no state.
 *
 * - A deleted word stays in the result, marked with who deleted it. A word that its own author deletes before anyone
 *   has reviewed it is dropped.
 * - A rejected change is itself a change: the added words are deleted as rejected, or the deleted words restored. The
 *   host says which changes were rejected and reviewed before each version.
 * - Formatting is tracked too: a word's marks, a block's kind and look, and the fields of the head. Each has its
 *   author and its old value.
 *
 * A block's text is counted as the editor counts it, with an icon or a footnote mark as one character (U+FFFC), so a
 * token's position is a position in the editor (kit/text/text.ts domPoint).
 */
import { parse, write, writeBlock, type Block, type Run } from '../../doc/index.ts';
import { diffLines } from './diff.ts';

export interface Tok {
  t: string;
  /** Who added it: the version's author, as the host names people (an email). */
  ins?: string;
  /** Who deleted it. */
  del?: string;
  /** The ids of the changes that added and deleted it (Change.id). */
  insId?: string;
  delId?: string;
  /** Whether the deletion rejected an addition, or the restoration rejected a deletion. */
  rejected?: true;
  restored?: true;
  /** Its marks as a string (marksOf). If they changed: who changed them, in which change, and the old marks. */
  m?: string;
  fmt?: string;
  fmtId?: string;
  was?: string;
  /** An open restyling by someone else below this one, kept so that each can be shown and rejected. */
  under?: Under;
  /** For a restored word: who deleted it, in which change, and its marks then. */
  from?: { del: string; delId?: string; m?: string };
}

/** A restyling with a later one over it: who made it, in which change, and the old value. */
export interface Under {
  fmt: string;
  fmtId: string;
  was?: string;
  wasKind?: string;
  wasLook?: string;
  rejected?: true;
  under?: Under;
}
/** The restylings of a token, a block or a field, latest first, each with its old and new value. */
export function restylings(x: { fmt?: string; fmtId?: string; was?: string; wasKind?: string; wasLook?: string; rejected?: true; under?: Under }): Under[] {
  const out: Under[] = [];
  let at: Under | undefined = x.fmtId && x.fmt ? { fmt: x.fmt, fmtId: x.fmtId, was: x.was, wasKind: x.wasKind, wasLook: x.wasLook, rejected: x.rejected, under: x.under } : undefined;
  while (at) (out.push(at), (at = at.under));
  return out;
}
/** Removes the latest restyling, so the one below it is the latest. */
function popped<T extends { fmt?: string; fmtId?: string; was?: string; wasKind?: string; wasLook?: string; rejected?: true; under?: Under }>(x: T): T {
  const { fmt: _f, fmtId: _i, was: _w, wasKind: _k, wasLook: _l, rejected: _r, under, ...rest } = x;
  return (under ? { ...rest, fmt: under.fmt, fmtId: under.fmtId, was: under.was, wasKind: under.wasKind, wasLook: under.wasLook, rejected: under.rejected, under: under.under } : rest) as T;
}
/** The current restyling, which a new one will be put over. */
const beneath = (x: { fmt?: string; fmtId?: string; was?: string; wasKind?: string; wasLook?: string; rejected?: true; under?: Under }): Under | undefined => restylings(x)[0];
export interface Tracked {
  /** The block's kind ("p", "h2", "li0", "fence:sheet"). */
  kind: string;
  toks: Tok[];
  /** Who added or deleted the whole block, and in which change. */
  ins?: string;
  del?: string;
  insId?: string;
  delId?: string;
  /** Whether the deletion rejected the block's addition. */
  rejected?: true;
  /**
   * Whether the block was deleted and restored. `ins` and `insId` are the restoration, and `from` is the deletion it
   * undid. Its words keep their own changes.
   */
  restored?: true;
  from?: { del: string; delId?: string };
  /** An open restyling of the block by someone else, below this one. */
  under?: Under;
  /** A card's source (a table, an embedded document, a rule), and its source before its open changes. */
  src?: string;
  wasSrc?: string;
  /** The block's look: everything about it except its kind and its text (lookOf). */
  look?: string;
  /** Who changed the block's kind or look, in which change, and the old values. */
  fmt?: string;
  fmtId?: string;
  wasKind?: string;
  wasLook?: string;
}

/**
 * A run's marks as a string: a letter per mark in a fixed order, then ">" and the link ("bi>https://…"). An icon or a
 * footnote is what it holds ("!ic:star", "!fn:the note"), so a rewritten footnote is a change.
 */
export function marksOf(r: Run): string {
  if (r.ic) return `!ic:${r.ic}`;
  if (r.fn !== undefined) return `!fn:${r.fn}`;
  const letters = (['b', 'i', 'u', 's', 'h', 'c'] as const).filter((k) => r[k]).join('');
  return r.href ? `${letters}>${r.href}` : letters;
}
/** A run of text with the marks in a marksOf string, or the icon or footnote it names. */
export function runOf(t: string, sig = ''): Run {
  if (sig.startsWith('!ic:')) return { t: '', ic: sig.slice(4) };
  if (sig.startsWith('!fn:')) return { t: '', fn: sig.slice(4) };
  const [letters, href] = sig.split('>');
  const r: Run = { t };
  for (const k of ['b', 'i', 'u', 's', 'h', 'c'] as const) if (letters.includes(k)) r[k] = true;
  if (href) r.href = href;
  return r;
}
/** The difference between two marksOf strings: "+b" for bold added, "-i" for italic removed, "+a" and "-a" for a link. */
function styleDiff(was = '', now = ''): string[] {
  if (was.startsWith('!fn:') || now.startsWith('!fn:')) return ['note'];
  if (was.startsWith('!ic:') || now.startsWith('!ic:')) return ['icon'];
  const [a, ha = ''] = was.split('>');
  const [b, hb = ''] = now.split('>');
  const out: string[] = [];
  for (const k of 'biushc') {
    if (b.includes(k) && !a.includes(k)) out.push(`+${k}`);
    if (a.includes(k) && !b.includes(k)) out.push(`-${k}`);
  }
  if (ha !== hb) out.push(hb ? '+a' : '-a');
  return out;
}

/** A block's id, classes, attributes, tick, table columns, and a connection's direction and label, as one string. lookTo reads it. */
export function lookOf(b: Block): string {
  const a = b.a ?? {};
  const parts: string[] = [];
  if (a.id) parts.push(`#${a.id}`);
  // In the order written, so a restored block is written as it was.
  for (const c of a.cls ?? []) parts.push(`.${c}`);
  for (const k of Object.keys(a.kv ?? {})) parts.push(`${k}=${JSON.stringify(a.kv![k])}`);
  if (b.k === 'li' && b.done !== undefined) parts.push(b.done ? '+done' : '+todo');
  if (b.k === 'table') parts.push(`+cols=${JSON.stringify(b.cols)}`);
  if (b.k === 'edge') parts.push(`+dir=${b.dir}`, ...(b.label ? [`+label=${JSON.stringify(b.label)}`] : []));
  return parts.join(' ');
}
/** The block with the look in a lookOf string. */
export function lookTo(b: Block, look: string): Block {
  const a: { id?: string; cls?: string[]; kv?: Record<string, string> } = {};
  const out = { ...b } as Block & { done?: boolean; label?: string };
  if (out.k === 'li') delete (out as { done?: boolean }).done;
  for (const part of look.match(/(?:[^\s"]+|"(?:\\.|[^"\\])*")+/g) ?? []) {
    if (part.startsWith('#')) a.id = part.slice(1);
    else if (part.startsWith('.')) (a.cls ??= []).push(part.slice(1));
    else if (part === '+done' || part === '+todo') (out as { done?: boolean }).done = part === '+done';
    else if (part.startsWith('+cols=') && out.k === 'table') out.cols = JSON.parse(part.slice(6));
    else if (part.startsWith('+dir=') && out.k === 'edge') out.dir = part.slice(5) as typeof out.dir;
    else if (part.startsWith('+label=') && out.k === 'edge') out.label = JSON.parse(part.slice(7));
    else if (part.startsWith('+')) continue;
    else if (part.includes('=')) (a.kv ??= {})[part.slice(0, part.indexOf('='))] = JSON.parse(part.slice(part.indexOf('=') + 1));
  }
  if (a.id || a.cls || a.kv) out.a = a;
  else delete out.a;
  return out;
}
/** Parses a block's source. It is put after a line of text so that a rule ("---") is not read as the start of a head. */
export const blockFrom = (src: string): Block | undefined => parse(`x\n\n${src}\n`).blocks[1];
/** The block as another kind, with the same runs. `kind` is a name from kindOf. */
export function kindTo(b: Block, kind: string): Block {
  const runs = 'runs' in b ? b.runs : [];
  if (/^h[1-6]$/.test(kind)) return { k: 'h', level: Number(kind[1]) as 1, runs, ...(b.a ? { a: b.a } : {}) };
  if (kind.startsWith('li')) return { k: 'li', depth: parseInt(kind.slice(2)) || 0, ...(kind.endsWith('o') ? { ord: true as const } : {}), runs, ...(b.a ? { a: b.a } : {}) };
  if (kind === 'quote') return { k: 'quote', runs, ...(b.a ? { a: b.a } : {}) };
  if (kind === 'p') return { k: 'p', runs, ...(b.a ? { a: b.a } : {}) };
  return b;
}

/** A document as written, with its head's fields sorted, for comparing. The order of the fields has no meaning. */
export const same = (d: { head: Record<string, string>; blocks: Block[] }) =>
  write({
    head: Object.fromEntries(Object.entries(d.head).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    blocks: d.blocks,
  });
/** Whether an entry is a head field, tracked with the kind "head:<key>" and its value as its look. */
export const isHead = (b: Tracked) => b.kind.startsWith('head:');
/** The kind of the entry for a difference between versions that the tracking could not place. */
export const OTHER = 'head:~';

const ATOM = '￼';

function kindOf(b: Block): string {
  if (b.k === 'h') return `h${b.level}`;
  if (b.k === 'li') return `li${b.depth}${b.ord ? 'o' : ''}`;
  if (b.k === 'fence') return `fence:${b.lang}`;
  return b.k;
}
/** A block's text as the editor counts it. */
export function textOf(b: Block): string {
  if (b.k === 'h' || b.k === 'p' || b.k === 'li' || b.k === 'quote') return b.runs.map((r) => (r.ic || r.fn !== undefined ? ATOM : r.t)).join('');
  if (b.k === 'fence') return b.body;
  if (b.k === 'table') return [b.cols.map((c) => c.name).join(' | '), ...b.rows.map((r) => r.join(' | '))].join('\n');
  if (b.k === 'edge') return `${b.from} ${b.to}`;
  return '';
}

/** Splits text into words, runs of spaces and single punctuation marks: "days." is "days" and ".". */
const tokens = (s: string): string[] => s.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];

/** A block's tokens with their marks. */
function toksOf(b: Block): Tok[] {
  if (b.k === 'h' || b.k === 'p' || b.k === 'li' || b.k === 'quote')
    return b.runs.flatMap((r) => (r.ic || r.fn !== undefined ? [{ t: ATOM, m: marksOf(r) }] : tokens(r.t).map((t) => ({ t, m: marksOf(r) }))));
  return tokens(textOf(b)).map((t) => ({ t, m: '' }));
}
/** The kinds of block that hold text. */
const TEXT = /^(p|h[1-6]|li\d+o?|quote)$/;
const readBlock = (b: Block) => ({ kind: kindOf(b), look: lookOf(b), toks: toksOf(b), text: textOf(b), ...(TEXT.test(kindOf(b)) ? {} : { src: writeBlock(b) }) });
type Read = ReturnType<typeof readBlock>;
/** A block as a string for comparing: its kind, its look, and its words with their marks. */
const keyOf = (kind: string, look: string, toks: readonly Tok[]) => `${kind}\0${look}\0${toks.map((x) => `${x.t}\u0001${x.m ?? ''}`).join('\u0002')}`;

const live = (b: Tracked) => !b.del;
const liveText = (b: Tracked) =>
  b.toks
    .filter((x) => !x.del)
    .map((x) => x.t)
    .join('');

/**
 * Compares two blocks' tokens by word, and arranges the result as a person would describe the edit. Spaces and
 * restyled words between changes count as changed too. In each stretch of changes the deleted words come first, then
 * the added ones, so a replaced phrase is one replacement.
 */
function tidy(was: readonly Tok[], now: readonly Tok[]): { kind: ' ' | '-' | '+' }[] {
  type E = { kind: ' ' | '-' | '+'; a?: number; b?: number };
  let ia = 0;
  let ib = 0;
  let list: E[] = diffLines(
    was.map((x) => x.t),
    now.map((x) => x.t),
  ).map((c) => (c.kind === ' ' ? { kind: c.kind, a: ia++, b: ib++ } : c.kind === '-' ? { kind: c.kind, a: ia++ } : { kind: c.kind, b: ib++ }));
  const restyled = (e: E) => (was[e.a!].m ?? '') !== (now[e.b!].m ?? '');
  const loose = (e: E) => e.kind === ' ' && (!was[e.a!].t.trim() || restyled(e));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < list.length; i++) {
      if (!loose(list[i])) continue;
      let j = i;
      while (j < list.length && loose(list[j])) j++;
      const before = i > 0 && list[i - 1].kind !== ' ';
      const after = j < list.length && list[j].kind !== ' ';
      const edge = i === 0 || j === list.length;
      if ((before && after) || ((before || after) && edge && list.slice(i, j).some(restyled))) {
        list = [
          ...list.slice(0, i),
          ...list.slice(i, j).flatMap((e): E[] => [
            { kind: '-', a: e.a },
            { kind: '+', b: e.b },
          ]),
          ...list.slice(j),
        ];
        changed = true;
        break;
      }
      i = j;
    }
  }
  // In each stretch of changes, put the deletions first.
  const out: E[] = [];
  for (let i = 0; i < list.length;) {
    if (list[i].kind === ' ') {
      out.push(list[i++]);
      continue;
    }
    let j = i;
    while (j < list.length && list[j].kind !== ' ') j++;
    const stretch = list.slice(i, j);
    out.push(...stretch.filter((e) => e.kind === '-'), ...stretch.filter((e) => e.kind === '+'));
    i = j;
  }
  return out;
}

/** Brings a block's tokens to `next`'s words and marks, as edits by `by`. `touch` is called for each change. */
function retoken(b: Tracked, next: Read, by: string, mint: () => string, rejected: (id?: string) => boolean, open: (id?: string) => boolean, touch: () => void): Tracked {
  const was = b.toks;
  const alive = was.filter((x) => !x.del);
  const now = next.toks;
  let j = 0; // Index into `now`.
  const out: Tok[] = [];
  let k = 0; // Index into `was`. Words already deleted keep their places.
  const flushDead = () => {
    while (k < was.length && was[k].del) out.push(was[k++]);
  };
  // Deletions and additions with nothing kept between them are one change. If they touch an unreviewed change by the
  // same person, they join it, so typing that was saved at every pause is one edit.
  let run = '';
  const goesOn = (): string => {
    const prev = out.at(-1);
    if (prev?.del === by && open(prev.delId)) return prev.delId!;
    if (prev && !prev.del && prev.ins === by && open(prev.insId)) return prev.insId!;
    if (prev && !prev.del && prev.fmt === by && open(prev.fmtId)) return prev.fmtId!;
    const after = was.slice(k).find((x) => !x.del);
    if (after?.ins === by && open(after.insId)) return after.insId!;
    if (after?.fmt === by && open(after.fmtId)) return after.fmtId!;
    return '';
  };
  for (const c of tidy(alive, now)) {
    if (c.kind === '+') {
      touch();
      run ||= goesOn() || mint();
      const nt = now[j++];
      // Deleted words are back. If the person who deleted them did it, and nobody has reviewed the deletion, the
      // deletion is dropped. Otherwise it is a change of its own, a restoration.
      if (k < was.length && was[k].del && was[k].t === nt.t) {
        const { del: who, delId, ...back } = was[k++];
        out.push(who === by && open(delId) ? { ...back, m: nt.m } : { ...back, m: nt.m, ins: by, insId: run, restored: true, from: { del: who!, delId, m: back.m } });
      } else out.push({ t: nt.t, m: nt.m, ins: by, insId: run });
      continue;
    }
    flushDead();
    const tok = was[k++];
    if (c.kind === ' ') {
      const nt = now[j++];
      if ((tok.m ?? '') === (nt.m ?? '')) {
        run = '';
        out.push(tok);
        continue;
      }
      // The same words with other marks. Words this person added that nobody has reviewed just get the marks. Their
      // own open restyling is extended, or dropped when the marks are back as they were. Anything else is a new
      // change.
      touch();
      if (tok.ins === by && open(tok.insId)) out.push({ ...tok, m: nt.m });
      else if (tok.fmt === by && open(tok.fmtId)) out.push(nt.m === tok.was ? { ...popped(tok), m: nt.m } : { ...tok, m: nt.m });
      else {
        run ||= goesOn() || mint();
        const { rejected: _r, ...rest } = tok;
        out.push({ ...rest, m: nt.m, fmt: by, fmtId: run, was: tok.m ?? '', under: beneath(tok), ...(rejected(tok.fmtId) ? { rejected: true as const } : {}) });
      }
      continue;
    }
    // Deleted. Dropped if its own author deletes it before a review. Otherwise marked with who deleted it, as a
    // rejection if they had rejected its addition.
    touch();
    run ||= goesOn() || mint();
    if (tok.ins !== by || !open(tok.insId)) out.push({ ...tok, del: by, delId: run, ...(rejected(tok.insId) ? { rejected: true as const } : {}) });
  }
  flushDead();
  return { ...b, toks: out };
}

/** Updates a block from its next version: its words (retoken), and any change of kind or look. */
function restyle(b: Tracked, next: Read, by: string, mint: () => string, rejected: (id?: string) => boolean, open: (id?: string) => boolean, touch: () => void): Tracked {
  const r = retoken(b, next, by, mint, rejected, open, touch);
  const look = next.look;
  if (b.kind === next.kind && (b.look ?? '') === look) return r;
  touch();
  const moved = { ...r, kind: next.kind, look };
  // Their own block, or their own restyling of it, not yet reviewed: update it, or drop it when it is back as it was.
  if (b.ins === by && open(b.insId)) return moved;
  if (b.fmt === by && open(b.fmtId)) return next.kind === b.wasKind && look === (b.wasLook ?? '') ? popped(moved) : moved;
  const { rejected: _r, ...rest } = moved;
  return { ...rest, fmt: by, fmtId: mint(), wasKind: b.kind, wasLook: b.look ?? '', under: beneath(b), ...(rejected(b.fmtId) ? { rejected: true as const } : {}) };
}

/**
 * The blocks after all versions, with their changes. The head's fields come first, each as an entry. `rejectedBy(id,
 * seq)` says whether a change was rejected before version `seq`, and `reviewedBy(id, seq)` whether it was accepted or
 * rejected by then. A reviewed change is closed, so an edit beside it is a new one. By default nothing was.
 */
export function track(versions: readonly Step[], rejectedBy: (id: string, seq: number) => boolean = () => false, reviewedBy: (id: string, seq: number) => boolean = () => false): Tracked[] {
  if (!versions.length) return [];
  const first = parse(versions[0].text);
  let doc: Tracked[] = [
    ...Object.entries(first.head).map(([k, value]) => ({ kind: `head:${k}`, look: value, toks: [] })),
    ...first.blocks.map((b) => {
      const r = readBlock(b);
      return { kind: r.kind, look: r.look, toks: r.toks, ...(r.src !== undefined ? { src: r.src } : {}) };
    }),
  ];
  for (const [vi, v] of versions.entries()) if (vi) doc = trackOn(doc, v, vi, rejectedBy, reviewedBy, versions[vi - 1].text);
  return doc;
}

/**
 * A version: its author, its TLO text, its hash and its number in the host's log (`seq`). The hash names its changes:
 * "<hash>:0" is the first. The position in the list stands in for a missing hash or `seq`.
 */
export interface Step {
  author: string;
  text: string;
  hash?: string;
  seq?: number;
}

/** Takes tracked blocks one version further. `v` is version number `vi`. Text being typed and not yet saved can be a version too. */
export function trackOn(
  doc: readonly Tracked[],
  v: Step,
  vi: number,
  rejectedBy: (id: string, seq: number) => boolean = () => false,
  reviewedBy: (id: string, seq: number) => boolean = () => false,
  /** The text of the version before, to detect a difference that the tracking missed. */
  prev?: string,
): Tracked[] {
  const by = v.author;
  // Whether anything in this version was tracked. If not, and the text differs, an OTHER entry is added.
  let touched = false;
  const touch = () => void (touched = true);
  const heads = doc.filter(isHead);
  doc = doc.filter((b) => !isHead(b));
  // Whether a change can still be extended: nobody had reviewed it before this version.
  const open = (id?: string) => !!id && !reviewedBy(id, v.seq ?? vi);
  // Numbers this version's changes, for their ids.
  let n = 0;
  const mint = () => `${v.hash ?? vi}:${n++}`;
  const rejected = (id?: string) => !!id && rejectedBy(id, v.seq ?? vi);
  const parsed = parse(v.text);
  const next = parsed.blocks.map(readBlock);
  const alive = doc.filter(live);
  const out: Tracked[] = [];
  let k = 0; // Index into `doc`.
  const flushDead = () => {
    while (k < doc.length && doc[k].del) out.push(doc[k++]);
  };
  // The block diff. Deleted and added blocks in one run are paired, and a pair is one changed block.
  const changes = diffLines(
    alive.map((b) =>
      keyOf(
        b.kind,
        b.look ?? '',
        b.toks.filter((x) => !x.del),
      ),
    ),
    next.map((b) => keyOf(b.kind, b.look, b.toks)),
  );
  let j = 0; // Index into `next`.
  for (let c = 0; c < changes.length;) {
    if (changes[c].kind === ' ') {
      flushDead();
      out.push(doc[k++]);
      j++;
      c++;
      continue;
    }
    // The blocks deleted here and those deleted earlier among them, in document order. They are written out in that
    // order, so deleted blocks keep their places.
    const seq: { b: Tracked; dead: boolean }[] = [];
    const come: Read[] = [];
    // Blocks deleted earlier. One may be restored.
    while (k < doc.length && doc[k].del) seq.push({ b: doc[k++], dead: true });
    for (; c < changes.length && changes[c].kind !== ' '; c++) {
      if (changes[c].kind === '-') {
        while (k < doc.length && doc[k].del) seq.push({ b: doc[k++], dead: true });
        seq.push({ b: doc[k++], dead: false });
      } else come.push(next[j++]);
    }
    const gone = seq.filter((x) => !x.dead).map((x) => x.b);
    let si = 0;
    /** Writes out `seq` up to `g`: earlier deletions as they are, the others as deleted now. The caller handles `g`. */
    const reach = (g?: Tracked) => {
      while (si < seq.length) {
        const e = seq[si++];
        if (e.b === g) return;
        if (e.dead) out.push(e.b);
        else strike(e.b);
      }
    };
    // Marks a block as deleted, or drops it if its own author deletes it before a review.
    const strike = (g: Tracked) => {
      touch();
      if (g.ins !== by || !open(g.insId)) out.push({ ...g, del: by, delId: mint(), ...(rejected(g.insId) ? { rejected: true as const } : {}) });
    };
    const left = [...gone];
    for (const n of come) {
      // Pair with a block of the same kind, or else with one of the same text whose kind changed (a paragraph made a
      // heading).
      let at = left.findIndex((g) => g.kind === n.kind);
      // Only between kinds that hold text. A paragraph made a rule is a deletion and an addition.
      if (at < 0 && TEXT.test(n.kind)) at = left.findIndex((g) => TEXT.test(g.kind) && liveText(g) === n.text);
      if (at < 0) {
        // The block was deleted earlier and is back. If the person who deleted it did it before a review, the
        // deletion is dropped. Otherwise it is a restoration.
        const was = seq.slice(si).find((e) => e.dead && e.b.kind === n.kind && liveText(e.b) === n.text);
        if (was) {
          reach(was.b);
          // Blocks already written out cannot be paired.
          const passed = new Set(seq.slice(0, si).map((e) => e.b));
          for (let i = left.length - 1; i >= 0; i--) if (passed.has(left[i])) left.splice(i, 1);
          touch();
          const { del: who, delId, rejected: _r, ...undead } = was.b;
          if (who === by && open(delId)) {
            out.push(restyle(undead, n, by, mint, rejected, open, touch));
            continue;
          }
          const id = mint();
          const r = restyle(undead, n, by, mint, rejected, open, touch);
          const from = { del: who!, ...(delId ? { delId } : {}) };
          // The block is marked as restored. Its words keep their own changes, so each can still be reviewed. A card
          // keeps its current source.
          out.push({ ...r, ins: by, insId: id, restored: true, from, ...(n.src !== undefined ? { src: n.src, wasSrc: n.src } : {}) });
          continue;
        }
        // A block added right after one that this person added, not yet reviewed (they pressed Enter and typed on),
        // is the same change.
        touch();
        const prev = out.at(-1);
        const id = prev && !prev.del && prev.ins === by && open(prev.insId) ? prev.insId! : mint();
        out.push({ kind: n.kind, look: n.look, toks: n.toks.map((x) => ({ ...x, ins: by, insId: id })), ins: by, insId: id, ...(n.src !== undefined ? { src: n.src } : {}) });
        continue;
      }
      const match = left.splice(0, at + 1).pop()!;
      reach(match);
      const next = restyle(match, n, by, mint, rejected, open, touch);
      // A changed card keeps its source from before its open changes, for a rejection.
      if (n.src !== undefined) {
        next.src = n.src;
        const pending = [match.fmtId, ...match.toks.flatMap((x) => [x.insId, x.delId, x.fmtId])].some((id) => id && open(id));
        next.wasSrc = pending && match.wasSrc !== undefined ? match.wasSrc : match.src;
      }
      out.push(next);
    }
    reach();
  }
  flushDead();
  // The head's fields. A changed field is tracked like a block's look.
  const fields = new Set([...heads.map((h) => h.kind.slice(5)).filter((k) => k !== '~'), ...Object.keys(parsed.head)]);
  const headsOut: Tracked[] = heads.filter((h) => h.kind === OTHER);
  for (const key of fields) {
    const kind = `head:${key}`;
    const old = heads.find((h) => h.kind === kind);
    const was = old?.look ?? '';
    const now = parsed.head[key] ?? '';
    if (was === now) {
      if (old) headsOut.push(old);
      continue;
    }
    touch();
    if (old?.fmt === by && open(old.fmtId)) {
      if (now === (old.wasLook ?? '')) {
        const back = popped({ ...old, look: now });
        if (now || back.fmtId) headsOut.push(back);
      } else headsOut.push({ ...old, look: now });
    } else headsOut.push({ kind, look: now, toks: [], fmt: by, fmtId: mint(), wasLook: was, under: old ? beneath(old) : undefined, ...(rejected(old?.fmtId) ? { rejected: true as const } : {}) });
  }
  // Nothing was tracked, but the text differs from the version before.
  if (!touched && prev !== undefined && same(parse(prev)) !== same(parsed)) headsOut.push({ kind: OTHER, look: '', toks: [], fmt: by, fmtId: mint(), wasLook: '' });
  return [...headsOut, ...out];
}

/** One person's change: words added, words deleted, or both at one place. */
export interface Change {
  id: string;
  author: string;
  /** The words added, and the words deleted. */
  put: string;
  took: string;
  /** The words restyled, and how (styleDiff's "+b", "-i"; for a block "kind:p>h2", "look:>center"). */
  styled: string;
  styles: string[];
  /** An edit, a rejection of added words, a restoration of deleted words, or only a restyling. */
  kind: 'edit' | 'rejection' | 'restore' | 'format';
}

/** The changes in tracked blocks, in document order. */
export function changesOf(doc: readonly Tracked[]): Change[] {
  const out = new Map<string, Change>();
  const how = new Map<string, Set<Change['kind']>>();
  // Where each change's last words of each kind were: the block and the token.
  const last = new Map<string, { bi: number; ti: number }>();
  let bi = 0;
  let ti = -1;
  /**
   * What to put between a change's last words of a kind and the next: nothing if they touch, a newline between
   * blocks, a space if only spaces or the change's other words lie between, and an ellipsis otherwise.
   */
  const between = (id: string, kind: 'put' | 'took' | 'styled'): string => {
    const was = last.get(`${id}\0${kind}`);
    if (ti >= 0) last.set(`${id}\0${kind}`, { bi, ti });
    if (!was || ti < 0) return '';
    if (was.bi !== bi) return '\n';
    const gap = doc[bi].toks
      .slice(was.ti + 1, ti)
      .filter((x) => (kind === 'took' ? x.insId !== id : !x.del))
      .map((x) => x.t)
      .join('');
    return !gap ? '' : gap.trim() ? ' … ' : ' ';
  };
  const add = (id: string | undefined, author: string | undefined, kind: 'put' | 'took' | 'styled', t: string, h: Change['kind'] = 'edit', styles: string[] = []) => {
    if (!id || !author) return;
    const c = out.get(id) ?? { id, author, put: '', took: '', styled: '', styles: [], kind: 'edit' };
    if (t) c[kind] += between(id, kind) + t;
    for (const st of styles) if (!c.styles.includes(st)) c.styles.push(st);
    out.set(id, c);
    how.set(id, (how.get(id) ?? new Set()).add(h));
  };
  for (const [i, b] of doc.entries()) {
    bi = i;
    ti = -1;
    if (isHead(b)) {
      let now = b.look ?? '';
      for (const u of restylings(b)) {
        add(u.fmtId, u.fmt, 'styled', '', u.rejected ? 'rejection' : 'format', [b.kind === OTHER ? 'other' : `${b.kind}:${u.wasLook ?? ''}>${now}`]);
        now = u.wasLook ?? '';
      }
      continue;
    }
    // An added or deleted block is a change even without words (a rule, an empty line). An added block stays its
    // author's change after someone else deletes it.
    if (b.insId && b.ins) add(b.insId, b.ins, 'put', b.restored ? liveText(b) : '', b.restored ? 'restore' : 'edit', [`+block:${b.kind}`]);
    // The deletion that a restoration undid stays its author's change.
    if (b.from?.delId) add(b.from.delId, b.from.del, 'took', liveText(b), 'edit', [`-block:${b.kind}`]);
    if (b.delId && b.del) add(b.delId, b.del, 'took', '', b.rejected ? 'rejection' : 'edit', [`-block:${b.kind}`]);
    if (b.fmtId) {
      let kind = b.kind;
      let look = b.look ?? '';
      for (const u of restylings(b)) {
        const styles = [...(u.wasKind !== kind ? [`kind:${u.wasKind}>${kind}`] : []), ...((u.wasLook ?? '') !== look ? [`look:${u.wasLook ?? ''}>${look}`] : [])];
        add(u.fmtId, u.fmt, 'styled', liveText(b), u.rejected ? 'rejection' : 'format', styles);
        kind = u.wasKind ?? kind;
        look = u.wasLook ?? '';
      }
    }
    for (const [k, tok] of b.toks.entries()) {
      ti = k;
      if (tok.fmtId && !tok.del) {
        let now = tok.m ?? '';
        for (const u of restylings(tok)) {
          add(u.fmtId, u.fmt, 'styled', tok.t, u.rejected ? 'rejection' : 'format', styleDiff(u.was, now));
          now = u.was ?? '';
        }
      }
      // Added words stay their author's change after someone else deletes them.
      add(tok.insId, tok.ins, 'put', tok.t, tok.restored ? 'restore' : 'edit');
      // The deletion that a restoration undid stays its author's change.
      if (tok.from?.delId) add(tok.from.delId, tok.from.del, 'took', tok.t);
      if (tok.delId) add(tok.delId, tok.del, 'took', tok.t, tok.rejected ? 'rejection' : 'edit');
      else if (b.delId) add(b.delId, b.del, 'took', tok.t);
    }
  }
  // Work out each change's `kind`.
  for (const c of out.values()) {
    const h = how.get(c.id)!;
    const blocks = c.styles.some((x) => x.startsWith('+block:') || x.startsWith('-block:'));
    c.kind = h.has('rejection') ? 'rejection' : h.has('restore') ? 'restore' : !c.put && !c.took && !blocks ? 'format' : 'edit';
  }
  return [...out.values()];
}
