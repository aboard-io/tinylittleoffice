/**
 * Generators of board documents for the property tests in model.unit.test.ts and view.test.ts. Each document has a
 * table among other blocks, and may have `lanes:` and `lock:` in its head. The generators favor the cases that board
 * commands have to handle: repeated and interleaved lanes, names with a comma, a backslash or a trailing space, empty
 * lane cells, a lane column found by name, by type or by position, formulas that point into rows that move, and locked
 * cells. They build models, not TLO text. test/doc/tlo-grammar.ts generates any document the format allows.
 */
import fc from 'fast-check';
import { COLUMN_TYPES, type Block, type Column, type ColType, type Doc, type TableBlock } from '../../../doc/index.ts';

/** Runs per property: 200, or FUZZ_RUNS under Node. A page has no environment variables. */
export const RUNS = Number(globalThis.process?.env.FUZZ_RUNS) || 200;

const pick = <T>(xs: readonly T[]) => fc.constantFrom(...xs);

/** Only a few lane names, so that lanes repeat. One has a comma and one a backslash, which `lanes:` escapes. */
const LANES = ['To do', 'Doing', 'Done', 'Won, finally', 'a\\b', 'Doing '];
const TYPES: ColType[] = ['text', 'option', 'number', 'money', 'date', 'rich', 'check'];
const NAMES = ['Task', 'Status', 'stage', 'Owner', 'Cost', 'Due', 'Kind', 'Note'];

const arbitraryColumn: fc.Arbitrary<Column> = fc.record({ name: pick(NAMES), type: pick(TYPES) });
const arbitraryCell = fc.oneof(
  { weight: 4, arbitrary: pick(LANES) },
  { weight: 3, arbitrary: pick(['', 'Write the brief', 'Ana', '12', '2026-11-02', 'x', ' ', 'two words']) },
  { weight: 1, arbitrary: pick(['=A1', '=B2*2', '=SUM(C1:C3)']) },
);

/** A table with one to `maxCols` columns and up to `maxRows` rows. The lock is sometimes on the table (`{lock=…}`). */
export const arbitraryTable = (maxCols = 4, maxRows = 5): fc.Arbitrary<TableBlock> =>
  fc.integer({ min: 1, max: maxCols }).chain((n) =>
    fc
      .record({
        cols: fc.array(arbitraryColumn, { minLength: n, maxLength: n }),
        rows: fc.array(fc.array(arbitraryCell, { minLength: n, maxLength: n }), { maxLength: maxRows }),
        lock: fc.option(pick(['A1', 'B1:B3', 'A2, C1', 'A1:D5']), { nil: undefined }),
      })
      .map(({ cols, rows, lock }): TableBlock => ({ k: 'table', cols, rows, ...(lock ? { a: { kv: { lock } } } : {}) })),
  );

/** Paragraphs and items around the table, which a board ignores. */
const arbitraryOther: fc.Arbitrary<Block> = fc.oneof(
  pick(['Notes.', 'Two words', '']).map((t): Block => ({ k: 'p', runs: t ? [{ t }] : [] })),
  pick(['Milk', 'Eggs']).map((t): Block => ({ k: 'li', depth: 0, runs: [{ t }] })),
);

/**
 * A board's document: text, the table, text. The head may have `lanes:`, in any order and including names no card uses,
 * and `lock:`.
 */
export const arbitraryBoard = (): fc.Arbitrary<Doc> =>
  fc
    .record({
      before: fc.array(arbitraryOther, { maxLength: 2 }),
      table: arbitraryTable(),
      after: fc.array(arbitraryOther, { maxLength: 2 }),
      lanes: fc.option(fc.uniqueArray(pick(LANES), { minLength: 1, maxLength: 4 }), { nil: undefined }),
      lock: fc.option(pick(['A1', 'B2:B4', 'A1, C2']), { nil: undefined }),
    })
    .map(({ before, table, after, lanes, lock }): Doc => {
      const head: Record<string, string> = {};
      // Names in the header are trimmed: the lane of a cell "Doing " is "Doing" there.
      if (lanes) head.lanes = lanes.map((n) => n.trim().replace(/[\\,]/g, '\\$&')).join(', ');
      // The lock is kept in one place: the head, unless the table has its own.
      if (lock && !table.a) head.lock = lock;
      return { head, blocks: [...before, table, ...after] };
    });

/** The column types the kernel allows. */
export const ALL_TYPES: ColType[] = COLUMN_TYPES.map((c) => c.id);

/**
 * Text that would be read as something else if written as typed: numbers, dates, formulas, amounts, checks, Markdown
 * and leading apostrophes.
 */
const LOOKALIKES = [
  '007',
  '0',
  '-3',
  '.5',
  '1e5',
  '1,000',
  '=1+1',
  '=SUM(1)',
  '=',
  "'007",
  "'Tis",
  "'",
  '2027-03-01',
  '3/1/2027',
  'today',
  '$5',
  '£1,200',
  '1200 GBP',
  '50%',
  'x',
  'yes',
  '#REF',
  '**bold**',
  '_it_',
  '`code`',
  '\\=x',
  'a | b',
  '[a](https://example.com)',
  'https://example.com',
  ' two  words ',
];

/** Text for a card's title: one of the lookalikes, any string, or a mix of both. */
export const arbitraryWords = (): fc.Arbitrary<string> =>
  fc.oneof(
    { weight: 3, arbitrary: pick(LOOKALIKES) },
    { weight: 2, arbitrary: fc.string({ maxLength: 12 }) },
    { weight: 1, arbitrary: fc.string({ unit: 'grapheme', maxLength: 8 }) },
    { weight: 2, arbitrary: fc.tuple(pick(LOOKALIKES), fc.string({ maxLength: 6 }), pick(LOOKALIKES)).map(([a, b, c]) => a + b + c) },
  );
