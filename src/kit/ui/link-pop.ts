/**
 * <to-link-pop>: the bubble under a link when the caret is in it, with the address, Open, Edit and Remove. `ask()`
 * opens it with an address field instead. It is a manual popover, placed from the visual viewport so it stays above a
 * phone's keyboard. A tap outside it and outside the editor that holds it hides it.
 *
 * Events: link-set (the address, or '' to remove the link), link-remove, and link-cancel (Escape in the field, so the
 * editor takes the focus back).
 */
import { LitElement, html, nothing } from 'lit';
import { linkable, linkTarget } from '../../doc/index.ts';
import { tool } from './bar.ts';
import { UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { openLink } from './link-guard.ts';
import { room } from './scroll.ts';

const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

export class ToLinkPop extends LitElement {
  static properties = { href: { state: true }, editing: { state: true }, shown: { state: true } };
  declare href: string;
  declare editing: boolean;
  declare shown: boolean;
  private rect: DOMRect | null = null;

  constructor() {
    super();
    this.href = '';
    this.editing = false;
    this.shown = false;
  }
  createRenderRoot() {
    return this;
  }
  get pop(): HTMLElement {
    return this.querySelector<HTMLElement>(':scope > .to-link-pop')!;
  }
  get input(): HTMLInputElement | null {
    return this.querySelector('input');
  }

  /** Shows the bubble for the link the caret is in. */
  show(rect: DOMRect, href: string) {
    this.rect = rect;
    this.href = href;
    this.editing = false;
    void this.reveal();
  }
  /** Shows the address field, to make or change a link. */
  ask(rect: DOMRect, href: string) {
    this.rect = rect;
    this.href = href;
    this.editing = true;
    void this.reveal().then(() => {
      const i = this.input;
      i?.focus({ preventScroll: true });
      i?.select();
    });
  }
  private async reveal() {
    this.shown = true;
    await this.updateComplete;
    const p = this.pop;
    if (POPOVER && !p.matches(':popover-open')) p.showPopover();
    this.place();
    window.visualViewport?.addEventListener('resize', this.place);
    document.addEventListener('pointerdown', this.onOutside, true);
  }
  /** Hides the bubble on a tap elsewhere. A tap on a margin does not change the selection, so selection events are not enough. */
  private onOutside = (e: PointerEvent) => {
    const at = e.target as Node | null;
    const editor = this.parentElement;
    if (at && (this.contains(at) || editor?.contains(at))) return;
    this.hide();
  };
  hide() {
    if (!this.shown) return;
    this.shown = false;
    this.editing = false;
    window.visualViewport?.removeEventListener('resize', this.place);
    document.removeEventListener('pointerdown', this.onOutside, true);
    const p = this.pop;
    if (POPOVER && p?.matches(':popover-open')) p.hidePopover();
  }
  private place = () => {
    const p = this.pop;
    const r = this.rect;
    if (!p || !r || !this.shown) return;
    const box = room();
    const [top0, left0, w, h] = [box.top, box.left, box.right - box.left, box.bottom - box.top];
    // Keep the bubble inside the visual viewport.
    const { width: pw, height: ph } = p.getBoundingClientRect();
    let top = r.bottom + 6;
    if (top + ph > top0 + h && r.top - ph - 6 >= top0) top = r.top - ph - 6;
    p.style.top = `${Math.round(Math.max(top0 + 4, Math.min(top, top0 + h - ph - 4)))}px`;
    p.style.left = `${Math.round(Math.max(left0 + 4, Math.min(r.left, left0 + w - pw - 4)))}px`;
  };
  private set() {
    const raw = (this.input?.value ?? '').trim();
    const href = raw && !/^(https?:|mailto:|tel:|#)/.test(raw) ? (raw.includes('@') ? `mailto:${raw}` : `https://${raw}`) : raw;
    if (href && !linkable(href)) return this.input?.setCustomValidity(t('editor-not-address')) ?? undefined;
    this.hide();
    this.dispatchEvent(new CustomEvent<string>('link-set', { detail: href ? linkTarget(href) : '', bubbles: true }));
  }
  private open() {
    // Asks first, like every link that leaves the site (kit/ui/link-guard.ts).
    openLink(this.href);
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      this.set();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.hide();
      this.dispatchEvent(new CustomEvent('link-cancel', { bubbles: true }));
    }
  };
  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('pointerdown', this.onOutside, true);
  }
  render() {
    const keep = (e: Event) => e.preventDefault();
    const inner = !this.shown
      ? nothing
      : this.editing
        ? html`<input type="url" class="to-link-input" .value=${this.href} placeholder="https://" aria-label=${t('editor-address')} autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" enterkeyhint="done" @keydown=${this.onKey} @input=${() => this.input?.setCustomValidity('')} />
            ${tool({ label: t('editor-set-link'), icon: UI.check, does: () => this.set() })}`
        : html`<a class="to-link-href" href=${this.href} target="_blank" rel="noopener" title=${this.href} @pointerdown=${keep}>${this.href}</a>
            ${tool({ label: t('editor-open-link'), icon: UI.open, keep: true, does: () => this.open() })}
            ${tool({ label: t('editor-change-link'), icon: UI.pen, keys: 'Mod+K', keep: true, does: () => this.ask(this.rect!, this.href) })}
            ${tool({ label: t('editor-remove-link'), icon: UI.unlink, keep: true, does: () => (this.hide(), this.dispatchEvent(new CustomEvent('link-remove', { bubbles: true }))) })}`;
    return html`<div class="to-link-pop" popover=${POPOVER ? 'manual' : nothing} role="dialog" aria-label=${t('common-link')} ?hidden=${!POPOVER && !this.shown}>${inner}</div>`;
  }
}
if (!customElements.get('to-link-pop')) customElements.define('to-link-pop', ToLinkPop);
