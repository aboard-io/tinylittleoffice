/**
 * Where an app's keys are pressed from, for the test of docs/editing.md's tables (test/browser/commands-keys.test.ts):
 * the type, and the helpers the places are written with. An app keeps its own places beside its tests
 * (src/apps/<id>/tests/places.ts, its default export, by its commands' `at`), so an app added brings its own and
 * the test finds them with nothing more.
 */
import type { ToShell } from '../../src/kit/core/shell.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ed = any;

export interface Place {
  /** A template of the app to start from, and what to set first. */
  tpl: string;
  set?: (ed: Ed) => unknown;
  /** Where the key is pressed. */
  at: (ed: Ed, shell: ToShell) => EventTarget | null;
}
/** An app's places: for each place a command of it names (its `at`, '' for its scope's own), where its keys are pressed from. */
export type Places = Record<string, Place[]>;
