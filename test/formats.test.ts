// Each export format is an object (formatsOf in kit/file/exports.ts) with its name, whether the browser can show it,
// and how to build it. This checks the list, and builds the formats that need no browser from a blank document of each
// app. test/browser/formats.test.ts tests the ones that draw.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { apps } from '../src/kit/core/apps.ts';
import { formatsOf, formatsReady, htmlOf } from '../src/kit/file/exports.ts';
import type { AppDef, Export } from '../src/kit/core/app.ts';
import { looksLike } from './formats-bytes.ts';

test('the exports and the shell do not switch on a file extension', () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
  expect(read('../src/kit/file/exports.ts')).not.toMatch(/ext\s*[!=]==|[!=]==\s*'(pdf|png|html|md|tlo)'/);
  expect(read('../src/kit/core/shell.ts')).not.toMatch(/[!=]==\s*'(pdf|png|html|md|tlo)'|exportAs\('/);
});

test("an app's formats are the kit's, with its own versions, and then its own", () => {
  for (const def of apps()) {
    const list = formatsOf(def);
    const exts = list.map((f) => f.ext);
    expect(new Set(exts).size, def.id).toBe(exts.length);
    for (const ext of ['pdf', 'png', 'html', 'md', 'tlo', 'json']) expect(exts, def.id).toContain(ext);
    for (const f of list) {
      expect(f.label(), `${def.id}.${f.ext}`).toMatch(/\S/);
      expect(f.mime, `${def.id}.${f.ext}`).toMatch(/^[a-z]+\/[\w.+-]+(;charset=utf-8)?$/);
      expect(['own', 'text', null], `${def.id}.${f.ext}`).toContain(f.shows);
    }
    // An app's own formats come after the kit's, and its version of a kit format replaces it. A format that cannot be
    // made here is not listed, such as WebM, since node has no video encoder.
    for (const own of def.exports ?? []) expect(list.find((f) => f.ext === own.ext)).toBe(own.available ? undefined : own);
  }
  const write = formatsOf(apps().find((a) => a.id === 'write')!);
  expect(write.map((f) => f.ext)).toEqual(['pdf', 'png', 'tlo', 'json', 'docx', 'md', 'rtf', 'html']);
  expect(write.filter((f) => f.still).map((f) => f.ext)).toEqual(['pdf', 'png']);
  expect(Object.fromEntries(write.map((f) => [f.ext, f.shows]))).toEqual({ pdf: 'own', png: 'own', tlo: 'text', json: 'text', docx: null, md: 'text', rtf: null, html: 'own' });
});

/**
 * Whether a build failed only because it needs a browser (the "not drawn" error in kit/file/exports.ts). Those are left
 * to the browser test.
 */
const wantsBrowser = (err: unknown) =>
  (err instanceof Error && err.message === 'not drawn') ||
  (err instanceof ReferenceError && /\b(document|window|navigator|OffscreenCanvas|Image|createImageBitmap|HTMLCanvasElement|Blob|FileReader|DOMParser|XMLSerializer|fetch)\b/.test(err.message));

test('formats that need no browser build a file of their type for all apps', async () => {
  let built = 0;
  for (const def of apps()) {
    const doc = def.blank();
    for (const f of formatsOf(def)) {
      let out: Uint8Array | string;
      try {
        out = await f.build(doc, { def, title: '', link: 'https://tinylittleoffice.com/#/v1/' + def.id });
      } catch (err) {
        if (wantsBrowser(err)) continue;
        throw new Error(`${def.id}.${f.ext}: ${err}`);
      }
      expect(looksLike(f.mime, out), `${def.id}.${f.ext}`).toBe(true);
      built++;
    }
  }
  expect(built).toBeGreaterThan(40);
});

test('a web page begins with the text layer and hides its pages from screen readers', async () => {
  const sheet = apps().find((a) => a.id === 'sheet')!;
  const html = (await formatsOf(sheet)
    .find((f) => f.ext === 'html')!
    .build((await sheet.templates())[0].doc, { def: sheet, title: 'Budget', link: 'https://tinylittleoffice.com/#/v1/sheet' })) as string;
  const main = html.slice(html.indexOf('<main>'));
  expect(main.indexOf('<article class="to-text')).toBeGreaterThan(0);
  expect(main.indexOf('<article class="to-text')).toBeLessThan(main.indexOf('<figure'));
  expect(main).toMatch(/<table><thead><tr><th scope="col">Item<\/th>/);
  expect(main).toContain('<td>$1,200.00</td>');
  expect(main).toMatch(/<div class="pages" aria-hidden="true">\s*<figure>/);
  // The text is the document's own.
  expect(htmlOf([], 'T', '', '<p>Hello</p>')).toContain('<article class="to-text sr-only"><p>Hello</p></article>');
});

test('the Animator and the Deck list WebM only where the browser can encode it', async () => {
  const exts = (id: string) => (apps().find((a) => a.id === id)!.exports ?? []).map((f) => [f.ext, f.label(), !!f.available]);
  expect(exts('anim')).toEqual([
    ['gif', 'Animated GIF', false],
    ['webm', 'Video (WebM)', true],
    ['svg', 'Animated SVG', false],
  ]);
  expect(exts('deck').slice(-2)).toEqual([
    ['gif', 'An animation of the deck (GIF)', false],
    ['webm', 'A film of the deck (WebM)', true],
  ]);
  let asked = 0;
  const format = (ext: string, ok: boolean): Export => ({ ext, mime: 'video/webm', label: () => ext, shows: 'own', available: async () => (asked++, ok), build: () => '' });
  const def = { ...apps()[0], exports: [format('yes', true), format('no', false)] } as AppDef;
  expect(formatsOf(def).map((f) => f.ext)).not.toContain('yes');
  await Promise.all([formatsReady(def), formatsReady(def)]);
  await formatsReady(def);
  expect(asked).toBe(2);
  const listed = formatsOf(def).map((f) => f.ext);
  expect(listed).toContain('yes');
  expect(listed).not.toContain('no');
  // Node has no video encoder, so there is no WebM row.
  const anim = apps().find((a) => a.id === 'anim')!;
  await formatsReady(anim);
  expect(formatsOf(anim).map((f) => f.ext)).not.toContain('webm');
});

test('an XML file has no character that XML does not allow, whatever is in the words', async () => {
  const bad = 'a\u0001\ufffe\uffff\ud800b\udc00c 😀';
  const texts: Record<string, [ext: string, text: string]> = {
    write: ['docx', `---\ntitle: ${bad}\n---\n# ${bad}\n\n- ${bad}\n\n[${bad}](https://a.example/?q=\ufffe) and ${bad}[^1]\n\n[^1]: ${bad}\n`],
    outline: ['opml', `---\ntitle: ${bad}\n---\n- ${bad}\n`],
    deck: ['pptx', `---\ntitle: ${bad}\n---\n# ${bad}\n\n- ${bad}\n`],
    sheet: ['xlsx', `${bad} | B\n--- | ---\n${bad} | ="${bad}"\n`],
    trip: ['gpx', `---\ntitle: ${bad}\n---\nPlace | Lat:number | Lon:number | Note\n--- | --- | --- | ---\n${bad} | 1 | 2 | ${bad}\n`],
  };
  for (const def of apps().filter((d) => texts[d.id])) {
    const [ext, text] = texts[def.id];
    const out = await formatsOf(def)
      .find((f) => f.ext === ext)!
      .build(text, { def, title: bad, link: 'https://tinylittleoffice.com/' });
    const zipped = typeof out !== 'string' && out[0] === 0x50;
    const files = zipped ? Object.values(unzipSync(out)).map((b) => strFromU8(b)) : [typeof out === 'string' ? out : strFromU8(out as Uint8Array)];
    // A lone surrogate is written in UTF-8 as U+FFFD.
    for (const xml of files) expect(xml, def.id).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd-\uffff]|\p{Cs}/u);
    expect(files.join(''), def.id).toContain('abc 😀');
  }
});
