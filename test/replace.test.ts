// Replace (kit/text/replace.ts) changes all matches in text, notes and tables, whatever their marks. It skips locked
// cells, formulas and inner documents, and can be undone.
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

test('it replaces in text, links, notes, items and tables, ignoring case and accents', () => {
  expect(put('# Ann {.title}\n\nDear **ann**, [see Ann](https://ann.example/ann) and :cat: ÁNN^[Not **Ann** Lee]\n\n- [ ] ann\n\nWho | Cost\n--- | ---\nAnn | 3\n', 'ann', 'Bo')).toEqual([
    '# Bo {.title}\n\nDear **Bo**, [see Bo](https://ann.example/ann) and :cat: Bo^[Not **Bo** Lee]\n\n- [ ] Bo\n\nWho | Cost\n--- | ---\nBo | 3\n',
    7,
  ]);
  expect(put('one **two** three\n', 'one two', 'four')).toEqual(['four three\n', 1]);
  expect(put('a cat, a cat.\n', 'a cat', '')).toEqual([', .\n', 2]);
  expect(put('words\n', '', 'x')).toEqual(['words\n', 0]);
});

test('a locked cell, a formula and an inner document stay as they are', () => {
  const text = 'A | B\n--- | ---\nrent | =rent\nrent | 2\n{lock=A1}\n\n```write\nrent\n```\n';
  const [after, n] = put(text, 'rent', 'fee');
  expect(n).toBe(1);
  expect(after).toBe(text.replace('rent | 2', 'fee | 2'));
});

test('an emoji before the match does not shift it', () => {
  expect(putWords('😀 Ann 👩‍👧 ann', 'ann', 'Bo')).toBe('😀 Bo 👩‍👧 Bo');
  fc.assert(fc.property(fc.string({ unit: 'binary' }), (s) => fold(s).length === s.length));
});

test('any replacement reads back the same, and its inverse restores the document', () => {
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
