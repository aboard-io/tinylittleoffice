// A link can unpack to 4 MB, so the time to read, write and draw a document must grow in proportion to its length, or a
// hostile link could freeze the page. Each case here took seconds or minutes when the reader searched the rest of the
// line again from each bracket, mark or space.
import { expect, test } from 'vitest';
import { parse, write } from '../../src/doc/index.ts';
import { clip, wrapText } from '../../src/kit/draw/draw.ts';

const N = 200_000;
const CASES: Record<string, string> = {
  brackets: '['.repeat(N),
  'brackets before a link': '['.repeat(N) + '](https://a.b)',
  notes: '^['.repeat(N / 2),
  'notes inside notes': '^['.repeat(N / 4) + ']'.repeat(N / 4),
  marks: '*a _b ~~c ==d '.repeat(N / 14),
  spaces: 'a' + ' '.repeat(N) + 'a',
  'spaces in bold': '**a' + ' '.repeat(N) + 'a**',
  'spaces in a heading': '# a' + ' '.repeat(N) + 'a',
  'spaces in an edge': '~ a' + ' '.repeat(N) + 'b',
  braces: '{a="'.repeat(N / 4) + '}',
  backslashes: '\\'.repeat(N) + '*a*',
  backticks: '`a'.repeat(N / 2),
  'an address of full stops': 'https://' + '.'.repeat(N) + 'x',
  'a long note named many times': '[^a]: ' + 'x'.repeat(N / 2) + '\n\n' + '[^a]'.repeat(N / 8),
  'fences in a fence': '````\n' + '``` '.repeat(N / 4) + '\n````',
};

test.each(Object.entries(CASES))(
  '%s: read and written in time',
  (_, text) => {
    const start = performance.now();
    const doc = parse(text);
    expect(write(parse(write(doc)))).toBe(write(doc));
    expect(performance.now() - start).toBeLessThan(5000);
  },
  60_000,
);

test('a long word is cut and wrapped quickly, without cutting an emoji in half', () => {
  const start = performance.now();
  expect(clip('['.repeat(N), 600, 17).length).toBeLessThan(200);
  expect(wrapText('x'.repeat(N), 600, 17).join('')).toBe('x'.repeat(N));
  expect(performance.now() - start).toBeLessThan(5000);
  const whole = (s: string) => !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s);
  for (let max = 5; max < 200; max += 3) {
    expect(whole(clip('a🚀b🎉'.repeat(20), max, 17))).toBe(true);
    for (const line of wrapText('a🚀b🎉'.repeat(20), max, 17)) expect(whole(line)).toBe(true);
  }
});
