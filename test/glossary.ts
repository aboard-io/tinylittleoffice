// The glossary lint, run by test/i18n-glossary.test.ts: the product's terms in English, the words that each language
// uses for them, and the messages that use another word.
//
// The messages whose English is the term alone ("Share", "Share…", "Slides", "Key:") give a language's word for it. If
// there are two such words, that is reported. Then each short message (at most SHORT words) that contains the term is
// checked: its translation should contain one of the words. Longer messages are sentences, which may be worded freely,
// and are not checked.
//
// Words are compared by script:
// - Latin and Cyrillic: by stem, the word without its last few letters, so that plurals and endings match.
// - Hindi and Bengali: also by stem, counted in graphemes (Intl.Segmenter), so that a vowel sign stays with its
//   consonant.
// - Korean: by the first one or two syllable blocks, because particles come at the end (링크를 is 링크).
// - Chinese and Japanese: by a pair of characters.
// - Arabic: by root.
// - Urdu: by root or by stem, because it has Arabic, Persian and Hindustani words.

/**
 * A term of the product: the English word, the messages where that word means something else (keys or patterns), and
 * why.
 */
export interface Term {
  term: string;
  /**
   * The word in each language, for a term that no message has alone (such as "Save"). All short messages with the term
   * must use it.
   */
  words?: Record<string, string>;
  /**
   * Exact keys, or patterns of keys, where the word means something else: "Slide" is a transition, "Neon sign" a sign.
   */
  not?: (string | RegExp)[];
}

/** Messages of at most this many words are labels. Longer ones are sentences and are not checked. */
export const SHORT = 5;

/**
 * The text without placeholders. The forms of a plural are kept ({n|one card|# cards}: one card cards), and a name is
 * not.
 */
const bare = (s: string) => s.replace(/\{\w+\|([^}]*)\}/g, (_, f: string) => ` ${f.replace(/[|#]/g, ' ')} `).replace(/\{[^}]*\}/g, ' ');
const words = (s: string) =>
  bare(s)
    .split(/[^\p{L}\p{M}\p{N}'’-]+/u)
    .filter(Boolean);
/** The text without placeholders, spaces, numbers, signs and the ordinal around a number (第 {n} 页: 页). */
const core = (s: string) => [...bare(s).replace(/[\s\p{N}\p{P}第目]/gu, '')];
/** The number of words in a message, with a plural read in its last form. */
const length = (key: string) => words(key.replace(/\{\w+\|([^}]*)\}/g, (_, f: string) => f.split('|').pop()!.replace(/#/g, ' '))).length;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;
/**
 * A word's letters as a reader counts them: a base with its marks is one letter (हि, ক্ষ), and so is a Hangul syllable.
 */
const graphemes = (w: string) => [...new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(w)].map((g) => g.segment);

/**
 * Whether a message is the term alone: "Share", "Share…", "Key {fp}", "Paper:". Case is ignored, and a plural is a
 * different message.
 */
export function alone(key: string, term: string): boolean {
  const k = bare(key)
    .replace(/[…:.]+$/u, '')
    .replace(/[…:.]+\s*$/u, '')
    .trim()
    .toLowerCase();
  const t = term.toLowerCase();
  return k === t;
}

/** Whether a message contains the term as a word, with an optional plural "s". */
export function holds(key: string, term: string): boolean {
  const t = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}])${t}s?($|[^\\p{L}])`, 'iu').test(bare(key));
}

const excluded = (key: string, t: Term) => !!t.not?.some((n) => (typeof n === 'string' ? n === key : n.test(key)));

/**
 * A word's stem, for scripts with spaces: lower case, without the last letters of a long word, counted as a reader
 * counts them. For Korean the first one or two syllable blocks.
 */
export function stem(word: string): string {
  const w = word
    .toLowerCase()
    .replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')
    .replace(/['’]s$/u, '');
  const letters = graphemes(w);
  if (HANGUL.test(w)) return letters.slice(0, 2).join('');
  if (letters.length <= 3) return w;
  return letters.slice(0, Math.max(3, letters.length - 3)).join('');
}

/**
 * The letters of an Arabic word's root, without the article, long vowels, hamza seats and endings (رابط and روابط are
 * both ربط). For Urdu's own letters, ی and ے are long vowels, and ہ and ۃ are endings (صفحہ, صفحات: صفح).
 */
const root = (w: string) =>
  w
    .replace(/^(وال|بال|لل|ال)/u, '')
    .replace(/[أإآ]/gu, 'ا')
    .replace(/(ات|ة|ۃ|ہ)$/u, '')
    .replace(/[اويىیےئؤءً-ْ]/gu, '');
const inOrder = (needle: string, hay: string) => {
  let i = 0;
  for (const ch of hay) if (ch === needle[i]) i++;
  return i === needle.length;
};

/**
 * Whether a translation contains a word: by stem where words have spaces, by a pair of characters (or the only one) in
 * Chinese and Japanese, by root in Arabic, and by root or stem in Urdu.
 */
export function says(value: string, word: string): boolean {
  const v = bare(value).toLowerCase();
  const w = bare(word).trim().toLowerCase();
  if (CJK.test(w)) {
    // The ordinal around a number does not count as the word (第 {n} 行, {n}行目: 行).
    const cs = core(w).filter((c) => !/\p{Script=Latin}/u.test(c));
    if (cs.length < 2) return cs.length === 1 && v.includes(cs[0]);
    return cs.slice(1).some((c, i) => v.includes(cs[i] + c));
  }
  if (/\p{Script=Arabic}/u.test(w)) {
    const vs = words(v).map(root);
    // Letters that only Urdu has mean that the word is not Arabic, so it is found by its stem.
    const urdu = /[ٹڈڑںھہۃیےکگپچژ]/u.test(w + v);
    return words(w).every((p) => root(p).length < 2 || vs.some((x) => inOrder(root(p), x)) || (urdu && v.includes(stem(p))));
  }
  // A Korean word of one or two syllables is a full word (링크, 행). In other scripts a word of one or two letters is a
  // particle.
  const parts = words(w).filter((p) => p.length >= 3 || HANGUL.test(p));
  if (!parts.length) return v.includes(w);
  return parts.every((p) => v.includes(stem(p)));
}

/** Two words are the same word if the stem of either is in the other (Diapositiva, Diapositivas). */
const same = (a: string, b: string) => says(a, b) || says(b, a);

export interface Drift {
  term: string;
  /** The words used for the term alone, each with its message ids. */
  words: Map<string, string[]>;
  /**
   * Short messages that contain the term but whose translation has none of its words: the id, the English, the
   * translation.
   */
  elsewhere: { id: string; key: string; value: string }[];
}

/**
 * Checks one language: for each term, its words (more than one is a problem) and the short messages that use another
 * word. `en` and `strings` map ids to text (scripts/ftl.ts).
 */
export function drift(en: Record<string, string>, strings: Record<string, string>, terms: Term[], lang = ''): Drift[] {
  const out: Drift[] = [];
  for (const t of terms) {
    const found = new Map<string, string[]>();
    for (const [id, key] of Object.entries(en)) {
      if (!alone(key, t.term) || excluded(key, t) || !strings[id]) continue;
      const value = bare(strings[id])
        .replace(/[…:：]+\s*$/u, '')
        .trim();
      const like = [...found.keys()].find((w) => same(w, value));
      if (!like) found.set(value, [id]);
      else if (core(value).length < core(like).length) {
        // The shorter of two forms of a word is used, because it is found in more messages (页 for 页面, 第 {n} 页).
        const ids = found.get(like)!;
        found.delete(like);
        found.set(value, [...ids, id]);
      } else found.get(like)!.push(id);
    }
    if (!found.size && t.words?.[lang]) found.set(t.words[lang], []);
    if (!found.size) continue;
    const elsewhere: { id: string; key: string; value: string }[] = [];
    for (const [id, key] of Object.entries(en)) {
      if (alone(key, t.term) || !holds(key, t.term) || excluded(key, t) || length(key) > SHORT || !strings[id]) continue;
      if (![...found.keys()].some((w) => says(strings[id], w))) elsewhere.push({ id, key, value: strings[id] });
    }
    out.push({ term: t.term, words: found, elsewhere });
  }
  return out;
}
