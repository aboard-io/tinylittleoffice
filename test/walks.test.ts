// Checks that the walks' model (test/walks-model.ts) covers the registry: each command that does not open a menu is a
// step in some family's walk, possible in at least one state, and each app is in a family. The walks themselves are in
// test/browser/walks.test.ts.
import { describe, expect, test } from 'vitest';
import { apps } from '../src/kit/core/apps.ts';
import { allCommands } from './commands-graph.ts';
import { KNOWN } from './walks-known.ts';
import { allowed, FAMILIES, familyCommands, KEYS, type Model, type Open, type Step } from './walks-model.ts';

const all = allCommands();

/** All states of the model for an app: what is open, editing or presenting, both sizes. */
function states(family: string): Model[] {
  const out: Model[] = [];
  for (const app of FAMILIES[family])
    for (const open of [null, 'drawer', 'dialog', 'menu', 'context'] as Open[])
      for (const mode of ['editing', 'presenting'] as const)
        for (const size of ['phone', 'desktop'] as const) out.push({ app, home: app, mode, open, focusWas: null, scrolled: false, size, keyboard: false });
  return out;
}

describe('the walks cover the registry', () => {
  test('each app is in one family', () => {
    const placed = Object.values(FAMILIES).flat();
    expect(
      apps()
        .map((a) => a.id)
        .filter((id) => placed.filter((p) => p === id).length !== 1),
    ).toStrictEqual([]);
  });

  test('each command that opens no menu is a possible step of some walk', () => {
    const missing = all
      .filter((c) => !c.menu)
      .filter((c) => !Object.keys(FAMILIES).some((f) => familyCommands(all, f).includes(c) && states(f).some((m) => allowed({ kind: 'command', id: c.id }, m, c))))
      .map((c) => `${c.id} is in no walk`);
    expect(missing).toStrictEqual([]);
  });

  test('no command is a step with a modal open, and none of another app is', () => {
    const bold = all.find((c) => c.id === 'text.bold')!;
    const m: Model = { app: 'write', home: 'write', mode: 'editing', open: null, focusWas: null, scrolled: false, size: 'phone', keyboard: false };
    expect(allowed({ kind: 'command', id: bold.id }, m, bold)).toBe(true);
    expect(allowed({ kind: 'command', id: bold.id }, { ...m, open: 'dialog' }, bold)).toBe(false);
    const sheet = all.find((c) => c.scope === 'sheet')!;
    expect(allowed({ kind: 'command', id: sheet.id }, m, sheet)).toBe(false);
  });

  test('only a phone has a pinch and a keyboard, and back needs a visit elsewhere', () => {
    const m: Model = { app: 'write', home: 'write', mode: 'editing', open: null, focusWas: null, scrolled: false, size: 'desktop', keyboard: false };
    const steps: Step[] = [{ kind: 'pinch', wider: true }, { kind: 'keyboard', up: true }, { kind: 'back' }];
    expect(steps.map((s) => allowed(s, m))).toStrictEqual([false, false, false]);
    expect(allowed({ kind: 'keyboard', up: true }, { ...m, size: 'phone' })).toBe(true);
    expect(allowed({ kind: 'back' }, { ...m, app: 'outline' })).toBe(true);
    expect(allowed({ kind: 'route', to: 'outline' }, m)).toBe(true);
    expect(KEYS).toContain('Escape');
  });
});

describe('known problems from the walks', () => {
  test('each names a rule, a reason and how to reproduce it, under its own id', () => {
    const rules = ['focus', 'back', 'modal', 'window', 'link', 'bar', 'overflow', 'names', 'keystroke', 'errors'];
    for (const k of KNOWN) {
      expect(rules, k.id).toContain(k.rule);
      expect(k.why.length, `${k.id} needs a reason`).toBeGreaterThan(80);
      expect(k.replay, `${k.id} needs a replay`).toMatch(/VITE_WALK_SEED=-?\d+/);
    }
    expect(new Set(KNOWN.map((k) => k.id)).size).toBe(KNOWN.length);
  });
});
