/**
 * <to-calc-editor>: the Calculator. The tape shows each line with its answer, and every line can be edited in place,
 * which changes the lines after it. Under the tape are the line being typed and the keys. On a graph the lines are
 * curves, drawn above the tape.
 *
 * The keys never take the focus, so that a phone's keyboard stays as it is. The line being typed is not in the
 * document, and has its own undo while it holds words. Units, conversions and algebra come from math.ts, loaded when
 * the editor opens. docs/editing.md, sections 6 and 8, describes the keys of the lines.
 */
import { html, nothing, type PropertyDeclarations } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { GripVertical } from 'lucide';
import { applyAll, write, type Doc, type Op } from '../../doc/index.ts';
import { cmdBar, tool } from '../../kit/ui/bar.ts';
import { runKey } from '../../kit/core/commands.ts';
import COMMANDS, { ENTRY, LINE } from './commands.ts';
import { docToHtml, GENERATOR, pasteFrom, pasted } from '../../kit/text/clipboard.ts';
import { DocElement, firstAt, type Entry } from '../../kit/core/element.ts';
import { pageSvg, SERIES } from '../../kit/draw/draw.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { t } from '../../kit/core/i18n.ts';
import { scrollerOf } from '../../kit/ui/scroll.ts';
import { Rows, type Clip, type RowRange, type RowSpan } from '../../kit/text/rows.ts';
import {
  addLine,
  clearTape,
  curves,
  dropLine,
  hasEngine,
  isNote,
  saysIt,
  live,
  moveLines,
  pastedLines,
  readCalc,
  removeLine,
  replaceLines,
  setEngine,
  setLine,
  setMode,
  tape,
  tapeBlock,
  tidy,
  type CalcView,
  type Mode,
  type Result,
} from './model.ts';
import { graphPage } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/insert.ts';
import './style.css';

export const tag = 'to-calc-editor';

/** The keys, by what they show. */
const KEYS = ['C', '⌫', 'ans', 'π', '√', '7', '8', '9', '÷', '(', '4', '5', '6', '×', ')', '1', '2', '3', '−', '^', '0', '.', '%', '+', '='];
/** What a key types, when that differs. */
const TYPES: Record<string, string> = { '√': 'sqrt(' };

/** A sign that, typed first after an answer, continues from it. */
const GOES_ON = /^[-+*/^%!×÷−]$/;
/** Why a line has no answer, in a few words. */
const whyNot = (r: Result): string =>
  r.why === 'unknown'
    ? t('calc-unknown-word', { word: r.word ?? '' })
    : r.why === 'units'
      ? t('calc-units-do-not-match')
      : r.why === 'unfinished'
        ? t('calc-unfinished')
        : r.why === 'zero'
          ? t('calc-cannot-divide-by-zero')
          : r.why === 'large'
            ? t('calc-number-too-large')
            : t('calc-no-answer');

/** The focus before an edit, for undo: chosen lines, the caret in a line, or the line being typed. */
type Mark = { range: RowRange<number> } | { line: number; offset: number } | { entry: true };

/** The engine, loaded once per page. */
let engine: Promise<void> | null = null;
const loadEngine = () => (engine ??= import('./math.ts').then((m) => setEngine(m.engine)));

export class ToCalcEditor extends DocElement<CalcView> {
  static properties: PropertyDeclarations = { entry: { state: true }, ready: { state: true } };
  /** The line being typed. */
  declare entry: string;
  /** Whether the engine has loaded. */
  declare ready: boolean;
  /** How far back Up has gone in the tape. */
  private recall = 0;
  /** The caret's place after a key, until the line is drawn. Keys can arrive faster than frames. */
  private caret: number | null = null;
  /** The line has just been worked out with Enter or =, so that a sign continues from its answer. */
  private worked = false;
  /** Boxes whose words a key has already put on the tape. The change event of their next blur is ignored. */
  private settled = new WeakSet<HTMLInputElement>();
  /** Chosen lines (kit/text/rows.ts). */
  readonly rows = new Rows<number>(this, {
    // The document's lines, which may not be drawn yet.
    rows: () => {
      const els = this.querySelectorAll<HTMLElement>('.calc-row');
      return this.view.lines.map((_, i) => ({ id: i, el: els[i] ?? document.createElement('li'), span: { from: i, to: i + 1 } }));
    },
    box: () => this.querySelector<HTMLElement>('.calc-tape'),
    handle: '.calc-grip',
    label: t('calc-chosen-lines'),
    current: () => this.lineIndex(document.activeElement),
    edit: (i, offset) => this.focusLine(i, offset),
    remove: (s) => this.removeSpan(s),
    canMove: (s, by) => (by < 0 ? s.from > 0 : s.to < this.view.lines.length),
    move: (s, by) => this.moveSpan(s, by),
    duplicate: (s) => this.duplicateSpan(s),
    copy: (s) => this.clip(s),
    paste: (data, s) => this.pasteLines(data, s),
    drop: (i, to) => this.run((v) => dropLine(v, i, to)),
  });

  constructor() {
    super();
    this.entry = '';
    this.ready = hasEngine();
  }
  connectedCallback() {
    super.connectedCallback();
    // On a phone, keep the bar shown whatever has the focus (kit/ui/chrome.ts).
    this.dataset.bar = 'always';
    if (!this.ready) void loadEngine().then(() => (this.ready = true));
  }

  protected read(doc: Doc): CalcView {
    return readCalc(doc);
  }
  protected willUpdate(changed: Map<string, unknown>) {
    super.willUpdate(changed);
    // Turn a loosely written document into a tape, as an edit that can be undone.
    if (changed.has('value') && this.view.loose && !this.canUndo && !this.canRedo) this.edit(tidy(this.doc));
  }

  /**
   * Runs commands one after another, each on the result of the one before, as one edit. An undo may have left the
   * document loose, so it is made a tape first.
   */
  private run(...fs: ((v: CalcView) => Op[])[]) {
    const ops = tidy(this.doc);
    let doc = ops.length ? applyAll(this.doc, ops) : this.doc;
    for (const f of fs) {
      const more = f(doc === this.doc ? this.view : readCalc(doc));
      ops.push(...more);
      if (more.length) doc = applyAll(doc, more);
    }
    this.edit(ops);
  }

  /* ---------- undo ---------- */

  /** Records the focus with every edit, for undo. */
  edit(ops: Op[], key?: string, mark?: unknown) {
    super.edit(ops, key, mark ?? this.where());
  }
  private where(): Mark | undefined {
    const r = this.rows.range;
    if (r) return { range: { ...r } };
    const a = document.activeElement;
    if (a && a === this.display) return { entry: true };
    const i = this.lineIndex(a);
    if (i === null) return undefined;
    return { line: i, offset: a instanceof HTMLInputElement && a.classList.contains('calc-line') ? (a.selectionStart ?? a.value.length) : -1 };
  }
  /** After an undo, restores the focus. After a redo, or without a record, focuses the first line that changed. */
  protected undone(entry: Entry, redo: boolean) {
    this.rows.release();
    const mark = entry.mark as Mark | undefined;
    const at = this.lineAt(entry);
    void this.updateComplete.then(() => {
      const n = this.view.lines.length;
      if (!redo && mark && 'range' in mark) {
        if (mark.range.anchor < n && mark.range.focus < n) return this.rows.select(mark.range);
      } else if (!redo && mark && 'line' in mark && mark.line < n) return this.focusLine(mark.line, mark.offset < 0 ? 'end' : mark.offset);
      else if (!redo && mark && 'entry' in mark) return this.display?.focus();
      if (at >= 0 && at < n) this.focusLine(at, 'end');
      else this.display?.focus();
    });
  }
  /** The first line an entry changed, or -1. */
  private lineAt(entry: Entry): number {
    if (firstAt(entry) < 0) return -1;
    const op = entry.ops.find((o) => o.op === 'text');
    if (!op || op.op !== 'text') return 0;
    // Removing the last line starts at the line break before it.
    const text = this.view.lines.join('\n');
    return text.slice(0, text[op.from] === '\n' ? op.from + 1 : op.from).split('\n').length - 1;
  }

  /* ---------- the tape's lines ---------- */

  /** The tape line an element is in, or null. */
  private lineIndex(el: Element | null): number | null {
    const row = el?.closest?.('.calc-row');
    if (!row || !this.contains(row)) return null;
    const i = [...this.querySelectorAll('.calc-row')].indexOf(row);
    return i < 0 ? null : i;
  }
  private lineBox(i: number) {
    return this.querySelectorAll<HTMLInputElement>('.calc-line')[i] ?? null;
  }
  /** Focuses the line being typed, with the caret at its end. */
  async focusFirst() {
    await this.updateComplete;
    const d = this.display;
    if (!d) return;
    d.focus({ preventScroll: true });
    d.setSelectionRange(d.value.length, d.value.length);
  }
  /** Focuses line i once it is drawn. */
  private focusLine(i: number, offset: number | 'end') {
    void this.updateComplete.then(() => {
      const el = this.lineBox(i);
      if (!el) return this.display?.focus();
      this.settled.delete(el);
      el.focus();
      const at = offset === 'end' ? el.value.length : Math.min(offset, el.value.length);
      el.setSelectionRange(at, at);
    });
  }
  /**
   * Puts a box's words on the tape when they differ, then runs commands, as one edit. An input sends its change event
   * only on blur, and by then there is nothing left to change.
   */
  private runLine(i: number, box: HTMLInputElement, ...fs: ((v: CalcView) => Op[])[]) {
    this.settled.add(box);
    this.run(...(box.value !== this.view.lines[i] ? [(v: CalcView) => setLine(v, i, box.value)] : []), ...fs);
  }
  private onLineChange(e: Event, i: number) {
    const box = e.target as HTMLInputElement;
    if (this.settled.has(box)) return;
    if (box.value !== this.view.lines[i]) this.run((w) => setLine(w, i, box.value));
  }
  /** The tape line a key was typed in, while its command runs. */
  here: { i: number; box: HTMLInputElement; offset: number } | null = null;
  private onLineKey(e: KeyboardEvent, i: number) {
    if (e.isComposing || e.keyCode === 229) return;
    const box = e.target as HTMLInputElement;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && /^[zy]$/i.test(e.key)) {
      // While the box's words are not on the tape yet, the browser's own undo applies.
      if (box.value !== this.view.lines[i]) e.stopPropagation();
      return;
    }
    this.here = { i, box, offset: box.selectionStart ?? box.value.length };
    try {
      runKey(e, LINE, this);
    } finally {
      this.here = null;
    }
  }
  /** Enter: puts the line on the tape and goes to the line being typed. */
  lineDone() {
    const h = this.here!;
    this.runLine(h.i, h.box);
    this.display?.focus();
  }
  /** Escape: restores the line's words, or chooses the line when they have not changed. */
  lineBack() {
    const { i, box } = this.here!;
    if (box.value !== this.view.lines[i]) {
      box.value = this.view.lines[i];
      box.setSelectionRange(box.value.length, box.value.length);
    } else this.rows.choose(i);
  }
  /** Alt+Up and Alt+Down: moves the line and keeps the caret. */
  lineMove(by: -1 | 1) {
    const { i, box, offset } = this.here!;
    if (!box.value.trim() || (by < 0 ? i === 0 : i >= this.view.lines.length - 1)) return;
    this.runLine(i, box, (v) => moveLines(v, i, i + 1, by));
    this.focusLine(i + by, offset);
  }
  /** Shift+Up and Shift+Down: chooses the line. */
  lineChoose() {
    this.rows.choose(this.here!.i);
  }
  /** Up and Down: goes to the line before or after. After the last is the line being typed. */
  lineStep(by: -1 | 1): boolean {
    const { i, box, offset } = this.here!;
    const to = i + by;
    if (to < 0) return false;
    if (box.value.trim()) this.runLine(i, box);
    if (to >= this.view.lines.length) this.display?.focus();
    else this.focusLine(to, offset);
    return true;
  }
  /** Mod+D: copies the line under itself. */
  lineDuplicate() {
    const { i, box, offset } = this.here!;
    if (!box.value.trim()) return;
    this.runLine(i, box, (v) => replaceLines(v, i + 1, i + 1, [v.lines[i]]));
    this.focusLine(i + 1, offset);
  }
  /** Backspace in an empty line: removes it, with the caret at the end of the one before. */
  lineRemove(): boolean {
    const { i, box } = this.here!;
    if (box.value !== '') return false;
    const lines = this.view.lines;
    this.settled.add(box);
    this.run((v) => removeLine(v, i));
    if (i > 0) this.focusLine(i - 1, 'end');
    else if (lines.length > 1) this.focusLine(0, 0);
    else void this.updateComplete.then(() => this.display?.focus());
    return true;
  }
  /**
   * Mod+A: chooses the whole tape when the box is empty or all its words are selected. Otherwise false, and the
   * browser selects the words.
   */
  allKey(e?: Event): boolean {
    const box = e?.target as HTMLInputElement | null;
    if (!box || !this.whole(box)) return false;
    this.rows.selectAll();
    return true;
  }
  /** Whether a box is empty or all its words are selected. */
  private whole(box: HTMLInputElement): boolean {
    return this.view.lines.length > 0 && (box.selectionStart ?? 0) === 0 && (box.selectionEnd ?? 0) === box.value.length;
  }

  /* ---------- chosen lines (kit/text/rows.ts) ---------- */

  private removeSpan(s: RowSpan) {
    this.run((v) => replaceLines(v, s.from, s.to, []));
    if (s.from > 0) this.focusLine(s.from - 1, 'end');
    else if (this.view.lines.length) this.focusLine(0, 'end');
    else void this.updateComplete.then(() => this.display?.focus());
  }
  private moveSpan(s: RowSpan, by: 1 | -1): RowRange<number> | null {
    const r = this.rows.range;
    this.run((v) => moveLines(v, s.from, s.to, by));
    return r && { anchor: r.anchor + by, focus: r.focus + by };
  }
  /** Copies the chosen lines under themselves and chooses the copies. */
  private duplicateSpan(s: RowSpan): RowRange<number> | null {
    const r = this.rows.range;
    this.run((v) => replaceLines(v, s.to, s.to, v.lines.slice(s.from, s.to)));
    const n = s.to - s.from;
    return r && { anchor: r.anchor + n, focus: r.focus + n };
  }
  /** Lines for the clipboard, as a tape in TLO and in the suite's HTML. */
  private clip(s: RowSpan): Clip {
    const blocks = [tapeBlock(this.view.lines.slice(s.from, s.to))];
    return { text: write({ head: {}, blocks }), html: docToHtml(blocks) };
  }
  /** Pasted data as tape lines. */
  private linesOf(data: Clip): string[] {
    const got = pasteFrom(data, 'lines');
    if (!got) return [];
    return pastedLines('blocks' in got ? got.blocks : [{ k: 'p', runs: got.runs }], this.view.mode);
  }
  /** Pastes over the chosen lines, or at the tape's end. The caret goes to the last line pasted. */
  private pasteLines(data: Clip, s: RowSpan | null) {
    const ls = this.linesOf(data);
    if (!ls.length) return;
    const n = this.view.lines.length;
    const from = s ? s.from : n;
    this.run((v) => replaceLines(v, from, s ? s.to : n, ls));
    this.focusLine(from + ls.length - 1, 'end');
  }
  /**
   * A paste into a box. Several lines go on the tape as lines, with the words around the caret joined to the first
   * and the last. A single line is left to the browser, unless it was copied here.
   */
  private onBoxPaste(e: ClipboardEvent, i: number | null) {
    const dt = e.clipboardData;
    if (!dt) return;
    const data = pasted(dt);
    const ours = data.html.includes(GENERATOR);
    if (!ours && !/\n/.test(data.text.trim())) return;
    const ls = this.linesOf(data);
    if (!ls.length) return;
    e.preventDefault();
    const box = e.target as HTMLInputElement;
    const a = box.selectionStart ?? box.value.length;
    const b = box.selectionEnd ?? a;
    if (ls.length === 1) {
      if (i === null) return this.put(ls[0]);
      box.setRangeText(ls[0], a, b, 'end');
      return;
    }
    const all = [...ls];
    all[0] = box.value.slice(0, a) + all[0];
    all[all.length - 1] += box.value.slice(b);
    if (i === null) {
      this.run((v) => replaceLines(v, v.lines.length, v.lines.length, all));
      this.setEntry('');
      this.recall = 0;
    } else {
      this.settled.add(box);
      this.run((v) => replaceLines(v, i, i + 1, all));
      this.focusLine(i + all.length - 1, 'end');
    }
  }

  private get display() {
    return this.querySelector<HTMLInputElement>('.calc-display');
  }

  /** Types into the line at its caret, for the keys on the page. An input keeps its caret without the focus. */
  private put(typed: string, back = false) {
    if (this.goesOn(typed)) typed = 'ans' + typed;
    const el = this.display;
    const n = this.entry.length;
    const drawn = el && el.value === this.entry;
    const a = drawn ? (el.selectionStart ?? n) : (this.caret ?? n);
    const b = drawn ? (el.selectionEnd ?? n) : (this.caret ?? n);
    const from = back && a === b ? Math.max(0, a - 1) : a;
    this.entry = this.entry.slice(0, from) + typed + this.entry.slice(b);
    const caret = (this.caret = from + typed.length);
    void this.updateComplete.then(() => this.display?.setSelectionRange(caret, caret));
  }
  private press(k: string) {
    if (k === '=') return this.enter();
    if (k === 'C') return this.setEntry('');
    if (k === '⌫') return this.put('', true);
    this.put(k === 'ans' && this.view.mode === 'graph' ? 'x' : (TYPES[k] ?? k));
  }

  /** Whether `typed` is a sign that continues from the last answer. */
  private goesOn(typed: string): boolean {
    const yes = this.worked && !this.entry && GOES_ON.test(typed) && this.view.mode === 'calc' && !!tape(this.view.lines).texts.at(-1);
    this.worked = false;
    return yes;
  }
  /** Typing in the line's box. */
  private onEntry(e: Event) {
    const box = e.target as HTMLInputElement;
    if (this.goesOn(box.value)) this.put('ans' + box.value);
    else this.setEntry(box.value);
  }

  /** Sets the line's words, with the caret at their end. */
  setEntry(s: string) {
    this.entry = s;
    this.caret = null;
    this.worked = false;
  }

  /**
   * Enter: adds the line to the tape, or to the graph. The line and the keys stay in place while a long tape scrolls.
   */
  enter() {
    if (!this.entry.trim()) return;
    const box = this.display!;
    const top = box.getBoundingClientRect().top;
    this.run((v) => addLine(v, this.entry));
    this.setEntry('');
    this.worked = true;
    this.recall = 0;
    void this.updateComplete.then(() => (scrollerOf(box).scrollTop += box.getBoundingClientRect().top - top));
  }
  /**
   * Keys in the line being typed (commands.ts). Up and Down recall the tape only without a modifier, because Shift+Up
   * selects text.
   */
  private onKey = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229) return;
    const box = e.target as HTMLInputElement;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key)) {
      // While the line has words, the browser's own undo applies.
      if (box.value) e.stopPropagation();
      return;
    }
    runKey(e, ENTRY, this);
  };
  /** Up (1) and Down (-1): goes through the tape's lines from the last, and back to an empty line. */
  recallKey(by: 1 | -1): boolean {
    const lines = this.view.lines;
    if (by > 0 && this.recall < lines.length) this.setEntry(lines[lines.length - 1 - this.recall++]);
    else if (by < 0 && this.recall > 0) this.setEntry(--this.recall ? lines[lines.length - this.recall] : '');
    else return false;
    return true;
  }
  /** Insert ▾: types words into the line at its caret. */
  typeIn(words: string) {
    this.put(words);
    this.display?.focus();
  }
  clearTape() {
    this.run(clearTape);
  }

  /* ---------- the bar ---------- */

  mode(m: Mode) {
    this.rows.release();
    this.run((v) => setMode(v, m));
    this.setEntry('');
    void this.focusFirst();
  }
  /* ---------- drawing ---------- */

  private keys() {
    const graph = this.view.mode === 'graph';
    const name = (k: string) => ({ '⌫': t('calc-backspace'), C: t('calc-clear-line'), '√': t('calc-square-root'), ans: graph ? 'x' : t('calc-answer-before') })[k] ?? k;
    return html`<div class="calc-keys" role="group" aria-label=${t('calc-keys')}>
      ${KEYS.map((k) => {
        const shownKey = k === 'ans' && graph ? 'x' : k;
        return html`<button type="button" class="calc-key ${k === '=' ? 'eq' : /^[\d.]$/.test(k) ? 'digit' : 'op'}" aria-label=${name(k)} @mousedown=${keep} @click=${() => this.press(k)}>${shownKey}</button>`;
      })}
    </div>`;
  }
  private tapeRows(v: CalcView) {
    if (!v.lines.length) return html`<p class="to-hint calc-empty">${v.mode === 'graph' ? t('calc-type-curve-in-x-such') : t('calc-type-sum-or-3-inch')}</p>`;
    const graph = v.mode === 'graph';
    const all = graph ? [] : tape(v.lines).all;
    const exprs = graph ? curves(v.lines).exprs : [];
    return html`<ol class="calc-tape" tabindex="-1" aria-label=${t('calc-tape')}>
      ${v.lines.map((l, i) => {
        const n = i + 1;
        const colour = graph ? exprs.indexOf(l) : -1;
        const ranged = this.rows.has(i);
        const note = !graph && isNote(l, all[i].text);
        return html`<li class="calc-row ${note ? 'calc-note' : ''} ${ranged ? 'ranged' : ''} ${this.rows.drag?.id === i ? 'dragging' : ''}">
          <button type="button" class="calc-grip to-rows-handle" aria-pressed=${String(ranged)} aria-label=${t('calc-choose-line-n-drag-it', { n })} title=${t('common-drag-to-move-tap-to')}>${icon(GripVertical, 16)}</button>
          ${graph && colour >= 0 ? html`<span class="calc-swatch" style=${`--c:${SERIES[colour % SERIES.length]}`} aria-hidden="true"></span>` : nothing}
          <input class="calc-line" aria-label=${t('calc-line-n', { n })} .value=${l} ?readonly=${this.readOnly} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
            @focus=${(e: Event) => this.settled.delete(e.target as HTMLInputElement)} @change=${(e: Event) => this.onLineChange(e, i)} @keydown=${(e: KeyboardEvent) => this.onLineKey(e, i)} @paste=${(e: ClipboardEvent) => this.onBoxPaste(e, i)} />
          ${graph || note || saysIt(l, all[i]) ? nothing : all[i].text ? html`<button type="button" class="calc-ans" aria-label=${t('calc-put-answer-in-line', { answer: all[i].text })} @mousedown=${keep} @click=${() => this.put(all[i].text.replace(/−/g, '-'))}>= ${all[i].text}</button>` : html`<span class="calc-why">${whyNot(all[i])}</span>`}
          ${tool({ label: t('calc-take-away-line-n', { n }), icon: UI.close, cls: 'calc-drop', does: () => this.run((w) => removeLine(w, i)) })}
        </li>`;
      })}
    </ol>`;
  }

  render() {
    const v = this.view;
    const graph = v.mode === 'graph';
    const answer = live(this.entry, v.lines, v.mode);
    return html`${this.readOnly ? nothing : html`<to-bar class="calc-bar">${cmdBar([[COMMANDS, this]])}${this.undoTools()}</to-bar>`}
      <div class="calc ${graph ? 'calc-graphing' : ''}">
        ${graph ? html`<figure class="calc-graph">${unsafeSVG(pageSvg(graphPage(v.lines), 'class="calc-plot"'))}</figure>` : nothing}
        <div class="calc-paper">${this.tapeRows(v)}</div>
        <div class="calc-pad">
          <div class="calc-entry">
            <input class="calc-display" aria-label=${graph ? t('calc-y') : t('calc-sum')} placeholder=${graph ? t('calc-y-equals-ellipsis') : t('calc-type-or-tap')} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"
              .value=${this.entry} @input=${this.onEntry} @keydown=${this.onKey} @paste=${(e: ClipboardEvent) => this.onBoxPaste(e, null)} />
            <output class="calc-live" aria-live="polite">${answer ? (graph ? t('calc-at-x-1-answer', { answer }) : `= ${answer}`) : ''}</output>
          </div>
          ${this.keys()}
        </div>
      </div>
      ${this.rows.renderContext()}`;
  }
}
/** Keeps the focus where it is when a key is pressed. */
const keep = (e: Event) => e.preventDefault();

if (!customElements.get(tag)) customElements.define(tag, ToCalcEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-calc-editor': ToCalcEditor;
  }
}
