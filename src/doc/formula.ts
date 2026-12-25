/**
 * The formula engine, over any table block of any document, so a table in a text or on a slide works as in a sheet. A
 * cell starting with "=" is a formula: + - * / ^ %, & (joins words), comparisons (= <> < > <= >=, giving 1 or 0; words
 * in any case), parentheses, unary minus, cells (A1), ranges (A1:A5), "words" (a quote inside them doubled) and the
 * functions in FUNCTIONS. A "$" in a reference only matters when the formula is copied (table.ts). A column typed `name`
 * names, with each of its cells, the cell to its right: `=visitors * signup_rate`. A space in a name is written "_" and
 * case is ignored.
 *
 * Dates are day numbers in the spreadsheet 1900 system, so subtracting two gives days and adding 30 gives a later
 * date. A date column shows them as dates.
 */
import type { ColType, Doc } from './model.ts';
import { writeInline } from './tlo.ts';
import { bareNumber, dayToYmd, firstTable, mapRefs, namedCells, rangeOf, refToRC, shiftFormula, tableAt, usedSize, ymdString, ymdToDay, type Table } from './table.ts';

/** Every function: its name, example arguments, and what it does. */
export const FUNCTIONS: [string, string, string][] = [
  ['SUM', 'A1:A5', 'Add up'],
  ['AVG', 'A1:A5', 'Average'],
  ['MIN', 'A1:A5', 'Smallest'],
  ['MAX', 'A1:A5', 'Largest'],
  ['COUNT', 'A1:A5', 'How many numbers'],
  ['SUMIF', 'B1:B9, "Run", C1:C9', 'Add up where the words match'],
  ['COUNTIF', 'B1:B9, "Run"', 'How many match'],
  ['XLOOKUP', '"Run", B1:B9, C1:C9', 'Find words or a number in one range, give the cell beside it in another'],
  ['VLOOKUP', '"Run", B1:D9, 3', 'Find words or a number in the first column, give the cell in the third'],
  ['MEDIAN', 'A1:A5', 'Middle value'],
  ['PRODUCT', 'A1:A5', 'Multiply together'],
  ['IF', 'A1>0, B1, C1', 'One thing or another'],
  ['IFERROR', 'A1/B1, 0', 'Something else where it is an error'],
  ['AND', 'A1>0, B1>0', 'All true'],
  ['OR', 'A1>0, B1>0', 'Any true'],
  ['NOT', 'A1>0', 'Opposite'],
  ['ROUND', 'A1, 2', 'Round to places'],
  ['ROUNDUP', 'A1, 0', 'Round away from zero'],
  ['ROUNDDOWN', 'A1, 0', 'Round toward zero'],
  ['INT', 'A1', 'Whole part'],
  ['ABS', 'A1', 'Drop the sign'],
  ['SQRT', 'A1', 'Square root'],
  ['MOD', 'A1, 3', 'Remainder'],
  ['NPV', '0.08, B1:B5', 'Value today of future cash'],
  ['IRR', 'A1:A5', 'Rate of return of cash flows'],
  ['PMT', '0.05/12, 60, 20000', 'Loan payment per period'],
  ['FV', '0.05, 10, -100', 'Future value of saving'],
  ['PV', '0.05, 10, -100', 'Present value of payments'],
  ['TODAY', '', "Today's date"],
  ['DATE', '2027, 3, 1', 'A date from year, month, day'],
  ['DAYS', 'B1, A1', 'Days from one date to another'],
  ['EDATE', 'A1, 3', 'The date some months later'],
  ['WORKDAYS', 'A1, B1', 'Weekdays from one date to another'],
  ['YEAR', 'A1', 'Year of a date'],
  ['MONTH', 'A1', 'Month of a date'],
  ['DAY', 'A1', 'Day of the month'],
  ['WEEKDAY', 'A1', 'Day of the week, 1 = Sunday'],
];

/** The most arguments a function takes, where there is a limit. More give #VALUE. */
const MOST: Record<string, number> = {
  ...{ TODAY: 0, ABS: 1, DAY: 1, INT: 1, MONTH: 1, NOT: 1, SQRT: 1, YEAR: 1 },
  ...{ COUNTIF: 2, DAYS: 2, EDATE: 2, IFERROR: 2, IRR: 2, MOD: 2, ROUND: 2, ROUNDDOWN: 2, ROUNDUP: 2, WEEKDAY: 2 },
  ...{ DATE: 3, IF: 3, SUMIF: 3, WORKDAYS: 3, VLOOKUP: 4, FV: 5, PMT: 5, PV: 5, XLOOKUP: 5 },
};

/** The types a sheet's column may have, which decide how its cells are read and shown. */
export const COLUMN_TYPES: { id: ColType; name: string; hint: string }[] = [
  { id: 'text', name: 'Text', hint: 'Shown as typed' },
  { id: 'number', name: 'Number', hint: '1,234.5' },
  { id: 'money', name: 'Money', hint: '$1,234.50' },
  { id: 'percent', name: 'Percent', hint: '12.5%' },
  { id: 'date', name: 'Date', hint: '2027-03-01' },
  { id: 'url', name: 'Link', hint: 'Opens when clicked' },
  { id: 'check', name: 'Checkbox', hint: '☑ or ☐' },
  { id: 'rich', name: 'Rich text', hint: 'Bold, italic and links' },
  { id: 'option', name: 'Option', hint: 'One of the words the column already holds, or a new one' },
  { id: 'name', name: 'Name', hint: 'Names the cell to its right' },
];

/** Days from the spreadsheet epoch (30 December 1899) to 1 January 1970. */
const EPOCH_SERIAL = 25569;
/** A civil date as a spreadsheet day number. */
export const dateToSerial = (y: number, m: number, d: number): number => ymdToDay(y, m, d) + EPOCH_SERIAL;
const serialToDate = (serial: number) => dayToYmd(Math.floor(serial) - EPOCH_SERIAL);
/** Today as a spreadsheet day number. */
export const todaySerial = (): number => {
  const n = new Date();
  return dateToSerial(n.getFullYear(), n.getMonth() + 1, n.getDate());
};
/** A day number as "2027-03-01", or the number itself outside the years 1 to 9999. */
export const serialToIso = (serial: number): string => {
  const { y, m, d } = serialToDate(serial);
  return y >= 1 && y <= 9999 ? ymdString(y, m, d) : formatValue(serial);
};

/** A cell's value: a number, words, an error code starting with #, or null when empty. */
export type CellValue = number | string | null;
/** An evaluated table: a value for each cell of each row, and the cell each name points to. */
export interface Evaluated {
  values: CellValue[][];
  named: Map<string, [number, number]>;
}

/** Whether a value is one of the engine's error codes, not words that happen to start with "#". */
export const isError = (v: unknown): v is string => typeof v === 'string' && /^#(REF|N\/A|NAME|VALUE|DIV\/0|NUM|CIRC|ERR)$/.test(v);

type Tok =
  | { t: 'num'; v: number }
  | { t: 'err'; v: string }
  | { t: 'str'; v: string }
  | { t: 'name'; v: string }
  | { t: 'ref'; v: string }
  | { t: 'range'; v: [string, string] }
  | { t: 'fn'; v: string }
  | { t: 'op'; v: string };

type Node =
  | { k: 'num'; v: number }
  | { k: 'err'; v: string }
  | { k: 'str'; v: string }
  | { k: 'name'; v: string }
  | { k: 'ref'; v: string }
  | { k: 'range'; v: [string, string] }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: string; a: Node; b: Node }
  | { k: 'call'; fn: string; args: Node[] };

class FormulaError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

/** What each operator does to two numbers. Comparisons give 1 or 0. */
const BINARY: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '^': (a, b) => Math.pow(a, b),
  '=': (a, b) => +(a === b),
  '<>': (a, b) => +(a !== b),
  '<': (a, b) => +(a < b),
  '>': (a, b) => +(a > b),
  '<=': (a, b) => +(a <= b),
  '>=': (a, b) => +(a >= b),
};

/**
 * Which of two values comes first, below 0 the left one: numbers before words, words in any case and without the
 * spaces round them. An empty cell is no words beside words, and 0 beside a number.
 */
function order(x: CellValue, y: CellValue): number {
  const key = (v: CellValue, other: CellValue) => (typeof v === 'string' ? v.trim().toLowerCase() : (v ?? (typeof other === 'string' ? '' : 0)));
  const [a, b] = [key(x, y), key(y, x)];
  return typeof a === typeof b ? +(a > b) - +(a < b) : typeof a === 'number' ? -1 : 1;
}

/** A cell, or a range of them, as a formula writes one: a "$" may stand before each column and row. */
const REF = /^(\$?[a-z]{1,2}\$?\d+)(?![a-z0-9_$])(?::(\$?[a-z]{1,2}\$?\d+))?/i;

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^\d*\.?\d+(e[+-]?\d+)?|^\d+\.?/i.exec(src.slice(i));
      if (!m) throw new FormulaError('#ERR');
      toks.push({ t: 'num', v: parseFloat(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === '"') {
      const m = /^"((?:[^"]|"")*)"/.exec(src.slice(i));
      if (!m) throw new FormulaError('#ERR');
      toks.push({ t: 'str', v: m[1].replace(/""/g, '"') });
      i += m[0].length;
      continue;
    }
    const ref = REF.exec(src.slice(i));
    if (ref) {
      const [a, b] = ref.slice(1).map((x) => x?.replace(/\$/g, '').toUpperCase());
      toks.push(b ? { t: 'range', v: [a, b] } : { t: 'ref', v: a });
      i += ref[0].length;
      continue;
    }
    // What a reference became when its cell was taken out.
    if (src.startsWith('#REF', i)) {
      toks.push({ t: 'err', v: '#REF' });
      i += 4;
      continue;
    }
    if (/[a-z_]/i.test(c)) {
      const m = /^[a-z_][a-z0-9_]*/i.exec(src.slice(i))!;
      const word = m[0].toUpperCase();
      i += m[0].length;
      if (/^\s*\(/.test(src.slice(i))) toks.push({ t: 'fn', v: word });
      // A word that is not a cell or a function call is a name.
      else toks.push({ t: 'name', v: word });
      continue;
    }
    if (c === '<' || c === '>' || c === '=') {
      const two = src.slice(i, i + 2);
      const op = two === '<=' || two === '>=' || two === '<>' ? two : c;
      toks.push({ t: 'op', v: op });
      i += op.length;
      continue;
    }
    if ('+-*/^%(),&'.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new FormulaError('#ERR');
  }
  return toks;
}

function parseFormula(toks: Tok[]): Node {
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v: string) => peek()?.t === 'op' && peek().v === v;

  function primary(): Node {
    const t = next();
    if (!t) throw new FormulaError('#ERR');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'err') return { k: 'err', v: t.v };
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'name') return { k: 'name', v: t.v };
    if (t.t === 'ref') return { k: 'ref', v: t.v };
    if (t.t === 'range') return { k: 'range', v: t.v };
    if (t.t === 'fn') {
      if (!isOp('(')) throw new FormulaError('#NAME');
      next();
      const args: Node[] = [];
      if (!isOp(')')) {
        args.push(compare());
        while (isOp(',')) {
          next();
          args.push(compare());
        }
      }
      if (!isOp(')')) throw new FormulaError('#ERR');
      next();
      return { k: 'call', fn: t.v, args };
    }
    if (t.t === 'op' && t.v === '(') {
      const e = compare();
      if (!isOp(')')) throw new FormulaError('#ERR');
      next();
      return e;
    }
    if (t.t === 'op' && t.v === '-') return { k: 'neg', a: unary() };
    if (t.t === 'op' && t.v === '+') return unary();
    throw new FormulaError('#ERR');
  }
  function unary(): Node {
    let n = primary();
    while (isOp('%')) {
      next();
      n = { k: 'bin', op: '/', a: n, b: { k: 'num', v: 100 } };
    }
    return n;
  }
  function power(): Node {
    const a = unary();
    if (isOp('^')) {
      next();
      return { k: 'bin', op: '^', a, b: power() };
    }
    return a;
  }
  /** Operands of `operand` joined by any of `ops`, left to right. */
  function leftToRight(operand: () => Node, ops: string[]): Node {
    let a = operand();
    while (ops.some(isOp)) {
      const op = (next() as { v: string }).v;
      a = { k: 'bin', op, a, b: operand() };
    }
    return a;
  }
  const term = () => leftToRight(power, ['*', '/']);
  const sum = () => leftToRight(term, ['+', '-']);
  const expr = () => leftToRight(sum, ['&']);
  function compare(): Node {
    const a = expr();
    const t = peek();
    if (t?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(t.v)) {
      next();
      return { k: 'bin', op: t.v, a, b: expr() };
    }
    return a;
  }
  const n = compare();
  if (p !== toks.length) throw new FormulaError('#ERR');
  return n;
}

function rangeCells(a: string, b: string): [number, number][] {
  const p = refToRC(a);
  const q = refToRC(b);
  if (!p || !q) throw new FormulaError('#REF');
  const out: [number, number][] = [];
  for (let r = Math.min(p[0], q[0]); r <= Math.max(p[0], q[0]); r++) for (let c = Math.min(p[1], q[1]); c <= Math.max(p[1], q[1]); c++) out.push([r, c]);
  return out;
}

/** The day number of a date as typed, or null where there is no such day ("2027-02-31"). */
function dayOf(y: number, m: number, d: number): number | null {
  const at = dayToYmd(ymdToDay(y, m, d));
  return at.y === y && at.m === m && at.d === d ? dateToSerial(y, m, d) : null;
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
/** An amount with what may be a currency before it, after it or both. The sign comes before the first currency or after it. */
const MONEY = /^([+-]?)(?:\s*(\p{L}{1,3}\.|[^\d\s.,+()%-]{1,4})\s*)?([+-]?)([\d.,]+(?:e[+-]?\d+)?)(?:\s*([^\d\s.,+()%-]{1,4}\.?))?$/iu;
/** A currency's symbol, some with a country's letters ("US$", "$CA"). "K$" and "M€" are thousands and millions, so they are none. */
const SYMBOL = /^(\p{Sc}|(?![KMBT]\p{Sc}|MM|MN|BN)[A-Z]{1,3}\p{Sc}|\$(US|CA|AU))$/u;
/** The currencies written with letters that are not a code. */
const LETTERS = new Set('kr Kr KR kč Kč KČ zł zl Zł ZŁ Ft lei Lei LEI Fr SFr Rs rs RM Rp R KSh S/ лв руб р грн дин ден ƒ 元 円 圓 원'.split(' '));
/** Currencies whose thousands are parted by a dot, so "1.200 €" may be 1200 or 1.2. */
const DOTTED = /^(€|kr\.?|r\$|₺|₫|lei|rp\.?|дин|eur|dkk|nok|isk|brl|try|vnd|idr|ron|rsd)$/i;
/** The codes that are words in lower case, as in "all 5". */
const WORDS = new Set('all bam bob cop cup gel mad mop pen rub sos top try'.split(' '));
let codes: Set<string> | null = null;
const isCurrency = (s: string): boolean => {
  if (SYMBOL.test(s) || LETTERS.has(s.replace(/\.$/, ''))) return true;
  codes ??= new Set([...Intl.supportedValuesOf('currency'), 'BTC', 'ETH']);
  return /^([A-Z]{3}|[a-z]{3})$/.test(s) && !WORDS.has(s) && codes.has(s.toUpperCase());
};

/** An amount as typed in a money column ("£1,200", "1200 GBP", "(500)" for -500, "1.200,50 €"), or null where it is not surely one. */
function amountOf(s: string): number | null {
  const owed = /^([^()\d+-]*)\(([^()+-]+)\)([^()\d+-]*)$/.exec(s);
  if (owed) {
    const n = amountOf(owed.slice(1).join('').trim());
    return n === null ? null : 0 - n;
  }
  const m = MONEY.exec(s);
  if (!m) return null;
  const [, sign, before, inner, typed, after] = m;
  const signs = [before, after].filter((c) => c !== undefined);
  if ((sign && inner) || !signs.every(isCurrency)) return null;
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(typed) && signs.some((c) => DOTTED.test(c))) return null;
  const european = /^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$|^\d{1,3}(\.\d{3}){2,}$/.test(typed);
  const n = european ? typed.replace(/\./g, '').replace(',', '.') : bareNumber(typed);
  return NUMBER.test(n) ? parseFloat(sign + inner + n) : null;
}

/**
 * A cell as typed, read by its column's type: a number, a date's day number, 1 or 0 for a check, or words. Empty is
 * null. An apostrophe before words that would read as a formula, number or date keeps them words and is dropped, as
 * in Excel and Sheets (asWords). Before other words it stays ("'Tis"). A rich column's cell is always words.
 */
export function parseLiteral(raw: string, type: string = 'text', today = todaySerial): CellValue {
  if (raw.startsWith("'") && type !== 'rich') {
    const rest = raw.slice(1);
    if (rest.trim() && (rest.startsWith('=') || parseLiteral(rest, type, today) !== rest)) return rest;
  }
  const s = raw.trim();
  if (s === '') return null;
  // A rich cell is Markdown, so "007" stays "007".
  if (type === 'rich') return raw;
  if (type === 'check') return /^(x|y|yes|true|1|done|☑|✓|✔)$/i.test(s) ? 1 : 0;
  if (type === 'date') {
    // Dates are written 2027-03-01, 3/1/2027 or "today". The day comes first where the first number is no month: 25/12/2026.
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (iso) return dayOf(+iso[1], +iso[2], +iso[3]) ?? raw;
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (us) return (+us[1] > 12 ? dayOf(+us[3], +us[2], +us[1]) : dayOf(+us[3], +us[1], +us[2])) ?? raw;
    if (/^today$/i.test(s)) return today();
  }
  // Money and percentages may be typed with their signs and commas.
  const plain = bareNumber(s);
  const pct = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/.exec(plain);
  if (pct && type !== 'text') return parseFloat(pct[1]) / 100;
  if (type === 'money') return amountOf(s) ?? raw;
  if (NUMBER.test(plain) && (plain === s || type === 'number' || type === 'percent')) return type === 'percent' ? parseFloat(plain) / 100 : parseFloat(plain);
  return raw;
}

/**
 * Words written so a cell of type `type` reads them back as words (docs/kernel.md §5). An apostrophe goes in front
 * where they would read as something else ("'=SUM(1)", "'007"). A rich column takes inline Markdown (writeInline)
 * with a leading "=" escaped ("\=SUM(1)"). Words that are only spaces give an empty cell.
 */
export function asWords(words: string, type: string = 'text'): string {
  if (!words.trim()) return words;
  if (type === 'rich') {
    const md = writeInline([{ t: words }]);
    return md.startsWith('=') ? `\\${md}` : md;
  }
  return words.startsWith('=') || parseLiteral(words, type) !== words ? `'${words}` : words;
}

const TRUTH: Record<string, number> = { TRUE: 1, FALSE: 0 };

/** `x`, not below 0, to a whole number, a half up. A half is one to 15 digits, as in Excel: 1.005 * 100 is 100.49999999999999. */
const halfUp = (x: number): number => (+x.toPrecision(15) % 1 === 0.5 ? Math.ceil(+x.toPrecision(15)) : Math.round(x));
/** `x`, not below 0, cut to a whole number by `cut`. One that is whole to 15 digits is that number: 262144.04 * 100 is 26214403.999999996. */
const cutTo =
  (cut: (x: number) => number) =>
  (x: number): number =>
    +x.toPrecision(15) === Math.round(x) ? Math.round(x) : cut(x);
/** A number to so many decimal places (below 0, tens), its size without the sign made whole by `whole`. */
function toPlaces(v: number, places: number, whole: (x: number) => number): number {
  const f = Math.pow(10, Math.abs(places));
  return Math.sign(v) * (places < 0 ? whole(Math.abs(v) / f) * f : whole(Math.abs(v) * f) / f);
}
/** A number to so many decimal places, a half away from zero. */
export const round = (v: number, places = 0): number => toPlaces(v, places, halfUp);

/** Marks a cell being worked out: read then, it is a cycle. */
const BUSY = Symbol();
/** Thrown where a cell waits on more formulas than ROOM allows. */
const DEEPER = Symbol();
/**
 * How much may wait on the call stack at once: 40 for each waiting formula, and its characters up to 400. It bounds the
 * stack by itself, so a long chain of cells comes to the same in every browser.
 */
const ROOM = 1000;

/** Works out every cell of a table, with `today` as the date. A cell past the rows is null. */
export function evaluateTable(t: Table, today = todaySerial()): Evaluated {
  const done: (CellValue | typeof BUSY | undefined)[][] = t.rows.map(() => []);
  /** The formulas being worked out, each read by the one before. */
  const waiting: [number, number][] = [];
  let used = 0;
  let next: [number, number] | null = null;
  const named = namedCells(t);
  const types = t.cols.map((c) => c.type);
  const todayIs = () => today;

  function cell(r: number, c: number): CellValue {
    const raw = t.rows[r]?.[c];
    if (raw === undefined) return null;
    const had = done[r][c];
    if (had === BUSY) throw new FormulaError('#CIRC');
    if (had !== undefined) return had;
    if (!raw.startsWith('=')) return (done[r][c] = parseLiteral(raw, types[c], todayIs));
    if (used > ROOM) {
      next = [r, c];
      throw DEEPER;
    }
    const cost = Math.min(raw.length, 400) + 40;
    used += cost;
    done[r][c] = BUSY;
    waiting.push([r, c]);
    let v: CellValue;
    try {
      v = evalNode(parseFormula(tokenize(raw.slice(1))));
    } catch (e) {
      if (e === DEEPER) throw e;
      v = e instanceof FormulaError ? e.code : '#ERR';
    }
    waiting.pop();
    used -= cost;
    return (done[r][c] = v);
  }

  /**
   * A cell's value however long the chain it reads. Where the chain is too long for the call stack, the cell at its end
   * is worked out first, then each formula that waits, the last first. They stay BUSY meanwhile, so a cycle is found
   * where it would be without this.
   */
  function settled(r: number, c: number): CellValue {
    next = [r, c];
    while (next || waiting.length) {
      const at: [number, number] = next ?? waiting.pop()!;
      if (!next) done[at[0]][at[1]] = undefined;
      next = null;
      used = 0;
      try {
        cell(...at);
      } catch (e) {
        if (e !== DEEPER) throw e;
      }
    }
    return cell(r, c);
  }

  /** A value as the number a sum wants: words that write one ("6%", "$1,200", in a column of words) are it, as in Excel. */
  function num(v: CellValue): number {
    if (v === null) return 0;
    const n = typeof v === 'string' ? parseLiteral(v, 'number') : v;
    if (typeof n === 'number') return n;
    sound(v);
    throw new FormulaError('#VALUE');
  }
  /** Passed over unless it is an error, which goes on to what reads it. */
  function sound(v: CellValue) {
    if (isError(v)) throw new FormulaError(v);
  }
  /** What `&` joins: words as they are, a number as it is, a date (a cell of a date column) as written, an empty cell as nothing. */
  function words(n: Node): string {
    const v = evalNode(n);
    sound(v);
    const at = n.k === 'ref' ? refToRC(n.v) : n.k === 'name' ? named.get(n.v) : null;
    return typeof v === 'number' && at && types[at[1]] === 'date' ? serialToIso(v) : formatValue(v);
  }
  /**
   * Where `what` is among some cells: the first that is the same, or with none the nearest below (`near` -1) or above
   * (1). -1 where there is none, and where `what` is empty.
   */
  function find(what: CellValue, cells: [number, number][], near = 0): number {
    sound(what);
    let best = -1;
    let bestValue: CellValue = null;
    if (what !== null)
      for (let i = 0; i < cells.length; i++) {
        const v = cell(...cells[i]);
        if (v === null || isError(v)) continue;
        const d = order(v, what);
        if (d === 0) return i;
        if (d * near > 0 && typeof v === typeof what && (best < 0 || order(v, bestValue) * near < 0)) [best, bestValue] = [i, v];
      }
    return best;
  }

  /** The values of the cells in a range, or of the one a reference or a name gives. Any other argument is one number. */
  function* given(a: Node): Generator<CellValue> {
    const at = a.k === 'range' ? a.v.map(refToRC) : a.k === 'ref' ? [refToRC(a.v)] : a.k === 'name' && named.has(a.v) ? [named.get(a.v)!] : null;
    if (!at) return void (yield num(evalNode(a)));
    const [p, q = p] = at;
    if (!p || !q) throw new FormulaError('#REF');
    const g = rangeOf(p, q);
    for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) yield cell(r, c);
  }

  /** The numbers in some arguments. A cell that is empty or holds words is passed over. */
  function flatten(args: Node[]): number[] {
    const out: number[] = [];
    for (const a of args)
      for (const v of given(a)) {
        if (typeof v === 'number') out.push(v);
        else sound(v);
      }
    return out;
  }

  function evalNode(n: Node): CellValue {
    switch (n.k) {
      case 'num':
        return n.v;
      case 'str':
        return n.v;
      case 'err':
        throw new FormulaError(n.v);
      case 'name': {
        const rc = named.get(n.v);
        if (!rc && n.v in TRUTH) return TRUTH[n.v];
        if (!rc) throw new FormulaError('#NAME');
        return cell(rc[0], rc[1]);
      }
      case 'ref': {
        const rc = refToRC(n.v);
        if (!rc) throw new FormulaError('#REF');
        return cell(rc[0], rc[1]);
      }
      case 'range':
        throw new FormulaError('#VALUE');
      case 'neg':
        return -num(evalNode(n.a));
      case 'bin': {
        if (n.op === '&') return words(n.a) + words(n.b);
        const [x, y] = [evalNode(n.a), evalNode(n.b)];
        if (/[<=>]/.test(n.op) && (typeof x === 'string' || typeof y === 'string')) {
          sound(x);
          sound(y);
          return BINARY[n.op](order(x, y), 0);
        }
        const [a, b] = [num(x), num(y)];
        if (n.op === '/' && b === 0) throw new FormulaError('#DIV/0');
        return BINARY[n.op](a, b);
      }
      case 'call': {
        if (n.args.length > (MOST[n.fn] ?? Infinity)) throw new FormulaError('#VALUE');
        const xs = () => flatten(n.args);
        /** As `xs`, but a cell named alone counts even if empty: a box without a tick is false. */
        const truths = () => n.args.flatMap((a) => (a.k === 'range' ? flatten([a]) : [num(evalNode(a))]));
        const arg = (i: number, fallback?: number) => {
          if (n.args[i]) return num(evalNode(n.args[i]));
          if (fallback === undefined) throw new FormulaError('#VALUE');
          return fallback;
        };
        switch (n.fn) {
          case 'TODAY':
            return today;
          case 'DATE':
            return dateToSerial(arg(0), arg(1), arg(2));
          case 'YEAR':
            return serialToDate(arg(0)).y;
          case 'MONTH':
            return serialToDate(arg(0)).m;
          case 'DAY':
            return serialToDate(arg(0)).d;
          case 'WEEKDAY': {
            // 1 counts from Sunday as 1, 2 from Monday as 1, and 3 from Monday as 0.
            const [{ wd }, type] = [serialToDate(arg(0)), Math.trunc(arg(1, 1))];
            if (![1, 2, 3].includes(type)) throw new FormulaError('#NUM');
            return type === 1 ? wd + 1 : ((wd + 6) % 7) + (type === 2 ? 1 : 0);
          }
          case 'DAYS':
            return Math.floor(arg(0)) - Math.floor(arg(1));
          case 'EDATE': {
            // A day the month lacks becomes its last (31 Jan + 1 month is 28 Feb).
            const { y, m, d } = serialToDate(arg(0));
            const first = new Date(Date.UTC(y, m - 1 + Math.trunc(arg(1)), 1));
            const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
            return dateToSerial(first.getUTCFullYear(), first.getUTCMonth() + 1, Math.min(d, last));
          }
          case 'WORKDAYS': {
            // Monday to Friday, both ends included, without the holidays in the third argument.
            const off = new Set<number>();
            if (n.args[2]) for (const day of given(n.args[2])) if (day !== null) off.add(Math.floor(num(day)));
            const [a, b] = [Math.floor(arg(0)), Math.floor(arg(1))];
            const [lo, hi] = a <= b ? [a, b] : [b, a];
            if (hi - lo > 200000) throw new FormulaError('#NUM');
            let count = 0;
            for (let day = lo; day <= hi; day++) if (![0, 6].includes(serialToDate(day).wd) && !off.has(day)) count++;
            return a <= b ? count : -count;
          }
          case 'IF':
            // Only the chosen branch is evaluated, so the other may be an error.
            return arg(0) !== 0 ? (n.args[1] ? evalNode(n.args[1]) : 1) : n.args[2] ? evalNode(n.args[2]) : 0;
          case 'IFERROR': {
            if (n.args.length !== 2) throw new FormulaError('#VALUE');
            try {
              const v = evalNode(n.args[0]);
              if (!isError(v)) return v;
            } catch (e) {
              if (!(e instanceof FormulaError)) throw e;
            }
            return evalNode(n.args[1]);
          }
          case 'AND':
            return truths().every((x) => x !== 0) ? 1 : 0;
          case 'OR':
            return truths().some((x) => x !== 0) ? 1 : 0;
          case 'NOT':
            return arg(0) === 0 ? 1 : 0;
          case 'MEDIAN': {
            const v = xs().sort((a, b) => a - b);
            if (!v.length) throw new FormulaError('#NUM');
            return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
          }
          case 'PRODUCT':
            // With no numbers it is 0, as in Excel.
            return ((v) => (v.length ? v.reduce((s, x) => s * x, 1) : 0))(xs());
          case 'ROUNDUP':
          case 'ROUNDDOWN': {
            const places = arg(1, 0);
            return toPlaces(arg(0), places, cutTo(n.fn === 'ROUNDUP' ? Math.ceil : Math.trunc));
          }
          case 'NPV': {
            // As in Excel, the first cash flow is one period away.
            const rate = arg(0);
            const flows = flatten(n.args.slice(1));
            return flows.reduce((s, x, i) => s + x / Math.pow(1 + rate, i + 1), 0);
          }
          case 'IRR': {
            // The second argument is a guess, which the search does not need.
            const flows = flatten(n.args.slice(0, 1));
            if (!flows.some((x) => x > 0) || !flows.some((x) => x < 0)) throw new FormulaError('#NUM');
            const npv = (rate: number) => flows.reduce((s, x, i) => s + x / Math.pow(1 + rate, i), 0);
            // Bisection is slower than Newton's method but cannot diverge.
            let lo = -0.99;
            let hi = 10;
            if (npv(lo) * npv(hi) > 0) throw new FormulaError('#NUM');
            for (let i = 0; i < 100; i++) {
              const mid = (lo + hi) / 2;
              if (npv(lo) * npv(mid) <= 0) hi = mid;
              else lo = mid;
            }
            return Math.round(((lo + hi) / 2) * 1e10) / 1e10;
          }
          // In PMT, FV and PV the last argument is not 0 when payments fall at the start of each period.
          case 'PMT': {
            const [rate, nper, pv, fv, early] = [arg(0), arg(1), arg(2), arg(3, 0), arg(4, 0)];
            if (nper === 0) throw new FormulaError('#NUM');
            if (rate === 0) return -(pv + fv) / nper;
            const g = Math.pow(1 + rate, nper);
            return (-rate * (pv * g + fv)) / (g - 1) / (early ? 1 + rate : 1);
          }
          case 'FV': {
            const [rate, nper, pmt, pv, early] = [arg(0), arg(1), arg(2), arg(3, 0), arg(4, 0)];
            if (rate === 0) return -(pv + pmt * nper);
            const g = Math.pow(1 + rate, nper);
            return -(pv * g + ((pmt * (g - 1)) / rate) * (early ? 1 + rate : 1));
          }
          case 'PV': {
            const [rate, nper, pmt, fv, early] = [arg(0), arg(1), arg(2), arg(3, 0), arg(4, 0)];
            if (rate === 0) return -(fv + pmt * nper);
            const g = Math.pow(1 + rate, nper);
            return -(fv + ((pmt * (g - 1)) / rate) * (early ? 1 + rate : 1)) / g;
          }
          case 'SUMIF':
          case 'COUNTIF': {
            // With no cells named to add up, SUMIF adds up the ones it tests.
            // Only cells whose test passes are evaluated, so a total of inflows may sit among the flows it sums.
            const [range, test, sums] = n.args;
            if (range?.k !== 'range' || !test || (n.fn === 'SUMIF' && sums && sums.k !== 'range')) throw new FormulaError('#VALUE');
            const want = evalNode(test);
            const op = typeof want === 'string' ? /^(<>|<=|>=|<|>|=)(.*)$/.exec(want) : null;
            const target = (op ? op[2] : (want ?? '')) as string | number;
            const above = op && op[1] !== '=' && op[1] !== '<>';
            /** The target as a number, if it is one: as written ("5"), as column c reads it ("2027-03-01", "x") or with its signs ("$1,000", "50%"). */
            const inColumn = new Map<number, string | number>();
            const targetIn = (c: number): string | number => {
              if (!inColumn.has(c)) {
                const read = typeof target === 'number' ? [target] : [parseLiteral(target), parseLiteral(target, types[c], todayIs), parseLiteral(target, 'number')];
                inColumn.set(c, read.find((x) => typeof x === 'number') ?? target);
              }
              return inColumn.get(c)!;
            };
            const matches = (v: CellValue, c: number) => {
              const to = typeof v === 'number' || above ? targetIn(c) : target;
              if (above) return typeof v === typeof to && !isError(v) && BINARY[op[1]](order(v, to), 0) === 1;
              const same = v === null ? target === '' : typeof v === typeof to && (v !== '' || !op) && order(v, to) === 0;
              return op?.[1] === '<>' ? !same : same;
            };
            const over = rangeCells(range.v[0], range.v[1]);
            const into = sums?.k === 'range' ? rangeCells(sums.v[0], sums.v[1]) : over;
            let total = 0;
            over.forEach(([r, c], i) => {
              if (!matches(cell(r, c), c)) return;
              if (n.fn === 'COUNTIF') return void total++;
              const at = into[i];
              if (!at) return;
              const v = cell(at[0], at[1]);
              if (typeof v === 'number') total += v;
              else sound(v);
            });
            return total;
          }
          case 'XLOOKUP': {
            // As in Excel: what, where to look (one row or one column), what to give back, what to say when it is not there, and -1 or 1 for the nearest below or above.
            const [, look, back, none] = n.args;
            if (look?.k !== 'range' || back?.k !== 'range') throw new FormulaError('#VALUE');
            const [from, to] = [look, back].map((x) => rangeCells(...x.v));
            const line = (g: [number, number][]) => g[0][0] === g[g.length - 1][0] || g[0][1] === g[g.length - 1][1];
            if (from.length !== to.length || !line(from) || !line(to)) throw new FormulaError('#VALUE');
            const i = find(evalNode(n.args[0]), from, Math.sign(arg(4, 0)));
            if (i >= 0) return cell(...to[i]);
            if (none) return evalNode(none);
            throw new FormulaError('#N/A');
          }
          case 'VLOOKUP': {
            // An exact match, unless the fourth argument is TRUE: then the nearest below, for bands (grades, tax rates). Excel's default is the other way about.
            const table = n.args[1];
            if (table?.k !== 'range') throw new FormulaError('#VALUE');
            const cells = rangeCells(...table.v);
            const [c, wide] = [Math.trunc(arg(2)), cells[cells.length - 1][1] - cells[0][1] + 1];
            if (c < 1) throw new FormulaError('#VALUE');
            if (c > wide) throw new FormulaError('#REF');
            const i = find(
              evalNode(n.args[0]),
              cells.filter((_, k) => k % wide === 0),
              arg(3, 0) ? -1 : 0,
            );
            if (i < 0) throw new FormulaError('#N/A');
            return cell(...cells[i * wide + c - 1]);
          }
          case 'SUM':
            return xs().reduce((s, x) => s + x, 0);
          case 'AVG':
          case 'AVERAGE': {
            const v = xs();
            if (!v.length) throw new FormulaError('#DIV/0');
            return v.reduce((s, x) => s + x, 0) / v.length;
          }
          case 'MIN':
          case 'MAX': {
            const v = xs();
            return v.length ? (n.fn === 'MIN' ? Math.min(...v) : Math.max(...v)) : 0;
          }
          case 'COUNT':
            return xs().length;
          case 'ABS':
            return Math.abs(num(evalNode(n.args[0])));
          case 'SQRT': {
            const v = num(evalNode(n.args[0]));
            if (v < 0) throw new FormulaError('#NUM');
            return Math.sqrt(v);
          }
          case 'INT':
            return Math.floor(num(evalNode(n.args[0])));
          case 'ROUND':
            return round(num(evalNode(n.args[0])), arg(1, 0));
          case 'MOD': {
            const a = num(evalNode(n.args[0]));
            const b = num(evalNode(n.args[1]));
            if (b === 0) throw new FormulaError('#DIV/0');
            return a - b * Math.floor(a / b);
          }
        }
        throw new FormulaError('#NAME');
      }
    }
  }

  return { values: t.rows.map((row, r) => row.map((_, c) => settled(r, c))), named };
}

/** What a formula reads: the cells it points at (row, column), and the functions and names that do not exist. Empty for a formula that cannot be parsed. */
export function formulaReads(raw: string, named: Map<string, [number, number]>): { cells: [number, number][]; unknown: string[] } {
  const cells: [number, number][] = [];
  const unknown: string[] = [];
  let toks: Tok[] = [];
  try {
    toks = tokenize(raw.replace(/^=/, ''));
  } catch {
    // A formula that cannot be parsed reads nothing.
  }
  for (const tok of toks) {
    if (tok.t === 'ref') cells.push(...(refToRC(tok.v) ? [refToRC(tok.v)!] : []));
    else if (tok.t === 'range' && refToRC(tok.v[0]) && refToRC(tok.v[1])) cells.push(...rangeCells(tok.v[0], tok.v[1]));
    else if (tok.t === 'name') named.has(tok.v) ? cells.push(named.get(tok.v)!) : tok.v in TRUTH || unknown.push(tok.v);
    else if (tok.t === 'fn' && tok.v !== 'AVERAGE' && !FUNCTIONS.some(([f]) => f === tok.v)) unknown.push(tok.v);
  }
  return { cells, unknown };
}

/** The functions that make a total. */
const TOTALS = /\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT|MEDIAN|PRODUCT|SUMIF|COUNTIF)\s*\(/i;

/**
 * The row where a table's totals begin. Sorting leaves these rows in place and charts leave them out. It is the first
 * row with no typed number and a formula over every row above it (=SUM(B1:B6) in row 7), if every row below holds no
 * typed number, or reads a total, or is read by one ("Pay", then "Left over"). If more data follows, there are none, and
 * this gives the number of rows.
 *
 * `sorting` asks for the first of the last rows a sort leaves in place. Those are the totals, and any row right above
 * them or at the table's end that would point at itself if it moved: one with a formula that reads other rows of its own
 * column (=B1+B2), unless that is the formula of the row above copied down.
 */
export function footRow(t: Table, sorting = false): number {
  const n = usedSize(t).rows;
  const raw = (r: number, c: number) => t.rows[r]?.[c] ?? '';
  const typed = (r: number) => t.cols.some((col, c) => !raw(r, c).startsWith('=') && typeof parseLiteral(raw(r, c), col.type) === 'number');
  /** Each reference in row r: its first row, last row and column. */
  const reads = (r: number, only = /^/): [number, number, number][] => {
    const out: [number, number, number][] = [];
    t.cols.forEach((_, c) => {
      const f = raw(r, c);
      // A formula copied down from the row above (a running total) is data, not a total row.
      if (!only.test(f) || (only === TOTALS && r > 0 && shiftFormula(raw(r - 1, c), 1, 0) === f)) return;
      mapRefs(f, (a, b = a) => (out.push([Math.min(a.r, b.r), Math.max(a.r, b.r), Math.min(a.c, b.c)]), null));
    });
    return out;
  };
  const between = (from: number, to: number, c: number, ok: (v: string) => boolean) => Array.from({ length: Math.max(0, to - from) }, (_, i) => raw(from + i, c)).every(ok);
  const isWords = (c: number) => (v: string) => !v.startsWith('=') && typeof parseLiteral(v, t.cols[c].type) !== 'number';
  const totals = (r: number) => !typed(r) && reads(r, TOTALS).some(([a, b, c]) => b > a && b < r && c < t.cols.length && between(0, a, c, isWords(c)) && between(b + 1, r, c, (v) => v === ''));
  let foot = n;
  for (let f = 1; f < n && foot === n; f++) {
    if (!totals(f)) continue;
    const under = Array.from({ length: n - f }, (_, i) => f + i);
    const joined = (r: number) => reads(r).some(([a, b]) => a >= f && b < r) || under.some((k) => k > r && reads(k).some(([a, b]) => a === r && b === r));
    if (under.every((r) => !typed(r) || joined(r))) foot = f;
  }
  if (!sorting) return foot;
  const blank = (r: number) => t.cols.every((_, c) => raw(r, c) === '');
  /** Whether a formula in row r reads other rows of its own column and is not the one above copied down. */
  const fixed = (r: number) =>
    t.cols.some((_, c) => {
      const f = raw(r, c);
      let own = false;
      mapRefs(f, (a, b = a) => ((own ||= Math.min(a.c, b.c) <= c && c <= Math.max(a.c, b.c) && (a.r !== r || b.r !== r)), null));
      return own && shiftFormula(raw(r - 1, c), 1, 0) !== f;
    });
  for (let r = foot - 1; r > 0 && (blank(r) || fixed(r)); r--) if (!blank(r)) foot = r;
  return foot;
}

/** Evaluates the table at block `at`, by default the document's first. Null where there is no table. */
export function evaluate(doc: Doc, at = firstTable(doc), today = todaySerial()): Evaluated | null {
  const t = tableAt(doc, at);
  return t && evaluateTable(t, today);
}

/** A value as words: numbers rounded for display, errors as they are, '' for an empty cell. */
export function formatValue(v: CellValue): string {
  if (v === null) return '';
  if (typeof v === 'number') {
    if (!isFinite(v)) return '#NUM';
    return Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(4) : String(Math.round(v * 1e8) / 1e8);
  }
  return v;
}

/**
 * An amount as a money column shows it: two decimals and commas, after the currency's symbol ("$" by default). A code
 * ("GBP") is formatted by Intl.NumberFormat for the reader's locale.
 */
export function formatMoney(v: number, currency = '$'): string {
  // What rounds to nothing has no sign: the last cent of a loan is $0.00.
  if (Math.abs(v) < 0.005) v = 0;
  if (/^[A-Z]{3}$/.test(currency))
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(v);
    } catch {
      // Not a currency the browser knows, so it is written as a symbol.
    }
  return (v < 0 ? '-' : '') + currency + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A value as its column shows it: a date, money, a percentage, a number with commas, or a check box. */
export function formatCell(v: CellValue, type: string = 'text', currency?: string): string {
  if (typeof v !== 'number' || !isFinite(v)) return type === 'check' && v === null ? '' : formatValue(v);
  const tidy = (n: number, digits: number) => (n + 0).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 6) });
  if (type === 'date') return serialToIso(v);
  if (type === 'money') return formatMoney(v, currency || '$');
  if (type === 'percent') return tidy(Math.round(v * 1e8) / 1e6, 0) + '%';
  if (type === 'number') return Math.abs(v) >= 1e15 ? formatValue(v) : tidy(Math.round(v * 1e8) / 1e8, 0);
  if (type === 'check') return v ? '☑' : '☐';
  return formatValue(v);
}
