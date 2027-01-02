# Testing an application with command-graph

A **Map** lists every command a user or agent can invoke in your application. For example, in a notes app, both a toolbar button and a keyboard shortcut may dispatch `notes:rename`. If undo drops the title, start testing at that command.

Run the cheapest check that can catch the bug you care about. Skip unrelated suites, and keep the browser closed during the core edit-and-verify loop.

## Your app's strategy

Start with one call. It runs every check that needs only your parts, and its `next` list says which checks your app still lacks and why:

```js
import { checkup } from 'command-graph';
import { parts } from './src/map.js';

const report = checkup(parts, { goals, node, trace, always, answers, words });
report.findings; // `bug`: wrong whatever the app is for. `look`: judge it. Each has the shortest way there
report.next;     // what to add, and the reason in this app
report.whole;    // false: only part of the graph was seen, so do what `next` says before you trust it
```

Then add four layers, in this order:

1. **Rules.** Say what must always hold (`always`), what must come first (`trace`), and what people come to do (`goals`). See [`skills/sync/WRITING-TESTS.md`](skills/sync/WRITING-TESTS.md).
2. **A lock.** Copy [`skills/sync/sync.test.js`](skills/sync/sync.test.js) into your tests. It fails when the Map, the code, the docs and the list of what the app does no longer agree.
3. **The interface.** Tour each control, and walk the live page (sections 2 and 3 below).
4. **Effort.** Rehearse the Goals, and look at real logs.

To choose a single check by the question it answers, read [`skills/rehearsal/CHECKS.md`](skills/rehearsal/CHECKS.md). To have an agent do all of this, give it the [`sync`](skills/sync/SKILL.md) skill, which also has a block for your `AGENTS.md`.

## 1. Test commands directly in Node

Exercise each command with its examples and schema-generated arguments. Verify that every call either succeeds or returns a clear refusal reason (`can` returns `true` or an explanation string).

After running a command and `undo`, compare the **entire** state slice—not just the edited field—to catch dropped sibling fields:

```js
import assert from 'node:assert/strict';
import { acts, createEngine, stroll } from 'command-graph';

const start = () => createEngine({ parts: [notes] });
const graph = start();
const before = structuredClone(graph.slices.notes);

const result = graph.run('notes:rename', { title: 'Shopping' });
assert.ok(result.ok, result.why);
assert.equal(graph.slices.notes.title, 'Shopping');

assert.ok(graph.run('undo').ok);
assert.deepEqual(graph.slices.notes, before);
assert.equal(graph.history.canUndo, false);
```

For small state spaces, call `explore([notes])` to exhaustively visit every reachable state. Inspect `broken` for counterexamples and `some` for inputs that were sampled rather than enumerated.

When steps must come in an order, pass `trace` rules to `explore` instead of writing walks by hand. Call `sweep([notes])` to see that every command can be reached and does something. [Checking a whole Map](README.md#checking-a-whole-map) has one test with all four checks.

For larger apps, use [`stroll`](walk.js) to run a seeded random walk and check invariants after every step. `acts(graph)` turns the engine's commands into randomized actions:

```js
const seed = 41;
const commands = acts(graph).map(({ name, make }) => ({
  name,
  make,
  do(g, args) {
    const r = g.run(name, args);
    assert.ok(r.ok || r.why, name);
  },
}));
const rules = {
  title(g) {
    if (!g.slices.notes.title) return 'Missing title';
  },
};
const { broken } = await stroll({ seed, start, acts: commands, rules });
if (broken) assert.fail(JSON.stringify({ seed, ...broken }));
```

When a rule fails, `stroll` prints the `seed` and `way`—the shortest shrunk sequence of steps that still triggers the failure. `again: false` indicates the failure did not reproduce deterministically.

### Check agreement between data claims and command guards

If your domain objects declare what operations should be valid (for example, `item.canPick`), compare those claims against `engine.can()` once per item type and relation:

```js
import { createEngine } from 'command-graph';
import { agree } from 'command-graph/testing';

const fruit = [
  { id: 'pear', pick: true },
  { id: 'plum', pick: false },
];
const shop = createEngine({
  parts: [
    {
      name: 'shop',
      commands: {
        pick: {
          doc: 'Pick fruit',
          input: { type: 'object', properties: { id: { type: 'string' } } },
          can: (_, a) => a.id === 'apple' || 'Out of stock',
          does: () => ({}),
        },
      },
    },
  ],
});

const { differ, unasked } = agree(
  fruit,
  {
    pick: { says: f => f.pick, ask: f => ['shop:pick', { id: f.id }] },
    sell: { says: () => true },
  },
  shop.can,
);
console.log(differ[0].can, unasked.length); // 'Out of stock' 2
```

When everything matches, both `differ` and `unasked` are empty. Omit `ask` or return `null` when a pair cannot be tested; it will remain listed in `unasked`.

### Check inverse commands for leftover state

`undo` restores a saved snapshot, so it cannot catch bugs where two opposite commands (such as split and join) fail to cancel out. Run both commands in sequence and compare the result with `residue()`:

```js
import { residue } from 'command-graph/testing';

const before = { parts: ['verse'], chords: [['C', 'G']] };
const after = { parts: ['verse'], chords: [['C', 'G'], ['C', 'G']] }; // split, then joined
console.log(residue(before, after)); // ['/chords/1']
```

Repeat the pair several times to ensure residue does not accumulate. Compare floating-point values within a tolerance before using them as lookup keys.

### Test resource limits

Limits should block adding new data, never removing, clearing, or reusing existing data. Fill each bounded collection to capacity and verify that delete, clear, and reuse commands still succeed.

### Separate stored values from displayed values

When a document stores one representation and displays another (for example, local time vs UTC, or pre-tax vs post-tax prices), document which representation each command accepts in `doc`. Test cases where stored and displayed values differ: set the displayed value, read it back, and assert they match.

### Keep documentation in sync with the Map

`mentions(engine, { 'help.md': text })` reports names of commands that no longer exist, with the likely new one, and commands that no text names. Write the reference itself from `sheet(engine)`. [`skills/sync/sync.test.js`](skills/sync/sync.test.js) does both.

## 2. Test controls and gestures in Node

Build a headless stage that runs your UI's real geometry and pointer handlers—do not duplicate app logic in tests. Drive it with [`createHand`](README.md#pointer-simulation-hand) using domain coordinates instead of raw pixels so logs replay across window sizes:

```js
const wide = makeNotesStage({ width: 900 });
const narrow = makeNotesStage({ width: 360 });
assert.ok(wide.hand.drag('notes', { row: 0 }, { row: 2 }).ok);
narrow.hand.play(wide.hand.log);
assert.deepEqual(narrow.world().notes, wide.world().notes);
```

Verify that:
- One `undo` reverses an entire drag gesture and restores the exact previous state.
- Canceling mid-drag leaves the exact same state object (`assert.strictEqual`) and does not add an undo entry.

### Cover each control's state machine once

Model each widget (slider, menu, drag handle) as a small state machine and use `tour()` to generate minimal gesture sequences that hit every transition. Run them with `follow()`:

```js
const slider = {
  start: 'free',
  states: {
    free: { down: 'held' },
    held: { move: 'held', up: 'free', cancel: 'free' },
  },
};
```

Use `pairs()` to test pairwise combinations of conditions (such as touch vs mouse inside a scrolling container) instead of the full Cartesian product.

### Sanity-check your own tests

Verify that a test actually catches the bug it targets by injecting a single-line mutation with `planted()`:

```js
import { planted, ratchet, smells } from 'command-graph/testing';

const faulty = planted(source, 'pick(row)', 'pick(row + 1)'); // throws unless match is unique
```

Track structural metrics (manual pointer captures, bundle bytes, long functions, hardcoded strings) with `ratchet()`, which fails on increases and lowers the ceiling whenever you improve:

```js
const check = ratchet('Pointer captures', places.length, savedLimit);
assert.ok(check.ok, check.say);
saveLimit(check.kept);
```

Before labeling a failure as pre-existing, run the same test against the previous commit. Maintain a shrinking allowlist of known failures.

### Test against all real content

Fixtures that only cover one valid schema variant can hide rendering bugs in production data. Run assertions across your full dataset, checking both visible and accessible text with `smells()`:

```js
for (const note of allNotes) {
  const { visible, spoken } = renderNote(note);
  assert.deepEqual(smells(visible + '\n' + spoken), [], note.id);
}
```

`smells()` flags any line containing `undefined`, `NaN`, `null`, or `[object Object]`. Share a single reader function across views so schema migrations cannot leave stale readers behind.

### Rehearse full Goals

Use a [rehearsal](README.md#rehearsals) to measure how easily a player can accomplish a complete Goal—including searching, editing, changing their mind, and undoing. Compare step counts, refusals, motions, and silences before and after each Map change.

Measure deterministic counts (commands, repaints, bytes, active voices). Only measure wall-clock elapsed time on an otherwise idle machine.

## 3. Inspect the live page once

After Node checks pass, open the real page once with your changed data to check layout, stacking, and clipping. When testing version upgrades, keep an older tab open across a server update and verify that incompatible requests fail with a clear message.

## 4. Human device check and review

List what headless simulation cannot verify and run a short check on a real device:
- Touch dragging and on-screen keyboard visibility (does the active field stay visible?).
- Screen-reader announcements and audio playback.

For blind visual or audio comparisons, hide labels and present each pair in both orders (A/B and B/A). Pass both choices (`1`, `2`, or `null` for a tie) to `verdict()` from `command-graph/testing`: `verdict(2, 1)` returns `'B'`, while `verdict(2, 2)` returns `'no difference'`.

| Question | Tool | Cost | Blind spot |
| --- | --- | --- | --- |
| Does undo restore state cleanly? | Engine + seeded `stroll` in Node | Milliseconds | Pointer wiring |
| Does each control transition work? | `createHand` + `tour` in Node | Milliseconds | Visual overlap and clipping |
| Can users accomplish the Goal easily? | `rehearse` in Node | Seconds per round | Real user intent |
| Does it render properly? | Live page with real data | One visit | Unchecked devices |
| How does it feel by touch, ear, or screen reader? | Human on device | Minutes | Rare command sequences |
