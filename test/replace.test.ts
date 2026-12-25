// Replace (kit/text/replace.ts): every match in words, notes and tables, whatever its marks; a locked cell, a formula and
// a placed document left alone; undone whole; and the document always what its text reads back as.
import { expect, test } from 'vitest';
import fc from 'fast-check';
import { applyAll, evaluateTable, invertAll, parse, tableAt, write, type Doc, type TableBlock } from '../src/doc/index.ts';
import { putWords, replaceWords } from '../src/kit/text/replace.ts';
import { fold } from '../src/kit/share/search.ts';

const put = (text: string, words: string, to: string) => {
  const doc = parse(text);
  const { ops, n } = replaceWords(doc, words, to);
  return [write(applyAll(doc, ops)), n];
};

test('words, marks, a link, a note, an item and a table; case and accents aside', () => {
  expect(put('# Ann {.title}\n\nDear **ann**, [see Ann](https://ann.example/ann) and :cat: ÁNN^[Not **Ann** Lee]\n\n- [ ] ann\n\nWho | Cost\n--- | ---\nAnn | 3\n', 'ann', 'Bo')).toEqual([
    '# Bo {.title}\n\nDear **Bo**, [see Bo](https://ann.example/ann) and :cat: Bo^[Not **Bo** Lee]\n\n- [ ] Bo\n\nWho | Cost\n--- | ---\nBo | 3\n',
    7,
  ]);
  expect(put('one **two** three\n', 'one two', 'four')).toEqual(['four three\n', 1]);
  expect(put('a cat, a cat.\n', 'a cat', '')).toEqual([', .\n', 2]);
  expect(put('words\n', '', 'x')).toEqual(['words\n', 0]);
});

test('a locked cell, a formula and a placed document stay as they are', () => {
  const text = 'A | B\n--- | ---\nrent | =rent\nrent | 2\n{lock=A1}\n\n```write\nrent\n```\n';
  const [after, n] = put(text, 'rent', 'fee');
  expect(n).toBe(1);
  expect(after).toBe(text.replace('rent | 2', 'fee | 2'));
});

test('an emoji before the words does not move them', () => {
  expect(putWords('😀 Ann 👩‍👧 ann', 'ann', 'Bo')).toBe('😀 Bo 👩‍👧 Bo');
  fc.assert(fc.property(fc.string({ unit: 'binary' }), (s) => fold(s).length === s.length));
});

test('any document, any words: what is written reads back the same, and the inverse gives the document back', () => {
  const word = fc.constantFrom('a', 'ab', 'b a', ' ', '**', '|', '- ', '#', '^[a]', '😀', '\\', '[a](https://a.b)', ':cat:', '**a** ');
  const text = fc
    .array(
      fc.array(word, { minLength: 1, maxLength: 6 }).map((w) => w.join('')),
      { minLength: 1, maxLength: 4 },
    )
    .map((l) => l.join('\n\n'));
  fc.assert(
    fc.property(text, fc.constantFrom('a', 'ab', 'b', ' ', 'a b'), fc.constantFrom('', 'x', 'a', ' ', '|', '- ', '# x', '😀', '**'), (t, words, to) => {
      const doc = parse(t);
      const { ops } = replaceWords(doc, words, to);
      const after = applyAll(doc, ops);
      expect(write(parse(write(after)))).toBe(write(after));
      expect(applyAll(after, invertAll(doc, ops))).toEqual(doc);
    }),
    { numRuns: 1500 },
  );
});

test('a rich cell is replaced as a paragraph is; a plain cell of words stays words', () => {
  const cell = (type: string, raw: string, words: string, to: string) => {
    const doc = parse(`A:${type} | B\n--- | ---\n${raw} | z\n`);
    const { ops, n } = replaceWords(doc, words, to);
    const after = applyAll(doc, ops);
    expect(parse(write(after))).toEqual(after);
    return [n, (after.blocks[0] as TableBlock).rows[0][0]];
  };
  expect(cell('rich', '[Acme](https://acme.com/x) of acme', 'acme', 'Beta')).toEqual([2, '[Beta](https://acme.com/x) of Beta']);
  expect(cell('rich', '**Ac**me Inc', 'acme', 'Beta')).toEqual([1, '**Beta** Inc']);
  expect(cell('rich', 'TODO now', 'TODO', '*done*')).toEqual([1, '\\*done\\* now']);
  expect(cell('rich', 'plus 1', 'plus', '=')).toEqual([1, '\\= 1']);
  expect(cell('text', 'plus 1', 'plus', '=')).toEqual([1, "'= 1"]);
  expect(cell('text', 'bond', 'bond', '007')).toEqual([1, "'007"]);
  expect(cell('text', "'007", '007', '008')).toEqual([1, "'008"]);
  expect(cell('money', '$1,200', '200', '300')).toEqual([1, '$1,300']);
  expect(cell('number', '5', '5', '=1+1')).toEqual([1, "'=1+1"]);
  expect(cell('check', 'x', 'x', 'no')).toEqual([0, 'x']);
});

test('any cell, any words: what is written reads back the same, and no words become a formula', () => {
  const word = fc.constantFrom('a', 'ab', 'b a', ' ', '**', '|', '=', '1', "'", '#', '^[a]', '\\', '[a](https://a.b)', ':cat:', '**a** ');
  const cell = fc.array(word, { minLength: 1, maxLength: 5 }).map((w) => w.join(''));
  fc.assert(
    fc.property(cell, cell, fc.constantFrom('a', 'ab', '1', ' '), fc.constantFrom('', 'x', '=', '=1', '|', '12', "'", '**'), (rich, plain, words, to) => {
      const made: Doc = {
        head: {},
        blocks: [
          {
            k: 'table',
            cols: [
              { name: 'A', type: 'rich' },
              { name: 'B', type: 'text' },
            ],
            rows: [[rich, plain]],
          },
        ],
      };
      const doc = parse(write(made));
      const { ops } = replaceWords(doc, words, to);
      const after = applyAll(doc, ops);
      expect(parse(write(after))).toEqual(after);
      expect(applyAll(after, invertAll(doc, ops))).toEqual(doc);
      const [was, now] = [doc, after].map((d) => (d.blocks[0] as TableBlock).rows[0]);
      for (const c of [0, 1]) if (!was[c].startsWith('=')) expect(now[c]).not.toMatch(/^=/);
      if (typeof evaluateTable(tableAt(doc, 0)!).values[0][1] === 'string') expect(typeof evaluateTable(tableAt(after, 0)!).values[0][1]).not.toBe('number');
    }),
    { numRuns: 1500 },
  );
});
