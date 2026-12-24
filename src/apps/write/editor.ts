/**
 * <to-write-editor>: the Word Processor. One <to-text shape=doc> holds all of the document's blocks and is drawn as
 * paper. This element applies its operations to the document and draws what is not words.
 *
 * A block that is not words is a card: a table (<to-write-table>), another document, a picture, a page break or a
 * rule. A page break and a rule are both the kernel's `hr`; the rule has the class `rule`. The document's own head
 * fields, such as an invoice's from and to, are inputs over the text, and <to-notes> lists the footnotes under it.
 *
 * A focused card has a context bar and its own keys (commands.ts CARD).
 */
import { html, nothing, type PropertyDeclarations, type PropertyValues, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { guard } from 'lit/directives/guard.js';
import { SquarePen } from 'lucide';
import { isRule, parse, withAlign, write, type Align, type Block, type Doc, type Op } from '../../doc/index.ts';
import { lookup } from '../../kit/core/app.ts';
import { cmdBar } from '../../kit/ui/bar.ts';
import { contextOf, phone, runKey } from '../../kit/core/commands.ts';
import { TEXT_COMMANDS } from '../../kit/text/text-commands.ts';
import { copyData, pasteFrom, writeClip, pasted } from '../../kit/text/clipboard.ts';
import { SEP, type ContextEntry, type ToContext } from '../../kit/ui/context.ts';
import { editFence, editTable, makeDoc, newTable } from '../../kit/ui/doc-dialog.ts';
import { DocElement, firstAt, type Entry } from '../../kit/core/element.ts';
import { UI } from '../../kit/draw/icons.ts';
import type { Hit } from '../../kit/ui/find.ts';
import { language, t } from '../../kit/core/i18n.ts';
import { noteIndex, noteMarks, type ToNotes } from '../../kit/draw/notes.ts';
import { askDocLink } from '../../kit/ui/insert-dialogs.ts';
import { blockLength, caret, carrySel, insertBlocks, isWords, type Sel } from '../../kit/text/textops.ts';
import type { NoteAt, TextOps, ToText } from '../../kit/text/text.ts';
import { putWords, replaceWords, type Spot } from '../../kit/text/replace.ts';
import { nameOf } from '../../kit/text/text-layer.ts';
import {
  PAPERS,
  defaultPaper,
  duplicateBlock,
  fieldsOf,
  moveBlock,
  paperOf,
  putAfter,
  removeBlock,
  setCellAt,
  tableColIn,
  tableColOut,
  tablePut,
  tableRename,
  tableSetType,
  tableRowsIn,
  tableRowsOut,
  tableView,
  wordCount,
  type Paper,
} from './model.ts';
import COMMANDS, { CARD } from './commands.ts';
import { lookOf, type LookId } from './look.ts';
import { LOCKED_LANG } from '../../kit/share/locked.ts';
import { host } from '../../kit/core/host.ts';
import '../../kit/ui/locked-doc.ts';
import type { TableCmd, ToWriteTable } from './table.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/context.ts';
import '../../kit/ui/doc-dialog.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import '../../kit/draw/notes.ts';
import '../../kit/text/text.ts';
import './table.ts';
import './style.css';
import { qrBlock } from '../../kit/draw/qr-picture.ts';
import { chooseImageFile, IMAGE_LANG, imageBlock, imageOf, imagesKept, imageUrl, putImage } from '../../kit/draw/image-picture.ts';

export const tag = 'to-write-editor';

/** The caret, table cell or card before and after an edit, for undo and redo. */
interface Mark {
  before: Sel | null;
  after: Sel | null;
  cell?: { at: number; r: number; c: number; end?: [number, number] | null };
  /** The focused card before the edit and after it. */
  card?: number;
  cardAfter?: number;
  /** The footnote that was typed in, so that undo returns to it. */
  note?: number;
}
/** A copied card. */
interface Clip {
  text: string;
  html: string;
}
/** How long typing stays one undo step, in ms, as in DocElement. */
const BURST = 700;

export class ToWriteEditor extends DocElement<Doc> {
  static properties: PropertyDeclarations = { ...DocElement.properties, cardAt: { state: true }, describing: { state: true } };
  /** The block of the focused card, or -1. */
  declare cardAt: number;
  /** The block of the picture whose description is being edited, or -1. */
  declare describing: number;
  /** The last selection the text reported. The bar's pressed states follow it. */
  sel: Sel | null = null;
  /** The last edit. While a burst of typing goes on, its mark is updated with where it ends, for redo. */
  private last: { key?: string; at: number; mark: Mark } | null = null;
  /** The last card copied here, for when the page may not read the system clipboard. */
  private clip: Clip | null = null;

  constructor() {
    super();
    this.cardAt = -1;
    this.describing = -1;
  }
  protected read(doc: Doc): Doc {
    return doc;
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onCardKey, true);
    this.addEventListener('keydown', this.onKey);
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    this.addEventListener('dragover', this.onDragOver, true);
    this.addEventListener('drop', this.onDrop, true);
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, this.onClipboard as EventListener, true);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onCardKey, true);
    this.removeEventListener('keydown', this.onKey);
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    this.removeEventListener('dragover', this.onDragOver, true);
    this.removeEventListener('drop', this.onDrop, true);
    for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, this.onClipboard as EventListener, true);
  }
  get text(): ToText {
    return this.querySelector<ToText>('to-text.write-text')!;
  }

  /* ---------- the document ---------- */

  /**
   * A value from outside that changes only the head, such as the title, is recorded as an edit, so it can be undone.
   */
  protected willUpdate(changed: PropertyValues) {
    if (changed.has('value') && this.hasUpdated && !this.ours(this.value) && this.value !== write(this.doc)) {
      const next = parse(this.value);
      if (write({ head: {}, blocks: next.blocks }) === write({ head: {}, blocks: this.doc.blocks })) {
        const keys = new Set([...Object.keys(this.doc.head), ...Object.keys(next.head)]);
        const ops: Op[] = [...keys].filter((k) => this.doc.head[k] !== next.head[k]).map((key) => ({ op: 'head', key, value: next.head[key] }));
        const sel = this.text?.sel ?? null;
        this.change(ops, { before: sel, after: sel });
      }
    }
    super.willUpdate(changed);
  }
  /**
   * Applies and records operations. Edits with the same `key` in a burst are one step, which keeps its first mark's
   * start.
   */
  private change(ops: Op[], mark: Mark, key?: string) {
    if (!ops.length) return;
    const now = Date.now();
    let l = this.last;
    if (key && l && l.key === key && now - l.at < BURST) {
      l.mark.after = mark.after;
      l.at = now;
    } else l = this.last = { key, at: now, mark };
    this.edit(ops, key, l.mark);
  }
  /** Applies operations that did not come from the text, with the caret as it is. */
  private apply(ops: Op[], after: Sel | null = this.text?.sel ?? null) {
    this.change(ops, { before: this.text?.sel ?? null, after });
  }
  /** Operations from the text. Each block has its own burst, so typing in two places is two undo steps. */
  private onOps = (e: CustomEvent<TextOps>) => {
    const { ops, sel, before, kind } = e.detail;
    this.change(ops, { before, after: sel }, kind === 'type' ? `type:${(before ?? sel).focus.block}` : undefined);
  };
  /** After undo or redo, returns to the cell, the card or the caret. */
  protected undone(entry: Entry, redo: boolean) {
    const m = entry.mark as Mark | undefined;
    void this.drawn().then(() => {
      if (m?.cell && this.doc.blocks[m.cell.at]?.k === 'table') return void this.focusCell(m.cell.at, m.cell.r, m.cell.c, m.cell.end ?? null);
      const card = redo ? m?.cardAfter : m?.card;
      if (card !== undefined && this.isCard(card)) return this.holdCard(card);
      if (m?.note !== undefined && m.note < noteMarks(this.doc.blocks).length) return void this.notesEl?.focusNote(m.note);
      const sel = redo ? m?.after : m?.before;
      if (sel) this.text.sel = sel;
      else this.text.sel = caret(Math.max(0, firstAt(entry)), 0);
    });
  }
  /** After someone else's operations, moves the caret and the focused card's index to match. */
  protected followed(ops: Op[]) {
    this.text?.carry(ops, this.doc.blocks);
    if (this.cardAt < 0) return;
    const at = carrySel(caret(this.cardAt, 0), ops).focus.block;
    this.cardAt = this.isCard(at) ? at : -1;
  }
  /** The same for the mark of a burst that is still being written. */
  protected carryMark(mark: unknown, before: Op[], after: Op[]) {
    const m = mark as Mark;
    if (m.before) m.before = carrySel(m.before, before);
    if (m.after) m.after = carrySel(m.after, after);
  }
  /** Resolves once this element and the text are drawn. */
  private async drawn() {
    await this.updateComplete;
    await this.text.updateComplete;
  }
  /** Draws the bar again only when the selection changes what it shows. */
  private onSelect = (e: CustomEvent<Sel | null>) => {
    this.sel = e.detail;
    if (this.barKey() !== this.barDrawn) this.requestUpdate();
  };
  /**
   * Everything the bar shows, as one string. The bar is drawn again only when it changes, so typing does not redraw
   * it.
   */
  private barKey(): string {
    const x = this.sel ? this.text : null;
    const m = x?.marks ?? {};
    return [
      this.text ? 1 : 0,
      x?.kind ?? '',
      x?.alignment ?? 'left',
      m.b,
      m.i,
      m.u,
      m.s,
      m.h,
      m.c,
      !!m.href,
      lookOf(this.doc).id,
      paperOf(this.doc),
      this.canUndo,
      this.canRedo,
      phone(),
      language(),
      this.ownKey(),
    ].join('|');
  }
  private barDrawn = '';

  /* ---------- inserting ---------- */

  /** The caret, or the end of the text. */
  private where(): Sel {
    const blocks = this.doc.blocks;
    return this.text?.sel ?? caret(Math.max(0, blocks.length - 1), 0);
  }
  /** Inserts a block at the caret, or at the place saved before a dialog opened. */
  insertBlock(b: Block, at: Sel = this.where()) {
    const blocks = this.doc.blocks.length ? this.doc.blocks : [{ k: 'p', runs: [] } as Block];
    const prefix: Op[] = this.doc.blocks.length ? [] : [{ op: 'splice', at: 0, n: 0, blocks }];
    const e = insertBlocks(blocks, at, [b]);
    this.change([...prefix, ...e.ops], { before: at, after: e.sel });
    void this.drawn().then(() => (this.text.sel = e.sel));
  }
  /** Insert ▾ Tiny Little Office Doc. */
  async insertDocument() {
    const at = this.where();
    const fence = await askDocLink();
    if (fence) this.insertBlock(fence, at);
  }
  /** Inserts a table, opened in the Spreadsheet first. Cancel inserts it empty. */
  async insertTable() {
    const at = this.where();
    const blank = newTable();
    this.insertBlock((await editTable(blank)) ?? blank, at);
  }
  /** Makes a document in another app's editor, in a dialog, and inserts it on Done. */
  async insertApp(id: string) {
    const at = this.where();
    const fence = await makeDoc(id);
    if (fence) this.insertBlock(fence, at);
  }
  /** Edits a card's document or table in its app, in a dialog. Done is one undo step. */
  private async editCard(at: number) {
    const b = this.doc.blocks[at];
    let next: Block | null = null;
    if (b?.k === 'table') next = await editTable(b);
    else if (b?.k === 'fence' && b.lang) next = await editFence(b);
    if (next && this.doc.blocks[at] === b) this.change([{ op: 'splice', at, n: 1, blocks: [next] }], { before: null, after: null, card: at, cardAfter: at });
    this.holdCard(at);
  }
  /** Inserts an icon from the kit's picker, which loads on first use. */
  async insertIcon() {
    const sel = this.text.sel;
    const { chooseIcon } = await import('../../kit/ui/icons-picker.ts');
    const name = await chooseIcon();
    if (!name) return;
    if (sel) this.text.sel = sel;
    this.text.exec('icon', name);
  }
  /** Inserts a QR code of this document's own link. It is drawn from the link at the time it is shown. */
  insertQr() {
    this.insertBlock(qrBlock());
  }
  /** Inserts a picture file. The host stores it, so this is offered only where a host keeps images. */
  async insertImage() {
    const at = this.where();
    const file = await chooseImageFile();
    if (!file) return;
    const b = await putImage(file, file.name);
    if (b) this.insertBlock(b, at);
  }
  /** Stores a pasted or dropped picture with the host and inserts it at the caret or after the focused card. */
  private async putImageAt(file: File, at: number | Sel) {
    const b = await putImage(file, file.name);
    if (!b) return;
    if (typeof at !== 'number') return this.insertBlock(b, at);
    this.change(putAfter(at, [b]), { before: null, after: null, card: at, cardAfter: at + 1 });
    this.holdCard(at + 1);
  }
  /** The picture file in a paste or a drop, if the host keeps images. */
  private imageIn(dt: DataTransfer | null): File | null {
    if (!dt || !imagesKept()) return null;
    return [...(dt.files ?? [])].find((f) => f.type.startsWith('image/')) ?? null;
  }
  /** Allows a picture to be dropped on the text. */
  private onDragOver = (e: DragEvent) => {
    if (imagesKept() && [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file' && i.type.startsWith('image/'))) e.preventDefault();
  };
  private onDrop = (e: DragEvent) => {
    const file = this.imageIn(e.dataTransfer);
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    const held = this.heldIn(e.target);
    void this.putImageAt(file, held >= 0 ? held : this.where());
  };
  /** Whether a key was typed in the words, not in a card or a field. Elsewhere Mod+Shift+R has to reload the page. */
  wordsHave(e: KeyboardEvent): boolean {
    const at = e.target as HTMLElement;
    return !!this.text?.tx.contains(at) && !at.closest?.('.tx-card');
  }
  /** The Word Processor's own keys, after the text has handled its keys. */
  private onKey = (e: KeyboardEvent) => runKey(e, COMMANDS, this);

  /**
   * Replace in the find box: every match in the text, notes, tables and fields, or the one at `hit`. One undo step.
   */
  replace(words: string, to: string, hit?: Hit): number {
    const field = hit instanceof Range ? '' : (/^write-field-(.*)/.exec(hit?.id ?? '')?.[1] ?? '');
    const only = hit && this.spotOf(hit);
    const { ops, n } = replaceWords(
      this.doc,
      words,
      to,
      (s) => !hit || (!!only && s.at === only.at && ('r' in s ? 'r' in only && s.r === only.r && s.c === only.c : 'offset' in only && s.offset === only.offset)),
    );
    const heads = fieldsOf(this.doc)
      .filter(([k]) => !hit || k === field)
      .map(([key, v]): Op => ({ op: 'head', key, value: putWords(v, words, to) }))
      .filter((op) => op.op === 'head' && op.value !== this.doc.head[op.key]);
    this.apply([...ops, ...heads]);
    return n + heads.length;
  }
  /** A match on the page as a place in the document. Null in a field or inside a placed document. */
  private spotOf(hit: Hit): Spot | null {
    const node = hit instanceof Range ? hit.startContainer.parentElement! : hit;
    const at = this.text.blockEls().findIndex((b) => b.contains(node));
    if (!(hit instanceof Range)) return at < 0 ? null : { at, r: Number(hit.dataset.r), c: Number(hit.dataset.c) };
    if (at >= 0) return this.isCard(at) ? null : { at, offset: this.text.readPos(hit.startContainer, hit.startOffset)!.offset };
    const note = [...(this.notesEl?.querySelectorAll('to-text') ?? [])].findIndex((x) => x.contains(node));
    const m = noteMarks(this.doc.blocks)[note];
    return m ? { at: m.block, offset: m.offset } : null;
  }

  /* ---------- the paper and the fields ---------- */

  setPaper(paper: Paper) {
    this.apply([{ op: 'head', key: 'paper', value: paper === defaultPaper() ? undefined : paper }]);
  }
  /** Sets the look. Sans is the default, so it is not written. */
  setLook(look: LookId) {
    this.apply([{ op: 'head', key: 'look', value: look === 'sans' ? undefined : look }]);
  }
  private setField(key: string, value: string) {
    this.apply([{ op: 'head', key, value: value.replace(/\n/g, ' | ').trim() || '' }]);
  }
  private renderFields() {
    const fields = fieldsOf(this.doc);
    if (!fields.length) return nothing;
    return html`<dl class="write-fields">
      ${fields.map(([k, v]) => {
        const lines = v.split(' | ');
        const tall = lines.length > 1 || k === 'from' || k === 'to';
        return html`<div>
          <dt><label for="write-field-${k}">${k}</label></dt>
          <dd>
            ${
              tall
                ? html`<textarea id="write-field-${k}" rows=${Math.max(2, lines.length)} ?readonly=${this.readOnly} .value=${lines.join('\n')} @change=${(e: Event) => this.setField(k, (e.target as HTMLTextAreaElement).value)}></textarea>`
                : html`<input id="write-field-${k}" type=${k === 'date' || k === 'due' ? 'date' : 'text'} ?readonly=${this.readOnly} .value=${v} @change=${(e: Event) => this.setField(k, (e.target as HTMLInputElement).value)} />`
            }
          </dd>
        </div>`;
      })}
    </dl>`;
  }

  /* ---------- cards ---------- */

  /** Draws a block that is not words. */
  private card = (b: Block, at: number): TemplateResult | null => {
    if (b.k === 'table') {
      const v = tableView(this.doc, at);
      if (!v) return null;
      return html`<to-write-table commands .view=${v} @wt-cell=${(e: CustomEvent<{ r: number; c: number; raw: string }>) => this.onCell(at, e)} @wt-do=${(e: CustomEvent<TableCmd>) => (e.preventDefault(), void this.onTable(at, e.detail))} @wt-exit=${() => this.afterCard(at)}></to-write-table>`;
    }
    // A document locked with a password. Opening it lasts for this visit (kit/ui/locked-doc.ts).
    if (b.k === 'fence' && b.lang === LOCKED_LANG) return html`<figure class="write-doc"><to-locked-doc caption .ref=${b.body}></to-locked-doc></figure>`;
    // A picture the host keeps (kit/draw/image-picture.ts), with its description under it.
    if (b.k === 'fence' && b.lang === IMAGE_LANG && imageOf(b)) {
      const im = imageOf(b)!;
      const url = imageUrl(im.ref);
      const label = t('write-words-for-the-picture');
      return html`<figure class=${`write-doc write-picture${im.align ? ` write-picture-${im.align}` : ''}`}>
        ${
          url
            ? html`<img src=${url} alt=${im.alt} width=${im.w ?? nothing} height=${im.h ?? nothing} loading="lazy" decoding="async" />`
            : html`<div class="write-picture-gone" role="img" aria-label=${im.alt || t('common-picture')}>${t('common-picture-not-kept-here')}</div>`
        }
        <figcaption>
          ${
            this.describing === at
              ? html`<input class="write-alt" type="text" aria-label=${label} placeholder=${label} .value=${im.alt} enterkeyhint="done" @keydown=${(e: KeyboardEvent) => this.onAltKey(e, at)} @blur=${(e: FocusEvent) => this.describe(at, (e.target as HTMLInputElement).value)} />`
              : html`<b class=${im.alt ? '' : 'write-alt-none'}>${im.alt || label}</b><small>${t('common-picture')}</small>`
          }
        </figcaption>
      </figure>`;
    }
    if (b.k === 'fence' && b.lang) {
      const def = lookup.appOf(b.lang);
      const page = def?.view(b.body, { small: true })[0];
      const name = nameOf(parse(b.body)) || def?.name || b.lang;
      return html`<figure class="write-doc">
        ${page ? html`<svg viewBox="0 0 ${page.w} ${page.h}" role="img" aria-label=${name}>${unsafeSVG(page.svg)}</svg>` : html`<pre>${b.body.split('\n').slice(0, 6).join('\n')}</pre>`}
        <figcaption><b>${name}</b><small>${def?.name ?? b.lang}</small></figcaption>
      </figure>`;
    }
    if (isRule(b)) return html`<div class="write-rule"><hr aria-label=${t('write-horizontal-rule')} /></div>`;
    if (b.k === 'hr') return html`<div class="write-break" role="separator" aria-label=${t('write-page-break')}><span>${t('write-page-break')}</span></div>`;
    return null;
  };
  private tableEl(at: number): ToWriteTable | null {
    return this.text?.blockEls()[at]?.querySelector<ToWriteTable>('to-write-table') ?? null;
  }
  /** Focuses a cell, with a range from it to `end`. */
  private async focusCell(at: number, r: number, c: number, end: [number, number] | null = null) {
    await this.drawn();
    await this.tableEl(at)?.focusCell(r, c, end);
  }
  private onCell(at: number, e: CustomEvent<{ r: number; c: number; raw: string }>) {
    const { r, c, raw } = e.detail;
    const sel = this.text?.sel ?? null;
    this.change(setCellAt(this.doc, at, r, c, raw), { before: sel, after: sel, cell: { at, r, c } }, `cell:${at}:${r}:${c}`);
  }
  /** Applies what a table asked for, then focuses the cell it named. */
  private async onTable(at: number, cmd: TableCmd) {
    let ops: Op[] = [];
    if (cmd.cmd === 'put') ops = tablePut(this.doc, at, cmd.cells);
    else if (cmd.cmd === 'rowsIn') ops = tableRowsIn(this.doc, at, cmd.r, cmd.n);
    else if (cmd.cmd === 'rowsOut') ops = tableRowsOut(this.doc, at, cmd.r0, cmd.r1);
    else if (cmd.cmd === 'colIn') ops = tableColIn(this.doc, at, cmd.c);
    else if (cmd.cmd === 'colOut') ops = tableColOut(this.doc, at, cmd.c);
    else if (cmd.cmd === 'type') ops = tableSetType(this.doc, at, cmd.c, cmd.type, cmd.currency);
    else if (cmd.cmd === 'rename') {
      ops = tableRename(this.doc, at, cmd.c, cmd.name);
    }
    const f = cmd.focus;
    const sel = this.text?.sel ?? null;
    this.change(ops, { before: sel, after: sel, ...(f ? { cell: { at, r: f[0], c: f[1], end: cmd.end ?? null } } : {}) });
    if (f) await this.focusCell(at, f[0], f[1], cmd.end ?? null);
  }

  /* ---------- the focused card ---------- */

  private cardEl(at: number): HTMLElement | null {
    const el = this.text?.blockEls()[at];
    return el?.classList.contains('tx-card') ? el : null;
  }
  isCard(at: number): boolean {
    const b = this.doc.blocks[at];
    return !!b && !isWords(b);
  }
  /** Focuses the start of the first words, or the first card when there are none. */
  async focusFirst() {
    await this.drawn();
    const at = this.doc.blocks.findIndex(isWords);
    if (at < 0 && this.doc.blocks.length) return this.holdCard(0);
    this.text.sel = caret(Math.max(0, at), 0);
  }
  /** Focuses a card. */
  holdCard(at: number) {
    void this.drawn().then(() => this.cardEl(at)?.focus({ preventScroll: true }));
  }
  /** Moves the caret from a card to the words after it, or before it. */
  afterCard(at: number, dir: 1 | -1 = 1) {
    const blocks = this.doc.blocks;
    const find = (d: 1 | -1) => {
      for (let i = at + d; i >= 0 && i < blocks.length; i += d) if (isWords(blocks[i])) return i;
      return -1;
    };
    let i = find(dir);
    let d = dir;
    if (i < 0) [i, d] = [find(dir === 1 ? -1 : 1), dir === 1 ? -1 : 1];
    if (i < 0) {
      // There are no words there, so add a paragraph to write in.
      this.apply([{ op: 'splice', at: at + 1, n: 0, blocks: [{ k: 'p', runs: [] }] }], caret(at + 1, 0));
      return void this.drawn().then(() => (this.text.sel = caret(at + 1, 0)));
    }
    this.text.sel = caret(i, d === 1 ? 0 : blockLength(blocks[i]));
  }
  /** The block of the card that holds the target, or -1. */
  private heldIn(target: EventTarget | null): number {
    const el = target as HTMLElement | null;
    if (!el?.classList?.contains('tx-card') || el.parentElement !== this.text?.tx) return -1;
    return this.text.blockEls().indexOf(el);
  }
  private onFocusIn = (e: FocusEvent) => {
    const at = this.heldIn(e.target);
    if (at >= 0) this.cardAt = at;
  };
  private onFocusOut = (e: FocusEvent) => {
    if (this.heldIn(e.target) < 0) return;
    const to = e.relatedTarget as Node | null;
    if (to && this.querySelector('to-context.write-cardbar')?.contains(to)) return;
    this.cardAt = -1;
  };
  private onCardTap = (e: CustomEvent<{ block: number }>) => {
    if (this.isCard(e.detail.block)) this.holdCard(e.detail.block);
  };
  /** What Edit does for a card: focuses a table's first cell, opens a document, or edits a picture's description. */
  private editOf(at: number): ContextEntry | null {
    const b = this.doc.blocks[at];
    if (!b) return null;
    if (b.k === 'fence' && b.lang === IMAGE_LANG) return imageOf(b) ? { label: t('write-describe-picture'), icon: SquarePen, keys: 'Enter', does: () => this.startDescribe(at) } : null;
    if (b.k === 'table' || (b.k === 'fence' && b.lang && lookup.appOf(b.lang))) return { label: t('common-edit'), icon: SquarePen, keys: 'Enter', does: () => void this.editCard(at) };
    return null;
  }
  /** Turns a picture's description into a field. */
  private startDescribe(at: number) {
    this.describing = at;
    void this.drawn().then(() => this.querySelector<HTMLInputElement>('.write-alt')?.focus());
  }
  /** Enter keeps the description, through the field's blur. Escape drops the change. */
  private onAltKey(e: KeyboardEvent, at: number) {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') this.describing = -1;
      (e.target as HTMLInputElement).blur();
      if (e.key === 'Escape') this.holdCard(at);
    }
  }
  /** Writes a picture's description. Its other attributes stay. */
  private describe(at: number, words: string) {
    if (this.describing !== at) return;
    this.describing = -1;
    const b = this.doc.blocks[at];
    const im = imageOf(b);
    const alt = words.trim();
    if (im && alt !== im.alt && b.k === 'fence') this.change([{ op: 'splice', at, n: 1, blocks: [imageBlock(im.ref, alt, im.w, im.h, b.a)] }], { before: null, after: null, card: at, cardAfter: at });
    this.holdCard(at);
  }
  /** A picture's alignment: null at the column's width, undefined when the card is not a picture. */
  pictureAlign(at: number): Align | null | undefined {
    const im = imageOf(this.doc.blocks[at]);
    return im ? (im.align ?? null) : undefined;
  }
  /** Aligns a picture. The alignment it already has returns it to the column's width. */
  alignPicture(at: number, align: Align) {
    const b = this.doc.blocks[at];
    if (!b || b.k !== 'fence' || this.pictureAlign(at) === undefined) return;
    const next = this.pictureAlign(at) === align ? null : align;
    this.change([{ op: 'splice', at, n: 1, blocks: [withAlign(b, next)] }], { before: null, after: null, card: at, cardAfter: at });
    this.holdCard(at);
  }
  /** The label of a card's Edit, or ''. `editHeld` runs it. */
  editLabel(at: number): string {
    const e = this.editOf(at);
    return e && e !== SEP ? e.label : '';
  }
  editHeld() {
    const e = this.editOf(this.cardAt);
    if (e && e !== SEP) void e.does();
  }
  /** Whether a card can open in a new tab. `openHeld` opens it. */
  opensIn(at: number): boolean {
    return this.openOf(at).length > 0;
  }
  openHeld() {
    const o = this.openOf(this.cardAt)[0];
    if (o && o !== SEP) o.does();
  }
  get blockCount(): number {
    return this.doc.blocks.length;
  }
  /** Opens a document in its own app in a new tab. */
  private openOf(at: number): ContextEntry[] {
    const b = this.doc.blocks[at];
    if (b?.k !== 'fence' || !b.lang || b.lang === IMAGE_LANG) return [];
    const link = host.link(b.lang, b.body);
    return [{ label: t('common-open-in-new-tab'), icon: UI.open, does: () => void window.open(link, '_blank', 'noopener') }];
  }
  moveCard(at: number, by: 1 | -1) {
    const ops = moveBlock(this.doc, at, by);
    if (!ops) return;
    this.change(ops, { before: null, after: null, card: at, cardAfter: at + by });
    this.holdCard(at + by);
  }
  duplicateCard(at: number) {
    this.change(duplicateBlock(this.doc, at), { before: null, after: null, card: at, cardAfter: at + 1 });
    this.holdCard(at + 1);
  }
  removeCard(at: number) {
    const ops = removeBlock(this.doc, at);
    if (!ops.length) return;
    this.cardAt = -1;
    const after = caret(Math.min(at, this.doc.blocks.length - 2), 0);
    this.change(ops, { before: null, after, card: at });
    void this.drawn().then(() => {
      if (!this.doc.blocks.length) return this.text.focus();
      // Put the caret in the words after the removed card, or before it, or focus the card that is there now.
      if (isWords(this.doc.blocks[Math.min(at, this.doc.blocks.length - 1)])) this.text.sel = caret(Math.min(at, this.doc.blocks.length - 1), 0);
      else this.afterCard(Math.min(at, this.doc.blocks.length - 1) - 1);
    });
  }
  /** A card for the clipboard, as TLO and as the suite's HTML. */
  private copyOf(at: number): Clip {
    return (this.clip = copyData(this.doc.blocks, caret(at, 0)));
  }
  /** The bar's Copy and Cut. Also keeps the card in `clip`. */
  copyOut(at: number, cut: boolean) {
    void writeClip(this.copyOf(at));
    if (cut) this.removeCard(at);
  }
  /** Pastes after a focused card. */
  private pasteAfter(at: number, data: Clip) {
    const got = pasteFrom(data, 'doc');
    if (!got) return;
    const blocks: Block[] = 'runs' in got ? [{ k: 'p', runs: got.runs }] : got.blocks;
    const end = at + blocks.length;
    const lastB = blocks[blocks.length - 1];
    this.change(putAfter(at, blocks), { before: null, after: isWords(lastB) ? caret(end, blockLength(lastB)) : null, card: at, cardAfter: isWords(lastB) ? undefined : end });
    if (isWords(lastB)) void this.drawn().then(() => (this.text.sel = caret(end, blockLength(lastB))));
    else this.holdCard(end);
  }
  /** The bar's Paste: the system clipboard if the page may read it, else `clip`. */
  async pasteIn(at: number) {
    let text = '';
    try {
      text = (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n');
    } catch {
      // Refused, so use `clip`.
    }
    const data = text ? { text, html: this.clip?.text === text ? this.clip.html : '' } : this.clip;
    if (data) this.pasteAfter(at, data);
  }
  /** The browser's clipboard events while a card has the focus. */
  private onClipboard = (e: ClipboardEvent) => {
    const at = this.heldIn(document.activeElement);
    const dt = e.clipboardData;
    // A pasted picture file goes to the host, also when the caret is in the text.
    const file = e.type === 'paste' && this.contains(e.target as Node) ? this.imageIn(dt) : null;
    if (file) {
      e.preventDefault();
      e.stopPropagation();
      return void this.putImageAt(file, at >= 0 ? at : this.where());
    }
    if (at < 0 || !dt) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'paste') return this.pasteAfter(at, pasted(dt));
    const c = this.copyOf(at);
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') this.removeCard(at);
  };
  /** The keys on a focused card (commands.ts CARD). The text handles the others. */
  private onCardKey = (e: KeyboardEvent) => {
    if (this.heldIn(e.target) < 0 || e.isComposing) return;
    if (runKey(e, CARD, this)) return void e.stopPropagation();
    const mod = e.metaKey || e.ctrlKey;
    // Stops keys such as Mod+B and letters from reaching the text while a card has the focus.
    if (e.key !== 'Tab' && !(mod && ['z', 'y', 'c', 'x', 'v', 'p', 'k'].includes(e.key.toLowerCase()))) e.stopPropagation();
  };
  /* ---------- the notes ---------- */

  get notesEl(): ToNotes | null {
    return this.querySelector<ToNotes>('to-notes.write-notes-list');
  }
  /** Moves the caret to a footnote's words at the end of the page. */
  private onNote = (e: CustomEvent<NoteAt>) => {
    const i = noteIndex(noteMarks(this.doc.blocks), e.detail.block, e.detail.nth);
    void this.updateComplete.then(() => this.notesEl?.focusNote(i));
  };
  /** Writes a footnote's words, which are stored on its mark. */
  private onNoteChange = (e: CustomEvent<{ nth: number; fn: string }>) => {
    const m = noteMarks(this.doc.blocks)[e.detail.nth];
    if (!m || m.fn === e.detail.fn) return;
    this.change([{ op: 'text', at: m.block, from: m.offset, to: m.offset + 1, runs: [{ t: '', fn: e.detail.fn }] }], { before: null, after: null, note: e.detail.nth }, `note:${e.detail.nth}`);
  };
  /** Returns the caret to just after the footnote's mark. */
  private onNoteBack = (e: CustomEvent<{ nth: number }>) => {
    const m = noteMarks(this.doc.blocks)[e.detail.nth];
    if (m) this.text.sel = caret(m.block, m.offset + 1);
  };
  /** Removes the mark of a footnote left empty. */
  private onNoteRemove = (e: CustomEvent<{ nth: number; back: boolean }>) => {
    const m = noteMarks(this.doc.blocks)[e.detail.nth];
    if (!m) return;
    const at = caret(m.block, m.offset);
    this.change([{ op: 'text', at: m.block, from: m.offset, to: m.offset + 1, runs: [] }], { before: caret(m.block, m.offset + 1), after: at });
    if (e.detail.back) void this.drawn().then(() => (this.text.sel = at));
  };
  private renderNotes() {
    const notes = noteMarks(this.doc.blocks).map((m) => m.fn);
    if (!notes.length) return nothing;
    return html`<section class="write-notes" role="doc-endnotes" aria-label=${t('common-footnotes')}>
      <hr />
      <to-notes class="write-notes-list" backs .notes=${notes} @note-change=${this.onNoteChange} @note-back=${this.onNoteBack} @note-remove=${this.onNoteRemove}></to-notes>
    </section>`;
  }

  /* ---------- drawing ---------- */

  /** The bar. Commands for words get the <to-text> as their context. */
  private renderBar(): TemplateResult {
    return html`<to-bar class="write-bar">${cmdBar([
      [COMMANDS, this],
      [TEXT_COMMANDS, this.text ?? null],
    ])}${this.undoTools()}</to-bar>`;
  }

  render() {
    const paper = paperOf(this.doc);
    const look = lookOf(this.doc);
    const words = wordCount(this.doc);
    const key = (this.barDrawn = this.barKey());
    return html`${this.readOnly ? nothing : guard([key], () => this.renderBar())}
      <div class="write-page" data-paper=${paper} data-look=${look.id}>
        ${this.renderFields()}
        <to-text class="write-text" shape="doc" notes .blocks=${this.doc.blocks} .card=${this.card} label=${t('common-document')} placeholder=${t('write-here')} @text-ops=${this.onOps} @text-select=${this.onSelect} @text-embed=${this.onCardTap} @text-note=${this.onNote}></to-text>
        ${this.renderNotes()}
      </div>
      <div class="write-foot"><span>${t('write-n-words', { n: words })}</span><span>${PAPERS[paper].name}</span></div>
      <to-context class="write-cardbar" .label=${t('write-this-card')} .items=${(this.cardAt >= 0 ? contextOf(CARD, this) : []) as ContextEntry[]}></to-context>`;
  }
  protected updated(changed: PropertyValues) {
    super.updated(changed);
    // The text draws the cards, and their blocks have not changed, so ask it to draw them again.
    if (changed.has('describing') && changed.get('describing') !== undefined) this.text?.requestUpdate();
    const bar = this.querySelector<ToContext>('to-context.write-cardbar');
    const card = this.cardAt >= 0 ? this.cardEl(this.cardAt) : null;
    if (bar && card) bar.show(card);
    else bar?.hide();
    // The bar was drawn before the text existed. Draw it again with the text as its context.
    if (this.barKey() !== this.barDrawn) this.requestUpdate();
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToWriteEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-write-editor': ToWriteEditor;
    'to-write-table': ToWriteTable;
  }
}
