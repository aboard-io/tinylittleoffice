// No typed space is lost in the link. A space at the start or end of a line is written "\ ", and an empty line in a
// block is "". Both read back as typed.
import { expect, test } from 'vitest';
import { parse, sayableRuns, write, type Block, type Doc, type Run } from '../../src/doc/index.ts';

const doc = (...blocks: Block[]): Doc => ({ head: {}, blocks });
const p = (t: string, more: Partial<Extract<Block, { k: 'p' }>> = {}): Block => ({ k: 'p', runs: [{ t }], ...more });
/** The document reads back the same, and is written as expected. */
const keeps = (d: Doc, text: string) => {
  expect(write(d)).toBe(text);
  expect(parse(text)).toStrictEqual(d);
  expect(write(parse(text))).toBe(text);
};

test('a space at the start or end of a line is escaped and kept', () => {
  keeps(doc(p('One. ')), 'One.\\ \n');
  keeps(doc(p('One. One. One. ')), 'One. One. One.\\ \n');
  keeps(doc(p(' One.')), '\\ One.\n');
  keeps(doc(p('  two  ')), '\\  two \\ \n');
  keeps(doc(p(' ')), '\\ \n');
  keeps(doc(p('  ')), '\\ \\ \n');
  // Before attributes, a case found by the random walks: "Portland,  {.right}".
  keeps(doc(p('Portland, ', { a: { cls: ['right'] } })), 'Portland,\\  {.right}\n');
  keeps(doc(p(' ', { a: { id: 'x' } })), '\\  {#x}\n');
  // Each line of a paragraph keeps its own.
  keeps(doc(p('a \n b')), 'a\\ \n\\ b\n');
});

test("a line break at a block's end and an empty line are one backslash", () => {
  keeps(doc(p('a\n')), 'a\n\\\n');
  keeps(doc(p('a\n\nb')), 'a\n\\\nb\n');
  keeps(doc(p('a\n\n')), 'a\n\\\n\\\n');
  keeps(doc(p('\na')), '\\\na\n');
  keeps(doc(p('a\n', { a: { cls: ['right'] } })), 'a\n\\ {.right}\n');
  keeps(doc(p('a\n '), p('b')), 'a\n\\ \n\nb\n');
});

test('a heading, an item, a quote and a table cell keep the spaces at their ends', () => {
  keeps(doc({ k: 'h', level: 2, runs: [{ t: 'Title  ' }] }), '## Title \\ \n');
  keeps(doc({ k: 'h', level: 1, runs: [{ t: ' ' }], a: { cls: ['title'] } }), '# \\  {.title}\n');
  keeps(doc({ k: 'li', depth: 0, runs: [{ t: ' ' }] }), '- \\ \n');
  keeps(doc({ k: 'li', depth: 0, done: false, runs: [{ t: ' a ' }] }, { k: 'li', depth: 1, runs: [{ t: 'b\n' }] }), '- [ ] \\ a\\ \n  - b\n    \\\n');
  keeps(doc({ k: 'quote', runs: [{ t: 'a ' }] }), '> a\\ \n');
  keeps(doc({ k: 'quote', runs: [{ t: 'a\n' }], a: { id: 'q' } }), '> a\n> \\ {#q}\n');
  // An empty line between two lines of a quote is ">".
  keeps(doc({ k: 'quote', runs: [{ t: 'a\n\nb' }] }), '> a\n>\n> b\n');
  keeps(
    doc({
      k: 'table',
      cols: [
        { name: 'A', type: 'text' },
        { name: 'B', type: 'text' },
      ],
      rows: [
        [' ', 'x '],
        [' y', ''],
      ],
    }),
    'A | B\n--- | ---\n\\  | x\\ \n\\ y |\n',
  );
});

test("only an escaped space is kept at a line's end, and plain ones are trimmed", () => {
  expect(parse('a  \n').blocks[0]).toStrictEqual(p('a'));
  expect(parse('a\\\\ \n').blocks[0]).toStrictEqual(p('a\\'));
  expect(parse('a \\  \n').blocks[0]).toStrictEqual(p('a  '));
  // In hand-written text "\ " is a space anywhere, as "\*" is a star.
  expect(parse('a\\ b\n').blocks[0]).toStrictEqual(p('a b'));
  // Marks on spaces alone are dropped, and the spaces are kept.
  const marked: Run[] = [{ t: 'a' }, { t: ' ', b: true }];
  expect(parse(write(doc({ k: 'p', runs: marked })))).toStrictEqual(doc(p('a ')));
  const linked: Run[] = [{ t: 'a ', href: 'https://x.y/' }];
  expect(parse(write(doc({ k: 'p', runs: linked })))).toStrictEqual(doc({ k: 'p', runs: [{ t: 'a', href: 'https://x.y/' }, { t: ' ' }] }));
});

test("a document with no space at a line's end has no escapes", () => {
  for (const text of ['Words\n', '# Title {.title}\n\nOne\ntwo\n', '- a\n  - b\n', '> a\n>\n> b\n', 'A | B\n--- | ---\n1 | 2\n', '<br>\n', '#\n', '-\n']) expect(write(parse(text))).toBe(text);
});

// In Markdown a mark cannot start or end with a space ("**a **" is not bold), so a bold run "a " before "b" is written
// "**a** b", and the space is not bold when read back. An editor that kept it bold would disagree with a server that
// stores the text. So the editor stores its text as the format does (settle in kit/text/textops.ts,
// test/textops.test.ts), and sayableRuns gives that form.
test("a space at a mark's edge is written outside the mark", () => {
  const X = 'https://x.y/';
  const cases: [Run[], string, Run[]][] = [
    [[{ t: 'a ', b: true }, { t: 'b' }], '**a** b', [{ t: 'a', b: true }, { t: ' b' }]],
    [[{ t: 'a ', i: true }, { t: 'b' }], '*a* b', [{ t: 'a', i: true }, { t: ' b' }]],
    [[{ t: 'a ', u: true }, { t: 'b' }], '++a++ b', [{ t: 'a', u: true }, { t: ' b' }]],
    [[{ t: 'a ', s: true }, { t: 'b' }], '~~a~~ b', [{ t: 'a', s: true }, { t: ' b' }]],
    [[{ t: 'a ', h: true }, { t: 'b' }], '==a== b', [{ t: 'a', h: true }, { t: ' b' }]],
    [[{ t: 'a ', c: true }, { t: 'b' }], '`a` b', [{ t: 'a', c: true }, { t: ' b' }]],
    // Before text, the mark starts after the space.
    [[{ t: 'a' }, { t: ' b', b: true }], 'a **b**', [{ t: 'a ' }, { t: 'b', b: true }]],
    // At a line's end the space is escaped and unmarked.
    [[{ t: 'a ', b: true }], '**a**\\ ', [{ t: 'a', b: true }, { t: ' ' }]],
    // A mark on spaces alone is dropped, and a line break has no marks.
    [[{ t: 'a' }, { t: ' ', i: true }, { t: 'b' }], 'a b', [{ t: 'a b' }]],
    [[{ t: 'a\nb', b: true }], '**a**\n**b**', [{ t: 'a', b: true }, { t: '\n' }, { t: 'b', b: true }]],
    // A link keeps a space inside a line, and not one at the line's end.
    [[{ t: 'a ', href: X }, { t: 'b' }], `[a ](${X})b`, [{ t: 'a ', href: X }, { t: 'b' }]],
    [[{ t: 'a ', href: X }], `[a](${X})\\ `, [{ t: 'a', href: X }, { t: ' ' }]],
  ];
  for (const [runs, text, back] of cases) {
    const d = doc({ k: 'p', runs });
    expect(write(d)).toBe(`${text}\n`);
    expect(parse(write(d)).blocks[0], text).toStrictEqual({ k: 'p', runs: back });
    // What sayableRuns gives is what reading the text gives, and it reads back unchanged.
    expect(sayableRuns(runs), text).toStrictEqual(back);
    expect(parse(write(doc({ k: 'p', runs: back })))).toStrictEqual(doc({ k: 'p', runs: back }));
    expect(sayableRuns(back)).toBe(back);
  }
  // A space between two marked words keeps the mark, also in the text.
  const inside: Run[] = [{ t: 'a b', b: true }, { t: ' c' }];
  expect(write(doc({ k: 'p', runs: inside }))).toBe('**a b** c\n');
  expect(sayableRuns(inside)).toBe(inside);
  // In a quote's line a link keeps a space at its start, as the reader does.
  const quote: Run[] = [{ t: ' a', href: X }];
  expect(sayableRuns(quote, true)).toBe(quote);
  expect(sayableRuns(quote)).toStrictEqual([{ t: ' ' }, { t: 'a', href: X }]);
  // The reader has no marks with a space at the edge: "**a **" and "**a\\ **" are plain text.
  expect(parse('**a **b\n').blocks[0]).toStrictEqual(p('**a **b'));
  expect(parse('**a\\ **b\n').blocks[0]).toStrictEqual(p('**a **b'));
});
