// The sheet's model under Node, with no DOM: how a document is read as a sheet, and the ops each command gives.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { strFromU8, unzipSync } from 'fflate';
import { pageSvg } from '../../../kit/draw/draw.ts';
import { applyAll, evaluateTable, footRow, invertAll, isError, parse, tableAt, write, type Doc } from '../../../doc/index.ts';
import { chartData, suggestChart } from '../../../kit/draw/chart.ts';
import { csv } from '../../../kit/file/csv.ts';
import { toExcelFormula } from '../../../kit/file/xlsx.ts';
import {
  addColumn,
  closed,
  deleteRows,
  holdRef,
  insertRows,
  moveRows,
  putRect,
  reorderRefs,
  rowsMoved,
  readSheet,
  removable,
  removeColumn,
  rename,
  setCell,
  setChart,
  setLock,
  setType,
  sortBy,
} from '../model.ts';
import { chartOf, chartOfSheet, gridPage, sheetPages, sheetToCsv, tablePage } from '../view.ts';
import { templates } from '../templates.ts';
import def from '../def.ts';
import { fillCells, clearCells, sortRows } from '../../../doc/index.ts';

const SHEET = 'Item | Cost:money\n--- | ---\nRent | 1200\nFood | 450\nTotal | =SUM(B1:B2)\n';
const MODEL =
  '---\nchart: sankey\nlock: C1:C2\n---\nFrom | To | Amount:number | Assumption:name | Value:number\n--- | --- | --- | --- | ---\nVisitors | Signups | =visitors*rate/100 | Visitors | 1000\nVisitors | Bounced | =visitors-C1 | Rate | 10\n{big=Visitors}\n';

/** Applies the ops and writes the text. */
const after = (text: string, ops: (doc: Doc) => import('../../../doc/index.ts').Op[] | null) => {
  const doc = parse(text);
  return write(applyAll(doc, ops(doc) ?? []));
};
const colA = (text: string) => tableAt(parse(text), 0)!.rows.map((r) => r[0]);

test('reads at least three columns, the values and the headline', () => {
  const v = readSheet(parse(SHEET));
  expect(v.at).toBe(0);
  expect(v.cols.map((c) => c.name)).toEqual(['Item', 'Cost', 'ColC']);
  expect(v.table.cols).toHaveLength(2);
  expect(v.values[2][1]).toBe(1650);
  expect(v.used).toEqual({ rows: 3, cols: 2 });
  expect(v.big).toBeNull();
  const m = readSheet(parse(MODEL));
  expect(m.values[0][2]).toBe(100);
  expect(m.table.chart).toBe('sankey');
  expect(m.big).toEqual({ label: 'Visitors', value: '1,000' });
  // A headline given by reference is named by its column and the first text in its row, or by the column's letter if it
  // has no name.
  expect(readSheet(parse('Week | Raised:money\n--- | ---\nOct 5 | 900\nOct 12 | 1400\n{big=B2}\n')).big).toEqual({ label: 'Raised, Oct 12', value: '$1,400.00' });
  expect(readSheet(parse('ColA | ColB\n--- | ---\nx | 1\n{big=B1}\n')).big).toEqual({ label: 'B1', value: '1' });
  expect(readSheet(parse('')).at).toBe(-1);
  expect(readSheet(parse('')).cols).toHaveLength(3);
});

test('typing in a blank document makes a table with three columns', () => {
  expect(after('', (d) => setCell(d, 0, 2, 'four'))).toBe('ColA | ColB:number | ColC\n--- | --- | ---\n| |  | four\n');
  // Typing past the third column adds columns up to that one.
  expect(after('', (d) => setCell(d, 1, 3, 'x'))).toBe('ColA | ColB:number | ColC | ColD\n--- | --- | --- | ---\n| |  |  |\n| |  |  | x\n');
  // Clearing the last cell removes the empty rows at the end. Clearing a cell past the last row writes nothing.
  expect(after(SHEET, (d) => setCell(d, 2, 0, ''))).toBe('Item | Cost:money\n--- | ---\nRent | 1200\nFood | 450\n| | =SUM(B1:B2)\n');
  expect(setCell(parse(SHEET), 9, 0, '')).toEqual([]);
  expect(setCell(parse(SHEET), 0, 0, 'Rent')).toEqual([]);
  // The op is one `cells` rectangle, after any rows it needs.
  const ops = setCell(parse(SHEET), 3, 1, '=B3*2');
  expect(ops.map((o) => o.op)).toEqual(['rows', 'cells']);
});

test("a formula's references past the last row do not change as cells are typed", () => {
  const formulas = (text: string) => tableAt(parse(text), 0)!.rows.flatMap((r) => r.filter((v) => v.startsWith('=')));
  const four = '=SUM(A1:A4)';
  // The sum is written first, then the four numbers under it one at a time.
  let text = after('', (d) => setCell(d, 0, 2, four));
  for (let r = 0; r < 5; r++) text = after(text, (d) => setCell(d, r, 0, '10'));
  expect(formulas(text)).toEqual([four]);
  expect(readSheet(parse(text)).values[0][2]).toBe(40);
  // A last cell that is cleared and typed again is still in the sum.
  const last = 'A | B\n--- | ---\n1 | =SUM(A1:A3)\n2 | =A3*2\n3 |\n';
  const cleared = after(last, (d) => putRect(d, clearCells({ r0: 2, r1: 2, c0: 0, c1: 0 })));
  expect(formulas(cleared)).toEqual(['=SUM(A1:A3)', '=A3*2']);
  expect(formulas(after(cleared, (d) => setCell(d, 2, 0, '30')))).toEqual(['=SUM(A1:A3)', '=A3*2']);
  // A column typed past the last one.
  expect(formulas(after('A | B | C\n--- | --- | ---\n=D1 | =SUM(A1:E1) | x\n', (d) => setCell(d, 0, 3, '5')))).toEqual(['=D1', '=SUM(A1:E1)']);
  // Undo restores the document.
  const doc = parse(last);
  const ops = putRect(doc, clearCells({ r0: 2, r1: 2, c0: 0, c1: 0 }));
  expect(write(applyAll(applyAll(doc, ops), invertAll(doc, ops)))).toBe(write(doc));
});

test('sorting rows keeps each formula reading its own row', () => {
  const rent = 'Who | Room:number | Share:number\n--- | --- | ---\nDana | 120 | =B1*2\nAnn | 200 | =SUM(B2:B2)*2\nBob | 90 | =B3/SUM(B1:B3)*820\n';
  const shares = (text: string) => Object.fromEntries(readSheet(parse(text)).values.map((r) => [r[0], r[2]]));
  const was = { Dana: 240, Ann: 400, Bob: 180 };
  expect(shares(rent)).toEqual(was);
  const byName = after(rent, (d) => sortBy(d, 0));
  expect(colA(byName)).toEqual(['Ann', 'Bob', 'Dana']);
  expect(shares(byName)).toEqual(was);
  expect(tableAt(parse(byName), 0)!.rows.map((r) => r[2])).toEqual(['=SUM(B1:B1)*2', '=B2/SUM(B1:B3)*820', '=B3*2']);
  expect(colA(after(rent, (d) => sortBy(d, 2)))).toEqual(['Bob', 'Dana', 'Ann']);
  expect(colA(after(rent, (d) => sortBy(d, 2, true)))).toEqual(['Ann', 'Dana', 'Bob']);
});

test('formulas follow when rows are inserted and deleted', () => {
  const put = after(SHEET, (d) => insertRows(d, 1, 1));
  expect(colA(put)).toEqual(['Rent', '', 'Food', 'Total']);
  expect(tableAt(parse(put), 0)!.rows[3][1]).toBe('=SUM(B1:B3)');
  expect(put.startsWith('Item | Cost:money\n')).toBe(true);
  const gone = after(put, (d) => deleteRows(d, 0, 0));
  expect(colA(gone)).toEqual(['', 'Food', 'Total']);
  expect(tableAt(parse(gone), 0)!.rows[2][1]).toBe('=SUM(B1:B2)');
  // Past the last row there is nothing to insert before or delete.
  expect(insertRows(parse(SHEET), 8, 2)).toEqual([]);
  expect(deleteRows(parse(SHEET), 8, 9)).toEqual([]);
  // Deleting the last row also removes empty rows above it.
  expect(after('a | b\n--- | ---\n1 | 2\n| |\n3 | 4\n', (d) => deleteRows(d, 2, 2))).toBe('a | b\n--- | ---\n1 | 2\n');
});

test('columns can be added anywhere, and deleted while more than one is left', () => {
  const four = after('', (d) => setCell(d, 0, 3, 'four'));
  const a1 = after(four, (d) => setCell(d, 0, 0, '=D1'));
  const five = after(a1, (d) => addColumn(d, 2));
  const t = tableAt(parse(five), 0)!;
  expect(t.cols.map((c) => c.name)).toEqual(['ColA', 'ColB', 'ColC', 'ColD', 'ColE']);
  expect(t.rows[0]).toEqual(['=E1', '', '', '', 'four']);
  const v = readSheet(parse(five));
  expect(removable(v, 0)).toBe(true);
  expect(removable(v, 2)).toBe(true);
  const back = after(five, (d) => removeColumn(d, readSheet(d), 2));
  expect(tableAt(parse(back), 0)!.cols.map((c) => c.name)).toEqual(['ColA', 'ColB', 'ColC', 'ColD']);
  expect(tableAt(parse(back), 0)!.rows[0]).toEqual(['=D1', '', '', 'four']);
  // A column with content can be deleted. References to it become #REF, and later columns move left.
  expect(tableAt(parse(after(five, (d) => removeColumn(d, readSheet(d), 4))), 0)!.rows).toEqual([['=#REF', '', '', '']]);
  // The last column cannot be deleted, nor one that is drawn but not written (a sheet draws at least three).
  const one = readSheet(parse('Item\n---\nRent\n'));
  expect(removable(one, 0)).toBe(false);
  expect(removable(one, 2)).toBe(false);
  expect(removable(readSheet(parse(SHEET)), 2)).toBe(false);
  // A locked column moves with its neighbors.
  const locked = '---\nlock: C1\n---\nItem | Gap | Cost:money | Note\n--- | --- | --- | ---\nRent |  | =1200 | paid\n';
  const lv = readSheet(parse(locked));
  expect(removable(lv, 1)).toBe(true);
  expect(removable(lv, 0)).toBe(true);
  const out = after(locked, (d) => removeColumn(d, lv, 1));
  expect(out).toContain('lock: B1');
  expect(tableAt(parse(out), 0)!.cols.map((c) => `${c.name}:${c.type}`)).toEqual(['Item:text', 'Cost:money', 'Note:text']);
});

test('a column is named after its type until it is renamed', () => {
  const dated = after(SHEET, (d) => setType(d, 2, 'date'));
  expect(dated.startsWith('Item | Cost:money | Date:date\n')).toBe(true);
  const named = after(dated, (d) => rename(d, 2, 'Paid on'));
  expect(named.startsWith('Item | Cost:money | Paid on:date\n')).toBe(true);
  const text = after(named, (d) => setType(d, 2, 'text'));
  expect(text.startsWith('Item | Cost:money | Paid on\n')).toBe(true);
  // Clearing the name restores the default: the letter for text, the type's name for others.
  expect(after(text, (d) => rename(d, 2, '')).startsWith('Item | Cost:money | ColC\n')).toBe(true);
  expect(after(named, (d) => rename(d, 2, ' ')).startsWith('Item | Cost:money | Date:date\n')).toBe(true);
  // A second date column is "Date D".
  expect(after(dated, (d) => setType(d, 3, 'date')).startsWith('Item | Cost:money | Date:date | Date D:date\n')).toBe(true);
});

test('sort, fill, clear and paste write rectangles, and only sort moves locked cells', () => {
  const sorted = after(SHEET, (d) => sortBy(d, 1, true));
  expect(colA(sorted)).toEqual(['Rent', 'Food', 'Total']);
  expect(colA(after(SHEET, (d) => sortBy(d, 1, false)))).toEqual(['Food', 'Rent', 'Total']);
  // Typed amounts and dates sort by value, and a total row stays last, also when it adds cells one by one.
  const bills = (total: string) =>
    `Item | Cost:money | Due:date | Qty:number\n--- | --- | --- | ---\nRent | $1,200 | 3/1/2027 | 1\nFood | $45 | 12/1/2026 | 2\nFun | $300 | 2027-01-05 | 3\nTotal | ${total} | | 6\n`;
  for (const total of ['=B1+B2+B3', '=SUM(B1,B2,B3)', '=SUM(B1:B3)']) {
    expect(colA(after(bills(total), (d) => sortBy(d, 1)))).toEqual(['Food', 'Fun', 'Rent', 'Total']);
    expect(colA(after(bills(total), (d) => sortBy(d, 2)))).toEqual(['Food', 'Fun', 'Rent', 'Total']);
  }
  const assumptions = (text: string) => tableAt(parse(after(text, (d) => sortBy(d, 4, false))), 0)!.rows.map((r) => r[3]);
  expect(assumptions(MODEL.replace('=visitors-C1', '=visitors*2'))).toEqual(['Rate', 'Visitors']);
  // The last row's =visitors-C1 would read itself in the first, so it stays.
  expect(assumptions(MODEL)).toEqual(['Visitors', 'Rate']);
  // Fill down from the first row of a block.
  const doc = parse(SHEET);
  const filled = write(applyAll(doc, putRect(doc, fillCells(tableAt(doc, 0)!, { r0: 2, c0: 1, r1: 2, c1: 1 }, { r0: 2, c0: 1, r1: 4, c1: 1 }))));
  expect(tableAt(parse(filled), 0)!.rows.map((r) => r[1])).toEqual(['1200', '450', '=SUM(B1:B2)', '=SUM(B2:B3)', '=SUM(B3:B4)']);
  // Clearing the last rows removes them.
  expect(write(applyAll(doc, putRect(doc, clearCells({ r0: 1, c0: 0, r1: 2, c1: 1 }))))).toBe('Item | Cost:money\n--- | ---\nRent | 1200\n');
  // An ordinary write leaves a locked cell alone. sortRows forces its rectangle.
  const model = parse(MODEL);
  expect(write(applyAll(model, putRect(model, { r: 0, c: 2, values: [['5']] })))).toContain('=visitors*rate/100');
  expect(write(applyAll(model, putRect(model, sortRows(tableAt(model, 0)!, 4), true)))).toContain('Rate | 10');
  // A new chart goes above the table. Changing its kind keeps its position, and removing it removes the position.
  expect(after(SHEET, (d) => setChart(d, 'bar'))).toBe('---\nchart: bar\nchart-at: top\n---\n' + SHEET);
  expect(setChart(parse(SHEET), 'bar')).toEqual([
    { op: 'head', key: 'chart', value: 'bar' },
    { op: 'head', key: 'chart-at', value: 'top' },
  ]);
  const above = after(SHEET, (d) => setChart(d, 'bar'));
  expect(after(above, (d) => setChart(d, 'pie'))).toBe('---\nchart: pie\nchart-at: top\n---\n' + SHEET);
  expect(after(above, (d) => setChart(d, ''))).toBe(SHEET);
  expect(after('---\nchart: line\n---\n' + SHEET, (d) => setChart(d, 'bar'))).toBe('---\nchart: bar\n---\n' + SHEET);
  expect(setLock(parse(SHEET), { r0: 2, c0: 1, r1: 2, c1: 1 }, true)).toEqual([{ op: 'head', key: 'lock', value: 'B3' }]);
  // A chart stored as an attribute on the table stays there (see tableAt in the kernel).
  const attributed = parse('A | B:number\n--- | ---\nx | 1\n{chart=bar}\n');
  expect(write(applyAll(attributed, setChart(attributed, 'pie')))).toBe('A | B:number\n--- | ---\nx | 1\n{chart=pie}\n');
  const bare = parse('Words\n\nA | B:number\n--- | ---\nx | 1\n{big=B1}\n');
  expect(write(applyAll(bare, setChart(bare, 'bar')))).toBe('---\nchart: bar\nchart-at: top\n---\nWords\n\nA | B:number\n--- | ---\nx | 1\n{big=B1}\n');
  expect(after(MODEL, (d) => setChart(d, ''))).not.toContain('chart:');
  expect(after(SHEET, (d) => setLock(d, { r0: 2, c0: 1, r1: 2, c1: 1 }, true))).toBe('---\nlock: B3\n---\n' + SHEET);
  expect(after(MODEL, (d) => setLock(d, { r0: 0, c0: 2, r1: 0, c1: 2 }, false))).not.toContain('lock:');
  // On a blank document, adding a chart first makes the table.
  expect(after('', (d) => setChart(d, 'pie'))).toBe('---\nchart: pie\nchart-at: top\n---\nColA | ColB:number | ColC\n--- | --- | ---\n');
});

test('all templates are canonical documents with a drawn headline', () => {
  const all = templates();
  // Everyday ones first, then work and groups, calculators and models. Blank is the app's own page, before them.
  expect(all.map((x) => x.id)).toEqual([
    'budget',
    'household',
    'expenses',
    'savings',
    'habits',
    'reading',
    'workout',
    'training',
    'timesheet',
    'split',
    'tracker',
    'schedule',
    'grades',
    'members',
    'seating',
    'poll',
    'fundraising',
    'invoices',
    'inventory',
    'pettycash',
    'rates',
    'mortgage',
    'loan',
    'converter',
    'bracket',
    'months',
    'subscription',
    'cafe',
    'freelancer',
    'fund',
  ]);
  expect(new Set(all.map((x) => x.name)).size).toBe(all.length);
  for (const tpl of all) {
    expect(write(parse(tpl.doc)), tpl.id).toBe(tpl.doc);
    expect(tpl.doc.endsWith('\n')).toBe(true);
    // A complete document: a title, a blurb and no placeholder text.
    expect(def.title(tpl.doc), tpl.id).not.toBe('');
    expect(tpl.blurb.length, tpl.id).toBeGreaterThan(20);
    expect(tpl.doc, tpl.id).not.toMatch(/lorem|ipsum|TODO|TBD|xxx/i);
    // Dates are in this year or the next.
    for (const [y] of tpl.doc.matchAll(/\b20\d\d(?=-\d\d-\d\d)/g)) expect(['2026', '2027'], tpl.id).toContain(y);
    const v = readSheet(parse(tpl.doc));
    expect(v.used.rows, tpl.id).toBeGreaterThan(2);
    // The thumbnail in the templates list is its chart, or the grid with its text.
    const small = def.view(tpl.doc, { small: true });
    expect(small, tpl.id).toHaveLength(1);
    expect(small[0].svg.length, tpl.id).toBeGreaterThan(500);
    // No cell of a template is an error.
    expect(
      v.values.flat().filter((x) => typeof x === 'string' && x.startsWith('#')),
      tpl.id,
    ).toEqual([]);
  }
  for (const id of ['subscription', 'cafe', 'freelancer', 'fund']) {
    const v = readSheet(parse(all.find((x) => x.id === id)!.doc));
    expect(v.big, id).not.toBeNull();
    expect(v.big!.value, id).not.toBe('');
    expect(v.table.chart).toBe('sankey');
    expect(tablePage(v).svg).toContain(v.big!.value);
    expect(sheetPages(all.find((x) => x.id === id)!.doc)).toHaveLength(2);
  }
  // A few results, worked out by hand.
  const value = (id: string, r: number, c: number) => readSheet(parse(all.find((x) => x.id === id)!.doc)).values[r][c];
  expect(value('household', 11, 7)).toBe(5861);
  expect(value('split', 4, 5)).toBeCloseTo(517.65);
  expect(value('split', 2, 6)).toBeCloseTo(-954.95);
  expect(value('grades', 0, 7)).toBe('A');
  expect(value('inventory', 1, 7)).toBe('Order now');
  expect(value('bracket', 6, 6)).toBe('Old Town Athletic');
  expect(value('converter', 4, 2)).toBe(176.7);
  expect(value('pettycash', 8, 5)).toBeCloseTo(147.16);
  expect(readSheet(parse(all.find((x) => x.id === 'fundraising')!.doc)).big).toEqual({ label: 'Raised so far, Oct 26', value: '$21,730.00' });
  expect(readSheet(parse(all.find((x) => x.id === 'savings')!.doc)).big).toEqual({ label: 'Still to go', value: '$2,300.00' });
  for (const id of ['poll', 'fundraising']) expect(sheetPages(all.find((x) => x.id === id)!.doc)[0].svg, id).toBe(chartOf(readSheet(parse(all.find((x) => x.id === id)!.doc)))!.svg);
  // On a card the chart comes first, whether it is above or below the table. A sheet with no chart shows its table.
  const below = '---\nchart: bar\n---\nMonth | Sales:number\n--- | ---\nJan | 10\nFeb | 20\n';
  expect(sheetPages(below)[0].svg).toBe(tablePage(readSheet(parse(below))).svg);
  expect(sheetPages(below, false, false, true)).toHaveLength(1);
  expect(sheetPages(below, false, false, true)[0].svg).toBe(chartOf(readSheet(parse(below)))!.svg);
  expect(def.view(below, { still: true, card: true })[0].svg).toBe(chartOf(readSheet(parse(below)))!.svg);
  expect(def.view(SHEET, { still: true, card: true })[0].svg).toBe(tablePage(readSheet(parse(SHEET))).svg);
  expect(def.blank()).toBe('');
  expect(def.title('---\ntitle: Rent\n---\n' + SHEET)).toBe('Rent');
  expect(def.retitle(SHEET, 'Rent')).toBe('---\ntitle: Rent\n---\n' + SHEET);
  expect(def.retitle('---\ntitle: Rent\n---\n' + SHEET, '')).toBe(SHEET);
});

test('pages draw the table or the chart, and thumbnails the chart if there is one', () => {
  const v = readSheet(parse(SHEET));
  const page = tablePage(v);
  expect(page.svg).toContain('Total');
  expect(page.svg).toContain('$1,650.00');
  expect(page.alt).toContain('Rent, $1,200.00');
  const grid = gridPage(v);
  expect(grid.svg).toContain('>A<');
  expect(grid.svg).toContain('>5<');
  expect(sheetPages('', true)[0].alt).toBe('Empty sheet');
  expect(def.view(SHEET)).toHaveLength(1);
  expect(def.view('---\nchart: bar\n---\n' + SHEET)).toHaveLength(2);
  expect(chartOf(readSheet(parse('---\nchart: bar\n---\n' + SHEET)))!.svg).toContain('<rect');
  // Drawn small inside another document, a sheet with a chart is drawn as its chart.
  expect(def.view('---\nchart: pie\n---\n' + SHEET, { small: true })[0].svg).toContain('<path');
});

test('CSV and Excel have the column names, then values or formulas', () => {
  expect(sheetToCsv(parse(SHEET), ',')).toBe('Item,Cost\r\nRent,"$1,200.00"\r\nFood,$450.00\r\nTotal,"$1,650.00"\r\n');
  expect(sheetToCsv(parse('a | b:number\n--- | ---\n1.5 | 2\n'), ';')).toBe('a;b\r\n1,5;2\r\n');
  expect(toExcelFormula('=AVG(A1:A3)')).toBe('AVERAGE(A1:A3)');
  const named = new Map([['VISITORS', [0, 4] as [number, number]]]);
  expect(toExcelFormula('=visitors*2', named, 1)).toBe('E2*2');
  // A "$" is kept, and its row still shifts by one for the row of names.
  expect(toExcelFormula('=b1/$B$4+sum(A$1:a3)', undefined, 1)).toBe('B2/$B$5+SUM(A$2:A4)');
  // Text as typed, functions under Excel's names, and exact lookups written with their argument.
  expect(toExcelFormula('="Due "&workdays(A1,B1)&"""b1"""')).toBe('"Due "&NETWORKDAYS(A1,B1)&"""b1"""');
  expect(toExcelFormula('=vlookup("a,b", A1:C9, if(1,2,3))+XLOOKUP(1,A1:A2,B1:B2)+VLOOKUP(1,A1:B2,2,TRUE)')).toBe(
    'VLOOKUP("a,b", A1:C9, IF(1,2,3),FALSE)+_xlfn.XLOOKUP(1,A1:A2,B1:B2)+VLOOKUP(1,A1:B2,2,TRUE)',
  );
  expect(toExcelFormula('=1+#REF')).toBe('1+#REF!');
  // A newer function has Excel's prefix, and a chain of powers has brackets, since Excel reads one from the left.
  expect(toExcelFormula('=days(B1,A1)')).toBe('_xlfn.DAYS(B1,A1)');
  const excel = (f: string) => toExcelFormula(f);
  expect(excel('=2^3^2')).toBe('2^(3^2)');
  expect(excel('=2^3^2^1+1')).toBe('2^(3^(2^1))+1');
  expect(excel('=-2^-3^2*4')).toBe('-2^(-3^2)*4');
  expect(excel('=SUM(A1^A2^2,(1+1)^SUM(1,2)^2%)/2^1E-3^2')).toBe('SUM(A1^(A2^2),(1+1)^(SUM(1,2)^2%))/2^(1E-3^2)');
  expect(excel('="2^3^2"&2^2&"^"&3^2=4')).toBe('"2^3^2"&2^2&"^"&3^2=4');
  expect(excel('=-2^2')).toBe('-2^2');
  const xlsx = def.exports!.find((x) => x.ext === 'xlsx')!.build(MODEL, { def, title: '', link: '' }) as Uint8Array;
  expect(xlsx.length).toBeGreaterThan(500);
  expect([xlsx[0], xlsx[1]]).toEqual([0x50, 0x4b]);
  const csv = def.exports!.find((x) => x.ext === 'csv')!.build(SHEET, { def, title: '', link: '' }) as Uint8Array;
  expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(csv).startsWith('\ufeffItem')).toBe(true);
  const svg = new TextDecoder().decode(def.exports!.find((x) => x.ext === 'chart.svg')!.build(MODEL, { def, title: '', link: '' }) as Uint8Array);
  expect(svg).toContain('<svg');
  expect(svg).toContain('<path');
});

test('escaped text is exported as text, not as a formula', () => {
  const kept = "Item | Note:rich | Total:number\n--- | --- | ---\n'=SUM(1) | \\\\=SUM(2) | =1+1\n";
  expect(sheetToCsv(parse(kept), ',')).toBe("Item,Note,Total\r\n'=SUM(1),'=SUM(2),2\r\n");
  const book = def.exports!.find((x) => x.ext === 'xlsx')!.build(kept, { def, title: '', link: '' }) as Uint8Array;
  const sheet = strFromU8(unzipSync(book)['xl/worksheets/sheet1.xml']);
  // The text is written as inline strings without its escape. The one formula is a formula.
  expect([...sheet.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1])).toStrictEqual(['Item', 'Note', 'Total', '=SUM(1)', '=SUM(2)']);
  expect([...sheet.matchAll(/<f>([^<]*)<\/f>/g)].map((m) => m[1])).toStrictEqual(['1+1']);
});

test('the workbook has check boxes as numbers, a broken formula as text, and the arguments Excel needs', () => {
  const text = 'Task | Done:check | N:number\n--- | --- | ---\na | x | 1.5\nb | no | =ROUND(C1)\n=SUM(B1:B1000) | | =SUM(C$1:C$1000)+C1000\n=garbage(( | | =A4&"!"\n=ABS(1,2) | | =IF(C1)\n';
  const book = def.exports!.find((x) => x.ext === 'xlsx')!.build(text, { def, title: '', link: '' }) as Uint8Array;
  const files = unzipSync(book);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  expect(sheet).toMatch(/<c r="B2" s="4"><v>1<\/v><\/c>/);
  expect(sheet).toMatch(/<c r="B3" s="4"><v>0<\/v><\/c>/);
  expect(strFromU8(files['xl/styles.xml'])).toContain('formatCode="[=1]&quot;☑&quot;;[=0]&quot;☐&quot;;General"');
  expect([...sheet.matchAll(/<f>([^<]*)<\/f>/g)].map((m) => m[1])).toEqual(['ROUND(C2,0)', 'SUM(B2:B1001)', 'SUM(C$2:C$1001)+C1001', 'A5&amp;&quot;!&quot;', 'IF(C2,1,0)']);
  expect([...sheet.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1])).toEqual(['Task', 'Done', 'N', 'a', 'b', '=garbage((', '=ABS(1,2)']);
  expect(['=ROUNDUP(A1)', '=rounddown( A1 )', '=ROUND(ABS(A1),2)', '=ROUND()', '=TODAY()', '=IF(A1>5,"a,b")', '=COUNT()', '=ROUND (A1, 1)'].map((f) => toExcelFormula(f))).toEqual([
    'ROUNDUP(A1,0)',
    'ROUNDDOWN( A1 ,0)',
    'ROUND(ABS(A1),2)',
    null,
    'TODAY()',
    'IF(A1>5,"a,b",0)',
    null,
    'ROUND (A1, 1)',
  ]);
});

test('charts take labels from the first column and flows from From, To and Amount', () => {
  const v = readSheet(parse('Month | Sales:number | Costs:number\n--- | --- | ---\nJan | 10 | 4\nFeb | 12 | 5\nMar | 15 | 6\nApr | 11 | 4\n'));
  const d = chartOfSheet(v);
  expect(d.labels).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
  expect(d.series.map((s) => s.name)).toEqual(['Sales', 'Costs']);
  expect(suggestChart(d)).toBe('line');
  expect(
    suggestChart(
      chartData([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
    ),
  ).toBe('pie');
  const m = chartOfSheet(readSheet(parse(MODEL)));
  expect(m.flows).toHaveLength(2);
  expect(
    suggestChart(
      chartData(
        [
          ['A', 'B', 5],
          ['B', 'C', 3],
        ],
        ['From', 'To', 'Amount'],
      ),
    ),
  ).toBe('sankey');
  expect(chartOf(readSheet(parse(MODEL)))!.svg.match(/<path/g)).toHaveLength(2);
});

test('when rows move, formulas and the lock follow them', () => {
  // Food moves up past Rent. The total still sums both, and a reference to Food follows it.
  const text = 'Item | Cost:money | Note\n--- | --- | ---\nRent | 1200 | =B2\nFood | 450 |\nTotal | =SUM(B1:B2) |\n';
  expect(after(text, (d) => moveRows(d, 1, 1, -1))).toBe('Item | Cost:money | Note\n--- | --- | ---\nFood | 450 |\nRent | 1200 | =B1\nTotal | =SUM(B1:B2) |\n');
  // Two rows move down past the third.
  expect(colA(after(text, (d) => moveRows(d, 0, 1, 1)))).toEqual(['Total', 'Rent', 'Food']);
  expect(after(text, (d) => moveRows(d, 0, 1, 1))).toContain('Total | =SUM(B2:B3)');
  // The last row can move down into the blank row under it. The first cannot move up.
  expect(colA(after(text, (d) => moveRows(d, 2, 2, 1)))).toEqual(['Rent', 'Food', '', 'Total']);
  expect(moveRows(parse(text), 0, 0, -1)).toEqual([]);
  expect(rowsMoved(1, 2, -1)(0)).toBe(2);
  expect(reorderRefs('="B1"&B1', rowsMoved(0, 0, 1))).toBe('="B1"&B2');
  // A row that moves within a sum's range stays in the sum, also at its ends. A "$" stays with its end of the range.
  const three = 'Item | Cost:number\n--- | ---\nRent | 1\nFood | 2\nFun | 4\nTotal | =SUM(B$1:$B3)\n';
  for (const [from, by] of [
    [0, 1],
    [0, 2],
    [1, 1],
    [2, -1],
    [2, -2],
  ]) {
    const moved = after(three, (d) => moveRows(d, from, from, by));
    expect(moved).toContain('Total | =SUM(B$1:$B3)');
    expect(readSheet(parse(moved)).values[3][1]).toBe(7);
  }
  // A row that moves down past the total leaves the sum.
  expect(after(three, (d) => moveRows(d, 2, 2, 1))).toBe('Item | Cost:number\n--- | ---\nRent | 1\nFood | 2\nTotal | =SUM(B$1:$B2)\nFun | 4\n');
  // The lock moves with the rows it covers.
  expect(after(MODEL, (d) => moveRows(d, 0, 0, 1))).toContain('lock: C1:C2');
  expect(after(MODEL, (d) => moveRows(d, 1, 1, 1))).toContain('lock: C1, C3');
});

test('a row inserted right above a total is included in it', () => {
  const total = (r: number, text = SHEET) =>
    after(text, (d) => insertRows(d, r, 1))
      .split('\n')
      .find((l) => l.startsWith('Total'));
  expect([0, 1, 2, 3].map((r) => total(r))).toEqual(['Total | =SUM(B1:B3)', 'Total | =SUM(B1:B3)', 'Total | =SUM(B1:B3)', 'Total | =SUM(B1:B2)']);
  expect(
    total(
      2,
      SHEET.replace('B1:B2', () => '$B$1:B$2'),
    ),
  ).toBe('Total | =SUM($B$1:B$3)');
  // All formulas in the footer that add the same rows are extended. A sum that is not a total follows the kernel's
  // rule.
  expect(after(SHEET + 'Average | =AVG(B1:B2)\n', (d) => insertRows(d, 2, 2))).toContain('Total | =SUM(B1:B4)\nAverage | =AVG(B1:B4)\n');
  expect(after('A:number | B\n--- | ---\n1 | =SUM(A1:A2)\n2 |\n3 |\n', (d) => insertRows(d, 2, 1))).toContain('=SUM(A1:A2)');
  // All ranges over the same rows are extended, inside or beside the table. A running total and a range over some of
  // the rows are not.
  const bill =
    'Item | Cost:number | Paid | Run:number | Who | Share:number\n--- | --- | --- | --- | --- | ---\nPizza | 48 | Ann | =SUM(B$1:B1) | Ann | =SUMIF(C$1:C$3, E1, B$1:B$3)-B$4/2\nWine | 30 | Bo | =SUM(B$1:B2) | Bo | =SUMIF(C$1:C$3, E2, B$1:B$3)-B$4/2\nCab | 22 | Ann | =SUM(B$1:B3) | Last two | =SUM(B2:B3)\nTotal | =SUM(B1:B3) |  |  |  |\n';
  const ends = (text: string) => tableAt(parse(text), 0)!.rows.map((x) => [x[3], x[5]].join(' '));
  const under = after(bill, (d) => insertRows(d, 3, 1));
  expect(ends(under)).toEqual(['=SUM(B$1:B1) =SUMIF(C$1:C$4, E1, B$1:B$4)-B$5/2', '=SUM(B$1:B2) =SUMIF(C$1:C$4, E2, B$1:B$4)-B$5/2', '=SUM(B$1:B3) =SUM(B2:B3)', ' ', ' ']);
  expect(ends(after(bill, (d) => insertRows(d, 0, 1)))[1]).toBe('=SUM(B$2:B2) =SUMIF(C$1:C$4, E2, B$1:B$4)-B$5/2');
  // One undo reverts it.
  const doc = parse(SHEET);
  const ops = insertRows(doc, 2, 1);
  expect(applyAll(applyAll(doc, ops), invertAll(doc, ops))).toStrictEqual(doc);
});

test('a chart leaves out the total row', () => {
  const d = chartOfSheet(readSheet(parse(SHEET)));
  expect([d.labels, d.series.map((s) => s.values)]).toEqual([['Rent', 'Food'], [[1200, 450]]]);
  expect(chartOfSheet(readSheet(parse(SHEET.replace('=SUM(B1:B2)', '1650')))).labels).toEqual(['Rent', 'Food', 'Total']);
});

test('missing closing brackets are added to a formula, and text is left as typed', () => {
  expect(['=SUM(B1:B4', '=ROUND(SUM(B1:B4)/(2+1', '=IF(A1="(", 1, 2', '=SUM(B1:B4)'].map(closed)).toEqual(['=SUM(B1:B4)', '=ROUND(SUM(B1:B4)/(2+1))', '=IF(A1="(", 1, 2)', '=SUM(B1:B4)']);
  for (const same of ['(a', '=SUM(', '=SUM(B1,', '=IF(A1="b', '=B1)']) expect(closed(same)).toBe(same);
});

test('F4 cycles the reference at the caret through its four absolute forms', () => {
  let at = { raw: '=B2*C1', caret: 6 };
  const seen = Array.from({ length: 4 }, () => (at = holdRef(at.raw, at.caret)!));
  expect(seen).toEqual([
    { raw: '=B2*$C$1', caret: 8 },
    { raw: '=B2*C$1', caret: 7 },
    { raw: '=B2*$C1', caret: 7 },
    { raw: '=B2*C1', caret: 6 },
  ]);
  expect(holdRef('=B2*C1', 1)!.raw).toBe('=$B$2*C1');
  expect(holdRef('=SUM(A1:B3)', 8)).toEqual({ raw: '=SUM($A$1:$B$3)', caret: 14 });
  for (const [f, caret] of [
    ['=2+"A1"', 6],
    ['=B2+1', 5],
    ['A1', 2],
  ] as const)
    expect(holdRef(f, caret), f).toBeNull();
});

test('an option column is written in the header and round-trips', () => {
  const text = 'Task | Status:option\n--- | ---\nBrief | GOOD\nDesign | GREAT\nBuild | 3\n';
  const doc = parse(text);
  expect(tableAt(doc, 0)!.cols[1]).toEqual({ name: 'Status', type: 'option' });
  expect(write(doc)).toBe(text);
  const v = readSheet(doc);
  expect(v.values.map((r) => r[1])).toEqual(['GOOD', 'GREAT', 3]);
  // Choosing the type from a column's menu names the column after it.
  expect(after('A | ColB\n--- | ---\nx | y\n', (d) => setType(d, 1, 'option'))).toBe('A | Option:option\n--- | ---\nx | y\n');
  // The page and the CSV have the values as text.
  expect(sheetToCsv(doc, ',')).toBe('Task,Status\r\nBrief,GOOD\r\nDesign,GREAT\r\nBuild,3\r\n');
  expect(tablePage(v).svg).toContain('GREAT');
});

test('"chart-at: top" draws the chart above the table in pages and exports', () => {
  const below = '---\nchart: bar\n---\nMonth | Sales:number\n--- | ---\nJan | 10\nFeb | 20\n';
  const above = '---\nchart: bar\nchart-at: top\n---\nMonth | Sales:number\n--- | ---\nJan | 10\nFeb | 20\n';
  expect(write(parse(above))).toBe(above);
  expect(tableAt(parse(above), 0)!.above).toBe(true);
  expect(tableAt(parse(below), 0)!.above).toBeUndefined();
  const [first, second] = sheetPages(above);
  expect(first.svg).toBe(chartOf(readSheet(parse(above)))!.svg);
  expect(second.svg).toContain('Jan');
  const [one, two] = sheetPages(below);
  expect(one.svg).toContain('Jan');
  expect(two.svg).toBe(chartOf(readSheet(parse(below)))!.svg);
  // For a table inside another document, the position is an attribute beside the chart.
  const inText = parse('Words\n\nA | B:number\n--- | ---\nx | 1\n{chart=bar chart-at=top}\n');
  expect(tableAt(inText, 1)!.above).toBe(true);
  expect(write(inText)).toBe('Words\n\nA | B:number\n--- | ---\nx | 1\n{chart=bar chart-at=top}\n');
});

test('a rich column is drawn formatted and exported without Markdown marks', () => {
  const text = 'Note:rich | B:number\n--- | ---\n**big** *news* | 1\n';
  const v = readSheet(parse(text));
  expect(sheetToCsv(parse(text), ',')).toBe('Note,B\r\nbig news,1\r\n');
  const svg = tablePage(v).svg;
  expect(svg).toContain('<tspan font-weight="600">big</tspan>');
  expect(svg).toContain('<tspan font-style="italic">news</tspan>');
  expect(svg).not.toContain('**');
  expect(gridPage(v).svg).toContain('big news');
});

// The sha1 of each page's SVG, for a page and for a small drawing on a slide. The `thumb` option must not change them.
const sha1 = (pages: { w: number; h: number; svg: string }[]) =>
  createHash('sha1')
    .update(pages.map((p) => pageSvg(p)).join('\n'))
    .digest('hex');
const SHEET10 =
  'Month | Rent:money | Food:money | Power:money | Water:money | Phone:money | Travel:money | Fun:money | Gifts:money | Total:money\n--- | --- | --- | --- | --- | --- | --- | --- | --- | ---\nJan | 1200 | 450 | 80 | 30 | 40 | 120 | 90 | 20 | =SUM(B1:I1)\nFeb | 1200 | 430 | 85 | 30 | 40 | 110 | 60 | 0 | =SUM(B2:I2)\n';

test("a wide sheet's thumbnail is landscape with only its first six columns", () => {
  const thumb = def.view(SHEET10, { small: true, thumb: true });
  expect(thumb).toHaveLength(1);
  const [p] = thumb;
  expect(p.w).toBeGreaterThan(p.h);
  expect(p.w / p.h).toBeCloseTo(4 / 3, 1);
  expect(p.svg).toContain('>F<');
  expect(p.svg).not.toContain('>G<');
  expect(p.svg).toContain('Phone');
  expect(p.svg).not.toContain('Travel');
  // All the row numbers it draws are inside the page.
  const ys = [...p.svg.matchAll(/<text[^>]*y="([\d.]+)"/g)].map((m) => +m[1]);
  expect(Math.max(...ys)).toBeLessThan(p.h);
  expect(sha1(def.view(SHEET10))).toBe('78dc69955792d8020b4d4ed63d7fdac2d318a981');
  expect(sha1(def.view(SHEET10, { small: true }))).toBe('06cfaaab79287d051cc9c208ddef8fd30d3815b6');
  // A sheet with a chart has the chart as its thumbnail, which is already landscape.
  const chart = def.view('---\nchart: bar\n---\n' + SHEET10, { small: true, thumb: true })[0];
  expect(chart.w).toBeGreaterThan(chart.h);
});

test('words that a spreadsheet would read as a formula have an apostrophe in the CSV', () => {
  const cells = (...words: string[]) => csv([words]).trimEnd();
  expect(sheetToCsv(parse(`Link | B\n--- | ---\n'=HYPERLINK("http://e.vil";"x") | 1\n`), ',')).toBe(`Link,B\r\n"'=HYPERLINK(""http://e.vil"";""x"")",1\r\n`);
  // The column's name, and the words that a formula makes.
  expect(sheetToCsv(parse('@SUM(1) | B\n--- | ---\n="="&"1+1" | =0-5\n'), ',')).toBe("'@SUM(1),B\r\n'=1+1,-5\r\n");
  expect(cells('@home', '\t=1', '\r=1', "+cmd|' /C calc'!A0", '-SUM(1)', '=1')).toBe(`'@home,'\t=1,"'\r=1",'+cmd|' /C calc'!A0,'-SUM(1),'=1`);
  // Phone numbers, negative numbers and other words stay as they are.
  expect(cells('+44 20 7946 0958', '-5', '-$1.50', '- milk', 'a=b', "'Tis", 'me@x.example')).toBe("+44 20 7946 0958,-5,-$1.50,- milk,a=b,'Tis,me@x.example");
});

test('the words of a CSV are read back by taking off the apostrophe', () => {
  const guarded = /^'(?='*(?:[=@\t\r]|[+-][^]*[(!|]))/;
  fc.assert(
    fc.property(fc.string({ unit: fc.constantFrom("'", '=', '@', '\t', '\r', '+', '-', '(', '|', '"', ',', 'a', '1', '\n') }), (words) => {
      const line = csv([[words]]).slice(0, -2);
      const cell = line.startsWith('"') ? line.slice(1, -1).replace(/""/g, '"') : line;
      expect(cell).not.toMatch(/^[=@\t\r]|^[+-][^]*[(!|]/);
      expect(cell.replace(guarded, '')).toBe(words);
    }),
  );
});

test('a template sorted by any column has no new error, and its totals come to the same', () => {
  // The cup's semifinals name the winners of certain rows, so its rows have one order.
  for (const { id, doc: text } of templates().filter((x) => x.id !== 'bracket')) {
    const doc = parse(text);
    const t = tableAt(doc, 0)!;
    const was = evaluateTable(t).values;
    const totals = (v: typeof was) => v.slice(footRow(t)).map((r) => r.map((x) => (typeof x === 'number' ? +x.toFixed(6) : x)));
    for (let c = 0; c < t.cols.length; c++)
      for (const down of [false, true]) {
        const now = evaluateTable(tableAt(applyAll(doc, sortBy(doc, c, down)), 0)!).values;
        expect(now.flat().filter(isError), `${id} by ${t.cols[c].name}`).toStrictEqual(was.flat().filter(isError));
        expect(totals(now), `${id} by ${t.cols[c].name}`).toStrictEqual(totals(was));
      }
  }
});
