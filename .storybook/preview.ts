/**
 * What every story shares: the editors set up as a page that is not the site sets them up, with links that open on
 * tinylittleoffice.com. The toolbar changes the theme and the language. A story of the site's own page (stories/site/)
 * sets `parameters.page` to have the site's page.css as well.
 */
import type { Decorator, Loader, Preview } from '@storybook/web-components-vite';
import { languages, setLanguage, setTheme, setup, type Theme } from '../src/editors.ts';
import { host, siteHost } from '../src/kit/core/host.ts';
import { languageName } from '../src/kit/core/i18n.ts';
import pageCss from '../src/styles/page.css?inline';
import './preview.css';

Object.assign(
  host,
  siteHost(() => 'https://tinylittleoffice.com/'),
);

/**
 * The site's page.css, on only while a story asks for it. It must come after the editors' sheet, so that its rules come
 * last in each layer, as in src/styles.css.
 */
const page = Object.assign(document.createElement('style'), { id: 'sb-page-css', textContent: `@layer tokens, kit, apps, responsive, a11y;\n${pageCss}` });

const ready: Loader = async ({ globals }) => {
  await setup();
  const lang = globals.lang === 'auto' ? null : (globals.lang as string);
  await setLanguage(lang);
  return {};
};

const ground: Decorator = (story, { globals, parameters }) => {
  setTheme((globals.theme as Theme) ?? 'auto');
  if (parameters.page && !page.isConnected) document.head.append(page);
  page.media = parameters.page ? 'all' : 'not all';
  return story();
};

const preview: Preview = {
  loaders: [ready],
  decorators: [ground],
  globalTypes: {
    theme: {
      description: 'The kit’s theme (setTheme)',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'auto', title: 'Match the device' },
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
    lang: {
      description: 'The language the kit speaks (setLanguage)',
      toolbar: {
        title: 'Language',
        icon: 'globe',
        items: [{ value: 'auto', title: 'The browser’s' }, ...languages().map((code) => ({ value: code, title: languageName(code) }))],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'auto', lang: 'en' },
  parameters: {
    layout: 'padded',
    controls: { expanded: true },
    // Storybook's backgrounds would hide the theme's.
    backgrounds: { disable: true },
    options: {
      storySort: { order: ['Foundations', 'Kit', ['Core', 'UI', 'Data', 'Text', 'Draw'], 'Apps', 'Site'] },
    },
  },
};
export default preview;
