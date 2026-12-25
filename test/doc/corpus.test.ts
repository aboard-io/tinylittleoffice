// Each canonical document in corpus/ must be written back exactly as it was. They are the templates, the guide's and
// the skill's examples, and the apps' examples at the tag v0-before-rebuild, one file for each source. The corpus is
// frozen: add documents by hand, and do not rewrite it to match the code.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parse, write } from '../../src/doc/index.ts';
import { apps } from '../../src/kit/core/apps.ts';

const dir = join(import.meta.dirname, 'corpus');
const files = [...readdirSync(dir).filter((f) => f.endsWith('.json')), ...readdirSync(join(dir, 'apps')).map((f) => `apps/${f}`)];
const corpus = files.map((f) => ({ file: f, ...(JSON.parse(readFileSync(join(dir, f), 'utf8')) as { source: string; docs: { name: string; text: string }[] }) }));

test('the corpus has all its sources and dozens of documents', () => {
  expect(files.length).toBeGreaterThanOrEqual(20);
  expect(corpus.reduce((n, c) => n + c.docs.length, 0)).toBeGreaterThanOrEqual(80);
});

for (const { file, docs } of corpus)
  for (const { name, text } of docs)
    test(`${file} ${name}: write(parse(x)) === x`, () => {
      // TLO ends with one newline, which the template's text was trimmed of. Apart from that byte the text is
      // identical.
      const canon = text.endsWith('\n') ? text : text + '\n';
      expect(write(parse(text))).toBe(canon);
      // Reading what was written gives the same document.
      expect(parse(write(parse(text)))).toStrictEqual(parse(text));
    });

// The apps' current templates must be canonical too.
for (const app of apps())
  for (const tpl of await app.templates())
    test(`${app.id}/${tpl.id}: write(parse(x)) === x`, () => {
      expect(write(parse(tpl.doc))).toBe(tpl.doc);
      expect(parse(write(parse(tpl.doc)))).toStrictEqual(parse(tpl.doc));
    });
