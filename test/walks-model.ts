// The model for the random walks: which steps are possible, and when. It has no DOM, so that test/walks.test.ts can
// check in node that the walks cover all commands. test/browser/walks.test.ts runs it on the real page with fast-check.
//
// A step is one action of a person: a command that is live (kit/core/commands.ts), a key, a typed word, a tap outside
// whatever is open, a scroll, the drawer, a menu of the bar, Share, the templates, the drawer's search by its key
// (Mod+K), a pinch, a phone's keyboard opening or closing, or another app and back. `allowed` says when a step is
// possible. The walk does it on the page and reads back what is open.
import type { Command } from '../src/kit/core/commands.ts';

export type Size = 'phone' | 'desktop';
/** The topmost thing open over the document: the drawer, a modal dialog, a menu (a popover) or the context bar. */
export type Open = null | 'drawer' | 'dialog' | 'menu' | 'context';

export interface Model {
  app: string;
  /** The app in which the walk began, to return to after visiting another. */
  home: string;
  mode: 'editing' | 'presenting';
  open: Open;
  /** A description of the element that had the focus when the topmost thing opened, or null when nothing is open. */
  focusWas: string | null;
  /** The column has been scrolled from its top. */
  scrolled: boolean;
  size: Size;
  /** A phone's keyboard is open, so the visual viewport is shorter than the window. */
  keyboard: boolean;
}

/** The families of apps for the walks. The Calculator is in the grids, as a grid of lines. */
export const FAMILIES: Record<string, string[]> = {
  text: ['write', 'outline', 'deck'],
  grid: ['sheet', 'cal', 'calc'],
  canvas: ['draw', 'diagram', 'anim'],
  lists: ['trip'],
};
/** The scopes that all apps have: the page's, the text's and the rows'. */
export const SHARED_SCOPES = ['kit', 'text', 'rows'];

/** The keys that a walk presses, named as in the registry. */
export const KEYS = ['Escape', 'Tab', 'Shift+Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Mod+A'] as const;
/** The words that a walk types. */
export const WORDS = ['tiny', 'little', 'office', 'ok', 'the link', 'café', '12'] as const;

export type Step =
  | { kind: 'command'; id: string }
  | { kind: 'key'; key: (typeof KEYS)[number] }
  | { kind: 'type'; word: string }
  | { kind: 'tap-outside' }
  | { kind: 'tap-doc'; at: number }
  | { kind: 'scroll'; by: number }
  | { kind: 'drawer' }
  | { kind: 'menu'; nth: number }
  | { kind: 'share' }
  | { kind: 'templates' }
  | { kind: 'search' }
  | { kind: 'pinch'; wider: boolean }
  | { kind: 'keyboard'; up: boolean }
  | { kind: 'route'; to: string }
  | { kind: 'back' };

/** A step in words, for a failure's message. */
export function stepName(s: Step): string {
  switch (s.kind) {
    case 'command':
      return `run ${s.id}`;
    case 'key':
      return `key ${s.key}`;
    case 'type':
      return `type "${s.word}"`;
    case 'tap-doc':
      return `tap the document at ${s.at.toFixed(2)}`;
    case 'scroll':
      return `scroll the column ${s.by}`;
    case 'menu':
      return `open the bar's menu ${s.nth}`;
    case 'pinch':
      return `pinch ${s.wider ? 'out' : 'in'}`;
    case 'keyboard':
      return `the keyboard ${s.up ? 'up' : 'down'}`;
    case 'route':
      return `go to ${s.to}`;
    default:
      return s.kind;
  }
}

/**
 * The commands for a family's walk: the page's, the text's, the rows' and those of its apps. A command that opens a
 * menu is left out, because opening a menu is a step of its own.
 */
export function familyCommands(all: readonly Command[], family: string): Command[] {
  const scopes = new Set([...SHARED_SCOPES, ...FAMILIES[family]]);
  return all.filter((c) => scopes.has(c.scope) && !c.menu);
}

/**
 * Whether a step is possible in this state. There is no pinch or keyboard on a desktop. With a dialog open, only what
 * the dialog has is possible (Escape, Tab, the arrows, a tap outside). While presenting, only the presentation's keys
 * are. Going back is only possible after going to another app.
 */
export function allowed(s: Step, m: Model, cmd?: Command): boolean {
  const modal = m.open === 'drawer' || m.open === 'dialog';
  switch (s.kind) {
    case 'command':
      // An app's command needs that app to be open. Commands of the page, the text or the rows work in any app. With a
      // modal open none do.
      return !modal && !!cmd && (SHARED_SCOPES.includes(cmd.scope) || cmd.scope === m.app);
    case 'key':
    case 'tap-outside':
      return true;
    case 'type':
      return m.mode === 'editing' || modal;
    case 'tap-doc':
    case 'scroll':
      return !modal;
    case 'drawer':
    case 'share':
    case 'templates':
    case 'search':
    case 'menu':
      return !modal && m.mode === 'editing';
    case 'pinch':
      return m.size === 'phone' && !modal && m.mode === 'editing';
    case 'keyboard':
      return m.size === 'phone' && m.keyboard !== s.up;
    case 'route':
      return !modal && m.app === m.home && s.to !== m.home;
    case 'back':
      return !modal && m.app !== m.home;
  }
}
