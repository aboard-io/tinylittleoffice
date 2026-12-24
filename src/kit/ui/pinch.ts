/**
 * Two-finger pinches on a touch screen. `onPinch` reads them, and both uses below share it.
 *
 * It follows two active `touch` pointers. When the browser cancels them to pan, it continues from the same spread
 * with WebKit's gesturechange, or else with touch events, which still arrive during a pan. WebKit's gesture events
 * also stand in where two pointers never arrive.
 *
 * - `pinchSizes` (called by the shell) changes the size of everything (zoom.ts). The browser's own pinch is off
 *   (`touch-action: pan-x pan-y`, page.css). The element under the fingers is kept under them. It is an element
 *   because the words reflow. When the fingers lift, the size is stored to the nearest 5%.
 * - `pinchZoom` zooms the picture in a `[data-spatial]` frame (Drawing Tool, Diagram Maker, Animator). It scrolls the
 *   frame to keep the same point of the picture under the fingers, so moving two fingers pans. A touchmove with two
 *   touches is prevented there. Otherwise the browser would pan as well.
 */
import { keepSize, pinchSize, size } from './zoom.ts';
import { scrollerOf } from './scroll.ts';

export interface Pinch {
  /** The spread now, divided by the spread when the second finger came down. */
  scale: number;
  /** The midpoint between the fingers, in viewport coordinates. */
  x: number;
  y: number;
  /** Where the fingers came down. */
  targets: Element[];
}
export interface PinchHandlers {
  /** Return false to decline the gesture. No move or end follows. */
  start?(p: Pinch): void | boolean;
  move(p: Pinch): void;
  end?(p: Pinch): void;
}

type Gesture = Event & { scale: number; clientX?: number; clientY?: number };

/** Reads pinches that begin on `el`. Returns a function that stops it. */
function onPinch(el: Document | HTMLElement, h: PinchHandlers): () => void {
  const fingers = new Map<number, { x: number; y: number; at: Element }>();
  let now: (Pinch & { from: 'pointer' | 'gesture' | 'touch'; d0: number; base: number }) | null = null;
  /** Whether a WebKit gesture is in progress, and its scale. */
  let gesturing = false;
  let gScale = 1;

  const begin = (p: Pinch, from: 'pointer' | 'gesture' | 'touch', d0: number) => {
    now = { ...p, from, d0, base: 1 };
    if (h.start?.(p) === false) now = null;
  };
  const report = () => now && h.move({ scale: now.scale, x: now.x, y: now.y, targets: now.targets });
  const finish = () => {
    const p = now;
    now = null;
    if (p) h.end?.({ scale: p.scale, x: p.x, y: p.y, targets: p.targets });
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const down = (e: Event) => {
    const p = e as PointerEvent;
    if (p.pointerType !== 'touch') return;
    // A first finger came down while a pinch was still open, so the event that should have ended it never came.
    if (!fingers.size && now && now.from !== 'gesture') finish();
    fingers.set(p.pointerId, { x: p.clientX, y: p.clientY, at: p.target as Element });
    if (fingers.size !== 2 || now) return;
    const s = spread();
    if (s.d > 0) begin({ scale: 1, x: s.x, y: s.y, targets: [...fingers.values()].map((f) => f.at) }, 'pointer', s.d);
  };
  const move = (e: Event) => {
    const p = e as PointerEvent;
    const f = fingers.get(p.pointerId);
    if (!f) return;
    f.x = p.clientX;
    f.y = p.clientY;
    if (!now || now.from !== 'pointer' || fingers.size < 2) return;
    const s = spread();
    now.scale = s.d / now.d0;
    now.x = s.x;
    now.y = s.y;
    report();
  };
  const up = (e: Event) => {
    const p = e as PointerEvent;
    if (!fingers.delete(p.pointerId) || !now || now.from !== 'pointer' || fingers.size >= 2) return;
    // The browser took the pointers to pan. WebKit's gesture events or the touch events carry on from the same
    // spread.
    if (e.type === 'pointercancel' && (gesturing || typeof TouchEvent !== 'undefined')) {
      now.from = gesturing ? 'gesture' : 'touch';
      now.base = now.scale / (gScale || 1);
      return;
    }
    finish();
  };
  const touchMove = (e: Event) => {
    const ts = (e as TouchEvent).touches;
    if (now?.from !== 'touch' || ts.length < 2) return;
    const [a, b] = [ts[0], ts[1]];
    now.scale = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / now.d0;
    now.x = (a.clientX + b.clientX) / 2;
    now.y = (a.clientY + b.clientY) / 2;
    report();
  };
  const touchEnd = (e: Event) => {
    if (now?.from === 'touch' && (e as TouchEvent).touches.length < 2) finish();
  };
  const gStart = (e: Event) => {
    const g = e as Gesture;
    g.preventDefault();
    gesturing = true;
    gScale = 1;
    if (now) return;
    const x = g.clientX ?? innerWidth / 2;
    const y = g.clientY ?? innerHeight / 2;
    begin({ scale: 1, x, y, targets: [g.target as Element] }, 'gesture', 0);
  };
  const gChange = (e: Event) => {
    const g = e as Gesture;
    g.preventDefault();
    gScale = g.scale || 1;
    if (!now || now.from !== 'gesture') return;
    now.scale = now.base * gScale;
    if (typeof g.clientX === 'number' && typeof g.clientY === 'number') ((now.x = g.clientX), (now.y = g.clientY));
    report();
  };
  const gEnd = (e: Event) => {
    e.preventDefault();
    gesturing = false;
    if (now?.from === 'gesture') finish();
  };

  const opts = { capture: true, passive: true } as const;
  el.addEventListener('pointerdown', down, opts);
  document.addEventListener('pointermove', move, opts);
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, up, opts);
  document.addEventListener('touchmove', touchMove, opts);
  for (const t of ['touchend', 'touchcancel']) document.addEventListener(t, touchEnd, opts);
  el.addEventListener('gesturestart', gStart, { capture: true });
  el.addEventListener('gesturechange', gChange, { capture: true });
  el.addEventListener('gestureend', gEnd, { capture: true });
  return () => {
    el.removeEventListener('pointerdown', down, opts);
    document.removeEventListener('pointermove', move, opts);
    for (const t of ['pointerup', 'pointercancel']) document.removeEventListener(t, up, opts);
    document.removeEventListener('touchmove', touchMove, opts);
    for (const t of ['touchend', 'touchcancel']) document.removeEventListener(t, touchEnd, opts);
    el.removeEventListener('gesturestart', gStart, { capture: true });
    el.removeEventListener('gesturechange', gChange, { capture: true });
    el.removeEventListener('gestureend', gEnd, { capture: true });
  };
}

export interface ZoomHandlers {
  /** The frame that scrolls the picture (the `data-spatial` element), or null when there is none. */
  frame(): HTMLElement | null;
  /** The element that the zoom scales. It is measured to keep the point under the fingers. */
  picture(): Element | null;
  /** The zoom shown now. */
  zoom(): number;
  /** Whether one finger holds something in the picture, so the browser must not pan. (Chromium ignores `touch-action` on elements inside an <svg>.) */
  held?(): boolean;
  /** The second finger came down: drop what the first began. */
  start?(): void;
  /** Draws a zoom while the fingers are down, unrounded. The canvas keeps it in range. Resolves once drawn. */
  set(z: number): unknown;
  /** The fingers lifted: round the zoom to the canvas's step and store it. Resolves once drawn. */
  end(z: number): unknown;
}

/** Handles pinches that begin in the frame of `host`. Returns a function that stops it. */
export function pinchZoom(host: HTMLElement, h: ZoomHandlers): () => void {
  let z0 = 1;
  let scale = 1;
  let at = { x: 0, y: 0 };
  /** Where the fingers came down, as a fraction of the picture's box. */
  let point: [number, number] | null = null;
  let frame = 0;
  let wrap: HTMLElement | null = null;

  /**
   * Scrolls the frame so the noted point is under the fingers again. The column scrolls by whatever the frame cannot
   * (a frame grows with its picture up to a limit).
   */
  const keep = (p: [number, number] | null) => {
    const pic = h.picture();
    if (!p || !pic || !wrap) return;
    const off = () => {
      const r = pic.getBoundingClientRect();
      return [r.left + p[0] * r.width - at.x, r.top + p[1] * r.height - at.y];
    };
    let [dx, dy] = off();
    wrap.scrollLeft += dx;
    wrap.scrollTop += dy;
    [dx, dy] = off();
    if (Math.abs(dx) >= 1) scrollerOf(wrap.parentElement, 'x').scrollLeft += dx;
    if (Math.abs(dy) >= 1) scrollerOf(wrap.parentElement).scrollTop += dy;
  };
  const draw = async () => {
    frame = 0;
    const p = point;
    await h.set(z0 * scale);
    if (p === point) keep(p);
  };
  const stop = onPinch(host, {
    start(p) {
      wrap = h.frame();
      if (!wrap || !p.targets.some((t) => wrap!.contains(t))) return false;
      h.start?.();
      z0 = h.zoom();
      scale = 1;
      at = { x: p.x, y: p.y };
      const r = h.picture()?.getBoundingClientRect();
      point = r && r.width && r.height ? [(p.x - r.left) / r.width, (p.y - r.top) / r.height] : null;
    },
    move(p) {
      scale = p.scale;
      at = { x: p.x, y: p.y };
      if (!frame) frame = requestAnimationFrame(() => void draw());
    },
    async end(p) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      scale = p.scale;
      at = { x: p.x, y: p.y };
      const was = point;
      point = null;
      await h.end(z0 * scale);
      keep(was);
    },
  });
  // Stops the browser from panning or zooming under two fingers in the frame, or under one that holds something.
  const hold = (e: TouchEvent) => {
    const w = h.frame();
    if ((e.touches.length > 1 || h.held?.()) && e.cancelable && w?.contains(e.target as Node)) e.preventDefault();
  };
  host.addEventListener('touchmove', hold, { passive: false });
  return () => {
    stop();
    host.removeEventListener('touchmove', hold);
  };
}

/** The parts of the page that are not the document. */
const NAV = 'to-bar, .to-header, dialog, [popover], to-find, to-toast';

let started = false;
/** Starts the pinch that changes the size of everything. It runs once per page. */
export function pinchSizes() {
  if (started || typeof document === 'undefined') return;
  started = true;
  let base = 1;
  let scale = 1;
  let at = { x: 0, y: 0 };
  let anchor: { el: Element; frac: number } | null = null;
  let frame = 0;
  let pill: HTMLElement | null = null;
  let gone = 0;

  const say = () => {
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'to-pinch-pill';
      pill.setAttribute('aria-hidden', 'true');
      if ('popover' in pill) pill.popover = 'manual';
      document.body.append(pill);
    }
    clearTimeout(gone);
    if (!pill.isConnected) document.body.append(pill);
    pill.textContent = `${Math.round(size() * 100)}%`;
    if (pill.popover && !pill.matches(':popover-open')) pill.showPopover();
    pill.classList.add('shown');
  };
  const hush = () => {
    clearTimeout(gone);
    gone = window.setTimeout(() => {
      pill?.classList.remove('shown');
      if (pill?.popover && pill.matches(':popover-open')) pill.hidePopover();
    }, 500);
  };
  /** Notes the document's element under the fingers, and how far down it they are. */
  const note = () => {
    const el = document.elementsFromPoint(at.x, at.y).find((e) => e !== document.documentElement && e !== document.body && !e.closest(NAV));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { el, frac: r.height ? (at.y - r.top) / r.height : 0 };
  };
  /** Scrolls so the noted point is back under the fingers. */
  const keep = () => {
    if (!anchor?.el.isConnected) return;
    const r = anchor.el.getBoundingClientRect();
    const off = r.top + anchor.frac * r.height - at.y;
    if (Math.abs(off) >= 1) scrollerOf(anchor.el).scrollTop += off;
  };
  const draw = () => {
    frame = 0;
    pinchSize(base * scale);
    keep();
    say();
  };

  onPinch(document, {
    start(p) {
      if (p.targets.some((t) => t.closest?.('[data-spatial]'))) return false;
      base = size();
      scale = 1;
      at = { x: p.x, y: p.y };
      anchor = note();
      say();
    },
    move(p) {
      scale = p.scale;
      at = { x: p.x, y: p.y };
      if (!frame) frame = requestAnimationFrame(draw);
    },
    end(p) {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      scale = p.scale;
      keepSize(base * scale);
      keep();
      say();
      anchor = null;
      hush();
    },
  });
}
