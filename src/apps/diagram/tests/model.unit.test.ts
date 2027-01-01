// The Diagram's model and view under Node: how each kind is read and drawn, what a tap on each shape edits, and the
// commands as ops. The ops of each command must give canonical text, and their inverse must restore the document.
import { readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { pageSvg, textWidth } from '../../../kit/draw/draw.ts';
import { applyAll, invertAll, parse, write, type Block, type Doc, type Op, type Run } from '../../../doc/index.ts';
import { iconOf, labelLines, readDrawing } from '../../draw/model.ts';
import def from '../def.ts';
import { register, setLanguage } from '../../../kit/core/i18n.ts';
import {
  charsOf,
  childOf,
  commitDraft,
  connect,
  dropIn,
  dropOn,
  duplicateThing,
  edgesOf,
  follow,
  partFor,
  wordsInto,
  wordsOn,
  type Which,
  kindOf,
  lineOf,
  linesOf,
  demoteThing,
  moveAcross,
  placeStep,
  setShape,
  shapeOf,
  stepName,
  moveItem,
  moveThing,
  promoteThing,
  newThing,
  nextThing,
  pasteThings,
  removeThing,
  rename,
  setEdge,
  setKind,
  linesDrawn,
  thingBlocks,
  tidy,
  withIcon,
  newLaneName,
  type Hit,
} from '../model.ts';
import { templates } from '../templates.ts';
import { diagramPage, era, lanesOf, layout, moment, places, regionAt, toDrawing, vennOf, type DShape } from '../view.ts';

const doc = (kind: string, body: string): Doc => parse(`---\nkind: ${kind}\n---\n${body}`);
const newThingAt = (_d: Doc, x: { at: number; block: { depth: number; runs: Run[] } }) => [x.at, x.block.depth, x.block.runs.map((r) => r.t).join('')];
const regionsOf = (d: ReturnType<typeof layout>) => d.shapes.filter((s) => s.region !== undefined).map((s) => s.region);
/**
 * Applies the ops and returns the text, after checking that it is canonical and that the inverse restores the document.
 */
function run(d: Doc, ops: Op[]): string {
  const after = applyAll(d, ops);
  const text = write(after);
  expect(write(parse(text))).toBe(text);
  expect(applyAll(after, invertAll(d, ops))).toStrictEqual(d);
  return text.replace(/^---\n(?:.*\n)*?---\n/, '');
}
const old = (app: string) => (JSON.parse(readFileSync(joinPath(import.meta.dirname, '../../../../test/doc/corpus/apps', `${app}.json`), 'utf8')) as { docs: { text: string }[] }).docs[0].text;
const count = (d: Doc) => {
  const s = layout(d).shapes;
  // A tree's line to a parent can also be tapped, but it is a branch and is not counted here.
  const thing = (x: DShape) => x.hit && !(x.hit.k === 'edge' && x.hit.branch);
  return { things: s.filter((x) => x.k !== 'k' && x.k !== 'j').length, joins: s.filter((x) => x.k === 'k' || x.k === 'j').length, hits: s.filter(thing).length };
};

describe('reading', () => {
  test('the kind comes from the head, and defaults to a mind map', () => {
    expect(kindOf(parse('- a\n'))).toBe('mind');
    expect(kindOf(doc('lanes', '- a: b\n'))).toBe('lanes');
    expect(kindOf(doc('Venn', '- a\n'))).toBe('venn');
    expect(kindOf(doc('pie', '- a\n'))).toBe('mind');
  });
  test('a line is split into a key, its words and its items, with their offsets', () => {
    const l = linesOf(doc('seating', '- :star: Top table: Jo, **Sam**, Maria\n'))[0];
    expect(l.key).toMatchObject({ from: 0, words: 'Top table', icon: 'star' });
    expect(l.items.map((p) => p.words)).toEqual(['Jo', 'Sam', 'Maria']);
    expect(l.chars.slice(l.items[1].from, l.items[1].to)).toBe('Sam');
    const plain = linesOf(doc('mind', '- Just words, no key\n'))[0];
    expect(plain.key).toBeNull();
    expect(plain.words.words).toBe('Just words, no key');
    // "10:30" is not a key: a key ends at a colon and a space.
    expect(linesOf(doc('timeline', '- 10:30: Coffee\n'))[0].key?.words).toBe('10:30');
  });
});

describe('the eight kinds drawn', () => {
  test("each kind's example in the corpus draws the expected shapes", () => {
    expect(count(doc('org', old('org')))).toEqual({ things: 6, joins: 6, hits: 7 });
    expect(count(doc('mind', old('mind')))).toEqual({ things: 9, joins: 8, hits: 9 });
    expect(count(doc('family', old('family')))).toEqual({ things: 6, joins: 5, hits: 6 });
    // Four lanes (a band and a name each), six steps, and five arrows (a line and a head each).
    expect(count(doc('lanes', old('lanes')))).toEqual({ things: 24, joins: 0, hits: 10 });
    // When presented, a lane appears with its first step and an arrow with the step it leads to. The lanes of "order to
    // doorstep" are Customer, Store, Store, Warehouse, Carrier, Carrier, Customer. After the first step 3 shapes show
    // (band, name, box), after the second 8 (a new lane, an arrow and its head, a box), then 11 (an arrow, its head and
    // a box), 16, 21, 24 and 27, which is all of them.
    const order = doc(
      'lanes',
      '- Customer: Places an order\n- Store: Checks the stock\n- Store: In stock?\n- Warehouse: Picks and packs it\n- Carrier: Picks up the package\n- Carrier: Delivers it\n- Customer: Signs for it\n',
    );
    expect(layout(order).steps).toEqual([3, 8, 11, 16, 21, 24, 27]);
    expect(layout(order).shapes).toHaveLength(27);
    expect(def.steps!(write(order))).toBe(7);
    // The page at step n draws only that many shapes. The names of the first two lanes appear at steps one and two, the
    // third lane's at step four.
    const at = (n: number) => diagramPage(order, n).svg;
    expect(at(0)).not.toContain('Customer');
    expect(at(1)).toContain('Customer');
    expect(at(1)).not.toContain('Store');
    expect(at(2)).toContain('Store');
    expect(at(2)).toContain('Checks the stock');
    expect(at(2)).not.toContain('In stock');
    expect(at(3)).toContain('In stock');
    expect(at(3)).not.toContain('Warehouse');
    expect(at(4)).toContain('Warehouse');
    expect(at(7)).toBe(at(Infinity));
    // An axis, eight dots and their boxes, and one era.
    expect(count(doc('timeline', old('timeline')))).toEqual({ things: 18, joins: 8, hits: 9 });
    // Three circles, three names, eight items.
    expect(count(doc('venn', old('venn')))).toEqual({ things: 15, joins: 0, hits: 12 });
    expect(count(doc('seating', old('seating')))).toEqual({ things: 18, joins: 0, hits: 18 });
    expect(count(doc('net', old('net')))).toEqual({ things: 6, joins: 5, hits: 11 });
  });
  test('all templates draw something, with tappable items and alternative text', () => {
    for (const tpl of templates()) {
      const d = parse(tpl.doc);
      const page = diagramPage(d);
      expect(page.svg.length).toBeGreaterThan(20);
      expect(page.alt).toBeTruthy();
      if (tpl.id === kindOf(d)) {
        expect(layout(d).shapes).toEqual([]);
        continue;
      }
      expect(layout(d).shapes.filter((s) => s.hit).length, tpl.id).toBeGreaterThan(2);
    }
    // Each kind starts with its blank page, and template ids are unique.
    const ids = templates().map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !id.includes('-'))).toEqual(['mind', 'org', 'family', 'lanes', 'timeline', 'venn', 'seating', 'net']);
  });
  test('blank pages are named by their kind, with the mind map first', () => {
    const all = templates();
    for (const x of all) expect(x.name, x.id).not.toMatch(/blank/i);
    expect(all[0]).toMatchObject({ id: 'mind', name: 'Mind map', blurb: 'An empty mind map to start from.' });
    expect(kindOf(parse(all[0].doc))).toBe(kindOf(parse(def.blank())));
    const blanks = all.filter((x) => !x.id.includes('-'));
    expect(blanks.map((x) => x.name)).toEqual(['Mind map', 'Org chart', 'Family tree', 'Swimlanes', 'Timeline', 'Venn', 'Seating chart', 'Network']);
    expect(def.blankInTemplates).toBe(true);
  });
  test('each kind has at least three real templates with a title and a blurb', () => {
    const real = templates().filter((x) => x.id.includes('-'));
    expect(real.length).toBeGreaterThanOrEqual(24);
    for (const k of ['mind', 'org', 'family', 'lanes', 'timeline', 'venn', 'seating', 'net']) expect(real.filter((x) => x.id.startsWith(`${k}-`)).length, k).toBeGreaterThanOrEqual(3);
    // Each is in its kind's group, after the blank page.
    const ids = templates().map((x) => x.id);
    for (const x of real) expect(ids.indexOf(x.id), x.id).toBeGreaterThan(ids.indexOf(x.id.split('-')[0]));
    expect(new Set(real.map((x) => x.name)).size).toBe(real.length);
    for (const x of real) {
      const d = parse(x.doc);
      expect(kindOf(d), x.id).toBe(x.id.split('-')[0]);
      expect(d.head.title, x.id).toBeTruthy();
      expect(x.blurb.length, x.id).toBeGreaterThan(20);
      expect(x.doc, x.id).not.toMatch(/[Ll]orem|ipsum|TODO|TBD|xxx/);
      for (const [y] of x.doc.matchAll(/\b20[2-9]\d\b/g)) expect(+y, x.id).toBeLessThanOrEqual(2027);
      // Its thumbnail for the home page has something on it.
      const [small] = def.view(x.doc, { small: true });
      expect(small.svg.length, x.id).toBeGreaterThan(500);
    }
    // Together the templates use icons, joins, decisions, eras, three sets and two-set overlaps.
    const all = real.map((x) => x.doc).join('\n');
    expect(all).toMatch(/:plane:/);
    expect(real.filter((x) => /^~ /m.test(x.doc)).length).toBeGreaterThanOrEqual(10);
    expect(all).toMatch(/\?\n/);
    expect(all).toMatch(/ – /);
    expect(all).toMatch(/& .* & /);
  });
  test('a network item is wide enough for its icon and its name', () => {
    const d = doc('net', '- Television :film:\n- Router\n\n~ Router -- Television\n');
    const [tv, router] = layout(d).shapes;
    expect(tv.text).toBe(':film Television');
    // Its width covers the icon (24), the name and the padding (30), and it is wider than the item with no icon.
    expect(tv.w - 24 - 30).toBeGreaterThanOrEqual(textWidth('Television', 14));
    expect(tv.w).toBeGreaterThan(router.w + 24);
  });
  test('the definition has one page, SVG export and a hand-off to Draw', async () => {
    const tpl = templates().find((x) => x.id === 'org-company')!;
    expect(def.view(tpl.doc)).toHaveLength(1);
    expect(def.view('')).toHaveLength(1);
    const svg = await def.exports![0].build(tpl.doc, { def, title: '', link: '' });
    expect(new TextDecoder().decode(svg as Uint8Array)).toMatch(/^<\?xml[\s\S]*<svg[\s\S]*Ada Diaz/);
    expect(def.title(tpl.doc)).toBe('Who reports to whom');
    expect(def.title(def.retitle(tpl.doc, 'People'))).toBe('People');
  });
  test('Open in Draw writes the same shapes, one to a row, snapped to the grid', () => {
    const d = parse(templates().find((x) => x.id === 'net-webapp')!.doc);
    const drawing = readDrawing(parse(toDrawing(d)));
    expect(drawing.shapes).toHaveLength(layout(d).shapes.length);
    expect(drawing.shapes.filter((s) => s.k === 'k')).toHaveLength(4);
    expect(write(parse(toDrawing(d)))).toBe(toDrawing(d));
  });
  test('a timeline spaces years to scale and draws a span as an era', () => {
    expect(moment('1969')).toBe(1969);
    expect(moment('44 BC')).toBe(-44);
    expect(Number.isNaN(moment('Soon'))).toBe(true);
    expect(era('1990–1999')).toEqual([1990, 1999]);
    expect(era('1999')).toBeNull();
    const xs = places(['1900', '1901', '2000']);
    expect(xs[2] - xs[1]).toBeGreaterThan(xs[1] - xs[0]);
  });
  test('a tap is located in its lane, or in the sets around it', () => {
    const lanes = layout(doc('lanes', old('lanes')));
    const band = lanes.shapes.find((s) => s.region === 'Sales')!;
    expect(regionAt(lanes, band.x + band.w - 4, band.y + 4)).toBe('Sales');
    const venn = layout(doc('venn', '- Fast: a\n- Cheap: b\n'));
    const [a, b] = venn.shapes.filter((s) => s.region);
    expect(regionAt(venn, a.x + 30, a.y + a.h / 2)).toBe('Fast');
    expect(regionAt(venn, (a.x + a.w + b.x) / 2, a.y + a.h / 2)).toBe('Fast & Cheap');
    expect(regionAt(venn, 1, 1)).toBeUndefined();
  });
});

describe('commands as ops', () => {
  test('a new item is a draft until its first words are typed', () => {
    const d = doc('org', '- Ada | CEO\n  - Ben | CTO\n');
    const draft = newThing(d);
    expect(draft).toMatchObject({ at: 2, n: 0, block: { depth: 1 } });
    expect(run(d, commitDraft(draft, { ...draft.block, runs: [{ t: 'Cy | CFO' }] }))).toBe('- Ada | CEO\n  - Ben | CTO\n  - Cy | CFO\n');
    // An empty document: a root.
    expect(newThing(doc('mind', ''))).toMatchObject({ at: 0, block: { depth: 0, runs: [] } });
    // A step in a lane starts with the lane's name and goes last, so that no step moves. A new table gets the next
    // number.
    expect(charsOf(newThing(doc('lanes', '- Sales: Calls\n- Shop: Sells\n'), 'Sales').block.runs)).toBe('Sales: ');
    expect(newThing(doc('lanes', '- Sales: Calls\n- Shop: Sells\n'), 'Sales').at).toBe(2);
    expect(charsOf(newThing(doc('seating', '- Top table: Jo\n')).block.runs)).toBe('Table 2: ');
    // A table's suggested name is selected without its ": ", so the first letter typed replaces only the name.
    expect(newThing(doc('seating', '- Top table: Jo\n')).sel).toEqual([0, 7]);
    expect(newThing(doc('seating', '')).sel).toEqual([0, 9]);
  });
  test('a new lane or table has a localized name with the next free number', async () => {
    register('de', readFileSync(joinPath(import.meta.dirname, '../../../i18n/de.ftl'), 'utf8'));
    await setLanguage('de');
    try {
      expect(newLaneName(['Kasse'])).toBe('Bahn 2');
      expect(newLaneName(['Kasse', 'bahn 2'])).toBe('Bahn 3');
      expect(charsOf(newThing(doc('seating', '- Ehrentisch: Jo\n')).block.runs)).toBe('Tisch 2: ');
    } finally {
      await setLanguage(null);
    }
  });
  test('adding to a list appends a comma to the line, then the typed words', () => {
    const d = doc('venn', '- Fast: sprinting\n- Cheap: walking\n');
    const draft = newThing(d, 'Fast');
    expect(draft).toMatchObject({ at: 0, n: 1 });
    expect(charsOf(draft.block.runs)).toBe('Fast: sprinting, ');
    expect(run(d, commitDraft(draft, { ...draft.block, runs: [{ t: 'Fast: sprinting, espresso' }] }))).toBe('- Fast: sprinting, espresso\n- Cheap: walking\n');
    // An overlap with no line yet gets a new line.
    expect(charsOf(newThing(d, 'Fast & Cheap').block.runs)).toBe('Fast & Cheap: ');
    // The same sets in another order are the same overlap.
    expect(newThing(doc('venn', '- A: x\n- B: y\n- A & B: z\n'), 'B & A')).toMatchObject({ at: 2, n: 1 });
  });
  test('Enter adds a branch to a root, a sibling to a branch, a step to a lane', () => {
    const d = doc('mind', '- Root\n  - A\n    - A1\n  - B\n');
    expect(nextThing(d, { k: 'line', at: 0, part: 'all' })).toMatchObject({ at: 4, block: { depth: 1 } });
    expect(nextThing(d, { k: 'line', at: 1, part: 'all' })).toMatchObject({ at: 3, block: { depth: 1 } });
    expect(childOf(d, 1)).toMatchObject({ at: 3, block: { depth: 2 } });
    const lanes = doc('lanes', '- Sales: Calls\n- Shop: Sells\n');
    const next = nextThing(lanes, { k: 'line', at: 0, part: 'words' })!;
    expect([next.at, charsOf(next.block.runs)]).toEqual([1, 'Sales: ']);
  });
  test('deleting an item keeps its children and removes its connections', () => {
    const org = doc('org', '- Ada\n  - Ben\n    - Cy\n- Eve\n\n~ Ben -- Eve: advises\n');
    expect(run(org, removeThing(org, { k: 'line', at: 1, part: 'all' }))).toBe('- Ada\n  - Cy\n- Eve\n');
    const seats = doc('seating', '- Top table: Jo, Sam, Maria\n');
    expect(run(seats, removeThing(seats, { k: 'line', at: 0, part: 1 }))).toBe('- Top table: Jo, Maria\n');
    expect(run(seats, removeThing(seats, { k: 'line', at: 0, part: 2 }))).toBe('- Top table: Jo, Sam\n');
    expect(run(seats, removeThing(seats, { k: 'line', at: 0, part: 'key' }))).toBe('');
    const lanes = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(run(lanes, removeThing(lanes, { k: 'lane', name: 'sales' }))).toBe('- Shop: Sells\n');
    const net = doc('net', '- Cache\n\n~ API -> Cache\n~ API -> Database\n');
    expect(run(net, removeThing(net, { k: 'line', at: 0, part: 'all' }))).toBe('~ API -> Database\n');
    expect(run(net, removeThing(net, { k: 'node', name: 'API' }))).toBe('- Cache\n');
    expect(run(net, removeThing(net, { k: 'edge', at: 2 }))).toBe('- Cache\n\n~ API -> Cache\n');
  });
  test('in a diagram that is no tree, what was under a deleted item also moves out one level', () => {
    // Text pasted or written by a program can have levels in any kind.
    for (const kind of ['timeline', 'venn', 'seating', 'net']) {
      const d = doc(kind, '- Plan\n  - One\n    - Deep\n  - Two\n\n~ One -> Plan\n');
      expect(run(d, removeThing(d, { k: 'line', at: 0, part: 'all' })), kind).toBe(`- One\n  - Deep\n- Two\n${kind === 'net' ? '' : '\n~ One -> Plan\n'}`);
    }
    const lanes = doc('lanes', '- Sales: Calls\n  - Shop: Sells\n  - Sales: Writes\n    - Shop: Packs\n');
    expect(run(lanes, removeThing(lanes, { k: 'lane', name: 'Sales' }))).toBe('- Shop: Sells\n- Shop: Packs\n');
  });
  test('dragging nests an item in a tree and moves a guest between tables', () => {
    const tree = doc('mind', '- Root\n  - A\n  - B\n    - B1\n');
    expect(run(tree, dropOn(tree, { k: 'line', at: 2, part: 'all' }, { k: 'line', at: 1, part: 'all' }))).toBe('- Root\n  - A\n    - B\n      - B1\n');
    // A step is placed by where it is dropped (placeStep), not after the step it lands on.
    const lanes = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(dropOn(lanes, { k: 'line', at: 0, part: 'words' }, { k: 'line', at: 1, part: 'words' })).toEqual([]);
    expect(dropIn(lanes, { k: 'line', at: 2, part: 'words' }, 'Shop')).toEqual([]);
    const time = doc('timeline', '- 1: a\n- 2: b\n- 3: c\n');
    expect(run(time, dropOn(time, { k: 'line', at: 2, part: 'all' }, { k: 'line', at: 0, part: 'all' }))).toBe('- 1: a\n- 3: c\n- 2: b\n');
    const seats = doc('seating', '- Top: Jo, Sam\n- Two: Ann, Bob\n');
    expect(run(seats, dropOn(seats, { k: 'line', at: 0, part: 1 }, { k: 'line', at: 1, part: 0 }))).toBe('- Top: Jo\n- Two: Ann, Sam, Bob\n');
    expect(run(seats, dropOn(seats, { k: 'line', at: 0, part: 0 }, { k: 'line', at: 1, part: 'key' }))).toBe('- Top: Sam\n- Two: Ann, Bob, Jo\n');
    // Within one table: a seat further on.
    expect(run(seats, moveItem(seats, 1, 0, 1, 1))).toBe('- Top: Jo, Sam\n- Two: Bob, Ann\n');
    // To a table with no guests.
    const empty = doc('seating', '- Top: Jo, Sam\n- Two:\n');
    expect(run(empty, moveItem(empty, 0, 0, 1))).toBe('- Top: Sam\n- Two: Jo\n');
  });
  test('dropping a step changes only its own lane and place', () => {
    const at = (d: Doc, i: number, lane: string, slot: number) => run(d, placeStep(d, i, lane, slot));
    const three = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    // Another lane, another place, both at once, and the end.
    expect(at(three, 2, 'Shop', 2)).toBe('- Sales: Calls\n- Shop: Sells\n- Shop: Closes\n');
    expect(at(three, 2, 'Sales', 0)).toBe('- Sales: Closes\n- Sales: Calls\n- Shop: Sells\n');
    expect(at(three, 0, 'Shop', 2)).toBe('- Sales:\n- Shop:\n- Shop: Sells\n- Sales: Closes\n- Shop: Calls\n');
    expect(at(three, 1, 'Shop', 1)).toBe('- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(placeStep(three, 1, 'Shop', 1)).toEqual([]);
    // A step that names no lane belongs to the lane of the step before it. It is given its lane's name when a move
    // would change that.
    const follows = doc('lanes', '- Sales: Calls\n- Closes\n- Shop: Sells\n');
    expect(at(follows, 0, 'Shop', 0)).toBe('- Sales:\n- Shop:\n- Shop: Calls\n- Sales: Closes\n- Shop: Sells\n');
    expect(at(follows, 2, 'Shop', 1)).toBe('- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    // An unnamed lane, as in a blank swimlane or one made from a mind map, becomes "Lane 1" once a step would follow
    // another lane's.
    const one = doc('lanes', '- Asks\n- Answers\n- Thanks\n');
    expect(at(one, 1, 'Lane 2', 1)).toBe('- Lane 1: Asks\n- Lane 2: Answers\n- Lane 1: Thanks\n');
    expect(at(one, 2, 'Lane 2', 2)).toBe('- Asks\n- Answers\n- Lane 2: Thanks\n');
    expect(at(one, 2, '', 0)).toBe('- Thanks\n- Asks\n- Answers\n');
    // The lanes keep their order and a new one goes to the bottom. If a step would make another lane come first, the
    // lanes are listed in order at the top. Here four steps: the fourth goes into Lane 2, then the second into Lane 3.
    const four = doc('lanes', '- One\n- Two\n- Three\n- Lane 2: Four\n');
    const placed = applyAll(four, placeStep(four, 1, 'Lane 3', 1));
    expect(write(placed).split('---\n')[2]).toBe('- Lane 1:\n- Lane 2:\n- Lane 3:\n- Lane 1: One\n- Lane 3: Two\n- Lane 1: Three\n- Lane 2: Four\n');
    expect(lanesOf(placed).lanes).toEqual(['Lane 1', 'Lane 2', 'Lane 3']);
    // Later moves keep those lines and add no more.
    const again = applyAll(placed, placeStep(placed, 6, 'Lane 3', 0));
    expect(lanesOf(again).lanes).toEqual(['Lane 1', 'Lane 2', 'Lane 3']);
    expect(write(again).split('---\n')[2]).toMatch(/^- Lane 1:\n- Lane 2:\n- Lane 3:\n- Lane 3: Four\n/);
    // Deleting a step, or moving it up or down, leaves the other steps' lanes and the order of the lanes as they were.
    const kept = doc('lanes', '- Sales: Calls\n- Closes\n- Shop: Sells\n');
    expect(run(kept, removeThing(kept, { k: 'line', at: 0, part: 'words' }))).toBe('- Sales: Closes\n- Shop: Sells\n');
    const shuffled = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(lanesOf(applyAll(shuffled, removeThing(shuffled, { k: 'line', at: 0, part: 'words' }))).lanes).toEqual(['Sales', 'Shop']);
    const down = moveThing(shuffled, { k: 'line', at: 0, part: 'words' }, 1)!;
    expect(lanesOf(applyAll(shuffled, down.ops)).lanes).toEqual(['Sales', 'Shop']);
    expect(write(applyAll(shuffled, down.ops)).split('---\n')[2]).toMatch(/- Shop: Sells\n- Sales: Calls\n- Sales: Closes\n$/);
    // Mod+Alt+Right goes to the next lane and keeps the step's place.
    expect(run(three, moveAcross(three, { k: 'line', at: 0, part: 'words' }, 1)!.ops)).toBe('- Sales:\n- Shop:\n- Shop: Calls\n- Shop: Sells\n- Sales: Closes\n');
  });
  test('a tap in a lane adds its step last, and only the editor shows a band for a new lane', () => {
    const one = doc('lanes', '- Asks\n- Answers\n');
    expect(regionsOf(layout(one, true))).toEqual(['', 'Lane 2']);
    expect(regionsOf(layout(one))).toEqual(['']);
    expect(regionsOf(layout(doc('lanes', '- Sales: Calls\n- Lane 3: Sells\n'), true))).toEqual(['Sales', 'Lane 3', 'Lane 4']);
    expect(newThing(one, '')).toMatchObject({ at: 2, block: { runs: [] } });
    // An unnamed lane is named first when another follows it, so that the last step stays in it.
    const two = doc('lanes', '- Asks\n- Lane 2: Answers\n');
    const d = newThing(two, '');
    expect(d.at).toBe(2);
    expect(run(two, commitDraft(d, { ...d.block, runs: [...d.block.runs, { t: 'Thanks' }] }))).toBe('- Lane 1: Asks\n- Lane 2: Answers\n- Lane 1: Thanks\n');
  });
  test("swimlanes branch by connections with right angles, and a step's shape shows its role", () => {
    const hospital = doc(
      'lanes',
      '- Patient:\n- NP:\n- Nurse:\n- Doctor:\n- EHR:\n- Patient: Arrives at hospital\n- NP: Triage\n- EHR: Retrieve patient record\n- NP: Doctor needed?\n- NP: Treat patient\n- Nurse: Prepare patient\n- Doctor: Treat patient\n- EHR: Update patient record\n- Nurse: Instruct patient\n- Nurse: Discharge\n- Patient: Leaves hospital\n\n' +
        '~ Triage <-> Retrieve patient record\n~ Doctor needed? -> NP: Treat patient: No\n~ Doctor needed? -> Prepare patient: Yes\n~ NP: Treat patient -> Instruct patient\n~ Doctor: Treat patient -> Instruct patient\n~ Doctor: Treat patient <-> Update patient record\n',
    );
    const d = layout(hospital);
    const box = (words: string, n = 0) => d.shapes.filter((x) => x.hit?.k === 'line' && x.text === words)[n];
    // The start and the end are pills, a question is a hexagon, and the rest are boxes.
    expect(['Arrives at hospital', 'Doctor needed?', 'Triage', 'Retrieve patient record', 'Leaves hospital'].map((w) => box(w).k)).toEqual(['o', 'h', 'r', 'r', 'o']);
    // All lines are horizontal or vertical: each pair of points shares an x or a y.
    const lines = d.shapes.filter((x) => x.k === 'w');
    const points = (x: (typeof lines)[number]) => Array.from({ length: x.pts!.length / 2 }, (_, i) => [x.x + (x.pts![2 * i] / 100) * x.w, x.y + (x.pts![2 * i + 1] / 100) * x.h]);
    const aslant = lines.flatMap((l) => points(l).filter((p, i, ps) => i > 0 && Math.abs(p[0] - ps[i - 1][0]) > 0.6 && Math.abs(p[1] - ps[i - 1][1]) > 0.6));
    expect(aslant).toEqual([]);
    // The flow is arrives → triage → decision, prepare → treat (doctor), instruct → discharge → leaves. The look-up of
    // the record is beside its step. A branch leads where its connection says, and a step with a connection out of it
    // leads nowhere else.
    const flowLines = lines.filter((x) => !x.hit);
    expect(flowLines).toHaveLength(5);
    expect(lines.filter((x) => x.hit?.k === 'edge')).toHaveLength(6);
    expect(d.shapes.filter((x) => x.k === 't' && x.hit?.k === 'edge').map((x) => x.text)).toEqual(['No', 'Yes']);
    // A step is named by its words, plus its lane when two steps have the same words. Join writes names in that form.
    const all = linesOf(hospital);
    const triage = all.find((l) => l.words.words === 'Triage')!;
    expect(stepName(all, triage)).toBe('Triage');
    expect(all.filter((l) => l.words.words === 'Treat patient').map((l) => stepName(all, l))).toEqual(['NP: Treat patient', 'Doctor: Treat patient']);
    // Deleting a step removes its connections, and renaming it updates them.
    const at = all.find((l) => l.words.words === 'Prepare patient')!.at;
    expect(write(applyAll(hospital, removeThing(hospital, { k: 'line', at, part: 'words' })))).not.toContain('Prepare patient');
    const later = applyAll(hospital, [{ op: 'text', at, from: 'Nurse: '.length, to: 'Nurse: Prepare patient'.length, runs: [{ t: 'Prep' }] }]);
    expect(write(applyAll(later, follow(hospital, later, at)))).toContain('~ Doctor needed? -> Prep: Yes');
    expect(connect(doc('lanes', '- a\n- b\n'), 'a', 'b')).toEqual([{ op: 'splice', at: 2, n: 0, blocks: [{ k: 'edge', from: 'a', to: 'b', dir: '->' }] }]);
  });
  test('nested swimlane steps branch and rejoin at the next step on the margin', () => {
    const d = doc('lanes', '- Desk: Ready?\n  - Desk: Ship it\n  - Lab: Fix it\n    - Lab: Test it\n- Desk: Done\n- Desk: Archive\n');
    const pic = layout(d);
    const boxes = pic.shapes.filter((x) => x.hit?.k === 'line');
    const at = (x: number, y: number) => boxes.find((b) => x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1)?.text;
    const end = (x: DShape, i: number) => at(x.x + (x.pts![i] / 100) * x.w, x.y + (x.pts![i + 1] / 100) * x.h);
    const flow = pic.shapes.filter((x) => x.k === 'w').map((x) => `${end(x, 0)} → ${end(x, x.pts!.length - 2)}`);
    expect(flow).toEqual(['Ready? → Ship it', 'Ready? → Fix it', 'Fix it → Test it', 'Ship it → Done', 'Test it → Done', 'Done → Archive']);
    // A dragged step takes its branches with it, and gets the depth of the step it is dropped before.
    expect(run(d, placeStep(d, 2, 'Lab', 3))).toBe('- Desk: Ready?\n  - Desk: Ship it\n- Desk: Done\n- Lab: Fix it\n  - Lab: Test it\n- Desk: Archive\n');
    // Enter adds the next step after its branches, at its depth. Add a branch adds one under it, in its lane.
    expect(newThingAt(d, nextThing(d, { k: 'line', at: 0, part: 'words' })!)).toEqual([4, 0, 'Desk: ']);
    expect(newThingAt(d, childOf(d, 2))).toEqual([4, 2, 'Lab: ']);
    // When a step is deleted, its branches move up a level into its place.
    expect(run(d, removeThing(d, { k: 'line', at: 2, part: 'words' }))).toBe('- Desk: Ready?\n  - Desk: Ship it\n  - Lab: Test it\n- Desk: Done\n- Desk: Archive\n');
    // Tab and Shift+Tab work on all steps that have one before them.
    expect(run(d, demoteThing(d, { k: 'line', at: 4, part: 'words' })!.ops)).toContain('- Lab: Test it\n  - Desk: Done\n');
    expect(run(d, promoteThing(d, { k: 'line', at: 2, part: 'words' })!.ops)).toContain('  - Desk: Ship it\n- Lab: Fix it\n  - Lab: Test it\n');
  });
  test('parallel branches share columns, and the step where they rejoin follows the longest', () => {
    const hospital = doc(
      'lanes',
      '- Patient: Arrives\n- NP: Triage\n- EHR: Retrieve record\n- NP: Doctor needed?\n  - NP: Treat\n  - Nurse: Prepare\n    - Doctor: Treat patient\n      - EHR: Update record\n- Nurse: Instruct\n- Patient: Leaves\n\n' +
        '~ Triage <-> Retrieve record\n~ Doctor: Treat patient <-> Update record\n',
    );
    const d = layout(hospital);
    const boxes = d.shapes.filter((x) => x.hit?.k === 'line');
    const x0 = boxes[0].x;
    expect(boxes.map((b) => `${Math.round((b.x - x0) / 176)} ${b.text}`)).toEqual([
      '0 Arrives',
      '1 Triage',
      '1 Retrieve record',
      '2 Doctor needed?',
      '3 Treat',
      '3 Prepare',
      '4 Treat patient',
      '4 Update record',
      '5 Instruct',
      '6 Leaves',
    ]);
    // A look-up in its step's column is connected by a straight vertical line.
    const look = d.shapes.find((x) => x.k === 'w' && x.hit?.k === 'edge' && !x.hit.branch)!;
    expect(look.pts).toEqual([0, 0, 0, 100]);
    // Two steps of one lane cannot share a column, so the later one moves on.
    const two = layout(doc('lanes', '- Desk: Ask?\n  - Desk: Yes\n  - Desk: No\n- Desk: Done\n')).shapes.filter((x) => x.hit?.k === 'line');
    expect(two.map((b) => Math.round((b.x - two[0].x) / 176))).toEqual([0, 1, 2, 3]);
  });
  test('swimlanes turned into a mind map keep the flow, the connections and the lanes', () => {
    const lanes = doc(
      'lanes',
      '- Patient:\n- NP:\n- EHR:\n- Patient: Arrives\n- NP: Triage\n- EHR: Record\n- NP: Ready?\n  - NP: Treat\n  - NP: Wait\n- Patient: Leaves\n\n~ Triage <-> Record\n~ Ready? -> Wait: No\n',
    );
    const mind = applyAll(lanes, setKind(lanes, 'mind'));
    // Lines to parents have the arrows the Outliner writes: both ways for a look-up, and with a branch's words.
    expect(write(mind)).toBe(
      '---\nkind: mind\nlanes: Patient, NP, EHR\n---\n- Patient: Arrives\n  - NP: Triage {.from}\n    - EHR: Record {.both}\n    - NP: Ready? {.from}\n      - NP: Treat {.from}\n      - NP: Wait {.from label=No}\n        - Patient: Leaves {.from}\n\n~ NP: Treat -> Patient: Leaves\n',
    );
    // The mind map draws an arrow and the words on each line.
    const lines = layout(mind).shapes.filter((x) => x.hit?.k === 'edge' && x.hit.branch);
    expect(lines.every((x) => x.k === 'k')).toBe(true);
    expect(lines.map((x) => x.text).filter(Boolean)).toEqual(['No']);
    // All connections are drawn. Changed back to swimlanes, the lanes and the flow are the same.
    expect(new Set(layout(mind).shapes.flatMap((x) => (x.hit?.k === 'edge' && !x.hit.branch ? [x.hit.at] : []))).size).toBe(edgesOf(mind).length);
    const back = applyAll(mind, setKind(mind, 'lanes'));
    expect(lanesOf(back).lanes).toEqual(['Patient', 'NP', 'EHR']);
    expect(back.head.lanes).toBeUndefined();
    // Other changes of kind only change the kind.
    expect(setKind(mind, 'org')).toEqual([{ op: 'head', key: 'kind', value: 'org' }]);
  });
  test('converting between swimlanes and a tree and back loses no line or lane', () => {
    const rng = (seed: number) => () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
    /**
     * Steps nested up to two deep, some without a lane, some branches with words or a reversed arrow, and all kinds of
     * connections.
     */
    const lanes = (seed: number) => {
      const r = rng(seed);
      const n = 2 + Math.floor(r() * 9);
      let depth = 0;
      const steps = Array.from({ length: n }, (_, i) => {
        depth = i ? Math.max(0, Math.min(depth + (r() < 0.3 ? 1 : r() < 0.3 ? -1 : 0), 2)) : 0;
        const cls = depth && r() < 0.3 ? ` {${r() < 0.5 ? '.to ' : ''}label=${pick(r, ['yes', 'no'])}}` : '';
        return `${'  '.repeat(depth)}- ${i && r() < 0.2 ? '' : pick(r, ['Desk', 'Lab', 'Ops']) + ': '}S${i}${r() < 0.2 ? '?' : ''}${cls}`;
      });
      const names = steps.map((x) => x.match(/S\d+\??/)![0]);
      const edges = Array.from({ length: Math.floor(r() * 4) }, () => `~ ${pick(r, names)} ${pick(r, ['->', '<-', '<->'])} ${pick(r, names)}${r() < 0.5 ? ': yes' : ''}`).filter(
        (e) => !/~ (\S+) \S+ \1(:|$)/.test(e),
      );
      return doc('lanes', steps.join('\n') + '\n' + (edges.length ? '\n' + edges.join('\n') + '\n' : ''));
    };
    /**
     * A single tree with all kinds of lines. Separate trees are left out, because swimlanes join them into one flow.
     */
    const tree = (seed: number) => {
      const r = rng(seed * 7 + 3);
      const n = 1 + Math.floor(r() * 9);
      let depth = 0;
      const items = Array.from({ length: n }, (_, i) => {
        depth = i ? Math.max(1, Math.min(depth + (r() < 0.4 ? 1 : r() < 0.3 ? -1 : 0), 3)) : 0;
        const cls = [pick(r, ['.from', '.to', '.both']), r() < 0.3 ? 'label=x' : ''].filter(Boolean).join(' ');
        return `${'  '.repeat(depth)}- T${i}${depth ? ` {${cls}}` : ''}`;
      });
      const edges = Array.from({ length: Math.floor(r() * 3) }, () => `~ T${Math.floor(r() * n)} ${pick(r, ['->', '<-', '<->', '--'])} T${Math.floor(r() * n)}${r() < 0.5 ? ': z' : ''}`).filter(
        (e) => !/~ (\S+) \S+ \1(:|$)/.test(e),
      );
      return doc('mind', items.join('\n') + '\n' + (edges.length ? '\n' + edges.join('\n') + '\n' : ''));
    };
    const to = (d: Doc, k: 'mind' | 'org' | 'family' | 'lanes') => applyAll(d, setKind(d, k));
    const inLanes = (d: Doc) =>
      lanesOf(d)
        .steps.map((x) => `${x.line.words.words} in ${x.lane}`)
        .sort();
    for (let seed = 1; seed <= 300; seed++) {
      const a = lanes(seed);
      for (const k of ['mind', 'org', 'family'] as const) {
        const t = to(a, k);
        const back = to(t, 'lanes');
        expect(linesDrawn(t), `${write(a)}→ ${k}`).toEqual(linesDrawn(a));
        expect(linesDrawn(back), `${write(a)}→ ${k} → lanes`).toEqual(linesDrawn(a));
        expect(inLanes(back)).toEqual(inLanes(a));
        expect(lanesOf(back).lanes, `${write(a)}→ ${k} → lanes`).toEqual(lanesOf(a).lanes);
      }
      const m = tree(seed);
      const l = to(m, 'lanes');
      expect(linesDrawn(l), `${write(m)}→ lanes`).toEqual(linesDrawn(m));
      expect(linesDrawn(to(l, 'mind')), `${write(m)}→ lanes → mind`).toEqual(linesDrawn(m));
    }
    // The rules for lines between steps: a loop back adds a line and removes none; a step may have any number of lines
    // into it; a step with a connection to a later step goes there instead of to the next; a line that is also a
    // connection is drawn once; a look-up has no branches.
    const drawn = (body: string) => linesDrawn(doc('lanes', body)).map((x) => x.replace(/desk /g, ''));
    expect(drawn('- Desk: Arrives\n- Desk: Triage\n- Desk: Leaves\n\n~ Leaves -> Triage: again\n')).toEqual(['arrives -> triage: ', 'leaves -> triage: again', 'triage -> leaves: ']);
    expect(drawn('- Desk: A\n- Desk: B\n- Desk: C\n- Desk: D\n\n~ A -> C\n')).toEqual(['a -> c: ', 'b -> c: ', 'c -> d: ']);
    expect(drawn('- Desk: A\n- Desk: B\n\n~ A -> B: go\n')).toEqual(['a -> b: go']);
    expect(drawn('- Desk: A\n- Desk: B\n  - Desk: C\n- Desk: D\n\n~ A <-> B\n')).toEqual(['a <-> b: ', 'b -> c: ', 'c -> d: ']);
    expect(drawn('- Desk: A\n- Desk: B\n- Desk: C\n\n~ A <-> B\n')).toEqual(['a -> c: ', 'a <-> b: ']);
    // A step that loops back keeps both the flow and the connection back. A look-up stays one, and a branch keeps its
    // words.
    const loop = doc('lanes', '- Desk: Ask?\n  - Desk: Fix\n- Desk: Ship\n\n~ Ship -> Fix: again\n');
    expect(linesDrawn(loop)).toEqual(['desk ask? -> desk fix: ', 'desk fix -> desk ship: ', 'desk ship -> desk fix: again']);
    expect(linesDrawn(to(loop, 'mind'))).toEqual(linesDrawn(loop));
    expect(linesDrawn(to(to(loop, 'mind'), 'lanes'))).toEqual(linesDrawn(loop));
  });
  test("a class on an item's line sets its shape, in kinds that draw boxes", () => {
    const mind = doc('mind', '- Plan {.ellipse}\n  - Ask {.diamond}\n  - Do\n');
    const kinds = (d: Doc) => layout(d).shapes.flatMap((x) => (x.hit?.k === 'line' ? [x.k] : []));
    expect(kinds(mind)).toEqual(['e', 'd', 'o']);
    expect(shapeOf(mind, 1)).toBe('diamond');
    expect(run(mind, setShape(mind, 2, 'note'))).toBe('- Plan {.ellipse}\n  - Ask {.diamond}\n  - Do {.note}\n');
    expect(run(mind, setShape(mind, 0, null))).toBe('- Plan\n  - Ask {.diamond}\n  - Do\n');
    expect(setShape(mind, 1, 'diamond')).toEqual([]);
    // Other classes are kept. A timeline draws dots, so a shape class changes nothing there.
    const kept = doc('lanes', '- Desk: Ready? {.big .hexagon}\n');
    expect(run(kept, setShape(kept, 0, 'rectangle'))).toBe('- Desk: Ready? {.big .rectangle}\n');
    const time = doc('timeline', '- 1990: a {.diamond}\n');
    expect(layout(time).shapes.some((x) => x.k === 'd')).toBe(false);
  });
  test('an item dropped where circles cross goes to that overlap', () => {
    const d = doc('venn', '- Fast: toast, noodles\n- Cheap: walking\n');
    expect(run(d, dropIn(d, { k: 'line', at: 0, part: 1 }, 'Fast & Cheap'))).toBe('- Fast: toast\n- Cheap: walking\n- Fast & Cheap: noodles\n');
    expect(run(d, dropIn(d, { k: 'line', at: 0, part: 0 }, 'Cheap'))).toBe('- Fast: noodles\n- Cheap: walking, toast\n');
  });
  test('a connection is made once and never to the same item', () => {
    const net = doc('net', '- Web\n- API\n');
    expect(run(net, connect(net, 'Web', 'API'))).toBe('- Web\n- API\n\n~ Web -> API\n');
    expect(connect(net, 'Web', 'web')).toEqual([]);
    const joined = applyAll(net, connect(net, 'Web', 'API'));
    expect(connect(joined, 'API', 'Web')).toEqual([]);
    expect(run(joined, setEdge(joined, 2, { label: 'asks', dir: '--' }))).toBe('- Web\n- API\n\n~ Web -- API: asks\n');
    expect(run(net, dropOn(net, { k: 'line', at: 0, part: 'all' }, { k: 'line', at: 1, part: 'all' }))).toBe('- Web\n- API\n\n~ Web -> API\n');
    // An org chart's connection is a dotted line. It names the person and leaves out the role on the second line.
    const org = doc('org', '- Ada | CEO\n- Ben | CTO\n');
    expect(run(org, connect(org, linesOf(org)[0].all.words, 'Ben\nCTO'))).toBe('- Ada | CEO\n- Ben | CTO\n\n~ Ada -- Ben\n');
  });
  test('renaming updates the connections, overlaps and steps that use the name', () => {
    const org = doc('org', '- Ada | CEO\n- Ben | CTO\n\n~ Ada -- Ben: advises\n');
    const typed: Op[] = [{ op: 'text', at: 0, from: 0, to: 3, runs: [{ t: 'Adah' }] }];
    const after = applyAll(org, typed);
    expect(run(org, [...typed, ...follow(org, after, 0)])).toBe('- Adah | CEO\n- Ben | CTO\n\n~ Adah -- Ben: advises\n');
    // A change of role is not a rename.
    const role = applyAll(org, [{ op: 'text', at: 0, from: 6, to: 9, runs: [{ t: 'Boss' }] }]);
    expect(follow(org, role, 0)).toEqual([]);
    const venn = doc('venn', '- Fast: a\n- Cheap: b\n- Fast & Cheap: c\n');
    const renamed = applyAll(venn, [{ op: 'text', at: 0, from: 0, to: 4, runs: [{ t: 'Quick' }] }]);
    expect(write(applyAll(renamed, follow(venn, renamed, 0)))).toContain('- Quick & Cheap: c');
    const lanes = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(run(lanes, rename(lanes, { k: 'lane', name: 'Sales' }, 'Sales', 'Selling'))).toBe('- Selling: Calls\n- Shop: Sells\n- Selling: Closes\n');
    const net = doc('net', '~ API -> DB\n');
    expect(run(net, rename(net, { k: 'node', name: 'DB' }, 'DB', 'Database'))).toBe('~ API -> Database\n');
    expect(run(net, rename(net, { k: 'edge', at: 0 }, '', 'queries'))).toBe('~ API -> DB: queries\n');
  });
  test('an icon goes before the words and replaces the old one', () => {
    const d = doc('seating', '- Top: Jo, Sam\n');
    const hit: Hit = { k: 'line', at: 0, part: 1 };
    const once = applyAll(d, withIcon(d, hit, 'star'));
    expect(write(once)).toContain('- Top: Jo, :star: Sam');
    expect(run(once, withIcon(once, hit, 'heart'))).toBe('- Top: Jo, :heart: Sam\n');
    expect(run(once, withIcon(once, hit, ''))).toBe('- Top: Jo, Sam\n');
    expect(layout(once).shapes.find((s) => s.text.includes('Sam'))!.text).toBe(':star Sam');
  });
  test('deletes leave no empty items, and the kind is a single head op', () => {
    const d = doc('seating', '- Top: Jo, , Sam, \n');
    expect(run(d, tidy(d, 0))).toBe('- Top: Jo, Sam\n');
    expect(tidy(doc('seating', '- Top: Jo, Sam\n'), 0)).toEqual([]);
    expect(tidy(doc('mind', '- a, , b\n'), 0)).toEqual([]);
    const m = parse('- a\n');
    expect(setKind(m, 'org')).toEqual([{ op: 'head', key: 'kind', value: 'org' }]);
    expect(setKind(doc('org', '- a\n'), 'org')).toEqual([]);
  });
  test('a line parsed again after its text ops has the right parts', () => {
    const d = doc('lanes', '- Sales: Calls\n');
    const l = lineOf(applyAll(d, [{ op: 'text', at: 0, from: 7, to: 12, runs: [{ t: 'Rings' }] }]).blocks[0] as never, 0);
    expect([l.key!.words, l.words.words]).toEqual(['Sales', 'Rings']);
  });
});

describe('whole items: copy, paste, duplicate, move', () => {
  test("copying an item gives its line, with its children or its lane's steps", () => {
    const t = doc('mind', '- Root\n  - A\n    - A1\n  - B\n');
    expect(write({ head: {}, blocks: thingBlocks(t, { k: 'line', at: 1, part: 'all' }) })).toBe('- A\n  - A1\n');
    const s = doc('seating', '- Top: Jo, Sam\n');
    expect(write({ head: {}, blocks: thingBlocks(s, { k: 'line', at: 0, part: 1 }) })).toBe('- Sam\n');
    const l = doc('lanes', '- Sales: Calls\n- Shop: Sells\n- Sales: Closes\n');
    expect(thingBlocks(l, { k: 'lane', name: 'sales' })).toHaveLength(2);
    const n = doc('net', '- Web\n\n~ Web -> API\n');
    expect(thingBlocks(n, { k: 'edge', at: 1 })).toEqual([n.blocks[1]]);
    expect(write({ head: {}, blocks: thingBlocks(n, { k: 'node', name: 'API' }) })).toBe('- API\n');
  });
  test('pasting puts an item after the current one, at its level or in its lane', () => {
    const t = doc('mind', '- Root\n  - A\n    - A1\n  - B\n');
    const p = pasteThings(t, { k: 'line', at: 1, part: 'all' }, parse('- X\n  - Y\n').blocks);
    expect(run(t, p.ops)).toBe('- Root\n  - A\n    - A1\n  - X\n    - Y\n  - B\n');
    expect(p.hit).toEqual({ k: 'line', at: 3, part: 'all' });
    expect(run(t, pasteThings(t, { k: 'line', at: 0, part: 'all' }, parse('- X\n').blocks).ops)).toBe('- Root\n  - A\n    - A1\n  - B\n  - X\n');
    expect(run(t, pasteThings(t, null, parse('Words\n').blocks).ops)).toBe('- Root\n  - A\n    - A1\n  - B\n  - Words\n');
    const s = doc('seating', '- Top: Jo, Sam\n- Two:\n');
    const q = pasteThings(s, { k: 'line', at: 0, part: 0 }, parse('- Ann\n').blocks);
    expect(run(s, q.ops)).toBe('- Top: Jo, Ann, Sam\n- Two:\n');
    expect(q.hit).toEqual({ k: 'line', at: 0, part: 1 });
    expect(run(s, pasteThings(s, { k: 'line', at: 1, part: 'key' }, parse('- Ann\n').blocks).ops)).toBe('- Top: Jo, Sam\n- Two: Ann\n');
    const l = doc('lanes', '- Sales: Calls\n- Shop: Sells\n');
    expect(run(l, pasteThings(l, { k: 'line', at: 0, part: 'words' }, parse('- Rings\n').blocks).ops)).toBe('- Sales: Calls\n- Sales: Rings\n- Shop: Sells\n');
    const n = doc('net', '- Web\n- API\n\n~ Web -> API\n');
    expect(pasteThings(n, null, [n.blocks[2]]).ops).toEqual([]);
    expect(run(n, pasteThings(n, null, parse('~ API -> Web\n').blocks).ops)).toBe('- Web\n- API\n\n~ Web -> API\n');
    expect(run(n, pasteThings(n, null, parse('~ API -> DB\n').blocks).ops)).toBe('- Web\n- API\n\n~ Web -> API\n~ API -> DB\n');
  });
  test('a duplicate goes right after the original, and a connection has none', () => {
    const t = doc('org', '- Ada\n  - Ben\n');
    expect(run(t, duplicateThing(t, { k: 'line', at: 1, part: 'all' }).ops)).toBe('- Ada\n  - Ben\n  - Ben\n');
    expect(run(t, duplicateThing(t, { k: 'line', at: 0, part: 'all' }).ops)).toBe('- Ada\n  - Ben\n- Ada\n  - Ben\n');
    const s = doc('seating', '- Top: Jo, Sam\n');
    expect(run(s, duplicateThing(s, { k: 'line', at: 0, part: 0 }).ops)).toBe('- Top: Jo, Jo, Sam\n');
    expect(duplicateThing(doc('net', '~ A -> B\n'), { k: 'edge', at: 0 }).ops).toEqual([]);
    expect(duplicateThing(doc('net', '- A\n'), { k: 'line', at: 0, part: 'all' }).ops).toEqual([]);
  });
  test('an item moves past its neighbor and stops at the ends', () => {
    const t = doc('mind', '- Root\n  - A\n    - A1\n  - B\n');
    const down = moveThing(t, { k: 'line', at: 1, part: 'all' }, 1)!;
    expect(run(t, down.ops)).toBe('- Root\n  - B\n  - A\n    - A1\n');
    expect(down.hit).toEqual({ k: 'line', at: 2, part: 'all' });
    const up = moveThing(t, { k: 'line', at: 3, part: 'all' }, -1)!;
    expect(run(t, up.ops)).toBe('- Root\n  - B\n  - A\n    - A1\n');
    expect(up.hit).toEqual({ k: 'line', at: 1, part: 'all' });
    expect(moveThing(t, { k: 'line', at: 1, part: 'all' }, -1)).toBeNull();
    const s = doc('seating', '- Top: Jo, **Sam**, Cy\n');
    const m = moveThing(s, { k: 'line', at: 0, part: 1 }, -1)!;
    expect(run(s, m.ops)).toBe('- Top: **Sam**, Jo, Cy\n');
    expect(m.hit).toEqual({ k: 'line', at: 0, part: 0 });
    expect(moveThing(s, { k: 'line', at: 0, part: 2 }, 1)).toBeNull();
    const tl = doc('timeline', '- 1990: a\n- 2000: b\n\n~ x -> y\n');
    expect(run(tl, moveThing(tl, { k: 'line', at: 0, part: 'all' }, 1)!.ops)).toBe('- 2000: b\n- 1990: a\n\n~ x -> y\n');
    expect(moveThing(tl, { k: 'line', at: 1, part: 'all' }, 1)).toBeNull();
  });
  test('indent and outdent move a tree item with its children', () => {
    const L = (at: number): Hit => ({ k: 'line', at, part: 'all' });
    const t = doc('mind', '- Root\n  - A\n    - A1\n      - A1a\n        - A1a1\n    - A2\n  - B\n');
    // A leaf becomes the sibling after its parent.
    const leaf = promoteThing(t, L(5))!;
    expect(run(t, leaf.ops)).toBe('- Root\n  - A\n    - A1\n      - A1a\n        - A1a1\n  - A2\n  - B\n');
    expect(leaf.hit).toEqual(L(5));
    const deep = promoteThing(t, L(4))!;
    expect(run(t, deep.ops)).toBe('- Root\n  - A\n    - A1\n      - A1a\n      - A1a1\n    - A2\n  - B\n');
    // An item with children and grandchildren moves out a level with them, to just after its parent's subtree.
    const fam = promoteThing(t, L(2))!;
    expect(run(t, fam.ops)).toBe('- Root\n  - A\n    - A2\n  - A1\n    - A1a\n      - A1a1\n  - B\n');
    expect(fam.hit).toEqual(L(3));
    // A root, or a root's child, cannot move out.
    expect(promoteThing(t, L(0))).toBeNull();
    expect(promoteThing(t, L(1))).toBeNull();
    // Indented, it becomes the last child of the sibling before it, with its own children.
    const under = demoteThing(t, L(6))!;
    expect(run(t, under.ops)).toBe('- Root\n  - A\n    - A1\n      - A1a\n        - A1a1\n    - A2\n    - B\n');
    expect(under.hit).toEqual(L(6));
    const famIn = demoteThing(t, L(5))!;
    expect(run(t, famIn.ops)).toBe('- Root\n  - A\n    - A1\n      - A1a\n        - A1a1\n      - A2\n  - B\n');
    const back = demoteThing(applyAll(t, fam.ops), L(3))!;
    expect(write(applyAll(applyAll(t, fam.ops), back.ops))).toBe(write(parse(`---\nkind: mind\n---\n- Root\n  - A\n    - A2\n    - A1\n      - A1a\n        - A1a1\n  - B\n`)));
    // A first child or a root has no sibling to go under.
    expect(demoteThing(t, L(1))).toBeNull();
    expect(demoteThing(t, L(2))).toBeNull();
    expect(demoteThing(t, L(0))).toBeNull();
    expect(demoteThing(doc('mind', '- One\n- Two\n'), L(1))).toBeNull();
    // The other kinds have no hierarchy.
    expect(promoteThing(doc('lanes', '- Sales: a\n- Sales: b\n'), { k: 'line', at: 1, part: 'words' })).toBeNull();
    expect(demoteThing(doc('net', '- A\n- B\n'), L(1))).toBeNull();
  });
  test("joining a family's couple moves the children, and cross-links still work", () => {
    const L = (at: number): Hit => ({ k: 'line', at, part: 'all' });
    const f = doc('family', '- Anne + Bo | 1790\n  - Ada + Charles | 1815\n    - Byron\n    - Ann\n  - Cy\n');
    expect(run(f, demoteThing(f, L(4))!.ops)).toBe('- Anne + Bo | 1790\n  - Ada + Charles | 1815\n    - Byron\n    - Ann\n    - Cy\n');
    const inF = applyAll(f, demoteThing(f, L(4))!.ops);
    expect(run(inF, demoteThing(inF, L(4))!.ops)).toBe('- Anne + Bo | 1790\n  - Ada + Charles | 1815\n    - Byron\n    - Ann\n      - Cy\n');
    const o = doc('org', '- Ada | CEO\n  - Ben | CTO\n    - Cy | Dev\n      - Di | Intern\n\n~ Di -- Ada: mentor\n');
    const up = promoteThing(o, L(2))!;
    expect(run(o, up.ops)).toBe('- Ada | CEO\n  - Ben | CTO\n  - Cy | Dev\n    - Di | Intern\n\n~ Di -- Ada: mentor\n');
    expect(count(applyAll(o, up.ops))).toEqual(count(o));
    expect(layout(applyAll(o, up.ops)).shapes.some((x) => x.hit?.k === 'edge')).toBe(true);
    const m = doc('mind', '- Idea\n  - A\n    - A1\n  - B\n\n~ A1 -> B\n');
    const out = applyAll(m, promoteThing(m, L(2))!.ops);
    expect(count(out)).toEqual(count(m));
    // A cross-link is drawn only when both ends are found.
    expect(layout(out).shapes.some((x) => x.hit?.k === 'edge')).toBe(true);
  });
  test('moving across takes a step to the next lane and a seat to the next table', () => {
    const l = doc('lanes', '- Sales: Calls\n- Shop: Sells\n');
    expect(run(l, moveAcross(l, { k: 'line', at: 0, part: 'words' }, 1)!.ops)).toBe('- Shop: Calls\n- Shop: Sells\n');
    expect(moveAcross(l, { k: 'line', at: 0, part: 'words' }, -1)).toBeNull();
    const s = doc('seating', '- Top: Jo, Sam\n- Two: Ann\n');
    const m = moveAcross(s, { k: 'line', at: 0, part: 1 }, 1)!;
    expect(run(s, m.ops)).toBe('- Top: Jo\n- Two: Ann, Sam\n');
    expect(m.hit).toEqual({ k: 'line', at: 1, part: 1 });
  });
});

describe('joins across a tree', () => {
  const MIND = '- Launch\n  - Product\n    - Pricing\n  - Marketing\n    - Press\n';
  test('a join is read and written exactly, follows renames, and goes with its item', () => {
    for (const dir of ['--', '->', '<-', '<->']) {
      const text = `---\nkind: mind\n---\n${MIND}\n~ Pricing ${dir} Press: feeds\n`;
      expect(write(parse(text))).toBe(text);
    }
    const m = doc('mind', MIND);
    expect(run(m, connect(m, 'Pricing', 'Press'))).toBe(`${MIND}\n~ Pricing -- Press\n`);
    const joined = applyAll(m, connect(m, 'Pricing', 'Press'));
    expect(connect(joined, 'Press', 'Pricing')).toEqual([]);
    expect(run(joined, setEdge(joined, 5, { label: 'feeds', dir: '->' }))).toBe(`${MIND}\n~ Pricing -> Press: feeds\n`);
    const typed: Op[] = [{ op: 'text', at: 2, from: 0, to: 7, runs: [{ t: 'Prices' }] }];
    expect(run(joined, [...typed, ...follow(joined, applyAll(joined, typed), 2)])).toContain('~ Prices -- Press');
    expect(run(joined, removeThing(joined, { k: 'line', at: 2, part: 'all' }))).not.toContain('~ ');
    const fam = doc('family', '- Rose + Albert | m. 1948\n  - Helen | b. 1950\n- Ada | b. 1985\n');
    expect(run(fam, connect(fam, 'Ada\nb. 1985', 'Rose + Albert\nm. 1948'))).toBe('- Rose + Albert | m. 1948\n  - Helen | b. 1950\n- Ada | b. 1985\n\n~ Ada -- Rose + Albert\n');
  });
  test('a join is a dashed curve with an arrowhead and words', () => {
    const plain = layout(doc('mind', `${MIND}\n~ Pricing -- Press\n`)).shapes;
    const curve = plain.find((s) => s.k === 'w')!;
    expect(curve).toMatchObject({ f: 1, hit: { k: 'edge', at: 5 } });
    expect(curve.pts!.length).toBe(50);
    expect(plain.filter((s) => s.k === 'v')).toEqual([]);
    // Pricing and Press are both at depth 2, one above the other. The curve bows right, away from Launch.
    const [pricing, press] = ['Pricing', 'Press'].map((w) => plain.find((s) => s.text === w)!);
    expect(curve.x + curve.w).toBeGreaterThan(Math.max(pricing.x + pricing.w, press.x + press.w));
    const arrows = layout(doc('mind', `${MIND}\n~ Pricing <-> Press: feeds\n`)).shapes;
    expect(arrows.filter((s) => s.k === 'v' && s.f === 2)).toHaveLength(2);
    expect(arrows.find((s) => s.k === 't' && s.text === 'feeds')?.hit).toEqual({ k: 'edge', at: 5 });
    expect(layout(doc('mind', `${MIND}\n~ Pricing -> Press\n`)).shapes.filter((s) => s.k === 'v')).toHaveLength(1);
    // A join that names no item is not drawn. The page and the SVG both have the curve.
    expect(layout(doc('mind', `${MIND}\n~ Pricing -- Nowhere\n`)).shapes.some((s) => s.k === 'w')).toBe(false);
    expect(diagramPage(doc('mind', `${MIND}\n~ Pricing -- Press: feeds\n`)).svg).toMatch(/<polyline[^>]*stroke-dasharray="6 4"/);
    // In a family or an org chart it is a dotted line, with an arrow if it has a direction.
    const fam = layout(doc('family', '- Rose + Albert | m. 1948\n  - Helen | b. 1950\n  - Ada | b. 1985\n\n~ Helen -- Ada: godparent\n')).shapes;
    expect(fam.find((s) => s.k === 'j' && s.f === 2)).toMatchObject({ text: 'godparent', hit: { k: 'edge', at: 3 } });
    const org = layout(doc('org', '- Ada\n  - Ben\n  - Eve\n\n~ Eve <- Ben\n')).shapes;
    const k = org.find((s) => s.k === 'k')!;
    expect([org[k.x].text, org[k.y].text]).toEqual(['Ben', 'Eve']);
  });
});

test("place cards are eight to a sheet, one to a guest, with the table's name", async () => {
  const { placeCards, CARD, LETTER } = await import('../view.ts');
  const wedding = parse(templates().find((x) => x.id === 'seating-wedding')!.doc);
  const sheets = placeCards(wedding);
  // 6 + 5 + 6 + 4 guests make 21 cards on three sheets.
  expect(sheets.length).toBe(3);
  expect(sheets.every((s) => s.w === LETTER.w && s.h === LETTER.h)).toBe(true);
  expect(sheets.map((s) => (s.svg.match(/stroke-dasharray="6 5"/g) ?? []).length)).toEqual([8, 8, 5]);
  expect(sheets[0].svg).toContain(`width="${CARD.w}" height="${CARD.h}"`);
  expect(sheets[0].svg).toContain('>Jo</text>');
  expect(sheets[0].svg).toContain('>Head table</text>');
  expect(sheets[0].alt!.split('; ')[0]).toBe('Jo, Head table');
  // Centered on the sheet: two across, four down.
  expect(sheets[0].svg).toContain(`<svg x="${(LETTER.w - 2 * CARD.w) / 2}" y="${(LETTER.h - 4 * CARD.h) / 2}"`);
  // A chart with no guests gives one blank sheet.
  expect(placeCards(parse('---\nkind: seating\n---\n'))).toEqual([{ ...LETTER, svg: '' }]);
});

// The sha1 of each page's SVG, for a page and for a small drawing on a slide. The `thumb` option must not change them.
const sha1 = (pages: { w: number; h: number; svg: string }[]) =>
  createHash('sha1')
    .update(pages.map((p) => pageSvg(p)).join('\n'))
    .digest('hex');
const BRONTES =
  '---\ntitle: The Brontës of Haworth\nkind: family\n---\n- Patrick Brontë + Maria Branwell | m. 1812\n  - Maria | 1814–1825\n  - Elizabeth | 1815–1825\n  - Charlotte + Arthur Bell Nicholls | m. 1854\n  - Branwell | 1817–1848\n  - Emily | 1818–1848\n  - Anne | 1820–1849\n- Elizabeth Branwell | 1776–1842\n\n~ Elizabeth Branwell -- Patrick Brontë + Maria Branwell: kept house from 1821\n';

test("a family tree's thumbnail is cropped to its middle, twice as wide as tall", () => {
  const page = def.view(BRONTES)[0];
  expect(page.w / page.h).toBeGreaterThan(2);
  const [p] = def.view(BRONTES, { small: true, thumb: true });
  expect(p.w / p.h).toBe(2);
  expect(p.h).toBe(page.h);
  expect(p.svg).toContain(`translate(-${Math.round((page.w - 2 * page.h) / 2)} 0)`);
  // A diagram at most twice as wide as tall is drawn whole.
  const mind = templates().find((x) => x.id === 'mind-launch')!.doc;
  expect(def.view(mind, { small: true, thumb: true })).toEqual(def.view(mind, { small: true }));
  expect(sha1(def.view(BRONTES))).toBe('e39d71aadcedf8365e1a5fc3ab21f445ed072e9f');
  expect(sha1(def.view(BRONTES, { small: true }))).toBe('e39d71aadcedf8365e1a5fc3ab21f445ed072e9f');
});

describe("separators inside an item's words", () => {
  /**
   * Writes plain text into part `which` of line `at` as the editor does. Returns the document parsed again, that part's
   * text, the line's other parts and the drawn label.
   */
  function put(d: Doc, at: number, which: Which, words: string) {
    const kind = kindOf(d);
    const l = lineOf(d.blocks[at] as Extract<Block, { k: 'li' }>, at);
    const p = partFor(l, which)!;
    const text = run(d, [{ op: 'text', at, from: p.from, to: p.to, runs: wordsInto(kind, l, which, [{ t: words }]) }]);
    const again = parse(write(applyAll(d, [{ op: 'text', at, from: p.from, to: p.to, runs: wordsInto(kind, l, which, [{ t: words }]) }])));
    const now = lineOf(again.blocks[at] as Extract<Block, { k: 'li' }>, at);
    const shape = layout(again).shapes.find((s) => JSON.stringify(s.hit) === JSON.stringify({ k: 'line', at, part: which }));
    const drawn = shape
      ? labelLines(iconOf(shape.text)[1])
          .map((runs) => runs.map((r) => r.t).join(''))
          .join('\n')
      : null;
    return { text, line: now, words: partFor(now, which)?.words, drawn, shown: charsOf(wordsOn(kind, now, which, partFor(now, which)!.from, partFor(now, which)!.to)) };
  }

  test("a comma, colon, bar or backslash in an item's words is plain text", () => {
    const seat = doc('seating', '- Top table: Jo, Sam\n');
    for (const w of ['Smith, Jones', 'Dr: Who', 'A | B', 'C:\\Users\\, me', 'Ann,']) {
      const r = put(seat, 0, 1, w);
      expect([r.words, r.drawn, r.shown]).toEqual([w, w, w]);
      expect(r.line.items.map((p) => p.words)).toEqual(['Jo', w]);
      expect(r.line.key!.words).toBe('Top table');
    }
    expect(put(seat, 0, 1, 'Smith, Jones').text).toBe('- Top table: Jo, Smith\\\\, Jones\n');
    const venn = doc('venn', '- Fast: trains\n- Cheap: buses\n');
    const r = put(venn, 0, 0, 'salt, pepper');
    expect([r.words, r.drawn]).toEqual(['salt, pepper', 'salt, pepper']);
    expect(r.line.items).toHaveLength(1);
  });

  test('a colon, ampersand or bar in a key belongs to the key', () => {
    const seat = put(doc('seating', '- Top table: Jo, Sam\n'), 0, 'key', 'Sales: Q3 | west');
    expect([seat.words, seat.drawn, seat.line.items.map((p) => p.words)]).toEqual(['Sales: Q3 | west', 'Sales: Q3 | west', ['Jo', 'Sam']]);
    // A set with an ampersand in its name is still one set, with its circle and items in place.
    const venn = put(doc('venn', '- Fast: trains\n- Cheap: buses\n- Fast & Cheap: bikes\n'), 0, 'key', 'R&D: lab');
    expect([venn.words, venn.drawn]).toEqual(['R&D: lab', 'R&D: lab']);
    const vd = applyAll(doc('venn', '- Fast: trains\n- Cheap: buses\n'), []);
    const named = parse(write(applyAll(vd, [{ op: 'text', at: 0, from: 0, to: 4, runs: wordsInto('venn', linesOf(vd)[0], 'key', [{ t: 'R&D' }]) }])));
    expect(vennOf(named).sets).toEqual(['R&D', 'Cheap']);
    // Adding to the overlap of a set with "&" in its name finds that set.
    const both = regionAt(layout(named), layout(named).w / 2, layout(named).h / 2)!;
    expect(both).toBe('R\\&D & Cheap');
    expect(run(named, commitDraft(newThing(named, both), { k: 'li', depth: 0, runs: [{ t: 'R\\&D & Cheap: bikes' }] }))).toContain('- R\\\\&D & Cheap: bikes');
    expect(vennOf(applyAll(named, commitDraft(newThing(named, both), newThing(named, both).block))).groups.map((g) => g.names)).toEqual([['R&D'], ['Cheap'], ['R&D', 'Cheap']]);
    // A lane renamed with a colon stays one lane. A colon in the words of a step with no lane stays in the words.
    const lanes = doc('lanes', '- Sales: Calls\n- Sales: Closes\n- Shop: Sells\n');
    const renamed = applyAll(lanes, rename(lanes, { k: 'lane', name: 'Sales' }, 'Sales', 'Ops: night'));
    expect(lanesOf(renamed).lanes).toEqual(['Ops: night', 'Shop']);
    expect(write(renamed)).toContain('- Ops\\\\: night: Calls\n');
    const keyless = put(doc('lanes', '- Calls\n'), 0, 'words', 'Note: call back');
    expect([keyless.words, keyless.line.key]).toEqual(['Note: call back', null]);
    const keyed = put(doc('lanes', '- Sales: Calls\n'), 0, 'words', 'Ask: why | then');
    expect([keyed.words, keyed.drawn, keyed.text]).toEqual(['Ask: why | then', 'Ask: why | then', '- Sales: Ask: why \\\\| then\n']);
    // In a timeline the date is escaped as a key and the event is plain. A bar in either is plain text.
    const tl = put(doc('timeline', '- 1990: Born\n'), 0, 'all', '10:30: am\nCoffee | tea: hot');
    expect([tl.line.key!.words, tl.line.words.words, tl.shown]).toEqual(['10:30: am', 'Coffee | tea: hot', '10:30: am\nCoffee | tea: hot']);
    expect(tl.drawn).toBe('10:30: am\nCoffee | tea: hot');
  });

  test('in a tree or network the bar and plus are plain, and a second line is " | "', () => {
    const org = put(doc('org', '- Ada | CEO\n  - Ben\n'), 0, 'all', 'Ada | Lovelace\nCEO, Board: chair');
    expect([org.words, org.drawn, org.text]).toEqual(['Ada | Lovelace\nCEO, Board: chair', 'Ada | Lovelace\nCEO, Board: chair', '- Ada \\\\| Lovelace | CEO, Board: chair\n  - Ben\n']);
    const fam = put(doc('family', '- Rose\n'), 0, 'all', 'Ada + Charles\n1815');
    expect([fam.words, fam.text]).toEqual(['Ada + Charles\n1815', '- Ada + Charles | 1815\n']);
    const mind = put(doc('mind', '- Launch\n'), 0, 'all', 'a: b, c & d');
    expect([mind.words, mind.drawn, mind.text]).toEqual(['a: b, c & d', 'a: b, c & d', '- a: b, c & d\n']);
  });

  test('unescaped separators still separate, and escaped ones are left as they are', () => {
    expect(linesOf(doc('seating', '- Top table: Jo, Sam\n'))[0].items.map((p) => p.words)).toEqual(['Jo', 'Sam']);
    expect(linesOf(doc('org', '- Ada | CEO\n'))[0].all.words).toBe('Ada\nCEO');
    for (const t of ['- Top table: Smith\\\\, Jones, Ann\n', '- R\\\\&D\\\\: lab: x\n- Ops \\\\| night: y\n', '- a\\\\\\\\, b\n']) {
      const d = doc('seating', t);
      expect(write(d)).toBe(`---\nkind: seating\n---\n${t}`);
    }
    expect(linesOf(doc('seating', '- Top table: Smith\\\\, Jones, Ann\n'))[0].items.map((p) => p.words)).toEqual(['Smith, Jones', 'Ann']);
    expect(linesOf(doc('seating', '- a\\\\\\\\, b\n'))[0].items.map((p) => p.words)).toEqual(['a\\', 'b']);
  });

  test('a connection matches whole names, even ones with "--", "->" or ": "', () => {
    const net = doc('net', '- A -- B\n- C\n- Q3: plan\n');
    const joined = applyAll(net, connect(net, 'A -- B', 'C'));
    expect(write(joined)).toContain('~ A -- B -> C\n');
    expect(edgesOf(parse(write(joined)))).toMatchObject([{ from: 'A -- B', to: 'C', dir: '->', label: '' }]);
    const two = applyAll(joined, connect(joined, 'C', 'Q3: plan'));
    expect(edgesOf(two).map((e) => [e.from, e.to, e.label])).toEqual([
      ['A -- B', 'C', ''],
      ['C', 'Q3: plan', ''],
    ]);
    // Its words and direction can be set, and it follows a rename.
    const said = applyAll(two, setEdge(two, 4, { label: 'asks', dir: '--' }));
    expect(write(said)).toContain('~ C -- Q3: plan: asks\n');
    expect(edgesOf(parse(write(said)))[1]).toMatchObject({ from: 'C', to: 'Q3: plan', dir: '--', label: 'asks' });
    const typed: Op[] = [{ op: 'text', at: 0, from: 0, to: 6, runs: [{ t: 'A -> Z' }] }];
    expect(run(said, [...typed, ...follow(said, applyAll(said, typed), 0)])).toContain('~ A -> Z -> C\n');
    // One link is drawn from the item "A -- B" to "C", and none to an item "A".
    const d = layout(parse(write(joined)));
    expect(d.shapes.filter((s) => s.hit?.k === 'node')).toEqual([]);
    expect(d.shapes.filter((s) => s.k === 'k' || s.k === 'j')).toHaveLength(1);
    // A tree's dotted line to a person whose name has an arrow in it.
    const org = doc('org', '- Ada\n  - Ben -> Bob\n  - Eve\n');
    const dotted = applyAll(org, connect(org, 'Ben -> Bob', 'Eve'));
    expect(write(dotted)).toContain('~ Ben -> Bob -- Eve\n');
    expect(layout(parse(write(dotted))).shapes.some((s) => s.hit?.k === 'edge')).toBe(true);
  });
});

test('a diagram opens as an outline with its roles, dates and joins', async () => {
  const { diagramToOutline } = await import('../model.ts');
  const org = '---\ntitle: Co\nkind: org\n---\n- Ada Diaz | Chief executive\n  - Ben Okoro | Engineering\n    - Cy Lund\n  - Eve Marsh | Design\n\n~ Cy Lund -- Eve Marsh: design partner\n';
  expect(diagramToOutline(parse(org))).toBe(
    '---\ntitle: Co\n---\n- Ada Diaz (Chief executive)\n  - Ben Okoro (Engineering)\n    - Cy Lund\n  - Eve Marsh (Design)\n\n~ Cy Lund -- Eve Marsh: design partner\n',
  );
  // A mind map is already a tree. A bar in its words is plain text.
  expect(diagramToOutline(parse('---\nkind: mind\n---\n- Centre\n  - A | B\n  - C\n'))).toBe('- Centre\n  - A | B\n  - C\n');
  // Swimlanes go through the same conversion as to a mind map, and all joins find their items in the outline.
  const lanes = '---\nkind: lanes\n---\n- Desk:\n- Lab:\n- Desk: Ready?\n  - Lab: Fix it\n  - Desk: Ship it\n- Desk: Done\n\n~ Ready? -> Fix it: No\n';
  const outline = diagramToOutline(parse(lanes));
  expect(outline).toBe('- Desk: Ready?\n  - Lab: Fix it {.from label=No}\n  - Desk: Ship it {.from}\n    - Desk: Done {.from}\n\n~ Lab Fix it -> Desk Done\n');
  const { readOutline, liveLinks } = await import('../../outline/model.ts');
  const read = readOutline(parse(outline));
  expect(liveLinks(read)).toHaveLength(read.links.length);
  // The Outliner is the first of the Diagram's hand-offs.
  expect(def.handoffs![0].to).toBe('outline');
  expect(def.handoffs![0].convert('---\nkind: net\n---\n- A\n- B\n\n~ A -> B: to\n')).toBe('- A\n- B\n\n~ A -> B: to\n');
});
