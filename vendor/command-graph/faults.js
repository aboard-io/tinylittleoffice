// @ts-check
// Structured diagnostic faults: code, location, actual value, expected shape, and suggested fix. MIT
/** @typedef {import('./index.js').Fault} Fault */

/** @param {string} code @param {string} at @param {string} found @param {string} wanted @param {string} repair
 * @param {unknown} [cause] @returns {Fault} */
const fault = (code, at, found, wanted, repair, cause) =>
  ({ code, at, found, wanted, repair, ...(cause === undefined ? {} : { cause }) });

/** One fault as text, for a person or a log @param {Fault} f */
const words = f => `${f.code}  ${f.at}  ${f.found}\n  Wanted: ${f.wanted}\n  Write:  ${f.repair}`;

class FaultError extends Error {
  /** @param {readonly Fault[]} faults */
  constructor(faults) {
    super(faults.map(words).join('\n'));
    /** @override @type {string} */ this.name = 'FaultError';
    /** @readonly @type {readonly Fault[]} */ this.faults = faults;
  }
}

/** the name that was probably meant, or '' @param {string} name @param {Iterable<string, unknown, unknown>} names */
function near(name, names) {
  let best = '', least = Math.max(2, Math.floor(name.length / 3)) + 1;
  for (const n of names) {
    const d = steps(name.toLowerCase(), n.toLowerCase());
    if (d < least) { best = n; least = d; }
  }
  return best;
}
/** how many letters must change to make one word of the other @param {string} a @param {string} b */
function steps(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; ++i) {
    let left = i;
    const next = row.map((up, j) => left = j ? Math.min(up + 1, left + 1, /** @type {number} */ (row[j - 1]) + (a[i - 1] === b[j - 1] ? 0 : 1)) : i);
    row = next;
  }
  return /** @type {number} */ (row.at(-1));
}

/** what somebody threw, in words @param {unknown} e */
const told = e => e instanceof Error ? e.message || e.name : String(e);

/** what was thrown, as a fault. One that is a fault already stays as it is
 * @param {unknown} e @param {(found: string) => Fault} otherwise */
const faultOf = (e, otherwise) => e instanceof FaultError && e.faults.length ? e.faults[0] : otherwise(told(e));

export { FaultError, fault, faultOf, near, told, words };
