// @ts-check
// Help, Goal discovery, and Pathfinding from command metadata (`createHelp`, `vouch`).
// Provides `find` (keyword search), `about` (schema and availability), `way` (prerequisite path),
// `next` (valid next-step suggestions), and `friction` (session effort metrics). Pure and DOM-free.
// `vouch` verifies help hints, prerequisites, and examples across reachable states. MIT
import { createEngine } from './engine.js';
import { near } from './faults.js';
import { explore } from './graph.js';
import { same } from './json.js';
import { full } from './registry.js';
import { tongue } from './tongue.js';
/** @typedef {import('./index.js').Asked} Asked */
/** @typedef {import('./index.js').Hint} Hint */
/** @typedef {import('./index.js').HelpSource} Source */
/** @typedef {import('./index.js').Json} Json */
/** @typedef {import('./index.js').AnyCommand} Command */
/** @typedef {import('./index.js').AnyExample} Example */
/** @typedef {{ id: string, owner: string, name: string, command: Command, keys?: readonly string[] }} Entry */
/** @typedef {import('./index.js').Call} Call */
const MOST = 500, ROW = 3, FAR = 300, PATIENCE = 3;
/** words that say nothing of what is wanted */
const EMPTY = new Set('a an the to of in on at it is i me my this that and or for with how do can want would like please some'.split(' '));
/** @param {string} s */
const words = s => (s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[\p{L}\p{N}#]+/gu) || []).map(w => w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w);
/** how near two words are: 1 the same, 0 not at all @param {string} a wanted @param {string} b @param {boolean} [slip] a slip of the pen is forgiven */
const like = (a, b, slip) => a === b ? 1 : a.length > 2 && b.startsWith(a) ? 0.7 : b.length > 3 && a.startsWith(b) ? 0.6 : slip && a.length > 3 && b.length > 3 && near(a, [b]) ? 0.4 : 0;
/** how many texts and numbers are in it @param {readonly unknown[]} l @returns {number} */
const given = l => l.reduce((/** @type {number} */ n, v) => n + (v && typeof v === 'object' ? given(Object.values(v)) : v === undefined ? 0 : 1), 0);
/** an example is checked against the schema of its command when that is registered, and so is plain @param {Example | undefined} x @returns {Json} */
const argsOf = x => /** @type {Json | undefined} */ (x?.args) ?? {};

/** @param {Source} e an engine, or anything else that has commands of this shape
 * @param {{ start?: (ctx: import('./index.js').AnyContext) => readonly Hint[], t?: import('./tongue.js').Tongue }} [o] start: what to offer when nothing was done yet */
function createHelp(e, o = {}) {
  const t = o.t || tongue();
  /** the words of each command, read once @type {WeakMap<Command, { id: string[], say: [string[], number][], examples: { x: Example, says: string[] }[] }>} */ const read = new WeakMap();
  /** @type {Asked[]} */ const asked = [];
  /** hints that somebody does not want to see again @type {Hint[]} */ const quiet = [];
  /** what had been made when each hint that stands was first given, and how much is made by now @type {Map<string, number>} */ let given0 = new Map(); let made0 = 0;
  const stop = e.heard?.(q => { asked.push(q); if (q.ok && q.changed && !q.back && !entry(q.command)?.command.goes) ++made0; if (asked.length > MOST) asked.shift(); });
  /** @returns {Entry[]} */
  const all = () => [...new Map([...e.registry.commands.values()].filter(q => q.command.touch !== 'inner').map(q => [q.id, /** @type {Entry} */ (q)])).values()];
  const entry = (/** @type {string} */ id, from = '') => /** @type {Entry | undefined} */ (e.registry.commands.get(full(from, id)) || e.registry.commands.get(id));
  /** hints of one command, by whole names, and only those that can be done now
   * @param {readonly Hint[] | undefined} l @param {string} from @param {Source} at @returns {Hint[]} */
  const sound = (l, from, at) => (l || []).flatMap(h => {
    const q = entry(h.command, from);
    if (!q) return [];
    const args = h.args ?? {}, can = h.ask?.length ? true : at.can(q.id, args);
    return can === true ? [{ ...h, command: q.id, args, label: q.command.label || q.command.doc }] : [];
  });
  /** the calls that a command says would make it possible @param {Entry} q @param {Json} args @param {Source} at @returns {Call[]} */
  const needs = (q, args, at) => (q.command.needs?.(at.context(q.owner), args) || []).map(([c, a]) => [entry(c, q.owner)?.id ?? c, a ?? {}]);

  /** What to do first so that this can be done: [] when it can be done now, null when no way was found. What the command says itself is
   * tried first, and then what the engine can try on the side, the shortest way
   * @param {string} id @param {Json} [args] @param {Source} [at] @returns {Call[] | null} */
  function way(id, args = {}, at = e) {
    const q = entry(id);
    if (!q) return null;
    if (at.can(q.id, args) === true) return [];
    /** @param {Source} s @param {Entry} c @param {Json} a @param {number} deep @returns {Call[] | null} */
    const said = (s, c, a, deep) => {
      if (s.can(c.id, a) === true) return [];
      if (!deep) return null;
      /** @type {Call[]} */ const l = [];
      for (const [n, b = {}] of needs(c, a, s)) {
        const need = entry(n), before = need && said(s, need, b, deep - 1);
        if (!before) return null;
        l.push(...before, [n, b]);
        for (const [x, y] of [...before, /** @type {Call} */ ([n, b])]) if (s.aside) { const to = s.aside(x, y); if (!to) return null; s = to; }
      }
      return l.length && (!s.aside || s.can(c.id, a) === true) ? l : null;
    };
    const told = said(at, q, args, 4);
    if (told || !at.aside) return told;
    /** @type {{ s: Source, way: Call[] }[]} */ const l = [{ s: at, way: [] }], seen = new Set([JSON.stringify(at.slices)]);
    const calls = all().filter(c => c.id !== q.id && !['undo', 'redo'].includes(c.id)).flatMap(c => c.command.input?.required?.length ? (c.command.examples || []).map(x => /** @type {Call} */ ([c.id, argsOf(x)])) : [/** @type {Call} */ ([c.id, {}])]);
    for (const { s, way } of l) for (const c of calls) {
      if (seen.size > FAR) return null;
      const to = s.aside?.(c[0], c[1]), k = to && JSON.stringify(to.slices);
      if (!to || seen.has(/** @type {string} */ (k))) continue;
      if (to.can(q.id, args) === true) return [...way, c];
      seen.add(/** @type {string} */ (k)); l.push({ s: to, way: [...way, c] });
    }
    return null;
  }

  /** Commands by what a person calls it, best first @param {string} text @param {{ most?: number }} [q] */
  function find(text, { most = 8 } = {}) {
    const want = words(text).filter((w, _, l) => !EMPTY.has(w) || l.length === 1);
    if (!want.length) return [];
    const l = all().map(q => {
      const had = read.get(q.command);
      if (had) return { q, ...had };
      const c = q.command, id = words(q.id), examples = (c.examples || []).map(x => ({ x, says: words(x.say) }));
      const say = /** @type {[string[], number][]} */ ([[id, 10], [words(c.label || ''), 10], [(c.words || []).flatMap(words), 9], [words(c.doc), 4], [examples.flatMap(x => x.says), 6],
        [Object.entries(c.input?.properties || {}).flatMap(([k, s]) => [...words(k), ...words(s.description || ''), ...(s.enum || []).flatMap(v => words(String(v)))]), 3]]);
      read.set(c, { id, say, examples });
      return { q, id, say, examples };
    });
    const best = (/** @type {string} */ w, /** @type {[string[], number][]} */ say, slip = false) => Math.max(0, ...say.map(([l, n]) => n * Math.max(0, ...l.map(v => like(w, v, slip)))));
    // (a word that some command has is meant as it stands; only one that none has may be a slip of the pen)
    const slips = new Set(want.filter(w => !l.some(x => best(w, x.say) > 0)));
    return l.map(x => {
      const got = want.map(w => best(w, x.say, slips.has(w))), hits = got.filter(Boolean).length;
      const example = x.examples.map(y => ({ x: y.x, n: want.filter(w => y.says.some(v => like(w, v, slips.has(w)))).length })).sort((a, b) => b.n - a.n)[0]?.x;
      // (all of the words count for more than one of them well; of two alike the shorter name)
      return { q: x.q, hits, example, score: got.reduce((a, b) => a + b, 0) * hits / want.length + (x.id.join() === want.join() ? 20 : 0) - x.id.length / 10 };
    }).filter(x => x.hits && x.score > 1).sort((a, b) => b.score - a.score).slice(0, most)
      .map(({ q, example }) => ({ id: q.id, label: q.command.label || q.command.doc, doc: q.command.doc, ...(example && { example }) }));
  }

  /** All that there is to say of one: what it takes, with an example, and whether it can be done now, and if not, why and what to do first
   * @param {string} id @param {Json} [args] @returns {import('./index.js').About | null} */
  function about(id, args) {
    const q = entry(id);
    if (!q) return null;
    const c = q.command, s = c.input, example = c.examples?.[0], a = args ?? argsOf(example), can = e.can(q.id, a);
    const takes = Object.entries(s?.properties || {}).map(([name, p]) => ({ name, needed: !!s?.required?.includes(name), says: p.description || '',
      takes: p.enum ? p.enum.map(String).join(', ') : [p.type || 'any', p.minimum === undefined ? '' : t`from ${p.minimum}`, p.maximum === undefined ? '' : t`to ${p.maximum}`].filter(Boolean).join(' '), ...(p.default !== undefined && { otherwise: p.default }) }));
    return { id: q.id, label: c.label || c.doc, doc: c.doc, keys: q.keys || [], takes, examples: c.examples || [], can: can === true, ...(can !== true && { why: can, way: way(q.id, a) }) };
  }

  /** What to do now, best first, each with why: how to get to what was refused just now, what goes with what was done, then what the parts
   * see in how it all stands. Only what can be done, and what was done just now only where its own `next` says it again. peek: nobody reads it, so it is not passed over either
   * @param {{ most?: number, peek?: boolean }} [q] @returns {Hint[]} */
  function next({ most = 3, peek = false } = {}) {
    const last = asked.at(-1), done = asked.findLast(q => q.ok && !q.back), /** @type {Hint[]} */ l = [];
    if (last && !last.ok) {
      const w = way(last.command, last.args), first = w?.[0], q = entry(last.command);
      if (first) l.push(...sound([{ command: first[0], args: first[1] ?? {}, why: t`Then ${q?.command.label || last.command} can be done` }], '', e));
      if (!q) for (const x of find(last.command.replace(/[.:]/g, ' '), { most: 2 })) l.push({ command: x.id, args: argsOf(x.example), ask: entry(x.id)?.command.input?.required || [], label: x.label, why: t`There is no command ${last.command}` });
    }
    const row = repeats(asked).at(-1);
    if (row && row.end === asked.length) for (const c of row.instead) { const q = entry(c); if (q) l.push({ command: q.id, args: {}, ask: q.command.input?.required || [], label: q.command.label || q.command.doc, why: t`It does ${row.times} of those at once` }); }
    const q = done && entry(done.command);
    const own = q ? sound(q.command.next?.(e.context(q.owner), done.args ?? {}), q.owner, e) : [];
    if (q) l.push(...own);
    else l.push(...sound(o.start?.(e.context('')), '', e));
    for (const p of [...(e.parts || [])].sort((a, b) => Number(b.name === q?.owner) - Number(a.name === q?.owner))) l.push(...sound(p.hints?.(e.context(p.name)), p.name, e));
    const is = (/** @type {Pick<Hint, 'command' | 'args'>} */ a, /** @type {Pick<Hint, 'command' | 'args'>} */ b) => a.command === b.command && same(JSON.parse(JSON.stringify(a.args ?? {})), JSON.parse(JSON.stringify(b.args ?? {})));
    const good = l.filter((h, i) => (own.includes(h) || !(done && is(h, done))) && !quiet.some(x => is(h, x)) && l.findIndex(x => is(h, x)) === i);
    // (one that stood while the work went on elsewhere was read, and is not wanted: it makes room, until what it was about has gone and come again)
    const key = (/** @type {Hint} */ h) => h.command + JSON.stringify(h.args ?? {}), standing = new Map(good.map(h => [key(h), given0.get(key(h))]));
    given0 = new Map([...standing].flatMap(([k, v]) => (v === undefined ? [] : [[k, v]])));
    const out = good.filter(h => made0 - (standing.get(key(h)) ?? made0) < PATIENCE).slice(0, most);
    if (!peek) for (const h of out) if (!given0.has(key(h))) given0.set(key(h), made0);
    return out;
  }

  /** the same again and again, with nothing between but going about @param {readonly Asked[]} l */
  function repeats(l) {
    const /** @type {{ command: string, times: number, end: number, instead: string[] }[]} */ out = [];
    let command = '', times = 0, end = 0;
    const close = () => { if (times >= ROW) out.push({ command, times, end, instead: all().filter(q => q.command.spares?.some(s => (entry(s, q.owner)?.id ?? s) === command)).map(q => q.id) }); };
    for (const [i, q] of l.entries()) {
      if (!q.ok || entry(q.command)?.command.goes) continue;
      if (q.command !== command) { close(); command = q.command; times = 0; }
      ++times; end = i + 1;
    }
    close();
    return out;
  }
  /** Where the work went: of all that was asked, what made something, what only went somewhere, what was refused, did nothing or was taken
   * back, how much had to be given, and what would have spared it @param {readonly Asked[]} [l] @returns {import('./index.js').Friction} */
  function friction(l = asked) {
    const goes = (/** @type {Asked} */ q) => !!entry(q.command)?.command.goes, back = l.filter(q => q.ok && q.back).length;
    const made = l.filter(q => q.ok && !q.back && !goes(q) && q.changed).length, went = l.filter(q => q.ok && goes(q)).length, refused = l.filter(q => !q.ok);
    const /** @type {Record<string, number>} */ why = {};
    for (const q of refused) { const k = `${q.command}: ${q.why || t`no reason was given`}`; why[k] = (why[k] || 0) + 1; }
    return { asked: l.length, made, went, refused: refused.length, nothing: l.length - made - went - refused.length - back, back, given: given(l.map(q => q.args)), why, again: repeats(l).map(({ end: _, ...q }) => q).sort((a, b) => b.times - a.times) };
  }
  return { find, about, way, next, friction, asked: /** @type {readonly Asked[]} */ (asked), /** not this one again */ hush: (/** @type {Hint} */ h) => { quiet.push(h); }, /** the next one begins at nothing */ clear: () => { asked.length = 0; given0.clear(); }, close: () => { stop?.(); } };
}

/** Is the help right? In every state that the commands bring about: each hint has a why and can be done somewhere where it is given, what a command needs does make it
 * possible, and each example can be done somewhere @param {readonly import('./index.js').AnyPart[]} parts @param {import('./index.js').WalkOptions} [o] @returns {{ whole: boolean, wrong: string[] }} */
function vouch(parts, o = {}) {
  const g = explore(parts, o), e = createEngine({ ...o.engine, parts, still: true }), wrong = /** @type {Set<string>} */ (new Set()), shown = /** @type {Set<string>} */ (new Set()), hints = /** @type {Map<string, true | string>} */ (new Map());
  if (g.broken) return { whole: false, wrong: [g.broken.why] };
  const all = [...new Map([...e.registry.commands.values()].map(q => [q.id, q])).values()].filter(q => q.command.touch !== 'inner');
  const check = (/** @type {Source} */ at, /** @type {string} */ from, /** @type {string} */ owner, /** @type {readonly Hint[] | undefined} */ l) => {
    for (const h of l || []) {
      const q = e.registry.find(h.command, owner);
      if (!q) { wrong.add(`${from} has a hint to ${h.command}, which is no command`); continue; }
      if (!h.why) wrong.add(`${from} does not say why ${q.id}`);
      const can = h.ask?.length ? true : at.can(q.id, h.args ?? {}), k = `${from} has a hint to ${q.id} ${JSON.stringify(h.args ?? {})}`;
      if (hints.get(k) !== true) hints.set(k, can);
    }
  };
  for (const s of g.states) {
    const at = e.from(s.state);
    for (const p of parts) check(at, p.name, p.name, p.hints?.(at.context(p.name)));
    for (const q of all) for (const x of q.command.examples || []) {
      const can = at.can(q.id, argsOf(x));
      if (can === true) { shown.add(q.id + x.say); continue; }
      /** @type {Source | null} */ let to = at;
      const l = q.command.needs?.(at.context(q.owner), x.args) || [];
      for (const [c, a] of l) to = to?.aside?.(e.registry.find(c, q.owner)?.id ?? c, a) ?? null;
      if (l.length && to?.can(q.id, argsOf(x)) !== true) wrong.add(`${q.id} needs ${l.map(c => c[0]).join(', ')}, and then it cannot be done`);
    }
  }
  for (const c of g.steps) { const q = c.command && e.registry.find(c.command, ''); if (q) { const s = g.states[c.to]; if (!s) continue; const at = e.from(s.state); check(at, q.id, q.owner, q.command.next?.(at.context(q.owner), c.args ?? {})); } }
  for (const q of all) for (const x of q.command.examples || []) if (!shown.has(q.id + x.say)) wrong.add(`${q.id} has an example that can be done in no state: ${x.say}`);
  // (`next` leaves out what cannot be done just then. What can be done in none of the states where it is offered is a slip)
  for (const [k, can] of hints) if (can !== true) wrong.add(`${k} that can never be done: ${can}`);
  return { whole: g.whole, wrong: [...wrong] };
}
export { createHelp, vouch };
