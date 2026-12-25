// References with a "$" ($A$1, $A1, A$1, and in ranges): read, worked out, kept as written, and what a fill, a copy, a
// sort and rows and columns put in or taken out make of them. Then `&`, comparisons of words, the lookups, the total
// row, and the lock at a table's end. Properties by fast-check; a failure names the shrunk case.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  apply,
  applyAll,
  atEnd,
  evaluateTable,
  fillCells,
  footRow,
  formatCell,
  invertAll,
  isError,
  lockText,
  mapRefs,
  parse,
  putCells,
  refText,
  shiftFormula,
  sortRows,
  tableAt,
  write,
  type ColType,
  type Doc,
  type Op,
  type Table,
} from '../../src/doc/index.ts';
import { RUNS } from './tlo-grammar.ts';

const grid = (rows: string[][], types: ColType[] = []): Table => {
  const n = Math.max(...rows.map((r) => r.length));
  return { cols: Array.from({ length: n }, (_, c) => ({ name: '', type: types[c] ?? 'text' })), rows: rows.map((r) => Array.from({ length: n }, (_, c) => r[c] ?? '')), lock: [], chart: '' };
};
const values = (t: Table) => evaluateTable(t).values;
/** What a formula alone in the sixth column of the first row comes to, beside `rows`. */
const work = (f: string, rows: string[][] = [[]], types: ColType[] = []) => values(grid([[...Array.from({ length: 5 }, (_, c) => rows[0][c] ?? ''), f], ...rows.slice(1)], types))[0][5];
const holds = <T>(arb: fc.Arbitrary<T>, pred: (x: T) => void) => fc.assert(fc.property(arb, pred), { numRuns: RUNS });

/** A corner written out, its row and column each with or without a "$". */
const corner = (rows: number, cols: number) => fc.record({ r: fc.nat(rows - 1), c: fc.nat(cols - 1), fixR: fc.boolean(), fixC: fc.boolean() });
type Corner = { r: number; c: number; fixR: boolean; fixC: boolean };
const say = (k: Corner) => `${k.fixC ? '$' : ''}${String.fromCharCode(65 + k.c)}${k.fixR ? '$' : ''}${k.r + 1}`;
const formula = (rows: number, cols: number) =>
  fc
    .tuple(fc.array(corner(rows, cols), { minLength: 1, maxLength: 3 }), corner(rows, cols), corner(rows, cols), fc.constantFrom('SUM', 'MAX', 'COUNT'))
    .map(([ones, a, b, fn]) => ({ ones, a, b, fn, text: `=${ones.map(say).join('+')}+${fn}(${say(a)}:${say(b)})&"$A$1"` }));
const NUMBERS = Array.from({ length: 12 }, (_, r) => Array.from({ length: 8 }, (_, c) => String(r * 10 + c + 1)));

test('a "$" changes what moves, never what is read; the formula is kept as written', () => {
  const rows = [
    ['1', '2'],
    ['3', '4'],
  ];
  expect(['=$A$1', '=$a1', '=A$2+$B$1', '=SUM($A$1:B$2)', '=SUM(A1:$B$2)*2'].map((f) => work(f, rows))).toStrictEqual([1, 1, 5, 10, 20]);
  const text = 'A:number | B:number\n--- | ---\n5 | =$A$1*A$1+SUM($A1:A$1)\n';
  expect(write(parse(text))).toBe(text);
  expect(['=$', '=$A', '=A1$', '=$$A1', '=A$', '=$1'].map((f) => work(f))).toStrictEqual(Array(6).fill('#ERR'));
});

test('property: every reference is read and written the same', () => {
  holds(formula(1000, 26), ({ text }) => {
    expect(mapRefs(text, refText)).toBe(text);
    expect(mapRefs(text.toLowerCase(), refText).toUpperCase()).toBe(text);
    expect(mapRefs(text, () => null)).toBe(text);
  });
});

test('property: with or without its "$"s a formula comes to the same', () => {
  holds(formula(12, 5), ({ text }) => {
    const at = (f: string) => values(grid([...NUMBERS, [f]]))[12][0];
    expect(at(text)).toBe(at(text.replace(/\$(?=[A-Z\d]+[^"]*&)/g, '')));
    expect(isError(at(text))).toBe(false);
  });
});

test('property: filled or copied, a formula is the one a person writes there by hand', () => {
  holds(fc.tuple(formula(5, 5), fc.nat(5), fc.nat(3)), ([{ ones, a, b, fn, text }, dr, dc]) => {
    const by = (k: Corner): Corner => ({ ...k, r: k.fixR ? k.r : k.r + dr, c: k.fixC ? k.c : k.c + dc });
    const hand = `=${ones.map(by).map(say).join('+')}+${fn}(${say(by(a))}:${say(by(b))})&"$A$1"`;
    expect(shiftFormula(text, dr, dc)).toBe(hand);
    // Written down a column beside the numbers, the fill comes to what the hand-written ones come to.
    const t = grid(NUMBERS.map((row, r) => [...row, r === 0 ? text : '']));
    const col = fillCells(t, { r0: 0, c0: 8, r1: 0, c1: 8 }, { r0: 0, c0: 8, r1: 5, c1: 8 }).values.map((x) => x[0]);
    const filled = values(grid(NUMBERS.map((row, r) => [...row, col[r] ?? ''])));
    const down = (k: Corner, n: number): Corner => (k.fixR ? k : { ...k, r: k.r + n });
    for (let n = 0; n <= 5; n++) {
      const f = `=${ones.map((k) => say(down(k, n))).join('+')}+${fn}(${say(down(a, n))}:${say(down(b, n))})&"$A$1"`;
      expect(filled[n][8]).toBe(values(grid(NUMBERS.map((row, r) => [...row, r === n ? f : ''])))[n][8]);
    }
  });
});

test('a share of the total, filled down, divides each row by the one total', () => {
  const t = grid([['60', '=A1/A$4'], ['30'], ['10'], ['=SUM(A1:A3)']]);
  const { values: col } = fillCells(t, { r0: 0, c0: 1, r1: 0, c1: 1 }, { r0: 0, c0: 1, r1: 3, c1: 1 });
  expect(col.map((r) => r[0])).toStrictEqual(['=A1/A$4', '=A2/A$4', '=A3/A$4', '=A4/A$4']);
  expect(values({ ...t, rows: t.rows.map((r, i) => [r[0], col[i][0]]) }).map((r) => r[1])).toStrictEqual([0.6, 0.3, 0.1, 1]);
});

test('property: rows or columns put in anywhere, or blank ones taken out, leave every formula with the same answer', () => {
  const where = fc.record({ rows: fc.boolean(), at: fc.nat(12), n: fc.integer({ min: 1, max: 3 }) });
  holds(fc.tuple(formula(12, 8), where), ([{ text }, { rows, at, n }]) => {
    const doc: Doc = {
      head: {},
      blocks: [{ k: 'table', cols: Array.from({ length: 9 }, (_, c) => ({ name: `N${c}`, type: 'text' as const })), rows: [...NUMBERS.map((r) => [...r, '']), [...Array(8).fill(''), text]] }],
    };
    const cell = (d: Doc) => {
      const t = tableAt(d, 0)!;
      return { f: t.rows.at(-1)!.at(-1)!, v: values(t).at(-1)!.at(-1)! };
    };
    const c = Math.min(at, 8);
    const put: Op = rows
      ? { op: 'rows', at: 0, r: at, n, rows: Array.from({ length: n }, () => []) }
      : { op: 'cols', at: 0, c, n, cols: Array.from({ length: n }, () => ({ name: 'New', type: 'text' as const })) };
    const wider = apply(doc, put);
    expect(cell(wider).v).toBe(cell(doc).v);
    const dollars = (f: string) => [...f.replace(/"[^"]*"/, '')].filter((x) => x === '$').length;
    expect(dollars(cell(wider).f)).toBe(dollars(text));
    expect(cell(apply(wider, rows ? { op: 'rows', at: 0, r: at, n } : { op: 'cols', at: 0, c, n })).v).toBe(cell(doc).v);
  });
});

test('property: rows taken out are out of a range, "$" or not, and a reference to one is #REF', () => {
  holds(fc.tuple(corner(12, 1), corner(12, 1), fc.nat(11)), ([a, b, gone]) => {
    const doc: Doc = {
      head: {},
      blocks: [
        {
          k: 'table',
          cols: [
            { name: 'A', type: 'text' },
            { name: 'B', type: 'text' },
          ],
          rows: [...NUMBERS.map((r) => [r[0], '']), [`=COUNT(${say(a)}:${say(b)})`, `=${say(a)}`]],
        },
      ],
    };
    const [count, one] = values(tableAt(apply(doc, { op: 'rows', at: 0, r: gone, n: 1 }), 0)!).at(-1)!;
    const [lo, hi] = [Math.min(a.r, b.r), Math.max(a.r, b.r)];
    const left = hi - lo + 1 - +(gone >= lo && gone <= hi);
    expect(count).toBe(left || '#REF');
    expect(one).toBe(a.r === gone ? '#REF' : Number(NUMBERS[a.r][0]));
  });
});

test('property: sorted, each row keeps its share of the total, and its running total starts at the first row still', () => {
  holds(fc.uniqueArray(fc.integer({ min: 1, max: 99 }), { minLength: 2, maxLength: 8 }), (xs) => {
    const n = xs.length;
    const t = grid([...xs.map((x, i) => [String(x), `=A${i + 1}/A$${n + 1}`, `=SUM(A$1:A${i + 1})`]), [`=SUM(A1:A${n})`]]);
    expect(footRow(t)).toBe(n);
    const sorted = values({ ...t, rows: [...sortRows(t, 0, false, values(t), n).values, t.rows[n]] });
    const total = xs.reduce((a, b) => a + b, 0);
    let run = 0;
    [...xs]
      .sort((a, b) => a - b)
      .forEach((x, i) => {
        expect(sorted[i].slice(0, 2)).toStrictEqual([x, x / total]);
        expect(sorted[i][2]).toBe((run += x));
      });
    expect(sorted[n][0]).toBe(total);
  });
});

test('& joins words, numbers and dates; comparisons read words in any case, an empty cell as none', () => {
  const rows = [['Rent', '1200.5', '2027-03-01', '', '#3 Main St']];
  const on = (f: string) => work(f, rows, ['text', 'number', 'date']);
  expect(on('=A1&": "&B1')).toBe('Rent: 1200.5');
  expect(on('="Due "&C1&D1&"."')).toBe('Due 2027-03-01.');
  expect(on('=1+1&2*3')).toBe('26');
  expect(on('="say ""hi"""&""')).toBe('say "hi"');
  expect(on('=E1&"!"')).toBe('#3 Main St!');
  expect(on('=A1&A9/0')).toBe('#DIV/0');
  expect(['=A1="rent"', '=A1<>"Rent"', '=D1=""', '=D1=0', '=A1=""', '=B1>"a"', '="a"<"B"', '=A1&"x"="RENTx"'].map(on)).toStrictEqual([1, 0, 1, 1, 0, 0, 1, 1]);
  expect(on('=IF(A1="Rent", "home", "other")')).toBe('home');
  expect(on('=A1+1')).toBe('#VALUE');
  // Words that write a number, in a column of words, are it to a sign or a function that wants one number; a range passes over them.
  expect(['=A1*B1', '=-C1', '=ROUND(A1, 1)', '=SUM(A1:C1)', '=D1+1'].map((f) => work(f, [['6%', '200', '$1,250.50', 'x']]))).toStrictEqual([12, -1250.5, 0.1, 200, '#VALUE']);
  expect(on('=SUMIF(B1:B1, ">"&1000)')).toBe(1200.5);
  // Words that start with "#" are words: only the engine's own codes are errors.
  expect(work('=COUNT(A1:B1)', [['#3 Main St', '5']])).toBe(1);
  expect(work('=COUNT(A1:B1)', [['#N/A', '5']])).toBe('#N/A');
});

test('what rounds to nothing is drawn without a sign', () => {
  expect([formatCell(-2.5e-10, 'money'), formatCell(-2.5e-10, 'money', 'EUR').replace(/[^-\d]/g, ''), formatCell(-2.5e-10, 'number'), formatCell(-1e-12, 'percent')]).toStrictEqual([
    '$0.00',
    '000',
    '0',
    '0%',
  ]);
  expect([formatCell(-0.01, 'money'), formatCell(-3, 'number')]).toStrictEqual(['-$0.01', '-3']);
});

test('XLOOKUP and VLOOKUP: an exact match unless told, the nearest when asked, #N/A for nothing found', () => {
  const rows = [
    ['Run', '3', '0', 'F'],
    ['Piano', '30', '60', 'D'],
    ['Swim', '', '70', 'C'],
    ['', '9', '90', 'A'],
  ];
  const on = (f: string) => work(f, rows);
  expect(on('=XLOOKUP("piano", A1:A4, B1:B4)')).toBe(30);
  expect(on('=XLOOKUP(30, $B$1:$B$4, $A$1:$A$4)')).toBe('Piano');
  expect(on('=XLOOKUP("Swim", A1:A4, B1:B4)')).toBeNull();
  expect(on('=XLOOKUP("Golf", A1:A4, B1:B4)')).toBe('#N/A');
  expect(on('=XLOOKUP("Golf", A1:A4, B1:B4, "none")')).toBe('none');
  expect(on('=XLOOKUP(E1, A1:A4, B1:B4)')).toBe('#N/A');
  expect(on('=XLOOKUP("Piano", A2:D2, A1:D1)')).toBe('Run');
  expect([85, 90, 60, 5].map((x) => on(`=XLOOKUP(${x}, C1:C4, D1:D4, "", -1)`))).toStrictEqual(['C', 'A', 'D', 'F']);
  expect(on('=XLOOKUP(61, C1:C4, D1:D4, "", 1)')).toBe('C');
  expect(['=XLOOKUP("Run", A1:A4, B1:B3)', '=XLOOKUP("Run", A1:B2, C1:D2)', '=XLOOKUP("Run", A1:A4)', '=VLOOKUP("Run", A1:B4, 0)'].map(on)).toStrictEqual(Array(4).fill('#VALUE'));
  expect(on('=VLOOKUP("swim", A1:D4, 4)')).toBe('C');
  expect(on('=VLOOKUP("Run", A1:D4, 2, FALSE)')).toBe(3);
  expect(on('=VLOOKUP(65, C1:D4, 2)')).toBe('#N/A');
  expect(on('=VLOOKUP(65, C1:D4, 2, TRUE)')).toBe('D');
  expect(on('=VLOOKUP("Run", A1:B4, 3)')).toBe('#REF');
  expect(on('=IFERROR(VLOOKUP("Golf", A1:B4, 2), "none")')).toBe('none');
  expect(['=IFERROR(1/0, 7)', '=IFERROR(4, 7)', '=IFERROR(1/0)', '=IFERROR(E1, 7)', '=1+#REF'].map(on)).toStrictEqual([7, 4, '#VALUE', null, '#REF']);
});

test('the foot of a table: its total row and what follows from it; more data under a total is no foot', () => {
  const foot = (...rows: string[]) => footRow(grid(rows.map((r) => r.split('|'))));
  expect(foot('Rent|5', 'Food|4', 'Total|=SUM(B1:B2)')).toBe(2);
  expect(foot('Rent|5', 'Food|4', '', 'Total|=SUM(B1:B2)', 'Average|=AVG(B$1:B$2)')).toBe(3);
  // Words typed as names in the first row are not added up.
  expect(foot('What|How much', 'Rent|5', 'Food|4', 'Total|=SUM(B2:B3)')).toBe(3);
  // The tax and the grand total; the pay typed under the total and what is left of it.
  expect(foot('Pen||5', 'Ink||4', 'Subtotal||=SUM(C1:C2)', 'Tax|8%|=C3*8%', 'Total||=C3+C4')).toBe(2);
  expect(foot('Rent|5', 'Food|4', 'Spent|=SUM(B1:B2)', 'Pay|12', 'Left|=B4-B3')).toBe(2);
  // No total: none at all, one that leaves a row out, one with more data under it, a row's own sum, a running total, parts with their own totals.
  expect(foot('Rent|5', 'Food|4')).toBe(2);
  expect(foot('Rent|5', 'Food|4', 'Fun|3', 'Total|=SUM(B1:B2)')).toBe(4);
  expect(foot('Rent|5', 'Food|4', 'Total|=SUM(B1:B2)', 'Fun|3')).toBe(4);
  expect(foot('a|1|2|=SUM(B1:C1)', 'b|1|2|=SUM(B2:C2)', 'c|1|2|=SUM(B3:C3)')).toBe(3);
  expect(foot('a|1|=SUM(B$1:B1)', 'b|2|=SUM(B$1:B2)', 'c|3|=SUM(B$1:B3)')).toBe(3);
  expect(foot('a|=COUNTIF(A$1:A1, A1)', 'b|=COUNTIF(A$1:A1, A2)', 'a|=COUNTIF(A$1:A2, A3)', 'a|=COUNTIF(A$1:A3, A4)')).toBe(4);
  expect(foot('a|1', 'b|2', 'Sum|=SUM(B1:B2)', 'c|3', 'd|4', 'Sum|=SUM(B4:B5)', 'All|=B3+B6')).toBe(7);
  expect(foot('')).toBe(0);
});

test('the lock stays where it was written as rows and columns come and go at the end of a table, in the head or on the table', () => {
  const lockOf = (d: Doc, at: number) => lockText(tableAt(d, at)!.lock);
  const body = 'A | B\n--- | ---\n1 | 2\n3 | =SUM(B1:B4)\n';
  for (const [text, at] of [
    [`---\nlock: B1:B4\n---\n${body}`, 0],
    [`Words.\n\n${body}{lock=B1:B4 chart=bar}\n`, 1],
  ] as const) {
    const doc = parse(text);
    const more = putCells(doc, at, 2, 0, [['5'], ['6']]);
    const longer = applyAll(doc, more);
    expect(lockOf(longer, at)).toBe('B1:B4');
    expect(tableAt(longer, at)!.rows.map((r) => r.join())).toStrictEqual(['1,2', '3,=SUM(B1:B4)', '5,', '6,']);
    expect(applyAll(longer, invertAll(doc, more))).toStrictEqual(doc);
    const shorter = atEnd(longer, { op: 'rows', at, r: 2, n: 2 });
    expect(applyAll(longer, shorter)).toStrictEqual(doc);
    // A row put in among the others still carries it.
    expect(lockOf(apply(doc, { op: 'rows', at, r: 1, n: 1, rows: [[]] }), at)).toBe('B1:B5');
  }
});

test('a range to the last row or column stays inside the sheet when lines are put in, and still ends there', () => {
  const doc = parse('A:number | B:number | C:number\n--- | --- | ---\n1 | 2 | =SUM(A1:A1000)\n3 | 4 | =SUM(A2:Z2)\n5 | 6 | =SUM(A2:A999)\n7 | 8 | =SUM($A$1000:$A$1)\n9 | 10 | =A1000\n');
  const col = (d: Doc) => tableAt(d, 0)!.rows.map((r) => r.at(-1));
  expect(col(apply(doc, { op: 'rows', at: 0, r: 1, n: 2, rows: [[], []] }))).toStrictEqual(['=SUM(A1:A1000)', '', '', '=SUM(A4:Z4)', '=SUM(A4:A1000)', '=SUM($A$1:$A$1000)', '=#REF']);
  expect(col(apply(doc, { op: 'rows', at: 0, r: 0, n: 1, rows: [[]] }))).toStrictEqual(['', '=SUM(A2:A1000)', '=SUM(A3:Z3)', '=SUM(A3:A1000)', '=SUM($A$2:$A$1000)', '=#REF']);
  expect(col(apply(doc, { op: 'cols', at: 0, c: 1, n: 1, cols: [{ name: 'New', type: 'number' }] }))[1]).toBe('=SUM(A2:Z2)');
  expect(col(apply(doc, { op: 'rows', at: 0, r: 2, n: 1 }))).toStrictEqual(['=SUM(A1:A1000)', '=SUM(A2:Z2)', '=SUM($A$1:$A$1000)', '=A999']);
  expect(col(apply(parse('A | B\n--- | ---\n1 | =SUM(B1:Z1)\n'), { op: 'cols', at: 0, c: 0, n: 1 }))).toStrictEqual(['=SUM(A1:Z1)']);
});
