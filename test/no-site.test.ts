// No app makes a web page. A page with any HTML, style and script from a link, served from our own domain, could be
// used for phishing, and a sandbox does not prevent that. So a document cannot run code, and the site serves no script
// for such a frame.
import { test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { apps, appOf } from '../src/kit/core/apps.ts';

const file = (path: string) => new URL(`../${path}`, import.meta.url);

test('there are ten apps, and none makes a web page', () => {
  expect(apps().map((a) => a.id)).toHaveLength(10);
  expect(appOf('site')).toBeUndefined();
  expect(apps().some((a) => 'page' in a)).toBe(false);
  expect(existsSync(file('src/apps/site'))).toBe(false);
});

test('no frame script is built or allowed', () => {
  expect(existsSync(file('scripts/site-frame.ts'))).toBe(false);
  for (const f of ['vite.config.ts', 'vitest.config.ts', 'public/_headers', 'src/kit/core/shell.ts'])
    expect(readFileSync(file(f), 'utf8'), f).not.toMatch(/site-frame|siteFrame|to-display-site|allow-popups/);
});
