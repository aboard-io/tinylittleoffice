// The outline's model under Node, with no DOM: how a document is read as an outline, the ops each command gives, and
// the exports. A line to a parent is an item's attributes, a join is an edge "~ A -> B: name", and a document under an
// item is a fence.
import { expect, test } from 'vitest';
import { applyAll, evaluate, parse, write, type Doc, type Op } from '../../../doc/index.ts';
import {
  appendItem,
  connect,
  copySpan,
  duplicateSpan,
  enterAt,
  insertDoc,
  joinBack,
  joinForward,
  listify,
  mapAt,
  moveItem,
  moveSpan,
  nameOf,
  outlineText,
  outlineToDeck,
  outlineToFamily,
  outlineToMind,
  outlineToNet,
  outlineToOrg,
  personOf,
  pasteBlocks,
  pastesAsItems,
  pasteText,
  placeItem,
  readOutline,
  removeAt,
  removeSpan,
  renameIn,
  setDoc,
  setLine,
  setLink,
  setOrdered,
  shiftItem,
  shiftSpan,
  siblingsOf,
  spanOf,
  toOpml,
  topsOf,
  unlink,
  notesApart,
  notesAsItems,
} from '../model.ts';
import { docGist, outlinePage, richText, wrapRuns } from '../view.ts';
import { templates } from '../templates.ts';
import def from '../def.ts';

const DOC = '- Launch\n  - Product {.from}\n    - Pricing {.from label=sets}\n  - Marketing {.both}\n  - Ops {label="part of"}\n  - Support {.to}\n\n~ Pricing -> Marketing: feeds\n~ Ops -- Product\n';
const TREE = '- Launch\n  - Product\n    - Pricing\n  - Marketing\n';

/** Applies the ops and writes the text. */
const after = (text: string, ops: (doc: Doc, v: ReturnType<typeof readOutline>) => Op[] | null | { ops: Op[] }) => {
  const doc = parse(text);
  const got = ops(doc, readOutline(doc));
  const list = got === null ? [] : 'ops' in got ? got.ops : got;
  return write(applyAll(doc, list));
};

test('reads the lines between items, their names, and which joins have both ends', () => {
  const v = readOutline(parse(DOC));
  expect(v.items.map((it) => [nameOf(it.runs), it.depth, it.dir ?? '--', it.label ?? ''])).toEqual([
    ['Launch', 0, '--', ''],
    ['Product', 1, '->', ''],
    ['Pricing', 2, '->', 'sets'],
    ['Marketing', 1, '<->', ''],
    ['Ops', 1, '--', 'part of'],
    ['Support', 1, '<-', ''],
  ]);
  expect(v.items.map((it) => it.at)).toEqual([0, 1, 2, 3, 4, 5]);
  expect(v.links).toEqual([
    { at: 6, from: 'Pricing', to: 'Marketing', dir: '->', label: 'feeds', live: true },
    { at: 7, from: 'Ops', to: 'Product', dir: '--', live: true },
  ]);
  expect(v.depths).toEqual([0, 1, 2, 1, 1, 1, -1, -1]);
  expect(v.loose).toBe(false);
  expect(readOutline(parse('- A\n  - B\n\n~ A -> Gone\n')).links[0].live).toBe(false);
  // Text that only looks like a line to a parent is left as text.
  expect(readOutline(parse('- A\n  - -5 degrees\n  - <-ish\n  - ~strike~ me\n')).items.map((it) => nameOf(it.runs))).toEqual(['A', '-5 degrees', '<-ish', '~strike~ me']);
  // An empty document is an empty outline.
  expect(readOutline(parse('')).items).toEqual([]);
});

test('documents under items are fences with a depth, and a web address is text', () => {
  const text = '- A\n  - B\n\n```sheet {depth=2}\nx | y\n--- | ---\n1 | 2\n```\n\n    - C\n  - D\n- E\n  - https://example.com/a-video\n';
  const v = readOutline(parse(text));
  expect(v.items.map((it) => [it.depth, it.doc ? it.doc.split('\n')[0] : nameOf(it.runs)])).toEqual([
    [0, 'A'],
    [1, 'B'],
    [2, 'sheet'],
    [2, 'C'],
    [1, 'D'],
    [0, 'E'],
    [1, 'https://example.com/a-video'],
  ]);
  expect(v.items[2].doc).toBe('sheet\nx | y\n--- | ---\n1 | 2');
  expect(v.items[6].doc).toBeUndefined();
  expect(write(parse(text))).toBe(text);
  // A fence with no depth is at the margin. Tab first gives it one.
  const loose = '- A\n\n```draw\nKind | X\n--- | ---\n```\n';
  expect(readOutline(parse(loose)).items[1].depth).toBe(0);
  expect(after(loose, (d, v) => shiftItem(d, v, 1, 1))).toBe('- A\n\n```draw {depth=1}\nKind | X\n--- | ---\n```\n');
  // Replacing the document under an item with one of the same app keeps the fence's depth.
  expect(after('- A\n\n```sheet {depth=1}\na | b\n--- | ---\n```\n', (d) => setDoc(d, 1, 'sheet\nc | d\n--- | ---\n1 | 2'))).toBe('- A\n\n```sheet {depth=1}\nc | d\n--- | ---\n1 | 2\n```\n');
});

test('plain text reads as a tree, and listify makes it a list in one splice', () => {
  const v = readOutline(parse('# Plan\n\n- a\n  - b\n\n## Later\n\nc\nd\n\nhttps://example.com/x\n'));
  expect(v.loose).toBe(true);
  expect(v.items.map((it) => [it.depth, it.doc ?? nameOf(it.runs)])).toEqual([
    [0, 'Plan'],
    [1, 'a'],
    [2, 'b'],
    [1, 'Later'],
    [2, 'c d'],
    [2, 'https://example.com/x'],
  ]);
  expect(after('# Plan\n\n- a\n  - b\n\n## Later\n\nc\nd\n\nhttps://example.com/x\n\n~ a -> b\n', listify)).toBe(
    '- Plan\n  - a\n    - b\n  - Later\n    - c\n    - d\n    - https://example.com/x\n\n~ a -> b\n',
  );
  // Canonical text is not changed.
  expect(listify(parse(DOC))).toEqual([]);
  expect(listify(parse(''))).toEqual([]);
});

test('indent and outdent move an item with its children, one level at most', () => {
  expect(after(TREE, (d, v) => shiftItem(d, v, 3, 1))).toBe('- Launch\n  - Product\n    - Pricing\n    - Marketing\n');
  expect(after(TREE, (d, v) => shiftItem(d, v, 1, -1))).toBe('- Launch\n- Product\n  - Pricing\n  - Marketing\n');
  expect(shiftItem(parse(TREE), readOutline(parse(TREE)), 0, 1)).toBeNull();
  expect(shiftItem(parse(TREE), readOutline(parse(TREE)), 2, 1)).toBeNull();
  expect(shiftItem(parse(TREE), readOutline(parse(TREE)), 0, -1)).toBeNull();
  // The attributes of the item's line go with it.
  expect(after(DOC, (d, v) => shiftItem(d, v, 3, 1))).toContain('\n    - Marketing {.both}\n');
});

test('Alt+Up and Down move an item past its sibling, and a drop places it anywhere', () => {
  expect(after(TREE, (d, v) => moveItem(d, v, 3, -1))).toBe('- Launch\n  - Marketing\n  - Product\n    - Pricing\n');
  expect(after(TREE, (d, v) => moveItem(d, v, 1, 1))).toBe('- Launch\n  - Marketing\n  - Product\n    - Pricing\n');
  expect(moveItem(parse(TREE), readOutline(parse(TREE)), 0, -1)).toBeNull();
  expect(moveItem(parse(TREE), readOutline(parse(TREE)), 3, 1)).toBeNull();
  const ops = moveItem(parse(TREE), readOutline(parse(TREE)), 1, 1)!;
  expect(ops).toEqual([{ op: 'move', at: 1, n: 2, to: 2 }]);
  expect(after(TREE, (d, v) => placeItem(d, v, 3, 2, 'under'))).toBe('- Launch\n  - Product\n    - Pricing\n      - Marketing\n');
  expect(after(TREE, (d, v) => placeItem(d, v, 1, 3, 'after'))).toBe('- Launch\n  - Marketing\n  - Product\n    - Pricing\n');
  expect(after(TREE, (d, v) => placeItem(d, v, 3, 0, 'after'))).toBe('- Launch\n  - Product\n    - Pricing\n- Marketing\n');
  expect(placeItem(parse(TREE), readOutline(parse(TREE)), 1, 2, 'under')).toBeNull();
});

test('where Enter puts the new item depends on the caret and the fold', () => {
  const d = parse(TREE);
  const v = readOutline(d);
  // At the end.
  expect(enterAt(d, v, 1)).toEqual({ ops: [{ op: 'splice', at: 2, n: 0, blocks: [{ k: 'li', depth: 2, runs: [] }] }], at: 2, offset: 0 });
  expect(enterAt(d, v, 1, 7, true)).toEqual({ ops: [{ op: 'splice', at: 3, n: 0, blocks: [{ k: 'li', depth: 1, runs: [] }] }], at: 3, offset: 0 });
  expect(after(TREE, (d, v) => enterAt(d, v, 2, 7))).toBe('- Launch\n  - Product\n    - Pricing\n    -\n  - Marketing\n');
  expect(after(TREE, (d, v) => enterAt(d, v, 3))).toBe('- Launch\n  - Product\n    - Pricing\n  - Marketing\n  -\n');
  // At the start: an empty item goes in before the row, at its depth. The row keeps its attributes and children, and
  // the caret stays with it.
  const push = enterAt(parse(DOC), readOutline(parse(DOC)), 1, 0);
  expect(push).toEqual({ ops: [{ op: 'splice', at: 1, n: 0, blocks: [{ k: 'li', depth: 1, runs: [] }] }], at: 2, offset: 0 });
  expect(
    write(applyAll(parse(DOC), push.ops))
      .split('\n')
      .slice(0, 4),
  ).toEqual(['- Launch', '  -', '  - Product {.from}', '    - Pricing {.from label=sets}']);
  // An empty row counts as the end.
  expect(enterAt(parse('- A\n-\n'), readOutline(parse('- A\n-\n')), 1, 0).at).toBe(2);
  // In the middle: an item without children splits. With children, the rest goes to a new first child if it is open, or
  // to a sibling after the children if it is folded.
  expect(after(TREE, (d, v) => enterAt(d, v, 2, 3))).toBe('- Launch\n  - Product\n    - Pri\n    - cing\n  - Marketing\n');
  expect(after(TREE, (d, v) => enterAt(d, v, 1, 3))).toBe('- Launch\n  - Pro\n    - duct\n    - Pricing\n  - Marketing\n');
  expect(after(TREE, (d, v) => enterAt(d, v, 1, 3, true))).toBe('- Launch\n  - Pro\n    - Pricing\n  - duct\n  - Marketing\n');
  expect(enterAt(d, v, 1, 3, true).at).toBe(3);
  // A new sibling of a numbered row is numbered, and so is a new first child in a numbered list.
  expect(after('1. A\n2. B\n', (d, v) => enterAt(d, v, 0))).toBe('1. A\n2.\n3. B\n');
  expect(after('- A\n  1. a\n', (d, v) => enterAt(d, v, 0))).toBe('- A\n  1.\n  2. a\n');
  expect(after('1. AB\n', (d, v) => enterAt(d, v, 0, 1))).toBe('1. A\n2. B\n');
  expect(after('1. AB\n', (d, v) => enterAt(d, v, 0, 0))).toBe('1.\n2. AB\n');
  expect(after('', (d, v) => appendItem(d, v))).toBe('-\n');
  expect(after(DOC, (d, v) => appendItem(d, v, 1)).split('\n')[6]).toBe('  -');
  expect(after(TREE, (d, v) => removeAt(d, v, 1))).toBe('- Launch\n  - Pricing\n  - Marketing\n');
  expect(after('-\n', (d, v) => removeAt(d, v, 0))).toBe('');
});

test('Backspace at the start and Delete at the end join two rows', () => {
  const d = parse(TREE);
  const v = readOutline(d);
  // The row joins the item before it, here its parent. Only that block is removed, and the caret goes to the join.
  const back = joinBack(d, v, 2)!;
  expect(back).toEqual({
    ops: [
      { op: 'splice', at: 2, n: 1, blocks: [] },
      { op: 'splice', at: 1, n: 1, blocks: [{ k: 'li', depth: 1, runs: [{ t: 'ProductPricing' }] }] },
    ],
    at: 1,
    offset: 7,
  });
  expect(after(TREE, (d, v) => joinBack(d, v, 2))).toBe('- Launch\n  - ProductPricing\n  - Marketing\n');
  // Its children stay in place, so they belong to the joined item or to its descendants.
  expect(after(TREE, (d, v) => joinBack(d, v, 1))).toBe('- LaunchProduct\n    - Pricing\n  - Marketing\n');
  expect(after(TREE, (d, v) => joinBack(d, v, 3))).toBe('- Launch\n  - Product\n    - PricingMarketing\n');
  // Marks are kept, and adjacent runs with the same marks are merged.
  expect(after('- **a**\n- **b** c\n', (d, v) => joinBack(d, v, 1))).toBe('- **ab** c\n');
  // With no item before it, or with a document before it, nothing happens.
  expect(joinBack(d, v, 0)).toBeNull();
  const withDoc = parse('- A\n\n```sheet {depth=0}\n```\n\n- B\n');
  expect(joinBack(withDoc, readOutline(withDoc), 2)).toBeNull();
  expect(joinForward(withDoc, readOutline(withDoc), 0)).toBeNull();
  // Delete: the next item's words are appended, its block is removed, and the caret does not move.
  expect(joinForward(d, v, 1)).toEqual({
    ops: [
      { op: 'splice', at: 2, n: 1, blocks: [] },
      { op: 'splice', at: 1, n: 1, blocks: [{ k: 'li', depth: 1, runs: [{ t: 'ProductPricing' }] }] },
    ],
    at: 1,
    offset: 7,
  });
  expect(after(TREE, (d, v) => joinForward(d, v, 0))).toBe('- LaunchProduct\n    - Pricing\n  - Marketing\n');
  expect(joinForward(d, v, 3)).toBeNull();
  // A join to the row follows its new words.
  expect(after('- A\n- B\n- C\n\n~ A -> C\n', (d, v) => joinForward(d, v, 0))).toBe('- AB\n- C\n\n~ AB -> C\n');
});

test('a span of selected rows includes all their children', () => {
  const d = parse(DOC);
  const v = readOutline(d);
  expect(spanOf(d, v, [1])).toEqual({ from: 1, to: 3 });
  expect(spanOf(d, v, [2, 3])).toEqual({ from: 2, to: 4 });
  // Launch is a child of Product, so selecting both selects all of Launch's children.
  expect(spanOf(d, v, [0, 1])).toEqual({ from: 0, to: 8 });
  expect(spanOf(d, v, [0, 1, 3, 4, 5])).toEqual({ from: 0, to: 8 });
  expect(spanOf(parse(TREE), readOutline(parse(TREE)), [3])).toEqual({ from: 3, to: 4 });
  expect(spanOf(d, v, [])).toBeNull();
  expect(topsOf(v, { from: 1, to: 5 }).map((it) => it.at)).toEqual([1, 3, 4]);
  expect(itemsAt(removeSpan({ from: 1, to: 3 }), DOC)).toBe('- Launch\n  - Marketing {.both}\n  - Ops {label="part of"}\n  - Support {.to}\n\n~ Pricing -> Marketing: feeds\n~ Ops -- Product\n');
  expect(write(applyAll(d, removeSpan(spanOf(d, v, [0])!)))).toBe('');
});
const itemsAt = (ops: Op[], text: string) => write(applyAll(parse(text), ops));

test('a block position is updated through splices and moves', () => {
  expect(mapAt([{ op: 'splice', at: 1, n: 0, blocks: [{ k: 'hr' }] }], 1)).toBe(2);
  expect(mapAt([{ op: 'splice', at: 1, n: 0, blocks: [{ k: 'hr' }] }], 0)).toBe(0);
  expect(mapAt([{ op: 'splice', at: 1, n: 1, blocks: [] }], 1)).toBe(-1);
  expect(mapAt([{ op: 'splice', at: 1, n: 1, blocks: [] }], 3)).toBe(2);
  expect(mapAt([{ op: 'splice', at: 1, n: 2, blocks: [{ k: 'hr' }, { k: 'hr' }] }], 2)).toBe(2);
  // Two blocks at 1 move after the next item (to 2 among the rest): 1 becomes 2, 2 becomes 3, and the item at 3 becomes
  // 1.
  const move: Op[] = [{ op: 'move', at: 1, n: 2, to: 2 }];
  expect([0, 1, 2, 3, 4].map((i) => mapAt(move, i))).toEqual([0, 2, 3, 1, 4]);
  expect([0, 1, 2, 3].map((i) => mapAt([{ op: 'move', at: 2, n: 2, to: 0 }], i))).toEqual([2, 3, 0, 1]);
});

test('a span indents in one splice and moves in one move, or is refused', () => {
  const T = '- A\n- B\n  - b1\n- C\n';
  const d = parse(T);
  const v = readOutline(d);
  const bc = spanOf(d, v, [1, 3])!;
  expect(shiftSpan(d, v, bc, 1)).toEqual([
    {
      op: 'splice',
      at: 1,
      n: 3,
      blocks: [
        { k: 'li', depth: 1, runs: [{ t: 'B' }] },
        { k: 'li', depth: 2, runs: [{ t: 'b1' }] },
        { k: 'li', depth: 1, runs: [{ t: 'C' }] },
      ],
    },
  ]);
  expect(itemsAt(shiftSpan(d, v, bc, 1)!, T)).toBe('- A\n  - B\n    - b1\n  - C\n');
  // Indent needs a sibling before the first row. Outdent needs all items to stay at or below the top level.
  expect(shiftSpan(d, v, spanOf(d, v, [0])!, 1)).toBeNull();
  expect(shiftSpan(d, v, spanOf(d, v, [2])!, 1)).toBeNull();
  expect(shiftSpan(d, v, bc, -1)).toBeNull();
  expect(itemsAt(shiftSpan(d, v, spanOf(d, v, [2])!, -1)!, T)).toBe('- A\n- B\n- b1\n- C\n');
  expect(shiftSpan(d, v, spanOf(d, v, [2])!, -1, 1)).toBeNull();
  // A document in the span changes its depth too.
  const withDoc = '- A\n- B\n\n```sheet {depth=1}\n```\n';
  expect(itemsAt(shiftSpan(parse(withDoc), readOutline(parse(withDoc)), { from: 1, to: 3 }, 1)!, withDoc)).toBe('- A\n  - B\n\n```sheet {depth=2}\n```\n');
  // Moves.
  expect(moveSpan(d, v, spanOf(d, v, [1])!, -1)).toEqual([{ op: 'move', at: 1, n: 2, to: 0 }]);
  expect(itemsAt(moveSpan(d, v, spanOf(d, v, [0, 1])!, 1)!, T)).toBe('- C\n- A\n- B\n  - b1\n');
  expect(moveSpan(d, v, spanOf(d, v, [0, 1])!, -1)).toBeNull();
  expect(moveSpan(d, v, spanOf(d, v, [3])!, 1)).toBeNull();
  expect(moveSpan(d, v, spanOf(d, v, [2])!, -1)).toBeNull();
});

test("copied rows start at the margin, and pasted ones take the target's depth", () => {
  const d = parse(TREE);
  const v = readOutline(d);
  expect(write({ head: {}, blocks: copySpan(d, v, spanOf(d, v, [1])!) })).toBe('- Product\n  - Pricing\n');
  expect(write({ head: {}, blocks: copySpan(d, v, spanOf(d, v, [2, 3])!) })).toBe('  - Pricing\n- Marketing\n');
  const three = pasteText('one\ntwo\nthree');
  // After the caret's row and its children, at its depth.
  const p = pasteBlocks(d, v, three, 1)!;
  expect(p.from).toBe(3);
  expect(p.to).toBe(6);
  expect(write(applyAll(d, p.ops))).toBe('- Launch\n  - Product\n    - Pricing\n  - one\n  - two\n  - three\n  - Marketing\n');
  // A nested list keeps its shape at the new depth.
  expect(write(applyAll(d, pasteBlocks(d, v, pasteText('- x\n  - y\n'), 2)!.ops))).toBe('- Launch\n  - Product\n    - Pricing\n    - x\n      - y\n  - Marketing\n');
  // An empty row is replaced.
  const e = parse('- A\n-\n');
  expect(write(applyAll(e, pasteBlocks(e, readOutline(e), pasteText('1. x\n2. y\n'), 1)!.ops))).toBe('- A\n1. x\n2. y\n');
  // A span is replaced, at its first row's depth.
  expect(write(applyAll(d, pasteBlocks(d, v, pasteText('- x\n- y\n'), spanOf(d, v, [1])!)!.ops))).toBe('- Launch\n  - x\n  - y\n  - Marketing\n');
  // With no target the rows go to the end, at the margin. Joins go after all items.
  const j = parse('- A\n\n~ A -> B\n');
  expect(write(applyAll(j, pasteBlocks(j, readOutline(j), pasteText('- B\n- C\n\n~ B -> C\n'), null)!.ops))).toBe('- A\n- B\n- C\n\n~ A -> B\n~ B -> C\n');
  // Indented plain lines become nested items, by tabs or any number of spaces. Blank lines are skipped.
  for (const text of [
    'Plan\n  Book **it**\n  Send\n    Card\nAfter\n  Thanks',
    'Plan\n\tBook **it**\n\tSend\n\t\tCard\n\nAfter\n\tThanks\n',
    '  Plan\r\n     Book **it**\r\n     Send\r\n       Card\r\n  After\r\n   Thanks',
  ])
    expect(write({ head: {}, blocks: pasteText(text) })).toBe('- Plan\n  - Book **it**\n  - Send\n    - Card\n- After\n  - Thanks\n');
  // Headings and paragraphs are first made items.
  expect(
    write(applyAll(d, pasteBlocks(d, v, pasteText('# Plan\n\nFirst\n'), 3)!.ops))
      .split('\n')
      .slice(4),
  ).toEqual(['  - Plan', '    - First', '']);
  expect(pasteBlocks(d, v, [], 1)).toBeNull();
  // Which pasted text becomes items, and which is pasted as words.
  expect(pastesAsItems('one\ntwo')).toBe(true);
  expect(pastesAsItems('- one')).toBe(true);
  expect(pastesAsItems('1. one\n')).toBe(true);
  expect(pastesAsItems('just words')).toBe(false);
  expect(pastesAsItems('-5 degrees')).toBe(false);
});

test("a list can be numbered, and its numbers match Write's", () => {
  const T = '- A\n  - a1\n    - x\n  - a2\n- B\n';
  const d = parse(T);
  const v = readOutline(d);
  expect(siblingsOf(v, 3)).toEqual([1, 3]);
  expect(siblingsOf(v, 0)).toEqual([0, 4]);
  expect(itemsAt(setOrdered(d, siblingsOf(v, 1), true), T)).toBe('- A\n  1. a1\n    - x\n  2. a2\n- B\n');
  const o = parse('- A\n  1. a1\n    - x\n  2. a2\n- B\n');
  expect(readOutline(o).items.map((it) => !!it.ord)).toEqual([false, true, false, true, false]);
  expect(itemsAt(setOrdered(o, [1, 3], false), '- A\n  1. a1\n    - x\n  2. a2\n- B\n')).toBe(T);
  expect(itemsAt(setOrdered(parse('1. A\n- B\n'), [0, 1], true), '1. A\n- B\n')).toBe('1. A\n2. B\n');
  expect(setOrdered(d, [0], false)).toEqual([]);
  // Numbered items round-trip with their line attributes, and stay numbered when moved.
  for (const text of ['1. A\n2. B\n  1. b {.from}\n3. C\n', '- A\n  1. one {label=first}\n  2. two\n']) expect(write(parse(text))).toBe(text);
  expect(after('1. A\n2. B\n', (d, v) => shiftItem(d, v, 1, 1))).toBe('1. A\n  1. B\n');
  expect(after('1. A {#x}\n', (d, v) => setLine(d, v, 0, { label: 'y' }))).toBe('1. A {#x}\n');
  expect(after('- A\n  1. B\n', (d, v) => setLine(d, v, 1, { dir: '->' }))).toBe('- A\n  1. B {.from}\n');
});

test('the text export has bullets or numbers, indented two spaces a level', () => {
  const text = '- Launch\n  1. Product\n     - Pricing\n  2. Marketing\n\n```sheet {depth=1}\nBudget | Cost\n--- | ---\n```\n\n  - https://example.com/v\n  -\n';
  expect(outlineText(readOutline(parse(text)))).toBe('- Launch\n  1. Product\n    - Pricing\n  2. Marketing\n  - [sheet] Budget | Cost\n  - https://example.com/v\n');
  expect(outlineText(readOutline(parse('')))).toBe('');
});

test("a line's kind and name are attributes on the item, and a root has none", () => {
  expect(after(TREE, (d, v) => setLine(d, v, 2, { dir: '->' }))).toContain('\n    - Pricing {.from}\n');
  expect(after(TREE, (d, v) => setLine(d, v, 2, { dir: '<->', label: 'sets' }))).toContain('\n    - Pricing {.both label=sets}\n');
  expect(after(DOC, (d, v) => setLine(d, v, 2, { dir: '--' }))).toContain('\n    - Pricing {label=sets}\n');
  expect(after(DOC, (d, v) => setLine(d, v, 2, { label: '' }))).toContain('\n    - Pricing {.from}\n');
  expect(after(DOC, (d, v) => setLine(d, v, 4, { label: 'part of it' }))).toContain('\n  - Ops {label="part of it"}\n');
  expect(setLine(parse(TREE), readOutline(parse(TREE)), 0, { dir: '->' })).toEqual([]);
  expect(setLine(parse(DOC), readOutline(parse(DOC)), 2, { dir: '->' })).toEqual([]);
});

test('joins can be made, reversed, named and deleted, and follow renames', () => {
  expect(after(TREE, (d, v) => connect(d, v, 2, 3))).toBe(TREE + '\n~ Pricing -- Marketing\n');
  expect(connect(parse(TREE), readOutline(parse(TREE)), 2, 2)).toEqual([]);
  expect(connect(parse(DOC), readOutline(parse(DOC)), 3, 2)).toEqual([]);
  expect(
    after(DOC, (d) => setLink(d, 7, { dir: '->' }))
      .split('\n')
      .at(-2),
  ).toBe('~ Ops -> Product');
  expect(
    after(DOC, (d) => setLink(d, 7, { label: 'runs' }))
      .split('\n')
      .at(-2),
  ).toBe('~ Ops -- Product: runs');
  expect(
    after(DOC, (d) => setLink(d, 6, { label: '' }))
      .split('\n')
      .at(-3),
  ).toBe('~ Pricing -> Marketing');
  expect(
    after(DOC, (d) => unlink(d, 6))
      .split('\n')
      .at(-2),
  ).toBe('~ Ops -- Product');
  expect(unlink(parse(DOC), 0)).toEqual([]);
  // After a rename the edges use the new name, unless another item still has the old one.
  const renamed = parse(DOC.replace('- Marketing {.both}', '- Growth {.both}'));
  expect(
    write(applyAll(renamed, renameIn(renamed, readOutline(renamed), 'Marketing', 'Growth')))
      .split('\n')
      .at(-3),
  ).toBe('~ Pricing -> Growth: feeds');
  expect(renameIn(parse(DOC), readOutline(parse(DOC)), 'Marketing', 'Growth')).toEqual([]);
});

test("a document goes after an item's children, at their depth", () => {
  expect(after(TREE, (d, v) => insertDoc(d, v, 1, 'sheet\na | b\n--- | ---\n1 | 2'))).toBe(
    '- Launch\n  - Product\n    - Pricing\n\n```sheet {depth=1}\na | b\n--- | ---\n1 | 2\n```\n\n  - Marketing\n',
  );
  expect(after(TREE, (d, v) => insertDoc(d, v, -1, 'draw\n'))).toBe(TREE + '\n```draw {depth=0}\n```\n');
  // The edges stay last.
  expect(
    after(DOC, (d, v) => insertDoc(d, v, -1, 'draw\n'))
      .split('\n')
      .slice(-3),
  ).toEqual(['~ Pricing -> Marketing: feeds', '~ Ops -- Product', '']);
});

test('the outline converts to a mind map, swimlanes, org chart, network and deck', async () => {
  const v = readOutline(parse(DOC));
  const tree =
    '- Launch\n  - Product {.from}\n    - Pricing {.from label=sets}\n  - Marketing {.both}\n  - Ops {label="part of"}\n  - Support {.to}\n\n~ Pricing -> Marketing: feeds\n~ Ops -- Product\n';
  expect(outlineToMind(v)).toBe(`---\nkind: mind\n---\n${tree}`);
  // Swimlanes come from the mind map, by the same change of kind as in the Diagram Maker.
  const { appOf, handOff } = await import('../../../kit/core/apps.ts');
  const lanes = def.handoffs!.find((h) => h.as === 'lanes')!;
  expect(handOff(lanes, DOC)).toBe(appOf('diagram')!.takes!(outlineToMind(v), 'lanes'));
  expect(handOff(lanes, DOC)).toBe(`---\nkind: lanes\n---\n${tree}`);
  expect(outlineToOrg(v, { title: 'Co' })).toBe(
    '---\ntitle: Co\nkind: org\n---\n- Launch\n  - Product\n    - Pricing\n  - Marketing\n  - Ops\n  - Support\n\n~ Pricing -- Marketing: feeds\n~ Ops -- Product\n',
  );
  expect(outlineToNet(v)).toBe(
    '---\nkind: net\n---\n~ Launch -> Product\n~ Product -> Pricing: sets\n~ Launch <-> Marketing\n~ Launch -- Ops: part of\n~ Launch <- Support\n~ Pricing -> Marketing: feeds\n~ Ops -- Product\n',
  );
  expect(outlineToNet(readOutline(parse('- Alone\n- A\n  - B\n')))).toBe('---\nkind: net\n---\n- Alone\n\n~ A -- B\n');
  const deck = outlineToDeck(
    readOutline(parse('- Launch\n  - Product\n    - Pricing\n      - Tiers\n    - Onboarding\n  - Marketing\n    - Press\n\n```sheet {depth=1}\na | b\n--- | ---\n```\n\n  - Done\n')),
  );
  expect(deck).toBe('## Launch {.title}\n\n---\n\n## Product\n\n- Pricing\n- Onboarding\n\n---\n\n## Pricing\n\n- Tiers\n\n---\n\n## Marketing\n\n- Press\n\n---\n\n```sheet\na | b\n--- | ---\n```\n');
  expect(outlineToDeck(readOutline(parse('- A\n  - a1\n- B\n  - b1\n')))).toBe('## A\n\n- a1\n\n---\n\n## B\n\n- b1\n');
  expect(def.handoffs!.map((h) => h.to)).toEqual(['deck', 'diagram', 'diagram', 'diagram', 'diagram', 'diagram', 'cal']);
  expect(def.handoffs![0].convert('---\ntitle: Plan\n---\n' + TREE)).toBe('---\ntitle: Plan\n---\n## Launch {.title}\n\n---\n\n## Product\n\n- Pricing\n');
});

test('exports OPML, plain text, Markdown and the page', () => {
  const v = readOutline(parse(DOC));
  expect(toOpml(v, 'Launch')).toBe(
    '<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>Launch</title></head>\n  <body>\n    <outline text="Launch">\n      <outline text="Product">\n        <outline text="Pricing"/>\n      </outline>\n      <outline text="Marketing"/>\n      <outline text="Ops"/>\n      <outline text="Support"/>\n    </outline>\n  </body>\n</opml>\n',
  );
  expect(outlineText(v)).toBe('- Launch\n  - Product\n    - Pricing\n  - Marketing\n  - Ops\n  - Support\n');
  const built = (ext: string, doc: string) => new TextDecoder().decode(def.exports!.find((x) => x.ext === ext)!.build(doc, { def, title: '', link: '' }) as Uint8Array);
  expect(built('txt', TREE)).toBe('- Launch\n  - Product\n    - Pricing\n  - Marketing\n');
  expect(built('txt', '1. A\n2. B\n\n```draw {depth=0}\n```\n')).toBe('1. A\n2. B\n- [Drawing Tool]\n');
  // OPML has no numbers, so numbered items are plain.
  expect(built('opml', '1. A\n2. B\n')).toContain('<outline text="B"/>');
  // A numbered item's number is drawn in place of its dot. The hand-offs keep the numbers.
  expect(def.view('1. A\n2. B\n')[0].svg).toContain('>2.</text>');
  expect(outlineToMind(readOutline(parse('1. A\n2. B\n')))).toBe('---\nkind: mind\n---\n1. A\n2. B\n');
  expect(outlineToDeck(readOutline(parse('- A\n  1. a\n  2. b\n')))).toBe('## A {.title}\n');
  expect(outlineToDeck(readOutline(parse('- A\n  - a\n    1. x\n')))).toBe('## A {.title}\n\n---\n\n## a\n\n1. x\n');
  // An item's note is a numbered item before its other children.
  expect(built('md', '- A^[a note]\n  - B\n')).toBe('- A[1]\n  1. a note\n  - B\n');
  expect(built('opml', TREE)).toContain('<title>Launch</title>');
  expect(built('opml', '---\ntitle: Plan\n---\n' + TREE)).toContain('<title>Plan</title>');
  // The page has all the items, the named lines, the notes and joins under each item, and documents as cards.
  const page = outlinePage(parse(DOC.replace('- Launch', '- **Launch**^[the plan]') + '\n```sheet {depth=1}\na | b\n--- | ---\n```\n'));
  for (const w of ['Launch', 'Product', 'Pricing', 'Marketing', 'Ops', 'Support', '→ sets', '↔', '— part of', 'the plan', 'Connections', 'Pricing  → feeds  Marketing', 'Spreadsheet', 'a | b'])
    expect(page.svg).toContain(w);
  expect(page.svg).toContain('font-weight="600">Launch</tspan>');
  // A top-level item is not bold unless its words are.
  expect(outlinePage(parse('- Top\n  - Child\n')).svg).not.toMatch(/font-weight="600"[^>]*>(Top|Child)</);
  expect(page.svg).toContain('baseline-shift="super"');
  expect(page.alt).toBe('Launch');
  expect(page.h).toBeGreaterThan(300);
  expect(def.view('')[0].svg).toContain('An empty outline');
  expect(def.view(DOC, { small: true })[0].svg).not.toContain('Connections');
  expect(docGist('sheet\n---\nchart: pie\n---\na | b\n--- | ---')).toEqual({ app: 'sheet', gist: 'a | b' });
  // The document's title is used as its name before any heading in the text.
  expect(docGist('sheet\n---\nchart: pie\ntitle: Budget\n---\na | b\n--- | ---')).toEqual({ app: 'sheet', gist: 'Budget' });
  expect(docGist('write\n---\nlook: serif\n---\nDear Ana,\n\ntitle: not a head field\n')).toEqual({ app: 'write', gist: 'Dear Ana,' });
});

test('formatted words wrap and are drawn as tspans', () => {
  const lines = wrapRuns([{ t: 'one two ', b: true }, { t: 'three four five six' }], 90, 16);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines[0][0].b).toBe(true);
  expect(
    lines
      .flat()
      .map((p) => p.t)
      .join(''),
  ).toBe('one two three four five six');
  const svg = richText(
    10,
    20,
    [
      { t: 'a ', i: true },
      { t: 'b', href: 'https://x.y' },
      { t: '', ic: 'rocket' },
      { t: '1', sup: true },
    ],
    16,
  );
  expect(svg).toContain('font-style="italic">a </tspan>');
  expect(svg).toContain('fill="#4f46e5">b</tspan>');
  expect(svg).toContain('<g transform=');
  expect(svg).toContain('baseline-shift="super" font-size="10.4">1</tspan>');
});

test('all templates are canonical outlines that draw', () => {
  const all = templates();
  const ids = all.map((x) => x.id);
  expect(ids.length).toBeGreaterThanOrEqual(13);
  expect(new Set(ids).size).toBe(ids.length);
  // The everyday templates come first.
  expect(ids.slice(0, 3)).toEqual(['packing', 'decision', 'launch']);
  for (const id of ['talk', 'book', 'novel', 'research', 'choice', 'packing', 'syllabus', 'org', 'speech', 'troubleshoot', 'family']) expect(ids).toContain(id);
  for (const tpl of all) {
    expect(write(parse(tpl.doc)), tpl.id).toBe(tpl.doc);
    expect(tpl.doc.endsWith('\n')).toBe(true);
    expect(tpl.name, tpl.id).toBeTruthy();
    expect(tpl.blurb, tpl.id).toMatch(/\.$/);
    expect(tpl.doc, tpl.id).not.toMatch(/[Ll]orem|TODO|Your name/);
    const d = parse(tpl.doc);
    expect(d.head.title, tpl.id).toBeTruthy();
    const v = readOutline(d);
    expect(v.loose, tpl.id).toBe(false);
    expect(v.items.length, tpl.id).toBeGreaterThanOrEqual(9);
    expect(
      v.items.some((it) => it.depth > 1),
      tpl.id,
    ).toBe(true);
    // Each join names two items of its outline.
    expect(
      v.links.every((l) => l.live),
      tpl.id,
    ).toBe(true);
    expect(def.view(tpl.doc)[0].svg.length, tpl.id).toBeGreaterThan(400);
    expect(def.view(tpl.doc, { small: true })[0].svg, tpl.id).not.toContain(t_empty);
  }
  const doc = (id: string) => all.find((x) => x.id === id)!.doc;
  expect(doc('launch')).toContain('{.from label=sets}');
  expect(doc('launch')).toContain('\n~ Pricing -> Press: informs\n');
  // In the decision trees, each answer is a yes or a no on its line.
  for (const id of ['choice', 'troubleshoot']) {
    const answers = readOutline(parse(doc(id))).items.filter((it) => it.label);
    expect(answers.length, id).toBeGreaterThanOrEqual(6);
    expect(new Set(answers.map((it) => `${it.dir} ${it.label}`)), id).toEqual(new Set(['-> yes', '-> no']));
  }
  // The research plan's budget is a sheet under its item, and its totals are right.
  const v = readOutline(parse(doc('research')));
  const budget = v.items.find((it) => it.doc?.startsWith('sheet\n'))!;
  expect(v.items[v.items.indexOf(budget) - 1].runs[0].t).toBe('Budget');
  expect(docGist(budget.doc!)).toEqual({ app: 'sheet', gist: 'Budget' });
  expect(evaluate(parse(budget.doc!.slice(6)))!.values[4][3]).toBe(2250);
  // Some templates use footnotes and numbered items.
  expect(all.filter((x) => x.doc.includes('^[')).length).toBeGreaterThanOrEqual(8);
  expect(doc('syllabus').match(/^ {4}\d+\. /gm)).toHaveLength(10);
  expect(def.blank()).toBe('');
  expect(def.title('---\ntitle: Plan\n---\n' + TREE)).toBe('Plan');
  expect(def.retitle(TREE, 'Plan')).toBe('---\ntitle: Plan\n---\n' + TREE);
  expect(def.retitle('---\ntitle: Plan\n---\n' + TREE, '')).toBe(TREE);
});
const t_empty = 'An empty outline';

test('"Name (role)" becomes "Name | role" in an org chart, and joins use the name', () => {
  expect(personOf('Ana Ruiz (head baker)')).toEqual({ name: 'Ana Ruiz', what: 'head baker' });
  expect(personOf('Javier Moreno (1955 to 2019)')).toEqual({ name: 'Javier Moreno', what: '1955 to 2019' });
  expect(personOf('Launch (May) plan')).toEqual({ name: 'Launch (May) plan' });
  expect(personOf('Just a name')).toEqual({ name: 'Just a name' });
  const text = '- Rose Hale (born 1926)\n  - Helen **Price**\n  - Tom Hale (born 1952)\n\n~ Helen Price -- Tom Hale (born 1952): twin\n';
  const v = readOutline(parse(text));
  expect(outlineToFamily(v, { title: 'Hales' })).toBe(
    '---\ntitle: Hales\nkind: family\n---\n- Rose Hale | born 1926\n  - Helen **Price**\n  - Tom Hale | born 1952\n\n~ Helen Price -- Tom Hale: twin\n',
  );
  expect(outlineToOrg(v)).toBe('---\nkind: org\n---\n- Rose Hale | born 1926\n  - Helen **Price**\n  - Tom Hale | born 1952\n\n~ Helen Price -- Tom Hale: twin\n');
  // The company template becomes an org chart, and the family one a family tree.
  const conv = (label: string, id: string) => def.handoffs!.find((h) => h.label() === label)!.convert(templates().find((x) => x.id === id)!.doc);
  expect(conv('Draw as an org chart', 'org')).toContain('kind: org\n---\n- Hana Kowalski | owner\n  - Sam Okoro | head baker\n');
  expect(conv('Draw as an org chart', 'org')).toContain('\n~ Ruth Adeyemi -- Mei Lin: learns pastry from\n');
  expect(conv('Draw as a family tree', 'family')).toContain('kind: family\n---\n- Luis and Carmen Moreno | married 1951\n');
  expect(conv('Draw as a family tree', 'family')).toContain('\n~ Rosa Moreno -- Lucía Byrne: godmother\n');
});

test('duplicateSpan copies the items in one splice, before the joins', () => {
  expect(after(TREE, (d, v) => duplicateSpan(d, v, spanOf(d, v, [1])!))).toBe('- Launch\n  - Product\n    - Pricing\n  - Product\n    - Pricing\n  - Marketing\n');
  const d = parse('- A\n- B\n\n~ A -> B\n');
  const v = readOutline(d);
  const all = spanOf(d, v, [0, 1])!;
  const r = duplicateSpan(d, v, all);
  expect(r.at).toBe(2);
  expect(write(applyAll(d, r.ops))).toBe('- A\n- B\n- A\n- B\n\n~ A -> B\n');
});

const NOTED = '- Launch the **app**^[After the *beta*, see https://example.com] in May^[Or June]\n  - Product\n    - Pricing^[Per seat]\n  1. Marketing\n- Wrap up\n';

test('exported footnotes are numbered items right under their own item', () => {
  // An item's words and its notes, separately.
  const it = readOutline(parse(NOTED)).items[0];
  const apart = notesApart(it.runs);
  expect(apart.notes).toEqual(['After the *beta*, see https://example.com', 'Or June']);
  expect(write({ head: {}, blocks: [{ k: 'li', depth: 0, runs: apart.runs }] })).toBe('- Launch the **app**[1] in May[2]\n');
  expect(notesApart([{ t: 'plain' }]).runs).toEqual([{ t: 'plain' }]);
  const built = (ext: string, doc: string) => new TextDecoder().decode(def.exports!.find((x) => x.ext === ext)!.build(doc, { def, title: '', link: '' }) as Uint8Array);
  // Plain text: the note as text, numbered, before the item's children. The item's own numbering does not change.
  expect(built('txt', NOTED)).toBe(
    '- Launch the app[1] in May[2]\n  1. After the beta, see https://example.com\n  2. Or June\n  - Product\n    - Pricing[1]\n      1. Per seat\n  1. Marketing\n- Wrap up\n',
  );
  // Markdown: the notes are a numbered list under the item, with their formatting. There are no reference-style notes.
  const md = built('md', NOTED);
  expect(md).toBe('- Launch the **app**[1] in May[2]\n  1. After the *beta*, see https://example.com\n  2. Or June\n  - Product\n    - Pricing[1]\n      1. Per seat\n  1. Marketing\n- Wrap up\n');
  expect(md).not.toContain('[^');
  // A note outside a list keeps the reference form.
  expect(write(notesAsItems(parse('A paragraph^[aside]\n')))).toBe('A paragraph[^1]\n\n[^1]: aside\n');
  expect(write(notesAsItems(parse('- plain\n')))).toBe('- plain\n');
  // OPML: the note is the item's first child, with its number and plain text. An item with only notes has an opening
  // and a closing tag.
  const opml = built('opml', NOTED);
  expect(opml).toContain(
    '    <outline text="Launch the app[1] in May[2]">\n      <outline text="[1] After the beta, see https://example.com"/>\n      <outline text="[2] Or June"/>\n      <outline text="Product">\n',
  );
  expect(opml).toContain(
    '        <outline text="Pricing[1]">\n          <outline text="[1] Per seat"/>\n        </outline>\n      </outline>\n      <outline text="Marketing"/>\n    </outline>\n    <outline text="Wrap up"/>\n',
  );
  expect(built('opml', '- Only^[note & <more>]\n')).toContain('    <outline text="Only[1]">\n      <outline text="[1] note &amp; &lt;more&gt;"/>\n    </outline>\n  </body>');
  // The document is not changed: its notes stay inline.
  expect(write(parse(NOTED))).toBe(NOTED);
});

// Statuses are listed in the head. An item's status and due day are attributes, and its task box is kept in step with
// the status. A document without them is not changed.
test('statuses are read from the head with a name and a color, the last meaning done', async () => {
  const { statusesOf, STATUS_COLORS, DEFAULT_STATUSES } = await import('../model.ts');
  expect(statusesOf(parse('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- a\n'))).toEqual([
    { name: 'TODO', color: STATUS_COLORS.red, word: 'red' },
    { name: 'DOING', color: STATUS_COLORS.yellow, word: 'yellow' },
    { name: 'DONE', color: STATUS_COLORS.green, word: 'green' },
  ]);
  // An unknown color is gray, and so is none. Repeated names count once, and spaces are trimmed.
  expect(statusesOf(parse('---\nstatuses: Later = mauve ,Now, Now, Soon=blue\n---\n'))).toEqual([
    { name: 'Later', color: STATUS_COLORS.gray, word: 'gray' },
    { name: 'Now', color: STATUS_COLORS.gray, word: 'gray' },
    { name: 'Soon', color: STATUS_COLORS.blue, word: 'blue' },
  ]);
  expect(statusesOf(parse('- a\n'))).toEqual([]);
  expect(statusesOf(parse(`---\nstatuses: ${DEFAULT_STATUSES}\n---\n`)).map((s) => s.name)).toEqual(['TODO', 'DOING', 'DONE']);
});

test("an item's status and due day are attributes beside its others", async () => {
  const { setStatus, setDue, makeTask, tick, followTick, defaultDue } = await import('../model.ts');
  // Blocks count from the first item, since the head is not a block.
  const doc = parse('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- Draft {.from label=sets color=teal}\n  - [ ] Outline\n');
  const v = readOutline(doc);
  expect(v.items[0]).toMatchObject({ label: 'sets' });
  expect(v.items[0].dir).toBeDefined();
  expect(v.items[0].status).toBeUndefined();
  let d = applyAll(doc, setStatus(doc, 0, 'DOING'));
  // Setting a status makes the item a task.
  expect(write(d)).toBe('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- [ ] Draft {.from label=sets color=teal status=DOING}\n  - [ ] Outline\n');
  expect(readOutline(d).items[0].status).toBe('DOING');
  d = applyAll(d, setDue(d, 0, '2026-10-20'));
  expect(write(d)).toContain('{.from label=sets color=teal status=DOING due=2026-10-20}');
  expect(readOutline(d).items[0].due).toBe('2026-10-20');
  // An invalid day reads as none. Null removes it.
  expect(setDue(d, 0, 'tomorrow')).toEqual(setDue(d, 0, undefined));
  d = applyAll(d, setDue(d, 0, undefined));
  expect(write(d)).toContain('{.from label=sets color=teal status=DOING}');
  // The last status checks a task's box and any other unchecks it. Setting the last on a plain item makes it a checked
  // task.
  d = applyAll(d, setStatus(d, 1, 'DONE'));
  expect(write(d)).toContain('- [x] Outline {status=DONE}');
  d = applyAll(d, setStatus(d, 1, 'TODO'));
  expect(write(d)).toContain('- [ ] Outline {status=TODO}');
  expect(write(applyAll(d, setStatus(d, 0, 'DONE')))).toContain('- [x] Draft {.from label=sets color=teal status=DONE}');
  // Checking the box sets the last status, and unchecking sets the first. With no statuses, only the box changes.
  d = applyAll(d, tick(d, 1));
  expect(write(d)).toContain('- [x] Outline {status=DONE}');
  d = applyAll(d, tick(d, 1));
  expect(write(d)).toContain('- [ ] Outline {status=TODO}');
  const plain = parse('- [x] a {status=x}\n');
  expect(write(applyAll(plain, tick(plain, 0)))).toBe('- [ ] a {status=x}\n');
  // The same when the text editor changes the box.
  const after = applyAll(d, [{ op: 'splice', at: 1, n: 1, blocks: [{ ...d.blocks[1], done: true } as (typeof d.blocks)[1]] }]);
  expect(write(applyAll(after, followTick(after, 1)))).toContain('- [x] Outline {status=DONE}');
  // Task on and off.
  d = applyAll(d, makeTask(d, 0, false));
  expect(write(d)).toContain('- Draft {.from label=sets color=teal status=DOING}');
  d = applyAll(d, makeTask(d, 0, true));
  expect(write(d)).toContain('- [ ] Draft {.from label=sets color=teal status=DOING}');
  // Changing the kind of line keeps the box and the attributes.
  const task = parse('- a\n  - [x] b {status=DONE due=2027-01-02}\n');
  expect(write(applyAll(task, setLine(task, readOutline(task), 1, { dir: '->' })))).toBe('- a\n  - [x] b {.from status=DONE due=2027-01-02}\n');
  // The suggested due day is the nearest day above that has not passed, or today.
  const dated = readOutline(parse('- a {due=2026-10-20}\n- b {due=2026-01-01}\n- c\n- d {due=2026-11-05}\n- e\n'));
  expect(defaultDue(dated, 4, '2026-10-15')).toBe('2026-11-05');
  expect(defaultDue(dated, 2, '2026-10-15')).toBe('2026-10-20');
  expect(defaultDue(dated, 0, '2026-10-15')).toBe('2026-10-15');
  expect(defaultDue(dated, 4, '2026-12-01')).toBe('2026-12-01');
});

test('a folded item has the class .shut, and Fold all sets it on all parents', async () => {
  const { setShut, setShutAll, SHUT } = await import('../model.ts');
  expect(SHUT).toBe('shut');
  const doc = parse('- A {.from label=x}\n  - a1\n- B\n- C\n  - c1\n');
  let d = applyAll(doc, setShut(doc, 0, true));
  expect(write(d)).toBe('- A {.from .shut label=x}\n  - a1\n- B\n- C\n  - c1\n');
  expect(readOutline(d).items[0].shut).toBe(true);
  expect(readOutline(d).items[2].shut).toBeUndefined();
  expect(setShut(d, 0, true)).toEqual([]);
  d = applyAll(d, setShut(d, 0, false));
  expect(write(d)).toBe(write(doc));
  d = applyAll(doc, setShutAll(doc, readOutline(doc), true));
  expect(write(d)).toBe('- A {.from .shut label=x}\n  - a1\n- B\n- C {.shut}\n  - c1\n');
  d = applyAll(d, setShutAll(d, readOutline(d), false));
  expect(write(d)).toBe(write(doc));
  // Changing the kind of line keeps the fold. A root has no line, only the class.
  const shut = applyAll(doc, setShut(doc, 4, true));
  expect(write(applyAll(shut, setLine(shut, readOutline(shut), 4, { dir: '->' })))).toBe('- A {.from label=x}\n  - a1\n- B\n- C\n  - c1 {.shut .from}\n');
});

test('editing the statuses rewrites the head and renames or clears them on items', async () => {
  const { applyStatuses, writeStatuses } = await import('../model.ts');
  expect(
    writeStatuses([
      { name: 'A', word: 'red' },
      { name: 'B', word: 'mauve' },
    ]),
  ).toBe('A=red, B=gray');
  const doc = parse('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- [ ] a {status=TODO}\n- b {status=DOING}\n- [x] c {status=DONE}\n- d\n');
  const v = readOutline(doc);
  const d = applyAll(
    doc,
    applyStatuses(doc, v, [
      { name: 'Later', word: 'gray', was: 'TODO' },
      { name: 'DONE', word: 'green', was: 'DONE' },
      { name: ' Soon ', word: 'blue', was: '' },
      { name: '', word: 'red', was: '' },
    ]),
  );
  expect(write(d)).toBe('---\nstatuses: Later=gray, DONE=green, Soon=blue\n---\n- [ ] a {status=Later}\n- b\n- [x] c {status=DONE}\n- d\n');
  // With no change there are no ops. An empty set removes the head field and all items' statuses.
  expect(
    applyStatuses(d, readOutline(d), [
      { name: 'Later', word: 'gray', was: 'Later' },
      { name: 'DONE', word: 'green', was: 'DONE' },
      { name: 'Soon', word: 'blue', was: 'Soon' },
    ]),
  ).toEqual([]);
  expect(write(applyAll(d, applyStatuses(d, readOutline(d), [])))).toBe('- [ ] a\n- b\n- [x] c\n- d\n');
});

test('Enter after a task makes an unchecked task with the first status and the same day', () => {
  const doc = parse('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- [x] Draft {status=DONE due=2026-10-20}\n- Plain\n');
  const v = readOutline(doc);
  // At the end: a sibling after it.
  let r = enterAt(doc, v, 0);
  expect(write(applyAll(doc, r.ops))).toBe('---\nstatuses: TODO=red, DOING=yellow, DONE=green\n---\n- [x] Draft {status=DONE due=2026-10-20}\n- [ ]  {status=TODO due=2026-10-20}\n- Plain\n');
  // In the middle: the new item with the rest of the words gets them.
  r = enterAt(doc, v, 0, 2);
  expect(write(applyAll(doc, r.ops))).toContain('- [x] Dr {status=DONE due=2026-10-20}\n- [ ] aft {status=TODO due=2026-10-20}\n');
  // At the start: the new empty item gets them. An empty item with attributes is written with a space.
  r = enterAt(doc, v, 0, 0);
  expect(write(applyAll(doc, r.ops))).toContain('- [ ]  {status=TODO due=2026-10-20}\n- [x] Draft {status=DONE due=2026-10-20}\n');
  // After a plain item comes a plain item. If the head lists no statuses, the new item copies the item's own.
  expect(write(applyAll(doc, enterAt(doc, v, 1).ops))).toContain('- Plain\n-\n');
  const gone = parse('- a {status=Odd}\n');
  expect(write(applyAll(gone, enterAt(gone, readOutline(gone), 0).ops))).toBe('- a {status=Odd}\n-  {status=Odd}\n');
});

test('the Calendar hand-off has the dated items, colored by status', async () => {
  const { outlineToCal } = await import('../model.ts');
  const doc = parse(
    '---\ntitle: Launch\nstatuses: TODO=red, DOING=yellow, DONE=green, Later=gray\n---\n- [ ] Draft {status=DOING due=2026-10-20}\n  - Quotes {status=TODO}\n- Press list {due=2026-10-22}\n- Party {status=Later due=2026-11-01}\n',
  );
  expect(outlineToCal(readOutline(doc), doc.head)).toBe(
    '---\ntitle: Launch\nred: TODO\norange: DOING\ngreen: DONE\n---\n- 2026-10-20: Draft {color=orange}\n- 2026-10-22: Press list\n- 2026-11-01: Party\n',
  );
  expect(outlineToCal(readOutline(parse('- a\n')), {})).toBe('\n');
});
