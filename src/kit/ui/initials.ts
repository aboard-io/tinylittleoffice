/**
 * A person's initials and hue, shared by the Board's cards, a typed table's person cells and <to-avatar>, so a name
 * looks the same in each. It uses no DOM, so the Board's model and a server can import it (src/apps/board/fields.ts).
 */

/** The first letters of a person's first and last words: "Maya Patel" is MP, "Leo" is L. */
export function initial(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const first = (w: string) => [...w][0]?.toLocaleUpperCase() ?? '';
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
}

/** A hue from 0 to 359 for a name. Case and spaces do not change it. */
export function hueOf(name: string): number {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 360;
}
