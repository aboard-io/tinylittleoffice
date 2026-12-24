/**
 * The npm package `tinylittleoffice` (packages/doc): Node runs the command line's .ts as it is in a checkout, but
 * strips no types under node_modules, so the package carries two built files instead, with no dependencies.
 *
 *   --mode api   packages/doc/dist/api.js: src/api.ts and everything it imports (the kernel, the apps' definitions,
 *                the layouts the lint reads, the examples) in one file; the package's import, `import { link }
 *                from 'tinylittleoffice'`, the Node twin of the site's /api.js
 *   --mode cli   packages/doc/dist/tinyoffice.js: the command line (packages/doc/tinyoffice.ts), importing ./api.js,
 *                and beside it dist/skill/tinyoffice/, the agent skill's folder (SKILL.md and references/*.md) as
 *                `npm run skill` wrote it, which `tinyoffice skill` prints or installs (a package carries only what
 *                is in its own folder). The commands `tinyoffice mcp` serves are in it (src/doc-commands.ts) and say
 *                their own words, so it carries no language's messages: ./api.js has the site's
 *
 * `npm run build:cli` makes both; the deploy makes them before it publishes, and test/package.test.ts packs the
 * package and installs it. What only a browser loads (the editors, the trip's map) is in neither.
 * Neither mode empties the folder: each removes only its own files from the last build, so the library's beside them
 * (`npm run build:lib`, vite.lib.config.ts) stay.
 */
import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const API = resolve(import.meta.dirname, 'src/api.ts');
const SKILL = resolve(import.meta.dirname, 'skill/tinyoffice');
const DIST = resolve(import.meta.dirname, 'packages/doc/dist');
/** The skill's files, by their paths in its folder: SKILL.md and references/*.md, never its template. */
const skillFiles = () => [
  'SKILL.md',
  ...readdirSync(resolve(SKILL, 'references'))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => `references/${f}`),
];

/** The skill's folder, beside the command line. */
const skill: Plugin = {
  name: 'skill',
  generateBundle() {
    for (const f of skillFiles()) this.emitFile({ type: 'asset', fileName: `skill/tinyoffice/${f}`, source: readFileSync(resolve(SKILL, f), 'utf8') });
  },
};

/** The languages' files, left out of the command line's own file. */
const noWords: Plugin = {
  name: 'tinyoffice-cli-no-words',
  enforce: 'pre',
  resolveId: (id) => (/\.ftl\?raw$/.test(id) ? '\0no-words' : undefined),
  load: (id) => (id === '\0no-words' ? "export default '';" : undefined),
};

/** What only a browser loads (each app's editor, the trip's map), left out of the library: nothing in Node asks for it. */
const noEditors: Plugin = {
  name: 'tinyoffice-api-no-editors',
  enforce: 'pre',
  resolveId: (id) => (id === './editor.ts' || id.startsWith('maplibre-gl') ? '\0browser-only' : undefined),
  load: (id) => (id === '\0browser-only' ? "throw new Error('This part of Tiny Little Office runs in a browser');" : undefined),
};

export default defineConfig(({ mode }) => ({
  publicDir: false,
  logLevel: 'warn',
  plugins: [
    {
      // This mode's files from the last build go before it writes (a reference the skill no longer has, say).
      name: 'tinyoffice-cli-clean',
      apply: 'build',
      buildStart() {
        for (const f of mode === 'api' ? ['api.js'] : ['tinyoffice.js', 'skill']) rmSync(resolve(DIST, f), { recursive: true, force: true });
      },
    },
    ...(mode === 'api' ? [noEditors] : [skill, noWords]),
  ],
  build: {
    target: 'node24',
    outDir: DIST,
    emptyOutDir: false,
    copyPublicDir: false,
    minify: false,
    ssr: mode === 'api' ? API : resolve(import.meta.dirname, 'packages/doc/tinyoffice.ts'),
    rollupOptions: {
      experimental: { attachDebugInfo: 'none' },
      external: mode === 'api' ? [] : [API],
      output: { entryFileNames: mode === 'api' ? 'api.js' : 'tinyoffice.js', codeSplitting: false, paths: { [API]: './api.js' } },
    },
  },
  // The packages' production builds (Lit's, for one, warns of its development build on every run otherwise).
  ssr: { noExternal: true, target: 'node', resolve: { conditions: ['node', 'production', 'import', 'module', 'default'] } },
}));
