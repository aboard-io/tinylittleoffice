import { defineConfig, loadEnv, type Plugin } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ftlBare } from './scripts/ftl-plugin.ts';
import { fillHeaders, headersFor, inlineScripts, scriptHash } from './scripts/headers.ts';
import { forHost, hostOf } from './scripts/mirror.ts';
import { listed, writePages } from './scripts/seo.ts';
import { writeWorker } from './scripts/sw-manifest.ts';
import { gitFacts, versionJson, versionOf } from './scripts/version.ts';
import type { AppDef } from './src/kit/core/app.ts';

/**
 * Imports a source module under node at the end of the build: the registry and the page scripts, which have no DOM.
 * The path is computed so that the config's bundler does not follow the apps into their editors and stylesheets.
 */
const fromSource = <T>(path: string): Promise<T> => import(pathToFileURL(resolve(import.meta.dirname, path)).href) as Promise<T>;

/**
 * What runs after the bundler, in dist/:
 *
 * - the pages: one per app and the embed page, with their tags, first text and JSON-LD, and the sitemap and
 *   robots.txt (scripts/seo.ts)
 * - _headers, with the hashes of the page scripts and the allowed hosts put in the Content-Security-Policy
 *   (scripts/headers.ts)
 * - sw.js, with its list of files and its cache's name (scripts/sw-manifest.ts)
 * - for a host other than Cloudflare, such as the mirror on GitHub Pages, the manifest's id and each page's policy in
 *   a <meta> (scripts/mirror.ts)
 * - version.json: the commit, its tag and date, and the hashes (scripts/version.ts)
 * - for agents, /.well-known/llms.txt, a copy of /llms.txt, and /examples/<app>.json, each app's examples
 */
function afterBuild(host: ReturnType<typeof hostOf>): Plugin {
  return {
    name: 'tinyoffice-after-build',
    apply: 'build',
    async closeBundle() {
      const { apps } = await fromSource<{ apps(): AppDef[] }>('src/kit/core/apps.ts');
      const { pageScripts } = await fromSource<{ pageScripts(): string[] }>('src/kit/draw/page.ts');
      const dist = resolve(import.meta.dirname, 'dist');
      const facts = gitFacts(import.meta.dirname);
      writePages(dist, { site: host.site, apps: await listed(apps()), built: facts.built });
      // The hashes for the policy: the apps' page scripts and the inline scripts in the built pages (the theme
      // script, which is the same on each).
      const inline = inlineScripts(readFileSync(resolve(dist, 'index.html'), 'utf8'));
      const hashes = [...new Set([...pageScripts(), ...inline].map(scriptHash))];
      writeFileSync(resolve(dist, '_headers'), fillHeaders(readFileSync(resolve(dist, '_headers'), 'utf8'), { scripts: hashes, tinier: host.tinier }));
      // Before the worker's list is hashed from the pages.
      forHost(dist, host);
      writeWorker(
        dist,
        apps().map((a) => a.id),
      );
      // Static files, for an agent that can only fetch: the short guide at a second address where some look for it,
      // and each app's examples (written by scripts/make-skill.ts).
      mkdirSync(resolve(dist, '.well-known'), { recursive: true });
      copyFileSync(resolve(dist, 'llms.txt'), resolve(dist, '.well-known', 'llms.txt'));
      mkdirSync(resolve(dist, 'examples'), { recursive: true });
      for (const app of apps()) copyFileSync(resolve(import.meta.dirname, 'packages/doc/examples', `${app.id}.json`), resolve(dist, 'examples', `${app.id}.json`));
      writeFileSync(resolve(dist, 'version.json'), versionJson(versionOf(facts, hashes)));
    },
  };
}

/**
 * Which file of the build a module goes in. An app's templates are `templates-<app>` and a language other than
 * English is `lang-<code>`, each fetched when needed. All other modules (the kit, the editors, the views, English,
 * the icons, the emoji and the math) are in `app`, the one file that the pages name. The service worker is its own
 * entry, dist/sw.js.
 */
export function fileOf(id: string): string {
  const path = id.replaceAll('\\', '/');
  const tpl = /\/src\/apps\/([^/]+)\/templates\.ts$/.exec(path);
  if (tpl) return `templates-${tpl[1]}`;
  const lang = /\/src\/i18n\/([^/]+)\.ftl(\?raw)?$/.exec(path);
  if (lang && lang[1] !== 'en') return `lang-${lang[1]}`;
  const pkg = /\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path);
  if (pkg && MAP.has(pkg[1])) return 'map';
  // The bundler's runtime, a virtual module, is in the app file too, so that it does not become a third file.
  return /\/src\/sw\.ts$/.test(path) ? 'sw' : 'app';
}

/**
 * The map's packages: maplibre-gl and its dependencies, from the lockfile. Only the Trip Planner needs them, so they
 * are one file fetched with the first map. Its worker is another (?worker&url).
 */
const MAP = ((): Set<string> => {
  const lock = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package-lock.json'), 'utf8')) as { packages: Record<string, { dependencies?: Record<string, string> }> };
  const out = new Set<string>();
  const walk = (name: string) => {
    if (out.has(name)) return;
    out.add(name);
    for (const dep of Object.keys(lock.packages[`node_modules/${name}`]?.dependencies ?? {})) walk(dep);
  };
  walk('maplibre-gl');
  return out;
})();

/** Makes `npm run preview` send the cache headers from dist/_headers (scripts/headers.ts), so that the smoke tests see the same caching as on the site. */
const previewCache = (): Plugin => ({
  name: 'tinyoffice-preview-cache',
  configurePreviewServer(server) {
    const file = resolve(import.meta.dirname, 'dist', '_headers');
    const rules = existsSync(file) ? readFileSync(file, 'utf8') : '';
    server.middlewares.use((req, res, next) => {
      const cache = headersFor(rules, new URL(req.url ?? '/', 'http://x').pathname)['Cache-Control'];
      if (cache) {
        // The static server sets its own Cache-Control when it writes the head, so the build's is set last.
        const writeHead = res.writeHead.bind(res) as (...a: unknown[]) => typeof res;
        res.writeHead = ((code: number, ...rest: unknown[]) => {
          const headers = rest.find((r): r is Record<string, unknown> => !!r && typeof r === 'object');
          if (headers) headers['Cache-Control'] = cache;
          else res.setHeader('Cache-Control', cache);
          return writeHead(code, ...rest);
        }) as typeof res.writeHead;
      }
      next();
    });
  },
});

export default defineConfig(({ mode }) => ({
  base: './',
  server: {
    // A development machine's name. VITE_ALLOWED_HOSTS adds more (comma-separated).
    allowedHosts: [
      'pefdev.exe.xyz',
      ...(loadEnv(mode, import.meta.dirname)
        .VITE_ALLOWED_HOSTS?.split(',')
        .filter(Boolean) ?? []),
    ],
    // The shortener on this machine (npm run tinier:dev), under the dev server's address.
    proxy: {
      '/tinier/': { target: 'http://127.0.0.1:8787', rewrite: (p) => p.slice('/tinier'.length) },
      // The site's Worker on this machine (npm run site:dev), for the preview cards (backends/cards/site.ts).
      '/card': { target: 'http://127.0.0.1:8789' },
    },
  },
  plugins: [ftlBare(), afterBuild(hostOf(loadEnv(mode, import.meta.dirname))), previewCache()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    // One stylesheet for the one app file.
    cssCodeSplit: false,
    // The lazy files import only from the app file, so there is nothing to preload.
    modulePreload: false,
    // The app file is large on purpose. budgets.json limits it.
    chunkSizeWarningLimit: 4096,
    // /api.js is a separate build after this one (vite.api.config.ts).
    rollupOptions: {
      input: { app: resolve(import.meta.dirname, 'index.html'), sw: resolve(import.meta.dirname, 'src/sw.ts') },
      // Some lazy imports are of modules in the app file. That is intended, so no warning.
      checks: { ineffectiveDynamicImport: false },
      output: {
        // The worker is at the site's root, so that its scope is the whole site, under a name that does not change.
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
        chunkFileNames: (chunk) => `assets/${chunk.facadeModuleId ? fileOf(chunk.facadeModuleId) : chunk.name}-[hash].js`,
        assetFileNames: (asset) => (asset.names.some((n) => n.endsWith('.css')) ? 'assets/app-[hash][extname]' : 'assets/[name]-[hash][extname]'),
        // One group for the app file, so that only the templates, the languages and the map are split off. The map
        // has no group of its own, because the bundler's runtime, shared by two groups, would then go in a third file
        // that every page fetches.
        codeSplitting: { groups: [{ name: 'app', test: (id: string) => fileOf(id) === 'app' }] },
      },
    },
  },
}));
