// Dates in languages that Intl does not support: Haitian Creole and Yiddish use the month and weekday names in
// kit/core/dates.ts, in the order day, month, year. Other languages use Intl.
import { test, expect } from 'vitest';
import { dateString, dateWords, NAMES } from '../src/kit/core/dates.ts';

const d = Date.UTC(2026, 0, 5); // a Monday
const utc = { timeZone: 'UTC' } as const;

test('Haitian Creole has its own names, in the order day, month, year', () => {
  expect(dateString(d, { ...utc, day: 'numeric', month: 'long', year: 'numeric' }, 'ht')).toBe('5 janvye 2026');
  expect(dateString(d, { ...utc, weekday: 'long', day: 'numeric', month: 'long' }, 'ht')).toBe('lendi 5 janvye');
  expect(dateString(d, { ...utc, month: 'short', day: 'numeric' }, 'ht')).toBe('5 jan');
  expect(dateWords({ ...utc, weekday: 'narrow' }, 'ht').format(d)).toBe('l');
  expect(dateWords({ ...utc, weekday: 'short' }, 'ht').format(d)).toBe('len');
  expect(dateWords({ ...utc, month: 'long', year: 'numeric' }, 'ht').format(d)).toBe('janvye 2026');
  // A numeric month stays numeric.
  expect(dateString(d, { ...utc, day: 'numeric', month: 'numeric', year: 'numeric' }, 'ht')).toBe('05/01/2026');
});

test('Yiddish uses the Hasidic spelling, with Saturday as שבת', () => {
  expect(dateString(d, { ...utc, day: 'numeric', month: 'long', year: 'numeric' }, 'yi')).toBe('5 יאנואר 2026');
  expect(dateString(Date.UTC(2026, 0, 10), { ...utc, weekday: 'long' }, 'yi')).toBe('שבת');
  expect(NAMES.yi.month).toHaveLength(12);
  expect(NAMES.ht.weekday).toHaveLength(7);
});

test("in a range, both ends have the language's names", () => {
  // Intl puts thin spaces around the range separator, so only the words are compared.
  expect(
    dateWords({ ...utc, month: 'short', day: 'numeric', year: 'numeric' }, 'ht')
      .formatRange(d, Date.UTC(2026, 1, 7))
      .replace(/\s+/g, ' '),
  ).toBe('5 jan – 7 fev 2026');
});

test('a language without names of its own uses Intl', () => {
  expect(dateString(d, { ...utc, day: 'numeric', month: 'long', year: 'numeric' }, 'fr')).toBe('5 janvier 2026');
  expect(dateString(d, { ...utc, day: 'numeric', month: 'long', year: 'numeric' }, 'en')).toBe('January 5, 2026');
});
