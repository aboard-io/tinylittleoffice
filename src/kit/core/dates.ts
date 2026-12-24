/**
 * Dates in the page's language. Intl writes them for every language here but two: Chromium has no Haitian Creole or
 * Yiddish, and WebKit writes Yiddish in YIVO's spelling. For those the date is laid out as en-GB and the month and
 * weekday names come from NAMES: Kreyòl in the official orthography, Yiddish in the Hasidic spelling its strings use
 * (docs/translation.md).
 */
import { language } from './i18n.ts';

interface Names {
  month: string[];
  monthShort: string[];
  weekday: string[];
  weekdayShort: string[];
}

/** The months and weekdays (Sunday first) of the languages Intl may lack. */
export const NAMES: Record<string, Names> = {
  ht: {
    month: ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'],
    monthShort: ['jan', 'fev', 'mas', 'avr', 'me', 'jen', 'jiy', 'out', 'sep', 'okt', 'nov', 'des'],
    weekday: ['dimanch', 'lendi', 'madi', 'mèkredi', 'jedi', 'vandredi', 'samdi'],
    weekdayShort: ['dim', 'len', 'mad', 'mèk', 'jed', 'van', 'sam'],
  },
  yi: {
    month: ['יאנואר', 'פעברואר', 'מערץ', 'אפריל', 'מיי', 'יוני', 'יולי', 'אויגוסט', 'סעפטעמבער', 'אקטאבער', 'נאוועמבער', 'דעצעמבער'],
    monthShort: ['יאנ', 'פעב', 'מערץ', 'אפר', 'מיי', 'יוני', 'יולי', 'אויג', 'סעפ', 'אקט', 'נאוו', 'דעצ'],
    weekday: ['זונטאג', 'מאנטאג', 'דינסטאג', 'מיטוואך', 'דאנערשטאג', 'פרייטאג', 'שבת'],
    weekdayShort: ['זונ', 'מאנ', 'דינ', 'מיט', 'דאנ', 'פרי', 'שבת'],
  },
};

/** The layout those languages borrow: day, month, year, no period after the day. */
const BASE = 'en-GB';

export interface DateWords {
  format(d: Date | number): string;
  formatToParts(d: Date | number): Intl.DateTimeFormatPart[];
  formatRange(a: Date | number, b: Date | number): string;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A date formatter for the language, like `new Intl.DateTimeFormat(lang, opts)`, with the names from NAMES where the language has them. */
export function dateWords(opts: Intl.DateTimeFormatOptions, lang: string = language()): DateWords {
  const names = NAMES[lang];
  // A language in NAMES uses them in every browser, so its spelling does not vary.
  if (!names) return new Intl.DateTimeFormat(lang || undefined, opts);
  const base = new Intl.DateTimeFormat(BASE, opts);
  /** A moment's month and weekday in the formatter's zone, as indexes (January 0, Sunday 0). */
  const indexes = (d: Date | number): { m: number; wd: number } => {
    const parts = new Intl.DateTimeFormat(BASE, { ...opts, month: 'numeric', weekday: 'short' }).formatToParts(new Date(d));
    const m = Number(parts.find((p) => p.type === 'month')?.value ?? 1) - 1;
    const wd = WEEKDAYS.indexOf(parts.find((p) => p.type === 'weekday')?.value ?? 'Sun');
    return { m, wd };
  };
  const named = (p: Intl.DateTimeFormatPart, { m, wd }: { m: number; wd: number }): Intl.DateTimeFormatPart => {
    if (p.type === 'month' && typeof opts.month === 'string' && opts.month !== 'numeric' && opts.month !== '2-digit')
      return { ...p, value: opts.month === 'long' ? names.month[m] : names.monthShort[m] };
    if (p.type === 'weekday' && wd >= 0) return { ...p, value: opts.weekday === 'long' ? names.weekday[wd] : opts.weekday === 'narrow' ? [...names.weekday[wd]][0] : names.weekdayShort[wd] };
    return p;
  };
  const partsOf = (d: Date | number): Intl.DateTimeFormatPart[] => {
    const at = indexes(d);
    return base.formatToParts(new Date(d)).map((p) => named(p, at));
  };
  return {
    formatToParts: partsOf,
    format: (d) =>
      partsOf(d)
        .map((p) => p.value)
        .join(''),
    // Each part of a range says which end it belongs to; shared parts are the start's.
    formatRange: (a, b) => {
      const [from, to] = [indexes(a), indexes(b)];
      return base
        .formatRangeToParts(new Date(a), new Date(b))
        .map((p) => named(p, p.source === 'endRange' ? to : from).value)
        .join('');
    },
  };
}

/** `toLocaleDateString(lang, opts)`, with the names from NAMES. */
export const dateString = (d: Date | number, opts: Intl.DateTimeFormatOptions, lang: string = language()): string => dateWords(opts, lang).format(d);
