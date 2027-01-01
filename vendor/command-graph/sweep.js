// @ts-check
// Prerequisite-chaining coverage sweep over a command Map or live engine.
// Uses bounded BFS plus `needs()` prerequisite chaining to reach every reachable public command
// at least once, flagging crashes, offered-but-refused commands, and silent no-op commands. MIT
import { createEngine } from './engine.js';
import { range, same } from './json.js';
import { roleAllowed } from './map.js';
import { full } from './registry.js';
/** @typedef {import('./index.js').AnyPart} Part */
/** @typedef {import('./index.js').Call} Call */
/** @typedef {import('./index.js').Json} Json */
/** @typedef {import('./index.js').Schema} Schema */
/** @typedef {import('./index.js').HelpSource} HelpSource */
/** @typedef {import('./index.js').SweepOptions} SweepOptions */
/** @typedef {import('./index.js').SweepDefect} SweepDefect */
/** @typedef {import('./index.js').SweepReport} SweepReport */

const SAMPLES = 4;
const SAMPLE_WORDS = ['a', 'b'];

/** Generate a small bounded list of valid candidate arguments for a schema.
 * @param {Schema | undefined} s @param {(name: string) => readonly (string | number)[] | undefined} named @param {string} [name] @returns {Json[]} */
function sampleArgs(s, named, name = '') {
  if (!s) return [{}];
  if (s.enum?.length) return [...s.enum.slice(0, SAMPLES)];
  if (s.type === 'boolean') return [true, false];
  if (s.type === 'string') {
    const l = named(name)?.filter(v => typeof v === 'string');
    return l?.length ? l.slice(0, SAMPLES) : [...SAMPLE_WORDS];
  }
  if (s.type === 'number' || s.type === 'integer') {
    const l = named(name)?.filter(v => typeof v === 'number');
    if (l?.length) return l.slice(0, SAMPLES);
    const [least, most] = range(s);
    const over = s.exclusiveMinimum;
    let lo = least ?? Math.min(0, (most ?? 1) - 1);
    const hi = most ?? Math.max(1, lo + 1);
    if (s.type === 'number' && over !== undefined && lo <= over) lo = over + (hi - over) / 2;
    return lo === hi ? [lo] : [lo, hi];
  }
  if (s.type === 'array') {
    const inner = sampleArgs(s.items, named, name)[0];
    return inner === undefined ? [[]] : [[inner], []];
  }
  if (s.type === 'object') {
    const props = Object.entries(s.properties || {});
    const req = new Set(s.required || []);
    if (!req.size) return [{}];
    /** @type {Record<string, Json>} */ const base = {};
    for (const [k, prop] of props) {
      if (!req.has(k)) continue;
      base[k] = prop.default !== undefined ? prop.default : (sampleArgs(prop, named, k)[0] ?? null);
    }
    return [base];
  }
  return [null];
}

/** Reach every reachable public command using bounded BFS and `needs()` prerequisite chaining.
 * Accepts either a list of `Part`s (runs a clean checked engine) or a live `Engine` / `HelpSource`
 * (non-mutating, explored strictly through `aside()`).
 * @param {readonly Part[] | (HelpSource & { preview?(command: string, args?: Json): import('./index.js').Foretold })} target
 * @param {SweepOptions} [options] @returns {SweepReport} */
function sweep(target, options = {}) {
  const { words, only, maxStates = 500, maxDepth = 12, actor } = options;
  /** @type {string[]} */ const engineFaults = [];
  const isParts = Array.isArray(target);
  const owned = isParts
    ? createEngine({ parts: target, still: true, check: true, fault: f => engineFaults.push(`${f.at}: ${f.found}`) })
    : null;
  const root = owned ? owned.from(owned.slices) : /** @type {HelpSource & { preview?(command: string, args?: Json): import('./index.js').Foretold }} */ (target);
  const previewEngine = owned ?? (!isParts && typeof /** @type {{ preview?: unknown }} */ (target).preview === 'function' ? /** @type {{ preview(c: string, a?: Json): import('./index.js').Foretold }} */ (target) : null);

  const named = (/** @type {string} */ n) => words?.[n];
  const entries = [...new Map([...root.registry.commands.values()]
    .filter(q => q.command.touch !== 'inner' && !['undo', 'redo'].includes(q.id) && roleAllowed(q.command.roles, actor) && (!only || only(q.id)))
    .map(q => [q.id, q])).values()];
  const byId = new Map(entries.map(q => [q.id, q]));

  /** @param {typeof entries[number]} q @returns {Json[]} */
  const argsFor = q => {
    /** @type {Json[]} */ const out = [];
    for (const ex of q.command.examples || []) out.push(/** @type {Json} */ (ex.args ?? {}));
    if (!q.command.input?.required?.length && !out.some(a => same(a, {}))) out.unshift({});
    if (!out.length) out.push(...sampleArgs(q.command.input, named));
    return out;
  };
  const candidates = new Map(entries.map(q => [q.id, argsFor(q)]));

  /** @type {Set<string>} */ const reached = new Set();
  /** @type {Set<string>} */ const hadEffect = new Set();
  /** @type {Map<string, Call[]>} */ const silentWay = new Map();
  /** @type {SweepDefect[]} */ const defects = [];
  /** @type {Set<string>} */ const defectKeys = new Set();
  /** @param {SweepDefect} d */
  const record = d => {
    const key = `${d.command}\0${d.kind}\0${d.why}`;
    if (!defectKeys.has(key)) {
      defectKeys.add(key);
      defects.push(d);
    }
  };

  /** @type {{ src: HelpSource, way: Call[] }[]} */
  const queue = [{ src: root, way: [] }];
  /** @type {Set<string>} */ const seen = new Set([JSON.stringify(root.slices ?? {})]);

  /** Try running one call from a state, recording defects and returning the next state if it succeeded.
   * @param {HelpSource} src @param {Call[]} way @param {typeof entries[number]} q @param {Json} args */
  function attempt(src, way, q, args) {
    engineFaults.length = 0;
    /** @type {true | string} */ let ok;
    try { ok = src.can(q.id, args); } catch (err) {
      record({ command: q.id, kind: 'crash', why: String(err), way: [...way, [q.id, args]] });
      return null;
    }
    if (engineFaults[0]) {
      record({ command: q.id, kind: 'crash', why: engineFaults[0], way: [...way, [q.id, args]] });
      return null;
    }
    if (ok !== true) return null;

    engineFaults.length = 0;
    /** @type {HelpSource | null} */ let next = null;
    try { next = src.aside?.(q.id, args) ?? null; } catch (err) {
      record({ command: q.id, kind: 'crash', why: String(err), way: [...way, [q.id, args]] });
      return null;
    }
    if (engineFaults[0]) {
      record({ command: q.id, kind: 'crash', why: engineFaults[0], way: [...way, [q.id, args]] });
      return null;
    }
    if (!next) {
      record({ command: q.id, kind: 'offered-refused', why: `${q.id} reported can() === true but refused to run`, way: [...way, [q.id, args]] });
      return null;
    }
    reached.add(q.id);
    if (q.command.goes || !same(src.slices, next.slices)) {
      hadEffect.add(q.id);
    } else if (!hadEffect.has(q.id)) {
      let silent = true;
      if (owned) {
        const after = owned.after(/** @type {import('./engine.js').Slices} */ (src.slices), q.id, args, false);
        if (after.later?.length) silent = false;
        if (silent) {
          const prev = createEngine({ parts: /** @type {readonly Part[]} */ (target), still: true, from: { hand: () => ({ slices: /** @type {import('./engine.js').Slices} */ (src.slices), past: [], future: [], begun: 0, at: 0, waiting: [] }) } }).preview(q.id, args);
          if (prev.ok && (prev.said || prev.later.length || prev.changes.length)) silent = false;
        }
      } else if (previewEngine && way.length === 0) {
        const p = previewEngine.preview(q.id, args);
        if (p.ok && (p.said || p.later.length || p.changes.length)) silent = false;
      }
      if (!silent) hadEffect.add(q.id);
      else if (!silentWay.has(q.id)) silentWay.set(q.id, [...way, [q.id, args]]);
    }
    return next;
  }

  /** Follow declared `needs()` prerequisites recursively up to `depth` to unlock an unreached command.
   * @param {HelpSource} src @param {Call[]} way @param {typeof entries[number]} q @param {Json} args @param {number} depth @returns {{ src: HelpSource, way: Call[] } | null} */
  function unlock(src, way, q, args, depth) {
    if (depth <= 0) return null;
    /** @type {readonly Call[]} */ let needed = [];
    try { needed = q.command.needs?.(src.context(q.owner), args) || []; } catch (err) {
      record({ command: q.id, kind: 'crash', why: `needs() threw: ${String(err)}`, way });
      return null;
    }
    if (!needed.length) return null;
    let cur = src;
    let curWay = way;
    for (const [rawId, rawArgs = {}] of needed) {
      const id = cur.registry.commands.get(full(q.owner, rawId))?.id ?? rawId;
      const entry = byId.get(id) ?? cur.registry.commands.get(id);
      if (!entry) return null;
      if (cur.can(entry.id, rawArgs) !== true) {
        const pre = unlock(cur, curWay, entry, rawArgs, depth - 1);
        if (!pre) return null;
        cur = pre.src;
        curWay = pre.way;
      }
      const next = cur.aside?.(entry.id, rawArgs) ?? null;
      if (!next) return null;
      cur = next;
      curWay = [...curWay, [entry.id, rawArgs]];
      if (byId.has(entry.id)) reached.add(entry.id);
    }
    return { src: cur, way: curWay };
  }

  for (let i = 0; i < queue.length; ++i) {
    const item = /** @type {typeof queue[number]} */ (queue[i]);
    if (item.way.length >= maxDepth) continue;

    for (const q of entries) {
      const list = candidates.get(q.id) ?? [{}];
      for (const args of list) {
        let next = attempt(item.src, item.way, q, args);
        let nextWay = [...item.way, /** @type {Call} */ ([q.id, args])];
        if (!next && !reached.has(q.id) && q.command.needs) {
          const unlocked = unlock(item.src, item.way, q, args, 4);
          if (unlocked) {
            next = attempt(unlocked.src, unlocked.way, q, args);
            nextWay = [...unlocked.way, [q.id, args]];
          }
        }
        if (!next) continue;
        const key = JSON.stringify(next.slices ?? {});
        if (!seen.has(key) && seen.size < maxStates) {
          seen.add(key);
          queue.push({ src: next, way: nextWay });
        }
      }
    }
  }

  for (const [id, way] of silentWay) {
    if (!hadEffect.has(id)) {
      record({ command: id, kind: 'silent', why: `${id} succeeded without changing state, saying anything, or starting an effect`, way });
    }
  }

  const allIds = entries.map(q => q.id);
  return {
    total: allIds.length,
    reached: allIds.filter(id => reached.has(id)),
    unreached: allIds.filter(id => !reached.has(id)),
    defects,
    statesVisited: seen.size,
  };
}

export { sweep };
