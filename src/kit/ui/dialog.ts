/**
 * <to-dialog>: a modal <dialog> with a heading and a close button. Set `body` to a template and call show(). The body
 * is drawn only while it is open. Escape or a click on the backdrop closes it, and the focus returns to where it was.
 * `describedby` is the ids of elements in the body that a screen reader reads after the heading.
 *
 * Only one modal is open at a time. A dialog that opens another closes first and reopens as it was (handOver). A menu
 * that opens a dialog closes first and does not reopen (handBack).
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';

let n = 0;

/**
 * Returns the focus to `from` when a dialog closes. If `from` was in a menu that has closed, the focus goes to the
 * menu's button, and if it cannot be focused, to the document's column.
 */
export function focusBack(from: HTMLElement | null) {
  const menu = from?.closest('[popover]:not(:popover-open)')?.closest('to-menu')?.querySelector<HTMLElement>(':scope > button');
  const to = menu ?? from;
  if (to?.isConnected) to.focus({ preventScroll: true });
  const at = document.activeElement;
  if (!at || at === document.body || at.closest('dialog:not([open])')) document.querySelector<HTMLElement>('main.to-main')?.focus({ preventScroll: true });
}

/**
 * Closes a menu, focuses `back` (the button that opened the menu) and opens a dialog. A dialog returns the focus to
 * what had it when it opened, which is then `back`.
 */
export function handBack(close: () => void, back: HTMLElement | null, open: () => unknown) {
  close();
  if (back?.isConnected) back.focus({ preventScroll: true });
  return open();
}

export class ToDialog extends LitElement {
  static properties = { heading: {}, describedby: {}, body: { attribute: false }, open: { state: true } };
  declare heading: string;
  declare describedby: string;
  declare body: TemplateResult | typeof nothing;
  declare open: boolean;
  readonly uid = `to-dialog-${++n}`;

  constructor() {
    super();
    this.heading = '';
    this.describedby = '';
    this.body = nothing;
    this.open = false;
  }
  createRenderRoot() {
    return this;
  }
  get dialog(): HTMLDialogElement {
    return this.querySelector('dialog')!;
  }
  /** What had the focus when the dialog opened. */
  private from: HTMLElement | null = null;
  /** Set while the dialog is closed for another one (handOver). Its body, its scroll position and its `from` are kept, and it does not fire to-close. */
  private aside: { back: HTMLElement } | null = null;
  async show() {
    if (this.closest('[readonly]')) return;
    if (!this.dialog?.open && !this.aside) this.from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const aside = this.aside;
    this.aside = null;
    this.open = true;
    await this.updateComplete;
    if (!this.dialog.open) this.dialog.showModal();
    if (aside?.back.isConnected) aside.back.focus({ preventScroll: true });
  }
  /**
   * Closes this dialog, opens `next`, and reopens this one when `next` closes. The body is not drawn again, so what
   * was typed, chosen and scrolled stays. The focus returns to `back`, the control in this dialog that opened `next`.
   */
  async handOver(next: ToDialog, back: HTMLElement) {
    this.aside = { back };
    this.dialog.close();
    next.addEventListener('to-close', () => void (this.isConnected && this.aside && this.show()), { once: true });
    await next.show();
  }
  close() {
    if (this.dialog?.open) this.dialog.close();
  }
  private onClose = () => {
    // The close event fires a moment after close(), and the dialog may have been shown again by then.
    if (this.dialog.open || this.aside) return;
    this.open = false;
    // The browser returns the focus itself, except to a frame whose page had it.
    const at = document.activeElement;
    const from = this.from;
    this.from = null;
    if (!at || at === document.body || this.contains(at)) focusBack(from);
    this.dispatchEvent(new Event('to-close'));
  };
  render() {
    return html`<dialog class="to-dialog" aria-labelledby=${this.uid} aria-describedby=${this.describedby || nothing} @close=${this.onClose} @click=${(e: Event) => e.target === this.dialog && this.close()}>
      <div class="to-dialog-inner">
        <header class="to-dialog-head"><h2 id=${this.uid}>${this.heading}</h2><button type="button" class="to-btn to-tool" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.close()}>${icon(UI.close)}</button></header>
        <div class="to-dialog-body">${this.open ? this.body : nothing}</div>
      </div>
    </dialog>`;
  }
}
customElements.define('to-dialog', ToDialog);
