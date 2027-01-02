# command-graph

Declare your application's commands as data. Zero dependencies, no build step, plain ES modules.

## Core concepts

These seven terms are shared across `command-graph` and [`zoom-atlas`](https://github.com/ftrain/zoom-atlas):

- **Map** — everything the application understands and can do.
- **Goal** — what I want to accomplish.
- **Plan** — an authored example of accomplishing it.
- **Path** — a possible route from where I am now.
- **View** — a representation of some part of the map and its current state.
- **Studio** — a working collection of views assembled around my goal.
- **Atlas** — the system that instantiates, arranges and navigates them.

`command-graph` defines the **Map**, evaluates **Goals**, runs authored **Plans**, and discovers or rehearses **Paths**. Pair it with `zoom-atlas` to render **Views**, assemble **Studios**, and navigate them in an **Atlas**.

## Quickstart

Each command is a plain object with a description (`doc`), an optional JSON Schema (`input`), an availability check (`can`, returning `true` or a refusal reason), and a pure transition function (`does`) that returns state updates, undo instructions, follow-up commands, and async effects. From that single definition you get atomic execution, undo/redo, deterministic replay, keyboard conflict checking, interactive help, agent tools, and exhaustive state-space checks.

```js
import { createEngine, explore, replay } from 'command-graph';

const cart = {
  name: 'cart',
  state: { tea: 0 },
  commands: {
    put: {
      doc: 'Set the number of cups of tea',
      keys: 'T',
      input: {
        type: 'object',
        properties: { n: { type: 'integer', minimum: 0, maximum: 9 } },
        required: ['n'],
      },
      can: (c, a) => c.state.tea !== a.n || `There are ${a.n} already`,
      does: (c, a) => ({ set: { tea: a.n }, back: [['put', { n: c.state.tea }]] }),
    },
  },
};

const engine = createEngine({ parts: [cart] });
engine.run('cart:put', { n: 2 });               // { ok: true }
engine.run('cart:put', { n: 2 });               // { ok: false, why: 'There are 2 already' }
engine.run('undo');                             // restores { tea: 0 }
replay({ parts: [cart] }, engine.log).slices;   // reproduces the exact state without side effects

const graph = explore([cart]);                  // { whole: true, states: [10 of them], broken: null, ... }
```

## Two skills for agents

- [`skills/sync`](skills/sync/SKILL.md) moves everything an app does into command-graph, or brings a Map back in step with the code, and installs a test that fails when they drift apart.
- [`skills/rehearsal`](skills/rehearsal/SKILL.md) finds out how easy the app is to use, and makes it easier. Its [`CHECKS.md`](skills/rehearsal/CHECKS.md) lists every check by the question it answers.

Copy both folders into your agent's skills directory, side by side.

## API overview

| Export | Purpose |
| --- | --- |
| `createEngine`, `foretell`, `replay`, `part` | Run commands atomically with undo/redo, async effects, derived state, deterministic log replay, and pure speculative outcome preview (`engine.preview` / `foretell`). `part()` infers TypeScript types directly from `state` and `input` schemas. |
| `createLive`, `store` | The same command Map for an app that keeps its own stores. A command `acts` on them in place of returning a new state. One registry that grows as files load, keys by page, questions asked first, trial runs that are put back, and rules held against every command. See [An app with its own stores](#an-app-with-its-own-stores). |
| `judge`, `idle`, `manners`, `stepOf` | Rules as data, and a check that each of them can fail. `manners` are the ones that any app owes its user: no refusal without a reason, no refusal that changes something, nothing offered that is then refused, nothing done in silence. |
| `explore`, `fuzz`, `sweep`, `asItems` | Exhaustively visit reachable states (`explore`), run seeded random fuzzing with minimal counterexample shrinking (`fuzz`), or sweep every reachable command via BFS and `needs()` chaining (`sweep`). `asItems` converts a state graph into items for `zoom-atlas`. |
| `findPaths`, `goalPaths`, `matchGoals` | Compute shortest or k-shortest weighted simple paths over static directed Maps (`findPaths`), search a live engine for shortest command sequences reaching a Goal (`goalPaths`), and rank declared Goals by natural-language query (`matchGoals`). |
| `components`, `measure` | Measure structural Map health: iterative Tarjan strongly connected components, cyclomatic complexity, unreachable/unfinishable vertices, dead ends, cycles, bridges, DAG depth, and actor handoffs. |
| `checkTrace`, `auditTrace` | Evaluate temporal trace invariants (`before`, `never`, `within`, `eventually`) over ordered histories or directly inside `explore()` and `fuzz()` via the `trace` option. `explore` visits a state again when a rule remembers a different history. |
| `checkup` | One call that runs every check needing only the parts. Returns `findings` (each a `bug` or a `look`, with the way there) and `next`: the checks this app still lacks, and why. |
| `structure`, `traps`, `coupling`, `regroup` | Mark Goals and roles on an explored graph, find states where every Goal is lost, and find commands that sit in the wrong module. |
| `habits`, `detour` | From real logs: which commands follow which, and how much longer people's Paths are than the shortest one. |
| `outline`, `drift` | Save the shape of an app as JSON, and say what a change did to it. |
| `clusterMap`, `connectedComponents`, `schedule` | Cluster any weighted graph into modules, and compute a critical-path schedule. Both work on data you pass in, not on the Map. |
| `createHelp`, `vouch` | Search commands (`find`), inspect arguments and prerequisites (`about`), compute prerequisite paths (`way`), suggest valid next actions (`next`), and summarize session friction (`friction`). `vouch` verifies help metadata across reachable states. |
| `createHand` | Model pointer actions (hover, press, double-press, drag, context-press, scroll, pinch) on named surfaces using domain coordinates rather than raw pixels. Works identically in Node and in the browser. |
| `rehearse`, `compare`, `sheet` | Run tasks against a fresh application stage with simulated or LLM players, compare effort and pass/fail regressions across changes, and generate a public command reference sheet. |
| `createCommandMap`, `roleAllowed`, `selectCommands`, `compileMap`, `createPreview` | Project public commands into frozen JSON controls with optional `actor` role scoping, scope them into Views, compile stable View plans, and manage cancellable latest-wins async previews. |
| `tour`, `follow`, `pairs` | Generate minimal gesture tours covering every state transition of a control (`tour`), execute them (`follow`), and compute pairwise condition coverage (`pairs`). |
| `stroll`, `acts` | Run seeded random walks against a live application (Playwright, server, or async program), checking invariants after each step and shrinking failures. |
| `clashes`, `keyOf`, `keyName` | Normalize keyboard events, format human-readable shortcut names, and detect conflicting shortcuts minus documented exceptions. |
| `agree`, `mentions`, `planted`, `ratchet`, `residue`, `smells`, `verdict` | Focused test helpers from `command-graph/testing` for model/command agreement, stale command names in docs and code, mutation checks, shrinking budgets, round-trip diffs, rendered-text checks, and blind A/B judgments. |
| `command-graph/page` | DOM invariant checks (`look()`): visible focus, single modal dialog, no horizontal overflow, accessible control names, and minimum target sizes. |

External packages can contribute parts that plug straight into the same engine, log, and proofs. For example, [`zoom-atlas/earth`](https://github.com/ftrain/zoom-atlas/blob/main/docs/ZUI-EARTH.md) exports `earthPart`, a map-and-timeline part whose commands, shortcuts, and undo history share your engine.

`explore` verifies your command state machine in isolation. Use `stroll` to verify the live UI or server that renders it.

## An app with its own stores

`createEngine` holds the state, and its commands are pure. That is the better way for new work, because `explore` can then visit every state. An app that already has a document store and a screen can have the same Map over them:

```js
import { createLive, manners } from 'command-graph';

let doc = { name: 'Untitled' }, view = { page: 'list' };
const engine = createLive({
  holds: {
    doc: { get: () => doc, put: d => { doc = d; } },
    view: { get: () => view, put: v => { view = v; }, passing: true },   // where one is, and not what one made
  },
  context: () => ({ doc, view }),
  rules: [...manners, { id: 'named', says: 'A document always has a name', always: s => !!s.doc.name, breaks: [{ after: { doc: { name: '' } } }] }],
  check: true,                                                          // in tests
});
engine.add('doc', {
  rename: {
    doc: 'Give the document another name',
    input: { type: 'object', properties: { to: { type: 'string', minLength: 1 } }, required: ['to'] },
    can: (c, a) => c.doc.name !== a.to || 'It has that name',
    acts: (c, a) => { doc = { ...doc, name: a.to }; },
  },
  print: { doc: 'Print it', outside: 'it goes to the printer', acts: () => 'printed' },
});
engine.run('doc:rename', { to: 'Plan' });       // { ok: true, changed: true }
engine.run('doc:rename', { to: 'Plan' });       // { ok: false, why: 'It has that name', changed: false }
engine.preview('doc:rename', { to: 'X' }).changes; // one change, and doc is still 'Plan'
engine.preview('doc:print').why;                // 'doc:print cannot be only tried: it goes to the printer'
```

A rule looks at every state (`always`), at every step (`each`), or at a command as it is written (`written`, which `lint()` asks). Each carries `breaks`, cases that break it, and `idle(rules)` finds a rule that does not see its own. `manners` is what any app owes whoever asks. `undoing` is what undo owes, for a `history` that tells its `steps`.

Rules need no long session to look at a command. `engine.check('doc:rename', { to: 'X' })` does it aside, undoes it, redoes it, holds every rule against what happened, and puts everything back. `engine.trial` gives the step itself. Run it for every command, in every document you have: it takes as long as the commands do.

State that a part keeps for itself is a store too: `engine.hold('deck', { get, put, passing: true })`, when its file is read. What is in no store no rule can see, and no trial puts back.

What is tried must not reach the world. Say `outside: 'what it reaches'` on a command that does, and have each door (a sound, a file, a dialog) ask first: `if (engine.reaches('printer')) return;`. It is true only while something is tried, and a command that reaches a door without saying so is a fault, `command.outside`. `light: what => what === 'repaint'` names the doors that do no harm. `own` on a command is for what only your app keeps with it.

`createHelp(engine)`, `createCommandMap(engine)`, `createHand(engine)`, `sweep(engine)` and `acts(engine)` take it as it is. `explore`, `replay` and `fuzz` need pure parts.

## Checking a whole Map

Four checks answer four questions. Run them together in one test:

```js
import { explore, fuzz, measure, sweep } from 'command-graph';

const order = {
  node: s => s.order.status,        // names each state for the rules
  trace: [{ id: 'paid-first', kind: 'before', step: 'shipped', by: 'order:pay' }],
};
const graph = explore(parts, order);
assert.equal(graph.broken, null);                                // no rule is broken
if (!graph.whole) assert.equal(fuzz(parts, { ...order, steps: 100, walks: 16 }).broken, null);
const { defects, unreached } = sweep(parts);
assert.deepEqual([defects, unreached], [[], []]);                // every command can be reached and does something
assert.deepEqual(measure(graph).deadEnds, []);                   // nobody gets stuck
```

- A `trace` rule is about the order of steps: `before`, `never`, `within` or `eventually`. Two ways can lead to the same state and only one of them break the rule, so `explore` follows each rule along every way and returns the shortest that breaks it. When `whole` is false, some inputs or states were not tried. Give `words` for the inputs, or walk at random as well.
- `fuzz` starts again from the beginning for each of its `walks`. Use many short ones: a long walk tries what comes first only once.
- `sweep` reports a command that throws (`crash`), one that `can` allows and the engine refuses (`offered-refused`), and one that changes nothing, says nothing and begins nothing (`silent`). It tries each command with its `examples`, and with sample inputs from the schema where there are none.

## Derived state across views

When multiple views read and edit the same document, keep them decoupled: each view runs commands against the document and reads the resulting state without calling the other view. Express cross-part invariants in a single pure `derive(before, after)` function.

In this example, the shop holds one bag whenever the cart is non-empty:

```js
const bags = {
  name: 'bags',
  state: { held: false },
  commands: {
    turn: {
      doc: 'Toggle whether a bag is held',
      touch: 'inner',
      does: c => ({ set: { held: !c.state.held }, back: [['turn']] }),
    },
  },
};

const shop = {
  parts: [cart, bags],
  derive(before, after) {
    return before.cart !== after.cart && (after.cart.tea > 0) !== after.bags.held
      ? [['bags:turn']]
      : [];
  },
};

const order = createEngine(shop);
order.run('cart:put', { n: 2 });  // 2 cups, bag held
order.run('undo');                // 0 cups, bag released
replay(shop, order.log).slices;   // identical final state
```

`derive` runs once per top-level command if the state changed, receiving the snapshots before and after the command and its nested calls. Return full command names (`part:command`) and make sure each derived command provides a `back` entry for undo. Return all derived changes in one array—during verification, `derive` is called again on its own output, and requesting further changes is flagged as a fault. If any derived command is refused, the entire transaction rolls back. Undo executes `back`; redo and replay re-run `derive`. Only the original user request is recorded in the log.

## TypeScript inference

Wrap a part definition in `part()` to infer exact types from `state` and `input` schemas (including schema defaults) with zero duplicated declarations. `createEngine({ parts: [cart] }).slices.cart`, `derive`, `always`, and `world` all receive inferred types automatically.

```js
const cart = part({
  name: 'cart',
  state: { items: 0 },
  commands: {
    add: {
      doc: 'Add items to the cart',
      input: {
        type: 'object',
        properties: { n: { type: 'integer' } },
        required: ['n'],
      },
      does: (c, a) => ({ set: { items: c.state.items + a.n } }),
    },
  },
});
```

The package contains no `any` types. `npm run types` checks the source files, compares `index.d.ts` against `index.js`, and verifies negative type assertions.

## Async effects and stale revisions

Commands run synchronously. For network requests, file I/O, or other async work, return a `later` effect entry and handle the result in a `done` or `failed` command.

To guard against concurrent edits, increment a document revision on every change and pass it in the effect's `input`. In the `done` handler, compare `a.input.rev` against `c.state.rev`. If they differ, return only `{ say: 'The note changed. Try again.' }` so the stale response is acknowledged without overwriting newer state.

## Help, Goals, and Paths

Commands can include optional metadata so `createHelp(engine)` can guide users and agents toward their Goals:

```js
pay: {
  doc: 'Pay for the basket',
  words: ['buy', 'checkout'],
  examples: [{ say: 'pay for all items', args: {} }],
  can: c => c.state.tea > 0 || 'The basket is empty',
  needs: () => [['put', { n: 1 }]],
  next: () => [{ command: 'send', why: 'The order is paid and ready to ship' }],
  spares: ['put'],
  does: ...,
}

const help = createHelp(engine);
help.find('how do I check out'); // [{ id: 'cart:pay', example, ... }]
engine.run('cart:pay');          // { ok: false, why: 'The basket is empty' }
help.next();                     // [{ command: 'cart:put', args: { n: 1 }, why: 'Then Pay can be done' }]
help.friction();                 // { asked: 9, made: 3, went: 4, refused: 2, again: [...], ... }
```

To get from a sentence to commands, declare **Goals**. Each has a name, the words people use for it and a test of the state:

```js
const goals = [{ id: 'bought', name: 'Buy tea', words: ['purchase', 'order'], done: s => s.cart.paid }];

const [hit] = matchGoals(goals, 'I want to order tea');   // { goal, score }
goalPaths(engine, hit.goal, { most: 3 });                 // [{ steps: [['cart:put', { n: 1 }], ['cart:pay', {}]], cost: 2, slices }]
```

`goalPaths` tries commands aside, so the engine does not change. It returns different ways to the Goal, never one way with idle steps added to it. Give `weight(call)` to prefer some commands over others.

`roles` on a command only filter what help, maps and sweeps show to an `actor`. `engine.run()` does not enforce them: check permission in the host or the server.

- `part.hints(ctx)` returns context-sensitive next-step hints regardless of the previous command.
- `help.next()` filters hints to commands that are currently valid.
- `help.way(command, args)` computes a prerequisite Path using declared `needs`, falling back to a bounded breadth-first search over command examples if `engine.aside` is available.
- `help.friction()` highlights command-design issues: frequent navigation-only commands (`goes`), repeated single-step calls that need a batch argument (`spares`), excessive scalar inputs, and refusals without declared `needs`.

`createHelp` works with any object that exposes `registry.commands`, `can`, and `context`.

## Pointer simulation (Hand)

A command log alone misses pointer travel, scrolling, mode switches, and failed clicks. `createHand` records and replays pointer interactions as structured motions against named surfaces using domain coordinates (for example, `{ row: 2 }` or `{ bar: 4, pitch: 60 }`), never raw pixel positions.

```js
const hand = createHand({
  heard: engine.heard,
  goes: id => id === 'list:tool',
});

hand.put('rows', {
  box: () => ({ x, y, w, h }),
  point: ({ row }) => ...,
  place: p => ...,
  down, move, up, scroll,
});

hand.drag('rows', { row: 0 }, { row: 2 }); // { ok: true, did: ['list:move'], travel: 40 }
hand.press('rows', { row: 7 });            // { ok: false, why: 'It is out of sight. Scroll to it first' }
hand.reach('rows', { row: 7 });            // scrolls the target into view and logs the scroll
hand.friction();                           // { motions, made, about, idle, refused, between, scrolls, travel, goings }
hand.play(log);                            // replays the exact motions at any window size, or headlessly
```

Pass the same surface geometry and handlers that your UI uses so headless tests verify real behavior.

In the browser, `hand.saw(motion, fn)` logs an instant pointer event. For ongoing gestures such as drags, call `const m = hand.begin(motion)` on pointer-down and `m.end({ to })` on pointer-up (or `m.drop()` to discard) so all emitted commands are grouped under one motion. Pass `via` to `hand.drag('rows', from, to, keys, via)` to record curved or multi-segment strokes.

Wrap keyboard shortcuts, scripts, or agent calls in `hand.apart(() => ...)` so commands they trigger are not attributed to the last pointer motion. Hover movements are logged as `{ hand: 'over', on, at, via, travel }`. Delayed commands triggered asynchronously are attributed to the motion that caused them, never to an intervening hover.

## Rehearsals

See [`skills/rehearsal/SKILL.md`](skills/rehearsal/SKILL.md) for the full procedure and [`TESTING.md`](TESTING.md) for the full testing ladder.

A **tour** verifies that every transition of a control works. A **rehearsal** tests how well a player can accomplish a **Goal** using an authored **Plan** (or exploring on their own) across the **Map**, measuring the effort of the **Path** they take before and after a change.

1. **Define Goals and verification checks.** Write realistic user tasks with an independent `done(world)` check. Hold one task back from tuning.
2. **Run in Node.** Give each player a fresh headless stage with access to commands, `hand`, and `help`.
3. **Inspect friction.** Look for unnecessary travel, scrolling, view switches, refused commands, and silent help steps.
4. **Improve the Map.** Add batch arguments, clearer refusal reasons, better hints, or direct controls—prefer removing steps over adding features.
5. **Re-run and compare.** Check that effort fell without losing any completed Goal, then run the held-back task.
6. **Optional guest runs.** Give an LLM player only the task prompt and the public `sheet()` output (never the source code), and ask for concrete improvement wishes tied to specific log steps.

```js
import { rehearse, compare } from 'command-graph';

const add = {
  doc: 'Add one cup',
  does: c => ({ set: { tea: c.state.tea + 1 } }),
};

const runRound = commands =>
  rehearse({
    tasks: [
      {
        name: 'tea',
        ask: 'Put two cups in the basket',
        done: w => w.tea === 2 || 'Expected two cups',
      },
    ],
    players: [
      {
        name: 'shopper',
        play(task, { graph }) {
          if (graph.registry.commands.has('cart:put')) {
            graph.run('cart:put', { n: 2 });
          } else {
            graph.run('cart:add');
            graph.run('cart:add');
          }
        },
      },
    ],
    stage() {
      const graph = createEngine({ parts: [{ ...cart, commands }], now: () => 0 });
      return { graph, world: () => graph.slices.cart, close: () => graph.close() };
    },
  });

const before = await runRound({ add });
const after = await runRound({ add, ...cart.commands });
console.table(compare(before, after).shorter); // steps fell from 2 to 1
```

Every task and player must have a unique name. Players only receive `{ name, ask }`; only the harness sees `done` and `held`. Marking a task `held: true` verifies completion while excluding its cost from effort comparisons. `compare(before, after)` reports `shorter`, `longer`, `gained`, `lost`, and sets `worse: true` if any previously passing task fails.

Each recorded step includes `next` (the hints offered by `help` at that moment), `silent` (1-based step indices where help returned no hints), and `unsaid` (steps not predicted by the preceding hint). Stages with async work can implement `settled(fn)` so hints are re-read after pending operations complete.

Use `explore` when you need to prove a state is unreachable, browser checks to verify rendering, and user testing to evaluate aesthetic quality and real-world preferences.

## Projecting Views and compiling Maps

`createCommandMap(engine)` projects public commands into frozen, serializable JSON items suitable for a zoomable Atlas, a headless test harness, or a custom View:

```js
import { createCommandMap } from 'command-graph';

const map = createCommandMap(engine);
const item = map.read().find(x => x.key === 'cart:put');
console.log(item.fields, item.why);
const stop = map.subscribe(() => console.log(map.read()));
await map.run(item.key, { n: 3 });
stop();
```

Each item's `enabled` and `why` reflect running it with its currently shown field values. Fields stay editable when a required input is missing. Input properties map to typed fields (`choice`, `number`, `text`, `boolean`, `json`), and scalar command inputs map to a single field named `value`. Choice options preserve their exact JSON values.

Pass `{ placements }` (an array or a function) to give the same command multiple stable keys, translated labels, pre-bound arguments, groups, or presentation metadata:

```js
const presets = createCommandMap(engine, {
  placements: () => [
    { key: 'one', command: 'cart:put', bind: { n: 1 }, label: 'One cup', group: 'Tea' },
    {
      key: 'count',
      command: 'cart:put',
      group: 'Tea',
      meta: { icon: 'cup' },
      fields: [
        { name: 'n', label: 'Cups', kind: 'number', value: engine.slices.cart.tea, min: 0, max: 9, step: 1 },
      ],
    },
  ],
});
await presets.run('one');
```

- `read()` returns detached, frozen `MapItem` snapshots.
- `run(key, fields, { group })` re-resolves the placement, rejects unknown or bound fields, re-checks host availability, and invokes the underlying public command. Pass the same `group` across a drag gesture to coalesce undo history into one step.
- Setting `fields: []` explicitly hides any remaining unbound inputs.
- Host adapters may supply `fields(commandId, bind)` to compute dynamic choices or bounds from bound arguments; `map.run()` re-queries it on submit.
- Custom adapters only need `registry`, `can`, synchronous or async `run`, optional `pressed(id, bind)`, and `on` or `heard` for subscriptions. See [`index.d.ts`](index.d.ts) and [`test/map.test.js`](test/map.test.js).

### Scoping one Map into multiple Views

```js
import { selectCommands } from 'command-graph';

const quick = selectCommands(presets, ['one']);
const editable = selectCommands(presets, item => item.fields.length > 0);
```

Each View preserves map order, live subscriptions, gesture grouping, and shared undo history. Invoking a stale placement that has left the View is refused. Selection governs presentation only; authorization belongs in the host.

### Compiling a Studio from source data

When an application compiles an editable source into derived output—such as a print template generating a 48-label proof sheet—keep source controls separate from the generated preview and make committing explicit:

```js
import { compileMap, createPreview } from 'command-graph';

const controls = compileMap(engine, {
  project: () => [
    { key: 'copies', command: 'press:copies', group: 'Layout' },
    ...(source().copies === 1
      ? [{ key: 'pair', command: 'press:copies', group: 'Layout', bind: { value: 2 } }]
      : []),
  ],
  views: [{ key: 'sheet', label: 'Print sheet', groups: ['Layout'], role: 'proof' }],
});

const proof = createPreview({
  build: snapshot => imposeLabels(snapshot),
  publish: sheet => queueForNextFrame(sheet),
  failed: error => report(error),
});

const off = controls.subscribe(() => proof.request(structuredClone(source())));
// On teardown:
off();
proof.cancel();
```

- Keep placement **keys** stable and translate **labels** independently.
- `viewPlan` is pure serializable data (defaulting to one View per initial public group). Declare explicit Views when group rosters change dynamically; recompile to change the set of Views.
- `createPreview` serializes builds, skips superseded requests on both sides of `await`, ignores stale replies after `cancel()`, and publishes synchronously so the host keeps the last good output until the next safe swap boundary.
- Pass a factory `(options) => CommandMap` instead of an engine if your host wraps its own command adapter. See [`test/compiler.test.js`](test/compiler.test.js).

### Mounting the default Atlas UI

With both `command-graph` and `zoom-atlas` installed:

```js
import { createCommandAtlas } from 'zoom-atlas';

const app = createCommandAtlas('#workspace', engine); // or pass presets / compiled map
// On teardown:
app.destroy();
```

Atlas groups public commands into Views, displays their documentation, and generates forms from input schemas without executing commands on navigation. Custom Views and the default Atlas share the same Map and undo history. The engine, help, hand, and rehearsals all work without `zoom-atlas`.

## Development

All public types and contracts live in [`index.d.ts`](index.d.ts).

```sh
npm install
npm test                  # runs Node test suites (test/*.test.js)
npm run types             # strict TypeScript 7 check across JS, .d.ts, and negative tests
node test/page.browser.js # browser check for command-graph/page (requires Playwright)
```

`zoom-atlas` includes this repository as a git submodule at `ui/lib/command-graph` so pages can run directly without a build step. Keep all `import` and `export` statements in `.js` files single-line to stay compatible with `zoom-atlas/tools/atlas/plain.mjs`.

## Acknowledgements & License

The shortcut-conflict check with documented exceptions and the live-page random walk originated in TinyLittleOffice. The command engine originated in Zoom Atlas. MIT License.
