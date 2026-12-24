/**
 * All scrolling. The page is as tall as the visible window (kit/ui/page-frame.ts). The document scrolls in a column,
 * `.to-main`, and the window does not scroll. Safari moves a scrolled window under its keyboard and reports it late
 * or not at all, so a bar at the top of the window would drift.
 *
 * The kit and the apps scroll only through the functions here. test/scroll.test.ts fails if another module reads
 * `window.scrollY` or scrolls the window.
 */

/** A box on the screen, in CSS pixels. */
export interface Box {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

const scrolls = (v: string) => v === 'auto' || v === 'scroll';

/**
 * The nearest ancestor that scrolls on this axis and has more than it shows. If there is none, the column `el` is in,
 * or the document's scroller when there is no shell (in a test).
 */
export function scrollerOf(el: Element | null, axis: 'x' | 'y' = 'y'): HTMLElement {
  for (let at = el; at; at = at.parentElement) {
    if (at === document.documentElement || at === document.body) break;
    const look = getComputedStyle(at);
    const more = axis === 'y' ? at.scrollHeight > at.clientHeight : at.scrollWidth > at.clientWidth;
    if (more && scrolls(axis === 'y' ? look.overflowY : look.overflowX)) return at as HTMLElement;
  }
  return el?.closest<HTMLElement>('.to-main, .to-column > main') ?? ((document.scrollingElement as HTMLElement) || document.documentElement);
}

/** The visual viewport: above a phone's keyboard, and inside a pinch. */
export function seen(): Box {
  const vv = window.visualViewport;
  const top = vv?.offsetTop ?? 0;
  const left = vv?.offsetLeft ?? 0;
  return { top, left, bottom: top + (vv?.height ?? window.innerHeight), right: left + (vv?.width ?? window.innerWidth) };
}

/** Where a menu, the context bar, the link box or the completion list may be placed: the page's frame within the visual viewport. */
export function room(): Box {
  const s = seen();
  const col = document.querySelector('.to-page')?.getBoundingClientRect();
  return col && col.height ? cut(col, s) : s;
}

/** A scroller's box inside its borders. For the document's own scroller, the visual viewport. */
function inner(sc: HTMLElement): Box {
  if (sc === document.scrollingElement || sc === document.documentElement) return seen();
  const r = sc.getBoundingClientRect();
  const top = r.top + sc.clientTop;
  const left = r.left + sc.clientLeft;
  const box = { top, left, bottom: top + sc.clientHeight, right: left + sc.clientWidth };
  // The app's bar covers the foot of the column on a phone, and its head on a desktop. The docked context row covers
  // the foot too. An app's own box over the column has `data-covers` (the Presentation Builder's rail on a phone). It
  // counts only while it is out of the flow.
  if (sc.matches('.to-main, .to-column, .to-column > main')) {
    const placed = (el: Element) => /^(absolute|fixed|sticky)$/.test(getComputedStyle(el).position);
    for (const el of [sc.querySelector('to-bar'), document.querySelector('.to-context[data-docked]:popover-open'), ...[...sc.querySelectorAll('[data-covers]')].filter(placed)]) {
      const b = el?.getBoundingClientRect();
      if (!b || !b.height || b.bottom <= box.top || b.top >= box.bottom) continue;
      if (b.top - box.top < b.height) box.top = Math.min(box.bottom, b.bottom);
      else box.bottom = Math.max(box.top, b.top);
    }
  }
  return box;
}
/** The overlap of two boxes. */
const cut = (a: Box, b: Box): Box => ({ top: Math.max(a.top, b.top), left: Math.max(a.left, b.left), bottom: Math.min(a.bottom, b.bottom), right: Math.min(a.right, b.right) });

export interface Reveal {
  /**
   * Where to put it: as little movement as possible (the default), the center or the top. `middle` moves it to the
   * middle only when it is below the middle, as for the caret while typing (kit/text/text.ts).
   */
  block?: 'nearest' | 'center' | 'start' | 'middle';
  /** A part of `el` to show instead of all of it, such as the caret's rect. */
  rect?: Box;
  /** The space to leave at the edge, in CSS pixels. */
  margin?: number;
  /** Scrolls sideways too, as little as possible. */
  inline?: boolean;
}

/** How far to move the span [a, b] so that it lies in [lo, hi]. */
function delta(a: number, b: number, lo: number, hi: number, block: Reveal['block']): number {
  const below = (a + b) / 2 - (lo + hi) / 2;
  if (block === 'center' || (block === 'middle' && below > 0)) return below;
  if (block === 'start') return a - lo;
  if (b - a > hi - lo) return a - lo;
  return a < lo ? a - lo : b > hi ? b - hi : 0;
}

/** Scrolls `el`, or `opts.rect` over it, into view, moving each scrolling ancestor from the nearest out. The window is not scrolled. */
export function reveal(el: Element | null | undefined, opts: Reveal = {}): void {
  if (!el) return;
  const m = opts.margin ?? 0;
  let target: Box = opts.rect ?? el.getBoundingClientRect();
  let from: Element | null = el.parentElement;
  const fixed = getComputedStyle(document.documentElement).overflowY === 'hidden';
  // In a dialog or a popover, only the boxes inside it scroll.
  const layer = el.closest('[popover], dialog');
  for (let i = 0; from && i < 8; i++) {
    const sc = scrollerOf(from);
    if (layer && !layer.contains(sc)) return;
    const page = sc === document.scrollingElement || sc === document.documentElement;
    const own = inner(sc);
    const box = cut(own, seen());
    const dy = delta(target.top - m, target.bottom + m, box.top, box.bottom, opts.block);
    const before = sc.scrollTop;
    if (dy && !(page && fixed)) sc.scrollTop += dy;
    const moved = sc.scrollTop - before;
    if (opts.inline) {
      const sx = scrollerOf(from, 'x');
      const bx = cut(inner(sx), seen());
      const dx = delta(target.left - m, target.right + m, bx.left, bx.right, 'nearest');
      if (dx && sx !== document.scrollingElement) sx.scrollLeft += dx;
    }
    if (page) return;
    // The next box out shows the part of the target that this one shows, at its new place.
    target = cut({ ...target, top: target.top - moved, bottom: target.bottom - moved }, own);
    from = sc.parentElement;
  }
}

/**
 * Scrolls the caret in `box` clear of the bar and a phone's keyboard. Does nothing when the selection is not in
 * `box`. A caret in an empty block has no rect, so the block's element is used. The whole box is not, because that
 * would scroll to the top of the document.
 *
 * With `middle` (after an edit), a caret below the middle of the view is moved to the middle. The column's padding
 * (page.css) leaves room for that at the end of a document. A click, an arrow key or Find does not use it.
 */
export function revealCaret(box: Element, opts: { middle?: boolean } = {}): void {
  const sel = document.getSelection();
  if (!sel?.rangeCount || !box.contains(sel.focusNode)) return;
  const block = opts.middle ? 'middle' : 'nearest';
  const range = sel.getRangeAt(0);
  const r = range.getBoundingClientRect();
  if (r.height) return reveal(box, { rect: r, margin: 8, block });
  const node = range.startContainer;
  const at = node instanceof Element ? node : node.parentElement;
  const el = at?.closest('[data-block], p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th') ?? at;
  // A whole box has no useful middle, so it scrolls as little as possible.
  if (el && box.contains(el)) reveal(el, { margin: 8, block });
  else reveal(box, { margin: 8 });
}

/**
 * Sets the same selection again so that iOS draws the caret in the right place. iOS draws it where the text was when
 * the keyboard rose, and does not move it when the window is put back (pinWindow) or the header hides. Returns
 * whether it was set.
 */
export function redrawCaret(box: Element): boolean {
  const sel = document.getSelection();
  if (!sel?.rangeCount || !box.contains(sel.focusNode)) return false;
  const at = sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement;
  if (!at?.closest('[contenteditable]')) return false;
  const range = sel.getRangeAt(0).cloneRange();
  sel.removeAllRanges();
  sel.addRange(range);
  return true;
}

/** Puts the window back at its top. iOS scrolls it for a focused box, and for a caret under the keyboard. Returns whether it had moved. */
export function pinWindow(): boolean {
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  else return false;
  return true;
}

/** Whether the column is still moving for the keyboard (kit/ui/page-frame.ts). The caret is scrolled into view when it stops. */
export const gliding = (): boolean => !!document.querySelector('.to-page[gliding]');
