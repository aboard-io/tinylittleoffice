/**
 * Reads and writes .ftl files for the checks (scripts/i18n-extract.ts) and the tests. The app uses @fluent/bundle;
 * this uses @fluent/syntax, which keeps comments. No node imports, because the browser tests use it.
 *
 * The checks compare messages in a flat form, on one line: `{name}` is a variable, and `{n|one slide|# slides}` a
 * plural on $n, with a form for each of the language's categories in CLDR's order and "#" for the number. In a file,
 * that is
 *
 *   example-n-slides = { $n ->
 *           [one] one slide
 *          *[other] { $n } slides
 *       }
 */
import { parse, serializeExpression, type Expression, type Message, type Pattern, type SelectExpression } from '@fluent/syntax';

/** The plural categories in CLDR's order, which flat plurals follow. */
export const ORDER = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** A language's plural categories, in ORDER: en has one, other; ja has other; ar has all six. */
export const pluralCategories = (code: string): string[] => {
  const cats: string[] = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
  return ORDER.filter((c) => cats.includes(c));
};

/** Words as Fluent text, with braces quoted. */
const text = (s: string) => s.replace(/[{}]/g, (c) => `{ "${c}" }`);
/** Quotes spaces at either end, which Fluent would drop, and an empty pattern. */
const edges = (s: string) => (s === '' ? '{ "" }' : s.replace(/^ +| +$/g, (sp) => `{ "${sp}" }`));

/**
 * Flat words as a Fluent pattern, to follow "id = ". A plural becomes a select with a variant for each of the
 * language's categories. If it has fewer forms than that, the last is repeated.
 */
export function pattern(flat: string, code: string): string {
  let out = '';
  let last = 0;
  for (const m of flat.matchAll(/\{(\w+)(?:\|([^}]*))?\}/g)) {
    out += text(flat.slice(last, m.index));
    last = m.index + m[0].length;
    const [, name, forms] = m;
    if (forms === undefined) {
      out += `{ $${name} }`;
      continue;
    }
    const f = forms.split('|');
    const variants = pluralCategories(code).map((c, i) => `${c === 'other' ? '       *' : '        '}[${c}] ${edges(text(f[i] ?? f[f.length - 1]).replaceAll('#', `{ $${name} }`))}`);
    out += `{ $${name} ->\n${variants.join('\n')}\n    }`;
  }
  return edges(out + text(flat.slice(last)));
}

/** A message as lines of a file: its comment, then `id = pattern`. */
export function message(id: string, flat: string, code: string, comment: string[] = []): string {
  return [...comment.map((c) => (c ? `# ${c}` : '#')), `${id} = ${pattern(flat, code)}`].join('\n');
}

const nameOf = (x: Expression): string | undefined =>
  x.type === 'VariableReference'
    ? x.id.name
    : x.type === 'FunctionReference' && x.id.name === 'NUMBER' && x.arguments.positional[0]?.type === 'VariableReference'
      ? x.arguments.positional[0].id.name
      : undefined;

function expression(x: Expression, code: string, counted?: string): string {
  switch (x.type) {
    case 'StringLiteral':
      return x.parse().value;
    case 'NumberLiteral':
      return x.value;
    case 'Placeable':
      return expression(x.expression, code, counted);
    case 'SelectExpression': {
      const name = nameOf(x.selector) ?? serializeExpression(x.selector);
      const by = new Map(x.variants.map((v) => [v.key.type === 'Identifier' ? v.key.name : v.key.value, flatOf(v.value, code, name)]));
      const fallback = flatOf(x.variants.find((v) => v.default)!.value, code, name);
      return `{${name}|${pluralCategories(code)
        .map((c) => by.get(c) ?? fallback)
        .join('|')}}`;
    }
    default: {
      const name = nameOf(x);
      if (name !== undefined) return name === counted ? '#' : `{${name}}`;
      return `{${serializeExpression(x)}}`;
    }
  }
}

/** A pattern's flat form. Inside a plural on `counted`, that variable is "#". */
function flatOf(p: Pattern | null, code: string, counted?: string): string {
  if (!p) return '';
  return p.elements.map((e) => (e.type === 'TextElement' ? e.value : expression(e.expression, code, counted))).join('');
}

/** The plurals in a pattern: each one's variable and variants, the default last. */
export function selects(p: Pattern | null): { name: string; keys: string[]; other: string }[] {
  const out: { name: string; keys: string[]; other: string }[] = [];
  const walk = (q: Pattern) => {
    for (const e of q.elements) {
      if (e.type !== 'Placeable') continue;
      let x: Expression = e.expression;
      while (x.type === 'Placeable') x = x.expression;
      if (x.type !== 'SelectExpression') continue;
      const s = x as SelectExpression;
      const key = (v: SelectExpression['variants'][number]) => (v.key.type === 'Identifier' ? v.key.name : v.key.value);
      out.push({ name: nameOf(s.selector) ?? serializeExpression(s.selector), keys: s.variants.map(key), other: key(s.variants.find((v) => v.default)!) });
      for (const v of s.variants) walk(v.value);
    }
  };
  if (p) walk(p);
  return out;
}

/** A message as the checks read it. */
export interface Entry {
  id: string;
  flat: string;
  comment: string[];
  /** The group it is under (`## the Spreadsheet`). */
  group: string;
  /** Its comment has a line `same`: a translator decided to leave it in English (a name, a loanword). */
  same: boolean;
  /** Its comment's `draft from <id>`: a suggestion nobody has checked yet. */
  draft?: string;
  /** Its comment's `en: <sha1>`: the English it was translated from (scripts/i18n-extract.ts `englishHash`). */
  en?: string;
  message: Message;
}

/** Reads a .ftl file: its messages in order, its groups, its head, and what Fluent could not read. */
export function readFtl(source: string, code: string): { entries: Entry[]; groups: string[]; head: string[]; junk: string[] } {
  const res = parse(source, { withSpans: false });
  const entries: Entry[] = [];
  const groups: string[] = [];
  const head: string[] = [];
  const junk: string[] = [];
  let group = '';
  for (const e of res.body) {
    if (e.type === 'GroupComment') groups.push((group = e.content));
    else if (e.type === 'ResourceComment') head.push(e.content);
    else if (e.type === 'Junk') junk.push(e.content.trim());
    else if (e.type === 'Message') {
      const comment = e.comment ? e.comment.content.split('\n') : [];
      const draft = comment.find((l) => l.startsWith('draft from'));
      const en = comment
        .find((l) => l.startsWith('en: '))
        ?.slice(4)
        .trim();
      entries.push({ id: e.id.name, flat: flatOf(e.value, code), comment, group, same: comment.includes('same'), draft, en, message: e });
    }
  }
  return { entries, groups, head, junk };
}

/** A file's messages as id → flat words. */
export const flatMessages = (source: string, code: string): Record<string, string> => Object.fromEntries(readFtl(source, code).entries.map((e) => [e.id, e.flat]));
