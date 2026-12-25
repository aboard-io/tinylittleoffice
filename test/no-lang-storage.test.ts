// The language is a parameter in the link and is not stored on the device, so no source file may name a storage key for
// it.
import { test, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));

test('src/ does not store the language on the device', () => {
  const hits = files('src').filter((f) => /\.(ts|js|css|html)$/.test(f) && readFileSync(f, 'utf8').includes('tinyoffice.lang'));
  expect(hits).toEqual([]);
});
