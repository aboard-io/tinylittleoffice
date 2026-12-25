// public/tinyoffice.js, which makes plain links and embed code in a page's own JavaScript. The shell must read them.
import { test, expect } from 'vitest';
import { embed, link } from '../public/tinyoffice.js';
import { readPlain } from '../src/kit/core/plain.ts';

const known = (id: string) => ['sheet', 'deck', 'write'].includes(id);

test('link() writes a plain link that the shell reads', () => {
  const url = link({ app: 'sheet', title: 'Sales & costs', doc: 'Q | Sales\n--- | ---\nQ1 | 120\n', base: 'https://tinylittleoffice.com' });
  expect(url.startsWith('https://tinylittleoffice.com/sheet/#title=Sales+%26+costs&doc=')).toBe(true);
  expect(readPlain(url.slice(url.indexOf('#')), 'sheet', known)).toEqual({ app: 'sheet', text: 'Q | Sales\n--- | ---\nQ1 | 120\n', view: '', title: 'Sales & costs' });
});

test('embed() writes a frame of the embed page with the app and the embed view', () => {
  const code = embed({ app: 'deck', title: 'Hi "there"', doc: '## Hello {.title}\n', base: 'https://tinylittleoffice.com/' });
  expect(code).toContain('loading="lazy"');
  expect(code).toContain('referrerpolicy="no-referrer"');
  expect(code).toContain('title="Hi &quot;there&quot;"');
  const src = /src="([^"]+)"/.exec(code)![1].replace(/&amp;/g, '&');
  expect(src.startsWith('https://tinylittleoffice.com/embed/#app=deck')).toBe(true);
  expect(readPlain(src.slice(src.indexOf('#')), 'embed', known)).toEqual({ app: 'deck', text: '## Hello {.title}\n', view: 'embed', title: 'Hi "there"' });
});
