// @ts-check
// Modular decomposition for large command Maps: connected components and deterministic label-propagation
// clustering with cut-edge counts and Newman modularity, helping split 2,000-spec Maps into clean modules.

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
export function connectedComponents(vertices, edges) {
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

/**
 * Cluster a Map deterministically using weighted label propagation (zero random seed, reproducible output).
 * @param {readonly (string | ClusterVertex)[]} vertices
 * @param {readonly ClusterEdge[]} edges
 * @param {{ maxIterations?: number }} [opts]
 * @returns {ClusterResult}
 */
export function clusterMap(vertices, edges, opts = {}) {
  const maxIterations = opts.maxIterations ?? 20;
  const ids = [...new Set(vertices.map(v => typeof v === 'string' ? v : v.id))].sort();
  /** @type {Map<string, Map<string, number>>} */ const adj = new Map(ids.map(id => [id, new Map()]));
  let totalWeight = 0;
  let totalEdges = 0;

  for (const e of edges) {
    if (e.from === e.to || !adj.has(e.from) || !adj.has(e.to)) continue;
    const w = e.weight ?? 1;
    const a = /** @type {Map<string, number>} */ (adj.get(e.from));
    const b = /** @type {Map<string, number>} */ (adj.get(e.to));
    a.set(e.to, (a.get(e.to) ?? 0) + w);
    b.set(e.from, (b.get(e.from) ?? 0) + w);
    totalWeight += w;
    totalEdges++;
  }

  /** @type {Map<string, string>} */ const label = new Map(ids.map(id => [id, id]));
  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;
    for (const id of ids) {
      const nbrs = adj.get(id);
      if (!nbrs || nbrs.size === 0) continue;
      /** @type {Map<string, number>} */ const score = new Map();
      for (const [n, w] of nbrs) {
        const l = /** @type {string} */ (label.get(n));
        score.set(l, (score.get(l) ?? 0) + w);
      }
      let bestLabel = /** @type {string} */ (label.get(id));
      let bestScore = -1;
      for (const [l, s] of score) {
        if (s > bestScore || (s === bestScore && l.localeCompare(bestLabel) < 0)) {
          bestScore = s;
          bestLabel = l;
        }
      }
      if (bestLabel !== label.get(id)) {
        label.set(id, bestLabel);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Renumber labels deterministically in sorted vertex order.
  /** @type {Map<string, string[]>} */ const byRaw = new Map();
  for (const id of ids) {
    const l = /** @type {string} */ (label.get(id));
    const list = byRaw.get(l);
    if (list) list.push(id);
    else byRaw.set(l, [id]);
  }
  const ordered = [...byRaw.values()].sort((a, b) => (a[0] ?? '').localeCompare(b[0] ?? ''));
  /** @type {Record<string, number>} */ const membership = {};
  /** @type {Cluster[]} */ const clusters = ordered.map((verts, idx) => {
    for (const v of verts) membership[v] = idx;
    return { id: idx, vertices: verts, internalEdges: 0, externalEdges: 0 };
  });

  let cutEdges = 0;
  /** @type {Map<number, number>} */ const degreeSum = new Map();
  /** @type {Map<number, number>} */ const innerWeight = new Map();
  for (const e of edges) {
    if (e.from === e.to || !adj.has(e.from) || !adj.has(e.to)) continue;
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
