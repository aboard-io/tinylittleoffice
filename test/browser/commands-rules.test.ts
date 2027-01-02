// Each app's commands, held to rules in every state that a walk reaches. The commands run as they do on the page, through
// the one engine (src/kit/core/commands.ts). A second engine of command-graph's stands over them here: it does each command
// aside on an editor of its own, undoes it, does it again, and gives the rules what it saw. The rules are command-graph's
// `manners` and `undoing`, and our own: text in its standard form, and nothing presented but by the `present` command.
//
// Two walks. The first goes out from a small document, every command in every state, near ones first. The second takes
// random steps, far from the start, and says the shortest way to what it finds.
//
// The editors are never drawn, so a command that needs the caret or a box on the page is left out (NEEDS_PAGE);
// commands-walk.test.ts and commands-keys.test.ts run those, and offers.test.ts checks that what the drawer offers does something.
import { createLive, idle, judge, manners, stroll, undoing, type Json, type Live, type Rule, type RuleStep } from 'command-graph';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { apps } from '../../src/kit/core/apps.ts';
import { engine, inScope, run, type Command } from '../../src/kit/core/commands.ts';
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
type State = { text: string; view: { ui: Record<string, Json>; range: Json } };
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
  deck: { 'the rail of slides is not drawn': ['edit', 'back', 'up', 'down', 'indent', 'outdent', 'duplicate', 'copy', 'cut', 'paste', 'delete', 'extend', 'leave', 'all'].map((id) => `rows.${id}`) },
  calc: {
    'the caret is not in a line': ['done', 'back', 'move', 'choose', 'step', 'duplicate', 'remove'].map((id) => `calc.line.${id}`),
    'lines have no levels': ['rows.indent', 'rows.outdent'],
  },
  diagram: { 'no words are being typed': ['diagram.done'] },
  cal: { 'the focus is not on an entry': ['cal.entry.delete', 'cal.entry.duplicate'] },
  trip: { 'the map is not drawn': ['trip.insert.middle', 'trip.show'], 'stops have no levels': ['rows.indent', 'rows.outdent'] },
};

/** What is presented, by the app that does: the field that is 0 or more meanwhile. */
const SHOW: Record<string, string> = { deck: 'showing', trip: 'presenting' };
const shows = (app: string, s: Readonly<Record<string, Ed>>) => s.view?.ui[SHOW[app]] >= 0;
/** What is left of the package's rules, and why. */
const NOT_OURS: Record<string, string> = {
  'never-silent': 'a command may copy, scroll, open a dialog, or choose what is chosen already; offers.test.ts runs what the drawer offers on the page',
  'offered-is-done': 'a command of keys alone may find that it does not apply, and then the key goes on: `offered` below is for the rest',
};
const RULES: readonly Rule[] = [
  ...[...manners, ...undoing].filter((r) => !(r.id in NOT_OURS)),
  {
    id: 'offered',
    says: 'A command that a person can choose is done when it is offered',
    each: (s) => s.can !== true || s.ok || (s.own as Command | undefined)?.where.every((w) => w === 'keys-only'),
    breaks: [{ ok: false, own: { where: ['bar'] } }],
    fits: [{ ok: false, own: { where: ['keys-only'] } }],
  },
  {
    id: 'standard-form',
    says: 'The text is in its standard form',
    always: (s) => s.text === undefined || write(parse(s.text)) === s.text || JSON.stringify(s.text),
    breaks: [{ after: { text: '#   Loose' } }],
    fits: [{ after: { text: '# Plan\n' } }],
  },
  {
    id: 'present-first',
    says: 'Only the present command starts a presentation',
    each: (s) => Object.keys(SHOW).every((app) => !s.command.startsWith(`${app}.`) || s.command === `${app}.present` || shows(app, s.before) || !shows(app, s.after)),
    breaks: [{ command: 'deck.show.next', before: { view: { ui: { showing: -1 } } }, after: { view: { ui: { showing: 0 } } } }],
    fits: [{ command: 'deck.present', before: { view: { ui: { showing: -1 } } }, after: { view: { ui: { showing: 0 } } } }],
  },
];

/** An editor that is never on the page, so it does not draw. */
function open(app: string, s: State): Ed {
  const ed: Ed = document.createElement(`to-${app}-editor`);
  ed.requestUpdate = () => undefined;
  ed.value = s.text;
  ed.willUpdate(new Map([['value', '']]));
  for (const [k, v] of Object.entries(structuredClone(s.view.ui))) ed[k] = v;
  if (ed.rows) ed.rows.range = s.view.range && structuredClone(s.view.range);
  return ed;
}
const plain = (v: unknown): Json => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
/** A key as a handler gets it. */
function press(keys: string): KeyboardEvent {
  const mods = keys.split('+');
  const key = mods.pop() || '+';
  const e = new KeyboardEvent('keydown', { key: key === 'Space' ? ' ' : key, ctrlKey: mods.includes('Mod'), altKey: mods.includes('Alt'), shiftKey: mods.includes('Shift'), cancelable: true });
  Object.defineProperty(e, 'target', { value: document.createElement('div') });
  Object.defineProperty(e, 'composedPath', { value: () => [e.target] });
  return e;
}

/** An app to walk in: where it is, its commands and taps with what each is tried with, and one of them done. */
interface Lab {
  at: State;
  tries: [id: string, args: Json[]][];
  live: Live;
}
function labOf(app: string, text: string): Lab {
  const { keeps, taps, things = 3 } = APPS[app];
  let ed = open(app, { text, view: { ui: {}, range: null } });
  // (Chosen rows that are gone, or hidden by a fold, are let go as the page draws.)
  const view = () => ({ ui: Object.fromEntries(keeps.filter((k) => ed[k] !== undefined).map((k) => [k, plain(ed[k])])), range: ed.rows?.chosen().length ? plain(ed.rows.range) : null });
  const undone = (type: string) => ed[type === 'docundo' ? 'onUndo' : 'onRedo'](new CustomEvent(type, { cancelable: true }));
  const live = createLive({
    join: '.',
    log: 0,
    rules: RULES,
    holds: { text: { get: () => ed.value, put: () => undefined }, view: { get: view, put: () => undefined, passing: true } },
    context: (owner) => (owner === 'rows' ? ed.rows?.range && ed.rows : ed),
    // What is tried is done on an editor of its own, which is then dropped.
    aside: (f) => {
      const was = ed;
      ed = open(app, lab.at);
      try {
        return f();
      } finally {
        ed = was;
      }
    },
    history: {
      get canUndo() {
        return ed.canUndo;
      },
      get canRedo() {
        return ed.canRedo;
      },
      steps: () => ed.undo.length,
      undo: () => undone('docundo'),
      redo: () => undone('docredo'),
    },
  });
  const lab: Lab = { at: { text: ed.value, view: view() }, tries: [], live };
  for (const [name, tap] of Object.entries(taps)) {
    live.add('tap', {
      [name]: {
        doc: `Tap ${name}`,
        goes: true,
        input: { type: 'object', properties: { n: { type: 'integer', minimum: 0, maximum: things - 1 } }, required: ['n'] },
        can: (_, { n }) => !!tap(open(app, lab.at), n) || 'There is none',
        acts: (c, { n }) => void tap(c, n),
      },
    });
    lab.tries.push([`tap.${name}`, Array.from({ length: things }, (_, n) => ({ n }))]);
  }
  for (const c of [...inScope(app), ...(ed.rows ? (ROWS_COMMANDS as readonly Command[]) : [])]) {
    if (c.menu || OPENS.test(c.id) || NEEDS_PAGE.has(c.id)) continue;
    const keys = c.press ? c.keys!.split(' / ') : undefined;
    live.add(c.scope, {
      [c.id.slice(c.scope.length + 1)]: {
        get doc() {
          return c.id;
        },
        ...(keys && { input: { type: 'object', properties: { key: { type: 'string', enum: keys } }, required: ['key'] } }),
        can: (x) => (x ? engine.can(c.id, {}, { c: x } as { confirmed?: boolean }) : 'No rows are chosen'),
        // What waits (a file, the clipboard) has done here all that it does to the document.
        acts: (x, a) => {
          const r = run(c, x, keys && press(a.key));
          if (!(r instanceof Promise)) return r;
          r.catch(() => undefined);
        },
        own: c,
      },
    });
    lab.tries.push([c.id, keys ? keys.slice(0, 2).map((key) => ({ key })) : [{}]]);
  }
  return lab;
}
const after = (s: RuleStep) => s.after as unknown as State;

test('every app is here, and every rule sees what it is for', () => {
  expect(Object.keys(APPS).sort()).toStrictEqual(
    apps()
      .map((a) => a.id)
      .sort(),
  );
  expect(idle(RULES)).toStrictEqual([]);
});

test.each(Object.keys(APPS))(
  '%s: each command keeps the rules in every state near the start',
  async (app) => {
    await import(`../../src/apps/${app}/editor.ts`);
    const wrong = new Map<string, string>();
    const reached = new Set<string>();
    const all = new Set<string>();
    for (const text of APPS[app].texts) {
      const lab = labOf(app, text);
      const seen = new Set([JSON.stringify(lab.at)]);
      const queue = [lab.at];
      for (const at of queue) {
        lab.at = at;
        for (const [id, args] of lab.tries)
          for (const a of args) {
            all.add(id);
            const step = lab.live.trial(id, a)!;
            if (step.can !== true) continue;
            reached.add(id);
            for (const { id: rule, why } of judge(RULES, step)) if (!wrong.has(`${id} ${rule}`)) wrong.set(`${id} ${rule}`, `${id} breaks ${rule}: ${why}. From ${JSON.stringify(at)}`);
            const key = JSON.stringify(after(step));
            if (queue.length < 60 && !seen.has(key)) (seen.add(key), queue.push(after(step)));
          }
      }
    }
    expect([...wrong.values()]).toStrictEqual([]);
    const listed = Object.values(UNREACHED[app] ?? {}).flat();
    expect([...all].filter((id) => !reached.has(id)).sort(), 'give a text or a tap that reaches it, or list it in UNREACHED with why').toStrictEqual(listed.sort());
  },
  60_000,
);

test.each(Object.keys(APPS))(
  '%s: and on walks far from it',
  async (app) => {
    await import(`../../src/apps/${app}/editor.ts`);
    for (const [seed, text] of APPS[app].texts.entries()) {
      const lab = labOf(app, text);
      const first = lab.at;
      let last: RuleStep;
      const { broken } = await stroll({
        seed: seed + 1,
        steps: 150,
        start: () => void (lab.at = first),
        acts: lab.tries.map(([name, args]) => ({
          name,
          make: (rnd) => args[Math.floor(rnd() * args.length)],
          can: (_, a) => lab.live.apart(() => lab.live.can(name, a)) === true,
          do: (_, a) => {
            last = lab.live.trial(name, a)!;
            lab.at = after(last);
          },
        })),
        rules: { kept: () => judge(RULES, last).map((r) => `${r.id}: ${r.why}`)[0] ?? '' },
      });
      expect(broken).toBeNull();
    }
  },
  60_000,
);
