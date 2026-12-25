/**
 * The Calendar's model. A span is a list item that starts with its dates:
 *
 *   ---
 *   zone: America/New_York
 *   green: Sam
 *   ---
 *   - 2027-03-01: Launch                                a day, the same date everywhere
 *   - 2027-03-01 to 2027-03-03: Offsite {color=green}   several days
 *   - 2027-03-10 09:00-10:30: Retro {every=week}        a time, in the head's zone
 *   - 2027-03-10 22:00 to 2027-03-11 01:00: Party       a time that runs past midnight
 *
 * A timed span is an instant, written in the document's zone. A document without a zone is read in its reader's, so a
 * template's 17:30 is 17:30 everywhere. The head names what a color stands for ("green: Sam").
 *
 * A span repeats with `every=day`, `week`, `month` or `year`, limited by `times=9` or `until=2027-06-01`. A timed
 * repeat keeps its time of day across a clock change.
 *
 * With `view: gantt` in the head the items are a schedule: depth nests a task, `{done=40%}` is its progress, `- [x]`
 * means done, and a task with subtasks covers them.
 *
 * Days are counted from 1970-01-01, and a timed start is minutes since 1970 UTC. Every command returns the operations
 * that make the change.
 */
import {
  applyAll,
  attr,
  dayToYmd,
  family,
  isAtomic,
  normalRuns,
  plainText,
  removeItem,
  runLength,
  sliceRuns,
  ymdString,
  ymdToDay,
  type Attrs,
  type Block,
  type Doc,
  type Op,
  type Run,
} from '../../doc/index.ts';
import { ACCENT } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { clockString, dayString, isValidZone, localZone, offsetMinutes, partsToUtc, utcToParts } from './tz.ts';

export type Li = Extract<Block, { k: 'li' }>;
export type Every = 'd' | 'w' | 'm' | 'y';

export interface Repeat {
  every: Every;
  /** The number of occurrences, including the first. */
  count?: number;
  /** The last day an occurrence may start on. Without this or `count`, it repeats forever. */
  until?: number;
}

export interface Span {
  kind: 'd' | 't';
  /** For 'd', a day counted from 1970. For 't', minutes since 1970 UTC. */
  start: number;
  /** For 'd', whole days, at least 1. For 't', minutes, at least 0. */
  dur: number;
  /** A key of CAL_COLORS, or '' for the default. */
  color: string;
  repeat?: Repeat;
}

/** A span as the dialog edits it. */
export interface Draft extends Span {
  label: Run[];
  /** Progress, 0 to 100. */
  done: number;
}

export interface Item extends Draft {
  /** The item's block index in the document. */
  at: number;
  block: Li;
  depth: number;
  /** The label as plain text. */
  words: string;
}

export interface CalView {
  /** The document's zone, or ''. */
  zone: string;
  /** The zone its times are read and written in: the document's, else the reader's. */
  tz: string;
  /** What each color stands for, by key. */
  legend: Record<string, string>;
  items: Item[];
  /** Drawn as a schedule: `view: gantt`. */
  gantt: boolean;
}

/** The colors of a span. The key is used in the view, and `word` in the document. */
export const CAL_COLORS: Record<string, { word: string; name: () => string; hex: string }> = {
  '': { word: 'indigo', name: () => t('common-indigo'), hex: ACCENT },
  r: { word: 'red', name: () => t('common-red'), hex: '#b3261e' },
  o: { word: 'orange', name: () => t('common-orange'), hex: '#d55e00' },
  g: { word: 'green', name: () => t('common-green'), hex: '#009e73' },
  b: { word: 'blue', name: () => t('common-blue'), hex: '#0072b2' },
  p: { word: 'purple', name: () => t('common-purple'), hex: '#a05ca8' },
};

/** Each repeat as the document writes it. */
export const EVERY: Record<Every, string> = { d: 'day', w: 'week', m: 'month', y: 'year' };
const EVERY_WORDS: Record<Every, () => string> = { d: () => t('cal-every-day'), w: () => t('cal-every-week'), m: () => t('cal-every-month'), y: () => t('cal-every-year') };
export const everyText = (e: Every) => EVERY_WORDS[e]();

/** A repeat in words: "Every week", "Every week, 9 times", "Every week until 2027-06-01". */
export function repeatText(r: Repeat): string {
  const every = everyText(r.every);
  return r.count ? t('cal-every-n-times', { every, n: r.count }) : r.until !== undefined ? t('cal-every-until-date', { every, date: dayString(r.until) }) : every;
}

/** The deepest a task nests in a schedule. */
export const MAX_DEPTH = 3;
const MANAGED = ['color', 'every', 'times', 'until', 'done'];
const DAY_MS = 86400000;

/** A color's key from its word ("green") or letter ("g"). Undefined for any other color. */
function colorKey(v: string | undefined): string | undefined {
  const s = v?.trim().toLowerCase() ?? '';
  if (!s) return undefined;
  return Object.keys(CAL_COLORS).find((k) => (k && k === s) || CAL_COLORS[k].word === s);
}
/** "2027-03-01" as a day counted from 1970, or null. */
export function dayOf(s: string | undefined): number | null {
  const m = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(s?.trim() ?? '');
  return m ? ymdToDay(+m[1], +m[2], +m[3]) : null;
}
/** The minute since 1970 UTC at which a clock in `zone` reads h:min on a day. */
export function clockMinutes(day: number, h: number, min: number, zone: string): number {
  const { y, m, d } = dayToYmd(day);
  return Math.round(partsToUtc(y, m, d, h, min, zone) / 60000);
}
const offsetAt = (minute: number, zone: string) => offsetMinutes(minute * 60000, zone);
/** How long a timed span is by the clock in `zone`: 10pm to 6am is eight hours, whatever clock change is between. */
export function clockLength(s: Span, zone: string): number {
  const long = s.dur + offsetAt(s.start + s.dur, zone) - offsetAt(s.start, zone);
  return long > 0 ? long : s.dur;
}
/** The minutes from `start` to `long` minutes later by the clock. An end in the hour a clock skips is `long` minutes on. */
export function lengthFrom(start: number, long: number, zone: string): number {
  const p = utcToParts(start * 60000, zone);
  const dur = clockMinutes(ymdToDay(p.y, p.m, p.d), p.h, p.min + long, zone) - start;
  return dur > 0 ? dur : long;
}
export const spanStartMs = (s: Span): number => (s.kind === 'd' ? s.start * DAY_MS : s.start * 60000);
export const spanEndMs = (s: Span): number => (s.kind === 'd' ? (s.start + s.dur) * DAY_MS : (s.start + s.dur) * 60000);

/** The first and last days a span covers. For a timed span, in `zone`. */
export function spanDays(s: Span, zone: string): [number, number] {
  if (s.kind === 'd') return [s.start, s.start + s.dur - 1];
  const a = utcToParts(spanStartMs(s), zone);
  const b = utcToParts(Math.max(spanStartMs(s), spanEndMs(s) - 1), zone);
  return [ymdToDay(a.y, a.m, a.d), ymdToDay(b.y, b.m, b.d)];
}

const TIME = String.raw`([01]?\d|2[0-4]):([0-5]\d)(?!\d)`;
const START = new RegExp(String.raw`^(?:\s+|\s*[–-]\s*)${TIME}`);
const END_DAY = String.raw`^\s*(?:to|–|-)\s*(?:(\d{4})-(\d\d?)-(\d\d?)`;
const LAST_DAY = new RegExp(`${END_DAY})`);
const END = new RegExp(String.raw`${END_DAY}(?:\s+${TIME})?|${TIME})`);

/**
 * Reads the dates at the start of an item, and the number of characters they take, with the ": " after them:
 * "2027-03-01", "2027-03-01 to 2027-03-03", "2027-03-10 09:00", "2027-03-10 09:00-10:30", "2027-03-10 22:00 to
 * 2027-03-11 01:00". An end time before the start time is on the next day. What cannot be a start or an end, such as
 * a day before the first, is part of the words, so that an edit keeps it.
 */
export function readWhen(text: string, zone: string): { kind: 'd' | 't'; start: number; dur: number; used: number } | null {
  const date = /^(\d{4})-(\d\d?)-(\d\d?)/.exec(text);
  if (!date) return null;
  const a = ymdToDay(+date[1], +date[2], +date[3]);
  let rest = text.slice(date[0].length);
  const t0 = START.exec(rest);
  if (t0) rest = rest.slice(t0[0].length);
  const from = t0 ? +t0[1] * 60 + +t0[2] : 0;
  const end = (t0 ? END : LAST_DAY).exec(rest);
  const b = end?.[1] ? ymdToDay(+end[1], +end[2], +end[3]) : a;
  // Minutes by the clock from the start to the end.
  let long = (b - a) * 1440;
  if (end?.[4] ?? end?.[6]) long += +(end[4] ?? end[6]) * 60 + +(end[5] ?? end[7]) - from;
  if (end?.[6] && long < 0) long += 1440;
  if (end && long >= 0) rest = rest.slice(end[0].length);
  const used = text.length - rest.length + /^\s*:?\s*/.exec(rest)![0].length;
  if (!t0) return { kind: 'd', start: a, dur: Math.max(1, b - a + 1), used };
  const start = clockMinutes(a, 0, from, zone);
  return { kind: 't', start, dur: long > 0 ? lengthFrom(start, long, zone) : 0, used };
}

/** A typed time: "10am", "10:30", "12:30-1:30 pm", "9 to 11am", with an optional "at" or "@" before it. */
const HOUR = String.raw`(\d\d?)(?::([0-5]\d))?(?:\s?(am|pm|a\.m\.|p\.m\.))?`;
const SPOKEN = new RegExp(String.raw`(?:^|\s)(?:(?:at|@)\s*)?${HOUR}(?:\s?(?:-|–|to)\s?${HOUR})?`, 'gi');

/**
 * The time at the start or the end of an event's words, in minutes from midnight, and its place in them. Null when
 * there is none; a number alone is not a time. With `half`, for a twelve-hour clock, 1:00 to 6:59 without am or pm is
 * the afternoon. "3:16" alone may be a verse or a score, so it sets the time and stays in the words.
 */
export function timeIn(words: string, half: boolean): { from: number; dur: number; at: number; end: number } | null {
  for (const m of words.matchAll(SPOKEN)) {
    const [at, end] = [m.index, m.index + m[0].length];
    const [before, after] = [words.slice(0, at), words.slice(end)];
    if (before.trim() ? after.trim() : !/^\s+\S/.test(after)) continue;
    const [h1, m1, p1, h2, m2, p2] = m.slice(1);
    if (!(m1 || p1) && !(h2 && (m2 || p2))) continue;
    const minutes = (h: string, min: string | undefined, p: string | undefined): number => {
      if (p ? +h < 1 || +h > 12 : +h > 23) return NaN;
      return (p ? (+h % 12) + (/^p/i.test(p) ? 12 : 0) : +h) * 60 + +(min ?? 0);
    };
    // In "9-5pm" and "11-1pm" the start takes the end's am or pm, unless that puts it after the end.
    let from = minutes(h1, m1, p1 ?? (h2 ? p2 : undefined));
    let to = h2 ? minutes(h2, m2, p2) : 0;
    if (h2 && p2 && !p1 && from > to) from = (from + 720) % 1440;
    // An hour over 12 means a 24-hour clock.
    const day24 = [h1, h2].some((h) => +h > 12);
    if (!p1 && !p2 && half && !day24 && /^[1-6]$/.test(h1)) from += 720;
    if (!h2) to = from + 60;
    // In "12:30-1:30" and "10am-1" the end is the next such time after the start.
    if (h2 && !p2 && !day24 && to <= from && to + 720 > from) to += 720;
    if (Number.isNaN(from + to)) continue;
    const dur = to < from ? to + 1440 - from : to - from;
    if (!h2 && !p1 && !/^\s*(?:at|@)/i.test(m[0])) return { from, dur, at: words.length, end: words.length };
    return { from, dur, at: before.trimEnd().length, end: before.trim() ? words.length : end + after.search(/\S/) };
  }
  return null;
}

/** A span's dates as its item writes them, with times in `zone`. */
function whenText(s: Span, zone: string): string {
  if (s.kind === 'd') return dayString(s.start) + (s.dur > 1 ? ` to ${dayString(s.start + s.dur - 1)}` : '');
  const a = utcToParts(spanStartMs(s), zone);
  const b = utcToParts(spanEndMs(s), zone);
  const [da, db] = [ymdString(a.y, a.m, a.d), ymdString(b.y, b.m, b.d)];
  const [ta, tb] = [clockString(a), clockString(b)];
  return !s.dur ? `${da} ${ta}` : da === db ? `${da} ${ta}-${tb}` : `${da} ${ta} to ${db} ${tb}`;
}

/** The words at an item's start, up to the first icon or footnote. */
function leadOf(runs: Run[]): string {
  let s = '';
  for (const r of runs) {
    if (isAtomic(r)) break;
    s += r.t;
  }
  return s.split('\n')[0];
}

/** An item's color, repeat and progress, from its attributes. */
function readMarks(b: Li): Pick<Draft, 'color' | 'repeat' | 'done'> {
  const every = (Object.keys(EVERY) as Every[]).find((k) => k === attr(b, 'every') || EVERY[k] === attr(b, 'every')?.toLowerCase());
  let repeat: Repeat | undefined;
  if (every) {
    repeat = { every };
    const times = parseInt(attr(b, 'times') ?? '', 10);
    const until = dayOf(attr(b, 'until'));
    if (times > 0) repeat.count = times;
    else if (until !== null) repeat.until = until;
  }
  const done = b.done ? 100 : Math.round(Math.min(100, Math.max(0, parseFloat((attr(b, 'done') ?? '').replace('%', '')) || 0)));
  return { color: colorKey(attr(b, 'color')) ?? '', ...(repeat ? { repeat } : {}), done };
}

function readItem(b: Li, at: number, zone: string): Item | null {
  const when = readWhen(leadOf(b.runs), zone);
  if (!when) return null;
  const label = sliceRuns(b.runs, when.used, runLength(b.runs));
  const { used: _, ...span } = when;
  return { ...span, ...readMarks(b), label, at, block: b, depth: b.depth, words: plainText(label).replace(/\n/g, ' ').trim() };
}

/**
 * The spans of a document: its list items that start with a date, in order. Other blocks are ignored. `reader` is the
 * zone for a document that names none.
 */
export function readCal(doc: Doc, reader = localZone()): CalView {
  const named = doc.head.zone?.trim() ?? '';
  const zone = isValidZone(named) ? named : '';
  const tz = zone || (isValidZone(reader) ? reader : 'UTC');
  const legend: Record<string, string> = {};
  for (const [k, c] of Object.entries(CAL_COLORS)) {
    const name = doc.head[c.word]?.trim();
    if (name) legend[k] = name;
  }
  const items: Item[] = [];
  doc.blocks.forEach((b, at) => {
    if (b.k !== 'li') return;
    const item = readItem(b, at, tz);
    if (item) items.push(item);
  });
  return { zone, tz, legend, items, gantt: doc.head.view?.trim().toLowerCase() === 'gantt' };
}

/* ---------- repeats ---------- */

/**
 * A span's occurrences from one day to another, both included, each starting on its own day. Without a repeat, the
 * span itself. A timed span keeps its time of day in `zone`.
 */
export function occurrences<S extends Span>(s: S, fromDay: number, toDay: number, zone: string): S[] {
  const r = s.repeat;
  const [a, b] = spanDays(s, zone);
  if (!r) return b >= fromDay && a <= toDay ? [s] : [];
  const out: S[] = [];
  const clock = s.kind === 't' ? utcToParts(spanStartMs(s), zone) : null;
  const long = clock ? clockLength(s, zone) : 0;
  const p = clock ?? dayToYmd(a);
  const step = r.every === 'd' ? 1 : r.every === 'w' ? 7 : 0;
  // Days and weeks are regular, so skip the ones before `fromDay`. Months and years are counted from the start,
  // because a 31st skips the short months and only real occurrences count toward `count`.
  let n = step ? Math.max(0, Math.floor((fromDay - b) / step)) : 0;
  for (let seen = n; r.count === undefined || seen < r.count; n++) {
    const day = step ? a + n * step : ymdToDay(r.every === 'y' ? p.y + n : p.y, r.every === 'm' ? p.m + n : p.m, p.d);
    if (day > toDay || (r.until !== undefined && day > r.until)) break;
    if (!step && dayToYmd(day).d !== p.d) continue;
    seen++;
    if (day + b - a < fromDay) continue;
    const start = clock ? clockMinutes(day, clock.h, clock.min, zone) : day;
    out.push({ ...s, start, dur: clock ? lengthFrom(start, long, zone) : s.dur });
  }
  return out;
}

/** Today by this device's clock, as a day counted from 1970. */
export function today(now = new Date()): number {
  return ymdToDay(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** The day whose month a calendar opens on: the next event's, else the last one's, else today. */
export function openingDay(v: CalView, zone: string, nowMs = Date.now()): number {
  const now = utcToParts(nowMs, zone);
  const day = ymdToDay(now.y, now.m, now.d);
  const next = v.items.flatMap((s) => (s.repeat ? occurrences(s, day - 1, day + 400, zone).slice(0, 1) : spanEndMs(s) >= nowMs ? [s] : [])).sort((a, b) => spanStartMs(a) - spanStartMs(b))[0];
  const s = next ?? [...v.items].sort((a, b) => spanStartMs(a) - spanStartMs(b)).at(-1);
  return s ? spanDays(s, zone)[0] : day;
}

/* ---------- commands: each returns operations ---------- */

/**
 * The zone an edit writes its times in. In a document without a zone and without other timed items, it is the
 * viewer's, and the head records it. With timed items, it stays the reader's.
 */
export function writeZone(v: CalView, viewer: string, except?: Item): { zone: string; ops: Op[] } {
  if (v.zone) return { zone: v.zone, ops: [] };
  const timed = v.items.some((i) => i !== except && i.kind === 't');
  if (timed || !isValidZone(viewer) || viewer === 'UTC') return { zone: v.tz, ops: [] };
  return { zone: viewer, ops: [{ op: 'head', key: 'zone', value: viewer }] };
}

/** The item's block for a draft. Attributes that this app does not manage, or that the draft does not change, stay as typed. */
export function itemBlock(d: Draft, zone: string, base?: Li, depth = base?.depth ?? 0): Li {
  const kv: Record<string, string> = {};
  const was = base && readMarks(base);
  /** Copies attributes as typed. */
  const keep = (...keys: string[]) => {
    for (const k of keys) if (base?.a?.kv?.[k] !== undefined) kv[k] = base.a.kv[k];
  };
  if (was?.color === d.color) keep('color');
  else if (d.color && CAL_COLORS[d.color]) kv.color = CAL_COLORS[d.color].word;
  if (was && was.repeat?.every === d.repeat?.every && was.repeat?.count === d.repeat?.count && was.repeat?.until === d.repeat?.until) keep('every', 'times', 'until');
  else if (d.repeat) {
    kv.every = EVERY[d.repeat.every];
    if (d.repeat.count) kv.times = String(d.repeat.count);
    else if (d.repeat.until !== undefined) kv.until = dayString(d.repeat.until);
  }
  if (was?.done === d.done) keep('done');
  else if (d.done > 0 && d.done < 100) kv.done = `${Math.round(d.done)}%`;
  for (const [k, v] of Object.entries(base?.a?.kv ?? {})) if (!MANAGED.includes(k)) kv[k] = v;
  const a: Attrs = { ...(base?.a?.id ? { id: base.a.id } : {}), ...(base?.a?.cls?.length ? { cls: base.a.cls } : {}), ...(Object.keys(kv).length ? { kv } : {}) };
  const label = d.label.map((r) => ({ ...r, t: r.t.replace(/\n/g, ' ') }));
  const li: Li = { k: 'li', depth: Math.max(0, Math.min(MAX_DEPTH, depth)), runs: normalRuns([{ t: `${whenText(d, zone)}:${runLength(label) ? ' ' : ''}` }, ...label]) };
  if (base?.ord) li.ord = true;
  if (d.done >= 100) li.done = true;
  else if (base?.done === false) li.done = false;
  if (Object.keys(a).length) li.a = a;
  return li;
}

/** An item as a draft. */
export const draftOf = (i: Item): Draft => ({ kind: i.kind, start: i.start, dur: i.dur, color: i.color, ...(i.repeat ? { repeat: { ...i.repeat } } : {}), label: i.label, done: i.done });

/** A new all-day span. */
export const newDraft = (from: number, to = from, color = ''): Draft => ({ kind: 'd', start: Math.min(from, to), dur: Math.abs(to - from) + 1, color, label: [], done: 0 });

/** Where a new item goes: in date order among the top-level items, else at the end. */
function placeOf(doc: Doc, v: CalView, d: Draft): number {
  const later = v.items.find((i) => i.depth === 0 && spanStartMs(i) > spanStartMs(d));
  return later ? later.at : doc.blocks.length;
}

/** Writes a draft: over `item`, or as a new item after `after` and its subtasks, or else in date order. */
export function putItem(doc: Doc, v: CalView, item: Item | null, d: Draft, viewer: string, after?: Item): Op[] {
  // Only a timed span needs a zone.
  const w = d.kind === 't' ? writeZone(v, viewer, item ?? undefined) : { zone: v.tz, ops: [] };
  if (item) return [...w.ops, { op: 'splice', at: item.at, n: 1, blocks: [itemBlock(d, w.zone, item.block)] }];
  const at = after ? family(doc, after.at) : placeOf(doc, v, d);
  return [...w.ops, { op: 'splice', at, n: 0, blocks: [itemBlock(d, w.zone, undefined, after?.depth ?? 0)] }];
}

/** A span moved by whole days. A timed one keeps its time of day in `zone`. */
function shiftDraft(i: Draft, days: number, zone: string): Draft {
  if (!days) return i;
  if (i.kind === 'd') return { ...i, start: i.start + days };
  const p = utcToParts(spanStartMs(i), zone);
  const start = clockMinutes(ymdToDay(p.y, p.m, p.d) + days, p.h, p.min, zone);
  return { ...i, start, dur: lengthFrom(start, clockLength(i, zone), zone) };
}
/** An all-day span with a new length in days. */
const resizeDraft = (i: Draft, days: number): Draft => (i.kind === 'd' ? { ...i, dur: Math.max(1, Math.round(days)) } : i);

/** Moves an item by days. */
export function moveItem(v: CalView, i: Item, days: number): Op[] {
  if (!days) return [];
  const zone = v.tz;
  return [{ op: 'splice', at: i.at, n: 1, blocks: [itemBlock(shiftDraft(draftOf(i), days, zone), zone, i.block)] }];
}
export function resizeItem(v: CalView, i: Item, days: number): Op[] {
  if (i.kind !== 'd' || Math.max(1, Math.round(days)) === i.dur) return [];
  return [{ op: 'splice', at: i.at, n: 1, blocks: [itemBlock(resizeDraft(draftOf(i), days), v.tz, i.block)] }];
}

/** Removes an item. Its subtasks move out a level. */
export const removeSpan = (doc: Doc, i: Item): Op[] => removeItem(doc, i.at);

/** Names what a color stands for. '' removes the name. */
export const nameColor = (key: string, name: string): Op[] => (CAL_COLORS[key] ? [{ op: 'head', key: CAL_COLORS[key].word, value: name.replace(/\n/g, ' ').trim() || undefined }] : []);

/** Switches between a schedule and a calendar. */
export const setGantt = (v: CalView, on: boolean): Op[] => (v.gantt === on ? [] : [{ op: 'head', key: 'view', value: on ? 'gantt' : undefined }]);

/* ---------- the schedule ---------- */

export interface Bar {
  item: Item;
  /** The first day it covers, counted from 1970. */
  start: number;
  days: number;
  done: number;
  /** It has subtasks: it covers their days, and its progress comes from theirs. */
  parent: boolean;
}

/** Each task's bar. A task with subtasks covers them all and takes its progress from them. */
export function ganttBars(v: CalView): Bar[] {
  const zone = v.tz;
  const own = v.items.map((i) => {
    const [a, b] = spanDays(i, zone);
    return { start: a, days: b - a + 1 };
  });
  return v.items.map((item, k) => {
    const kids: number[] = [];
    for (let j = k + 1; j < v.items.length && v.items[j].depth > item.depth; j++) kids.push(j);
    if (!kids.length) return { item, ...own[k], done: item.done, parent: false };
    const start = Math.min(...kids.map((j) => own[j].start));
    const end = Math.max(...kids.map((j) => own[j].start + own[j].days));
    const total = kids.reduce((n, j) => n + own[j].days, 0);
    return { item, start, days: end - start, done: Math.round(kids.reduce((n, j) => n + own[j].days * v.items[j].done, 0) / total), parent: true };
  });
}

/** The first day of the bars and the day after the last, or null when there are none. */
export function ganttRange(bars: Bar[]): { from: number; to: number } | null {
  if (!bars.length) return null;
  return { from: Math.min(...bars.map((b) => b.start)), to: Math.max(...bars.map((b) => b.start + b.days)) };
}

/* ---------- tasks as rows ---------- */

/** Blocks [from, to): one or more tasks with their subtasks. */
export interface BlockSpan {
  from: number;
  to: number;
}

/** Where block i is after the operations, or -1 when they removed it. */
export function mapAt(ops: Op[], i: number): number {
  for (const o of ops) {
    if (i < 0) return -1;
    if (o.op === 'splice') {
      if (i >= o.at + o.n) i += o.blocks.length - o.n;
      else if (i >= o.at && o.blocks.length !== o.n) i = -1;
    } else if (o.op === 'move') {
      if (i >= o.at && i < o.at + o.n) i = o.to + (i - o.at);
      else {
        const rest = i < o.at ? i : i - o.n;
        i = rest < o.to ? rest : rest + o.n;
      }
    }
  }
  return i;
}

const liDepth = (b: Block | undefined): number => (b?.k === 'li' ? b.depth : -1);
const withDepth = (b: Block, by: number): Block => (b.k === 'li' ? { ...b, depth: Math.max(0, Math.min(MAX_DEPTH, b.depth + by)) } : b);

/** Moves the span before the previous task (-1) or after the next one (1) at its level. Null when there is none. */
export function moveTasks(doc: Doc, s: BlockSpan, by: 1 | -1): Op[] | null {
  const d = liDepth(doc.blocks[s.from]);
  const n = s.to - s.from;
  if (d < 0) return null;
  if (by < 0) {
    let p = s.from - 1;
    while (p >= 0 && liDepth(doc.blocks[p]) > d) p--;
    return p < 0 || liDepth(doc.blocks[p]) !== d ? null : [{ op: 'move', at: s.from, n, to: p }];
  }
  if (liDepth(doc.blocks[s.to]) !== d) return null;
  return [{ op: 'move', at: s.from, n, to: family(doc, s.to) - n }];
}

/**
 * Nests the span under the task before it (1) or moves it out a level (-1), at most MAX_DEPTH deep. Null when it
 * cannot move.
 */
export function shiftTasks(doc: Doc, s: BlockSpan, by: 1 | -1): Op[] | null {
  const blocks = doc.blocks.slice(s.from, s.to);
  const depths = blocks.map(liDepth).filter((d) => d >= 0);
  if (!depths.length) return null;
  const d = liDepth(doc.blocks[s.from]);
  if (by > 0) {
    let p = s.from - 1;
    while (p >= 0 && liDepth(doc.blocks[p]) > d) p--;
    if (p < 0 || liDepth(doc.blocks[p]) !== d || Math.max(...depths) + 1 > MAX_DEPTH) return null;
  } else if (Math.min(...depths) < 1) return null;
  return [{ op: 'splice', at: s.from, n: s.to - s.from, blocks: blocks.map((b) => withDepth(b, by)) }];
}

/** Copies the span's blocks right after it. The copy starts at `at`. */
export const duplicateTasks = (doc: Doc, s: BlockSpan): { ops: Op[]; at: number } => ({
  ops: [{ op: 'splice', at: s.to, n: 0, blocks: doc.blocks.slice(s.from, s.to).map((b) => ({ ...b })) }],
  at: s.to,
});

/** The span's blocks for the clipboard, with the shallowest task at depth 0. */
export function copyTasks(doc: Doc, s: BlockSpan): Block[] {
  const blocks = doc.blocks.slice(s.from, s.to);
  const ds = blocks.map(liDepth).filter((d) => d >= 0);
  const low = ds.length ? Math.min(...ds) : 0;
  return blocks.map((b) => withDepth(b, -low));
}

/** Replaces an item's words and keeps its dates and attributes. */
export function setLabel(v: CalView, i: Item, label: Run[]): Op[] {
  return [{ op: 'splice', at: i.at, n: 1, blocks: [itemBlock({ ...draftOf(i), label }, v.tz, i.block)] }];
}

/** Marks a task done, or not started when it was done. */
export const toggleDone = (v: CalView, i: Item): Op[] => [{ op: 'splice', at: i.at, n: 1, blocks: [itemBlock({ ...draftOf(i), done: i.done >= 100 ? 0 : 100 }, v.tz, i.block)] }];

/** A task over the same days as `i`, with these words and no progress. */
const sibling = (v: CalView, i: Item, label: Run[], depth: number): Li => itemBlock({ ...draftOf(i), repeat: undefined, done: 0, label }, v.tz, undefined, depth);

/**
 * Enter in a task's words. At the start it adds an empty task above. At the end it adds the next task, as the first
 * subtask when there are some. In the middle it splits the words. Returns the caret's new place.
 */
export function enterTask(doc: Doc, v: CalView, i: Item, offset: number): { ops: Op[]; at: number; offset: number } {
  const len = runLength(i.label);
  if (offset <= 0 && len > 0) return { ops: [{ op: 'splice', at: i.at, n: 0, blocks: [sibling(v, i, [], i.depth)] }], at: i.at + 1, offset: 0 };
  if (offset >= len) {
    const kids = family(doc, i.at) > i.at + 1;
    return { ops: [{ op: 'splice', at: i.at + 1, n: 0, blocks: [sibling(v, i, [], kids ? i.depth + 1 : i.depth)] }], at: i.at + 1, offset: 0 };
  }
  const zone = v.tz;
  const left = itemBlock({ ...draftOf(i), label: sliceRuns(i.label, 0, offset) }, zone, i.block);
  return { ops: [{ op: 'splice', at: i.at, n: 1, blocks: [left, sibling(v, i, sliceRuns(i.label, offset, len), i.depth)] }], at: i.at + 1, offset: 0 };
}

/**
 * Backspace at the start of a task's words ('back') or Delete at their end ('forward'). An empty task is removed and
 * its subtasks move out a level. Otherwise the words join those of the task before, or the next task's words join
 * these. Null at either end.
 */
export function joinTask(doc: Doc, v: CalView, i: Item, dir: 'back' | 'forward'): { ops: Op[]; at: number; offset: number } | null {
  const k = v.items.findIndex((x) => x.at === i.at);
  if (!plainText(i.label).trim() && !i.label.some(isAtomic)) {
    const ops = removeItem(doc, i.at);
    const to = dir === 'back' ? (v.items[k - 1] ?? v.items[k + 1]) : (v.items[k + 1] ?? v.items[k - 1]);
    if (!to) return { ops, at: -1, offset: 0 };
    // A subtask of the removed task moves up by one block. Any other task is where the operations put it.
    const end = family(doc, i.at);
    const at = to.at > i.at && to.at < end ? to.at - 1 : mapAt(ops, to.at);
    return { ops, at, offset: to.at > i.at ? 0 : runLength(to.label) };
  }
  const [a, b] = dir === 'back' ? [v.items[k - 1], i] : [i, v.items[k + 1]];
  if (!a || !b) return null;
  const zone = v.tz;
  const offset = runLength(a.label);
  const first: Op[] = [{ op: 'splice', at: a.at, n: 1, blocks: [itemBlock({ ...draftOf(a), label: normalRuns([...a.label, ...b.label]) }, zone, a.block)] }];
  // The joined task's subtasks stay in place, now under the task it joined.
  const ops: Op[] = [...first, { op: 'splice', at: b.at, n: 1, blocks: [] }];
  return { ops, at: a.at, offset };
}

type Texty = Extract<Block, { runs: Run[] }>;
/** Splits a block at its line breaks. */
function linesOf(b: Texty): Texty[] {
  const text = plainText(b.runs);
  if (!text.includes('\n')) return [b];
  const out: Texty[] = [];
  let from = 0;
  for (const part of text.split('\n')) {
    out.push({ ...b, runs: sliceRuns(b.runs, from, from + part.length) } as Texty);
    from += part.length + 1;
  }
  return out;
}

/**
 * Pastes blocks as items. Dated items keep their dates, or move together so that the first starts on `day`. Other
 * words go on `day`, else on the first pasted date, else on `fallback`. On a schedule they replace `target` in their
 * own order, at its depth or `depth`. On a calendar each goes in date order.
 */
export function pasteItems(doc: Doc, v: CalView, blocks: Block[], target: BlockSpan | null, fallback: number, day?: number, depth?: number): { ops: Op[]; from: number; to: number } | null {
  const zone = v.tz;
  // Pasted plain text is one paragraph, so each of its lines is an item.
  const lines = blocks.flatMap((b) => ('runs' in b ? linesOf(b) : [])).filter((b) => plainText(b.runs).trim() || b.k === 'li');
  if (!lines.length) return null;
  const read = lines.map((b) => readItem(b.k === 'li' ? b : { k: 'li', depth: 0, runs: b.runs }, 0, zone));
  const startDay = (x: Item) => spanDays(x, zone)[0];
  const first = read.find((x): x is Item => !!x);
  const by = day !== undefined && first ? day - startDay(first) : 0;
  const home = day ?? (first ? startDay(first) : fallback);
  const drafts = lines.map((b, k): { d: Draft; base?: Li; depth: number } => {
    const it = read[k];
    const depth = b.k === 'li' ? b.depth : 0;
    if (it) return { d: shiftDraft(draftOf(it), by, zone), base: it.block, depth };
    return { d: { ...newDraft(home), label: normalRuns(b.runs.filter((r) => r.t !== '\n')) }, depth };
  });
  if (target) {
    const low = Math.min(...drafts.map((x) => x.depth));
    const base = depth ?? Math.max(0, liDepth(doc.blocks[target.from]));
    const items = drafts.map((x) => itemBlock(x.d, zone, x.base, x.depth - low + base));
    return { ops: [{ op: 'splice', at: target.from, n: target.to - target.from, blocks: items }], from: target.from, to: target.from + items.length };
  }
  const ops: Op[] = [];
  let now = doc;
  let from = Infinity;
  let to = -Infinity;
  for (const x of drafts) {
    const put = putItem(now, readCal(now), null, x.d, zone);
    const splice = put.find((o) => o.op === 'splice');
    ops.push(...put);
    now = applyAll(now, put);
    if (splice && splice.op === 'splice') {
      from = Math.min(from, splice.at);
      to = Math.max(to, splice.at + 1);
    }
  }
  return { ops, from, to };
}
