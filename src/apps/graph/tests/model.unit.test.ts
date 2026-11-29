import { describe, expect, it } from 'vitest';
import { applyAll, parse, write } from '../../../doc/index.ts';
import {
  addMark,
  autoStep,
  duplicateMarks,
  equationText,
  fitAxes,
  fitMarks,
  fitOf,
  fitRange,
  fixRanges,
  frameOf,
  moveVertex,
  num,
  plotSeries,
  ptsOf,
  readGraph,
  removeMarks,
  removeVertex,
  restack,
  seriesOf,
  setLog,
  simplify,
  splinePieces,
  styleOf,
  styleText,
  tickText,
  ticksOf,
} from '../model.ts';
import { graphPage } from '../view.ts';

const SUPPLY = `---
title: Supply and demand
x: Quantity
y: Price
x-range: 0 10
y-range: 0 10
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 1,9 5,5 9,1 | blue curve | Demand
line | 1,1 5,5 9,9 | red | Supply
point | 5,5 |  | Equilibrium
`;
const run = (text: string, f: (d: ReturnType<typeof parse>) => ReturnType<typeof addMark>) => {
  const d = parse(text);
  return write(applyAll(d, f(d)));
};

describe('the document', () => {
  it('reads the axes from the head and a mark from each row', () => {
    const v = readGraph(parse(SUPPLY));
    expect(v.x).toMatchObject({ title: 'Quantity', min: 0, max: 10, fixed: true, log: false });
    expect(v.marks.map((m) => m.k)).toEqual(['line', 'line', 'point']);
    expect(v.marks[0]).toMatchObject({
      color: 'blue',
      curve: true,
      text: 'Demand',
      pts: [
        [1, 9],
        [5, 5],
        [9, 1],
      ],
    });
  });
  it('round-trips byte for byte', () => {
    expect(write(parse(SUPPLY))).toBe(SUPPLY);
  });
  it('reads a table written loosely: kinds by other names, points in parentheses, style in any order', () => {
    const v = readGraph(parse('Kind | Points | Style\n--- | --- | ---\ncurve | (0, 0); (1, 2); (2, 3) | Thick DASHED green\nscatter | 1 1 2 2 |\nnothing | 1,1 |\n'));
    expect(v.marks.map((m) => m.k)).toEqual(['line', 'point']);
    expect(styleText(v.marks[0])).toBe('green thick curve dashed');
    expect(v.marks[1].pts).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });
  it('lets go of the words of a style its kind cannot show', () => {
    expect(styleOf('red curve dashed star', 'point')).toEqual({ color: 'red', marker: 'star' });
    expect(styleOf('equation dashed', 'fit')).toEqual({ equation: true, dash: 'dashed' });
  });
  it('writes numbers short', () => {
    expect([num(0.1 + 0.2), num(-0), num(1e-14), num(1234567.89), num(2e20)]).toEqual(['0.3', '0', '0', '1234570', '2e20']);
    expect(ptsOf('1,2 -3.5,4e2')).toEqual([
      [1, 2],
      [-3.5, 400],
    ]);
  });
});

describe('the axes', () => {
  it('fit the marks in whole ticks, from zero when zero is near', () => {
    expect(fitRange([3, 47])).toEqual([0, 50]);
    expect(fitRange([102, 118])).toEqual([100, 120]);
    expect(fitRange([-3, 7])).toEqual([-4, 8]);
    expect(fitRange([])).toEqual([0, 10]);
    expect(fitRange([3, 800], true)).toEqual([1, 1000]);
  });
  it('choose round steps', () => {
    expect([autoStep(0, 10), autoStep(0, 1), autoStep(0, 50), autoStep(0, 3)]).toEqual([2, 0.2, 10, 0.5]);
    expect(ticksOf({ title: '', min: 0, max: 10, fixed: true, log: false, step: 0 })).toEqual([0, 2, 4, 6, 8, 10]);
    expect(ticksOf({ title: '', min: 1, max: 1000, fixed: true, log: true, step: 0 })).toEqual([1, 10, 100, 1000]);
    expect(ticksOf({ title: '', min: 0, max: 1, fixed: true, log: false, step: 0.25 })).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
  it('say a tick with the digits its step needs', () => {
    expect([tickText(0.5, 0.25), tickText(2, 2), tickText(1000, 1, true), tickText(1e5, 1, true)]).toEqual(['0.5', '2', '1000', '10⁵']);
  });
  it('map the graph to the page and back', () => {
    const f = frameOf(readGraph(parse(SUPPLY)));
    const p = f.px([5, 5]);
    expect(f.data(p).map((n) => +n.toFixed(9))).toEqual([5, 5]);
  });
  it('fix their ranges, scale to fit, and turn logarithmic', () => {
    const fitted = run('Kind | Points\n--- | ---\npoint | 3,4 47,80\n', fixRanges);
    expect(parse(fitted).head).toMatchObject({ 'x-range': '0 50', 'y-range': '0 80' });
    expect(parse(run(fitted, fitAxes)).head['x-range']).toBeUndefined();
    const logged = parse(run(SUPPLY, (d) => setLog(d, 'x', true)));
    expect(logged.head['x-scale']).toBe('log');
    expect(logged.head['x-range']).toBeUndefined();
  });
});

describe('curves and fits', () => {
  it('a curve passes through its points', () => {
    const pieces = splinePieces([
      [0, 0],
      [10, 5],
      [20, 0],
      [30, 10],
    ]);
    expect(pieces.map((p) => p[2])).toEqual([
      [10, 5],
      [20, 0],
      [30, 10],
    ]);
  });
  it('fits a line by least squares', () => {
    const f = fitOf([
      [0, 1],
      [1, 3],
      [2, 5],
    ])!;
    expect([f.slope, f.intercept, f.r2]).toEqual([2, 1, 1]);
    expect(equationText(f)).toBe('y = 2x + 1');
    expect(equationText({ slope: -0.5, intercept: -3 })).toBe('y = -0.5x − 3');
    expect(
      fitOf([
        [1, 1],
        [1, 2],
      ]),
    ).toBeNull();
  });
  it('makes a few points of a stroke drawn by hand', () => {
    const line = Array.from({ length: 50 }, (_, i) => [i, i * 0.5 + (i % 2) * 0.3] as [number, number]);
    expect(simplify(line)).toEqual([line[0], line[49]]);
  });
});

describe('editing', () => {
  it('moves a shared point and every mark on it', () => {
    const v = readGraph(parse(run(SUPPLY, (d) => moveVertex(d, 2, 0, [6, 4]))));
    expect(v.marks.map((m) => m.pts[m.k === 'point' ? 0 : 1])).toEqual([
      [6, 4],
      [6, 4],
      [6, 4],
    ]);
    const alone = readGraph(parse(run(SUPPLY, (d) => moveVertex(d, 2, 0, [6, 4], true))));
    expect(alone.marks[0].pts[1]).toEqual([5, 5]);
  });
  it('adds to an empty document, removes, restacks and duplicates', () => {
    const one = run('', (d) => addMark(d, { k: 'point', pts: [[1, 2]], text: 'A' }));
    expect(one).toBe('Kind | Points | Style | Label\n--- | --- | --- | ---\npoint | 1,2 |  | A\n');
    expect(readGraph(parse(run(SUPPLY, (d) => removeMarks(d, [0, 2])))).marks.map((m) => m.text)).toEqual(['Supply']);
    const d = parse(SUPPLY);
    const back = restack(d, [2], false);
    expect(readGraph(applyAll(d, back.ops)).marks.map((m) => m.text)).toEqual(['Equilibrium', 'Demand', 'Supply']);
    const dup = duplicateMarks(d, [2]);
    expect(readGraph(applyAll(d, dup.ops)).marks[3].pts).toEqual([[6, 4]]);
    expect(readGraph(parse(run(SUPPLY, (d) => removeVertex(d, 0, 1)))).marks[0].pts).toEqual([
      [1, 9],
      [9, 1],
    ]);
  });
  it('fits a line through the chosen marks', () => {
    const d = parse(SUPPLY);
    const { ops, now } = fitMarks(d, [1]);
    const m = readGraph(applyAll(d, ops)).marks[now];
    expect(m).toMatchObject({ k: 'fit', color: 'red', equation: true });
  });
  it('reads numbers pasted in, and plots them', () => {
    expect(seriesOf('Year\tSales\tCosts\n2020\t10\t4\n2021\t14\t6\n')).toEqual({
      names: ['Sales', 'Costs'],
      series: [
        [
          [2020, 10],
          [2021, 14],
        ],
        [
          [2020, 4],
          [2021, 6],
        ],
      ],
    });
    expect(seriesOf('3\n5\n4')).toEqual({
      names: [],
      series: [
        [
          [1, 3],
          [2, 5],
          [3, 4],
        ],
      ],
    });
    expect(seriesOf('| x | y |\n|---|---|\n| 1 | $2,500 |\n| 2 | 3% |')).toEqual({
      names: ['y'],
      series: [
        [
          [1, 2500],
          [2, 3],
        ],
      ],
    });
    expect(seriesOf('just words')).toBeNull();
    const d = parse('');
    const { ops } = plotSeries(d, seriesOf('1 2\n2 4\n3 5')!);
    expect(readGraph(applyAll(d, ops)).marks[0]).toMatchObject({
      k: 'point',
      color: 'blue',
      pts: [
        [1, 2],
        [2, 4],
        [3, 5],
      ],
    });
  });
});

describe('the page', () => {
  it('draws the axes and every mark, and says what it shows', () => {
    const p = graphPage(parse(SUPPLY));
    expect(p.svg).toContain('Quantity');
    expect(p.svg.match(/<path d="M[^"]*C/g)?.length).toBe(1);
    expect(p.alt).toContain('Quantity');
  });
});
