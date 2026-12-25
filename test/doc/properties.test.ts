// Property tests of the kernel with fast-check, on documents generated from the grammar (test/doc/tlo-grammar.ts):
// reading and writing, ops and their inverses, pages, the formula engine and the link codec. Each runs 200 cases, or
// 2,000 under `npm run fuzz`, and a failure names the reduced counterexample.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import {
  applyAll,
  asWords,
  COLUMN_TYPES,
  evaluateTable,
  invert,
  invertAll,
  pages,
  parse,
  parseInline,
  parseLiteral,
  plainText,
  sayableRuns,
  write,
  type ColType,
  type Doc,
  type Table,
  type TableBlock,
} from '../../src/doc/index.ts';
import { apply } from '../../src/doc/ops.ts';
import { decodeDoc, encodeDoc, toBase62, unwrap } from '../../src/kit/core/codec.ts';
import { arbitraryDoc, arbitraryEdits, arbitraryOp, arbitraryText, readGrammar, RULES, RUNS, TLO_EBNF, textOf } from './tlo-grammar.ts';

/** Long enough for RUNS cases of the slowest property, which deflates at level 9 twice in each case. */
const LONG = Math.max(5000, RUNS * 100);

/** Runs a property over RUNS cases. The message has the reduced case. */
function holds<T>(name: string, arb: fc.Arbitrary<T>, pred: (x: T) => void, examples: T[] = []): void {
  const out = fc.check(
    fc.property(arb, (x) => (pred(x), true)),
    { numRuns: RUNS, examples: examples.map((x): [T] => [x]) },
  );
  if (out.failed)
    throw new Error(
      `${name} fails for ${fc.stringify(out.counterexample?.[0])}\n(seed ${out.seed}, path ${out.counterexample ? out.counterexamplePath : ''})\n${out.errorInstance instanceof Error ? out.errorInstance.message : String(out.errorInstance)}`,
    );
}

test('the grammar can be read, and the names it uses are defined', () => {
  expect([...RULES.keys()]).toContain('document');
  expect(RULES.size).toBeGreaterThanOrEqual(30);
  expect(() => readGrammar('a = b ;')).toThrow(/no rule b/);
  expect(() => readGrammar('a = ? nothing ? ;')).toThrow(/no pool nothing/);
  expect(TLO_EBNF).toContain('block      = paragraph | heading | items | quote | rule | table | fence | edges ;');
  // It makes texts with all kinds of blocks.
  const kinds = new Set(fc.sample(textOf('document'), { numRuns: 300, seed: 1 }).flatMap((t) => parse(t).blocks.map((b) => b.k)));
  expect([...kinds].sort()).toStrictEqual(['edge', 'fence', 'h', 'hr', 'li', 'p', 'quote', 'table']);
});

test(
  'property: a generated text is read, and what is written is canonical',
  () => {
    holds('write(parse(x)) is a fixpoint', textOf(), (x) => {
      const once = write(parse(x));
      expect(write(parse(once)), JSON.stringify(once)).toBe(once);
    });
  },
  LONG,
);

test(
  'property: a lenient text and its canonical form read as the same document',
  () => {
    holds('parse(write(parse(x))) = parse(x)', textOf(), (x) => expect(parse(write(parse(x)))).toStrictEqual(parse(x)), FOUND);
  },
  LONG,
);

/**
 * Texts found by the search that did not survive a round trip, now checked in each run. For example, an escaped space
 * at the end of a line inside a link was read as linked, but the writer puts such spaces outside the link.
 */
const FOUND = [
  '###### ^[ ]\n\n# [\\ ](https://x.y/)',
  '# [a\\ ](https://x.y/)',
  '[\\ a](https://x.y/)',
  // A mark on an escaped space, which the writer cannot write.
  '### **word<u>**\\ \n',
  '### ^[word]<u>a\\ #\n',
];

test('a space at the end of a line is outside a link and has no mark', () => {
  const read = (x: string) => parse(x).blocks;
  expect(read(FOUND[0])).toStrictEqual([
    { k: 'h', level: 6, runs: [{ t: '', fn: ' ' }] },
    { k: 'h', level: 1, runs: [{ t: ' ' }] },
  ]);
  expect(write(parse(FOUND[0]))).toBe('###### ^[ ]\n\n# \\ \n');
  expect(read(FOUND[1])).toStrictEqual([{ k: 'h', level: 1, runs: [{ t: 'a', href: 'https://x.y/' }, { t: ' ' }] }]);
  expect(write(parse(FOUND[1]))).toBe('# [a](https://x.y/)\\ \n');
  expect(read(FOUND[2])).toStrictEqual([{ k: 'p', runs: [{ t: ' ' }, { t: 'a', href: 'https://x.y/' }] }]);
  // Inside a line a link keeps its spaces, as does the start of a quote's line.
  expect(read('x [\\ ](https://x.y/) y')).toStrictEqual([{ k: 'p', runs: [{ t: 'x ' }, { t: ' ', href: 'https://x.y/' }, { t: ' y' }] }]);
  expect(read('> [\\ a](https://x.y/)')).toStrictEqual([{ k: 'quote', runs: [{ t: ' a', href: 'https://x.y/' }] }]);
  // A mark on an escaped space at a run's end is dropped, as on any space there.
  expect(read(FOUND[3])).toStrictEqual([{ k: 'h', level: 3, runs: [{ t: 'word', b: true }, { t: ' ' }] }]);
  expect(read(FOUND[4])).toStrictEqual([{ k: 'h', level: 3, runs: [{ t: '', fn: 'word' }, { t: 'a', u: true }, { t: ' ' }] }]);
  for (const x of FOUND) expect(parse(write(parse(x))), x).toStrictEqual(parse(x));
});

test(
  'property: write(parse(x)) is x for canonical text',
  () => {
    holds('write(parse(x)) = x', arbitraryText(), (x) => expect(write(parse(x))).toBe(x));
  },
  LONG,
);

test(
  'property: parse(write(d)) is d for models that the format can express',
  () => {
    holds('parse(write(d)) = d', arbitraryDoc(), (d) => expect(parse(write(d)), write(d)).toStrictEqual(d));
  },
  LONG,
);

/** A document with its text as the format keeps it (sayableRuns), and its other blocks unchanged. */
const said = (d: Doc): Doc => ({ ...d, blocks: d.blocks.map((b) => ('runs' in b ? { ...b, runs: sayableRuns(b.runs, b.k === 'quote') } : b)) });

test(
  'property: a model with marks on edge spaces reads back as the format keeps it',
  () => {
    // The generator puts marks on spaces at the edges, as an editor may before the text is written. sayableRuns gives
    // what a reader makes of the written text. The editor keeps its text in that form too (settle in
    // kit/text/textops.ts), so it always agrees with the text.
    holds('parse(write(d)) = said(d)', arbitraryDoc(8, true), (d) => {
      const kept = said(d);
      expect(parse(write(d)), write(d)).toStrictEqual(kept);
      expect(write(kept)).toBe(write(d));
      expect(said(kept)).toStrictEqual(kept);
    });
  },
  LONG,
);

test(
  'property: an op and then its inverse give the document back',
  () => {
    holds(
      'apply(apply(d, op), invert(d, op)) = d',
      arbitraryDoc().chain((doc) => arbitraryOp(doc).map((op) => ({ doc, op }))),
      ({ doc, op }) => {
        const after = apply(doc, op);
        expect(applyAll(after, invert(doc, op))).toStrictEqual(doc);
        // An op touches one block, and the others stay the same objects.
        if (op.op === 'head') expect(after.blocks).toBe(doc.blocks);
        else if (op.op !== 'splice' && op.op !== 'move') after.blocks.forEach((b, k) => k !== op.at && expect(b).toBe(doc.blocks[k]));
      },
    );
  },
  LONG,
);

test(
  'property: several ops and then their inverses give the document back',
  () => {
    holds('applyAll(applyAll(d, ops), invertAll(d, ops)) = d', arbitraryEdits(), ({ doc, ops }) => {
      expect(applyAll(applyAll(doc, ops), invertAll(doc, ops))).toStrictEqual(doc);
    });
  },
  LONG,
);

test(
  'property: pages() does not throw and gives at least one page',
  () => {
    holds('pages(d.blocks).length >= 1', arbitraryDoc(12), (d) => {
      const ps = pages(d.blocks);
      expect(ps.length).toBeGreaterThanOrEqual(1);
      // The pages are the blocks between rules, in order, with no block lost.
      expect(ps.flat()).toStrictEqual(d.blocks.filter((b) => b.k !== 'hr'));
      expect(ps.length).toBe(d.blocks.filter((b) => b.k === 'hr').length + 1);
    });
  },
  LONG,
);

/* ---------- the formula engine ---------- */

const table = (rows: string[][], types: ColType[] = []): Table => ({ cols: rows[0].map((_, c) => ({ name: '', type: types[c] ?? 'number' })), rows, lock: [], chart: '' });
/** Numbers as a person types them, plain and in e-notation. */
const number = fc.oneof(fc.integer({ min: -1e6, max: 1e6 }), fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true })).map((n) => String(n));
const close = (a: number, b: number, scale: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, scale);

test(
  'property: addition is commutative, and associative within float tolerance',
  () => {
    holds('addition commutes and associates', fc.tuple(number, number, number), ([a, b, c]) => {
      const [row] = evaluateTable(table([[a, b, c, '=A1+B1', '=B1+A1', '=(A1+B1)+C1', '=A1+(B1+C1)', '=A1*B1', '=B1*A1']])).values;
      expect(row[3]).toBe(row[4]);
      expect(row[7]).toBe(row[8]);
      const scale = Math.abs(+a) + Math.abs(+b) + Math.abs(+c);
      expect(close(row[5] as number, row[6] as number, scale), `${row[5]} vs ${row[6]}`).toBe(true);
      expect(close(row[3] as number, +a + +b, scale)).toBe(true);
    });
  },
  LONG,
);

const COLS = 'ABCD';
/** A cell: a number, text, nothing, or a formula over other cells of a 4×4 grid. */
const arbitraryCell = fc.oneof(
  number,
  fc.constantFrom('', 'words', 'x'),
  fc.array(fc.tuple(fc.constantFrom(...COLS), fc.integer({ min: 1, max: 4 })), { minLength: 1, maxLength: 3 }).map((refs) => '=' + refs.map(([c, r]) => c + r).join('+')),
  fc.tuple(fc.constantFrom(...COLS), fc.integer({ min: 1, max: 4 })).map(([c, r]) => `=SUM(A1:${c}${r})`),
);
const arbitraryGrid = fc.array(fc.array(arbitraryCell, { minLength: 4, maxLength: 4 }), { minLength: 4, maxLength: 4 });

test(
  "property: a reference to a cell has the cell's value",
  () => {
    holds('=X equals X', arbitraryGrid, (rows) => {
      const refs = COLS.split('').map((c) => rows.map((_, r) => `=${c}${r + 1}`));
      // A row of references to the cells of each column, below the grid.
      const t = table([...rows, ...refs.map((col) => col)]);
      const { values } = evaluateTable(t);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) expect(values[4 + c][r], `=${COLS[c]}${r + 1}`).toStrictEqual(values[r][c]);
    });
  },
  LONG,
);

test(
  'property: text written with asWords is not a formula and reads back the same',
  () => {
    // Text that starts like a formula, a number, a date, an escape or a mark, and text that does not.
    const lead = fc.constantFrom('', '=', "'", "''", "'=", '\\', '\\=', ' ', '$', '-', '+', '#', '0', '007', '1e3', '50%', '2027-03-01', '3/1/2027', 'today', 'x', '**', '[a](b)', '|');
    const words = fc
      .tuple(lead, fc.string({ maxLength: 6 }), fc.constantFrom('', ' ', '0', '%', '=', "'"))
      .map(([a, b, c]) => a + b + c)
      .filter((w) => !!w.trim() && !/[\n\r]/.test(w));
    const types = [...COLUMN_TYPES.map((c) => c.id), 'rich' as ColType];
    holds('asWords reads back as the words', fc.tuple(words, fc.constantFrom(...types)), ([w, type]) => {
      const raw = asWords(w, type);
      expect(raw.startsWith('='), 'never a formula').toBe(false);
      const doc: Doc = { head: {}, blocks: [{ k: 'table', cols: [{ name: 'A', type }], rows: [[raw]] }] };
      const kept = (parse(write(doc)).blocks[0] as TableBlock).rows[0][0];
      expect(kept, 'the format keeps the cell').toBe(raw);
      const v = evaluateTable({ cols: [{ name: 'A', type }], rows: [[kept]], lock: [], chart: '' }).values[0][0];
      // A rich cell is inline Markdown, so its text is always text, even a number or a date alone.
      if (type === 'rich') expect([v, plainText(parseInline(kept))]).toStrictEqual([kept, w]);
      else expect(v).toBe(w);
      // Text that needs no apostrophe is written without one.
      if (type !== 'rich' && !w.startsWith('=') && parseLiteral(w, type) === w) expect(raw).toBe(w);
    });
  },
  LONG,
);

test(
  'property: a cycle gives #CIRC, and other cells have their sum',
  () => {
    // Only references and numbers, so a cell's value depends on what its references reach.
    const cell = fc.oneof(
      fc.integer({ min: -100, max: 100 }).map(String),
      fc.array(fc.tuple(fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 3 })), { minLength: 1, maxLength: 3 }).map((refs) => '=' + refs.map(([c, r]) => COLS[c] + (r + 1)).join('+')),
    );
    holds('cycles are #CIRC', fc.array(fc.array(cell, { minLength: 4, maxLength: 4 }), { minLength: 4, maxLength: 4 }), (rows) => {
      const refsOf = (r: number, c: number) =>
        rows[r][c].startsWith('=')
          ? rows[r][c]
              .slice(1)
              .split('+')
              .map((ref) => [Number(ref.slice(1)) - 1, COLS.indexOf(ref[0])] as const)
          : [];
      // The expected value: #CIRC for a cell that reaches a cycle, else its sum.
      const state = new Map<string, 'busy' | number | 'circ'>();
      const truth = (r: number, c: number): number | 'circ' => {
        const k = `${r},${c}`;
        const s = state.get(k);
        if (s === 'busy') return 'circ';
        if (s !== undefined) return s;
        state.set(k, 'busy');
        let v = rows[r][c].startsWith('=') ? 0 : (Number(rows[r][c]) as number | 'circ');
        for (const [rr, cc] of refsOf(r, c)) {
          const x = truth(rr, cc);
          v = x === 'circ' || v === 'circ' ? 'circ' : v + x;
        }
        state.set(k, v);
        return v;
      };
      const { values } = evaluateTable(table(rows));
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++) {
          const want = truth(r, c);
          expect(values[r][c], `${COLS[c]}${r + 1} of ${JSON.stringify(rows)}`).toBe(want === 'circ' ? '#CIRC' : want);
        }
    });
  },
  LONG,
);

test('VITE_FUZZ_RUNS sets the number of runs', () => {
  expect(RUNS).toBe(Number(process.env.VITE_FUZZ_RUNS) || 200);
});

/* ---------- the link codec ---------- */

test(
  'property: a document survives packing, which adds little in the worst case',
  () => {
    const texts = fc.oneof(arbitraryText(), fc.string({ unit: 'grapheme', maxLength: 300 }));
    holds('decodeDoc(encodeDoc(x)) = x', texts, (x) => {
      const payload = encodeDoc(x);
      expect(decodeDoc(payload)).toBe(x);
      if (!x) return;
      // v2 has no uncompressed form, so incompressible text costs deflate's worst case: nine bits a byte and a block
      // header.
      const most = Math.ceil((new TextEncoder().encode(x).length * 9) / 8) + 5;
      expect(unwrap(payload).bytes.length).toBeLessThanOrEqual(most);
      expect(payload.length).toBeLessThanOrEqual(1 + 3 + toBase62(new Uint8Array(most)).length);
    });
  },
  LONG,
);
