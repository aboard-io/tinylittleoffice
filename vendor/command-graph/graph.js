// @ts-check
// State-space exploration and fuzzing for command Maps.
// `explore` performs exhaustive BFS over reachable states and effect outcomes.
// `fuzz` runs seeded random walks and shrinks any counterexample to a minimal path.
// Domain-agnostic and DOM-free; hosts supply external events via `outside`. MIT
import { createEngine } from './engine.js';
import { checkTrace, standing } from './invariants.js';
import { chance, made, range } from './json.js';
/** @typedef {import('./index.js').WalkOptions} Options */
/** @typedef {import('./index.js').Step} Step */
/** @typedef {import('./index.js').Json} Json */
/** @typedef {import('./index.js').Schema} Schema */
/** @typedef {import('./index.js').Waits} Waits */
/** @typedef {import('./engine.js').Slices} Slices */
/** @typedef {readonly import('./registry.js').Part[]} Parts */
/** @typedef {{ slices: Slices, waits: readonly Waits[] }} State what is so, and the effects that have not answered yet */
/** @typedef {{ to?: State, why?: string, broken?: string }} Went */
const TRIES = 200, NEAR = 24, STUCK = 50;

/** Inputs that a schema has: each choice, each number of a short range, and where there are too many the least and the most, with and without
 * what may be left out @param {Schema | undefined} s @param {(name: string) => readonly (string | number)[] | undefined} named what somebody said to try for a name
 * @param {(name: string) => void} some told of what has more than is tried here @param {string} [name] @returns {Generator<Json>} */
function* every(s, named, some, name = '') {
  if (s?.enum) yield* s.enum;
  else if (s?.type === 'boolean') yield* [false, true];
  else if (s?.type === 'string') { const l = named(name)?.filter(v => typeof v === 'string'); if (!l) some(name); yield* l ?? WORDS; }
  else if (s?.type === 'number' || s?.type === 'integer') {
    const l = named(name)?.filter(v => typeof v === 'number'), [least, most] = range(s), over = s.exclusiveMinimum;
    // (where only one end is said, the other is one step from it. What it must be over is not tried itself)
    let lo = least ?? Math.min(0, (most ?? 1) - 1); const hi = most ?? Math.max(1, lo + 1), n = hi - lo + 1;
    if (s.type === 'number' && over !== undefined && lo <= over) lo = over + (hi - over) / 2;
    if (l?.length) yield* l;
    else if (s.type === 'integer' && least !== undefined && most !== undefined && n <= NEAR) yield* [...Array(n).keys()].map(i => lo + i);
    else { if (lo !== hi) some(name); yield* new Set([lo, hi]); }
  }
  else if (s?.type === 'array') { if (s.maxItems !== 0 && s.maxItems !== 1) some(name); yield []; for (const q of every(s.items, named, some, name)) yield [q]; }
  else if (s?.type === 'object' || !s) {
    const l = Object.entries(s?.properties || {});
    /** @param {number} i @param {{ readonly [k: string]: Json }} got @returns {Generator<Json>} */
    const from = function* (i, got) {
      const at = l[i];
      if (!at) { yield got; return; }
      const [k, q] = at;
      if (!s?.required?.includes(k)) yield* from(i + 1, got);
      for (const v of every(q, named, some, k)) yield* from(i + 1, { ...got, [k]: v });
    };
    yield* from(0, {});
  } else yield null;
}
const WORDS = ['a', 'b'];

/** An engine with nothing outside it: where it begins, what can be tried, and where that leads
 * @param {Parts} parts @param {Options} o */
function model(parts, o) {
  /** @type {string[]} */ const faults = [];
  const e = createEngine({ ...o.engine, parts, check: true, still: true, fault: f => faults.push(`${f.at}: ${f.found}`) });
  const named = (/** @type {string} */ n) => o.words?.[n] ?? o.word?.(n), word = (/** @type {string} */ n) => (named(n) ?? WORDS).filter(v => typeof v === 'string');
  const commands = [...new Set(e.registry.commands.values())].filter(q => q.command.touch !== 'inner' && (o.only ? o.only(q.id) : q.owner !== ''));
  /** what must be so, and is not @param {State} s */
  const wrongIn = s => {
    try { const r = o.always?.(s.slices, s.waits); return r === undefined || r === true ? '' : r || 'what must always be so is not'; }
    catch (x) { return String(x); }
  };
  const nodeOf = o.node ?? ((/** @type {Slices} */ s) => JSON.stringify(s));
  /** @param {readonly import('./index.js').TraceStep[]} trace @param {boolean} ended */
  const traceWrong = (trace, ended) => {
    for (const rule of o.trace || []) {
      const res = checkTrace(rule, trace, ended);
      if (res.status === 'violation') return `trace invariant violated (${rule.id || rule.kind})`;
    }
    return '';
  };
  /** @param {State} s @param {Step} c @returns {Went} */
  function go(s, c) {
    if (c.outside) return next(s, s.waits, c.outside, c.args, true);
    const l = c.effect === undefined ? null : s.waits[c.wait ?? 0], rest = l ? s.waits.filter(q => q !== l) : s.waits;
    if (c.effect !== undefined && l?.effect !== c.effect) return { why: 'Nothing waits for that' };
    const name = l ? c.why === undefined ? l.done : l.failed : c.command;
    return next(s, rest, name, l ? c.why === undefined ? { input: l.input, answer: c.answer ?? null } : { input: l.input, why: c.why } : c.args, !!l);
  }
  /** @param {State} s @param {readonly Waits[]} rest what waits still @param {string | undefined} name @param {Json | undefined} args @param {boolean} told by the world, which cannot be refused @returns {Went} */
  function next(s, rest, name, args, told) {
    faults.length = 0;
    const r = name === undefined ? { to: s.slices, why: '' } : e.after(s.slices, name, args, told);
    if (faults[0]) return { broken: faults[0] };
    if (r.why || !r.to) return told ? { broken: `${name} did not take an answer: ${r.why}` } : { why: r.why };
    // (a newer one with the same key takes the place of an older one)
    const later = r.later ?? [], to = { slices: r.to, waits: [...rest.filter(q => !later.some(n => n.key !== undefined && n.key === q.key && n.owner === q.owner)), ...later] };
    const broken = wrongIn(to);
    return broken ? { to, broken } : { to };
  }
  /** what the world may answer, and what it may say of itself @param {State} s @returns {Step[]} */
  const answers = s => [...(o.outside?.(s.slices) || []).map(([outside, args = {}]) => ({ outside, args })), ...s.waits.flatMap((q, wait) => [...(o.answers?.[q.effect] ?? [null]).map(answer => ({ effect: q.effect, wait, answer })), { effect: q.effect, wait, why: 'failed' }])];
  return { start: /** @type {State} */ ({ slices: e.slices, waits: [] }), commands, named, word, go, answers, wrongIn, nodeOf, traceWrong };
}

/** Every state, from the first one out, so that what is found is found by the shortest way
 * @param {Parts} parts @param {Options} [o] @returns {import('./index.js').Graph} */
function explore(parts, o = {}) {
  const m = model(parts, o), most = o.most ?? 5000, first = m.wrongIn(m.start);
  /** @type {{ state: State, by: Step | null, up: number }[]} */ const states = [{ state: m.start, by: null, up: -1 }];
  /** @type {(Step & { from: number, to: number })[]} */ const steps = [], able = /** @type {Set<string>} */ (new Set());
  // (with trace rules, the same state reached by another history is another state where a rule remembers the difference)
  const key = (/** @type {State} */ s, /** @type {readonly import('./index.js').TraceStep[]} */ trace) => JSON.stringify([o.see ? o.see(s.slices) : s.slices, s.waits, ...(o.trace ?? []).map(q => standing(q, trace))]);
  const seen = new Map([[key(m.start, [{ to: m.nodeOf(m.start.slices) }]), 0]]);
  /** inputs of which only some were tried @type {Set<string>} */ const some = new Set();
  let whole = true, refused = 0;
  const calls = m.commands.flatMap(q => {
    const l = [...every(q.command.input, m.named, name => { some.add(`${q.id} ${name}`); }).take(TRIES + 1)];
    if (l.length > TRIES) some.add(q.id);
    if (some.size) whole = false;
    return l.slice(0, TRIES).map(args => ({ command: q.id, args }));
  });
  const way = (/** @type {number} */ i) => { const l = /** @type {Step[]} */ ([]); for (let at = states[i]; at?.by; at = states[at.up]) l.unshift(at.by); return l; };
  /** @param {number} i @returns {import('./index.js').TraceStep[]} */
  const traceOf = i => {
    /** @type {import('./index.js').TraceStep[]} */ const l = [];
    for (let at = states[i]; at; at = at.up >= 0 ? states[at.up] : undefined) {
      const by = at.by ? (at.by.command ?? at.by.effect ?? at.by.outside) : undefined;
      l.unshift({ to: m.nodeOf(at.state.slices), ...(by !== undefined ? { by } : {}) });
    }
    return l;
  };
  const graph = (/** @type {import('./index.js').Broken | null} */ broken) => { const leads = new Set(steps.flatMap(q => q.from === q.to ? [] : [q.from])); return { states: states.map((s, i) => ({ id: i, state: s.state.slices, waits: s.state.waits.length, by: s.by })), steps, refused, whole: whole && !broken, some: [...some], broken,
    never: m.commands.map(q => q.id).filter(id => !able.has(id)), stuck: broken || !whole ? [] : states.flatMap((_, i) => leads.has(i) ? [] : [i]) }; };
  const startBroken = first || (o.trace?.length ? m.traceWrong([{ to: m.nodeOf(m.start.slices) }], false) : '');
  if (startBroken) return graph({ why: startBroken, way: [] });
  for (const [i, { state }] of states.entries()) for (const c of [...calls, ...m.answers(state)]) {
    const r = m.go(state, c);
    if (r.broken) return graph({ why: r.broken, way: [...way(i), c] });
    if (!r.to) { ++refused; continue; }
    /** @type {import('./index.js').TraceStep[]} */ let trace = [];
    if (o.trace?.length) {
      const s1 = /** @type {Step} */ (c);
      const by = s1.command ?? s1.effect ?? s1.outside;
      trace = [...traceOf(i), { to: m.nodeOf(r.to.slices), ...(by !== undefined ? { by } : {}) }];
      const tb = m.traceWrong(trace, false);
      if (tb) return graph({ why: tb, way: [...way(i), c] });
    }
    if (c.command) able.add(c.command);
    const k = key(r.to, trace);
    let to = seen.get(k);
    if (to === undefined) {
      if (states.length >= most) { whole = false; continue; }
      seen.set(k, to = states.length);
      states.push({ state: r.to, by: c, up: i });
    }
    steps.push({ from: i, to, ...c });
  }
  if (o.trace?.length && whole) {
    const leads = new Set(steps.flatMap(q => q.from === q.to ? [] : [q.from]));
    for (let i = 0; i < states.length; ++i) {
      if (leads.has(i)) continue;
      const tb = m.traceWrong(traceOf(i), true);
      if (tb) return graph({ why: tb, way: way(i) });
    }
  }
  return graph(null);
}

/** Ways with one step less, with the answer to an earlier effect, or without two steps that need each other
 * @param {readonly Step[]} l @returns {Generator<Step[]>} */
function* smaller(l) {
  for (let i = l.length; i--;) yield l.toSpliced(i, 1);
  for (const [i, c] of [...l.entries()].reverse()) if (c.wait) yield l.with(i, { ...c, wait: c.wait - 1 });
  for (let i = l.length; i--;) for (let j = i; j--;) { const less = l.toSpliced(i, 1).toSpliced(j, 1); yield less; yield less.map((c, n) => n >= j && c.wait ? { ...c, wait: c.wait - 1 } : c); }
}

/** Far, by chance, where there are too many states to try all. The same seed goes the same way, and each of the `walks` has the next seed
 * @param {Parts} parts @param {Options & { seed?: number, steps?: number, walks?: number }} [o] @returns {import('./index.js').Fuzzed} */
function fuzz(parts, o = {}) {
  const m = model(parts, o), { seed = 1, steps = 1000, walks = 1 } = o;
  let refused = 0;
  /** what breaks when these are done one after another, and those that are refused are left out @param {readonly Step[]} l */
  const breaks = l => {
    let q = m.start;
    /** @type {import('./index.js').TraceStep[]} */ const tr = o.trace?.length ? [{ to: m.nodeOf(q.slices) }] : [];
    if (o.trace?.length) { const tb = m.traceWrong(tr, false); if (tb) return tb; }
    for (const c of l) {
      const r = m.go(q, c);
      if (r.broken) return r.broken;
      if (r.to) {
        q = r.to;
        if (o.trace?.length) {
          const by = c.command ?? c.effect ?? c.outside;
          tr.push({ to: m.nodeOf(q.slices), ...(by !== undefined ? { by } : {}) });
          const tb = m.traceWrong(tr, false);
          if (tb) return tb;
        }
      }
    }
    return '';
  };
  const first = breaks([]);
  if (first) return { tried: 0, refused: 0, broken: { why: first, way: [] } };
  for (let w = 0; w < walks; ++w) {
    const rnd = chance(seed + w);
    /** @template T @param {readonly T[]} l */
    const one = l => l[Math.floor(rnd() * l.length)];
    let s = m.start, row = 0;
    /** @type {Step[]} */ let way = [];
    /** @type {import('./index.js').TraceStep[]} */ let trace = [{ to: m.nodeOf(s.slices) }];
    for (let n = 0; n < steps; ++n) {
      const waits = m.answers(s);
      if (!m.commands.length && !waits.length) break;
      const q = !m.commands.length || waits.length && rnd() < 0.4 ? null : one(m.commands);
      const c = q ? { command: q.id, args: made(q.command.input, rnd, name => one(m.word(name)) ?? 'x') } : one(waits);
      if (!c) break;
      const r = m.go(s, c);
      let broken = r.broken || '';
      if (!broken && r.to && o.trace?.length) {
        const by = c.command ?? c.effect ?? c.outside;
        trace.push({ to: m.nodeOf(r.to.slices), ...(by !== undefined ? { by } : {}) });
        broken = m.traceWrong(trace, false);
      }
      if (!broken) {
        if (r.to) { s = r.to; way.push(c); row = 0; continue; }
        ++refused;
        // (where nothing goes any more, as when the work is finished, the rest of the steps are spent on another try from the start)
        if (++row >= STUCK) { s = m.start; way = []; row = 0; trace = trace.slice(0, 1); }
        continue;
      }
      way.push(c);
      for (let i = way.length - 2; i >= 0; --i) { const less = way.toSpliced(i, 1); if (breaks(less)) way = less; }
      for (let less = smaller(way).find(breaks); less; less = smaller(way).find(breaks)) way = less;
      return { tried: w * steps + n + 1, refused, broken: { why: breaks(way), way } };
    }
  }
  return { tried: walks * steps, refused, broken: null };
}

/** A graph as things for an atlas: each state feeds those that it leads to (flow.js) @param {ReturnType<typeof explore>} g */
const asItems = g => g.states.map(s => ({ id: String(s.id), kind: 'state', name: s.by ? (s.by.command ?? s.by.effect ?? s.by.outside ?? '').replace(/^.*:/, '') : 'start',
  note: s.by ? Object.values(s.by.args || {}).join(', ') || (s.by.why ?? '') : '', data: { state: s.state, to: [...new Set(g.steps.filter(q => q.from === s.id && q.to !== s.id).map(q => String(q.to)))] } }));

export { asItems, explore, fuzz };
