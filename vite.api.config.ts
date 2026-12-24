/**
 * Builds src/api.ts as an ES module the site serves at /api.js. It runs after the site's build and shares no file with it.
 * /api.js holds what an import runs at once. One file under /api/ holds the rest (the apps' definitions, the lint, the
 * examples), fetched when first asked for.
 *
 * What only a page uses is left out as an external import (PAGE_ONLY). A definition reaches its editor through a lazy
 * import that a program never calls.
 */
import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { ftlBare } from './scripts/ftl-plugin.ts';

/**
 * What only a page uses: each app's editor and commands, the kit's elements, and the languages other than English.
 */
const PAGE_ONLY = /\/src\/(apps\/[^/]+\/(editor|commands)\.ts|kit\/ui\/[^/]+\.ts|i18n\/(?!en\.)[^/]+\.ftl(\?raw)?)$/;

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [ftlBare()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: false,
    copyPublicDir: false,
    minify: true,
    lib: { entry: resolve(import.meta.dirname, 'src/api.ts'), formats: ['es'], fileName: () => 'api.js' },
    rollupOptions: {
      // Without the "//#region <path>" notes, which name paths on the building machine, a build is the same bytes
      // wherever it is made (scripts/reproducible.ts).
      experimental: { attachDebugInfo: 'none' },
      // Lets the entry export what its lazy part shares with it, instead of a third file.
      preserveEntrySignatures: 'allow-extension',
      external: (id: string) => PAGE_ONLY.test(id.replaceAll('\\', '/')),
      // Some lazy imports are of modules the entry already holds. That is intended, so no warning.
      checks: { ineffectiveDynamicImport: false },
      output: {
        chunkFileNames: 'api/[name]-[hash].js',
        // A library build keeps its whitespace without this.
        minify: true,
        // Two files: what the entry runs at once, and everything else.
        codeSplitting: {
          groups: [
            { name: 'api', tags: ['$initial'], priority: 2 },
            { name: 'parts', priority: 1 },
          ],
        },
      },
    },
  },
});
