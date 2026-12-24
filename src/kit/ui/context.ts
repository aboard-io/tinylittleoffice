/**
 * <to-context>: a small bar of buttons beside the selection (a shape, some rows, some words). It is a manual popover
 * under its anchor, or above when there is no room below. It stays inside the visual viewport and follows the anchor
 * as the page scrolls. A host sets `items` and calls show(anchor) and hide(). The anchor is an element or a function
 * that returns a rect. Its buttons do not take the focus, so the editor keeps its selection and a phone keeps its
 * keyboard.
 *
 * On a phone (a coarse pointer) it is `docked`: a row at the foot of the column that replaces the app's bar while it
 * is up (`data-context-row` on the root; page.css). iOS draws its selection callout over whatever is near the words,
 * and a page cannot stop it over editable text.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { tool } from './bar.ts';
import { coarse } from '../core/commands.ts';
import type { IconNode } from '../draw/icons.ts';
import { room } from './scroll.ts';

export interface ContextItem {
  label: string;
  icon?: IconNode;
  /** A color, shown as a dot instead of the icon. */
  swatch?: string;
  /** Words shown instead of an icon ("S", "M", "L"). */
  text?: string;
  /** If set, the button is a toggle and has aria-pressed. */
  pressed?: boolean;
  disabled?: boolean;
  /** The keys to show in the tooltip: "Mod+D". */
  keys?: string;
  does(): void;
}
/** A gap between groups. */
export const SEP = '|';
export type ContextEntry = ContextItem | typeof SEP;

type Anchor = HTMLElement | (() => DOMRect | null);
/** The bars docked now. The app's bar is hidden while there is one. */
const docked = new Set<object>();
const GAP = 6;

export class ToContext extends LitElement {
  static properties = { items: { attribute: false }, label: {}, hint: {} };
  declare items: ContextEntry[];
  declare label: string;
  /** A line under the buttons, such as why Paste was refused. Cleared when the bar hides. */
  declare hint: string;
  /** Whether its items only read. Such a bar also shows in a read-only editor (Comment, in kit/text/text.ts). */
  reads = false;
  private anchor: Anchor | null = null;
  private side: 'below' | 'above' = 'below';
  private soon = 0;

  constructor() {
    super();
    this.items = [];
    this.label = '';
    this.hint = '';
  }
  createRenderRoot() {
    return this;
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.unwatch();
    this.dock(false);
  }
  private get pop(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .to-context');
  }
  get isOpen(): boolean {
    return !!this.pop?.matches(':popover-open');
  }

  /** Shows the bar beside the anchor, or moves it to a new one. */
  show(anchor: Anchor, side: 'below' | 'above' = 'below') {
    if (this.closest('[readonly]') && !this.reads) return;
    this.anchor = anchor;
    this.side = side;
    void this.updateComplete.then(() => {
      const pop = this.pop;
      if (!pop || !this.isConnected) return;
      if (!pop.matches(':popover-open')) {
        try {
          pop.showPopover();
        } catch {
          return;
        }
        this.watch();
      }
      this.refresh();
    });
  }
  hide() {
    this.anchor = null;
    this.hint = '';
    this.unwatch();
    this.dock(false);
    const pop = this.pop;
    if (pop?.matches(':popover-open')) pop.hidePopover();
  }
  /** Sets the root attribute that hides the app's bar (page.css). */
  private dock(on: boolean) {
    this.pop?.toggleAttribute('data-docked', on);
    if (on) docked.add(this);
    else docked.delete(this);
    document.documentElement.toggleAttribute('data-context-row', docked.size > 0);
  }
  /** Moves the bar to where the anchor is now. */
  refresh = () => {
    const pop = this.pop;
    const a = this.anchor;
    if (!pop || !a || !pop.matches(':popover-open')) return;
    const rect = typeof a === 'function' ? a() : a.isConnected ? a.getBoundingClientRect() : null;
    if (!rect) return void this.hide();
    const box = room();
    const [top0, left0, vw, vh] = [box.top, box.left, box.right - box.left, box.bottom - box.top];
    if (coarse()) {
      // Docked at the foot of the column, wherever the anchor is.
      this.dock(true);
      pop.style.left = `${Math.round(left0)}px`;
      pop.style.width = `${Math.round(vw)}px`;
      pop.style.top = `${Math.round(top0 + vh - pop.getBoundingClientRect().height)}px`;
      return;
    }
    this.dock(false);
    pop.style.width = '';
    const r = pop.getBoundingClientRect();
    const above = rect.top - GAP - r.height;
    let top = rect.bottom + GAP;
    if (this.side === 'above' && above >= top0) top = above;
    else if (top + r.height > top0 + vh - GAP && above >= top0) top = above;
    top = Math.max(top0 + GAP, Math.min(top, top0 + vh - r.height - GAP));
    const left = Math.max(left0 + GAP, Math.min(rect.left + rect.width / 2 - r.width / 2, left0 + vw - r.width - GAP));
    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  };
  private refreshSoon = () => {
    if (this.soon) return;
    this.soon = requestAnimationFrame(() => {
      this.soon = 0;
      this.refresh();
    });
  };
  private watch() {
    document.addEventListener('scroll', this.refreshSoon, { capture: true, passive: true });
    window.addEventListener('resize', this.refreshSoon);
    window.visualViewport?.addEventListener('resize', this.refreshSoon);
    window.visualViewport?.addEventListener('scroll', this.refreshSoon);
  }
  private unwatch() {
    document.removeEventListener('scroll', this.refreshSoon, { capture: true });
    window.removeEventListener('resize', this.refreshSoon);
    window.visualViewport?.removeEventListener('resize', this.refreshSoon);
    window.visualViewport?.removeEventListener('scroll', this.refreshSoon);
    if (this.soon) cancelAnimationFrame(this.soon);
    this.soon = 0;
  }
  protected updated() {
    if (this.isOpen) this.refreshSoon();
  }

  private renderItem(it: ContextEntry): TemplateResult {
    if (it === SEP) return html`<span class="to-context-sep" role="separator"></span>`;
    if (it.swatch !== undefined)
      return html`<button type="button" class="to-btn to-tool to-context-swatch" ?disabled=${it.disabled} aria-label=${it.label} title=${it.label} aria-pressed=${it.pressed === undefined ? nothing : String(it.pressed)} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => it.does()}><span class="to-swatch" style="--swatch:${it.swatch}" aria-hidden="true"></span></button>`;
    if (it.text !== undefined)
      return html`<button type="button" class="to-btn to-tool to-context-text" ?disabled=${it.disabled} aria-label=${it.label} title=${it.label} aria-pressed=${it.pressed === undefined ? nothing : String(it.pressed)} @mousedown=${(e: Event) => e.preventDefault()} @click=${() => it.does()}>${it.text}</button>`;
    return tool({ label: it.label, icon: it.icon, pressed: it.pressed, disabled: it.disabled, keys: it.keys, keep: true, does: () => it.does() });
  }
  render() {
    return html`<div class="to-context" popover="manual" role="toolbar" aria-label=${this.label || nothing}>${this.items.map((it) => this.renderItem(it))}${this.hint ? html`<p class="to-context-hint" role="status">${this.hint}</p>` : nothing}</div>`;
  }
}
if (!customElements.get('to-context')) customElements.define('to-context', ToContext);

declare global {
  interface HTMLElementTagNameMap {
    'to-context': ToContext;
  }
}
