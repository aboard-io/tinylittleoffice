// The kit entry (src/kit.ts, `tinylittleoffice/kit`) for an app built outside the suite. At run time it is the editors'
// file (packages/doc/package.json names dist/editors.js for "./kit"), so the editors entry must export all the names in
// the kit's declarations. Neither can be imported in node, because they define custom elements, so their exports are
// read from the source. test/package.test.ts checks the built file. Also the registry of outside apps, in node.
import { describe, expect, test } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { exportsOf } from './lints.ts';
import { appOf, apps, registerApp } from '../src/kit/core/apps.ts';
import { defineApp } from '../src/kit/core/app.ts';
import { QR_LANG } from '../src/kit/draw/qr-picture.ts';
import { IMAGE_LANG } from '../src/kit/draw/image-picture.ts';
import { LOCKED_LANG } from '../src/kit/share/locked.ts';

const ROOT = join(import.meta.dirname, '..');

/** The names that a module exports, including those of modules it exports whole. */
function namesOf(path: string): Map<string, boolean> {
  const { names, all } = exportsOf(readFileSync(join(ROOT, path), 'utf8'));
  const out = new Map(names.map((n) => [n.name, n.type]));
  for (const spec of all) for (const [name, type] of namesOf(relative(ROOT, resolve(ROOT, dirname(path), spec)))) out.set(name, type);
  return out;
}

describe('the kit entry', () => {
  const kit = namesOf('src/kit.ts');
  const editors = namesOf('src/editors.ts');

  test('the reader finds names, types, aliases and whole modules', () => {
    const src = "export { a, b as c, type T } from './x.ts';\nexport type { U } from './u.ts';\nexport * from './all.ts';\nexport const d = 1;\nexport interface I {}\nexport default 3;";
    expect(exportsOf(src)).toStrictEqual({
      names: [
        { name: 'a', type: false },
        { name: 'c', type: false },
        { name: 'T', type: true },
        { name: 'U', type: true },
        { name: 'd', type: false },
        { name: 'I', type: true },
      ],
      all: ['./all.ts'],
    });
  });

  test('it exports what an app needs: the registry, commands, text, ui, drawing, Lit', () => {
    for (const name of [
      'defineApp',
      'DocElement',
      'registerApp',
      'mount',
      'addStrings',
      't',
      'command',
      'cmdTool',
      'Rows',
      'ToText',
      'utf8',
      'icon',
      'cellAsShown',
      'tableAsCsv',
      'LitElement',
      'html',
      'liveValue',
    ])
      expect(kit.get(name), name).toBe(false);
    for (const name of ['AppDef', 'Editor', 'Template', 'Export', 'Handoff', 'DocChange', 'DocOps', 'DocPick', 'Picked', 'Entry', 'Command', 'TextOps', 'TemplateResult'])
      expect(kit.get(name), name).toBe(true);
  });

  test("it exports what a host's page needs, such as the frame and the themes", () => {
    for (const name of ['mark', 'pinWindow', 'PageFrame', 'THEMES', 'themeName', 'setTheme', 'theme', 'loadIcons', 'ensureIcons', 'dateText']) expect(kit.get(name), name).toBe(false);
    for (const name of ['Theme', 'FrameOpts']) expect(kit.get(name), name).toBe(true);
  });

  test("the editors entry exports all the kit's names, as values where the kit does", () => {
    expect([...kit].filter(([name, type]) => !editors.has(name) || (!type && editors.get(name)))).toStrictEqual([]);
    // It also exports what it had before the kit entry existed.
    for (const name of ['setup', 'mount', 'editorTag', 'apps', 'appOf', 'host', 'setTheme', 'keepSize', 'languages', 'chosenLanguage', 'pageCommands', 'toast'])
      expect(editors.has(name), name).toBe(true);
  });
});

describe('an app registered from outside the suite', () => {
  const tally = defineApp({
    id: 'tally',
    name: 'Tally',
    noun: 'tally',
    group: 'Plan',
    icon: [],
    blurb: 'Marks counted.',
    blank: () => '',
    templates: async () => [],
    editor: async () => ({ tag: 'tally-editor' }),
    title: () => '',
    retitle: (doc) => doc,
    view: () => [{ w: 100, h: 50, svg: '<g id="tally-drawn"/>' }],
  });

  test("it comes after the suite's apps, is found by id, and is not in their list", () => {
    const suite = apps().map((a) => a.id);
    registerApp(tally);
    expect(appOf('tally')).toBe(tally);
    expect(apps().map((a) => a.id)).toStrictEqual(suite);
  });

  test('its document inside another is drawn with its own view', () => {
    const [page] = appOf('write')!.view('# Count\n\n```tally\n- One\n```\n');
    expect(page.svg).toContain('<g id="tally-drawn"/>');
  });

  test('it cannot use an id that is taken', () => {
    for (const id of ['write', QR_LANG, IMAGE_LANG, LOCKED_LANG]) expect(() => registerApp({ ...tally, id }), id).toThrow(`an app "${id}" is registered already`);
    expect(() => registerApp({ ...tally, title: () => 'Another' })).toThrow('an app "tally" is registered already');
    expect(appOf('write')!.name).toBe('Word Processor');
  });

  test('registering the same app again does nothing', () => {
    registerApp(tally);
    registerApp({ ...tally });
    // A module that loads again makes new functions with the same code.
    registerApp({ ...tally, title: () => '', retitle: (doc) => doc });
    expect(appOf('tally')).toBe(tally);
    registerApp(appOf('write')!);
  });

  test('the site does not call registerApp', () => {
    const code = (f: string) =>
      readFileSync(join(ROOT, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
    const named = (readdirSync(join(ROOT, 'src'), { recursive: true }) as string[])
      .map((f) => `src/${f.replaceAll('\\', '/')}`)
      .filter((f) => f.endsWith('.ts') && !f.includes('/tests/') && /\bregisterApp\b/.test(code(f)));
    expect(named.sort()).toStrictEqual(['src/board.ts', 'src/kit.ts', 'src/kit/core/apps.ts']);
  });
});
