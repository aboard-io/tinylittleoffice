/**
 * The icon picker's emoji: native characters by name and keyword, in Unicode's groups (emoji-data.ts, written by
 * scripts/emoji.ts). No DOM and no fonts, because the system draws them. Loaded with the picker.
 */
import { EMOJI, EMOJI_GROUPS } from './emoji-data.ts';
import { rankMatches } from './icons-search.ts';

export { EMOJI_GROUPS };

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const ENTRIES = EMOJI.map(([char, name, keywords, group]) => ({ char, name, nameWords: words(name), keywords: words(keywords), group }));
const BY_CHAR = new Map(ENTRIES.map((e) => [e.char, e]));

/** The emoji in one group (an index into EMOJI_GROUPS), in Unicode's order. */
export const emojiIn = (group: number): string[] => ENTRIES.filter((e) => e.group === group).map((e) => e.char);

/** An emoji's name ("automobile"), or '' for any other character. */
export const emojiName = (char: string): string => BY_CHAR.get(char)?.name ?? '';

/**
 * Emoji that match a query, best first. Each word typed must begin a word of the name or a keyword, and a name's word
 * ranks first. An empty query matches nothing.
 */
export function searchEmoji(query: string, limit = 180): string[] {
  const q = words(query);
  if (!q.length) return [];
  const hits: [string, number][] = [];
  for (const e of ENTRIES) {
    let rank = 0;
    const ok = q.every((t) => {
      if (e.nameWords.some((w) => w.startsWith(t))) return true;
      rank++;
      return e.keywords.some((w) => w.startsWith(t));
    });
    if (ok) hits.push([e.char, rank]);
  }
  return hits
    .sort((a, b) => a[1] - b[1])
    .slice(0, limit)
    .map(([c]) => c);
}

/** Emoji for a completion, best first (icons-search.ts rankMatches). A keyword typed in full counts as a name. */
export const completeEmoji = (query: string, limit = 8): string[] => rankMatches(query, ENTRIES, limit, true).map((i) => ENTRIES[i].char);

/** The emoji with this name, written with hyphens ("red-heart" is ❤️), or ''. */
export const emojiNamed = (name: string): string => ENTRIES.find((e) => e.nameWords.join('-') === name.toLowerCase())?.char ?? '';
