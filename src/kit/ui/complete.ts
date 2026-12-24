/**
 * <to-complete>: the list under the caret while ":" and letters are typed in a <to-text>: up to eight icons and emoji
 * whose names or tags begin with the letters. After "@" it lists the people the editor's host offers
 * (kit/text/text.ts `mentions`).
 *
 * The editor drives it with `show`, `move` and `current`. A tap on a row fires `complete-pick` (the Completion), and
 * a tap outside it and its editor fires `complete-cancel`. It is a manual popover, placed from the visual viewport so
 * it stays above a phone's keyboard.
 *
 * The starter icons are offered at once. The first ":" loads the rest of Lucide and the emoji, and the list grows
 * when they arrive. A place that cannot hold icons (a shape's label) offers only emoji.
 */
import { LitElement, html, nothing } from 'lit';
import { icon, iconNamed } from '../draw/icons.ts';
import { shortcodeEmoji } from '../../doc/shortcodes.ts';
import { completeIcons } from '../draw/icons-search.ts';
import { t } from '../core/i18n.ts';
import { reveal, room } from './scroll.ts';

const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
const MAX = 8;

/** One row: an icon's name, an emoji with its name, or a person with a line under the name. */
export interface Completion {
  kind: 'icon' | 'emoji' | 'mention';
  value: string;
  name: string;
  detail?: string;
}

let emoji: typeof import('../draw/emoji.ts') | null = null;
let loading: Promise<void> | null = null;
/** Loads the rest of Lucide with its tags, and the emoji, once. It does not reject. */
export function loadCompletions(): Promise<void> {
  return (loading ??= Promise.all([import('./icons-picker.ts'), import('../draw/emoji.ts')]).then(
    ([, e]) => void (emoji = e),
    () => void (loading = null),
  ));
}

/** The rows for the letters after ":": the best icons, then the best emoji, half each when both have enough. */
export function completions(query: string, icons: boolean): Completion[] {
  const e: Completion[] = emoji ? emoji.completeEmoji(query, MAX).map((c) => ({ kind: 'emoji', value: c, name: emoji!.emojiName(c) })) : [];
  if (!icons) return e;
  const i: Completion[] = completeIcons(query, MAX)
    .filter((n) => iconNamed(n))
    .map((n) => ({ kind: 'icon', value: n, name: n }));
  const take = i.slice(0, Math.max(MAX / 2, MAX - e.length));
  return [...take, ...e.slice(0, MAX - take.length)];
}

/**
 * What a complete ":name:" becomes: the icon with that name, where icons are allowed, or the emoji with that name or
 * shortcode (doc/shortcodes.ts), or null.
 */
export function completeNamed(name: string, icons: boolean): Completion | null {
  const n = name.toLowerCase();
  if (icons && iconNamed(n)) return { kind: 'icon', value: n, name: n };
  const c = emoji?.emojiNamed(n) || shortcodeEmoji(n);
  return c ? { kind: 'emoji', value: c, name: emoji?.emojiName(c) || n } : null;
}

let ids = 0;

export class ToComplete extends LitElement {
  static properties = { items: { state: true }, active: { state: true }, shown: { state: true } };
  declare items: Completion[];
  declare active: number;
  declare shown: boolean;
  /** The listbox's id, and the prefix of its rows' ids. */
  readonly uid = `to-complete-${++ids}`;
  private rect: DOMRect | null = null;

  constructor() {
    super();
    this.items = [];
    this.active = 0;
    this.shown = false;
  }
  createRenderRoot() {
    return this;
  }
  get pop(): HTMLElement {
    return this.querySelector<HTMLElement>(':scope > .to-complete')!;
  }
  /** The highlighted row. */
  get current(): Completion | undefined {
    return this.items[this.active];
  }
  /** The highlighted row's id, for the editor's aria-activedescendant. */
  get activeId(): string {
    return `${this.uid}-${this.active}`;
  }

  /** Shows the rows for the words at `rect`. New rows put the highlight on the first. */
  async show(rect: DOMRect, items: Completion[]) {
    this.rect = rect;
    const same = items.length === this.items.length && items.every((c, i) => c.value === this.items[i].value);
    this.items = items;
    if (!same) this.active = 0;
    const was = this.shown;
    this.shown = true;
    await this.updateComplete;
    const p = this.pop;
    if (!this.shown) return;
    if (POPOVER && !p.matches(':popover-open')) p.showPopover();
    this.place();
    if (!was) {
      window.visualViewport?.addEventListener('resize', this.place);
      window.visualViewport?.addEventListener('scroll', this.place);
      document.addEventListener('pointerdown', this.onOutside, true);
    }
  }
  /** Moves the highlight to the next (1) or previous (-1) row, wrapping around the ends. */
  move(by: 1 | -1) {
    const n = this.items.length;
    if (n) this.active = (this.active + by + n) % n;
  }
  hide() {
    if (!this.shown) return;
    this.shown = false;
    window.visualViewport?.removeEventListener('resize', this.place);
    window.visualViewport?.removeEventListener('scroll', this.place);
    document.removeEventListener('pointerdown', this.onOutside, true);
    const p = this.pop;
    if (POPOVER && p?.matches(':popover-open')) p.hidePopover();
  }
  private onOutside = (e: PointerEvent) => {
    const at = e.target as Node | null;
    if (at && (this.contains(at) || this.parentElement?.contains(at))) return;
    this.hide();
    this.dispatchEvent(new CustomEvent('complete-cancel', { bubbles: true }));
  };
  /** Places the list under the words, or above when there is no room, inside the visual viewport. */
  private place = () => {
    const p = this.pop;
    const r = this.rect;
    if (!p || !r || !this.shown) return;
    const box = room();
    const [top0, left0, w, h] = [box.top, box.left, box.right - box.left, box.bottom - box.top];
    // Keep the list inside the visual viewport.
    const { width: pw, height: ph } = p.getBoundingClientRect();
    let top = r.bottom + 4;
    if (top + ph > top0 + h && r.top - ph - 4 >= top0) top = r.top - ph - 4;
    p.style.top = `${Math.round(Math.max(top0 + 4, Math.min(top, top0 + h - ph - 4)))}px`;
    p.style.left = `${Math.round(Math.max(left0 + 4, Math.min(r.left, left0 + w - pw - 4)))}px`;
  };
  updated() {
    const active = this.querySelector(`[id="${this.activeId}"]`);
    if (active) reveal(active);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.hide();
  }
  render() {
    // A press on a row does not take the focus from the words.
    const keep = (e: Event) => e.preventDefault();
    const pick = (c: Completion) => this.dispatchEvent(new CustomEvent<Completion>('complete-pick', { detail: c, bubbles: true }));
    const rows = !this.shown
      ? nothing
      : this.items.map((c, i) => {
          const node = c.kind === 'icon' ? iconNamed(c.value) : undefined;
          return html`<div class="to-complete-row" role="option" id=${`${this.uid}-${i}`} aria-selected=${i === this.active ? 'true' : 'false'} data-value=${c.value} data-kind=${c.kind} @mousedown=${keep} @click=${() => pick(c)}>
            <span class="to-complete-glyph" aria-hidden="true">${node ? icon(node, 18) : c.kind === 'mention' ? '@' : c.value}</span><span class="to-complete-name"
              >${c.name}${c.detail ? html` <small class="to-complete-detail">${c.detail}</small>` : nothing}</span
            >
          </div>`;
        });
    return html`<div class="to-complete" id=${this.uid} popover=${POPOVER ? 'manual' : nothing} role="listbox" aria-label=${this.items[0]?.kind === 'mention' ? t('common-people') : t('common-icon-or-emoji')} ?hidden=${!POPOVER && !this.shown}>${rows}</div>`;
  }
}
if (!customElements.get('to-complete')) customElements.define('to-complete', ToComplete);
