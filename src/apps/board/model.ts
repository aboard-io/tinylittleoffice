/**
 * The Board's model. A board is a view of a document's first table (docs/tlo.md): one column holds the lanes, each
 * row is a card, one column is the card's title and the rest are its fields.
 *
 *   ---
 *   lanes: To do, Doing, Done
 *   lane-looks: Doing=24 amber, Done=collapsed
 *   ---
 *   Title | Status:option | Owner | Due:date
 *   --- | --- | --- | ---
 *   Write the brief | Doing | Ana | 2027-03-01
 *
 * - The lane column is the first one named Status or Stage, else the first `option` column, else the last.
 * - The title is the first `text` or `rich` column that is not the lane column, else the first other column.
 * - Lanes are in the order of `lanes:`, which also keeps empty lanes, then in the order the rows first name them.
 *   Rows with an empty lane cell share a lane with no name.
 * - Cards are in row order. Moving a card takes its row out and puts it back beside its new neighbor, so a formula
 *   that referred to the row becomes #REF, as after a cut and paste in the Spreadsheet.
 * - A change that would reorder or lose a lane writes `lanes:` first, so lanes stay where they are.
 * - A locked cell is not changed, so a card with a locked lane cell stays put.
 * - Titles are words both ways: a cell written "'007" shows 007, and a caller gives `setTitle` 007 without escaping
 *   it.
 *
 * Every command returns the operations that make the change, for undo and shared editing. This file uses no DOM and
 * no language, so a server can use it (`tinylittleoffice/board/model`); callers pass translated names.
 */
import {
  applyAll,
  asWords,
  column,
  evaluateTable,
  firstTable,
  formatCell,
  inHead,
  invertAll,
  isLocked,
  lockText,
  parse,
  parseInline,
  plainText,
  tableAt,
  write,
  type CellValue,
  type Column,
  type Doc,
  type Op,
  type Range,
  type TableBlock,
} from '../../doc/index.ts';

export interface Field {
  col: number;
  name: string;
  /** The cell as written. */
  raw: string;
  /** The cell as the Spreadsheet shows it, on one line (`shownCell`); '' when it shows nothing. */
  shown: string;
  /** The computed value (`evaluateTable`): a date is its serial day, a formula its result. */
  value: CellValue;
}
export interface Card {
  /** Its row in the table. */
  row: number;
  /** The index of its lane in `lanes`. */
  lane: number;
  /** The title as shown, on one line. `setTitle` and `addCard` take the same form. */
  title: string;
  /** The title's cell as written, on one line. */
  raw: string;
  /** The other columns except the lane's, in table order, without empty cells. */
  fields: Field[];
  /** The whole row's computed values, one per column. */
  values: CellValue[];
}
export interface Lane {
  name: string;
  cards: Card[];
}
/** The width words older documents use (`LANE_REM`). */
export type LaneWidth = 'narrow' | 'normal' | 'wide';
/**
 * A lane's look, from `lane-looks:` or a page's `laneLook`. `color` is one of `LANE_COLORS` or a name of the page's
 * own. A field left out means the page's width, open, or no color.
 */
export interface LaneLook {
  /** In rem. A word from an older document is read by `LANE_REM`. */
  width?: number | LaneWidth;
  collapsed?: boolean;
  color?: string;
}
export interface BoardView {
  /** The table's block index, or -1. */
  at: number;
  /** Column indexes, or -1. */
  laneCol: number;
  titleCol: number;
  cols: Column[];
  lanes: Lane[];
  /** Every card, lane by lane. */
  cards: Card[];
  /** Looks by lane name, from `lane-looks:`. */
  looks: Record<string, LaneLook>;
}

/** The color names the Board's stylesheet draws. A page may use other names and style them itself. */
export const LANE_COLORS: readonly string[] = ['blue', 'green', 'amber', 'red', 'violet', 'teal', 'gray'];
/** What the older width words mean, in rem. */
export const LANE_REM: Readonly<Record<LaneWidth, number>> = { narrow: 11, normal: 17, wide: 24 };
/** The narrowest and widest an open lane can be, in rem. */
export const LANE_MIN = 8;
export const LANE_MAX = 36;
/** A lane dragged narrower than this (rem) snaps to `LANE_MIN`. */
export const LANE_SNAP = 10;
/** A lane dragged narrower than this (rem) collapses. */
export const LANE_FOLD = 5;

/** A width in whole rem, clamped to the limits. Undefined for `normal` or anything that is not a width. */
export function laneRem(width: unknown): number | undefined {
  if (width === 'narrow' || width === 'wide') return LANE_REM[width];
  const n = typeof width === 'number' ? width : typeof width === 'string' && /^\d+(\.\d+)?(rem)?$/i.test(width.trim()) ? parseFloat(width) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.min(LANE_MAX, Math.max(LANE_MIN, Math.round(n))) : undefined;
}
/**
 * The look for a lane dragged to `rem` wide. A lane that was `folded` stays folded until it is dragged past
 * `LANE_MIN`.
 */
export function shapedLook(rem: number, folded = false): { width: number; collapsed: boolean } {
  if (rem < (folded ? LANE_MIN : LANE_FOLD)) return { width: LANE_MIN, collapsed: true };
  if (rem < LANE_SNAP) return { width: LANE_MIN, collapsed: false };
  return { width: Math.min(LANE_MAX, Math.round(rem)), collapsed: false };
}

const flat = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** The names in `lanes:`, split at unescaped commas, without empty or repeated ones. */
export function lanesOf(value: string | undefined): string[] {
  const out: string[] = [];
  const put = (part: string) => {
    const name = flat(part);
    if (name && !out.includes(name)) out.push(name);
  };
  let part = '';
  const v = value ?? '';
  for (let i = 0; i < v.length; i++) {
    // A backslash escapes only a comma or another backslash.
    if (v[i] === '\\' && (v[i + 1] === ',' || v[i + 1] === '\\')) part += v[++i];
    else if (v[i] === ',') (put(part), (part = ''));
    else part += v[i];
  }
  put(part);
  return out;
}
/** Names as `lanes:` writes them. Undefined, for none, removes the key. */
export const lanesText = (names: string[]): string | undefined =>
  names
    .filter(Boolean)
    .map((n) => n.replace(/[\\,]/g, '\\$&'))
    .join(', ') || undefined;

/** Splits `v` at each unescaped `sep`. The parts keep their escapes. */
function cut(v: string, sep: string): string[] {
  const out: string[] = [];
  let part = '';
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '\\' && i + 1 < v.length) part += v[i] + v[++i];
    else if (v[i] === sep) (out.push(part), (part = ''));
    else part += v[i];
  }
  out.push(part);
  return out;
}
/** Removes the backslash before a comma, an equals sign or a backslash. */
const unescaped = (s: string) => s.replace(/\\([\\,=])/g, '$1');

/** Whether a look sets nothing. */
export const plainLook = (look: LaneLook | null | undefined): boolean => !look || (laneRem(look.width) === undefined && !look.collapsed && !look.color);
/** A look from its words, in any order and case. The first word that is not a width or `collapsed` is the color. */
function lookOf(words: string): LaneLook {
  const look: LaneLook = {};
  for (const w of words.toLowerCase().split(/\s+/).filter(Boolean)) {
    const rem = laneRem(w);
    if (rem !== undefined) look.width = rem;
    else if (w === 'normal') delete look.width;
    else if (w === 'collapsed') look.collapsed = true;
    else if (!look.color && /^[a-z][a-z0-9-]*$/.test(w)) look.color = w;
  }
  return look;
}
/** A look as its words; '' for a plain one. */
const lookWords = (look: LaneLook): string =>
  [
    String(laneRem(look.width) ?? ''),
    look.collapsed ? 'collapsed' : '',
    (look.color ?? '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, ''),
  ]
    .filter(Boolean)
    .join(' ');

/** `lane-looks:` as looks by lane name. Plain looks, repeated names and entries with no `=` are left out. */
export function laneLooksOf(value: string | undefined): Record<string, LaneLook> {
  const out: Record<string, LaneLook> = {};
  for (const entry of cut(value ?? '', ',')) {
    const [rawName, ...rest] = cut(entry, '=');
    const name = flat(unescaped(rawName));
    if (!name || !rest.length || out[name]) continue;
    const look = lookOf(rest.join('='));
    if (!plainLook(look)) out[name] = look;
  }
  return out;
}
/** Looks as `lane-looks:` writes them. Undefined, for none, removes the key. */
export function laneLooksText(looks: Record<string, LaneLook>): string | undefined {
  return (
    Object.entries(looks)
      .flatMap(([name, look]) => {
        const words = lookWords(look);
        return flat(name) && words ? [`${flat(name).replace(/[\\,=]/g, '\\$&')}=${words}`] : [];
      })
      .join(', ') || undefined
  );
}

/** The lane column, by the rules in the header. */
function laneColumn(cols: Column[]): number {
  if (!cols.length) return -1;
  const named = cols.findIndex((c) => /^(status|stage)$/i.test(c.name.trim()));
  if (named >= 0) return named;
  const option = cols.findIndex((c) => c.type === 'option');
  return option >= 0 ? option : cols.length - 1;
}
/** The title column, by the rules in the header; -1 for none. */
function titleColumn(cols: Column[], lane: number): number {
  const words = cols.findIndex((c, i) => i !== lane && (c.type === 'text' || c.type === 'rich'));
  return words >= 0 ? words : cols.findIndex((_, i) => i !== lane);
}

/**
 * A cell on one line as the Spreadsheet shows it, by the same rule as `cellText` in apps/sheet/view.ts but using the
 * kernel alone. tests/view.test.ts checks that the two agree.
 */
function shownCell(value: CellValue, col: Column | undefined, currency: string | undefined): string {
  const words = col?.type === 'rich' && typeof value === 'string' ? plainText(parseInline(value)) : formatCell(value, col?.type, col?.currency || currency || undefined);
  return flat(words);
}

/** A lane's name as written in a cell. A name that begins with "=" is written as words, not as a formula. */
const laneCell = (name: string): string => (/^'*=/.test(name) ? asWords(name) : name);
const laneName = (raw: string): string => flat(/^'+=/.test(raw) ? raw.slice(1) : raw);

/** Reads a document as a board. Without a table it is an empty board with the lanes in the head. */
export function boardOf(doc: Doc): BoardView {
  const at = firstTable(doc);
  const fixed = lanesOf(doc.head.lanes);
  const lanes: Lane[] = fixed.map((name) => ({ name, cards: [] }));
  const looks = laneLooksOf(doc.head['lane-looks']);
  if (at < 0) return { at, laneCol: -1, titleCol: -1, cols: [], lanes, cards: [], looks };
  const b = doc.blocks[at] as TableBlock;
  const laneCol = laneColumn(b.cols);
  const titleCol = titleColumn(b.cols, laneCol);
  const values = evaluateTable(tableAt(doc, at)!).values;
  const shown = (row: number, col: number) => shownCell(values[row]?.[col] ?? null, b.cols[col], doc.head.currency);
  b.rows.forEach((cells, row) => {
    const name = laneName(cells[laneCol]);
    let lane = lanes.findIndex((l) => l.name === name);
    if (lane < 0) lane = lanes.push({ name, cards: [] }) - 1;
    const fields = b.cols.flatMap((c, col) =>
      col === laneCol || col === titleCol || !(cells[col] ?? '').trim() ? [] : [{ col, name: c.name, raw: cells[col], shown: shown(row, col), value: values[row]?.[col] ?? null }],
    );
    const [title, raw] = titleCol >= 0 ? [shown(row, titleCol), flat(cells[titleCol])] : ['', ''];
    lanes[lane].cards.push({ row, lane, title, raw, fields, values: b.cols.map((_, col) => values[row]?.[col] ?? null) });
  });
  return { at, laneCol, titleCol, cols: b.cols, lanes, cards: lanes.flatMap((l) => l.cards), looks };
}

const named = (v: BoardView): string[] => v.lanes.map((l) => l.name).filter(Boolean);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The operations, with `lanes:` written first when they would otherwise reorder or lose a lane. */
function keeping(doc: Doc, ops: Op[], want: string[]): Op[] {
  if (!ops.length) return ops;
  const after = boardOf(applyAll(doc, ops));
  return same(named(after), want) ? ops : [{ op: 'head', key: 'lanes', value: lanesText(want) }, ...ops];
}

/**
 * The row index where a card at place `i` among `others` goes in, counted in the table without the card's own row
 * (`gone`).
 */
function rowFor(others: Card[], i: number, end: number, gone = -1): number {
  const less = (r: number) => (gone >= 0 && r > gone ? r - 1 : r);
  if (!others.length) return less(end);
  return i < others.length ? less(others[i].row) : less(others[others.length - 1].row) + 1;
}

/** Names for the columns of a new board's table, in the reader's language. */
export interface ColumnNames {
  title: string;
  status: string;
}
export const ENGLISH_NAMES: ColumnNames = { title: 'Title', status: 'Status' };
export const ENGLISH_LANES: readonly string[] = ['To do', 'Doing', 'Done'];

export const boardColumns = (names: ColumnNames = ENGLISH_NAMES): Column[] => [column(names.title), { name: names.status, type: 'option' }];

/**
 * Builds a board's document from a host's own records: lanes in order (empty ones kept), columns, one row per card
 * with its cells in column order, and optional looks by lane name.
 */
export function boardDoc(lanes: readonly string[], cols: readonly Column[], rows: readonly (readonly string[])[] = [], looks: Record<string, LaneLook> = {}): Doc {
  const head: Record<string, string> = {};
  const named = lanesText([...lanes]);
  if (named) head.lanes = named;
  const looked = laneLooksText(looks);
  if (looked) head['lane-looks'] = looked;
  return { head, blocks: [{ k: 'table', cols: [...cols], rows: rows.map((r) => [...r]) }] };
}

/** A new board's text, with no cards. */
export const blankBoard = (lanes: readonly string[] = ENGLISH_LANES, cols: readonly Column[] = boardColumns()): string => write(boardDoc(lanes, cols));

/** A title as the column writes words, on one line. */
const titleCell = (words: string, type: string | undefined) => asWords(flat(words), type);

/** Adds a card at place `at` in a lane, by default the end. Makes the table when the document has none. */
export function addCard(doc: Doc, lane: string, title = '', at?: number, names: ColumnNames = ENGLISH_NAMES): Op[] {
  const v = boardOf(doc);
  const name = flat(lane);
  if (v.at < 0) {
    const cols = boardColumns(names);
    const table: TableBlock = { k: 'table', cols, rows: [[titleCell(title, cols[0].type), laneCell(name)]] };
    return keeping(doc, [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [table] }], addName(named(v), name));
  }
  const b = doc.blocks[v.at] as TableBlock;
  const row = b.cols.map(() => '');
  row[v.laneCol] = laneCell(name);
  if (v.titleCol >= 0) row[v.titleCol] = titleCell(title, b.cols[v.titleCol].type);
  const cards = v.lanes.find((l) => l.name === name)?.cards ?? [];
  const r = rowFor(cards, Math.max(0, Math.min(at ?? cards.length, cards.length)), b.rows.length);
  return keeping(doc, [{ op: 'rows', at: v.at, r, n: 1, rows: [row] }], addName(named(v), name));
}
const addName = (names: string[], name: string) => (!name || names.includes(name) ? names : [...names, name]);

/**
 * The lock after a row moves from `from` to `to`. Each range follows its rows and may split, as in the Spreadsheet's
 * `moveRows`.
 */
function lockAfterMove(lock: Range[], from: number, to: number): Range[] {
  const at = (i: number) => {
    if (i === from) return to;
    const j = i < from ? i : i - 1;
    return j >= to ? j + 1 : j;
  };
  return lock.flatMap((g) => {
    const runs: Range[] = [];
    for (const r of Array.from({ length: g.r1 - g.r0 + 1 }, (_, i) => at(g.r0 + i)).sort((x, y) => x - y)) {
      const last = runs[runs.length - 1];
      if (last && last.r1 === r - 1) last.r1 = r;
      else runs.push({ ...g, r0: r, r1: r });
    }
    return runs;
  });
}

/**
 * Moves a card to place `to` among the other cards of a lane, which is made if it does not exist. Does nothing when
 * the lane cell is locked.
 */
export function moveCard(doc: Doc, row: number, lane: string, to: number): Op[] {
  const v = boardOf(doc);
  const card = v.cards.find((c) => c.row === row);
  if (!card) return [];
  const { lock } = tableAt(doc, v.at)!;
  if (isLocked(lock, row, v.laneCol)) return [];
  const b = doc.blocks[v.at] as TableBlock;
  const name = flat(lane);
  const others = (v.lanes.find((l) => l.name === name)?.cards ?? []).filter((c) => c.row !== row);
  const i = Math.max(0, Math.min(to, others.length));
  // Already there. Return now, so that the row does not pass rows of other lanes.
  if (v.lanes[card.lane].name === name && v.lanes[card.lane].cards.indexOf(card) === i) return [];
  const ops: Op[] = [];
  if (laneName(b.rows[row][v.laneCol]) !== name) ops.push({ op: 'cells', at: v.at, r: row, c: v.laneCol, values: [[laneCell(name)]] });
  // Into an empty lane, the row stays where it is.
  const r = others.length ? rowFor(others, i, b.rows.length, row) : row;
  if (r !== row) {
    // The row to put back, with its new lane.
    const cells = b.rows[row].map((x, c) => (c === v.laneCol && ops.length ? laneCell(name) : x));
    ops.push({ op: 'rows', at: v.at, r: row, n: 1 }, { op: 'rows', at: v.at, r, n: 1, rows: [cells] });
    if (lock.length) {
      // The lock lives in the head, or on the table as `{lock=…}`.
      const value = lockText(lockAfterMove(lock, row, r));
      if (inHead(doc, v.at, 'lock')) ops.push({ op: 'head', key: 'lock', value });
      else {
        const put = applyAll(doc, ops).blocks[v.at] as TableBlock;
        ops.push({ op: 'splice', at: v.at, n: 1, blocks: [{ ...put, a: { ...put.a, kv: { ...put.a?.kv, lock: value } } }] });
      }
    }
  }
  return keeping(doc, ops, addName(named(v), name));
}

/** Removes a card. Its lane stays. */
export function removeCard(doc: Doc, row: number): Op[] {
  const v = boardOf(doc);
  if (!v.cards.some((c) => c.row === row)) return [];
  return keeping(doc, [{ op: 'rows', at: v.at, r: row, n: 1 }], named(v));
}

/** Removes cards, last row first so the indexes stay valid. */
export function removeCards(doc: Doc, rows: number[]): Op[] {
  const v = boardOf(doc);
  const gone = [...new Set(rows)].filter((r) => v.cards.some((c) => c.row === r)).sort((a, b) => b - a);
  return keeping(
    doc,
    gone.map((r): Op => ({ op: 'rows', at: v.at, r, n: 1 })),
    named(v),
  );
}

/** Copies cards, in order, after the last of them. */
export function duplicateCards(doc: Doc, rows: number[]): Op[] {
  const v = boardOf(doc);
  const copied = v.cards.filter((c) => rows.includes(c.row)).map((c) => c.row);
  if (!copied.length) return [];
  const b = doc.blocks[v.at] as TableBlock;
  const sorted = [...copied].sort((a, z) => a - z);
  return [{ op: 'rows', at: v.at, r: sorted[sorted.length - 1] + 1, n: sorted.length, rows: sorted.map((r) => [...b.rows[r]]) }];
}

/** Where a row ends up after operations that insert and remove other rows. */
const through = (row: number, ops: Op[]): number => ops.reduce((r, op) => (op.op !== 'rows' ? r : op.rows ? (r >= op.r ? r + op.n : r) : r >= op.r + op.n ? r - op.n : r), row);

/** Moves cards into a lane at place `to`, in board order. */
export function moveCards(doc: Doc, rows: number[], lane: string, to: number): Op[] {
  const left = boardOf(doc)
    .cards.filter((c) => rows.includes(c.row))
    .map((c) => c.row);
  let now = doc;
  const ops: Op[] = [];
  left.forEach((row, k) => {
    const step = moveCard(now, row, lane, to + k);
    ops.push(...step);
    now = applyAll(now, step);
    for (let j = k + 1; j < left.length; j++) left[j] = through(left[j], step);
  });
  return ops;
}

/**
 * Undoes `moveCard` or `moveCards` with operations that are moves too, for a host that accepts only moves
 * (`carry-only`). Unlike the kernel's `invertAll`, which restores the whole table, this does not repair a formula the
 * move turned into #REF.
 */
export function moveBack(doc: Doc, ops: Op[]): Op[] {
  const at = boardOf(doc).at;
  const back: Op[] = [];
  let now = doc;
  for (const op of ops) {
    const rows = op.op === 'cells' || op.op === 'rows' ? (now.blocks[op.at] as TableBlock).rows : [];
    if (op.op === 'cells')
      back.unshift({ op: 'cells', at: op.at, r: op.r, c: op.c, values: rows.slice(op.r, op.r + op.values.length).map((row, i) => row.slice(op.c, op.c + (op.values[i]?.length ?? 0))) });
    else if (op.op === 'rows')
      back.unshift(op.rows ? { op: 'rows', at: op.at, r: op.r, n: op.n } : { op: 'rows', at: op.at, r: op.r, n: op.n, rows: rows.slice(op.r, op.r + op.n).map((row) => [...row]) });
    else if (op.op === 'head' && op.key !== 'lock') back.unshift({ op: 'head', key: op.key, value: now.head[op.key] });
    // The lock is written once, at the end.
    else if (!(op.op === 'head' || (op.op === 'splice' && op.at === at && op.n === 1))) back.unshift(...invertAll(now, [op]));
    now = applyAll(now, [op]);
  }
  if (!back.length) return back;
  const end = applyAll(now, back);
  const was = doc.blocks[at] as TableBlock;
  const is = end.blocks[at] as TableBlock;
  if (JSON.stringify(was.a) !== JSON.stringify(is.a)) {
    const { a: _, ...bare } = is;
    back.push({ op: 'splice', at, n: 1, blocks: [was.a ? { ...bare, a: was.a } : bare] });
  }
  if (end.head.lock !== doc.head.lock) back.push({ op: 'head', key: 'lock', value: doc.head.lock });
  return back;
}

/** Sets a card's title from plain words. A table with no title column gets one at the start, named `names.title`. */
export function setTitle(doc: Doc, row: number, title: string, names: ColumnNames = ENGLISH_NAMES): Op[] {
  const v = boardOf(doc);
  const card = v.cards.find((c) => c.row === row);
  const words = flat(title);
  if (!card || words === card.title) return [];
  if (v.titleCol >= 0) return [{ op: 'cells', at: v.at, r: row, c: v.titleCol, values: [[titleCell(words, v.cols[v.titleCol].type)]] }];
  const col = column(names.title);
  return [
    { op: 'cols', at: v.at, c: 0, n: 1, cols: [col] },
    { op: 'cells', at: v.at, r: row, c: 0, values: [[titleCell(words, col.type)]] },
  ];
}

/** Sets a card's cells by column. Skips the lane cell, which `moveCard` changes, and locked cells. */
export function setCells(doc: Doc, row: number, values: Record<number, string>): Op[] {
  const v = boardOf(doc);
  if (!v.cards.some((c) => c.row === row)) return [];
  const b = doc.blocks[v.at] as TableBlock;
  return Object.entries(values).flatMap(([k, raw]): Op[] => {
    const c = Number(k);
    const value = c === v.titleCol ? flat(raw) : raw.replace(/\s*\n\s*/g, ' ').trim();
    if (c === v.laneCol || !(c >= 0 && c < b.cols.length) || (b.rows[row][c] ?? '') === value) return [];
    return [{ op: 'cells', at: v.at, r: row, c, values: [[value]] }];
  });
}

/** Renames a lane on its cards and in `lanes:`. Taking another lane's name merges the two. */
export function renameLane(doc: Doc, from: string, to: string): Op[] {
  const v = boardOf(doc);
  const name = flat(to);
  const lane = v.lanes.find((l) => l.name === flat(from));
  if (!lane || !name || name === lane.name) return [];
  const want = named(v)
    .map((n) => (n === lane.name ? name : n))
    .filter((n, i, all) => all.indexOf(n) === i);
  const cells = lane.cards.map((c): Op => ({ op: 'cells', at: v.at, r: c.row, c: v.laneCol, values: [[laneCell(name)]] }));
  // The lane with no name is not in `lanes:`.
  if (!lane.name) return cells;
  const head: Op[] = lanesOf(doc.head.lanes).includes(lane.name) ? [{ op: 'head', key: 'lanes', value: lanesText(want) }] : [];
  // The look goes with the lane, unless the lane it joins has one.
  const looks: Op[] = v.looks[lane.name] ? [{ op: 'head', key: 'lane-looks', value: laneLooksText(lookRenamed(v.looks, lane.name, name)) }] : [];
  return keeping(doc, [...head, ...looks, ...cells], want);
}
/** Moves a look from one name to another. If `to` already has a look, `from`'s is dropped. */
function lookRenamed(looks: Record<string, LaneLook>, from: string, to: string): Record<string, LaneLook> {
  return Object.fromEntries(Object.entries(looks).flatMap(([k, l]) => (k !== from ? [[k, l]] : looks[to] ? [] : [[to, l]])));
}

/** Replaces a lane's look. Null or a plain look removes its entry. */
export function setLaneLook(doc: Doc, name: string, look: LaneLook | null): Op[] {
  const v = boardOf(doc);
  const n = flat(name);
  if (!n || !v.lanes.some((l) => l.name === n)) return [];
  const next = look ?? {};
  const looks: Record<string, LaneLook> = {};
  let seen = false;
  for (const [k, l] of Object.entries(v.looks)) {
    if (k !== n) looks[k] = l;
    else if (((seen = true), !plainLook(next))) looks[k] = next;
  }
  if (!seen && !plainLook(next)) looks[n] = next;
  const value = laneLooksText(looks);
  return value === laneLooksText(v.looks) ? [] : [{ op: 'head', key: 'lane-looks', value }];
}

/** Adds an empty lane at place `at`, by default the end. */
export function addLane(doc: Doc, name: string, at?: number): Op[] {
  const v = boardOf(doc);
  const n = flat(name);
  const names = named(v);
  if (!n || names.includes(n)) return [];
  const want = [...names];
  want.splice(Math.max(0, Math.min(at ?? want.length, want.length)), 0, n);
  return [{ op: 'head', key: 'lanes', value: lanesText(want) }];
}

/** Moves a lane to place `to`. */
export function moveLane(doc: Doc, name: string, to: number): Op[] {
  const names = named(boardOf(doc));
  const i = names.indexOf(flat(name));
  if (i < 0) return [];
  const want = names.filter((_, k) => k !== i);
  want.splice(Math.max(0, Math.min(to, want.length)), 0, names[i]);
  return same(want, names) ? [] : [{ op: 'head', key: 'lanes', value: lanesText(want) }];
}

/** Removes a lane with its cards. */
export function removeLane(doc: Doc, name: string): Op[] {
  const v = boardOf(doc);
  const lane = v.lanes.find((l) => l.name === flat(name));
  if (!lane) return [];
  const want = named(v).filter((n) => n !== lane.name);
  const rows = lane.cards.map((c) => c.row).sort((a, b) => b - a);
  const ops: Op[] = rows.map((r) => ({ op: 'rows', at: v.at, r, n: 1 }));
  if (v.looks[lane.name]) ops.unshift({ op: 'head', key: 'lane-looks', value: laneLooksText(Object.fromEntries(Object.entries(v.looks).filter(([k]) => k !== lane.name))) });
  if (lanesOf(doc.head.lanes).includes(lane.name)) ops.unshift({ op: 'head', key: 'lanes', value: lanesText(want) });
  return keeping(doc, ops, want);
}

/**
 * Pastes cards into a lane. From a table, cells go to the board's columns by name, and the title falls back to the
 * pasted table's own title column. From other text, each line is a card. Returns the number of cards too.
 */
export function pasteCards(doc: Doc, lane: string, at: number, text: string, names: ColumnNames = ENGLISH_NAMES): { ops: Op[]; n: number } {
  const v = boardOf(doc);
  const got = parse(text);
  const src = got.blocks.find((b): b is TableBlock => b.k === 'table');
  // Read the pasted table as a board, to find its title column.
  const from = src ? boardOf({ head: got.head, blocks: [src] }) : null;
  const shownTitle = (r: number) => from?.cards.find((c) => c.row === r)?.title ?? '';
  const titles = src
    ? src.rows.map((_, r) => shownTitle(r))
    : got.blocks
        .flatMap((b) => ('runs' in b ? b.runs.map((r) => r.t).join('') : '').split('\n'))
        .map(flat)
        .filter(Boolean);
  if (!titles.length) return { ops: [], n: 0 };
  const name = flat(lane);
  if (v.at < 0) {
    const cols = boardColumns(names);
    const rows = titles.map((x) => [titleCell(x, cols[0].type), laneCell(name)]);
    const table: TableBlock = { k: 'table', cols, rows };
    return { ops: keeping(doc, [{ op: 'splice', at: doc.blocks.length, n: 0, blocks: [table] }], addName(named(v), name)), n: rows.length };
  }
  const b = doc.blocks[v.at] as TableBlock;
  const title = (x: string) => (v.titleCol >= 0 ? titleCell(x, b.cols[v.titleCol].type) : '');
  const rows = src
    ? src.rows.map((cells, r) =>
        b.cols.map((c, i) => {
          if (i === v.laneCol) return laneCell(name);
          const k = src.cols.findIndex((s) => s.name.toLowerCase() === c.name.toLowerCase());
          if (k >= 0) return cells[k] ?? '';
          return i === v.titleCol ? title(titles[r]) : '';
        }),
      )
    : titles.map((x) => b.cols.map((_, i) => (i === v.laneCol ? laneCell(name) : i === v.titleCol ? title(x) : '')));
  if (!rows.length) return { ops: [], n: 0 };
  const cards = v.lanes.find((l) => l.name === name)?.cards ?? [];
  const r = rowFor(cards, Math.max(0, Math.min(at, cards.length)), b.rows.length);
  return { ops: keeping(doc, [{ op: 'rows', at: v.at, r, n: rows.length, rows }], addName(named(v), name)), n: rows.length };
}

/** The chosen cards as a table with the board's columns, for the clipboard. */
export function cardsTable(doc: Doc, rows: number[]): TableBlock {
  const v = boardOf(doc);
  const b = doc.blocks[v.at] as TableBlock;
  return { k: 'table', cols: v.cols, rows: rows.map((r) => [...b.rows[r]]) };
}

/**
 * How a card shows a field: `line` is under the title (one per card), `money` is added up under the lane's name,
 * `person` is shown as initials, `badge` is a small chip, and `text` is a name and value.
 */
export type CardFieldAs = 'line' | 'text' | 'money' | 'date' | 'person' | 'badge';
/** A field to show: a column, by name (any case) or index, and how. Without `as`, the column's type decides. */
export interface CardField {
  column: string | number;
  as?: CardFieldAs;
}
/** A `CardField` with its column found. */
export interface ShownField {
  col: number;
  as: CardFieldAs;
}
/** Column names that mean a person. */
const PERSON = /^(owner|owners|assignee|assigned( to)?|author|person|people|who|rep|sales ?rep|account owner|contact|lead|manager|reviewer|editor)$/i;
/** The most fields a card shows by default, besides its line. */
export const CARD_FIELDS = 4;

/** The default way to show a column. */
export function fieldAs(col: Column): CardFieldAs {
  if (col.type === 'money') return 'money';
  if (col.type === 'date') return 'date';
  if (col.type === 'number' || col.type === 'percent' || col.type === 'check' || col.type === 'option') return 'badge';
  return PERSON.test(col.name.trim()) ? 'person' : 'text';
}

/**
 * The fields a card shows. `given` is the host's list; unknown columns, the lane and the title are dropped, and a
 * second `line` becomes text. Without it, the first column of words that does not hold a person is the line, and up
 * to CARD_FIELDS others follow.
 */
export function cardFieldsOf(v: Pick<BoardView, 'cols' | 'laneCol' | 'titleCol'>, given?: readonly CardField[] | null): ShownField[] {
  const free = (c: number) => c >= 0 && c < v.cols.length && c !== v.laneCol && c !== v.titleCol;
  let line = false;
  const once = (as: CardFieldAs): CardFieldAs => (as === 'line' ? (line ? 'text' : ((line = true), 'line')) : as);
  if (given) {
    const seen = new Set<number>();
    return given.flatMap((f): ShownField[] => {
      const col = typeof f.column === 'number' ? f.column : v.cols.findIndex((c) => c.name.trim().toLowerCase() === String(f.column).trim().toLowerCase());
      if (!free(col) || seen.has(col)) return [];
      seen.add(col);
      return [{ col, as: once(f.as ?? fieldAs(v.cols[col])) }];
    });
  }
  const out: ShownField[] = [];
  v.cols.forEach((c, col) => {
    if (!free(col)) return;
    const as = fieldAs(c);
    if (as === 'text' && !line && (c.type === 'text' || c.type === 'rich' || !c.type)) out.push({ col, as: once('line') });
    else if (out.filter((f) => f.as !== 'line').length < CARD_FIELDS) out.push({ col, as });
  });
  return out;
}

/** The money column that lanes add up, or -1. */
export const moneyColumn = (v: Pick<BoardView, 'cols' | 'laneCol' | 'titleCol'>): number => v.cols.findIndex((c, i) => c.type === 'money' && i !== v.laneCol);

/** The total of a lane's column. Cells that are not numbers are skipped. */
export function laneSum(v: BoardView, lane: number, col: number): number {
  return (v.lanes[lane]?.cards ?? []).reduce((sum, c) => {
    const x = c.values[col];
    return typeof x === 'number' && isFinite(x) ? sum + x : sum;
  }, 0);
}

/**
 * Changes one cell as a table of the same cards would report it (`<to-table>`'s `rowchange`): the lane's cell moves
 * the card, the title's is words, and any other is written as given.
 */
export function setCell(doc: Doc, row: number, col: number, value: string, names: ColumnNames = ENGLISH_NAMES): Op[] {
  const v = boardOf(doc);
  const card = v.cards.find((c) => c.row === row);
  if (!card) return [];
  if (col === v.laneCol) {
    const name = flat(value);
    if (name === v.lanes[card.lane].name) return [];
    const others = (v.lanes.find((l) => l.name === name)?.cards ?? []).filter((c) => c.row !== row);
    return moveCard(doc, row, name, others.length);
  }
  if (col === v.titleCol) return setTitle(doc, row, value, names);
  return setCells(doc, row, { [col]: value });
}
