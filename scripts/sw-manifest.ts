/**
 * Writes the service worker's file list and cache name into dist/sw.js (vite.config.ts). The name is a hash of the
 * listed files, so a deploy that changes one gives a new worker, which deletes the old cache. The list:
 *
 *   - the home page and each app's, by address ("", "write/", …);
 *   - the app file and the stylesheet;
 *   - the manifest and the icons;
 *   - the Latin faces: Plex Sans and Serif, regular and semibold, and Plex Mono.
 *
 * The worker keeps templates, languages and other faces the first time a page asks for them.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The value of BUILD in src/sw.ts, which the build replaces. */
export const UNFILLED = '{"cache":"tlo-dev","files":[]}';

/** The faces kept at install. */
const LATIN_FACES = ['IBMPlexSans-Regular', 'IBMPlexSans-SemiBold', 'IBMPlexSerif-Regular', 'IBMPlexSerif-SemiBold', 'IBMPlexMono-Regular'].map((f) => `fonts/${f}.woff2`);

/** The files kept at install, relative to the site's root. */
function workerFiles(dist: string, appIds: string[]): string[] {
  const assets = readdirSync(join(dist, 'assets'))
    .filter((f) => /^app-[\w-]{8}\.(?:js|css)$/.test(f))
    .sort()
    .map((f) => `assets/${f}`);
  const icons = ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
  return ['', ...appIds.map((id) => `${id}/`), ...assets, 'manifest.webmanifest', ...icons, ...LATIN_FACES];
}

/** "tlo-" and the first twelve hex digits of a hash of the files' names and bytes. */
function cacheName(dist: string, files: string[]): string {
  const h = createHash('sha256');
  for (const f of files) h.update(`${f}\n`).update(readFileSync(join(dist, f === '' || f.endsWith('/') ? `${f}index.html` : f)));
  return `tlo-${h.digest('hex').slice(0, 12)}`;
}

/** The worker's code with its list filled in. Throws when the placeholder is missing. */
export function fill(code: string, build: { cache: string; files: string[] }): string {
  const at = code.search(/(['"`])\{"cache":"tlo-dev","files":\[\]\}\1/);
  if (at < 0) throw new Error('sw.js: the list to fill (BUILD in src/sw.ts) is not there');
  return code.slice(0, at) + JSON.stringify(JSON.stringify(build)) + code.slice(at + UNFILLED.length + 2);
}

/** Fills in dist/sw.js for this build. */
export function writeWorker(dist: string, appIds: string[]): { cache: string; files: string[] } {
  const files = workerFiles(dist, appIds);
  const build = { cache: cacheName(dist, files), files };
  const path = join(dist, 'sw.js');
  writeFileSync(path, fill(readFileSync(path, 'utf8'), build));
  return build;
}
