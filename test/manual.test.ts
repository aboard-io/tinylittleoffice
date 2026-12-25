// What is this? opens a deck kept in the tree (src/kit/ui/manual.tlo), which the build compiles into a link.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { manualHash } from '../src/kit/ui/manual.ts';
import { parseHash } from '../src/kit/core/route.ts';
import { decodeDoc } from '../src/kit/core/codec.ts';
import { appOf } from '../src/kit/core/apps.ts';
import { appInHead } from '../src/kit/core/plain.ts';

test('What is this? opens the deck in src/kit/ui/manual.tlo with its title', () => {
  const file = readFileSync(join(import.meta.dirname, '../src/kit/ui/manual.tlo'), 'utf8');
  const [app, text] = appInHead(file);
  expect(app).toBe('deck');
  const route = parseHash(manualHash());
  expect(route.app).toBe('deck');
  expect(route.view).toBe('');
  expect(decodeDoc(route.payload)).toBe(text);
  const def = appOf('deck')!;
  expect(def.title(text)).toBe('Introducing Tiny Little Office');
  // Slides on what it is, how it is made, each app and the languages, and the QR code at the end.
  expect(def.view(text, { still: true }).length).toBeGreaterThan(12);
  // The link is built once and is the same each time.
  expect(manualHash()).toBe(manualHash());
});
