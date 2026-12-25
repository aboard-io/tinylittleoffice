// Problems found by the walks (test/browser/walks.test.ts) and not fixed yet: the rule, the text of the failure it
// excuses, the reason, and a seed that reproduces it. A walk that meets one continues. If a full run (`npm run walks`)
// does not meet it, remove it from this list.
export interface Known {
  id: string;
  /**
   * The rule that it breaks (walks.test.ts: focus, back, modal, window, link, bar, overflow, names, keystroke, errors).
   */
  rule: string;
  /** The text of the failure that is excused. */
  matches: RegExp;
  /** Why it is not fixed, and what would fix it. */
  why: string;
  /** VITE_WALK_SEED, with the family and the size, to reproduce it. */
  replay: string;
}

export const KNOWN: Known[] = [
  // There are none now.
];
