// @ts-check
// Lightweight string interpolation helper for localization.
// Looks up templates using `{}` placeholders (or indexed `{0}`, `{1}` when word order changes). MIT
/** @typedef {(s: TemplateStringsArray, ...v: unknown[]) => string} Tongue */

/** @param {() => Record<string, string> | undefined} [words] asked each time, for they may change @returns {Tongue} */
const tongue = words => (s, ...v) => {
  let i = 0;
  const k = s.join('{}');
  return (words?.()?.[k] ?? k).replace(/\{(\d*)\}/g, (_, /** @type {string} */ n) => String(v[n ? Number(n) : i++]));
};
export { tongue };
