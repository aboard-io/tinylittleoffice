/**
 * <to-field>: one value of a host's record, edited where it is shown (docs/library.md, The kit's small pieces). It
 * reads as text, or as a link with `href`. A click on the text, or on the pencil beside a link, opens a field of its
 * `type`. Enter or leaving keeps the edit and Escape drops it. Text that the type cannot parse is not kept.
 *
 * - A record is chosen, not typed: the field searches the host's records with `search(q, signal)`
 *   (kit/ui/record-pick.ts). Emptying it and pressing Enter means none, and leaving drops the edit.
 * - An edit shows at once and fires `fieldchange` (cancelable), `{ value, before, wait }`. The old value returns if
 *   the page prevents the event, or if the promise given to `wait` rejects or resolves to false. Otherwise the edit
 *   shows until the page sets `value` again.
 * - `options` is for an enum, `currency` and `decimals` for money, and `multiline` for text of several lines.
 *   `placeholder` shows when it is empty. `readonly` allows no edits. Values are formatted like a table's cells
 *   (kit/ui/table-model.ts `cellWords`).
 * - A record's `value` is `{ id, label, href? }` or an id. Its change has the id as `value` and the record as
 *   `record`.
 */
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { RecordPicking } from './record-pick.ts';
import { type MenuItem, type ToMenu } from './menu.ts';
import './menu.ts';
import { cellWords, inputOf, parseInput, recordOf, sameValue, type EnumOption, type RecordOption, type RecordSearch, type RecordValue, type TableColumn, type TableRow } from './table-model.ts';

/** How a field is shown and edited. */
export type FieldType = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'enum' | 'email' | 'url' | 'tel' | 'record';

/** The detail of "fieldchange" (cancelable): an edit that the page keeps or refuses. */
export interface FieldChange {
  /** The new value: text, a number, a day ("2027-03-01"), a date and time, an option's value or a record's id. Null for empty. */
  value: unknown;
  before: unknown;
  /** For a record, the one chosen, or null when the field was emptied. */
  record?: RecordValue | null;
  /** Pass a promise when the answer comes later. The old value returns if it rejects or resolves to false. */
  wait(answer: Promise<unknown>): void;
}

const KEPT_NONE = Symbol('none');
let n = 0;

export class ToField extends LitElement {
  static properties = {
    value: { attribute: false },
    type: {},
    label: {},
    placeholder: {},
    href: {},
    options: { attribute: false },
    currency: {},
    decimals: { type: Number },
    multiline: { type: Boolean },
    search: { attribute: false },
    readonly: { type: Boolean, reflect: true },
    editing: { state: true },
    choosing: { state: true },
  };
  declare value: unknown;
  declare type: FieldType;
  declare label: string;
  declare placeholder: string;
  declare href: string;
  declare options: EnumOption[];
  declare currency: string;
  declare decimals: number | undefined;
  declare multiline: boolean;
  /** Finds the host's records for the words typed. */
  declare search: RecordSearch | undefined;
  declare readonly: boolean;
  /** Whether the field is open. */
  declare editing: boolean;
  /** Whether an enum's menu is open. The menu is drawn only then, so its items are not part of the element's text. */
  declare choosing: boolean;
  readonly uid = `to-field-${++n}`;
  /** An edit that shows until the page sets `value` again. */
  private kept: unknown = KEPT_NONE;
  /** The picker of a record field (kit/ui/record-pick.ts). */
  private picker = new RecordPicking(this);

  constructor() {
    super();
    this.value = null;
    this.type = 'text';
    this.label = '';
    this.placeholder = '';
    this.href = '';
    this.options = [];
    this.currency = '';
    this.decimals = undefined;
    this.multiline = false;
    this.search = undefined;
    this.readonly = false;
    this.editing = false;
    this.choosing = false;
  }
  createRenderRoot() {
    return this;
  }
  protected willUpdate(changed: PropertyValues<this>) {
    if (changed.has('value')) this.kept = KEPT_NONE;
  }
  protected updated() {
    if (this.editing && this.type === 'record') this.picker.place(this.field);
  }

  /** The value shown: the pending edit's, or the page's. */
  get shown(): unknown {
    return this.kept === KEPT_NONE ? this.value : this.kept;
  }
  /** The field while it is open. */
  get field(): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null {
    return this.querySelector('.to-fd-input');
  }
  /** The field as a typed table's column, to share its formatting and parsing. */
  private column(): TableColumn {
    const type = this.type === 'email' || this.type === 'url' || this.type === 'tel' ? 'text' : this.type;
    return { key: 'v', label: this.label, type, options: this.options, currency: this.currency || undefined, decimals: this.decimals, search: this.search };
  }
  private row(): TableRow {
    return { id: 0, v: this.shown };
  }

  /** Opens the field with its text selected, or an enum's menu. */
  async edit() {
    if (this.readonly || this.editing) return;
    if (this.type === 'enum') return this.choose();
    this.editing = true;
    if (this.type === 'record') this.picker.begin(this.search);
    await this.updateComplete;
    const f = this.field;
    f?.focus();
    if (f instanceof HTMLInputElement && (f.type === 'text' || f.type === 'email' || f.type === 'url' || f.type === 'tel')) f.select();
    if (f instanceof HTMLTextAreaElement) f.select();
    // Opens a date's calendar at once, so that one click is enough. The browser allows this only after a click or a
    // key.
    if (f instanceof HTMLInputElement && (f.type === 'date' || f.type === 'datetime-local')) {
      try {
        (f as { showPicker?: () => void }).showPicker?.();
      } catch {
        /* Not allowed here. The calendar opens on the next click or key. */
      }
    }
  }
  /** Opens an enum's options as the kit's menu, with the current one checked. A script can open the browser's dropdown only in some cases. */
  private async choose() {
    this.choosing = true;
    await this.updateComplete;
    const menu = this.querySelector<ToMenu>(':scope > to-menu.to-fd-choice');
    await menu?.updateComplete;
    const anchor = this.querySelector<HTMLElement>('.to-fd-words, .to-fd-edit, .to-fd');
    if (!menu || !anchor) return void (this.choosing = false);
    // Remove the menu when it closes, so its items are not part of the element's text.
    menu.querySelector('[popover]')?.addEventListener('toggle', (e) => (e as ToggleEvent).newState === 'closed' && (this.choosing = false), { once: true });
    menu.openAt(anchor);
  }
  private choiceItems(): MenuItem[] {
    const now = this.shown;
    return this.options.map((o) => ({
      label: o.label ?? String(o.value),
      ...(o.color ? { swatch: o.color } : {}),
      checked: o.value === now,
      does: () => this.commit(o.value),
    }));
  }

  /** Focuses the text once the field closes, or the pencil when the text is a link. */
  private refocus() {
    void this.updateComplete.then(() => this.querySelector<HTMLElement>('.to-fd-words, .to-fd-edit')?.focus());
  }
  /** Closes the field, keeping the edit or not, and returns the focus. */
  private end(keep: boolean, refocus = true) {
    if (!this.editing) return;
    const f = this.field;
    if (keep && f && this.type === 'record') {
      // Keep the current record, or none if the field is empty. Words that found nothing leave the field open.
      const held = this.picker.held;
      if (held) this.commit(held.id, held);
      else if (!f.value.trim()) this.commit(null, null);
      else if (refocus) return;
    } else if (keep && f) {
      const value = parseInput(this.column(), f.value);
      if (value === undefined) {
        // The text does not fit the type. Enter leaves the field open to correct it, and leaving the field drops it.
        if (refocus) return void f.setAttribute('aria-invalid', 'true');
      } else this.commit(value);
    }
    this.editing = false;
    this.picker.end();
    if (refocus) this.refocus();
  }
  /** Shows the edit and fires "fieldchange". For a record, `record` is the one chosen, or null when the field was emptied. */
  private commit(raw: unknown, record?: RecordOption | null) {
    const isRecord = this.type === 'record';
    const value = typeof raw === 'string' && this.type !== 'enum' && !isRecord ? (raw.trim() ? raw.trim() : null) : raw;
    const before = isRecord ? (recordOf(this.column(), this.row())?.id ?? null) : this.shown;
    if (sameValue(value, before)) return;
    const was = this.kept;
    const shown = isRecord ? (record ?? null) : value;
    this.kept = shown;
    // The page refused: show the earlier pending edit, or the page's value.
    const back = () => {
      if (this.kept !== shown) return;
      this.kept = was;
      this.requestUpdate();
    };
    const change: FieldChange = { value, before, ...(isRecord ? { record: record ?? null } : {}), wait: (answer) => void answer.then((ok) => ok === false && back(), back) };
    if (!this.dispatchEvent(new CustomEvent<FieldChange>('fieldchange', { detail: change, bubbles: true, composed: true, cancelable: true }))) back();
    this.requestUpdate();
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (this.type === 'record' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      this.picker.move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && !(this.multiline && e.shiftKey)) {
      e.preventDefault();
      this.end(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.end(false);
    }
  };
  /** Leaving keeps the text, but not a record, which must be chosen. */
  private onBlur = () => this.end(this.type !== 'record', false);
  private onWordsClick = (e: MouseEvent) => {
    if ((e.target as Element).closest('a')) return;
    void this.edit();
  };

  private input(): TemplateResult {
    const start = inputOf(this.column(), this.row());
    const on = { key: this.onKey, blur: this.onBlur, input: (e: Event) => (e.currentTarget as HTMLElement).removeAttribute('aria-invalid') };
    if (this.type === 'record')
      return html`<input
          class="to-fd-input to-fd-pick"
          id="${this.uid}-f"
          type="text"
          role="combobox"
          autocomplete="off"
          spellcheck="false"
          aria-label=${this.label || nothing}
          aria-expanded="true"
          aria-controls="${this.uid}-pick"
          aria-autocomplete="list"
          aria-activedescendant=${this.picker.active(this.uid)}
          placeholder=${t('search-label')}
          .value=${start}
          @input=${(e: Event) => this.picker.type((e.currentTarget as HTMLInputElement).value)}
          @keydown=${on.key}
          @blur=${on.blur}
        />
        ${this.picker.list(this.uid, this.label, (o) => this.commitPicked(o))}`;

    if (this.multiline)
      return html`<textarea class="to-fd-input" id="${this.uid}-f" rows="3" aria-label=${this.label || nothing} .value=${start} @input=${on.input} @keydown=${on.key} @blur=${on.blur}></textarea>`;
    const kind = { date: 'date', datetime: 'datetime-local', email: 'email', url: 'url', tel: 'tel' }[this.type as string] ?? 'text';
    const numeric = this.type === 'number' || this.type === 'money';
    return html`<input
      class="to-fd-input"
      id="${this.uid}-f"
      type=${kind}
      inputmode=${numeric ? 'decimal' : nothing}
      aria-label=${this.label || nothing}
      placeholder=${this.placeholder || nothing}
      .value=${live(start)}
      @input=${on.input}
      @keydown=${on.key}
      @blur=${on.blur}
    />`;
  }
  /** Keeps a record clicked in the picker, closes the field and returns the focus. */
  private commitPicked(o: RecordOption) {
    if (!this.editing) return;
    this.commit(o.id, o);
    this.editing = false;
    this.picker.end();
    this.refocus();
  }
  /** Enter or Space on the text opens the field. */
  private onWordsKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      void this.edit();
    }
  };
  render() {
    if (this.editing) return html`<span class="to-fd to-fd-editing">${this.input()}</span>`;
    const words = cellWords(this.column(), this.row());
    const href = (this.type === 'record' ? recordOf(this.column(), this.row())?.href : undefined) ?? this.href;
    const name = t('field-edit-name', { name: this.label || t('common-edit') });
    // The text is the control: a click, Enter or Space opens the field. A link stays a link, so it has a pencil
    // beside it. A read-only field is only text.
    const shown = words
      ? href
        ? html`<a class="to-fd-link" href=${href}>${words}</a>`
        : html`<span class="to-fd-text ${this.multiline ? 'to-fd-lines' : ''}">${words}</span>`
      : html`<span class="to-fd-empty">${this.placeholder || '–'}</span>`;
    if (this.readonly) return html`<span class="to-fd">${shown}</span>`;
    if (href)
      return html`<span class="to-fd to-fd-can" @click=${this.onWordsClick}>
        ${shown}
        <button type="button" class="to-btn to-tool to-fd-edit" aria-label=${name} title=${t('common-edit')} @click=${(e: Event) => (e.stopPropagation(), void this.edit())}>${icon(UI.pen, 14)}</button>
      </span>`;
    const choice = this.type === 'enum' && this.choosing ? html`<to-menu class="to-fd-choice" buttonless .label=${this.label} .items=${this.choiceItems()}></to-menu>` : nothing;
    return html`<span class="to-fd to-fd-can" @click=${this.onWordsClick}>
        <span class="to-fd-words" role="button" tabindex="0" aria-label=${name} @keydown=${this.onWordsKey}>${shown}</span>
      </span>
      ${choice}`;
  }
}
if (!customElements.get('to-field')) customElements.define('to-field', ToField);

declare global {
  interface HTMLElementTagNameMap {
    'to-field': ToField;
  }
}
