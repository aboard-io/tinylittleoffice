// The site's English is American: the messages in en.ftl and the sample content of all templates. Sample places are in
// New York, and times are in the reader's time zone.
import { test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { british } from './british.ts';

const root = join(import.meta.dirname, '..');
const apps = join(root, 'src', 'apps');

/** All template files: each app's templates.ts and templates.md. */
const templateFiles = readdirSync(apps).flatMap((id) =>
  ['templates.ts', 'templates.md']
    .map((f) => join(apps, id, f))
    .filter((p) => {
      try {
        readFileSync(p);
        return true;
      } catch {
        return false;
      }
    }),
);

test('the list finds British words and accepts American ones', () => {
  expect(british('A colour, the centre, organised, a postcode, nappies, 07700 900123, zone: Europe/London, £5', 'x')).toHaveLength(8);
  expect(british('A color, the center, organized, a ZIP code, diapers, (212) 555-0123, $5, a flat tangent, ticket, shopping', 'x')).toEqual([]);
});

test('en.ftl has no British spelling', () => {
  expect(british(readFileSync(join(root, 'src', 'i18n', 'en.ftl'), 'utf8'), 'en.ftl')).toEqual([]);
});

test('no template has British spelling, and no calendar or trip sets a time zone', () => {
  expect(templateFiles.length).toBeGreaterThanOrEqual(20);
  expect(templateFiles.flatMap((p) => british(readFileSync(p, 'utf8'), p.slice(root.length + 1)))).toEqual([]);
  for (const id of ['cal', 'trip']) expect(readFileSync(join(apps, id, 'templates.ts'), 'utf8'), id).not.toMatch(/^zone:/m);
});
