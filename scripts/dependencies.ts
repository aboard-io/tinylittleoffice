/**
 * Writes docs/dependencies.md from package.json, the lockfile and scripts/dependencies.json, which gives each
 * dependency's reason. A dependency without a reason fails the script.
 *
 *   node scripts/dependencies.ts            write the page, keeping the sizes it holds
 *   node scripts/dependencies.ts --sizes    build the site first and measure what each package adds (slow)
 *   node scripts/dependencies.ts --check    write nothing; fail if the page is stale
 *
 * A chunk's minified bytes are shared among its modules by the length each rendered, then summed by package. Sizes
 * change with the code, so the check ignores them.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES as EMOJI_SOURCES } from './emoji.ts';
import { generate } from './generated.ts';

const root = resolve(import.meta.dirname, '..');
const DOC = resolve(root, 'docs/dependencies.md');

/**
 * The woff2 files in public/fonts/, by family, with the version of IBM's npm release each was copied from. The site
 * serves these files; the build does not read the packages. test/fonts.test.ts checks this list against the folder and the CSS.
 */
export const FONTS: { family: string; from: string; version: string; for: string; files: string[] }[] = [
  {
    family: 'IBM Plex Sans',
    from: '@ibm/plex-sans',
    version: '1.1.0',
    for: 'The interface and the Sans look',
    files: ['IBMPlexSans-Regular.woff2', 'IBMPlexSans-Italic.woff2', 'IBMPlexSans-SemiBold.woff2', 'IBMPlexSans-SemiBoldItalic.woff2'],
  },
  {
    family: 'IBM Plex Serif',
    from: '@ibm/plex-serif',
    version: '2.0.0',
    for: 'The Serif look, and the name on the home page',
    files: ['IBMPlexSerif-Regular.woff2', 'IBMPlexSerif-Italic.woff2', 'IBMPlexSerif-SemiBold.woff2', 'IBMPlexSerif-SemiBoldItalic.woff2'],
  },
  { family: 'IBM Plex Mono', from: '@ibm/plex-mono', version: '2.5.0', for: 'Code, keys and the Typewriter look', files: ['IBMPlexMono-Regular.woff2', 'IBMPlexMono-SemiBold.woff2'] },
  { family: 'IBM Plex Sans Arabic', from: '@ibm/plex-sans-arabic', version: '1.1.0', for: 'Arabic', files: ['IBMPlexSansArabic-Regular.woff2', 'IBMPlexSansArabic-SemiBold.woff2'] },
  { family: 'IBM Plex Sans Hebrew', from: '@ibm/plex-sans-hebrew', version: '1.1.0', for: 'Hebrew and Yiddish', files: ['IBMPlexSansHebrew-Regular.woff2', 'IBMPlexSansHebrew-SemiBold.woff2'] },
  {
    family: 'IBM Plex Sans Devanagari',
    from: '@ibm/plex-sans-devanagari',
    version: '1.1.0',
    for: 'Hindi',
    files: ['IBMPlexSansDevanagari-Regular.woff2', 'IBMPlexSansDevanagari-SemiBold.woff2'],
  },
];

type Lock = { packages: Record<string, { version?: string; license?: string; dependencies?: Record<string, string>; dev?: boolean; link?: boolean; resolved?: string }> };
type Pkg = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

const json = <T>(path: string): T => JSON.parse(readFileSync(resolve(root, path), 'utf8')) as T;

/** The lockfile's entry for a package as one at `from` would resolve it: nested first, then upward. */
function locate(lock: Lock, name: string, from = ''): string | null {
  let at = from;
  for (;;) {
    const key = `${at ? at + '/' : ''}node_modules/${name}`;
    if (lock.packages[key]) return key;
    if (!at) return null;
    const i = at.lastIndexOf('/node_modules/');
    at = i < 0 ? '' : at.slice(0, i);
  }
}

function license(lock: Lock, key: string): string {
  const own = resolve(root, key, 'package.json');
  if (existsSync(own)) {
    const l = (JSON.parse(readFileSync(own, 'utf8')) as { license?: string | { type?: string } }).license;
    if (typeof l === 'string') return l;
    if (l?.type) return l.type;
  }
  return lock.packages[key]?.license ?? 'unstated';
}

/** The package a module of the build came from, by its path: the last node_modules segment. */
export function packageOf(id: string): string | null {
  const m = /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replaceAll('\\', '/'));
  return m ? m[1]! : null;
}

/** Bytes per package, from a build's chunks: each chunk's code shared among its modules by rendered length. */
export function measure(chunks: { code: string; modules: Record<string, { renderedLength: number }> }[]): Record<string, number> {
  const sizes: Record<string, number> = {};
  for (const chunk of chunks) {
    const bytes = Buffer.byteLength(chunk.code);
    const mods = Object.entries(chunk.modules);
    const total = mods.reduce((n, [, m]) => n + m.renderedLength, 0);
    if (!total) continue;
    for (const [id, m] of mods) {
      const name = packageOf(id);
      if (name) sizes[name] = (sizes[name] ?? 0) + (bytes * m.renderedLength) / total;
    }
  }
  return sizes;
}

/** The sizes docs/dependencies.md holds now, by package (the last column of each row). */
export function sizesIn(doc: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of doc.split('\n')) {
    const m = /^\| `([^`]+)` \|.*\| ([^|]+) \|$/.exec(line);
    if (m) out[m[1]!] = /\(its own: ([^)]+)\)/.exec(m[2]!)?.[1] ?? m[2]!.trim();
  }
  return out;
}

/** A size as the page writes it, back to bytes (near enough to add up). */
const bytesOf = (s: string | undefined) => {
  const m = /^([\d.]+) (B|KB)$/.exec(s ?? '');
  return m ? Number(m[1]) * (m[2] === 'KB' ? 1024 : 1) : 0;
};
const kb = (n: number) => (n < 1 ? 'none' : n < 1024 ? `${Math.round(n)} B` : `${(n / 1024).toFixed(1)} KB`);
const cell = (s: string) => s.replace(/\|/g, '\\|');

/** The page, from package.json, the lockfile, the reasons and the sizes. Throws when a dependency has no reason, or a reason no dependency. */
function dependenciesDoc(sizes: Record<string, string> = existsSync(DOC) ? sizesIn(readFileSync(DOC, 'utf8')) : {}, unmeasured = 'not measured'): string {
  const pkg = json<Pkg>('package.json');
  const lock = json<Lock>('package-lock.json');
  const why = json<Record<string, string>>('scripts/dependencies.json');
  const runtime = Object.keys(pkg.dependencies ?? {}).sort();
  const dev = Object.keys(pkg.devDependencies ?? {}).sort();
  const missing = [...runtime, ...dev].filter((n) => !why[n]?.trim());
  if (missing.length) throw new Error(`scripts/dependencies.json has no line for ${missing.join(', ')}: say what each one does that the browser does not.`);
  const extra = Object.keys(why).filter((n) => !runtime.includes(n) && !dev.includes(n));
  if (extra.length) throw new Error(`scripts/dependencies.json names ${extra.join(', ')}, which package.json does not: remove the line.`);

  const entry = (name: string) => {
    const key = locate(lock, name);
    if (!key) throw new Error(`${name} is not in package-lock.json: run npm install.`);
    // A package in this repository is a link in the lockfile to its own entry, which has the version.
    const at = lock.packages[key]!;
    return { key, version: (at.link && at.resolved ? lock.packages[at.resolved] : at)?.version ?? '?', license: license(lock, key) };
  };
  const row = (name: string, adds: string) => {
    const e = entry(name);
    return `| \`${name}\` | ${e.version} | ${e.license} | ${cell(why[name]!)} | ${adds} |`;
  };

  // What the runtime dependencies bring with them, walked through the lockfile.
  const brought = new Map<string, { key: string; by: Set<string> }>();
  const walk = (key: string, top: string) => {
    for (const dep of Object.keys(lock.packages[key]?.dependencies ?? {})) {
      const k = locate(lock, dep, key);
      if (!k || runtime.includes(dep)) continue;
      const seen = brought.get(k);
      if (seen) {
        seen.by.add(top);
        continue;
      }
      brought.set(k, { key: k, by: new Set([top]) });
      walk(k, top);
    }
  };
  for (const name of runtime) walk(entry(name).key, name);
  const nameOf = (key: string) => key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const inner = [...brought.values()]
    .sort((a, b) => nameOf(a.key).localeCompare(nameOf(b.key)))
    .map(({ key, by }) => {
      const name = nameOf(key);
      return `| \`${name}\` | ${lock.packages[key]!.version} | ${license(lock, key)} | ${[...by]
        .sort()
        .map((b) => `\`${b}\``)
        .join(', ')} | ${sizes[name] ?? unmeasured} |`;
    });
  /** A runtime dependency's bytes with what it brings, and its own where those differ. */
  const adds = (name: string) => {
    const own = sizes[name];
    if (own === undefined) return unmeasured;
    const withIt = [...brought.values()].filter((b) => b.by.has(name)).reduce((n, b) => n + bytesOf(sizes[nameOf(b.key)]), bytesOf(own));
    const total = kb(withIt);
    return total === own ? own : `${total} (its own: ${own})`;
  };
  const devAll = Object.entries(lock.packages).filter(([k, p]) => k && p.dev).length;

  return `# Dependencies

Every package Tiny Little Office depends on, with its exact version, its license, why the browser's own APIs are not
enough, and what it adds to the site. Use a browser API where one does the job. A new dependency needs a reason in
\`scripts/dependencies.json\`.

\`npm run docs:deps\` writes this page from package.json, package-lock.json and those reasons. A test fails when it is
stale.

"Adds" is the minified JavaScript in the build for that package and the packages it brings, with its own share in
brackets where that differs. \`npm run docs:deps -- --sizes\` measures it by building the site. The code in
the site comes from npm through the committed lockfile. Only \`command-graph\`, which the tests use, is a copy in this
repository (\`vendor/\`).

## Built into the site

| Package | Version | License | What it does, and why not the browser | Adds |
| --- | --- | --- | --- | --- |
${runtime.map((n) => row(n, adds(n))).join('\n')}

## What those bring with them

| Package | Version | License | Comes with | Adds |
| --- | --- | --- | --- | --- |
${inner.join('\n')}

## Type

The type is IBM Plex. The site serves the files itself (\`font-src 'self'\`), copied as released into \`public/fonts/\`
with their license (\`public/fonts/LICENSE.txt\`, the SIL Open Font License 1.1). \`src/styles/fonts.css\` declares
each face with a \`unicode-range\`, so a page loads only the faces its words need.

System fonts differ in width, so the same words would fit a slot on one device and not on another. Plex is the same
everywhere, and it is what the box measures in. Plex has no Hebrew or Arabic in its Serif and Mono, so those looks use
the device's. Bengali, Korean, Japanese, Chinese and Urdu use the device's type.

| Family | From | Version | License | For | Files |
| --- | --- | --- | --- | --- | --- |
${FONTS.map((f) => `| ${f.family} | \`${f.from}\` | ${f.version} | OFL-1.1 | ${f.for} | ${f.files.map((n) => `\`${n}\``).join(', ')} (${kb(f.files.reduce((n, name) => n + statSync(resolve(root, 'public/fonts', name)).size, 0))}) |`).join('\n')}

## Data, not packages

\`src/kit/draw/emoji-data.ts\` lists every base emoji's character, name, keywords and group for the icon picker. The
browser has no such list. The system's own font draws the characters. \`npm run emoji\` (\`scripts/emoji.ts\`) writes the
file from Unicode's [emoji-test.txt](${EMOJI_SOURCES.test}) and CLDR's English
[annotations](${EMOJI_SOURCES.annotations}) and [derived annotations](${EMOJI_SOURCES.derived}), at those pinned
versions, under the Unicode license (Unicode-3.0).

## For building and testing

None of these reaches the site. With what they bring, the lockfile holds ${devAll} packages for development.

| Package | Version | License | What it does, and why not the browser | Adds |
| --- | --- | --- | --- | --- |
${dev.map((n) => row(n, 'not shipped')).join('\n')}
`;
}

/** Build the site (vite.config.ts, as npm run build does) and measure each package's bytes. */
async function build(): Promise<Record<string, string>> {
  const { build: vite } = await import('vite');
  const chunks: { code: string; modules: Record<string, { renderedLength: number }> }[] = [];
  await vite({
    root,
    configFile: resolve(root, 'vite.config.ts'),
    logLevel: 'warn',
    plugins: [
      {
        name: 'tinyoffice-measure',
        generateBundle(_options, bundle) {
          for (const out of Object.values(bundle)) if (out.type === 'chunk') chunks.push({ code: out.code, modules: out.modules });
        },
      },
    ],
  });
  return Object.fromEntries(Object.entries(measure(chunks)).map(([k, v]) => [k, kb(v)]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) generate({ 'docs/dependencies.md': dependenciesDoc() }, 'npm run docs:deps');
  else {
    // Measured, a package the build holds none of adds none; otherwise the sizes the page holds are kept.
    writeFileSync(DOC, args.includes('--sizes') ? dependenciesDoc(await build(), 'none') : dependenciesDoc());
    console.log('Wrote docs/dependencies.md.');
  }
}
