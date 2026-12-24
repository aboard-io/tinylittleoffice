/**
 * Writes src/kit/draw/emoji-data.ts, the icon picker's emoji: [character, name, keywords, group] for every base
 * emoji. No browser API lists emoji by name, so it comes from Unicode's data at pinned versions:
 *
 *   - emoji-test.txt: the fully-qualified emoji and their groups, without skin-tone and hair variants, and without
 *     anything newer than Emoji 15.0, which many systems cannot draw;
 *   - CLDR's English annotations (cldr-annotations-full and cldr-annotations-derived-full): names and keywords.
 *
 * Both are under the Unicode license. The table is committed; run this only to move to a newer Unicode.
 *
 *   npm run emoji                         fetch, and write src/kit/draw/emoji-data.ts
 *   node scripts/emoji.ts <test.txt> <annotations.json> <derived.json>    from local files
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCES = {
  test: 'https://unicode.org/Public/17.0.0/emoji/emoji-test.txt',
  annotations: 'https://cdn.jsdelivr.net/npm/cldr-annotations-full@48.2.0/annotations/en/annotations.json',
  derived: 'https://cdn.jsdelivr.net/npm/cldr-annotations-derived-full@48.2.0/annotationsDerived/en/annotations.json',
};
/** The newest Emoji version kept. */
const NEWEST = 15.0;

const root = resolve(fileURLToPath(import.meta.url), '../..');

type Annotations = Record<string, { default?: string[]; tts?: string[] }>;

/** The character, its name, its other keywords (separated by spaces) and its group's index. */
export type Row = [string, string, string, number];

const SKIN = /[\u{1F3FB}-\u{1F3FF}]/u;
const HAIR = /[\u{1F9B0}-\u{1F9B3}]/u;

export function build(test: string, ann: Annotations, derived: Annotations): { groups: string[]; rows: Row[] } {
  const groups: string[] = [];
  const rows: Row[] = [];
  let group = '';
  for (const line of test.split('\n')) {
    const g = /^# group: (.+)$/.exec(line);
    if (g) {
      group = g[1].trim();
      if (group !== 'Component') groups.push(group);
      continue;
    }
    const m = /^([0-9A-F ]+?)\s*; fully-qualified\s*# (\S+) E(\d+\.\d+) (.+)$/.exec(line);
    if (!m || group === 'Component') continue;
    const char = String.fromCodePoint(
      ...m[1]
        .trim()
        .split(/\s+/)
        .map((h) => parseInt(h, 16)),
    );
    if (SKIN.test(char) || HAIR.test(char) || parseFloat(m[3]) > NEWEST) continue;
    const key = char.replace(/️/g, '');
    const a = ann[key] ?? derived[key] ?? ann[char] ?? derived[char];
    const name = a?.tts?.[0] ?? m[4].trim();
    const own = new Set(name.toLowerCase().split(/[^\p{L}\p{N}]+/u));
    const keywords = (a?.default ?? []).filter((k) => !own.has(k.toLowerCase())).join(' ');
    rows.push([char, name, keywords, groups.length - 1]);
  }
  return { groups, rows };
}

export function source({ groups, rows }: { groups: string[]; rows: Row[] }): string {
  return `/** Every base emoji (no skin-tone or hair variants), in Unicode's groups and order, with its CLDR name and keywords: written by scripts/emoji.ts from Unicode's emoji-test.txt and CLDR's English annotations (Unicode-3.0). Loaded with the icon picker, never before. */
/** The groups, in English (the picker names them through t()). */
export const EMOJI_GROUPS: readonly string[] = ${JSON.stringify(groups)};
/** [character, name, keywords, group] */
export const EMOJI: readonly [string, string, string, number][] = [
${rows.map((r) => JSON.stringify(r)).join(',\n')},
];
`;
}

async function main() {
  const [testFile, annFile, derivedFile] = process.argv.slice(2);
  const get = async (file: string | undefined, url: string) => (file ? readFileSync(file, 'utf8') : await (await fetch(url)).text());
  const test = await get(testFile, SOURCES.test);
  const ann = JSON.parse(await get(annFile, SOURCES.annotations)).annotations.annotations as Annotations;
  const derived = JSON.parse(await get(derivedFile, SOURCES.derived)).annotationsDerived.annotations as Annotations;
  const table = build(test, ann, derived);
  writeFileSync(join(root, 'src/kit/draw/emoji-data.ts'), source(table));
  console.log(`emoji: ${table.rows.length} in ${table.groups.length} groups`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
