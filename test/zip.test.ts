// Reading zips: unzip is the inverse of zip, and a zip of documents (from Download everything, or a folder of .tlo and
// .md files) is read as documents, each in its app, without its other files.
import { test, expect } from 'vitest';
import { unzip, zip } from '../src/kit/file/zip.ts';
import { readZip } from '../src/kit/core/plain.ts';

const known = (id: string) => ['write', 'sheet', 'outline', 'deck'].includes(id);
const words = (files: Record<string, Uint8Array>) => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, new TextDecoder().decode(v)]));

test('unzip returns the files that zip was given, in order', () => {
  const files = { 'write/b.tlo': 'Bee\n', 'sheet/a.tlo': 'a | b\n', 'pic.png': new Uint8Array([137, 80, 78, 71, 0, 255]) };
  const back = unzip(zip(files));
  expect(Object.keys(back)).toEqual(['write/b.tlo', 'sheet/a.tlo', 'pic.png']);
  expect(words({ 'write/b.tlo': back['write/b.tlo'], 'sheet/a.tlo': back['sheet/a.tlo'] })).toEqual({ 'write/b.tlo': 'Bee\n', 'sheet/a.tlo': 'a | b\n' });
  expect([...back['pic.png']]).toEqual([137, 80, 78, 71, 0, 255]);
  // Only the requested files are decompressed.
  expect(Object.keys(unzip(zip(files), (name) => name.endsWith('.tlo')))).toEqual(['write/b.tlo', 'sheet/a.tlo']);
});

test('a file that is not a zip throws an error', () => {
  expect(() => unzip(new TextEncoder().encode('just words'))).toThrow();
});

test("a zip's documents get their app from the head, the folder or the open app", () => {
  const files = unzip(
    zip({
      'write/launch-notes.tlo': '---\ntitle: Launch notes\n---\nGo.\n',
      'sheet/untitled.tlo': 'a | b\n--- | ---\n1 | 2\n',
      'write/locked.txt': 'https://tinylittleoffice.com/#/v1/write/Eabc~def\n',
      'notes/shopping.md': '---\napp: outline\n---\n- [ ] Milk\n',
      'loose.md': '# Loose\n',
      'notes.json': '{"a":1}',
      'README.txt': 'What this is.\n',
      '__MACOSX/write/._launch-notes.tlo': 'junk',
      'write/.hidden.tlo': 'hidden\n',
      'write/empty.tlo': '\n',
    }),
  );
  expect(readZip(files, 'deck', known)).toEqual([
    { app: 'write', text: '---\ntitle: Launch notes\n---\nGo.\n', title: 'launch-notes', payload: '' },
    // The name that Download everything gives to an unnamed document does not count as a name.
    { app: 'sheet', text: 'a | b\n--- | ---\n1 | 2\n', title: '', payload: '' },
    // A locked document is a file with its link. It is kept as the link's payload with no name, as in the shell.
    { app: 'write', text: '', title: '', payload: 'Eabc~def' },
    { app: 'outline', text: '- [ ] Milk\n', title: 'shopping', payload: '' },
    { app: 'deck', text: '# Loose\n', title: 'loose', payload: '' },
  ]);
});
