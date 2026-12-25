// Compares two documents block by block (kit/text/diff.ts).
import { test, expect } from 'vitest';
import { blocksOf, diff, diffLines, tally } from '../src/kit/text/diff.ts';

test('the longest common run is kept, and the rest is deleted or inserted in order', () => {
  expect(diffLines(['a', 'b', 'c'], ['a', 'c', 'd'])).toEqual([
    { kind: ' ', line: 'a' },
    { kind: '-', line: 'b' },
    { kind: ' ', line: 'c' },
    { kind: '+', line: 'd' },
  ]);
  expect(diffLines([], ['x'])).toEqual([{ kind: '+', line: 'x' }]);
  expect(diffLines(['x'], [])).toEqual([{ kind: '-', line: 'x' }]);
  expect(diffLines([], [])).toEqual([]);
});

test('documents are compared by blocks, with the head as one line for each field', () => {
  expect(blocksOf('---\ntitle: Plan\n---\n# Goals\n\nShip it\non Friday\n\n- one\n- two\n')).toEqual(['title: Plan', '# Goals', 'Ship it\non Friday', '- one', '- two']);
  const changes = diff('---\ntitle: Plan\n---\n# Goals\n\n- one\n- two\n', '---\ntitle: Plan, revised\n---\n# Goals\n\n- one\n- three\n');
  expect(changes).toEqual([
    { kind: '-', line: 'title: Plan' },
    { kind: '+', line: 'title: Plan, revised' },
    { kind: ' ', line: '# Goals' },
    { kind: ' ', line: '- one' },
    { kind: '-', line: '- two' },
    { kind: '+', line: '- three' },
  ]);
  expect(tally(changes)).toEqual({ removed: 2, added: 2 });
  // The same document written in two ways has no difference.
  expect(tally(diff('* one\n* two\n', '- one\n- two\n'))).toEqual({ removed: 0, added: 0 });
});
