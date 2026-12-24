/**
 * The Storybook (docs/library.md, The Storybook): every element and editor on a page that is not the site. The stories are
 * in stories/. It has its own Vite config, so that none of the site's build runs.
 */
import type { StorybookConfig } from '@storybook/web-components-vite';

const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.ts'],
  framework: { name: '@storybook/web-components-vite', options: { builder: { viteConfigPath: '.storybook/vite.config.ts' } } },
  // editors.css names its fonts at /fonts/…, as the site serves them.
  staticDirs: [{ from: '../public/fonts', to: '/fonts' }],
  core: { disableTelemetry: true },
};
export default config;
