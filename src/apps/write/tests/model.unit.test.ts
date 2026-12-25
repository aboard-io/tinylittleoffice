// Write's model and drawing under Node: names, word counts, table edits, pages, templates, and the HTML, RTF, DOCX and
// Markdown exports.
import { unzipSync, strFromU8 } from 'fflate';
import { expect, test } from 'vitest';
import { applyAll, evaluate, firstTable, formatCell, isRule, listNumbers, parse, plainText, write, type TableBlock } from '../../../doc/index.ts';
import write_ from '../def.ts';
import { lint } from '../../../lint.ts';
// Registers the apps, so that a document inside the text is drawn by its own app.
import { appOf } from '../../../kit/core/apps.ts';
import { duplicateBlock, fieldsOf, moveBlock, putAfter, removeBlock, tableColIn, tableColOut, tablePut, tableRename, tableRowsIn, tableRowsOut, setCellAt, tableView, wordCount } from '../model.ts';
import { nameOf, retitle } from '../../../kit/text/text-layer.ts';
import { writeToDeck, writeToOutline } from '../convert.ts';
import { templates } from '../templates.ts';
import { LOOK_IDS, lookOf } from '../look.ts';
import { docToDocx, docToHtml, docToMarkdown, docToRtf, pages } from '../view.ts';

const ctx = { def: write_, title: 'Test', link: 'https://tinylittleoffice.com/#/v1/write/rAbc' };
const invoice = () => templates().find((t) => t.id === 'invoice')!.doc;

test('the name comes from the head, a title, a heading or the first words', () => {
  expect(nameOf(parse('# Hello there {.title}\n\nwords\n'))).toBe('Hello there');
  expect(nameOf(parse('---\ntitle: Named\n---\n# Hello {.title}\n'))).toBe('Named');
  expect(nameOf(parse('Hello,\n\n## Notes for Sunday\n\n# Later {.title}\n'))).toBe('Later');
  expect(nameOf(parse('Hello,\n\n#\n\n## Notes for Sunday\n'))).toBe('Notes for Sunday');
  expect(nameOf(parse('---\npaper: a4\n---\n***\n\n- Dear **Margaret**,\n'))).toBe('Dear Margaret');
  expect(nameOf(parse(`${'word '.repeat(30)}\n`))).toBe(`${'word '.repeat(11)}word…`);
  expect(nameOf(parse('\n'))).toBe('');
  expect(retitle('# Hello {.title}\n', 'Named')).toBe('---\ntitle: Named\n---\n# Hello {.title}\n');
  expect(retitle('---\ntitle: Named\n---\nwords\n', '')).toBe('words\n');
});

test('the word count includes notes and counts a web address as a word', () => {
  expect(wordCount(parse('One two^[three four] five\n\nhttps://example.com/x\n\n- six\n'))).toBe(7);
});

test('all templates are canonical', () => {
  const ids = templates().map((t) => t.id);
  expect(ids.length).toBeGreaterThanOrEqual(25);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.slice(0, 4)).toEqual(['letter', 'cover', 'memo', 'meeting']);
  for (const id of ['thesis', 'book-review', 'news', 'interview', 'music-review', 'complaint', 'politician', 'love']) expect(ids).toContain(id);
  for (const t of templates()) {
    expect(write(parse(t.doc)), t.id).toBe(t.doc);
    expect(t.doc.endsWith('\n')).toBe(true);
    expect(write_.view(t.doc).length).toBeGreaterThan(0);
  }
});

test('the contract has no lint findings', () => {
  const contract = templates().find((t) => t.id === 'contract')!.doc;
  expect(lint('write', contract)).toEqual([]);
});

test("the invoice's formulas give the right totals, and Amount is locked", () => {
  const doc = parse(invoice());
  const at = firstTable(doc);
  const ev = evaluate(doc, at)!;
  expect(ev.values[0][4]).toBe(1800);
  expect(ev.values[2][4]).toBe(480);
  expect(ev.values[4][4]).toBe(5080);
  expect(ev.values[5][4]).toBeCloseTo(406.4);
  expect(ev.values[6][4]).toBeCloseTo(5486.4);
  expect(formatCell(ev.values[6][4], 'money')).toBe('$5,486.40');
  // Typing in a locked Amount cell changes nothing.
  expect(applyAll(doc, setCellAt(doc, at, 0, 4, '1')).blocks[at]).toBe(doc.blocks[at]);
  // A new quantity changes the line's amount.
  const more = applyAll(doc, setCellAt(doc, at, 0, 1, '20'));
  expect(evaluate(more, at)!.values[0][4]).toBe(3000);
  // A row added under the last line, from its menu, is inside the subtotal's range.
  const grown = applyAll(doc, tableRowsIn(doc, at, 3));
  const t = grown.blocks[at];
  expect(t.k === 'table' && t.rows.length).toBe(8);
  expect(t.k === 'table' && t.rows[5][4]).toBe('=SUM(E1:E5)');
  expect(t.k === 'table' && t.rows[6][4]).toBe('=E6*B7/100');
  expect(t.k === 'table' && t.rows[7][4]).toBe('=E6+E7');
  expect(tableView(grown, at)!.table.lock).toEqual([{ r0: 0, c0: 4, r1: 7, c1: 4 }]);
});

test('typing in the blank last row adds a row, and clearing the last row removes it', () => {
  const doc = parse('A | B\n--- | ---\n1 | 2\n');
  const grown = applyAll(doc, setCellAt(doc, 0, 1, 0, 'x'));
  expect(write(grown)).toBe('A | B\n--- | ---\n1 | 2\nx |\n');
  const shrunk = applyAll(grown, setCellAt(grown, 0, 1, 0, ''));
  expect(write(shrunk)).toBe('A | B\n--- | ---\n1 | 2\n');
  expect(setCellAt(doc, 0, 3, 0, '')).toEqual([]);
});

test('table commands insert, delete and name columns and rows, and write ranges', () => {
  const doc = parse('Before\n\nA | B\n--- | ---\n1 | =A1*2\n2 | =A2*2\n\nAfter\n');
  const at = 1;
  const w = (ops: ReturnType<typeof tableRowsIn>) => write(applyAll(doc, ops));
  expect(w(tableRowsIn(doc, at, 1))).toBe('Before\n\nA | B\n--- | ---\n1 | =A1*2\n| |\n2 | =A3*2\n\nAfter\n');
  expect(w(tableRowsOut(doc, at, 0, 0))).toBe('Before\n\nA | B\n--- | ---\n2 | =A1*2\n\nAfter\n');
  expect(w(tableColIn(doc, at, 1))).toBe('Before\n\nA | ColB | B\n--- | --- | ---\n1 |  | =A1*2\n2 |  | =A2*2\n\nAfter\n');
  // A formula that pointed into a deleted column becomes an error.
  expect(w(tableColOut(doc, at, 0))).toBe('Before\n\n| B |\n| --- |\n| =#REF*2 |\n| =#REF*2 |\n\nAfter\n');
  expect(w(tableRename(doc, at, 0, 'Qty'))).toBe('Before\n\nQty | B\n--- | ---\n1 | =A1*2\n2 | =A2*2\n\nAfter\n');
  expect(
    w(
      tablePut(doc, at, {
        r: 1,
        c: 0,
        values: [
          ['5', '6'],
          ['7', '8'],
        ],
      }),
    ),
  ).toBe('Before\n\nA | B\n--- | ---\n1 | =A1*2\n5 | 6\n7 | 8\n\nAfter\n');
  // Clearing a range at the end of the table removes its rows.
  expect(w(tablePut(doc, at, { r: 1, c: 0, values: [['', '']] }))).toBe('Before\n\nA | B\n--- | ---\n1 | =A1*2\n\nAfter\n');
  // Columns named by letter are renamed when one is deleted. A table keeps at least one column.
  const letters = parse('ColA | ColB | ColC\n--- | --- | ---\nx | y | z\n');
  expect(write(applyAll(letters, tableColOut(letters, 0, 0)))).toBe('ColA | ColB\n--- | ---\ny | z\n');
  const one = parse('A\n---\nx\n');
  expect(tableColOut(one, 0, 0)).toEqual([]);
  // On a block that is not a table, nothing happens.
  expect(tableRowsIn(doc, 0, 0)).toEqual([]);
});

test('a selected card can be moved, copied, deleted and pasted after', () => {
  const doc = parse('One\n\n![a picture](https://example.com/a.png)\n\nTwo\n');
  expect(write(applyAll(doc, moveBlock(doc, 1, -1)!))).toBe('![a picture](https://example.com/a.png)\n\nOne\n\nTwo\n');
  expect(write(applyAll(doc, moveBlock(doc, 1, 1)!))).toBe('One\n\nTwo\n\n![a picture](https://example.com/a.png)\n');
  expect(moveBlock(doc, 0, -1)).toBeNull();
  expect(moveBlock(doc, 2, 1)).toBeNull();
  expect(write(applyAll(doc, duplicateBlock(doc, 1)))).toBe('One\n\n![a picture](https://example.com/a.png)\n\n![a picture](https://example.com/a.png)\n\nTwo\n');
  expect(write(applyAll(doc, removeBlock(doc, 1)))).toBe('One\n\nTwo\n');
  expect(write(applyAll(doc, putAfter(1, [{ k: 'p', runs: [{ t: 'Pasted' }] }])))).toBe('One\n\n![a picture](https://example.com/a.png)\n\nPasted\n\nTwo\n');
});

test('pages are letter size or A4, with one page for a small drawing', () => {
  const [p] = pages('# Title {.title}\n\nSome words.\n');
  expect([p.w, p.h]).toEqual([816, 1056]);
  expect(p.svg).toContain('Title');
  expect(p.alt).toBe('Title');
  const [a4] = pages('---\npaper: a4\n---\nwords\n');
  expect([a4.w, a4.h]).toEqual([794, 1123]);
  const long = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1} with a few words in it to take up a line or two of the page.`).join('\n\n') + '\n';
  const many = pages(long);
  expect(many.length).toBeGreaterThan(1);
  expect(many[1].svg).toContain('>2</text>');
  expect(pages(long, true)).toHaveLength(1);
  // In a small drawing, a full page is drawn whole. A short letter is cropped to its text, but to no less than a third
  // of a page.
  expect(pages(long, true)[0].h).toBe(1056);
  const letter = pages('# A letter {.title}\n\nDear neighbors,\n\nThe sale is **Saturday**.^[Ten to four.]\n\n- [ ] Tables\n', true)[0];
  expect(letter.w).toBe(816);
  expect(letter.h).toBeLessThan(1056 / 2);
  expect(letter.h).toBeGreaterThanOrEqual(352);
  expect(letter.svg).toContain('Ten to four');
  expect(pages('', true)[0].h).toBe(352);
  // An icon in the text is a glyph drawn over the space left for it.
  expect(pages('A :star: day\n')[0].svg).toMatch(/<g transform="translate\([\d.]+ [\d.]+\) scale\([\d.]+\)"/);
});

test('pages draw evaluated tables, head fields, footnotes and embedded documents', () => {
  const doc = parse(invoice() + '\nA note^[Said in passing].\n\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ\n\n```sheet\nA | B:number\n--- | ---\nx | 1\n```\n');
  const all = pages(doc);
  const p = { svg: all.map((x) => x.svg).join('') };
  expect(all[0].svg).toContain('$5,486.40');
  expect(p.svg).toContain('FROM');
  expect(p.svg).toContain('Street and number');
  expect(p.svg).toContain('Said in passing');
  expect(p.svg).toContain('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  expect(p.svg).not.toMatch(/<image|YouTube/);
  expect(p.svg).toContain(appOf('sheet')!.name);
  // The head's currency replaces the dollar.
  const euro = pages(parse(invoice().replace('currency: $', 'currency: €')))[0];
  expect(euro.svg).toContain('€5,486.40');
  expect(euro.svg).not.toContain('$5,486.40');
});

test('the web page has a large title, fields, tables, notes and embedded pictures', () => {
  const html = docToHtml(parse(invoice() + '\nA note^[Said in passing].\n\n```sheet\nA | B:number\n--- | ---\nx | 1\n```\n\n- [x] done\n'), ctx);
  expect(html).toContain('<h1 class="title">Invoice</h1>');
  expect(html).toContain('<dt>from</dt>');
  expect(html).toContain('<td class="n">$5,486.40</td>');
  expect(html).toContain('<th scope="col">What</th>');
  expect(html).toContain('role="doc-endnotes"');
  expect(html).toContain('id="fn-1"');
  expect(html).toContain('href="https://tinylittleoffice.com/#/b2/sheet/');
  expect(html).toContain('<svg');
  expect(html).toContain('<li class="task done"><input type="checkbox" checked disabled>');
  expect(html).toContain('<meta name="generator" content="TinyLittleOffice">');
});

test('RTF has marks, tables, links and notes', () => {
  const rtf = docToRtf(parse('# Head {.title}\n\nSome **bold** and *italic* words^[A note].\n\nA | B:number\n--- | ---\nx | =1+2\n\nhttps://example.com/a.mp3\n'), ctx);
  expect(rtf.startsWith('{\\rtf1')).toBe(true);
  expect(rtf).toContain('{\\b bold}');
  expect(rtf).toContain('{\\i italic}');
  expect(rtf).toContain('\\trowd');
  expect(rtf).toContain('\\intbl 3\\cell');
  expect(rtf).toContain('HYPERLINK "https://example.com/a.mp3"');
  expect(rtf).toContain('{\\super 1} A note');
});

test('DOCX is a zip with styles, numbering, tables and notes', () => {
  const bytes = docToDocx(parse(invoice() + '\n1. one\n2. two\n\nA note^[Said in passing].\n'), ctx);
  const files = unzipSync(bytes);
  expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/numbering.xml', 'word/styles.xml']);
  const docXml = strFromU8(files['word/document.xml']);
  expect(docXml).toContain('<w:pStyle w:val="Title"/>');
  expect(docXml).toContain('<w:tbl>');
  expect(docXml).toContain('$5,486.40');
  expect(docXml).toContain('<w:numId w:val="2"/>');
  expect(docXml).toContain('Said in passing');
  expect(docXml).toContain('<w:pgSz w:w="12240" w:h="15840"/>');
  expect(strFromU8(files['word/styles.xml'])).toContain('w:styleId="Heading1"');
});

test('Markdown has reference-style footnotes', () => {
  expect(docToMarkdown(parse('Words^[A note] here.\n'))).toBe('Words[^1] here.\n\n[^1]: A note\n');
});

test('a page break starts a page in print, .docx and .rtf, and is --- in Markdown', () => {
  const text = 'One.\n\n---\n\nTwo.\n';
  const all = pages(text);
  expect(all).toHaveLength(2);
  expect(all[0].svg).toContain('One.');
  expect(all[0].svg).not.toContain('Two.');
  expect(all[1].svg).toContain('Two.');
  // A break at the top of a page adds nothing, and two in a row count as one.
  expect(pages('---\n\nTop.\n')).toHaveLength(1);
  expect(pages('A.\n\n---\n\n---\n\nB.\n')).toHaveLength(2);
  const html = docToHtml(parse(text), ctx);
  expect(html).toContain('<p>One.</p>\n<hr class="page-break">\n<p>Two.</p>');
  expect(html).toContain('@media print{hr.page-break{break-after:page');
  const docXml = strFromU8(unzipSync(docToDocx(parse(text), ctx))['word/document.xml']);
  expect(docXml).toContain('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  expect(docToRtf(parse(text), ctx)).toMatch(/One\.\\par\}\n\\page\n\{\\pard[^\n]* Two\./);
  expect(docToMarkdown(parse(text))).toBe(text);
});

test('a horizontal rule is a line on the page and in the exports', () => {
  const text = 'One.\n\n--- {.rule}\n\nTwo.\n';
  expect(write(parse(text))).toBe(text);
  const all = pages(text);
  expect(all).toHaveLength(1);
  expect(all[0].svg).toContain('Two.');
  expect(all[0].svg).toMatch(/<line x1="\d+" y1="[\d.]+" x2="\d+" y2="[\d.]+" stroke="#d4d4d8"\/>/);
  const html = docToHtml(parse(text), ctx);
  expect(html).toContain('<p>One.</p>\n<hr class="rule">\n<p>Two.</p>');
  expect(html).toContain('hr.rule{margin:1.25em 0;border:0;border-top:1px solid #d4d4d8}');
  const docXml = strFromU8(unzipSync(docToDocx(parse(text), ctx))['word/document.xml']);
  expect(docXml).toContain('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="D4D4D8"/></w:pBdr>');
  expect(docXml).not.toContain('w:type="page"');
  const rtf = docToRtf(parse(text), ctx);
  expect(rtf).toContain('\\red212\\green212\\blue216;}');
  expect(rtf).toContain('{\\pard\\sb120\\sa240\\brdrb\\brdrs\\brdrw10\\brdrcf4\\brsp20\\fs4\\par}');
  expect(rtf).not.toContain('\\page');
  expect(docToMarkdown(parse(text))).toBe('One.\n\n---\n\nTwo.\n');
  // Slides and an outline leave a rule out.
  expect(writeToDeck(text)).toBe(writeToDeck('One.\n\nTwo.\n'));
  expect(writeToDeck(text)).not.toContain('---');
  expect(writeToOutline(text)).not.toContain('---');
});

test('a page break and a horizontal rule together stay two things', () => {
  const text = 'One.\n\n--- {.rule}\n\nTwo.\n\n---\n\nThree.\n';
  const all = pages(text);
  expect(all).toHaveLength(2);
  const line = /<line x1="\d+" y1="[\d.]+" x2="\d+" y2="[\d.]+" stroke="#d4d4d8"\/>/;
  expect(all[0].svg).toMatch(line);
  expect(all[0].svg).toContain('Two.');
  expect(all[1].svg).not.toMatch(line);
  expect(all[1].svg).toContain('Three.');
  const html = docToHtml(parse(text), ctx);
  expect(html.match(/<hr class="rule">/g)).toHaveLength(1);
  expect(html).toContain('<p>One.</p>\n<hr class="rule">\n<p>Two.</p>\n<hr class="page-break">\n<p>Three.</p>');
});

test('a horizontal rule with a second class keeps both classes', () => {
  const text = 'One.\n\n--- {.rule .center}\n\nTwo.\n';
  const doc = parse(text);
  expect(isRule(doc.blocks[1])).toBe(true);
  expect(write(doc)).toBe(text);
  expect(pages(text)).toHaveLength(1);
});

test('code keeps a monospaced font on the page and in the exports', () => {
  const text = 'Run **`npx tlo`** now.\n';
  const page = pages(text)[0].svg;
  expect(page).toMatch(/<tspan font-weight="600" font-family="'IBM Plex Mono'[^"]*">npx tlo<\/tspan>/);
  expect(docToHtml(parse(text), ctx)).toContain('<strong><code>npx tlo</code></strong>');
  const docXml = strFromU8(unzipSync(docToDocx(parse(text), ctx))['word/document.xml']);
  expect(docXml).toContain('<w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:b/></w:rPr><w:t xml:space="preserve">npx tlo</w:t>');
  const rtf = docToRtf(parse(text), ctx);
  expect(rtf).toContain('{\\f2\\fmodern\\fcharset0 Courier New;}');
  expect(rtf).toContain('{\\b\\f2 npx tlo}');
  expect(docToMarkdown(parse(text))).toBe(text);
});

test('templates have a name, a blurb and no placeholder text', () => {
  for (const t of templates()) {
    expect(t.name, t.id).toBeTruthy();
    expect(t.blurb, t.id).toMatch(/\.$/);
    expect(t.doc, t.id).not.toMatch(/[Ll]orem ipsum|TODO|Day Month Year|[Ii]nsert here/);
    const look = parse(t.doc).head.look;
    if (look) expect(LOOK_IDS, t.id).toContain(look);
  }
  // The totals in the sample tables are right.
  const doc = (id: string) => parse(templates().find((t) => t.id === id)!.doc);
  const tables = (id: string) => doc(id).blocks.flatMap((b, i) => (b.k === 'table' ? [tableView(doc(id), i)!] : []));
  expect(tables('grant')[0].values[6][1]).toBe(4800);
  expect(tables('syllabus')[1].values[4][1]).toBeCloseTo(1);
  expect(tables('recipe')[0].values[7][3]).toBe(9);
  expect(tables('minutes')[0].values[4][1]).toBe(1453);
});

/** The word count of each template before they were shortened, when they told a sample story. */
const BEFORE: Record<string, number> = {
  letter: 121,
  cover: 175,
  memo: 158,
  meeting: 94,
  minutes: 153,
  resume: 50,
  cv: 103,
  invoice: 6,
  contract: 45,
  newsletter: 130,
  recipe: 150,
  faq: 192,
  press: 148,
  news: 243,
  interview: 274,
  'book-review': 258,
  'music-review': 197,
  thesis: 436,
  grant: 207,
  syllabus: 148,
  complaint: 263,
  politician: 203,
  love: 197,
  wedding: 228,
  eulogy: 229,
  zine: 230,
  petition: 156,
  terms: 234,
};

test('a template is a shape with short hints in italics, not a story', () => {
  for (const t of templates()) {
    const doc = parse(t.doc);
    const n = wordCount(doc);
    // At most a third of the old word count. The invoice, the contract and the résumé were already short, so they only
    // may not grow.
    expect(n, t.id).toBeLessThan(BEFORE[t.id] < 60 ? BEFORE[t.id] + 1 : BEFORE[t.id] / 3);
    expect(n, t.id).toBeLessThan(90);
    expect(t.doc, t.id).not.toMatch(/Mara|Harbor Studio|Okafor|Lovelace|Biscuit|Reyes|Ferreira|Raman|Casco|Westgate|Middlemarch|Daniel|Hannah/);
    for (const b of doc.blocks) {
      if (b.k !== 'p' && b.k !== 'li' && b.k !== 'quote') continue;
      for (const r of b.runs as { t: string; i?: boolean; b?: boolean; fn?: string }[]) {
        const words = (r.t.match(/\S+/g) ?? []).length;
        // Text that is not a hint (italic) or a label (bold) is part of the form: a greeting, a sign-off, the name of a
        // line.
        if (!r.i && !r.b) expect(words, `${t.id}: ${r.t}`).toBeLessThanOrEqual(4);
        // A hint is one or two sentences, about fifteen words at most.
        if (r.i) expect(words, `${t.id}: ${r.t}`).toBeLessThanOrEqual(18);
      }
    }
    expect(t.doc, t.id).toMatch(/\*[^*\s][^*\n]*\*/);
  }
});

test("the look is a head field, absent for sans, and not listed as a user's field", () => {
  expect(lookOf(parse('words\n')).id).toBe('sans');
  expect(lookOf(parse('---\nlook: nonsense\n---\nwords\n')).id).toBe('sans');
  const text = '---\nlook: book\n---\n# A title {.title}\n\nOne.\n\nTwo.\n';
  expect(write(parse(text))).toBe(text);
  expect(lookOf(parse(text)).id).toBe('book');
  expect(fieldsOf(parse(text))).toEqual([]);
});

test("a look sets a page's fonts, justification and columns", () => {
  const body =
    '# The title {.title}\n\n## A heading\n\n' +
    Array.from({ length: 16 }, (_, i) => `Paragraph ${i} goes on for long enough that it has to wrap across more than one line of the page, and then a little more besides.`).join('\n\n') +
    '\n';
  const svg = (look: string) =>
    pages(look ? `---\nlook: ${look}\n---\n${body}` : body)
      .map((p) => p.svg)
      .join('');
  expect(svg('')).not.toContain('font-family="\'IBM Plex Serif');
  expect(svg('serif')).toContain("font-family=\"'IBM Plex Serif', Charter");
  expect(svg('mono')).toContain("font-family=\"'IBM Plex Mono', ui-monospace");
  const mixed = svg('mixed');
  expect(mixed).toMatch(/font-size="40" font-family="'IBM Plex Serif'/);
  expect(mixed).toMatch(/font-size="16"(?! font-family)/);
  const book = svg('book');
  expect(book).toContain('font-variant="small-caps"');
  expect(book).toContain('lengthAdjust="spacing"');
  expect(book).toContain('\u2003\u2003Paragraph 1');
  expect(book).not.toContain('\u2003\u2003Paragraph 0');
  const news = svg('news');
  expect(news).toContain(`font-family="'Bodoni 72'`);
  expect(news).toMatch(/<g transform="translate\(\d+ 0\)">/);
});

test("the exports carry the look's fonts and columns", () => {
  const doc = (look: string) => parse(`---\nlook: ${look}\n---\n# Headline {.title}\n\nOne.\n\nTwo.\n`);
  expect(docToHtml(doc('serif'), ctx)).toMatch(/body\{font-family:'IBM Plex Serif', Charter/);
  expect(docToHtml(doc('news'), ctx)).toContain('columns:2');
  expect(docToHtml(doc('book'), ctx)).toContain('main>p+p{text-indent:1.5em}');
  const styles = (look: string) => strFromU8(unzipSync(docToDocx(doc(look), ctx))['word/styles.xml']);
  expect(styles('sans')).toContain('w:ascii="Calibri"');
  expect(styles('serif')).toContain('w:ascii="Georgia"');
  expect(styles('mono')).toContain('w:ascii="Courier New"');
  expect(styles('book')).toContain('<w:smallCaps/>');
  const news = strFromU8(unzipSync(docToDocx(doc('news'), ctx))['word/document.xml']);
  expect(news).toContain('<w:cols w:num="2"');
  const bookXml = strFromU8(unzipSync(docToDocx(doc('book'), ctx))['word/document.xml']);
  expect(bookXml).toContain('<w:ind w:firstLine="360"/><w:jc w:val="both"/>');
  expect(docToRtf(doc('sans'), ctx)).toContain('{\\f0\\fswiss\\fcharset0 Helvetica;}');
  expect(docToRtf(doc('mixed'), ctx)).toContain('{\\f0\\fswiss\\fcharset0 Helvetica;}{\\f1\\froman\\fcharset0 Georgia;}');
  expect(docToRtf(doc('news'), ctx)).toContain('\\cols2');
  expect(docToRtf(doc('book'), ctx)).toContain('\\fi360');
});

test('the web page links the addresses in a Link column', () => {
  const html = docToHtml(parse('Name | Link:url\n--- | ---\nSite | https://aboard.com\nEmail | mailto:paul@example.com\nRole | President\n'), ctx);
  expect(html).toContain('<td><a href="https://aboard.com">https://aboard.com</a></td>');
  expect(html).toContain('<td><a href="mailto:paul@example.com">mailto:paul@example.com</a></td>');
  expect(html).toContain('<td>President</td>');
});

test('on the page, a table links its addresses and wraps long cells', () => {
  const long = 'Aboard partners with you and your team to build big, complex platforms with AI.';
  const doc = `**Paul Ford**\n\nName:name | Link:url\n--- | ---\nWhat it does | ${long}\nWork site | https://aboard.com\nEmail | mailto:paul@example.com\nNYT | https://www.nytimes.com/by/paul-ford\n`;
  const svg = pages(doc)
    .map((p) => p.svg)
    .join('');
  expect(svg).toContain('<a href="https://aboard.com">');
  expect(svg).toContain('<a href="mailto:paul@example.com">');
  expect(svg).toContain('<a href="https://www.nytimes.com/by/paul-ford">');
  expect(svg).not.toContain('…');
  // The long cell's text is drawn in full, over more than one line.
  const drawn = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  const lines = drawn.filter((l) => long.includes(l.trim()) && l.trim().length > 3);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.join(' ').replace(/\s+/g, ' ').trim()).toBe(long);
});

test('a look named like an Object property, such as constructor, is sans', async () => {
  const { lookOf } = await import('../look.ts');
  for (const name of ['constructor', 'toString', '__proto__']) expect(lookOf(parse(`---\nlook: ${name}\n---\nA\n`)).id, name).toBe('sans');
  expect(lookOf(parse('---\nlook: book\n---\nA\n')).id).toBe('book');
});

/* ---------- pictures from the host in exports, with a stub host ---------- */

/**
 * The stub host's bytes are a one-pixel PNG. The fence gives its size as 640 by 480, wider than the page's column (6.5
 * inches at 96 pixels an inch).
 */
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const PICTURED = (ref: string) => `# Plan\n\n\`\`\`image {alt="A cat on a mat" w=640 h=480}\n${ref}\n\`\`\`\n\nAfter.\n`;
/**
 * Runs `check` with no host (the site), a host that gives only an address, and a host that gives the bytes. The bytes
 * are fetched first, as the kit's exports do.
 */
async function underHosts(ref: string, check: (bytes: boolean) => void) {
  const { host } = await import('../../../kit/core/host.ts');
  const { readyImages } = await import('../../../kit/draw/image-picture.ts');
  const url = (r: string) => `https://host.test/images/${r}`;
  try {
    for (const images of [undefined, { put: async () => ({ ref: '' }), url }]) {
      Object.assign(host, { images });
      check(false);
    }
    Object.assign(host, { images: { put: async () => ({ ref: '' }), url, bytes: async (r: string) => (r === ref ? PNG : null) } });
    await readyImages(PICTURED(ref));
    check(true);
  } finally {
    delete (host as { images?: unknown }).images;
  }
}

test('.docx embeds a picture if the host gives its bytes, or else its words', async () => {
  await underHosts('asset:docx-cat', (bytes) => {
    const files = unzipSync(docToDocx(parse(PICTURED('asset:docx-cat')), ctx));
    const doc = strFromU8(files['word/document.xml']);
    const rels = strFromU8(files['word/_rels/document.xml.rels']);
    expect(doc).toContain('<w:i/></w:rPr><w:t xml:space="preserve">A cat on a mat</w:t>');
    if (!bytes) {
      expect(Object.keys(files).filter((f) => f.startsWith('word/media/'))).toStrictEqual([]);
      expect(doc).not.toContain('<w:drawing>');
      expect(rels).not.toContain('/image"');
      return;
    }
    expect(files['word/media/image1.png']).toStrictEqual(PNG);
    const id = /Id="(rId\d+)" Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/image" Target="media\/image1\.png"\/>/.exec(rels)?.[1];
    expect(id).toBeDefined();
    expect(strFromU8(files['[Content_Types].xml'])).toContain('<Default Extension="png" ContentType="image/png"/>');
    expect(doc).toContain('xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"');
    expect(doc).toContain(`<a:blip r:embed="${id}"/>`);
    // Scaled to the column with its proportions kept: 624 by 468 pixels, at 9525 English Metric Units each.
    expect(doc).toContain(`<wp:extent cx="${624 * 9525}" cy="${468 * 9525}"/>`);
    expect(doc).toContain('descr="A cat on a mat"');
    expect(doc.indexOf('<w:drawing>')).toBeLessThan(doc.indexOf('>A cat on a mat</w:t>'));
  });
});

test('.rtf embeds a picture if the host gives its bytes, or else its words', async () => {
  await underHosts('asset:rtf-cat', (bytes) => {
    const rtf = docToRtf(parse(PICTURED('asset:rtf-cat')), ctx);
    if (!bytes) {
      expect(rtf).not.toContain('\\pict');
      expect(rtf).toContain('{\\pard\\sb120\\sa120\\li360 {\\i A cat on a mat}\\par}');
      return;
    }
    expect(rtf).toContain(`{\\pict\\pngblip\\picw640\\pich480\\picwgoal${624 * 15}\\pichgoal${468 * 15}\n89504e470d0a1a0a`);
    expect(rtf).toContain('{\\pard\\qc\\sa120 {\\i A cat on a mat}\\par}');
    expect(rtf).not.toContain('\\li360 {\\i A cat');
  });
});

test("a formula's range past the last row is unchanged as rows come and go", () => {
  let doc = parse('A | B\n--- | ---\n1 | =SUM(A1:A3)\n');
  const type = (r: number, raw: string) => (doc = applyAll(doc, setCellAt(doc, 0, r, 0, raw)));
  type(1, '2');
  type(2, '3');
  type(2, '');
  expect((doc.blocks[0] as TableBlock).rows).toEqual([
    ['1', '=SUM(A1:A3)'],
    ['2', ''],
  ]);
});

/** The numbers that Word shows: a list's level counts on across lists of the same kind, and a w:num may start it again once. */
function wordNumbers(doc: string, numbering: string): string[] {
  const starts = new Map([...numbering.matchAll(/<w:num w:numId="(\d+)">.*?<\/w:num>/g)].map((m) => [m[1], /w:ilvl="(\d+)"><w:startOverride w:val="(\d+)"/.exec(m[0])]));
  const counts: number[] = [];
  const seen = new Set<string>();
  return [...doc.matchAll(/<w:ilvl w:val="(\d+)"\/><w:numId w:val="(\d+)"\/>.*?<w:t xml:space="preserve">([^<]*)/g)].map(([, l, id, words]) => {
    if (id === '1') return `* ${words}`;
    const level = +l;
    const start = starts.get(id);
    if (start && +start[1] === level && !seen.has(id)) counts[level] = +start[2] - 1;
    seen.add(id);
    counts.length = level + 1;
    counts[level] = (counts[level] ?? 0) + 1;
    return `${counts[level]}. ${words}`;
  });
}

test('.docx numbers its lists as the text does', () => {
  const text =
    '1. first\n  - detail\n2. second\n3. third\n  1. inner\n    1. deep\n      1. deeper\n      2. deeper still\n    2. deep two\n  2. inner two\n4. fourth\n  1. anew\n- bullet\n1. again\n\nWords.\n\n1. new\n2. [ ] a task\n3. after the task\n';
  const doc = parse(text);
  const files = unzipSync(docToDocx(doc, ctx));
  const shown = wordNumbers(strFromU8(files['word/document.xml']), strFromU8(files['word/numbering.xml']));
  const number = listNumbers();
  const want = doc.blocks.flatMap((b) => {
    const n = number(b);
    return b.k === 'li' && b.done === undefined ? [`${n ? `${n}.` : '*'} ${plainText(b.runs)}`] : [];
  });
  expect(shown).toEqual(want);
  expect(shown.slice(0, 4)).toEqual(['1. first', '* detail', '2. second', '3. third']);
});
