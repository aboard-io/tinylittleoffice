/**
 * Builds the npm package's library files into packages/doc/dist, from the same modules as the site (docs/library.md).
 * `npm run build:lib` runs every mode:
 *
 *   --mode doc          doc.js, the kernel (src/kernel.ts): one file, no DOM
 *   --mode commands     commands.js, the command registry (src/commands.ts): one file, no DOM, English only
 *   --mode board-model  board-model.js, the Board's model, which imports the kernel from ./doc.js
 *   --mode editors      editors.js and editors.css (src/editors.ts), which also serve `tinylittleoffice/kit`; board.js and
 *                       board.css (src/board.ts); editors/, the files a page fetches when needed; and fonts/
 *
 * board.js imports what it shares with editors.js from that file, so a page has one Lit and one registry.
 * No mode empties the folder, because vite.cli.config.ts writes there too. The site's stylesheet names its fonts at
 * /fonts/…, which becomes ./fonts/… here. Their license must be copied with them (OFL).
 */
import { defineConfig } from 'vite';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { ftlBare } from './scripts/ftl-plugin.ts';
import { fileOf } from './vite.config.ts';

const DIST = resolve(import.meta.dirname, 'packages/doc/dist');
/** The site's fonts, served at /fonts/…. */
const FONTS = resolve(import.meta.dirname, 'public/fonts');
/** The kernel, which board-model.js imports from doc.js. */
const KERNEL = resolve(import.meta.dirname, 'src/doc/index.ts');
/** The Board's modules, which stay out of editors.js. */
const OWN_ENTRY = /\/src\/(board\.ts|apps\/board\/)/;

/**
 * The modules src/editors.ts reaches, collected before the files are made. Only these go in editors.js. What the Board
 * alone reaches, such as an icon no other app draws, goes in board.js.
 */
const reached = new Set<string>();
const reach = (): Plugin => ({
  name: 'tinyoffice-lib-reach',
  apply: 'build',
  buildEnd() {
    reached.clear();
    const walk = (id: string) => {
      if (reached.has(id) || OWN_ENTRY.test(id.replaceAll('\\', '/'))) return;
      reached.add(id);
      const info = this.getModuleInfo(id);
      for (const next of [...(info?.importedIds ?? []), ...(info?.dynamicallyImportedIds ?? [])]) walk(next);
    };
    walk(resolve(import.meta.dirname, 'src/editors.ts'));
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  logLevel: 'warn',
  plugins: [
    {
      // Replaces the other languages in commands.js with a module that throws. kit/core/i18n.ts treats that as a
      // language that could not be fetched, and stays in English.
      name: 'tinyoffice-lib-english-only',
      apply: 'build',
      enforce: 'pre',
      resolveId: (id: string) => (mode === 'commands' && /\/i18n\/(?!en\.)[^/]+\.ftl\?raw$/.test(id) ? '\0english-only' : undefined),
      load: (id: string) => (id === '\0english-only' ? "export default (() => {\n  throw new Error('commands.js carries English alone');\n})();" : undefined),
    },
    // Only the editors' build includes the words of the library's own apps (scripts/ftl-plugin.ts).
    ftlBare({ library: mode === 'editors' }),
    ...(mode === 'editors' ? [reach()] : []),
    {
      // Removes only this mode's files from the last build.
      name: 'tinyoffice-lib-clean',
      apply: 'build',
      buildStart() {
        if (mode !== 'editors') rmSync(resolve(DIST, `${mode}.js`), { force: true });
        else for (const f of ['editors.js', 'editors.css', 'board.js', 'board.css', 'editors', 'fonts']) rmSync(resolve(DIST, f), { recursive: true, force: true });
      },
    },
    {
      // Copies the fonts editors.css names, and makes their addresses relative.
      name: 'tinyoffice-lib-fonts',
      apply: 'build',
      writeBundle() {
        if (mode !== 'editors') return;
        const sheet = resolve(DIST, 'editors.css');
        const css = readFileSync(sheet, 'utf8');
        const faces = new Set([...css.matchAll(/url\(['"]?\/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]));
        if (!faces.size) throw new Error('editors.css names no face at /fonts/');
        for (const f of [...faces, 'LICENSE.txt']) cpSync(resolve(FONTS, f), resolve(DIST, 'fonts', f));
        writeFileSync(sheet, css.replace(/url\((['"]?)\/fonts\//g, 'url($1./fonts/'));
      },
    },
  ],
  build: {
    outDir: DIST,
    emptyOutDir: false,
    copyPublicDir: false,
    ...(mode !== 'editors'
      ? {
          target: 'node24',
          minify: false,
          ssr: resolve(import.meta.dirname, { doc: 'src/kernel.ts', commands: 'src/commands.ts', 'board-model': 'src/apps/board/model.ts' }[mode] ?? 'src/kernel.ts'),
          rollupOptions: {
            // No "//#region <path>" notes, which name paths on the building machine.
            experimental: { attachDebugInfo: 'none' as const },
            // The Board's model imports the kernel from doc.js.
            ...(mode === 'board-model' ? { external: (id: string) => id === KERNEL || id === './doc.js' } : {}),
            output: { entryFileNames: `${mode}.js`, codeSplitting: false, ...(mode === 'board-model' ? { paths: (id: string) => (id === KERNEL ? './doc.js' : id) } : {}) },
          },
        }
      : {
          target: 'es2022',
          // Puts the map's worker with the lazy files.
          assetsDir: 'editors',
          // One stylesheet for each entry: editors.css and board.css.
          cssCodeSplit: true,
          // The lazy files import only from editors.js, so there is nothing to preload.
          modulePreload: false,
          chunkSizeWarningLimit: 4096,
          lib: {
            entry: { editors: resolve(import.meta.dirname, 'src/editors.ts'), board: resolve(import.meta.dirname, 'src/board.ts') },
            formats: ['es' as const],
            fileName: (_format: string, name: string) => `${name}.js`,
          },
          rollupOptions: {
            experimental: { attachDebugInfo: 'none' as const },
            // Lets the entry export what its lazy files share with it, instead of a third file.
            preserveEntrySignatures: 'allow-extension' as const,
            checks: { ineffectiveDynamicImport: false },
            // Left unresolved for tinyoffice-lib-fonts, above.
            external: [/^\/fonts\//],
            output: {
              minify: true,
              chunkFileNames: (chunk: { facadeModuleId: string | null; name: string }) => `editors/${chunk.facadeModuleId ? fileOf(chunk.facadeModuleId) : chunk.name}-[hash].js`,
              assetFileNames: (asset: { names: string[] }) => (asset.names.some((n) => n.endsWith('.css')) ? '[name][extname]' : 'editors/[name]-[hash][extname]'),
              // Every module the site puts in its app file goes in editors.js, except the Board's. Only the templates,
              // the languages and the map are split off (vite.config.ts says why the map is in no group).
              codeSplitting: { groups: [{ name: 'editors', test: (id: string) => fileOf(id) === 'app' && (reached.has(id) || !id.startsWith('/')) }] },
            },
          },
        }),
  },
  // Removes the branches of commands.js that ask about a page, so it names no browser global (test/package.test.ts).
  // Node has a `navigator`, so without this keysText would depend on the machine.
  ...(mode === 'commands' ? { define: { navigator: 'undefined', document: 'undefined' } } : {}),
  // Production builds of the packages: Lit's development build prints a warning on every run.
  ssr: { noExternal: true, target: 'node' as const, resolve: { conditions: ['node', 'production', 'import', 'module', 'default'] } },
}));
