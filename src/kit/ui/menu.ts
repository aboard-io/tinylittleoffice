/**
 * <to-menu>: a button that opens a menu in a popover. It is placed by hand inside the visual viewport, so it stays
 * above a phone's keyboard. `menuKey` has the keys, which every menu and listbox shares. The focused item is the
 * highlighted one, and a mouse over an item focuses it. Opened with a key, the first item has the focus. Opened with
 * a pointer, the menu has it.
 *
 * - `keep`: for a menu that acts on an editor's selection. A pointer does not move the focus, so a phone's keyboard
 *   stays up. Opened with a key, its items do take the focus.
 * - An item with `actions` is a row: one stop for Up and Down, with Left and Right between its actions.
 * - An item with `items` opens a submenu in the menu's place. Its first row goes back. Right and Left swap in a
 *   right-to-left language.
 * - `filter`: letters typed narrow the list to items with a word that starts with them, ignoring case and accents.
 *   Backspace removes a letter, and Escape clears them and then closes the menu.
 * - `buttonless`: the page opens it with `openAt` beside a row, an item or a heading, which gets the focus back.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { ChevronLeft, ChevronRight } from 'lucide';
import { icon, UI, type IconNode } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { fold } from '../share/search.ts';
import { cmdClass, keysAria, keysKbd } from './bar.ts';
import { room } from './scroll.ts';

export interface MenuItem {
  /** A command's id. It gives the item its class (bar.ts cmdClass). */
  id?: string;
  label: string;
  icon?: IconNode;
  /** A color, shown as a dot instead of the icon. */
  swatch?: string;
  /** A second, smaller line. */
  hint?: string;
  /** The heading the item goes under. */
  group?: string;
  disabled?: boolean;
  /** It destroys something, so it is drawn in the danger color. */
  danger?: boolean;
  /** The keys that do the same ("Mod+Shift+L"), shown at the item's end. */
  keys?: string;
  /** If set, the item is a checkbox (role=menuitemcheckbox). */
  checked?: boolean;
  /**
   * If set, the item is a row with these icon buttons at its end, each a menu item, as for the Download menu's
   * formats. The item's own `does` is not called.
   */
  actions?: MenuAction[];
  /** A submenu's items. The item's `does` is not called. */
  items?: MenuItem[];
  does(): void;
}

/** One of a row's actions. The label is its accessible name and tooltip. */
export interface MenuAction {
  icon: IconNode;
  label: string;
  does(): void;
}

/**
 * Places a popover beside what opened it, inside the visual viewport: below, or above if only that side has room, or
 * on the larger side with a height that fits. Its left edge is at the opener's left. If that would run off the
 * screen, its right edge is at the opener's right.
 */
export function place(pop: HTMLElement, anchor: HTMLElement, gap = 4) {
  const box = room();
  const [top0, left0, vw, vh] = [box.top, box.left, box.right - box.left, box.bottom - box.top];
  const a = anchor.getBoundingClientRect();
  const below = top0 + vh - a.bottom - 2 * gap;
  const above = a.top - top0 - 2 * gap;
  pop.style.maxHeight = `${Math.max(120, vh - 2 * gap)}px`;
  let r = pop.getBoundingClientRect();
  const under = r.height <= below || (r.height > above && below >= above);
  if (r.height > (under ? below : above)) {
    pop.style.maxHeight = `${Math.max(120, under ? below : above)}px`;
    r = pop.getBoundingClientRect();
  }
  let top = under ? a.bottom + gap : a.top - gap - r.height;
  top = Math.max(top0 + gap, Math.min(top, top0 + vh - r.height - gap));
  let left = a.left;
  if (left + r.width > left0 + vw - gap) left = a.right - r.width;
  left = Math.max(left0 + gap, Math.min(left, left0 + vw - r.width - gap));
  pop.style.top = `${Math.round(top)}px`;
  pop.style.left = `${Math.round(left)}px`;
}

let n = 0;

/** Whether the last input was a pointer rather than a key. A menu opened with a pointer focuses itself, not its first item. */
let byPointer = false;
/** Where and when a pointer last pressed, by performance.now(). */
let pressed: Spot | null = null;
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn']);
if (typeof document !== 'undefined') {
  const press = (e: MouseEvent) => (pressed = { x: e.clientX, y: e.clientY, at: performance.now() });
  document.addEventListener('pointerdown', (e) => ((byPointer = true), press(e)), true);
  // A click made by a key (Enter on a button) has detail 0 and no position.
  document.addEventListener('click', (e) => e.detail > 0 && press(e), true);
  document.addEventListener('keydown', (e) => !MODIFIERS.has(e.key) && (byPointer = false), true);
}
/** Whether a pointer opened what is opening now. */
export const openedByPointer = () => byPointer;

/** A place on the screen and a time. */
interface Spot {
  x: number;
  y: number;
  at: number;
}
/** A finger's width. A press this close to the opening one counts as the same press. */
const SPOT_PX = 24;
/** How long after a list opens such a press is ignored, in ms. */
const SPOT_MS = 500;

/**
 * Ignores a press that would choose a row by accident because the list opened under the finger (the templates' dialog
 * covers the whole screen). A second press within SPOT_PX of the opening one and SPOT_MS after it is ignored, as from
 * a double tap or a slow tap. Each ignored press restarts the time.
 *
 * Call `open()` when the list opens, and use `down` and `stops` on the list's pointerdown and click in the capture
 * phase. The decision is made at pointerdown and holds for the click. A click with no pointerdown in the list is
 * judged by where it lands. A key's click (detail 0) is allowed.
 */
export class OpeningPress {
  private spot: Spot | null = null;
  /** Whether the current press is ignored. Null when no press began in the list. */
  private held: boolean | null = null;
  open() {
    const now = performance.now();
    this.spot = byPointer && pressed && now - pressed.at < SPOT_MS ? { ...pressed, at: now } : null;
    this.held = null;
  }
  /** Whether this press repeats the opening one. If so, the time starts again. */
  private again(e: MouseEvent): boolean {
    const s = this.spot;
    const now = performance.now();
    if (!s || now - s.at > SPOT_MS || Math.hypot(e.clientX - s.x, e.clientY - s.y) > SPOT_PX) return false;
    s.at = now;
    return true;
  }
  /** The list's pointerdown handler, in the capture phase. */
  readonly down = { capture: true, handleEvent: (e: PointerEvent) => (this.held = this.again(e)) };
  /** For the list's click, in the capture phase. Stops the click and returns true when it repeats the opening press. */
  stops(e: MouseEvent): boolean {
    if (e.detail === 0) return false;
    const held = this.held ?? this.again(e);
    this.held = null;
    if (held) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    return held;
  }
}

/** The letters recently typed in each menu, for type-ahead. */
const typed = new WeakMap<HTMLElement, { s: string; at: number }>();
/** An item's name for type-ahead, without its hint. */
const nameOf = (el: HTMLElement) =>
  (el.closest('.to-menu-row')?.getAttribute('aria-label') ?? el.querySelector(':scope > [class$=-words] > span')?.textContent ?? el.textContent ?? '').trim().toLowerCase();
/** The row that an action is in, or null for a plain item. */
const rowOf = (el: Element | null) => el?.closest<HTMLElement>('.to-menu-row') ?? null;

/** Focuses an item and scrolls only the menu to show it. */
function land(box: HTMLElement, el: HTMLElement) {
  el.focus({ preventScroll: true });
  const [b, r] = [box.getBoundingClientRect(), el.getBoundingClientRect()];
  box.scrollTop += Math.max(0, r.bottom - b.bottom) + Math.min(0, r.top - b.top);
}
/**
 * Handles a key in a menu or listbox. Up and Down move and wrap around. Home, End, Page Up and Page Down go to the
 * ends. A letter goes to the next item that starts with it. Enter or Space clicks the item. Escape and Tab call
 * `close`, which returns the focus. Returns true, and stops the key, when it used it.
 */
export function menuKey(e: KeyboardEvent, box: HTMLElement, items: HTMLElement[], close: () => void, focused = document.activeElement as HTMLElement | null): boolean {
  if (e.isComposing) return false;
  const n = items.length;
  const at = items.indexOf(focused as HTMLElement);
  const go = (i: number) => n && land(box, items[((i % n) + n) % n]);
  switch (e.key) {
    case 'ArrowDown':
      go(at < 0 ? 0 : at + 1);
      break;
    case 'ArrowUp':
      go(at < 0 ? n - 1 : at - 1);
      break;
    case 'Home':
    case 'PageUp':
      go(0);
      break;
    case 'End':
    case 'PageDown':
      go(n - 1);
      break;
    case 'Enter':
    case ' ':
      if (at >= 0) items[at].click();
      break;
    case 'Escape':
    case 'Tab':
      close();
      break;
    default: {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || !n) return false;
      const now = Date.now();
      const last = typed.get(box);
      const key = e.key.toLowerCase();
      let s = (last && now - last.at < 800 ? last.s : '') + key;
      const find = (want: string, from: number) => {
        for (let k = 0; k < n; k++) {
          const el = items[(((from + k) % n) + n) % n];
          if (nameOf(el).startsWith(want)) return el;
        }
        return null;
      };
      // The same letter repeated goes through the items that start with it. Different letters find a longer name,
      // from this item on. If nothing matches, the search starts again with the last letter.
      const same = [...s].every((ch) => ch === key);
      let hit = same ? find(key, at + 1) : find(s, Math.max(0, at));
      if (!hit && !same) hit = find((s = key), at + 1);
      typed.set(box, { s, at: now });
      if (hit) land(box, hit);
    }
  }
  e.preventDefault();
  e.stopPropagation();
  return true;
}

/** Focuses the item under a mouse, so the arrow keys continue from it. */
export function hoverFocus(e: PointerEvent) {
  const el = e.currentTarget as HTMLElement;
  if (e.pointerType === 'mouse' && document.activeElement !== el && !el.matches(':disabled, [aria-disabled=true]')) el.focus({ preventScroll: true });
}

export class ToMenu extends LitElement {
  static properties = {
    label: {},
    icon: { attribute: false },
    /** A color, shown as a dot on the button instead of an icon. */
    swatch: {},
    items: { attribute: false },
    caret: { type: Boolean },
    iconOnly: { type: Boolean, attribute: 'icon-only' },
    keys: {},
    keep: { type: Boolean },
    filter: { type: Boolean },
    buttonless: { type: Boolean },
    query: { state: true },
    within: { state: true },
  };
  declare label: string;
  /** The element given to openAt: the menu is placed beside it and returns the focus to it. */
  private anchor: HTMLElement | null = null;
  declare icon: IconNode | null;
  declare swatch: string;
  declare items: MenuItem[];
  /** Draws a small arrow after the words. */
  declare caret: boolean;
  /** Shows only the icon. The label is the button's accessible name. */
  declare iconOnly: boolean;
  /** The keys that open it, shown at the button's end. */
  declare keys: string;
  /** A pointer does not move the focus, because the menu acts on an editor's selection. */
  declare keep: boolean;
  /** Letters typed narrow the items. */
  declare filter: boolean;
  /** Draws no button. The page opens the menu with `openAt`. */
  declare buttonless: boolean;
  /** The letters typed so far, with `filter`. */
  declare query: string;
  /** The item whose submenu is open, or null. */
  declare private within: MenuItem | null;
  /** A pointer opened a `keep` menu, so the focus stays where it was. */
  private kept = false;
  /** Whether a key is closing the menu (see closeByKey). */
  private byKey = false;
  /** What had the focus when a pointer opened the menu. It gets it back when a key closes the menu. */
  private cameFrom: HTMLElement | null = null;
  readonly uid = `to-menu-${++n}`;

  constructor() {
    super();
    this.label = '';
    this.icon = null;
    this.swatch = '';
    this.items = [];
    this.caret = false;
    this.iconOnly = false;
    this.keys = '';
    this.keep = false;
    this.filter = false;
    this.buttonless = false;
    this.query = '';
    this.within = null;
  }
  createRenderRoot() {
    return this;
  }
  /** The words on the button. A subclass may give a default. */
  protected labelText(): string {
    return this.label;
  }
  /** The menu's own button. There is none with `buttonless`. */
  get button(): HTMLButtonElement {
    return this.querySelector<HTMLButtonElement>(':scope > button')!;
  }
  /** What the menu is placed beside: the element given to `openAt`, its own button, or itself. */
  private get from(): HTMLElement {
    return this.anchor ?? this.querySelector<HTMLButtonElement>(':scope > button') ?? this;
  }
  get menu(): HTMLElement {
    return this.querySelector<HTMLElement>(':scope > [popover]')!;
  }
  get isOpen(): boolean {
    return this.menu?.matches(':popover-open') ?? false;
  }
  open() {
    if (!this.closest('[readonly]')) this.menu.showPopover();
  }
  /** Opens the menu beside `anchor` instead of its own button, so many openers can share one menu. */
  openAt(anchor: HTMLElement) {
    this.anchor = anchor;
    this.open();
  }
  close() {
    if (this.isOpen) this.menu.hidePopover();
  }
  /** The stops of Up and Down: every item, and the first action of a row. */
  private menuItems(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>('[role^=menuitem]:not([disabled])')].filter((el) => (rowOf(el)?.querySelector('[role=menuitem]') ?? el) === el);
  }
  private onToggle = (e: Event) => {
    const open = (e as ToggleEvent).newState === 'open';
    const from = this.from;
    from.setAttribute('aria-expanded', String(open));
    if (open) {
      place(this.menu, from);
      // Opened with a key, the first item takes the focus. Opened with a pointer, the menu does, except a `keep`
      // menu, which still gets the arrow keys.
      this.cameFrom = byPointer && !this.kept ? (document.activeElement as HTMLElement | null) : null;
      if (this.kept) document.addEventListener('keydown', this.onKeptKey, true);
      else if (byPointer) this.menu.focus({ preventScroll: true });
      else this.menuItems()[0]?.focus({ preventScroll: true });
      window.visualViewport?.addEventListener('resize', this.replace);
    } else {
      window.visualViewport?.removeEventListener('resize', this.replace);
      document.removeEventListener('keydown', this.onKeptKey, true);
      this.query = '';
      this.within = null;
      // Return the focus to the button, unless the click that closed the menu moved it. After a key, always return
      // it, because the browser would give it to what had it before the menu opened, such as the drawer's search. A
      // menu that a pointer opened returns it to what had it then.
      const back = this.cameFrom?.isConnected && this.cameFrom !== document.body && !this.menu.contains(this.cameFrom) ? this.cameFrom : from;
      if (this.byKey) back.focus();
      else if (document.activeElement === document.body || this.menu.contains(document.activeElement)) from.focus();
      this.byKey = false;
      this.cameFrom = null;
      this.anchor = null;
      this.kept = false;
    }
  };
  private replace = () => this.isOpen && place(this.menu, this.from);
  private onKey = (e: KeyboardEvent) => {
    if (this.filter && this.narrow(e)) return;
    const now = document.activeElement as HTMLElement | null;
    if (this.within && !e.isComposing && e.key === (this.rtl ? 'ArrowRight' : 'ArrowLeft')) return this.step(e, null);
    const row = rowOf(now);
    if (row && now && !e.isComposing) {
      const acts = [...row.querySelectorAll<HTMLElement>('[role=menuitem]')];
      const i = acts.indexOf(now);
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (by || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (by) acts[(i + by + acts.length) % acts.length].focus({ preventScroll: true });
        else now.click();
        return;
      }
    }
    // Up and Down in a row continue from its first action, which is the row's stop.
    menuKey(e, this.menu, this.menuItems(), this.closeByKey, row ? row.querySelector<HTMLElement>('[role=menuitem]') : now);
  };
  /** Handles a key that changes the letters typed in a `filter` menu. Returns true if it did. */
  private narrow(e: KeyboardEvent): boolean {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
    let q = this.query;
    if (e.key === 'Backspace' && q) q = q.slice(0, -1);
    else if (e.key === 'Escape' && q) q = '';
    else if (e.key.length === 1 && (e.key !== ' ' || q)) q += e.key;
    else return false;
    e.preventDefault();
    e.stopPropagation();
    this.query = q;
    void this.updateComplete.then(() => {
      (this.menuItems()[0] ?? this.menu).focus({ preventScroll: true });
      place(this.menu, this.from);
    });
    return true;
  }
  /** Whether an item matches the letters typed: a word of its name starts with them. */
  private stays(item: MenuItem): boolean {
    const q = fold(this.query.trim());
    return (
      !q ||
      fold(item.label)
        .split(/[\s\-–—/(),.…]+/)
        .some((w) => w.startsWith(q)) ||
      fold(item.label).startsWith(q)
    );
  }
  /** While a `keep` menu is open and the editor has the focus, Up and Down move the focus into the menu. */
  private onKeptKey = (e: KeyboardEvent) => {
    if (!this.isOpen || this.menu.contains(document.activeElement) || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    this.kept = false;
    document.removeEventListener('keydown', this.onKeptKey, true);
    menuKey(e, this.menu, this.menuItems(), this.closeByKey);
  };
  /** Closes the menu after Escape or Tab, and returns the focus. */
  private closeByKey = () => {
    this.byKey = true;
    this.close();
  };
  /** Opens an item's submenu, or goes back with null. The focus moves to the first item, or back to the item left. */
  private async go(into: MenuItem | null) {
    const left = this.within;
    this.within = into;
    await this.updateComplete;
    place(this.menu, this.from);
    if (into) this.menu.scrollTop = 0;
    if (this.kept) return;
    const items = this.menuItems();
    const at = into ? items[1] : items.find((el) => nameOf(el) === left?.label.toLowerCase());
    if (at ?? items[0]) land(this.menu, at ?? items[0]);
  }
  /** Handles the key that opens a submenu or goes back. */
  private step(e: KeyboardEvent, into: MenuItem | null) {
    e.preventDefault();
    e.stopPropagation();
    void this.go(into);
  }
  private get rtl(): boolean {
    return getComputedStyle(this).direction === 'rtl';
  }
  private choose(item: MenuItem | MenuAction) {
    if (!this.isOpen) return;
    if ('items' in item && item.items) return void this.go(item);
    const from = this.from;
    const kept = this.kept;
    this.kept = false;
    this.close();
    if (!kept) from.focus();
    item.does();
  }
  /** A press on a `keep` menu's button or items does not move the focus. */
  private hold = (e: Event) => {
    if (!this.keep) return;
    e.preventDefault();
    if (!this.isOpen) this.kept = true;
  };
  private renderItem(item: MenuItem): TemplateResult {
    if (item.actions)
      return html`<div class="to-menu-row" role="group" aria-label=${item.label}>
        ${item.icon ? icon(item.icon, 18) : nothing}<span class="to-menu-words" aria-hidden="true"><span>${item.label}</span>${item.hint ? html`<small>${item.hint}</small>` : nothing}</span>${item.actions.map(
          (a) =>
            html`<button type="button" class="to-menu-act" role="menuitem" tabindex="-1" aria-label=${a.label} title=${a.label} @pointermove=${(e: PointerEvent) => !this.kept && hoverFocus(e)} @click=${() => this.choose(a)}>${icon(a.icon, 20)}</button>`,
        )}
      </div>`;
    return html`<button type="button" class="to-menu-item ${item.danger ? 'to-danger' : ''} ${item.id ? cmdClass(item.id) : ''}" role=${item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked=${item.checked === undefined ? nothing : String(item.checked)} aria-haspopup=${item.items ? 'menu' : nothing} aria-keyshortcuts=${keysAria(item.keys)} ?disabled=${item.disabled} tabindex="-1" @keydown=${item.items ? (e: KeyboardEvent) => e.key === (this.rtl ? 'ArrowLeft' : 'ArrowRight') && this.step(e, item) : nothing} @mousedown=${(e: Event) => this.keep && e.preventDefault()} @pointermove=${(e: PointerEvent) => !this.kept && hoverFocus(e)} @click=${() => this.choose(item)}>
      ${item.icon ? icon(item.icon, 18) : item.swatch ? html`<span class="to-swatch" style="--swatch:${item.swatch}" aria-hidden="true"></span>` : nothing}<span class="to-menu-words"><span>${item.label}</span>${item.hint ? html`<small>${item.hint}</small>` : nothing}</span>${keysKbd(item.keys)}${item.checked ? icon(UI.check, 16, 'to-menu-check') : nothing}${item.items ? icon(ChevronRight, 16, 'to-menu-into') : nothing}
    </button>`;
  }
  render() {
    const label = this.labelText();
    // Items under one heading are a group, so the heading is read once.
    const parts: TemplateResult[] = [];
    let group: string | undefined;
    let run: MenuItem[] = [];
    const flush = () => {
      if (!run.length) return;
      parts.push(
        group
          ? html`<div role="group" aria-label=${group}><div class="to-menu-head" aria-hidden="true">${group}</div>${run.map((i) => this.renderItem(i))}</div>`
          : html`${run.map((i) => this.renderItem(i))}`,
      );
      run = [];
    };
    const within = this.within;
    // A submenu starts with a row that goes back. Its items without a heading use the opened item's label as theirs.
    if (within)
      parts.push(
        html`<div role="none"><button type="button" class="to-menu-item to-menu-back" role="menuitem" tabindex="-1" @mousedown=${(e: Event) => this.keep && e.preventDefault()} @click=${() => void this.go(null)}>${icon(ChevronLeft, 18, 'to-menu-into')}<span class="to-menu-words"><span>${label}</span></span></button></div>`,
      );
    for (const item of within?.items?.map((i) => ({ group: within.label, ...i })) ?? this.items) {
      if (!this.stays(item)) continue;
      if (item.group !== group) {
        flush();
        group = item.group;
      }
      run.push(item);
    }
    flush();
    const button = this.buttonless
      ? nothing
      : html`<button type="button" class="to-btn ${this.iconOnly ? 'to-tool' : ''}" popovertarget=${this.uid} aria-haspopup="menu" aria-expanded="false" aria-keyshortcuts=${keysAria(this.keys || undefined)} aria-label=${this.iconOnly ? label : nothing} title=${this.iconOnly ? label : nothing} @mousedown=${this.hold}>
        ${this.swatch ? html`<span class="to-swatch" style="--swatch:${this.swatch}" aria-hidden="true"></span>` : this.icon ? icon(this.icon) : nothing}${this.iconOnly ? nothing : html`<span>${label}</span>`}${keysKbd(this.keys)}${this.caret ? icon(UI.down, 14, 'to-caret') : nothing}
        </button>`;
    return html`${button}
      <div id=${this.uid} popover="auto" class="to-menu" role="menu" tabindex="0" aria-label=${within?.label ?? label} @toggle=${this.onToggle} @keydown=${this.onKey}>${this.query ? html`<div class="to-menu-filter" role="status">${parts.length ? t('menu-starting-q', { q: this.query }) : t('menu-nothing-starts-q', { q: this.query })}</div>` : nothing}${parts}</div>`;
  }
}
customElements.define('to-menu', ToMenu);
