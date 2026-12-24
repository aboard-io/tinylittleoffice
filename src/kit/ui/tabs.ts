/**
 * <to-tabs>: a row of a page's views, one of them current (docs/library.md, The kit's small pieces). It is a <nav> of
 * links and not an ARIA tab list, because each view has its own address. A tab without `href` is a button.
 *
 * - `tabs` are `{ value, label, href?, count?, icon? }`. `value` is the current one. `label` names the row for a
 *   screen reader.
 * - A click shows the tab as current and fires `tabpick` (bubbling, cancelable), `{ value, tab }`. A page with its
 *   own router prevents it.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { icon, type IconNode } from '../draw/icons.ts';

/** One tab: its value, its words, its address, a count and an icon. */
export interface Tab {
  value: string;
  label: string;
  href?: string;
  count?: number;
  icon?: IconNode;
}

export class ToTabs extends LitElement {
  static properties = {
    tabs: { attribute: false },
    value: {},
    label: {},
  };
  declare tabs: Tab[];
  declare value: string;
  /** The row's name for a screen reader. */
  declare label: string;

  constructor() {
    super();
    this.tabs = [];
    this.value = '';
    this.label = '';
  }
  createRenderRoot() {
    return this;
  }
  private tab(tab: Tab): TemplateResult {
    const current = tab.value === this.value;
    const tell = (e: Event) => {
      const go = this.dispatchEvent(new CustomEvent<{ value: string; tab: Tab }>('tabpick', { detail: { value: tab.value, tab }, bubbles: true, composed: true, cancelable: true }));
      if (!go) e.preventDefault();
      this.value = tab.value;
    };
    const inner = html`${tab.icon ? icon(tab.icon, 16) : nothing}<span class="to-tab-words">${tab.label}</span>${tab.count === undefined ? nothing : html`<span class="to-tab-count">${tab.count}</span>`}`;
    return html`<li>
      ${
        tab.href
          ? html`<a class="to-tab" href=${tab.href} aria-current=${current ? 'page' : nothing} @click=${tell}>${inner}</a>`
          : html`<button type="button" class="to-tab" aria-current=${current ? 'true' : nothing} @click=${tell}>${inner}</button>`
      }
    </li>`;
  }
  render() {
    return html`<nav class="to-tabs" aria-label=${this.label || nothing}>
      <ul class="to-tabs-list">
        ${this.tabs.map((tab) => this.tab(tab))}
      </ul>
    </nav>`;
  }
}
if (!customElements.get('to-tabs')) customElements.define('to-tabs', ToTabs);

declare global {
  interface HTMLElementTagNameMap {
    'to-tabs': ToTabs;
  }
}
