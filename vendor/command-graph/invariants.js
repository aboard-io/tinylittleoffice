// @ts-check
// Temporal / trace invariants over ordered command or workflow histories.
// Checks `before`, `never`, `within`, and `eventually` rules over a trace of `{ to, by? }` steps,
// returning minimal violation witnesses without mutating or inspecting private business data. MIT
/** @typedef {import('./index.js').TraceStep} TraceStep */
/** @typedef {import('./index.js').TraceRule} TraceRule */
/** @typedef {import('./index.js').TraceResult} TraceResult */

/** Evaluate one temporal rule over an ordered trace of visited nodes/states.
 * A partial trace (`ended = false`) leaves open deadlines as `'pending'`; a finished trace
 * (`ended = true`) marks still-open deadlines as `'violation'`. The oldest pending deadline
 * survives loops through its origin step.
 * @param {TraceRule} rule @param {readonly TraceStep[]} trace @param {boolean} [ended] @returns {TraceResult} */
function checkTrace(rule, trace, ended = false) {
  let observed = false, approved = false;
  /** @type {number | undefined} */ let pending = undefined;
  /** @param {'violation' | 'observed' | 'pending' | 'untested'} status @param {number} index @returns {TraceResult} */
  const result = (status, index) => ({
    status,
    index,
    witness: status === 'violation'
      ? trace.slice(0, index + 1).map(({ to, by }) => ({ to, ...(by !== undefined ? { by } : {}) }))
      : [],
  });
  for (const [i, move] of trace.entries()) {
    if (rule.kind === 'before') {
      if (move.by === rule.by) approved = true;
      if (move.to === rule.step && !approved) return result('violation', i);
    } else if (rule.kind === 'never') {
      if (observed && move.to === rule.forbidden) return result('violation', i);
    } else if (rule.kind === 'within') {
      if (pending !== undefined && rule.targets.includes(move.to)) pending = undefined;
      if (pending !== undefined && i - pending >= rule.within) return result('violation', i);
      if (move.to === rule.step) pending ??= i;
    } else if (rule.kind === 'eventually') {
      if (pending !== undefined && rule.targets.includes(move.to)) pending = undefined;
      if (move.to === rule.step) pending ??= i;
    }
    if (move.to === rule.step) observed = true;
  }
  return result(
    pending !== undefined ? (ended ? 'violation' : 'pending') : observed ? 'observed' : 'untested',
    trace.length - 1,
  );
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

export { auditTrace, checkTrace };
