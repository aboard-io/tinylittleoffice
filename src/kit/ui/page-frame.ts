/**
 * Keeps a page exactly as tall as the visible window, for the site (kit/ui/chrome.ts) and for a host's page
 * (docs/library.md, A host's page). It sets the height of the `.to-page` element (page-frame.css) as the visual
 * viewport resizes, and puts the window back at its top when iOS scrolls it for a focused box or a caret under the
 * keyboard. The column's `main` scrolls. Its height is `--to-col-h`, for what fills it (a canvas, a map).
 *
 * On touch, a change of height is the keyboard. The frame is `gliding` while the column moves, and the caret is
 * scrolled into view when it stops. The frame is `editing` while a box in it has the focus from a tap or a key, and
 * the header then hides except for the menu button. The focus a page opens with does not count, because it raises no
 * keyboard. Moving to the bar, a menu or a dialog and back does not change `editing`.
 *
 * A Lit element uses it as a controller (`new PageFrame(this)`). Any other element calls `hostConnected`,
 * `hostUpdated` (once its column is drawn) and `hostDisconnected` itself.
 */
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { pinWindow, redrawCaret, revealCaret } from './scroll.ts';

/** What a person types in. While one has the focus, the header hides on a phone. */
const BOX = 'to-text, input, textarea, select, [contenteditable="true"], iframe';
/** Where the focus may go from a box without ending the edit. */
export const ASIDE = 'to-bar, to-context, [popover], dialog, to-dialog, to-link-pop, to-complete';
/** The frame's header and menu button. A tap on them is not a tap into the page. */
const CHROME = '.to-page-head, .to-page-menu';
/** A little longer than the column's transition (page-frame.css), in case transitionend does not fire. */
const GLIDE_MS = 260;
const COARSE = '(pointer: coarse)';

export interface FrameOpts {
  /** Returns the element that scrolls. The default is `.to-column > main` inside the frame. */
  main?: () => HTMLElement | null;
  /**
   * Called just before `editing` is worked out, with the focused element, whether it was typed in, and whether there
   * was a tap or a key in the last second. The site's chrome works out `indoc` from them.
   */
  focused?: (at: Element | null, typed: boolean, recent: boolean) => void;
}

export class PageFrame implements ReactiveController {
  /** When the person last tapped, clicked or pressed a key. A box that the page focused itself is not being edited. */
  touched = -Infinity;
  private settleTimer = 0;
  private sized: ResizeObserver | null = null;
  private readonly el: HTMLElement;
  private readonly opts: FrameOpts;

  constructor(el: HTMLElement & Partial<ReactiveControllerHost>, opts: FrameOpts = {}) {
    this.el = el;
    this.opts = opts;
    el.addController?.(this);
  }

  /** The element that scrolls. */
  get main(): HTMLElement | null {
    return this.opts.main ? this.opts.main() : this.el.querySelector<HTMLElement>('.to-column > main');
  }
  /** Whether a box in the frame has the focus from the person's own tap or key. */
  get editing(): boolean {
    return this.el.hasAttribute('editing');
  }

  hostConnected() {
    window.visualViewport?.addEventListener('resize', this.fit);
    window.visualViewport?.addEventListener('scroll', this.pin);
    window.addEventListener('scroll', this.pin);
    window.addEventListener('resize', this.fit);
    for (const type of ['focusin', 'focusout', 'beforeinput']) document.addEventListener(type, this.onFocus);
    for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, this.onPerson, true);
    this.el.addEventListener('transitionend', this.onGlided);
    this.el.addEventListener('scroll', this.pinSelf, true);
    this.fit();
  }
  hostDisconnected() {
    window.visualViewport?.removeEventListener('resize', this.fit);
    window.visualViewport?.removeEventListener('scroll', this.pin);
    window.removeEventListener('scroll', this.pin);
    window.removeEventListener('resize', this.fit);
    for (const type of ['focusin', 'focusout', 'beforeinput']) document.removeEventListener(type, this.onFocus);
    for (const type of ['pointerdown', 'keydown']) document.removeEventListener(type, this.onPerson, true);
    this.el.removeEventListener('transitionend', this.onGlided);
    this.el.removeEventListener('scroll', this.pinSelf, true);
    clearTimeout(this.settleTimer);
    this.sized?.disconnect();
    this.sized = null;
  }
  /** Sets `--to-col-h`, and watches the column once it exists. */
  hostUpdated() {
    const col = this.main;
    if (!col || this.sized) return;
    // Set a frame later. Set at once, it could resize the column and loop the observer.
    const set = () => this.el.style.getPropertyValue('--to-col-h') !== `${col.clientHeight}px` && this.el.style.setProperty('--to-col-h', `${col.clientHeight}px`);
    this.sized = new ResizeObserver(() => requestAnimationFrame(set));
    this.sized.observe(col);
  }

  /** Makes the frame as tall as the visual viewport and puts the window at its top. While a desktop is pinch-zoomed it uses the layout viewport. */
  private fit = () => {
    const vv = window.visualViewport;
    const h = `${vv && vv.scale <= 1.01 ? vv.height : window.innerHeight}px`;
    // On touch, a change of height is the keyboard. The bar fades until the column settles (page-frame.css).
    if (this.el.style.height && this.el.style.height !== h && matchMedia(COARSE).matches) this.glide();
    this.el.style.height = h;
    this.pin();
  };
  /**
   * Only `main` scrolls. A browser also scrolls hidden overflow to show a focused element, such as a button of a bar
   * that is off the screen, so the frame and its column are put back too.
   */
  private pinSelf = (e: Event) => {
    const box = e.target as HTMLElement;
    if ((box === this.el || box.classList?.contains('to-column')) && (box.scrollTop || box.scrollLeft)) {
      box.scrollTo(0, 0);
      // iOS drew the caret where the box had been, so it is drawn again.
      const at = document.activeElement;
      if (this.editing && at && this.el.contains(at)) redrawCaret(at);
    }
  };
  /** Marks the frame `gliding` until the column settles. */
  glide() {
    this.el.toggleAttribute('gliding', true);
    clearTimeout(this.settleTimer);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.settleTimer = window.setTimeout(this.settle, reduced ? 140 : GLIDE_MS);
  }
  /** The column has settled: shows the bar again and scrolls the caret into view. */
  private settle = () => {
    clearTimeout(this.settleTimer);
    if (!this.el.hasAttribute('gliding')) return;
    this.el.removeAttribute('gliding');
    this.keepCaret();
  };
  /** Scrolls the caret of the box being edited into view, and draws it again there, because iOS leaves it where it first drew it. */
  private keepCaret() {
    const at = document.activeElement;
    if (!(this.editing && at && this.el.contains(at))) return;
    revealCaret(at);
    redrawCaret(at);
  }
  /**
   * Puts the window back when iOS scrolls it, which the visual viewport's `scroll` event does not always report, and
   * scrolls the column to the caret instead. While the column glides, this waits until it settles.
   */
  private pin = () => {
    if (pinWindow() && !this.el.hasAttribute('gliding')) this.keepCaret();
  };
  private onGlided = (e: TransitionEvent) => e.target === this.el && e.propertyName === 'height' && this.settle();

  private onPerson = (e: Event) => {
    // A tap in the bar, a menu or the header is not a tap into the page.
    if ((e.target as Element | null)?.closest?.(`${ASIDE}, ${CHROME}`)) return;
    this.touched = performance.now();
    this.onFocus(e);
  };
  /**
   * Works out `editing` when a box takes or loses the focus. It counts only after the person's tap or key, or once
   * they type. iOS raises no keyboard for the focus a page opens with, so the header stays until the first tap.
   */
  private onFocus = (e: Event) => {
    const typed = e.type === 'beforeinput';
    requestAnimationFrame(() => {
      const at = document.activeElement;
      const recent = performance.now() - this.touched < 1000;
      this.opts.focused?.(at, typed, recent);
      if (at && at !== document.body && at.closest(ASIDE)) return;
      const box = !!at && this.el.contains(at) && !at.closest('.to-page-head') && !!at.closest(BOX);
      const editing = box && (this.editing || typed || recent);
      if (editing === this.editing) return;
      this.el.toggleAttribute('editing', editing);
      // Hiding the header moves the text under a caret that iOS has already drawn, so it is drawn again after layout.
      // While the column glides, settle() does this.
      if (editing)
        requestAnimationFrame(() => {
          const now = document.activeElement;
          if (this.editing && now && this.el.contains(now) && !this.el.hasAttribute('gliding')) redrawCaret(now);
        });
    });
  };
}
