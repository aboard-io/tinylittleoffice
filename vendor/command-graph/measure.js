// @ts-check
// Structural health metrics for command Maps and state graphs.
// Computes strongly connected components (iterative Tarjan), reachability, finishability,
// dead ends, cycles, bridges, DAG depth, cyclomatic complexity, and actor handoffs. MIT
/** @typedef {import('./index.js').MeasureGraph} MeasureGraph */
/** @typedef {import('./index.js').MeasureVertex} MeasureVertex */
/** @typedef {import('./index.js').MeasureEdge} MeasureEdge */
/** @typedef {import('./index.js').MapMetrics} MapMetrics */
/** @typedef {import('./index.js').Graph} ExploredGraph */

const ANY = '*';

/** Normalize either an explicit MeasureGraph or an explore() Graph into canonical vertices, edges, entries, and goals.
 * @param {MeasureGraph | ExploredGraph} g */
function normalize(g) {
  if ('states' in g && 'steps' in g) {
    const vertices = g.states.map(s => ({ id: String(s.id), entry: s.id === 0, goal: false }));
    /** @type {readonly MeasureEdge[]} */ const edges = g.steps.map((s, i) => ({
      id: `${s.from}->${s.to}:${s.command ?? s.effect ?? s.outside ?? i}`,
      from: String(s.from),
      to: String(s.to),
      auto: !s.command,
      actor: !!s.command,
    }));
    return {
      vertices,
      edges,
      entries: vertices.length ? ['0'] : [],
      goals: /** @type {string[]} */ ([]),
    };
  }
  const entrySet = new Set(g.entries ?? []);
  const goalSet = new Set(g.goals ?? []);
  const vertices = g.vertices.map(v => typeof v === 'string'
    ? { id: v, entry: entrySet.has(v), goal: goalSet.has(v) }
    : { id: v.id, entry: Boolean(v.entry || entrySet.has(v.id)), goal: Boolean(v.goal || goalSet.has(v.id)) });
  const entries = vertices.filter(v => v.entry).map(v => v.id);
  const goals = vertices.filter(v => v.goal).map(v => v.id);
  return { vertices, edges: g.edges, entries, goals };
}

/** @param {readonly { id: string }[]} vertices @param {readonly MeasureEdge[]} edges @param {string} [skip] */
function adjacency(vertices, edges, skip) {
  /** @type {Map<string, MeasureEdge[]>} */ const out = new Map(vertices.map(v => [v.id, []]));
  /** @type {Map<string, MeasureEdge[]>} */ const into = new Map(vertices.map(v => [v.id, []]));
  for (const e of edges) {
    if (e.id === skip) continue;
    out.get(e.from)?.push(e);
    into.get(e.to)?.push(e);
  }
  return { out, into };
}

/** @param {readonly string[]} from @param {Map<string, MeasureEdge[]>} adj @param {(e: MeasureEdge) => string} end @param {string} [skip] */
function bfs(from, adj, end, skip) {
  const seen = new Set(from);
  const queue = [...from];
  for (let head = 0; head < queue.length; head++) {
    const v = queue[head];
    if (v === undefined) continue;
    for (const e of adj.get(v) ?? []) {
      if (e.id === skip) continue;
      const w = end(e);
      if (!seen.has(w)) {
        seen.add(w);
        queue.push(w);
      }
    }
  }
  return seen;
}

/** Iterative Tarjan strongly connected components in reverse topological order.
 * @param {MeasureGraph | ExploredGraph} g @returns {string[][]} */
function components(g) {
  const norm = normalize(g);
  const { out } = adjacency(norm.vertices, norm.edges);
  /** @type {Map<string, number>} */ const index = new Map();
  /** @type {Map<string, number>} */ const low = new Map();
  /** @type {Set<string>} */ const on = new Set();
  /** @type {string[]} */ const stack = [];
  /** @type {string[][]} */ const found = [];
  let n = 0;
  for (const { id: root } of norm.vertices) {
    if (index.has(root)) continue;
    /** @type {{ v: string, i: number }[]} */ const work = [{ v: root, i: 0 }];
    index.set(root, n);
    low.set(root, n++);
    stack.push(root);
    on.add(root);
    for (let top = work.at(-1); top; top = work.at(-1)) {
      const next = out.get(top.v)?.[top.i++];
      if (next) {
        const w = next.to;
        if (!index.has(w)) {
          index.set(w, n);
          low.set(w, n++);
          stack.push(w);
          on.add(w);
          work.push({ v: w, i: 0 });
        } else if (on.has(w)) {
          low.set(top.v, Math.min(low.get(top.v) ?? 0, index.get(w) ?? 0));
        }
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent.v, Math.min(low.get(parent.v) ?? 0, low.get(top.v) ?? 0));
      if (low.get(top.v) === index.get(top.v)) {
        /** @type {string[]} */ const comp = [];
        for (let w = stack.pop(); w !== undefined; w = stack.pop()) {
          on.delete(w);
          comp.push(w);
          if (w === top.v) break;
        }
        found.push(comp);
      }
    }
  }
  return found;
}

/** Measure structural health of a directed Map or an explored state graph.
 * @param {MeasureGraph | ExploredGraph} g @returns {MapMetrics} */
function measure(g) {
  const norm = normalize(g);
  const { vertices, edges, entries, goals } = norm;
  const steps = vertices.filter(v => !v.entry);
  const hasGoals = goals.length > 0;
  const { out, into } = adjacency(vertices, edges);
  /** @param {string} [skip] */
  const reach = skip => ({
    reached: bfs(entries, out, e => e.to, skip),
    finishing: hasGoals ? bfs(goals, into, e => e.from, skip) : new Set(),
  });
  const { reached, finishing } = reach();
  const comps = components(g);
  const cycles = comps
    .filter(c => c.length > 1 || (out.get(c[0] ?? '') ?? []).some(e => e.to === c[0]))
    .map(c => [...c].sort());

  // Partition into weakly connected components so bridge checks only traverse the edge's own component
  // (huge speedup for multi-workflow enterprise Maps with hundreds of independent workflows).
  /** @type {Map<string, number>} */ const weakOf = new Map();
  /** @type {string[][]} */ const weakVerts = [];
  /** @type {string[][]} */ const weakEntries = [];
  /** @type {string[][]} */ const weakGoals = [];
  const entrySet = new Set(entries);
  const goalSet = new Set(goals);
  for (const v of vertices) {
    if (weakOf.has(v.id)) continue;
    const cid = weakVerts.length;
    const verts = [];
    const ents = [];
    const gls = [];
    const stack = [v.id];
    weakOf.set(v.id, cid);
    while (stack.length > 0) {
      const cur = stack.pop();
      if (cur === undefined) break;
      verts.push(cur);
      if (entrySet.has(cur)) ents.push(cur);
      if (goalSet.has(cur)) gls.push(cur);
      for (const e of out.get(cur) ?? []) {
        if (!weakOf.has(e.to)) { weakOf.set(e.to, cid); stack.push(e.to); }
      }
      for (const e of into.get(cur) ?? []) {
        if (!weakOf.has(e.from)) { weakOf.set(e.from, cid); stack.push(e.from); }
      }
    }
    weakVerts.push(verts);
    weakEntries.push(ents);
    weakGoals.push(gls);
  }

  // Bridges: non-self-loop edges whose removal breaks reachability or finishability of any non-entry, non-goal vertex.
  const bridges = edges
    .filter(e => e.from !== e.to)
    .filter(e => {
      const cid = weakOf.get(e.from);
      if (cid === undefined) return false;
      const wEntries = weakEntries[cid] ?? [];
      const wGoals = weakGoals[cid] ?? [];
      const withoutReached = bfs(wEntries, out, x => x.to, e.id);
      const withoutFinishing = wGoals.length > 0 ? bfs(wGoals, into, x => x.from, e.id) : new Set();
      return (weakVerts[cid] ?? []).some(vid =>
        !entrySet.has(vid) &&
        !goalSet.has(vid) &&
        reached.has(vid) &&
        (!withoutReached.has(vid) || (hasGoals && finishing.has(vid) && !withoutFinishing.has(vid))),
      );
    })
    .map(e => e.id);

  // Longest path over the SCC condensation DAG from entries to goals (or to any vertex if no goals exist).
  /** @type {Map<string, number>} */ const compOf = new Map();
  comps.forEach((c, i) => { for (const v of c) compOf.set(v, i); });
  const best = new Array(comps.length).fill(-1);
  comps.forEach((c, i) => {
    let b = hasGoals ? (c.some(v => goalSet.has(v)) ? 0 : -1) : 0;
    for (const v of c) {
      for (const e of out.get(v) ?? []) {
        const j = compOf.get(e.to);
        const there = j === undefined || j === i ? -1 : (best[j] ?? -1);
        if (there < 0) continue;
        b = Math.max(b, there + 1);
      }
    }
    best[i] = b;
  });
  const depth = Math.max(0, ...entries.map(d => best[compOf.get(d) ?? -1] ?? 0));

  // Handoffs: actor edges leaving a non-entry vertex whose roles are disjoint from roles that brought work there.
  const isActor = (/** @type {MeasureEdge} */ e) => e.actor ?? !e.auto;
  /** @type {Map<string, Set<string>>} */ const brought = new Map();
  /** @param {string} v @param {Set<string>} [seen] @returns {Set<string>} */
  const cameBy = (v, seen = new Set()) => {
    const had = brought.get(v);
    if (had) return had;
    if (seen.has(v)) return new Set();
    seen.add(v);
    /** @type {Set<string>} */ const acc = new Set();
    for (const e of into.get(v) ?? []) {
      const roles = isActor(e) ? (e.anyone ? [ANY] : (e.roles ?? [])) : e.auto ? cameBy(e.from, seen) : [];
      for (const r of roles) acc.add(r);
    }
    brought.set(v, acc);
    return acc;
  };
  let handoffs = 0;
  for (const v of steps) {
    const came = cameBy(v.id);
    if (!came.size) continue;
    for (const e of (out.get(v.id) ?? []).filter(isActor)) {
      if (e.roles?.length && !e.roles.some(r => came.has(r))) handoffs++;
    }
  }

  /** @type {Record<string, { edges: number, vertices: number }>} */ const byActor = {};
  /** @type {Map<string, Set<string>>} */ const actorVertices = new Map();
  for (const e of edges) {
    for (const r of e.roles ?? []) {
      if (!byActor[r]) {
        byActor[r] = { edges: 0, vertices: 0 };
        actorVertices.set(r, new Set());
      }
      byActor[r].edges++;
      actorVertices.get(r)?.add(e.from);
    }
  }
  for (const [r, set] of actorVertices) {
    const row = byActor[r];
    if (row) row.vertices = set.size;
  }

  return {
    vertices: vertices.length,
    edges: edges.length,
    entries: entries.length,
    cyclomatic: edges.length - vertices.length + 2 * entries.length,
    unreachable: steps.filter(v => !reached.has(v.id)).map(v => v.id),
    unfinishable: hasGoals ? steps.filter(v => reached.has(v.id) && !finishing.has(v.id)).map(v => v.id) : [],
    deadEnds: steps.filter(v => !v.goal && !(out.get(v.id) ?? []).length).map(v => v.id),
    cycles,
    bridges,
    depth,
    handoffs,
    byActor,
  };
}

export { components, measure };
