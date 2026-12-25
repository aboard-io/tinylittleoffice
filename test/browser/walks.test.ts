// Random walks through the interface with fast-check's model-based testing. The model and its steps are in
// test/walks-model.ts. Here each step is done on the real page (a command, a key, a word, a tap, a scroll, the drawer,
// a menu, Share, the templates, a search, a pinch, a phone's keyboard, another app and back), and these rules are
// checked after it:
//
// - focus: the focus is inside whatever is open, or else in the document or the shell, and not under aria-hidden.
// - back: after Escape, or a tap on a dialog's backdrop, the focus is where it was when the thing opened, on what was
//   tapped to open it, or, for a command's dialog opened from a button, in the text it acts on.
// - modal: at most one modal <dialog> is open at a time, except a dialog of an editor that is itself in a dialog.
// - window: neither the window nor the shell scrolls, only the column.
// - link: the flushed address is the document that the shell holds, in canonical form.
// - bar: the app's bar, when shown, is one row inside the visible window.
// - undo: on a phone, Undo is inside the visible window when the bar is shown.
// - hidden: anything faded out or moved out of the window is inert, so it cannot be focused. An element that the column
//   has scrolled away does not count.
// - overflow: no text runs off the screen sideways, and the page is no wider than the window.
// - names: everything open has an accessible name.
// - keystroke: typing a word stays under the budget of perf.test.ts, 12 ms of synchronous work.
// - errors: nothing throws.
//
// There is one test for each family of apps at a phone's size (390×844, touch) and at a desktop's (1440×900). The
// default suite runs short walks from fixed seeds, and `npm run walks` runs 200 steps from fresh seeds. A failure
// prints the seed and the paths. Set VITE_WALK_SEED, VITE_WALK_PATH and VITE_WALK_REPLAY to replay it.
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import fc from 'fast-check';
import { mount, tick, until } from './helpers.ts';
import { decodeDoc, encodeDoc } from '../../src/kit/core/codec.ts';
import { appOf } from '../../src/kit/core/apps.ts';
import { inScope, live, register, registered, run, type Command } from '../../src/kit/core/commands.ts';
import { go, parseHash, routeHash } from '../../src/kit/core/route.ts';
import { stepSize } from '../../src/kit/ui/zoom.ts';
import { ENVELOPE_KEYS } from '../../src/kit/core/envelope.ts';
import { parse, write } from '../../src/doc/index.ts';
import { takeHead } from '../../src/doc/tlo.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import '../../src/kit/core/keys.ts';
import '../../src/kit/text/text-commands.ts';
import '../../src/kit/text/rows-commands.ts';
import { KNOWN } from '../walks-known.ts';
import { allowed, FAMILIES, familyCommands, KEYS, stepName, WORDS, type Model, type Open, type Size, type Step } from '../walks-model.ts';

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
/** The number of steps in a walk: short in the default suite, 200 under `npm run walks`. */
const STEPS = Number(env.VITE_WALK_STEPS) || 16;
/** The number of steps drawn for a walk of STEPS. Some are skipped because they are not possible at that point. */
const DRAWN = STEPS * 3;
/** Walks in each test: one in the default suite. */
const RUNS = Number(env.VITE_WALK_RUNS) || 1;
/** A seed to replay, else fixed seeds in the default suite and fresh ones under `npm run walks` (VITE_WALK_FRESH). */
const SEED = env.VITE_WALK_SEED ? Number(env.VITE_WALK_SEED) : undefined;
const PATH = env.VITE_WALK_PATH || undefined;
const REPLAY = env.VITE_WALK_REPLAY || undefined;
const FRESH = !!env.VITE_WALK_FRESH;
/** The keystroke budget, as in perf.test.ts. */
const KEYSTROKE_MS = 12;

const SIZES: Record<Size, [number, number]> = { phone: [390, 844], desktop: [1440, 900] };
/** The height of a phone's keyboard. */
const KEYBOARD = 300;

/* ---------- stubs: touch, a visual viewport, and what would leave the page ---------- */

const coarse = (on: boolean) => cdp().send('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
const REAL_VV = window.visualViewport!;
type FakeVV = EventTarget & { offsetTop: number; offsetLeft: number; pageTop: number; pageLeft: number; width: number; height: number; scale: number };
/** A stub visual viewport, as tall as the window until a keyboard takes part of it. */
function fakeViewport(): FakeVV {
  const vv = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, width: innerWidth, height: innerHeight, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  return vv;
}

/** Records where the focus was when each dialog or popover opened, from showModal and beforetoggle. */
const openedFrom = new WeakMap<Element, Element | null>();
/**
 * Records each showModal() made while another modal was open, for the next check, even if it closed again within the
 * step.
 */
const stacked: string[] = [];
const showModal = HTMLDialogElement.prototype.showModal;
function watchOpening() {
  stacked.length = 0;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    const under = [...document.querySelectorAll('dialog')].filter((d) => !d.contains(this) && d.matches(':modal'));
    if (!this.open && under.length) stacked.push(`${describeEl(this)} was shown over ${under.map(describeEl).join(', ')}`);
    if (!this.open) openedFrom.set(this, document.activeElement);
    return showModal.call(this);
  };
  document.addEventListener('beforetoggle', onBeforeToggle, true);
}
function unwatchOpening() {
  HTMLDialogElement.prototype.showModal = showModal;
  document.removeEventListener('beforetoggle', onBeforeToggle, true);
}
const onBeforeToggle = (e: Event) => {
  if ((e as ToggleEvent).newState === 'open') openedFrom.set(e.target as Element, document.activeElement);
};

/* ---------- the state of the real page ---------- */

interface Layer {
  el: Element;
  kind: Exclude<Open, null>;
}
interface Real {
  shell: ToShell;
  family: string;
  size: Size;
  vv: FakeVV | null;
  /** The steps so far, in words. */
  log: string[];
  /** What is open, in the order it opened. */
  layers: Layer[];
  /** The link to return to after visiting another app. */
  backTo: string;
  /** Errors since the last step. */
  errors: string[];
  /** Whether Tab moved the focus past a modal's ends, where a real browser goes to its own controls. */
  out: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ed = any;
const editorOf = (r: Real): Ed => r.shell.editor as Ed;
const column = (r: Real) => r.shell.querySelector<HTMLElement>('.to-main');
const frame = () => new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));

/** Describes an element for a message: its tag, class and name. */
function describeEl(el: Element | null): string {
  if (!el) return 'nothing';
  if (el === document.body) return 'the body';
  const name = (nameOf(el) || el.getAttribute('title') || (el.textContent ?? '').trim().replace(/\s+/g, ' ')).slice(0, 40);
  const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
  const host = el.closest('[class*="-editor"], to-chrome, dialog, [popover]');
  return `<${el.tagName.toLowerCase()}${cls}>${name ? ` "${name}"` : ''}${host && host !== el ? ` in <${host.tagName.toLowerCase()}${typeof host.className === 'string' && host.className ? '.' + host.className.trim().split(/\s+/)[0] : ''}>` : ''}`;
}

/** The open things in the order they opened, with new ones last. */
function openNow(prev: Layer[]): Layer[] {
  const open = [...document.querySelectorAll('dialog[open]'), ...[...document.querySelectorAll('[popover]')].filter((p) => p.matches(':popover-open') && !p.matches('.to-pinch-pill'))];
  const kind = (el: Element): Layer['kind'] => (el.matches('dialog.to-drawer') ? 'drawer' : el.matches('dialog') ? 'dialog' : el.matches('.to-context') ? 'context' : 'menu');
  const kept = prev.filter((l) => open.includes(l.el));
  return [...kept, ...open.filter((el) => !kept.some((l) => l.el === el)).map((el) => ({ el, kind: kind(el) }))];
}
const presenting = (ed: Ed) => !!ed && ((ed.showing ?? -1) >= 0 || (ed.presenting ?? -1) >= 0);

/**
 * Waits until the page is at rest after a step: drawn, the column still, the shell's transitions done, and a new editor
 * ready.
 */
async function settle(r: Real) {
  await frame();
  const moving = () =>
    document.querySelector('to-chrome[gliding]') ||
    document
      .getAnimations()
      .some(
        (a) =>
          a.playState === 'running' &&
          (a.effect as KeyframeEffect | null)?.target instanceof Element &&
          !!((a.effect as KeyframeEffect).target as Element).closest('to-bar, .to-header, .to-burger, .to-share-btn, .to-context, dialog, [popover]'),
      );
  await until(() => !moving(), 1500).catch(() => undefined);
  if (r.shell.app && appOf(r.shell.app)) await until(() => !!r.shell.editor || !!r.shell.querySelector('.to-empty:not(.to-loading)'), 5000).catch(() => undefined);
  await (editorOf(r)?.updateComplete ?? Promise.resolve());
  await r.shell.updateComplete;
  await frame();
}

/* ---------- doing the steps ---------- */

const KEY_SPELLED: Record<(typeof KEYS)[number], string> = {
  Escape: '{Escape}',
  Tab: '{Tab}',
  'Shift+Tab': '{Shift>}{Tab}{/Shift}',
  Enter: '{Enter}',
  ArrowUp: '{ArrowUp}',
  ArrowDown: '{ArrowDown}',
  ArrowLeft: '{ArrowLeft}',
  ArrowRight: '{ArrowRight}',
  'Mod+A': '{Control>}a{/Control}',
};
/** A tap at a point of the window, on the topmost element there, which can be a dialog's backdrop. */
/**
 * What the last tap landed on, for each thing it opened, because a dialog opened by a tap returns the focus to what was
 * tapped.
 */
const tappedFor = new WeakMap<Element, Element>();
let tapped: Element | null = null;
const tapAt = (x: number, y: number) => (
  (tapped = document.elementFromPoint(x, y)),
  userEvent.click(document.documentElement, { position: { x: Math.round(x), y: Math.round(y) }, force: true } as never)
);
const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).offsetParent !== null;
/**
 * Whether a person could tap it now: it has a box, is not faded or moved away, and is the topmost element at its
 * middle.
 */
function tappable(el: Element | null): el is HTMLElement {
  if (!visible(el)) return false;
  const b = el.getBoundingClientRect();
  const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return !!hit && (el === hit || el.contains(hit)) && getComputedStyle(el).opacity !== '0';
}

/** The context for a command at this point of the walk: the page, the text, the selected rows or the editor. */
function contextOf(cmd: Command, r: Real): unknown {
  const ed = editorOf(r);
  if (cmd.scope === 'kit') return r.shell.page;
  if (cmd.scope === 'text') {
    const at = document.activeElement?.closest('to-text') as ToText | null;
    return at && ed?.contains(at) ? at : null;
  }
  if (cmd.scope === 'rows') return ed?.rows?.range ? ed.rows : null;
  return ed && r.shell.app === cmd.scope ? ed : null;
}

/**
 * Puts the focus where it would be when a person runs the command. A key runs where the focus is. An item from one of
 * the bar's menus runs with the focus on the menu's button (menu.ts returns it there), or on More ▾, unless the menu
 * keeps the focus in the text. A bar button that takes the focus has it.
 */
function placeFocus(cmd: Command) {
  if (cmd.keys) return;
  const cls = (id: string) => `.cmd-${id.replace(/\./g, '-')}`;
  const menu = cmd.where.find((w) => w.startsWith('menu:'))?.slice(5);
  const opener = menu ? registered().find((c) => c.scope === cmd.scope && c.menu === menu) : undefined;
  // A command drawn as a <to-menu> in the bar has its own class on the menu. Insert ▾ is <to-insert>.
  const menuEl = opener
    ? (document.querySelector<HTMLElement>(`to-menu${cls(opener.id)}:not([keep])`) ?? (menu === 'insert' ? document.querySelector<HTMLElement>('.to-editor to-bar to-insert') : null))
    : null;
  const inBar = opener ?? (cmd.where.includes('bar') ? cmd : undefined);
  const more = inBar && document.querySelector(`.to-editor .to-more .to-menu-item${cls(inBar.id)}`)?.closest('.to-more');
  const button = more
    ? more.querySelector<HTMLElement>(':scope:not([keep]) > button')
    : (menuEl?.querySelector<HTMLElement>(':scope > button') ?? (cmd.takesFocus && cmd.where.includes('bar') ? document.querySelector<HTMLElement>(`button${cls(cmd.id)}`) : null));
  if (!visible(button)) return;
  // Getting there closes a menu that is open elsewhere, as a tap on the button would.
  for (const m of document.querySelectorAll<HTMLElement>('.to-menu[popover]:popover-open')) if (!m.contains(button)) m.hidePopover();
  button.focus({ preventScroll: true });
}

/**
 * The error when a typed word exceeds the keystroke budget: the median synchronous work of its letters is over
 * KEYSTROKE_MS.
 */
let slowWord = '';
const warmed = new WeakSet<Element>();
async function typeWord(word: string) {
  const at = document.activeElement;
  const text = at?.closest('to-text') as ToText | null;
  if (!text || !text.tx?.contains(at)) return void (await userEvent.keyboard(word));
  const sync: number[] = [];
  for (const ch of word) {
    const t0 = performance.now();
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    sync.push(performance.now() - t0);
    await text.updateComplete;
  }
  const median = [...sync].sort((a, b) => a - b)[sync.length >> 1];
  // The first word in a box is not measured, because it includes the code's first run (perf.test.ts types a word to
  // warm up).
  if (!warmed.has(text)) return void warmed.add(text);
  if (median > KEYSTROKE_MS) slowWord = `"${word}" took ${median.toFixed(1)} ms a letter (median of ${sync.length}), over ${KEYSTROKE_MS} ms`;
}

/** A pinch on the column, by one step out or in (kit/ui/pinch.ts). */
async function pinch(r: Real, wider: boolean) {
  const col = column(r);
  if (!col) return;
  const box = col.getBoundingClientRect();
  const [cx, cy] = [box.left + box.width / 2, box.top + Math.min(box.height, innerHeight) / 2];
  const [from, to] = wider ? [30, 90] : [90, 30];
  const fire = (type: string, id: number, x: number, y: number) =>
    (type === 'pointerdown' ? col : (document.elementFromPoint(x, y) ?? document.body)).dispatchEvent(
      new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true }),
    );
  fire('pointerdown', 11, cx - from, cy);
  fire('pointerdown', 12, cx + from, cy);
  for (let i = 1; i <= 4; i++) {
    const d = from + ((to - from) * i) / 4;
    fire('pointermove', 11, cx - d, cy);
    fire('pointermove', 12, cx + d, cy);
    await new Promise(requestAnimationFrame);
  }
  fire('pointerup', 11, cx - to, cy);
  fire('pointerup', 12, cx + to, cy);
}

/** Opens the drawer with the menu button. */
async function openDrawer(r: Real): Promise<HTMLElement | null> {
  const burger = r.shell.querySelector<HTMLElement>('.to-burger');
  if (!tappable(burger)) return null;
  await userEvent.click(burger, { force: true } as never);
  await until(() => !!r.shell.querySelector('dialog.to-drawer[open]'), 1500).catch(() => undefined);
  return r.shell.querySelector<HTMLElement>('dialog.to-drawer[open]');
}

/** The link of a template of another app. */
const templateLink = async (app: string) => {
  const def = appOf(app)!;
  return routeHash(app, encodeDoc((await def.templates())[0]?.doc ?? def.blank()));
};

async function act(s: Step, r: Real): Promise<string> {
  switch (s.kind) {
    case 'command': {
      const cmd = registered().find((c) => c.id === s.id);
      const ctx = cmd && contextOf(cmd, r);
      if (!cmd || !ctx) return '(nothing in hand for it)';
      let ok = false;
      try {
        ok = live(cmd, ctx as never);
      } catch (e) {
        r.errors.push(`${s.id} (when): ${(e as Error).message}`);
      }
      if (!ok) return '(not in force)';
      placeFocus(cmd);
      try {
        const out = run(cmd, ctx as never);
        if (out instanceof Promise) await Promise.race([out.catch((e) => r.errors.push(`${s.id}: ${(e as Error)?.message ?? e}`)), tick(60)]);
      } catch (e) {
        r.errors.push(`${s.id}: ${(e as Error).message}`);
      }
      return '';
    }
    case 'key':
      await userEvent.keyboard(KEY_SPELLED[s.key]);
      return '';
    case 'type':
      await typeWord(s.word);
      return '';
    case 'tap-outside': {
      const top = r.layers[r.layers.length - 1];
      if (!top) return '(nothing open)';
      const box = top.el.getBoundingClientRect();
      const h = r.vv?.height ?? innerHeight;
      // A point outside it: beside, above or below. None if it covers the window.
      const spots: [number, number][] = [
        [box.left / 2, h / 2],
        [(box.right + innerWidth) / 2, h / 2],
        [innerWidth / 2, box.top / 2],
        [innerWidth / 2, (box.bottom + h) / 2],
      ];
      const spot = spots.find(([x, y], i) => (i === 0 ? box.left > 12 : i === 1 ? box.right < innerWidth - 12 : i === 2 ? box.top > 12 : box.bottom < h - 12) && x >= 0 && y >= 0);
      if (!spot) return '(it covers the window)';
      await tapAt(...spot);
      return '';
    }
    case 'tap-doc': {
      const col = column(r);
      if (!col) return '(no column)';
      const box = col.getBoundingClientRect();
      const h = Math.min(box.bottom, r.vv?.height ?? innerHeight) - box.top;
      const [x, y] = [box.left + 12 + s.at * (box.width - 24), box.top + 8 + ((s.at * 7.3) % 1) * (h - 16)];
      const hit = document.elementFromPoint(x, y);
      const on = hit
        ? describeEl(hit)
        : `nothing at ${Math.round(x)},${Math.round(y)} (the column ${Math.round(box.left)},${Math.round(box.top)}–${Math.round(box.right)},${Math.round(box.bottom)}; the window ${innerWidth}×${innerHeight}, the visible ${r.vv?.height ?? innerHeight})`;
      await tapAt(x, y);
      // The trip's map adds a stop only after a second tap is no longer possible (DOUBLE in trip/editor.ts), so wait
      // that long.
      if (hit?.closest('.trip-map')) await new Promise((r) => setTimeout(r, 350));
      return `on ${on}`;
    }
    case 'scroll': {
      const col = column(r);
      if (col) col.scrollTop += s.by;
      return '';
    }
    case 'drawer':
      await openDrawer(r);
      return '';
    case 'menu': {
      const menus = [...(editorOf(r)?.querySelectorAll('to-menu > button') ?? [])].filter((b) => tappable(b as Element) && !(b as Element).closest('dialog, [popover]')) as HTMLElement[];
      if (!menus.length) return '(no menu in the bar)';
      const b = menus[s.nth % menus.length];
      await userEvent.click(b, { force: true } as never);
      return describeEl(b);
    }
    case 'share': {
      const drawer = await openDrawer(r);
      const share = drawer?.querySelector<HTMLElement>('.to-drawer-share');
      if (!share) return '(no Share in the drawer)';
      await userEvent.click(share, { force: true } as never);
      await until(() => !!document.querySelector('to-share dialog[open]'), 4000).catch(() => undefined);
      return '';
    }
    case 'templates': {
      const drawer = await openDrawer(r);
      const app = r.shell.app;
      const head = [...(drawer?.querySelectorAll('.to-app-head') ?? [])].find((h) => h.querySelector('a')?.getAttribute('href') === routeHash(app ?? ''));
      const b = head?.querySelector<HTMLElement>('to-templates > button');
      if (!b) return '(no templates)';
      await userEvent.click(b, { force: true } as never);
      return '';
    }
    case 'search': {
      // The drawer's search by its key. On a phone the way there is the menu button, which is the drawer step.
      if (r.size !== 'desktop') return '(a key: no keyboard)';
      await userEvent.keyboard('{Control>}k{/Control}');
      return '';
    }
    case 'pinch':
      await pinch(r, s.wider);
      return '';
    case 'keyboard': {
      if (!r.vv) return '';
      r.vv.height = s.up ? innerHeight - KEYBOARD : innerHeight;
      r.vv.dispatchEvent(new Event('resize'));
      return '';
    }
    case 'route':
      r.shell.flushLink();
      r.backTo = location.hash;
      go(await templateLink(s.to));
      return '';
    case 'back':
      go(r.backTo || (await templateLink(FAMILIES[r.family][0])));
      return '';
  }
}

/* ---------- the rules ---------- */

class Broken extends Error {}
/** Where the focus was when the step began. */
let focusBefore: Element | null = null;
/** The ids of known problems met so far (test/walks-known.ts), which do not fail a walk. */
const met = new Set<string>();
function broke(r: Real, rule: string, detail: string): void {
  const known = KNOWN.find((k) => k.rule === rule && k.matches.test(detail));
  if (known) return void met.add(known.id);
  throw new Broken(`walk broke "${rule}": ${detail}\n  in ${r.family} at ${r.size} size, after ${r.log.length} steps:\n${r.log.map((l, i) => `    ${i + 1}. ${l}`).join('\n')}`);
}

/** An element's accessible name from aria-label, or from the elements in aria-labelledby. */
function nameOf(el: Element): string {
  return nameOfEl(el);
}
const nameOfEl = (el: Element) =>
  (
    el.getAttribute('aria-label') ??
    (el.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .map((id) => (id ? (document.getElementById(id)?.textContent ?? '') : ''))
      .join(' ')
  ).trim();

/** The boxes around an element, up to its top layer, that hide what overflows them sideways. */
function clipped(el: Element, rect: DOMRect, cache: Map<Element, string>): { left: number; right: number } {
  let [left, right] = [rect.left, rect.right];
  for (let at = el.parentElement; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
    let ox = cache.get(at);
    if (ox === undefined) cache.set(at, (ox = getComputedStyle(at).overflowX));
    if (ox !== 'visible') {
      const b = at.getBoundingClientRect();
      [left, right] = [Math.max(left, b.left), Math.min(right, b.right)];
    }
    if (at.matches('dialog[open], [popover]:popover-open')) break;
  }
  return { left, right };
}

/** On a phone, Undo in a bar that is shown is inside the visible window, at any scroll position of the bar. */
function undoOnScreen(r: Real, bar: HTMLElement, h: number) {
  const undo = bar.querySelector<HTMLElement>('button.cmd-kit-undo');
  if (!undo) return broke(r, 'undo', `the bar has no Undo`);
  const u = undo.getBoundingClientRect();
  const view = bar.getBoundingClientRect();
  const end = Math.min(innerWidth, view.right);
  if (u.left < Math.max(0, view.left) - 1 || u.right > end + 1 || u.top < -1 || u.bottom > h + 1)
    broke(
      r,
      'undo',
      `Undo is at ${Math.round(u.left)},${Math.round(u.top)}–${Math.round(u.right)},${Math.round(u.bottom)}, outside the bar's visible ${Math.round(Math.max(0, view.left))}–${Math.round(end)} in a window ${innerWidth}×${h}`,
    );
}

/** What Tab or a swipe can reach. */
const REACHABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
/**
 * Whether an element that a transform moved is outside the window only because of scrolling: it is inside all the boxes
 * that clip it and inside the scrollable content. An example is a map's pin above the visible part of the column.
 */
function scrolledAway(at: HTMLElement, b: DOMRect): boolean {
  for (let p = at.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const r = p.getBoundingClientRect();
    if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight) {
      const top = r.top - p.scrollTop;
      return b.bottom > top && b.top < top + p.scrollHeight && b.right > r.left && b.left < r.right;
    }
    if (b.bottom <= r.top || b.top >= r.bottom || b.right <= r.left || b.left >= r.right) return false;
  }
  return false;
}
/**
 * The first focusable element that a person cannot see, because an ancestor is faded out (opacity 0 and no pointer
 * events, so not a hover effect) or moved by a transform out of a visible window `h` tall. Returns '' if there is none.
 * The skip link is an exception, since it appears on focus.
 */
function hiddenReachable(h: number): string {
  const looks = new Map<Element, CSSStyleDeclaration>();
  const look = (el: Element) => looks.get(el) ?? looks.set(el, getComputedStyle(el)).get(el)!;
  for (const el of document.querySelectorAll<HTMLElement>(REACHABLE)) {
    // The skip link is off the screen until it has the focus, by design.
    if (el.closest('[inert], [aria-hidden="true"], .to-skip') || !el.checkVisibility({ visibilityProperty: true })) continue;
    for (let at: HTMLElement | null = el; at && at !== document.body; at = at.parentElement) {
      const s = look(at);
      if (s.opacity === '0' && s.pointerEvents === 'none') return `${describeEl(el)} can be reached though ${describeEl(at)} is faded away: it is not inert`;
      if (s.transform.startsWith('matrix')) {
        const b = at.getBoundingClientRect();
        if (b.width && b.height && (b.top >= h - 1 || b.bottom <= 1 || b.left >= innerWidth - 1 || b.right <= 1) && !scrolledAway(at, b))
          return `${describeEl(el)} can be reached though ${describeEl(at)} is slid out of the window: it is not inert`;
      }
    }
  }
  return '';
}

function check(r: Real, s: Step, before: Layer[]) {
  const at = document.activeElement;
  const ed = editorOf(r);

  // errors
  if (r.errors.length) broke(r, 'errors', r.errors.splice(0).join('; '));

  // modal
  const modals = [...document.querySelectorAll('dialog:modal')].filter((d) => !d.querySelector('dialog:modal'));
  if (modals.length > 1) broke(r, 'modal', `${modals.length} modal dialogs open: ${modals.map(describeEl).join(', ')}`);
  if (stacked.length) broke(r, 'modal', stacked.splice(0).join('; '));

  // focus
  const inLayer = (l: Layer) => !!at && l.el.contains(at);
  const topModal = [...r.layers].reverse().find((l) => l.el.matches('dialog:modal'));
  // Tab past the ends of a modal, or of the page, moves the focus to the browser's own controls, because a native
  // <dialog> does not trap it. In the test's frame it lands on the body. There is then nothing to check until a Tab or
  // a tap returns it.
  if (s.kind === 'key' && (s.key === 'Tab' || s.key === 'Shift+Tab') && (at === document.body || !document.hasFocus())) r.out = true;
  else if (at !== document.body) r.out = false;
  const away = !document.hasFocus() || r.out;
  if (away) {
    // The focus is outside the page.
  } else if (topModal) {
    const above = r.layers.slice(r.layers.indexOf(topModal));
    if (!above.some(inLayer)) broke(r, 'focus', `a modal is open (${describeEl(topModal.el)}) and the focus is outside it, on ${describeEl(at)}`);
  } else if (!at || at === document.body || !(at.closest('to-chrome, to-find, .to-skip') || r.layers.some(inLayer))) {
    broke(r, 'focus', `the focus is on ${describeEl(at)}, not in the document, the chrome or anything open`);
  }
  if (at && at !== document.body && at.closest('[aria-hidden="true"], [inert]'))
    broke(r, 'focus', `${describeEl(at)} has the focus inside ${describeEl(at.closest('[aria-hidden="true"], [inert]'))}, which is hidden from a screen reader`);

  // back: Escape, or a tap outside a dialog, closed the topmost thing and nothing else opened.
  const closed = before.filter((l) => !r.layers.some((x) => x.el === l.el));
  const opened = r.layers.filter((l) => !before.some((x) => x.el === l.el));
  const last = before[before.length - 1];
  if ((s.kind === 'key' && s.key === 'Escape') || (s.kind === 'tap-outside' && last?.el.matches('dialog'))) {
    if (last && closed.length === 1 && closed[0] === last && !opened.length && last.kind !== 'context') {
      const was = openedFrom.get(last.el);
      const hit = tappedFor.get(last.el);
      const onTapped = !!hit && !!at && (hit.contains(at) || at.contains(hit) || hit.closest('td, th, li, [role=gridcell], [role=option]')?.contains(at) === true);
      // It may never have had the focus (a popover beside the focused button), and the focus did not move.
      const stayed = !!focusBefore && !last.el.contains(focusBefore) && at === focusBefore;
      // A command's dialog opened from a button gives the focus to the text it acts on.
      const onWords = !!was?.matches('button, [role^=menuitem]') && !!at?.closest('to-text') && !!editorOf(r)?.contains(at);
      if (was && was !== document.body && was.isConnected && (was as HTMLElement).offsetParent !== null && at !== was && !onTapped && !onWords && !stayed)
        broke(r, 'back', `${describeEl(last.el)} closed and the focus is on ${describeEl(at)}, not back on ${describeEl(was)} where it was when it opened`);
    }
  }

  // window
  if (window.scrollX || window.scrollY) broke(r, 'window', `the window scrolled to ${window.scrollX}, ${window.scrollY}`);
  // The shell around the column does not scroll either (kit/ui/chrome.ts).
  for (const box of r.shell.querySelectorAll<HTMLElement>('to-chrome, .to-column'))
    if (box.scrollTop || box.scrollLeft) broke(r, 'window', `${describeEl(box)} scrolled to ${box.scrollLeft}, ${box.scrollTop}: only the column scrolls`);

  // link
  if (r.shell.app && ed && !r.shell.sealed && !r.shell.unreadable) {
    r.shell.flushLink();
    const { app, payload } = parseHash(location.hash);
    if (app === r.shell.app && payload) {
      const link = decodeDoc(payload);
      const held = (r.shell as unknown as { doc: string }).doc;
      if (link !== held) broke(r, 'link', `the address holds another document than the shell:\n${JSON.stringify(link).slice(0, 300)}\n  ≠\n${JSON.stringify(held).slice(0, 300)}`);
      const back = write(parse(link));
      if (back !== link)
        broke(r, 'link', `the document in the address is not written back as it is read: ${JSON.stringify(link).slice(0, 300)}\n  written back: ${JSON.stringify(back).slice(0, 300)}`);
      const value = ed.value as string;
      if (!r.shell.fresh && appOf(app)!.title(value) && takeHead(link, ENVELOPE_KEYS)[1] !== takeHead(value, ENVELOPE_KEYS)[1])
        broke(r, 'link', `the address is not the document the editor holds:\n${JSON.stringify(link).slice(0, 300)}\n  ≠\n${JSON.stringify(value).slice(0, 300)}`);
    }
  }

  // bar
  const chrome = r.shell.querySelector('to-chrome');
  const bar = [...(ed?.querySelectorAll('to-bar') ?? [])].find((b) => visible(b as Element) && !(b as Element).closest('dialog, [popover]')) as HTMLElement | undefined;
  const reading = r.size === 'phone' && !chrome?.hasAttribute('indoc') && ed?.getAttribute('data-bar') !== 'always';
  if (bar && !presenting(ed) && !reading && !document.documentElement.hasAttribute('data-context-row')) {
    const look = getComputedStyle(bar);
    if (look.opacity === '1' && look.transform === 'none') {
      const b = bar.getBoundingClientRect();
      const h = r.vv?.height ?? innerHeight;
      if (b.top < -1 || b.bottom > h + 1 || b.left < -1 || b.right > innerWidth + 1)
        broke(r, 'bar', `the bar is at ${Math.round(b.left)},${Math.round(b.top)}–${Math.round(b.right)},${Math.round(b.bottom)}, outside the visible window ${innerWidth}×${h}`);
      const stops = [...bar.querySelectorAll<HTMLElement>('button')]
        .filter((x) => !x.closest('[popover], dialog') && x.offsetParent !== null)
        .map((x) => x.getBoundingClientRect())
        .filter((x) => x.height > 0);
      if (stops.length) {
        const tops = stops.map((x) => x.top);
        const least = Math.min(...stops.map((x) => x.height));
        if (Math.max(...tops) - Math.min(...tops) >= least / 2)
          broke(r, 'bar', `the bar is more than one row: its buttons' tops run from ${Math.round(Math.min(...tops))} to ${Math.round(Math.max(...tops))}`);
      }
      // undo: on a phone Undo is pinned at the bar's end, outside its scroll.
      if (r.size === 'phone') undoOnScreen(r, bar, h);
    }
  }

  // hidden
  const unseen = hiddenReachable(r.vv?.height ?? innerHeight);
  if (unseen) broke(r, 'hidden', unseen);

  // overflow
  if (document.documentElement.scrollWidth > innerWidth) broke(r, 'overflow', `the page is ${document.documentElement.scrollWidth}px wide in a ${innerWidth}px window`);
  const cache = new Map<Element, string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || seen.has(el) || !(n.textContent ?? '').trim() || el.closest('script, style, template, .sr-only, [aria-hidden="true"], .to-skip')) continue;
    seen.add(el);
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    const { left, right } = clipped(el, rect, cache);
    if (right - left <= 1) continue;
    if (right > innerWidth + 1 || left < -1) broke(r, 'overflow', `${describeEl(el)} runs off the screen sideways: ${Math.round(left)}–${Math.round(right)} in a ${innerWidth}px window`);
  }

  // names
  for (const l of r.layers) if (!l.el.matches('[aria-hidden="true"]') && !nameOf(l.el)) broke(r, 'names', `${describeEl(l.el)} is open with no accessible name`);

  // keystroke
  if (slowWord) {
    const w = slowWord;
    slowWord = '';
    broke(r, 'keystroke', w);
  }
}

/* ---------- the walk as fast-check commands ---------- */

class Walk implements fc.AsyncCommand<Model, Real> {
  constructor(readonly step: Step) {}
  check(m: Readonly<Model>) {
    // A walk has STEPS steps. More are drawn, because a step that is not possible is skipped, and the rest are not run.
    if ((current?.log.length ?? 0) >= STEPS) return false;
    const step = this.step;
    return allowed(step, m as Model, step.kind === 'command' ? registered().find((c) => c.id === step.id) : undefined);
  }
  async run(m: Model, r: Real) {
    const before = r.layers;
    focusBefore = document.activeElement;
    const note = await act(this.step, r);
    await settle(r);
    r.log.push(`${stepName(this.step)}${note ? ` ${note}` : ''}  [the focus then on ${describeEl(document.activeElement)}]`);
    // The model copies its state from the page: what is open, the app, presenting, scrolled, the keyboard.
    r.layers = openNow(before);
    for (const l of r.layers) if (!before.includes(l) && tapped) tappedFor.set(l.el, tapped);
    tapped = null;
    // If a modal is open, only the topmost one counts, since nothing behind it can be reached.
    const top = [...r.layers].reverse().find((l) => l.el.matches('dialog:modal')) ?? r.layers[r.layers.length - 1];
    m.open = top?.kind ?? null;
    m.focusWas = top ? describeEl(openedFrom.get(top.el) ?? null) : null;
    m.app = r.shell.app ?? '';
    m.mode = presenting(editorOf(r)) ? 'presenting' : 'editing';
    m.scrolled = (column(r)?.scrollTop ?? 0) > 0;
    m.keyboard = !!r.vv && r.vv.height < innerHeight;
    check(r, this.step, before);
  }
  toString() {
    return stepName(this.step);
  }
}

/**
 * The steps for a family of apps: its commands (with a higher weight, as there are many), keys, words, taps and the
 * shell's own.
 */
function stepsOf(family: string): fc.Arbitrary<Walk>[] {
  // Sorted, so that a seed gives the same walk whatever the order of registration.
  const ids = familyCommands(registered(), family)
    .map((c) => c.id)
    .sort();
  const others = [...FAMILIES[family].slice(1), ...(FAMILIES[family].length > 1 ? [] : ['write'])];
  const commandArb = fc.constantFrom(...ids).map((id) => new Walk({ kind: 'command', id }));
  return [
    commandArb,
    commandArb,
    commandArb,
    fc.constantFrom(...KEYS).map((key) => new Walk({ kind: 'key', key })),
    fc.constantFrom(...KEYS).map((key) => new Walk({ kind: 'key', key })),
    fc.constantFrom(...WORDS).map((word) => new Walk({ kind: 'type', word })),
    fc.constant(new Walk({ kind: 'tap-outside' })),
    fc.double({ min: 0, max: 1, noNaN: true }).map((at) => new Walk({ kind: 'tap-doc', at })),
    fc.double({ min: 0, max: 1, noNaN: true }).map((at) => new Walk({ kind: 'tap-doc', at })),
    fc.integer({ min: -600, max: 600 }).map((by) => new Walk({ kind: 'scroll', by })),
    fc.constant(new Walk({ kind: 'drawer' })),
    fc.nat(20).map((nth) => new Walk({ kind: 'menu', nth })),
    fc.constant(new Walk({ kind: 'share' })),
    fc.constant(new Walk({ kind: 'templates' })),
    fc.constant(new Walk({ kind: 'search' })),
    fc.boolean().map((wider) => new Walk({ kind: 'pinch', wider })),
    fc.boolean().map((up) => new Walk({ kind: 'keyboard', up })),
    fc.constantFrom(...others).map((to) => new Walk({ kind: 'route', to })),
    fc.constant(new Walk({ kind: 'back' })),
  ];
}

/** The start of a walk: the app open on its first template, nothing else open, no keyboard, the normal size. */
async function start(app: string, family: string, size: Size): Promise<{ model: Model; real: Real }> {
  stepSize(0);
  slowWord = '';
  stacked.length = 0;
  let vv: FakeVV | null = null;
  if (size === 'phone') vv = fakeViewport();
  const shell = await mount(await templateLink(app));
  const real: Real = { shell, family, size, vv, log: [], layers: [], backTo: '', errors: [], out: false };
  await until(() => !!shell.editor && !!(shell.editor as Ed).updateComplete, 5000);
  await until(() => inScope(app).length > 0);
  await settle(real);
  real.layers = openNow([]);
  return { model: { app, home: app, mode: 'editing', open: null, focusWas: null, scrolled: false, size, keyboard: false }, real };
}

let current: Real | null = null;
const onError = (e: ErrorEvent | PromiseRejectionEvent) => {
  const reason = 'reason' in e ? e.reason : e.error;
  const message = String(reason?.message ?? reason ?? (e as ErrorEvent).message);
  // Errors from the test browser and not from the page: a refused clipboard, an image or a map tile that cannot load,
  // and errors in other frames.
  if (/clipboard|Document is not focused|NotAllowedError|Failed to fetch|NetworkError|ResizeObserver loop|play\(\) request/i.test(message)) return;
  current?.errors.push(message);
};

beforeEach(() => {
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(window, 'print').mockImplementation(() => undefined);
  vi.spyOn(window, 'confirm').mockImplementation(() => false);
  vi.spyOn(window, 'alert').mockImplementation(() => undefined);
  vi.spyOn(window, 'prompt').mockImplementation(() => null);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onError);
  watchOpening();
});
afterEach(async () => {
  window.removeEventListener('error', onError);
  window.removeEventListener('unhandledrejection', onError);
  unwatchOpening();
  vi.restoreAllMocks();
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: REAL_VV });
  await coarse(false);
  stepSize(0);
  history.replaceState(null, '', location.pathname);
});
afterAll(() => page.viewport(414, 896));

/**
 * A family's walk as fast-check commands, always DRAWN long. fc.commands draws a random length with no minimum, so its
 * length generator is replaced by one that always gives DRAWN and still shrinks, so that a failure is reduced to the
 * fewest steps. Throws if fast-check's internals change.
 */
function walkOf(family: string): fc.Arbitrary<Iterable<Walk>> {
  const arb = fc.commands(stepsOf(family), { maxCommands: DRAWN, size: 'max', replayPath: REPLAY }) as unknown as { lengthArb: fc.Arbitrary<number> };
  const length = arb.lengthArb;
  if (!length?.shrink) throw new Error('fast-check’s commands no longer have a lengthArb: see walkOf');
  arb.lengthArb = Object.assign(Object.create(Object.getPrototypeOf(length)), length, { generate: () => new fc.Value(DRAWN, undefined) });
  return arb as unknown as fc.Arbitrary<Iterable<Walk>>;
}

/** In the default suite each family and size has a fixed seed, so it is the same walk each time. */
const fixedSeed = (family: string, size: Size) => [...`${family}:${size}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

for (const size of ['phone', 'desktop'] as Size[])
  describe(`walks at a ${size}'s size`, () => {
    for (const family of Object.keys(FAMILIES))
      test(`${family} (${FAMILIES[family].join(', ')}): the chrome's invariants hold after every step`, { timeout: Math.max(120_000, STEPS * RUNS * 2_000) }, async () => {
        await page.viewport(...SIZES[size]);
        await coarse(size === 'phone');
        // The apps in the family with commands in the registry.
        for (const id of FAMILIES[family]) {
          const cmds = await appOf(id)!.commands?.();
          if (cmds) register(cmds.default);
        }
        const seed = SEED ?? (FRESH ? Date.now() ^ fixedSeed(family, size) : fixedSeed(family, size));
        console.log(`walk ${family} at ${size}: seed ${seed}${PATH ? `, path ${PATH}` : ''}`);
        await fc.assert(
          fc.asyncProperty(fc.constantFrom(...FAMILIES[family]), walkOf(family), async (app, steps) => {
            const setup = await start(app, family, size);
            current = setup.real;
            await fc.asyncModelRun(() => setup, steps);
          }),
          { numRuns: RUNS, seed, path: PATH, interruptAfterTimeLimit: Math.max(100_000, STEPS * RUNS * 600), markInterruptAsFailure: false },
        );
        console.log(`  ${current?.log.length ?? 0} steps in the last walk`);
        if (met.size) console.log(`  known findings met: ${[...met].join(', ')}`);
      });
  });

// For each app on a phone, with its bar shown and scrolled to either end, Undo is inside the visible window.
test('on a phone Undo is on the screen in all apps, wherever the bar is scrolled', { timeout: 120_000 }, async () => {
  await page.viewport(...SIZES.phone);
  await coarse(true);
  const all = Object.entries(FAMILIES).flatMap(([family, ids]) => ids.map((app) => [app, family] as const));
  expect(all.length).toBe(10);
  for (const [app, family] of all) {
    const { real } = await start(app, family, 'phone');
    current = real;
    const chrome = real.shell.querySelector<HTMLElement & { indoc: boolean }>('to-chrome')!;
    const bar = [...editorOf(real).querySelectorAll('to-bar')].find((b) => visible(b as Element) && !(b as Element).closest('dialog, [popover]')) as HTMLElement;
    expect(bar, app).toBeTruthy();
    // Put the focus in the bar, which counts as the document's, so the bar is shown. The bar must be shown first,
    // because a hidden bar is inert (kit/ui/chrome.ts) and its buttons cannot be focused.
    for (const c of document.querySelectorAll<HTMLElement & { hide(): void }>('to-context')) c.hide();
    chrome.indoc = true;
    await settle(real);
    bar.querySelector<HTMLElement>('button:not([disabled])')!.focus();
    await settle(real);
    expect(bar.contains(document.activeElement), app).toBe(true);
    expect(document.documentElement.hasAttribute('data-context-row'), app).toBe(false);
    // The bar is shown, since the rule skips a hidden one.
    await until(() => getComputedStyle(bar).opacity === '1' && getComputedStyle(bar).transform === 'none').catch(() => undefined);
    expect([getComputedStyle(bar).opacity, getComputedStyle(bar).transform], app).toEqual(['1', 'none']);
    expect(bar.querySelector('button.cmd-kit-undo'), app).toBeTruthy();
    for (const to of [0, 100_000]) {
      bar.scrollLeft = to;
      await frame();
      check(real, { kind: 'key', key: 'ArrowDown' }, real.layers);
    }
  }
});

// Checks that each rule fails on the fault it is for.
test('each rule reports the fault it is for', async () => {
  await page.viewport(...SIZES.desktop);
  await coarse(false);
  const { real } = await start('write', 'text', 'desktop');
  current = real;
  const step: Step = { kind: 'key', key: 'ArrowDown' };
  const words = real.shell.querySelector<HTMLElement>('to-write-editor to-text .tx')!;
  words.focus();
  const breaks = (fault: () => () => void): string => {
    const undo = fault();
    try {
      real.layers = openNow([]);
      check(real, step, real.layers);
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      undo();
      real.layers = openNow([]);
      words.focus();
    }
  };
  const add = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text = ''): HTMLElementTagNameMap[K] => {
    const el = document.createElement(tag);
    el.style.cssText = css;
    el.textContent = text;
    document.body.append(el);
    return el;
  };
  expect(breaks(() => () => undefined)).toBe('');
  expect(
    breaks(() => {
      const d = add('div', 'position:fixed;top:10px;left:1300px;width:400px', 'Words off the edge');
      return () => d.remove();
    }),
  ).toMatch(/^walk broke "overflow": <div> "Words off the edge" runs off the screen sideways/);
  expect(
    breaks(() => {
      const b = add('button', 'position:fixed;top:0;left:0', 'Stray');
      b.focus();
      return () => b.remove();
    }),
  ).toMatch(/^walk broke "focus": the focus is on <button> "Stray"/);
  expect(
    breaks(() => {
      const ed = real.shell.editor!;
      ed.setAttribute('aria-hidden', 'true');
      return () => ed.removeAttribute('aria-hidden');
    }),
  ).toMatch(/^walk broke "focus": .* which is hidden from a screen reader/);
  expect(
    breaks(() => {
      const d = add('dialog', '', '');
      d.append(document.createElement('button'));
      d.showModal();
      return () => (d.close(), d.remove());
    }),
  ).toMatch(/^walk broke "names": <dialog> .*is open with no accessible name/);
  expect(
    breaks(() => {
      const [a, b] = [add('dialog', ''), add('dialog', '')];
      for (const d of [a, b]) (d.setAttribute('aria-label', 'A dialog'), d.showModal());
      return () => ((stacked.length = 0), [a, b].forEach((d) => (d.close(), d.remove())));
    }),
  ).toMatch(/^walk broke "modal": 2 modal dialogs open/);
  // A modal shown over another counts even if it closed again before the step ended.
  expect(
    breaks(() => {
      const [a, b] = [add('dialog', ''), add('dialog', '')];
      for (const d of [a, b]) (d.setAttribute('aria-label', 'A dialog'), d.showModal());
      b.close();
      return () => ((stacked.length = 0), [a, b].forEach((d) => (d.close(), d.remove())));
    }),
  ).toMatch(/^walk broke "modal": <dialog> "A dialog" was shown over <dialog> "A dialog"/);
  expect(
    breaks(() => {
      const bar = real.shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
      const was = bar.style.cssText;
      bar.style.cssText = 'flex-wrap:wrap;width:200px;overflow:visible';
      return () => (bar.style.cssText = was);
    }),
  ).toMatch(/^walk broke "bar": the bar is more than one row/);
  expect(
    breaks(() => {
      const was = location.hash;
      history.replaceState(history.state, '', routeHash('write', encodeDoc('# Another\n')));
      return () => history.replaceState(history.state, '', was);
    }),
  ).toMatch(/^walk broke "link": the address holds another document than the shell/);
  expect(
    breaks(() => {
      const chrome = real.shell.querySelector<HTMLElement>('to-chrome')!;
      const pad = add('div', 'height:3000px;flex-shrink:0');
      const was = chrome.style.overflow;
      chrome.style.overflow = 'hidden';
      chrome.append(pad);
      chrome.scrollTop = 40;
      return () => (pad.remove(), (chrome.style.overflow = was), (chrome.scrollTop = 0));
    }),
  ).toMatch(/^walk broke "window": <to-chrome[.>].* scrolled to 0, 40: only the column scrolls/);
  expect(
    breaks(() => {
      const bar = real.shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
      const was = bar.style.cssText;
      bar.style.cssText = 'opacity:0;pointer-events:none';
      return () => (bar.style.cssText = was);
    }),
  ).toMatch(/^walk broke "hidden": <button.* can be reached though <to-bar.write-bar> .*is faded away/);
  expect(
    breaks(() => {
      const bar = real.shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
      const was = bar.style.cssText;
      bar.style.cssText = 'transform:translateY(200vh)';
      return () => (bar.style.cssText = was);
    }),
  ).toMatch(/^walk broke "hidden": .* is slid out of the window/);
  // An element placed by a transform inside the scrolled column (a map's pin) and scrolled away with it is not hidden,
  // because scrolling brings it back. One moved out of the box that clips it (a pin panned off its map) is.
  const pinned = (pan: number) =>
    breaks(() => {
      const column = real.shell.querySelector<HTMLElement>('.to-main')!;
      const map = document.createElement('div');
      map.style.cssText = 'position:relative;height:300px;overflow:hidden';
      const pin = document.createElement('div');
      pin.tabIndex = 0;
      pin.textContent = 'A pin';
      pin.style.cssText = `position:absolute;left:0;top:0;transform:translate(20px, ${pan}px)`;
      map.append(pin);
      const pad = document.createElement('div');
      pad.style.cssText = 'height:3000px';
      column.prepend(map);
      column.append(pad);
      column.scrollTop = 1000;
      return () => (map.remove(), pad.remove(), (column.scrollTop = 0));
    });
  expect(pinned(100)).toBe('');
  expect(pinned(-400)).toMatch(/^walk broke "hidden": <div> "A pin" .* is slid out of the window/);
  expect(
    breaks(() => {
      const bar = real.shell.querySelector<HTMLElement>('to-write-editor to-bar')!;
      bar.style.cssText = 'opacity:0;pointer-events:none';
      bar.inert = true;
      return () => ((bar.style.cssText = ''), (bar.inert = false));
    }),
  ).toBe('');
  expect(
    breaks(() => {
      slowWord = '"tiny" took 20 ms a letter';
      return () => (slowWord = '');
    }),
  ).toMatch(/^walk broke "keystroke"/);
  expect(
    breaks(() => {
      real.errors.push('boom');
      return () => undefined;
    }),
  ).toMatch(/^walk broke "errors": boom/);
  // back: a dialog opened from the text is closed by Escape. The focus back in the text passes, and anywhere else
  // fails.
  const escape: Step = { kind: 'key', key: 'Escape' };
  const elsewhere = [...real.shell.querySelectorAll<HTMLElement>('to-chrome button')].find((b) => visible(b) && !b.closest('to-write-editor'))!;
  expect(elsewhere).toBeTruthy();
  const closedOnto = (to: HTMLElement): string => {
    words.focus();
    const d = add('dialog', '');
    d.setAttribute('aria-label', 'A dialog');
    const inside = d.appendChild(document.createElement('button'));
    d.showModal();
    openedFrom.set(d, words);
    inside.focus();
    const before = openNow([]);
    focusBefore = inside;
    d.close();
    d.remove();
    to.focus();
    try {
      check(real, escape, before);
      return '';
    } catch (e) {
      return (e as Error).message;
    } finally {
      focusBefore = null;
      real.layers = openNow([]);
      words.focus();
    }
  };
  expect(closedOnto(words)).toBe('');
  expect(closedOnto(elsewhere)).toMatch(/^walk broke "back": <dialog> "A dialog" closed and the focus is on .* not back on .*\.tx.* where it was when it opened/);
});
