// @ts-check
// Keyboard shortcut normalization, human-readable formatting, and conflict detection.
// `Mod` maps to Command on macOS and Ctrl elsewhere. MIT

/** A key pressed, as it is written in a list. Shift is said with Mod and with keys of no letter. What Option or another alphabet makes
 * of a letter is still that letter's key: Mod+Z is where Z is
 * @param {{ key: string, code?: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean, getModifierState?(name: string): boolean }} e */
const keyOf = e => {
  const mod = e.ctrlKey || e.metaKey, at = (mod || e.altKey) && !/^[ -~]+$/.test(e.key) && !e.getModifierState?.('AltGraph') ? /^(?:Key|Digit)(.)$/.exec(e.code || '')?.[1] : '', key = at || e.key;
  return (mod ? 'Mod+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && (key.length > 1 || mod) ? 'Shift+' : '') + (key.length === 1 ? key.toUpperCase() : key);
};

/** The same for a person @param {string} key @param {boolean} [mac] */
const keyName = (key, mac = false) => key.replace('Mod+', mac ? 'Command ' : 'Ctrl ').replace('Shift+', 'Shift ').replace('Alt+', mac ? 'Option ' : 'Alt ').replace('Arrow', '').replace(/ $/, 'Space');

/** Keys that mean two things at once. meets: whether one press can reach both, and it can when nothing is said. known: pairs that are
 * meant so, 'a ~ b' with the names in order, each with why. stale: the known ones that do not meet any more
 * @template {{ id: string, keys?: string | readonly string[] }} C @param {Iterable<C, unknown, unknown>} commands
 * @param {{ meets?: (a: C, b: C) => boolean, known?: Record<string, string> }} [o] */
function clashes(commands, { meets = () => true, known = {} } = {}) {
  /** @type {Map<string, C[]>} */ const by = new Map(), met = /** @type {Set<string>} */ (new Set()), /** @type {{ key: string, pair: string }[]} */ twice = [];
  for (const c of commands) for (const key of new Set([c.keys ?? []].flat())) {
    const l = by.get(key) || [];
    for (const b of l) if (b.id !== c.id && meets(b, c)) {
      const pair = [b.id, c.id].sort().join(' ~ ');
      if (!Object.hasOwn(known, pair) && !met.has(pair)) twice.push({ key, pair });
      met.add(pair);
    }
    by.set(key, [...l, c]);
  }
  return { twice, stale: Object.keys(known).filter(p => !met.has(p)) };
}
export { clashes, keyName, keyOf };
