// @ts-check
// First-class Goals and weighted multi-path routing over static Maps and live engines.
// `findPaths` computes up to `most` shortest simple paths with custom weights and handoff tracking.
// `goalPaths` searches a live Engine/HelpSource for shortest command sequences reaching a Goal predicate.
// `matchGoals` ranks declared Goals against a natural-language query using stemming and synonyms. MIT
import { roleAllowed } from './map.js';
import { argsFor } from './sweep.js';
/** @import { Call, FindPathsOptions, Goal, GoalPath, GoalPathsOptions, HelpSource, JsonObject, PathEdge, Route } from './index.js' */

const ANY = '*';
const STOP = new Set('a an and any are as at be been being but by can could did do does doing done for from get gets getting go going got had has have having here how i if in into is it its just let like make makes me more most my need needs no not now of on one or our out over please should show so some still than that the their them then there these they thing things this those to too up us want was we were what when where which who whom whose why will with would you your'.split(' '));
/** @type {Record<string, string>} */
const DEFAULT_SYNONYMS = {
  sign: 'approv', accept: 'approv', signoff: 'approv', ok: 'approv', okay: 'approv',
  finish: 'complet', close: 'complet',
  ship: 'releas', launch: 'releas', live: 'releas',
  bin: 'cancel', drop: 'cancel',
  reject: 'declin', refus: 'declin',
};

/** @param {string} w @returns {string} */
function stem(w) {
  let s = w.toLowerCase().replace(/['’]s$/, '');
  if (s.length > 4) {
    s = s.replace(/ies$/, 'y').replace(/(ations?|ments?|ings?|edly|ed|als?|ers?|es|s|e)$/, (end, _g, at) => (at >= 3 ? '' : end));
  }
  if (s.length > 3) s = s.replace(/([^aeiouls])\1$/, '$1').replace(/([a-z]{3})ll$/, '$1l').replace(/e$/, '');
  return s;
}

/** @param {string} text @param {Record<string, string>} synonyms */
function tokens(text, synonyms) {
  const raw = text.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(raw.filter(w => !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(w => { const st = stem(w); return synonyms[st] ?? st; }))];
}

/** Count role handoffs and blocked edges along a candidate route.
 * @template {PathEdge} E
 * @param {readonly E[]} edges @param {string | readonly string[] | undefined} actor */
function summarizeRoute(edges, actor) {
  let handoffs = 0;
  /** @type {string[] | null} */ let prevRoles = null;
  /** @type {string[]} */ const blocked = [];
  for (const e of edges) {
    const allowed = roleAllowed(e.roles, actor);
    if (e.can === false || (!e.auto && !e.anyone && !allowed)) blocked.push(e.id);
    if (e.auto) continue;
    const cur = e.anyone ? [ANY] : (e.roles ? [...e.roles] : []);
    if (cur.length) {
      if (prevRoles && prevRoles.length && !cur.some(r => prevRoles?.includes(r))) handoffs++;
      prevRoles = cur;
    }
  }
  return { handoffs, blocked };
}

/** Find up to `most` shortest simple paths through a directed graph of command/transition edges.
 * Supports vertex goals, vertex sets, or custom edge/destination predicates, custom weights,
 * and optional actor role filtering (`allowHandoffs: false`).
 * @template {PathEdge} [E=PathEdge]
 * @param {readonly E[]} edges @param {FindPathsOptions<E>} options @returns {Route<E>[]} */
function findPaths(edges, options) {
  const { from, goal, most = 1, maxSteps = 32, actor, allowHandoffs = true, nonEmpty = false, weight } = options;
  if (most <= 0) return [];
  const isGoalFn = typeof goal === 'function';
  const goalSet = isGoalFn ? null : new Set(typeof goal === 'string' ? [goal] : goal);

  if (!isGoalFn && !nonEmpty && goalSet?.has(from)) {
    return [{ vertices: [from], edges: [], cost: 0, handoffs: 0, blocked: [] }];
  }

  // Group outgoing edges preserving caller order so `weight(edge, index)` sees per-vertex index.
  /** @type {Map<string, { edge: E, index: number }[]>} */ const out = new Map();
  for (const edge of edges) {
    if (!allowHandoffs && !edge.auto && !edge.anyone && !roleAllowed(edge.roles, actor)) continue;
    const list = out.get(edge.from);
    if (list) list.push({ edge, index: list.length });
    else out.set(edge.from, [{ edge, index: 0 }]);
  }

  /** @param {E} edge @param {number} index */
  const edgeCost = (edge, index) => {
    const c = weight ? weight(edge, index) : (edge.weight ?? 1);
    return Number.isFinite(c) && c >= 0 ? c : 1;
  };
  /** @param {E} edge */
  const matches = edge => (isGoalFn ? goal(edge, edge.to) : Boolean(goalSet?.has(edge.to)));

  // Fast Dijkstra when only the single shortest path is requested.
  if (most === 1) {
    /** @type {Map<string, { d: number, vertices: string[], edges: E[] }>} */
    const best = new Map([[from, { d: 0, vertices: [from], edges: [] }]]);
    const open = [from];
    /** @type {{ d: number, vertices: string[], edges: E[] } | null} */ let found = null;
    while (open.length) {
      open.sort((a, b) => (best.get(a)?.d ?? Infinity) - (best.get(b)?.d ?? Infinity));
      const at = /** @type {string} */ (open.shift());
      const here = /** @type {{ d: number, vertices: string[], edges: E[] }} */ (best.get(at));
      if (found && here.d >= found.d) break;
      if (here.edges.length >= maxSteps) continue;
      for (const { edge, index } of out.get(at) ?? []) {
        const d = here.d + edgeCost(edge, index);
        const nextEdges = [...here.edges, edge];
        const nextVertices = [...here.vertices, edge.to];
        if (matches(edge)) {
          if (!found || d < found.d) found = { d, vertices: nextVertices, edges: nextEdges };
          continue;
        }
        const had = best.get(edge.to);
        if (had && had.d <= d) continue;
        best.set(edge.to, { d, vertices: nextVertices, edges: nextEdges });
        if (!open.includes(edge.to)) open.push(edge.to);
      }
    }
    if (!found) return [];
    const { handoffs, blocked } = summarizeRoute(found.edges, actor);
    return [{ vertices: found.vertices, edges: found.edges, cost: found.d, handoffs, blocked }];
  }

  // Best-first simple-path enumeration for k-shortest paths (`most > 1`).
  /** @type {{ d: number, at: string, vertices: string[], edges: E[], seen: Set<string> }[]} */
  const queue = [{ d: 0, at: from, vertices: [from], edges: [], seen: new Set([from]) }];
  /** @type {Route<E>[]} */ const routes = [];
  /** @type {Set<string>} */ const emitted = new Set();
  const MAX_POP = Math.max(4000, most * 400);
  let popped = 0;

  while (queue.length && routes.length < most && ++popped <= MAX_POP) {
    queue.sort((a, b) => a.d - b.d || a.edges.length - b.edges.length);
    const cur = /** @type {typeof queue[number]} */ (queue.shift());
    if (cur.edges.length >= maxSteps) continue;
    for (const { edge, index } of out.get(cur.at) ?? []) {
      const d = cur.d + edgeCost(edge, index);
      const nextEdges = [...cur.edges, edge];
      const nextVertices = [...cur.vertices, edge.to];
      if (matches(edge)) {
        const sig = nextEdges.map(e => e.id).join('\0');
        if (!emitted.has(sig)) {
          emitted.add(sig);
          const { handoffs, blocked } = summarizeRoute(nextEdges, actor);
          routes.push({ vertices: nextVertices, edges: nextEdges, cost: d, handoffs, blocked });
        }
        continue;
      }
      if (cur.seen.has(edge.to)) continue;
      const seen = new Set(cur.seen);
      seen.add(edge.to);
      queue.push({ d, at: edge.to, vertices: nextVertices, edges: nextEdges, seen });
    }
  }
  return routes.sort((a, b) => a.cost - b.cost || a.edges.length - b.edges.length).slice(0, most);
}

/** Search a live Engine / HelpSource for up to `most` shortest valid command paths reaching a Goal predicate.
 * Uses `aside()` so the source engine is never mutated.
 * @param {HelpSource} source @param {Goal | ((slices: Readonly<Record<string, JsonObject>>) => boolean)} goal
 * @param {GoalPathsOptions} [options] @returns {GoalPath[]} */
function goalPaths(source, goal, options = {}) {
  const done = typeof goal === 'function' ? goal : goal.done;
  if (!done) return [];
  const { most = 3, maxStates = 500, maxDepth = 12, actor, weight, calls: more = [] } = options;
  const startSlices = /** @type {Readonly<Record<string, JsonObject>>} */ (source.slices ?? {});
  if (done(startSlices)) return [{ steps: [], cost: 0, slices: startSlices }];
  if (!source.aside) return [];

  const entries = [...new Map([...source.registry.commands.values()]
    .filter(q => q.command.touch !== 'inner' && !['undo', 'redo'].includes(q.id) && roleAllowed(q.command.roles, actor))
    .map(q => [q.id, q])).values()];

  const shown = entries.flatMap(q => argsFor(q.command).map(args => /** @type {Call} */ ([q.id, args]))), ids = new Set(entries.map(q => q.id));
  const calls = [...new Map([...shown, ...more.filter(c => ids.has(c[0]))].map(c => [JSON.stringify([c[0], c[1] ?? {}]), c])).values()];
  /** whether a way that was found is this one with idle steps left out @param {readonly Call[]} steps */
  const idle = steps => {
    const l = steps.map(c => JSON.stringify(c));
    return found.some(f => { let n = 0; for (const c of l) if (c === JSON.stringify(f.steps[n])) ++n; return n === f.steps.length; });
  };

  /** @typedef {{ cost: number, src: HelpSource, steps: Call[], been: readonly string[], done: boolean }} Way */
  const start = JSON.stringify(startSlices);
  /** @type {Way[]} */ const queue = [{ cost: 0, src: source, steps: [], been: [start], done: false }];
  /** how often each state was gone on from: as often as there are ways to find, because two ways can meet and part again */
  /** @type {Map<string, number>} */ const seen = new Map();
  /** @type {GoalPath[]} */ const found = [];
  const take = (/** @type {Way} */ w) => {
    if (!idle(w.steps)) found.push({ steps: w.steps, cost: w.cost, slices: /** @type {Readonly<Record<string, JsonObject>>} */ (w.src.slices ?? {}) });
  };

  while (queue.length && found.length < most) {
    queue.sort((a, b) => a.cost - b.cost || Number(b.done) - Number(a.done) || a.steps.length - b.steps.length);
    const cur = /** @type {Way} */ (queue.shift());
    if (cur.done) { take(cur); continue; }
    const at = cur.been.at(-1) ?? start, times = seen.get(at) ?? 0;
    if (times >= most || !times && seen.size >= maxStates) continue;
    seen.set(at, times + 1);
    if (cur.steps.length >= maxDepth) continue;
    for (const c of calls) {
      const to = cur.src.aside?.(c[0], c[1]);
      if (!to) continue;
      const nextSlices = /** @type {Readonly<Record<string, JsonObject>>} */ (to.slices ?? {});
      const stepCost = weight ? weight(c) : 1;
      const cost = cur.cost + (Number.isFinite(stepCost) && stepCost >= 0 ? stepCost : 1), steps = [...cur.steps, c];
      if (done(nextSlices)) {
        // (where steps weigh the same, the first found is the shortest. Where they do not, a longer one may still cost less)
        if (weight) queue.push({ cost, src: to, steps, been: cur.been, done: true });
        else { take({ cost, src: to, steps, been: cur.been, done: true }); if (found.length >= most) break; }
        continue;
      }
      const key = JSON.stringify(nextSlices);
      if (cur.been.includes(key) || (seen.get(key) ?? 0) >= most) continue;
      queue.push({ cost, src: to, steps, been: [...cur.been, key], done: false });
    }
  }
  return found.sort((a, b) => a.cost - b.cost || a.steps.length - b.steps.length);
}

/** Rank declared Goals against a natural-language query using stemming and synonyms.
 * @template {Goal} [G=Goal]
 * @param {readonly G[]} goals @param {string} query @param {{ most?: number, synonyms?: Record<string, string> }} [options]
 * @returns {{ goal: G, score: number }[]} */
function matchGoals(goals, query, options = {}) {
  const { most = 8, synonyms = DEFAULT_SYNONYMS } = options;
  const merged = synonyms === DEFAULT_SYNONYMS ? DEFAULT_SYNONYMS : { ...DEFAULT_SYNONYMS, ...synonyms };
  const asked = tokens(query, merged);
  if (!asked.length) return [];
  /** @type {{ goal: G, score: number }[]} */ const scored = [];
  for (const [i, goal] of goals.entries()) {
    const nameTokens = tokens(goal.name, merged);
    const idTokens = tokens(goal.id, merged);
    const wordTokens = (goal.words ?? []).flatMap(w => tokens(w, merged));
    const hitsOf = (/** @type {string[]} */ bag) => bag.filter(t => asked.includes(t)).length;
    const nameHit = hitsOf(nameTokens), idHit = hitsOf(idTokens), wordHit = hitsOf(wordTokens);
    const nameScore = nameTokens.length ? (nameHit ? nameHit + nameHit / nameTokens.length + 0.3 : 0) : 0;
    const idScore = idTokens.length ? (idHit ? idHit + idHit / idTokens.length : 0) : 0;
    const wordScore = wordTokens.length ? (wordHit ? wordHit + wordHit / wordTokens.length + 0.1 : 0) : 0;
    const score = Math.max(nameScore, idScore, wordScore) - i * 0.001;
    if (score > 0) scored.push({ goal, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, most);
}

export { findPaths, goalPaths, matchGoals };
