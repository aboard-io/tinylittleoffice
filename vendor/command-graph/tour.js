// @ts-check
// Control state-machine tours and pairwise testing (`tour`, `follow`, `pairs`).
// `tour` finds minimal transition paths covering every reachable edge of a widget state machine.
// `pairs` generates compact parameter combinations covering every pair of values. MIT
import { told } from './faults.js';

/** every way between states, walked: each way begins at the start, and ends there when it can
 *  @param {import('./index.js').Machine} m @returns {import('./index.js').Tour} */
function tour(m) {
  /** @type {Set<string>} */ const left = new Set(); const of = (/** @type {string} */ s) => m.states[s] || {}, key = (/** @type {string} */ s, /** @type {string} */ by) => s + '\n' + by;
  for (const [s, q] of Object.entries(m.states)) for (const [by, to] of Object.entries(q)) {
    if (!m.states[to]) throw new Error(`${s} goes by ${by} to ${to}, which is no state`);
    left.add(key(s, by));
  }
  /** the shortest way from a state to what is wanted @param {string} from @param {(s: string, by: string, to: string) => boolean} want */
  const way = (from, want) => {
    const seen = new Set([from]), next = /** @type {{ at: string, steps: import('./index.js').TourStep[] }[]} */ ([{ at: from, steps: [] }]);
    for (const q of next) for (const [by, to] of Object.entries(m.states[q.at] || {})) {
      const steps = [...q.steps, { from: q.at, by, to }];
      if (want(q.at, by, to)) return steps;
      if (!seen.has(to)) { seen.add(to); next.push({ at: to, steps }); }
    }
    return null;
  };
  /** @type {import('./index.js').TourStep[][]} */ const ways = []; const fresh = (/** @type {string} */ s, /** @type {string} */ by) => left.has(key(s, by));
  for (let first = way(m.start, fresh); first; first = way(m.start, fresh)) {
    const steps = [...first]; let at = first.reduce((_, q) => q.to, m.start);
    for (const q of steps) left.delete(key(q.from, q.by));
    // (on by what was not walked yet, for as long as that is the next step, and home)
    while (at !== m.start) {
      const on = Object.entries(of(at)).find(([by]) => fresh(at, by)); if (!on) break;
      left.delete(key(at, on[0])); steps.push({ from: at, by: on[0], to: on[1] }); at = on[1];
    }
    if (at !== m.start) { const home = way(at, (_, _by, to) => to === m.start); if (home) { steps.push(...home); for (const q of home) left.delete(key(q.from, q.by)); } }
    ways.push(steps);
  }
  const met = new Set(ways.flat().flatMap(q => [q.from, q.to])); met.add(m.start);
  return { ways, never: Object.keys(m.states).filter(s => !met.has(s)) };
}

/** every two conditions together at least once @template {Record<string, readonly unknown[]>} T @param {T} of
 *  @param {(c: { [K in keyof T]: T[K][number] }) => boolean} [can] which of them can be at all @returns {{ [K in keyof T]: T[K][number] }[]} */
function pairs(of, can = () => true) {
  const names = Object.keys(of); if (!names.length) return [];
  const lists = names.map(n => of[n] || []);
  const named = (/** @type {number[]} */ c) => /** @type {{ [K in keyof T]: T[K][number] }} */ (Object.fromEntries(names.map((n, i) => [n, lists[i]?.[c[i] ?? 0]])));
  let all = /** @type {number[][]} */ ([[]]), size = 0;
  for (const l of lists) all = all.flatMap(c => l.map((_, v) => [...c, v]));
  all = all.filter(c => can(named(c)));
  // (each two values together are a number. One condition that is alone is met with itself)
  const met = lists.flatMap((a, i) => lists.map((b, j) => ({ i, j, n: b.length, many: a.length * b.length })).filter(q => q.j > i || lists.length === 1)).map(q => ({ ...q, from: (size += q.many) - q.many }));
  const two = all.map(c => Int32Array.from(met, q => q.from + (c[q.i] ?? 0) * q.n + (c[q.j] ?? 0))), left = new Uint8Array(size);
  let rest = 0; for (const l of two) for (const p of l) if (!left[p]) { left[p] = 1; ++rest; }
  // (what one would add only grows less, so one that had less to add before is not counted again)
  const adds = new Int32Array(all.length).fill(met.length), chosen = rest ? [] : all.slice(0, 1).map(named);
  while (rest) {
    let best = 0, most = 0;
    for (const [i, l] of two.entries()) if ((adds[i] ?? 0) > most) { const n = adds[i] = l.reduce((s, p) => s + (left[p] ?? 0), 0); if (n > most) { most = n; best = i; } }
    chosen.push(named(all[best] ?? [])); for (const p of two[best] ?? []) if (left[p]) { left[p] = 0; --rest; }
  }
  return chosen;
}

/** Walk the real thing over its tour. `start` makes it anew for each way, `does` has what each step is, and `look` says what is wrong
 *  after a step, or nothing. What is told is the first fault of each way, with the steps to it
 *  @template R @param {import('./index.js').Walk<R>} o @returns {Promise<import('./index.js').Walked>} */
async function follow(o) {
  const { ways, never } = tour(o.machine), broken = /** @type {import('./index.js').Walked['broken']} */ ([]); let steps = 0;
  for (const way of ways) {
    const real = await o.start(), done = /** @type {string[]} */ ([]);
    for (const step of way) {
      done.push(step.by); ++steps;
      /** @type {string | null | undefined} */ let why; try { const does = o.does[step.by]; if (!does) throw new Error('nothing does ' + step.by); await does(real, step); why = await o.look(real, step); } catch (e) { why = told(e); }
      if (why) { broken.push({ way: done, state: step.to, why }); break; }
    }
  }
  return { ways: ways.length, steps, never, broken };
}
export { follow, pairs, tour };
