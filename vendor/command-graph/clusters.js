// @ts-check
// Modular decomposition for large command Maps: connected components and deterministic Louvain clustering
// with cut-edge counts and Newman modularity, helping split 2,000-spec Maps into clean modules.

/** @typedef {{ id: string }} ClusterVertex */
/** @typedef {{ from: string, to: string, weight?: number }} ClusterEdge */
/** @typedef {{ id: number, vertices: string[], internalEdges: number, externalEdges: number }} Cluster */
/** @typedef {{ clusters: Cluster[], membership: Record<string, number>, cutEdges: number, totalEdges: number, modularity: number }} ClusterResult */

/**
 * Find weakly connected components of an undirected/directed graph.
 * @param {readonly (string | ClusterVertex)[]} vertices
 * @param {readonly ClusterEdge[]} edges
 * @returns {string[][]}
 */
function connectedComponents(vertices, edges) {
  const ids = vertices.map(v => typeof v === 'string' ? v : v.id);
  /** @type {Map<string, string[]>} */ const adj = new Map(ids.map(id => [id, []]));
  for (const e of edges) {
    if (!adj.has(e.from) || !adj.has(e.to)) continue;
    adj.get(e.from)?.push(e.to);
    adj.get(e.to)?.push(e.from);
  }
  /** @type {Set<string>} */ const seen = new Set();
  /** @type {string[][]} */ const groups = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    /** @type {string[]} */ const comp = [];
    const stack = [id];
    seen.add(id);
    while (stack.length > 0) {
      const cur = /** @type {string} */ (stack.pop());
      comp.push(cur);
      for (const next of adj.get(cur) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    comp.sort();
    groups.push(comp);
  }
  groups.sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''));
  return groups;
}

/** A smaller difference than this is rounding, and moves nothing. */
const EPSILON = 1e-9;

/** @param {ArrayLike<number>} list @param {number} i */
const num = (list, i) => /** @type {number} */ (list[i]);

/**
 * Louvain community detection: each vertex joins the neighboring group that raises modularity most, then every
 * group becomes one vertex and the same is done again. When no group moves, single vertices are tried once more from
 * where they are now, until none of those moves either. Vertices are visited in index order and ties go to the lowest
 * group, so the same graph always gives the same groups.
 * @param {readonly Map<number, number>[]} links weight to each neighbor, in both directions, without self-links
 * @param {number} maxIterations passes over the vertices at each level
 * @returns {number[]} the group of each vertex
 */
function louvain(links, maxIterations) {
  const degrees = links.map(nbrs => [...nbrs.values()].reduce((a, b) => a + b, 0));
  const twoM = degrees.reduce((a, b) => a + b, 0);
  const alone = links.map((_, i) => i);
  if (twoM <= 0) return alone;

  let adj = links;
  let degree = degrees;
  /** where each vertex of this level begins */ let group = alone;
  /** the vertex of this level that each vertex of the graph is in */ let member = alone;
  for (;;) {
    group = [...group];
    /** @type {number[]} */ const total = adj.map(() => 0);
    group.forEach((c, i) => { total[c] = num(total, c) + num(degree, i); });
    const at = group;
    let moved = false;
    for (let iter = 0; iter < maxIterations; iter++) {
      let changed = false;
      adj.forEach((nbrs, i) => {
        const own = num(at, i);
        const k = num(degree, i);
        /** @type {Map<number, number>} */ const pull = new Map([[own, 0]]);
        for (const [j, w] of nbrs) pull.set(num(at, j), (pull.get(num(at, j)) ?? 0) + w);
        total[own] = num(total, own) - k;
        const gain = (/** @type {number} */ c) => (pull.get(c) ?? 0) - k * num(total, c) / twoM;
        let best = own;
        let most = gain(own);
        for (const c of [...pull.keys()].sort((a, b) => a - b)) {
          const g = gain(c);
          if (g > most + EPSILON) {
            most = g;
            best = c;
          }
        }
        total[best] = num(total, best) + k;
        if (best !== own) {
          at[i] = best;
          changed = true;
        }
      });
      if (!changed) break;
      moved = true;
    }
    if (!moved) {
      if (adj === links) return group;
      adj = links;
      degree = degrees;
      group = member;
      member = alone;
      continue;
    }

    // Each group is one vertex of the next level. What is inside it counts in its degree only.
    /** @type {Map<number, number>} */ const index = new Map();
    for (const c of group) if (!index.has(c)) index.set(c, index.size);
    const next = group.map(c => /** @type {number} */ (index.get(c)));
    /** @type {Map<number, number>[]} */ const joined = Array.from(index, () => new Map());
    /** @type {number[]} */ const sums = Array.from(index, () => 0);
    adj.forEach((nbrs, i) => {
      const a = num(next, i);
      const row = /** @type {Map<number, number>} */ (joined[a]);
      sums[a] = num(sums, a) + num(degree, i);
      for (const [j, w] of nbrs) {
        const b = num(next, j);
        if (a !== b) row.set(b, (row.get(b) ?? 0) + w);
      }
    });
    member = member.map(c => num(next, c));
    adj = joined;
    degree = sums;
    group = joined.map((_, i) => i);
  }
}

/**
 * Cluster a Map deterministically by modularity (Louvain; zero random seed, reproducible output whatever the order
 * of vertices and edges). Every cluster is connected. Edges without a positive weight are counted but pull nothing together.
 * @param {readonly (string | ClusterVertex)[]} vertices
 * @param {readonly ClusterEdge[]} edges
 * @param {{ maxIterations?: number }} [opts] passes over the vertices at each level (20)
 * @returns {ClusterResult}
 */
function clusterMap(vertices, edges, opts = {}) {
  const maxIterations = opts.maxIterations ?? 20;
  const ids = [...new Set(vertices.map(v => typeof v === 'string' ? v : v.id))].sort();
  const at = new Map(ids.map((id, i) => [id, i]));
  /** @type {Map<number, number>[]} */ const links = ids.map(() => new Map());
  /** @type {ClusterEdge[]} */ const pulling = [];
  let totalWeight = 0;
  let totalEdges = 0;

  for (const e of edges) {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (a === b || a === undefined || b === undefined) continue;
    const w = e.weight ?? 1;
    totalWeight += w;
    totalEdges++;
    if (!(w > 0)) continue;
    links[a]?.set(b, (links[a]?.get(b) ?? 0) + w);
    links[b]?.set(a, (links[b]?.get(a) ?? 0) + w);
    pulling.push(e);
  }

  // (a group can fall apart when what held it together moves on: each piece is then a cluster of its own)
  const group = louvain(links, maxIterations);
  const groupOf = (/** @type {string} */ id) => group[/** @type {number} */ (at.get(id))];
  const ordered = connectedComponents(ids, pulling.filter(e => groupOf(e.from) === groupOf(e.to)));
  /** @type {Record<string, number>} */ const membership = {};
  /** @type {Cluster[]} */ const clusters = ordered.map((verts, idx) => {
    for (const v of verts) membership[v] = idx;
    return { id: idx, vertices: verts, internalEdges: 0, externalEdges: 0 };
  });

  let cutEdges = 0;
  /** @type {Map<number, number>} */ const degreeSum = new Map();
  /** @type {Map<number, number>} */ const innerWeight = new Map();
  for (const e of edges) {
    if (e.from === e.to || !at.has(e.from) || !at.has(e.to)) continue;
    const ca = /** @type {number} */ (membership[e.from]);
    const cb = /** @type {number} */ (membership[e.to]);
    const w = e.weight ?? 1;
    degreeSum.set(ca, (degreeSum.get(ca) ?? 0) + w);
    degreeSum.set(cb, (degreeSum.get(cb) ?? 0) + w);
    if (ca === cb) {
      /** @type {Cluster} */ (clusters[ca]).internalEdges++;
      innerWeight.set(ca, (innerWeight.get(ca) ?? 0) + w);
    } else {
      cutEdges++;
      /** @type {Cluster} */ (clusters[ca]).externalEdges++;
      /** @type {Cluster} */ (clusters[cb]).externalEdges++;
    }
  }

  // Newman modularity Q = sum_c [ (in_c / m) - (deg_c / 2m)^2 ].
  let modularity = 0;
  if (totalWeight > 0) {
    const twoM = 2 * totalWeight;
    for (const c of clusters) {
      const inC = innerWeight.get(c.id) ?? 0;
      const degC = degreeSum.get(c.id) ?? 0;
      modularity += inC / totalWeight - (degC / twoM) ** 2;
    }
  }

  return { clusters, membership, cutEdges, totalEdges, modularity: Math.round(modularity * 10000) / 10000 };
}

export { clusterMap, connectedComponents };
