/**
 * <to-avatar>: a person's initials in a colored disc (docs/library.md, The kit's small pieces). The same name always
 * has the same hue (kit/ui/initials.ts), here, in a typed table and on a Board card.
 *
 * - `name` is also the disc's title and its name for a screen reader. With `href` the disc is a link.
 * - `size` is `s` (1.5rem), `m` (1.75rem, the default) or `l` (2.5rem). `--to-av-size` sets another.
 * - Discs in a `.to-avatars` element overlap a little.
 */
import { LitElement, html, nothing } from 'lit';
import { hueOf, initial } from './initials.ts';

export class ToAvatar extends LitElement {
  static properties = {
    name: {},
    href: {},
    size: { reflect: true },
  };
  declare name: string;
  declare href: string;
  declare size: 's' | 'm' | 'l';

  constructor() {
    super();
    this.name = '';
    this.href = '';
    this.size = 'm';
  }
  createRenderRoot() {
    return this;
  }
  render() {
    const name = this.name.trim();
    const inner = html`<span aria-hidden="true">${initial(name)}</span>${name ? html`<span class="sr-only">${name}</span>` : nothing}`;
    const style = `--to-av-hue: ${hueOf(name)}`;
    return this.href
      ? html`<a class="to-av" href=${this.href} style=${style} title=${name || nothing}>${inner}</a>`
      : html`<span class="to-av" style=${style} title=${name || nothing}>${inner}</span>`;
  }
}
if (!customElements.get('to-avatar')) customElements.define('to-avatar', ToAvatar);

declare global {
  interface HTMLElementTagNameMap {
    'to-avatar': ToAvatar;
  }
}
