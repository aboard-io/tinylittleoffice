// @ts-check
// Rehearsal harness for evaluating Goals and Paths on fresh stages.
// Records requests, pointer motions, refusals, and help suggestions so before/after
// runs can compare effort without losing completed Goals. MIT
import { told } from './faults.js';
import { named, same } from './json.js';

/** What a guest can ask for, from the public words and inputs alone.
 * @param {import('./index.js').CommandList} graph */
function sheet(graph) {
  const registry = 'registry' in graph ? graph.registry : graph;
  /** @type {Set<string>} */ const seen = new Set();
  /** @type {string[]} */ const lines = [];
  for (const { id, command: c } of registry.commands.values()) {
    if (seen.has(id) || c.touch === 'inner') continue;
    seen.add(id);
    lines.push(id + '  ' + c.doc);
    const s = c.input;
    if (s?.properties) {
      for (const [name, arg] of Object.entries(s.properties)) {
        const { description, type, enum: choices, ...limits } = arg;
        const takes = choices?.map(v => JSON.stringify(v)).join(' | ') || type || 'any';
        const more = Object.keys(limits).length ? ' ' + JSON.stringify(limits) : '';
        lines.push('  ' + name + (s.required?.includes(name) ? ' ' : '? ') + takes + more +
          (description ? '  ' + description : ''));
      }
    } else if (s) lines.push('  ' + JSON.stringify(s));
    for (const x of c.examples || []) lines.push('  e.g. ' + x.say + '  ' + JSON.stringify(x.args ?? {}));
  }
  return lines.join('\n');
}

/** Count requests as they happen, even the ones that never get into the engine's log.
 * @param {import('./index.js').Stage} s @param {import('./index.js').Take} t */
function listen(s, t) {
  const graph = 'graph' in s ? s.graph : s;
  const offers = () => {
    const line = t.steps.at(-1);
    try { if (line && s.help) line.next = structuredClone(s.help.next({ peek: true })); } catch (e) { t.error ??= told(e); }
  };
  const stops = [graph.heard(q => {
    const line = { ...q };
    t.steps.push(line);
    try { if (q.args !== undefined) line.args = structuredClone(q.args); } catch (e) { t.error ??= told(e); }
    offers();
  }), s.settled?.(offers)];
  return () => { for (const f of stops) f?.(); };
}

/** Did a hint say this step? What the hint leaves open (`ask`) may be anything.
 * @param {import('./index.js').Hint} h @param {import('./index.js').Asked} q */
const said = (h, q) => h.command === q.command &&
  same({ ...bare(h.args), ...pick(q.args, h.ask) }, bare(q.args));
const bare = (/** @type {import('./index.js').Json | undefined} */ a) => named(a) ? a : {};
const pick = (/** @type {import('./index.js').Json | undefined} */ a, /** @type {readonly string[]} */ names = []) =>
  Object.fromEntries(Object.entries(bare(a)).filter(([k]) => names.includes(k)));

/** What the steps tell once all of them are there. @param {import('./index.js').Take} t */
function read(t) {
  for (const [i, q] of t.steps.entries()) {
    const before = t.steps[i - 1]?.next;
    if (q.next && !q.next.length) t.silent.push(i + 1);
    if (before && !before.some(h => said(h, q))) t.unsaid.push(i + 1);
    if (!q.ok) t.refused.push({ command: q.command, why: q.why ?? '', answered: !!q.next?.length });
  }
}

/** One try. Even a player that stops short leaves a log and a measure of the work.
 * @template {import('./index.js').Stage} S
 * @param {import('./index.js').RehearsalOptions<S>} o
 * @param {import('./index.js').Task<ReturnType<S['world']>>} task @param {import('./index.js').Player<S>} player */
async function take(o, task, player) {
  /** @type {import('./index.js').Take} */
  const t = { task: task.name, player: player.name, held: !!task.held, done: false,
    steps: [], refused: [], silent: [], unsaid: [] };
  const fail = (/** @type {unknown} */ e) => { t.error ??= told(e); t.done = false; };
  /** @type {S | undefined} */ let s;
  /** @type {(() => void) | undefined} */ let stop;
  try {
    s = await o.stage();
    stop = listen(s, t);
    const r = await player.play({ name: task.name, ask: task.ask }, s);
    if (r?.wishes) t.wishes = r.wishes;
    const done = task.done(/** @type {ReturnType<S['world']>} */ (s.world()));
    if (done === true) t.done = t.error === undefined;
    else t.missing = done;
  } catch (e) { fail(e); }
  try {
    stop?.();
    read(t);
    if (s?.hand) { t.log = s.hand.log; t.friction = s.hand.friction(); }
  } catch (e) { fail(e); }
  try { await s?.close?.(); } catch (e) { fail(e); }
  return t;
}

/** One row per task and player. A command and a motion are different counts.
 * @param {import('./index.js').Take} t @returns {import('./index.js').TakeRow} */
function row(t) {
  const { task, player, held, done, friction: f } = t;
  return { task, player, held, done, steps: t.steps.length, refused: t.refused.length,
    ...(t.steps[0]?.next && { silent: t.silent.length, unsaid: t.unsaid.length }),
    ...(f && { motions: f.motions, travel: f.travel, scrolls: f.scrolls,
      between: f.between, about: f.about, idle: f.idle, missed: f.refused }) };
}

/** @template {import('./index.js').Stage} S
 * @param {import('./index.js').RehearsalOptions<S>} o @returns {Promise<import('./index.js').Rehearsal>} */
async function rehearse(o) {
  for (const list of [o.tasks, o.players]) {
    if (new Set(list.map(x => x.name)).size !== list.length) throw Error('Give each task and each player a distinct name');
  }
  /** @type {import('./index.js').Take[]} */ const takes = [];
  for (const task of o.tasks) for (const player of o.players) takes.push(await take(o, task, player));
  return { takes, table: takes.map(row) };
}

/** Compare like with like. A held task counts for whether it can still be done. Leave its cost out.
 * @param {import('./index.js').Rehearsal} before @param {import('./index.js').Rehearsal} after
 * @returns {import('./index.js').Comparison} */
function compare(before, after) {
  /** @type {import('./index.js').Comparison} */
  const out = { shorter: [], longer: [], lost: [], gained: [], worse: false };
  /** @type {import('./index.js').Measure[]} */
  const measures = ['steps', 'refused', 'silent', 'unsaid', 'motions', 'travel', 'scrolls', 'between', 'about', 'idle', 'missed'];
  const key = (/** @type {import('./index.js').TakeRow} */ r) => JSON.stringify([r.task, r.player]);
  const rows = new Map(after.table.map(r => [key(r), r]));
  for (const a of before.table) {
    const { task, player } = a, b = rows.get(key(a));
    if (a.done && !b?.done) out.lost.push({ task, player });
    if (!a.done && b?.done) out.gained.push({ task, player });
    if (!a.done || !b?.done || a.held || b.held) continue;
    for (const measure of measures) {
      const was = a[measure], now = b[measure];
      if (was === undefined || now === undefined || was === now) continue;
      (now < was ? out.shorter : out.longer).push({ task, player, measure, before: was, after: now });
    }
  }
  out.worse = out.lost.length > 0;
  return out;
}
export { compare, rehearse, sheet };
