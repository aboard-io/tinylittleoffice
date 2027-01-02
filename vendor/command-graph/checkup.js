// @ts-check
// One call that runs every check an app's parts alone can answer, and says which checks to add next and why.
// It is where a test strategy starts: fix each `bug`, judge each `look`, then work down `next`. The whole list of checks, by the
// question each one answers, is in skills/rehearsal/CHECKS.md. Nothing here opens a page or runs an effect. MIT
import { createEngine } from './engine.js';
import { explore, fuzz } from './graph.js';
import { createHelp, vouch } from './help.js';
import { coupling, detour, drift, habits, outline, regroup, structure, traps, wayTo } from './insight.js';
import { clashes } from './keys.js';
import { measure } from './measure.js';
import { sweep } from './sweep.js';
/** @import { AnyPart, Checkup, CheckupOptions, Finding, Goal, MapMetrics, Step } from './index.js' */

const MOST = 5;
const call = (/** @type {Step} */ s) => s.command ?? (s.effect ? `${s.effect} answers${s.why === undefined ? '' : ' with a failure'}` : s.outside ?? '');
const way = (/** @type {readonly Step[]} */ l) => l.map(s => call(s) + (s.command && s.args && Object.keys(s.args).length ? ' ' + JSON.stringify(s.args) : ''));

/** @param {readonly AnyPart[]} parts @param {CheckupOptions} [o] @returns {Checkup} */
function checkup(parts, o = {}) {
  const { goals = [], logs = [], saved, seed = 1, steps = 2000, walks = 1, ...walk } = o;
  /** @type {Finding[]} */ const findings = [];
  /** @type {{ check: string, why: string }[]} */ const next = [];
  const tell = (/** @type {Finding['level']} */ level, /** @type {string} */ check, /** @type {string} */ what, /** @type {readonly Step[]} */ l = []) => { findings.push({ level, check, what, ...(l.length && { way: way(l) }) }); };
  const add = (/** @type {string} */ check, /** @type {string} */ why) => { next.push({ check, why }); };

  const options = { ...o.engine, parts }, engine = createEngine({ ...options, still: true });
  for (const f of engine.faults) tell('bug', 'createEngine', `${f.at}: ${f.found}`);
  const commands = [...new Map([...engine.registry.commands.values()].map(q => [q.id, q])).values()].filter(q => q.command.touch !== 'inner' && q.owner !== '' && (o.only?.(q.id) ?? true));

  // ---- what can happen
  const graph = explore(parts, walk), { broken } = graph;
  // (what was not seen in a part of the graph may still be there, so only the whole graph makes an absence a bug)
  const absent = graph.whole ? 'bug' : 'look';
  if (broken) tell('bug', 'explore', broken.why, broken.way);
  else if (!graph.whole) {
    const far = fuzz(parts, { ...walk, seed, steps, walks });
    if (far.broken) tell('bug', 'fuzz', far.broken.why, far.broken.way);
  }
  const swept = sweep(parts, { ...(o.engine && { engine: o.engine }), ...(o.words && { words: o.words }), ...(o.only && { only: o.only }) });
  for (const d of swept.defects) tell(d.kind === 'silent' ? 'look' : 'bug', 'sweep', d.why, d.way.map(([command, args = {}]) => ({ command, args })));

  // ---- what its shape says
  /** @type {MapMetrics | undefined} */ let shape;
  const ends = goals.filter(g => g.done);
  const passes = (/** @type {Goal} */ g) => (/** @type {Readonly<Record<string, import('./index.js').JsonObject>>} */ s) => g.done?.(s);
  if (!broken) {
    for (const id of graph.never) if (swept.unreached.includes(id)) tell(absent, 'explore', `${id} can never be done${graph.whole ? '' : ' in any state that was tried'}`);
    for (const g of ends) {
      const l = wayTo(graph, passes(g));
      if (!l) tell(absent, 'goalPaths', `the Goal ${g.id} cannot be reached${graph.whole ? '' : ' in any state that was tried'}`);
      else if (!l.length) tell('look', 'goalPaths', `the Goal ${g.id} is met before anything is done, so its check proves nothing`);
    }
    const first = (/** @type {number} */ id) => wayTo(graph, s => s === graph.states[id]?.state) ?? [];
    const stuck = graph.stuck.filter(id => !ends.some(g => passes(g)(/** @type {never} */ (graph.states[id]?.state))));
    if (stuck[0] !== undefined) tell('look', 'explore', `${stuck.length} ${stuck.length === 1 ? 'state has' : 'states have'} no way on but undo${ends.length ? ', and no Goal is met there' : '. Say with a Goal which of them are finished work'}`, first(stuck[0]));
    const lost = ends.length && graph.whole ? traps(graph, ends).filter(id => !stuck.includes(id)) : [];
    if (lost[0] !== undefined) tell('look', 'traps', `no Goal can be reached any more from ${lost.length} ${lost.length === 1 ? 'state' : 'states'}, though there is still something to do there`, first(lost[0]));
    if (o.node) shape = measure(structure(graph, { node: o.node, goals: ends, roles: id => engine.registry.commands.get(id)?.command.roles }));
    if (new Set(commands.map(q => q.owner)).size > 1) for (const s of regroup(coupling(graph)).strays.slice(0, MOST)) tell('look', 'regroup', `${s.command} is tied more to ${s.toward} than to ${s.group}`);
    // (undo passes over what has no `back`, and takes back an older change in its place, with no word of it)
    const fixed = commands.filter(q => {
      const at = graph.steps.find(s => s.command === q.id && s.from !== s.to), from = at && graph.states[at.from];
      if (!from || q.command.goes) return false;
      const there = createEngine({ ...options, still: true, from: { hand: () => ({ slices: /** @type {import('./engine.js').Slices} */ (from.state), past: [], future: [], begun: 0, at: 0, waiting: [] }) } });
      const told = there.preview(q.id, at.args);
      return told.ok && !told.canUndo && told.changes.some(c => !parts.find(p => p.name === c.part)?.passing);
    }).map(q => q.id);
    if (fixed.length) tell('look', 'preview', `undo passes over ${fixed.join(', ')}: give \`back\`, or \`goes\` if it only moves about`);
    // ---- what it says of itself
    for (const wrong of vouch(parts, walk).wrong) tell(absent, 'vouch', wrong);
  }
  for (const q of clashes(commands).twice) tell('look', 'clashes', `${q.key} means both ${q.pair.replace(' ~ ', ' and ')}`);

  // ---- what people really did
  if (logs.length) {
    const goes = (/** @type {string} */ id) => !!engine.registry.commands.get(id)?.command.goes, help = createHelp(engine);
    const asked = logs.map(l => l.flatMap(q => 'ok' in q ? [{ changed: q.ok, ...q }] : [])), all = asked.map(l => help.friction(l));
    help.close();
    /** @type {Map<string, number>} */ const why = new Map(), /** @type {Map<string, { times: number, instead: readonly string[] }>} */ again = new Map();
    for (const f of all) {
      for (const [k, n] of Object.entries(f.why)) why.set(k, (why.get(k) ?? 0) + n);
      for (const r of f.again) again.set(r.command, { times: Math.max(again.get(r.command)?.times ?? 0, r.times), instead: r.instead });
    }
    for (const [k, n] of [...why].sort((a, b) => b[1] - a[1]).slice(0, MOST)) tell('look', 'friction', `refused ${n} times: ${k}`);
    for (const [id, r] of again) tell('look', 'friction', `${id} was done ${r.times} times in a row${r.instead.length ? `, and ${r.instead.join(' or ')} does that at once` : ', and nothing does that at once'}`);
    for (const g of ends) {
      const l = logs.map(log => detour(options, log, g)).filter(d => d.reached && d.extra !== null), extra = l.reduce((n, d) => n + (d.extra ?? 0), 0);
      if (extra > 0) tell('look', 'detour', `the Goal ${g.id} took ${(extra / l.length).toFixed(1)} steps more than the shortest way, over ${l.length} ${l.length === 1 ? 'log' : 'logs'}`);
    }
    for (const s of regroup(habits(logs, { skip: goes }).links).strays.slice(0, MOST)) tell('look', 'habits', `${s.command} is used with ${s.toward} more than with ${s.group}`);
  }
  const shown = outline(graph, { goals, ...(o.node && { node: o.node }) });
  if (saved && !broken) for (const w of drift(saved, shown).worse) tell('look', 'drift', w);

  // ---- what to check next, and why here
  if (graph.some.length) add('explore', `only some inputs were tried (${graph.some.slice(0, MOST).join(', ')}): give \`words\`, or a \`minimum\` and \`maximum\``);
  else if (!graph.whole && !broken) add('fuzz', 'there are more states than `most`: leave out of `see` what no command reads, or fuzz with several seeds');
  if (!o.always) add('explore', 'nothing says what must always be true: give `always`');
  if (!o.trace?.length) add('checkTrace', 'nothing says what must come before what: give `trace`, with a `node` that names the states');
  if (!ends.length) add('goalPaths', 'nothing says what people come to do: give `goals`, each with `done`');
  const waits = parts.flatMap(p => Object.keys(p.effects ?? {}).map(k => `${p.name}:${k}`)).filter(k => !o.answers?.[k]);
  if (waits.length) add('explore', `effects answer only null or a failure here (${waits.slice(0, MOST).join(', ')}): give \`answers\` like the real ones`);
  if (commands.some(q => q.command.roles?.length)) add('roleAllowed', '`roles` hides commands and does not stop them: test that the server refuses them too');
  const bare = commands.filter(q => q.command.input?.required?.length && !q.command.examples?.length).map(q => q.id);
  if (bare.length) add('vouch', `a command that must be given something has no example (${bare.slice(0, MOST).join(', ')}), so help cannot show it`);
  if (!logs.length) add('habits', 'no real work was looked at: give `logs`, as `engine.heard` tells them');
  if (!saved) add('drift', 'keep `outline` beside the tests and give it as `saved`, so that a change to the shape of the app is seen');
  if (!broken) add('rehearse', 'all of this is about what can be done, and not how hard it is: rehearse the Goals');
  return { ok: !findings.some(f => f.level === 'bug'), whole: graph.whole, findings: findings.sort((a, b) => Number(a.level === 'look') - Number(b.level === 'look')), next, outline: shown, ...(shape && { shape }) };
}
export { checkup };
