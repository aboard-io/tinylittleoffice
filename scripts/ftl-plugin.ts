/**
 * Puts the .ftl files into a build without their comments, which are for translators and the checks
 * (scripts/i18n-extract.ts). It also leaves out the messages of the library's own apps (`LIBRARY_APPS`), unless
 * `library` is true: only the library's editors build (vite.lib.config.ts) and the Storybook draw those apps.
 */
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Apps under src/apps/ that the site does not list (docs/library.md, The library's own apps). */
export const LIBRARY_APPS = ['board'];

/** A message of one of those apps: its id begins with the app's. */
const libraryOnly = new RegExp(`^(${LIBRARY_APPS.join('|')})-`);

/** A file's text without comments and blank lines, and without the library's apps' messages unless `library`. */
export const bare = (source: string, library = true): string => {
  let dropping = false;
  return (
    source
      .split('\n')
      .filter((l) => !l.startsWith('#'))
      .filter((l) => {
        // A message is its id's line and the indented lines after it.
        if (!/^\s/.test(l)) dropping = !library && libraryOnly.test(l);
        return !dropping;
      })
      .join('\n')
      .replace(/\n{2,}/g, '\n')
      .trim() + '\n'
  );
};

export const ftlBare = ({ library = false }: { library?: boolean } = {}): Plugin => ({
  name: 'tinyoffice-ftl-bare',
  apply: 'build',
  enforce: 'pre',
  load(id) {
    const path = /^(.*\/src\/i18n\/[^/]+\.ftl)\?raw$/.exec(id.replaceAll('\\', '/'))?.[1];
    return path ? `export default ${JSON.stringify(bare(readFileSync(path, 'utf8'), library))};` : undefined;
  },
});
