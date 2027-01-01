/**
 * The Diagram Maker's model. One app draws eight kinds of diagram, named by `kind:` in the head. Each is a list of
 * items, and some have connections:
 *
 *   mind, org, family   A nested list. "{.from}" on an item draws an arrow from its parent and "{label=Yes}" puts
 *                       words on that line (branchOf). "Name | Role" is a name and a second line. "Ada + Charles |
 *                       1815" is a couple. "~ A -- B: advises" joins any two things, with "->", "<-" or "<->" for
 *                       arrows.
 *   lanes               "- Who: what they do", a step per line. A step that ends in "?" is drawn as a decision. A
 *                       step leads to the steps nested under it, or else to the next step on the margin. Connections
 *                       join any two steps, by their words, or by "Who: what they do" where two steps have the same
 *                       words.
 *   timeline            "- When: what happened". A span ("1990–1999") is drawn as a band.
 *   venn                "- Set: thing, thing" and "- A & B: what they share".
 *   seating             "- Table: Ann, Bob, Cy", in the order they sit.
 *   net                 "- Thing", and "~ A -> B: label" or "~ A -- B".
 *
 * An icon in the words (`:rocket:`) is drawn on the thing. A class gives a shape where things are boxes: "{.diamond}"
 * (SHAPES). A key is the words before the first ": ". A connection names things by the first line of their words.
 *
 * A thing's own words may contain a separator, which is then written with a backslash: "\," in a list, "\:" after a
 * word that is not a key, "\|", "\&" in a set's name, and "\\". `Part.words` is without the backslashes. In the
 * document's text they are doubled, because TLO escapes them too. A connection whose names contain an arrow or ": "
 * is matched against the things that exist (`edgesOf`).
 *
 * Every command returns the operations that make the change.
 */
import { plainText, write } from '../../doc/index.ts';
import { t } from '../../kit/core/i18n.ts';
import {
  apply,
  applyAll,
  depthOf,
  escapeInline,
  family,
  isAtomic,
  isText,
  moveFamily,
  normalRuns,
  placeFamily,
  removeItem,
  shiftFamily,
  sliceRuns,
  type Block,
  type Dir,
  type Doc,
  type Op,
  type Run,
} from '../../doc/index.ts';

export const KINDS = ['mind', 'org', 'family', 'lanes', 'timeline', 'venn', 'seating', 'net'] as const;
export type KindId = (typeof KINDS)[number];

/** The document's kind. The default is a mind map. */
export const kindOf = (doc: Doc): KindId => {
  const k = (doc.head.kind ?? '').trim().toLowerCase();
  return (KINDS as readonly string[]).includes(k) ? (k as KindId) : 'mind';
};
/** Kinds where an item belongs to the one it is nested under. */
export const isTree = (k: KindId) => k === 'mind' || k === 'org' || k === 'family';
/** Kinds where a line has a list of things after its key. */
export const isListed = (k: KindId) => k === 'venn' || k === 'seating';
/** Kinds that draw connections. */
export const joins = (k: KindId) => isTree(k) || k === 'net' || k === 'lanes';

/** The shapes a line's class can give, by the Drawing Tool's names. Used only by kinds that draw boxes. */
export const SHAPES = { rectangle: 'r', rounded: 'o', ellipse: 'e', diamond: 'd', hexagon: 'h', parallelogram: 'p', cylinder: 'c', note: 'n' } as const;
export type ShapeName = keyof typeof SHAPES;
export const shapes = (k: KindId) => isTree(k) || k === 'lanes' || k === 'net';

/**
 * The arrow of an item's line to its parent, as a class: "from" the parent, "to" the parent, or "both". The words are
 * its `label`: "  - Prepare {.from label=Yes}". The Outliner writes it the same way. A `Hit` with `branch` means this
 * line.
 */
const BRANCH: Record<string, Dir> = { from: '->', to: '<-', both: '<->' };
const BRANCH_CLASS: Partial<Record<Dir, string>> = { '->': 'from', '<-': 'to', '<->': 'both' };
export function branchOf(doc: Doc, at: number): { dir: Dir; label: string } {
  const a = doc.blocks[at]?.a;
  return { dir: a?.cls?.map((c) => BRANCH[c]).find(Boolean) ?? '--', label: a?.kv?.label ?? '' };
}
/** Sets the arrow or words of an item's line to its parent. An empty label is removed. */
function withBranch(b: Block, patch: { dir?: Dir; label?: string }): Block {
  const was = { dir: b.a?.cls?.map((c) => BRANCH[c]).find(Boolean) ?? ('--' as Dir), label: b.a?.kv?.label ?? '' };
  const dir = patch.dir ?? was.dir;
  const label = (patch.label ?? was.label).replace(/\s+/g, ' ').trim();
  const cls = [...(b.a?.cls ?? []).filter((c) => !BRANCH[c]), ...(BRANCH_CLASS[dir] ? [BRANCH_CLASS[dir]!] : [])];
  const kv = { ...b.a?.kv };
  if (label) kv.label = label;
  else delete kv.label;
  const { a: _was, ...bare } = b;
  const a = { ...b.a, ...(cls.length ? { cls } : { cls: undefined }), ...(Object.keys(kv).length ? { kv } : { kv: undefined }) };
  if (!a.cls) delete a.cls;
  if (!a.kv) delete a.kv;
  return Object.keys(a).length ? { ...bare, a } : bare;
}
export function setBranch(doc: Doc, at: number, patch: { dir?: Dir; label?: string }): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li') return [];
  const now = withBranch(b, patch);
  return JSON.stringify(now) === JSON.stringify(b) ? [] : [{ op: 'splice', at, n: 1, blocks: [now] }];
}
export function shapeOf(doc: Doc, at: number): ShapeName | undefined {
  return doc.blocks[at]?.a?.cls?.find((c): c is ShapeName => c in SHAPES);
}
/** Gives a line a shape, or with null its kind's own. Other classes stay. */
export function setShape(doc: Doc, at: number, name: ShapeName | null): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li' || (shapeOf(doc, at) ?? null) === name) return [];
  const cls = [...(b.a?.cls ?? []).filter((c) => !(c in SHAPES)), ...(name ? [name] : [])];
  const { a: _was, ...bare } = b;
  const a = { ...b.a, cls };
  if (!cls.length) delete (a as { cls?: string[] }).cls;
  return [{ op: 'splice', at, n: 1, blocks: [Object.keys(a).length ? { ...bare, a } : bare] }];
}

/* ---------- reading ---------- */

/** Stands for an icon or a footnote, so that offsets here match the line editor's. */
const OBJ = '￼';
export const charsOf = (runs: Run[]): string => runs.map((r) => (isAtomic(r) ? OBJ : r.t)).join('');

/* ---------- escaped separators ---------- */

/** The characters a backslash escapes. */
const ESCAPED = /\\([\\,:|&])/g;
/** Removes the escapes. */
const unescapeWords = (s: string): string => s.replace(ESCAPED, '$1');
/** Whether the character at i follows an odd number of backslashes. */
const escapedAt = (chars: string, i: number) => {
  let n = 0;
  while (i - n - 1 >= 0 && chars[i - n - 1] === '\\') n++;
  return n % 2 === 1;
};

/** The separators that need an escape in one part of a line. A bar always does. */
export interface Seps {
  colon?: boolean;
  comma?: boolean;
  amp?: boolean;
}

/** Escapes plain words for a part of a line. */
function escapeWords(s: string, seps: Seps = {}): string {
  let out = s.replace(/\\(?=[\\,:|&]|$)/g, '\\\\').replace(/\|/g, '\\|');
  if (seps.colon) out = out.replace(/:(?=\s|$)/g, '\\:');
  if (seps.comma) out = out.replace(/,/g, '\\,');
  if (seps.amp) out = out.replace(/&/g, '\\&');
  return out;
}
/** Escapes the words of runs. Icons stay as they are. */
const escapeRuns = (runs: Run[], seps: Seps = {}): Run[] => runs.map((r) => (isAtomic(r) ? r : { ...r, t: escapeWords(r.t, seps) }));
/** Removes the escapes from the words of runs. */
const unescapeRuns = (runs: Run[]): Run[] => runs.map((r) => (isAtomic(r) ? r : { ...r, t: unescapeWords(r.t) }));

/**
 * What to escape in a part of a line: commas in a list, colons in a key or in a line without one, ampersands in a
 * set's name.
 */
function sepsFor(kind: KindId, l: Line, which: Which): Seps {
  if (typeof which === 'number') return { comma: true };
  if (isTree(kind) || kind === 'net') return {};
  if (which === 'key') return { colon: true, amp: kind === 'venn' };
  return { colon: !l.key };
}

/** Whether a part can have a second line. */
export const hasLines = (which: Which) => which === 'all' || which === 'words';
/** Whether a part is a whole timeline event. Its date is the first line and what happened the next. */
export const isDated = (kind: KindId, which: Which) => kind === 'timeline' && which === 'all';
/** " | " as a line break, for the editor over the words. */
const asLines = (runs: Run[]): Run[] => runs.map((r) => (isAtomic(r) ? r : { ...r, t: r.t.split(' | ').join('\n') }));
const asBars = (runs: Run[]): Run[] => runs.map((r) => (isAtomic(r) ? r : { ...r, t: r.t.replace(/[ \t]*\n[ \t]*/g, ' | ') }));
const oneLine = (runs: Run[]): Run[] => runs.map((r) => (isAtomic(r) ? r : { ...r, t: r.t.replace(/\s*\n\s*/g, ' ') }));
const shown = (runs: Run[]): Run[] => unescapeRuns(asLines(runs));

/** The words of a part, characters [from, to), as the editor shows them: without escapes, and with line breaks. */
export function wordsOn(kind: KindId, l: Line, which: Which, from: number, to: number): Run[] {
  if (isDated(kind, which) && l.key && l.key.from >= from) return [...shown(sliceRuns(l.runs, from, l.key.to)), { t: '\n' }, ...shown(sliceRuns(l.runs, l.words.from, to))];
  return hasLines(which) ? shown(sliceRuns(l.runs, from, to)) : unescapeRuns(sliceRuns(l.runs, from, to));
}
/**
 * The reverse of `wordsOn`: escapes the words and turns line breaks into " | ". In a timeline the first break becomes
 * ": ". A part that has only one line gets spaces.
 */
export function wordsInto(kind: KindId, l: Line, which: Which, runs: Run[]): Run[] {
  if (!hasLines(which)) return normalRuns(escapeRuns(oneLine(runs), sepsFor(kind, l, which)));
  const chars = charsOf(runs);
  const i = chars.indexOf('\n');
  if (isDated(kind, which) && i >= 0) return normalRuns([...escapeRuns(sliceRuns(runs, 0, i), { colon: true }), { t: ': ' }, ...asBars(escapeRuns(sliceRuns(runs, i + 1, chars.length)))]);
  return normalRuns(asBars(escapeRuns(runs, isDated(kind, which) ? { colon: true } : sepsFor(kind, l, which))));
}

/** Part of a line: its place in the line editor's characters, its words, and its icon. */
export interface Part {
  from: number;
  to: number;
  /** The words as written, with escapes. A Venn's key is split into its sets from these. */
  src: string;
  /** The words without escapes, with a line break for " | ". */
  words: string;
  icon: string;
}

/** The part of a line between two offsets, trimmed. */
export function partOf(runs: Run[], chars: string, from: number, to: number): Part {
  while (from < to && /\s/.test(chars[from])) from++;
  while (to > from && /\s/.test(chars[to - 1])) to--;
  const src = chars.slice(from, to).split(OBJ).join('').replace(/\s+/g, ' ').trim();
  const words = src.split(' | ').map(unescapeWords).join('\n');
  const icon = sliceRuns(runs, from, to).find((r) => r.ic)?.ic ?? '';
  return { from, to, src, words, icon };
}

/** A list item read as a line of a diagram. */
export interface Line {
  at: number;
  depth: number;
  runs: Run[];
  chars: string;
  all: Part;
  /** The words before the first ": ", or null. */
  key: Part | null;
  /** The words after the key, or the whole line without one. */
  words: Part;
  /** The words after the key, split at commas. */
  items: Part[];
}

export function lineOf(b: Extract<Block, { k: 'li' }>, at: number): Line {
  const runs = b.runs;
  const chars = charsOf(runs);
  const all = partOf(runs, chars, 0, chars.length);
  let ci = -1;
  for (let i = 0; i < chars.length && ci < 0; i++) if (chars[i] === ':' && (i + 1 === chars.length || /\s/.test(chars[i + 1])) && !escapedAt(chars, i)) ci = i;
  const key = ci >= 0 ? partOf(runs, chars, 0, ci) : null;
  const words = ci >= 0 ? partOf(runs, chars, ci + 1, chars.length) : all;
  const items: Part[] = [];
  if (words.from < words.to) {
    let start = words.from;
    for (let i = words.from; i <= words.to; i++) {
      if (i === words.to || (chars[i] === ',' && !escapedAt(chars, i))) {
        items.push(partOf(runs, chars, start, i));
        start = i + 1;
      }
    }
  }
  return { at, depth: b.depth, runs, chars, all, key, words, items };
}

export const linesOf = (doc: Doc): Line[] => doc.blocks.flatMap((b, at) => (b.k === 'li' ? [lineOf(b, at)] : []));

/** A connection between two things, by name. */
export interface Edge {
  at: number;
  from: string;
  to: string;
  dir: Dir;
  label: string;
}

const ARROW = / (<->|->|<-|--) /g;
/**
 * Reads a connection against the things that exist. The parser splits "~ A -- B -> C: says" at the first arrow and
 * the first ": ". When that names something unknown, every other split is tried and the one that names the most
 * things is used, so a thing called "A -- B" or "Q3: plan" is found.
 */
function resolveEdge(b: Extract<Block, { k: 'edge' }>, at: number, known: (name: string) => boolean): Edge {
  const score = (e: Edge) => +known(e.from) + +known(e.to);
  let best: Edge = { at, from: b.from.trim(), to: b.to.trim(), dir: b.dir, label: b.label?.trim() ?? '' };
  let most = score(best);
  if (most === 2) return best;
  const raw = `${b.from} ${b.dir} ${b.to}${b.label ? ': ' + b.label : ''}`;
  for (const m of raw.matchAll(new RegExp(ARROW.source, 'g'))) {
    const rest = raw.slice(m.index + m[0].length);
    const cuts: [string, string][] = [[rest, '']];
    for (let j = rest.indexOf(': '); j >= 0; j = rest.indexOf(': ', j + 1)) cuts.push([rest.slice(0, j), rest.slice(j + 2)]);
    for (const [to, label] of cuts) {
      const e: Edge = { at, from: raw.slice(0, m.index).trim(), to: to.trim(), dir: m[1] as Dir, label: label.trim() };
      if (e.from && e.to && score(e) > most) [best, most] = [e, score(e)];
    }
  }
  return best;
}
/** The document's connections. */
export function edgesOf(doc: Doc): Edge[] {
  const lines = linesOf(doc);
  const names = new Set(kindOf(doc) === 'lanes' ? lines.flatMap((l) => [who(l.words.words), who(laneName(lines, l))]) : lines.map((l) => who(l.all.words)));
  const known = (n: string) => names.has(who(n));
  return doc.blocks.flatMap((b, at) => (b.k === 'edge' ? [resolveEdge(b, at, known)] : []));
}
/** A connection's block, with changes. */
function edgeBlock(doc: Doc, e: Edge, patch: Partial<Edge> = {}): Block {
  const b = doc.blocks[e.at] as Extract<Block, { k: 'edge' }>;
  const n = { ...e, ...patch };
  return { k: 'edge', from: n.from, to: n.to, dir: n.dir, ...(n.label ? { label: n.label } : {}), ...(b.a ? { a: b.a } : {}) };
}

/** Plain words as a Drawing Tool label, which is inline Markdown with " | " for a second line. */
export const asLabel = (words: string): string =>
  words
    .split('\n')
    .map((w) => escapeInline(w).replace(/\|/g, '\\|'))
    .join(' | ');
/** A part as a Drawing Tool label, its icon first: ":rocket Launch". */
export const labelOf = (p: Pick<Part, 'words' | 'icon'>): string => (p.icon ? `:${p.icon}${p.words ? ' ' + asLabel(p.words) : ''}` : asLabel(p.words));

/** Whether two names mean the same thing. */
export const same = (a: string, b: string) => who(a) === who(b);
// A name in the form names are compared in. ": " counts as a space, as in the Outliner, where a connection to "Desk:
// Ready?" is written "Desk Ready?".
export const who = (s: string) => nameOf(s).replace(/:\s/g, ' ').replace(/\s+/g, ' ').toLowerCase();
/** The first line of a thing's words. */
export const nameOf = (s: string) => s.split('\n')[0].trim();

/** The sets a Venn key names: "Fast & Cheap" is two, "R\&D" is one. */
export const setNames = (key: string): string[] => {
  const names: string[] = [];
  let start = 0;
  for (let i = 0; i <= key.length; i++) {
    if (i < key.length && (key[i] !== '&' || escapedAt(key, i))) continue;
    names.push(unescapeWords(key.slice(start, i)).trim());
    start = i + 1;
  }
  return names.filter(Boolean);
};
/** Set names as a Venn key. */
export const setKey = (names: string[]): string => names.map((n) => escapeWords(n, { colon: true, amp: true })).join(' & ');

/** The part of a line a shape shows. A number is an item of its list. */
export type Which = 'all' | 'key' | 'words' | number;
/** That part of a line, or null when the list has no such item. */
export const partFor = (l: Line, which: Which): Part | null => (which === 'all' ? l.all : which === 'key' ? (l.key ?? l.words) : which === 'words' ? l.words : (l.items[which] ?? null));

/**
 * What a shape was drawn from, so that a tap on it knows what to edit. `node` is a thing of a network that only its
 * connections name.
 */
export type Hit = { k: 'line'; at: number; part: Which } | { k: 'lane'; name: string } | { k: 'node'; name: string } | { k: 'edge'; at: number; branch?: true };

/* ---------- commands ---------- */

/**
 * A new thing: its line and where it goes. With `n` 0 the block is inserted at `at`; with `n` 1 it replaces the line
 * there, to add one more item to a list.
 */
export interface Draft {
  at: number;
  n: 0 | 1;
  block: Extract<Block, { k: 'li' }>;
  /** The selection in the new line. */
  sel: [number, number];
  /** Operations to apply first, when a lane must be named so that the new step lands in the right one. */
  pre?: Op[];
}

const li = (depth: number, runs: Run[]): Extract<Block, { k: 'li' }> => ({ k: 'li', depth, runs: normalRuns(runs) });
const draftOf = (at: number, n: 0 | 1, block: Extract<Block, { k: 'li' }>): Draft => {
  const end = charsOf(block.runs).length;
  return { at, n, block, sel: [end, end] };
};

/** Inserts the new thing. */
export const commitDraft = (d: Draft, block: Block): Op[] => [...(d.pre ?? []), { op: 'splice', at: d.at, n: d.n, blocks: [block] }];

/** The index after the last list item, before any connections. */
function afterLines(doc: Doc): number {
  for (let i = doc.blocks.length - 1; i >= 0; i--) if (doc.blocks[i].k === 'li') return i + 1;
  return doc.blocks.findIndex((b) => b.k === 'edge') >= 0 ? doc.blocks.findIndex((b) => b.k === 'edge') : doc.blocks.length;
}

/** A line's key with its ": ", for a new line in the same lane. */
const keyRuns = (l: Line): Run[] => (l.key ? [...sliceRuns(l.runs, l.key.from, l.key.to), { t: ': ' }] : []);

/** Adds an item to a line's list, with the caret after the separator. */
function appendTo(doc: Doc, l: Line): Draft {
  const has = l.items.some((p) => p.words || p.icon);
  const tail = !l.key ? ': ' : has ? ', ' : /\s$/.test(l.chars) ? '' : ' ';
  const words = has ? sliceRuns(l.runs, 0, l.words.to) : l.runs;
  return draftOf(l.at, 1, { ...(doc.blocks[l.at] as Extract<Block, { k: 'li' }>), runs: normalRuns([...words, { t: tail }]) });
}

/** The line that names exactly these sets, in any order. */
const naming = (lines: Line[], key: string) => {
  const sorted = (k: string) =>
    setNames(k)
      .map((n) => n.toLowerCase())
      .sort()
      .join('&');
  return lines.find((l) => sorted(l.key ? l.key.src : l.words.src) === sorted(key));
};

/**
 * A new thing, from Insert or a tap on empty space. `key` is the lane or the sets it was tapped in. In a tree it goes
 * under the first root.
 */
export function newThing(doc: Doc, key?: string): Draft {
  const kind = kindOf(doc);
  const lines = linesOf(doc);
  if (isTree(kind)) {
    const root = lines.find((l) => l.depth === 0);
    if (!root) return draftOf(afterLines(doc), 0, li(0, []));
    return draftOf(family(doc, root.at), 0, li(1, []));
  }
  // A new step goes last, so that no other step moves.
  if (kind === 'lanes' && key !== undefined) {
    const at = afterLines(doc);
    if (key) return draftOf(at, 0, li(0, [...laneRuns(lines, key), { t: ': ' }]));
    // The lane with no name has to be named before another lane follows it.
    if (!lines.length || !laneOf(lines, lines[lines.length - 1].at)) return draftOf(at, 0, li(0, []));
    const name = newLaneName(lanesIn(lines), 1);
    return { ...draftOf(at, 0, li(0, [{ t: `${name}: ` }])), pre: keyed(lines[0], [{ t: name }]) };
  }
  if (kind === 'venn' && key) {
    const l = naming(lines, key);
    return l ? appendTo(doc, l) : draftOf(afterLines(doc), 0, li(0, [{ t: `${key}: ` }]));
  }
  if (kind === 'seating') {
    // Select the suggested name, so that typing replaces it.
    const n = lines.length + 1;
    const name = n === 1 ? t('diagram-top-table') : t('diagram-table-n', { n });
    return { ...draftOf(afterLines(doc), 0, li(0, [{ t: `${name}: ` }])), sel: [0, name.length] };
  }
  return draftOf(afterLines(doc), 0, li(0, []));
}

/**
 * The next thing after this one, for Enter: a sibling, a root's first branch, another item of a list, or a lane's
 * next step.
 */
export function nextThing(doc: Doc, hit: Hit): Draft | null {
  const kind = kindOf(doc);
  if (hit.k === 'lane') return newThing(doc, hit.name);
  if (hit.k === 'node') return newThing(doc);
  const b = hit.k === 'line' ? doc.blocks[hit.at] : null;
  if (hit.k !== 'line' || !b || b.k !== 'li') return null;
  const l = lineOf(b, hit.at);
  if (isTree(kind)) return l.depth === 0 ? childOf(doc, l.at) : draftOf(family(doc, l.at), 0, li(l.depth, []));
  if (isListed(kind)) return appendTo(doc, l);
  // The next step is a sibling, after this one's branches, in the same lane.
  if (kind === 'lanes') return draftOf(family(doc, l.at), 0, li(l.depth, [...laneRuns(linesOf(doc), laneOf(linesOf(doc), l.at)), { t: ': ' }]));
  return draftOf(l.at + 1, 0, li(0, []));
}

/** Adds a child to a tree's item, or an item to a list. */
export function childOf(doc: Doc, at: number): Draft {
  const b = doc.blocks[at] as Extract<Block, { k: 'li' }>;
  if (isListed(kindOf(doc))) return appendTo(doc, lineOf(b, at));
  // A branch starts in the lane of its step.
  if (kindOf(doc) === 'lanes') {
    const lane = laneOf(linesOf(doc), at);
    return draftOf(family(doc, at), 0, li(b.depth + 1, lane ? [...laneRuns(linesOf(doc), lane), { t: ': ' }] : []));
  }
  return draftOf(family(doc, at), 0, li(b.depth + 1, []));
}

/** Removes an item from a list, with one comma. */
function dropItem(l: Line, item: number): Op[] {
  const it = l.items[item];
  if (!it) return [];
  const next = l.items[item + 1];
  const prev = l.items[item - 1];
  const [from, to] = next ? [it.from, next.from] : prev ? [prev.to, it.to] : [it.from, it.to];
  return [{ op: 'text', at: l.at, from, to, runs: [] }];
}

/**
 * Removes a thing. What was under it moves out one level, a lane goes with its steps, and a network's thing goes with
 * its connections.
 */
export function removeThing(doc: Doc, hit: Hit): Op[] {
  const kind = kindOf(doc);
  // The line to a parent cannot be removed, so it loses its arrow and words.
  if (hit.k === 'edge' && hit.branch) return setBranch(doc, hit.at, { dir: '--', label: '' });
  if (hit.k === 'edge') return doc.blocks[hit.at]?.k === 'edge' ? [{ op: 'splice', at: hit.at, n: 1, blocks: [] }] : [];
  if (hit.k === 'lane') {
    const gone = linesOf(doc).filter((l) => (l.key?.words ?? '').toLowerCase() === hit.name.toLowerCase());
    return removeBlocks(
      doc,
      gone.map((l) => l.at),
    );
  }
  if (hit.k === 'node') return removeNamed(doc, hit.name, -1);
  const b = doc.blocks[hit.at];
  if (!b || b.k !== 'li') return [];
  const l = lineOf(b, hit.at);
  if (typeof hit.part === 'number') return dropItem(l, hit.part);
  if (kind === 'net') return removeNamed(doc, l.all.words, l.at);
  if (isTree(kind)) {
    // A person's connections go too.
    const lines = edgesOf(doc).filter((e) => same(e.from, l.all.words) || same(e.to, l.all.words));
    return [...lines.reverse().map((e): Op => ({ op: 'splice', at: e.at, n: 1, blocks: [] })), ...removeItem(doc, hit.at)];
  }
  if (kind === 'lanes') {
    // The next step may have taken its lane from this one, so write the lane on it.
    const lines = linesOf(doc);
    const next = lines.find((x) => x.at > l.at);
    const keep = l.key && next && !next.key ? keyed(next, sliceRuns(l.runs, l.key.from, l.key.to)) : [];
    // Its connections go too, last one first.
    const joined = edgesOf(doc).filter((e) => stepNamed(lines, e.from)?.at === l.at || stepNamed(lines, e.to)?.at === l.at);
    const gone = joined.reverse().map((e): Op => ({ op: 'splice', at: e.at, n: 1, blocks: [] }));
    // Its branches move out a level, as in a tree.
    return steady(doc, [...gone, ...keep, ...removeItem(applyAll(doc, [...gone, ...keep]), hit.at)]);
  }
  return removeItem(doc, hit.at);
}

/** Removes a thing of a network: its line, if any, and its connections. */
function removeNamed(doc: Doc, name: string, at: number): Op[] {
  const joined = edgesOf(doc).filter((e) => same(e.from, name) || same(e.to, name));
  return removeBlocks(doc, [...(at < 0 ? [] : [at]), ...joined.map((e) => e.at)]);
}

/** Removes items and connections, last one first. What was under an item moves out one level. */
function removeBlocks(doc: Doc, at: number[]): Op[] {
  const b = new Builder(doc);
  for (const i of at.sort((x, y) => y - x)) b.push(...(doc.blocks[i].k === 'li' ? removeItem(b.doc, i) : [{ op: 'splice', at: i, n: 1, blocks: [] } as Op]));
  return b.ops;
}

/** Collects operations and applies each one to a working copy, so the next is made against the result. */
class Builder {
  ops: Op[] = [];
  doc: Doc;
  constructor(doc: Doc) {
    this.doc = doc;
  }
  push(...ops: Op[]) {
    for (const op of ops) {
      this.doc = apply(this.doc, op);
      this.ops.push(op);
    }
    return this;
  }
  line(at: number): Line | null {
    const b = this.doc.blocks[at];
    return b?.k === 'li' ? lineOf(b, at) : null;
  }
}

/**
 * The flow of a swimlane diagram, with steps numbered in order. `joined` is each connection in the direction it
 * reads. The flow itself: a step leads to the steps nested under it, or else to the next step on the margin, where
 * branches rejoin. A connection to a later step replaces that; a connection to an earlier one is a loop, and the flow
 * still goes on. A line that a connection already draws is left out of the flow. A step joined only by "<->" is a
 * lookup beside the flow, and the flow skips it.
 */
export function lanesFlow(doc: Doc) {
  const all = linesOf(doc);
  const steps = all.filter((l) => l.words.words || l.words.icon);
  const index = (name: string) => ((l) => (l ? steps.findIndex((x) => x.at === l.at) : -1))(stepNamed(all, name));
  const joined = edgesOf(doc).flatMap((e) => {
    const [a, b] = [index(e.from), index(e.to)];
    return a >= 0 && b >= 0 && a !== b ? [{ e, a, b }] : [];
  });
  const flows = joined.flatMap(({ e, a, b }): [number, number][] => (e.dir === '<-' ? [[b, a]] : e.dir === '<->' ? [] : [[a, b]]));
  const both = joined.filter(({ e }) => e.dir === '<->');
  const depth = steps.map((l) => l.depth);
  // A lookup: joined only by exchanges, with no branch of its own.
  const aside = (i: number) => !(depth[i + 1] > depth[i]) && both.some(({ b }) => b === i) && !joined.some(({ e, a, b }) => e.dir !== '<->' && (a === i || b === i));
  const under = (i: number) => {
    const kids: number[] = [];
    for (let j = i + 1; j < steps.length && depth[j] > depth[i]; j++) if (depth[j] === depth[i] + 1 && !aside(j)) kids.push(j);
    return kids;
  };
  const top = (i: number) => {
    while (depth[i] > 0 && i > 0) i--;
    return i;
  };
  const onward = (i: number) => {
    for (let j = top(i) + 1; j < steps.length; j++) if (depth[j] === 0 && !aside(j)) return j;
    return -1;
  };
  // Whether a connection already draws the line from i to j.
  const drawn = (i: number, j: number) => joined.some(({ e, a, b }) => (a === i && b === j && e.dir !== '<-') || (a === j && b === i && e.dir !== '->'));
  const auto: [number, number][] = steps.flatMap((_, i): [number, number][] => {
    if (aside(i)) return [];
    const kids = under(i);
    if (kids.length) return kids.filter((j) => !drawn(i, j)).map((j): [number, number] => [i, j]);
    const j = onward(i);
    return j >= 0 && !drawn(i, j) && !flows.some(([a, b]) => a === i && b > i) ? [[i, j]] : [];
  });
  /** Whether j is nested under i. */
  const branch = (i: number, j: number) => under(i).includes(j);
  return { steps, joined, flows, both, aside, auto, branch };
}

/** A step with its lane, "Who: what they do". */
const laneName = (lines: Line[], l: Line): string => ((lane) => (lane ? `${lane}: ${l.words.words}` : l.words.words))(laneOf(lines, l.at));
/** The name a connection uses for a step: its words, with the lane where two steps have the same words. */
export function stepName(lines: Line[], l: Line): string {
  return lines.some((x) => x.at !== l.at && same(x.words.words, l.words.words)) ? laneName(lines, l) : l.words.words;
}
/** The step a connection names. Tries the lane and words first, then the words alone. */
export function stepNamed(lines: Line[], name: string): Line | undefined {
  const steps = lines.filter((l) => l.words.words || l.words.icon);
  return steps.find((l) => same(laneName(lines, l), name)) ?? steps.find((l) => same(l.words.words, name));
}

/** A step's lane: the last "Who:" at or before it, or '' before any. */
function laneOf(lines: Line[], at: number): string {
  return [...lines].reverse().find((x) => x.at <= at && x.key)?.key?.words ?? '';
}

/** The lanes in the order they are first named. */
const lanesIn = (lines: Line[]): string[] => [...new Map(lines.map((l) => laneOf(lines, l.at)).map((x) => [x.toLowerCase(), x])).values()];
/** A lane's name as the first line that names it writes it, or escaped for a new lane. */
function laneRuns(lines: Line[], name: string): Run[] {
  const l = lines.find((x) => x.key && x.key.words.toLowerCase() === name.toLowerCase());
  return l?.key ? sliceRuns(l.runs, l.key.from, l.key.to) : [{ t: escapeWords(name, { colon: true }) }];
}

/** A name for a new lane: "Lane 2", or the next number not in use. */
export function newLaneName(lanes: string[], n = lanes.length + 1): string {
  const name = (n: number) => t('diagram-lane-n', { n });
  while (lanes.some((x) => x.toLowerCase() === name(n).toLowerCase())) n++;
  return name(n);
}

function keyed(l: Line, key: Run[]): Op[] {
  if (l.key) return [{ op: 'text', at: l.at, from: l.key.from, to: l.key.to, runs: key }];
  return [{ op: 'text', at: l.at, from: 0, to: 0, runs: [...key, { t: ': ' }] }];
}

/**
 * Moves an item from one list to another, after item `after` or at the end. With `to` -1 it makes a new line with key
 * `key`.
 */
export function moveItem(doc: Doc, from: number, item: number, to: number, after = Infinity, key = ''): Op[] {
  const b = new Builder(doc);
  const src = b.line(from);
  const it = src?.items[item];
  if (!src || !it) return [];
  const runs = sliceRuns(src.runs, it.from, it.to);
  if (to === from && (after === item || after === item - 1)) return [];
  b.push(...dropItem(src, item));
  if (to < 0) return b.push({ op: 'splice', at: afterLines(b.doc), n: 0, blocks: [li(0, [{ t: `${key}: ` }, ...runs])] }).ops;
  const dst = b.line(to);
  if (!dst) return [];
  const things = dst.items.filter((p) => p.words || p.icon);
  const j = to === from && after > item ? after - 1 : after;
  if (!things.length) {
    const end = dst.chars.length;
    return b.push({ op: 'text', at: to, from: end, to: end, runs: [{ t: dst.key ? (/\s$/.test(dst.chars) ? '' : ' ') : ': ' }, ...runs] }).ops;
  }
  const at = j < dst.items.length ? dst.items[j].to : dst.words.to;
  return b.push({ op: 'text', at: to, from: at, to: at, runs: [{ t: ', ' }, ...runs] }).ops;
}

/**
 * Drops one thing on another: under it in a tree, after it for an event, beside it in a list, or joined to it in a
 * network.
 */
export function dropOn(doc: Doc, hit: Hit, onto: Hit): Op[] {
  const kind = kindOf(doc);
  if (kind === 'net') {
    const name = (h: Hit) => (h.k === 'node' ? h.name : h.k === 'line' && doc.blocks[h.at]?.k === 'li' ? lineOf(doc.blocks[h.at] as Extract<Block, { k: 'li' }>, h.at).all.words : '');
    return connect(doc, name(hit), name(onto));
  }
  if (hit.k !== 'line' || onto.k !== 'line' || doc.blocks[hit.at]?.k !== 'li' || doc.blocks[onto.at]?.k !== 'li') return [];
  if (isListed(kind)) {
    if (typeof hit.part !== 'number') return [];
    return moveItem(doc, hit.at, hit.part, onto.at, typeof onto.part === 'number' ? onto.part : Infinity);
  }
  if (hit.at === onto.at) return [];
  if (isTree(kind)) return placeFamily(doc, hit.at, onto.at, 'under') ?? [];
  // `placeStep` handles these.
  if (kind === 'lanes') return [];
  return [{ op: 'move', at: hit.at, n: 1, to: onto.at > hit.at ? onto.at : onto.at + 1 }];
}

/**
 * Moves a step to lane `lane`, before the `slot`th of the other steps. The other steps keep their lanes: one that
 * took its lane from the line before is given the name where needed, and the lane with no name is named too.
 */
export function placeStep(doc: Doc, at: number, lane: string, slot: number, depth?: number): Op[] {
  const lines = linesOf(doc);
  const me = lines.find((l) => l.at === at);
  if (!me || kindOf(doc) !== 'lanes') return [];
  // The step's branches move with it.
  const end = family(doc, at);
  const fam = lines.filter((l) => l.at >= at && l.at < end);
  const others = lines.filter((l) => l.at < at || l.at >= end);
  const before = others.filter((l) => l.words.words || l.words.icon)[slot];
  const order = before ? [...others.slice(0, others.indexOf(before)), ...fam, ...others.slice(others.indexOf(before))] : [...others, ...fam];
  const want = new Map(lines.map((l) => [l.at, l.at === at ? lane : laneOf(lines, l.at)]));
  const alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  // The lines in their new order, with a lane written where it would otherwise change. Null when the lane with no
  // name needs one.
  const keys = (): Op[] | null => {
    const ops: Op[] = [];
    let now = '';
    for (const l of order) {
      const w = want.get(l.at)!;
      if (l.key ? !alike(l.key.words, w) : !alike(now, w)) {
        if (!w) return null;
        ops.push(...keyed(l, laneRuns(lines, w)));
      }
      now = w;
    }
    return ops;
  };
  let ops = keys();
  let named = '';
  if (!ops) {
    named = newLaneName([...new Set(want.values())], 1);
    for (const [k, v] of want) if (!v) want.set(k, named);
    ops = keys()!;
  }
  const moved = order.indexOf(me) !== lines.indexOf(me);
  if (!moved || !others.length) return steady(doc, ops, named);
  // It becomes a sibling of the step it is put before, or goes on the margin at the end.
  const by = (depth ?? (before ? before.depth : 0)) - me.depth;
  const keyedDoc = applyAll(doc, ops);
  const deeper = by ? fam.map((l): Op => ({ op: 'splice', at: l.at, n: 1, blocks: [{ ...(keyedDoc.blocks[l.at] as Extract<Block, { k: 'li' }>), depth: l.depth + by }] })) : [];
  const to = before ? before.at : others[others.length - 1].at + 1;
  return steady(doc, [...ops, ...deeper, { op: 'move', at, n: fam.length, to: to > at ? to - fam.length : to }], named);
}

/**
 * Keeps the lanes in their order. A lane is drawn where it is first named, so when `ops` would change that order,
 * lines that only name the lanes ("- Lane 1:") are written above the steps. `named` is a name that `ops` gave the
 * lane without one.
 */
function steady(doc: Doc, ops: Op[], named = '', was = lanesIn(linesOf(doc)).map((x) => x || named)): Op[] {
  if (!ops.length) return ops;
  const alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const has = (xs: string[], x: string) => xs.some((y) => alike(x, y));
  const lines = linesOf(applyAll(doc, ops));
  const now = lanesIn(lines);
  const want = [...was.filter((x) => has(now, x)), ...now.filter((x) => !has(was, x))];
  if (want.every((x, i) => alike(x, now[i]))) return ops;
  // Replace any such lines already at the top.
  let head = 0;
  while (head < lines.length && lines[head].key && !lines[head].words.words && !lines[head].words.icon) head++;
  const name = has(want, '') ? newLaneName(want, 1) : '';
  const blocks = want.map((x) => li(0, [...laneRuns(lines, x || name), { t: ':' }]));
  return [...ops, ...(name ? keyed(lines[0], [{ t: name }]) : []), { op: 'splice', at: lines[0].at, n: head, blocks }];
}

/** Drops a thing in a region: a step in a lane, or an item in the circles under it. */
export function dropIn(doc: Doc, hit: Hit, key: string): Op[] {
  const kind = kindOf(doc);
  if (hit.k !== 'line' || doc.blocks[hit.at]?.k !== 'li') return [];
  const l = lineOf(doc.blocks[hit.at] as Extract<Block, { k: 'li' }>, hit.at);
  if (kind === 'venn' && typeof hit.part === 'number') {
    const to = naming(linesOf(doc), key);
    if (to && to.at === l.at) return [];
    return moveItem(doc, l.at, hit.part, to ? to.at : -1, Infinity, key);
  }
  return [];
}

/**
 * Connects two things, with an arrow in a network and a plain line elsewhere. Does nothing for a thing and itself, or
 * a connection that exists.
 */
export function connect(doc: Doc, from: string, to: string): Op[] {
  const [a, b] = [from.trim(), to.trim()];
  if (!a || !b || same(a, b)) return [];
  if (edgesOf(doc).some((e) => (same(e.from, a) && same(e.to, b)) || (same(e.from, b) && same(e.to, a)))) return [];
  return [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [{ k: 'edge', from: nameOf(a), to: nameOf(b), dir: kindOf(doc) === 'net' || kindOf(doc) === 'lanes' ? '->' : '--' }] }];
}

/** Changes a connection's words or arrow. */
export function setEdge(doc: Doc, at: number, patch: { label?: string; dir?: Dir }): Op[] {
  const e = edgesOf(doc).find((x) => x.at === at);
  if (!e) return [];
  const label = (patch.label ?? e.label).replace(/\s+/g, ' ').trim();
  return [{ op: 'splice', at, n: 1, blocks: [edgeBlock(doc, e, { dir: patch.dir ?? e.dir, label })] }];
}

/** Renames a thing in every connection. */
function renameEdges(doc: Doc, old: string, now: string): Op[] {
  const to = nameOf(now);
  if (!who(old) || !to || same(old, now)) return [];
  return edgesOf(doc)
    .filter((e) => same(e.from, old) || same(e.to, old))
    .map((e): Op => ({ op: 'splice', at: e.at, n: 1, blocks: [edgeBlock(doc, e, { from: same(e.from, old) ? to : e.from, to: same(e.to, old) ? to : e.to })] }));
}

/**
 * After typing in line `at`, updates what refers to it by name: connections, and the overlaps of a renamed set.
 * `before` is the document before the typing.
 */
export function follow(before: Doc, after: Doc, at: number): Op[] {
  const kind = kindOf(after);
  const [was, now] = [before.blocks[at], after.blocks[at]];
  if (was?.k !== 'li' || now?.k !== 'li') return [];
  const [a, b] = [lineOf(was, at), lineOf(now, at)];
  if (kind === 'lanes') {
    const [x, y] = [linesOf(before), linesOf(after)];
    return [...renameEdges(after, a.words.words, b.words.words), ...renameEdges(after, laneName(x, a), laneName(y, b))];
  }
  if (joins(kind)) return renameEdges(after, a.all.words, b.all.words);
  if (kind === 'venn') {
    const [x, y] = [setNames(a.key?.src ?? ''), setNames(b.key?.src ?? '')];
    if (x.length !== 1 || y.length !== 1 || x[0].toLowerCase() === y[0].toLowerCase()) return [];
    return renameSet(after, x[0], y[0], at);
  }
  return [];
}

/** Renames a set in every overlap, except on line `skip`. */
function renameSet(doc: Doc, old: string, now: string, skip: number): Op[] {
  return linesOf(doc).flatMap((l): Op[] => {
    if (l.at === skip || !l.key) return [];
    const names = setNames(l.key.src);
    if (names.length < 2 || !names.some((n) => n.toLowerCase() === old.toLowerCase())) return [];
    return [{ op: 'text', at: l.at, from: l.key.from, to: l.key.to, runs: [{ t: setKey(names.map((n) => (n.toLowerCase() === old.toLowerCase() ? now : n))) }] }];
  });
}

/**
 * Renames what is not one line's words: a lane, a network's thing that only connections name, or a connection's
 * label.
 */
export function rename(doc: Doc, hit: Hit, old: string, now: string): Op[] {
  if (hit.k === 'edge') return hit.branch ? setBranch(doc, hit.at, { label: now }) : setEdge(doc, hit.at, { label: now });
  if (hit.k === 'node') return renameEdges(doc, old, now);
  if (hit.k === 'lane') {
    const to = escapeWords(now.replace(/\s+/g, ' ').trim(), { colon: true });
    if (!to) return [];
    // The lane with no name is named on its first step.
    const first = linesOf(doc)[0];
    if (!old) return first && !first.key ? [{ op: 'text', at: first.at, from: 0, to: 0, runs: [{ t: `${to}: ` }] }] : [];
    return linesOf(doc)
      .filter((l) => l.key && l.key.words.toLowerCase() === old.toLowerCase())
      .map((l): Op => ({ op: 'text', at: l.at, from: l.key!.from, to: l.key!.to, runs: [{ t: to }] }));
  }
  return [];
}

/** Puts an icon at the start of a thing's words, or replaces the one there. */
export function withIcon(doc: Doc, hit: Hit, name: string): Op[] {
  if (hit.k !== 'line') return [];
  const b = doc.blocks[hit.at];
  if (!b || b.k !== 'li') return [];
  const l = lineOf(b, hit.at);
  const p = partFor(l, hit.part);
  if (!p) return [];
  const first = sliceRuns(l.runs, p.from, p.from + 1)[0];
  if (first?.ic) return [{ op: 'text', at: hit.at, from: p.from, to: name ? p.from + 1 : p.from + (l.chars[p.from + 1] === ' ' ? 2 : 1), runs: name ? [{ t: '', ic: name }] : [] }];
  return name ? [{ op: 'text', at: hit.at, from: p.from, to: p.from, runs: [{ t: '', ic: name }, { t: ' ' }] }] : [];
}

/** Removes empty items from a list when its editor closes. */
export function tidy(doc: Doc, at: number): Op[] {
  const b = doc.blocks[at];
  if (!isListed(kindOf(doc)) || !b || b.k !== 'li') return [];
  const l = lineOf(b, at);
  if (!l.key) return [];
  const things = l.items.filter((p) => p.words || p.icon);
  const runs: Run[] = things.flatMap((p, i) => [...(i ? [{ t: ', ' }] : []), ...sliceRuns(l.runs, p.from, p.to)]);
  const from = l.chars.indexOf(':', l.key.to) + 1;
  const want = normalRuns(things.length ? [{ t: ' ' }, ...runs] : []);
  const have = sliceRuns(l.runs, from, l.chars.length);
  return charsOf(want) === charsOf(have) ? [] : [{ op: 'text', at, from, to: l.chars.length, runs: want }];
}

/**
 * Changes the kind. Between swimlanes and a tree it also rewrites the lines, so that every connection drawn is kept.
 */
export function setKind(doc: Doc, kind: KindId): Op[] {
  if (kindOf(doc) === kind && doc.head.kind === kind) return [];
  const head: Op = { op: 'head', key: 'kind', value: kind };
  // A tree keeps the order of the lanes in its head, for a change back.
  if (kindOf(doc) === 'lanes' && isTree(kind)) {
    const lanes = lanesIn(linesOf(doc)).filter(Boolean);
    return [...lanesAsTree(doc), head, ...(lanes.length ? [{ op: 'head', key: 'lanes', value: lanes.map((x) => escapeWords(x, { comma: true })).join(', ') } as Op] : [])];
  }
  if (isTree(kindOf(doc)) && kind === 'lanes') {
    const was = splitNames(doc.head.lanes ?? '');
    return steady(doc, [...treeAsLanes(doc), head, ...(doc.head.lanes === undefined ? [] : [{ op: 'head', key: 'lanes' } as Op])], '', was);
  }
  return [head];
}

/** Names joined with ", ", with their own commas escaped. */
const splitNames = (s: string): string[] =>
  s
    .split(/(?<!\\),/)
    .map((x) => unescapeWords(x).trim())
    .filter(Boolean);

/** A line drawn between two things, by number. A "<-" is stored turned around. */
interface Rel {
  a: number;
  b: number;
  dir: Exclude<Dir, '<-'>;
  label: string;
  /** The connection that draws it, if any. */
  e?: Edge;
}
const rel = (a: number, b: number, dir: Dir, label: string): Rel => (dir === '<-' ? { a: b, b: a, dir: '->', label } : { a, b, dir, label });

/** The lines a swimlane diagram draws: its flow and its connections. */
function lanesRels(doc: Doc): { names: string[]; rels: Rel[] } {
  const all = linesOf(doc);
  const f = lanesFlow(doc);
  const rels = f.auto.map(([a, b]) => {
    const { dir, label } = f.branch(a, b) ? branchOf(doc, f.steps[b].at) : { dir: '->' as Dir, label: '' };
    return rel(a, b, dir === '--' ? '->' : dir, label);
  });
  for (const { e, a, b } of f.joined) rels.push({ ...rel(a, b, e.dir, e.label), e });
  return { names: f.steps.map((l) => laneName(all, l)), rels };
}

/** The lines a tree draws: from each thing to its parent, and its connections. */
function treeRels(doc: Doc): { lines: Line[]; rels: Rel[]; parent: number[]; up: number[] } {
  const lines = linesOf(doc).filter((l) => l.all.words || l.all.icon);
  const rels: Rel[] = [];
  const parent: number[] = [];
  // The index in `rels` of each thing's line to its parent, or -1.
  const up: number[] = [];
  const path: number[] = [];
  lines.forEach((l, i) => {
    // A gap in the depths closes, as when the tree is drawn.
    const depth = Math.min(l.depth, path.length);
    path.length = depth;
    parent.push(depth ? path[depth - 1] : -1);
    up.push(depth ? rels.push(rel(path[depth - 1], i, branchOf(doc, l.at).dir, branchOf(doc, l.at).label)) - 1 : -1);
    path.push(i);
  });
  const index = (n: string) => ((i) => (i >= 0 ? i : lines.findIndex((l) => same(l.words.words, n))))(lines.findIndex((l) => same(l.all.words, n)));
  for (const e of edgesOf(doc)) {
    const [a, b] = [index(e.from), index(e.to)];
    if (a >= 0 && b >= 0 && a !== b) rels.push({ ...rel(a, b, e.dir, e.label), e });
  }
  return { lines, rels, parent, up };
}

/**
 * Lines as text that can be compared: "desk ready? -> lab ship it: yes". The ends of a line without arrows are
 * sorted.
 */
const relKeys = (names: string[], rels: Rel[]): string[] =>
  rels
    .map((r) => {
      const [a, b] = r.dir === '->' ? [who(names[r.a]), who(names[r.b])] : [who(names[r.a]), who(names[r.b])].sort();
      return `${a} ${r.dir} ${b}: ${r.label.trim()}`;
    })
    .sort();

/** Every line a diagram draws, as text. Changing between swimlanes and a tree must keep these. */
export function linesDrawn(doc: Doc): string[] {
  if (kindOf(doc) === 'lanes') return ((x) => relKeys(x.names, x.rels))(lanesRels(doc));
  if (!isTree(kindOf(doc))) return [];
  const { lines, rels } = treeRels(doc);
  return relKeys(
    lines.map((l) => l.all.words),
    rels,
  );
}

/** How different two sets of lines are. A lost line counts far more than an extra one. */
function apart(got: string[], want: string[]): number {
  const left = new Map<string, number>();
  for (const x of want) left.set(x, (left.get(x) ?? 0) + 1);
  let more = 0;
  for (const x of got) left.get(x) ? left.set(x, left.get(x)! - 1) : more++;
  return [...left.values()].reduce((s, x) => s + x, 0) * 1000 + more;
}

/** A connection block for a line, with its ends named in full. */
function relEdge(doc: Doc, names: string[], r: Rel): Block {
  const kept = r.e ? (doc.blocks[r.e.at] as Extract<Block, { k: 'edge' }>).a : undefined;
  return { k: 'edge', from: names[r.a], to: names[r.b], dir: r.dir, ...(r.label ? { label: r.label } : {}), ...(kept ? { a: kept } : {}) };
}

/**
 * Turns swimlanes into a tree. Each step goes under the last earlier step that is joined to it, and one line between
 * the two becomes the line to its parent, with its arrow and words. Every other line becomes a connection. Steps keep
 * their lane in their words, so the change can be undone by changing the kind back. Lines that only name a lane are
 * dropped.
 */
function lanesAsTree(doc: Doc): Op[] {
  const { names, rels } = lanesRels(doc);
  const all = linesOf(doc);
  const steps = all.filter((l) => l.words.words || l.words.icon);
  if (!steps.length) return [];
  // A lookup goes under the step it is joined to, and has nothing under it.
  const { aside } = lanesFlow(doc);
  const other = (r: Rel, j: number) => (r.b === j ? r.a : r.a === j ? r.b : -1);
  const parent = steps.map(
    (_, j) =>
      rels.find((r) => aside(j) && r.dir === '<->' && r.b === j && !aside(r.a))?.a ??
      ((p) => (p < 0 ? Infinity : p))(Math.max(-1, ...rels.map((r) => other(r, j)).filter((a) => a < j && !(aside(a) && !aside(j))))),
  );
  const order: [number, number][] = [];
  const walk = (i: number, depth: number) => {
    order.push([i, depth]);
    steps.forEach((_, j) => parent[j] === i && walk(j, depth + 1));
  };
  steps.forEach((_, i) => parent[i] === Infinity && walk(i, 0));
  // Which line becomes the one to the parent: an arrow from it first, then an exchange, a plain line, an arrow back.
  const used = new Set<number>();
  const rank = (r: Rel, p: number) => (r.dir === '->' ? (r.a === p ? 0 : 3) : r.dir === '<->' ? 1 : 2);
  const up = (j: number): { dir: Dir; label: string } => {
    const p = parent[j];
    const between = rels.map((r, n) => [r, n] as const).filter(([r]) => (r.a === p && r.b === j) || (r.a === j && r.b === p));
    const [r, n] = between.sort(([x], [y]) => rank(x, p) - rank(y, p))[0];
    used.add(n);
    return { dir: r.dir === '->' && r.a === j ? '<-' : r.dir, label: r.label };
  };
  const lines = order.map(([i, depth]) => {
    const l = steps[i];
    const b = doc.blocks[l.at] as Extract<Block, { k: 'li' }>;
    const lane = laneOf(all, l.at);
    const keyed: Block = { ...b, depth, ...(l.key || !lane ? {} : { runs: normalRuns([...laneRuns(all, lane), { t: ': ' }, ...b.runs]) }) };
    return withBranch(keyed, depth ? up(i) : { dir: '--', label: '' });
  });
  const edges = rels.flatMap((r, n) => (used.has(n) ? [] : [relEdge(doc, names, r)]));
  const drawn = new Set(rels.flatMap((r) => (r.e ? [r.e.at] : [])));
  const rest = doc.blocks.filter((b, at) => b.k !== 'li' && !drawn.has(at));
  return [{ op: 'splice', at: 0, n: doc.blocks.length, blocks: [...lines, ...rest, ...edges] }];
}

/**
 * Turns a tree into swimlanes that draw the same lines. Swimlanes read nesting differently: a branch rejoins the next
 * step on the margin. So this tries several forms and keeps the one that draws the most similar lines: the tree as it
 * is, with missing lines written as connections; the roots in another order; or every step on the margin with every
 * line a connection.
 */
function treeAsLanes(doc: Doc): Op[] {
  const { lines, rels, parent, up: lineRel } = treeRels(doc);
  if (!lines.length) return [];
  const names = lines.map((l) => l.all.words);
  // A plain line to a parent is drawn as an arrow by swimlanes, which is accepted.
  const branchRel = (r: Rel) => !r.e && r.dir === '--';
  const want = relKeys(
    names,
    rels.map((r) => (branchRel(r) ? { ...r, dir: '->' as const } : r)),
  );
  const drawn = new Set(rels.flatMap((r) => (r.e ? [r.e.at] : [])));
  const rest = doc.blocks.filter((b) => b.k !== 'li' && b.k !== 'edge');
  const unread = doc.blocks.filter((b, at) => b.k === 'edge' && !drawn.has(at));
  /** Things joined only by exchanges. Swimlanes draw these beside the flow. */
  const lookups = lines.flatMap((_, i) => (rels.some((r) => r.a === i || r.b === i) && rels.every((r) => (r.a !== i && r.b !== i) || r.dir === '<->') ? [i] : []));
  /** The operations for a layout of steps and depths, with the `written` lines to a parent as connections. */
  const build = (layout: [number, number][], written: Set<number>): Op[] => {
    const blocks = layout.map(([i, depth]) => {
      const b = { ...(doc.blocks[lines[i].at] as Extract<Block, { k: 'li' }>), depth };
      const n = lineRel[i];
      return depth && n >= 0 && !written.has(n) ? b : withBranch(b, { dir: '--', label: '' });
    });
    // An exchange with a lookup must end at the lookup for `lanesFlow` to recognize it. Any other exchange should end
    // at a step that cannot be mistaken for one.
    const at = layout.map(([i]) => i);
    const busy = (i: number) => rels.some((r, n) => (r.e || written.has(n)) && r.dir !== '<->' && (r.a === i || r.b === i)) || (layout[at.indexOf(i) + 1]?.[1] ?? 0) > layout[at.indexOf(i)][1];
    const toLookup = (r: Rel): Rel => (r.dir === '<->' && (lookups.includes(r.a) ? !lookups.includes(r.b) : !lookups.includes(r.b) && busy(r.a) && !busy(r.b)) ? { ...r, a: r.b, b: r.a } : r);
    const edges = rels.flatMap((r, n) => (r.e || written.has(n) ? [relEdge(doc, names, toLookup(branchRel(r) ? { ...r, dir: '->' } : r))] : []));
    return [{ op: 'splice', at: 0, n: doc.blocks.length, blocks: [...blocks, ...rest, ...edges, ...unread] }];
  };
  /** The lines the result would draw. */
  const missed = (ops: Op[]) => ({ got: linesDrawn(applyAll(doc, [...ops, { op: 'head', key: 'kind', value: 'lanes' }])) });
  /**
   * The tree with its roots in this order. With `beside`, a lookup, the other trees go under that lookup, because the
   * flow does not enter or leave one.
   */
  const nested = (roots: number[], beside = -1): Op[] => {
    const layout: [number, number][] = [];
    const [first, ...others] = roots;
    const walk = (i: number, depth: number) => {
      layout.push([i, depth]);
      lines.forEach((_, j) => parent[j] === i && walk(j, depth + 1));
      if (i === beside) others.forEach((r) => walk(r, depth + 1));
    };
    walk(first, 0);
    if (beside < 0) others.forEach((r) => walk(r, 0));
    // A lookup's exchanges must be connections for the flow to skip it.
    const written = new Set<number>(rels.flatMap((r, n) => (!r.e && (lookups.includes(r.a) || lookups.includes(r.b)) ? [n] : [])));
    for (let round = 0; round <= rels.length; round++) {
      const ops = build(layout, written);
      const { got } = missed(ops);
      if (!apart(got, want)) return ops;
      // Finds which lines to a parent the result does not draw.
      const drawnNow = [...got];
      for (const k of relKeys(
        names,
        rels.filter((r) => r.e),
      ))
        drawnNow.includes(k) && drawnNow.splice(drawnNow.indexOf(k), 1);
      const more = lineRel.filter((n) => {
        if (n < 0 || written.has(n)) return false;
        const k = drawnNow.indexOf(relKeys(names, [branchRel(rels[n]) ? { ...rels[n], dir: '->' } : rels[n]])[0]);
        if (k >= 0) drawnNow.splice(k, 1);
        return k < 0;
      });
      if (!more.length) return ops;
      more.forEach((n) => written.add(n));
    }
    return build(layout, written);
  };
  // Orders of the roots to try.
  const roots = lines.flatMap((_, i) => (parent[i] < 0 ? [i] : []));
  const tries: (() => Op[])[] = [() => nested(roots), ...roots.slice(1, 8).map((r) => () => nested([r, ...roots.filter((x) => x !== r)]))];
  const rootOf = (i: number): number => (parent[i] < 0 ? i : rootOf(parent[i]));
  // Roots in the order the connections between them run, so that the end of one leads to the next.
  const flowing: number[] = [];
  const before = (x: number) => roots.filter((y) => y !== x && !flowing.includes(y) && rels.some((r) => r.dir === '->' && rootOf(r.a) === y && rootOf(r.b) === x));
  for (let left = roots.slice(); left.length;) {
    const next = left.find((x) => !before(x).length) ?? left[0];
    flowing.push(next);
    left = left.filter((x) => x !== next);
  }
  tries.splice(1, 0, () => nested(flowing));
  if (roots.length > 1) for (const x of lookups.slice(0, 8)) tries.push(() => nested([rootOf(x), ...roots.filter((y) => y !== rootOf(x))], x));
  // Every step on the margin and every line a connection.
  const flat = (order: number[]) =>
    build(
      order.map((i): [number, number] => [i, 0]),
      new Set(lineRel.filter((n) => n >= 0)),
    );
  const outOf = (i: number) => rels.some((r) => r.dir !== '<->' && r.a === i);
  const intoIt = (i: number) => rels.some((r) => r.dir !== '<->' && r.b === i);
  const all = lines.map((_, i) => i);
  // Put steps where the flow starts first and where it ends last, so that no extra line is drawn between neighbors. A
  // step joined to nothing goes between two that need no line.
  const joined = all.filter((i) => !lookups.includes(i) && (outOf(i) || intoIt(i)));
  const base = [...joined.filter((i) => !intoIt(i)), ...joined.filter((i) => intoIt(i) && outOf(i)), ...joined.filter((i) => !outOf(i))];
  const alone = all.filter((i) => !lookups.includes(i) && !outOf(i) && !intoIt(i));
  const placed: number[] = [];
  if (base.length && intoIt(base[0]) && alone.length) placed.push(alone.shift()!);
  base.forEach((i, k) => {
    placed.push(i);
    const next = base[k + 1];
    if (alone.length && outOf(i) && (next === undefined || intoIt(next))) placed.push(alone.shift()!);
  });
  tries.push(
    () => flat(all),
    () => flat([...placed, ...alone, ...lookups]),
  );
  let best: { ops: Op[]; off: number } | null = null;
  for (const t of tries) {
    const ops = t();
    const off = apart(missed(ops).got, want);
    if (!best || off < best.off) best = { ops, off };
    if (!off) break;
  }
  return best!.ops;
}

/* ---------- copying, pasting, duplicating and moving ---------- */

/** The part of a line that its main shape shows. */
const lineHit = (kind: KindId, at: number): Hit => ({ k: 'line', at, part: kind === 'lanes' ? 'words' : isListed(kind) ? 'key' : 'all' });

/**
 * A thing as blocks for the clipboard. A tree's item brings its family, moved to the margin, and an item of a list
 * becomes a line.
 */
export function thingBlocks(doc: Doc, hit: Hit): Block[] {
  if (hit.k === 'edge') return !hit.branch && doc.blocks[hit.at]?.k === 'edge' ? [doc.blocks[hit.at]] : [];
  if (hit.k === 'node') return hit.name ? [li(0, [{ t: hit.name }])] : [];
  if (hit.k === 'lane')
    return linesOf(doc)
      .filter((l) => (l.key?.words ?? '').toLowerCase() === hit.name.toLowerCase())
      .map((l) => doc.blocks[l.at]);
  const b = doc.blocks[hit.at];
  if (!b || b.k !== 'li') return [];
  if (typeof hit.part === 'number') {
    const p = lineOf(b, hit.at).items[hit.part];
    return p && (p.words || p.icon) ? [li(0, sliceRuns(b.runs, p.from, p.to))] : [];
  }
  const end = isTree(kindOf(doc)) ? family(doc, hit.at) : hit.at + 1;
  return doc.blocks.slice(hit.at, end).map((x) => (x.k === 'li' ? { ...x, depth: x.depth - b.depth } : x));
}

/**
 * Pastes blocks after a thing, or where a new thing would go. Plain words go into a list after the item; other lines
 * go after the thing, or under a root unless `beside`. Connections that exist already are skipped. Returns the first
 * thing pasted.
 */
export function pasteThings(doc: Doc, hit: Hit | null, blocks: Block[], beside = false): { ops: Op[]; hit: Hit | null } {
  const kind = kindOf(doc);
  const lis = blocks.flatMap((b): Extract<Block, { k: 'li' }>[] => (b.k === 'li' ? [b] : isText(b) && 'runs' in b && charsOf(b.runs).trim() ? [li(0, b.runs)] : []));
  const edges = blocks.filter((b): b is Extract<Block, { k: 'edge' }> => b.k === 'edge');
  const bd = new Builder(doc);
  let first: Hit | null = null;
  const at = hit?.k === 'line' && doc.blocks[hit.at]?.k === 'li' ? hit.at : -1;
  const line = at >= 0 ? lineOf(doc.blocks[at] as Extract<Block, { k: 'li' }>, at) : null;
  const part = hit?.k === 'line' ? hit.part : null;
  if (lis.length && line && isListed(kind) && (typeof part === 'number' || part === 'key') && lis.every((b) => !lineOf(b, 0).key)) {
    // Into a list: after this item, or at the end.
    const words = lis.map((b) => ({ b, p: lineOf(b, 0).all })).filter(({ p }) => p.words || p.icon);
    const runs: Run[] = words.flatMap(({ b, p }, i) => [...(i ? [{ t: ', ' }] : []), ...sliceRuns(b.runs, p.from, p.to)]);
    if (!runs.length) return { ops: [], hit: null };
    const things = line.items.filter((p) => p.words || p.icon);
    const n = typeof part === 'number' ? part : line.items.length - 1;
    if (!things.length) bd.push({ op: 'text', at, from: line.chars.length, to: line.chars.length, runs: [{ t: line.key ? (/\s$/.test(line.chars) ? '' : ' ') : ': ' }, ...runs] });
    else bd.push({ op: 'text', at, from: line.items[n].to, to: line.items[n].to, runs: [{ t: ', ' }, ...runs] });
    first = { k: 'line', at, part: things.length ? n + 1 : 0 };
  } else if (lis.length) {
    let to: number;
    let depth = 0;
    const root = linesOf(doc).find((l) => l.depth === 0);
    // Under a root, as Enter does there; beside anything else.
    if (line && isTree(kind)) [to, depth] = [family(doc, at), line.depth === 0 && !beside ? 1 : line.depth];
    else if (line) to = at + 1;
    else if (hit?.k === 'lane')
      to =
        (linesOf(doc)
          .filter((l) => (l.key?.words ?? '').toLowerCase() === hit.name.toLowerCase())
          .at(-1)?.at ?? afterLines(doc) - 1) + 1;
    else if (isTree(kind) && root) [to, depth] = [family(doc, root.at), 1];
    else to = afterLines(doc);
    const low = Math.min(...lis.map((b) => b.depth));
    const lane = kind === 'lanes' ? (line?.key ? keyRuns(line) : hit?.k === 'lane' && hit.name ? [{ t: `${escapeWords(hit.name, { colon: true })}: ` }] : []) : [];
    const put = lis.map((b) => li(isTree(kind) ? b.depth - low + depth : 0, lane.length && !lineOf(b, 0).key ? [...lane, ...b.runs] : b.runs));
    bd.push({ op: 'splice', at: to, n: 0, blocks: put });
    first = lineHit(kind, to);
  }
  for (const e of edges) {
    const names = new Set(linesOf(bd.doc).map((l) => who(l.all.words)));
    const r = resolveEdge(e, 0, (n) => names.has(who(n)));
    if (!connect(bd.doc, r.from, r.to).length) continue;
    bd.push({ op: 'splice', at: bd.doc.blocks.length, n: 0, blocks: [e] });
    first ??= { k: 'edge', at: bd.doc.blocks.length - 1 };
  }
  return { ops: bd.ops, hit: first };
}

/** Whether a thing can be duplicated. A connection cannot, nor a network's thing, because its name identifies it. */
export const canDuplicate = (doc: Doc, hit: Hit): boolean => hit.k !== 'edge' && kindOf(doc) !== 'net';
export const duplicateThing = (doc: Doc, hit: Hit): { ops: Op[]; hit: Hit | null } => (canDuplicate(doc, hit) ? pasteThings(doc, hit, thingBlocks(doc, hit), true) : { ops: [], hit: null });

/**
 * Moves a thing past its neighbor: a line among its siblings with its family, or an item within its list. Null when
 * it cannot move.
 */
export function moveThing(doc: Doc, hit: Hit, by: 1 | -1): { ops: Op[]; hit: Hit } | null {
  if (hit.k !== 'line' || doc.blocks[hit.at]?.k !== 'li') return null;
  if (typeof hit.part === 'number') {
    const l = lineOf(doc.blocks[hit.at] as Extract<Block, { k: 'li' }>, hit.at);
    const [a, b] = by < 0 ? [l.items[hit.part - 1], l.items[hit.part]] : [l.items[hit.part], l.items[hit.part + 1]];
    if (!a || !b) return null;
    // The later one first, so that the earlier offsets stay valid.
    const ops: Op[] = [
      { op: 'text', at: hit.at, from: b.from, to: b.to, runs: sliceRuns(l.runs, a.from, a.to) },
      { op: 'text', at: hit.at, from: a.from, to: a.to, runs: sliceRuns(l.runs, b.from, b.to) },
    ];
    return { ops, hit: { ...hit, part: hit.part + by } };
  }
  if (kindOf(doc) === 'lanes') {
    // Past the neighboring step, with its branches. Each step keeps its lane.
    const m = moveFamily(doc, hit.at, by)?.[0];
    if (!m || m.op !== 'move') return null;
    const lines = linesOf(doc);
    const me = lines.find((x) => x.at === hit.at)!;
    const slot = linesOf(applyAll(doc, [m])).filter((x) => x.at < m.to && (x.words.words || x.words.icon)).length;
    const ops = placeStep(doc, hit.at, laneOf(lines, hit.at), slot, me.depth);
    const at = linesOf(applyAll(doc, ops)).filter((x) => x.words.words || x.words.icon)[slot]?.at;
    return ops.length && at !== undefined ? { ops, hit: { ...hit, at } } : null;
  }
  const ops = moveFamily(doc, hit.at, by);
  const m = ops?.[0];
  if (!m || m.op !== 'move') return null;
  return { ops, hit: { ...hit, at: m.to } };
}

/** Moves a step to the next or previous lane, or a guest to the next or previous table (Mod+Alt+Left/Right). */
export function moveAcross(doc: Doc, hit: Hit, by: 1 | -1): { ops: Op[]; hit: Hit } | null {
  const kind = kindOf(doc);
  if (hit.k !== 'line' || doc.blocks[hit.at]?.k !== 'li') return null;
  const lines = linesOf(doc);
  const l = lines.find((x) => x.at === hit.at)!;
  if (kind === 'lanes') {
    const lanes = lanesIn(lines);
    const mine = laneOf(lines, l.at).toLowerCase();
    const to = lanes[lanes.findIndex((n) => n.toLowerCase() === mine) + by];
    if (to === undefined) return null;
    // It keeps its place in the order of steps.
    const ops = placeStep(doc, l.at, to, lines.filter((x) => x.at < l.at && (x.words.words || x.words.icon)).length);
    return ops.length ? { ops, hit } : null;
  }
  if (kind === 'seating' && typeof hit.part === 'number') {
    const tables = lines.filter((x) => x.key);
    const to = tables[tables.findIndex((x) => x.at === l.at) + by];
    if (!to) return null;
    const ops = moveItem(doc, l.at, hit.part, to.at);
    return ops.length ? { ops, hit: { k: 'line', at: to.at, part: to.items.filter((p) => p.words || p.icon).length } } : null;
  }
  return null;
}

/** The parent of item i: the nearest shallower one before it, or -1. */
function parentOf(depths: number[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (depths[j] >= 0 && depths[j] < depths[i]) return j;
  return -1;
}

/** Moves a tree's item with `placeFamily`, and returns where it went. */
function placed(doc: Doc, hit: Hit, to: number, how: 'under' | 'after'): { ops: Op[]; hit: Hit } | null {
  const ops = placeFamily(doc, hit.k === 'line' ? hit.at : -1, to, how);
  const m = ops?.[1];
  return ops && m?.op === 'move' ? { ops, hit: { ...hit, at: m.to } as Hit } : null;
}

/** The block of a tree's item, or -1 for anything else. */
const treeLine = (doc: Doc, hit: Hit): number => (hit.k === 'line' && isTree(kindOf(doc)) && doc.blocks[hit.at]?.k === 'li' ? hit.at : -1);

/** Shift+Tab: makes an item the next sibling of its parent, with its family. Null for a root or a root's child. */
export function promoteThing(doc: Doc, hit: Hit): { ops: Op[]; hit: Hit } | null {
  if (kindOf(doc) === 'lanes') return shifted(doc, hit, -1);
  const i = treeLine(doc, hit);
  if (i < 0) return null;
  const depths = doc.blocks.map(depthOf);
  const parent = parentOf(depths, i);
  if (parent < 0 || parentOf(depths, parent) < 0) return null;
  return placed(doc, hit, parent, 'after');
}

/**
 * Tab and Shift+Tab on a step of a swimlane, with its branches. The first step can be changed too, because swimlanes
 * have no root.
 */
function shifted(doc: Doc, hit: Hit, by: 1 | -1): { ops: Op[]; hit: Hit } | null {
  if (hit.k !== 'line' || doc.blocks[hit.at]?.k !== 'li') return null;
  const ops = shiftFamily(doc, hit.at, by);
  return ops ? { ops, hit } : null;
}

/** Tab: makes an item the last child of the sibling before it, with its family. Null for a root or a first child. */
export function demoteThing(doc: Doc, hit: Hit): { ops: Op[]; hit: Hit } | null {
  if (kindOf(doc) === 'lanes') return shifted(doc, hit, 1);
  const i = treeLine(doc, hit);
  if (i < 0) return null;
  const depths = doc.blocks.map(depthOf);
  if (parentOf(depths, i) < 0) return null;
  let sib = i - 1;
  while (sib >= 0 && !(depths[sib] >= 0 && depths[sib] <= depths[i])) sib--;
  if (sib < 0 || depths[sib] !== depths[i]) return null;
  return placed(doc, hit, sib, 'under');
}

/**
 * A diagram as an outline, with its connections. In an org chart or a family tree "Ada Diaz | Chief executive"
 * becomes "Ada Diaz (Chief executive)", which is how the Outliner writes a person (outline/model.ts personOf).
 */
export function diagramToOutline(given: Doc): string {
  // Swimlanes become a tree first, so that their flow is kept.
  const doc = kindOf(given) === 'lanes' ? applyAll(given, lanesAsTree(given)) : given;
  const kind = kindOf(doc);
  const people = kind === 'org' || kind === 'family';
  const blocks = doc.blocks.filter((b): b is Extract<Block, { k: 'li' | 'edge' }> => b.k === 'li' || b.k === 'edge');
  const person = (runs: Run[]): Run[] => {
    const words = plainText(runs);
    const bar = words.indexOf(' | ');
    return people && bar >= 0 && !runs.some(isAtomic) ? [{ t: `${words.slice(0, bar).trim()} (${words.slice(bar + 3).trim()})` }] : runs;
  };
  // An outline's connections write "Desk: Ready?" as "Desk Ready?", because a colon would end the name
  // (outline/model.ts edgeName).
  const join = (n: string) =>
    n
      .replace(/\s+(?:<->|->|<-|--)\s+/g, ' ')
      .replace(/:\s/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const out: Block[] = blocks.map((b) => (b.k === 'li' ? { ...b, runs: person(b.runs) } : { ...b, from: join(b.from), to: join(b.to) }));
  return write({ head: doc.head.title ? { title: doc.head.title } : {}, blocks: out });
}
