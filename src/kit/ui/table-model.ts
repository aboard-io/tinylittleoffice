/**
 * The model of <to-table> (kit/ui/table.ts), without a DOM: column types, how a value is shown, sorted, searched and
 * parsed. test/table.test.ts tests it in Node.
 *
 * It shares the Spreadsheet's rules: numbers and money are written by the kernel's formatCell and formatMoney,
 * amounts are read by parseLiteral, and text is sorted by compareCells. Dates are written in the page's language
 * (kit/core/dates.ts). Search ignores case and accents (kit/share/search.ts).
 */
import { compareCells, formatCell, formatMoney, parseLiteral } from '../../doc/index.ts';
import { dateWords, type DateWords } from '../core/dates.ts';
import { language } from '../core/i18n.ts';
import { fold, termsOf } from '../share/search.ts';

/**
 * What a column's cells hold:
 * - number, money: a number. `currency` applies to money.
 * - date: a day ("2027-03-01", a Date or a time in ms). datetime: a date and time.
 * - boolean: drawn as a checkbox.
 * - enum: one of the column's `options`, drawn in its color.
 * - link, person: `{ label, href }`, or text with the column's `href`. Without an address, a tap fires "cellpick".
 * - record: another of the host's records, `{ id, label, href? }`, drawn as a link and chosen with `search(q,
 *   signal)`.
 * - tags: a list of strings.
 * - custom: whatever `render` draws.
 */
export type ColumnType = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'boolean' | 'enum' | 'link' | 'person' | 'record' | 'tags' | 'custom';

/** An option of an enum column: the value a row holds, the words shown (the value by default) and any CSS color. */
export interface EnumOption {
  value: string;
  label?: string;
  color?: string;
}

/** A link's or a person's cell: its words, and where it opens. */
export interface LinkValue {
  label: string;
  href?: string;
}

/** A record column's cell: the record's id, its words, and where it opens. */
export interface RecordValue {
  id: string | number;
  label: string;
  href?: string;
}

/** A record found by a column's search. `detail` is a second line, such as a company's domain. */
export interface RecordOption extends RecordValue {
  detail?: string;
}

/** Finds the records for the words typed ('' when the picker opens). `signal` is aborted when newer words replace them. */
export type RecordSearch = (q: string, signal: AbortSignal) => Promise<RecordOption[]>;

/** A row: its id, which events use, and its fields, which the columns read. */
export interface TableRow {
  id: string | number;
  [key: string]: unknown;
}

/** A column. Only `key` and `label` are required; the default type is text. */
export interface TableColumn<R extends TableRow = TableRow> {
  /** The row's field to show, and the column's name in events. */
  key: string;
  /** The column's heading. */
  label: string;
  type?: ColumnType;
  /** Reads the value from a row, if it is not `row[key]`. */
  value?: (row: R) => unknown;
  /** Money: a currency code ("USD"), written as the browser writes it, or a symbol. "$" is the default. */
  currency?: string;
  /** Number and money: a fixed number of decimals (0 gives "$12,000"). By default money has two and a number its own. */
  decimals?: number;
  /** Enum: the options, in sorting order. */
  options?: EnumOption[];
  /** Link, person and record: where a cell opens, if its value has no address. */
  href?: (row: R) => string | undefined;
  /** Record: finds the records that the picker offers. */
  search?: RecordSearch;
  /** Whether cells can be edited, or a function that decides for each row. */
  editable?: boolean | ((row: R) => boolean);
  /** Hidden until the person shows it from the Columns menu, or the page sets the table's `hiddenColumns`. */
  hidden?: boolean;
  /** Whether a click on the heading sorts. True by default. */
  sortable?: boolean;
  /** The width as a CSS grid track ("12rem", "minmax(8rem, 1fr)"). The default depends on the type. "max-content" is the same as `fit`. */
  width?: string;
  /** As wide as the widest cell of all rows and the heading, between `min` (the type's by default) and `max` (24), in rem. */
  fit?: boolean | { min?: number; max?: number };
  /** Wraps the words, so rows have different heights. */
  wrap?: boolean;
  /** Draws the cell (a Lit template, a node or text). Any type may have one. */
  render?: (value: unknown, row: R) => unknown;
  /** Compares two values, if their text does not give the order. */
  compare?: (a: unknown, b: unknown) => number;
  /** The cell's text for search, sorting and a screen reader. The default is the value as text. */
  text?: (value: unknown, row: R) => string;
}

/** One column of a sort and its direction. A table's sort is a list of these, the main one first. */
export interface SortBy {
  key: string;
  dir: 'asc' | 'desc';
}

/** A column's type. The default is text. */
export const typeOf = (col: { type?: ColumnType }): ColumnType => col.type ?? 'text';

/** Whether a row's cell can be edited. */
export const canEdit = <R extends TableRow>(col: TableColumn<R>, row: R): boolean => (typeof col.editable === 'function' ? col.editable(row) : !!col.editable);

/** Whether a column is as wide as its widest cell. */
export const fits = (col: { fit?: TableColumn['fit']; width?: string }): boolean => !!col.fit || col.width === 'max-content' || col.width === 'fit-content';

/** A row's value in a column. */
export const valueOf = <R extends TableRow>(col: TableColumn<R>, row: R): unknown => (col.value ? col.value(row) : row[col.key]);

/** Whether a cell is empty: null, undefined, blank text, an empty list or NaN. */
export const isEmpty = (v: unknown): boolean => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v));

/** A day or a date and time in ms, and whether it is only a day, which counts from midnight UTC. Null for anything else. */
export function timeOf(v: unknown): { ms: number; day: boolean } | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : { ms: v.getTime(), day: false };
  if (typeof v === 'number') return Number.isFinite(v) ? { ms: v, day: false } : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (day) return { ms: Date.UTC(+day[1], +day[2] - 1, +day[3]), day: true };
  const ms = Date.parse(v);
  return Number.isNaN(ms) ? null : { ms, day: false };
}

/** The number in a cell. Text is read as the Spreadsheet reads it ("$1,200"). */
function numberOf(v: unknown, type: 'number' | 'money'): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const n = parseLiteral(v, type);
  return typeof n === 'number' ? n : null;
}

/** A link's or a person's words and address. */
export function linkOf<R extends TableRow>(col: TableColumn<R>, row: R, v = valueOf(col, row)): LinkValue {
  const own = v && typeof v === 'object' && 'label' in v ? (v as LinkValue) : { label: v === null || v === undefined ? '' : String(v) };
  return { label: own.label, href: own.href ?? col.href?.(row) };
}

/** A record cell's id, words and address, or null when it is empty. */
export function recordOf<R extends TableRow>(col: TableColumn<R>, row: R, v = valueOf(col, row)): RecordValue | null {
  if (isEmpty(v)) return null;
  if (v && typeof v === 'object' && 'id' in v) {
    const r = v as RecordValue;
    return { id: r.id, label: r.label ?? String(r.id), href: r.href ?? col.href?.(row) };
  }
  return { id: v as string | number, label: String(v), href: col.href?.(row) };
}

/** An amount with exactly `decimals` places. A currency code is written as the browser writes it, and a symbol as formatMoney does. */
export function moneyWords(v: number, currency = '$', decimals?: number): string {
  if (decimals === undefined) return formatMoney(v, currency);
  const d = Math.max(0, Math.min(20, Math.round(decimals)));
  if (/^[A-Z]{3}$/.test(currency))
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
    } catch {
      // The browser does not know this currency, so write it as a symbol.
    }
  return (v < 0 ? '-' : '') + currency + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** An enum column's option for a value. A value that is not listed gets an option of its own. */
export const optionOf = (col: { options?: EnumOption[] }, v: unknown): EnumOption => col.options?.find((o) => o.value === v) ?? { value: String(v ?? '') };

/** Formatters by language and options. Intl is slow to build one, and a long table writes thousands of dates. */
const formatters = new Map<string, DateWords>();
function dateFormat(opts: Intl.DateTimeFormatOptions, lang = language()): DateWords {
  const key = `${lang}|${JSON.stringify(opts)}`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = dateWords(opts, lang)));
  return f;
}

/**
 * A date in the page's language ("Mar 1, 2027"), with the time if `withTime`. `short` is a table cell's form, with a
 * short month and a two-digit year ("8 Nov 26"). In English the short form is day first, from en-GB.
 */
export function dateText(v: unknown, withTime: boolean, short = false): string {
  const at = timeOf(v);
  if (!at) return v === null || v === undefined ? '' : String(v);
  const moment = withTime && !at.day;
  const zone = at.day ? { timeZone: 'UTC' } : {};
  if (short) {
    const lang = language();
    const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: '2-digit', ...(moment ? { hour: '2-digit', minute: '2-digit' } : zone) };
    const english = /^en\b/.test(lang) || !lang;
    const words = dateFormat(opts, english ? 'en-GB' : lang).format(at.ms);
    // en-GB writes September with four letters and every other month with three.
    return english ? words.replace(/\bSept\b/, 'Sep') : words;
  }
  const opts: Intl.DateTimeFormatOptions = moment ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium', ...zone };
  return dateFormat(opts).format(at.ms);
}

/** A cell's text, as shown, searched and read aloud. A ticked checkbox is the column's name, so a search finds it, and an unticked one is empty. */
export function cellWords<R extends TableRow>(col: TableColumn<R>, row: R, v = valueOf(col, row)): string {
  if (col.text) return col.text(v, row);
  if (isEmpty(v)) return '';
  switch (typeOf(col)) {
    case 'number': {
      const n = numberOf(v, 'number');
      if (n === null) return String(v);
      if (col.decimals === undefined) return formatCell(n, 'number');
      const d = Math.max(0, Math.min(20, Math.round(col.decimals)));
      return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    }
    case 'money': {
      const n = numberOf(v, 'money');
      return n === null ? String(v) : moneyWords(n, col.currency || '$', col.decimals);
    }
    case 'date':
      return dateText(v, false, true);
    case 'datetime':
      return dateText(v, true, true);
    case 'boolean':
      return v ? col.label : '';
    case 'enum': {
      const o = optionOf(col, v);
      return o.label ?? o.value;
    }
    case 'link':
    case 'person':
      return linkOf(col, row, v).label;
    case 'record':
      return recordOf(col, row, v)?.label ?? '';
    case 'tags':
      return Array.isArray(v) ? v.map(String).join(', ') : String(v);
    default:
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}

/** What a cell sorts by: a number (amounts, times, checkboxes, an option's position) or text. Null for an empty cell, which goes last. */
export function sortKey<R extends TableRow>(col: TableColumn<R>, row: R): number | string | null {
  const v = valueOf(col, row);
  if (isEmpty(v)) return null;
  switch (typeOf(col)) {
    case 'number':
    case 'money':
      return numberOf(v, typeOf(col) as 'number' | 'money') ?? cellWords(col, row, v);
    case 'date':
    case 'datetime':
      return timeOf(v)?.ms ?? cellWords(col, row, v);
    case 'boolean':
      return v ? 1 : 0;
    case 'enum': {
      const at = col.options?.findIndex((o) => o.value === v) ?? -1;
      return at < 0 ? (col.options?.length ?? 0) : at;
    }
    default:
      return cellWords(col, row, v);
  }
}

/** Compares two keys. Numbers come before text, and text is compared by compareCells. */
function compareKeys(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  return compareCells(a, b);
}

/** The rows sorted by each column in turn, as a new list. The sort is stable. Empty cells are last in both directions. Unknown columns are ignored. */
export function sortRows<R extends TableRow>(rows: readonly R[], cols: readonly TableColumn<R>[], sort: readonly SortBy[]): R[] {
  const by = sort.flatMap((s) => {
    const col = cols.find((c) => c.key === s.key);
    return col ? [{ col, sign: s.dir === 'desc' ? -1 : 1 }] : [];
  });
  if (!by.length) return rows.slice();
  // Each key is worked out once per row, not once per comparison.
  const keyed = rows.map((row, i) => ({ row, i, keys: by.map(({ col }) => (col.compare ? valueOf(col, row) : sortKey(col, row))) }));
  keyed.sort((x, y) => {
    for (let k = 0; k < by.length; k++) {
      const { col, sign } = by[k];
      const a = x.keys[k],
        b = y.keys[k];
      const ea = col.compare ? isEmpty(a) : a === null,
        eb = col.compare ? isEmpty(b) : b === null;
      if (ea || eb) {
        if (ea !== eb) return ea ? 1 : -1;
        continue;
      }
      const d = col.compare ? col.compare(a, b) : compareKeys(a as number | string, b as number | string);
      if (d) return sign * d;
    }
    return x.i - y.i;
  });
  return keyed.map((k) => k.row);
}

/**
 * The sort after a click on a heading: ascending, then descending, then none. With `add` (Shift) the other columns
 * stay in the sort. Otherwise the clicked column replaces them.
 */
export function nextSort(sort: readonly SortBy[], key: string, add = false): SortBy[] {
  const at = sort.findIndex((s) => s.key === key);
  const had = at >= 0 ? sort[at] : null;
  if (!add) {
    if (!had || sort.length > 1) return [{ key, dir: had && sort.length === 1 && had.dir === 'asc' ? 'desc' : 'asc' }];
    return had.dir === 'asc' ? [{ key, dir: 'desc' }] : [];
  }
  if (!had) return [...sort, { key, dir: 'asc' }];
  return had.dir === 'asc' ? sort.map((s, i) => (i === at ? { key, dir: 'desc' as const } : s)) : sort.filter((_, i) => i !== at);
}

/**
 * The rows that have every word of `query` in the columns given, in any order. "Words in quotes" match as a phrase.
 * `kept` caches each row's folded text between searches of the same columns.
 */
export function searchRows<R extends TableRow>(rows: readonly R[], cols: readonly TableColumn<R>[], query: string, kept?: WeakMap<R, string>): R[] {
  const terms = termsOf(query);
  if (!terms.length) return rows.slice();
  return rows.filter((row) => {
    let words = kept?.get(row);
    if (words === undefined) {
      words = fold(cols.map((c) => cellWords(c, row)).join('\n'));
      kept?.set(row, words);
    }
    return terms.every((t) => words.includes(t));
  });
}

/** A cell's value as its editor shows it: an amount as plain digits, a day in the date field's format, tags separated by commas. */
export function inputOf<R extends TableRow>(col: TableColumn<R>, row: R): string {
  const v = valueOf(col, row);
  if (isEmpty(v)) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  switch (typeOf(col)) {
    case 'number':
    case 'money': {
      const n = numberOf(v, typeOf(col) as 'number' | 'money');
      return n === null ? String(v) : String(n);
    }
    case 'date': {
      const at = timeOf(v);
      if (!at) return String(v);
      const d = new Date(at.ms);
      return at.day ? d.toISOString().slice(0, 10) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    case 'datetime': {
      const at = timeOf(v);
      if (!at) return String(v);
      const d = new Date(at.ms);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    case 'enum':
      return String(v);
    case 'tags':
      return Array.isArray(v) ? v.join(', ') : String(v);
    default:
      return cellWords(col, row, v);
  }
}

/**
 * What was typed in a cell, as the row would hold it. Undefined when the type cannot read it, and null when it is
 * empty. Amounts are read as in the Spreadsheet ("$1,200", "1200 GBP").
 */
export function parseInput(col: { type?: ColumnType }, raw: string): unknown {
  const s = raw.trim();
  switch (typeOf(col)) {
    case 'number':
    case 'money': {
      if (!s) return null;
      const n = parseLiteral(s, typeOf(col));
      return typeof n === 'number' ? n : undefined;
    }
    case 'date':
      if (!s) return null;
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
    case 'datetime':
      if (!s) return null;
      return Number.isNaN(Date.parse(s)) ? undefined : s;
    case 'tags':
      return s
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean);
    case 'boolean':
      return /^(true|1|yes|x)$/i.test(s);
    default:
      return raw;
  }
}

/** Whether two values are the same in a cell, so an edit that changes nothing fires no event. */
export const sameValue = (a: unknown, b: unknown): boolean => a === b || (isEmpty(a) && isEmpty(b)) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]));

/** A column's least width in rem, and its grid track. */
export function trackOf(col: { type?: ColumnType; width?: string; fit?: TableColumn['fit'] }): { min: number; track: string } {
  if (col.width && !fits(col)) return { min: Number(/(\d+(?:\.\d+)?)r?em/.exec(col.width)?.[1] ?? 8), track: col.width };
  const [min, fr] = (
    {
      text: [10, 2],
      link: [10, 2],
      person: [10, 2],
      record: [10, 2],
      tags: [10, 2],
      custom: [10, 2],
      number: [7, 1],
      money: [7, 1],
      date: [8, 1],
      datetime: [11, 1],
      enum: [8, 1],
      boolean: [5, 0],
    } as Record<ColumnType, [number, number]>
  )[typeOf(col)];
  return { min, track: fr ? `minmax(${min}rem, ${fr}fr)` : `${min}rem` };
}
