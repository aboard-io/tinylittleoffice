// One op as several smaller ones (src/kit/share/pieces.ts), as a journal's entries need it: the same document at the
// end, and after each piece one its text keeps. What the pieces are for is in test/journal.test.ts.
import { expect, test } from 'vitest';
import fc from 'fast-check';
import { applyAll, keptDoc, parse, write, type Doc, type Op } from '../src/doc/index.ts';
import { MAX_ENTRY } from '../backends/journal/journal.ts';
import { MAX_ENTRY as CLIENT_MAX_ENTRY } from '../src/kit/share/journal.ts';
import { opBytes, pieces } from '../src/kit/share/pieces.ts';
import { arbitraryDoc } from './doc/tlo-grammar.ts';

test('any document put in by pieces is that document, and one its text keeps after each', () => {
  fc.assert(
    fc.property(arbitraryDoc(6), ({ blocks }) => {
      const whole: Doc = { head: {}, blocks };
      const op: Op = { op: 'splice', at: 0, n: 0, blocks };
      let doc: Doc = { head: {}, blocks: [] };
      const some = pieces(doc, op, 200);
      for (const piece of some) {
        doc = applyAll(doc, [piece]);
        if (some.length > 1) keptDoc(doc);
      }
      expect(write(doc)).toBe(write(whole));
    }),
    { numRuns: 60 },
  );
});

test('a cut keeps an emoji whole and leaves no space at an end; what has no halves stays one op', () => {
  const doc = parse('Hello.\n');
  const text: Op = { op: 'text', at: 0, from: 0, to: 5, runs: [{ t: 'some words 😀😀😀 and more of them' }] };
  const some = pieces(doc, text, 90);
  expect(some.length).toBeGreaterThan(1);
  for (const op of some) expect(op.op === 'text' && op.runs[0].t.trim()).toBe(op.op === 'text' && op.runs[0].t);
  expect(write(applyAll(doc, some))).toBe('some words 😀😀😀 and more of them.\n');
  for (const op of [
    { op: 'text', at: 0, from: 0, to: 0, runs: [{ t: '😀' }] },
    { op: 'splice', at: 0, n: 1, blocks: [{ k: 'fence', lang: '', body: 'x'.repeat(99) }] },
    { op: 'splice', at: 0, n: 1, blocks: [] },
    { op: 'head', key: 'title', value: 'A title' },
  ] satisfies Op[])
    expect(pieces(doc, op, 5)).toEqual([op]);
  expect(opBytes(text)).toBeGreaterThan(90);
});

test('the client’s largest entry is the service’s', () => expect(CLIENT_MAX_ENTRY).toBe(MAX_ENTRY));
