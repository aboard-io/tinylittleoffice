/**
 * Slots for an element that draws in the light DOM, as the kit's do. A child with `slot="<name>"` is moved to where
 * the element's template draws `this.slots.get('<name>')`. It is moved, not copied, so it keeps its listeners and
 * state. A child added later joins its slot at once. A child without `slot` stays where the page put it.
 *
 *   class ToThing extends LitElement {
 *     private slots = new Slots(this);
 *     createRenderRoot() { this.slots.take(); return this; }
 *     render() { return html`<div class="bar">${this.slots.get('toolbar')}</div>`; }
 *   }
 */
import type { ReactiveControllerHost } from 'lit';

export class Slots {
  private held = new Map<string, Element[]>();
  private watch: MutationObserver | null = null;
  constructor(private host: HTMLElement & ReactiveControllerHost) {}

  /**
   * Takes the host's slotted children out before the first draw, and watches for more. Call it from createRenderRoot,
   * so that Lit does not mark its place beside a child that is about to move.
   */
  take(): void {
    this.gather();
    this.watch ??= new MutationObserver(() => this.gather() && this.host.requestUpdate());
    this.watch.observe(this.host, { childList: true });
  }

  /** The children given for a slot, in order. */
  get(name: string): Element[] {
    return this.held.get(name) ?? [];
  }

  /** Whether the page gave anything for a slot. */
  has(name: string): boolean {
    return this.get(name).length > 0;
  }

  /** Moves the host's slotted children into their slots. True when there were any. */
  private gather(): boolean {
    const come = [...this.host.children].filter((el) => el.hasAttribute('slot'));
    for (const el of come) {
      const name = el.getAttribute('slot')!;
      el.remove();
      this.held.set(name, [...this.get(name).filter((x) => x !== el), el]);
    }
    return come.length > 0;
  }
}
