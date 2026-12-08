import { describe, expect, it } from 'vitest';
import { applyAll, parse, write } from '../../../doc/index.ts';
import { templates } from '../templates.ts';
import {
  addSolids,
  boundsOf,
  duplicateSolids,
  growSolids,
  lensOf,
  moveSolids,
  norm,
  placeFor,
  readSolids,
  removeSolids,
  restsOn,
  setView,
  solidFaces,
  solidText,
  toObj,
  toStl,
  turnSolids,
} from '../model.ts';
import { facesOf, solidPage } from '../view.ts';

const DESK = `---
title: Desk
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0.72 | 1.6,0.8,0.04 |  | orange | Top
cylinder | 0.4,0.2,0.76 | 0.1,0.1,0.12 |  | blue | Mug
`;
const run = (text: string, f: (d: ReturnType<typeof parse>) => ReturnType<typeof addSolids>) => {
  const d = parse(text);
  return write(applyAll(d, f(d)));
};

describe('the document', () => {
  it('reads a solid a row, the camera from the head', () => {
    const v = readSolids(parse(DESK));
    expect(v.solids[1]).toEqual({ k: 'cylinder', at: [0.4, 0.2, 0.76], size: [0.1, 0.1, 0.12], turn: [0, 0, 0], color: 'blue', text: 'Mug' });
    expect(v.camera).toEqual({ az: 35, el: 25, perspective: false });
    expect([v.floor, v.grid, v.spin]).toEqual([true, 1, false]);
  });
  it('reads a table written loosely: shapes by other names, one size for all three, a turn about the vertical', () => {
    const v = readSolids(parse('Solid | Position | Size | Rotation | Color\n--- | --- | --- | --- | ---\ncube | 1 2 3 | 2 | 400 | Grey\nball | 0,0,0 | 1,1,1 | 10,20,30 |\nnope | 0,0,0 | 1 | |\n'));
    expect(v.solids.map((s) => [s.k, s.size, s.turn, s.color])).toEqual([
      ['box', [2, 2, 2], [0, 0, 40], 'gray'],
      ['sphere', [1, 1, 1], [10, 20, 30], undefined],
    ]);
  });
  it('round-trips, and every template too', () => {
    expect(write(parse(DESK))).toBe(DESK);
    for (const t of templates()) expect(write(parse(t.doc)), t.id).toBe(t.doc);
  });
  it('keeps turns whole, from -179 to 180', () => {
    expect([norm(370), norm(-190), norm(180), norm(-0.4)]).toEqual([10, 170, 180, 0]);
  });
});

describe('geometry', () => {
  it('every solid is closed and its normals point out', () => {
    for (const k of ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'wedge', 'torus'] as const) {
      const s = { k, at: [0, 0, 0] as [number, number, number], size: [2, 2, 2] as [number, number, number], turn: [0, 0, 0] as [number, number, number], text: '' };
      const faces = solidFaces(s, 16);
      expect(faces.length, k).toBeGreaterThan(3);
      // The divergence theorem: a closed surface's faces, area times normal, sum to nothing.
      const sum = [0, 0, 0];
      for (const f of faces) {
        const a = [0, 0, 0];
        f.pts.forEach((p, i) => {
          const q = f.pts[(i + 1) % f.pts.length];
          a[0] += p[1] * q[2] - p[2] * q[1];
          a[1] += p[2] * q[0] - p[0] * q[2];
          a[2] += p[0] * q[1] - p[1] * q[0];
        });
        const area = Math.hypot(...a) / 2;
        f.normal.forEach((n, i) => (sum[i] += n * area));
      }
      expect(Math.hypot(...sum), k).toBeLessThan(1e-6);
    }
  });
  it('a box turned stays its size; bounds follow the turn', () => {
    const [lo, hi] = boundsOf({ k: 'box', at: [0, 0, 0], size: [2, 1, 1], turn: [0, 0, 90], text: '' });
    expect([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].map((n) => +n.toFixed(6))).toEqual([1, 2, 1]);
  });
  it('knows what rests on what', () => {
    const v = readSolids(parse(DESK));
    expect([restsOn(v.solids, 0), restsOn(v.solids, 1)]).toEqual([-1, 0]);
  });
  it('fits the page, and draws the nearer solid after the one it stands on', () => {
    const v = readSolids(parse(DESK));
    const lens = lensOf(v);
    const xs = v.solids.flatMap((s) => solidFaces(s).flatMap((f) => f.pts.map((p) => lens.px(p))));
    expect(Math.min(...xs.map((p) => p[0]))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs.map((p) => p[1]))).toBeLessThanOrEqual(400);
    const faces = facesOf(v, lens);
    expect(faces.findIndex((f) => f.i === 1)).toBeGreaterThan(faces.map((f) => f.i).lastIndexOf(0));
  });
});

describe('editing', () => {
  it('adds on top of the one in hand, else beside the rest, a step of the grid in size', () => {
    const v = readSolids(parse(DESK));
    expect(placeFor(v, 'box', 0)).toMatchObject({ at: [0, 0, 0.76], size: [1, 1, 1] });
    expect(placeFor(v, 'sphere', -1).at).toEqual([2, 0, 0]);
    expect(placeFor(readSolids(parse('')), 'box', -1).at).toEqual([0, 0, 0]);
  });
  it('moves, never below the floor; grows; turns; duplicates; removes', () => {
    expect(readSolids(parse(run(DESK, (d) => moveSolids(d, [1], [0.5, 0, -2])))).solids[1].at).toEqual([0.9, 0.2, 0]);
    expect(readSolids(parse(run(DESK, (d) => growSolids(d, [1], [0, 0, -1])))).solids[1].size).toEqual([0.1, 0.1, 0.01]);
    expect(readSolids(parse(run(DESK, (d) => turnSolids(d, [0], 200)))).solids[0].turn).toEqual([0, 0, -160]);
    const d = parse(DESK);
    expect(readSolids(applyAll(d, duplicateSolids(d, [1]).ops)).solids[2].at).toEqual([1.4, 0.2, 0.76]);
    expect(readSolids(parse(run(DESK, (x) => removeSolids(x, [0])))).solids.map((s) => s.text)).toEqual(['Mug']);
    expect(run('', (x) => addSolids(x, [{ k: 'box', at: [0, 0, 0], size: [1, 1, 1], turn: [0, 0, 45], text: '' }]))).toBe(
      'Shape | At | Size | Turn | Style | Label\n--- | --- | --- | --- | --- | ---\nbox | 0,0,0 | 1,1,1 | 45 |  |\n',
    );
  });
  it('writes the camera, leaving the default out', () => {
    expect(parse(run(DESK, (d) => setView(d, 395, 100))).head.view).toBe('35 89');
    expect(parse(run('---\nview: 10 10\n---\n', (d) => setView(d, 35, 25))).head.view).toBeUndefined();
  });
});

describe('words and files', () => {
  it('says what is where', () => {
    const nodes = solidText(readSolids(parse(DESK)));
    expect(JSON.stringify(nodes)).toContain('Mug');
  });
  it('makes an STL a slicer reads and an OBJ', () => {
    const v = readSolids(parse(DESK));
    const stl = toStl(v, 'Desk');
    expect(stl.startsWith('solid Desk\n')).toBe(true);
    expect(stl.trim().endsWith('endsolid Desk')).toBe(true);
    expect((stl.match(/facet normal/g) ?? []).length).toBeGreaterThan(12);
    const obj = toObj(v);
    expect(obj).toContain('o Top');
    expect(obj).toMatch(/^f \d+ \d+ \d+/m);
  });
  it('draws a page, turned for a frame of a spin', () => {
    const a = solidPage(parse(DESK));
    const b = solidPage(parse(DESK), 3);
    expect(a.svg).toContain('<path');
    expect(a.svg).not.toBe(b.svg);
  });
});
