// A document as JSON (src/doc/json.ts, toJson and fromJson in src/api.ts): the kernel's own document, checked against
// the schema generated from its types (scripts/schema.ts, packages/doc/schema/tlo.schema.json).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { fromJson, parse, toJson, write } from '../../src/api.ts';
import { apps } from '../../src/kit/core/apps.ts';
import { schemaOf } from '../../scripts/schema.ts';

const ROOT = join(import.meta.dirname, '../..');

test('all templates go to JSON and back to the same text', async () => {
  let n = 0;
  for (const app of apps())
    for (const tpl of await app.templates()) {
      const json = toJson(tpl.doc);
      expect(JSON.parse(json), `${app.id}/${tpl.id}`).toStrictEqual(JSON.parse(JSON.stringify(parse(tpl.doc))));
      expect(fromJson(json), `${app.id}/${tpl.id}`).toBe(write(parse(tpl.doc)));
      n++;
    }
  expect(n).toBeGreaterThan(40);
});

test("spaces at a line's end, line breaks and empty paragraphs are kept", () => {
  for (const text of ['Ends with a space\\ \n', 'One\nTwo\n', 'Above\n\n<br>\n\nBelow\n', '- [ ] Milk \\ \n  - [x] Eggs\n', 'A | B:money(€)\n--- | ---\n\\ x | =A1\n'])
    expect(fromJson(toJson(text))).toBe(write(parse(text)));
});

test('code is a run with c, and comes back as backticks', () => {
  const text = 'Run **`npx tlo`** now\n';
  expect(JSON.parse(toJson(text)).blocks[0].runs).toStrictEqual([{ t: 'Run ' }, { t: 'npx tlo', b: true, c: true }, { t: ' now' }]);
  expect(fromJson(toJson(text))).toBe(text);
});

test('the JSON has a fixed order of keys and an indent of two spaces', () => {
  const json = toJson('---\ntitle: T\nby: B\n---\n# Hi {#top .big z=1 a=2}\n\n- [x] **Done**\n');
  expect(json).toBe(
    JSON.stringify(
      {
        head: { title: 'T', by: 'B' },
        blocks: [
          { k: 'h', level: 1, runs: [{ t: 'Hi' }], a: { id: 'top', cls: ['big'], kv: { z: '1', a: '2' } } },
          { k: 'li', depth: 0, done: true, runs: [{ t: 'Done', b: true }] },
        ],
      },
      null,
      2,
    ) + '\n',
  );
  expect(toJson(fromJson(json))).toBe(json);
});

test('a document that does not fit the schema throws an error that names the place', () => {
  const bad = (doc: unknown) => () => fromJson(JSON.stringify(doc));
  expect(bad({ head: {} })).toThrow(/\bblocks\b.*missing|missing.*\bblocks\b/);
  expect(bad({ head: {}, blocks: [{ k: 'p' }] })).toThrow(/blocks\[0\]\.runs/);
  expect(bad({ head: {}, blocks: [{ k: 'p', runs: [{ b: true }] }] })).toThrow(/blocks\[0\]\.runs\[0\]\.t/);
  expect(bad({ head: {}, blocks: [{ k: 'h', level: 7, runs: [] }] })).toThrow(/blocks\[0\]\.level/);
  expect(bad({ head: {}, blocks: [{ k: 'shape', runs: [] }] })).toThrow(/blocks\[0\]\.k/);
  expect(bad({ head: { title: 3 }, blocks: [] })).toThrow(/head\.title/);
  expect(bad({ head: {}, blocks: [{}] })).toThrow(/blocks\[0\]\.k is missing, not one of "h", "p"/);
  // A name that all objects inherit is a field like any other: accepted where any name is, and refused elsewhere.
  expect(fromJson('{"head":{"constructor":"x"},"blocks":[]}')).toBe('---\nconstructor: x\n---\n');
  expect(bad({ head: {}, blocks: [], constructor: 1 })).toThrow(/constructor is not a field of a document/);
  expect(() => fromJson('{"head":{"__proto__":"x"},"blocks":[]}')).toThrow(/__proto__ is not a field/);
  expect(bad({ head: {}, blocks: [{ k: 'hr', colour: 'red' }] })).toThrow(/blocks\[0\]\.colour/);
  expect(bad({ head: {}, blocks: [{ k: 'table', cols: [{ name: 'A', type: 'colour' }], rows: [] }] })).toThrow(/blocks\[0\]\.cols\[0\]\.type/);
  expect(() => fromJson('{ not json')).toThrow(/JSON/);
  expect(() => fromJson('[]')).toThrow();
});

test('the schema in the repository is what the script writes', () => {
  const committed = readFileSync(join(ROOT, 'packages/doc/schema/tlo.schema.json'), 'utf8');
  expect(committed).toBe(schemaOf(readFileSync(join(ROOT, 'src/doc/model.ts'), 'utf8')));
  const schema = JSON.parse(committed);
  expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
  expect(Object.keys(schema.$defs).sort()).toStrictEqual(['Attrs', 'Block', 'ColType', 'Column', 'Dir', 'Doc', 'Head', 'Run']);
  expect(schema.$defs.Block.oneOf.map((b: { properties: { k: { const: string } } }) => b.properties.k.const)).toStrictEqual(['h', 'p', 'li', 'quote', 'hr', 'table', 'fence', 'edge']);
});

test('a new field in the model is a new property in the schema', () => {
  const model = readFileSync(join(ROOT, 'src/doc/model.ts'), 'utf8').replace('  fn?: string;\n', '  fn?: string;\n  /** Its colour. */\n  c?: string;\n');
  const schema = JSON.parse(schemaOf(model));
  expect(schema.$defs.Run.properties.c).toStrictEqual({ description: 'Its colour.', type: 'string' });
  expect(schema.$defs.Run.required).toStrictEqual(['t']);
});
