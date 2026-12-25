/**
 * The Outliner's model. An outline is a nested list, with two more kinds of block:
 *
 *   - Launch
 *     - Product {.from label="sets"}
 *       - Pricing
 *     - Marketing
 *   ```sheet {depth=1}
 *   ...
 *   ```
 *   ~ Pricing -> Marketing: feeds
 *
 * The class `from`, `to` or `both` on an item draws an arrow on the line to its parent, and `label` names that line.
 * A fence with a depth is a document under an item. An edge ("~ A -> B: name") joins two items by their plain words.
 *
 * A text of headings and paragraphs is read as a tree too, and `listify` turns it into an outline. Every command
 * returns the operations that make the change.
 */
import {
  applyAll,
  attr,
  family,
  fenceRef,
  isAtomic,
  isText,
  listNumbers,
  markNotes,
  moveFamily,
  normalRuns,
  noteNumbers,
  noteRuns,
  notesOf,
  parse,
  placeFamily,
  plainText,
  referenceNotes,
  refFence,
  removeItem,
  runLength,
  shiftFamily,
  sliceRuns,
  write,
  writeInline,
  type Attrs,
  type Block,
  type Dir,
  type Doc,
  type Op,
  type Run,
  hasClass,
} from '../../doc/index.ts';
import type { TextBlock as PdfBlock } from '../../kit/file/textpdf.ts';

export type { Dir };

export interface Item {
  /** The item's block index. */
  at: number;
  depth: number;
  /** The words; empty for a document. */
  runs: Run[];
  /** A document under this item, as "<app>\n<its text>". */
  doc?: string;
  /** The arrow on the line to the parent: '->' from the parent, '<-' to it, '<->' both. Absent, a plain line. */
  dir?: Dir;
  /** The name of the line to the parent. */
  label?: string;
  /** Part of a numbered list. */
  ord?: true;
  /** Folded (`{.shut}`). */
  shut?: true;
  /** One of the document's statuses, from `{status=DOING}`. */
  status?: string;
  /** The due day, from `{due=2026-10-20}`. */
  due?: string;
}

/**
 * A status. The document's statuses are in its head, in the order a tap goes through them: `statuses: TODO=red,
 * DOING=yellow, DONE=green`. The last one means done, and it and a task's box are kept in step (`setStatus`, `tick`).
 */
export interface Status {
  name: string;
  /** The color as hex. */
  color: string;
  /** The color's name in the head, a key of STATUS_COLORS. */
  word: string;
}
/** The colors a status can have. An unknown name is gray. */
export const STATUS_COLORS: Record<string, string> = { red: '#b3261e', orange: '#d55e00', yellow: '#eab308', green: '#009e73', blue: '#0072b2', purple: '#a05ca8', indigo: '#4f46e5', gray: '#6b7280' };
/** The statuses a document starts with. */
export const DEFAULT_STATUSES = 'TODO=red, DOING=yellow, DONE=green';
export function statusesOf(doc: Doc): Status[] {
  const out: Status[] = [];
  for (const part of (doc.head.statuses ?? '').split(',')) {
    const m = /^\s*([^=]+?)\s*(?:=\s*([A-Za-z]+)\s*)?$/.exec(part);
    const name = m?.[1].trim();
    if (!name || out.some((s) => s.name === name)) continue;
    const word = (m![2] ?? '').toLowerCase();
    out.push({ name, color: STATUS_COLORS[word] ?? STATUS_COLORS.gray, word: STATUS_COLORS[word] ? word : 'gray' });
  }
  return out;
}
/** The Calendar's nearest color for each status color, or '' for its default. */
const CAL_WORD: Record<string, string> = { red: 'red', orange: 'orange', yellow: 'orange', green: 'green', blue: 'blue', purple: 'purple' };
/**
 * The outline as a Calendar: an event for each item with a due day, colored by status, with the statuses as the
 * legend. Other items are left out.
 */
export function outlineToCal(v: OutlineView, head: Doc['head'] = {}): string {
  const statuses = statusesOf({ head, blocks: [] });
  const colorOf = (name?: string) => CAL_WORD[statuses.find((s) => s.name === name)?.word ?? ''] ?? '';
  const legend = statuses.flatMap((s) => (CAL_WORD[s.word] ? [`${CAL_WORD[s.word]}: ${s.name}`] : []));
  const lines = v.items.flatMap((it) => {
    if (!it.due || it.doc) return [];
    const color = colorOf(it.status);
    return [`- ${it.due}: ${plainText(it.runs).trim() || '…'}${color ? ` {color=${color}}` : ''}`];
  });
  const front = [...(head.title ? [`title: ${head.title}`] : []), ...legend];
  return `${front.length ? `---\n${front.join('\n')}\n---\n` : ''}${lines.join('\n')}\n`;
}
/** Statuses as the head writes them: `TODO=red, DOING=yellow`. */
export const writeStatuses = (list: { name: string; word: string }[]): string => list.map((s) => `${s.name}=${STATUS_COLORS[s.word] ? s.word : 'gray'}`).join(', ');
/**
 * Replaces the document's statuses. Items follow a renamed status (`was` is its old name) and lose a removed one.
 * Task boxes do not change. Empty and repeated names are dropped.
 */
export function applyStatuses(doc: Doc, v: OutlineView, next: { name: string; word: string; was?: string }[]): Op[] {
  const seen = new Set<string>();
  const list = next.map((s) => ({ ...s, name: s.name.replace(/\s+/g, ' ').trim() })).filter((s) => s.name && !/[,=]/.test(s.name) && !seen.has(s.name) && (seen.add(s.name), true));
  const line = writeStatuses(list);
  const ops: Op[] = (doc.head.statuses ?? '') === line ? [] : [{ op: 'head', key: 'statuses', ...(line ? { value: line } : {}) }];
  const renamed = new Map(list.flatMap((s) => (s.was && s.was !== s.name ? [[s.was, s.name] as const] : [])));
  const names = new Set(list.map((s) => s.name));
  for (const it of v.items) {
    if (!it.status || it.doc) continue;
    const b = doc.blocks[it.at];
    if (b?.k !== 'li') continue;
    const to = renamed.get(it.status) ?? (names.has(it.status) ? it.status : undefined);
    if (to !== it.status) ops.push(...replaced(doc, it.at, withItem(b, { status: to })));
  }
  return ops;
}
/** Today as YYYY-MM-DD, in the device's time zone. */
const todayString = (now = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
/** The due day to suggest: the nearest one above that is not past, else today. */
export function defaultDue(v: OutlineView, i: number, today = todayString()): string {
  for (let k = i - 1; k >= 0; k--) {
    const d = v.items[k].due;
    if (d && d >= today) return d;
  }
  return today;
}
/** The class of a folded item. */
export const SHUT = 'shut';
/** Folds or opens an item. */
export function setShut(doc: Doc, at: number, shut: boolean): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li') return [];
  const cls = (b.a?.cls ?? []).filter((c) => c !== SHUT);
  if (shut) cls.push(SHUT);
  const a: Attrs = { ...(b.a?.id ? { id: b.a.id } : {}), ...(cls.length ? { cls } : {}), ...(b.a?.kv && Object.keys(b.a.kv).length ? { kv: b.a.kv } : {}) };
  const { a: _a, ...rest } = b;
  return replaced(doc, at, { ...rest, ...(Object.keys(a).length ? { a } : {}) });
}
/** Folds or opens every item that has children. */
export const setShutAll = (doc: Doc, v: OutlineView, shut: boolean): Op[] => v.items.flatMap((it, i) => (hasChildren(v.items, i) || !shut ? setShut(doc, it.at, shut) : []));
/** An item's block with attributes set, or removed when undefined. `done` sets the task box, and null removes it. */
function withItem(b: Block & { k: 'li' }, kv: Record<string, string | undefined>, done?: boolean | null): Block {
  const next = { ...b.a?.kv };
  for (const [k, val] of Object.entries(kv)) val === undefined ? delete next[k] : (next[k] = val);
  const a: Attrs = { ...(b.a?.id ? { id: b.a.id } : {}), ...(b.a?.cls?.length ? { cls: b.a.cls } : {}), ...(Object.keys(next).length ? { kv: next } : {}) };
  const { done: was, a: _a, ...rest } = b;
  const nowDone = done === undefined ? was : done === null ? undefined : done;
  return { ...rest, ...(nowDone !== undefined ? { done: nowDone } : {}), ...(Object.keys(a).length ? { a } : {}) };
}
const replaced = (doc: Doc, at: number, next: Block): Op[] =>
  write({ head: {}, blocks: [next] }) === write({ head: {}, blocks: [doc.blocks[at]] }) ? [] : [{ op: 'splice', at, n: 1, blocks: [next] }];
/**
 * Sets or removes an item's status. An item with a status is a task, checked when the status is the last one.
 * Removing the status keeps the box.
 */
export function setStatus(doc: Doc, at: number, name: string | undefined, statuses = statusesOf(doc)): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li') return [];
  const last = statuses[statuses.length - 1]?.name;
  const done = name === undefined ? undefined : name === last ? true : b.done === undefined || b.done ? false : undefined;
  return replaced(doc, at, withItem(b, { status: name }, done));
}
/** Sets or removes an item's due day. */
export function setDue(doc: Doc, at: number, due: string | undefined): Op[] {
  const b = doc.blocks[at];
  return b?.k === 'li' ? replaced(doc, at, withItem(b, { due: due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : undefined })) : [];
}
/** Makes an item a task, or stops it being one. */
export function makeTask(doc: Doc, at: number, on: boolean): Op[] {
  const b = doc.blocks[at];
  return b?.k === 'li' ? replaced(doc, at, withItem(b, {}, on ? (b.done ?? false) : null)) : [];
}
/**
 * Checks or unchecks a task. The status follows: the last one when checked, and the first when the last is unchecked.
 */
export function tick(doc: Doc, at: number, statuses = statusesOf(doc)): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li' || b.done === undefined) return [];
  const done = !b.done;
  const last = statuses[statuses.length - 1]?.name;
  const status = !statuses.length ? b.a?.kv?.status : done ? last : b.a?.kv?.status === last ? statuses[0].name : b.a?.kv?.status;
  return replaced(doc, at, withItem(b, { status }, done));
}
/** Makes the status follow a box that was changed in the words' own editor. */
export function followTick(doc: Doc, at: number, statuses = statusesOf(doc)): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'li' || b.done === undefined || !statuses.length) return [];
  const last = statuses[statuses.length - 1].name;
  const status = b.done ? last : b.a?.kv?.status === last ? statuses[0].name : b.a?.kv?.status;
  return replaced(doc, at, withItem(b, { status }));
}

/** A join between two items, by their plain words. */
export interface Link {
  at: number;
  from: string;
  to: string;
  dir: Dir;
  label?: string;
  /** Whether both ends name an item. */
  live: boolean;
}

export interface OutlineView {
  items: Item[];
  links: Link[];
  /** Each block's depth, or -1 for one that cannot be nested, for the kernel's family helpers. */
  depths: number[];
  /** Whether the document has headings or paragraphs, which `listify` turns into items. */
  loose: boolean;
}

const JOIN: Record<string, Dir> = { from: '->', to: '<-', both: '<->' };
const CLASS: Partial<Record<Dir, string>> = { '->': 'from', '<-': 'to', '<->': 'both' };

/** A name without an arrow or colon, which would end it early in an edge. */
const edgeName = (s: string): string =>
  s
    .replace(/\s+(?:<->|->|<-|--)\s+/g, ' ')
    .replace(/:\s/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** An item's name in an edge. */
export const nameOf = (runs: Run[]): string => edgeName(plainText(runs));
/** Whether an edge's end names this item, by its plain words or as written with marks. */
const names = (end: string, runs: Run[]): boolean => end === nameOf(runs) || end === writeInline(runs).trim();

/** Reads the items and joins of a document. */
export function readOutline(doc: Doc): OutlineView {
  const items: Item[] = [];
  const links: Omit<Link, 'live'>[] = [];
  const depths: number[] = doc.blocks.map(() => -1);
  let loose = false;
  const top = Math.min(...doc.blocks.flatMap((b) => (b.k === 'h' ? [b.level] : [])));
  // What follows a heading is nested under it.
  let pad = 0;
  const add = (it: Item) => {
    const depth = Math.max(0, Math.min(it.depth, (items[items.length - 1]?.depth ?? -1) + 1));
    items.push({ ...it, depth });
    depths[it.at] = depth;
  };
  doc.blocks.forEach((b, at) => {
    switch (b.k) {
      case 'li': {
        const dir = b.a?.cls?.map((c) => JOIN[c]).find(Boolean);
        const label = attr(b, 'label');
        const status = attr(b, 'status');
        const due = attr(b, 'due');
        return add({
          at,
          depth: pad + b.depth,
          runs: b.runs,
          ...(dir ? { dir } : {}),
          ...(label ? { label } : {}),
          ...(b.ord ? { ord: true as const } : {}),
          ...(hasClass(b, SHUT) ? { shut: true as const } : {}),
          ...(status ? { status } : {}),
          ...(due ? { due } : {}),
        });
      }
      case 'fence': {
        const d = Number(attr(b, 'depth'));
        return add({ at, depth: Number.isFinite(d) ? d : pad, runs: [], doc: fenceRef(b) });
      }
      case 'edge':
        return void links.push({ at, from: b.from, to: b.to, dir: b.dir, ...(b.label ? { label: b.label } : {}) });
      case 'h': {
        loose = true;
        const depth = b.level - top;
        add({ at, depth, runs: b.runs });
        pad = depth + 1;
        return;
      }
      case 'p':
      case 'quote': {
        loose = true;
        return add({ at, depth: pad, runs: b.runs });
      }
      case 'table':
        loose = true;
        return add({ at, depth: pad, runs: [], doc: `sheet\n${write({ head: {}, blocks: [b] })}` });
      case 'hr':
        loose = true;
        return;
    }
  });
  return { items, links: links.map((l) => ({ ...l, live: items.some((it) => names(l.from, it.runs)) && items.some((it) => names(l.to, it.runs)) })), depths, loose };
}

/** A list item's block. */
export function itemBlock(depth: number, runs: Run[], dir?: Dir, label?: string, a?: Attrs, ord?: boolean, done?: boolean): Block {
  const cls = [...(a?.cls ?? []).filter((c) => !JOIN[c]), ...(depth && dir && CLASS[dir] ? [CLASS[dir]!] : [])];
  const kv = { ...a?.kv };
  delete kv.label;
  delete kv.depth;
  if (depth && label) kv.label = label;
  const attrs: Attrs = { ...(a?.id ? { id: a.id } : {}), ...(cls.length ? { cls } : {}), ...(Object.keys(kv).length ? { kv } : {}) };
  return { k: 'li', depth, ...(ord ? { ord: true as const } : {}), ...(done !== undefined ? { done } : {}), runs, ...(Object.keys(attrs).length ? { a: attrs } : {}) };
}
/** A document's fence, with its depth. */
export const docBlock = (depth: number, ref: string): Block => ({ ...refFence(ref), a: { kv: { depth: String(depth) } } });

/**
 * Turns headings and paragraphs into items, one per line, and moves edges to the end. Nothing for a document that is
 * already an outline.
 */
export function listify(doc: Doc): Op[] {
  const v = readOutline(doc);
  if (!v.loose) return [];
  const blocks: Block[] = [];
  for (const it of v.items) {
    if (it.doc) {
      blocks.push(docBlock(it.depth, it.doc));
      continue;
    }
    // One item per line. A mark never crosses a line break, so runs can be cut there.
    const lines: Run[][] = [[]];
    for (const r of it.runs) {
      if (isAtomic(r) || !r.t.includes('\n')) {
        lines[lines.length - 1].push(r);
        continue;
      }
      r.t.split('\n').forEach((t, i) => {
        if (i) lines.push([]);
        if (t) lines[lines.length - 1].push({ ...r, t });
      });
    }
    for (const runs of lines) blocks.push(itemBlock(it.depth, runs, it.dir, it.label, undefined, it.ord));
  }
  for (const l of v.links) blocks.push({ k: 'edge', from: l.from, to: l.to, dir: l.dir, ...(l.label ? { label: l.label } : {}) });
  return [{ op: 'splice', at: 0, n: doc.blocks.length, blocks }];
}

/* ---------- reading the tree ---------- */

/** The index of item i's parent, or -1. */
export function parentOf(items: Item[], i: number): number {
  for (let p = i - 1; p >= 0; p--) if (items[p].depth < items[i].depth) return p;
  return -1;
}
/** The index after item i's family. */
export function familyEnd(items: Item[], i: number): number {
  let j = i + 1;
  while (j < items.length && items[j].depth > items[i].depth) j++;
  return j;
}
export const hasChildren = (items: Item[], i: number): boolean => familyEnd(items, i) > i + 1;
/** The index of the item whose block is at `at`, or -1. */
export const indexAt = (v: OutlineView, at: number): number => v.items.findIndex((it) => it.at === at);
/** The block index after the items, before the edges. */
export const itemsEnd = (doc: Doc, v: OutlineView): number => Math.min(doc.blocks.length, ...v.links.map((l) => l.at));

/* ---------- commands ---------- */

/** Writes a depth on a fence without one, because the kernel's family helpers need it. */
function depthed(doc: Doc, v: OutlineView, at: number): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'fence' || attr(b, 'depth') !== undefined) return [];
  return [{ op: 'splice', at, n: 1, blocks: [{ ...b, a: { ...b.a, kv: { ...b.a?.kv, depth: String(v.depths[at]) } } }] }];
}
const withPre = (doc: Doc, pre: Op[], then: (d: Doc) => Op[] | null): Op[] | null => {
  const ops = then(applyAll(doc, pre));
  return ops ? [...pre, ...ops] : null;
};

/** Indents an item (1) or moves it out (-1), with its family. */
export const shiftItem = (doc: Doc, v: OutlineView, at: number, by: 1 | -1): Op[] | null => withPre(doc, depthed(doc, v, at), (d) => shiftFamily(d, at, by, v.depths));
/** Moves an item with its family past its neighbor at the same level. */
export const moveItem = (doc: Doc, v: OutlineView, at: number, by: 1 | -1): Op[] | null => moveFamily(doc, at, by, v.depths);
/** Moves an item with its family to be the last child of `to`, or right after `to`'s family. */
export const placeItem = (doc: Doc, v: OutlineView, at: number, to: number, how: 'under' | 'after'): Op[] | null => withPre(doc, depthed(doc, v, at), (d) => placeFamily(d, at, to, how, v.depths));
/** Removes an item. Its children move out a level. */
export const removeAt = (doc: Doc, v: OutlineView, at: number): Op[] => removeItem(doc, at, v.depths);

/** Where the caret goes after an edit. */
export interface Landing {
  ops: Op[];
  at: number;
  offset: number;
}
const isOrd = (b: Block | undefined): boolean => b?.k === 'li' && !!b.ord;
const wordsIn = (b: Block | undefined): number => (b && isText(b) ? runLength(b.runs) : 0);

/**
 * Enter in a row. At the start, a new empty item goes in above. At the end, a new item goes in: the first child when
 * the children are shown, else a sibling after the family. In the middle, the words after the caret move to that new
 * item. A sibling of a numbered item is numbered.
 */
export function enterAt(doc: Doc, v: OutlineView, at: number, offset = Infinity, folded = false): Landing {
  const it = v.items[indexAt(v, at)];
  const b = doc.blocks[at];
  const end = family(doc, at, v.depths);
  const open = end > at + 1 && !folded;
  const len = wordsIn(b);
  const { a, done } = follows(doc, b);
  if (len > 0 && offset <= 0) return { ops: [{ op: 'splice', at, n: 0, blocks: [itemBlock(it.depth, [], undefined, undefined, a, isOrd(b), done)] }], at: at + 1, offset: 0 };
  const where = open ? at + 1 : end;
  const depth = open ? it.depth + 1 : it.depth;
  const ord = open ? isOrd(doc.blocks[at + 1]) : isOrd(b);
  const cut = len > 0 && offset < len && isText(b);
  const ops: Op[] = cut ? [{ op: 'text', at, from: offset, to: len, runs: [] }] : [];
  ops.push({ op: 'splice', at: where, n: 0, blocks: [itemBlock(depth, cut ? sliceRuns(b.runs, offset, len) : [], undefined, undefined, a, ord, done)] });
  return { ops, at: where, offset: 0 };
}
/**
 * What a new item takes from the one Enter was pressed in: an unchecked box, the first status, and the same due day.
 */
function follows(doc: Doc, b: Block | undefined): { a?: Attrs; done?: boolean } {
  if (b?.k !== 'li') return {};
  const kv: Record<string, string> = {};
  const status = attr(b, 'status');
  if (status) kv.status = statusesOf(doc)[0]?.name ?? status;
  const due = attr(b, 'due');
  if (due) kv.due = due;
  return { ...(Object.keys(kv).length ? { a: { kv } } : {}), ...(b.done !== undefined ? { done: false } : {}) };
}

/**
 * Joins the words of `from` to the end of `into` and removes `from`'s block. Its children stay. Joins that named
 * `into` are renamed.
 */
function join(doc: Doc, into: number, from: number): Landing | null {
  const a = doc.blocks[into];
  const b = doc.blocks[from];
  if (!a || !b || !isText(a) || !isText(b)) return null;
  const joined: Block = { ...a, runs: normalRuns([...a.runs, ...b.runs]) };
  // Remove the later block first, so that the earlier index stays valid.
  const ops: Op[] =
    into < from
      ? [
          { op: 'splice', at: from, n: 1, blocks: [] },
          { op: 'splice', at: into, n: 1, blocks: [joined] },
        ]
      : [
          { op: 'splice', at: into, n: 1, blocks: [joined] },
          { op: 'splice', at: from, n: 1, blocks: [] },
        ];
  const next = applyAll(doc, ops);
  const renames = renameIn(next, readOutline(next), nameOf(a.runs), nameOf(joined.runs));
  return { ops: [...ops, ...renames], at: into < from ? into : into - 1, offset: runLength(a.runs) };
}
/** Backspace at the start of a row: joins it to the item before it. Null when that is a document or there is none. */
export function joinBack(doc: Doc, v: OutlineView, at: number): Landing | null {
  const i = indexAt(v, at);
  const prev = v.items[i - 1];
  if (i < 1 || prev.doc) return null;
  return join(doc, prev.at, at);
}
/** Delete at the end of a row: joins the next item to it. Null when that is a document or there is none. */
export function joinForward(doc: Doc, v: OutlineView, at: number): Landing | null {
  const i = indexAt(v, at);
  const next = v.items[i + 1];
  if (i < 0 || !next || next.doc) return null;
  return join(doc, at, next.at);
}

/**
 * Where block `i` is after these operations, or -1 if it was removed. A splice that puts back as many blocks as it
 * removes keeps their places.
 */
export function mapAt(ops: Op[], i: number): number {
  for (const o of ops) {
    if (i < 0) return -1;
    if (o.op === 'splice') {
      if (i >= o.at + o.n) i += o.blocks.length - o.n;
      else if (i >= o.at && o.blocks.length !== o.n) i = -1;
    } else if (o.op === 'move') {
      if (i >= o.at && i < o.at + o.n) i = o.to + (i - o.at);
      else {
        const rest = i < o.at ? i : i - o.n;
        i = rest < o.to ? rest : rest + o.n;
      }
    }
  }
  return i;
}

/* ---------- chosen rows ---------- */

/** A range of blocks [from, to). */
export interface Span {
  from: number;
  to: number;
}
/**
 * The blocks of the chosen rows with their families, hidden ones too. When every item is chosen it goes to the end of
 * the document, edges included.
 */
export function spanOf(doc: Doc, v: OutlineView, rows: number[]): Span | null {
  if (!rows.length) return null;
  const from = Math.min(...rows);
  let to = Math.max(...rows.map((at) => family(doc, at, v.depths)));
  if (v.items.length && from <= v.items[0].at && to >= itemsEnd(doc, v)) to = doc.blocks.length;
  return { from, to };
}
const itemsIn = (v: OutlineView, s: Span): Item[] => v.items.filter((it) => it.at >= s.from && it.at < s.to);
/** The items of a span whose parent is outside it. */
export function topsOf(v: OutlineView, s: Span): Item[] {
  return v.items.filter((it, i) => {
    if (it.at < s.from || it.at >= s.to) return false;
    const p = parentOf(v.items, i);
    return p < 0 || v.items[p].at < s.from;
  });
}
/** A block with another depth. Blocks that cannot be nested stay as they are. */
function withDepth(b: Block, depth: number): Block {
  if (b.k === 'li') return b.depth === depth ? b : { ...b, depth };
  if (b.k === 'fence') return attr(b, 'depth') === String(depth) ? b : { ...b, a: { ...b.a, kv: { ...b.a?.kv, depth: String(depth) } } };
  return b;
}
/** The span's blocks, with every depth changed by `by`. */
const stepped = (doc: Doc, v: OutlineView, s: Span, by: number): Block[] => doc.blocks.slice(s.from, s.to).map((b, k) => (v.depths[s.from + k] >= 0 ? withDepth(b, v.depths[s.from + k] + by) : b));

export const removeSpan = (s: Span): Op[] => [{ op: 'splice', at: s.from, n: s.to - s.from, blocks: [] }];
/**
 * Indents a span (1) or moves it out (-1). Null when the first row has no sibling before it to go under, or an item
 * would be shallower than `floor`.
 */
export function shiftSpan(doc: Doc, v: OutlineView, s: Span, by: 1 | -1, floor = 0): Op[] | null {
  const inside = itemsIn(v, s);
  if (!inside.length) return null;
  const d = inside[0].depth;
  if (by > 0) {
    let p = indexAt(v, inside[0].at) - 1;
    while (p >= 0 && v.items[p].depth > d) p--;
    if (p < 0 || v.items[p].depth !== d) return null;
  } else if (Math.min(...inside.map((it) => it.depth)) - 1 < floor) return null;
  return [{ op: 'splice', at: s.from, n: s.to - s.from, blocks: stepped(doc, v, s, by) }];
}
/** Moves a span past the family before it (-1) or after it (1). */
export function moveSpan(doc: Doc, v: OutlineView, s: Span, by: 1 | -1): Op[] | null {
  const d = v.depths[s.from];
  const n = s.to - s.from;
  if (by < 0) {
    let p = s.from - 1;
    while (p >= 0 && v.depths[p] > d) p--;
    return p < 0 || v.depths[p] !== d ? null : [{ op: 'move', at: s.from, n, to: p }];
  }
  if (s.to >= itemsEnd(doc, v) || v.depths[s.to] !== d) return null;
  return [{ op: 'move', at: s.from, n, to: family(doc, s.to, v.depths) - n }];
}
/** Copies a span's items right after it. Edges are not copied. The copy starts at `at`. */
export function duplicateSpan(doc: Doc, v: OutlineView, s: Span): { ops: Op[]; at: number } {
  const end = Math.min(s.to, itemsEnd(doc, v));
  return { ops: [{ op: 'splice', at: end, n: 0, blocks: doc.blocks.slice(s.from, end).map((b) => ({ ...b })) }], at: end };
}
/** A span's blocks for the clipboard, with the shallowest item at the margin. */
export function copySpan(doc: Doc, v: OutlineView, s: Span): Block[] {
  const ds = v.depths.slice(s.from, s.to).filter((d) => d >= 0);
  return stepped(doc, v, s, ds.length ? -Math.min(...ds) : 0);
}

/** Pasted text as blocks. Text with indented plain lines becomes nested items, and anything else is read as TLO. */
export function pasteText(text: string): Block[] {
  const { blocks } = parse(text.replace(/\r\n?/g, '\n'));
  const lines = text.split(/[\r\n]+/).filter((l) => l.trim());
  const inset = lines.map((l) => /^\s*/.exec(l)![0].replace(/\t/g, '    ').length);
  if (blocks.some((b) => b.k !== 'p') || inset.every((n) => n === inset[0])) return blocks;
  const above: number[] = [];
  return lines.map((l, i) => {
    while (above.length && above[above.length - 1] >= inset[i]) above.pop();
    const [b] = parse(l.trim()).blocks;
    return { k: 'li', depth: above.push(inset[i]) - 1, runs: b.k === 'p' ? b.runs : [{ t: l.trim() }] };
  });
}
/** Whether pasted text is items rather than words: several lines, or a list item. */
export function pastesAsItems(text: string): boolean {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => l.trim());
  return lines.length > 1 || (lines.length === 1 && /^\s*(?:[-*+]|\d+[.)])\s/.test(lines[0]));
}
/**
 * Pastes blocks as items, at the target's depth, with edges at the end. The target is a span to replace, a row to go
 * after (an empty row is replaced), or null for the end.
 */
export function pasteBlocks(doc: Doc, v: OutlineView, blocks: Block[], target: Span | number | null): { ops: Op[]; from: number; to: number } | null {
  let pasted: Doc = { head: {}, blocks };
  if (readOutline(pasted).loose) pasted = applyAll(pasted, listify(pasted));
  const pv = readOutline(pasted);
  const edges = pasted.blocks.filter((b) => b.k === 'edge');
  if (!pv.items.length && !edges.length) return null;
  let at = itemsEnd(doc, v);
  let n = 0;
  let depth = 0;
  if (target !== null && typeof target === 'object') {
    at = target.from;
    n = target.to - target.from;
    depth = Math.max(0, v.depths[target.from] ?? 0);
  } else if (typeof target === 'number' && indexAt(v, target) >= 0) {
    const it = v.items[indexAt(v, target)];
    const empty = !it.doc && !plainText(it.runs).trim();
    at = empty ? target : family(doc, target, v.depths);
    n = empty ? 1 : 0;
    depth = it.depth;
  }
  const items = pv.items.map((it) => withDepth(pasted.blocks[it.at], it.depth + depth));
  const ops: Op[] = [{ op: 'splice', at, n, blocks: items }];
  if (edges.length) ops.push({ op: 'splice', at: doc.blocks.length - n + items.length, n: 0, blocks: edges });
  return { ops, from: at, to: at + items.length };
}

/* ---------- numbered lists ---------- */

/** The items at the same depth under the same parent, without documents. */
export function siblingsOf(v: OutlineView, at: number): number[] {
  const i = indexAt(v, at);
  if (i < 0) return [];
  const d = v.items[i].depth;
  const p = parentOf(v.items, i);
  return v.items
    .slice(p + 1, p >= 0 ? familyEnd(v.items, p) : v.items.length)
    .filter((it) => it.depth === d && !it.doc)
    .map((it) => it.at);
}
/** Makes items numbered or not. */
export function setOrdered(doc: Doc, ats: number[], on: boolean): Op[] {
  const ops: Op[] = [];
  for (const at of ats) {
    const b = doc.blocks[at];
    if (b?.k !== 'li' || !!b.ord === on) continue;
    const { ord: _, ...rest } = b;
    ops.push({ op: 'splice', at, n: 1, blocks: [on ? { ...rest, ord: true } : rest] });
  }
  return ops;
}

/** Adds an empty item at the end. */
export function appendItem(doc: Doc, v: OutlineView, depth = 0): { ops: Op[]; at: number } {
  const at = itemsEnd(doc, v);
  return { ops: [{ op: 'splice', at, n: 0, blocks: [itemBlock(depth, [])] }], at };
}

/** Sets the arrow and name of an item's line to its parent. */
export function setLine(doc: Doc, v: OutlineView, at: number, line: { dir?: Dir; label?: string }): Op[] {
  const b = doc.blocks[at];
  const i = indexAt(v, at);
  if (b?.k !== 'li' || i < 0) return [];
  const it = v.items[i];
  const dir = 'dir' in line ? line.dir : it.dir;
  const label = 'label' in line ? line.label?.trim() || undefined : it.label;
  const next = itemBlock(b.depth, b.runs, dir === '--' ? undefined : dir, label, b.a, b.ord, b.done);
  return write({ head: {}, blocks: [next] }) === write({ head: {}, blocks: [b] }) ? [] : [{ op: 'splice', at, n: 1, blocks: [next] }];
}

/** Inserts a document under an item, after its family, or at the end. */
export function insertDoc(doc: Doc, v: OutlineView, after: number, ref: string): { ops: Op[]; at: number } {
  const i = indexAt(v, after);
  const at = i < 0 ? itemsEnd(doc, v) : family(doc, after, v.depths);
  const depth = i < 0 ? 0 : v.items[i].depth;
  return { ops: [{ op: 'splice', at, n: 0, blocks: [docBlock(depth, ref)] }], at };
}
/** Replaces the text of a document under an item. */
export function setDoc(doc: Doc, at: number, ref: string): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'fence') return [];
  return [{ op: 'splice', at, n: 1, blocks: [{ ...refFence(ref), ...(b.a ? { a: b.a } : {}) }] }];
}

/** Joins two items. Nothing when they are the same or already joined. */
export function connect(doc: Doc, v: OutlineView, from: number, to: number): Op[] {
  const a = v.items[indexAt(v, from)];
  const b = v.items[indexAt(v, to)];
  if (!a || !b || a.doc || b.doc) return [];
  const [f, t] = [nameOf(a.runs), nameOf(b.runs)];
  if (!f || !t || f === t || v.links.some((l) => (l.from === f && l.to === t) || (l.from === t && l.to === f))) return [];
  return [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [{ k: 'edge', from: f, to: t, dir: '--' }] }];
}
/** Changes a join's arrow or name. */
export function setLink(doc: Doc, at: number, patch: { dir?: Dir; label?: string }): Op[] {
  const b = doc.blocks[at];
  if (b?.k !== 'edge') return [];
  const label = 'label' in patch ? patch.label?.trim() : b.label;
  const next: Block = { k: 'edge', from: b.from, to: b.to, dir: patch.dir ?? b.dir, ...(label ? { label } : {}), ...(b.a ? { a: b.a } : {}) };
  return [{ op: 'splice', at, n: 1, blocks: [next] }];
}
export const unlink = (doc: Doc, at: number): Op[] => (doc.blocks[at]?.k === 'edge' ? [{ op: 'splice', at, n: 1, blocks: [] }] : []);

/** Renames an item in every edge, unless another item still has the old name. */
export function renameIn(doc: Doc, v: OutlineView, was: string, now: string): Op[] {
  if (!was || was === now || v.items.some((it) => !it.doc && nameOf(it.runs) === was)) return [];
  const ops: Op[] = [];
  for (const l of v.links) {
    if (l.from !== was && l.to !== was) continue;
    const b = doc.blocks[l.at];
    if (b?.k !== 'edge') continue;
    ops.push({ op: 'splice', at: l.at, n: 1, blocks: [{ ...b, from: l.from === was ? now : l.from, to: l.to === was ? now : l.to }] });
  }
  return ops;
}

/* ---------- the outline as other things ---------- */

/** The items with words or a document. */
export const liveItems = (v: OutlineView): Item[] => v.items.filter((it) => plainText(it.runs).trim() || it.doc);
/** The joins whose two ends exist. */
export const liveLinks = (v: OutlineView): Link[] => v.links.filter((l) => l.live);

/** The app of a document under an item, and its title or first line. */
export function docGist(ref: string): { app: string; gist: string } {
  const nl = ref.indexOf('\n');
  const app = nl < 0 ? ref : ref.slice(0, nl);
  const body = nl < 0 ? '' : ref.slice(nl + 1);
  // Nothing of a locked document can be read but its app (kit/share/locked.ts).
  if (app === 'locked') return { app, gist: '' };
  // The title, else the first line of words.
  const title = /^---\n(?:(?!---).*\n)*?title: (.+)\n/.exec(body)?.[1];
  const gist = title ?? body.split('\n').find((l) => l.trim() && !/^---/.test(l) && !/^[a-z]+:/.test(l)) ?? '';
  return { app, gist: gist.trim() };
}

/* ---------- footnotes in exported files ---------- */

/**
 * An item's words with each footnote's mark as "[1]", and the notes as inline Markdown. The exports write the notes
 * right under the item, before its children.
 */
export function notesApart(runs: Run[]): { runs: Run[]; notes: string[] } {
  const notes: string[] = [];
  const out = runs.map((r) => (r.fn === undefined ? r : (notes.push(r.fn), { t: `[${notes.length}]` })));
  return { runs: notes.length ? normalRuns(out) : runs, notes };
}
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A note as plain words. */
const notePlain = (fn: string) => oneLine(plainText(noteRuns(fn)));

/**
 * The document for Markdown: an item's notes become a numbered list under it, before its children. Notes on headings
 * and paragraphs use the reference form at the end.
 */
export function notesAsItems(doc: Doc): Doc {
  if (!doc.blocks.some((b) => b.k === 'li' && b.runs.some((r) => r.fn !== undefined))) return referenceNotes(doc);
  const blocks = doc.blocks.flatMap((b): Block[] => {
    if (b.k !== 'li') return [b];
    const { runs, notes } = notesApart(b.runs);
    if (!notes.length) return [b];
    return [{ ...b, runs }, ...notes.map((fn): Block => ({ k: 'li', depth: b.depth + 1, ord: true, runs: noteRuns(fn) }))];
  });
  return referenceNotes({ head: doc.head, blocks });
}

/**
 * The outline as plain text, a line per item, with "- " or a number and two spaces per level. A document is "- [App]
 * its first line", and an item's footnotes are numbered lines under it. Empty items are left out.
 */
export function outlineText(v: OutlineView, appName: (id: string) => string = (id) => id): string {
  const count = listNumbers();
  const lines: string[] = [];
  for (const it of v.items) {
    const pad = '  '.repeat(it.depth);
    if (it.doc) {
      count({ k: 'hr' });
      const { app, gist } = docGist(it.doc);
      lines.push(`${pad}- [${appName(app)}] ${gist}`.trimEnd());
      continue;
    }
    const { runs, notes } = notesApart(it.runs);
    const words = oneLine(plainText(runs));
    if (!words) continue;
    const n = count({ k: 'li', depth: it.depth, ...(it.ord ? { ord: true as const } : {}), runs: [] });
    lines.push(`${pad}${n ? `${n}.` : '-'} ${words}`);
    notes.forEach((fn, k) => lines.push(`${pad}  ${k + 1}. ${notePlain(fn)}`));
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/**
 * The outline as a deck: each item with children is a slide, with its direct children as bullets, and a document is a
 * slide that shows it. A single root is the title slide.
 */
export function outlineToDeck(v: OutlineView, head: Doc['head'] = {}): string {
  const live = liveItems(v);
  const roots = live.filter((it) => it.depth === 0);
  const slides: Block[][] = [];
  const kids = (i: number) => live.slice(i + 1, familyEnd(live, i)).filter((it) => it.depth === live[i].depth + 1 && !it.doc);
  live.forEach((it, i) => {
    if (it.doc) return void slides.push([refFence(it.doc)]);
    if (!hasChildren(live, i)) return;
    // A title slide has no bullets. Its children are the next slides.
    const title = it.depth === 0 && roots.length === 1 && i === 0;
    slides.push(
      title
        ? [{ k: 'h', level: 2, runs: it.runs, a: { cls: ['title'] } }]
        : [{ k: 'h', level: 2, runs: it.runs }, ...kids(i).map((k): Block => ({ k: 'li', depth: 0, ...(k.ord ? { ord: true as const } : {}), runs: k.runs }))],
    );
  });
  return write({ head: head.title ? { title: head.title } : {}, blocks: slides.flatMap((s, n) => (n ? [{ k: 'hr' } as Block, ...s] : s)) });
}

/** The outline as a network: the lines to parents and the joins become edges, and an item without any is a node. */
export function outlineToNet(v: OutlineView, head: Doc['head'] = {}): string {
  const items = v.items;
  const nodes: Block[] = [];
  const edges: Block[] = [];
  items.forEach((it, i) => {
    if (!plainText(it.runs).trim() || it.doc) return;
    const p = parentOf(items, i);
    if (p < 0) return void (!items.some((_, j) => parentOf(items, j) === i) && nodes.push({ k: 'li', depth: 0, runs: [{ t: nameOf(it.runs) }] }));
    edges.push({ k: 'edge', from: nameOf(items[p].runs), to: nameOf(it.runs), dir: it.dir ?? '--', ...(it.label ? { label: it.label } : {}) });
  });
  for (const l of liveLinks(v)) edges.push({ k: 'edge', from: l.from, to: l.to, dir: l.dir, ...(l.label ? { label: l.label } : {}) });
  return write({ head: { ...(head.title ? { title: head.title } : {}), kind: 'net' }, blocks: [...nodes, ...edges] });
}

/** Splits "Ana Ruiz (head baker)" into a name and a role, as an org chart writes "Ana Ruiz | head baker". */
export function personOf(words: string): { name: string; what?: string } {
  const m = /^(.*\S)\s+\(([^()]+)\)$/.exec(words.trim());
  return m ? { name: m[1], what: m[2].trim() } : { name: words.trim() };
}

/** The outline as nested people, with joins as dotted lines. */
function peopleOf(v: OutlineView, kind: 'org' | 'family', head: Doc['head']): string {
  const tree = v.items
    .filter((it) => !it.doc)
    .map((it) => {
      const p = personOf(plainText(it.runs));
      return itemBlock(it.depth, p.what ? [{ t: `${p.name} | ${p.what}` }] : it.runs, undefined, undefined, undefined, it.ord);
    });
  const edges: Block[] = liveLinks(v).map((l) => ({ k: 'edge', from: personOf(l.from).name, to: personOf(l.to).name, dir: '--', ...(l.label ? { label: l.label } : {}) }));
  return write({ head: { ...(head.title ? { title: head.title } : {}), kind }, blocks: [...tree, ...edges] });
}

export const outlineToOrg = (v: OutlineView, head: Doc['head'] = {}): string => peopleOf(v, 'org', head);
/** The outline as a family tree. "Rose Hale (born 1926)" is a name and years. */
export const outlineToFamily = (v: OutlineView, head: Doc['head'] = {}): string => peopleOf(v, 'family', head);

/**
 * The outline as a mind map, with its arrows, line names and joins. The Diagram Maker turns this into swimlanes
 * (def.ts).
 */
export function outlineToMind(v: OutlineView, head: Doc['head'] = {}): string {
  const kind = 'mind';
  const tree = v.items.filter((it) => !it.doc).map((it) => itemBlock(it.depth, it.runs, it.dir, it.label, undefined, it.ord));
  const edges: Block[] = liveLinks(v).map((l) => ({ k: 'edge', from: l.from, to: l.to, dir: l.dir, ...(l.label ? { label: l.label } : {}) }));
  return write({ head: { ...(head.title ? { title: head.title } : {}), kind }, blocks: [...tree, ...edges] });
}

/**
 * The outline as OPML. A document is named by its app. An item's footnotes are outlines under it, before its
 * children: "[1] the note".
 */
export function toOpml(v: OutlineView, title: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const items = liveItems(v);
  let out = '';
  let open = 0;
  items.forEach((it, i) => {
    const { runs, notes } = it.doc ? { runs: it.runs, notes: [] } : notesApart(it.runs);
    const kids = hasChildren(items, i);
    const pad = '  '.repeat(it.depth + 2);
    out += `${pad}<outline text="${esc(it.doc ? it.doc.split('\n')[0] : plainText(runs))}"${kids || notes.length ? '>' : '/>'}\n`;
    for (const [k, fn] of notes.entries()) out += `${pad}  <outline text="${esc(`[${k + 1}] ${notePlain(fn)}`)}"/>\n`;
    if (notes.length && !kids) out += `${pad}</outline>\n`;
    if (kids) open++;
    // Close the elements that end here.
    const until = items[i + 1]?.depth ?? 0;
    for (let d = it.depth; d > until; d--) {
      out += `${'  '.repeat(d + 1)}</outline>\n`;
      open--;
    }
  });
  while (open-- > 0) out += `  </outline>\n`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>${esc(title)}</title></head>\n  <body>\n${out}  </body>\n</opml>\n`;
}

/* ---------- the PDF with text ---------- */

/**
 * The outline for the PDF (kit/file/textpdf.ts). A single root is the title and its children the sections; otherwise
 * the roots are the sections. Deeper items are bullets, and the notes come last.
 */
export function outlineBlocks(v: OutlineView, docTitle = '', notesHeading = 'Notes'): PdfBlock[] {
  const all = liveItems(v);
  const roots = all.filter((it) => it.depth === 0);
  const lone = roots.length === 1;
  const base = lone ? 1 : 0;
  const next = noteNumbers();
  const words = (it: Item): PdfBlock['runs'] => {
    if (it.doc) {
      const { app, gist } = docGist(it.doc);
      return [{ t: `[${app}${gist ? ': ' + gist : ''}]`, i: true }];
    }
    return [...(it.label ? [{ t: `${it.label} — `, i: true as const }] : []), ...markNotes(it.runs, next)];
  };
  const out: PdfBlock[] = [];
  const title = lone ? plainText(roots[0].runs).trim() : docTitle;
  if (title) out.push({ kind: 'title', runs: [{ t: title }] });
  for (const it of all) {
    if (lone && it.depth === 0) continue;
    out.push(it.depth === base ? { kind: 'h', runs: words(it) } : { kind: 'li', depth: Math.max(0, it.depth - base - 1), runs: words(it) });
  }
  const notes = notesOf(all.filter((it) => !it.doc));
  if (notes.length) {
    out.push({ kind: 'h', runs: [{ t: notesHeading }] });
    notes.forEach((fn, i) => out.push({ kind: 'p', runs: [{ t: `${i + 1}`, sup: true }, { t: ' ' }, ...noteRuns(fn)] }));
  }
  return out;
}
