// The messages about privacy must be true. The browser's history keeps the links that were opened, and a link contains
// the document, so no message may say that nothing is left behind, and the messages that explain this must stay.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flatMessages } from '../scripts/ftl.ts';

const source = readFileSync(join(import.meta.dirname, '..', 'src', 'i18n', 'en.ftl'), 'utf8');

test("no message promises what the browser's history makes untrue", () => {
  expect(source).not.toMatch(/no trace/i);
  expect(source).not.toMatch(/nothing is kept/i);
  // A short link cannot be deleted or recalled, so no message may offer that.
  expect(source).not.toMatch(/Anyone who has it will find nothing|Forget this short link/i);
  // Documents do not load pictures from the web. Only the map makes requests on its own.
  expect(source).not.toMatch(/picture service|trusted list/i);
});

test('the messages that explain it are there', () => {
  const keys = Object.values(flatMessages(source, 'en'));
  expect(keys).toContain('Your browser’s history');
  expect(keys).toContain('Every document you open, in full, unless it has a password.');
  // The Share dialog says that a short link cannot be recalled.
  expect(keys).toContain('A short link can’t be edited or deleted. It expires automatically.');
  // The menu's switch says what turning it off does.
  expect(keys).toContain('Turn off to remove all files and settings.');
  expect(keys).toContain('Save in browser and leave');
});
