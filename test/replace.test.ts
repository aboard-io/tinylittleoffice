// Replace (kit/text/replace.ts): every match in words, notes and tables, whatever its marks; a locked cell, a formula and
// a placed document left alone; undone whole; and the document always what its text reads back as.
import { expect, test } from 'vitest';
import fc from 'fast-check';
import { applyAll, invertAll, parse, write } from '../src/doc/index.ts';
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
