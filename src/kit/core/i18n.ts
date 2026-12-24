/**
 * Every string a person sees goes through t(), by its message's id: t('shell-menu'). A language is a Fluent file in
 * src/i18n/, and en.ftl is the source of every message. docs/translation.md says how strings are written and
 * translated.
 *
 *   t('download-downloaded-name', { name })  a placeable: download-downloaded-name = Downloaded { $name }
 *   t('example-n-slides', { n: 3 })          a plural: a select on $n in the language's plural categories
 *
 * English ships in the app file; each other language is fetched when chosen. A message the language lacks is shown in
 * English, and an id English lacks is shown as the id. Fluent's bidi isolation marks (U+2068, U+2069) are off,
 * because they would end up in copied and compared strings; the page's `dir` sets the direction.
 *
 * An app built outside the suite adds its messages with `addStrings(code, source)` before its editor is drawn. An id
 * that exists keeps its message, so an app prefixes its ids (`tally-…`). See docs/library.md, An app built outside.
 */
import { FluentBundle, FluentResource, type FluentVariable } from '@fluent/bundle';

/** A loader of a language's Fluent file. Vite's ?raw import gives the text as `default`. */
type Loader = () => Promise<string | { default: string }>;
/**
 * The language is kept in the link ("?lang=") and in memory, and never stored on the device. The menu's choice goes
 * into the address (kit/core/shell.ts) and so into every link the page makes. A link without one follows the
 * browser's language.
 */
// Right-to-left languages, for a browser whose Intl.Locale cannot tell.
const RTL = ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb'];

// Vite rewrites the glob calls themselves. Under plain node (a script, the command line) the call throws, there are
// no files, and English is read from disk.
const glob = <T>(get: () => Record<string, T>): Record<string, T> => {
  try {
    return get();
  } catch {
    return {};
  }
};
const files = glob(() => import.meta.glob<string>(['../../i18n/*.ftl', '!../../i18n/en.ftl'], { query: '?raw', import: 'default' }));
const english = glob(() => import.meta.glob<string>('../../i18n/en.ftl', { query: '?raw', import: 'default', eager: true }));
const loaders = new Map<string, Loader>(Object.entries(files).map(([path, load]) => [path.replace(/^.*\/([^/]+)\.ftl$/, '$1'), load]));
const bundles = new Map<string, FluentBundle>();
let current = 'en';
const listeners = new Set<() => void>();

/** Language names Intl gets wrong: every engine names Haitian Creole in English, and Chromium names Yiddish in English. */
const NATIVE: Record<string, string> = { ht: 'Kreyòl ayisyen', yi: 'ייִדיש' };
/** A language's name in that language, capitalized: "Español", "Русский", "Kreyòl ayisyen". */
export const languageName = (code: string): string => {
  if (NATIVE[code]) return NATIVE[code];
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
};
/** The codes of the languages present: English, then the rest sorted by their own names under the root collation. */
export const languages = (): string[] => {
  const others = [...loaders.keys(), ...bundles.keys()].filter((c, i, all) => c !== 'en' && all.indexOf(c) === i);
  const name = new Map(others.map((c) => [c, languageName(c)]));
  const order = new Intl.Collator('und');
  return ['en', ...others.sort((a, b) => order.compare(name.get(a)!, name.get(b)!) || (a < b ? -1 : 1))];
};
/** The language in use. */
export const language = () => current;
/** Calls `cb` whenever the language changes, so it can redraw. Returns the function that stops it. */
export function onLanguage(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** The Fluent sources added to each language by addStrings, in order. */
const added = new Map<string, string[]>();

/** A language's bundle: its file, then what addStrings added. */
function bundleOf(code: string, source: string): FluentBundle {
  const b = new FluentBundle(code, { useIsolating: false });
  for (const s of [source, ...(added.get(code) ?? [])]) b.addResource(new FluentResource(s));
  return b;
}
/** en.ftl from disk, for node running this file with no glob. Undefined in a page. */
function englishOnDisk(): string | undefined {
  try {
    const fs = (globalThis as { process?: { getBuiltinModule?(id: string): { readFileSync(path: string, enc: string): string } } }).process?.getBuiltinModule?.('node:fs');
    const dir = (import.meta as { dirname?: string }).dirname;
    return dir ? fs?.readFileSync(`${dir}/../../i18n/en.ftl`, 'utf8') : undefined;
  } catch {
    return undefined;
  }
}
const englishSource = Object.values(english)[0] ?? englishOnDisk();
if (englishSource !== undefined) bundles.set('en', bundleOf('en', englishSource));

/** Registers a language's file, or a loader of one. The tests use it. */
export function register(code: string, source: string | Loader) {
  if (typeof source === 'function') loaders.set(code, source);
  else bundles.set(code, bundleOf(code, source));
}

/** Adds messages to a language from a Fluent source (see the header). A language not loaded yet gets them when it is. An id already there keeps its message. */
export function addStrings(code: string, source: string) {
  added.set(code, [...(added.get(code) ?? []), source]);
  const b = bundles.get(code);
  if (b) b.addResource(new FluentResource(source));
  else if (code === 'en') bundles.set('en', bundleOf('en', ''));
}

/** In development, the ids the language in use lacked, so English showed. Tests read it; a build drops it. */
export const missed = new Set<string>();

/** The variables a message's plurals count. Values given as strings are read as numbers. */
const counted = new WeakMap<object, string[]>();
function countedIn(value: object): string[] {
  let names = counted.get(value);
  if (!names) {
    const walk = (p: unknown): string[] =>
      Array.isArray(p)
        ? p.flatMap((e) => (e?.type === 'select' ? [...(e.selector?.type === 'var' ? [e.selector.name as string] : []), ...e.variants.flatMap((v: { value: unknown }) => walk(v.value))] : []))
        : [];
    counted.set(value, (names = walk(value)));
  }
  return names;
}

/** The message in the language in use, with its variables filled. A missing variable shows as {name}. */
export function t(id: string, vars: Record<string, string | number> = {}): string {
  const here = current === 'en' ? undefined : bundles.get(current);
  const found = here?.hasMessage(id) ? here : undefined;
  if (!found && current !== 'en' && import.meta.env?.DEV) missed.add(id);
  const b = found ?? bundles.get('en');
  const value = b?.getMessage(id)?.value;
  if (!b || !value) return id;
  if (typeof value === 'string') return value;
  let args: Record<string, FluentVariable> = vars;
  for (const name of countedIn(value)) if (typeof vars[name] === 'string') args = { ...args, [name]: Number(vars[name]) };
  const errors: Error[] = [];
  const out = b.formatPattern(value, args, errors);
  return errors.length ? out.replace(/\{\$(\w+)\}/g, '{$1}') : out;
}

/** The direction a language runs in. */
export function directionOf(code: string): 'ltr' | 'rtl' {
  try {
    const loc = new Intl.Locale(code) as Intl.Locale & { getTextInfo?(): { direction: string }; textInfo?: { direction: string } };
    const dir = loc.getTextInfo?.().direction ?? loc.textInfo?.direction;
    if (dir === 'rtl' || dir === 'ltr') return dir;
    return RTL.includes(loc.language) ? 'rtl' : 'ltr';
  } catch {
    return 'ltr';
  }
}

/** The newest language asked for, so a slower file that arrives later is ignored. */
let wanted = '';
/** The language file being fetched. The shell waits for it, so a link in Kreyòl never shows English first. */
let loading: Promise<void> | null = null;
async function use(code: string) {
  wanted = code;
  if (code !== 'en' && !bundles.has(code)) {
    const load = loaders.get(code);
    if (!load) return;
    try {
      const got = await load();
      bundles.set(code, bundleOf(code, typeof got === 'string' ? got : got.default));
    } catch {
      // The file could not be fetched (offline): the page keeps its language.
      return;
    }
    if (wanted !== code) return;
  }
  current = code;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = code;
    document.documentElement.dir = directionOf(code);
  }
  for (const cb of listeners) cb();
}
/** The language file being loaded, or null. */
export const languagePending = (): Promise<void> | null => loading;

/** The language chosen for this visit, in the menu or by the link, or null to follow the browser. */
let chosen: string | null = null;
/** The chosen language, which links carry as "lang", or null. */
export const chosenLanguage = (): string | null => chosen;

/** Chooses a language, or the browser's for null. */
export function setLanguage(code: string | null): Promise<void> {
  chosen = code && languages().includes(code) ? code : null;
  const run = use(chosen ?? browserLanguage());
  loading = run;
  void run.finally(() => loading === run && (loading = null));
  return run;
}

/**
 * The available language nearest the browser's: "pt-BR" finds pt-br, then pt. Chinese tags are matched by script
 * through Intl.Locale's maximize() (zh-TW and zh-HK give zh-hant; zh-CN and zh give zh-hans). Else English.
 */
export function browserLanguage(wanted: readonly string[] = typeof navigator !== 'undefined' ? navigator.languages : []): string {
  const have = languages();
  const find = (c: string) => have.find((h) => h.toLowerCase() === c.toLowerCase());
  for (const tag of wanted) {
    let script = '';
    try {
      const loc = new Intl.Locale(tag).maximize();
      script = loc.script ? `${loc.language}-${loc.script}` : '';
    } catch {
      // Not a valid tag: matched as written.
    }
    const hit = find(tag) ?? (script ? find(script) : undefined) ?? find(tag.split('-')[0]);
    if (hit) return hit;
  }
  return 'en';
}

/** At load: the language the link chose, or the browser's. */
export const initLanguage = (): Promise<void> => (chosen ? (loading ?? Promise.resolve()) : setLanguage(null));
