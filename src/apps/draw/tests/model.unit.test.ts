// Draw's model under Node, with no DOM: how a drawing is read from its table, the ops of each command, and the pages
// and exports.
import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { pageSvg } from '../../../kit/draw/draw.ts';
import { applyAll, invertAll, parse, write, type Doc, type Op } from '../../../doc/index.ts';
import { blankTile, parseTile, tileCss, tilePattern, tileRef, tileSvg } from '../../../kit/draw/tile.ts';
import {
  addShape,
  describeDrawing,
  type Shape,
  duplicate,
  pasteShapes,
  pickShapes,
  shapesFromText,
  shapesToTlo,
  floodSquare,
  paintSquare,
  patchShape,
  readDrawing,
  removeShape,
  removeShapes,
  patchShapes,
  restack,
  restackShapes,
  restackTo,
  duplicateShapes,
  setAlt,
  setGrid,
  setPixels,
  setTile,
  simplify,
  strokeShape,
  shapesWithin,
  labelLines,
  labelText,
  labelPlain,
  alignOp,
  nextAlign,
  wordsOver,
  attach,
  endsOf,
  isLine,
  isLink,
  linkEnds,
  turnedBounds,
  withEnds,
  type Kind,
  type Place,
} from '../model.ts';
import fc from 'fast-check';
import { drawingPage, drawingToSvg, shapeSvg } from '../view.ts';
import { templates } from '../templates.ts';
import def, { tileOfDoc } from '../def.ts';
import { H, W } from '../model.ts';

const DRAWING = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\nk | 0 | 1 | 0 | 0 | 0 | asks\n';
const PIXELS = '---\ngrid: 8\n---\na..b\n.\nc\n';

/** Applies the ops and writes the text. */
const after = (text: string, ops: (doc: Doc) => Op[]) => {
  const doc = parse(text);
  return write(applyAll(doc, ops(doc)));
};
const kinds = (text: string) =>
  readDrawing(parse(text))
    .shapes.map((s) => s.k)
    .join('');

test('reads shapes and the alt text from the table', () => {
  const v = readDrawing(parse(DRAWING));
  expect(v.at).toBe(0);
  expect(v.shapes).toHaveLength(3);
  expect(v.shapes[0]).toEqual({ k: 'o', x: 32, y: 48, w: 128, h: 64, f: 1, text: 'Browser', c: 'b' });
  expect(v.shapes[2]).toEqual({ k: 'k', x: 0, y: 1, w: 0, h: 0, f: 0, text: 'asks' });
  expect(v.rows).toEqual([0, 1, 2]);
  expect(v.grid).toBe(0);
  expect(v.tile).toBeNull();
  // Kinds are found by name and columns in any order. Rows that are not shapes are skipped, and shapes keep their row
  // numbers.
  const loose = readDrawing(
    parse('Label | Kind | X | Y | W | H | Style\n--- | --- | --- | --- | --- | --- | ---\nA | rectangle | 1 | 1 | 4 | 4 | 2r3\nnothing | ? | | | | |\nB | arrow | 2 | 2 | 6 | 0 | 1\n'),
  );
  expect(loose.shapes.map((s) => [s.k, s.text])).toEqual([
    ['r', 'A'],
    ['a', 'B'],
  ]);
  expect(loose.shapes[0]).toMatchObject({ f: 2, c: 'r', z: 3 });
  expect(loose.rows).toEqual([0, 2]);
  expect(readDrawing(parse('')).at).toBe(-1);
  expect(readDrawing(parse('---\nalt: Two boxes\n---\n' + DRAWING)).alt).toBe('Two boxes');
});

test('the first shape creates the table, and later ones add rows', () => {
  const box: Shape = { k: 'r', x: 16, y: 16, w: 96, h: 48, f: 0, text: 'Hi' };
  const ops = addShape(parse(''), box);
  expect(ops.map((o) => o.op)).toEqual(['splice', 'rows']);
  const one = after('', (d) => addShape(d, box));
  expect(one).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 2 | 2 | 12 | 6 | 0 | Hi\n');
  expect(addShape(parse(one), { ...box, c: 'g', z: 4 }).map((o) => o.op)).toEqual(['rows']);
  expect(after(one, (d) => addShape(d, { ...box, c: 'g', z: 4, f: 2 }))).toContain('\nr | 2 | 2 | 12 | 6 | 2g4 | Hi\n');
  // A missing column is added before the row that needs it.
  const partial = 'Kind | X | Y\n--- | --- | ---\nr | 1 | 1\n';
  expect(addShape(parse(partial), box).map((o) => o.op)).toEqual(['cols', 'rows']);
  expect(after(partial, (d) => addShape(d, box))).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 1 | 1 |  |  |  |\nr | 2 | 2 | 12 | 6 | 0 | Hi\n');
});

test('a changed shape writes only the cells that differ', () => {
  const moved = patchShape(parse(DRAWING), 1, { x: 320, y: 96 });
  expect(moved).toEqual([{ op: 'cells', at: 0, r: 1, c: 1, values: [['40', '12']] }]);
  // Style and Label are adjacent, so they are one rectangle of cells.
  const styled = patchShape(parse(DRAWING), 0, { f: 2, text: 'Client' });
  expect(styled).toEqual([{ op: 'cells', at: 0, r: 0, c: 5, values: [['2b', 'Client']] }]);
  expect(patchShape(parse(DRAWING), 0, { k: 'r', text: 'Client' }).map((o) => o.op)).toEqual(['cells', 'cells']);
  expect(after(DRAWING, (d) => patchShape(d, 0, { f: 2, text: 'Client' }))).toContain('o | 4 | 6 | 16 | 8 | 2b | Client\n');
  expect(patchShape(parse(DRAWING), 0, { x: 32 })).toEqual([]);
  expect(patchShape(parse(DRAWING), 9, { x: 0 })).toEqual([]);
  // A line break in a label becomes a space. Nudging a join does nothing, since its x and y are shape numbers.
  expect(after(DRAWING, (d) => patchShape(d, 0, { text: 'Web\nbrowser' }))).toContain('| Web browser\n');
});

test('deleting a shape deletes its joins and renumbers the others', () => {
  const three = DRAWING + 'e | 4 | 30 | 10 | 8 | 0 | Cache\nj | 3 | 1 | 0 | 0 | 1 | \n';
  // Deleting shape 0 (Browser) deletes the join 0->1, last row first. The join 3--1 becomes 1--0.
  const ops = removeShape(parse(three), 0);
  expect(ops.map((o) => o.op)).toEqual(['rows', 'rows', 'cells']);
  const gone = after(three, (d) => removeShape(d, 0));
  expect(gone).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 32 | 6 | 16 | 8 | 1b | Server\ne | 4 | 30 | 10 | 8 | 0 | Cache\nj | 1 | 0 | 0 | 0 | 1 |\n');
  // Deleting the last shape removes the table.
  expect(after('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 1 | 1 | 4 | 4 | 0 | A\n', (d) => removeShape(d, 0))).toBe('');
  expect(removeShape(parse(DRAWING), 5)).toEqual([]);
});

test('restack moves a row to the other end, and joins follow', () => {
  const up = restack(parse(DRAWING), 0, true);
  expect(up.at).toBe(2);
  expect(up.ops.map((o) => o.op)).toEqual(['rows', 'rows', 'cells']);
  const front = after(DRAWING, (d) => restack(d, 0, true).ops);
  expect(kinds(front)).toBe('oko');
  expect(readDrawing(parse(front)).shapes[1]).toMatchObject({ k: 'k', x: 2, y: 0 });
  const back = after(front, (d) => restack(d, 2, false).ops);
  expect(back).toBe(DRAWING);
  expect(restack(parse(DRAWING), 2, true).ops).toEqual([]);
  const dup = after(DRAWING, (d) => duplicate(d, 1));
  expect(dup).toContain('\no | 34 | 8 | 16 | 8 | 1b | Server\n');
  expect(duplicate(parse(DRAWING), 2)).toEqual([]);
});

test('the Points column exists only while there is a hand-drawn shape', () => {
  const stroke = strokeShape(
    [
      [0, 0],
      [96, 0],
      [96, 96],
      [0, 96],
    ],
    true,
  )!;
  expect(stroke.k).toBe('v');
  expect(addShape(parse(DRAWING), stroke).map((o) => o.op)).toEqual(['cols', 'rows']);
  const drawn = after(DRAWING, (d) => addShape(d, stroke));
  expect(drawn.split('\n')[0]).toBe('Kind | X | Y | W | H | Style | Label | Points');
  expect(drawn).toContain('v | 0 | 0 | 12 | 12 | 1 |  | 0:0;100:0;100:100;0:100\n');
  expect(after(drawn, (d) => removeShape(d, 3))).toBe(DRAWING);
  // An open path that ends away from its start is a stroke. One that ends at its start is closed.
  expect(
    strokeShape([
      [0, 0],
      [50, 50],
      [100, 0],
    ])!.k,
  ).toBe('w');
  expect(
    strokeShape([
      [0, 0],
      [50, 50],
      [100, 0],
      [3, 2],
    ])!.k,
  ).toBe('v');
  expect(strokeShape([[1, 1]])).toBeNull();
  expect(
    simplify([
      [0, 0],
      [1, 0.1],
      [2, 0],
      [3, 0.2],
      [10, 0],
    ]),
  ).toEqual([
    [0, 0],
    [10, 0],
  ]);
  expect(
    simplify([
      [0, 0],
      [5, 10],
      [10, 0],
    ]),
  ).toHaveLength(3);
});

test('the alt text, grid and tile are written to the head only when changed', () => {
  expect(setAlt(parse(DRAWING), ' A  browser\nasks ')).toEqual([{ op: 'head', key: 'alt', value: 'A browser asks' }]);
  expect(after(DRAWING, (d) => setAlt(d, 'A browser asks a server.'))).toBe('---\nalt: A browser asks a server.\n---\n' + DRAWING);
  expect(after('---\nalt: x\n---\n' + DRAWING, (d) => setAlt(d, ''))).toBe(DRAWING);
  expect(setAlt(parse(DRAWING), '')).toEqual([]);
  expect(setGrid(parse(DRAWING), 16)).toEqual([{ op: 'head', key: 'grid', value: '16' }]);
  expect(setGrid(parse(PIXELS), 8)).toEqual([]);
  expect(after(PIXELS, (d) => setGrid(d, 0))).toBe('a..b\n.\nc\n');
  expect(after(DRAWING, (d) => setTile(d, '8:a/.a'))).toBe('---\ntile: 8:a/.a\n---\n' + DRAWING);
  expect(readDrawing(parse('---\ntile: 8:a/.a\n---\n' + DRAWING)).tile!.rows[1]).toBe('.a......');
});

test('pixel mode keeps its grid in one paragraph, replaced whole', () => {
  const v = readDrawing(parse(PIXELS));
  expect(v.grid).toBe(8);
  expect(v.pixels.n).toBe(8);
  expect(v.pixels.rows[0]).toBe('a..b....');
  expect(v.pixels.rows[1]).toBe('........');
  expect(v.pixels.rows[2]).toBe('c.......');
  expect(v.pixelsAt).toBe(0);
  const painted = paintSquare(v.pixels, 7, 7, 'h');
  expect(painted.rows[7]).toBe('.......h');
  expect(setPixels(parse(PIXELS), painted)).toEqual([{ op: 'splice', at: 0, n: 1, blocks: [{ k: 'p', runs: [{ t: 'a..b\n.\nc\n.\n.\n.\n.\n.......h' }] }] }]);
  expect(after(PIXELS, (d) => setPixels(d, painted))).toBe('---\ngrid: 8\n---\na..b\n.\nc\n.\n.\n.\n.\n.......h\n');
  // A cleared grid removes the paragraph. An empty grid in a document with none writes nothing.
  expect(after(PIXELS, (d) => setPixels(d, blankTile(8)))).toBe('---\ngrid: 8\n---\n');
  expect(setPixels(parse('---\ngrid: 8\n---\n'), blankTile(8))).toEqual([]);
  expect(after('---\ngrid: 16\n---\n', (d) => setPixels(d, paintSquare(blankTile(16), 2, 1, 'c')))).toBe('---\ngrid: 16\n---\n.\n..c\n');
  // '.' erases. An unknown color, or the color a square already has, writes nothing.
  expect(paintSquare(v.pixels, 0, 0, '.').rows[0]).toBe('...b....');
  expect(paintSquare(v.pixels, 0, 0, 'z')).toBe(v.pixels);
  expect(paintSquare(v.pixels, 0, 0, 'a')).toBe(v.pixels);
  // Fill changes the empty squares connected to (1, 0) to 'e', and leaves the 'a' at (0, 0).
  const filled = floodSquare(v.pixels, 1, 0, 'e');
  expect(filled.rows[0]).toBe('aeebeeee');
  expect(filled.rows[2]).toBe('ceeeeeee');
  // A document with both a table and a grid keeps both and shows the grid.
  const both = readDrawing(parse('---\ngrid: 16\n---\n' + DRAWING + '\n..c\n'));
  expect(both.shapes).toHaveLength(3);
  expect(both.pixels.rows[0]).toBe('..c.............');
  expect(both.pixelsAt).toBe(1);
});

test('a tile has a head field, a pattern, and an SVG and CSS form', () => {
  const t = parseTile('8:a..a/.a.a////b')!;
  expect(t.n).toBe(8);
  expect(t.rows).toHaveLength(8);
  expect(t.rows[0]).toBe('a..a....');
  expect(t.rows[5]).toBe('b.......');
  expect(tileRef(t)).toBe('8:a..a/.a.a////b');
  expect(tileRef(blankTile(16))).toBe('16:');
  expect(parseTile('1:a')).toBeNull();
  expect(parseTile('abc')).toBeNull();
  expect(parseTile('4:zzzz')!.rows[0]).toBe('....');
  const pattern = tilePattern(t, 'tile', 64);
  expect(pattern).toMatch(/^<pattern id="tile" width="64" height="64" patternUnits="userSpaceOnUse">/);
  expect(pattern.match(/<rect/g)).toHaveLength(5);
  expect(tileSvg(t, 128)).toContain('viewBox="0 0 128 128"');
  expect(tileCss(t)).toMatch(/^url\("data:image\/svg\+xml,/);
});

test('describes a drawing from its shapes', () => {
  expect(describeDrawing(readDrawing(parse(DRAWING)).shapes)).toBe('A drawing of Browser, Server. Browser leads to Server (asks).');
  expect(describeDrawing(readDrawing(parse('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 1 | 1 | 4 | 4 | 0 |\n')).shapes)).toBe(
    'A drawing of one unlabeled shape.',
  );
  expect(describeDrawing([])).toBe('');
});

test('pages draw shapes, labels, arrowheads and the tile, or pixels', () => {
  const page = drawingPage(parse(DRAWING));
  expect(page.w).toBe(640);
  expect(page.svg).toContain('>Browser<');
  expect(page.svg).toContain('marker-end="url(#arrow)"');
  expect(page.alt).toBe('A drawing of Browser, Server. Browser leads to Server (asks).');
  expect(drawingPage(parse('---\nalt: Said\n---\n' + DRAWING)).alt).toBe('Said');
  expect(drawingPage(parse('')).alt).toBe('An empty drawing');
  const tiled = drawingPage(parse('---\ntile: 8:a/.a\n---\n' + DRAWING));
  expect(tiled.svg).toContain('<pattern id="tile"');
  expect(tiled.svg).toContain('fill="url(#tile)"');
  const px = drawingPage(parse(PIXELS));
  expect(px.w).toBe(480);
  expect(px.svg.match(/<rect/g)).toHaveLength(3);
  expect(px.alt).toBe('Pixel art, 8 by 8: 3 squares filled.');
  // An icon shape and an icon in a label draw their glyph. An unknown icon draws nothing and the text stays.
  expect(shapeSvg({ k: 'i', x: 0, y: 0, w: 48, h: 48, f: 0, text: 'rocket' })).toContain('<g transform=');
  expect(shapeSvg({ k: 'r', x: 0, y: 0, w: 96, h: 48, f: 0, text: ':star Launch' })).toContain('>Launch<');
  expect(shapeSvg({ k: 'i', x: 0, y: 0, w: 48, h: 48, f: 0, text: 'no-such-icon' })).toBe('');
  const svg = new TextDecoder().decode(def.exports!.find((x) => x.ext === 'svg')!.build(DRAWING, { def, title: '', link: '' }) as Uint8Array);
  expect(svg.startsWith('<?xml')).toBe(true);
  expect(svg).toContain('<svg');
  expect(drawingToSvg(parse(DRAWING))).toContain('role="img"');
  const tile = new TextDecoder().decode(def.exports!.find((x) => x.ext === 'tile.svg')!.build(PIXELS, { def, title: '', link: '' }) as Uint8Array);
  expect(tile).toContain('viewBox="0 0 128 128"');
  expect(tileOfDoc('---\ntile: 4:ab\n---\n').rows[0]).toBe('ab..');
  expect(tileOfDoc('').n).toBe(8);
  expect(def.handoffs!.map((h) => h.to)).toEqual(['anim']);
  expect(def.handoffs![0].convert(DRAWING)).toBe(DRAWING);
});

test('all templates are canonical drawings that draw', () => {
  const all = templates();
  expect(all.map((x) => x.id)).toEqual(['flowchart', 'card', 'event', 'floorplan', 'room', 'wireframe', 'logo', 'badge', 'order', 'request', 'tiers', 'heart', 'icons', 'sprite', 'tile']);
  // Each has its own title, a name and a blurb.
  for (const tpl of all) expect([parse(tpl.doc).head.title, tpl.name, tpl.blurb].every(Boolean), tpl.id).toBe(true);
  for (const tpl of all) {
    expect(write(parse(tpl.doc)), tpl.id).toBe(tpl.doc);
    expect(tpl.doc.endsWith('\n')).toBe(true);
    const v = readDrawing(parse(tpl.doc));
    if (v.grid) expect(v.pixels.rows.join('').replace(/\./g, '').length, tpl.id).toBeGreaterThan(8);
    else expect(v.shapes.length, tpl.id).toBeGreaterThan(3);
    expect(def.view(tpl.doc)[0].svg.length, tpl.id).toBeGreaterThan(100);
  }
  expect(def.blank()).toBe('');
  expect(def.title('---\ntitle: Flow\n---\n' + DRAWING)).toBe('Flow');
  expect(def.retitle(DRAWING, 'Flow')).toBe('---\ntitle: Flow\n---\n' + DRAWING);
  expect(def.retitle('---\ntitle: Flow\n---\n' + DRAWING, '')).toBe(DRAWING);
});

test('copied shapes are a drawing of their own with the joins among them', () => {
  const all = readDrawing(parse(DRAWING + 'r | 10 | 20 | 4 | 4 | 0 | Cache\nj | 1 | 3 | 0 | 0 | 0 |\n')).shapes;
  // Server, the cache and the line between them are copied. The join from Browser is dropped, and the line is
  // renumbered.
  const picked = pickShapes(all, [3, 4, 1, 2]);
  expect(picked.map((s) => [s.k, s.x, s.y])).toEqual([
    ['o', 256, 48],
    ['r', 80, 160],
    ['j', 0, 1],
  ]);
  expect(pickShapes(all, [2])).toEqual([]);
  const tlo = shapesToTlo(picked);
  expect(tlo).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 32 | 6 | 16 | 8 | 1b | Server\nr | 10 | 20 | 4 | 4 | 0 | Cache\nj | 0 | 1 | 0 | 0 | 0 |\n');
  expect(write(parse(tlo))).toBe(tlo);
  expect(shapesFromText(tlo)).toEqual(picked);
  // A hand-drawn shape is copied with its points.
  expect(shapesToTlo([{ k: 'w', x: 8, y: 8, w: 16, h: 16, f: 0, text: '', pts: [0, 0, 100, 100] }])).toContain('| Points\n');
  // A paste can come from any text with a drawing's table, with text around it or CRLF. A join to a missing shape is
  // dropped.
  expect(shapesFromText('Some words\r\n\r\nKind | X | Y\r\n--- | --- | ---\r\nr | 1 | 1\r\nk | 0 | 5\r\n').map((s) => s.k)).toEqual(['r']);
  expect(shapesFromText('just words')).toEqual([]);
});

test('shapes paste as one rows op, a step down and right of the original', () => {
  const doc = parse(DRAWING);
  const copy = shapesFromText(shapesToTlo(pickShapes(readDrawing(doc).shapes, [0, 1, 2])));
  const { ops, sel } = pasteShapes(doc, copy);
  expect(ops).toEqual([
    {
      op: 'rows',
      at: 0,
      r: 3,
      n: 3,
      rows: [
        ['o', '5', '7', '16', '8', '1b', 'Browser'],
        ['o', '33', '7', '16', '8', '1b', 'Server'],
        ['k', '3', '4', '0', '0', '0', 'asks'],
      ],
    },
  ]);
  expect(sel).toBe(4);
  const once = applyAll(doc, ops);
  // A second paste goes one step further, so that both are visible.
  const again = pasteShapes(once, copy);
  expect((again.ops[0] as Extract<Op, { op: 'rows' }>).rows![0].slice(0, 3)).toEqual(['o', '6', '8']);
  // Into an empty drawing, the table is created first.
  const fresh = pasteShapes(parse(''), [{ k: 'r', x: 8, y: 8, w: 32, h: 16, f: 0, text: 'Hi' }]);
  expect(fresh.ops.map((o) => o.op)).toEqual(['splice', 'rows']);
  expect(write(applyAll(parse(''), fresh.ops))).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 2 | 2 | 4 | 2 | 0 | Hi\n');
  expect(pasteShapes(doc, [])).toEqual({ ops: [], sel: -1, all: [] });
});

test('a text shape draws " | " as a line break', () => {
  const svg = shapeSvg({ k: 't', x: 0, y: 0, w: 200, h: 40, f: 0, text: 'One | Two' });
  expect(svg.match(/<text /g)).toHaveLength(2);
  expect(svg).not.toContain('|');
});

const FOUR =
  'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 1 | 1 | 4 | 4 | 0 | A\nr | 8 | 1 | 4 | 4 | 0 | B\nk | 0 | 1 | 0 | 0 | 0 |\nr | 16 | 1 | 4 | 4 | 0 | C\n';
const labels = (text: string) =>
  readDrawing(parse(text))
    .shapes.map((s) => (s.k === 'k' ? `${s.x}>${s.y}` : s.text))
    .join(' ');

test('several shapes can be removed or changed together', () => {
  expect(labels(after(FOUR, (d) => removeShapes(d, [0, 3])))).toBe('B');
  expect(labels(after(FOUR, (d) => removeShapes(d, [3])))).toBe('A B 0>1');
  expect(removeShapes(parse(FOUR), [9])).toEqual([]);
  const moved = readDrawing(
    parse(
      after(FOUR, (d) =>
        patchShapes(d, [
          [0, { x: 16 }],
          [3, { x: 200, text: 'D' }],
        ]),
      ),
    ),
  ).shapes;
  expect([moved[0].x, moved[3].x, moved[3].text, moved[1].x]).toEqual([16, 200, 'D', 64]);
});

test('restackTo and restackShapes move shapes by one place or to an end', () => {
  expect(labels(after(FOUR, (d) => restackTo(d, 0, 1)))).toBe('B A 1>0 C');
  expect(labels(after(FOUR, (d) => restackShapes(d, [0, 1], 1).ops))).toBe('1>2 A B C');
  const front = restackShapes(parse(FOUR), [0, 1], 'front');
  expect(labels(after(FOUR, () => front.ops))).toBe('2>3 C A B');
  expect(front.at).toEqual([2, 3]);
  expect(labels(after(FOUR, (d) => restackShapes(d, [3], 'back').ops))).toBe('C A B 1>2');
  // Shapes already at the front do not move, and none passes another.
  expect(restackShapes(parse(FOUR), [3], 1).ops).toEqual([]);
  expect(labels(after(FOUR, (d) => restackShapes(d, [1, 3], -1).ops))).toBe('B A C 1>0');
});

test('duplicateShapes copies the selected shapes and the joins among them', () => {
  const d = duplicateShapes(parse(FOUR), [0, 1, 2]);
  const text = after(FOUR, () => d.ops);
  expect(labels(text)).toBe('A B 0>1 C A B 4>5');
  expect(d.sel).toEqual([4, 5, 6]);
  expect(readDrawing(parse(text)).shapes[4].x).toBe(8 + 16);
  expect(duplicateShapes(parse(FOUR), [2]).ops).toEqual([]);
});

test('the Rot column exists only while a shape is turned, and lines cannot turn', () => {
  const turned =
    'Kind | X | Y | W | H | Style | Label | Rot\n--- | --- | --- | --- | --- | --- | --- | ---\nr | 4 | 6 | 16 | 8 | 0 | A | 30\nl | 1 | 1 | 4 | 0 | 0 |  | 45\no | 2 | 2 | 4 | 4 | 0 | B |\n';
  const v = readDrawing(parse(turned));
  expect(v.shapes[0].rot).toBe(30);
  expect(v.shapes[1].rot).toBeUndefined();
  expect(v.shapes[2].rot).toBeUndefined();
  expect(write(parse(turned))).toBe(turned);
  expect(readDrawing(parse(turned.replace('| 30', '| -90'))).shapes[0].rot).toBe(270);
  // Turning a shape adds the column, and turning it back removes it.
  const on = after(DRAWING, (d) => patchShape(d, 0, { rot: 45 }));
  expect(on).toBe(
    'Kind | X | Y | W | H | Style | Label | Rot\n--- | --- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser | 45\no | 32 | 6 | 16 | 8 | 1b | Server |\nk | 0 | 1 | 0 | 0 | 0 | asks |\n',
  );
  expect(after(on, (d) => patchShape(d, 0, { rot: 360 }))).toBe(DRAWING);
  // The shape is drawn turned about its center, and a copy keeps the turn.
  expect(shapeSvg(readDrawing(parse(on)).shapes[0])).toMatch(/^<g transform="rotate\(45 96 80\)">/);
  expect(shapesToTlo(pickShapes(readDrawing(parse(on)).shapes, [0]))).toContain('| Rot\n');
  expect(shapesFromText(shapesToTlo(pickShapes(readDrawing(parse(on)).shapes, [0])))[0].rot).toBe(45);
});

test('the marquee takes shapes that are inside it, and joins with both ends', () => {
  const shapes = readDrawing(parse(DRAWING)).shapes;
  // Browser is 32..160 by 48..112, Server 256..384 by 48..112.
  expect(shapesWithin(shapes, 0, 0, 200, 200)).toEqual([0]);
  expect(shapesWithin(shapes, 400, 300, 0, 0)).toEqual([0, 1, 2]);
  expect(shapesWithin(shapes, 40, 40, 400, 200)).toEqual([1]);
  // After a quarter turn Browser is 64 wide and 128 tall about its center (96, 80), so it no longer fits the box.
  const turned = shapes.map((s, i) => (i === 0 ? { ...s, rot: 90 } : s));
  expect(shapesWithin(turned, 0, 40, 200, 120)).toEqual([]);
  expect(shapesWithin(turned, 60, 10, 140, 150)).toEqual([0]);
});

test("a label's Markdown is read as runs, written back the same, and drawn", () => {
  const label = '**Bold** and *italic* ++under++ | ~~gone~~ ==marked==';
  const lines = labelLines(label);
  expect(lines).toHaveLength(2);
  expect(lines[0]).toEqual([{ t: 'Bold', b: true }, { t: ' and ' }, { t: 'italic', i: true }, { t: ' ' }, { t: 'under', u: true }]);
  expect(labelText(lines)).toBe(label);
  expect(labelPlain(':rocket **Go** now')).toBe(':rocket Go now');
  const doc = `Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 4 | 6 | 30 | 8 | 0 | ${label.replace(/\|/g, '\\|')}\n`;
  expect(write(parse(doc))).toBe(doc);
  const svg = shapeSvg(readDrawing(parse(doc)).shapes[0]);
  expect(svg).toContain('<tspan font-weight="600">Bold</tspan>');
  expect(svg).toContain('<tspan font-style="italic">italic</tspan>');
  expect(svg).toContain('<tspan text-decoration="underline">under</tspan>');
  expect(svg).toContain('<tspan text-decoration="line-through">gone</tspan>');
  expect(svg).toMatch(/<tspan stroke="#facc15"[^>]*>marked<\/tspan>/);
  // A link draws its text and not its address. The description uses plain text.
  expect(labelText(labelLines('[Site](https://example.com) here'))).toBe('Site here');
  expect(describeDrawing(readDrawing(parse(doc)).shapes)).toBe('A drawing of Bold and italic under | gone marked.');
});

const TEXTS =
  'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 2 | 2 | 20 | 4 | 0 | Left\nt | 2 | 8 | 20 | 4 | 1b3= | Middle\nt | 2 | 14 | 20 | 4 | 0> | Right\nr | 2 | 20 | 20 | 4 | 0 | Box\n';

test("a text's alignment is a mark at the end of its Style", () => {
  const v = readDrawing(parse(TEXTS));
  expect(v.shapes.map((s) => s.al)).toEqual([undefined, 'c', 'r', undefined]);
  expect(v.shapes[1]).toMatchObject({ f: 1, c: 'b', z: 3, al: 'c' });
  expect(write(parse(TEXTS))).toBe(TEXTS);
  // The mark is accepted at the start or in the middle, and written at the end.
  const loose = (style: string, k = 't') => readDrawing(parse(`Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\n${k} | 1 | 1 | 4 | 4 | ${style} | A\n`));
  expect(loose('=1b').shapes[0]).toMatchObject({ f: 1, c: 'b', al: 'c' });
  expect(loose('2>r3').shapes[0]).toMatchObject({ f: 2, c: 'r', z: 3, al: 'r' });
  const doc = parse('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 1 | 1 | 4 | 4 | =1b | A\n');
  expect(write(applyAll(doc, patchShape(doc, 0, { z: 4 })))).toContain('| 1b4= | A\n');
  // On a shape that is not a text the mark is ignored and not written.
  expect(loose('1=').shapes[0].al).toBe('c');
  expect(loose('1=', 'r').shapes[0].al).toBeUndefined();
  expect(loose('1=', 'r').shapes[0].f).toBe(1);
  expect(after(TEXTS, (d) => patchShape(d, 3, { al: 'c' }))).toBe(TEXTS);
});

test('alignOp aligns the texts in a selection and leaves other shapes alone', () => {
  expect(after(TEXTS, (d) => alignOp(d, [0], 'c'))).toContain('| 0= | Left\n');
  expect(after(TEXTS, (d) => alignOp(d, [1], ''))).toContain('| 1b3 | Middle\n');
  expect(after(TEXTS, (d) => alignOp(d, [0, 1, 2, 3], 'r'))).toBe(TEXTS.replace('| 0 | Left', '| 0> | Left').replace('1b3=', '1b3>'));
  expect(alignOp(parse(TEXTS), [2, 3], 'r')).toEqual([]);
  expect(alignOp(parse(TEXTS), [3], 'c')).toEqual([]);
  expect([nextAlign(undefined), nextAlign('c'), nextAlign('r')]).toEqual(['c', 'r', '']);
});

test('a text is drawn at the left, center or right, with its icon', () => {
  const at = (s: string) => [...s.matchAll(/<text x="([\d.]+)" text-anchor="(\w+)"/g)].map((m) => [+m[1], m[2]]);
  const t = { k: 't' as const, x: 16, y: 16, w: 160, h: 32, f: 0 as const, text: 'Hi' };
  expect(at(shapeSvg(t))).toEqual([[20, 'start']]);
  expect(at(shapeSvg({ ...t, al: 'c' }))).toEqual([[96, 'middle']]);
  expect(at(shapeSvg({ ...t, al: 'r' }))).toEqual([[172, 'end']]);
  // A box's text is centered even with a stray mark.
  expect(at(shapeSvg({ ...t, k: 'r', al: 'r' }))).toEqual([[96, 'middle']]);
  // An icon comes before left-aligned text. Centered, the icon and the text are centered as one. Right-aligned, the
  // text ends at the edge with the icon just before it.
  const iconX = (s: string) => +/<g transform="translate\(([\d.-]+) /.exec(s)![1];
  const ic = { ...t, text: ':star Hi' };
  const left = shapeSvg(ic);
  expect(iconX(left)).toBe(20);
  const mid = shapeSvg({ ...ic, al: 'c' });
  const [[mx]] = at(mid);
  expect(iconX(mid)).toBeLessThan(96);
  expect(mx).toBeGreaterThan(96);
  const right = shapeSvg({ ...ic, al: 'r' });
  expect(at(right)).toEqual([[172, 'end']]);
  expect(iconX(right)).toBeGreaterThan(100);
  expect(iconX(right)).toBeLessThan(172 - 20);
});

test('the label editor is placed and aligned like the drawn text', () => {
  const th = { ink: '#000', paper: '#fff', shade: '#eee' };
  const t = { k: 't' as const, x: 16, y: 16, w: 160, h: 32, f: 0 as const, text: 'Hi' };
  const o = (s: typeof t & { al?: 'c' | 'r' }) => wordsOver(s, [s], 1, 0, 0, th).style;
  expect(o(t)).toMatchObject({ left: '20px', textAlign: 'left' });
  expect(o(t).transform).toContain('translate(0, -50%)');
  expect(o({ ...t, al: 'c' })).toMatchObject({ left: '96px', textAlign: 'center' });
  expect(o({ ...t, al: 'c' }).transform).toContain('translate(-50%, -50%)');
  expect(o({ ...t, al: 'r' })).toMatchObject({ left: '172px', textAlign: 'right' });
  expect(o({ ...t, al: 'r' }).transform).toContain('translate(-100%, -50%)');
});

// The sha1 of each page's SVG, for a page and for a small drawing on a slide. The `thumb` option must not change them.
const sha1 = (pages: { w: number; h: number; svg: string }[]) =>
  createHash('sha1')
    .update(pages.map((p) => pageSvg(p)).join('\n'))
    .digest('hex');
const REQUEST =
  '---\ntitle: How a page loads\nalt: A browser asks a server, which reads the data.\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\nc | 60 | 5 | 14 | 10 | 1g | Data\nk | 0 | 1 | 0 | 0 | 0 | asks\nk | 1 | 2 | 0 | 0 | 0 | reads\n';

test('a thumbnail is cropped to the drawing, except tiles and pixel art', () => {
  const [p] = def.view(REQUEST, { small: true, thumb: true });
  expect(p.w).toBeLessThan(W);
  expect(p.h).toBeLessThan(H);
  expect(p.w).toBeGreaterThan(p.h);
  expect(p.svg).toMatch(/^<g transform="translate\(-?[\d.]+ -?[\d.]+\)">/);
  // One tall shape gives a portrait thumbnail.
  const tall = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 30 | 2 | 6 | 30 | 1b | Tower\n';
  const [q] = def.view(tall, { small: true, thumb: true });
  expect(q.h).toBeGreaterThan(q.w);
  // An empty drawing gives the whole canvas.
  expect(def.view('', { small: true, thumb: true })[0]).toMatchObject({ w: W, h: H });
  expect(sha1(def.view(REQUEST))).toBe('667e007ae20398a27ef3e549ade73c46133bc8aa');
  expect(sha1(def.view(REQUEST, { small: true }))).toBe('667e007ae20398a27ef3e549ade73c46133bc8aa');
});

test('a label keeps spaces typed at the ends of its lines', () => {
  for (const label of ['Launch ', ' day one', 'a  | b ', 'two words ']) expect(labelText(labelLines(label))).toBe(label);
  const doc = `Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 4 | 6 | 30 | 8 | 0 | Launch\\ \n`;
  expect(write(parse(doc))).toBe(doc);
  expect(readDrawing(parse(doc)).shapes[0].text).toBe('Launch ');
  expect(write(parse(shapesToTlo(readDrawing(parse(doc)).shapes)))).toContain('Launch\\ ');
});

test('a kind named like an Object property, such as constructor, is no shape', () => {
  for (const name of ['constructor', 'toString', '__proto__']) expect(kinds(`Kind | X | Y | W | H\n--- | --- | --- | --- | ---\n${name} | 1 | 1 | 4 | 4\nr | 1 | 1 | 4 | 4\n`), name).toBe('r');
});

/* ---------- lines attached to shapes, as properties ---------- */

const GRIDS = { x: fc.integer({ min: 0, max: 70 }), y: fc.integer({ min: 0, max: 42 }), w: fc.integer({ min: 1, max: 24 }), h: fc.integer({ min: 1, max: 20 }) };
const boxArb = fc
  .record({ k: fc.constantFrom<Kind>('r', 'o', 'e', 'd', 'h', 'p', 'c', 'n', 't', 'i'), ...GRIDS, rot: fc.constantFrom(undefined, undefined, 30, 90) })
  .map(({ k, x, y, w, h, rot }): Shape => ({ k, x: x * 8, y: y * 8, w: w * 8, h: h * 8, f: 0, text: '', ...(rot ? { rot } : {}) }));
/** Boxes labeled with their own numbers, so that a test can find each one after changes. */
const boxesArb = fc.array(boxArb, { minLength: 1, maxLength: 6 }).map((all) => all.map((s, i) => ({ ...s, text: `S${i}` })));
const placeArb = fc.tuple(fc.integer({ min: 0, max: W }), fc.integer({ min: 0, max: H })) as fc.Arbitrary<Place>;
const line = (k: Kind): Shape => ({ k, x: 0, y: 0, w: 0, h: 0, f: 1, text: 'words', c: 'r' });
const docOf = (shapes: Shape[]) => parse(shapesToTlo(shapes));

test('for any drawing, attach refuses invalid ends and reads back the same', () => {
  fc.assert(
    fc.property(boxesArb, placeArb, placeArb, fc.constantFrom<Kind>('l', 'a'), (boxes, from, to, k) => {
      const all = [...boxes, line('l'), { ...line('a'), x: from[0], y: from[1], w: 80, h: 80 }];
      const ends = attach(all, from, to);
      ends.forEach((e, n) => {
        if (typeof e !== 'number') return void expect(e).toEqual((n ? to : from).map((v) => Math.round(v / 8) * 8));
        const [x, y, w, h] = turnedBounds(all[e], all);
        const at = n ? to : from;
        expect(isLine(all[e].k)).toBe(false);
        expect(at[0] >= x - 12 && at[0] <= x + w + 12 && at[1] >= y - 12 && at[1] <= y + h + 12).toBe(true);
      });
      if (typeof ends[0] === 'number') expect(ends[0]).not.toBe(ends[1]);
      const made = withEnds(line(k), ends);
      expect(endsOf(made)).toEqual(ends);
      expect([made.f, made.text, made.c]).toEqual([1, 'words', 'r']);
      expect(made.k).toBe(ends.some((e) => typeof e === 'number') ? (k === 'a' ? 'k' : 'j') : k);
      // Written and read back, it is the same line and draws the same.
      const back = readDrawing(docOf([...boxes, made])).shapes;
      expect(back.at(-1)).toEqual(made);
      expect(shapeSvg(back.at(-1)!, back)).toBe(shapeSvg(made, [...boxes, made]));
    }),
  );
});

test('for any edits, attached ends stay on their shapes and free ends stay put', () => {
  type Step = { do: 'move' | 'size' | 'front' | 'back' | 'remove' | 'copy'; i: number; x: number; y: number };
  const step: fc.Arbitrary<Step> = fc.record({
    do: fc.constantFrom('move', 'size', 'front', 'back', 'remove', 'copy'),
    i: fc.nat(9),
    x: fc.integer({ min: 1, max: 40 }),
    y: fc.integer({ min: 1, max: 30 }),
  });
  fc.assert(
    fc.property(boxesArb, placeArb, placeArb, fc.array(step, { maxLength: 8 }), (boxes, from, to, steps) => {
      const made = withEnds(line('a'), attach(boxes, from, to));
      if (!isLink(made.k)) return;
      const named = (all: Shape[], s: Shape) => endsOf(s).map((e) => (typeof e === 'number' ? all[e].text : e));
      const want = named(boxes, made);
      let doc = docOf([...boxes, made]);
      let gone = false;
      for (const st of steps) {
        const all = readDrawing(doc).shapes;
        const i = st.i % (all.length || 1);
        if (!all[i] || (isLink(all[i].k) && st.do !== 'front' && st.do !== 'back')) continue;
        // A line is deleted only along with a shape it is attached to.
        gone ||= st.do === 'remove' && all.some((s) => isLink(s.k) && endsOf(s).includes(i));
        const ops =
          st.do === 'move'
            ? patchShape(doc, i, { x: st.x * 8, y: st.y * 8 })
            : st.do === 'size'
              ? patchShape(doc, i, { w: st.x * 8, h: st.y * 8 })
              : st.do === 'remove'
                ? removeShape(doc, i)
                : st.do === 'copy'
                  ? duplicateShapes(doc, [i]).ops
                  : restack(doc, i, st.do === 'front').ops;
        doc = applyAll(doc, ops);
      }
      const all = readDrawing(doc).shapes;
      const joins = all.filter((s) => isLink(s.k));
      expect(joins).toHaveLength(gone ? 0 : 1);
      if (gone) return;
      expect(named(all, joins[0])).toEqual(want);
      const run = linkEnds(joins[0], all)!;
      endsOf(joins[0]).forEach((e, n) => {
        const at = run.slice(n * 2, n * 2 + 2);
        if (typeof e !== 'number') return void expect(at).toEqual(e);
        const s = all[e];
        expect(at[0] >= s.x - 3.01 && at[0] <= s.x + s.w + 3.01 && at[1] >= s.y - 3.01 && at[1] <= s.y + s.h + 3.01).toBe(true);
      });
    }),
  );
});

test('an arrow with one free end is copied only with the shape it is attached to', () => {
  const arrow = withEnds(line('a'), [0, [200, 304]]);
  const all: Shape[] = [{ k: 'r', x: 0, y: 0, w: 80, h: 80, f: 0, text: '' }, arrow];
  expect(pickShapes(all, [1])).toEqual([]);
  expect(pickShapes(all, [0, 1])).toEqual(all);
  const doc = docOf(all);
  const pasted = readDrawing(applyAll(doc, pasteShapes(doc, all).ops)).shapes;
  expect(endsOf(pasted[3])).toEqual([2, [208, 312]]);
  // The marquee takes it when both its shape and its free end are inside.
  expect(shapesWithin(all, -1, -1, 100, 100)).toEqual([0]);
  expect(shapesWithin(all, -1, -1, 200, 304)).toEqual([0, 1]);
});

test('a label that begins with "=" stays the words it is when shapes are taken out or restacked', () => {
  const words = ['One', 'Two', '=A2 + B3', "'=B1*2", "'90s", '=B1*2'];
  let doc = parse('');
  for (const text of words) doc = applyAll(doc, addShape(doc, { k: 'r', x: 8, y: 8, w: 80, h: 40, f: 0, text }));
  const labels = (d: Doc) => readDrawing(parse(write(d))).shapes.map((s) => s.text);
  expect(labels(doc)).toEqual(words);
  expect(labels(applyAll(doc, removeShape(doc, 1)))).toEqual(words.filter((w) => w !== 'Two'));
  expect(labels(applyAll(doc, restackTo(doc, 2, 0)))).toEqual(['=A2 + B3', 'One', 'Two', ...words.slice(3)]);
  expect(readDrawing(applyAll(doc, patchShape(doc, 0, { text: '=A3' }))).shapes[0].text).toBe('=A3');
  expect(shapesFromText(shapesToTlo(readDrawing(doc).shapes)).map((s) => s.text)).toEqual(words);
  // Written bare by hand, or before this.
  const bare = parse('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 1 | 1 | 9 | 5 | 0 | One\nr | 1 | 1 | 9 | 5 | 0 | =A1+A3\nr | 1 | 1 | 9 | 5 | 0 | Three\n');
  expect(labels(bare)).toEqual(['One', '=A1+A3', 'Three']);
  const ops = removeShape(bare, 0);
  expect(labels(applyAll(bare, ops))).toEqual(['=A1+A3', 'Three']);
  expect(applyAll(applyAll(bare, ops), invertAll(bare, ops))).toEqual(bare);
});
