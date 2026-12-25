// A money column can name its currency: "Price:money(£)", "Price:money(GBP)". It is read leniently and written
// canonically, its amounts are shown in that currency, and typed amounts are read with a symbol or a code.
import { expect, test } from 'vitest';
import { column, columnText, currencyOf, evaluateTable, formatCell, formatMoney, parse, parseLiteral, tableAt, write } from '../../src/doc/index.ts';
import { tableToXlsx } from '../../src/kit/file/xlsx.ts';
import { unzipSync, strFromU8 } from 'fflate';

const gbp = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'GBP' }).format(n);

test('a column head can have a symbol or a code in parentheses after money', () => {
  expect(column('Price:money(£)')).toStrictEqual({ name: 'Price', type: 'money', currency: '£' });
  expect(column('Price:money(GBP)')).toStrictEqual({ name: 'Price', type: 'money', currency: 'GBP' });
  expect(column('Price:money(R$)')).toStrictEqual({ name: 'Price', type: 'money', currency: 'R$' });
  expect(column('Price:money')).toStrictEqual({ name: 'Price', type: 'money' });
  // Read leniently: spaces anywhere, a code in lower case.
  expect(column('Price: money ( gbp )')).toStrictEqual({ name: 'Price', type: 'money', currency: 'GBP' });
  expect(column(' Per night:money( £ ) ')).toStrictEqual({ name: 'Per night', type: 'money', currency: '£' });
  // Only money takes a currency. Other text in parentheses, or after another type, is part of the name.
  expect(column('Cost:number(£)')).toStrictEqual({ name: 'Cost:number(£)', type: 'text' });
  expect(column('Price:money(pounds)')).toStrictEqual({ name: 'Price:money(pounds)', type: 'text' });
  expect(column('Price:money(12)')).toStrictEqual({ name: 'Price:money(12)', type: 'text' });
  expect(column('Price:money()')).toStrictEqual({ name: 'Price:money()', type: 'text' });
  expect(column('Price (£):number')).toStrictEqual({ name: 'Price (£)', type: 'number' });
  expect(currencyOf('kr')).toBe(null);
  expect(currencyOf('₹')).toBe('₹');
  expect(columnText('Price', 'money', 'GBP')).toBe('Price:money(GBP)');
  expect(columnText('Price', 'number', 'GBP')).toBe('Price:number');
});

test('a table with currencies is written back unchanged, or in canonical form', () => {
  const doc = 'Job | Price:money(£) | Abroad:money(EUR) | Cost:number(£)\n--- | --- | --- | ---\nCall-out | 85 | 90 | 1\n';
  expect(write(parse(doc))).toBe(doc);
  expect(parse(write(parse(doc)))).toStrictEqual(parse(doc));
  expect(write(parse('Job | Price: money ( gbp )\n--- | ---\nA | 1\n'))).toBe('Job | Price:money(GBP)\n--- | ---\nA | 1\n');
});

test('formatCell shows the symbol, or the code as the browser writes it, or a dollar', () => {
  expect(formatCell(1234.5, 'money', '£')).toBe('£1,234.50');
  expect(formatCell(-1234.5, 'money', '£')).toBe('-£1,234.50');
  expect(formatCell(1234.5, 'money', 'R$')).toBe('R$1,234.50');
  expect(formatCell(1234.5, 'money')).toBe('$1,234.50');
  expect(formatCell(-3.5, 'money', '')).toBe('-$3.50');
  expect(formatCell(1234.5, 'money', 'GBP')).toBe(gbp(1234.5));
  expect(formatCell(-1234.5, 'money', 'GBP')).toBe(gbp(-1234.5));
  expect(formatMoney(2, 'GBP')).toMatch(/2\.00|2,00/);
  // Only money has a currency.
  expect(formatCell(12, 'number', '£')).toBe('12');
});

test('typed money is read with a symbol or a code on either side, and with commas', () => {
  expect(parseLiteral('£1,200', 'money')).toBe(1200);
  expect(parseLiteral('1200 GBP', 'money')).toBe(1200);
  expect(parseLiteral('GBP 1,200.50', 'money')).toBe(1200.5);
  expect(parseLiteral('-€3.50', 'money')).toBe(-3.5);
  expect(parseLiteral('€-3.50', 'money')).toBe(-3.5);
  expect(parseLiteral('R$ 40', 'money')).toBe(40);
  expect(parseLiteral('12 €', 'money')).toBe(12);
  expect(parseLiteral('$5', 'money')).toBe(5);
  // In other columns a pound sign is text, and a percentage is still a percentage.
  expect(parseLiteral('£1,200', 'number')).toBe('£1,200');
  expect(parseLiteral('5%', 'money')).toBe(0.05);
  expect(parseLiteral('twelve apples', 'money')).toBe('twelve apples');
});

test("in the workbook each money column has its own currency or the document's", () => {
  const t = tableAt(parse('Job | Price:money(£) | Abroad:money(€) | Here:money\n--- | --- | --- | ---\nA | 85 | 90 | 3\n'), 0)!;
  const files = unzipSync(tableToXlsx(t, evaluateTable(t), null, 'CHF'));
  const styles = strFromU8(files['xl/styles.xml']);
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  expect(styles).toContain('formatCode="&quot;£&quot;#,##0.00"');
  expect(styles).toContain('formatCode="&quot;€&quot;#,##0.00"');
  expect(styles).toContain('<cellXfs count="7">');
  expect(sheet).toContain('<c r="B2" s="2"><v>85</v></c>');
  expect(sheet).toContain('<c r="C2" s="4"><v>90</v></c>');
  expect(sheet).toContain('<c r="D2" s="5"><v>3</v></c>');
});

test('an amount is read only where it is surely one: brackets are a minus, and words beside a number leave it words', () => {
  const money = (s: string) => parseLiteral(s, 'money');
  expect(['(500)', '($1,200.50)', '$(500)', '(500) USD', '( 45 )', '(0)'].map(money)).toStrictEqual([-500, -1200.5, -500, -500, -45, 0]);
  expect(['US$5', '5 $US', 'kr 50', '50 kr.', 'Rs.500', '1200 gbp', '$5 USD', '$.50', '- $5', '-$5', '100円', '12 zł', '0.5 BTC', '1e3'].map(money)).toStrictEqual([
    5, 5, 50, 50, 500, 1200, 5, 0.5, -5, -5, 100, 12, 0.5, 1000,
  ]);
  const words = ['12k', '$1.5M', '5M€', 'K$ 5', 'Q1', '5 kg', 'Jan 5', '5 MIO', '~50', '<100', '#12', '3 for 2', '$5/hr', '(-5)', '-(5)', '-$-5', '$0,125', '1,2345', '1.2.3'];
  expect(words.map(money)).toStrictEqual(words);
  // A code in lower case that is a word is that word.
  expect(['all 5', '5 top', 'try 5', 'All 5', 'ALL 5', '5 eur'].map(money)).toStrictEqual(['all 5', '5 top', 'try 5', 'All 5', 5, 5]);
  // A dot may part thousands or decimals. Two parts, or a comma after it, say which; with one, a price for petrol in dollars still reads.
  expect(['1.200,50 €', '€1.200,50', '1.200.000 €', '12,50 €', '1.20 €', '$3.499', '3.499'].map(money)).toStrictEqual([1200.5, 1200.5, 1200000, 12.5, 1.2, 3.499, 3.499]);
  expect(['1.200 €', 'EUR 1.200', '1.200 kr'].map(money)).toStrictEqual(['1.200 €', 'EUR 1.200', '1.200 kr']);
  // A number column takes no currency but the dollar sign, and only commas between thousands.
  expect(['(500)', '1,200', '$1,200', '0,125', '1,2345', '3,5'].map((s) => parseLiteral(s, 'number'))).toStrictEqual(['(500)', 1200, 1200, '0,125', '1,2345', '3,5']);
});
