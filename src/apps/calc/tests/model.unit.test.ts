// The Calculator's model under Node, with no DOM: the hand-written parser, the tape, the second engine (mathjs, for
// units, big numbers and algebra), reading plain text, the commands' ops, and the pages and text.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import fc from 'fast-check';
import { afterEach, expect, test } from 'vitest';
import { applyAll, invertAll, parse, write, type Op } from '../../../doc/index.ts';
import def from '../def.ts';
import { engine } from '../math.ts';
import {
  addLine,
  clearTape,
  dropLine,
  evaluate,
  isNote,
  live,
  moveLines,
  pastedLines,
  plot,
  readCalc,
  removeLine,
  replaceLines,
  result,
  setEngine,
  setLine,
  setMode,
  shown,
  tape,
  tidy,
  type CalcView,
} from '../model.ts';
import { calcPage, graphPage, tapePage, tapeText } from '../view.ts';
import { templates } from '../templates.ts';

afterEach(() => setEngine(null));

const run = (text: string, ops: (v: CalcView) => Op[]) => {
  const doc = parse(text);
  const made = ops(readCalc(doc));
  const out = applyAll(doc, made);
  // The inverse of each command's ops restores the document.
  expect(applyAll(out, invertAll(doc, made))).toEqual(doc);
  return { ops: made, text: write(out) };
};

test('the parser handles precedence, powers, functions, implied products and percent', () => {
  expect(evaluate('2+3*4')).toBe(14);
  expect(evaluate('(2+3)*4')).toBe(20);
  expect(evaluate('2^3^2')).toBe(512);
  expect(evaluate('sqrt(16)+5!')).toBe(124);
  expect(evaluate('2x', 3)).toBe(6);
  expect(evaluate('3sin(0)+2(1+1)')).toBe(4);
  expect(evaluate('10%')).toBe(0.1);
  expect(evaluate('8 ÷ 2 × 3 − 1')).toBe(11);
  expect(evaluate('-2^2')).toBe(-4);
  expect(evaluate('2^-1')).toBe(0.5);
  expect(evaluate('(-2)^2')).toBe(4);
  expect(evaluate('total', NaN, { total: 7 })).toBe(7);
  for (const bad of ['2+', 'alert(1)', 'foo', '', '(1', '1)']) expect(evaluate(bad)).toBeNaN();
  expect(shown(1 / 3)).toBe('0.3333333333');
  expect(shown(-2)).toBe('−2');
  expect(shown(1e15)).toBe('1e+15');
  expect(shown(Infinity)).toBe('∞');
  expect(shown(NaN)).toBe('');
  expect(plot('x^2', -1, 1, 2).map((p) => p && p[1])).toEqual([1, 0, 1]);
  expect(plot('1/x', -1, 1, 2)[1]).toBeNull();
});

test('adding or subtracting a percentage takes it of the value before', () => {
  const on = (s: string) => evaluate(s);
  expect(['80 + 20%', '80 - 20%', '80 + 20% + 10%', '(50+30) - 20%', '2*40 + 20%', '-80 + 20%'].map(on)).toEqual([96, 64, 105.6, 64, 96, -96]);
  // Percentages alone add up. One that is multiplied, or in its own brackets, is a number.
  expect(['5% + 3%', '100*5%', '80 + 20%*10', '80 + (20%)', '1000*(1+5%)', '200/5%'].map(on)).toEqual([0.08, 5, 82, 80.2, 1050, 4000]);
  expect(['20% of 80', '20% off 80', '5 + 20% of 80', '1/4 of 80', '20% off $1,200 + 8%'].map(on)).toEqual([16, 64, 21, 20, 1036.8]);
  expect(['$1,250.50 + 1', '3 x 4', '=3+4', 'max(1,200)', '1,234,567'].map(on)).toEqual([1251.5, 12, 7, 200, 1234567]);
  // A name set to a percentage holds a plain number.
  expect(evaluate('80 + tip', NaN, { tip: 0.2 })).toBe(80.2);
  // On a graph, x is the variable and not a multiplication sign.
  expect(evaluate('2 x (3+1)', 5)).toBe(40);
  expect(tape(['cost of tea = 3', 'cost_of_tea * 2']).results).toEqual([3, 6]);
});

test('property: a sum with a percentage equals the sum worked out in the test', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 9999 }), fc.integer({ min: 0, max: 200 }), fc.integer({ min: 1, max: 99 }), (a, p, b) => {
      expect(evaluate(`${a} + ${p}%`)).toBeCloseTo(a * (1 + p / 100), 6);
      expect(evaluate(`${a} − ${p}%`)).toBeCloseTo(a * (1 - p / 100), 6);
      expect(evaluate(`${b} + ${a} × ${p}%`)).toBeCloseTo(b + (a * p) / 100, 6);
      expect(evaluate(`${p}% off ${a}`)).toBeCloseTo(evaluate(`${a} - ${p}%`), 6);
      expect(evaluate(`${p}% of ${a}`) + evaluate(`${p}% off ${a}`)).toBeCloseTo(a, 6);
    }),
  );
});

test('reads units as people write them, and gives a reason when there is no answer', () => {
  setEngine(engine);
  const text = (s: string) => result(s).text;
  expect(['72 f to c', '72°F in °C', '-40 degrees C to fahrenheit', '5 km to miles', '90 min to hours', '5 hrs to min', '1 h 20 min to min'].map(text)).toEqual([
    '22.22222222 celsius',
    '22.22222222 celsius',
    '−40 fahrenheit',
    '3.106855961 miles',
    '1.5 hours',
    '300 minutes',
    '80 minutes',
  ]);
  expect(['5 ft 3 in to cm', '6 lb 4 oz to g', '100 sq ft to m^2', '10 in to cm', '50 cm + 10%', 'min(3 cm, 4 cm)'].map(text)).toEqual([
    '160.02 cm',
    '2834.952313 g',
    '9.290304 m^2',
    '25.4 cm',
    '55 cm',
    '3 cm',
  ]);
  const why = (s: string) => {
    const r = result(s);
    expect([r.text, r.number], s).toEqual(['', NaN]);
    return r.word ? `${r.why} ${r.word}` : r.why;
  };
  expect(['foo+1', 'foo(3)', '3 inch to cmm', '5 kg to m', '5 cm + 3', '5 +', '(3', '20% off', '1/0', '0 ÷ 0', 'log(0)', 'sin 30'].map(why)).toEqual([
    'unknown foo',
    'unknown foo',
    'unknown cmm',
    'units',
    'units',
    'unfinished',
    'unfinished',
    'unfinished',
    'zero',
    'zero',
    undefined,
    undefined,
  ]);
  // Numbers too large for a double still work.
  expect(text('171! / 2')).toBe('6.205090351e+308');
});

test('round goes by the number as written in tens, a half away from zero, as in the sheet', () => {
  expect(['round(1.005, 2)', 'round(2.675, 2)', 'round(-2.5)', 'round(1250, -2)', 'round(3.7)'].map((s) => evaluate(s))).toEqual([1.01, 2.68, -3, 1300, 4]);
});

test('percentages with a sign alone add up', () => {
  expect(['-5% + 3%', '-5% - 3%', '+5% + 3%', '80 + -20%'].map((s) => evaluate(s))).toEqual([-0.05 + 0.03, -0.08, 0.08, 64]);
});

test('no line can fill the memory, hold the page or change the engine', () => {
  setEngine(engine);
  const why = (s: string) => {
    const r = result(s);
    expect([r.text, r.number], s).toEqual(['', NaN]);
    return r.word ? `${r.why} ${r.word}` : r.why;
  };
  // Functions over matrices, words and settings are not a calculator's.
  expect(['zeros(100000,100000)', 'ones(9)', 'identity(1e5)', 'zeros', 'concat("a", "b")', 'config({"number": "number"})', 'format(2, 1e9)'].map(why)).toEqual([
    'unknown zeros',
    'unknown ones',
    'unknown identity',
    'unknown zeros',
    'unknown concat',
    'unknown config',
    'unknown format',
  ]);
  expect(['simplify("zeros(100000,100000)")', 'derivative("zeros(9)*x", "x")'].map(why)).toEqual(['unknown zeros', 'unknown zeros']);
  // Nor are lists, ranges, functions of one's own or several lines in one.
  for (const s of ['[1, 2]', '1:1e9', '{a: 1}', '1 == 1; f(n) = n < 1 ? 1 : f(n - 1) + f(n - 1); f(60)', '"a"[1]']) expect(why(s), s).toBeUndefined();
  const nested = (n: number): string => (n ? `derivative(${nested(n - 1)}, "x")` : '"x^x^x"');
  expect(['sinh(1e9)', 'cosh(1e9) m', '171! + tanh(1e9)', nested(6), `simplify("${Array(300).fill('x').join('+')}")`, `derivative("${Array(90).fill('x').join('^')}", "x")`].map(why)).toEqual(
    Array(6).fill('large'),
  );
  // What is left still works, a name may be a function's that is not here, and later lines are sound.
  expect(tape(['size = 3 cm', 'size * 2', 'config({"number": "number"})', '171! / 2', '5 cm > 3 cm ? 1 : 2', 'max(1 m, 20 cm)', 'sinh(800)']).texts).toEqual([
    '3 cm',
    '6 cm',
    '',
    '6.205090351e+308',
    '1',
    '1 m',
    '1.363187286e+347',
  ]);
});

test('names and ans carry to later lines, and a bad line gives nothing', () => {
  expect(tape(['a = 12', 'a * 3', 'ans + 1', 'unit price = 2.5', 'unit_price * a', 'nope']).results).toEqual([12, 36, 37, 2.5, 30, NaN]);
  // The names of functions and constants cannot be reassigned.
  expect(tape(['sin = 2', 'sin(0)']).results[1]).toBe(0);
  expect(tape(['pi = 3', 'pi']).results[1]).toBeCloseTo(Math.PI);
  // The entry line's answer: "b = …" gives the value of the right-hand side.
  expect(live('a * 2', ['a = 21'], 'calc')).toBe('42');
  expect(live('b = a + 1', ['a = 21'], 'calc')).toBe('22');
  expect(live('x^2', [], 'graph')).toBe('1');
  expect(live('  ', [], 'calc')).toBe('');
  // A line that only the second engine can read has no answer without it.
  expect(tape(['3 inch to cm']).texts).toEqual(['']);
});

test('the second engine does units, big numbers and algebra, and runs no code', () => {
  setEngine(engine);
  const texts = (lines: string[]) => tape(lines).texts;
  expect(texts(['3 inch to cm', '60 mph in km/h', '2 cups + 3 tbsp', '100 celsius to fahrenheit', '5 km / 2 h to mph'])).toEqual([
    '7.62 cm',
    '96.56064 km / h',
    '2.190203878 cups',
    '212 fahrenheit',
    '1.553427981 mph',
  ]);
  expect(texts(['171!', '2^100', '0.1 + 0.2'])).toEqual(['1.24101807e+309', '1.267651e+30', '0.3']);
  expect(texts(['derivative("x^2 + 3x", "x")', 'simplify("2x + 3x")'])).toEqual(['2 * x + 3', '5 * x']);
  // A name can hold a quantity with a unit. Plain numbers still use the hand-written parser.
  const t = tape(['a = 12', 'a * 3', 'ans + 1', 'w = 3 inch', 'w to cm', 'w * 2', 'nope']);
  expect(t.results.slice(0, 3)).toEqual([12, 36, 37]);
  expect(t.texts).toEqual(['12', '36', '37', '3 inch', '7.62 cm', '6 inch', '']);
  expect(t.results[3]).toBeNaN();
  expect(t.names.a).toBe(12);
  expect('w' in t.names).toBe(false);
  // ln is natural and log is base ten, as on the keys. π works.
  expect(texts(['ln(e) m', 'log(100) m', '2π m'])).toEqual(['1 m', '2 m', '6.283185307 m']);
  expect(result('alert(1) m').text).toBe('');
  expect(result('import("x")').text).toBe('');
});

test('mathjs has no eval or Function constructor in any of its files', () => {
  const root = dirname(createRequire(import.meta.url).resolve('mathjs/package.json'));
  const files = readdirSync(join(root, 'lib/esm'), { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.js'));
  expect(files.length).toBeGreaterThan(300);
  for (const f of files) expect(/\bnew\s+Function\s*\(|\beval\s*\(|\bFunction\s*\(\s*['"`]/.test(readFileSync(join(root, 'lib/esm', f), 'utf8')), f).toBe(false);
  // The version is pinned exactly, so that each upgrade is reviewed first.
  expect(JSON.parse(readFileSync(join(import.meta.dirname, '../../../../package.json'), 'utf8')).dependencies.mathjs).toMatch(/^\d+\.\d+\.\d+$/);
});

test('the tape is one paragraph with a line each, and the mode is in the head', () => {
  expect(readCalc(parse(''))).toEqual({ mode: 'calc', lines: [], at: -1, loose: false });
  expect(readCalc(parse('2+2\na = 3\n'))).toEqual({ mode: 'calc', lines: ['2+2', 'a = 3'], at: 0, loose: false });
  expect(readCalc(parse('---\nmode: graph\n---\nsin(x)\n'))).toEqual({ mode: 'graph', lines: ['sin(x)'], at: 0, loose: false });
  // Signs that Markdown would read as marks are read as signs. They are written escaped and read back the same.
  const typed = readCalc(parse('2*3*4\n'));
  expect(typed.lines).toEqual(['2*3*4']);
  expect(typed.loose).toBe(true);
});

test('tidy turns plain text into a tape in one edit, and leaves a tape alone', () => {
  const fix = (text: string) => {
    const doc = parse(text);
    return write(applyAll(doc, tidy(doc)));
  };
  // A list, results after the sums (dropped, while a name is kept), and a heading for the title.
  expect(fix('# Sums\n\n- 2+2 = 4\n- a = 12\n- a*2 = 24\n')).toBe('---\ntitle: Sums\n---\n2+2\na = 12\na*2\n');
  // If all lines are "y = …" it is a graph.
  expect(fix('- y = sin(x)\n- y = x^2\n')).toBe('---\nmode: graph\n---\nsin(x)\nx^2\n');
  // The old money modes: their inputs become names on the tape and the mode is removed.
  expect(fix('---\nmode: mortgage\n---\n- price = 400000\n- rate = 6.5\n')).toBe('price = 400000\nrate = 6.5\n');
  // Marks are read as signs, and the canonical text escapes them.
  expect(fix('2*3*4\n')).toBe('2\\*3\\*4\n');
  expect(readCalc(parse('2\\*3\\*4\n'))).toEqual({ mode: 'calc', lines: ['2*3*4'], at: 0, loose: false });
  // A line that Markdown would read as a list or a heading stays text.
  const odd = run('', (v) => addLine(v, '- 3'));
  expect(odd.text).toBe('\\- 3\n');
  expect(readCalc(parse(odd.text)).lines).toEqual(['- 3']);
  for (const tpl of ['2+2\n', '---\nmode: graph\n---\nx^2\n', '']) expect(tidy(parse(tpl))).toEqual([]);
});

test('commands on lines are text ops, and changing the mode is a head op', () => {
  // The first line creates the tape's paragraph.
  expect(run('', (v) => addLine(v, ' 2 + 2 '))).toEqual({ ops: [{ op: 'splice', at: 0, n: 0, blocks: [{ k: 'p', runs: [{ t: '2 + 2' }] }] }], text: '2 + 2\n' });
  // Later lines are inserted at its end.
  expect(run('2+2\n', (v) => addLine(v, 'ans*3'))).toEqual({ ops: [{ op: 'text', at: 0, from: 3, to: 3, runs: [{ t: '\nans*3' }] }], text: '2+2\nans*3\n' });
  expect(run('2+2\n', (v) => addLine(v, '  '))).toEqual({ ops: [], text: '2+2\n' });
  // On a graph, a curve that is already there is not added again.
  expect(run('---\nmode: graph\n---\nsin(x)\n', (v) => addLine(v, 'sin(x)')).ops).toEqual([]);
  // A line edited in place.
  expect(run('a = 1\na + 1\na * 10\n', (v) => setLine(v, 1, 'a + 2'))).toEqual({ ops: [{ op: 'text', at: 0, from: 6, to: 11, runs: [{ t: 'a + 2' }] }], text: 'a = 1\na + 2\na * 10\n' });
  expect(run('a = 1\n', (v) => setLine(v, 0, 'a = 1')).ops).toEqual([]);
  // A deleted line takes the line break after it, or before it if it is last. An emptied line is deleted.
  expect(run('one\ntwo\nthree\n', (v) => removeLine(v, 0)).text).toBe('two\nthree\n');
  expect(run('one\ntwo\nthree\n', (v) => removeLine(v, 1)).text).toBe('one\nthree\n');
  expect(run('one\ntwo\nthree\n', (v) => removeLine(v, 2))).toEqual({ ops: [{ op: 'text', at: 0, from: 7, to: 13, runs: [] }], text: 'one\ntwo\n' });
  expect(run('one\ntwo\n', (v) => setLine(v, 1, ' ')).text).toBe('one\n');
  // Deleting the last line or clearing the tape removes the paragraph. The title stays.
  expect(run('---\ntitle: Sums\n---\nonly\n', (v) => removeLine(v, 0))).toEqual({ ops: [{ op: 'splice', at: 0, n: 1, blocks: [] }], text: '---\ntitle: Sums\n---\n' });
  expect(run('a\nb\n', clearTape).text).toBe('');
  expect(run('', clearTape).ops).toEqual([]);
  // Changing the mode writes the head and clears the tape, because its lines mean something else in the other mode.
  expect(run('2+2\n', (v) => setMode(v, 'graph'))).toEqual({
    ops: [
      { op: 'head', key: 'mode', value: 'graph' },
      { op: 'splice', at: 0, n: 1, blocks: [] },
    ],
    text: '---\nmode: graph\n---\n',
  });
  expect(run('---\nmode: graph\n---\n', (v) => setMode(v, 'calc')).text).toBe('');
  expect(run('2+2\n', (v) => setMode(v, 'calc')).ops).toEqual([]);
});

test('replacing, moving, dragging or duplicating lines is one text op', () => {
  // Only the replaced lines are written.
  expect(run('a\nb\nc\n', (v) => replaceLines(v, 1, 2, ['x', ' y ']))).toEqual({ ops: [{ op: 'text', at: 0, from: 2, to: 3, runs: [{ t: 'x\ny' }] }], text: 'a\nx\ny\nc\n' });
  // Insertion (a duplicate, or a paste with no selection) at the start, the middle and the end. Empty lines are
  // dropped.
  expect(run('a\nb\n', (v) => replaceLines(v, 1, 1, ['a', ''])).text).toBe('a\na\nb\n');
  expect(run('a\nb\n', (v) => replaceLines(v, 0, 0, ['z'])).text).toBe('z\na\nb\n');
  expect(run('a\nb\n', (v) => replaceLines(v, 2, 2, ['c', 'd'])).text).toBe('a\nb\nc\nd\n');
  expect(run('', (v) => replaceLines(v, 0, 0, ['1+1', '2+2'])).text).toBe('1+1\n2+2\n');
  // Deletion in the middle, at the end, and of all lines.
  expect(run('a\nb\nc\nd\n', (v) => replaceLines(v, 1, 3, [])).text).toBe('a\nd\n');
  expect(run('a\nb\nc\n', (v) => replaceLines(v, 1, 3, [])).text).toBe('a\n');
  expect(run('---\ntitle: T\n---\na\nb\n', (v) => replaceLines(v, 0, 2, [])).text).toBe('---\ntitle: T\n---\n');
  // Moves up and down by one line, stopping at the ends.
  expect(run('a = 1\na + 1\nb\n', (v) => moveLines(v, 1, 2, -1))).toEqual({ ops: [{ op: 'text', at: 0, from: 0, to: 11, runs: [{ t: 'a + 1\na = 1' }] }], text: 'a + 1\na = 1\nb\n' });
  expect(run('a\nb\nc\nd\n', (v) => moveLines(v, 0, 2, 1)).text).toBe('c\na\nb\nd\n');
  expect(run('a\nb\n', (v) => moveLines(v, 0, 1, -1)).ops).toEqual([]);
  expect(run('a\nb\n', (v) => moveLines(v, 1, 2, 1)).ops).toEqual([]);
  // Dragged by the grip to after another line, in both directions.
  expect(run('a\nb\nc\nd\n', (v) => dropLine(v, 0, 2)).text).toBe('b\nc\na\nd\n');
  expect(run('a\nb\nc\nd\n', (v) => dropLine(v, 3, 0)).text).toBe('a\nd\nb\nc\n');
  expect(run('a\nb\n', (v) => dropLine(v, 1, 0)).ops).toEqual([]);
  // A paste read as tape lines: results after sums are dropped, and on a graph so is "y =".
  expect(pastedLines(parse('2+2 = 4\n\n- a = 12\n').blocks, 'calc')).toEqual(['2+2', 'a = 12']);
  expect(pastedLines(parse('y = x^2\nsin(x)\n').blocks, 'graph')).toEqual(['x^2', 'sin(x)']);
});

test('pages draw the tape with answers, and the graph with its curves', () => {
  const page = tapePage(['a = 6', 'a * 7', 'nope'], 'Sums');
  expect(page.svg).toContain('>Sums<');
  expect(page.svg).toContain('>= 42<');
  expect(page.alt).toBe('a = 6 = 6; a * 7 = 42; nope');
  expect(
    tapePage(
      Array.from({ length: 20 }, (_, i) => String(i)),
      '',
      8,
    ).alt!.split('; '),
  ).toHaveLength(8);
  const g = graphPage(['x from 0 to 4', 'x^2', 'sqrt(x)']);
  expect(g.svg).toContain('y = x^2');
  expect(g.svg).toContain('y = sqrt(x)');
  expect((g.svg.match(/<path /g) ?? []).length).toBe(2);
  expect(g.alt).toBe('y = x^2; y = sqrt(x), x from 0 to 4');
  expect(graphPage([]).svg).toContain('y = …');
  expect(calcPage(parse('---\nmode: graph\n---\nsin(x)\n')).svg).toContain('y = sin(x)');
  expect(tapeText(parse('---\ntitle: Sums\n---\na = 6\na * 7\nnope\n'))).toBe('Sums\n\na = 6 = 6\na * 7 = 42\nnope\n');
  expect(tapeText(parse('---\nmode: graph\n---\nx from 0 to 1\nx^2\n'))).toBe('x from 0 to 1\ny = x^2\n');
  expect(def.id).toBe('calc');
  expect(def.blank()).toBe('');
  expect(def.view(def.blank())).toHaveLength(1);
  expect(def.title(def.retitle('2+2\n', 'Sums'))).toBe('Sums');
  expect(def.retitle('2+2\n', 'Sums')).toBe('---\ntitle: Sums\n---\n2+2\n');
  expect(def.exports!.map((e) => e.ext)).toEqual(['txt']);
});

test('a sentence that ends in punctuation is a note, and a typo is not', () => {
  setEngine(engine);
  expect(isNote('Check every dose with a pharmacist.', '')).toBe(true);
  expect(isNote('Hours on a 24-hour clock:', '')).toBe(true);
  expect(isNote('nope', '')).toBe(false);
  expect(isNote('nope.', '')).toBe(false);
  expect(isNote('3 inch to cmm', '')).toBe(false);
  expect(isNote('Two words.', '2')).toBe(false);
  const lines = ['Arithmetic only: check the label.', 'a = 6', 'a * 7'];
  expect(tape(lines).texts).toEqual(['', '6', '42']);
  const page = tapePage(lines);
  expect(page.svg).toContain('Arithmetic only: check the label.');
  expect(page.svg.match(/>= /g)).toHaveLength(2);
});

test('all templates are canonical tapes where each line is an answer or a note', () => {
  setEngine(engine);
  const all = templates();
  expect(all.map((x) => x.id)).toEqual([
    'bill',
    'shopping',
    'tax',
    'percent',
    'kitchen',
    'recipe',
    'units',
    'currency',
    'fuel',
    'paint',
    'zones',
    'pace',
    'bmi',
    'dose',
    'power',
    'loan',
    'savings',
    'break-even',
    'slope',
    'waves',
  ]);
  expect(new Set(all.map((x) => x.name)).size).toBe(all.length);
  // The dose template says that it is arithmetic and not advice.
  expect(all.find((x) => x.id === 'dose')!.doc).toMatch(/Arithmetic only: check every dose with a doctor, a pharmacist or the label\./);
  for (const tpl of all) {
    const doc = parse(tpl.doc);
    expect(write(doc)).toBe(tpl.doc);
    expect(tidy(doc)).toEqual([]);
    const v = readCalc(doc);
    expect(doc.head.title).toBeTruthy();
    expect(tpl.blurb, tpl.id).toBeTruthy();
    expect(tpl.doc, tpl.id).not.toMatch(/lorem|TODO/i);
    if (v.mode === 'calc') {
      const { texts } = tape(v.lines);
      v.lines.forEach((l, i) => expect(texts[i] !== '' || isNote(l, texts[i]), `${tpl.id}: ${l}`).toBe(true));
      // The home page's thumbnail shows the last eight lines under the title.
      expect(calcPage(doc, true).svg, tpl.id).toContain(tpl.doc.match(/title: (.*)/)![1].slice(0, 6));
    } else expect((graphPage(v.lines).svg.match(/<path /g) ?? []).length, tpl.id).toBe(v.lines.length - 1);
  }
  expect(tape(readCalc(parse(all[0].doc)).lines).texts.at(-1)).toBe('43.75833333');
  const answer = (id: string) => tape(readCalc(parse(all.find((x) => x.id === id)!.doc)).lines).texts;
  expect(answer('loan')[3]).toBe('474.0972569');
  expect(answer('recipe')[5]).toBe('1 cup');
  expect(answer('dose')[4]).toBe('8.4375 mL');
  expect(answer('zones')[5]).toBe('1');
  expect(answer('power')[4]).toBe('75.6');
});

test('a line with "=" stays as typed; only an answer written after a sum goes', () => {
  setEngine(engine);
  let doc = parse('');
  const lines = [
    'größe = 12',
    'rent (monthly) = 1200',
    "John's share = rent/3",
    '2nd payment = 400',
    'x = 5',
    'e = 3',
    'tax% = 8',
    'a >= 3',
    '5 + 5 = total',
    '12 * 2 = 24 apples',
    '3 m = 4',
    'größe * 2',
    'цена = 3 inch',
    'цена to cm',
  ];
  for (const line of lines) {
    doc = applyAll(doc, addLine(readCalc(doc), line));
    doc = applyAll(doc, tidy(doc));
  }
  expect(readCalc(doc)).toMatchObject({ lines, loose: false });
  expect(tape(lines).texts).toEqual(['12', '1200', '', '400', '5', '3', '8', '', '10', '24', '4', '24', '3 inch', '7.62 cm']);
  expect(live('größe = 12', [], 'calc')).toBe('12');
  const read = (...ls: string[]) => readCalc(parse(ls.join('\n') + '\n')).lines;
  expect(read('2+2 = 4', 'a = 3 = 3', 'a/9 = 0.33', '3 inch to cm = 7.62 cm', '7 + 1 =', '1+1 = 2 = 2')).toEqual(['2+2', 'a = 3', 'a/9', '3 inch to cm', '7 + 1', '1+1']);
});

test('a line of digits, a large factorial and a tape of 2,000 names take no time', () => {
  setEngine(engine);
  const start = performance.now();
  for (const s of ['1'.repeat(3000), '1+' + '1'.repeat(3000), '1'.repeat(3000) + '% off']) result(s);
  for (const s of ['20000000!', '20000000! m', '9^9^9', '9^9^9^9', '(1/3)^1e9 m']) expect(result(s), s).toEqual({ number: NaN, text: '', value: NaN, why: 'large' });
  expect(result('10000!').text).toBe('2.846259681e+35659');
  live(
    'n1999 + 1',
    Array.from({ length: 2000 }, (_, i) => `n${i} = ${i}`),
    'calc',
  );
  // It took more than ten seconds.
  expect(performance.now() - start).toBeLessThan(1000);
});

test('a second argument counts, and numbers with a space between them are not joined', () => {
  const on = (s: string) => evaluate(s);
  expect(['round(2.567, 2)', 'round(2.567)', 'log(8,2)', 'log(100)', '5 1/2', '-5 1/2', '3 * 2 1/2', '1 234', '1 234 567 + 1'].map(on)).toEqual([2.57, 3, 3, 2, 5.5, -5.5, 7.5, 1234, 1234568]);
  expect(['12 34', '1 23', '5 3/2', '3/4 1/2', '1.5 2', 'sqrt(16, 2)'].map(on)).toEqual([NaN, NaN, NaN, NaN, NaN, NaN]);
  setEngine(engine);
  expect(result('12 34')).toMatchObject({ text: '', why: 'unknown', word: '34' });
  expect(['2 1/2 inch to cm', 'floor(2.567, 1)', 'max(1,2,3)', 'log(8,2) m'].map((s) => result(s).text)).toEqual(['6.35 cm', '2.5', '3', '3 m']);
});
