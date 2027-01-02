// @ts-check
// Questions asked of an explored graph and of real logs: which states no Goal can be reached from, which commands belong
// together, how far real work strays from the shortest Path, and what changed since the last version.
// Everything here is pure and returns plain data. `checkup.js` runs the cheap ones in one call. MIT
import { clusterMap } from './clusters.js';
import { createEngine } from './engine.js';
import { goalPaths } from './paths.js';
/** @import { Call, Detour, Drift, EngineOptions, Goal, Graph, JsonObject, Link, Logged, MeasureGraph, Outline, Regrouped, Step } from './index.js' */
/** @typedef {Readonly<Record<string, JsonObject>>} Slices */

const TURNS = new Set(['undo', 'redo']);
const nameOf = (/** @type {Step} */ s) => s.command ?? s.effect ?? s.outside ?? '';
const groupOf = (/** @type {string} */ id) => id.split(':')[0] ?? id;
const isDone = (/** @type {readonly Goal[]} */ goals, /** @type {unknown} */ state) => goals.some(g => g.done?.(/** @type {Slices} */ (state)));
const byWeight = (/** @type {Link} */ a, /** @type {Link} */ b) => b.weight - a.weight || a.from.localeCompare(b.from) || a.to.localeCompare(b.to);

/** An explored graph in the form that `measure`, `components` and `findPaths` read, with Goals and roles marked on it.
 * `node` folds states that mean the same into one vertex. Leave it out to find traps exactly: a folded vertex can hide one.
 * @param {Graph} graph
 * @param {{ node?: (state: Slices) => string, goals?: readonly Goal[], roles?: (command: string) => readonly string[] | undefined }} [o]
 * @returns {MeasureGraph} */
function structure(graph, { node, goals = [], roles } = {}) {
  const label = graph.states.map(s => node ? node(/** @type {Slices} */ (s.state)) : String(s.id));
  /** @type {Map<string, { id: string, entry: boolean, goal: boolean }>} */ const vertices = new Map();
  for (const [i, s] of graph.states.entries()) {
    const id = label[i] ?? '', had = vertices.get(id);
    vertices.set(id, { id, entry: i === 0 || !!had?.entry, goal: isDone(goals, s.state) || !!had?.goal });
  }
  /** @type {Map<string, import('./index.js').MeasureEdge>} */ const edges = new Map();
  for (const s of graph.steps) {
    const from = label[s.from] ?? '', to = label[s.to] ?? '', name = nameOf(s), id = `${from} -> ${to}: ${name}`;
    const may = s.command === undefined ? undefined : roles?.(s.command);
    if (from !== to && !edges.has(id)) edges.set(id, { id, from, to, auto: s.command === undefined, actor: s.command !== undefined, ...(may?.length && { roles: may }) });
  }
  return { vertices: [...vertices.values()], edges: [...edges.values()] };
}

/** States from which no Goal can be reached any more, by any Path that does not undo. @param {Graph} graph @param {readonly Goal[]} goals @returns {number[]} */
function traps(graph, goals) {
  /** @type {number[][]} */ const into = graph.states.map(() => []);
  for (const s of graph.steps) into[s.to]?.push(s.from);
  const able = new Set(graph.states.flatMap(s => isDone(goals, s.state) ? [s.id] : []));
  for (const id of able) for (const from of into[id] ?? []) able.add(from);
  return graph.states.flatMap(s => able.has(s.id) ? [] : [s.id]);
}

/** The Path with the fewest commands from the start to a state that passes. What the world answers costs nothing.
 * @param {Graph} graph @param {(state: Slices) => boolean | undefined} done @returns {Step[] | null} */
function wayTo(graph, done) {
  /** @type {(Step & { from: number, to: number })[][]} */ const out = graph.states.map(() => []);
  for (const s of graph.steps) out[s.from]?.push(s);
  /** @type {Map<number, { cost: number, step: (Step & { from: number, to: number }) | null }>} */ const best = new Map([[0, { cost: 0, step: null }]]);
  /** the states at this cost. `on` has those that are one command further */ let here = [0];
  while (here.length) {
    /** @type {number[]} */ const on = [];
    for (const id of here) {
      const at = best.get(id);
      if (!at) continue;
      if (done(/** @type {Slices} */ (graph.states[id]?.state))) {
        /** @type {Step[]} */ const way = [];
        for (let b = at; b.step; b = /** @type {typeof at} */ (best.get(b.step.from))) { const { from: _, to: __, ...step } = b.step; way.unshift(step); }
        return way;
      }
      for (const step of out[id] ?? []) {
        const cost = at.cost + (step.command === undefined ? 0 : 1), had = best.get(step.to);
        if (had && had.cost <= cost) continue;
        best.set(step.to, { cost, step });
        (cost === at.cost ? here : on).push(step.to);
      }
    }
    here = on;
  }
  return null;
}

/** Which commands open or close which others, read from an explored graph. `weight` is the share of the first one's moves (0 to 1) that
 * change whether the second can be done. Commands that touch the same data without changing each other's `can` are not seen here, and a
 * graph cut short by `most` has too few links.
 * @param {Graph} graph @returns {Link[]} */
function coupling(graph) {
  /** @type {Set<string>[]} */ const able = graph.states.map(() => new Set());
  for (const s of graph.steps) if (s.command) able[s.from]?.add(s.command);
  /** @type {Map<string, { moves: number, turns: Map<string, number> }>} */ const seen = new Map();
  for (const s of graph.steps) {
    if (!s.command || s.from === s.to) continue;
    const was = able[s.from] ?? new Set(), now = able[s.to] ?? new Set();
    const q = seen.get(s.command) ?? { moves: 0, turns: new Map() };
    seen.set(s.command, q);
    ++q.moves;
    for (const id of was.symmetricDifference(now)) if (id !== s.command) q.turns.set(id, (q.turns.get(id) ?? 0) + 1);
  }
  return [...seen].flatMap(([from, q]) => [...q.turns].map(([to, n]) => ({ from, to, weight: n / q.moves }))).sort(byWeight);
}

/** What real logs say about use: how often each command was done, and which one was done right after which. Refusals, undo, answers from
 * the world and what `skip` names (say, moving about) are left out, and do not break a pair. Repeats are for `help.friction()`.
 * @param {readonly (readonly Logged[])[]} logs one log per session @param {{ skip?: (command: string) => boolean }} [o]
 * @returns {{ used: Record<string, number>, links: Link[] }} */
function habits(logs, { skip } = {}) {
  /** @type {Map<string, number>} */ const used = new Map();
  /** @type {Map<string, Link>} */ const links = new Map();
  for (const log of logs) {
    let last = '';
    for (const q of log) {
      if (!('command' in q) || ('ok' in q && !q.ok) || ('inner' in q && q.inner) || TURNS.has(q.command) || skip?.(q.command)) continue;
      used.set(q.command, (used.get(q.command) ?? 0) + 1);
      if (last && last !== q.command) {
        const key = JSON.stringify([last, q.command]), had = links.get(key);
        links.set(key, { from: last, to: q.command, weight: (had?.weight ?? 0) + 1 });
      }
      last = q.command;
    }
  }
  return { used: Object.fromEntries([...used].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))), links: [...links.values()].sort(byWeight) };
}

/** Compare how commands are grouped now with how they pull on each other. `strays` are tied more to another group than to their own.
 * The links may come from `coupling` (for modules) or from `habits` (for menus).
 * @param {readonly Link[]} links @param {{ group?: (command: string) => string }} [o] group: where a command is now. Its part, when nothing is said
 * @returns {Regrouped} */
function regroup(links, { group = groupOf } = {}) {
  const ids = [...new Set(links.flatMap(l => [l.from, l.to]))].sort();
  const { clusters, modularity } = clusterMap(ids, links);
  const strays = ids.flatMap(command => {
    const own = group(command);
    /** @type {Map<string, number>} */ const pull = new Map();
    for (const l of links) if (l.from === command || l.to === command) { const g = group(l.from === command ? l.to : l.from); pull.set(g, (pull.get(g) ?? 0) + l.weight); }
    const [most] = [...pull].sort((a, b) => b[1] - a[1] || Number(b[0] === own) - Number(a[0] === own) || a[0].localeCompare(b[0]));
    return most && most[0] !== own ? [{ command, group: own, toward: most[0], pull: most[1], own: pull.get(own) ?? 0 }] : [];
  });
  return { groups: clusters.map(c => c.vertices), modularity, strays: strays.sort((a, b) => (b.pull - b.own) - (a.pull - a.own) || a.command.localeCompare(b.command)) };
}

/** How much longer a real way to a Goal was than the shortest one. The log is done again on an engine of its own, with no effects, until
 * the Goal is met. Give `engine.log`, or what `heard` told, which has the refusals too.
 * @param {EngineOptions} options what the app gives to `createEngine` @param {readonly Logged[]} log @param {Goal | ((state: Slices) => boolean)} goal
 * @param {import('./index.js').GoalPathsOptions} [o] @returns {Detour} */
function detour(options, log, goal, o = {}) {
  const start = () => createEngine({ ...options, still: true }), done = typeof goal === 'function' ? goal : goal.done;
  if (!done) throw Error('A detour needs a Goal that has `done`');
  const e = start(), met = () => done(/** @type {Slices} */ (e.slices));
  let taken = 0, refused = 0, undone = 0, reached = met();
  for (const q of log) {
    if (reached) break;
    if ('effect' in q) { e.answer(q); reached = met(); continue; }
    const r = 'at' in q ? e.again(q) : e.run(q.command, q.args);
    if (!('inner' in q && q.inner)) { ++taken; if (!r.ok) ++refused; if (r.ok && q.command === 'undo') ++undone; }
    reached = met();
  }
  // (what somebody did is tried too, so that the shortest way is never longer than theirs for want of an example)
  /** @type {Map<string, Call>} */ const calls = new Map();
  for (const q of log) if ('command' in q && !TURNS.has(q.command) && !('inner' in q && q.inner)) calls.set(JSON.stringify([q.command, q.args ?? {}]), [q.command, q.args ?? {}]);
  const way = goalPaths(start(), done, { ...o, most: 1, calls: [...(o.calls ?? []), ...calls.values()] })[0]?.steps ?? null;
  return { reached, taken, refused, undone, shortest: way ? way.length : null, extra: reached && way ? taken - way.length : null, way };
}

/** The shape of an app as a small piece of JSON, to keep beside the tests and compare with `drift`.
 * @param {Graph} graph @param {{ goals?: readonly Goal[], node?: (state: Slices) => string }} [o] @returns {Outline} */
function outline(graph, { goals = [], node } = {}) {
  const shape = node && structure(graph, { node });
  const ended = graph.stuck.filter(id => !isDone(goals, graph.states[id]?.state));
  return {
    whole: graph.whole,
    commands: [...new Set([...graph.never, ...graph.steps.flatMap(s => s.command ?? [])])].sort(),
    never: [...graph.never].sort(),
    goals: Object.fromEntries(goals.flatMap(g => { const { done } = g; return done ? [[g.id, wayTo(graph, s => done(s))?.filter(s => s.command).length ?? null]] : []; })),
    ...(shape && { nodes: shape.vertices.map(v => typeof v === 'string' ? v : v.id).sort(), moves: shape.edges.map(e => e.id).sort() }),
    counts: { states: graph.states.length, never: graph.never.length, stuck: ended.length, trapped: goals.some(g => g.done) ? traps(graph, goals).length : 0 },
  };
}

/** What changed between two outlines. `worse` says in words what a user loses, and is empty when nothing is lost.
 * @param {Outline} before @param {Outline} after @returns {Drift} */
function drift(before, after) {
  const only = (/** @type {readonly string[]} */ a, /** @type {readonly string[]} */ b) => a.filter(x => !b.includes(x));
  const sides = (/** @type {Outline} */ a, /** @type {Outline} */ b) => ({ commands: only(a.commands, b.commands), nodes: only(a.nodes ?? [], b.nodes ?? []), moves: only(a.moves ?? [], b.moves ?? []) });
  const named = !!before.nodes === !!after.nodes, added = sides(after, before), removed = sides(before, after);
  if (!named) for (const l of [added, removed]) { l.nodes = []; l.moves = []; }
  const goals = [...new Set([...Object.keys(before.goals), ...Object.keys(after.goals)])].sort().flatMap(id => {
    const was = before.goals[id], now = after.goals[id];
    return was === now ? [] : [{ id, before: was ?? null, after: now ?? null }];
  });
  const worse = [
    ...removed.commands.map(id => `${id} is gone`),
    ...only(after.never, before.never).map(id => `${id} can never be done`),
    ...goals.flatMap(g => !(g.id in after.goals) ? [`the Goal ${g.id} is gone`] : g.before === null ? [] : g.after === null ? [`${g.id} can no longer be reached`] : g.after > g.before ? [`${g.id} takes ${g.after} steps, and took ${g.before}`] : []),
    ...(after.counts.stuck > before.counts.stuck ? [`states with no way on: ${after.counts.stuck}, was ${before.counts.stuck}`] : []),
    ...(after.counts.trapped > before.counts.trapped ? [`states from which no Goal can be reached: ${after.counts.trapped}, was ${before.counts.trapped}`] : []),
  ];
  return { same: !goals.length && !worse.length && [added, removed].every(l => !l.commands.length && !l.nodes.length && !l.moves.length), added, removed, goals, worse };
}
export { coupling, detour, drift, habits, outline, regroup, structure, traps, wayTo };
