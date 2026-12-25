/**
 * Functions that read the code for the lints in test/lints.test.ts. Each is also run on a small bad file in
 * test/fixtures/lints. Nothing here ships (test/dist-dev-only.test.ts).
 * - bareWords(source): text that a person reads in html`` and svg`` templates and that is not through t().
 * - importsOf(source): a module's imports, static, type-only or lazy.
 * - exportsOf(source): the names that a module exports, and the modules it exports whole.
 * - graphProblems(mods): cycles in the module graph, and imports that the layers forbid.
 */
import { createScanner, SyntaxKind as K, computeLineStarts } from 'typescript/unstable/ast';

/* ---------- The templates ---------- */

/** The static parts of a tagged template, each with the offset of its first character in the source. */
export interface Template {
  tag: string;
  parts: { text: string; at: number }[];
}

/** After these tokens a `/` divides. After any other it starts a regular expression. */
const ENDS = new Set([
  K.Identifier,
  K.NumericLiteral,
  K.BigIntLiteral,
  K.StringLiteral,
  K.NoSubstitutionTemplateLiteral,
  K.TemplateTail,
  K.CloseParenToken,
  K.CloseBracketToken,
  K.CloseBraceToken,
  K.ThisKeyword,
  K.SuperKeyword,
  K.TrueKeyword,
  K.FalseKeyword,
  K.NullKeyword,
]);

export interface Token {
  k: K;
  /** The token as written. */
  text: string;
  /** The value of a string or a template part, without quotes. */
  value: string;
  start: number;
  /**
   * For a template part, the index of its template's first token (a NoSubstitutionTemplateLiteral or a TemplateHead).
   */
  tpl?: number;
}

/**
 * A source's tokens, from the TypeScript compiler's scanner. The scanner does not know the context of a token, so two
 * cases are handled here: a `/` where an expression starts begins a regular expression, and a `}` that closes a
 * template's hole continues the template. So text in a string, a comment or a regular expression is not taken for code.
 */
export function tokensOf(source: string): Token[] {
  const s = createScanner(true, undefined, source);
  const out: Token[] = [];
  const stack: (number | null)[] = [];
  let prev = K.Unknown;
  for (let k = s.scan(); k !== K.EndOfFile; k = s.scan()) {
    let tpl: number | undefined;
    if ((k === K.SlashToken || k === K.SlashEqualsToken) && !ENDS.has(prev)) k = s.reScanSlashToken();
    if (k === K.CloseBraceToken && stack.length) {
      const open = stack.pop()!;
      if (open !== null) {
        k = s.reScanTemplateToken(false);
        tpl = open;
        if (k === K.TemplateMiddle) stack.push(open);
      }
    } else if (k === K.OpenBraceToken) stack.push(null);
    else if (k === K.NoSubstitutionTemplateLiteral || k === K.TemplateHead) {
      tpl = out.length;
      if (k === K.TemplateHead) stack.push(out.length);
    }
    out.push({ k, text: s.getTokenText(), value: s.getTokenValue(), start: s.getTokenStart(), tpl });
    prev = k;
  }
  return out;
}

/** The line of an offset in a source, from 1. */
function liner(source: string): (at: number) => number {
  const lines = computeLineStarts(source);
  return (at) => {
    let lo = 0;
    let hi = lines.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lines[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** The template literals in a source, each with its tag (or '') and its static parts. */
export function templatesOf(source: string): Template[] {
  const toks = tokensOf(source);
  const byStart = new Map<number, Template>();
  const out: Template[] = [];
  toks.forEach((t, i) => {
    if (t.tpl === undefined) return;
    // A part as written, without the backtick or `}` before it and the `${` or backtick after it.
    const part = { text: t.text.slice(1, t.k === K.TemplateHead || t.k === K.TemplateMiddle ? -2 : -1), at: t.start + 1 };
    if (t.tpl === i) {
      const before = toks[i - 1];
      const tpl: Template = { tag: before?.k === K.Identifier ? before.text : '', parts: [part] };
      byStart.set(i, tpl);
      out.push(tpl);
    } else byStart.get(t.tpl)!.parts.push(part);
  });
  return out;
}

/* ---------- Text outside t() ---------- */

/** The attributes whose values a person reads or hears. The values of others belong to the code. */
export const READ_ATTRS = new Set(['title', 'alt', 'placeholder', 'label', 'heading', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-placeholder', 'aria-valuetext']);

/** Names of file formats, which are the same in all languages (PNG and SVG in the Share dialog). Keep this short. */
export const NOT_WORDS = new Set<string>(['PNG', 'SVG']);

/** Exact phrases that are allowed, each with its reason. Keep this short. */
export const ALLOWED: Record<string, string> = {
  'https://': 'the start of a web address, the link field’s placeholder: the same in every language',
  'mastodon.social': 'a Mastodon server’s address, the example in the field that asks for yours: a name, not words',
  'Aboard Foundry': 'the company that made the site, named at the home page’s foot: a name, the same in every language',
  Aboard: 'the company that made the site, named in About (Paul’s words of 2026-10-13): a name, the same in every language',
  GitHub: 'where the site’s source is, named at the home page’s foot: a name, the same in every language',
};

export interface Bare {
  line: number;
  words: string;
}

const HOLE = '\u0001';

/** The text in a piece of markup that a person would read: letters outside holes and entities, trimmed. */
function wordsIn(text: string): string | null {
  const plain = text.replace(/&[#\w]+;/g, ' ');
  const words = plain.match(/\p{L}+/gu)?.filter((w) => !NOT_WORDS.has(w));
  if (!words?.length) return null;
  const phrase = plain
    .split(HOLE)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => /\p{L}/u.test(p))
    .join(' … ');
  return ALLOWED[phrase] !== undefined ? null : phrase;
}

/**
 * The untranslated text in a source: in html`` and svg`` templates, the text between tags and the values of READ_ATTRS,
 * outside `${…}`, comments, <style> and entities. Text through t() is in a hole, so what is found here cannot be
 * translated.
 */
export function bareWords(source: string): Bare[] {
  const lineOf = liner(source);
  const out: Bare[] = [];
  for (const tpl of templatesOf(source)) {
    if (tpl.tag !== 'html' && tpl.tag !== 'svg') continue;
    let src = '';
    const at: number[] = [];
    tpl.parts.forEach((p, i) => {
      if (i) {
        src += HOLE;
        at.push(p.at);
      }
      src += p.text;
      for (let j = 0; j < p.text.length; j++) at.push(p.at + j);
    });
    const say = (from: number, to: number) => {
      const words = wordsIn(src.slice(from, to));
      if (words) out.push({ line: lineOf(at[Math.min(from + src.slice(from, to).search(/\p{L}/u), at.length - 1)]), words });
    };
    let i = 0;
    while (i < src.length) {
      const lt = src.indexOf('<', i);
      const end = lt < 0 ? src.length : lt;
      say(i, end);
      if (lt < 0) break;
      if (src.startsWith('<!--', lt)) {
        const close = src.indexOf('-->', lt + 4);
        i = close < 0 ? src.length : close + 3;
        continue;
      }
      if (!/[a-zA-Z/]/.test(src[lt + 1] ?? '')) {
        // A "<" that opens no tag is text.
        say(lt, lt + 1);
        i = lt + 1;
        continue;
      }
      // A tag: its name, then its attributes.
      const name = /^<\/?([^\s/>]*)/.exec(src.slice(lt))!;
      let j = lt + name[0].length;
      for (;;) {
        while (j < src.length && /[\s/]/.test(src[j])) j++;
        if (j >= src.length || src[j] === '>') break;
        const attr = /^[^\s=>/]+/.exec(src.slice(j));
        if (!attr) {
          j++;
          continue;
        }
        j += attr[0].length;
        while (/\s/.test(src[j] ?? '')) j++;
        if (src[j] !== '=') continue;
        j++;
        while (/\s/.test(src[j] ?? '')) j++;
        const q = src[j];
        let from: number;
        let to: number;
        if (q === '"' || q === "'") {
          from = j + 1;
          to = src.indexOf(q, from);
          if (to < 0) to = src.length;
          j = to + 1;
        } else {
          from = j;
          while (j < src.length && !/[\s>]/.test(src[j])) j++;
          to = j;
        }
        if (READ_ATTRS.has(attr[0].toLowerCase())) say(from, to);
      }
      i = j + 1;
      const tag = name[1].toLowerCase();
      if (tag === 'style' || tag === 'script') {
        const close = src.indexOf(`</${tag}`, i);
        i = close < 0 ? src.length : close;
      }
    }
  }
  return out;
}

/* ---------- The module graph ---------- */

export interface Import {
  /** The specifier as written. */
  spec: string;
  /** `import type` or `export type`, which are not in the built code. */
  type: boolean;
  /** `import('…')`, which loads when it is called. */
  lazy: boolean;
}

/**
 * A module's imports and re-exports, read from its tokens, so that "import" in a string, a comment or a template is not
 * counted.
 */
export function importsOf(source: string): Import[] {
  const toks = tokensOf(source).filter((t) => t.tpl === undefined || t.k === K.NoSubstitutionTemplateLiteral || t.k === K.TemplateHead);
  const out: Import[] = [];
  /** The module named after the next `from` before a `;`, starting at token i, or none (`export const …`). */
  const from = (i: number, type: boolean) => {
    for (; i < toks.length && toks[i].k !== K.SemicolonToken; i++) {
      if (toks[i].k === K.FromKeyword && toks[i + 1]?.k === K.StringLiteral) {
        out.push({ spec: toks[i + 1].value, type, lazy: false });
        return;
      }
    }
  };
  toks.forEach((t, i) => {
    const [a, b] = [toks[i + 1], toks[i + 2]];
    if (toks[i - 1]?.k === K.DotToken) return;
    if (t.k === K.ImportKeyword) {
      if (a?.k === K.OpenParenToken && b?.k === K.StringLiteral) out.push({ spec: b.value, type: false, lazy: true });
      else if (a?.k === K.StringLiteral) out.push({ spec: a.value, type: false, lazy: false });
      // `import type X from` and `import type { … } from`. But `import type from '…'` imports a binding named "type".
      else if (a && a.k !== K.DotToken && a.k !== K.OpenParenToken) from(i + 1, a.k === K.TypeKeyword && b?.k !== K.FromKeyword && b?.k !== K.CommaToken);
    } else if (t.k === K.ExportKeyword) {
      const type = a?.k === K.TypeKeyword;
      const open = type ? b : a;
      if (open?.k === K.OpenBraceToken || open?.k === K.AsteriskToken) from(i + 1, type);
    }
  });
  return out;
}

/**
 * A module's exports: each name (`type` if it is only a type, which is not in the built code), and each module that it
 * exports whole (`export * from`).
 */
export interface Exports {
  names: { name: string; type: boolean }[];
  all: string[];
}

/** Keywords that declare a name after `export`, or after `declare`, `async` or `abstract`. */
const DECLARES = new Set([K.ConstKeyword, K.LetKeyword, K.VarKeyword, K.FunctionKeyword, K.ClassKeyword, K.InterfaceKeyword, K.TypeKeyword, K.EnumKeyword]);
const BEFORE = new Set([K.DeclareKeyword, K.AsyncKeyword, K.AbstractKeyword]);

/**
 * A module's exports, read from its tokens: `export { a, b as c, type T } (from …)`, `export * (as n) from …`, and
 * `export const|function|class|interface|type|enum x`. A default export has no name.
 */
export function exportsOf(source: string): Exports {
  const toks = tokensOf(source).filter((t) => t.tpl === undefined || t.k === K.NoSubstitutionTemplateLiteral || t.k === K.TemplateHead);
  const out: Exports = { names: [], all: [] };
  toks.forEach((t, i) => {
    if (t.k !== K.ExportKeyword || toks[i - 1]?.k === K.DotToken) return;
    let j = i + 1;
    const listType = toks[j]?.k === K.TypeKeyword && toks[j + 1]?.k === K.OpenBraceToken;
    if (listType) j++;
    if (toks[j]?.k === K.OpenBraceToken) {
      for (j++; j < toks.length && toks[j].k !== K.CloseBraceToken; j++) {
        if (toks[j].k === K.CommaToken) continue;
        // `type X` in the braces, unless the name itself is "type" (`export { type }`).
        const own = toks[j].k === K.TypeKeyword && toks[j + 1]?.k !== K.CommaToken && toks[j + 1]?.k !== K.CloseBraceToken && toks[j + 1]?.k !== K.AsKeyword;
        if (own) j++;
        let name = toks[j].text;
        if (toks[j + 1]?.k === K.AsKeyword) name = toks[(j += 2)].text;
        out.names.push({ name, type: listType || own });
      }
      return;
    }
    if (toks[j]?.k === K.AsteriskToken) {
      const as = toks[j + 1]?.k === K.AsKeyword;
      const spec = toks.slice(j, j + 6).find((x) => x.k === K.StringLiteral);
      if (as) out.names.push({ name: toks[j + 2].text, type: false });
      else if (spec) out.all.push(spec.value);
      return;
    }
    while (BEFORE.has(toks[j]?.k)) j++;
    if (!DECLARES.has(toks[j]?.k)) return;
    const type = toks[j].k === K.InterfaceKeyword || toks[j].k === K.TypeKeyword;
    if (toks[j + 1]?.k === K.AsteriskToken) j++;
    if (toks[j + 1]?.k === K.Identifier) out.names.push({ name: toks[j + 1].text, type });
  });
  return out;
}

export interface Module {
  /** Its path from the root with forward slashes: "src/kit/core/app.ts". */
  path: string;
  source: string;
}

/**
 * A module's imports of other modules in the tree, as paths ("../../doc/index.ts" from src/kit/core/x.ts is
 * src/doc/index.ts).
 */
export function edgesOf(m: Module): (Import & { to: string })[] {
  const dir = m.path.split('/').slice(0, -1);
  return importsOf(m.source)
    .filter((i) => i.spec.startsWith('.'))
    .map((i) => {
      const parts = [...dir];
      for (const p of i.spec.split('/')) {
        if (p === '..') parts.pop();
        else if (p !== '.') parts.push(p);
      }
      return { ...i, to: parts.join('/') };
    });
}

const appOfPath = (p: string) => /^src\/apps\/([^/]+)\//.exec(p)?.[1];

/**
 * The rules for imports. A failure prints the rule with the import that breaks it:
 * - There is no cycle among static imports. Type imports and lazy imports do not count.
 * - An app imports no other app. What two apps share belongs in the kit or the kernel.
 * - Only kit/core/apps.ts, the registry, imports the apps from the kit.
 * - The kernel (src/doc) imports nothing from the kit or the apps.
 * - Only kit/core/i18n.ts loads the languages (src/i18n), lazily.
 *
 * `shared` names the app modules that another app may import (SHARED in test/lints.test.ts).
 */
export function graphProblems(mods: Module[], shared: Record<string, string> = {}): string[] {
  const problems: string[] = [];
  const graph = new Map<string, string[]>();
  for (const m of mods) {
    const edges = edgesOf(m);
    graph.set(
      m.path,
      edges.filter((e) => !e.type && !e.lazy && e.to.endsWith('.ts')).map((e) => e.to),
    );
    for (const e of edges) {
      const edge = `${m.path} → ${e.to}`;
      const [from, to] = [appOfPath(m.path), appOfPath(e.to)];
      if (from && to && from !== to && !(e.to in shared)) problems.push(`an app imports another app: ${edge}`);
      if (m.path.startsWith('src/kit/') && e.to.startsWith('src/apps/') && m.path !== 'src/kit/core/apps.ts') problems.push(`the kit imports an app outside kit/core/apps.ts: ${edge}`);
      if (m.path.startsWith('src/doc/') && /^src\/(kit|apps)\//.test(e.to)) problems.push(`the kernel imports the kit or an app: ${edge}`);
      if (e.to.startsWith('src/i18n/') && !(m.path === 'src/kit/core/i18n.ts' && e.lazy) && !m.path.startsWith('src/i18n/'))
        problems.push(`a language is imported outside kit/core/i18n.ts’s lazy load: ${edge}`);
    }
  }
  for (const cycle of cyclesOf(graph)) problems.push(`an import cycle: ${[...cycle, cycle[0]].join(' → ')}`);
  return problems;
}

/** The kit's six folders. docs/kernel.md §11 says what belongs in each. */
export const KIT_FOLDERS = ['core', 'ui', 'text', 'draw', 'file', 'share'];

/**
 * The rules for the kit's files (docs/kernel.md §11). A failure prints the rule with what breaks it:
 * - No file is directly in src/kit/. Each is in one of the six folders.
 * - There is no index.ts in the kit, so an import names the file it uses.
 * - An import from the kit names a module in one of the six folders, or a document there that is imported as text
 *   (`./manual.tlo?raw`, in kit/ui/manual.ts).
 */
export function kitProblems(mods: Module[]): string[] {
  const problems: string[] = [];
  const paths = new Set(mods.map((m) => m.path));
  const placed = new RegExp(`^src/kit/(${KIT_FOLDERS.join('|')})/[^/]+\\.ts$`);
  const asText = new RegExp(`^src/kit/(${KIT_FOLDERS.join('|')})/[^/]+\\.tlo\\?raw$`);
  for (const m of mods) {
    if (/^src\/kit\/[^/]+$/.test(m.path)) problems.push(`a file at the kit's root, in none of its folders: ${m.path}`);
    if (m.path.startsWith('src/kit/') && m.path.endsWith('/index.ts')) problems.push(`a barrel in the kit: ${m.path}`);
    for (const e of edgesOf(m))
      if (e.to.startsWith('src/kit/') && !((placed.test(e.to) && paths.has(e.to)) || asText.test(e.to))) problems.push(`an import of the kit names no file in its six folders: ${m.path} → ${e.to}`);
  }
  return problems;
}

/** For each strongly connected group of more than one module (Tarjan's algorithm), one cycle through it. */
export function cyclesOf(graph: Map<string, string[]>): string[][] {
  let n = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const groups: string[][] = [];
  const visit = (v: string) => {
    index.set(v, n);
    low.set(v, n++);
    stack.push(v);
    on.add(v);
    for (const w of graph.get(v) ?? []) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const group: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        on.delete(w);
        group.push(w);
      } while (w !== v);
      if (group.length > 1) groups.push(group);
    }
  };
  for (const v of [...graph.keys()].sort()) if (!index.has(v)) visit(v);
  // A cycle through a group: the shortest way from its first module back to it.
  return groups.map((g) => {
    const inGroup = new Set(g);
    const start = [...g].sort()[0];
    const back = new Map<string, string>();
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      for (const w of graph.get(queue[i]) ?? []) {
        if (!inGroup.has(w)) continue;
        if (w === start) {
          const path = [queue[i]];
          while (path[0] !== start) path.unshift(back.get(path[0])!);
          return path;
        }
        if (!back.has(w)) {
          back.set(w, queue[i]);
          queue.push(w);
        }
      }
    }
    return g;
  });
}

/* ---------- No DOM in the kernel ---------- */

export const DOM_NAMES = new Set(['window', 'document', 'navigator', 'localStorage']);
/** The page's address and history, which only the host may read (kit/core/host.ts), not an app. */
export const ADDRESS_NAMES = new Set(['location', 'history']);

/**
 * The lines of a source that use browser globals, by default those forbidden in the kernel. A property (`x.document`),
 * a key (`{ document: … }`) and an optional member of a type (`document?: boolean`) do not count.
 */
export function domNames(source: string, names: Set<string> = DOM_NAMES): Bare[] {
  const lineOf = liner(source);
  const toks = tokensOf(source);
  return toks
    .filter(
      (t, i) =>
        t.k === K.Identifier &&
        names.has(t.text) &&
        toks[i - 1]?.k !== K.DotToken &&
        toks[i - 1]?.k !== K.QuestionDotToken &&
        !(toks[i + 1]?.k === K.ColonToken && (toks[i - 1]?.k === K.OpenBraceToken || toks[i - 1]?.k === K.CommaToken)) &&
        !(toks[i + 1]?.k === K.QuestionToken && toks[i + 2]?.k === K.ColonToken),
    )
    .map((t) => ({ line: lineOf(t.start), words: t.text }));
}

/* ---------- Encryption and randomness in one place ---------- */

/**
 * WebCrypto's method names. If one is used on something other than `crypto`, a reference to `crypto` has been passed
 * on.
 */
const CRYPTO_WORDS = new Set(['subtle', 'getRandomValues', 'randomUUID', 'importKey', 'deriveKey', 'deriveBits']);
const CRYPTO_NAMES = new Set(['crypto', 'node:crypto', ...CRYPTO_WORDS]);

/**
 * Where a source uses encryption or random numbers: `crypto` with its method (`crypto.subtle.digest`), one of its
 * methods on something else, either as a string (a module's name, `globalThis['crypto']`), `Math.random`, and `Math`
 * passed on whole. In an HTML page only the scripts are read.
 */
export function cryptoUses(source: string, page = false): Bare[] {
  // The markup is replaced by spaces, so that line numbers stay the same.
  if (page) source = source.replace(/(^|<\/script>)[\s\S]*?(<script[^>]*>|$)/g, (markup) => markup.replace(/[^\n]/g, ' '));
  const lineOf = liner(source);
  const toks = tokensOf(source);
  const dot = (i: number) => toks[i]?.k === K.DotToken || toks[i]?.k === K.QuestionDotToken;
  const out: Bare[] = [];
  for (let i = 0; i < toks.length; i++) {
    const { k, text, value, start } = toks[i];
    let words = '';
    if (k === K.StringLiteral && CRYPTO_NAMES.has(value)) words = text;
    else if (k === K.Identifier && text === 'Math' && toks[i + 2]?.text === 'random') words = 'Math.random';
    else if (k === K.Identifier && text === 'Math' && !dot(i + 1)) words = 'Math';
    else if (k === K.Identifier && CRYPTO_NAMES.has(text)) for (words = text; text === 'crypto' && dot(i + 1); i += 2) words += `.${toks[i + 2].text}`;
    if (words) out.push({ line: lineOf(start), words });
  }
  return out;
}

/* ---------- Timed waits in tests ---------- */

/** The longest timed wait allowed in a test: a turn of the event loop or a frame. */
export const WAIT_MS = 50;

/**
 * The lines of a test that wait longer than WAIT_MS: `tick(n)`, `setTimeout(…, n)` and Playwright's
 * `waitForTimeout(n)`. `test.setTimeout` sets a limit and does not wait, so it does not count. Each is returned as its
 * trimmed line, as in the allowlist.
 */
export function timedWaits(source: string): Bare[] {
  const lineOf = liner(source);
  const lines = source.split('\n');
  const toks = tokensOf(source);
  const out: Bare[] = [];
  toks.forEach((t, i) => {
    if (t.k !== K.Identifier || toks[i + 1]?.k !== K.OpenParenToken) return;
    const dotted = toks[i - 1]?.k === K.DotToken || toks[i - 1]?.k === K.QuestionDotToken;
    const which = t.text === 'waitForTimeout' ? 0 : t.text === 'tick' && !dotted ? 0 : t.text === 'setTimeout' && !dotted ? 1 : -1;
    if (which < 0) return;
    // The call's own arguments, each as its tokens.
    const args: Token[][] = [[]];
    for (let j = i + 2, depth = 0; j < toks.length; j++) {
      const k = toks[j].k;
      if (depth === 0 && k === K.CloseParenToken) break;
      if (k === K.OpenParenToken || k === K.OpenBraceToken || k === K.OpenBracketToken) depth++;
      else if (k === K.CloseParenToken || k === K.CloseBraceToken || k === K.CloseBracketToken) depth--;
      if (depth === 0 && k === K.CommaToken) args.push([]);
      else args.at(-1)!.push(toks[j]);
    }
    const arg = args[which];
    if (arg?.length !== 1 || arg[0].k !== K.NumericLiteral || Number(arg[0].text.replaceAll('_', '')) <= WAIT_MS) return;
    const line = lineOf(t.start);
    out.push({ line, words: lines[line - 1].trim() });
  });
  return out;
}

/* ---------- Stories for all elements ---------- */

/** A source without its comments, so that a tag in a comment (as in src/kit.ts) is not counted. */
const uncommented = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/**
 * The tags that a module defines: the first argument of each `customElements.define(…)`, a string or a constant
 * declared in the module (`export const tag = 'to-write-editor'`).
 */
export function elementsOf(source: string): string[] {
  const code = uncommented(source);
  const consts = new Map([...code.matchAll(/\bconst\s+([\w$]+)\s*=\s*'([a-z][\w-]*-[\w-]*)'/g)].map((m) => [m[1], m[2]]));
  return [...code.matchAll(/customElements\.define\(\s*(?:'([^']+)'|([\w$]+))\s*,/g)].map((m) => m[1] ?? consts.get(m[2]) ?? `?${m[2]}`);
}

/** The tags that a stories file covers: the `component` of its meta, and those in a story's `parameters.covers`. */
export function storiedOf(source: string): string[] {
  const code = uncommented(source);
  const one = [...code.matchAll(/\bcomponent:\s*'([^']+)'/g)].map((m) => m[1]);
  const more = [...code.matchAll(/\bcovers:\s*\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((n) => n[1]));
  return [...one, ...more];
}
