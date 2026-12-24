/**
 * The editors for a page that is not the site: the npm package serves this as `tinylittleoffice/editors`
 * (docs/library.md, Mount an editor). It holds every app's editor, `mount`, and the settings a page makes.
 *
 * It exports everything src/kit.ts does, because the package's "./kit" is this file at run time
 * (test/kit-entry.test.ts).
 */
import './editors.css';
import { KIT_COMMANDS } from './kit/core/keys.ts';

export * from './kit.ts';
export { apps } from './kit/core/apps.ts';
export { chosenLanguage, languages } from './kit/core/i18n.ts';
export { keepThemeAt } from './kit/ui/theme.ts';
export { keepSize, keepSizeAt, size } from './kit/ui/zoom.ts';

/** The site's page commands (undo, redo, print, share…), for a page that draws its own bar. */
export const pageCommands = KIT_COMMANDS;
