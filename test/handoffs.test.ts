// Open as another app: each hand-off is a function from one app's document to another's. The result must be canonical
// and readable in the other app.
import { test, expect } from 'vitest';
import { parse, write } from '../src/doc/index.ts';
import { tripToCal } from '../src/apps/trip/convert.ts';
import { sheetToCal } from '../src/apps/sheet/convert.ts';
import { writeToDeck, writeToOutline } from '../src/apps/write/convert.ts';
import { slidesOf } from '../src/apps/deck/model.ts';
import { readOutline } from '../src/apps/outline/model.ts';
import { dayOf } from '../src/apps/cal/model.ts';
import { apps } from '../src/kit/core/apps.ts';

const stable = (s: string) => expect(write(parse(s))).toBe(s);

test('a trip on a calendar has one stop a day from tomorrow, with its note', () => {
  const trip = '| Place | Lat:number | Lon:number | Note |\n|---|---|---|---|\n| Lisbon | 38.7223 | -9.1393 | Nata in Belém |\n| Porto | 41.1579 | -8.6291 | |\n';
  const out = tripToCal(trip, dayOf('2027-04-09')!);
  expect(out).toBe('- 2027-04-10: Lisbon · Nata in Belém\n- 2027-04-11: Porto\n');
  stable(out);
});

test('a sheet on a calendar has an event for each row with a date', () => {
  const sheet = '| Task | Start:date | End:date | Cost:money |\n|---|---|---|---|\n| Design | 2027-03-15 | 2027-03-19 | 400 |\n| No date yet | | | 10 |\n| Launch | 2027-04-26 | | 0 |\n';
  const out = sheetToCal(sheet);
  expect(out).toBe('- 2027-03-15 to 2027-03-19: Design\n- 2027-04-26: Launch\n');
  stable(out);
  // Dates typed in a text column are read too. A sheet with no dates gives an empty calendar.
  expect(sheetToCal('| When | What |\n|---|---|\n| 2027-01-02 | Party |\n')).toBe('- 2027-01-02: Party\n');
  expect(sheetToCal('| A | B |\n|---|---|\n| x | y |\n')).toBe('');
});

const TEXT = '# Launch plan {.title}\n\nWhy we are doing this.\n\n## Product\n\n- Pricing\n- Packaging\n\n> Say the numbers slowly\n\n### Details\n\nMore words.\n\n---\n\nAfter the break.\n';

test('a text as slides has a new slide at each heading and page break', () => {
  const out = writeToDeck(TEXT);
  expect(out).toBe(
    '---\ntitle: Launch plan\n---\n## Launch plan {.title}\n\nWhy we are doing this.\n\n---\n\n## Product\n\n- Pricing\n- Packaging\n\n> Say the numbers slowly\n\n**Details**\n\nMore words.\n\n---\n\nAfter the break.\n',
  );
  stable(out);
  expect(slidesOf(parse(out)).length).toBe(3);
});

test('a text as an outline is a tree of its headings, with the text under them', () => {
  const out = writeToOutline(TEXT);
  stable(out);
  const v = readOutline(parse(out));
  expect(v.loose).toBe(false);
  expect(v.items.map((i) => [i.depth, i.runs.map((r) => r.t).join('')])).toEqual([
    [0, 'Why we are doing this.'],
    [0, 'Product'],
    [1, 'Pricing'],
    [1, 'Packaging'],
    [1, 'Say the numbers slowly'],
    [1, 'Details'],
    [2, 'More words.'],
    [2, 'After the break.'],
  ]);
  expect(parse(out).head.title).toBe('Launch plan');
});

test('hand-offs lead to existing apps and have names', () => {
  const ids = new Set(apps().map((a) => a.id));
  const offered = apps().flatMap((a) => (a.handoffs ?? []).map((h) => `${a.id}→${h.to}`));
  for (const pair of offered) expect(ids.has(pair.split('→')[1])).toBe(true);
  expect(offered).toEqual(expect.arrayContaining(['write→deck', 'write→outline', 'trip→cal', 'sheet→cal', 'outline→deck', 'draw→anim', 'diagram→draw']));
  for (const a of apps()) for (const h of a.handoffs ?? []) expect(h.label().length).toBeGreaterThan(3);
});
