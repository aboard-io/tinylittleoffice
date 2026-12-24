/**
 * The Storybook's Vite. It reads the language files as the library's editors do, with the Board's words (`library: true`),
 * and leaves out the rest of vite.config.ts, which writes the site's pages, headers and worker.
 */
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { ftlBare } from '../scripts/ftl-plugin.ts';
import { gitFacts, versionJson, versionOf } from '../scripts/version.ts';

const ROOT = resolve(import.meta.dirname, '..');

/** Serves and builds /version.json, which the home page's foot and About read (kit/core/version.ts). */
const version = (): Plugin => {
  const body = () => versionJson(versionOf(gitFacts(ROOT), []));
  return {
    name: 'storybook-version',
    configureServer: (server) => void server.middlewares.use('/version.json', (_req, res) => (res.setHeader('Content-Type', 'application/json'), res.end(body()))),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: body() });
    },
  };
};

export default defineConfig(({ mode }) => ({
  plugins: [ftlBare({ library: true }), version()],
  // Of the site's public/, only the fonts are served (main.ts staticDirs).
  publicDir: false,
  server: {
    allowedHosts: ['pefdev.exe.xyz', ...(loadEnv(mode, process.cwd()).VITE_ALLOWED_HOSTS?.split(',').filter(Boolean) ?? [])],
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 8192 },
}));
