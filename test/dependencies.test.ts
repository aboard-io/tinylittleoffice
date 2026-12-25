// docs/dependencies.md, written by scripts/dependencies.ts from package.json, the lockfile and
// scripts/dependencies.json. test/lints.test.ts checks that it is up to date.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { measure, packageOf, sizesIn } from '../scripts/dependencies.ts';

const doc = () => readFileSync(new URL('../docs/dependencies.md', import.meta.url), 'utf8');

test('each dependency names the native API it is used in place of', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as Record<string, Record<string, string>>;
  const why = JSON.parse(readFileSync(new URL('../scripts/dependencies.json', import.meta.url), 'utf8')) as Record<string, string>;
  expect(Object.keys(why).sort()).toEqual([...Object.keys(pkg.dependencies!), ...Object.keys(pkg.devDependencies!)].sort());
  for (const line of Object.values(why)) expect(line.length).toBeGreaterThan(40);
});

test('a module counts for the package it came from, the innermost if nested', () => {
  expect(packageOf('/w/node_modules/lit-html/lit-html.js')).toBe('lit-html');
  expect(packageOf('/w/node_modules/@lit/reactive-element/css-tag.js')).toBe('@lit/reactive-element');
  expect(packageOf('/w/node_modules/d3-sankey/node_modules/d3-array/src/max.js')).toBe('d3-array');
  expect(packageOf('/w/src/kit/draw/chart.ts')).toBeNull();
});

test("a chunk's bytes are divided among its modules by their rendered size", () => {
  const sizes = measure([
    { code: 'x'.repeat(100), modules: { '/n/node_modules/a/i.js': { renderedLength: 30 }, '/n/node_modules/b/i.js': { renderedLength: 10 }, '/n/src/main.ts': { renderedLength: 60 } } },
  ]);
  expect(sizes).toEqual({ a: 30, b: 10 });
});

test('the sizes written in the page can be read back', () => {
  const sizes = sizesIn(doc());
  expect(sizes['lit']).toBe('none');
  expect(sizes['vite']).toBe('not shipped');
  expect(sizes['lit-html']).toMatch(/KB$/);
});
