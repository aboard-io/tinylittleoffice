// @ts-check
// Small checks for an app's tests. MIT

/** @param {string} text */
function smells(text) {
  return text.split(/\r\n?|\n/).filter(line => /\b(?:undefined|NaN|null)\b|\[object Object\]/.test(line));
}

/** @param {string} name @param {number} now @param {number} kept */
function ratchet(name, now, kept) {
  if (!Number.isFinite(now) || !Number.isFinite(kept)) throw Error(`${name} needs two finite numbers`);
  return { ok: now <= kept, say: `${name}: ${now}, was ${kept}`, kept: Math.min(now, kept) };
}

/** @param {string} source @param {string} from @param {string} to */
function planted(source, from, to) {
  const at = source.indexOf(from);
  if (!from || at < 0 || at !== source.lastIndexOf(from)) throw Error(`Expected ${JSON.stringify(from)} exactly once`);
  if (from === to) throw Error('The fault must change the source');
  return source.slice(0, at) + to + source.slice(at + from.length);
}

/** @template T
 * @param {readonly T[]} things @param {Record<string, import('./index.js').Relation<T>>} relations
 * @param {(command: string, args?: import('./index.js').Json) => true | string | null | undefined} can */
function agree(things, relations, can) {
  /** @type {import('./index.js').Claim<T>[]} */ const unasked = [];
  /** @type {(import('./index.js').Claim<T> & { call: import('./index.js').Call, can: true | string })[]} */ const differ = [];
  for (const [relation, r] of Object.entries(relations)) for (const thing of things) {
    const says = r.says(thing), call = r.ask?.(thing);
    const answer = call == null ? null : can(...call);
    if (call == null || answer == null) unasked.push({ thing, relation, says });
    else if (says !== (answer === true)) differ.push({ thing, relation, says, call, can: answer });
  }
  return { differ, unasked };
}

/** The paths at which two documents differ, so `there` and `back` can be asked what they left.
 * @param {import('./index.js').Json | undefined} before @param {import('./index.js').Json | undefined} after
 * @returns {string[]} */
function residue(before, after, at = '') {
  if (Object.is(before, after)) return [];
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object' || Array.isArray(before) !== Array.isArray(after)) return [at || '/'];
  /** @typedef {{ readonly [key: string]: import('./index.js').Json | undefined }} Fields */
  const a = /** @type {Fields} */ (/** @type {object} */ (before)), b = /** @type {Fields} */ (/** @type {object} */ (after));
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap(k => residue(a[k], b[k], `${at}/${k.replaceAll('~', '~0').replaceAll('/', '~1')}`));
}

/** @param {1 | 2 | null} ab @param {1 | 2 | null} ba */
function verdict(ab, ba) {
  if (ab === 1 && ba === 2) return 'A';
  if (ab === 2 && ba === 1) return 'B';
  return 'no difference';
}
export { agree, planted, ratchet, residue, smells, verdict };
