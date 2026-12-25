// The formula engine over a table: arithmetic, references, functions, typed columns, dates and named cells, and
// evaluate(doc, at) for a table inside a Write document.
import { expect, test } from 'vitest';
import {
  asWords,
  dateToSerial,
  evaluate,
  evaluateTable,
  firstTable,
  formatCell,
  formatValue,
  FUNCTIONS,
  namedCells,
  nameKey,
  parse,
  parseLiteral,
  serialToIso,
  tableAt,
  todaySerial,
  type ColType,
  type Table,
} from '../../src/doc/index.ts';
import { toExcelFormula } from '../../src/kit/file/xlsx.ts';

/** A table from rows of cells with unnamed columns of the given types, or text. */
const grid = (rows: string[][], types: string[] = []): Table => {
  const n = Math.max(...rows.map((r) => r.length), types.length);
  return {
    cols: Array.from({ length: n }, (_, c) => ({ name: '', type: (types[c] ?? 'text') as ColType })),
    rows: rows.map((r) => Array.from({ length: n }, (_, c) => r[c] ?? '')),
    lock: [],
    chart: '',
  };
};
const values = (t: Table) => evaluateTable(t).values;

test('arithmetic and precedence', () => {
  const v = values(grid([['=1+2*3'], ['=(1+2)*3'], ['=2^3^2'], ['=-2^2'], ['=10/4'], ['=50%']]));
  expect(v.map((r) => r[0])).toStrictEqual([7, 9, 512, 4, 2.5, 0.5]);
});

test('references, ranges and functions', () => {
  const v = values(
    grid([
      ['1', '2', '=A1+B1'],
      ['3', '4', '=SUM(A1:B2)'],
      ['5', 'x', '=AVG(A1:A3)'],
      ['', '', '=COUNT(A1:B3)'],
      ['', '', '=MAX(A1:A3)-MIN(A1:A3)'],
      ['', '', '=ROUND(SQRT(2),3)'],
      ['', '', '=MOD(7,3)+INT(2.9)+ABS(-1)'],
    ]),
  );
  expect(v.map((r) => r[2])).toStrictEqual([3, 10, 3, 5, 4, 1.414, 4]);
});

test('errors', () => {
  const v = values(
    grid([
      ['=1/0', '=A1+1', '=foo(1)'],
      ['=A2', '=A3', '=x'],
      ['=B2', '=AA9', 'hello'],
      ['=C3+1', '=(1', '=1 2'],
    ]),
  );
  expect(v[0]).toStrictEqual(['#DIV/0', '#DIV/0', '#NAME']);
  expect(v[1]).toStrictEqual(['#CIRC', '#CIRC', '#NAME']);
  expect([v[2][0], v[2][1]]).toStrictEqual(['#CIRC', '#REF']);
  expect(v[3]).toStrictEqual(['#VALUE', '#ERR', '#ERR']);
  // A column past the table's width is empty, like a row past its end.
  expect(values(grid([['=Z9+1']]))[0][0]).toBe(1);
  expect(values(grid([['', '', '=A1+1']]))[0][2]).toBe(1);
});

test('format', () => {
  expect(formatValue(0.1 + 0.2)).toBe('0.3');
  expect(formatValue(null)).toBe('');
  expect(formatValue('#ERR')).toBe('#ERR');
  expect(formatValue(1e20)).toBe('1.0000e+20');
});

test('comparisons, logic and business functions', () => {
  const v = values(
    grid([
      ['-1000', '300', '420', '680'],
      ['=IF(A1<0, 1, 1/0)', '=AND(B1>0, C1>=420)', '=OR(A1>0, D1<>680)', '=NOT(A1=-1000)'],
      ['=MEDIAN(A1:D1)', '=PRODUCT(B1:C1)', '=ROUNDUP(2.01, 0)', '=ROUNDDOWN(-2.99, 0)'],
      ['=NPV(0.1, B1:D1)', '=IRR(A1:D1)', '=PMT(0.05/12, 60, 20000)', '=FV(0.05, 10, -100)'],
      ['=PV(0.05, 10, -100)', '=IF(1=2, 5)', '=IRR(B1:D1)', '=E5+F30'],
    ]),
  );
  expect(v[1]).toStrictEqual([1, 1, 0, 0]);
  expect(v[2]).toStrictEqual([360, 126000, 3, -2]);
  const near = (a: unknown, b: number) => expect(typeof a === 'number' && Math.abs(a - b) < 0.005, `${a} vs ${b}`).toBe(true);
  near(v[3][0], 1130.73);
  near(v[3][1], 0.1634);
  near(v[3][2], -377.42);
  near(v[3][3], 1257.79);
  near(v[4][0], 772.17);
  expect(v[4].slice(1)).toStrictEqual([0, '#NUM', 0]);
});

test('dates are numbers, and each column type reads and shows its own form', () => {
  expect(dateToSerial(1900, 3, 1)).toBe(61);
  expect(serialToIso(dateToSerial(2027, 3, 1))).toBe('2027-03-01');
  const doc = parse(
    '---\nchart: line\n---\nWhen | Date:date | Cost:money | Share:percent | Link:url | Done:check\n--- | --- | --- | --- | --- | ---\nStart | 2027-03-01 | $1,200.5 | 12.5% | https://example.com/ | x\nEnd | 3/31/2027 | 80 | 7\n',
  );
  const t = tableAt(doc, 0)!;
  expect(t.chart).toBe('line');
  expect(t.cols.map((c) => c.type)).toStrictEqual(['text', 'date', 'money', 'percent', 'url', 'check']);
  const v = values(t);
  expect(v[0].slice(1)).toStrictEqual([dateToSerial(2027, 3, 1), 1200.5, 0.125, 'https://example.com/', 1]);
  expect(v[1].slice(1, 4)).toStrictEqual([dateToSerial(2027, 3, 31), 80, 0.07]);
  expect(v[0].map((x, c) => formatCell(x, t.cols[c].type))).toStrictEqual(['Start', '2027-03-01', '$1,200.50', '12.5%', 'https://example.com/', '☑']);
  expect(formatCell(-3.5, 'money')).toBe('-$3.50');
  expect(formatCell(1234567.891, 'number')).toBe('1,234,567.891');
  expect(formatCell(0, 'check')).toBe('☐');
  expect(formatCell(null, 'check')).toBe('');
  expect(formatCell('#REF', 'date')).toBe('#REF');
  // In text columns, what looks like money or a percentage stays as typed.
  expect(parseLiteral('$5')).toBe('$5');
  expect(parseLiteral('50%')).toBe('50%');
  expect(parseLiteral('2027-03-01')).toBe('2027-03-01');
  expect(parseLiteral('12', 'number')).toBe(12);
  // A type that the sheet does not use reads as text.
  expect(values(grid([['10:30', 'x']], ['time', 'icon']))[0]).toStrictEqual(['10:30', 'x']);
});

test('an apostrophe before text keeps it from being a formula, a number or a date', () => {
  // The apostrophe is not part of the text. Before text that needs none, it is.
  expect(values(grid([["'=SUM(1)", "'007", "'Tis", "''=x", "'", '=SUM(1)']], ['text', 'text', 'text', 'text', 'text', 'number']))[0]).toStrictEqual(['=SUM(1)', '007', "'Tis", "'=x", "'", 1]);
  expect(values(grid([["'2027-03-01", "'12.5%", "'x", "'5"]], ['date', 'percent', 'check', 'number']))[0]).toStrictEqual(['2027-03-01', '12.5%', 'x', '5']);
  // asWords adds the apostrophe only where it is needed.
  expect(['=SUM(1)', '007', "'Tis", "'=x", 'Rent', '  '].map((w) => asWords(w))).toStrictEqual(["'=SUM(1)", "'007", "'Tis", "''=x", 'Rent', '  ']);
  expect([asWords('2027-03-01', 'date'), asWords('2027-03-01'), asWords('x', 'check')]).toStrictEqual(["'2027-03-01", '2027-03-01', "'x"]);
  // A rich cell is inline Markdown, where an escaped "=" at the start is not a formula.
  expect([asWords('=SUM(1)', 'rich'), asWords("'Tis", 'rich')]).toStrictEqual(['\\=SUM(1)', "'Tis"]);
  expect(values(grid([['\\=SUM(1)']], ['rich']))[0]).toStrictEqual(['\\=SUM(1)']);
  // A rich cell is always text, even if it holds only a number or a date, except for a formula.
  expect([asWords('007', 'rich'), asWords('2027-03-01', 'rich')]).toStrictEqual(['007', '2027-03-01']);
  expect(values(grid([['007', '50%', '**12**', '=1+1']], ['rich', 'rich', 'rich', 'rich']))[0]).toStrictEqual(['007', '50%', '**12**', 2]);
  // The cell is unchanged after writing and reading.
  const doc = parse("A | B:date | C:rich\n--- | --- | ---\n'=SUM(1) | '2027-03-01 | \\\\=SUM(1)\n");
  expect(tableAt(doc, 0)!.rows[0]).toStrictEqual(["'=SUM(1)", "'2027-03-01", '\\=SUM(1)']);
});

test('date math relative to a given day', () => {
  const t = grid(
    [
      ['2027-01-31', '2027-03-01', '=B1-A1', '=A1+30', '=EDATE(A1, 1)', '=DAYS(B1, A1)'],
      ['=DATE(2027, 12, 25)', '=YEAR(A2)', '=MONTH(A2)', '=DAY(A2)', '=WEEKDAY(A2)', '=WORKDAYS(A1, B1)'],
      ['=TODAY()', '=A3-TODAY()', '=EDATE(A2, -10)', '=WORKDAYS(B1, A1)', '=IF(B1>A1, 1, 0)', '', 'today'],
    ],
    ['date', 'date', 'number', 'date', 'date', 'number', 'date'],
  );
  const today = dateToSerial(2027, 2, 1);
  const v = evaluateTable(t, today).values;
  const shown = v.map((row) => row.map((x, c) => formatCell(x, t.cols[c].type)));
  expect(shown[0]).toStrictEqual(['2027-01-31', '2027-03-01', '29', '2027-03-02', '2027-02-28', '29', '']);
  expect(v[1].slice(1, 5)).toStrictEqual([2027, 12, 25, 7]);
  expect(v[1][0]).toBe(dateToSerial(2027, 12, 25));
  expect(v[1][5]).toBe(21);
  expect(v[2][0]).toBe(today);
  expect(v[2][6]).toBe(today);
  expect([v[2][1], v[2][3], v[2][4]]).toStrictEqual([0, -21, 1]);
  expect(formatCell(v[2][2], 'date')).toBe('2027-02-25');
  expect(evaluateTable(grid([['=TODAY()']])).values[0][0]).toBe(todaySerial());
});

test('a cell in a name column names the cell to its right for use in formulas', () => {
  const t = grid(
    [
      ['Visitors', 'Signups', '=visitors*signup_rate/100', 'Visitors', '20000'],
      ['Visitors', 'Bounced', '=visitors-signups', 'Signup rate', '6'],
      ['', '', '', 'Signups', '=SUMIF(B1:B9, "Signups", C1:C9)'],
      ['', '', '', 'Nobody', '=nothing+1'],
    ],
    ['text', 'text', 'number', 'name', 'number'],
  );
  const v = values(t);
  expect([v[0][2], v[1][2], v[2][4]]).toStrictEqual([1200, 18800, 1200]);
  // Case and spaces do not matter, an unknown name gives #NAME, and the name column itself is text.
  expect(v[3][4]).toBe('#NAME');
  expect(v[0][3]).toBe('Visitors');
  expect([...namedCells(t).keys()]).toStrictEqual(['VISITORS', 'SIGNUP_RATE', 'SIGNUPS', 'NOBODY']);
  expect(nameKey('One-off gifts ')).toBe('ONE_OFF_GIFTS');
  expect([...evaluateTable(t).named.entries()][0]).toStrictEqual(['VISITORS', [0, 4]]);
});

test('SUMIF with no range to sum sums the cells it tests', () => {
  const v = values(
    grid([
      ['5', '=SUMIF(A1:A3, ">6")'],
      ['7', '=SUMIF(A1:A3, 5, 9)'],
      ['10', ''],
    ]),
  );
  expect([v[0][1], v[1][1]]).toStrictEqual([17, '#VALUE']);
});

test('SUMIF and COUNTIF match text, a cell or a comparison', () => {
  const v = values(
    grid([
      ['Run', '5', '=SUMIF(A1:A4, "run", B1:B4)'],
      ['Piano', '30', '=COUNTIF(A1:A4, "Run")'],
      ['Run', '7.5', '=SUMIF(B1:B4, ">6", B1:B4)'],
      ['Swim', '40', '=SUMIF(A1:A4, A2, B1:B4)'],
      ['Total', '=SUMIF(A1:A5, "Run", B1:B5)', '=COUNTIF(B1:B4, "<>5")'],
    ]),
  );
  expect([v[0][2], v[1][2], v[2][2], v[3][2], v[4][1], v[4][2]]).toStrictEqual([12.5, 2, 77.5, 30, 12.5, 3]);
});

test('evaluate(doc, at) calculates a table inside a Write document', () => {
  const doc = parse(
    '# Invoice 0042 {.title}\n\nThank you for the work.\n\nWhat | Qty:number | Price:money | Amount:money\n--- | --- | --- | ---\nDesign | 12 | 150 | =B1*C1\nBuild | 20 | 140 | =B2*C2\nTotal | | | =SUM(D1:D2)\n\nPayment by bank transfer.\n\nQ | Sales:money\n--- | ---\nQ1 | 120\nQ2 | =B1+60\n',
  );
  expect(firstTable(doc)).toBe(2);
  const e = evaluate(doc)!;
  expect(e.values.map((r) => r[3])).toStrictEqual([1800, 2800, 4600]);
  expect(e.values[2].slice(0, 3)).toStrictEqual(['Total', null, null]);
  expect(e.values[0].map((v, c) => formatCell(v, tableAt(doc, 2)!.cols[c].type))).toStrictEqual(['Design', '12', '$150.00', '$1,800.00']);
  // The second table is separate, so B1 is in its own first row.
  expect(evaluate(doc, 4)!.values).toStrictEqual([
    ['Q1', 120],
    ['Q2', 180],
  ]);
  expect(evaluate(doc, 0)).toBeNull();
  expect(evaluate(parse('# No table\n'))).toBeNull();
});

test('a date is one only where that day exists, the day first where the first number is no month', () => {
  const date = (s: string) => formatCell(parseLiteral(s, 'date'), 'date');
  expect(['25/12/2026', '12/25/2026', '3/1/2027', '13/1/2027', '2028-02-29', '2027-3-1'].map(date)).toStrictEqual(['2026-12-25', '2026-12-25', '2027-03-01', '2027-01-13', '2028-02-29', '2027-03-01']);
  const words = ['2027-02-31', '2027-02-29', '2027-13-01', '2/30/2027', '31/4/2027', '13/13/2027', '0/1/2027', '0050-01-01'];
  expect(words.map((s) => parseLiteral(s, 'date'))).toStrictEqual(words);
});

test("SUMIF and COUNTIF read what they look for as the tested column's cells are read", () => {
  const rows = [
    ['2027-01-01', '50%', '1,200', 'x', '5', '6%'],
    ['2/1/2027', '20%', '5', '', 'five', '$1,000'],
    ['2027-03-01', '60%', '7', 'x', '', ''],
  ];
  const types = ['date', 'percent', 'number', 'check', 'text', 'text', 'number'];
  const on = (f: string) => values(grid([[...rows[0], f], ...rows.slice(1).map((r) => [...r, ''])], types))[0][6];
  expect(
    [
      '=COUNTIF(A1:A3, "2027-03-01")',
      '=COUNTIF(A1:A3, "3/1/2027")',
      '=COUNTIF(A1:A3, ">=2027-02-01")',
      '=COUNTIF(A1:A3, ">"&A1)',
      '=SUMIF(A1:A3, ">=2/1/2027", C1:C3)',
      '=COUNTIF(A1:A3, "<>2027-03-01")',
    ].map(on),
  ).toStrictEqual([1, 1, 2, 2, 12, 2]);
  expect(
    ['=COUNTIF(B1:B3, "50%")', '=COUNTIF(B1:B3, ">=50%")', '=COUNTIF(B1:B3, ">0.2")', '=COUNTIF(C1:C3, "5")', '=COUNTIF(C1:C3, "=5")', '=COUNTIF(C1:C3, ">=1,000")', '=COUNTIF(C1:C3, "<$1,000")'].map(
      on,
    ),
  ).toStrictEqual([1, 2, 2, 1, 1, 1, 2]);
  expect(
    ['=COUNTIF(D1:D3, "x")', '=COUNTIF(D1:D3, "yes")', '=COUNTIF(E1:E3, "5")', '=COUNTIF(E1:E3, "FIVE")', '=COUNTIF(F1:F3, "6%")', '=COUNTIF(E1:E3, "<>")', '=COUNTIF(E1:E3, "")'].map(on),
  ).toStrictEqual([2, 2, 1, 1, 1, 2, 1]);
  // Words are more or less than words, and never than a number.
  expect(['=COUNTIF(E1:E3, ">a")', '=COUNTIF(E1:E3, "<a")', '=COUNTIF(E1:E3, ">4")'].map(on)).toStrictEqual([1, 0, 1]);
});

test('ROUND goes by the number as written in tens, a half away from zero', () => {
  const v = values(
    grid([
      [
        '=ROUND(-2.5,0)',
        '=ROUND(1.005,2)',
        '=ROUND(2.675,2)',
        '=ROUND(-1.005,2)',
        '=ROUND(5.55*1.5,2)',
        '=ROUND(25,-1)',
        '=ROUND(-0.4,0)+1',
        '=ROUND(1.4999,0)',
        '=ROUND(123456789.125,2)',
        '=ROUND(9007199254740991,0)',
      ],
    ]),
  )[0];
  expect(v).toStrictEqual([-3, 1.01, 2.68, -1.01, 8.33, 30, 1, 1, 123456789.13, 9007199254740991]);
  expect(values(grid([['=ROUNDUP(1.1*3,1)', '=ROUNDUP(-2.01,0)', '=ROUNDDOWN(2.99,1)', '=ROUNDUP(21,-1)', '=ROUNDDOWN(-29,-1)']]))[0]).toStrictEqual([3.3, -3, 2.9, 30, -20]);
});

test('a chain of formulas as long as a sheet comes to its end whichever way it runs', () => {
  const col = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const long = (f: (r: number, c: number) => string, w = 26) =>
    values(
      grid(
        Array.from({ length: 1000 }, (_, r) => Array.from({ length: w }, (_, c) => f(r + 1, c))),
        Array(w).fill('number'),
      ),
    );
  // Up each column, up a balance with a function round it, and through every cell of the sheet, one ending in a ring.
  expect(long((r, c) => (r < 1000 ? `=${col[c]}${r + 1}+1` : '1'))[0]).toStrictEqual(Array(26).fill(1000));
  expect(long((r, c) => (c ? (r < 1000 ? `=IF(A${r}="","",ROUND(B${r + 1}+A${r},2))` : '0') : '1'), 2)[0][1]).toBe(999);
  const snake = (end: string) => long((r, c) => (c < 25 ? `=${col[c + 1]}${r}+1` : r < 1000 ? `=A${r + 1}+1` : end));
  expect(snake('1')[0][0]).toBe(26000);
  expect(new Set(snake('=A1').flat())).toStrictEqual(new Set(['#CIRC']));
  expect(long((r, c) => (r < 1000 ? `=SUM(${col[c]}${r + 1}:${col[c]}1000)` : '1'), 2)[990][0]).toBe(256);
});

/** Each formula worked out on its own, under the given rows. */
const under = (rows: string[][], types: string[], ...formulas: string[]) =>
  values(grid([...rows, ...formulas.map((f) => [f])], types))
    .slice(rows.length)
    .map((r) => r[0]);

test('ROUNDUP and ROUNDDOWN keep an amount that already has so many places, at any size', () => {
  expect(
    under([], [], '=ROUNDDOWN(262144.04,2)', '=ROUNDUP(262144.04,2)', '=ROUNDDOWN(-262144.04,2)', '=ROUNDDOWN(8388608.29,2)', '=ROUNDUP(9007199254740991,0)', '=ROUNDDOWN(0.999999999,0)'),
  ).toStrictEqual([262144.04, 262144.04, -262144.04, 8388608.29, 9007199254740991, 0]);
  for (let cents = 100_000_003; cents < 1e13; cents = cents * 3 + 1) expect(under([], [], `=ROUNDDOWN(${cents / 100},2)`, `=ROUNDUP(${cents / 100},2)`)).toStrictEqual([cents / 100, cents / 100]);
});

test('WEEKDAY, PMT, FV, PV and WORKDAYS read their last arguments as Excel does', () => {
  expect(under([], [], ...['', ',1', ',2', ',3', ',9'].map((type) => `=WEEKDAY(DATE(2026,12,25)${type})`))).toStrictEqual([6, 6, 5, 4, '#NUM']);
  expect(under([], [], ...[1, 2, 3].map((type) => `=WEEKDAY(DATE(2026,12,27),${type})`))).toStrictEqual([1, 7, 6]);
  const money = under([], [], '=PMT(0.05,10,1000,0,1)', '=PMT(0.05,10,1000)', '=FV(0.05,10,-100,0,1)', '=PV(0.05,10,-100,0,1)', '=PMT(0,10,1000,0,1)');
  [-123.33769, -129.50457, 1320.67872, 810.78217, -100].forEach((v, i) => expect(money[i]).toBeCloseTo(v, 4));
  // Friday 25 December and Friday 1 January, a Saturday, a day twice and one outside the dates.
  const days = [
    ['', '2026-12-25'],
    ['', '2027-01-01'],
    ['', '2026-12-26'],
    ['', '2026-12-25'],
    ['', '2027-02-01'],
    ['', ''],
  ];
  const count = (more: string) => under(days, ['text', 'date'], `=WORKDAYS(DATE(2026,12,21),DATE(2027,1,3)${more})`, `=WORKDAYS(DATE(2027,1,3),DATE(2026,12,21)${more})`);
  expect([count(''), count(',B1:B6'), count(',B1'), count(',DATE(2026,12,25)'), count(',B6')]).toStrictEqual([
    [10, -10],
    [8, -8],
    [9, -9],
    [9, -9],
    [10, -10],
  ]);
  expect(under([['', 'soon']], [], '=WORKDAYS(1,9,B1)')).toStrictEqual(['#VALUE']);
});

test('a function given more arguments than it takes is #VALUE, and the Excel export takes as many as we do', () => {
  const free = ['SUM', 'AVG', 'MIN', 'MAX', 'COUNT', 'MEDIAN', 'PRODUCT', 'AND', 'OR', 'NPV'];
  for (const [fn] of FUNCTIONS) {
    const call = (n: number) => `=${fn}(${Array(n).fill('1').join(',')})`;
    const most = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].find((n) => toExcelFormula(call(n)) !== null)!;
    if (free.includes(fn)) expect(most, fn).toBe(9);
    else expect(under([], [], call(most + 1)), fn).toStrictEqual(['#VALUE']);
  }
  expect(under([], [], '=ROUND(1.234,2,5)', '=TODAY(1)', '=XLOOKUP(1,A1:A2,A1:A2,0,0,1)')).toStrictEqual(['#VALUE', '#VALUE', '#VALUE']);
});

test('a cell or a name alone counts as a range of one cell: empty cells and words are passed over', () => {
  const on = (...f: string[]) =>
    under(
      [
        ['', '10', ''],
        ['', '', 'words'],
        ['', '20', '#5'],
        ['', 'Spare', ''],
      ],
      ['text', 'number', 'text'],
      ...f,
    );
  expect(on('=AVG(B1,B2)', '=MIN(B1,B2)', '=PRODUCT(B1,B2)', '=COUNT(B1,B2)', '=MAX(B1,C2)', '=MEDIAN(B1,B2,B3)')).toStrictEqual([10, 10, 10, 1, 10, 15]);
  expect(on('=SUM(B1,C2)', '=SUM(B1,C2:C3)', '=AVG(B2)', '=PRODUCT(B2)', '=MIN(B2)', '=SUM(B1,1/0)', '=SUM(B1,"words")')).toStrictEqual([10, 10, '#DIV/0', 0, 0, '#DIV/0', '#VALUE']);
  // A box without a tick is not true, and an empty rate is none.
  expect(on('=AND(B1,B2)', '=OR(B1,B2)', '=NPV(B2,B1,B3)')).toStrictEqual([0, 1, 30]);
  // IRR's second argument is a guess, not a cash flow.
  expect(values(grid([['-100', '110', '=IRR(A1:B1)', '=IRR(A1:B1,0.2)']]))[0].slice(2)).toStrictEqual([0.1, 0.1]);
  const named = grid(
    [
      ['Rent', '10', '=SUM(rent,spare)'],
      ['Spare', '', '=COUNT(rent,spare)'],
    ],
    ['name', 'number', 'number'],
  );
  expect(values(named).map((r) => r[2])).toStrictEqual([10, 1]);
});

test('a number that is no date in a date column shows as typed', () => {
  const show = (raw: string) => formatCell(parseLiteral(raw, 'date'), 'date');
  expect(['1000000000', '-1000000000', '20261225', '46381'].map(show)).toStrictEqual(['1000000000', '-1000000000', '20261225', '2026-12-25']);
  expect(formatCell(dateToSerial(9999, 12, 31), 'date')).toBe('9999-12-31');
  expect(values(grid([['1000000000', '="on "&A1']], ['date']))[0][1]).toBe('on 1000000000');
});
