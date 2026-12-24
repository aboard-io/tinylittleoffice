/**
 * A card's fields in short form, in the reader's language. The model's `shown` keeps the Spreadsheet's full form, for
 * print and screen readers. No DOM.
 */
import { serialToIso } from '../../doc/index.ts';
import { language } from '../../kit/core/i18n.ts';

/** An amount without its cents when they are zero. `currency` is a code (USD) or a symbol ($). */
export function moneyShort(v: number, currency = '$', lang: string = language()): string {
  const digits = Math.round(v * 100) % 100 === 0 ? 0 : 2;
  if (/^[A-Z]{3}$/.test(currency))
    try {
      return new Intl.NumberFormat(lang, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
    } catch {
      // Not a currency code the browser knows, so write it as a symbol.
    }
  return (v < 0 ? '-' : '') + currency + new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v));
}

/**
 * A day as month and day, with the year when it is not this year. Takes a serial day or "2026-12-15"; null for
 * anything else.
 */
export function dayShort(v: unknown, lang: string = language(), now = new Date()): string | null {
  const iso = typeof v === 'number' && isFinite(v) ? serialToIso(v) : typeof v === 'string' ? v.trim() : '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) };
  try {
    return new Intl.DateTimeFormat(lang, opts).format(day);
  } catch {
    return new Intl.DateTimeFormat('en', opts).format(day);
  }
}

/** The kit's, exported here under the Board's names. */
export { hueOf, initial as initials } from '../../kit/ui/initials.ts';
