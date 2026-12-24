/**
 * <to-header>: a page header for a host's page (docs/library.md, A page's header), with breadcrumbs, a title, and
 * slots for search and actions. On a narrow page the search has a row of its own.
 *
 * - `heading` is the title and `level` its heading level (1). With `editable` it is a field: Enter or leaving it
 *   fires `titlechange`, `{ title }`, and Escape restores the old title. If the page sets `heading` while the field
 *   has the focus, the field takes the new title and does not report the old text.
 * - A long title wraps to two lines. An editable one has a single line and shrinks to three quarters of its size
 *   instead.
 * - `crumbs` are `{ label, href? }`, from the top. Each is a link, or a button without `href`. Either fires
 *   `crumbpick` (cancelable), `{ index, crumb }`.
 * - Slots (kit/ui/slots.ts): `start` before the title, `search`, and `actions` at the end.
 */
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { t } from '../core/i18n.ts';
import { Slots } from './slots.ts';

/** One breadcrumb: its words, and its address when it is a link. */
export interface Crumb {
  label: string;
  href?: string;
}

export class ToHeader extends LitElement {
  static properties = {
    heading: {},
    editable: { type: Boolean },
    level: { type: Number },
    crumbs: { attribute: false },
  };
  declare heading: string;
  declare editable: boolean;
  declare level: number;
  declare crumbs: Crumb[];
  private slots = new Slots(this);
  /** The title when the field took the focus, which Escape restores. */
  private was = '';
  /** The title the field last held or saved. If `heading` differs from it, the page has set a new one. */
  private took = '';
  private sized: ResizeObserver | null = null;

  constructor() {
    super();
    this.heading = '';
    this.editable = false;
    this.level = 1;
    this.crumbs = [];
  }
  createRenderRoot() {
    this.slots.take();
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.sized = new ResizeObserver(() => this.fit());
    this.sized.observe(this);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.sized?.disconnect();
    this.sized = null;
  }
  protected updated(changed: PropertyValues<this>) {
    // The page set a title while the field had the focus, so the field takes it.
    const field = this.field;
    if (changed.has('heading') && field && document.activeElement === field && this.heading !== this.took) {
      field.value = this.heading;
      this.took = this.was = this.heading;
    }
    this.fit();
  }
  /** Shrinks an editable title that does not fit, down to three quarters of its size. */
  private fit() {
    const field = this.field;
    const title = this.querySelector<HTMLElement>('.to-ph-title');
    if (!field || !title) return;
    title.style.removeProperty('--to-ph-k');
    const room = field.clientWidth - 8;
    const need = field.scrollWidth - 8;
    if (room > 0 && need > room) title.style.setProperty('--to-ph-k', String(Math.max(0.75, Math.floor((room / need) * 100) / 100)));
  }
  /** The title's field, when it is editable. */
  get field(): HTMLInputElement | null {
    return this.querySelector<HTMLInputElement>('.to-ph-title input');
  }
  /** Fires `titlechange` when the title changed and is not empty. Otherwise the field shows the old title again. */
  private keep(field: HTMLInputElement) {
    // The page set a new title before the update drew it, so the text in the field belongs to the old one.
    if (this.heading !== this.took) {
      field.value = this.took = this.was = this.heading;
      return;
    }
    const title = field.value.trim();
    if (title && title !== this.heading) {
      this.took = title;
      this.heading = title;
      this.dispatchEvent(new CustomEvent('titlechange', { detail: { title }, bubbles: true, composed: true }));
    } else field.value = this.heading;
  }
  private onKey = (e: KeyboardEvent) => {
    const field = e.currentTarget as HTMLInputElement;
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      this.keep(field);
      this.was = this.heading;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      field.value = this.was;
      field.blur();
    }
  };
  private crumb(c: Crumb, index: number): TemplateResult {
    const tell = (e: Event) => {
      const go = this.dispatchEvent(new CustomEvent('crumbpick', { detail: { index, crumb: c }, bubbles: true, composed: true, cancelable: true }));
      if (!go) e.preventDefault();
    };
    return html`<li>${c.href ? html`<a href=${c.href} @click=${tell}>${c.label}</a>` : html`<button type="button" @click=${tell}>${c.label}</button>`}</li>`;
  }
  render() {
    const level = Math.min(6, Math.max(1, this.level || 1));
    const title = this.editable
      ? html`<input
          .value=${live(this.heading)}
          size=${Math.max(8, [...this.heading].length + 1)}
          aria-label=${t('common-title')}
          @focus=${() => (this.was = this.took = this.heading)}
          @input=${() => this.fit()}
          @keydown=${this.onKey}
          @blur=${(e: FocusEvent) => this.keep(e.currentTarget as HTMLInputElement)}
        />`
      : html`<span class="to-ph-words">${this.heading}</span>`;
    return html`<header class="to-ph">
      <div class="to-ph-main">
        ${this.slots.get('start')}
        <div class="to-ph-titles">
          ${this.crumbs.length ? html`<nav aria-label=${t('header-breadcrumbs')}><ol class="to-ph-crumbs">${this.crumbs.map((c, i) => this.crumb(c, i))}</ol></nav>` : nothing}
          <div class="to-ph-title" role="heading" aria-level=${level}>${title}</div>
        </div>
      </div>
      <div class="to-ph-search">${this.slots.get('search')}</div>
      <div class="to-ph-actions">${this.slots.get('actions')}</div>
    </header>`;
  }
}
customElements.define('to-header', ToHeader);
