/**
 * What a thing is, read from its words, so a diagram draws it as what it is (Paul, 2026-11-29: "different node types
 * visually"): a question is a decision, a date carries a calendar, a time a clock, an amount or a share is a tag, a
 * person in an org chart or a family tree carries a person, a task done carries a check. A drawing rule alone: the
 * document is not changed, so a link, a round trip and every other app read it as before. A shape a line's class names
 * (`{.diamond}`) is drawn instead, and `{.plain}` keeps the kind's own box. No DOM; the icons are the starter set's,
 * which draw everywhere (kit/draw/icons.ts LIBRARY), the page under node as in the browser.
 */
import type { Kind } from '../draw/model.ts';
import type { KindId } from './model.ts';

export interface ThingType {
  /** Draw's shape for it, where its kind's own box is not it. */
  shape?: Kind;
  /** An icon before its words, where it has none of its own. */
  icon?: string;
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
/** A day: its whole name ("Monday"), or its short one where a date or a stop follows it ("Wed 4", "Sat."): "Sun Valley" is a place. */
const DAY = '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b|(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)(?:\\.|,|\\s+\\d))';
/** A date: 2027-03-01, 2027-03, March 4, 4 March, Monday, Wed 4. */
const DATE = new RegExp(`(?:^|\\b)(?:\\d{4}-\\d{2}(?:-\\d{2})?|${MONTH}\\.? \\d{1,2}(?:st|nd|rd|th)?\\b|\\d{1,2}(?:st|nd|rd|th)? ${MONTH}\\b|${DAY})`, 'i');
/** A time of day: 9:30, 9 am, 14:00. */
const TIME = /\b(?:\d{1,2}:\d{2}\s?(?:am|pm)?|\d{1,2}\s?(?:am|pm))\b/i;
/** An amount or a share, first: $4, €60, 30%, 1,200 kg. */
const AMOUNT = /^(?:[-+]?[$€£¥₹]\s?\d|\d[\d,.]*\s?(?:%|percent\b))/i;
/** A person's name: two to five capitalized words, "and" or "&" between two people, no digit. */
const PERSON = /^\p{Lu}[\p{L}'’.-]*(?:\s+(?:and|&|\+|van|von|de|da|del|di|le|la|\p{Lu}[\p{L}'’.-]*)){1,4}$/u;

/** The kinds that draw their things as boxes, which a type changes; the others place words, which it does not. */
const BOXED = new Set<KindId>(['mind', 'org', 'family', 'lanes', 'net']);

/**
 * A thing's type, from its words (its first line: "Name" of "Name | Role", "(born 1981)" let go), its kind, and its
 * state as a task (undefined for no task). A sentence that mentions a Monday is not a date: a date or a time is read
 * where the words begin with it or are short, a person from a short first line.
 */
export function thingType(kind: KindId, words: string, done?: boolean): ThingType {
  if (!BOXED.has(kind)) return {};
  const text = words.trim();
  const first = text
    .split(/\s*\|\s*|\n/)[0]
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
  // A date or a time is the thing where the words begin with it, or are little more than it.
  const leads = (re: RegExp) => ((m) => !!m && (m.index === 0 || text.length <= 28))(re.exec(text));
  if (done) return { icon: 'check' };
  // Swimlanes draw a question as a decision already, and start and end round: their own shapes stand.
  if (text.endsWith('?')) return kind === 'lanes' ? {} : { shape: 'h' };
  if (AMOUNT.test(text)) return { shape: 'p' };
  if (leads(DATE)) return { icon: 'calendar' };
  if (leads(TIME)) return { icon: 'clock' };
  // A person: in a family tree, a name; in an org chart, a name with a role after it ("Hana Kowalski | owner"), as a
  // team's name alone ("Customer Support") is two capitalized words too.
  const named = first.length <= 40 && PERSON.test(first);
  if (named && (kind === 'family' || (kind === 'org' && first !== text))) return { icon: 'user' };
  return {};
}
