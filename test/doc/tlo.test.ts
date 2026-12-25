// TLO: Markdown read into blocks and written back. The same text always gives the same blocks.
import { expect, test } from 'vitest';
import { rng } from './helpers.ts';
import {
  column,
  isInnerDoc,
  noteRuns,
  pages,
  parse,
  parseInline,
  parseLines,
  plainText,
  sections,
  splitAttrs,
  withHead,
  write,
  writeInline,
  type Block,
  type Doc,
  type Run,
} from '../../src/doc/index.ts';

const t = (s: string): Run[] => [{ t: s }];

test('tlo: a document as a person or a model writes it', () => {
  const doc = parse(`---
app: invoice
title: Invoice 0042
tax: 8%
---
# Invoice 0042 {#top}

Thank you for the work.
Second line of it.

What | Qty:number | Price:money
--- | --- | ---
Design | 12 | 150
Build \\| test | 20 | 140

- one
  - under one
    - deeper
- [x] done
- [ ] not done
1. first
2. second

> a note

---

\`\`\`sheet {chart=bar}
Q | Sales
--- | ---
Q1 | 120
\`\`\`

~ Web -> API: requests
~ API <-> Cache

![The plan](https://tinylittleoffice.com/#/v0/deck/abc)
`);
  expect(doc.head).toStrictEqual({ app: 'invoice', title: 'Invoice 0042', tax: '8%' });
  expect(doc.blocks.map((b) => b.k)).toStrictEqual(['h', 'p', 'table', 'li', 'li', 'li', 'li', 'li', 'li', 'li', 'quote', 'hr', 'fence', 'edge', 'edge', 'p']);
  expect(doc.blocks[0]).toStrictEqual({ k: 'h', level: 1, runs: t('Invoice 0042'), a: { id: 'top' } });
  expect(doc.blocks[1]).toStrictEqual({ k: 'p', runs: t('Thank you for the work.\nSecond line of it.') });
  expect(doc.blocks[2]).toStrictEqual({
    k: 'table',
    cols: [
      { name: 'What', type: 'text' },
      { name: 'Qty', type: 'number' },
      { name: 'Price', type: 'money' },
    ],
    rows: [
      ['Design', '12', '150'],
      ['Build | test', '20', '140'],
    ],
  });
  expect(doc.blocks.filter((b) => b.k === 'li').map((b) => [b.depth, b.runs[0].t, b.done, b.ord])).toStrictEqual([
    [0, 'one', undefined, undefined],
    [1, 'under one', undefined, undefined],
    [2, 'deeper', undefined, undefined],
    [0, 'done', true, undefined],
    [0, 'not done', false, undefined],
    [0, 'first', undefined, true],
    [0, 'second', undefined, true],
  ]);
  expect(doc.blocks[12]).toStrictEqual({ k: 'fence', lang: 'sheet', body: 'Q | Sales\n--- | ---\nQ1 | 120', a: { kv: { chart: 'bar' } } });
  expect(doc.blocks[13]).toStrictEqual({ k: 'edge', from: 'Web', to: 'API', dir: '->', label: 'requests' });
  expect(doc.blocks[15]).toStrictEqual({ k: 'p', runs: [{ t: '!' }, { t: 'The plan', href: 'https://tinylittleoffice.com/#/v0/deck/abc' }] });
  expect(column('Price:money')).toStrictEqual({ name: 'Price', type: 'money' });
  expect(column('Time: 10am')).toStrictEqual({ name: 'Time: 10am', type: 'text' });
  expect(parse(write(doc))).toStrictEqual(doc);
});

test('tlo: lists nest with any indent', () => {
  const four = parse('- a\n    - b\n        - c\n    - d\n- e');
  expect(four.blocks.map((b) => (b.k === 'li' ? b.depth : -1))).toStrictEqual([0, 1, 2, 1, 0]);
  expect(parse('* a\n+ b\n1) c').blocks.map((b) => b.k === 'li' && [b.runs[0].t, !!b.ord])).toStrictEqual([
    ['a', false],
    ['b', false],
    ['c', true],
  ]);
});

test('tlo: text that looks like syntax is escaped and reads back as text', () => {
  const tricky = ['# not a heading', '- not an item', '1. not a number', '> not a quote', '---', '~ a -> b', '| a | b', '```', '![x](y)', 'ends {#like-attrs}', '[ ] not a task', '2026. A year'];
  for (const text of tricky) {
    const doc: Doc = {
      head: {},
      blocks: [
        { k: 'p', runs: t(text) },
        { k: 'li', depth: 0, runs: t(text) },
        { k: 'h', level: 2, runs: t(text + ' h') },
      ],
    };
    expect(parse(write(doc)), text).toStrictEqual(doc);
  }
});

test('tlo: markers in a pasted run are escaped, in all kinds of block', () => {
  const markers = [
    '**b**',
    '*i*',
    '__b__',
    '_i_',
    '++u++',
    '~~s~~',
    '==h==',
    ':star:',
    '[a](https://b.c)',
    '^[n]',
    '<u>u</u>',
    '`c`',
    '- x',
    '* x',
    '+ x',
    '1. x',
    '1) x',
    '# x',
    '> x',
    '| x',
    '~ A -> B',
    '```',
    '~~~',
    '![a](https://b.c)',
    '---',
    '{#id}',
    '{.c}',
    'x {k=v}',
    '[ ] x',
    'C#',
    'C# ##',
    '\\',
  ];
  const kinds = (w: string): Block[] => [
    { k: 'p', runs: t(w) },
    { k: 'li', depth: 0, runs: t(w) },
    { k: 'quote', runs: t(w) },
    { k: 'h', level: 2, runs: t(w) },
  ];
  for (const w of markers) {
    for (const b of kinds(w)) expect(parse(write({ head: {}, blocks: [b] })).blocks, `${b.k} ${w}`).toStrictEqual([b]);
    // A line of an item, a quote or a paragraph after its first.
    for (const b of kinds(`x\n${w}`).slice(0, 3))
      expect(parse(write({ head: {}, blocks: [b, { k: 'li', depth: 0, runs: t('next') }] })).blocks, `${b.k} x/${w}`).toStrictEqual([b, { k: 'li', depth: 0, runs: t('next') }]);
  }
  // Text that would combine with the marks of the run beside it: an open "[" or a "^" before a link, or "=" before a
  // highlight.
  const beside: Run[][] = [
    [{ t: '[' }, { t: 'x', href: 'https://l.m' }],
    [{ t: 'a^' }, { t: 'x', href: 'https://l.m' }],
    [{ t: 'a=' }, { t: 'h', h: true }],
    [{ t: 'h', h: true }, { t: '=a' }],
    [{ t: 'a+' }, { t: 'u', u: true }],
    [{ t: 'a~' }, { t: 's', s: true }],
    [{ t: ':star' }, { t: ':', b: true }],
    [{ t: 'see', href: 'https://l.m' }, { t: '(x)' }],
    [{ t: 'https://x.y_a_b', href: 'https://l.m' }],
  ];
  for (const runs of beside) expect(parse(write({ head: {}, blocks: [{ k: 'p', runs }] })).blocks[0], JSON.stringify(runs)).toStrictEqual({ k: 'p', runs });
  // Canonical text is unchanged, and text written loosely is still read.
  for (const text of ['a \\* b \\_ c \\\\ d \\^[x] \\:icon: \\<u>\n', '## C\\#\n', '- x\n  \\- y\n']) expect(write(parse(text))).toBe(text);
  expect(parse('# Title #\n').blocks).toStrictEqual([{ k: 'h', level: 1, runs: t('Title') }]);
  expect(parse('Words {#id}\n').blocks).toStrictEqual([{ k: 'p', a: { id: 'id' }, runs: t('Words') }]);
});

test('tlo: inline marks are read and written', () => {
  expect(parseInline('a **b** *i* ++u++ ~~s~~ ==h== :rocket: [w *x*](https://x.y)')).toStrictEqual([
    { t: 'a ' },
    { t: 'b', b: true },
    { t: ' ' },
    { t: 'i', i: true },
    { t: ' ' },
    { t: 'u', u: true },
    { t: ' ' },
    { t: 's', s: true },
    { t: ' ' },
    { t: 'h', h: true },
    { t: ' ' },
    { t: '', ic: 'rocket' },
    { t: ' ' },
    { t: 'w ', href: 'https://x.y' },
    { t: 'x', i: true, href: 'https://x.y' },
  ]);
  // Loose syntax from a model that does not match stays text.
  expect(parseInline('5 * 3 * 2 and snake_case_name and 2*3')).toStrictEqual([{ t: '5 * 3 * 2 and snake_case_name and 2*3' }]);
  expect(parseInline('__bold__ _it_ <u>under</u> `code`')).toStrictEqual([
    { t: 'bold', b: true },
    { t: ' ' },
    { t: 'it', i: true },
    { t: ' ' },
    { t: 'under', u: true },
    { t: ' ' },
    { t: 'code', c: true },
  ]);
});

test('tlo: a backtick span is code, with its text unchanged', () => {
  const round = (s: string) => expect(writeInline(parseInline(s))).toBe(s);
  expect(parseInline('run `npx tlo` now')).toStrictEqual([{ t: 'run ' }, { t: 'npx tlo', c: true }, { t: ' now' }]);
  round('run `npx tlo` now');
  // Nothing inside is read: no mark, escape, link or icon.
  expect(parseInline('`**a** \\ [x](https://x.y) :star: _b_`')).toStrictEqual([{ t: '**a** \\ [x](https://x.y) :star: _b_', c: true }]);
  round('`**a** \\ [x](https://x.y) :star: _b_`');
  // A single backtick stays a backtick, and an escaped one is text.
  expect(parseInline('a ` alone')).toStrictEqual([{ t: 'a ` alone' }]);
  round('a ` alone');
  expect(parseInline('\\`not code\\`')).toStrictEqual([{ t: '`not code`' }]);
  expect(writeInline([{ t: 'a `b` c' }])).toBe('a \\`b\\` c');
  // Code combines with other marks: bold, highlighted, linked.
  expect(parseInline('**`x`**')).toStrictEqual([{ t: 'x', b: true, c: true }]);
  round('**`x`**');
  round('*a* `b` ==`c`== [`d`](https://x.y)');
  expect(parseInline('[`d`](https://x.y)')).toStrictEqual([{ t: 'd', c: true, href: 'https://x.y' }]);
  // Code beside code with other marks stays separate. What a span cannot contain is written beside it as text.
  round('**`a`**`b`');
  expect(parseInline(writeInline([{ t: 'a`b', c: true }]))).toStrictEqual([{ t: 'a', c: true }, { t: '`' }, { t: 'b', c: true }]);
  expect(parseInline(writeInline([{ t: 'x]y', c: true, href: 'https://x.y' }]))).toStrictEqual([
    { t: 'x', c: true, href: 'https://x.y' },
    { t: ']', href: 'https://x.y' },
    { t: 'y', c: true, href: 'https://x.y' },
  ]);
  // In a document: an item, a heading, a rich cell.
  const doc = '## The `tlo` command\n\n- run `npx tinylittleoffice link`\n\n| Say:rich |\n| --- |\n| `a\\|b` |\n';
  expect(write(parse(doc))).toBe(doc);
  expect(parse(doc).blocks[1]).toStrictEqual({ k: 'li', depth: 0, runs: [{ t: 'run ' }, { t: 'npx tinylittleoffice link', c: true }] });
});

test('tlo: any runs survive being written and read', () => {
  const r = rng(7);
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const words = [
    'plain',
    'a b',
    ' lead',
    'trail ',
    '*',
    '_x_',
    '~~',
    '==',
    '++',
    '\\',
    '[x](y)',
    ':rocket:',
    'snake_case',
    '`',
    '<u>',
    'mid*dle',
    '5 * 3',
    '#',
    'x',
    'see https://e.com/a_b',
    'https://e.com/q?a=1',
    '^[n]',
    'a ] b',
  ];
  const norm = (runs: Run[]) => parseInline(writeInline(runs));
  for (let n = 0; n < 2000; n++) {
    const runs: Run[] = [];
    for (let k = 0; k < 1 + r() * 4; k++) {
      const run: Run = r() < 0.08 ? { t: '', ic: 'star' } : r() < 0.05 ? { t: '', fn: pick(words) } : { t: pick(words) };
      if (!run.ic && run.fn === undefined) for (const f of ['b', 'i', 'u', 's', 'h'] as const) if (r() < 0.25) run[f] = true;
      if (r() < 0.1) run.href = 'https://example.com/a';
      runs.push(run);
    }
    const once = norm(runs);
    // The text and the marks on each letter are the same. A note's text is compared as it reads.
    const letters = (rs: Run[]) =>
      rs.flatMap((x) =>
        x.ic
          ? [`:${x.ic}`]
          : x.fn !== undefined
            ? [`^[${plainText(noteRuns(x.fn))}`]
            : [...x.t].map((ch) => ch + ['b', 'i', 'u', 's', 'h'].filter((f) => x[f as keyof Run] && ch.trim()).join('') + (x.href ?? '')),
      );
    expect(letters(once), JSON.stringify(runs) + ' → ' + writeInline(runs)).toStrictEqual(letters(runs));
    // Writing the result again gives the same text.
    expect(writeInline(once)).toBe(writeInline(runs));
  }
});

test('tlo: any blocks survive being written and read', () => {
  const r = rng(11);
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const text = () => pick(['Words', 'Two\nlines', '# hash', '- dash', '1. one', 'a | pipe', 'x {#y}', '**bold**', 'trailing  ', '> gt', 'Q1: 120', 'x^[note] y']).trim();
  for (let n = 0; n < 500; n++) {
    const blocks: Block[] = [];
    for (let k = 0; k < 1 + r() * 6; k++) {
      const kind = pick(['h', 'p', 'li', 'quote', 'hr', 'table', 'fence', 'edge']);
      const a = r() < 0.2 ? { id: 'n' + k } : undefined;
      // The text as inline Markdown reads it, because loose text goes through the parser first.
      const words = (s: string) => parseLines(s);
      if (kind === 'h') blocks.push({ k: 'h', level: (1 + Math.floor(r() * 3)) as 1 | 2 | 3, runs: words(text().replace(/\n/g, ' ')), ...(a ? { a } : {}) });
      if (kind === 'p' && blocks[blocks.length - 1]?.k !== 'p') blocks.push({ k: 'p', runs: words(text()), ...(a ? { a } : {}) });
      if (kind === 'li') {
        const prev = blocks[blocks.length - 1];
        const depth = prev?.k === 'li' ? Math.min(prev.depth + 1, Math.floor(r() * 3)) : 0;
        blocks.push({ k: 'li', depth, runs: words(text().replace(/\n/g, ' ')), ...(r() < 0.3 ? { done: r() < 0.5 } : {}), ...(a ? { a } : {}) });
      }
      if (kind === 'quote' && blocks[blocks.length - 1]?.k !== 'quote') blocks.push({ k: 'quote', runs: words(text()) });
      if (kind === 'hr') blocks.push({ k: 'hr' });
      if (kind === 'table')
        blocks.push({
          k: 'table',
          cols: [
            { name: 'A', type: 'text' },
            { name: 'B', type: 'number' },
          ],
          rows: [
            [text(), '1'],
            ['', '2'],
          ],
        });
      if (kind === 'fence') blocks.push({ k: 'fence', lang: 'sheet', body: '```\ninner\n```\nA | B' });
      if (kind === 'edge') blocks.push({ k: 'edge', from: 'A', to: 'B c', dir: pick(['->', '<-', '<->', '--'] as const), ...(r() < 0.5 ? { label: 'says' } : {}) });
    }
    const doc: Doc = { head: r() < 0.5 ? { app: 'deck', title: 'T: x' } : {}, blocks };
    const back = parse(write(doc));
    // Cells are trimmed when read, as in Markdown.
    const trim = (d: Doc) => JSON.parse(JSON.stringify(d, (k, v) => (typeof v === 'string' && k !== 'body' ? v.trim() : v)));
    expect(trim(back), write(doc)).toStrictEqual(trim(doc));
    expect(write(back)).toBe(write(doc));
  }
});

test('tlo: attributes, pages and sections', () => {
  expect(splitAttrs('Slide {#s1 .title layout=two note="a b"}')).toStrictEqual(['Slide', { id: 's1', cls: ['title'], kv: { layout: 'two', note: 'a b' } }]);
  expect(splitAttrs('just {braces} here')).toStrictEqual(['just {braces} here', undefined]);
  const doc = parse('# A\nx\n## B\ny\n---\n# C');
  expect(pages(doc.blocks).length).toBe(2);
  expect(sections(doc.blocks, 1).map(([h, bs]) => [h?.runs[0].t, bs.length])).toStrictEqual([
    ['A', 4],
    ['C', 0],
  ]);
});

test('tlo: a web address with mark characters in it is read whole', () => {
  expect(parseInline('see https://x.com/a_b?q=1&r=_2_ now.')).toStrictEqual([{ t: 'see https://x.com/a_b?q=1&r=_2_ now.' }]);
  expect(writeInline([{ t: 'go to https://x.com/a_b?q=1 or *not*' }])).toBe('go to https://x.com/a_b?q=1 or \\*not\\*');
});

test('tlo: narrow tables, text like a heading, and backslashes survive', () => {
  for (const b of [
    { k: 'table', cols: [{ name: 'Words', type: 'text' }], rows: [['a'], ['b \\ c']] },
    {
      k: 'table',
      cols: [
        { name: '# of units', type: 'text' },
        { name: 'Cost', type: 'text' },
      ],
      rows: [['3', 'x\\|y']],
    },
  ] as Block[]) {
    const doc: Doc = { head: {}, blocks: [b] };
    expect(parse(write(doc)), write(doc)).toStrictEqual(doc);
    expect(write(parse(write(doc)))).toBe(write(doc));
  }
});

test('tlo: ordered items count past deeper ones, and a plain space ends a mark', () => {
  const li = (depth: number, ord: boolean, s: string): Block => ({ k: 'li', depth, ...(ord ? { ord: true } : {}), runs: t(s) });
  expect(write({ head: {}, blocks: [li(0, false, 'a'), li(1, false, 'b'), li(0, true, 'c')] })).toBe('- a\n  - b\n1. c\n');
  expect(write({ head: {}, blocks: [li(0, true, 'a'), li(1, false, 'x'), li(0, true, 'b')] })).toBe('1. a\n  - x\n2. b\n');
  expect(writeInline([{ t: 'bold', b: true }, { t: ' ' }, { t: 'u', u: true }, { t: ' ' }, { t: 'v', u: true }])).toBe('**bold** ++u++ ++v++');
});

test("tlo: a paragraph's lines are runs with a line break, and marks end at it", () => {
  expect(parse('**a**\n**b** c\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: 'a', b: true }, { t: '\n' }, { t: 'b', b: true }, { t: ' c' }] });
  expect(parse('one\ntwo\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: 'one\ntwo' }] });
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'a\nb', b: true }] }] })).toBe('**a**\n**b**\n');
  expect(write({ head: {}, blocks: [{ k: 'li', depth: 1, runs: [{ t: 'one\ntwo' }], a: { id: 'x' } }] })).toBe('  - one\n    two {#x}\n');
});

test('an empty paragraph is written <br> and survives the link', () => {
  const d = parse('a\n\n<br>\n\nb\n');
  expect(d.blocks).toStrictEqual([
    { k: 'p', runs: [{ t: 'a' }] },
    { k: 'p', runs: [] },
    { k: 'p', runs: [{ t: 'b' }] },
  ]);
  expect(write(d)).toBe('a\n\n<br>\n\nb\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [] }] })).toBe('<br>\n');
});

test('tlo: the reader drops NUL characters, in the head and in the text', () => {
  const doc = parse('---\ntitle: Q3\u0000 budget\n---\n# Bud\u0000get\n\nWe \u0000agree.\n');
  expect(doc.head).toEqual({ title: 'Q3 budget' });
  expect(write(doc)).toBe('---\ntitle: Q3 budget\n---\n# Budget\n\nWe agree.\n');
  expect(write(doc)).not.toContain('\u0000');
});

test('tlo: our own links with "~~" or "__" in them survive as plain text', () => {
  // Payloads are base64url with "~" for 62 (src/kit/core/codec.ts). A mark in a bare address is ambiguous with a mark
  // that starts right after it ("https://x.com/a~~struck~~"), so the writer escapes it.
  const line = 'see https://tinylittleoffice.com/text/#/v1/text/yA~~bC__d and https://tinylittleoffice.com/sheet/#/v1/sheet/z~~Q now';
  const written = writeInline([{ t: line }]);
  expect(parseInline(written)).toStrictEqual([{ t: line }]);
  expect(writeInline(parseInline(written))).toBe(written);
  // As a link's address it is not escaped.
  const href = 'https://tinylittleoffice.com/text/#/v1/text/yA~~bC__d';
  expect(writeInline([{ t: 'the plan', href }])).toBe(`[the plan](${href})`);
  expect(parseInline(`[the plan](${href})`)).toStrictEqual([{ t: 'the plan', href }]);
});

test("tlo: a host's picture is an image fence with alt text and size", () => {
  const text = '```image {alt="A cat on a mat" w=640 h=480}\nasset:7f3a9c\n```\n';
  expect(write(parse(text))).toBe(text);
  expect(parse(text).blocks).toStrictEqual([{ k: 'fence', lang: 'image', body: 'asset:7f3a9c', a: { kv: { alt: 'A cat on a mat', w: '640', h: '480' } } }]);
  // What the host adds (a class, a caption) belongs to the fence and is kept.
  for (const t of ['```image {alt="a b" w=1 h=2 class=thumb}\natlas:img_7Hq\n```\n', '```image {#fig1 .wide alt=cat}\nasset:x\n```\n', '```image\nasset:x\n```\n']) expect(write(parse(t))).toBe(t);
  expect(write(parse(text))).toBe(write(parse(write(parse(text)))));
});

test('tlo: a picture line and a link alone on a line are text with a link', () => {
  for (const text of ['![alt](https://example.org/x.png)\n', '[Title](https://youtu.be/x)\n', '  ![a  b](https://x.y/a_(b).jpg)  {.wide}\n']) {
    const d = parse(text);
    expect(d.blocks).toHaveLength(1);
    expect(d.blocks[0].k).toBe('p');
    expect(write(d)).toBe(write(parse(write(d))));
  }
  expect(parse('![alt](https://example.org/x.png)\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: '!' }, { t: 'alt', href: 'https://example.org/x.png' }] });
  expect(write(parse('![alt](https://example.org/x.png)\n'))).toBe('![alt](https://example.org/x.png)\n');
  expect(parse('[Title](https://youtu.be/x)\n').blocks[0]).toStrictEqual({ k: 'p', runs: [{ t: 'Title', href: 'https://youtu.be/x' }] });
  expect(write(parse('[Title](https://youtu.be/x)\n'))).toBe('[Title](https://youtu.be/x)\n');
  // A bare address alone on a line is text too, and the spaces around text are kept.
  const text = 'https://en.wikipedia.org/wiki/History_of_the_Bronx\n\nSee  ![the road](https://x.y/)  here.\n';
  expect(write(parse(text))).toBe(text);
  expect(parse(text).blocks.map(isInnerDoc)).toEqual([false, false]);
});

test('tlo: an address with a pair of brackets is read whole in a link', () => {
  // Otherwise the link is drawn as its Markdown, as happened with a Wikipedia address in a deck.
  const d = parse('- the [Art Deco](https://en.wikipedia.org/wiki/Grand_Concourse_(Bronx)) houses\n');
  expect(d.blocks[0]).toMatchObject({ k: 'li', runs: [{ t: 'the ' }, { t: 'Art Deco', href: 'https://en.wikipedia.org/wiki/Grand_Concourse_(Bronx)' }, { t: ' houses' }] });
  // It is written as it was read. A single bracket is escaped, so that it does not end the address.
  expect(write(d)).toBe('- the [Art Deco](https://en.wikipedia.org/wiki/Grand_Concourse_(Bronx)) houses\n');
  expect(write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'b', href: 'https://x.y/(a' }] }] })).toBe('[b](https://x.y/%28a)\n');
});

test('a head value in quotes: one pair is taken off on reading, and a value with quotes or spaces at its own ends is written with one more', () => {
  const title = (line: string) => parse(`---\ntitle: ${line}\n---\nx\n`).head.title;
  // What a text already holds reads as it did.
  expect(['"Two words"', '""Heroes""', '"Hamlet" and "Lear"', 'The "end"', '"', '" a "'].map(title)).toStrictEqual(['Two words', '"Heroes"', 'Hamlet" and "Lear', 'The "end"', '"', ' a ']);
  for (const [value, line] of [
    ['"Heroes"', '""Heroes""'],
    ['"Hamlet" and "Lear"', '""Hamlet" and "Lear""'],
    ['""', '""""'],
    ['"', '"'],
    ['The "end"', 'The "end"'],
    [' a', '" a"'],
  ]) {
    expect(write({ head: { title: value }, blocks: [] })).toBe(`---\ntitle: ${line}\n---\n`);
    expect(title(line)).toBe(value);
    expect(parse(withHead('x\n', { title: value })).head.title).toBe(value);
  }
  // Every kind of line break is a space, so the head stays a head.
  expect(withHead('x\n', { title: 'a\u2028b\r\nc\nd' })).toBe('---\ntitle: a b c d\n---\nx\n');
});
