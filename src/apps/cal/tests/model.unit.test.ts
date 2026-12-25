// The Calendar's model under Node: how list items are read as events and written back, repeats, time zones, the
// commands' ops, the schedule, the pages, and the iCalendar and CSV exports.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { applyAll, invertAll, parse, write, ymdToDay, type Doc, type Op } from '../../../doc/index.ts';
import { icsFold } from '../../../kit/file/ics.ts';
import {
  copyTasks,
  duplicateTasks,
  enterTask,
  joinTask,
  mapAt,
  moveTasks,
  pasteItems,
  setLabel,
  shiftTasks,
  toggleDone,
  ganttBars,
  ganttRange,
  itemBlock,
  moveItem,
  nameColor,
  newDraft,
  occurrences,
  openingDay,
  putItem,
  readCal,
  readWhen,
  removeSpan,
  repeatText,
  resizeItem,
  setGantt,
  spanStartMs,
  timeIn,
  draftOf,
  writeZone,
  type Span,
} from '../model.ts';
import { calPages, calToCsv, calToIcs } from '../view.ts';
import { templates } from '../templates.ts';
import def from '../def.ts';
import { offsetMinutes, partsToUtc, utcToParts, zoneAbbr, isValidZone } from '../tz.ts';

const DOC = '---\nzone: Europe/London\ngreen: Sam\n---\n- 2027-03-01: Launch\n- 2027-03-01 to 2027-03-03: Offsite {color=green}\n- 2027-03-10 09:00-10:30: Retro {every=week times=6}\n';
/** A schedule: phases with tasks, some done and some partly done. */
const SITE_PLAN = `---
view: gantt
---
- 2027-03-01 to 2027-03-12: Discovery
  - [x] 2027-03-01 to 2027-03-03: Stakeholder interviews
  - [x] 2027-03-04 to 2027-03-05: Analytics review
  - 2027-03-08 to 2027-03-12: Content audit {done=60%}
- 2027-03-15 to 2027-04-02: Design
  - 2027-03-15 to 2027-03-19: Wireframes {done=20%}
  - 2027-03-22 to 2027-04-02: Visual design
- 2027-04-05 to 2027-04-23: Build
  - 2027-04-05 to 2027-04-16: Templates and pages {color=blue}
  - 2027-04-19 to 2027-04-23: Testing on phones {color=blue}
- 2027-04-26: Launch {color=red}
`;
const day = (y: number, m: number, d: number) => ymdToDay(y, m, d);
/** Applies the ops and returns the text, after checking that their inverse restores the document. */
function run(text: string, make: (doc: Doc) => Op[]): string {
  const doc = parse(text);
  const ops = make(doc);
  const after = applyAll(doc, ops);
  expect(applyAll(after, invertAll(doc, ops))).toStrictEqual(doc);
  return write(after);
}

test('an item is read as days, a span, or a time, with its label after the colon', () => {
  const v = readCal(
    parse(
      '- 2027-03-01: Launch\n- 2027-03-01 to 2027-03-03: Offsite\n- 2027-03-10 09:00-10:30: Retro\n- 2027-03-10 22:00 to 2027-03-11 01:00: Party\n- 2027-03-10 22:00-01:00: Late\n- 2027-03-12 08:00: Ping\n- someday: not a span\n\nA paragraph.\n',
    ),
    'UTC',
  );
  expect(v.zone).toBe('');
  expect(v.items.map((i) => [i.kind, i.dur, i.words])).toEqual([
    ['d', 1, 'Launch'],
    ['d', 3, 'Offsite'],
    ['t', 90, 'Retro'],
    ['t', 180, 'Party'],
    ['t', 180, 'Late'],
    ['t', 0, 'Ping'],
  ]);
  expect(v.items[0].start).toBe(day(2027, 3, 1));
  // With no zone, times are in the reader's, here UTC.
  expect(spanStartMs(v.items[2])).toBe(Date.UTC(2027, 2, 10, 9, 0));
  expect(readWhen('2027-03-02 to 2027-03-01: Backwards', 'UTC')).toMatchObject({ kind: 'd', dur: 1 });
  expect(readWhen('2027-03-02 10:00-09:00: Overnight', 'UTC')).toMatchObject({ kind: 't', dur: 23 * 60 });
});

test('reads marks, colors, repeats, the legend and the zone', () => {
  const v = readCal(parse(DOC + '- 2027-03-11: **Big** [day](https://example.com) {color=r every=month until=2027-06-01}\n- 2027-03-12: odd {color=mauve every=fortnight}\n'));
  expect(v.zone).toBe('Europe/London');
  expect(v.legend).toEqual({ g: 'Sam' });
  expect(v.items[1].color).toBe('g');
  expect(v.items[2].repeat).toEqual({ every: 'w', count: 6 });
  expect(v.items[3].label).toEqual([{ t: 'Big', b: true }, { t: ' ' }, { t: 'day', href: 'https://example.com' }]);
  expect(v.items[3]).toMatchObject({ color: 'r', repeat: { every: 'm', until: day(2027, 6, 1) } });
  expect(v.items[4].color).toBe('');
  expect(v.items[4].repeat).toBeUndefined();
  // 9:00 in London is 9:00 UTC in March and 8:00 in summer.
  expect(spanStartMs(v.items[2])).toBe(Date.UTC(2027, 2, 10, 9, 0));
  expect(spanStartMs(readCal(parse('---\nzone: Europe/London\n---\n- 2027-07-10 09:00: x\n')).items[0])).toBe(Date.UTC(2027, 6, 10, 8, 0));
});

test('an item written from its draft is the same text', () => {
  const v = readCal(
    parse(
      DOC +
        '- [x] 2027-03-20: Done one {#id .x color=blue every=year note=keep}\n  - 2027-03-21 to 2027-03-22: Half {done=50%}\n- 2027-03-23 22:00 to 2027-03-24 01:00: Party\n- 2027-03-25 08:00: Ping\n- 2027-03-26:\n',
    ),
  );
  for (const i of v.items) expect(write({ head: {}, blocks: [itemBlock(draftOf(i), 'Europe/London', i.block)] })).toBe(write({ head: {}, blocks: [i.block] }));
  expect(v.items[3]).toMatchObject({ done: 100, color: 'b', depth: 0 });
  expect(v.items[4]).toMatchObject({ done: 50, depth: 1 });
});

test('a time after a dash is the start, and an end that cannot be one stays in the words', () => {
  const read = (s: string) => {
    const doc = parse(`---\nzone: UTC\n---\n- ${s}\n`);
    const v = readCal(doc);
    return write(applyAll(doc, moveItem(v, v.items[0], 1))).split('\n')[3];
  };
  expect(read('2027-03-01 - 10:30 dentist')).toBe('- 2027-03-02 10:30: dentist');
  expect(read('2027-03-01 – 10:30-11:15 dentist')).toBe('- 2027-03-02 10:30-11:15: dentist');
  expect(read('2027-03-01 to 10:30 dentist')).toBe('- 2027-03-02: to 10:30 dentist');
  expect(read('2027-03-01 to 2027-03-03 10:30 fair')).toBe('- 2027-03-02 to 2027-03-04: 10:30 fair');
  expect(read('2027-03-02 to 2027-03-01: Backwards')).toBe('- 2027-03-03: to 2027-03-01: Backwards');
  expect(read('2027-03-02 10:00 to 2027-03-01 11:00: Backwards')).toBe('- 2027-03-03 10:00: to 2027-03-01 11:00: Backwards');
  expect(read('2027-03-01 25:30 flight')).toBe('- 2027-03-02: 25:30 flight');
  expect(read('2027-03-01 22:00-24:00 party')).toBe('- 2027-03-02 22:00 to 2027-03-03 00:00: party');
  expect(read('2027-03-01: one\n  two')).toBe('- 2027-03-02: one two');
  // An attribute that the Calendar cannot read stays as it is typed.
  expect(read('2027-03-01: odd {color=mauve every=fortnight times=3}')).toBe('- 2027-03-02: odd {color=mauve every=fortnight times=3}');
  expect(read('2027-03-01: odd {color=green every=week times=many done=half}')).toBe('- 2027-03-02: odd {color=green every=week times=many done=half}');
});

test('no word, date, time or attribute of a line is lost when its event moves a day and back', () => {
  const two = (n: number) => String(n).padStart(2, '0');
  // Without 24:00, which is written as 00:00 of the day after.
  const time = fc.tuple(fc.constantFrom(0, 1, 9, 10, 13, 22, 23, 25, 99), fc.integer({ min: 0, max: 70 })).map(([h, m]) => `${h}:${two(m)}`);
  const date = fc.integer({ min: 1, max: 28 }).map((d) => `2027-03-${two(d)}`);
  const gap = fc.constantFrom(' ', ' - ', '-', ' – ', ' to ', ': ', ':', ' : ', '  ');
  const word = fc.constantFrom('dentist', '*soft*', '**loud**', '3', '[link](https://a.example)', 'x^2', 'a\n  b', 'tomorrow');
  const extra = fc.constantFrom('', ' {color=mauve}', ' {color=r every=week times=2}', ' {every=fortnight until=soon}', ' {every=week times=many}', ' {done=half .big}', ' {until=2027-06-01}');
  const pad = (s: string) => s.replace(/(?<!\d)(\d):/g, '0$1:');
  const known = (s: string) => pad(s).match(/\d{4}-\d\d-\d\d|\d+:\d+|[a-zA-Z=^.]{2,}|\d+/g) ?? [];
  fc.assert(
    fc.property(date, fc.array(fc.tuple(gap, fc.oneof(time, date, word)), { maxLength: 5 }), extra, (first, rest, a) => {
      const line = first + rest.map((x) => x.join('')).join('') + a;
      const doc = parse(`---\nzone: UTC\n---\n- ${line}\n`);
      let now = doc;
      for (const by of [1, -1]) now = applyAll(now, moveItem(readCal(now), readCal(now).items[0], by));
      const after = known(write(now));
      // A "to" between two dates may be written as a dash.
      for (const w of known(write(doc))) if (w !== 'to') expect(after, line).toContain(w);
    }),
    { numRuns: 1000 },
  );
});

test('a repeat skips months with no such day and keeps its local time', () => {
  const d = (date: [number, number, number], dur: number, repeat: Span['repeat']): Span => ({ kind: 'd', start: day(...date), dur, color: '', repeat });
  const starts = (s: Span, from: [number, number, number], to: [number, number, number], zone = 'UTC') =>
    occurrences(s, day(...from), day(...to), zone).map((o) => new Date(spanStartMs(o)).toISOString().slice(0, o.kind === 'd' ? 10 : 16));
  const weekly = d([2026, 1, 5], 1, { every: 'w', count: 4 });
  expect(starts(weekly, [2026, 1, 1], [2026, 1, 31])).toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  expect(starts(weekly, [2026, 2, 1], [2026, 2, 28])).toEqual([]);
  expect(starts(weekly, [2026, 1, 20], [2026, 3, 31])).toEqual(['2026-01-26']);
  expect(starts(d([2026, 1, 5], 3, { every: 'w' }), [2026, 1, 7], [2026, 1, 7])).toEqual(['2026-01-05']);
  expect(starts(d([2026, 1, 5], 1, { every: 'w', until: day(2026, 1, 19) }), [2026, 1, 1], [2026, 12, 31])).toEqual(['2026-01-05', '2026-01-12', '2026-01-19']);
  expect(starts(d([2026, 1, 31], 1, { every: 'm', count: 3 }), [2026, 1, 1], [2026, 12, 31])).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
  expect(starts(d([2024, 2, 29], 1, { every: 'y', count: 2 }), [2024, 1, 1], [2030, 12, 31])).toEqual(['2024-02-29', '2028-02-29']);
  expect(starts(d([2026, 1, 5], 2, undefined), [2026, 1, 7], [2026, 1, 9])).toEqual([]);
  // 9:00 in New York is 14:00 UTC in winter and 13:00 in summer.
  const call: Span = { kind: 't', start: Date.UTC(2026, 2, 1, 14, 0) / 60000, dur: 30, color: '', repeat: { every: 'w', count: 3 } };
  expect(starts(call, [2026, 3, 1], [2026, 3, 31], 'America/New_York')).toEqual(['2026-03-01T14:00', '2026-03-08T13:00', '2026-03-15T13:00']);
  expect(repeatText({ every: 'w', count: 9 })).toBe('Every week, 9 times');
  expect(repeatText({ every: 'm', until: day(2027, 6, 1) })).toBe('Every month until 2027-06-01');
});

test('zones use Intl and handle clock changes', () => {
  expect(partsToUtc(2026, 1, 15, 9, 0, 'America/New_York')).toBe(Date.UTC(2026, 0, 15, 14, 0));
  expect(partsToUtc(2026, 7, 15, 9, 0, 'America/New_York')).toBe(Date.UTC(2026, 6, 15, 13, 0));
  expect(offsetMinutes(Date.UTC(2026, 0, 15), 'Asia/Kolkata')).toBe(330);
  expect(utcToParts(Date.UTC(2026, 0, 15, 14, 0), 'Asia/Tokyo')).toEqual({ y: 2026, m: 1, d: 15, h: 23, min: 0, wd: 4 });
  expect(utcToParts(Date.UTC(2026, 0, 15, 0, 0), 'UTC').h).toBe(0);
  expect(Number.isFinite(partsToUtc(2026, 3, 8, 2, 30, 'America/New_York'))).toBe(true);
  expect(zoneAbbr(Date.UTC(2026, 0, 15), 'America/New_York')).toBe('EST');
  expect(isValidZone('Europe/Berlin')).toBe(true);
  expect(isValidZone('Mars/Olympus')).toBe(false);
});

test("a new event goes in date order, and a timed one sets the calendar's zone", () => {
  expect(run(DOC, (doc) => putItem(doc, readCal(doc), null, { ...newDraft(day(2027, 3, 5)), label: [{ t: 'Mid' }] }, 'Asia/Tokyo'))).toBe(
    DOC.replace('- 2027-03-10', '- 2027-03-05: Mid\n- 2027-03-10'),
  );
  expect(run(DOC, (doc) => putItem(doc, readCal(doc), null, newDraft(day(2027, 4, 1), day(2027, 4, 2), 'g'), 'UTC'))).toBe(DOC + '- 2027-04-01 to 2027-04-02: {color=green}\n');
  // An all-day span is the same everywhere, so no zone is written.
  expect(run('', (doc) => putItem(doc, readCal(doc), null, newDraft(day(2027, 4, 1)), 'Asia/Tokyo'))).toBe('- 2027-04-01:\n');
  const timed = { kind: 't' as const, start: Date.UTC(2027, 2, 1, 0, 0) / 60000, dur: 60, color: '', label: [{ t: 'Call' }], done: 0 };
  // Tokyo is nine hours ahead: midnight UTC is 9:00 there, and the head names the zone.
  expect(run('- 2027-03-01: a\n', (doc) => putItem(doc, readCal(doc), null, timed, 'Asia/Tokyo'))).toBe('---\nzone: Asia/Tokyo\n---\n- 2027-03-01: a\n- 2027-03-01 09:00-10:00: Call\n');
  // A calendar that already has times and no zone keeps the reader's and names none.
  const utc = '- 2027-03-01 12:00: a\n';
  expect(writeZone(readCal(parse(utc), 'UTC'), 'Asia/Tokyo')).toEqual({ zone: 'UTC', ops: [] });
  expect(writeZone(readCal(parse(utc), 'America/New_York'), 'Asia/Tokyo')).toEqual({ zone: 'America/New_York', ops: [] });
  expect(run(utc, (doc) => putItem(doc, readCal(doc), null, timed, 'Asia/Tokyo'))).toBe('- 2027-03-01 00:00-01:00: Call\n' + utc);
});

test('edit, move, resize, remove, legend and view are ops that undo exactly', () => {
  const edited = run(DOC, (doc) => {
    const v = readCal(doc);
    return putItem(doc, v, v.items[1], { ...draftOf(v.items[1]), label: [{ t: 'Away day', b: true }], repeat: { every: 'y' }, color: 'o' }, 'UTC');
  });
  expect(edited).toBe(DOC.replace('Offsite {color=green}', '**Away day** {color=orange every=year}'));
  expect(run(DOC, (doc) => moveItem(readCal(doc), readCal(doc).items[1], 2))).toBe(DOC.replace('2027-03-01 to 2027-03-03', '2027-03-03 to 2027-03-05'));
  // A timed event keeps its local time when it moves: 09:00 in London on both sides of the change to summer time.
  expect(run('---\nzone: Europe/London\n---\n- 2027-03-27 09:00-10:00: x\n', (doc) => moveItem(readCal(doc), readCal(doc).items[0], 1))).toBe(
    '---\nzone: Europe/London\n---\n- 2027-03-28 09:00-10:00: x\n',
  );
  expect(run(DOC, (doc) => resizeItem(readCal(doc), readCal(doc).items[0], 4))).toBe(DOC.replace('2027-03-01: Launch', '2027-03-01 to 2027-03-04: Launch'));
  expect(run(DOC, (doc) => removeSpan(doc, readCal(doc).items[0]))).toBe(DOC.replace('- 2027-03-01: Launch\n', ''));
  expect(run(DOC, () => nameColor('g', ''))).toBe(DOC.replace('green: Sam\n', ''));
  expect(run(DOC, () => nameColor('', 'Paul'))).toBe(DOC.replace('green: Sam\n', 'green: Sam\nindigo: Paul\n'));
  expect(run(DOC, (doc) => setGantt(readCal(doc), true))).toBe(DOC.replace('green: Sam\n', 'green: Sam\nview: gantt\n'));
  expect(setGantt(readCal(parse(DOC)), false)).toEqual([]);
  expect(moveItem(readCal(parse(DOC)), readCal(parse(DOC)).items[0], 0)).toEqual([]);
});

test('a task with parts spans them and averages their progress', () => {
  const plan = SITE_PLAN;
  const v = readCal(parse(plan));
  expect(v.gantt).toBe(true);
  const bars = ganttBars(v);
  expect(bars.map((b) => [b.item.words, b.parent, b.days, b.done])).toEqual([
    ['Discovery', true, 12, Math.round((3 * 100 + 2 * 100 + 5 * 60) / 10)],
    ['Stakeholder interviews', false, 3, 100],
    ['Analytics review', false, 2, 100],
    ['Content audit', false, 5, 60],
    ['Design', true, 19, Math.round((5 * 20) / 17)],
    ['Wireframes', false, 5, 20],
    ['Visual design', false, 12, 0],
    ['Build', true, 19, 0],
    ['Templates and pages', false, 12, 0],
    ['Testing on phones', false, 5, 0],
    ['Launch', false, 1, 0],
  ]);
  expect(ganttRange(bars)).toEqual({ from: day(2027, 3, 1), to: day(2027, 4, 27) });
  expect(ganttRange([])).toBeNull();
  const after = run(plan, (doc) => {
    const w = readCal(doc);
    return putItem(doc, w, null, { ...newDraft(day(2027, 3, 13)), label: [{ t: 'Report' }] }, 'UTC', w.items[1]);
  });
  expect(after).toContain('  - [x] 2027-03-01 to 2027-03-03: Stakeholder interviews\n  - 2027-03-13: Report\n  - [x] 2027-03-04');
  // Deleting a phase moves its tasks up a level.
  expect(run(plan, (doc) => removeSpan(doc, readCal(doc).items[0]))).toMatch(/^---\nview: gantt\n---\n- \[x\] 2027-03-01 to 2027-03-03: Stakeholder interviews\n- \[x\]/);
});

test('the calendar opens on the next event, else the last, else today', () => {
  const v = readCal(parse(DOC));
  expect(openingDay(v, 'UTC', Date.UTC(2027, 2, 2))).toBe(day(2027, 3, 1));
  expect(openingDay(v, 'UTC', Date.UTC(2027, 2, 20))).toBe(day(2027, 3, 24));
  expect(openingDay(v, 'UTC', Date.UTC(2030, 0, 1))).toBe(day(2027, 3, 10));
  expect(openingDay(readCal(parse('')), 'UTC', Date.UTC(2030, 0, 1))).toBe(day(2030, 1, 1));
});

test("pages draw the months with repeats and a legend, or the schedule's chart", () => {
  const weekly = parse('- 2020-01-03: Standup {every=week}\n');
  const pages = calPages(weekly);
  expect(pages).toHaveLength(3);
  expect(pages[0].svg.match(/>Standup<\/text>/g)).toHaveLength(5);
  expect(pages[1].svg).toContain('>February 2020</text>');
  expect(calPages(parse('- 2020-01-03: Standup {every=week times=9}\n'))).toHaveLength(2);
  expect(calPages(weekly, true)).toHaveLength(1);
  expect(calPages(parse(DOC))[0].svg).toContain('>Sam</text>');
  expect(calPages(parse(DOC))[0].alt).toContain('1: Launch');
  const plan = calPages(parse(SITE_PLAN));
  expect(plan).toHaveLength(1);
  expect(plan[0].svg).toContain('>Discovery</text>');
  expect(plan[0].alt).toContain('Content audit: 2027-03-08, 5 days, 60%');
  expect(calPages(parse('---\nview: gantt\n---\n'))[0].svg).toContain('No tasks yet');
  // An empty calendar draws this month.
  expect(def.view('')).toHaveLength(1);
});

test('iCalendar has all-day events, times, repeat rules and folded lines', () => {
  const ics = calToIcs(
    parse(
      '---\nzone: America/New_York\n---\n- 2020-01-03 to 2020-01-04: Offsite {every=week times=9}\n- 2019-12-31 19:00-20:30: Call {every=month until=2020-01-04}\n- 2020-01-06: Birthday {every=year}\n- 2020-01-07: Once, with; marks\n- 2020-01-08: Half {done=50%}\n',
    ),
    Date.UTC(2026, 0, 2, 3, 4),
  );
  expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//TinyLittleOffice//Calendar//EN\r\n')).toBe(true);
  expect(ics).toContain('DTSTAMP:20260102T030400Z');
  expect(ics).toContain('DTSTART;VALUE=DATE:20200103\r\nDTEND;VALUE=DATE:20200105\r\nRRULE:FREQ=WEEKLY;COUNT=9\r\nSUMMARY:Offsite');
  expect(ics).toContain('DTSTART;TZID=America/New_York:20191231T190000\r\nDTEND;TZID=America/New_York:20191231T203000\r\nRRULE:FREQ=MONTHLY;UNTIL=20200105T045900Z\r\nSUMMARY:Call');
  expect(ics).toContain('RRULE:FREQ=YEARLY\r\nSUMMARY:Birthday');
  expect(ics).toContain('SUMMARY:Once\\, with\\; marks');
  expect(ics).toContain('DESCRIPTION:50% done');
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(5);
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  // No line is over 75 octets, no character is split, and a continuation starts with a space.
  const long = icsFold('SUMMARY:' + 'é'.repeat(60));
  const enc = new TextEncoder();
  for (const line of long.split('\r\n')) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
  expect(
    long
      .split('\r\n')
      .slice(1)
      .every((l) => l.startsWith(' ')),
  ).toBe(true);
  expect(long.replace(/\r\n /g, '')).toBe('SUMMARY:' + 'é'.repeat(60));
});

test("CSV has a calendar's events, or a schedule's tasks with their level", () => {
  expect(calToCsv(parse(DOC))).toBe(
    'What,Start,End,Repeats,Color\r\nLaunch,2027-03-01,2027-03-01,,\r\nOffsite,2027-03-01,2027-03-03,,Sam\r\nRetro,2027-03-10 09:00,2027-03-10 10:30,"Every week, 6 times",\r\n',
  );
  const plan = calToCsv(parse(SITE_PLAN), ';');
  expect(plan.split('\r\n').slice(0, 3)).toEqual(['Task;Level;Start;End;Days;Done %', 'Discovery;1;2027-03-01;2027-03-12;12;80', 'Stakeholder interviews;2;2027-03-01;2027-03-03;3;100']);
});

test('the templates are canonical, and the definition names its exports', async () => {
  for (const tpl of templates()) expect(write(parse(tpl.doc))).toBe(tpl.doc);
  expect((await def.templates()).map((x) => x.id)).toEqual([
    'family',
    'school',
    'bills',
    'volunteers',
    'holidays',
    'fixtures',
    'garden',
    'content',
    'editorial',
    'training',
    'project',
    'conference',
    'festival',
  ]);
  expect(def.exports!.map((e) => e.ext)).toEqual(['ics', 'csv']);
  expect(def.retitle(DOC, 'Team')).toBe(DOC.replace('green: Sam\n', 'green: Sam\ntitle: Team\n'));
  expect(def.title(def.retitle(DOC, 'Team'))).toBe('Team');
});

test('each template is a complete calendar that draws', () => {
  for (const tpl of templates()) {
    const doc = parse(tpl.doc);
    const v = readCal(doc);
    expect([def.title(tpl.doc), tpl.name, tpl.blurb].every(Boolean), tpl.id).toBe(true);
    expect(
      doc.blocks.every((b) => b.k === 'li'),
      tpl.id,
    ).toBe(true);
    expect(v.items, tpl.id).toHaveLength(doc.blocks.length);
    expect(
      v.items.every((i) => i.words.length > 2),
      tpl.id,
    ).toBe(true);
    // A color on an item must be a calendar color. On a calendar the head's legend must have it.
    for (const i of v.items) if (i.block.a?.kv?.color) expect(v.gantt || !!v.legend[i.color], `${tpl.id}: ${i.words}`).toBe(true);
    // No template sets a zone, so times are the reader's.
    expect(v.zone, tpl.id).toBe('');
    const [page] = calPages(doc, true);
    expect(page.svg.length, tpl.id).toBeGreaterThan(500);
    expect(page.svg, tpl.id).not.toContain('No tasks yet');
  }
  // The training plan and the project are schedules, and the rest are months.
  expect(
    templates()
      .filter((x) => readCal(parse(x.doc)).gantt)
      .map((x) => x.id),
  ).toEqual(['training', 'project']);
  // The training plan is partly done: two weeks are ticked and the third is nearly complete.
  const run = ganttBars(readCal(parse(templates().find((x) => x.id === 'training')!.doc)));
  expect(run.slice(1, 4).map((b) => b.done)).toEqual([100, 100, 70]);
  expect(run.at(-1)!.item.words).toBe('Race day: 9 am start, 1:55 the goal');
});

const PLAN = '---\nview: gantt\n---\n- 2027-03-01 to 2027-03-05: Design\n  - 2027-03-01 to 2027-03-02: Sketch {done=50%}\n  - 2027-03-03 to 2027-03-05: Draw\n- 2027-03-08 to 2027-03-10: Build\n';
const item = (doc: Doc, at: number) => readCal(doc).items.find((i) => i.at === at)!;

test('task rows can be moved, nested, outdented, duplicated and copied', () => {
  expect(run(PLAN, (d) => moveTasks(d, { from: 0, to: 3 }, 1)!)).toBe(
    '---\nview: gantt\n---\n- 2027-03-08 to 2027-03-10: Build\n- 2027-03-01 to 2027-03-05: Design\n  - 2027-03-01 to 2027-03-02: Sketch {done=50%}\n  - 2027-03-03 to 2027-03-05: Draw\n',
  );
  expect(moveTasks(parse(PLAN), { from: 0, to: 3 }, -1)).toBeNull();
  // A subtask moves only among its siblings.
  expect(moveTasks(parse(PLAN), { from: 2, to: 3 }, 1)).toBeNull();
  expect(run(PLAN, (d) => shiftTasks(d, { from: 3, to: 4 }, 1)!)).toBe(PLAN.replace('- 2027-03-08', '  - 2027-03-08'));
  expect(shiftTasks(parse(PLAN), { from: 0, to: 3 }, 1)).toBeNull();
  expect(shiftTasks(parse(PLAN), { from: 0, to: 3 }, -1)).toBeNull();
  expect(run(PLAN, (d) => shiftTasks(d, { from: 1, to: 3 }, -1)!)).toBe(PLAN.replace('  - 2027-03-01 to 2027-03-02', '- 2027-03-01 to 2027-03-02').replace('  - 2027-03-03', '- 2027-03-03'));
  expect(run(PLAN, (d) => duplicateTasks(d, { from: 3, to: 4 }).ops)).toBe(PLAN + '- 2027-03-08 to 2027-03-10: Build\n');
  expect(duplicateTasks(parse(PLAN), { from: 1, to: 2 }).at).toBe(2);
  expect(write({ head: {}, blocks: copyTasks(parse(PLAN), { from: 1, to: 3 }) })).toBe('- 2027-03-01 to 2027-03-02: Sketch {done=50%}\n- 2027-03-03 to 2027-03-05: Draw\n');
  expect(mapAt([{ op: 'move', at: 0, n: 3, to: 1 }], 3)).toBe(0);
  expect(mapAt([{ op: 'splice', at: 0, n: 1, blocks: [] }], 0)).toBe(-1);
});

test('tasks can be edited, ticked, split, joined and deleted in place', () => {
  const doc = parse(PLAN);
  const v = readCal(doc);
  expect(run(PLAN, (d) => setLabel(v, item(d, 3), [{ t: 'Ship', b: true }]))).toBe(PLAN.replace(': Build', ': **Ship**'));
  expect(run(PLAN, (d) => toggleDone(v, item(d, 1)))).toBe(PLAN.replace('  - 2027-03-01 to 2027-03-02: Sketch {done=50%}', '  - [x] 2027-03-01 to 2027-03-02: Sketch'));
  const ticked = PLAN.replace('  - 2027-03-03', '  - [x] 2027-03-03');
  expect(run(ticked, (d) => toggleDone(readCal(d), item(d, 2)))).toBe(PLAN);
  // Enter at the end adds the next task on the same days. If the task has parts, the new one is its first part.
  const end = enterTask(doc, v, item(doc, 3), 5);
  expect(write(applyAll(doc, end.ops))).toBe(PLAN + '- 2027-03-08 to 2027-03-10:\n');
  expect([end.at, end.offset]).toEqual([4, 0]);
  expect(write(applyAll(doc, enterTask(doc, v, item(doc, 0), 6).ops))).toBe(PLAN.replace('Design\n', 'Design\n  - 2027-03-01 to 2027-03-05:\n'));
  const start = enterTask(doc, v, item(doc, 3), 0);
  expect(write(applyAll(doc, start.ops))).toBe(PLAN.replace('- 2027-03-08 to 2027-03-10: Build', '- 2027-03-08 to 2027-03-10:\n- 2027-03-08 to 2027-03-10: Build'));
  expect(start.at).toBe(4);
  const mid = enterTask(doc, v, item(doc, 3), 2);
  expect(write(applyAll(doc, mid.ops))).toBe(PLAN.replace(': Build', ': Bu\n- 2027-03-08 to 2027-03-10: ild'));
  // Backspace at the start joins the task before. Its parts stay in place.
  const back = joinTask(doc, v, item(doc, 3), 'back')!;
  expect(run(PLAN, () => back.ops)).toBe('---\nview: gantt\n---\n- 2027-03-01 to 2027-03-05: Design\n  - 2027-03-01 to 2027-03-02: Sketch {done=50%}\n  - 2027-03-03 to 2027-03-05: DrawBuild\n');
  expect([back.at, back.offset]).toEqual([2, 4]);
  const fwd = joinTask(doc, v, item(doc, 0), 'forward')!;
  expect(run(PLAN, () => fwd.ops)).toBe('---\nview: gantt\n---\n- 2027-03-01 to 2027-03-05: DesignSketch\n  - 2027-03-03 to 2027-03-05: Draw\n- 2027-03-08 to 2027-03-10: Build\n');
  expect(joinTask(doc, v, item(doc, 0), 'back')).toBeNull();
  // An empty task is removed and its parts move up a level.
  const empty = PLAN.replace(': Design', ':');
  const gone = joinTask(parse(empty), readCal(parse(empty)), item(parse(empty), 0), 'back')!;
  expect(run(empty, () => gone.ops)).toBe('---\nview: gantt\n---\n- 2027-03-01 to 2027-03-02: Sketch {done=50%}\n- 2027-03-03 to 2027-03-05: Draw\n- 2027-03-08 to 2027-03-10: Build\n');
  expect([gone.at, gone.offset]).toEqual([0, 0]);
});

test('pasted items keep their dates or go to the target day', () => {
  const doc = parse(DOC);
  const v = readCal(doc);
  const blocks = parse('- 2027-03-01 to 2027-03-03: Fair {color=green}\nPicnic\n').blocks;
  const onDay = pasteItems(doc, v, blocks, null, 0, day(2027, 3, 20))!;
  expect(run(DOC, () => onDay.ops)).toBe(DOC + '- 2027-03-20 to 2027-03-22: Fair {color=green}\n- 2027-03-20: Picnic\n');
  const own = pasteItems(doc, v, parse('- 2027-03-02: Lunch\n').blocks, null, 0)!;
  expect(run(DOC, () => own.ops)).toBe(DOC.replace('- 2027-03-10', '- 2027-03-02: Lunch\n- 2027-03-10'));
  expect(own.from).toBe(2);
  const plan = parse(PLAN);
  const swap = pasteItems(plan, readCal(plan), parse('- 2027-04-01: A\n  - 2027-04-02: B\n').blocks, { from: 3, to: 4 }, 0)!;
  expect(run(PLAN, () => swap.ops)).toBe(PLAN.replace('- 2027-03-08 to 2027-03-10: Build\n', '- 2027-04-01: A\n  - 2027-04-02: B\n'));
  expect([swap.from, swap.to]).toEqual([3, 5]);
  expect(pasteItems(doc, v, [], null, 0)).toBeNull();
});

test("without a zone a calendar uses the reader's, and with one it keeps it", () => {
  const shown = (v: ReturnType<typeof readCal>, words: string, zone: string) => {
    const i = v.items.find((x) => x.words.startsWith(words))!;
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(spanStartMs(i));
  };
  const shifts = templates().find((x) => x.id === 'volunteers')!.doc;
  const at = shifts.split('\n').find((l) => / 17:30-/.test(l))!;
  const words = at.replace(/^- [^:]+ \d\d:\d\d-\d\d:\d\d: /, '').replace(/ \{.*$/, '');
  const ny = readCal(parse(shifts), 'America/New_York');
  expect(ny.zone).toBe('');
  expect(ny.tz).toBe('America/New_York');
  expect(shown(ny, words, 'America/New_York')).toBe('5:30 PM');
  // Read in Tokyo, the same template is 5:30 PM in Tokyo.
  expect(shown(readCal(parse(shifts), 'Asia/Tokyo'), words, 'Asia/Tokyo')).toBe('5:30 PM');
  // With a zone in the document, 17:30 in London is 12:30 PM in New York.
  const london = readCal(parse('---\nzone: Europe/London\n---\n- 2026-11-04 17:30-19:30: Packing\n'), 'America/New_York');
  expect(london.tz).toBe('Europe/London');
  expect(shown(london, 'Packing', 'America/New_York')).toBe('12:30 PM');
  // If no reader's zone is given, this device's is used.
  expect(readCal(parse(shifts)).tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test("a time is read only at the start or end of an event's words", () => {
  const read = (s: string, half = true) => {
    const x = timeIn(s, half);
    if (!x) return null;
    const clock = (n: number) => `${Math.floor(n / 60) % 24}:${String(n % 60).padStart(2, '0')}`;
    return `${clock(x.from)}-${clock(x.from + x.dur)} ${s.slice(0, x.at) + s.slice(x.end)}`;
  };
  expect(read('Standup 10am')).toBe('10:00-11:00 Standup');
  expect(read('Lunch 12:30-1:30')).toBe('12:30-13:30 Lunch');
  expect(read('Lunch 12:30-1:30', false)).toBe('12:30-13:30 Lunch');
  expect(read('10:15 a.m. to 11 a.m. Dentist')).toBe('10:15-11:00 Dentist');
  expect(read('Chat 9-5pm')).toBe('9:00-17:00 Chat');
  expect(read('Call 11-1pm')).toBe('11:00-13:00 Call');
  expect(read('Party 10pm–1am')).toBe('22:00-1:00 Party');
  expect(read('Tea at 3:30')).toBe('15:30-16:30 Tea');
  expect(read('Tea @ 3:30', false)).toBe('3:30-4:30 Tea');
  // An hour over 12 means a 24-hour clock, so the other hour is not in the afternoon.
  expect(read('Night shift 20:00-09:00')).toBe('20:00-9:00 Night shift');
  expect(read('Night shift 20:00-09:00', false)).toBe('20:00-9:00 Night shift');
  expect(read('Shift 6:00-14:00')).toBe('6:00-14:00 Shift');
  expect(read('Walk 1:30-2:30')).toBe('13:30-14:30 Walk');
  // Alone, "3:16" may be a verse or a score: the time is set and the words stay.
  expect(read('Standup 10:30')).toBe('10:30-11:30 Standup 10:30');
  expect(read('Bible study John 3:16', false)).toBe('3:16-4:16 Bible study John 3:16');
  expect(['Ratio 4:30', 'Psalm 23:10', '3:16 again'].map((s) => read(s)!.replace(/^\S+ /, ''))).toEqual(['Ratio 4:30', 'Psalm 23:10', '3:16 again']);
  expect(read('Noon 12pm')).toBe('12:00-13:00 Noon');
  expect(read('Room 12 10am')).toBe('10:00-11:00 Room 12');
  for (const s of ['Launch', 'Party 2027', 'Room 12', 'Won 3-1', 'Meet 10am sharp', 'Bus 25:00', 'Bus 13pm', '10am', '10amish talk', 'Repeat 9:75', '']) expect(read(s), s).toBeNull();
});

test('a time written in 12-hour or 24-hour form reads back the same', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 1439 }), fc.integer({ min: 1, max: 1439 }), fc.boolean(), (from, dur, half) => {
      const to = (from + dur) % 1440;
      const two = (n: number) => String(n).padStart(2, '0');
      const twelve = (n: number) => `${Math.floor(n / 60) % 12 || 12}:${two(n % 60)}${n < 720 ? 'am' : 'pm'}`;
      expect(timeIn(`Call ${twelve(from)}-${twelve(to)}`, half)).toEqual({ from, dur, at: 4, end: 4 + 2 + twelve(from).length + twelve(to).length });
    }),
  );
});

test('a night shift ends at the same time on the clock when it repeats over, or is moved over, a clock change', () => {
  const zone = 'America/New_York';
  const doc = parse('---\nzone: America/New_York\n---\n- 2027-03-06 22:00 to 2027-03-07 06:00: Shift {every=week times=3}\n');
  const v = readCal(doc);
  const ends = occurrences(v.items[0], v.items[0].start / 1440 - 2, v.items[0].start / 1440 + 30, zone).map((s) => {
    const p = utcToParts((s.start + s.dur) * 60000, zone);
    return [p.d, p.h, p.min];
  });
  expect(ends).toEqual([
    [7, 6, 0],
    [14, 6, 0],
    [21, 6, 0],
  ]);
  expect(write(applyAll(doc, moveItem(v, v.items[0], 7)))).toContain('2027-03-13 22:00 to 2027-03-14 06:00: Shift');
  // Back in November, when the night is an hour longer.
  const fall = readCal(parse('---\nzone: America/New_York\n---\n- 2027-10-30 22:00 to 2027-10-31 06:00: Shift\n'));
  expect(write(applyAll(parse('---\nzone: America/New_York\n---\n- 2027-10-30 22:00 to 2027-10-31 06:00: Shift\n'), moveItem(fall, fall.items[0], 7)))).toContain(
    '2027-11-06 22:00 to 2027-11-07 06:00: Shift',
  );
});
