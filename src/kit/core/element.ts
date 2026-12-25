/**
 * DocElement: the base class of every app's editor (docs/kernel.md §3). The shell sets `value` to the document's
 * text; it is parsed once, kept as the kernel's Doc, and drawn from the view `read()` returns. Every change goes
 * through `edit()` as operations, is kept in the undo log, and is written back as text in a "docchange" event.
 * "docundo" and "docredo" events are handled here.
 *
 * A page that shares a document (docs/kernel.md §12) also hears each change's operations in a "docops" event before
 * the "docchange", and passes in other people's with `applyRemote()`. A page that only shows a document sets
 * `readOnly`: edits are refused, no bar is drawn, and activating an item fires "docpick". docs/library.md describes
 * both.
 */
import { html, LitElement, nothing, type PropertyDeclarations, type PropertyValues } from 'lit';
import { applyAll, cross, invertAll, isText, keptDoc, parse, sayableRuns, write, type Doc, type Op } from '../../doc/index.ts';
import { cmdBtn, cmdMenu, cmdTool } from '../ui/bar.ts';
import { labelOf, PHONE, type Command } from './commands.ts';
import { REDO, UNDO } from './keys.ts';

/**
 * Blocks changed by `ops` that were not made here (another's, or an undo's carried over them), with their words as
 * their text reads back (sayableRuns). The editor settles what it makes, but a transformed op can leave a mark on a
 * space whose neighbor someone else removed.
 */
function sayableAfter(before: Doc, doc: Doc): Doc {
  const was = new Set(before.blocks);
  let changed = false;
  const blocks = doc.blocks.map((b) => {
    if (was.has(b) || !isText(b)) return b;
    const runs = sayableRuns(b.runs, b.k === 'quote');
    if (runs === b.runs) return b;
    changed = true;
    return { ...b, runs };
  });
  return changed ? { ...doc, blocks } : doc;
}

/**
 * A change: the new text in `detail`, and the edit's burst key, or none for an undo, a redo or an edit that stands
 * alone. A host that holds an editor inside it (the Animator holds the Drawing Tool) uses the key to group bursts in
 * its log the same way.
 */
export type DocChange = CustomEvent<string> & { key?: string };

/**
 * A change's operations, for a page that shares editing. `base` is how many ops this element had applied before them
 * since its value was set. It does not bubble, so an editor inside another one is not mistaken for the outer
 * document.
 */
export type DocOps = CustomEvent<{ ops: Op[]; base: number }>;

/**
 * Fired as "docremote" when another's ops have been applied, for a page that draws over the words
 * (kit/text/redline.ts). It does not bubble, and the editor's own changes do not fire it.
 */
export type DocRemote = CustomEvent<{ ops: Op[] }>;

/** An item activated in a read-only editor: its block, and the app's key for it (a calendar's day, an outline's item). */
export type Picked = { at: number } & Record<string, number | string>;
/** Fired as "docpick", bubbling, when an item of a read-only editor is activated. */
export type DocPick = CustomEvent<Picked>;

/** A page's commands and the context they act on, drawn in the editor's bar (kit/core/mount.ts Own). */
export interface OwnTools<C = unknown> {
  commands: readonly Command<C>[];
  context: C;
}

/** Events that would change a read-only document. They are stopped before anything inside sees them. */
const REFUSED = ['beforeinput', 'paste', 'cut', 'drop', 'dragstart'];

export interface Entry {
  ops: Op[];
  inverse: Op[];
  /** Names the edit so that a burst in one place is one undo step ("cell:2:3"). An edit without a key stands alone. */
  key?: string;
  at: number;
  /** The host's selection when the edit began, handed back to `undone()`. A burst keeps its first. */
  mark?: unknown;
}

/** The lowest block index an entry's ops touch, at either end of a move, or -1 when they touch only the head. */
export function firstAt(entry: Pick<Entry, 'ops'>): number {
  let low = Infinity;
  for (const op of entry.ops) {
    if (op.op === 'head') continue;
    low = Math.min(low, op.at, op.op === 'move' ? op.to : Infinity);
  }
  return low === Infinity ? -1 : low;
}

const BURST = 700;

const hasFocus = () => !!document.activeElement && document.activeElement !== document.body;
/**
 * When what has the focus is removed, hidden or disabled, the browser leaves the focus nowhere, and the next Tab starts
 * at the top of the page. Calls `then`, which puts it somewhere, if nothing else has within two frames. `e` is the
 * "focusout", if there was one.
 */
export function whenFocusLost(e: FocusEvent | undefined, then: () => void) {
  if (e?.relatedTarget) return;
  const was = e?.target as Element | undefined;
  const usable = () => !!was?.isConnected && !was.matches(':disabled') && was.getClientRects().length > 0;
  requestAnimationFrame(() => requestAnimationFrame(() => !hasFocus() && !usable() && then()));
}

export abstract class DocElement<V> extends LitElement {
  static properties: PropertyDeclarations = { value: {}, readOnly: { type: Boolean, attribute: 'readonly', reflect: true }, own: { attribute: false } };
  declare value: string;
  /** Shown but not edited (see the header). */
  declare readOnly: boolean;
  /** The page's commands for the bar and their context, or null. `never` accepts a page's context of any type. */
  declare own: OwnTools<never> | null;
  /** The parsed document. Public because an app's commands read it. */
  doc: Doc = { head: {}, blocks: [] };
  view!: V;
  /** The text last read or written. A `value` equal to it is not a new document. */
  private seen: string | null = null;
  private undo: Entry[] = [];
  private redo: Entry[] = [];
  /** How many ops have been applied since `value` was set: a "docops" event's `base`. */
  private applied = 0;
  /** Entries carried over another's ops. The side that was not carried (an undo's ops, a redo's inverse) is recomputed when needed. */
  private carried = new WeakSet<Entry>();

  constructor() {
    super();
    this.value = '';
    this.readOnly = false;
    this.own = null;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('docundo', this.onUndo);
    this.addEventListener('docredo', this.onRedo);
    this.addEventListener('focusout', this.onUnfocused);
    matchMedia(PHONE).addEventListener('change', this.onPhone);
    // Capturing, so these run before any listener inside.
    for (const type of REFUSED) this.addEventListener(type, this.onRefused, true);
    for (const type of ['click', 'keydown']) this.addEventListener(type, this.onPick, true);
    for (const type of ['pointerdown', 'dblclick']) this.addEventListener(type, this.onItemDown, true);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('docundo', this.onUndo);
    this.removeEventListener('docredo', this.onRedo);
    this.removeEventListener('focusout', this.onUnfocused);
    matchMedia(PHONE).removeEventListener('change', this.onPhone);
    for (const type of REFUSED) this.removeEventListener(type, this.onRefused, true);
    for (const type of ['click', 'keydown']) this.removeEventListener(type, this.onPick, true);
    for (const type of ['pointerdown', 'dblclick']) this.removeEventListener(type, this.onItemDown, true);
  }

  /** Turns the document into what the app draws. Must be pure. */
  protected abstract read(doc: Doc): V;
  /** Puts the focus where a person starts in this document (docs/editing.md §1). The shell calls it after the first draw. */
  focusFirst(): void | Promise<void> {}
  /** Called after an undo or a redo, to move the selection to what changed. */
  protected undone(_entry: Entry, _redo: boolean): void {}
  /** Called after `applyRemote`, to carry the selection over the ops. */
  protected followed(_ops: Op[]): void {}
  /** Carries an entry's mark over another's ops: the selection before the edit over `before`, the one after it over `after`. */
  protected carryMark(_mark: unknown, _before: Op[], _after: Op[]): void {}
  /** In a read-only editor, the item `el` is in, or null. */
  protected pickOf(_el: Element): Picked | null {
    return null;
  }
  /** Called after an item is picked in a read-only editor, for an app that shows the choice (a deck's slide). */
  protected chose(_pick: Picked): void {}

  /** Redraws when the window crosses a phone's width, because `more: 'phone'` moves commands in the bar (commands.ts). */
  private onPhone = () => this.requestUpdate();
  private onRefused = (e: Event) => {
    if (!this.readOnly) return;
    e.preventDefault();
    e.stopPropagation();
  };
  /** The item under an event in a read-only editor. A link inside an item is followed as a link. */
  private itemOf(e: Event): Picked | null {
    const el = e.target;
    return this.readOnly && el instanceof Element && !el.closest('a[href]') ? this.pickOf(el) : null;
  }
  /** A click or Enter on an item fires "docpick" and goes no further. */
  private onPick = (e: Event) => {
    if (e instanceof KeyboardEvent && (e.key !== 'Enter' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)) return;
    const pick = this.itemOf(e);
    if (!pick) return;
    e.preventDefault();
    e.stopPropagation();
    this.dispatchEvent(new CustomEvent('docpick', { detail: pick, bubbles: true }) as DocPick);
    this.chose(pick);
  };
  /** A press on an item or a handle starts no drag, and a double click opens nothing. */
  private onItemDown = (e: Event) => {
    if (this.itemOf(e) || (this.readOnly && (e.target as Element).closest?.('.to-rows-handle'))) e.stopPropagation();
  };

  /** Whether `text` is what this editor last read or wrote. A host uses it to skip parsing the shell's echo of its change. */
  protected ours(text: string): boolean {
    return text === this.seen;
  }

  /**
   * Whether what the bar shows of the selection, as one key, has changed since the last call. <to-text> reports its
   * selection after every draw, and a host redraws only when this is true, so a typed letter does not redraw the bar.
   */
  protected selectionMoved(key: string): boolean {
    if (key === this.barSel) return false;
    this.barSel = key;
    return true;
  }
  private barSel = '';

  /** Whether the focus was in here before this draw. Not every browser fires "focusout" for what a draw removes. */
  private hadFocus = false;
  protected updated(changed: PropertyValues) {
    super.updated(changed);
    if (this.hadFocus && !hasFocus()) this.onUnfocused();
  }
  private onUnfocused = (e?: FocusEvent) => whenFocusLost(e, () => this.isConnected && this.focusLost());
  /** Called when what had the focus in here was removed, hidden or disabled. The default puts it on the dialog the editor is in, or on the page's column. */
  protected focusLost(): void {
    this.closest<HTMLElement>('dialog, main.to-main')?.focus({ preventScroll: true });
  }

  protected willUpdate(changed: PropertyValues) {
    super.willUpdate(changed);
    this.hadFocus = this.contains(document.activeElement);
    // The inner <to-text>s read `readOnly` when they draw.
    if (changed.has('readOnly') && this.hasUpdated) for (const words of this.querySelectorAll<LitElement>('to-text')) words.requestUpdate();
    if (this.seen === null || (changed.has('value') && this.value !== this.seen)) {
      // A new document from the shell: parse it and start the history over.
      this.doc = parse(this.value);
      this.view = this.read(this.doc);
      this.seen = this.value;
      this.undo = [];
      this.redo = [];
      this.applied = 0;
    }
  }

  /** Reads and writes `next` before anything is kept, so an op the text cannot write or the view cannot draw throws and leaves the editor unchanged. */
  private written(next: Doc): { view: V; text: string } {
    return { view: this.read(next), text: write(next) };
  }
  /** Makes `next` the document, with its view and text, and redraws. */
  private takeUp(next: Doc, settled: { view: V; text: string }) {
    this.doc = next;
    this.view = settled.view;
    this.seen = settled.text;
    this.value = settled.text;
    this.requestUpdate();
  }

  /** Applies operations and tells the shell. Edits with the same `key` within 700 ms undo as one. `mark` is handed back to `undone()`. */
  edit(ops: Op[], key?: string, mark?: unknown) {
    if (!ops.length || this.readOnly) return;
    const inverse = invertAll(this.doc, ops);
    const next = applyAll(this.doc, ops);
    const settled = this.written(next);
    const now = Date.now();
    const last = this.undo[this.undo.length - 1];
    if (key && last && last.key === key && now - last.at < BURST) {
      last.ops = [...last.ops, ...ops];
      last.inverse = [...inverse, ...last.inverse];
      last.at = now;
    } else this.undo.push({ ops, inverse, key, at: now, ...(mark === undefined ? {} : { mark }) });
    if (this.undo.length > 500) this.undo.shift();
    this.redo = [];
    this.takeUp(next, settled);
    this.emit(ops, key);
  }
  /** Applies ops the editor makes as a document arrives (loosening a deck). They are reported like an edit but are not an undo step. */
  protected arrive(ops: Op[]) {
    if (!ops.length) return;
    const next = applyAll(this.doc, ops);
    this.takeUp(next, this.written(next));
    this.emit(ops);
  }
  /**
   * Applies another's ops, made on the document as it is here (docs/kernel.md §12). They add no undo step and fire no
   * "docops" or "docchange", only "docremote". The history is carried over them, so an undo takes back only what was
   * done here; on a Conflict it is cleared. Ops that do not apply, or leave a document the text cannot keep, throw
   * and change nothing.
   */
  applyRemote(ops: Op[]) {
    if (!ops.length) return;
    const next = sayableAfter(this.doc, applyAll(this.doc, ops));
    keptDoc(next);
    const settled = this.written(next);
    this.applied += ops.length;
    try {
      this.carryStack(this.undo, 'inverse', ops);
      this.carryStack(this.redo, 'ops', ops);
    } catch {
      this.undo = [];
      this.redo = [];
    }
    this.takeUp(next, settled);
    this.followed(ops);
    this.dispatchEvent(new CustomEvent('docremote', { detail: { ops } }) as DocRemote);
  }
  /**
   * Carries a stack's entries over another's ops, the top first. Each entry's `side` applies to the document the
   * entries above it leave, so the ops are passed on transformed. Marks go with their entries.
   */
  private carryStack(stack: Entry[], side: 'inverse' | 'ops', ops: Op[]) {
    let theirs = ops;
    for (let i = stack.length - 1; i >= 0 && theirs.length; i--) {
      const e = stack[i];
      const [mine, passed] = cross(e[side], theirs);
      // An undo's inverse applies after the edit and its ops before it; for a redo the order is reversed.
      if (e.mark !== undefined) {
        if (side === 'inverse') this.carryMark(e.mark, passed, theirs);
        else this.carryMark(e.mark, theirs, passed);
      }
      e[side] = mine;
      this.carried.add(e);
      theirs = passed;
    }
  }
  /** Fires "docops" and then "docchange". */
  private emit(ops: Op[], key?: string) {
    const base = this.applied;
    this.applied += ops.length;
    if (ops.length) this.dispatchEvent(new CustomEvent('docops', { detail: { ops, base } }) as DocOps);
    const change = new CustomEvent<string>('docchange', { detail: this.value, bubbles: true }) as DocChange;
    change.key = key;
    this.dispatchEvent(change);
  }
  /** Applies one side of an entry (an undo's inverse, a redo's ops), moves the entry to the other stack and tells the shell. */
  private step(entry: Entry, ops: Op[], onto: Entry[]) {
    const next = sayableAfter(this.doc, applyAll(this.doc, ops));
    const settled = this.written(next);
    onto.push(entry);
    this.takeUp(next, settled);
    this.emit(ops);
  }
  private onUndo = (e: Event) => {
    if (this.readOnly) return;
    const entry = this.undo.pop();
    if (!entry) return;
    e.preventDefault();
    if (this.carried.delete(entry)) entry.ops = invertAll(this.doc, entry.inverse);
    this.step(entry, entry.inverse, this.redo);
    this.undone(entry, false);
  };
  private onRedo = (e: Event) => {
    if (this.readOnly) return;
    const entry = this.redo.pop();
    if (!entry) return;
    e.preventDefault();
    if (this.carried.delete(entry)) entry.inverse = invertAll(this.doc, entry.ops);
    this.step(entry, entry.ops, this.undo);
    this.undone(entry, true);
  };
  get canUndo(): boolean {
    return this.undo.length > 0;
  }
  get canRedo(): boolean {
    return this.redo.length > 0;
  }
  /** The page's commands as a group in the bar, or nothing. */
  protected ownTools(): unknown {
    const own = this.own;
    const shown = this.ownShown();
    if (!own || !shown.length) return nothing;
    return html`<span class="to-bar-own">${shown.map((c) => (c.menu ? cmdMenu(c, own.context, own.commands) : c.icon ? cmdTool(c, own.context) : cmdBtn(c, own.context)))}</span>`;
  }
  /** The page's commands with `where: ['bar']` whose `when` holds. */
  private ownShown(): readonly Command<never>[] {
    const own = this.own;
    const has = own?.context !== null && own?.context !== undefined;
    return own?.commands.filter((c) => c.where?.includes('bar') && (!c.when || !has || c.when(own.context))) ?? [];
  }
  /** What the page's bar commands show (words, pressed, disabled) as one key, for an app that redraws its bar only when a key changes (the Word Processor). */
  protected ownKey(): string {
    const own = this.own;
    if (!own) return '';
    const has = own.context !== null && own.context !== undefined;
    return this.ownShown()
      .map((c) => `${c.id}:${labelOf(c, has ? own.context : undefined)}:${has && c.pressed ? c.pressed(own.context) : ''}:${has && c.disabled ? c.disabled(own.context) : ''}`)
      .join(',');
  }
  /** The end of every app's bar: the page's commands, then Undo and Redo. Under a finger bar.ts and responsive.css pin Undo and Redo at the bar's end. */
  protected undoTools(): unknown[] {
    const here = { editor: this };
    return [this.ownTools(), cmdTool(UNDO, here, { disabled: !this.canUndo }), cmdTool(REDO, here, { disabled: !this.canRedo })];
  }
}
