/**
 * Undo and redo as a log of operations. Each entry has a change's ops, their inverse from the kernel's `invertAll`,
 * and the selection before and after, which restores the caret. Entries with the same key within 700 ms are merged,
 * so typing is undone in bursts.
 */
import { invertAll, type Doc, type Op } from '../../doc/index.ts';
import type { Sel } from './textops.ts';

export interface Entry {
  ops: Op[];
  inverse: Op[];
  before: Sel | null;
  after: Sel | null;
  /** Entries with the same key, close in time, are merged: 'type' for typing. */
  key?: string;
  time: number;
}
/** What an undo or a redo asks the host to apply, and where to put the caret. */
export interface Step {
  ops: Op[];
  sel: Sel | null;
}

export class History {
  private past: Entry[] = [];
  private future: Entry[] = [];
  /** The clock, and the longest gap in ms between entries that are merged. */
  constructor(
    private now: () => number = Date.now,
    public within = 700,
  ) {}

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  /** The number of entries to undo. */
  get length(): number {
    return this.past.length;
  }
  clear() {
    this.past = [];
    this.future = [];
  }

  /** Records a change made on `doc` (the document before it) and clears the redo entries. */
  record(doc: Doc, ops: Op[], before: Sel | null, after: Sel | null, key?: string) {
    if (!ops.length) return;
    this.future = [];
    const inverse = invertAll(doc, ops);
    const time = this.now();
    const last = this.past[this.past.length - 1];
    if (key && last?.key === key && time - last.time <= this.within) {
      last.ops = [...last.ops, ...ops];
      last.inverse = [...inverse, ...last.inverse];
      last.after = after;
      last.time = time;
      return;
    }
    this.past.push({ ops, inverse, before, after, key, time });
  }
  /** The next undo: its inverse ops, and the selection before the change. Null when there is nothing to undo. */
  undo(): Step | null {
    const e = this.past.pop();
    if (!e) return null;
    this.future.push(e);
    delete e.key;
    return { ops: e.inverse, sel: e.before };
  }
  /** The next redo: the change's ops, and the selection after it. Null when there is nothing to redo. */
  redo(): Step | null {
    const e = this.future.pop();
    if (!e) return null;
    this.past.push(e);
    return { ops: e.ops, sel: e.after };
  }
}
