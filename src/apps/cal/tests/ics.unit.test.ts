// The Calendar's iCalendar file, read by a small reader of its own: every event starts and ends when the app shows it.
import { expect, test } from 'vitest';
import { parse } from '../../../doc/index.ts';
import { icsFold, icsText } from '../../../kit/file/ics.ts';
import { occurrences, readCal, spanEndMs, spanStartMs } from '../model.ts';
import { calToIcs } from '../view.ts';

const MIN = 60000;
const DAY = 86400000;
/** "20270308T090000" or "20270308" as ms, as if the clock were UTC. */
const clock = (s: string): number => {
  const [y, m, d, h, min, sec] = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z?)?$/
    .exec(s)!
    .slice(1)
    .map((x) => +(x ?? 0));
  return Date.UTC(y, m - 1, d, h, min, sec);
};
const offset = (s: string): number => (s[0] === '-' ? -1 : 1) * (+s.slice(1, 3) * 60 + +s.slice(3, 5)) * MIN;

interface Line {
  name: string;
  params: string;
  value: string;
}
const linesOf = (ics: string): Line[] =>
  ics
    .replace(/\r\n /g, '')
    .split('\r\n')
    .filter(Boolean)
    .map((l) => {
      const m = /^([A-Z-]+)((?:;[A-Z]+=(?:"[^"]*"|[^;:"]*))*):(.*)$/.exec(l)!;
      expect(m, l).not.toBeNull();
      return { name: m[1], params: m[2], value: m[3] };
    });
/** The lines of each component of one kind. */
function componentsOf(all: Line[], kind: string): Line[][] {
  const out: Line[][] = [];
  let open: Line[] | null = null;
  for (const l of all) {
    if (l.name === 'BEGIN' && l.value === kind) out.push((open = []));
    else if (l.name === 'END' && l.value === kind) open = null;
    else open?.push(l);
  }
  return out;
}

/** A local time as an instant by a VTIMEZONE's own changes: the first of two, and past a skipped hour by the offset before it (RFC 5545, 3.3.5). */
function zoneReader(tz: Line[]): { of: (local: number) => number; offsetAt: (ms: number) => number } {
  const changes = [...componentsOf(tz, 'STANDARD'), ...componentsOf(tz, 'DAYLIGHT')]
    .flatMap((c) => {
      const get = (n: string) => c.filter((l) => l.name === n).map((l) => l.value);
      const [from, to] = [offset(get('TZOFFSETFROM')[0]), offset(get('TZOFFSETTO')[0])];
      const at = new Set([...get('DTSTART'), ...get('RDATE').flatMap((v) => v.split(','))]);
      return [...at].map((s) => ({ at: clock(s) - from, from, to }));
    })
    .sort((a, b) => a.at - b.at);
  const offsetAt = (ms: number) => changes.filter((c) => c.at <= ms).at(-1)?.to ?? NaN;
  const of = (local: number) => {
    const found = [...new Set(changes.flatMap((c) => [c.from, c.to]))].filter((o) => offsetAt(local - o) === o).map((o) => local - o);
    if (found.length) return Math.min(...found);
    const gap = changes.find((c) => local - c.to < c.at && c.at <= local - c.from)!;
    expect(gap, new Date(local).toISOString()).toBeDefined();
    return local - gap.from;
  };
  return { of, offsetAt };
}

/** The start and end of every event in a file, up to a time. */
function expand(ics: string, toMs: number): string[] {
  const all = linesOf(ics);
  const zones = new Map(componentsOf(all, 'VTIMEZONE').map((z) => [z.find((l) => l.name === 'TZID')!.value, zoneReader(z)]));
  const out: string[] = [];
  for (const e of componentsOf(all, 'VEVENT')) {
    const get = (n: string) => e.find((l) => l.name === n)!;
    const when = (l: Line) => {
      const zone = /TZID="?([^";]+)/.exec(l.params)?.[1];
      const read = zone === undefined ? { of: (x: number) => x, offsetAt: () => 0 } : zones.get(zone)!;
      expect(read, zone).toBeDefined();
      expect(zone !== undefined || l.value.endsWith('Z') || l.params === ';VALUE=DATE').toBe(true);
      return { ...read, local: clock(l.value) };
    };
    const [a, b] = [when(get('DTSTART')), when(get('DTEND'))];
    const rule = Object.fromEntries((e.find((l) => l.name === 'RRULE')?.value ?? 'COUNT=1').split(';').map((p) => p.split('=')));
    if (rule.UNTIL) expect(rule.UNTIL.endsWith('Z')).toBe(!get('DTSTART').params.includes('VALUE=DATE'));
    const first = new Date(a.local);
    let seen = 0;
    for (let n = 0; seen < +(rule.COUNT ?? Infinity); n++) {
      const [y, m, d] = [first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate()];
      const day = rule.FREQ === 'MONTHLY' ? Date.UTC(y, m + n, d) : rule.FREQ === 'YEARLY' ? Date.UTC(y + n, m, d) : Date.UTC(y, m, d) + n * (rule.FREQ === 'WEEKLY' ? 7 : 1) * DAY;
      const local = day + (a.local % DAY);
      const start = a.of(local);
      if (start > toMs || (rule.UNTIL && start > clock(rule.UNTIL))) break;
      if (/^(MONTHLY|YEARLY)$/.test(rule.FREQ) && new Date(day).getUTCDate() !== d) continue;
      seen++;
      // The end is as long after the start on the zone's clock as the first one's is.
      const end = b.of(start + a.offsetAt(start) + b.local - a.local);
      out.push(`${new Date(start).toISOString()} ${new Date(end).toISOString()} ${get('SUMMARY').value}`);
    }
  }
  return out.sort();
}

/** The same from the app's own `occurrences`. */
function shown(text: string, toMs: number, reader?: string): string[] {
  const v = readCal(parse(text), reader);
  return v.items
    .flatMap((s) => occurrences(s, 0, toMs / DAY + 1, v.tz).map((o) => [spanStartMs(o), spanEndMs(o), o.words] as const))
    .filter(([a]) => a <= toMs)
    .map(([a, b, w]) => `${new Date(a).toISOString()} ${new Date(b).toISOString()} ${w}`)
    .sort();
}

const same = (text: string, toMs = Date.UTC(2032, 0, 1)) => {
  const ics = calToIcs(parse(text), 0);
  const [got, want] = [expand(ics, toMs), shown(text, toMs)];
  const at = want.findIndex((w, i) => w !== got[i]);
  expect([got[at], got.length], text).toEqual([want[at], want.length]);
  return { ics, want };
};
const cal = (zone: string, ...items: string[]) => `---\nzone: ${zone}\n---\n${items.map((i) => `- ${i}\n`).join('')}`;

test('a repeat in the file is on the days and at the times the app shows', () => {
  const weekly = same(cal('America/New_York', '2027-03-08 09:00-10:00: Standup {every=week}'));
  expect(weekly.want.slice(0, 2).map((s) => s.slice(0, 16))).toEqual(['2027-03-08T14:00', '2027-03-15T13:00']);
  expect(weekly.ics).toContain('DTSTART;TZID=America/New_York:20270308T090000\r\nDTEND;TZID=America/New_York:20270308T100000\r\nRRULE:FREQ=WEEKLY\r\n');
  const month = same(cal('America/New_York', '2027-01-31 21:00: Rent {every=month times=3}'));
  expect(month.want.map((s) => s.slice(0, 16))).toEqual(['2027-02-01T02:00', '2027-04-01T01:00', '2027-06-01T01:00']);
});

test('repeats agree with the app across zones, clock changes and skipped or repeated hours', () => {
  const zones = [
    'America/New_York',
    'Europe/Berlin',
    'Europe/Dublin',
    'Australia/Lord_Howe',
    'America/Santiago',
    'Africa/Casablanca',
    'Asia/Gaza',
    'Pacific/Apia',
    'America/Phoenix',
    'Asia/Kolkata',
    'Asia/Kathmandu',
    'UTC',
  ];
  for (const zone of zones)
    same(
      cal(
        zone,
        '2026-10-25 02:30-03:00: Daily {every=day}',
        '2026-11-01 01:30-01:45: Repeated hour {every=week}',
        '2027-01-31 21:00: Month end {every=month times=9}',
        '2027-02-07 00:15-00:30: Midnight {every=month until=2029-04-07}',
        '2027-03-13 22:00 to 2027-03-14 06:00: Night shift {every=week times=60}',
        '2027-03-13 22:00 to 2027-03-14 02:30: Ends in a skipped hour {every=week}',
        '2028-02-29 23:59: Leap {every=year times=2}',
        '2027-05-01 23:30-23:45: Until its last day {every=day until=2027-11-08}',
        '2027-06-01 12:00: Once',
        '2027-01-31 to 2027-02-01: All day {every=month}',
        '2028-02-29: Leap day {every=year}',
      ),
      Date.UTC(2030, 6, 1),
    );
});

test('a repeat over before it starts is not in the file, and a zone written as an offset is quoted', () => {
  expect(same(cal('UTC', '2027-03-01 09:00: Never {every=week until=2027-02-01}', '2027-03-02: Nor this {every=day until=2027-02-01}')).ics).not.toContain('VEVENT');
  expect(same(cal('+05:30', '2027-03-01 09:00: Tea {every=week times=2}')).ics).toContain('DTSTART;TZID="+05:30":20270301T090000');
});

test('an endless repeat keeps its time for fifty years', () => {
  const end = Date.UTC(2077, 0, 1);
  same(cal('Europe/Berlin', '2027-03-01 09:00-10:00: Standup {every=week}'), end);
});

test('text is escaped, and folded at 75 octets without splitting a character', () => {
  expect(icsText('a; b, c\\d\r\ne\nf\rg\u0007')).toBe('a\\; b\\, c\\\\d\\ne\\nf\\ng');
  const enc = new TextEncoder();
  for (const ch of ['a', 'é', '漢', '😀', 'a漢', 'é😀;'])
    for (const lead of ['', 'x', 'xx', 'xxx']) {
      const line = `SUMMARY:${lead}${ch.repeat(80)}`;
      const folded = icsFold(line);
      expect(folded.replace(/\r\n /g, '')).toBe(line);
      for (const l of folded.split('\r\n')) {
        expect(enc.encode(l).length).toBeLessThanOrEqual(75);
        expect(l.isWellFormed()).toBe(true);
      }
    }
});
