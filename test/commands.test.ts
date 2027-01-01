// Lints for the command registry (src/kit/core/commands.ts, docs/editing.md). A failure names the command, the key or
// the text at fault.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { smells } from 'command-graph/testing';
import { describe, expect, test } from 'vitest';
import { keyList, keyOf, keysText, labelOf, normalKey, runKey, command, say } from '../src/kit/core/commands.ts';
import { fold, startsAWord } from '../src/kit/share/search.ts';
import { flatMessages } from '../scripts/ftl.ts';
import { editingTables } from '../scripts/commands.ts';
import { makeSkill } from '../scripts/make-skill.ts';
import { apps } from '../src/kit/core/apps.ts';
import { allCommands, available, graphOf, keyClashes, onItsOwn, openersOf } from './commands-graph.ts';
import { SHADOWS } from './commands-shadows.ts';

const root = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const all = allCommands();

describe('the registry is whole', () => {
  test("all apps' commands are the ones that the tables are written from", async () => {
    for (const a of apps()) {
      expect(a.commands, `${a.id} has no commands`).toBeTypeOf('function');
      const got = (await a.commands!()).default;
      expect(got.length, `${a.id}'s commands`).toBeGreaterThan(0);
      for (const c of got) expect(c.scope, `${c.id}'s scope`).toBe(a.id);
      expect(
        got.every((c) => all.includes(c)),
        `${a.id}: a command the tables do not list`,
      ).toBe(true);
    }
  });
  test('ids are unique and start with their scope, and keys are in canonical form', () => {
    const ids = all.map((c) => c.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toStrictEqual([]);
    expect(all.filter((c) => !c.id.startsWith(`${c.scope}.`)).map((c) => c.id)).toStrictEqual([]);
    const crooked = all.filter((c) => c.keys && c.keys.split(' / ').some((k) => normalKey(k) !== k)).map((c) => `${c.id}: ${c.keys}`);
    expect(crooked, 'keys not written Mod+Alt+Shift+Key').toStrictEqual([]);
  });
  test('a command that only its keys can run (`press`) has keys and is drawn nowhere', () => {
    expect(all.filter((c) => c.press && (!c.keys || c.where.some((w) => w !== 'keys-only'))).map((c) => c.id)).toStrictEqual([]);
  });
  test('a menu named in `where` is opened by a command that can be reached', () => {
    const g = graphOf(all);
    const opens = (c: (typeof all)[number], w: string) => openersOf(g, c.id).some((m) => `menu:${m.menu}` === w);
    expect(all.flatMap((c) => c.where.filter((w) => w.startsWith('menu:') && !opens(c, w)).map((w) => `${c.id} in ${w}`))).toStrictEqual([]);
  });
  test("the size commands have no keys, since Ctrl+= is the browser's own zoom", () => {
    const size = all.filter((c) => ['kit.larger', 'kit.smaller', 'kit.normal-size'].includes(c.id));
    expect(size.map((c) => labelOf(c))).toStrictEqual(['Zoom in', 'Zoom out', 'Reset zoom']);
    expect(size.filter((c) => c.keys).map((c) => c.id)).toStrictEqual([]);
    for (const k of ['Mod+=', 'Mod+-', 'Mod+0'])
      expect(
        all.filter((c) => c.scope === 'kit' && keyList(c.keys).includes(k)).map((c) => c.id),
        k,
      ).toStrictEqual([]);
  });
});

describe('the graph lints', () => {
  test('no key reaches two commands at once, except the listed ones', () => {
    const { twice, stale } = keyClashes(all, SHADOWS);
    expect(
      twice.map((c) => `${c.key} binds ${c.pair}`),
      'a key bound twice: give one of them its place (`at`), or list the pair in test/commands-shadows.ts with why',
    ).toStrictEqual([]);
    expect(stale, 'an allowance for a pair that no longer meets').toStrictEqual([]);
    for (const [id, why] of Object.entries(SHADOWS)) expect(why.length, `${id} needs a reason`).toBeGreaterThan(20);
  });

  test('commands in bars and menus have keys or can be reached with the arrows', () => {
    const g = graphOf(all);
    const reached = (c: (typeof all)[number]): boolean => (!!c.keys || ['bar', 'drawer', 'in-doc'].some((w) => c.where.includes(w as 'bar')) ? true : openersOf(g, c.id).some(reached));
    expect(all.filter((c) => c.where.some((w) => w === 'bar' || w.startsWith('menu:')) && !reached(c)).map((c) => c.id)).toStrictEqual([]);
  });

  test('all labels are messages of en.ftl', () => {
    const messages = flatMessages(read('src/i18n/en.ftl'), 'en');
    const en = new Set(Object.keys(messages));
    const english = new Set(Object.values(messages));
    // The keys that a label's function passes to t(), found in its source. The test's transform writes the call as `(0,
    // import.t)(…)`.
    const literals = (fn: unknown) => [...String(fn).matchAll(/(?:\bt|\.t\))\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2].replace(/\\(['"`\\])/g, '$1'));
    const bad = all.filter((c) => {
      if (typeof c.label === 'string') return !en.has(c.label);
      const literals_ = literals(c.label);
      return literals_.length ? !literals_.every((k) => en.has(k)) : !english.has(labelOf(c));
    });
    expect(bad.map((c) => `${c.id}: "${labelOf(c)}"`)).toStrictEqual([]);
  });

  test('no label, hint or heading reads "undefined", "null" or "NaN" before there is a context', () => {
    const text = (c: (typeof all)[number]) => [c.label, c.hint, c.heading, c.letter, c.words].map((w) => say(w) ?? '').join('\n');
    expect(all.flatMap((c) => smells(text(c)).map((line) => `${c.id}: ${line}`))).toStrictEqual([]);
  });

  test("a command's other words for the search are a message of en.ftl, and not in its label", () => {
    const en = flatMessages(read('src/i18n/en.ftl'), 'en');
    const withWords = all.filter((c) => c.words);
    expect(withWords.length).toBeGreaterThan(10);
    expect(withWords.filter((c) => typeof c.words !== 'string' || !en[c.words]).map((c) => c.id)).toStrictEqual([]);
    const found = withWords.flatMap((c) =>
      en[c.words as string]
        .split(', ')
        .filter((w) => startsAWord(fold(w), labelOf(c)))
        .map((w) => `${c.id} is found by "${w}" already`),
    );
    expect(found).toStrictEqual([]);
  });

  test('two commands of a scope at one place share no label, unless one is conditional', () => {
    const by = new Map<string, string[]>();
    for (const c of all.filter((x) => !x.menu && !x.when)) {
      const k = `${c.scope} at ${c.at ?? 'everywhere'}: ${labelOf(c)}`;
      by.set(k, [...(by.get(k) ?? []), c.id]);
    }
    expect([...by].filter(([, ids]) => ids.length > 1).map(([k, ids]) => `${k} (${ids.join(', ')})`)).toStrictEqual([]);
  });

  test('all commands are run by a browser test (test/commands-covered.json)', () => {
    const covered = new Set<string>(JSON.parse(read('test/commands-covered.json')));
    expect(all.filter((c) => !c.menu && !covered.has(c.id)).map((c) => `${c.id} is run by no test`)).toStrictEqual([]);
  });

  test('one function writes keys for people, in the Mac or the Windows form', () => {
    for (const c of all.filter((x) => x.keys)) {
      const mac = keysText(c.keys!, true);
      const win = keysText(c.keys!, false);
      expect(mac, c.id).not.toMatch(/Mod|Ctrl|Alt\+|Shift\+/);
      expect(win, c.id).not.toMatch(/⌘|⌥|⇧|Mod/);
      expect(mac.split(' / ').length, c.id).toBe(c.keys!.split(' / ').length);
    }
    expect(keysText('Mod+Shift+Z / Mod+Y', true)).toBe('⌘⇧Z / ⌘Y');
    expect(keysText('Mod+Alt+ArrowLeft', false)).toBe('Ctrl+Alt+←');
    // No other module writes a key's name itself.
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.ts$/.test(f) ? [join(dir, f)] : []));
    const spellers = files(join(root, 'src'))
      .filter((f) => !f.endsWith('kit/core/commands.ts') && !f.includes('/i18n/') && !f.includes('/tests/'))
      .filter((f) => /['"`]⌘|replace\(['"]Mod\+/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(root.length + 1));
    expect(spellers).toStrictEqual([]);
  });
});

describe('commands available in a context (`available` in test/commands-graph.ts)', () => {
  const scopes = fc.constantFrom('kit', 'text', 'one', 'two');
  /**
   * A random registry: commands in a few scopes, in bars, in menus or with keys only, live or disabled depending on the
   * context, and some of them menus.
   */
  const registry = fc
    .uniqueArray(
      fc.record({
        name: fc.constantFrom(...'abcdefghij'),
        scope: scopes,
        where: fc.subarray(['bar', 'menu:m', 'menu:n', 'context', 'keys-only'] as const, { minLength: 1 }),
        menu: fc.constantFrom(undefined, undefined, 'm', 'n'),
        keys: fc.constantFrom(undefined, undefined, 'Mod+B', 'Tab / Mod+Y'),
        when: fc.constantFrom(undefined, 'on', 'off'),
        disabled: fc.constantFrom(undefined, 'on', 'off'),
      }),
      { selector: (c) => `${c.scope}.${c.name}`, maxLength: 24 },
    )
    .map((some) =>
      some.map(({ name, scope, when, disabled, ...rest }) =>
        command<{ on: boolean }>({
          id: `${scope}.${name}`,
          scope,
          label: () => name,
          ...rest,
          where: [...rest.where],
          ...(when ? { when: (c) => c.on === (when === 'on') } : {}),
          ...(disabled ? { disabled: (c) => c.on === (disabled === 'on') } : {}),
          does: () => true,
        }),
      ),
    );
  test('property: `available` gives the live commands that can be reached, and only those', () => {
    fc.assert(
      fc.property(registry, fc.dictionary(scopes, fc.record({ on: fc.boolean() }, { noNullPrototype: true })), (cmds, contexts) => {
        const g = graphOf(cmds);
        const now = available(g, contexts);
        for (const c of cmds) {
          const here = contexts[c.scope];
          const can = !!here && (!c.when || c.when(here)) && !c.disabled?.(here);
          const menus = openersOf(g, c.id).filter((m) => now.has(m.id) && m !== c);
          if (now.has(c.id)) expect(can && (onItsOwn(c) || menus.length > 0), c.id).toBe(true);
          else expect(can && onItsOwn(c), c.id).toBe(false);
        }
      }),
    );
  });
  test("the edges of the site's graph join existing nodes, and scopes have commands", () => {
    const g = graphOf(all);
    const there = new Set([...g.scopes, ...all.map((c) => c.id)]);
    expect(g.edges.filter((e) => !there.has(e.to) || (e.kind !== 'key' && !there.has(e.from)))).toStrictEqual([]);
    expect(g.edges.filter((e) => e.kind === 'scope' && g.commands.has(e.to))).toHaveLength(all.length);
    expect(available(g, {})).toStrictEqual(new Set());
  });
});

describe('the keys as the registry reads them', () => {
  const ev = (key: string, o: Partial<KeyboardEvent> = {}) => ({ key, code: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o }) as KeyboardEvent;
  test('a pressed key is named as in the registry, whatever the layout or Alt does', () => {
    expect(keyOf(ev('b', { ctrlKey: true }))).toBe('Mod+B');
    expect(keyOf(ev('B', { metaKey: true, shiftKey: true }))).toBe('Mod+Shift+B');
    expect(keyOf(ev('≠', { code: 'Equal', metaKey: true, altKey: true }))).toBe('Mod+Alt+=');
    expect(keyOf(ev('>', { metaKey: true, shiftKey: true }))).toBe('Mod+Shift+.');
    expect(keyOf(ev(' '))).toBe('Space');
    expect(keyOf(ev('ArrowUp', { altKey: true }))).toBe('Alt+ArrowUp');
    expect(keyList('Mod+Shift+Z / Mod+Y')).toStrictEqual(['Mod+Shift+Z', 'Mod+Y']);
  });
  test('runKey runs the first live command with the key, or passes the key on', () => {
    const log: string[] = [];
    const ctx = { on: true };
    const cmds = [
      command<typeof ctx>({ id: 't.a', scope: 't', label: () => 'a', keys: 'Tab', where: ['keys-only'], does: () => (log.push('a'), false) }),
      command<typeof ctx>({ id: 't.b', scope: 't', label: () => 'b', keys: 'Tab', where: ['keys-only'], when: (c) => c.on, does: () => void log.push('b') }),
      command<typeof ctx>({ id: 't.c', scope: 't', label: () => 'c', keys: 'Mod+C', native: true, where: ['keys-only'], does: () => void log.push('c') }),
    ];
    let prevented = false;
    const e = { ...ev('Tab'), defaultPrevented: false, isComposing: false, preventDefault: () => (prevented = true) } as unknown as KeyboardEvent;
    expect(runKey(e, cmds, ctx)).toBe(true);
    expect(log).toStrictEqual(['a', 'b']);
    expect(prevented).toBe(true);
    const copy = { ...ev('c', { ctrlKey: true }), defaultPrevented: false, isComposing: false, preventDefault: () => undefined } as unknown as KeyboardEvent;
    expect(runKey(copy, cmds, ctx)).toBe(false);
    ctx.on = false;
    log.length = 0;
    expect(runKey(e, cmds, ctx)).toBe(false);
  });
});

describe("a page's own commands (docs/library.md)", () => {
  // A page that contains an editor declares its scope and registers commands at run time. The lints and tables read the
  // registry that scripts/commands.ts loads, which has only the site's commands.
  const own = command<{ record: string }>({ id: 'host.open', scope: 'host', label: (b) => (b ? `Open ${b.record}` : 'Open a record'), keys: 'Mod+Shift+9', where: ['bar'], does: () => {} });
  test('its labels are its own functions and not messages of en.ftl', () => {
    expect(labelOf(own)).toBe('Open a record');
    expect(labelOf(own, { record: 'r1' })).toBe('Open r1');
    expect(say(own.label, { record: 'r2' })).toBe('Open r2');
  });
  test('the key used in the browser test is not a key of the site', () => {
    expect(all.filter((c) => keyList(c.keys).includes('Mod+Shift+9')).map((c) => c.id)).toStrictEqual([]);
    expect(keyClashes([...all, own], SHADOWS).twice).toStrictEqual([]);
    expect(all.some((c) => c.scope === 'host')).toBe(false);
  });
});

// test/lints.test.ts checks that docs/editing.md and the skill are up to date (npm run commands writes them).
describe('what the registry writes', () => {
  test('rows made from data, such as themes, are not in the tables and have no keys', () => {
    const data = all.filter((c) => c.data);
    expect(data.length).toBeGreaterThan(20);
    expect(data.filter((c) => c.keys).map((c) => c.id)).toStrictEqual([]);
    const rows = editingTables()
      .split('\n')
      .filter((l) => /^\| [^K-]/.test(l) || /^\| \| /.test(l)).length;
    expect(rows).toBe(all.filter((c) => !c.menu && !c.data).length);
  });
  test('the skill lists the keys of all apps', async () => {
    const skill = await makeSkill();
    for (const a of apps().filter((x) => all.some((c) => c.scope === x.id && c.keys))) expect(skill).toContain(`**${a.name}**:`);
  });
  test("a host's command is marked in the tables and is not in the skill", async () => {
    const hosts = all.filter((c) => c.host);
    expect(hosts.map((c) => c.id)).toContain('text.change');
    const skill = await makeSkill();
    const tables = editingTables();
    for (const c of hosts) {
      expect(skill, c.id).not.toContain(` ${labelOf(c)}`);
      expect(tables, c.id).toContain(`| ${labelOf(c)} | keys only, a host’s page alone |`);
    }
  });
});
