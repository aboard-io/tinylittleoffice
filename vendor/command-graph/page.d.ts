// command-graph/page: DOM invariant checks applicable to any web page.
export interface LookOptions {
  /** Root node to inspect. Defaults to the entire document. */
  within?: ParentNode;
  /** Minimum interactive target size in CSS px. Skipped when omitted. */
  least?: number;
  /** Allowed horizontal overflow beyond the viewport width in px. Defaults to 1. */
  slack?: number;
}
export type PageRule = (o: LookOptions) => string;
/** Built-in DOM rules:
 * - focus: active focus is visible and inside any open modal dialog
 * - modal: at most one modal dialog is open at a time
 * - wide: page does not overflow horizontally past viewport width
 * - named: every interactive control has an accessible name
 * - small: interactive controls meet the minimum target size */
export const RULES: Record<'focus' | 'modal' | 'wide' | 'named' | 'small', PageRule>;
/** Run all active rules and return any violations. Pass `more` to add custom rules or disable built-in ones with `null`. */
export function look(o?: LookOptions, more?: Record<string, PageRule | null>): { rule: string; why: string }[];
/** Compute the accessible name of an element. */
export function nameOf(e: Element): string;