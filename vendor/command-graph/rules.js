// @ts-check
// Rules as data: what must be so after every step of an app, whichever command was run.
// A rule carries a case that breaks it, so that a rule which cannot fail is found (`idle`). MIT
import { told } from './faults.js';
import { same } from './json.js';
/** @typedef {import('./index.js').Rule} Rule */
/** @typedef {import('./index.js').RuleStep} RuleStep */
/** @typedef {import('./index.js').Json} Json */

/** what a rule says of a step, or '' @param {Rule} rule @param {RuleStep} step @returns {string} */
function breaks(rule, step) {
  try {
    // (a step that is a command as it is written is for the rules about that, and only for them)
    if (!!step.entry !== !!rule.written) return '';
    if (step.entry) { const w = rule.written?.(step.entry); return w === undefined || w === true ? '' : w || rule.says; }
    const a = rule.always?.(step.after), b = a === undefined || a === true ? rule.each?.(step) : a;
    return b === undefined || b === true ? '' : typeof b === 'string' && b ? b : rule.says;
  } catch (e) { return `The rule threw: ${told(e)}`; }
}

/** Every rule that a step breaks, each with why @param {readonly Rule[]} rules @param {RuleStep} step
 * @returns {{ id: string, why: string }[]} */
const judge = (rules, step) => rules.flatMap(r => {
  const why = breaks(r, step);
  return why ? [{ id: r.id, why }] : [];
});

/** A step as a test writes it: what is left out is as it is when nothing is wrong @param {Partial<RuleStep>} s @returns {RuleStep} */
const stepOf = s => {
  const before = s.before ?? {};
  return { command: 'do', args: {}, can: true, ok: true, changed: false, goes: false, outside: '', passing: [], ...s, before, after: s.after ?? before };
};

/** The rules that do not notice what they are for: `breaks` is missing, or the rule is quiet about it; or that find fault with `fits`.
 * @param {readonly Rule[]} rules @returns {{ id: string, why: string }[]} */
function idle(rules) {
  const seen = new Set(), out = [];
  for (const r of rules) {
    if (seen.has(r.id)) out.push({ id: r.id, why: 'There are two rules with this name' });
    seen.add(r.id);
    if (!r.says?.trim()) out.push({ id: r.id, why: 'It does not say what must be so' });
    if (r.written ? r.always || r.each : !r.always && !r.each) out.push({ id: r.id, why: 'It looks at nothing, or at two things: give it always() and each(), or written()' });
    else if (!r.breaks?.length) out.push({ id: r.id, why: 'It has no case that breaks it' });
    else for (const [i, s] of r.breaks.entries()) if (!breaks(r, stepOf(s))) out.push({ id: r.id, why: `It finds nothing wrong with its case ${i + 1}` });
    for (const [i, s] of (r.fits ?? []).entries()) { const why = breaks(r, stepOf(s)); if (why) out.push({ id: r.id, why: `It finds fault with what is right, case ${i + 1}: ${why}` }); }
  }
  return out;
}

const ODD = /\b(?:undefined|NaN)\b|\[object \w+\]/;
/** the slices that are made, without those that only say where one is @param {RuleStep} s @param {Readonly<Record<string, Json>>} slices */
const made = (s, slices) => Object.fromEntries(Object.entries(slices).filter(([k]) => !s.passing.includes(k)));

/** What is owed to whoever asks, in any app @type {readonly Rule[]} */
const manners = Object.freeze([
  { id: 'no-with-a-reason', says: 'A command that is refused says why',
    each: s => s.ok || !!s.why?.trim(), breaks: [{ ok: false }, { ok: false, why: ' ' }], fits: [{ ok: false, why: 'The basket is empty' }] },
  { id: 'no-changes-nothing', says: 'A command that is refused changes nothing',
    each: s => s.ok || same(s.before, s.after), breaks: [{ ok: false, why: 'No', before: { a: 1 }, after: { a: 2 } }], fits: [{ ok: false, why: 'No', before: { a: 1 }, after: { a: 1 } }] },
  { id: 'offered-is-done', says: 'What is offered can be done: can() and run() agree',
    each: s => s.can !== true || s.ok || `It was offered, and then refused: ${s.why ?? ''}`, breaks: [{ can: true, ok: false, why: 'No' }], fits: [{ can: 'No', ok: false, why: 'No' }] },
  { id: 'refused-is-not-done', says: 'What is not offered is not done either',
    each: s => s.can === true || !s.ok || `It was refused (${s.can}), and then done`, breaks: [{ can: 'No', ok: true }] },
  { id: 'plain-words', says: 'What is said is for a person: no undefined, NaN or [object Object]',
    each: s => !ODD.test(`${s.why ?? ''} ${s.said ?? ''}`) || `It says "${s.why ?? s.said}"`, breaks: [{ said: 'Set undefined to 3' }, { ok: false, why: 'NaN is too much' }], fits: [{ said: 'Nothing is undefinedly large' }] },
  { id: 'never-silent', says: 'A command that was done changes something, says something or gives something',
    each: s => !s.ok || s.changed || s.goes || !!s.outside || !!s.reached?.length || !!s.said || s.gave !== undefined || !same(s.before, s.after), breaks: [{ ok: true }], fits: [{ said: 'It is so already' }, { goes: true }, { reached: ['a sound'] }] },
  { id: 'going-makes-nothing', says: 'To go somewhere, choose or look changes nothing that was made',
    each: s => !s.goes || same(made(s, s.before), made(s, s.after)), breaks: [{ goes: true, before: { doc: 1 }, after: { doc: 2 } }], fits: [{ goes: true, passing: ['view'], before: { view: 1 }, after: { view: 2 } }] },
]);


/** What undo owes, in any app. They look at a `trial` @type {readonly Rule[]} */
const undoing = Object.freeze([
  { id: 'undo-returns', says: 'Undo gives back exactly what was there',
    each: s => !s.undone || same(made(s, s.before), made(s, s.undone)), breaks: [{ before: { a: 1 }, after: { a: 2 }, undone: { a: 3 } }], fits: [{ before: { a: 1 }, after: { a: 2 }, undone: { a: 1 } }] },
  { id: 'redo-returns', says: 'Redo does again exactly what was undone',
    each: s => !s.redone || same(made(s, s.after), made(s, s.redone)), breaks: [{ before: { a: 1 }, after: { a: 2 }, redone: { a: 1 } }], fits: [{ before: { a: 1 }, after: { a: 2 }, redone: { a: 2 } }] },
  { id: 'one-act-one-step', says: 'One act is one step of undo',
    each: s => (s.steps ?? 0) <= 1 || `It made ${s.steps} steps`, breaks: [{ steps: 2 }], fits: [{ steps: 1 }, { steps: 0 }] },
  { id: 'nothing-for-good', says: 'What changes what was made can be undone',
    each: s => s.steps === undefined || s.steps !== 0 || same(made(s, s.before), made(s, s.after)), breaks: [{ steps: 0, before: { a: 1 }, after: { a: 2 } }], fits: [{ steps: 1, before: { a: 1 }, after: { a: 2 } }] },
  { id: 'no-empty-step', says: 'A step of undo undoes something',
    each: s => !s.steps || s.steps < 0 || !same(made(s, s.before), made(s, s.after)), breaks: [{ steps: 1, before: { a: 1 } }], fits: [{ steps: 0, before: { a: 1 } }] },
  { id: 'never-throws', says: 'A command is done, or refused in words: it does not break',
    each: s => !s.threw || `It threw: ${s.threw}`, breaks: [{ threw: 'x is not a function' }] },
  { id: 'asks-only', says: 'A command leaves what it was given as it was',
    each: s => s.kept !== false, breaks: [{ kept: false }] },
  { id: 'soon', says: 'A command is done before anybody waits for it (a second)',
    each: s => (s.ms ?? 0) < 1000 || `It took ${Math.round(s.ms ?? 0)} ms`, breaks: [{ ms: 4000 }], fits: [{ ms: 20 }] },
]);

export { idle, judge, manners, stepOf, undoing };
