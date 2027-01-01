---
name: rehearsal
description: Rehearse a part of an application backed by command-graph by running simulated hands and guest models through real Goals in Node, measuring friction in the log, improving the Map, and re-running the same Goals. Use when the user asks to rehearse a feature or improve how a workflow, editor, or tool feels to use.
---

# Rehearsal

**Keep the browser closed.** Run the real application logic in Node with no screenshots, browser automation, or visual inference inside the rehearsal loop. If a player needs a screenshot to proceed, the **Map** is missing an observation. Expose that observation, argument, surface location, range, or refusal reason through the Map, then replay the same **Plan**. Keep rendering checks separate.

## Concepts

- **Map** — the application's commands, arguments, effects, availability rules, and help metadata.
- **Goal** — an observable outcome the user wants to accomplish.
- **Plan** — an authored example of trying to reach the goal (including realistic mistakes and reversals).
- **Path** — the route a player actually takes through the Map from current state toward the Goal.
- **Tour** — verifies every transition of a single control.
- **Rehearsal** — verifies how easily a player completes a full Goal across the Map.

Re-read observations after every edit or undo. Multiple Paths can satisfy the same Goal.

If no specific feature is named, list the application's parts and recommend which would benefit most from a rehearsal.

## Setup

1. **Build a headless stage.** Wire the application's real commands, geometry, and pointer handlers into a Node stage driven by `createHand`. Never copy application rules into the test.
2. **Author 3–5 Goals.** Express them as realistic user requests (for example, "create a bass line, add a melody, change your mind twice"), each with an independent `done(world)` check. Include undo or reversal in every Goal. **Hold one Goal back** (`held: true`) from tuning and run it at the end.
3. **Record a baseline.** Run the Goals against the unmodified app and save the metrics.

## Each round

1. **Play** each Goal with scripted players: one that knows the Map well, and one that relies on `help.find()` / `help.next()` and occasionally makes mistakes.
2. **Inspect the log** for pointer travel, scrolling, view switches, refused commands, and steps where `help.next()` returned nothing (`silent`). Identify the single largest source of friction.
3. **Improve the Map** with the smallest change that eliminates that friction (an argument that saves steps, a better default, a clearer refusal reason, a hint, or a direct control). Prefer removing steps over adding features.
4. **Re-run the same Goals** and compare against the baseline. Any previously passing Goal that now fails counts as a regression (`worse: true`), regardless of step savings.
5. **Optional guest runs.** Give separate low-effort model instances only the Goal prompt and the public `sheet()` output (never the source code). Ask each to complete the Goal and return up to three wishes tied to specific log steps. Optionally share logs and wish lists across guests to rank wishes and spot defects.
6. **Verify every reported defect in code** before fixing it. Prioritize wishes backed by evidence in the rehearsal log.

## Rules

- Keep Goals identical before and after each change. Avoid wall-clock timing and unseeded randomness.
- Stop when another round no longer meaningfully reduces effort, then verify the held-back Goal.
- After the headless loop finishes, inspect the real UI once at desktop and phone sizes.
- Metrics measure effort, not aesthetic quality. The application owner judges visual and musical quality directly.

## Using `command-graph/rehearse`

Import `{ rehearse, compare, sheet }` from `command-graph/rehearse` (or from `rehearse.js` in a checkout). Write a `stage()` factory that returns a fresh `{ graph, hand, help, world, close }` (or `{ registry, heard, ... }`) for each task and player:

```js
import { rehearse, compare, sheet } from 'command-graph/rehearse';

const runRound = stage =>
  rehearse({
    stage,
    players,
    tasks: tasks.filter(task => !task.held),
  });

const before = await runRound(originalStage);
const after = await runRound(changedStage);
console.table(after.table);

const diff = compare(before, after);
console.log(diff.lost, diff.gained, diff.shorter, diff.longer);
```

Inspect `after.takes` for step-by-step commands, `next` suggestions, hand `log`, `refused`, `silent`, `missing`, and `error`. Run held-back tasks at the end (or include them with `held: true` so they are verified without affecting effort comparisons).

For LLM guest players, pass `task.ask` and `sheet(stage.graph)` to the model, show the command result and help suggestions after each request, and return `{ wishes: [{ step: 1, wish: '...' }] }` (1-based step indices).

## Report format

Summarize: the Goals rehearsed; a before/after metrics table (motions, switches, refusals, Goals completed); what changed in the Map; guest wishes intentionally skipped and why; and remaining open doubts.
