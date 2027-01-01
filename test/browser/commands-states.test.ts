// Each app's commands, run from many states of its editor by command-graph. Its `sweep` starts from a small document,
// runs every command that is available, and goes on from each new state it finds. After each run that changes the
// document, the text must be in its standard form, and one undo must give back exactly the text from before, so that
// the link is the same too. Then the order rules, for which every step is checked: an app presents only after its
// present command.
//
// The commands and the rules for when one is available are the registry's own. This file says only how to save and
// restore an editor, and which taps lead to a state that no command leads to. The editors are never drawn, so a command
// that needs the caret or a box on the page is left out here (NEEDS_PAGE). commands-walk.test.ts and
// commands-keys.test.ts run those, and offers.test.ts checks that a command the drawer offers does something.
import { explore, fuzz, sweep, type Command as Step, type Json, type Part } from 'command-graph';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { apps } from '../../src/kit/core/apps.ts';
import { inScope, labelOf, live, run, type Command } from '../../src/kit/core/commands.ts';
import { ROWS_COMMANDS } from '../../src/kit/text/rows-commands.ts';
import { parse, write } from '../../src/doc/index.ts';

// Stubs for what would leave the page.
beforeEach(() => {
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(window, 'print').mockImplementation(() => undefined);
  vi.spyOn(window, 'confirm').mockImplementation(() => false);
  vi.spyOn(window, 'alert').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ed = any;
/** An editor as data: its text, the fields in the app's `keeps`, and the rows chosen. */
type State = { text: string; ui: Record<string, Json>; range: Json };
interface App {
  /** Small documents that lead to different commands. */
  texts: string[];
  /** The editor's fields that its commands read or set, besides the text and the chosen rows. */
  keeps: string[];
  /** Taps, by name, each on thing 0, 1, 2… False when there is no such thing. */
  taps: Record<string, (ed: Ed, n: number) => unknown>;
  /** How many things a tap goes to. 3 without it. */
  things?: number;
}

const row = (at: (ed: Ed, n: number) => unknown) => (ed: Ed, n: number) => at(ed, n) !== undefined && (ed.rows.choose(at(ed, n)), true);

const APPS: Record<string, App> = {
  write: {
    texts: ['# Plan\n\nWords.\n\n```sheet\nA | B:number\n--- | ---\nx | 1\n```\n\n```image {alt="A dot"}\nasset:1\n```\n'],
    keeps: ['cardAt'],
    taps: { card: (e, n) => n < e.doc.blocks.length && ((e.cardAt = n), true) },
    things: 4,
  },
  outline: {
    texts: ['---\nstatuses: TODO=red, DONE=green\n---\n- Plan {status=TODO}\n  - [ ] Draft\n- Ship\n'],
    keeps: ['sel', 'zoom'],
    taps: {
      words: (e, n) => !!e.items[n] && ((e.sel = e.items[n].at), true),
      zoom: (e, n) => n === 0 && ((e.zoom = e.items[0].at), true),
      row: row((e, n) => e.items[n]?.at),
    },
  },
  deck: {
    texts: ['# One\n\n## Two\n\n- a\n- b\n', '---\nformat: booklet\n---\n# One\n', '---\nformat: zine\n---\n# One\n'],
    keeps: ['cur', 'showing', 'shown', 'noting', 'forwards', 'sheets'],
    taps: { slide: (e, n) => n < e.count && ((e.cur = n), true), row: row((e, n) => (n < e.count ? n : undefined)) },
  },
  sheet: {
    texts: ['Item | Cost:number\n--- | ---\nRent | 5\nFood | 4\n'],
    keeps: ['sel', 'end', 'menuRow', 'menuCol'],
    taps: {
      cell: (e, n) => ((e.sel = [n, n % 2]), (e.end = null), true),
      block: (e, n) => ((e.sel = [0, 0]), (e.end = [n, 1]), true),
      menu: (e, n) => ((e.menuRow = n), (e.menuCol = n % 2), true),
    },
  },
  calc: {
    texts: ['2+2\n\ntea = 3\n', '---\nmode: graph\n---\nx^2\n'],
    keeps: ['entry', 'caret', 'recall'],
    taps: { entry: (e, n) => ((e.entry = ['2+2', 'tea = 3', '7/0'][n]), true), row: row((e, n) => (n < e.view.lines.length ? n : undefined)) },
  },
  draw: {
    texts: [
      '---\ntile: 8:c/....g/..e/......h/.g/....c/e/......d\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 0 | 0 | 80 | 40 | 1 | A\ne | 120 | 0 | 80 | 40 | 1 | B\n',
      '---\ngrid: 8\n---\nab\n.a\n',
    ],
    keeps: ['picked', 'tool', 'zoom', 'pen', 'pmode', 'ink'],
    taps: {
      shape: (e, n) => n < e.shapes.length && ((e.picked = [n]), true),
      two: (e, n) => n === 0 && e.shapes.length > 1 && ((e.picked = [0, 1]), true),
      pen: (e, n) =>
        n === 0 &&
        ((e.pen = [
          [0, 0],
          [40, 0],
          [40, 40],
        ]),
        true),
    },
  },
  diagram: {
    texts: ['---\nkind: mind\n---\n- Plan\n  - One\n    - Deep\n  - Two\n\n~ One -> Two: then\n', '---\nkind: lanes\n---\n- Sales: Calls\n- Shop: Sells\n'],
    keeps: ['here', 'joining', 'zoom'],
    taps: {
      thing: (e, n) => {
        const hits = [...new Set<string>(e.view.d.shapes.flatMap((s: { hit?: unknown }) => (s.hit ? JSON.stringify(s.hit) : [])))];
        return !!hits[n] && ((e.here = JSON.parse(hits[n])), true);
      },
    },
    things: 6,
  },
  anim: {
    texts: [
      '---\nframes: 12\nloop: 7\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nr | 4 | 4 | 20 | 10 | 1 |\ne | 34 | 44 | 12 | 2 | 1 |\n\nShape | Keys\n--- | ---\n1 | 0,0,0,0,1,0; 7,20,0,0,1,0\n',
    ],
    keeps: ['sels', 'playing', 'frame', 'mode', 'chosen'],
    taps: { shape: (e, n) => n < e.view.shapes.length && ((e.sels = [n]), true) },
  },
  cal: {
    texts: ['- 2026-10-01 to 2026-10-02: One\n- 2026-10-03: Two\n', '---\nview: gantt\n---\n- 2026-10-01 to 2026-10-02: One\n  - 2026-10-01: Part\n- 2026-10-03: Two\n'],
    keeps: ['here', 'mode', 'ink', 'shown', 'cur', 'sweep'],
    taps: {
      task: (e, n) => !!e.view.items[n] && ((e.here = { at: e.view.items[n].at }), true),
      day: (e, n) => ((e.here = { day: 20727 + n }), true),
      days: (e, n) => n === 0 && ((e.sweep = { from: 20727, to: 20729 }), true),
      row: row((e, n) => e.view.items[n]?.at),
    },
  },
  trip: {
    texts: ['Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nA | 1 | 2 |\nB | 3 | 4 |\n'],
    keeps: ['here', 'pinAt', 'showMap', 'presenting', 'cur'],
    taps: {
      words: (e, n) => n < e.view.stops.length && ((e.here = { i: n, field: 'name' }), true),
      pin: (e, n) => n < e.view.stops.length && ((e.pinAt = n), true),
      row: row((e, n) => (n < e.view.stops.length ? n : undefined)),
    },
  },
};

/** Commands that only open a dialog or another document. Nothing changes here until the dialog is answered. */
const OPENS = /\.(insert\.(app\.\w+|doc|table|icon|image)|icon|view\.(diagram|deck|cal)\d)$/;
/** Commands that need the drawn editor: the caret, a box's size or the focus. */
const NEEDS_PAGE = new Set([
  ...['insert.date', 'title', 'heading', 'subheading', 'paragraph', 'left', 'center', 'right', 'justify', 'card.back', 'card.before'].map((id) => `write.${id}`),
  ...['all', 'line.all', 'enter'].map((id) => `calc.${id}`),
]);

/** What no state here makes available, by the reason. */
const UNREACHED: Record<string, Record<string, string[]>> = {
  deck: { 'the rail of slides is not drawn': ['edit', 'back', 'up', 'down', 'indent', 'outdent', 'duplicate', 'copy', 'cut', 'paste', 'delete', 'extend', 'leave', 'all'].map((id) => `rows-${id}`) },
  calc: {
    'the caret is not in a line': ['done', 'back', 'move', 'choose', 'step', 'duplicate', 'remove'].map((id) => `line-${id}`),
    'lines have no levels': ['rows-indent', 'rows-outdent'],
  },
  diagram: { 'no words are being typed': ['done'] },
  cal: { 'the focus is not on an entry': ['entry-delete', 'entry-duplicate'] },
  trip: { 'the map is not drawn': ['insert-middle', 'show'], 'stops have no levels': ['rows-indent', 'rows-outdent'] },
};

/** An editor that is never on the page, so it does not draw. */
function open(app: string, s: State): Ed {
  const ed: Ed = document.createElement(`to-${app}-editor`);
  ed.requestUpdate = () => undefined;
  ed.value = s.text;
  ed.willUpdate(new Map([['value', '']]));
  for (const [k, v] of Object.entries(structuredClone(s.ui))) ed[k] = v;
  if (ed.rows) ed.rows.range = s.range && structuredClone(s.range);
  return ed;
}
const plain = (v: unknown): Json => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const save = (app: string, ed: Ed): State => ({
  text: ed.value,
  ui: Object.fromEntries(APPS[app].keeps.filter((k) => ed[k] !== undefined).map((k) => [k, plain(ed[k])])),
  range: plain(ed.rows?.range),
});

/** An app as a command-graph part, and the faults found while its commands ran. */
function partOf(app: string, text: string): { part: Part<State>; faults: Map<string, string> } {
  // One example of each fault.
  const faults = new Map<string, string>();
  const fault = (what: string, example = '') => faults.has(what) || faults.set(what, what + example);
  const back = (was: State) => [['load', was]] as unknown as ReturnType<NonNullable<Step<State>['does']>>['back'];
  // The editor of each state, for `can`, which changes nothing.
  const seen = new WeakMap<object, Ed>();
  const look = (s: State): Ed => seen.get(s) ?? (seen.set(s, open(app, s)), seen.get(s));
  const step = (c: Command, on: (ed: Ed) => unknown): Step<State> => {
    const keys = c.press ? c.keys!.split(' / ') : undefined;
    return {
      doc: labelOf(c),
      ...(keys && { input: { type: 'object', properties: { key: { type: 'string', enum: keys } }, required: ['key'] }, examples: keys.slice(0, 2).map((key) => ({ say: key, args: { key } })) }),
      can: (x) => {
        const to = on(look(x.state as State));
        return (!!to && live(c, to)) || 'not available here';
      },
      does: (x, args) => {
        const ed = open(app, x.state);
        try {
          const r = run(c, on(ed), keys && press((args as { key: string }).key));
          if (r instanceof Promise) r.catch(() => undefined);
        } catch (e) {
          fault(`${c.id} threw: ${(e as Error).message}`);
          return {};
        }
        const set = save(app, ed);
        if (set.text !== x.state.text) {
          if (write(parse(set.text)) !== set.text) fault(`${c.id} leaves text that is not in its standard form`, `: ${JSON.stringify(set.text)}`);
          ed.onUndo(new CustomEvent('docundo', { cancelable: true }));
          if (ed.value !== x.state.text) fault(`${c.id} is not undone`, `: ${JSON.stringify(x.state.text)} became ${JSON.stringify(ed.value)}`);
        }
        return { set, back: back(x.state) };
      },
    } as Step<State>;
  };
  const named = (cmds: readonly Command[], from: number, pre: string, on: (ed: Ed) => unknown) =>
    Object.fromEntries(cmds.filter((c) => !c.menu && !OPENS.test(c.id) && !NEEDS_PAGE.has(c.id)).map((c) => [pre + c.id.slice(from).replace(/[^\w-]/g, '-'), step(c, on)]));
  const taps = Object.entries(APPS[app].taps).flatMap(([what, tap]) =>
    Array.from({ length: APPS[app].things ?? 3 }, (_, n): [string, Step<State>] => [
      `tap-${what}-${n}`,
      {
        doc: `Tap ${what} ${n}`,
        can: (x) => !!tap(open(app, x.state), n) || 'there is none',
        does: (x) => {
          const ed = open(app, x.state);
          tap(ed, n);
          return { set: save(app, ed), back: back(x.state) };
        },
      } as Step<State>,
    ]),
  );
  const first = open(app, { text, ui: {}, range: null });
  return {
    faults,
    part: {
      name: app,
      state: save(app, first),
      commands: {
        // First, so that the states they lead to are not past the limit.
        ...Object.fromEntries(taps),
        ...named(inScope(app), app.length + 1, '', (ed) => ed),
        ...(first.rows ? named(ROWS_COMMANDS as readonly Command[], 5, 'rows-', (ed) => ed.rows.range && ed.rows) : {}),
        load: {
          doc: 'Go back to a state',
          touch: 'inner',
          input: { type: 'object', additionalProperties: true },
          does: (x, s) => ({ set: s as unknown as State, back: back(x.state) }),
        } as Step<State>,
      },
    },
  };
}
/** A key as a handler gets it. */
function press(keys: string): KeyboardEvent {
  const mods = keys.split('+');
  const key = mods.pop() || '+';
  const e = new KeyboardEvent('keydown', { key: key === 'Space' ? ' ' : key, ctrlKey: mods.includes('Mod'), altKey: mods.includes('Alt'), shiftKey: mods.includes('Shift'), cancelable: true });
  Object.defineProperty(e, 'target', { value: document.createElement('div') });
  Object.defineProperty(e, 'composedPath', { value: () => [e.target] });
  return e;
}

test('every app is here', () => {
  expect(Object.keys(APPS).sort()).toStrictEqual(
    apps()
      .map((a) => a.id)
      .sort(),
  );
});

test.each(Object.keys(APPS))(
  '%s: each command leaves text in its standard form, and one undo takes it back',
  async (app) => {
    await import(`../../src/apps/${app}/editor.ts`);
    const wrong = new Set<string>();
    // What each text did not reach. A command is missed when no text reached it.
    const missed: Set<string>[] = [];
    for (const text of APPS[app].texts) {
      expect(write(parse(text)), 'the text here is in its standard form').toBe(text);
      const { part, faults } = partOf(app, text);
      const report = sweep([part], { maxStates: 20, maxDepth: 5 });
      // A `silent` command changed nothing here: it copies, scrolls or shows something outside the document.
      for (const f of [...faults.values(), ...report.defects.filter((d) => d.kind !== 'silent').map((d) => `${d.command}: ${d.why}`)]) wrong.add(f);
      missed.push(new Set(report.unreached.filter((id) => !/:tap-/.test(id))));
    }
    const unreached = [...missed[0]].filter((id) => missed.every((m) => m.has(id)));
    expect([...wrong]).toStrictEqual([]);
    const listed = Object.values(UNREACHED[app] ?? {}).flat();
    expect(unreached.sort(), 'give a text or a tap that reaches it, or list it in UNREACHED with why').toStrictEqual(listed.map((id) => `${app}:${id}`).sort());
  },
  60_000,
);

// The rule is about the whole way to a state, and `explore` takes only one way to each, so `fuzz` takes random ones.
test.each([
  { app: 'trip', shows: (s: State) => (s.ui.presenting as number) >= 0, only: /:(present|show-|units|linked|map$|tap-words)/ },
  { app: 'deck', shows: (s: State) => (s.ui.showing as number) >= 0, only: /:(present|show-|transition|tap-slide)/ },
])('$app: it presents only after its present command', async ({ app, shows, only }) => {
  await import(`../../src/apps/${app}/editor.ts`);
  const { part, faults } = partOf(app, APPS[app].texts[0]);
  const o = {
    only: (id: string) => only.test(id),
    node: (s: Record<string, State>) => (shows(s[app]) ? 'presenting' : 'editing'),
    trace: [{ id: 'present first', kind: 'before' as const, step: 'presenting', by: `${app}:present` }],
  };
  const graph = explore([part], { ...o, most: 120 });
  expect(graph.broken).toBeNull();
  expect(graph.states.some((s) => shows(s.state[app] as State))).toBe(true);
  expect(fuzz([part], { ...o, seed: 41, steps: 300 }).broken).toBeNull();
  expect([...faults.values()]).toStrictEqual([]);
});
