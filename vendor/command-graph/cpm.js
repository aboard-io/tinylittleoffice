// @ts-check
// Critical Path Method (CPM) scheduler for project plans, construction schedules, and migration waves.
// Supports FS (finish-to-start), SS (start-to-start), FF (finish-to-finish), and SF (start-to-finish)
// relationships with positive lag or negative lead, exact cycle detection, total/free float, and critical path.

/** @typedef {'FS' | 'SS' | 'FF' | 'SF'} DepKind */
/** @typedef {{ id: string, duration: number }} CpmTask */
/** @typedef {{ from: string, to: string, kind?: DepKind, lag?: number }} CpmDep */
/** @typedef {{ id: string, duration: number, es: number, ef: number, ls: number, lf: number, totalFloat: number, freeFloat: number, critical: boolean }} ScheduledTask */
/** @typedef {{ ok: true, duration: number, tasks: Record<string, ScheduledTask>, order: string[], criticalPath: string[] } | { ok: false, cycle: string[], error: string }} CpmResult */

/**
 * Compute forward and backward CPM passes over tasks and dependencies.
 * @param {readonly CpmTask[]} tasks
 * @param {readonly CpmDep[]} [deps]
 * @param {{ epsilon?: number }} [opts]
 * @returns {CpmResult}
 */
function schedule(tasks, deps = [], opts = {}) {
  const eps = opts.epsilon ?? 1e-9;
  /** @type {Map<string, CpmTask>} */ const byId = new Map();
  /** @type {Map<string, CpmDep[]>} */ const out = new Map();
  /** @type {Map<string, CpmDep[]>} */ const into = new Map();
  /** @type {Map<string, number>} */ const indeg = new Map();

  for (const t of tasks) {
    if (!Number.isFinite(t.duration) || t.duration < 0)
      return { ok: false, cycle: [t.id], error: `Task "${t.id}" has invalid duration ${t.duration}.` };
    if (byId.has(t.id))
      return { ok: false, cycle: [t.id], error: `Duplicate task "${t.id}".` };
    byId.set(t.id, t);
    out.set(t.id, []);
    into.set(t.id, []);
    indeg.set(t.id, 0);
  }

  for (const d of deps) {
    if (!byId.has(d.from) || !byId.has(d.to)) continue;
    if (d.from === d.to)
      return { ok: false, cycle: [d.from, d.to], error: `Task "${d.from}" depends on itself.` };
    out.get(d.from)?.push(d);
    into.get(d.to)?.push(d);
    indeg.set(d.to, (indeg.get(d.to) ?? 0) + 1);
  }

  // Kahn topological sort.
  /** @type {string[]} */ const queue = [];
  for (const [id, deg] of indeg) if (deg === 0) queue.push(id);
  /** @type {string[]} */ const order = [];
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    if (id === undefined) continue;
    order.push(id);
    for (const d of out.get(id) ?? []) {
      const next = (indeg.get(d.to) ?? 0) - 1;
      indeg.set(d.to, next);
      if (next === 0) queue.push(d.to);
    }
  }

  if (order.length < byId.size) {
    const stuck = [...indeg.entries()].filter(([, deg]) => deg > 0).map(([id]) => id);
    return {
      ok: false,
      cycle: findCycle(stuck, out),
      error: `Dependency cycle detected involving: ${stuck.slice(0, 6).join(', ')}.`,
    };
  }

  // Forward pass (ES / EF).
  /** @type {Map<string, number>} */ const es = new Map();
  /** @type {Map<string, number>} */ const ef = new Map();
  let duration = 0;
  for (const id of order) {
    const task = /** @type {CpmTask} */ (byId.get(id));
    let start = 0;
    for (const d of into.get(id) ?? []) {
      const kind = d.kind ?? 'FS';
      const lag = d.lag ?? 0;
      const pEs = es.get(d.from) ?? 0;
      const pEf = ef.get(d.from) ?? 0;
      if (kind === 'FS') start = Math.max(start, pEf + lag);
      else if (kind === 'SS') start = Math.max(start, pEs + lag);
      else if (kind === 'FF') start = Math.max(start, pEf + lag - task.duration);
      else start = Math.max(start, pEs + lag - task.duration); // SF
    }
    es.set(id, start);
    ef.set(id, start + task.duration);
    duration = Math.max(duration, start + task.duration);
  }

  // Backward pass (LS / LF).
  /** @type {Map<string, number>} */ const ls = new Map();
  /** @type {Map<string, number>} */ const lf = new Map();
  for (let i = order.length - 1; i >= 0; i--) {
    const id = /** @type {string} */ (order[i]);
    const task = /** @type {CpmTask} */ (byId.get(id));
    let finish = duration;
    for (const d of out.get(id) ?? []) {
      const kind = d.kind ?? 'FS';
      const lag = d.lag ?? 0;
      const sLs = ls.get(d.to) ?? duration;
      const sLf = lf.get(d.to) ?? duration;
      if (kind === 'FS') finish = Math.min(finish, sLs - lag);
      else if (kind === 'SS') finish = Math.min(finish, sLs - lag + task.duration);
      else if (kind === 'FF') finish = Math.min(finish, sLf - lag);
      else finish = Math.min(finish, sLf - lag + task.duration); // SF
    }
    lf.set(id, finish);
    ls.set(id, finish - task.duration);
  }

  // Build results with total float and free float.
  /** @type {Record<string, ScheduledTask>} */ const scheduled = {};
  /** @type {string[]} */ const criticalPath = [];
  for (const id of order) {
    const task = /** @type {CpmTask} */ (byId.get(id));
    const tEs = es.get(id) ?? 0;
    const tEf = ef.get(id) ?? 0;
    const tLs = ls.get(id) ?? 0;
    const tLf = lf.get(id) ?? 0;
    const totalFloat = Math.abs(tLs - tEs) <= eps ? 0 : tLs - tEs;
    let freeFloat = Math.max(0, duration - tEf);
    const succs = out.get(id) ?? [];
    if (succs.length > 0) {
      freeFloat = Infinity;
      for (const d of succs) {
        const kind = d.kind ?? 'FS';
        const lag = d.lag ?? 0;
        const sEs = es.get(d.to) ?? 0;
        const sEf = ef.get(d.to) ?? 0;
        let gap = 0;
        if (kind === 'FS') gap = sEs - lag - tEf;
        else if (kind === 'SS') gap = sEs - lag - tEs;
        else if (kind === 'FF') gap = sEf - lag - tEf;
        else gap = sEf - lag - tEs;
        freeFloat = Math.min(freeFloat, gap);
      }
      freeFloat = Math.abs(freeFloat) <= eps ? 0 : Math.max(0, freeFloat);
    }
    const critical = Math.abs(totalFloat) <= eps;
    scheduled[id] = { id, duration: task.duration, es: tEs, ef: tEf, ls: tLs, lf: tLf, totalFloat, freeFloat, critical };
    if (critical) criticalPath.push(id);
  }

  return { ok: true, duration, tasks: scheduled, order, criticalPath };
}

/**
 * Extract one representative cycle from the stuck node set.
 * @param {readonly string[]} stuck
 * @param {Map<string, CpmDep[]>} out
 * @returns {string[]}
 */
function findCycle(stuck, out) {
  const allowed = new Set(stuck);
  /** @type {Set<string>} */ const visited = new Set();
  /** @type {Map<string, number>} */ const onStack = new Map();
  /** @type {string[]} */ const stack = [];
  for (const root of stuck) {
    if (visited.has(root)) continue;
    /** @type {{ id: string, i: number }[]} */ const work = [{ id: root, i: 0 }];
    onStack.set(root, 0);
    stack.push(root);
    visited.add(root);
    while (work.length > 0) {
      const top = /** @type {{ id: string, i: number }} */ (work.at(-1));
      const next = (out.get(top.id) ?? []).filter(d => allowed.has(d.to))[top.i++];
      if (!next) {
        work.pop();
        stack.pop();
        onStack.delete(top.id);
        continue;
      }
      const at = onStack.get(next.to);
      if (at !== undefined) return [...stack.slice(at), next.to];
      if (!visited.has(next.to)) {
        visited.add(next.to);
        onStack.set(next.to, stack.length);
        stack.push(next.to);
        work.push({ id: next.to, i: 0 });
      }
    }
  }
  return [...stuck];
}

export { schedule };
