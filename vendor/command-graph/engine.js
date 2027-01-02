// @ts-check
// Core command engine: validates and executes commands atomically, records undo/redo
// and replay logs, dispatches async effects, and reproduces state deterministically. MIT
import { fault, near, told } from './faults.js';
import { filled, frozen, list, named, plain, same, wrong } from './json.js';
import { full, register } from './registry.js';
import { tongue } from './tongue.js';
/** @typedef {import('./index.js').LogLine} LogLine */
/** @typedef {import('./index.js').Ran} Ran */
/** @typedef {import('./index.js').Fault} Fault */
/** @typedef {import('./registry.js').Entry} Entry */
/** @typedef {import('./index.js').Asked} Asked */
/** @typedef {import('./index.js').HelpSource} HelpSource */
/** @typedef {import('./index.js').Json} Json */
/** @typedef {import('./index.js').JsonObject} JsonObject */
/** the library's own state is under '' @typedef {Readonly<Record<string, JsonObject>>} Slices */
/** @typedef {import('./index.js').Call} Call */
/** what steps came to that went by the world outside, by their numbers @typedef {Readonly<Record<string, Json>>} Did */
/** what it was done to @typedef {Readonly<Record<string, unknown>>} Saw */
/** saw: what it was done to, when it is done again. did: what each step came to, by its number, of those that went by the world outside
 * @typedef {{ command: string, args: Json | undefined, at: number, saw?: Saw | undefined, did?: Did | undefined }} Doing */
/** an effect to begin, or one that has begun: stop ends it, and fn is what it does
 * @typedef {import('./index.js').Waits} Later
 * @typedef {Later & { stop: AbortController, fn?: Effect['does'] | undefined }} Waiting
 * @typedef {import('./index.js').AnyEffect} Effect */
/** @typedef {{ slices: Slices, say: string[], later: Later[], ran: Call[], n: number, call: Partial<Doing>, looked: boolean, did: Record<string, Json> | null }} Work */
/** how many were passed over by an undo, and what each step of it came to @typedef {{ over: number, each: (Did | null)[] }} Turned */
/** @typedef {import('./index.js').Change} Change */
/** how it all stands @typedef {{ slices: Slices, past: Step[], future: Step[], begun: number, at: number, waiting: Iterable<[number, Later & { stop?: AbortController, fn?: Effect['does'] | undefined }]> }} Stand */
/** what the engine that goes on from here takes over
 * @typedef {Stand & { log?: LogLine[], marks?: { line: number, was: Stand }[], faults?: Fault[], hears?: Set<(e: Change) => void>, askers?: Set<(q: Asked) => void> }} Hand */
/** the engine that goes on from here @typedef {{ take: (id: number, got: Got, cause?: unknown, when?: number, did?: Did) => boolean, waits?: (n: number) => boolean }} Heir */
/** what an effect gave @typedef {{ answer: Json, why?: undefined } | { why: string }} Got */
/** what one press of undo takes back @typedef {{ group?: string, calls: Doing[], back: Call[] }} Step */

/** of a line of a log, which may come from anywhere @param {Json | undefined} v @returns {Did | undefined} */
const came = v => named(v) ? /** @type {Did} */ (v) : undefined;
/** the same of an undo @param {Json | undefined} v @returns {Turned | undefined} */
const turned = v => named(v) && typeof v['over'] === 'number' && list(v['each']) ? { over: v['over'], each: v['each'].map(q => came(q) ?? null) } : undefined;
const DONE = ['set', 'run', 'say', 'later', 'back'], LATER = ['effect', 'input', 'key', 'done', 'failed'];
const NONE = Object.freeze({}), STEPS = 200, MOST = 1000, LINES = 2000;
/** (no Error: a proof is refused a million times, and nobody reads where) */ class Refused { /** @type {string} */ message; constructor(/** @type {string} */ why) { this.message = why; } }
/** @param {string} why @returns {never} */
const refuse = why => { throw new Refused(why); };

/** @param {string} part @param {Json | undefined} before @param {Json | undefined} after @param {string} at @param {import('./index.js').FieldDiff[]} out */
function diffSlice(part, before, after, at, out) {
  if (same(before, after)) return;
  if (named(before) && named(after)) {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      diffSlice(part, before[k], after[k], `${at}/${k.replace(/~/g, '~0').replace(/\//g, '~1')}`, out);
    }
    return;
  }
  out.push({ part, path: at || '/', before, after });
}

/** @template [Kind=unknown]
 * @typedef {{ parts: readonly import('./registry.js').Part<Kind>[], thing?: (id: string) => unknown, data?: unknown, now?: () => number,
 *   things?: () => Iterable<unknown>, t?: import('./tongue.js').Tongue, keys?: Record<string, string | readonly string[] | null>, history?: import('./index.js').History,
 *   sees?: (own: JsonObject | undefined) => Readonly<Record<string, unknown>>, keeps?: readonly string[], world?: (slices: Slices) => unknown, moves?: Record<string, readonly string[]>, setting?: (own: JsonObject | undefined, name: string) => unknown,
 *   derive?: (before: Slices, after: Slices) => readonly Call[], from?: { hand(): Hand } | null, log?: number, refuse?: (own: JsonObject | undefined, command: string) => string, fault?: (f: Fault) => void, check?: boolean, still?: boolean }} Options */
/** @template [Kind=unknown] @param {Options<Kind>} o
 * sees: what every command may see of the library's own state. keeps: what of it is as it was when something is done again.
 * world: what is outside, for a command to look at and not to change, such as a map on a page. What a command came to that went by it is in the
 * log beside it, and is not worked out again. moves: going about. Each says all that the ones named after it said, so of a row of them the
 * last is enough. setting: what a setting is now. refuse: why nothing but some commands can be done now. check: each
 * command is done twice and taken back, on the side, and what differs is a fault. still: effects are not begun (replay). from: the
 * engine that this one goes on from, with other plug-ins: its state, its history, its log and what it waits for.
 * log: the most lines that are kept, 2,000 when nothing is said. Infinity keeps all */
function createEngine(o) {
  const reg = register(o.parts, o.keys), clock = o.now || Date.now, t = o.t || tongue();
  const old = o.from?.hand();
  // (a plug-in that has another sort of state now begins with its own; key order does not wipe live state)
  const shapeOf = (/** @type {unknown} */ v) => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  const kept = (/** @type {string} */ n, /** @type {JsonObject} */ s) => {
    const was = old?.slices[n];
    if (!was) return s;
    if (n === '') return was;
    const a = Object.keys(s).sort(), b = Object.keys(was).sort();
    if (a.length !== b.length || a.some((k, i) => k !== b[i])) return s;
    for (const k of a) if (s[k] !== null && was[k] !== null && shapeOf(s[k]) !== shapeOf(was[k])) return s;
    return was;
  };
  /** @type {Slices} */ let slices = Object.freeze(Object.fromEntries([...reg.states].map(([n, s]) => [n, kept(n, s)])));
  /** @type {Step[]} */ let past = old?.past ?? [];
  /** @type {Step[]} */ let future = old?.future ?? [];
  /** @type {LogLine[]} */ const log = old?.log ?? [];
  const most = Math.max(4, o.log ?? LINES), moves = o.moves || {};
  /** how everything stood at some lines of the log, the oldest first. It is cut at one of these, and so can be played again from there
   * @type {{ line: number, was: Stand }[]} */ let marks = old?.marks ?? [];  /** @type {Fault[]} */ const faults = old?.faults ?? [];
  /** effects that have begun @type {Map<number, Waiting>} */ const waiting = new Map();
  for (const [n, l] of old?.waiting ?? []) {
    const eff = reg.effects.get(full(l.owner, l.effect));
    const e = !!eff && (!l.fn || eff.does === l.fn) && [l.done, l.failed].every(c => c === undefined || reg.find(c, l.owner));
    if (e) waiting.set(n, { ...l, stop: l.stop || new AbortController() });
  }
  /** the engine that goes on from here @type {Heir | null} */ let heir = null;
  /** @type {Set<(e: Change) => void>} */ const hears = old?.hears ?? new Set();
  /** @type {Change[]} */ const news = [];
  /** those who are told of all that was asked for from outside, refused or done @type {Set<(q: import('./index.js').Asked) => void>} */ const askers = old?.askers ?? new Set();
  let begun = old?.begun ?? 0, at = old?.at ?? 0, asking = false, telling = false, shut = false;
  const tick = () => (at = Math.max(at, clock()));
  const blame = (/** @type {Fault} */ f) => { faults.push(Object.freeze(f)); if (faults.length > 500) faults.shift(); o.fault?.(f); };
  /** a command is wrong, not what it was given: the plug-in's maker is told, and a person hears that it could not be done
   * @param {Entry} e @param {string} code @param {string} found @param {string} want @param {string} repair @param {unknown} [cause]
   * @returns {never} */
  const wrongly = (e, code, found, want, repair, cause) => {
    const f = fault(code, `${e.owner || 'the library'} commands.${e.name}`, found, want, repair, cause);
    if (!quiet) blame(f);
    return refuse(t`${e.id} could not be done: ${found}`);
  };
  /** (what is only asked leaves no faults) */ let quiet = false;

  /** @param {Partial<Doing>} [call] @returns {Work} */
  const fresh = (call = {}) => ({ slices, say: [], later: [], ran: [], n: 0, call, looked: false, did: null });
  /** @param {string} owner @param {Work} w @param {number} now */
  function context(owner, w, now) {
    const own = w.slices[''];
    return Object.freeze({
      ...o.sees?.(own), ...w.call.saw, state: w.slices[owner] ?? NONE, now,
      get world() { w.looked = true; return o.world?.(w.slices) ?? null; },
      setting: (/** @type {string} */ n) => o.setting ? o.setting(own, reg.settings.has(full(owner, n)) ? full(owner, n) : n) : undefined,
      thing: (/** @type {string} */ id) => { const t = o.thing?.(id); return t == null ? null : frozen(t); },
      things: () => o.things?.() ?? [],
    });
  }
  /** the command and what it takes, or why not @param {string} name @param {unknown} given @param {string} from @param {boolean} inner */
  function read(name, given, from, inner) {
    const e = reg.find(name, from);
    if (!e || !inner && e.command.touch === 'inner') {
      const n = near(name, [...reg.commands.values()].filter(q => inner || q.command.touch !== 'inner').map(q => q.id));
      if (e) return refuse(t`${name} is run by other commands only. Run the one that leads to it`);
      return refuse(t`There is no command ${name}. ` + (n ? t`Did you mean ${n}?` : t`See its commands for all of them`));
    }
    /** @type {Json} */ let args;
    try { args = plain(given ?? {}, 'the input'); } catch (x) { return refuse(`${e.id}: ${told(x)}`); }
    const s = e.command.input;
    if (s) { args = plain(filled(s, args)); }
    // (what an inner command is given is its caller's to say)
    const why = s ? wrong(s, args) : e.command.touch === 'inner' ? '' : wrong({ type: 'object' }, args);
    return why ? refuse(`${e.id}: ${why}`) : { e, args };
  }

  /** does one command on the side. Gives how to take it back
   * @param {string} name @param {unknown} given @param {string} from @param {boolean} inner @param {Work} w @param {number} now @returns {Call[]} */
  function step(name, given, from, inner, w, now) {
    if (++w.n > MOST) return refuse(t`${name} runs other commands without end. Let it stop`);
    const { e, args } = read(name, given, from, inner), { command, owner } = e;
    const ctx = context(owner, w, now), n = w.n, was1 = w.call.did?.[n];
    w.looked = false;
    /** @type {unknown} */ let can = true;
    if (!was1) try { can = command.can ? command.can(ctx, args) : true; } catch (x) {
      wrongly(e, 'command.throws', `can() threw "${told(x)}"`, 'true, or why not', 'return true or a sentence', x);
    }
    if (can !== true) {
      if (typeof can !== 'string' || !can) return wrongly(e, 'command.can', `can() gave ${JSON.stringify(can) ?? 'nothing'}`, 'true, or why not, in words', `|| 'say here why not'`);
      return refuse(can);
    }
    const does = () => {
      try { return command.does(ctx, args); } catch (x) {
        return wrongly(e, 'command.throws', `does() threw "${told(x)}"`, 'what is to change', 'ask in can() what must be so. The state is frozen: give back a new one in `set`', x);
      }
    };
    // (what a plug-in gave is anything at all, until it is looked at)
    const gave = /** @type {unknown} */ (was1 || does());
    if (gave instanceof Promise || named(gave) && typeof gave['then'] === 'function') {
      Promise.resolve(gave).then(null, () => {});
      wrongly(e, 'command.waits', 'does() gave a promise', 'an answer at once', `later: [{ effect: 'load', done: 'loaded' }], and the waiting in effects.load`);
    }
    if (!named(gave)) return wrongly(e, 'command.done', 'does() gave ' + (JSON.stringify(gave) ?? 'nothing'), 'an object', 'return {}');
    /** @type {import('./index.js').AnyDone} */ const d = gave;
    w.ran.push([e.id, args]);
    for (const k of Object.keys(d)) if (!DONE.includes(k)) wrongly(e, 'command.done', `"${k}" is not something a command gives back`, DONE.join(', '), near(k, DONE) || 'leave it out');
    if (o.check && !quiet && !was1 && !same(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(does())))) {
      wrongly(e, 'command.pure', 'does() gave two answers to one question', 'the same answer each time', 'use ctx.now for the time, and no chance');
    }

    if (w.looked) try { (w.did ||= {})[n] = plain(d, 'what it gave'); } catch (x) { wrongly(e, 'command.done', told(x), 'plain JSON', 'an id in place of a thing', x); }
    if (d.set !== undefined) {
      const was = w.slices[owner] ?? {}, names = Object.keys(reg.states.get(owner) || {});
      /** @type {JsonObject} */ let set;
      try { const s = plain(d.set, 'set'); set = named(s) ? s : {}; } catch (x) { return wrongly(e, 'command.set', told(x), 'plain JSON', 'numbers, text, lists and objects', x); }
      for (const k of Object.keys(set)) if (!names.includes(k)) wrongly(e, 'command.set', `there is no "${k}" in its state`, names.join(', ') || 'a state', near(k, names) || `state: { ${k}: … } in the plug-in`);
      if (Object.keys(set).some(k => !same(was[k], set[k]))) {
        w.slices = { ...w.slices, [owner]: Object.freeze(Object.fromEntries(names.map(k => [k, Object.hasOwn(set, k) && !same(was[k], set[k]) ? set[k] : was[k]]))) };
      }
    }
    if (d.say !== undefined) {
      if (typeof d.say !== 'string') wrongly(e, 'command.say', 'say is not text', 'words', `say: 'Done'`);
      if (d.say) w.say.push(d.say);
    }
    for (const l of d.later || []) {
      const x = reg.effects.get(full(owner, l?.effect));
      if (!x) return wrongly(e, 'command.later', `there is no effect "${l?.effect}"`, 'the name of one of its effects', near(String(l?.effect), Object.keys(partOf(owner)?.effects || {})) || `effects: { ${l?.effect}: { doc, does } }`);
      for (const k of Object.keys(l)) if (!LATER.includes(k)) wrongly(e, 'command.later', `"${k}" is not something an effect is begun with`, LATER.join(', '), near(k, LATER) || 'leave it out');
      for (const k of [l.done, l.failed]) if (k !== undefined && !reg.find(k, owner)) wrongly(e, 'command.later', `there is no command "${k}" to take the answer`, 'the name of a command', near(k, [...reg.commands.keys()].map(q => q.replace(owner + ':', ''))) || `commands: { ${k}: … }`);
      /** @type {Json} */ let input = null;
      try { input = plain(l.input === undefined ? null : l.input, 'input'); } catch (z) { wrongly(e, 'command.later', told(z), 'plain JSON', 'input: { id: … }', z); }
      const why = wrong(x.input, input);
      if (why) wrongly(e, 'command.later', `the effect ${l.effect} does not take it: ${why}`, 'what its input says', 'input: { … }');
      w.later.push({ owner, effect: l.effect, input, key: l.key, done: l.done, failed: l.failed });
    }
    /** @type {Call[]} */ let under = [];
    for (const c of d.run || []) {
      if (!Array.isArray(c) || typeof c[0] !== 'string') wrongly(e, 'command.run', `run has ${JSON.stringify(c)}`, 'commands, each with what it takes', `run: [['choose', { id: 'a' }]]`);
      under = [...step(c[0], c[1], owner, true, w, now), ...under];
    }
    // (one that says how it is taken back says it for all that it ran)
    if (d.back === undefined) return under;
    /** @type {Call[]} */ const back = [];
    for (const c of d.back) {
      const q = Array.isArray(c) && typeof c[0] === 'string' ? reg.find(c[0], owner) : null;
      if (!q) return wrongly(e, 'command.back', `there is no command ${JSON.stringify(c?.[0])}`, 'commands that take it back', `back: [['${e.name}', { … }]]`);
      try { back.push([q.id, plain(c[1] ?? {}, 'back')]); } catch (x) { wrongly(e, 'command.back', told(x), 'plain JSON', 'an id in place of a thing', x); }
    }
    return back;
  }
  const partOf = (/** @type {string} */ owner) => [...o.parts].reverse().find(p => p.name === owner);

  /** several commands on the side, all or none. Each may have a time of its own
   * @param {readonly Doing[]} calls @param {boolean} inner @param {boolean} [undo] */
  function work(calls, inner, undo = false) {
    if (asking) throw Error('A command was run from inside can() or does(). Give it back in `run`');
    asking = true;
    const w = fresh();
    try {
      /** @type {Call[]} */ let back = [];
      /** what each came to that went by the world outside @type {(Did | null)[]} */ const did = [];
      for (const c of calls) {
        w.call = c; w.n = 0; w.did = null;
        const before = w.slices;
        back = [...step(c.command, c.args, '', inner, w, c.at), ...back];
        // Once for the whole change. Undo already has the way back from both parts.
        if (o.derive && !undo && before !== w.slices) {
          /** @type {readonly Call[]} */ let more;
          const seen = Object.freeze(w.slices);
          try { more = o.derive(before, seen); }
          catch (x) { return refuse(t`The rule failed: ${told(x)}`); }
          if (!list(more)) return refuse(t`The rule must give a list of commands`);
          for (const call of more) {
            if (!list(call) || typeof call[0] !== 'string') return refuse(t`The rule must give a list of commands`);
            back = [...step(call[0], call[1], '', true, w, c.at), ...back];
          }
          // (it runs once. In a proof, what it did must not ask for a further change by the same rule: nobody would be told)
          if (o.check && o.still && !quiet && seen !== w.slices) {
            const end = w.slices, next = o.derive(seen, Object.freeze(end)), on = { ...w, say: [], later: [] };
            let more = false;
            try { for (const [command, args] of next) step(command, args, '', true, on, c.at); more = !same(on.slices, end); } catch (x) { if (!(x instanceof Refused)) throw x; more = true; }
            if (more) blame(fault('derive.once', 'derive', `what it did asks for ${next.map(q => q[0]).join(', ')} by the same rule, which runs once`, 'all that follows from a change, in one list', 'give those commands in the same list'));
          }
        }
        did.push(w.did || c.did || null);
      }
      return { w, back, why: '', did };
    } catch (x) {
      if (x instanceof Refused) return { w: null, back: [], why: x.message, did: [] };
      throw x;
    } finally { asking = false; }
  }
  /** @template T @param {() => T} f @returns {T} */
  const quietly = f => { const was = quiet; quiet = true; try { return f(); } finally { quiet = was; } };

  /** how it all stands: what another engine needs to go on from here @returns {Stand} */
  const stands = () => ({ slices, past, future, begun, at, waiting: [...waiting].map(([n, { stop, fn, ...l }]) => [n, l]) });
  /** @param {LogLine} line what is about to be done, and is not done yet */
  function write(line) {
    const last = marks.at(-1);
    if (!last || log.length - last.line >= most / 4) marks.push({ line: log.length, was: stands() });
    else if ('command' in line) for (let q = log.at(-1); log.length > last.line && q && 'command' in q && moves[line.command]?.includes(q.command); q = log.at(-1)) log.pop();
    log.push(Object.freeze(line));
    if (log.length <= most) return;
    const n = (marks.find(m => m.line >= log.length - most) ?? marks.at(-1))?.line ?? 0;
    log.splice(0, n);
    marks = marks.filter(m => m.line >= n).map(m => ({ ...m, line: m.line - n }));
  }

  /** the state is now this @param {Work} w @param {Pick<Change, 'command' | 'effect' | 'args'>} what */
  function commit(w, what) {
    const was = slices;
    slices = Object.freeze(w.slices);
    for (const l of w.later) begin(l);
    news.push({ ...what, was, now: slices, said: w.say.join('. ') });
    if (telling) return;
    telling = true;
    try {
      for (let e = news.shift(); e; e = news.shift()) for (const f of [...hears]) {
        try { f(e); } catch (x) { blame(fault('listener.throws', 'on', told(x), 'a listener that does not throw', 'catch it there', x)); }
      }
    } finally { telling = false; }
  }

  // ---- what waits
  /** @param {Later} l */
  function begin(l) {
    const id = ++begun, stop = new AbortController();
    if (l.key !== undefined) for (const [n, q] of waiting) if (q.owner === l.owner && q.key === l.key) { waiting.delete(n); q.stop.abort(); }
    const x = reg.effects.get(full(l.owner, l.effect));
    waiting.set(id, { ...l, stop, fn: x?.does });
    if (o.still || !x) return;
    Promise.resolve().then(() => stop.signal.aborted ? null : x.does(l.input, { signal: stop.signal, data: o.data })).then(
      a => {
        /** @type {Json} */ let answer;
        try { answer = plain(a === undefined ? null : a, 'the answer'); } catch (z) { settle(id, { why: told(z) }, z); return; }
        settle(id, { answer });
      },
      (/** @type {unknown} */ z) => settle(id, { why: told(z) }, z));
  }
  /** an answer has come. One that nobody waits for any more is dropped
   * @param {number} id @param {Got} got @param {unknown} [cause] @param {number} [when] @param {Did} [did] @returns {boolean} */
  function settle(id, got, cause, when, did) {
    if (heir) return heir.take(id, got, cause, when, did);
    const l = waiting.get(id);
    if (!l || shut) return false;
    const now = when ?? tick();
    const name = got.why === undefined ? l.done : l.failed, args = got.why === undefined ? { input: l.input, answer: got.answer } : { input: l.input, why: got.why };
    const command = name === undefined ? '' : /** @type {Entry} */ (reg.find(name, l.owner)).id;
    const { w, back, why } = name === undefined ? { w: null, back: [], why: '' } : work([{ command, args, at: now, did }], true);
    write({ at: now, effect: full(l.owner, l.effect), id, input: l.input, ...(l.key === undefined ? {} : { key: l.key }), ...(got.why === undefined ? { answer: got.answer } : { why: got.why }), ...((w?.did || did) && { did: /** @type {Did} */ (w?.did || did) }) });
    waiting.delete(id);
    if (name === undefined) {
      if (got.why !== undefined) blame(fault('effect.failed', `${l.owner || 'the library'} effects.${l.effect}`, got.why, 'an answer', `failed: '…', the command that tells a person`, cause));
      commit(fresh(), { effect: l.effect });
      return true;
    }
    if (!w) {
      blame(fault('effect.answer', `${l.owner || 'the library'} effects.${l.effect}`, `${command} did not take the answer: ${why}`, 'a command that takes every answer', `let can() of ${command} be true`));
      return true;
    }
    if (back.length) keep({ calls: [{ command, args: plain(args), at: now, ...((w.did || did) && { did: w.did || did }) }], back });
    commit(w, { command, effect: l.effect });
    return true;
  }

  // ---- what was changed, and how to take it back
  /** @param {Step} s */
  function keep(s) {
    const top = past.at(-1);
    future = [];
    if (s.group !== undefined && top?.group === s.group) past = [...past.slice(0, -1), { group: s.group, calls: [...top.calls, ...s.calls], back: [...s.back, ...top.back] }];
    else past = [...past, s].slice(-STEPS);
  }
  /** (a drag that goes on after an undo is another one) @param {Step} s @returns {Step} */
  const closed = ({ calls, back }) => ({ calls, back });
  /** One step back or on. What cannot be done any more, such as a change that a failure took back already, is passed over
   * @param {boolean} back @param {number} now @param {Turned} [did] from the log: how many were passed over, and what each came to */
  function turn(back, now, did) {
    const l = back ? past : future, none = back ? t`There is nothing to take back` : t`There is nothing to do again`;
    let first = '';
    for (let i = l.length - 1 - (did?.over || 0); i >= 0; --i) {
      const s = /** @type {typeof l[number]} */ (l[i]);
      // (done again, it is done as of the time that it was done first, and so gives the same)
      // (and to what was chosen then, whatever is chosen now)
      const calls = back ? s.back.map(([command, args], j) => ({ command, args, at: now, did: did?.each[j] ?? undefined })) : s.calls;
      const { w, back: b, why, did: each } = work(calls, true, back);
      if (w) return { w, i, s, b, why: '', did: each.some(Boolean) && back ? { over: l.length - 1 - i, each } : null };
      first ||= why;
    }
    return { w: null, i: -1, s: null, b: [], did: null, why: first ? `${none}: ${first}` : none };
  }
  const lent = o.history;

  /** @param {'undo' | 'redo'} name @param {number} now @param {Turned} [was] @returns {Ran} */
  function history(name, now, was) {
    const back = name === 'undo';
    if (lent) {
      if (!(back ? lent.canUndo : lent.canRedo)) return { ok: false, why: back ? t`There is nothing to take back` : t`There is nothing to do again` };
      lent[name]();
      return { ok: true };
    }
    const { w, i, s, b, why, did } = turn(back, now, was);
    if (!w || !s) return { ok: false, why };
    write({ at: now, command: name, ...(did && { did }) });
    if (back) { past = past.slice(0, i); future = [...future, closed(s)]; }
    else { future = future.slice(0, i); past = [...past, { calls: s.calls, back: b }]; }
    const said = back ? t`Taken back` : t`Done again`;
    w.say = [said];
    commit(w, { command: name });
    return { ok: true, said };
  }

  /** @param {string} command @param {Json | undefined} args @param {{ group?: string | undefined, inner?: boolean, at?: number, did?: Did | undefined, over?: Turned | undefined }} q @returns {Ran} */
  function run(command, args, q = {}) {
    if (shut) return { ok: false, why: t`This is closed` };
    const now = q.at ?? tick(), no = o.refuse?.(slices[''], command);
    if (no && !q.inner) return { ok: false, why: no };
    if (command === 'undo' || command === 'redo') return history(command, now, q.over);
    const saw = o.keeps && Object.fromEntries(o.keeps.map(k => [k, o.sees?.(slices[''])[k]]));
    const { w, back, why } = work([{ command, args, at: now, did: q.did }], !!q.inner), did = w?.did || q.did;
    if (!w) return { ok: false, why };
    const { e, args: read1 } = read(command, args, '', true);
    /** @type {{ at: number, command: string, args?: Json, group?: string, inner?: true, did?: Json }} */ const line = { at: now, command: e.id };
    if (!named(read1) || Object.keys(read1).length) line.args = read1;
    if (q.group !== undefined) line.group = q.group;
    if (q.inner) line.inner = true;
    if (did) line.did = did;
    // (a hand on what is outside that changes nothing is not worth a line)
    if (!did || !moves[e.id] || w.slices !== slices) write(line);
    if (o.check) proven(e, w, back, now);
    if (back.length && !lent) keep({ ...(q.group === undefined ? {} : { group: q.group }), calls: [{ command: e.id, args: read1, at: now, ...(saw && { saw }), ...(did && { did }) }], back });
    const said = w.say.join('. ');
    commit(w, { command: e.id, args: read1 });
    return said ? { ok: true, said } : { ok: true };
  }
  /** with `check`: taken back at once, on the side, it must give the state that was @param {Entry} e @param {Work} w @param {Call[]} back @param {number} now */
  function proven(e, w, back, now) {
    if (!back.length) return;
    const was = slices, at1 = `${e.owner || 'the library'} commands.${e.name}`;
    slices = w.slices;
    const r = work(back.map(([command, args]) => ({ command, args, at: now })), true, true);
    slices = was;
    const differs = r.w ? Object.keys(was).filter(k => !partOf(k)?.passing && !same(was[k], /** @type {Work} */ (r.w).slices[k])) : [];
    if (!r.w) blame(fault('command.back', at1, `it cannot be taken back: ${r.why}`, 'commands that can be done after it', 'back: [[…]]'));
    else if (differs.length) blame(fault('command.back', at1, `taking it back leaves another state in ${differs.map(k => k || 'the library').join(', ')}`, 'the state that was', 'give the old value to the command that sets it'));
  }

  /** true, or why not. All of it is tried on the side, with what it runs, and nothing is changed
   * @param {string} command @param {Json} [args] @returns {true | string} */
  function can(command, args) {
    const no = o.refuse?.(slices[''], command);
    if (no) return no;
    const now = Math.max(at, clock());
    if (command === 'undo' || command === 'redo') {
      if (lent) return (command === 'undo' ? lent.canUndo : lent.canRedo) || (command === 'undo' ? t`There is nothing to take back` : t`There is nothing to do again`);
      return quietly(() => turn(command === 'undo', now)).why || true;
    }
    return quietly(() => work([{ command, args, at: now }], false)).why || true;
  }

  /** Speculatively execute a command without mutating state, history, log, effects, or listeners.
   * Reports whether it would succeed, exact field-level state diffs, nested calls, scheduled effects,
   * undoability, and which zero-argument public commands would become enabled or disabled.
   * @param {string} command @param {Json} [args] @returns {import('./index.js').Foretold} */
  function preview(command, args) {
    /** @param {string} why @returns {import('./index.js').Foretold} */
    const denied = why => ({ ok: false, why, slices, changes: [], calls: [], later: [], canUndo: false, enabled: [], disabled: [] });
    if (shut) return denied(t`This is closed`);
    const no = o.refuse?.(slices[''], command);
    if (no) return denied(no);
    const now = Math.max(at, clock());
    /** @type {{ w: Work | null, back: Call[], why: string }} */ let res;
    if (command === 'undo' || command === 'redo') {
      if (lent) return denied(t`Cannot preview external undo history`);
      const turned1 = quietly(() => turn(command === 'undo', now));
      res = { w: turned1.w, back: turned1.b, why: turned1.why };
    } else {
      res = quietly(() => work([{ command, args, at: now }], false));
    }
    if (!res.w) return denied(res.why);
    const nextSlices = Object.freeze(res.w.slices);
    /** @type {import('./index.js').FieldDiff[]} */ const changes = [];
    for (const k of new Set([...Object.keys(slices), ...Object.keys(nextSlices)])) {
      diffSlice(k, slices[k], nextSlices[k], '', changes);
    }
    const later = res.w.later.map(l => ({
      ...l,
      effect: full(l.owner, l.effect),
      done: l.done === undefined ? undefined : reg.find(l.done, l.owner)?.id,
      failed: l.failed === undefined ? undefined : reg.find(l.failed, l.owner)?.id,
    }));
    const pubs = [...new Map([...reg.commands.values()].filter(q => q.command.touch !== 'inner' && !q.command.input?.required?.length).map(q => [q.id, q])).keys()];
    const afterView = api.from(nextSlices);
    /** @type {string[]} */ const enabled = [];
    /** @type {string[]} */ const disabled = [];
    for (const id of pubs) {
      const beforeOk = can(id, {}) === true;
      const afterOk = afterView.can(id, {}) === true;
      if (!beforeOk && afterOk) enabled.push(id);
      else if (beforeOk && !afterOk) disabled.push(id);
    }
    const said = res.w.say.join('. ');
    return {
      ok: true,
      ...(said ? { said } : {}),
      slices: nextSlices,
      changes,
      calls: res.w.ran,
      later,
      canUndo: res.back.length > 0,
      enabled,
      disabled,
    };
  }
  const api = {
    run: (/** @type {string} */ command, /** @type {Json | undefined} */ args = undefined, /** @type {{ group?: string }} */ q = {}) => {
      const was = slices, r = run(command, args, q.group === undefined ? {} : { group: q.group });
      const what = Object.freeze({ command: reg.find(command, '')?.id ?? command, ...(args == null ? {} : { args }), ...r, changed: slices !== was, back: command === 'undo' });
      for (const f of [...askers]) try { f(what); } catch (x) { blame(fault('listener.throws', 'heard', told(x), 'a listener that does not throw', 'catch it there', x)); }
      return r;
    },
    /** for the library alone: also what only commands run @param {string} command @param {Json} [args] */
    inner: (command, args) => run(command, args, { inner: true }),
    can,
    preview,
    /** whether it is on, or null for what is not on or off @param {string} command @returns {boolean | null} */
    pressed(command) {
      const e = reg.find(command, '');
      if (!e?.command.pressed) return null;
      try { return e.command.pressed(context(e.owner, fresh(), Math.max(at, clock()))) === true; } catch (x) {
        blame(fault('command.throws', `${e.owner || 'the library'} commands.${e.name}`, `pressed() threw "${told(x)}"`, 'true or false', 'return a boolean', x));
        return false;
      }
    },
    history: lent || Object.freeze({
      get canUndo() { return can('undo') === true; },
      get canRedo() { return can('redo') === true; },
      undo() { run('undo', {}); },
      redo() { run('redo', {}); },
    }),
    get slices() { return slices; },
    /** the state as a plug-in sees it @param {string} owner */
    slice: owner => slices[owner],
    /** what a plug-in is told, outside a command @param {string} owner */
    context: owner => context(owner, fresh(), Math.max(at, clock())),
    registry: reg, log: /** @type {readonly LogLine[]} */ (log), faults: /** @type {readonly Fault[]} */ (faults), blame,
    /** how many steps can be taken back, at most @returns {{ past: number, future: number }} */
    get steps() { return { past: past.length, future: future.length }; },
    get waiting() { return waiting.size; },
    /** @param {(e: Change) => void} f */
    on(f) { hears.add(f); return () => { hears.delete(f); }; },
    /** All that is asked for from outside, refused or done: for help (help.js), which learns as much from what did not work
     * @param {(q: Asked) => void} f */
    heard(f) { askers.add(f); return () => { askers.delete(f); }; },
    parts: o.parts,
    /** the engine as it would answer in another state, on the side @param {Slices} at @returns {HelpSource} */
    from(at) {
      const there = /** @template T @param {() => T} f @returns {T} */ f => { const was = slices; slices = at; try { return f(); } finally { slices = was; } };
      return { registry: reg, parts: o.parts, slices: at, context: (/** @type {string} */ owner) => there(() => api.context(owner)), can: (c, a) => there(() => can(c, a)), preview: (c, a) => there(() => preview(c, a)),
        aside: (c, a) => { const to = quietly(() => api.after(at, c, a)).to; return to ? api.from(to) : null; } };
    },
    /** where one command leads, on the side, or null @param {string} command @param {Json} [args] @returns {HelpSource | null} */
    aside: (command, args) => api.from(slices).aside?.(command, args) ?? null,
    /** for a replay: the answer to an effect, by its number @param {Extract<LogLine, { effect: string }>} line */
    answer: line => settle(line.id, line.why !== undefined ? { why: line.why } : { answer: line.answer ?? null }, undefined, line.at, came(line.did)),
    /** for a replay @param {Extract<LogLine, { command: string }>} line */
    again(line) { at = Math.max(at, line.at); return run(line.command, line.args, { group: line.group, inner: !!line.inner, at: line.at, did: came(line.did), over: turned(line.did) }); },
    /** how it all stood before the first line of the log */
    get base() { return marks[0]?.was ?? stands(); },
    /** One command from any state, on the side: where it leads, what it begins, or why not. It is what a proof walks by
     * (graph.js). Nothing here is changed, but a command that is wrong is a fault
     * @param {Slices} from @param {string} command @param {Json} [args] @param {boolean} [inner]
     * @returns {{ why: string, to?: Slices, later?: Later[] }} */
    after(from, command, args, inner = false) {
      const was = slices, no = !inner && o.refuse?.(from[''], command) || '';
      if (no) return { why: no };
      slices = from;
      try {
        const { w, back, why } = work([{ command, args, at: 0 }], inner);
        if (!w) return { why };
        const e = o.check ? reg.find(command, '') : null;
        if (e) proven(e, w, back, 0);
        return { why, to: Object.freeze(w.slices), later: w.later.map(l => ({ ...l, effect: full(l.owner, l.effect), done: l.done === undefined ? undefined : reg.find(l.done, l.owner)?.id, failed: l.failed === undefined ? undefined : reg.find(l.failed, l.owner)?.id })) };
      } finally { slices = was; }
    },
    /** for the engine that goes on from here: all that it needs. This one is closed by `close(engine)` then */
    hand: /** @returns {Hand} */ () => ({ slices, past, future, log, marks, faults, hears, askers, begun, at, waiting }),
    /** an answer that another began to wait for */ take: settle,
    /** whether this engine took over an in-flight effect @param {number} n */ waits: n => waiting.has(n),
    /** @param {Heir | null} [other] the engine that goes on from here, with those who listen, and with what is waited for */
    close(other = null) {
      shut = true;
      heir = other;
      if (!other) { for (const q of waiting.values()) q.stop.abort(); hears.clear(); askers.clear(); }
      else { for (const [n, q] of waiting) if (!other.waits?.(n)) q.stop.abort(); }
      waiting.clear();
    },
  };
  return api;
}

/** Plays a log again, with nothing asked: the effects have their answers from it. It throws when a line cannot be done
 * @param {Parameters<typeof createEngine>[0]} o @param {readonly LogLine[]} log
 * @param {Stand | null} [base] how it all stood before the first line, as `base` of the engine gives it. Without it, as at the start */
function replay(o, log, base) {
  const e = createEngine({ ...o, still: true, ...(base ? { from: { hand: () => base } } : {}) });
  for (const [i, line] of log.entries()) {
    if ('effect' in line) { if (!e.answer(line)) throw Error(`line ${i}: nothing waits for the answer ${line.id} of ${line.effect}`); }
    else {
      const r = e.again(line);
      if (!r.ok) throw Error(`line ${i}: ${line.command} was done and now is not: ${r.why}`);
    }
  }
  return e;
}

/** Preview the full effect of running a command on an engine without mutating state.
 * @template {readonly import('./index.js').AnyPart[]} P
 * @param {{ preview(command: string, args?: Json): import('./index.js').Foretold<P> }} engine
 * @param {string} command @param {Json} [args] @returns {import('./index.js').Foretold<P>} */
const foretell = (engine, command, args) => engine.preview(command, args);

export { createEngine, foretell, replay };
