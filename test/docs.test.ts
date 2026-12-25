// Checks what the README and the current docs say. By default nothing is saved, Save in browser keeps documents on the
// device, and a short link is the only thing on a server. So no text may say as an absolute that nothing is saved, name
// a feature that was removed, use British spelling, or have a path of the machine it was written on. Links must lead to
// files in the tree. docs/history/ is a record and is not checked.
import { test, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { british } from './british.ts';

const root = join(import.meta.dirname, '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');

/** The Markdown files under docs/ except docs/history/. */
const currentDocs = (readdirSync(join(root, 'docs'), { recursive: true }) as string[])
  .map((f) => `docs/${String(f).replaceAll('\\', '/')}`)
  .filter((f) => f.endsWith('.md') && !f.startsWith('docs/history/'))
  .sort();

/** What readers see: the README, the current docs, the messages, the page's head and what agents read. */
const skillFiles = ['skill/tinyoffice/SKILL.md', ...readdirSync(join(root, 'skill/tinyoffice/references')).map((f) => `skill/tinyoffice/references/${f}`)];
const reader = ['README.md', ...currentDocs, 'src/i18n/en.ftl', 'public/llms.txt', ...skillFiles, 'index.html', 'public/manifest.webmanifest', 'package.json'];

/**
 * These absolute statements are false, because Save in browser keeps documents on the device and a short link is on a
 * server.
 */
const STRUCK = ['no saving', 'nothing is stored anywhere', 'never see what you write', 'never saved', 'nothing stored', 'lives entirely in the url'];

/** Features that were removed, by the names a reader would know. STALE in test/lints.test.ts checks all files. */
const GONE = [
  'Show pictures from the web',
  'pictures from the web are asked',
  'Web Embed',
  'Signed by',
  'kit/sign.ts',
  'kit/pictures.ts',
  'kit/media.ts',
  'kit/embeds.ts',
  'tinyoffice.lang',
  'tinyoffice.name',
  // The footer's wording changed (the old one is in STALE), and the theme script is in the page and not in a file.
  'theme.js',
  // The setting is called Save in browser, on or off. Private and Saved were the old names of its two states.
  'Turn on Saved',
  'under Private',
  'under Saved',
];

/** The same, for words that are only wrong in this context: the drawer does not list apps. */
const GONE_SAID = [
  /\bdrawer\b[^.\n]*\blists? (the|every|all the) apps\b/i,
  /\baway from the home page, the apps\b/i,
  /\bthe apps in the drawer\b/i,
  // "Email us" with a capital was the old footer's link. "email us" in About is part of a sentence.
  /\bEmail us\b/,
];

/** Paths and addresses of the machine and the sessions in which the site was written. */
const MACHINE = ['exe.xyz', 'exe.dev', 'claude.ai/code', ['', 'home', 'exedev'].join('/')];

const hits = (words: string[], files = reader) =>
  files.flatMap((f) => {
    const text = read(f).toLowerCase();
    return words.filter((w) => text.includes(w.toLowerCase())).map((w) => `${f}: ${w}`);
  });

test('no text says that saving never happens', () => {
  expect(hits(STRUCK)).toEqual([]);
});

/** The built pages that crawlers read, with what scripts/seo.ts wrote in them, if `npm run build` has run. */
const dist = join(root, 'dist');
const builtPages = existsSync(join(dist, 'index.html'))
  ? (readdirSync(dist, { recursive: true }) as string[]).map((f) => `dist/${String(f).replaceAll('\\', '/')}`).filter((f) => /\.(html|xml|txt)$/.test(f))
  : [];
test.skipIf(!builtPages.length)('nor does any page the build writes, its first text and structured data among it', () => {
  expect(hits(STRUCK, builtPages)).toEqual([]);
});

test('no text names a removed feature', () => {
  expect(hits(GONE)).toEqual([]);
  expect(reader.flatMap((f) => GONE_SAID.filter((w) => w.test(read(f))).map((w) => `${f}: ${w.source}`))).toEqual([]);
});

test('the patterns find the removed names in sample sentences', () => {
  const said = 'The foot ends Email us. Away from the home page, the apps; the drawer lists the apps.';
  expect([...GONE.filter((w) => said.toLowerCase().includes(w.toLowerCase())), ...GONE_SAID.filter((w) => w.test(said)).map((w) => w.source)]).toHaveLength(3);
});

test('the README and the current docs have no local path or address', () => {
  expect(hits(MACHINE, ['README.md', ...currentDocs])).toEqual([]);
});

test('the README and the current docs are in American English', () => {
  expect(['README.md', ...currentDocs].flatMap((f) => british(read(f), f))).toEqual([]);
});

test("the README and the page's description say what is saved", () => {
  const readme = read('README.md');
  // Nothing is kept by default, saving keeps it on the device, and a short link is encrypted.
  for (const s of ['By default nothing is kept, on your device or anywhere else', 'on your own device, never on a server', 'encrypted with a key the server never sees'])
    expect(readme, s).toContain(s);
  // The page's description.
  const tagline = 'A tiny office suite where the link is the document. No accounts. Nothing is saved anywhere unless you choose to keep it on this device.';
  expect(read('index.html')).toContain(tagline);
});

test('no text presents docs/history as current', () => {
  expect(hits(['docs/rebuild.md', 'docs/gap-analysis.md', 'docs/directives', 'docs/reviews'])).toEqual([]);
});

/**
 * The Markdown links in a file that lead into the tree: not web addresses, anchors, email addresses or links shown as
 * code.
 */
const localLinks = (f: string) =>
  [
    ...read(f)
      .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '')
      .replace(/`[^`\n]*`/g, '')
      .matchAll(/\]\(([^)\s]+)\)/g),
  ]
    .map((m) => m[1].replace(/#.*$/, ''))
    .filter((href) => href && !/^[a-z]+:/i.test(href))
    .map((href) => relative(root, join(root, dirname(f), href)));

test('links in the README files and the current docs lead to existing files', () => {
  for (const f of ['README.md', 'packages/doc/README.md', ...currentDocs, 'docs/history/README.md']) {
    const links = localLinks(f);
    if (['README.md', 'docs/README.md'].includes(f)) expect(links.length, f).toBeGreaterThan(5);
    expect(
      links.filter((l) => !existsSync(join(root, l))),
      f,
    ).toEqual([]);
  }
});

test('the docs index lists the current documents, with history separate', () => {
  const index = read('docs/README.md');
  const listed = [...index.matchAll(/^- \[([^\]]+)\]\(\1\): \S/gm)].map((m) => `docs/${m[1]}`).sort();
  expect(listed).toEqual([...currentDocs.filter((f) => f !== 'docs/README.md'), 'docs/history/README.md'].sort());
  for (const gone of ['rebuild.md', 'gap-analysis.md', 'directives', 'reviews', 'transparency.md', 'github-setup.md']) {
    expect(existsSync(join(root, 'docs', gone)), gone).toBe(false);
    expect(existsSync(join(root, 'docs', 'history', gone)), gone).toBe(true);
  }
});

/** The pages moved to docs/history, each with the date and where its current part is. */
const MOVED: Record<string, string> = { 'transparency.md': 'docs/threat-model.md', 'github-setup.md': 'docs/self-host.md' };

test('a page moved to history is in its index with the date and the new place', () => {
  const index = read('docs/history/README.md');
  for (const [page, now] of Object.entries(MOVED)) {
    const line = index.split('\n- ').find((l) => l.startsWith(`[${page}](${page})`));
    expect(line, page).toMatch(/moved here \d{4}-\d{2}-\d{2}/);
    expect(line, page).toContain(now);
  }
  // A page that was merged into another is gone, and its sentences are there.
  expect(existsSync(join(root, 'docs/kit.md'))).toBe(false);
  expect(read('docs/kernel.md')).toContain("## 11. The kit's six folders");
});

test('the README files and /llms-full.txt say how to install the skill', () => {
  const install = 'npx tinylittleoffice skill --into ~/.claude/skills';
  for (const f of ['README.md', 'packages/doc/README.md', 'public/llms-full.txt', 'skill/tinyoffice/SKILL.md']) expect(read(f), f).toContain(install);
  expect(read('public/llms-full.txt')).toContain('\n## The skill\n');
  // The README's three ways to start, in order: a fetch, a runtime, the skill.
  const readme = read('README.md');
  expect(readme.indexOf('/llms.txt')).toBeLessThan(readme.indexOf('`npx tinylittleoffice`'));
  expect(readme.indexOf('`npx tinylittleoffice`')).toBeLessThan(readme.indexOf(install));
});
