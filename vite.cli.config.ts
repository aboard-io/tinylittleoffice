/**
 * Builds the npm package's command line and API into packages/doc/dist, each one file with no dependencies. Node runs the
 * .ts sources in a checkout but does not strip types under node_modules. `npm run build:cli` makes both:
 *
 *   --mode api   api.js, from src/api.ts
 *   --mode cli   tinyoffice.js, which imports ./api.js, and skill/tinyoffice/, the agent skill that `npm run skill` wrote
 *
 * Neither empties the folder, because `npm run build:lib` (vite.lib.config.ts) writes there too.
 */
import { defineConfig, type Plugin } from 'vite';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const API = resolve(import.meta.dirname, 'src/api.ts');
const SKILL = resolve(import.meta.dirname, 'skill/tinyoffice');
const DIST = resolve(import.meta.dirname, 'packages/doc/dist');
/** The skill's files by their paths in its folder, without its template. */
const skillFiles = () => [
  'SKILL.md',
  ...readdirSync(resolve(SKILL, 'references'))
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => `references/${f}`),
];

const skill: Plugin = {
  name: 'skill',
  generateBundle() {
    for (const f of skillFiles()) this.emitFile({ type: 'asset', fileName: `skill/tinyoffice/${f}`, source: readFileSync(resolve(SKILL, f), 'utf8') });
  },
};

/** Leaves the site's messages out of tinyoffice.js: api.js has them, and the command line's own words are in its source. */
const noWords: Plugin = {
  name: 'tinyoffice-cli-no-words',
  enforce: 'pre',
  resolveId: (id) => (/\.ftl\?raw$/.test(id) ? '\0no-words' : undefined),
  load: (id) => (id === '\0no-words' ? "export default '';" : undefined),
};

/** Leaves out what only a browser loads: each app's editor and the trip's map. */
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
      // Removes this mode's files from the last build, such as a reference the skill no longer has.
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
  // Production builds of the packages: Lit's development build prints a warning on every run.
  ssr: { noExternal: true, target: 'node', resolve: { conditions: ['node', 'production', 'import', 'module', 'default'] } },
}));
