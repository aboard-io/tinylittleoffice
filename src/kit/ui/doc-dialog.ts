/**
 * <to-doc-dialog>: a modal that edits a document held in another one, with that document's own app. Done returns the
 * new text, and Cancel nothing. Escape works only while nothing has changed. The host writes the result as one
 * operation, so one undo there takes back the whole visit. Inside the dialog, Mod+Z undoes in the inner editor.
 *
 * - `editDoc({ app, text })` edits a text and resolves to the new text, or null.
 * - `makeDoc(app)` makes a new document and resolves to the fence that holds it, or null.
 * - `editFence(fence)` edits a fence's document and resolves to the new fence, or null when unchanged.
 * - `editTable(table)` edits a table block in the Spreadsheet, with Rows and Columns fields, and resolves to the
 *   block, or null.
 */
import { LitElement, html, nothing } from 'lit';
import { COL_NAMES, IMAGE_LANG, MAX_COLS, ROWS, parse, write, type Block, type TableBlock } from '../../doc/index.ts';
import { coarse } from '../core/commands.ts';
import { lookup, type AppDef, type Editor } from '../core/app.ts';
import { icon, UI } from '../draw/icons.ts';
import { LOCKED_LANG, setOpened } from '../share/locked.ts';
import { openPlaced } from './locked-doc.ts';
import { pack } from '../share/crypt.ts';
import { routeHash } from '../core/route.ts';
import { t } from '../core/i18n.ts';

let n = 0;

/** A copy of the table with this many rows and columns. They are added or removed at the end. */
export function resizeTable(table: TableBlock, rows: number, cols: number): TableBlock {
  const c = Math.max(1, Math.min(MAX_COLS, cols));
  const r = Math.max(0, Math.min(ROWS, rows));
  const colsOut = table.cols.slice(0, c);
  while (colsOut.length < c) colsOut.push({ name: `Col${COL_NAMES[colsOut.length]}`, type: 'text' });
  const fit = (row: string[]) => Array.from({ length: c }, (_, i) => row[i] ?? '');
  const rowsOut = table.rows.slice(0, r).map(fit);
  while (rowsOut.length < r) rowsOut.push(fit([]));
  return { ...table, cols: colsOut, rows: rowsOut };
}
/** A new table: three unnamed columns and three blank rows. */
export const newTable = (): TableBlock => resizeTable({ k: 'table', cols: [], rows: [] }, 3, 3);
/** The first table in a document's text. */
const tableIn = (text: string): TableBlock | null => (parse(text).blocks.find((b) => b.k === 'table') as TableBlock | undefined) ?? null;

export class ToDocDialog extends LitElement {
  static properties = { heading: {}, sizing: { type: Boolean }, rows: { state: true }, cols: { state: true } };
  declare heading: string;
  /** Whether to show the Rows and Columns fields. */
  declare sizing: boolean;
  declare rows: number;
  declare cols: number;
  readonly uid = `to-doc-dialog-${++n}`;
  /** The document's text now, and as it was given. */
  text = '';
  private start = '';
  private done: ((text: string | null) => void) | null = null;

  constructor() {
    super();
    this.heading = '';
    this.sizing = false;
    this.rows = 0;
    this.cols = 0;
  }
  createRenderRoot() {
    return this;
  }
  get dialog(): HTMLDialogElement {
    return this.querySelector('dialog')!;
  }
  /** The editor inside the dialog. */
  get editor(): Editor | null {
    return this.querySelector<Editor>('.to-doc-dialog-body > *');
  }

  /** Opens the app's editor on `text`. Resolves with the new text on Done, or null on Cancel. */
  async open(def: AppDef, text: string): Promise<string | null> {
    this.text = this.start = text;
    this.heading ||= def.name;
    this.measure();
    await this.updateComplete;
    const { tag } = await def.editor();
    // The page went away while the editor loaded: a dialog out of the document cannot open.
    if (!this.isConnected) return null;
    const ed = document.createElement(tag) as Editor;
    ed.value = text;
    ed.addEventListener('docchange', this.onChange);
    this.querySelector('.to-doc-dialog-body')!.replaceChildren(ed);
    this.dialog.showModal();
    // Without this the dialog would focus its first field (Rows).
    this.querySelector<HTMLElement>('.to-doc-dialog-body')!.focus({ preventScroll: true });
    if (!coarse()) void (ed as Editor & { updateComplete?: Promise<unknown> }).updateComplete?.then(() => ed.isConnected && ed.focusFirst?.());
    return new Promise((done) => (this.done = done));
  }
  /** Closes the dialog. The Spreadsheet drops blank rows at the end, so a table is padded to the size asked for. */
  finish(ok: boolean) {
    let out: string | null = ok ? this.text : null;
    if (ok && this.sizing) {
      const tb = tableIn(this.text);
      if (tb) out = write({ head: {}, blocks: [resizeTable(tb, Math.max(this.rows, tb.rows.length), tb.cols.length)] });
    }
    const done = this.done;
    this.done = null;
    if (this.dialog.open) this.dialog.close();
    done?.(out);
  }
  /** Reads the table's size from the text. Blank rows that were asked for still count. */
  private measure() {
    const tb = this.sizing ? tableIn(this.text) : null;
    if (!tb) return;
    this.rows = Math.max(this.rows, tb.rows.length);
    this.cols = tb.cols.length;
  }
  private onChange = (e: Event) => {
    e.stopPropagation();
    this.text = (e as CustomEvent<string>).detail;
    this.measure();
  };
  /** Sets the table to the size in the Rows and Columns fields. */
  private resize(rows: number, cols: number) {
    const tb = tableIn(this.text);
    if (!tb || !Number.isFinite(rows) || !Number.isFinite(cols)) return;
    const next = resizeTable(tb, rows, cols);
    this.rows = next.rows.length;
    this.cols = next.cols.length;
    this.text = write({ head: {}, blocks: [next] });
    const ed = this.editor;
    if (ed) ed.value = this.text;
  }
  /** Undo and redo go to the inner editor, except from one of the kit's own fields or a popover. */
  private onKey = (e: KeyboardEvent) => {
    const at = e.target as Element;
    if (e.key === 'Escape') {
      // Escape in a dialog of the editor inside closes only that one.
      if (at.closest('dialog') !== this.dialog) return;
      // Escape closes the dialog only while nothing has changed and the editor did not use the key.
      if (!e.defaultPrevented && this.text === this.start) this.finish(false);
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing) return;
    const ed = this.editor;
    if (!ed || !ed.contains(at) || at.closest('[popover], to-link-pop') || at.closest('dialog') !== this.dialog || at.matches('input[class*="to-"], textarea[class*="to-"]')) return;
    const k = e.key.toLowerCase();
    const which = k === 'z' && !e.shiftKey ? 'docundo' : (k === 'z' && e.shiftKey) || k === 'y' ? 'docredo' : '';
    if (!which) return;
    e.preventDefault();
    ed.dispatchEvent(new CustomEvent(which, { cancelable: true, bubbles: true }));
  };
  render() {
    const num = (label: string, value: number, max: number, set: (v: number) => void) =>
      html`<label class="to-doc-dialog-size"><span>${label}</span><input class="to-num" type="number" inputmode="numeric" min="1" max=${max} .value=${String(value)} @change=${(e: Event) => set(Math.round(Number((e.target as HTMLInputElement).value)))} /></label>`;
    return html`<dialog class="to-doc-dialog" aria-labelledby=${this.uid} @cancel=${(e: Event) => e.preventDefault()} @keydown=${this.onKey}>
      <header class="to-doc-dialog-head">
        <h2 id=${this.uid}>${this.heading}</h2>
        ${this.sizing ? html`<div class="to-doc-dialog-sizes" role="group" aria-label=${t('common-size')}>${num(t('doc-rows'), this.rows, ROWS, (v) => this.resize(v, this.cols))}<span aria-hidden="true">×</span>${num(t('common-columns'), this.cols, MAX_COLS, (v) => this.resize(this.rows, v))}</div>` : nothing}
        <span class="to-doc-dialog-gap"></span>
        <button type="button" class="to-btn to-doc-dialog-cancel" @click=${() => this.finish(false)}>${t('common-cancel')}</button>
        <button type="button" class="to-btn primary to-doc-dialog-done" @click=${() => this.finish(true)}>${icon(UI.check, 16)}<span>${t('common-done')}</span></button>
      </header>
      <div class="to-doc-dialog-body" tabindex="-1"></div>
    </dialog>`;
  }
}
if (!customElements.get('to-doc-dialog')) customElements.define('to-doc-dialog', ToDocDialog);

declare global {
  interface HTMLElementTagNameMap {
    'to-doc-dialog': ToDocDialog;
  }
}

/**
 * Edits a document of an app in the dialog. Resolves to its text, or null on Cancel or for an unknown app. The dialog
 * is added to `into`, for a page whose theme is not on the body.
 */
export async function editDoc(o: { app: string; text: string; heading?: string; sizing?: boolean; into?: Element }): Promise<string | null> {
  const def = lookup.appOf(o.app);
  // These are not edited here. A QR code has no editor (kit/draw/qr-picture.ts), and an image's words are edited in
  // place (kit/draw/image-picture.ts).
  if (!def || o.app === 'qr' || o.app === IMAGE_LANG || o.app === LOCKED_LANG) return null;
  const d = document.createElement('to-doc-dialog');
  d.heading = o.heading ?? '';
  d.sizing = !!o.sizing;
  (o.into ?? document.body).append(d);
  try {
    return await d.open(def, o.text);
  } finally {
    d.remove();
  }
}

/** Edits a table block in the Spreadsheet, in the dialog. Resolves to the block, or null on Cancel. */
export async function editTable(table: TableBlock, into?: Element): Promise<TableBlock | null> {
  const out = await editDoc({ app: 'sheet', text: write({ head: {}, blocks: [table] }), heading: t('common-table'), sizing: true, into });
  return out === null ? null : (tableIn(out) ?? table);
}

type Fence = Extract<Block, { k: 'fence' }>;
/** A fence's body as a document's text, which ends in a newline. The fence does not hold that newline. */
const asText = (body: string) => (body && !body.endsWith('\n') ? `${body}\n` : body);
const asBody = (text: string) => text.replace(/\n$/, '');

/** Makes a document of an app in the dialog. Resolves to the fence that holds it, or null on Cancel. */
export async function makeDoc(app: string): Promise<Fence | null> {
  const def = lookup.appOf(app);
  const out = def ? await editDoc({ app, text: def.blank() }) : null;
  return out === null ? null : { k: 'fence', lang: app, body: asBody(out) };
}
/** Edits a fence's document in the dialog. Resolves to the new fence, or null on Cancel or when nothing changed. */
export async function editFence(fence: Fence): Promise<Fence | null> {
  if (fence.lang === LOCKED_LANG) return editLocked(fence);
  const out = await editDoc({ app: fence.lang, text: asText(fence.body) });
  const body = out === null ? fence.body : asBody(out);
  return body === fence.body ? null : { ...fence, body };
}

/** Asks for a locked document's password, edits it, and seals it again under the same password. Null when it is not opened or not changed. */
async function editLocked(fence: Fence): Promise<Fence | null> {
  const o = await openPlaced(fence.body);
  if (!o) return null;
  const out = await editDoc({ app: o.app, text: o.text });
  if (out === null || out === o.text) return null;
  const payload = await pack(out, o.locker);
  setOpened(payload, out);
  return { ...fence, body: routeHash(o.app, payload) };
}
