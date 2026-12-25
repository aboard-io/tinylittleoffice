// Motion's model under Node, with no DOM: how keys are read and interpolated, the ops of each command, and how frames
// and the animated SVG are drawn.
import { expect, test } from 'vitest';
import { applyAll, invertAll, parse, write, type Doc, type Op } from '../../../doc/index.ts';
import {
  depthDim,
  drawingOf,
  duplicateFrame,
  duplicateShape,
  duplicateShapes,
  follow,
  frameOrder,
  gifLoop,
  keysOf,
  loopOf,
  loosen,
  moveFrame,
  motionOf,
  pasteMotion,
  playhead,
  readAnim,
  redraw,
  removeFrame,
  removeKey,
  removeShape,
  removeShapes,
  restKey,
  room,
  setLength,
  setLoop,
  stateAt,
  turnScale,
  withKeys,
} from '../model.ts';
import { animFrames, animPage, animToSvg, drawOrder, frameSvg, transformOf } from '../view.ts';
import { templates } from '../templates.ts';
import def from '../def.ts';
import draw from '../../draw/def.ts';
import { appOf } from '../../../kit/core/apps.ts';
import { readDrawing } from '../../draw/model.ts';
import { iconNamed } from '../../../kit/draw/icons.ts';

const LIFT =
  '---\nframes: 24\nfps: 8\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 4 | 20 | 20 | 4 | 04 | Lift off\ni | 8 | 36 | 8 | 8 | 0b | rocket\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n';
const DRAWING = 'Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\no | 4 | 6 | 16 | 8 | 1b | Browser\no | 32 | 6 | 16 | 8 | 1b | Server\nk | 0 | 1 | 0 | 0 | 0 | asks\n';

/** Applies the ops, checks that their inverse restores the text, and returns the new text. */
function after(text: string, ops: (doc: Doc) => Op[]): string {
  const doc = parse(text);
  const list = ops(doc);
  const out = applyAll(doc, list);
  expect(write(applyAll(out, invertAll(doc, list)))).toBe(write(doc));
  return write(out);
}
const keysTable = (text: string) => text.slice(text.indexOf('Shape | Keys'));

test('reads the length, speed, shapes and keys, with defaults for a plain drawing', () => {
  const v = readAnim(parse(LIFT));
  expect([v.frames, v.fps, v.shapes.length, v.keysAt]).toEqual([24, 8, 2, 1]);
  expect(v.keys[1]).toEqual([restKey(0), { t: 23, dx: 200, dy: -200, z: 80, s: 1, r: -30, fx: 'd' }]);
  const bare = readAnim(parse(DRAWING));
  expect([bare.frames, bare.fps, bare.keysAt, bare.keys]).toEqual([24, 8, -1, [[], [], []]]);
  // Out-of-range lengths and speeds, frames past the end, duplicate frames (the last one counts), unknown effects, and
  // corners.
  const loose = readAnim(parse('---\nframes: 900\nfps: 5\n---\n' + DRAWING + '\nShape | Keys\n--- | ---\n0 | 3,1,2,999,0.04,5,xyzd; 3,9,9,0,1,0; 500,0,0,0,1,0,,p0:0/100:50\n7 | 0,1,1,1,1,1\n'));
  expect([loose.frames, loose.fps]).toEqual([120, 5]);
  expect(readAnim(parse('---\nfps: 99\n---\n' + DRAWING)).fps).toBe(30);
  expect(readAnim(parse('---\nfps: x\n---\n' + DRAWING)).fps).toBe(8);
  expect(loose.keys[0]).toEqual([
    { t: 3, dx: 9, dy: 9, z: 0, s: 1, r: 0, fx: '' },
    { t: 119, dx: 0, dy: 0, z: 0, s: 1, r: 0, fx: '', pts: [0, 0, 100, 50] },
  ]);
  expect(keysOf('2,0,0,999,0.04,0,ddz', 24)).toEqual([{ t: 2, dx: 0, dy: 0, z: 200, s: 0.1, r: 0, fx: 'd' }]);
});

test('stateAt interpolates between keys and holds the first and last', () => {
  const v = readAnim(parse(LIFT));
  expect(stateAt(v, 1, 11.5)).toMatchObject({ dx: 100, dy: -100, z: 40, r: -15, fx: '' });
  expect(stateAt(v, 1, 30)).toMatchObject({ dx: 200, fx: 'd' });
  expect(stateAt(v, 0, 0)).toMatchObject({ dx: 0, dy: 0 });
  const pen = readAnim(
    parse(
      'Kind | X | Y | W | H | Style | Label | Points\n--- | --- | --- | --- | --- | --- | --- | ---\nv | 0 | 0 | 10 | 10 | 1 | | 0:0;100:0;50:100\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0,,p0:0/100:0/50:100; 10,0,0,0,1,0,,p0:0/100:0/50:0\n',
    ),
  );
  expect(stateAt(pen, 0, 5).pts).toEqual([0, 0, 100, 0, 50, 50]);
  expect(readAnim(parse(DRAWING)).keys[0]).toEqual([]);
  expect(stateAt(readAnim(parse(DRAWING)), 0, 4)).toEqual(restKey(4));
});

test('withKeys and removeKey replace the keys table in one splice', () => {
  const doc = parse(DRAWING);
  const ops = withKeys(doc, [{ i: 1, key: { ...restKey(12), dx: 40.4, s: 1.26, fx: 'nn' } }]);
  expect(ops).toEqual([
    { op: 'head', key: 'frames', value: '24' },
    { op: 'head', key: 'fps', value: '8' },
    {
      op: 'splice',
      at: 1,
      n: 0,
      blocks: [
        {
          k: 'table',
          cols: [
            { name: 'Shape', type: 'text' },
            { name: 'Keys', type: 'text' },
          ],
          rows: [['1', '0,0,0,0,1,0; 12,40,0,0,1.3,0,n']],
        },
      ],
    },
  ]);
  const one = after(DRAWING, () => ops);
  expect(one).toBe('---\nframes: 24\nfps: 8\n---\n' + DRAWING + '\nShape | Keys\n--- | ---\n1 | 0,0,0,0,1,0; 12,40,0,0,1.3,0,n\n');
  // A second key on the same shape is added in frame order. A key at a frame that has one replaces it.
  const two = after(one, (d) => withKeys(d, [{ i: 1, key: { ...restKey(3), dy: -8 } }]));
  expect(keysTable(two)).toBe('Shape | Keys\n--- | ---\n1 | 0,0,0,0,1,0; 3,0,-8,0,1,0; 12,40,0,0,1.3,0,n\n');
  expect(withKeys(parse(two), [{ i: 1, key: readAnim(parse(two)).keys[1][0] }]).filter((o) => o.op === 'splice')).toEqual([]);
  expect(after(two, (d) => removeKey(d, 1, 3))).toBe(one);
  // Removing the last key removes the table. The head stays.
  expect(
    after(
      after(one, (d) => removeKey(d, 1, 12)),
      (d) => removeKey(d, 1, 0),
    ),
  ).toBe('---\nframes: 24\nfps: 8\n---\n' + DRAWING);
  expect(withKeys(doc, [{ i: 9, key: restKey(0) }])).toEqual([]);
});

test('setLength writes the head and removes keys past the new end', () => {
  expect(after(LIFT, (d) => setLength(d, 12, 12))).toBe(
    '---\nframes: 12\nfps: 12\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 4 | 20 | 20 | 4 | 04 | Lift off\ni | 8 | 36 | 8 | 8 | 0b | rocket\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0\n1 | 0,0,0,0,1,0\n',
  );
  expect(setLength(parse(LIFT), 24, 8)).toEqual([]);
  expect(setLength(parse(LIFT), 999, 7)).toEqual([
    { op: 'head', key: 'frames', value: '120' },
    { op: 'head', key: 'fps', value: '7' },
  ]);
  expect(setLength(parse(LIFT), 24, 0)).toEqual([]);
  expect(setLength(parse(LIFT), 24, 60)).toEqual([{ op: 'head', key: 'fps', value: '30' }]);
});

test('removing or duplicating a shape does the same to its keys', () => {
  const text = LIFT.replace('i | 8 | 36 | 8 | 8 | 0b | rocket\n', 'i | 8 | 36 | 8 | 8 | 0b | rocket\no | 40 | 10 | 8 | 4 | 0 | Moon\nk | 1 | 2 | 0 | 0 | 0 |\n').replace(
    '1 | 0,0,0,0,1,0; 23,200',
    '2 | 5,1,1,0,1,0\n1 | 0,0,0,0,1,0; 23,200',
  );
  // With the title removed, the rocket is shape 0 and the moon shape 1. Their keys and the join are renumbered.
  const out = after(text, (d) => removeShape(d, 0));
  expect(out).toContain('\ni | 8 | 36 | 8 | 8 | 0b | rocket\no | 40 | 10 | 8 | 4 | 0 | Moon\nk | 0 | 1 | 0 | 0 | 0 |\n');
  expect(keysTable(out)).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n1 | 5,1,1,0,1,0\n');
  // Removing the moon removes its join and its keys.
  const moonless = after(text, (d) => removeShape(d, 2));
  expect(moonless).not.toContain('Moon');
  expect(keysTable(moonless)).toBe(keysTable(LIFT));
  const dup = after(LIFT, (d) => duplicateShape(d, 1));
  expect(dup).toContain('\ni | 10 | 38 | 8 | 8 | 0b | rocket\n');
  expect(keysTable(dup)).toBe(keysTable(LIFT) + '2 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n');
});

test('follow matches the old shapes to the new ones after edits', () => {
  const s = readDrawing(parse(DRAWING)).shapes;
  const moved = { ...s[0], x: s[0].x + 8 };
  expect(follow(s, [s[1], s[0], { ...s[2], x: 1, y: 0 }])).toEqual([1, 0, 2]);
  expect(follow(s, [moved, s[1], s[2]])).toEqual([0, 1, 2]);
  expect(follow(s, [...s, s[0]])).toEqual([0, 1, 2, -1]);
  expect(follow(s, [s[1]])).toEqual([1]);
});

test('redraw replaces the drawing in one splice, and the keys follow the shapes', () => {
  expect(write(drawingOf(parse(LIFT)))).toBe('Kind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 4 | 20 | 20 | 4 | 04 | Lift off\ni | 8 | 36 | 8 | 8 | 0b | rocket\n');
  const doc = parse(LIFT);
  // The title is sent to the back after the rocket was brought forward, so rows swap.
  const swapped = parse('---\nalt: Up\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\ni | 8 | 36 | 8 | 8 | 0b | rocket\nt | 4 | 20 | 20 | 4 | 04 | Lift off\n');
  const ops = redraw(doc, swapped);
  expect(ops.map((o) => o.op)).toEqual(['splice', 'head', 'splice']);
  const out = write(applyAll(doc, ops));
  expect(out.startsWith('---\nframes: 24\nfps: 8\nalt: Up\n---\nKind')).toBe(true);
  expect(keysTable(out)).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n1 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n');
  expect(redraw(doc, drawingOf(doc))).toEqual([]);
  // The first shape on an empty stage adds the table. Removing the last removes it, with the keys.
  expect(write(applyAll(parse(''), redraw(parse(''), parse(DRAWING))))).toBe(DRAWING);
  expect(write(applyAll(doc, redraw(doc, parse(''))))).toBe('---\nframes: 24\nfps: 8\n---\n');
});

test('loosen turns a plain list into shapes that drift right', () => {
  expect(loosen(parse(LIFT))).toEqual([]);
  expect(loosen(parse(''))).toEqual([]);
  const out = after('- :rocket:\n- Hello there\n\n> Hi, drifting.\n', loosen);
  expect(out).toBe(
    '---\nframes: 24\nfps: 8\nalt: Hi, drifting.\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\ni | 10 | 15 | 6 | 6 | 0 | rocket\nt | 10 | 31 | 20 | 4 | 03 | Hello there\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,384,0,0,1,0\n1 | 0,0,0,0,1,0; 23,384,0,0,1,0\n',
  );
});

test("view draws a frame, the playing SVG, the GIF's frames and a thumbnail", () => {
  const v = readAnim(parse(LIFT));
  const at0 = frameSvg(v, 0);
  // An effect lasts from its key on: none at the start, impact and shadow from the last key.
  expect(at0).not.toContain('font-weight="600"');
  expect(at0).not.toContain('url(#fx-d)');
  expect(frameSvg(v, 23)).toContain('font-weight="600"');
  expect(frameSvg(v, 23)).toContain('<g filter="url(#fx-d)">');
  // Nearer shapes are drawn over farther ones.
  const near = readAnim(parse(LIFT.replace('23,0,-80,0,1,0,i', '23,0,-80,150,1,0,i')));
  expect(frameSvg(near, 23).indexOf('LIFT OFF')).toBeGreaterThan(frameSvg(near, 23).indexOf('<g filter="url(#fx-d)">'));
  const svg = animToSvg(parse(LIFT));
  expect(svg).toContain('<animateTransform attributeName="transform" type="translate"');
  expect(svg).toContain('repeatCount="indefinite"');
  expect(animPage(v, true).svg).toContain('fill="freeze"');
  const { pages, delayMs } = animFrames(parse(LIFT));
  expect([pages.length, delayMs, pages[0].w, pages[0].h]).toEqual([24, 125, 640, 400]);
  // A thumbnail and a print are still. Drawn small in another document, it plays.
  expect(def.view(LIFT, { small: true, thumb: true })[0].svg).not.toContain('animateTransform');
  expect(def.view(LIFT, { still: true })[0].svg).not.toContain('animateTransform');
  expect(def.view(LIFT, { small: true })[0].svg).toContain('animateTransform');
  expect(def.view(LIFT)[0].alt).toBe('A drawing of Lift off, rocket.');
  expect(def.view('')[0].alt).toBe('An empty stage');
  // A tile in the head is drawn behind the shapes.
  expect(frameSvg(readAnim(parse('---\ntile: 8:a\n---\n' + DRAWING)), 0)).toContain('fill="url(#tile)"');
});

test('Draw hands a drawing to Motion, and all templates are valid motions', () => {
  expect(appOf('anim')).toBe(def);
  const handoff = draw.handoffs!.find((h) => h.to === 'anim')!;
  expect(handoff.convert(DRAWING)).toBe(DRAWING);
  expect(readAnim(parse(handoff.convert(DRAWING))).shapes).toHaveLength(3);
  expect(def.title('---\ntitle: Up\n---\n')).toBe('Up');
  expect(def.retitle('', 'Up')).toBe('---\ntitle: Up\n---\n');
  expect(def.exports!.map((e) => e.ext)).toEqual(['gif', 'webm', 'svg']);
  expect(templates().map((x) => x.id)).toEqual(['liftoff', 'bounce', 'spinner', 'curtain', 'birthday', 'standup', 'green', 'flip', 'weather', 'countdown', 'flight', 'neon', 'sunrise']);
  expect(templates()[0].doc).toBe(
    LIFT.replace('---\n', '---\ntitle: Lift off\n').replace('fps: 8\n', 'fps: 8\nalt: A rocket lifts off and flies up and away to the right, under the words Lift off.\n'),
  );
  for (const tpl of templates()) {
    const v = readAnim(parse(tpl.doc));
    expect(v.shapes.length).toBeGreaterThan(1);
    expect(v.keys.some((k) => k.length > 1)).toBe(true);
    expect(v.alt).not.toBe('');
    expect(def.title(tpl.doc)).not.toBe('');
    expect([tpl.name, tpl.blurb].every((w) => w && !/lorem|todo/i.test(w))).toBe(true);
    expect(write(parse(tpl.doc))).toBe(tpl.doc);
    // The home page's preview is the first frame, so something must be on the stage then. All icons must be in the
    // library.
    expect(def.view(tpl.doc, { small: true, thumb: true })[0].svg).toMatch(/<(text|ellipse|rect|polygon|path)/);
    for (const s of v.shapes) if (s.k === 'i') expect(iconNamed(s.text), s.text).toBeTruthy();
  }
  // Together the templates use the loops, a turn and the effects.
  const of = (id: string) => readAnim(parse(templates().find((x) => x.id === id)!.doc));
  expect([of('bounce').loop, of('curtain').loop, of('countdown').loop]).toEqual(['bounce', 'once', 'once']);
  expect(
    of('flip')
      .keys.flat()
      .some((k) => k.u === 90),
  ).toBe(true);
  expect(
    of('standup')
      .keys.flat()
      .some((k) => k.fx.includes('i')),
  ).toBe(true);
  expect(
    of('birthday')
      .keys.flat()
      .some((k) => k.fx.includes('g')),
  ).toBe(true);
  // The spinner's bright dot goes round: at each even frame a different dot is the largest.
  const ring = of('spinner');
  const largest = (f: number) =>
    ring.keys
      .slice(0, 8)
      .map((_, i) => stateAt(ring, i, f).s)
      .reduce((m, s, i, all) => (s > all[m] ? i : m), 0);
  expect([0, 2, 4, 6, 8, 10, 12, 14].map(largest)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
});

test('withKeys sets keys for several shapes, starting each from where it was drawn', () => {
  const out = after(LIFT, (d) =>
    withKeys(d, [
      { i: 0, key: { ...restKey(5), dx: 8 } },
      { i: 1, key: { ...restKey(5), dy: 16 } },
    ]),
  );
  expect(keysTable(out)).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 5,8,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 5,0,16,0,1,0; 23,200,-200,80,1,-30,d\n');
  expect(withKeys(parse(LIFT), [{ i: 0, key: { ...restKey(5), dx: 8 } }]).filter((o) => o.op === 'splice')).toHaveLength(1);
  const fresh = after(DRAWING, (d) => withKeys(d, [{ i: 0, key: { ...restKey(6), dx: 24 } }]));
  expect(keysTable(fresh)).toBe('Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 6,24,0,0,1,0\n');
  // At the first frame, no second key is added.
  expect(keysTable(after(DRAWING, (d) => withKeys(d, [{ i: 0, key: { ...restKey(0), dx: 24 } }])))).toBe('Shape | Keys\n--- | ---\n0 | 0,24,0,0,1,0\n');
  // How far a shape can move on the stage. The Browser box is at (32, 48), 128 by 64.
  expect(room(readAnim(parse(DRAWING)), 0)).toEqual([-32, 640 - 32 - 128, -48, 400 - 48 - 64]);
});

test('several shapes can be removed or duplicated, with their keys', () => {
  const gone = after(LIFT, (d) => removeShapes(d, [1, 0]));
  expect(gone).not.toContain('rocket');
  expect(gone).not.toContain('Lift off');
  expect(gone).not.toContain('Shape | Keys');
  const { ops, sel } = duplicateShapes(parse(LIFT), [0, 1]);
  expect(sel).toEqual([2, 3]);
  const two = write(applyAll(parse(LIFT), ops));
  expect(keysTable(two)).toBe(
    'Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n2 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n3 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n',
  );
  // A join is not duplicated.
  expect(duplicateShapes(parse(DRAWING), [2]).sel).toEqual([]);
});

test('motionOf and pasteMotion copy shapes with their keys', () => {
  const clip = motionOf(parse(LIFT), [1])!;
  expect(write(clip)).toBe(
    '---\nframes: 24\nfps: 8\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\ni | 8 | 36 | 8 | 8 | 0b | rocket\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n',
  );
  // A join is copied only with both its ends.
  expect(motionOf(parse(DRAWING), [0, 2])!.blocks[0]).toMatchObject({ rows: [['o', '4', '6', '16', '8', '1b', 'Browser']] });
  expect(write(motionOf(parse(DRAWING), [0, 1, 2])!)).toContain('\nk | 0 | 1 | 0 | 0 | 0 | asks\n');
  const out = after(LIFT, (d) => pasteMotion(d, clip).ops);
  expect(out).toContain('\ni | 8 | 36 | 8 | 8 | 0b | rocket\ni | 9 | 37 | 8 | 8 | 0b | rocket\n');
  expect(keysTable(out)).toContain('\n2 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n');
  expect(pasteMotion(parse(LIFT), clip).sel).toEqual([2]);
  // Pasted into a shorter motion, keys past its end are dropped. A plain drawing pastes with no keys.
  const short = after(LIFT.replace('frames: 24', 'frames: 12'), (d) => pasteMotion(d, clip).ops);
  expect(keysTable(short)).toContain('\n2 | 0,0,0,0,1,0\n');
  expect(after(DRAWING, (d) => pasteMotion(d, parse(DRAWING)).ops)).not.toContain('Shape | Keys');
  expect(pasteMotion(parse(LIFT), parse('just words\n'))).toEqual({ ops: [], sel: [] });
});

test('loop is read from the head and written only when it is not forever', () => {
  expect(['', 'forever', 'once', '1', 'bounce', '3', '0', 'often'].map((v) => loopOf(v))).toEqual(['forever', 'forever', 'once', 'once', 'bounce', 3, 'forever', 'forever']);
  expect(readAnim(parse(LIFT)).loop).toBe('forever');
  const bounced = after(LIFT, (d) => setLoop(d, 'bounce'));
  expect(bounced.startsWith('---\nframes: 24\nfps: 8\nloop: bounce\n---\n')).toBe(true);
  expect(write(parse(bounced))).toBe(bounced);
  expect(readAnim(parse(bounced)).loop).toBe('bounce');
  expect(after(bounced, (d) => setLoop(d, 3)).includes('\nloop: 3\n')).toBe(true);
  expect(after(bounced, (d) => setLoop(d, 'forever'))).toBe(LIFT);
  expect(setLoop(parse(bounced), 'bounce')).toEqual([]);
  // A copy keeps it.
  expect(write(motionOf(parse(bounced), [0])!)).toContain('loop: bounce');
});

test('playback and the GIF follow the loop: forever, a number of times, or bounce', () => {
  expect(playhead(4, 'forever', 5)).toEqual({ frame: 1, done: false });
  expect(playhead(4, 'once', 3.5)).toEqual({ frame: 3.5, done: false });
  expect(playhead(4, 'once', 4)).toEqual({ frame: 3, done: true });
  expect(playhead(4, 2, 7)).toEqual({ frame: 3, done: false });
  expect(playhead(4, 2, 8)).toEqual({ frame: 3, done: true });
  expect([0, 1, 2, 3, 4, 5, 6, 7].map((f) => playhead(4, 'bounce', f).frame)).toEqual([0, 1, 2, 3, 2, 1, 0, 1]);
  expect(frameOrder(4, 'bounce')).toEqual([0, 1, 2, 3, 2, 1]);
  expect(frameOrder(4, 'once')).toEqual([0, 1, 2, 3]);
  expect([gifLoop('forever'), gifLoop('bounce'), gifLoop('once'), gifLoop(3)]).toEqual([0, 0, false, 2]);
  const doc = parse(LIFT.replace('fps: 8\n', 'fps: 8\nloop: bounce\n'));
  const frames = animFrames(doc);
  expect(frames.pages).toHaveLength(24 + 22);
  expect(frames.loop).toBe('bounce');
  expect(frames.pages[25].svg).toBe(frames.pages[21].svg);
});

test('the animated SVG repeats as the loop says', () => {
  expect(animPage(readAnim(parse(LIFT))).svg).toContain('repeatCount="indefinite"');
  const thrice = animPage(readAnim(parse(LIFT.replace('fps: 8\n', 'fps: 8\nloop: 3\n')))).svg;
  expect(thrice).toContain('repeatCount="3" fill="freeze"');
  const bounce = animPage(readAnim(parse(LIFT.replace('fps: 8\n', 'fps: 8\nloop: bounce\n')))).svg;
  // 23 frames forward and 23 back at 8 a second is 5.75 s, with keys at 0, 23 and 46 of 46.
  expect(bounce).toContain('dur="5.75s" repeatCount="indefinite"');
  expect(bounce).toContain('keyTimes="0;0.5;1"');
  // A still shows the end state for all loops.
  expect(animPage(readAnim(parse(LIFT.replace('fps: 8\n', 'fps: 8\nloop: bounce\n'))), true).svg).toContain('repeatCount="1" fill="freeze"');
});

test('depth sets the drawing order and dims far shapes, but does not scale them', () => {
  const v = readAnim(parse(LIFT));
  // Shape 1 comes forward (z 0 to 80), so at the end it is drawn last.
  expect(drawOrder(v, 0)).toEqual([0, 1]);
  const back = readAnim(parse(LIFT.replace('23,200,-200,80,1,-30,d', '23,200,-200,-200,1,-30,d').replace('0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i', '0 | 0,0,0,50,1,0')));
  expect(drawOrder(back, 23)).toEqual([1, 0]);
  expect(transformOf(v.shapes[1], v.shapes, { ...restKey(0), z: 200 })).toContain('scale(1 1)');
  expect(depthDim(0)).toBe(1);
  expect(depthDim(120)).toBe(1);
  expect(depthDim(-200)).toBe(0.67);
  expect(frameSvg(back, 23)).toContain('opacity="0.67"');
});

test('a turn about the vertical axis is drawn by scaling the width', () => {
  expect(keysOf('3,0,0,0,1,0,,u120', 24)).toEqual([{ t: 3, dx: 0, dy: 0, z: 0, s: 1, r: 0, fx: '', u: 120 }]);
  expect(keysOf('3,0,0,0,1,0,d,p0:0/100:50,u-45', 24)[0]).toMatchObject({ fx: 'd', pts: [0, 0, 100, 50], u: -45 });
  const doc = after(LIFT, (d) => withKeys(d, [{ i: 1, key: { ...restKey(12), u: 180 } }]));
  expect(keysTable(doc)).toContain('12,0,0,0,1,0,,u180');
  expect(write(parse(doc))).toBe(doc);
  const v = readAnim(parse(doc));
  expect(stateAt(v, 1, 6).u).toBe(90);
  expect(turnScale(0)).toBe(1);
  expect(turnScale(90)).toBe(0);
  expect(turnScale(180)).toBe(-1);
  expect(turnScale(60)).toBeCloseTo(0.5);
  expect(transformOf(v.shapes[1], v.shapes, { ...restKey(0), u: 180 })).toContain('scale(-1 1)');
  expect(transformOf(v.shapes[1], v.shapes, { ...restKey(0), u: 60, s: 2 })).toContain('scale(1 2)');
  // The animated SVG samples a turning shape at all frames.
  expect(animPage(v).svg.split('keyTimes="').at(-1)!.split('"')[0].split(';')).toHaveLength(24);
});

test('frames can be duplicated, deleted and moved without changing the others', () => {
  /**
   * Checks that each frame of the new motion shows the old frame src[n], to within a pixel, because keys are whole
   * numbers.
   */
  const shows = (text: string, ops: (doc: Doc) => Op[], src: number[]) => {
    const was = readAnim(parse(text));
    const now = readAnim(parse(after(text, ops)));
    expect(now.frames).toBe(src.length);
    src.forEach((from, n) =>
      now.shapes.forEach((_, i) => {
        const [a, b] = [stateAt(now, i, n), stateAt(was, i, from)];
        for (const k of ['dx', 'dy', 'z', 'r'] as const) expect(Math.abs(a[k] - b[k]), `frame ${n} (was ${from}), shape ${i}, ${k}`).toBeLessThanOrEqual(1);
        expect(Math.abs(a.s - b.s)).toBeLessThanOrEqual(0.1);
        expect(a.fx).toBe(b.fx);
      }),
    );
  };
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
  shows(LIFT, (d) => duplicateFrame(d, 5), [...range(6), 5, ...range(18).map((i) => i + 6)]);
  shows(LIFT, (d) => duplicateFrame(d, 23), [...range(24), 23]);
  shows(
    LIFT,
    (d) => removeFrame(d, 0),
    range(23).map((i) => i + 1),
  );
  shows(LIFT, (d) => removeFrame(d, 10), [...range(10), ...range(13).map((i) => i + 11)]);
  shows(LIFT, (d) => removeFrame(d, 23), range(23));
  shows(LIFT, (d) => moveFrame(d, 5, 1), [...range(5), 6, 5, ...range(17).map((i) => i + 7)]);
  shows(LIFT, (d) => moveFrame(d, 23, -1), [...range(22), 23, 22]);
  // The last frame duplicated: its keys are copied and nothing else is written.
  expect(keysTable(after(LIFT, (d) => duplicateFrame(d, 23)))).toBe(
    'Shape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i; 24,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d; 24,200,-200,80,1,-30,d\n',
  );
  expect(after(LIFT, (d) => duplicateFrame(d, 23))).toMatch(/^---\nframes: 25\n/);
  // Past the ends and at the limits of the length, nothing happens.
  expect(moveFrame(parse(LIFT), 0, -1)).toEqual([]);
  expect(moveFrame(parse(LIFT), 23, 1)).toEqual([]);
  expect(removeFrame(parse(LIFT.replace('frames: 24', 'frames: 2').replace(/; 23,/g, '; 1,')), 0)).toEqual([]);
  expect(duplicateFrame(parse(LIFT.replace('frames: 24', 'frames: 120')), 3)).toEqual([]);
  // A drawing that does not move: only the length changes.
  expect(after(LIFT.replace(/\nShape \| Keys[\s\S]*$/, ''), (d) => removeFrame(d, 3))).toMatch(/^---\nframes: 23\nfps: 8\n---\nKind/);
});
