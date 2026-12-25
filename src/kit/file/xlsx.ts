/**
 * Writes a table block as an Excel workbook (.xlsx), for a sheet document or a table in a text. There is one sheet,
 * with the column names in its first row. A cell is a number, a string, or a formula in Excel's syntax with its
 * cached value, for programs that do not recalculate on opening as Excel does. Dates, money and percentages get
 * number formats. Check boxes are 1 and 0, so that Excel's SUM counts them as ours does.
 */
import { COL_NAMES, evaluateTable, formatValue, mapRefs, nameKey, namedCells, rcToRef, usedSize, type Evaluated, type Table } from '../../doc/index.ts';
import { xml } from '../draw/draw.ts';
import { XML_HEAD, zip } from './zip.ts';

/** The names of the used columns, with '' for a column that has only its letter ("ColA"). Null when no column has a name. */
export function sheetHeadings(t: Table, cols: number): string[] | null {
  const h = Array.from({ length: cols }, (_, c) => (/^Col[A-Z]$/.test(t.cols[c]?.name ?? '') ? '' : (t.cols[c]?.name ?? '')));
  return h.some(Boolean) ? h : null;
}

/** Functions with another name in Excel's files. */
const EXCEL: Record<string, string> = { AVG: 'AVERAGE', DAYS: '_xlfn.DAYS', WORKDAYS: 'NETWORKDAYS', XLOOKUP: '_xlfn.XLOOKUP' };

/** How many arguments Excel takes for each of our functions. With too few or too many, Excel says that the file needs repair. */
const TAKES: Record<string, [least: number, most?: number]> = {
  ...Object.fromEntries(['SUM', 'AVG', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'MEDIAN', 'PRODUCT', 'AND', 'OR'].map((fn) => [fn, [1]])),
  ...Object.fromEntries(['NOT', 'INT', 'ABS', 'SQRT', 'YEAR', 'MONTH', 'DAY'].map((fn) => [fn, [1, 1]])),
  ...Object.fromEntries(['COUNTIF', 'IFERROR', 'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'MOD', 'DAYS', 'EDATE'].map((fn) => [fn, [2, 2]])),
  ...Object.fromEntries(['PMT', 'FV', 'PV'].map((fn) => [fn, [3, 5]])),
  TODAY: [0, 0],
  DATE: [3, 3],
  IF: [2, 3],
  IRR: [1, 2],
  NPV: [2],
  SUMIF: [2, 3],
  VLOOKUP: [3, 4],
  WEEKDAY: [1, 2],
  WORKDAYS: [2, 3],
  XLOOKUP: [3, 6],
};
/** The arguments to add when a formula has only so many, where Excel requires them or has another default, as VLOOKUP does. */
const LEFT_OUT: Record<string, Record<number, string>> = {
  IF: { 1: ',1,0', 2: ',0' },
  ROUND: { 1: ',0' },
  ROUNDDOWN: { 1: ',0' },
  ROUNDUP: { 1: ',0' },
  VLOOKUP: { 3: ',FALSE' },
};

/** A formula with the arguments that Excel needs, or null when a function has a number of them that Excel does not take. */
function completed(formula: string): string | null {
  let out = '';
  /** The open brackets: the function of each, or '', and how many arguments it has so far. */
  const open: { fn: string; args: number }[] = [];
  for (const part of formula.match(/"[^"]*"|[A-Z_][A-Z0-9_]*\s*\(|[^"]/gi) ?? []) {
    const last = open[open.length - 1];
    if (last && !last.args && !/^[\s)]$/.test(part)) last.args = 1;
    if (part.endsWith('(')) open.push({ fn: part.slice(0, -1).trim().toUpperCase(), args: 0 });
    else if (part === ',' && last) last.args++;
    else if (part === ')' && last) {
      const { fn, args } = open.pop()!;
      const more = LEFT_OUT[fn]?.[args] ?? '';
      const [least, most = Infinity] = TAKES[fn] ?? [0];
      const n = args + more.split(',').length - 1;
      if (n < least || n > most) return null;
      out += more;
    }
    out += part;
  }
  return out;
}

/**
 * A formula with brackets in each chain of powers: 2^3^2 is 2^(3^2) here, and Excel reads it as (2^3)^2. A minus sign
 * before a number comes before its power in both.
 */
function powers(formula: string): string {
  const out: string[] = [];
  /** For each open bracket: where the last power's exponent starts, or -1, and the brackets to close after it. */
  const open = [{ from: -1, close: 0 }];
  const end = () => {
    const chain = open[open.length - 1];
    out.push(')'.repeat(chain.close));
    Object.assign(chain, { from: -1, close: 0 });
  };
  /** Whether a "+" or "-" here is the sign of what follows. */
  let sign = true;
  for (const part of formula.match(/"[^"]*"|[A-Z_$][\w$]*|(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?|\s+|[^]/gi) ?? []) {
    const chain = open[open.length - 1];
    if (part === '^') {
      if (chain.from >= 0) {
        out.splice(chain.from, 0, '(');
        chain.close++;
      }
      chain.from = out.length + 1;
    } else if (/^[*/&=<>,)]$/.test(part) || (/^[+-]$/.test(part) && !sign)) end();
    if (part === '(') open.push({ from: -1, close: 0 });
    else if (part === ')') open.pop();
    out.push(part);
    if (part.trim()) sign = /^[-+*/^&=<>,(]$/.test(part);
  }
  end();
  return out.join('');
}

/**
 * A formula in Excel's syntax, moved `off` rows down for the row of names. A named cell (namedCells) becomes its reference. Quoted text is not changed. Null when
 * Excel cannot read it.
 */
export function toExcelFormula(raw: string, named?: Map<string, [number, number]>, off = 0): string | null {
  const ref = (word: string) => {
    const at = named?.get(nameKey(word));
    return at && !/^[A-Za-z]{1,2}\d+$/.test(word) ? rcToRef(at[0] + off, at[1]) : word;
  };
  // Excel has rows past our last, so a reference to that one moves down too.
  const say = (k: { r: number; c: number; fixR: boolean; fixC: boolean }) => `${k.fixC ? '$' : ''}${COL_NAMES[k.c]}${k.fixR ? '$' : ''}${k.r + 1 + off}`;
  const formula = completed(mapRefs(raw, (a, b) => (b ? `${say(a)}:${say(b)}` : say(a))).slice(1));
  if (formula === null) return null;
  return powers(formula)
    .split(/("[^"]*")/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/(?<!\$)\b[A-Za-z_][A-Za-z0-9_]*\b(?!\s*\(|\$)/g, ref)
            .toUpperCase()
            .replace(/\b[A-Z]+(?=\s*\()/g, (fn) => EXCEL[fn] ?? fn)
            .replace(/#REF/g, '#REF!'),
    )
    .join('');
}

/** A currency as the sign Excel writes before an amount: a symbol as it is, and a code ("GBP") as the browser writes it ("£"). */
function moneySign(currency: string): string {
  if (/^[A-Z]{3}$/.test(currency))
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency }).formatToParts(1).find((p) => p.type === 'currency')?.value ?? currency;
    } catch {
      // Unknown to the browser: use the code.
    }
  return currency.replace(/"/g, '');
}

/** Whether a formula with the value `v` can be parsed. One that cannot gives #ERR in a table of its own too. */
const readable = (raw: string, v: unknown): boolean => v !== '#ERR' || evaluateTable({ cols: [{ name: '', type: 'text' }], rows: [[raw]], lock: [], chart: '' }).values[0][0] !== '#ERR';

/** The workbook. `currency` is the document's, for money columns that name none. */
export function tableToXlsx(t: Table, ev: Evaluated, created: number | null = null, currency = '$'): Uint8Array {
  const { rows, cols } = usedSize(t);
  const types = t.cols.map((c) => c.type);
  // Each money column has its own currency, with one number format per sign. The first is style 2, and the rest come
  // after 3.
  const signOf = (c: number) => moneySign(t.cols[c]?.currency || currency);
  const signs = [...new Set(t.cols.flatMap((col, c) => (col.type === 'money' ? [signOf(c)] : [])))];
  if (!signs.length) signs.push('$');
  // Number formats: 1 date, 2 money, 3 percent (styles.xml below), 4 and up more money, and the last a check box.
  const styles: Partial<Record<string, string>> = { date: ' s="1"', percent: ' s="3"', check: ` s="${3 + signs.length}"` };
  const styleOf = (c: number) => (types[c] === 'money' ? ((i) => ` s="${i ? 3 + i : 2}"`)(signs.indexOf(signOf(c))) : (styles[types[c]] ?? ''));
  const moneyFmt = (i: number) => `<numFmt numFmtId="${165 + i}" formatCode="${xml(`"${signs[i]}"#,##0.00`)}"/>`;
  const moneyXf = (i: number) => `<xf numFmtId="${165 + i}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`;
  const str = (ref: string, s: string) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
  // The names take Excel's first row, so rows and references move down by one.
  const h = sheetHeadings(t, cols);
  const off = h ? 1 : 0;
  const named = namedCells(t);
  let data = h ? `<row r="1">${h.map((name, c) => (name ? str(rcToRef(0, c), name) : '')).join('')}</row>` : '';
  for (let r = 0; r < rows; r++) {
    let cells = '';
    for (let c = 0; c < cols; c++) {
      const raw = t.rows[r]?.[c] ?? '';
      if (raw === '') continue;
      const ref = rcToRef(r + off, c);
      const v = ev.values[r]?.[c] ?? null;
      if (raw.startsWith('=')) {
        const formula = readable(raw, v) ? toExcelFormula(raw, named, off) : null;
        const f = formula === null ? '' : `<f>${xml(formula)}</f>`;
        if (!f) cells += str(ref, raw);
        else if (typeof v === 'number' && isFinite(v)) cells += `<c r="${ref}"${styleOf(c)}>${f}<v>${v}</v></c>`;
        else cells += `<c r="${ref}" t="str">${f}<v>${xml(formatValue(v))}</v></c>`;
      } else if (typeof v === 'number' && isFinite(v)) {
        cells += `<c r="${ref}"${styleOf(c)}><v>${v}</v></c>`;
      } else {
        // The text as it reads, without the apostrophe that marks it as text (asWords).
        cells += str(ref, typeof v === 'string' ? v : raw);
      }
    }
    data += `<row r="${r + 1 + off}">${cells}</row>`;
  }
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zip(
    {
      '[Content_Types].xml': `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      '_rels/.rels': `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `${XML_HEAD}<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Sheet" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>`,
      'xl/_rels/workbook.xml.rels': `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': `${XML_HEAD}<styleSheet xmlns="${ns}"><numFmts count="${2 + signs.length}"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/>${signs.map((_, i) => moneyFmt(i)).join('')}<numFmt numFmtId="${165 + signs.length}" formatCode="${xml('[=1]"☑";[=0]"☐";General')}"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${4 + signs.length}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${moneyXf(0)}<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>${signs
        .slice(1)
        .map((_, i) => moneyXf(i + 1))
        .join('')}<xf numFmtId="${165 + signs.length}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
      'xl/worksheets/sheet1.xml': `${XML_HEAD}<worksheet xmlns="${ns}"><sheetData>${data}</sheetData></worksheet>`,
    },
    created,
  );
}
