// @ts-check
// Temporal / trace invariants over ordered command or workflow histories.
// Checks `before`, `never`, `within`, and `eventually` rules over a trace of `{ to, by? }` steps,
// returning minimal violation witnesses without mutating or inspecting private business data. MIT
/** @typedef {import('./index.js').TraceStep} TraceStep */
/** @typedef {import('./index.js').TraceRule} TraceRule */
/** @typedef {import('./index.js').TraceResult} TraceResult */

/** Follow one rule along a trace, as far as its first violation.
 * @param {TraceRule} rule @param {readonly TraceStep[]} trace */
function follow(rule, trace) {
  let observed = false, approved = false;
  /** @type {number | undefined} */ let pending = undefined;
  /** @type {number | undefined} */ let broke = undefined;
  for (const [i, move] of trace.entries()) {
    if (rule.kind === 'before') {
      if (move.by === rule.by) approved = true;
      if (move.to === rule.step && !approved) broke = i;
    } else if (rule.kind === 'never') {
      if (observed && move.to === rule.forbidden) broke = i;
    } else {
      if (pending !== undefined && rule.targets.includes(move.to)) pending = undefined;
      if (rule.kind === 'within' && pending !== undefined && i - pending >= rule.within) broke = i;
      else if (move.to === rule.step) pending ??= i;
    }
    if (broke !== undefined) break;
    if (move.to === rule.step) observed = true;
  }
  return { observed, approved, pending, broke };
}

/** Evaluate one temporal rule over an ordered trace of visited nodes/states.
 * A partial trace (`ended = false`) leaves open deadlines as `'pending'`; a finished trace
 * (`ended = true`) marks still-open deadlines as `'violation'`. The oldest pending deadline
 * survives loops through its origin step.
 * @param {TraceRule} rule @param {readonly TraceStep[]} trace @param {boolean} [ended] @returns {TraceResult} */
function checkTrace(rule, trace, ended = false) {
  const { observed, pending, broke } = follow(rule, trace);
  const status = broke !== undefined || (pending !== undefined && ended) ? 'violation' : pending !== undefined ? 'pending' : observed ? 'observed' : 'untested';
  const index = broke ?? trace.length - 1;
  return {
    status,
    index,
    witness: status === 'violation'
      ? trace.slice(0, index + 1).map(({ to, by }) => ({ to, ...(by !== undefined ? { by } : {}) }))
      : [],
  };
}

/** What a rule still remembers of a trace. Two traces that end in the same state and stand the same
 * have the same future, so `explore` may treat them as one; otherwise it must visit both.
 * @param {TraceRule} rule @param {readonly TraceStep[]} trace @returns {boolean | number} */
function standing(rule, trace) {
  const { observed, approved, pending } = follow(rule, trace);
  if (rule.kind === 'before') return approved;
  if (rule.kind === 'never') return observed;
  if (pending === undefined) return false;
  return rule.kind === 'within' ? trace.length - pending : true;
}

/** Evaluate a list of temporal rules over a trace, attaching each rule's `id` if present.
 * @param {readonly TraceRule[]} rules @param {readonly TraceStep[]} trace @param {boolean} [ended]
 * @returns {(TraceResult & { id?: string })[]} */
function auditTrace(rules, trace, ended = false) {
  return rules.map(rule => ({
    ...(rule.id !== undefined ? { id: rule.id } : {}),
    ...checkTrace(rule, trace, ended),
  }));
}

export { auditTrace, checkTrace, standing };
