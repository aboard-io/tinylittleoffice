/**
 * Pseudo-languages made from en.ftl, for testing without a translation. Letters get accents, words are a third longer
 * (as in German and French), and plurals get the forms that the language has. en-xa runs left to right. ar-xb runs
 * right to left and has Arabic's six plural forms. They do not ship, and tests register them as Fluent files
 * (pseudoFtl). Do not import node modules here, because the browser tests use this file too.
 */
import { message } from '../scripts/ftl.ts';

type Strings = Record<string, string>;

const FROM = 'abcdeghiklnorstuyzABCDEGHIKLNORSTUYZ';
const TO = 'àƀçđéĝĥîķļñöŕšţûýžÀƁÇĐÉĜĤÎĶĻÑÖŔŠŢÛÝŽ';
// Accents each word and makes it a third longer. Padding only the end of the string would make one long word that
// cannot wrap, unlike a real language.
const accent = (s: string) => s.replace(/[\p{L}\p{N}'’-]+/gu, (w) => [...w].map((c) => (FROM.includes(c) ? TO[FROM.indexOf(c)] : c)).join('') + 'ʰ'.repeat(Math.ceil(w.length / 3)));

/** One message, with accents and longer words outside its placeholders. */
export function pseudoString(code: string, s: string): string {
  const cats: string[] = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
  const order = ['zero', 'one', 'two', 'few', 'many', 'other'].filter((c) => cats.includes(c));
  return s
    .split(/(\{[^}]*\})/)
    .map((part) => {
      const m = /^\{(\w+)\|([^}]*)\}$/.exec(part);
      if (m) {
        const [one, other] = [m[2].split('|')[0], m[2].split('|').at(-1)!];
        const picked = order.map((c) => accent(c === 'one' ? one : other));
        return `{${m[1]}|${picked.join('|')}}`;
      }
      return part.startsWith('{') ? part : accent(part);
    })
    .join('');
}

/** All messages in the flat form of scripts/ftl.ts: id to pseudo-text. */
export const pseudo = (code: string, en: Strings): Strings => Object.fromEntries(Object.entries(en).map(([k, v]) => [k, pseudoString(code, v)]));
/** Writes flat messages (id to text, scripts/ftl.ts) as a Fluent file, for a pseudo-language or a test's dictionary. */
export const ftlOf = (messages: Strings, code: string): string =>
  Object.entries(messages)
    .map(([id, flat]) => message(id, flat, code))
    .join('\n') + '\n';
/** The pseudo-language as a Fluent file, to register. */
export const pseudoFtl = (code: string, en: Strings): string => ftlOf(pseudo(code, en), code);
