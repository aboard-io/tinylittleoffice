// No development code is in the built site: the grammar and its generators (test/doc/tlo-grammar.ts), fast-check, the
// command registry's lints and table writer, the dictionary's training (scripts/dictionary.ts), and the lints and
// budgets (test/lints.ts, scripts/budgets.ts, scripts/generated.ts). It needs a build in dist/, and with none it has
// nothing to check.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const dist = join(import.meta.dirname, '../dist');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(js|html|css)$/.test(e.name) ? [join(dir, e.name)] : []));

/** Strings found only in the development tools. Names are minified, but strings are not. */
const DEV_ONLY = [
  'block      = paragraph | heading',
  'grammar: no rule',
  'Property failed after',
  'fast-check',
  'The rule is not met',
  'Dictionary today:',
  'commands:begin',
  'the words leave Tab, Alt+Up/Down and Mod+Enter',
  'drawer on a phone',
  'is run by no test',
  'an import cycle:',
  'over its budget of',
  'never edit it by hand',
];

test.skipIf(!existsSync(dist))("the built site holds nothing of the grammar, its generators, fast-check or the dictionary's training", () => {
  const found = files(dist).flatMap((f) => DEV_ONLY.filter((s) => readFileSync(f, 'utf8').includes(s)).map((s) => `${f.slice(dist.length + 1)}: ${s}`));
  expect(found).toStrictEqual([]);
});
