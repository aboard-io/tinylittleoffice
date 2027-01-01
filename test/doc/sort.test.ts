// A sort: a formula stays with its row, a total stays at the foot, and a running balance runs in the new order.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { evaluateTable, footRow, sortRows, type ColType, type Table } from '../../src/doc/index.ts';
import { RUNS } from './tlo-grammar.ts';

const grid = (rows: string[][], types: ColType[] = []): Table => {
  const n = Math.max(...rows.map((r) => r.length));
  return { cols: Array.from({ length: n }, (_, c) => ({ name: '', type: types[c] ?? 'text' })), rows: rows.map((r) => Array.from({ length: n }, (_, c) => r[c] ?? '')), lock: [], chart: '' };
};
const values = (t: Table) => evaluateTable(t).values;
const isError = (v: unknown) => typeof v === 'string' && v.startsWith('#');
const holds = <T>(arb: fc.Arbitrary<T>, pred: (x: T) => void) => fc.assert(fc.property(arb, pred), { numRuns: RUNS });

test('a sort goes by what each cell comes to, not by its digits', () => {
  const order = (type: ColType, cells: string[], descending = false) => {
    const t = grid(
      cells.map((x) => [x]),
      [type],
    );
    return sortRows(t, 0, descending, values(t)).values.map((r) => r[0]);
  };
  expect(order('money', ['$1,200', '-$5', '$300', '', '$45', '-$50'])).toStrictEqual(['-$50', '-$5', '$45', '$300', '$1,200', '']);
  expect(order('money', ['$1,200', '$45', '', '$300'], true)).toStrictEqual(['$1,200', '$300', '$45', '']);
  expect(order('date', ['3/1/2027', '12/1/2026', '=DATE(2027,1,5)', 'soon', '2026-11-05'])).toStrictEqual(['2026-11-05', '12/1/2026', '=DATE(2027,1,5)', '3/1/2027', 'soon']);
  expect(order('percent', ['50%', '=1/4', '9', '10%'])).toStrictEqual(['9', '10%', '=1/4', '50%']);
  expect(order('number', ['2,000,000', '300', '1,200', '45'])).toStrictEqual(['45', '300', '1,200', '2,000,000']);
});

test('a sort leaves last rows that read their own column where they are; a formula copied down sorts', () => {
  const foot = (...rows: string[]) => footRow(grid(rows.map((r) => r.split('|'))));
  expect(foot('b|5', 'a|3', 'Total|=B1+B2')).toBe(2);
  expect(foot('b|5', 'a|3', 'Total|=SUM(B1,B2)')).toBe(2);
  expect(foot('b|5|1', 'a|3|2', 'Total|=SUM(B1:B2)|3')).toBe(2);
  expect(foot('b|5', 'a|3', '|', 'Subtotal|=B1+B2', 'Tax|=B4*8%', '|', 'Total|=B4+B5')).toBe(3);
  expect(foot('b|5', 'a|3', 'Tax|=B1*0.1', 'Total|=SUM(B1:B3)')).toBe(2);
  expect(foot('b|5', 'a|3', 'Total|=SUM(B1:B2)')).toBe(2);
  // A running total, a balance and a share of the whole are data.
  expect(foot('a|1|=B1', 'b|2|=C1+B2', 'c|3|=C2+B3')).toBe(3);
  expect(foot('a|1|=B1*2', 'b|2|=B2*2')).toBe(2);
});

/** A cash book: a date, words, money in and out, and a balance that runs down it. */
const book = (lines: [string, string, number, number][], opening: 'formula' | 'typed' | 'above', blankAbove = false) => {
  const skip = +blankAbove + +(opening !== 'formula');
  const rows = lines.map(([d, what, x, y], i) => [d, what, String(x), String(y), i + skip || opening === 'above' ? `=E${i + skip}+C${i + skip + 1}-D${i + skip + 1}` : '=C1-D1']);
  const first = { formula: [], typed: [['', 'Opening', '', '', '100']], above: [['', 'Opening', '', '', '=100']] }[opening];
  return grid(
    [...(blankAbove ? [['', 'Cash book']] : []), ...first, ...(blankAbove && opening === 'formula' ? rows.map((r, i) => (i ? r : [...r.slice(0, 4), '=C2-D2'])) : rows)],
    ['date', 'text', 'money', 'money', 'money'],
  );
};

test('property: after a sort by any column a running balance runs in the new order and ends at the same amount', () => {
  const line = fc.tuple(
    fc.integer({ min: 1, max: 28 }).map((d) => `2026-10-${String(d).padStart(2, '0')}`),
    fc.constantFrom('Milk', 'Stamps', 'Cards', ''),
    fc.nat(500),
    fc.nat(500),
  );
  const typedOf = (t: Table) => t.rows.map((r) => r.filter((v) => !v.startsWith('=')).join('|')).sort();
  holds(
    fc.record({
      lines: fc.array(line, { minLength: 3, maxLength: 8 }),
      opening: fc.constantFrom('formula' as const, 'typed' as const, 'above' as const),
      blank: fc.boolean(),
      c: fc.nat(4),
      down: fc.boolean(),
    }),
    ({ lines, opening, blank, c, down }) => {
      const t = book(lines, opening, blank);
      const was = values(t);
      const next = { ...t, rows: sortRows(t, c, down, was, footRow(t)).values };
      const now = values(next);
      expect(now.flat().filter(isError)).toStrictEqual([]);
      expect(typedOf(next)).toStrictEqual(typedOf(t));
      expect(now.at(-1)![4]).toBe(was.at(-1)![4]);
      let run = 0;
      now.forEach((r, i) => i >= +blank && expect(r[4]).toBe((run += r[1] === 'Opening' ? 100 : (r[2] as number) - (r[3] as number))));
      // The lines themselves are in order, under what opens the book.
      const keys = now.slice(+blank + +(opening !== 'formula')).map((r) => r[0] as number);
      if (c === 0) expect(keys).toStrictEqual([...keys].sort((a, b) => (down ? b - a : a - b)));
    },
  );
});

test('a sort keeps in place every column that is one formula copied down over other rows', () => {
  const sorted = (rows: string[][], c: number, down = false) => {
    const t = grid(rows);
    return sortRows(t, c, down, values(t), footRow(t)).values;
  };
  // A loan: the interest reads the balance of the row above, so both stay.
  const loan = grid([['0', '', '', '1000'], ...[2, 3, 4, 5].map((n) => [String(n - 1), '100', `=D${n - 1}*0.01`, `=D${n - 1}+C${n}-B${n}`])]);
  const back = values({ ...loan, rows: sortRows(loan, 0, true, values(loan), footRow(loan)).values });
  expect(back.map((r) => r[0])).toStrictEqual([0, 4, 3, 2, 1]);
  expect(back.map((r) => r[3])).toStrictEqual(values(loan).map((r) => r[3]));
  // Line numbers, and the change since the line above.
  expect(
    sorted(
      [
        ['1', 'b', '5', ''],
        ['=A1+1', 'c', '9', '=C2-C1'],
        ['=A2+1', 'a', '7', '=C3-C2'],
      ],
      1,
    ),
  ).toStrictEqual([
    ['1', 'a', '7', ''],
    ['=A1+1', 'b', '5', '=C2-C1'],
    ['=A2+1', 'c', '9', '=C3-C2'],
  ]);
  // A formula over its own row goes with it, also where one row has a formula of its own.
  expect(
    sorted(
      [
        ['b', '2', '=B1*2'],
        ['c', '3', '=B2*5'],
        ['a', '1', '=B3*5'],
      ],
      0,
    ),
  ).toStrictEqual([
    ['a', '1', '=B1*5'],
    ['b', '2', '=B2*2'],
    ['c', '3', '=B3*5'],
  ]);
});
