// All templates of all apps parse, and none shows an attribute mark as text. "{.right}" at the end of a line inside a
// paragraph is not the block's attribute, which must be at the block's end, so it would be drawn as typed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { apps } from '../src/kit/core/apps.ts';
import { parse } from '../src/doc/index.ts';

const MARK = /\{[.#][\w-]+\}/;

const wordsOf = (doc: ReturnType<typeof parse>): string[] => {
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(walk);
    const o = x as Record<string, unknown>;
    if (typeof o.t === 'string') out.push(o.t);
    for (const k of Object.keys(o)) if (k !== 't') walk(o[k]);
  };
  walk(doc.blocks);
  return out;
};

test('no template shows an attribute mark as text', async () => {
  const shown: string[] = [];
  for (const app of apps()) {
    for (const tpl of await app.templates()) {
      const doc = parse(tpl.doc);
      for (const w of wordsOf(doc)) if (MARK.test(w)) shown.push(`${app.id}/${tpl.id}: ${w.slice(0, 60)}`);
    }
  }
  expect(shown).toEqual([]);
});

// An app's templates are a separate file, loaded when they are needed, so that the registry that the home page imports
// stays small.
test("an app's definition imports its templates only when asked", async () => {
  for (const app of apps()) {
    const def = readFileSync(join(import.meta.dirname, '../src/apps', app.id, 'def.ts'), 'utf8');
    expect(def, app.id).not.toMatch(/^import [^;]*from '\.\/templates\.ts'/m);
    expect(def, app.id).toContain("import('./templates.ts')");
    const asked = app.templates();
    expect(asked, app.id).toBeInstanceOf(Promise);
    expect((await asked).length, app.id).toBeGreaterThan(0);
  }
});
