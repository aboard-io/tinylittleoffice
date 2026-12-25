// The grammar of the format (docs/kernel.md), one test for each shape. Each is read as its block, and written back
// unchanged if canonical, or else in canonical form.
import { expect, test } from 'vitest';
import { parse, write, type Block, type Doc } from '../../src/doc/index.ts';

const same = (text: string) => expect(write(parse(text))).toBe(text);
const li = (depth: number, t: string, more: Partial<Extract<Block, { k: 'li' }>> = {}): Block => ({ k: 'li', depth, runs: t ? [{ t }] : [], ...more });

test('header: key: value lines between ---, written only if it is not empty', () => {
  const doc = parse('---\nTitle: "Hello there"\nchart: bar\n...\nWords\n');
  expect(doc.head).toStrictEqual({ title: 'Hello there', chart: 'bar' });
  same('---\ntitle: Hello there\nchart: bar\n---\nWords\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'Words' }] }] })).toBe('Words\n');
  expect(write({ head: { a: '', b: 'two\nlines' }, blocks: [] })).toBe('---\nb: two lines\n---\n');
  // Not a header: a line that is not key: value.
  expect(parse('---\nnot a header\n---\n').blocks.map((b) => b.k)).toStrictEqual(['hr', 'p', 'hr']);
});

test('attributes: {#id .cls key=value} at the end of a block, after a table, or on a fence', () => {
  const doc = parse('# Head {#top .big note="a b" x=1}\n\na | b\n--- | ---\n1 | 2\n{chart=bar}\n\n```sheet {#s .wide}\nx\n```\n\nliteral \\{#braces}\n');
  expect(doc.blocks[0].a).toStrictEqual({ id: 'top', cls: ['big'], kv: { note: 'a b', x: '1' } });
  expect(doc.blocks[1].a).toStrictEqual({ kv: { chart: 'bar' } });
  expect(doc.blocks[2].a).toStrictEqual({ id: 's', cls: ['wide'] });
  expect(doc.blocks[3]).toStrictEqual({ k: 'p', runs: [{ t: 'literal {#braces}' }] });
  same('# Head {#top .big note="a b" x=1}\n\na | b\n--- | ---\n1 | 2\n{chart=bar}\n\n```sheet {#s .wide}\nx\n```\n\nliteral \\{#braces}\n');
  // Braces that do not read as attributes need no escape.
  same('just {braces} here\n');
  same('- [ ] Renew passport {.star due=2027-03-01}\n');
  // Values before classes are written with the classes first.
  expect(write({ head: {}, blocks: [li(0, 'x', { a: { kv: { due: '1' }, cls: ['star'] } })] })).toBe('- x {.star due=1}\n');
});

test('headings: one to six #, with optional closing #s, and {.title} for the title', () => {
  const doc = parse('# One #\n## Two\n###### Six ###\n# Title {.title}\n');
  expect(doc.blocks.map((b) => b.k === 'h' && [b.level, b.runs[0]?.t])).toStrictEqual([
    [1, 'One'],
    [2, 'Two'],
    [6, 'Six'],
    [1, 'Title'],
  ]);
  expect(doc.blocks[3].a).toStrictEqual({ cls: ['title'] });
  same('# One\n\n## Two\n\n###### Six\n\n# Title {.title}\n');
});

test('lists: bullets, numbers, tasks, nesting and continued lines', () => {
  const doc = parse('- a\n    * b\n        + c\n1. one\n2) two\n- [x] done\n- [ ] not\n- first line\n  second line\n');
  expect(doc.blocks.map((b) => b.k === 'li' && [b.depth, b.runs.map((r) => r.t).join(''), b.ord, b.done])).toStrictEqual([
    [0, 'a', undefined, undefined],
    [1, 'b', undefined, undefined],
    [2, 'c', undefined, undefined],
    [0, 'one', true, undefined],
    [0, 'two', true, undefined],
    [0, 'done', undefined, true],
    [0, 'not', undefined, false],
    [0, 'first line\nsecond line', undefined, undefined],
  ]);
  same('- a\n  - b\n    - c\n1. one\n2. two\n- [x] done\n- [ ] not\n- first line\n  second line\n');
  expect(write({ head: {}, blocks: [li(0, 'a', { ord: true }), li(1, 'x'), li(0, 'b', { ord: true }), li(0, 'c'), li(0, 'd', { ord: true })] })).toBe('1. a\n  - x\n2. b\n- c\n1. d\n');
});

test('rules: three or more -, * or _ are written as ---, and end a list', () => {
  const doc = parse('- a\n  - b\n* * *\n  - c\n___\n');
  expect(doc.blocks.map((b) => (b.k === 'li' ? b.depth : b.k))).toStrictEqual([0, 1, 'hr', 0, 'hr']);
  same('- a\n  - b\n\n---\n\n- c\n\n---\n');
  // A rule can have attributes, like any block.
  expect(parse('--- {.big}\n').blocks).toStrictEqual([{ k: 'hr', a: { cls: ['big'] } }]);
  same('--- {.big}\n');
  // So text that would read as a rule with attributes is written with an escape, in a paragraph and in an item (#27).
  expect(write(parse('\\***{.cls}\nword\n'))).toBe('\\***{.cls}\nword\n');
  expect(parse('\\***{.cls}\nword\n').blocks).toStrictEqual([{ k: 'p', runs: [{ t: '***{.cls}\nword' }] }]);
  expect(parse(write({ head: {}, blocks: [{ k: 'li', depth: 0, runs: [{ t: '- -{.c}' }] }] })).blocks).toStrictEqual([{ k: 'li', depth: 0, runs: [{ t: '- -{.c}' }] }]);
});

test('tables: optional outer pipes, escapes, <br> for a newline, and padded rows', () => {
  const doc = parse('| What | Qty:number |\n| :--- | ---: |\n| a \\| b | 1<br>2 |\n| short |\n');
  expect(doc.blocks[0]).toStrictEqual({
    k: 'table',
    cols: [
      { name: 'What', type: 'text' },
      { name: 'Qty', type: 'number' },
    ],
    rows: [
      ['a | b', '1\n2'],
      ['short', ''],
    ],
  });
  same('What | Qty:number\n--- | ---\na \\| b | 1<br>2\nshort |\n');
  same('| Words |\n| --- |\n| a |\n| b \\\\ c |\n');
  // The word "<br>" is escaped. After an escaped backslash it is a line break.
  expect(parse('A | B | C\n--- | --- | ---\na\\<br>b | c\\\\<br>d | <BR />\\<b>\n').blocks[0]).toMatchObject({ rows: [['a<br>b', 'c\\\nd', '\n\\<b>']] });
  same('| Words |\n| --- |\n| a\\<br>b |\n| c\\\\<br>d |\n');
  same('| # of units | Cost |\n| --- | --- |\n| 3 | x\\|y |\n');
  same('From | To\n--- | ---\n| | x\na | b\n');
  // Lenient column types are written in canonical form.
  expect(write(parse('Price: money | Time: 10am\n--- | ---\n1 | 2\n'))).toBe('Price:money | Time: 10am\n--- | ---\n1 | 2\n');
});

test('fences: written with one more backtick than the longest run inside', () => {
  const doc = parse('~~~Sheet\na | b\n~~~\n\n````\n```\ninner\n```\n````\n');
  expect(doc.blocks[0]).toStrictEqual({ k: 'fence', lang: 'sheet', body: 'a | b' });
  expect(doc.blocks[1]).toStrictEqual({ k: 'fence', lang: '', body: '```\ninner\n```' });
  expect(write(doc)).toBe('```sheet\na | b\n```\n\n````\n```\ninner\n```\n````\n');
  same('```sheet {chart=bar}\nQ | Sales\n--- | ---\nQ1 | 120\n```\n');
  same('```\n```\n');
});

test('edges: ~ A -> B: label with ->, <-, <-> or --, on consecutive lines', () => {
  const doc = parse('~ Web -> API: requests\n~ API <-> Cache\n~ A <- B\n~ Ops -- Product\n');
  expect(doc.blocks.map((b) => b.k === 'edge' && [b.from, b.dir, b.to, b.label])).toStrictEqual([
    ['Web', '->', 'API', 'requests'],
    ['API', '<->', 'Cache', undefined],
    ['A', '<-', 'B', undefined],
    ['Ops', '--', 'Product', undefined],
  ]);
  same('~ Web -> API: requests\n~ API <-> Cache\n~ A <- B\n~ Ops -- Product\n');
  same('~ A -> B\n\nWords\n\n~ C -> D\n');
});

test('a picture is read as a link with its alt text', () => {
  expect(parse('![A b](https://x.y/p.png)\n').blocks).toStrictEqual([{ k: 'p', runs: [{ t: '!' }, { t: 'A b', href: 'https://x.y/p.png' }] }]);
  same('![The plan](https://tinylittleoffice.com/#/v0/deck/abc)\n');
  same('![](https://x.y/photo?w=400)\n');
});

test('quotes: consecutive > lines are one block, written a line each', () => {
  const doc = parse('> one\n> two\n>three\n');
  expect(doc.blocks).toStrictEqual([{ k: 'quote', runs: [{ t: 'one\ntwo\nthree' }] }]);
  same('> one\n> two\n> three\n');
  same('> :cart: The shop | https://example.com/shop\n> :mail: Email me | mailto:ada@example.com\n');
});

test('paragraphs: consecutive lines join, and text that looks like a block is escaped', () => {
  const doc = parse('one\ntwo\n\nthree\n');
  expect(doc.blocks).toStrictEqual([
    { k: 'p', runs: [{ t: 'one\ntwo' }] },
    { k: 'p', runs: [{ t: 'three' }] },
  ]);
  same('one\ntwo\n\nthree\n');
  for (const t of ['# not a heading', '- not an item', '1. not a number', '> not a quote', '---', '~ a -> b', '| a | b', '```', '![x](y)', '[ ] not a task', '2026. A year']) {
    const d: Doc = { head: {}, blocks: [{ k: 'p', runs: [{ t }] }] };
    expect(parse(write(d))).toStrictEqual(d);
  }
  same('\\# not a heading\n');
  same('Left\n|\nRight\n');
  same('<br>\n');
  // The model has the empty paragraph itself, which the editor draws. The text has <br>.
  expect(parse('<br>\n').blocks).toStrictEqual([{ k: 'p', runs: [] }]);
  expect(parse('\\<br> {.x}\n').blocks).toStrictEqual([{ k: 'p', runs: [{ t: '<br>' }], a: { cls: ['x'] } }]);
  same('\\<br>\n\n\\<br> {.x}\n\nA <br> in a line\n');
});

test('inline: marks, code, links, icons, notes, escapes and web addresses', () => {
  same('a **b** *i* ++u++ ~~s~~ ==h== :rocket: [w *x*](https://x.y)\n');
  const doc = parse('__bold__ _it_ <u>under</u> `code` ** not** [x](y) 5 * 3 snake_case\n');
  expect(doc.blocks[0]).toStrictEqual({
    k: 'p',
    runs: [{ t: 'bold', b: true }, { t: ' ' }, { t: 'it', i: true }, { t: ' ' }, { t: 'under', u: true }, { t: ' ' }, { t: 'code', c: true }, { t: ' ** not** [x](y) 5 * 3 snake_case' }],
  });
  // Written with the fewest escapes that read the same: "** not**" and "5 * 3" are text and need none.
  expect(write(doc)).toBe('**bold** *it* ++under++ `code` ** not** [x](y) 5 * 3 snake_case\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'a *b* c' }] }] })).toBe('a \\*b\\* c\n');
  // A fence's opening is escaped. Two backticks together do not close code, so the rest needs no escape.
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: '```' }] }] })).toBe('\\```\n');
  same('5 * 3 * 2 and snake_case and 2*3\n');
  same('[a link with spaces](https://x.y/a%20b) and [mail](mailto:a@b.c) and [tel](tel:+1) and [here](#top)\n');
  expect(parse('[sp ace](https://x.y/a b)\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: '[sp ace](https://x.y/a b)' }] });
  same('Words^[a note with *italics* and a [link](https://x.org/)] here.\n');
  same('see https://x.com/a_b?q=1&r=_2_ now.\n');
  same('a \\* b \\_ c \\\\ d \\^[x] \\:icon: \\<u>\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'bold ', b: true }, { t: 'then' }] }] })).toBe('**bold** then\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'see ^[this]' }] }] })).toBe('see \\^[this]\n');
});

// Cases found by the property tests (test/doc/properties.test.ts), where the reader and the writer disagreed.
test("fuzz: attributes after an item's last line, and an edge with no label", () => {
  same('- first\n  second {.a}\n');
  expect(parse('- first\n  second {.a}\n').blocks[0]).toStrictEqual({ k: 'li', depth: 0, runs: [{ t: 'first\nsecond' }], a: { cls: ['a'] } });
  // A later line of an item that only looks like attributes keeps its braces.
  const d: Doc = { head: {}, blocks: [li(0, 'one\n{.a}')] };
  expect(parse(write(d))).toStrictEqual(d);
  expect(parse('~ A -> B {x=1}\n').blocks[0]).toStrictEqual({ k: 'edge', from: 'A', to: 'B', dir: '->', a: { kv: { x: '1' } } });
  same('~ A -> B {x=1}\n');
});

test('fuzz: a table with an empty last heading, and a lone "-" under a pipe', () => {
  const t: Doc = {
    head: {},
    blocks: [
      {
        k: 'table',
        cols: [
          { name: 'Name', type: 'text' },
          { name: '', type: 'text' },
        ],
        rows: [],
      },
    ],
  };
  expect(write(t)).toBe('| Name |  |\n| --- | --- |\n');
  expect(parse(write(t))).toStrictEqual(t);
  expect(parse('- a|b\n-\n').blocks.map((b) => b.k)).toStrictEqual(['li', 'li']);
  expect(parse('- a\n  b|c\n- |\n').blocks.map((b) => b.k)).toStrictEqual(['li', 'li']);
  // Text that would read as a table's head and separator is written with an escape.
  const p: Doc = { head: {}, blocks: [{ k: 'p', runs: [{ t: 'a | b\n--- | ---' }] }] };
  expect(write(p)).toBe('a | b\n\\--- | ---\n');
  expect(parse(write(p))).toStrictEqual(p);
});

test("fuzz: spaces at a line's end and inside marks, empty lines, marks on an icon", () => {
  // Two things cannot be written: a code span's spaces at a line's end, and a link of one space. The code's text is
  // kept.
  expect(parse('`- `\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: '-', c: true }] });
  expect(parse('## [ ](https://x.y/) word\n').blocks[0]).toStrictEqual({ k: 'h', level: 2, runs: [{ t: 'word' }] });
  // A mark that starts before a space does not include the space.
  expect(parse('a *b*** **word****\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: 'a ' }, { t: 'b', i: true }, { t: ' ' }, { t: '**word', b: true }, { t: '**' }] });
  // A paragraph's line with no words is dropped. So are a quote's last empty lines, which its attributes would take in.
  expect(parse('word\n<u>\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: 'word' }] });
  expect(parse('> word\n> <u>{#id}\n').blocks[0]).toStrictEqual({ k: 'quote', runs: [{ t: 'word' }], a: { id: 'id' } });
  expect(parse('> a  \n').blocks[0]).toStrictEqual({ k: 'quote', runs: [{ t: 'a' }] });
  // An icon has no marks, because the writer cannot write them.
  expect(parse('==:star:==\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: '', ic: 'star' }] });
  // Text next to an icon's colon is escaped so that it does not read as an icon.
  const d: Doc = { head: {}, blocks: [{ k: 'p', runs: [{ t: ':x' }, { t: '', ic: 'star' }] }] };
  expect(parse(write(d))).toStrictEqual(d);
});
