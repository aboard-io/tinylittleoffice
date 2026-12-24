/**
 * <to-section>: one section of a host's page (docs/library.md, The kit's small pieces). It draws a heading, a count,
 * and actions beside them. The page's own children stay in the element as the body, under the heading.
 *
 * - `heading` is the name and `level` its heading level (2). `count` is the number after it; null shows none.
 * - `empty` is shown when `count` is 0, or when the section has no child without a `slot`.
 * - A child with `slot="actions"` goes at the end of the heading (kit/ui/slots.ts).
 */
import { LitElement, html, nothing } from 'lit';
import { Slots } from './slots.ts';

let n = 0;

export class ToSection extends LitElement {
  static properties = {
    heading: {},
    count: { type: Number },
    level: { type: Number },
    empty: {},
  };
  declare heading: string;
  declare count: number | null;
  declare level: number;
  declare empty: string;
  readonly uid = `to-section-${++n}`;
  private slots = new Slots(this);
  private watch: MutationObserver | null = null;
  /** Whether the body had a child when it was last drawn. */
  private had = false;

  constructor() {
    super();
    this.heading = '';
    this.count = null;
    this.level = 2;
    this.empty = '';
  }
  createRenderRoot() {
    this.slots.take();
    // Draws the heading before the page's children, which are the body.
    this.renderOptions.renderBefore ??= this.firstChild;
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.setAttribute('role', 'region');
    this.setAttribute('aria-labelledby', `${this.uid}-h`);
    this.watch ??= new MutationObserver(() => this.has !== this.had && this.requestUpdate());
    this.watch.observe(this, { childList: true });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.watch?.disconnect();
    this.watch = null;
  }
  /** Whether the page gave the section a body: a child that this element did not draw and that has no slot. */
  get has(): boolean {
    return [...this.children].some((el) => !el.hasAttribute('slot') && !el.classList.contains('to-sec-head') && !el.classList.contains('to-sec-empty'));
  }
  render() {
    const level = Math.min(6, Math.max(1, this.level || 2));
    this.had = this.has;
    const empty = this.empty && (this.count === 0 || (this.count === null && !this.had));
    return html`<header class="to-sec-head">
        <div class="to-sec-title" id="${this.uid}-h" role="heading" aria-level=${level}>
          <span class="to-sec-words">${this.heading}</span>
          ${this.count === null ? nothing : html`<span class="to-sec-count">${this.count}</span>`}
        </div>
        <div class="to-sec-actions">${this.slots.get('actions')}</div>
      </header>
      ${empty ? html`<p class="to-sec-empty to-empty">${this.empty}</p>` : nothing}`;
  }
}
if (!customElements.get('to-section')) customElements.define('to-section', ToSection);

declare global {
  interface HTMLElementTagNameMap {
    'to-section': ToSection;
  }
}
