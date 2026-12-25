// The clipboard without a browser. Copy writes plain text and our own HTML with the TLO in it. Paste chooses what to
// read (our HTML, a Tiny Little Office link, a web address, Markdown, plain text) and fits it to the editor's shape.
// htmlToBlocks needs a DOM parser and is tested in test/browser/text.test.ts.
import { expect, test } from 'vitest';
import { parse, write } from '../src/doc/index.ts';
import { clipOf, clipText, copyData, docToHtml, fitBlocks, linkToFence, pasteFrom, plainOf, runsToHtml, type Pasted } from '../src/kit/text/clipboard.ts';
import { lookup } from '../src/kit/core/app.ts';
import { encodeDoc } from '../src/kit/core/codec.ts';
import { caret } from '../src/kit/text/textops.ts';

const B = parse('# Head\n\nSome **bold** [words](https://x.y) :star: and^[a note] more.\n\n- a\n  1. b\n\n---\n\n![pic](https://p.q/r.png)\n').blocks;

test('copy writes the selection as text, and as HTML with a marker and the TLO', () => {
  const { text, html } = copyData(B, { anchor: { block: 0, offset: 2 }, focus: { block: 1, offset: 9 } });
  expect(text).toBe('ad\n\nSome bold\n');
  expect(html.startsWith('<meta name="generator" content="TinyLittleOffice">')).toBe(true);
  expect(html).toContain('<h1>ad</h1>');
  expect(html).toContain('<p>Some <b>bold</b></p>');
  expect(clipText({ text, html })).toBe('# ad\n\nSome **bold**\n');
  // Our own paste reads the TLO and not the text.
  expect(pasteFrom({ text, html }, 'doc')).toEqual({ blocks: parse('# ad\n\nSome **bold**\n').blocks });
  // From inside one block: exactly those characters, with their spaces and no line break, and marks only in the HTML.
  const code = parse('- See [`https://x.y/llms.txt`](https://x.y/llms.txt) first\n').blocks;
  const part = copyData(code, { anchor: { block: 0, offset: 4 }, focus: { block: 0, offset: 24 } });
  expect(part.text).toBe('https://x.y/llms.txt');
  expect(part.html).toContain('<a href="https://x.y/llms.txt"><code>https://x.y/llms.txt</code></a>');
  const whole = copyData(code, { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 30 } });
  expect(whole.text).toBe('See https://x.y/llms.txt first');
  expect(clipText(whole)).toBe('- See [`https://x.y/llms.txt`](https://x.y/llms.txt) first\n');
  // Across blocks an item keeps its marker.
  const two = copyData([...code, ...parse('Then.\n').blocks], { anchor: { block: 0, offset: 0 }, focus: { block: 1, offset: 5 } });
  expect(two.text).toBe('- See https://x.y/llms.txt first\n\nThen.\n');
  expect(clipText(two)).toBe('- See [`https://x.y/llms.txt`](https://x.y/llms.txt) first\n\nThen.\n');
});

test('plainOf numbers a list as the text does', () => {
  const text = '1. a\n  - b\n2. c\n- d\n1. e\n';
  expect(plainOf(parse(text).blocks)).toBe(text);
});

test('plainOf writes items with markers, cells with tabs and connections with an arrow', () => {
  const blocks = parse(
    '# Head :star:\n\nSome **bold** [words](https://x.y) and^[a note] more.\n\n- [ ] a\n  1. b\n  2. c\n- [x] d\n\n---\n\nA | N:number\n--- | ---\na | 1\n\n~ A -> B: likes\n\n```sheet\nX | Y\n```\n',
  ).blocks;
  expect(plainOf(blocks)).toBe('Head \n\nSome bold words and (a note) more.\n\n- [ ] a\n  1. b\n  2. c\n- [x] d\n\n---\n\nA\tN\na\t1\n\nA → B: likes\n\nX | Y\n');
  // HTML that has no TLO, from elsewhere or an old version, is read as text.
  expect(clipText({ text: 'plain', html: '<p>plain</p>' })).toBe('plain');
  expect(clipText({ text: '# T\n', html: '<meta name="generator" content="TinyLittleOffice"><h1>T</h1>' })).toBe('# T\n');
});

test('docToHtml nests lists and keeps chips and links', () => {
  const html = docToHtml(B);
  expect(html).toContain('<ul>\n<li>a</li>\n<ol>\n<li>b</li>\n</ol>\n</ul>');
  expect(html).toContain('<a href="https://x.y">words</a>');
  expect(html).toContain('<span data-icon="star">:star:</span>');
  expect(html).toContain('<sup data-fn="a note">*</sup>');
  expect(html).toContain('<hr>');
  expect(html).toContain('<p>!<a href="https://p.q/r.png">pic</a></p>');
  expect(html).not.toContain('<img');
  expect(runsToHtml([{ t: 'a<b', b: true, i: true, u: true, s: true, h: true }, { t: 'x\ny' }])).toBe('<b><i><u><s><mark>a&lt;b</mark></s></u></i></b>x<br>y');
});

test('paste prefers our HTML, then a Tiny Little Office link, then lines, then text', () => {
  const own = pasteFrom({ text: '# T\n\n- i\n', html: '<meta name="generator" content="TinyLittleOffice"><h1>T</h1>' }, 'doc');
  expect(own).toEqual({ blocks: parse('# T\n\n- i\n').blocks });
  const link = `https://tinylittleoffice.com/#/v1/sheet/${encodeDoc('A | B\n--- | ---\n1 | 2\n')}`;
  expect(linkToFence(link)).toMatchObject({ k: 'fence', lang: 'sheet', body: 'A | B\n--- | ---\n1 | 2\n' });
  expect(linkToFence('https://example.com/#/v1/sheet')).toBeNull();
  expect(pasteFrom({ text: ` ${link} `, html: '' }, 'doc')).toMatchObject({ blocks: [{ k: 'fence', lang: 'sheet' }] });
  // Any other address is text, in a document and in a line.
  expect(pasteFrom({ text: 'https://example.com/a', html: '' }, 'doc')).toEqual({ runs: [{ t: 'https://example.com/a' }] });
  expect(pasteFrom({ text: 'https://example.com/a', html: '' }, 'line')).toEqual({ runs: [{ t: 'https://example.com/a' }] });
  expect(pasteFrom({ text: '## Two\n\n- one\n- two\n', html: '' }, 'doc')).toEqual({ blocks: parse('## Two\n\n- one\n- two\n').blocks });
  expect(pasteFrom({ text: 'just words', html: '' }, 'doc')).toEqual({ runs: [{ t: 'just words' }] });
  expect(pasteFrom({ text: 'two\r\nlines', html: '' }, 'line')).toEqual({ runs: [{ t: 'two lines' }] });
  expect(pasteFrom({ text: 'two\nlines', html: '' }, 'lines')).toEqual({ blocks: [{ k: 'p', runs: [{ t: 'two\nlines' }] }] });
  expect(pasteFrom({ text: '# H\n\n- i\n', html: '' }, 'lines')).toEqual({
    blocks: [
      { k: 'p', runs: [{ t: 'H' }] },
      { k: 'li', depth: 0, runs: [{ t: 'i' }] },
    ],
  });
  expect(pasteFrom({ text: '', html: '' }, 'doc')).toBeNull();
});

test('fitting to lines keeps items and paragraphs, and to a line joins all text', () => {
  expect(fitBlocks(B, 'doc')).toEqual({ blocks: B });
  const lines = fitBlocks(B, 'lines');
  expect('blocks' in lines && lines.blocks.map((b) => b.k)).toEqual(['p', 'p', 'li', 'li', 'p']);
  const line = fitBlocks(parse('# A\n\nb\nc\n\n- d\n').blocks, 'line');
  expect(line).toEqual({ runs: [{ t: 'A b c d' }] });
  expect(caret(0, 0)).toEqual({ anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } });
});

/** What a paste of plain text makes, as TLO blocks or as the runs added to the text. */
const plain = (text: string, shape: 'doc' | 'lines' | 'line' = 'doc') => {
  const got: Pasted | null = pasteFrom({ text, html: '' }, shape);
  return got && 'blocks' in got ? write({ head: {}, blocks: got.blocks }) : got?.runs;
};

test('in plain text, lines with bullets, dashes, stars or numbers become items', () => {
  expect(plain('• one\n• two')).toBe('- one\n- two\n');
  expect(plain('- one\n- two')).toBe('- one\n- two\n');
  expect(plain('1. one\n2. two')).toBe('1. one\n2. two\n');
  expect(plain('1) one\n2) two')).toBe('1. one\n2. two\n');
  expect(plain('• a\n\t◦ b\n\t\t▪ c\n• d')).toBe('- a\n  - b\n    - c\n- d\n');
  expect(plain('• a\n    ◦ b')).toBe('- a\n  - b\n');
  expect(plain('– en\n— em\n·\tWord')).toBe('- en\n- em\n- Word\n');
  // Apple Notes writes a tab before and after the bullet.
  expect(plain('Shopping\n\t•\tEggs\n\t•\tMilk')).toBe('Shopping\n\n- Eggs\n- Milk\n');
  // One line alone.
  expect(plain('* one')).toBe('- one\n');
  expect(plain('• single bullet')).toBe('- single bullet\n');
  expect(plain('1) one')).toBe('1. one\n');
  expect(plain('# Title')).toBe('# Title\n');
  expect(plain('**bold** and *it*')).toEqual([{ t: 'bold', b: true }, { t: ' and ' }, { t: 'it', i: true }]);
  expect(plain('[a link](https://x.y) here')).toEqual([{ t: 'a link', href: 'https://x.y' }, { t: ' here' }]);
  // Text with no syntax is unchanged, spaces included. A lone dash or star is text. Zero-width spaces are removed.
  expect(plain(' 5 * 3 = 15 ')).toEqual([{ t: ' 5 * 3 = 15 ' }]);
  expect(plain('-')).toEqual([{ t: '-' }]);
  expect(plain('a\u200bb')).toEqual([{ t: 'ab' }]);
  // A year does not start an item, and ":name:" is an icon only if it is separate from other words.
  expect(plain('2026. A year')).toEqual([{ t: '2026. A year' }]);
  expect(plain('ratio a:b:c and :star: here, x:y:')).toEqual([{ t: 'ratio a:b:c and ' }, { t: '', ic: 'star' }, { t: ' here, x:y:' }]);
  // In a slide's text and in a label.
  expect(plain('• one\n• two', 'lines')).toBe('- one\n- two\n');
  expect(plain('• one\n• two', 'line')).toEqual([{ t: 'one two' }]);
  expect(plain('# Title', 'line')).toEqual([{ t: 'Title' }]);
});

test('fitting to lines turns connections and unknown fences into text, tables into rows', () => {
  const was = lookup.appOf;
  lookup.appOf = (id) => (id === 'sheet' ? ({ id } as ReturnType<typeof was>) : undefined);
  try {
    expect(plain('~ A -> B: likes\n\nafter')).toBe('A → B: likes\n\nafter\n');
    expect(plain('```js\nlet x = 1;\n```\n\nafter')).toBe('let x = 1;\n\nafter\n');
    expect(plain('```sheet\nA | B\n```\n\nafter')).toBe('```sheet\nA | B\n```\n\nafter\n');
    expect(plain('A | B\n--- | ---\n1 | 2\n', 'lines')).toBe('A\tB\n\n1\t2\n');
    expect(plain('A | B\n--- | ---\n1 | 2\n\n---\n\n```sheet\nA\n```\n', 'line')).toEqual([{ t: 'A\tB 1\t2' }]);
    // A copy from our own editor pastes unchanged into a document.
    const own = pasteFrom({ text: '~ A -> B\n', html: '<meta name="generator" content="TinyLittleOffice"><p>A -> B</p>' }, 'doc');
    expect(own).toMatchObject({ blocks: [{ k: 'edge' }] });
  } finally {
    lookup.appOf = was;
  }
});

test("a link given only as text/uri-list, as in iOS's share sheet, is pasted", () => {
  expect(clipOf('', '', 'https://a.b/c')).toEqual({ text: 'https://a.b/c', html: '' });
  // With the share sheet's title as the text, the address is used.
  expect(clipOf('A page', '', '#comment\r\nhttps://a.b/c\r\nhttps://d.e/')).toEqual({ text: 'https://a.b/c', html: '' });
  // If the text is already the address, or there is HTML, nothing changes.
  expect(clipOf('see https://a.b/c', '', 'https://a.b/c').text).toBe('see https://a.b/c');
  expect(clipOf('A page', '<a href="https://a.b/c">A page</a>', 'https://a.b/c').text).toBe('A page');
  expect(clipOf('one\r\ntwo', '').text).toBe('one\ntwo');
});
