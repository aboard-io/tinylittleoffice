/**
 * <to-toast>: shows the messages sent with toast('Link copied') (kit/core/say.ts), long enough to read. A message
 * stays while a pointer or the focus is on it. It can have one button (its action), and Escape in it closes the
 * toast.
 *
 * The visible toast is aria-hidden, and a separate status region is read aloud. A modal dialog makes the page outside
 * it inert, and a region there is not read, so each dialog gets a region of its own. The region is emptied and filled
 * on the next frame, so the same words are read again when they are repeated.
 */
import { LitElement, html, nothing } from 'lit';
import { TOAST, type Action } from '../core/say.ts';

/** How long a message is shown, in ms: 1.5 seconds plus 60ms per character, and at least four seconds. */
const toastTime = (message: string): number => Math.max(4000, 1500 + 60 * message.length);

/** The status region of a dialog, added the first time it is needed. */
function regionIn(d: HTMLDialogElement): HTMLElement {
  let r = d.querySelector<HTMLElement>(':scope > .to-said');
  if (!r) {
    r = document.createElement('div');
    r.className = 'sr-only to-said';
    r.setAttribute('role', 'status');
    d.append(r);
  }
  return r;
}

export class ToToast extends LitElement {
  static properties = { message: { state: true }, action: { state: true } };
  declare message: string;
  /** The action offered beside the words, or null. */
  declare action: Action | null;
  private timer = 0;
  /** The time left while a pointer or the focus holds the toast. Null while it counts down. */
  private left: number | null = null;
  private ends = 0;
  private frame = 0;
  constructor() {
    super();
    this.message = '';
    this.action = null;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    window.addEventListener(TOAST, this.onToast);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener(TOAST, this.onToast);
  }
  /** The page's region and each dialog's. */
  private regions(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('dialog > .to-said'), ...this.querySelectorAll<HTMLElement>('.to-said')];
  }
  private onToast = (e: Event) => this.say((e as CustomEvent<string>).detail, (e as CustomEvent<string> & { action?: Action }).action ?? null);
  /** Shows a message and has it read aloud, with an optional action. */
  say(words: string, action: Action | null = null) {
    this.message = words;
    this.action = action;
    this.left = null;
    for (const r of this.regions()) r.textContent = '';
    cancelAnimationFrame(this.frame);
    // The region is chosen on that frame, because a dialog may have closed right after sending the message.
    this.frame = requestAnimationFrame(() => {
      const modals = [...document.querySelectorAll<HTMLDialogElement>('dialog')].filter((d) => d.matches(':modal'));
      const top = modals[modals.length - 1];
      const region = top ? regionIn(top) : this.querySelector<HTMLElement>('.to-said');
      if (region) region.textContent = words;
    });
    this.count(toastTime(words));
  }
  private count(ms: number) {
    clearTimeout(this.timer);
    this.ends = Date.now() + ms;
    this.timer = window.setTimeout(this.gone, ms);
  }
  private gone = () => {
    clearTimeout(this.timer);
    this.message = '';
    this.action = null;
    for (const r of this.regions()) r.textContent = '';
  };
  private hold = () => {
    if (!this.message || this.left !== null) return;
    clearTimeout(this.timer);
    this.left = Math.max(0, this.ends - Date.now());
  };
  /** Starts the countdown again when neither a pointer nor the focus is on the toast. */
  private go = (e: Event) => {
    const box = e.currentTarget as HTMLElement;
    const held = e instanceof FocusEvent ? box.contains(e.relatedTarget as Node | null) || box.matches(':hover') : box.contains(document.activeElement);
    if (this.left === null || held) return;
    const ms = this.left;
    this.left = null;
    this.count(ms);
  };
  private act = () => {
    const does = this.action?.does;
    this.gone();
    does?.();
  };
  render() {
    const a = this.action;
    return html`<div
        class="to-toast ${this.message ? 'shown' : ''} ${a ? 'act' : ''}"
        aria-hidden=${a ? nothing : 'true'}
        @pointerenter=${this.hold}
        @pointerleave=${this.go}
        @focusin=${this.hold}
        @focusout=${this.go}
        @keydown=${(e: KeyboardEvent) => e.key === 'Escape' && this.gone()}
      >${a ? html`<span aria-hidden="true">${this.message}</span><button type="button" class="to-btn" aria-label=${a.label} @click=${this.act}>${a.label}</button>` : this.message}</div>
      <div class="sr-only to-said" role="status"></div>`;
  }
}
customElements.define('to-toast', ToToast);

let heard = false;
/** Adds a <to-toast> to the page at the first message if it has none. `setup` calls this (kit/core/mount.ts) for a page that is not the site. */
export function toastAnywhere() {
  if (heard || typeof window === 'undefined') return;
  heard = true;
  window.addEventListener(TOAST, (e) => {
    if (document.querySelector('to-toast') || !document.body) return;
    const el = document.createElement('to-toast');
    document.body.append(el);
    // The new element missed the event that caused it, so it is given the message directly.
    el.say((e as CustomEvent<string>).detail, (e as CustomEvent<string> & { action?: Action }).action ?? null);
  });
}

declare global {
  interface HTMLElementTagNameMap {
    'to-toast': ToToast;
  }
}
