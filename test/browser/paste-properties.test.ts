// Property tests of paste, with documents from the grammar (test/doc/tlo-grammar.ts). Each is copied as HTML
// (docToHtml) and read back as HTML from another program (htmlToBlocks). The result must be canonical and keep the
// text, marks, links and lists, and a second round must change nothing. htmlToBlocks needs DOMParser, so this runs in
// Chromium.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { normalRuns, parse, write, type Block, type Doc, type Run } from '../../src/doc/index.ts';
import { docToHtml, htmlToBlocks } from '../../src/kit/text/clipboard.ts';
import { sayableBlock } from '../../src/kit/text/textops.ts';
import { arbitraryDoc, RUNS } from '../doc/tlo-grammar.ts';

function holds<T>(name: string, arb: fc.Arbitrary<T>, pred: (x: T) => void): void {
  const out = fc.check(
    fc.property(arb, (x) => (pred(x), true)),
    { numRuns: RUNS },
  );
  if (out.failed)
    throw new Error(`${name} fails for ${fc.stringify(out.counterexample?.[0])}\n(seed ${out.seed})\n${out.errorInstance instanceof Error ? out.errorInstance.message : String(out.errorInstance)}`);
}

const pasted = (blocks: Block[]): Block[] => htmlToBlocks(docToHtml(blocks));
const text = (blocks: Block[]) => write({ head: {}, blocks });

test('property: a document pasted as HTML is canonical', () => {
  holds('write(parse(write(paste(d)))) = write(paste(d))', arbitraryDoc(), (d) => {
    const once = text(pasted(d.blocks));
    expect(write(parse(once)), once).toBe(once);
  });
}, 60_000);

test('property: pasting the result again changes nothing', () => {
  holds('paste(paste(d)) = paste(d)', arbitraryDoc(), (d) => {
    const once = pasted(d.blocks);
    expect(text(pasted(once))).toBe(text(once));
  });
}, 60_000);

test('property: marks that begin or end in a space are pasted in canonical form', () => {
  holds('parse(write(paste(d))) = paste(d)', arbitraryDoc(8, true), (d) => {
    const once = pasted(d.blocks);
    for (const b of once) expect(sayableBlock(b)).toBe(b);
    expect(parse(text(once)).blocks, text(once)).toStrictEqual(once);
  });
}, 60_000);

/**
 * Reduces a document to the paragraphs and items that HTML from another program can carry exactly. Links are kept only
 * if they are http(s), mailto or tel, as in htmlToBlocks, because a link within the page ("#top") means nothing
 * elsewhere. Empty paragraphs and items are left out.
 */
const wordsOnly = (d: Doc): Block[] =>
  d.blocks
    .map((b) => ('runs' in b ? { ...b, runs: b.runs.map(({ href, ...r }) => (href && !href.startsWith('#') ? { ...r, href } : r)) } : b))
    .flatMap((b): Block[] => {
      if (b.k === 'p' && b.runs.length) return [{ k: 'p', runs: b.runs }];
      // Paste drops an item with no text, as it does an empty paragraph.
      if (b.k === 'li' && b.runs.length) return [{ k: 'li', depth: Math.min(b.depth, 3), ...(b.ord ? { ord: true as const } : {}), runs: b.runs }];
      return [];
    });

/**
 * Removes what HTML from another program does not show: spaces at the ends of a line, and a trailing empty line (one
 * trailing <br> shows nothing, two show one line). A block left with no text is dropped. Our own paste reads TLO, which
 * keeps these: see test/browser/paste-spaces.test.ts.
 */
function asHtml(blocks: Block[]): Block[] {
  const loose = (r: Run | undefined): r is Run => !!r && !r.ic && r.fn === undefined;
  const lines = (runs: Run[]): Run[] => {
    const out: Run[][] = [[]];
    for (const r of runs) (loose(r) ? r.t.split('\n') : [null]).forEach((t, i) => (i && out.push([]), out[out.length - 1].push(t === null ? r : { ...r, t })));
    const trimmed = out.map((l) => {
      let rs = normalRuns(l);
      while (loose(rs[0]) && !rs[0].t.trim()) rs = rs.slice(1);
      while (loose(rs[rs.length - 1]) && !rs[rs.length - 1].t.trim()) rs = rs.slice(0, -1);
      if (loose(rs[0])) rs = [{ ...rs[0], t: rs[0].t.trimStart() }, ...rs.slice(1)];
      if (loose(rs[rs.length - 1])) rs = [...rs.slice(0, -1), { ...rs[rs.length - 1], t: rs[rs.length - 1].t.trimEnd() }];
      return normalRuns(rs);
    });
    return normalRuns(trimmed.filter((l) => l.length).flatMap((l, i) => (i ? [{ t: '\n' }, ...l] : l)));
  };
  return parse(text(blocks.flatMap((b): Block[] => ('runs' in b ? ((runs) => (runs.length ? [{ ...b, runs }] : []))(lines(b.runs)) : [b])))).blocks;
}

test('property: paragraphs and items pasted as HTML keep text, marks, links and depth', () => {
  holds('paste(words) = words', arbitraryDoc().map(wordsOnly), (blocks) => {
    // Lists are nested in HTML, so an item's depth is limited by the items before it, as when it is written.
    const want = asHtml(parse(text(blocks)).blocks);
    // HTML shows several spaces as one, so a run of spaces is read back as one.
    const spaces = (s: string) => s.replace(/ {2,}/g, ' ');
    expect(spaces(text(pasted(want)))).toBe(spaces(text(want)));
  });
}, 60_000);
