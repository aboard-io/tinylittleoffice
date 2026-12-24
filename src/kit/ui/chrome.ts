/**
 * <to-chrome>: the site's page around a document. It has the header, the banners under it, and a column with the
 * app's bar and `.to-main`, which scrolls. A PageFrame (kit/ui/page-frame.ts) keeps it as tall as the visible window
 * and works out `editing`. A host's page can use the same frame, but the title, the banners and `indoc` are only the
 * site's.
 *
 * iOS shrinks only the visible window for its keyboard and not the page, so a bar stuck to the page's bottom would be
 * covered. Because the column is the visible window's height, the bar needs no measuring. The cost is that Safari's
 * toolbar does not collapse on scroll.
 *
 * On a phone (page.css):
 * - The bar is at the column's foot, and shows only while the document has the focus from the person's tap or key
 *   (`indoc`). An editor whose bar is always needed has `data-bar="always"` (the Calculator).
 * - While a text box has the focus (`editing`), the header hides except for a translucent menu button and Share.
 * - The menu button is at the inline end. At the start it would cover the first line, and Safari's back swipe is on
 *   that edge.
 * - The bar fades out while the column's height changes for the keyboard (`gliding`).
 *
 * The shell sets `doc`, `main`, `mainClass` and `barred`, or `plain` for a Present link or an embed, which has a
 * title line and no bar. The events are `to-display-text`, `to-drawer-open`, `to-rooms-open` (the size meter),
 * `to-retitle` (the new name), `to-copy-new`, `to-arrival-close`, `to-other-close` and `to-copies-close`.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import type { AppDef } from '../core/app.ts';
import { budgetFor } from '../core/codec.ts';
import { routeHash } from '../core/route.ts';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { ago, type Kept } from '../share/library.ts';
import { expiresSentence, SHORT_LINK_MAX, timeLeft } from '../share/short.ts';
import { BAR_HERE, keysAria } from './bar.ts';
import { ASIDE, PageFrame } from './page-frame.ts';
import { SHARE } from '../core/keys.ts';

/** The document that the header names. */
export interface DocHead {
  def: AppDef;
  /** The document's title, or a new document's automatic name. The title field holds it. */
  title: string;
  value: string;
  /** Whether the document is sealed. The header then has no title field and no Share. */
  locked: boolean;
  /** The lock shown while it has a password (kit/ui/privacy-dialog.ts trustButton). */
  trust: TemplateResult | typeof nothing;
  /** How many characters of the link the document uses. */
  used: number;
}
/** The header line of a Present link or an embed: the title, and Edit or Open in Tiny Little Office. */
export interface Plain {
  kind: 'display' | 'embed';
  title: string;
  href: string;
  /** A deck's show link, so a reader can present it without editing. */
  present?: string;
  trust?: TemplateResult | typeof nothing;
  locked?: boolean;
  /** Whether to say that the link is a copy, for a reader who came by someone else's link. */
  copies?: boolean;
  /** Whether a Present link is shown as text instead of pages. */
  reading?: boolean;
}

/**
 * The bars that page.css hides on a phone: the app's bar without `indoc`, and any bar under a docked context row.
 * `stow` also makes them inert, so Tab and a screen reader skip them.
 */
const AWAY = [
  "to-chrome:not([indoc]) .to-column.barred > main > .to-editor:not([data-bar='always']) to-bar:not(:is(dialog, [popover], .to-dialog, .deck-show) *)",
  ':root[data-context-row] .to-column.barred > main > .to-editor to-bar:not(:is(dialog, [popover], .to-dialog, .deck-show) *)',
].join(', ');
const COARSE = '(pointer: coarse)';

/** When a tap last made a new document. Its editor then counts as focused by the person. */
let madeAt = -Infinity;
/**
 * Call this in the tap that makes a new document, so the keyboard is up when it opens. iOS raises the keyboard only
 * for a focus taken during the tap, and the editor is drawn later. A hidden field takes the focus now, and the
 * editor's first box takes it over once it is drawn.
 */
export function startEditing(): void {
  madeAt = performance.now();
  if (!matchMedia('(pointer: coarse)').matches) return;
  let hold = document.querySelector<HTMLElement>('.to-keyboard-hold');
  if (!hold) {
    hold = document.createElement('div');
    hold.className = 'to-keyboard-hold';
    hold.contentEditable = 'true';
    hold.tabIndex = -1;
    hold.setAttribute('aria-hidden', 'true');
    // iOS draws the caret of a focused box whatever its opacity, so page.css makes this one's caret transparent.
    hold.addEventListener('focusout', () => hold!.remove());
    document.body.append(hold);
  }
  hold.focus({ preventScroll: true });
  // A link to the document already open (Blank on a blank document) opens nothing, so the open document takes the
  // focus. Any other link has changed the address by now, or the shell's dialog has the focus.
  const was = location.hash;
  setTimeout(() => {
    if (document.activeElement !== hold || location.hash !== was) return;
    const editor = document.querySelector<HTMLElement & { focusFirst?(): unknown }>('main.to-main .to-editor');
    if (editor?.focusFirst) void editor.focusFirst();
    else document.querySelector<HTMLElement>('main.to-main')?.focus({ preventScroll: true });
  });
}

export class ToChrome extends LitElement {
  static properties = {
    doc: { attribute: false },
    plain: { attribute: false },
    main: { attribute: false },
    mainClass: { attribute: false },
    label: { attribute: false },
    barred: { type: Boolean },
    fresh: { attribute: false },
    titling: { state: true },
    editing: { type: Boolean, reflect: true },
    indoc: { type: Boolean, reflect: true },
    expires: { type: Number },
    inDisplay: { type: Boolean },
    other: { attribute: false },
  };
  declare doc: DocHead | null;
  declare main: unknown;
  declare mainClass: string;
  declare label: string;
  /** Whether the column holds an editor with a bar, which gets a place in the column. */
  declare barred: boolean;
  /** The line for a Present link or an embed, with no menu button and no bar. */
  declare plain: Plain | null;
  /** A new document's automatic name, which is selected whole when the title takes the focus. '' otherwise. */
  declare fresh: string;
  /** Whether the title is being edited, in a second row of the header. */
  declare titling: boolean;
  private titleWas = '';
  /** What had the focus before the title. Enter and Escape return it. */
  private titleFrom: HTMLElement | null = null;
  /** Whether a text box has the focus. The header hides on a phone (page.css). */
  declare editing: boolean;
  /** Whether something in the document, or its bar, has the focus. The bar shows on a phone (page.css). */
  declare indoc: boolean;
  /** When the short link that led here expires, in ms since the epoch. 0 for no banner. */
  declare expires: number;
  declare inDisplay: boolean;
  /** Another version of this document kept on this device, offered in a banner. */
  declare other: Kept | null;
  /** The page's frame. It also reports the focus, from which `indoc` is worked out. */
  private frame = new PageFrame(this, { main: () => this.column, focused: (at, typed, recent) => this.onFocused(at, typed, recent) });

  constructor() {
    super();
    this.doc = null;
    this.main = nothing;
    this.mainClass = 'to-main';
    this.label = '';
    this.barred = false;
    this.plain = null;
    this.fresh = '';
    this.titling = false;
    this.editing = false;
    this.indoc = false;
    this.expires = 0;
    this.inDisplay = false;
    this.other = null;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    // page-frame.css styles the frame by this class.
    this.classList.add('to-page');
    super.connectedCallback();
    window.addEventListener('hashchange', this.opened);
    // Which bars are hidden can change when a bar is drawn, a context row docks or the pointer type changes.
    document.addEventListener(BAR_HERE, this.stow);
    this.rowWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-context-row'] });
    matchMedia(COARSE).addEventListener('change', this.stow);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('hashchange', this.opened);
    document.removeEventListener(BAR_HERE, this.stow);
    this.rowWatch.disconnect();
    matchMedia(COARSE).removeEventListener('change', this.stow);
  }

  /** The element that scrolls. */
  get column(): HTMLElement | null {
    return this.querySelector<HTMLElement>('.to-column > main');
  }

  /** Another document opened. It is not being edited yet, unless the person's tap made it (startEditing). */
  private opened = () => {
    this.editing = false;
    this.indoc = false;
    this.frame.touched = performance.now() - madeAt < 3000 ? performance.now() : -Infinity;
    madeAt = -Infinity;
  };
  /** Works out `indoc`. The document's bar, menus and dialogs count as the document. The focus a document opens with does not. */
  private onFocused(at: Element | null, typed: boolean, recent: boolean) {
    const main = this.column;
    const inside = !!at && !!main && main !== at && main.contains(at);
    // Moving to a menu or dialog outside the column and back leaves the bar as it was. Otherwise the bar would be
    // inert when the focus returns to it.
    const aside = !inside && !!at && at !== document.body && !!at.closest(ASIDE);
    const indoc = aside ? this.indoc : inside && (this.indoc || typed || recent);
    if (indoc === this.indoc) return;
    this.indoc = indoc;
    // Showing or hiding the bar changes the column's height, so it uses the same transition as the keyboard.
    if (matchMedia(COARSE).matches) this.frame.glide();
  }

  /** Makes hidden bars inert, and shown ones not. */
  private stow = () => {
    const finger = matchMedia(COARSE).matches;
    for (const el of document.querySelectorAll<HTMLElement>('to-bar')) {
      const away = finger && el.matches(AWAY);
      if (el.inert !== away) el.inert = away;
    }
  };
  private rowWatch = new MutationObserver(this.stow);

  protected updated() {
    this.stow();
  }

  /** Opens the title's row and selects an automatic name. WebKit puts the caret where the tap landed after the focus event, so the name is selected again. */
  private openTitle = (e: FocusEvent) => {
    const field = e.target as HTMLInputElement;
    if (!field.matches('input.to-title')) return;
    this.titleWas = field.value;
    this.titleFrom = e.relatedTarget instanceof HTMLElement && !this.querySelector('.to-header')?.contains(e.relatedTarget) ? e.relatedTarget : null;
    this.titling = true;
    if (!this.fresh) return;
    field.select();
    const again = () => setTimeout(() => document.activeElement === field && field.value === this.fresh && field.select());
    document.addEventListener('pointerup', again, { once: true, capture: true });
    void this.updateComplete.then(again);
  };
  /** Enter keeps the title and Escape restores it. Both close the row. */
  private titleKey = (e: KeyboardEvent) => {
    const field = e.target as HTMLInputElement;
    if (!field.matches('input.to-title') || (e.key !== 'Escape' && e.key !== 'Enter')) return;
    e.preventDefault();
    if (e.key === 'Escape') {
      e.stopPropagation();
      field.value = this.titleWas;
    }
    // Return the focus to where it was, or to the column, so it is not lost to the body.
    const back = this.titleFrom?.isConnected ? this.titleFrom : this.column;
    if (back) back.focus({ preventScroll: true });
    else field.blur();
  };

  private say(name: string, detail?: unknown) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }

  /** The banner for a short link: how long it has left, in a color for how soon. It is small on a phone while editing. */
  private renderArrival() {
    if (!this.expires) return nothing;
    const { urgency } = timeLeft(this.expires);
    return html`<div class="to-arrival ${urgency} ${this.inDisplay ? 'in-display' : ''}" role="region" aria-label=${t('common-short-link')}>
      <p class="to-arrival-words">${expiresSentence(this.expires)}</p>
      <div class="to-arrival-acts">
        <button type="button" class="to-btn to-arrival-copy" @click=${() => this.say('to-copy-new')}>${icon(UI.copy, 16)}<span>${t('share-copy-into-new-document')}</span></button>
      </div>
      <button type="button" class="to-btn to-tool to-arrival-close" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.say('to-arrival-close')}>${icon(UI.close, 20)}</button>
    </div>`;
  }

  /** The banner for another version of this document kept on this device. */
  private renderOther() {
    const k = this.other;
    if (!k) return nothing;
    return html`<div class="to-other" role="region" aria-label=${t('shell-another-version')}>
      <p>${t('shell-this-device-keeps-another-version', { title: k.title, when: ago(k.at, document.documentElement.lang) })}</p>
      <a class="to-btn to-other-open" href=${k.hash}>${t('shell-open-it')}</a>
      <button type="button" class="to-btn to-tool" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.say('to-other-close')}>${icon(UI.close, 18)}</button>
    </div>`;
  }

  /** The header of a document: the app's icon as a link home, the title, the lock and the size meter. */
  private renderDoc(d: DocHead) {
    const home = t('common-home');
    const here = html`<a class="to-here" href="#/" title=${home} aria-label=${home}>${icon(d.def.icon, 24)}</a>`;
    if (d.locked) return html`${here}<h1 class="to-title to-title-locked">${d.title}</h1>${d.trust}`;
    const prefix = `${location.origin}${location.pathname}${routeHash(d.def.id)}/`;
    const { available } = budgetFor(prefix);
    const left = available - d.used;
    const pct = Math.min(1, d.used / Math.max(1, available));
    const c = 2 * Math.PI * 9;
    // Past some browsers' limit, the next limit is a short link's (kit/share/limits.ts).
    const shortLeft = SHORT_LINK_MAX - prefix.length - d.used;
    const room =
      shortLeft < 0
        ? t('shell-n-characters-over-what-short', { n: -shortLeft })
        : left < 0
          ? t('shell-n-characters-over-link-limit-short-link-holds-max', { n: -left, max: SHORT_LINK_MAX })
          : t('shell-n-of-max-link-characters', { n: left, max: available });
    // The meter opens Max Link Sizes.
    const rooms = () => this.say('to-rooms-open');
    return html`${here}<h1 class="sr-only">${d.title}</h1>
      <input class="to-title" type="text" placeholder=${t('common-untitled-noun', { noun: d.def.noun })} aria-label=${t('common-title')} autocomplete="off" enterkeyhint="done" .value=${d.value} @change=${(e: Event) => this.say('to-retitle', (e.target as HTMLInputElement).value.trim())} />
      ${d.trust}
      <button type="button" class="to-btn to-tool to-meter ${left < 0 ? 'over' : pct > 0.85 ? 'warn' : ''}" aria-label=${room} title=${room} @click=${rooms}>
        <svg class="to-icon" width="24" height="24" style="--i:1.5" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-opacity="0.25" stroke-width="3"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray=${`${c * pct} ${c}`} transform="rotate(-90 12 12)"/></svg>
      </button>`;
  }

  /** A Present link: the title with Text or Pages, and Edit, over the document. An embed: the title and Open in Tiny Little Office. */
  private renderPlain(p: Plain) {
    const head =
      p.kind === 'embed'
        ? html`<header class="to-embed-head"><span class="to-embed-title">${p.title}</span><a class="to-btn to-embed-open" href=${p.href} target="_blank" rel="noopener">${icon(UI.open, 16)}<span>${t('common-open-in-tiny-little-office')}</span></a></header>`
        : html`<header class="to-display-head"><h1 class="to-display-title">${p.title}</h1>${p.trust}<button type="button" class="to-btn to-display-mode" @click=${() => this.say('to-display-text')}>${icon(p.reading ? UI.image : UI.text, 16)}<span>${p.reading ? t('common-pages') : t('common-text')}</span></button>${p.present ? html`<a class="to-btn primary to-display-present" href=${p.present}>${icon(UI.play, 16)}<span>${t('common-present')}</span></a>` : nothing}<a class="to-btn ${p.present ? '' : 'primary'} to-display-edit" href=${p.href}>${icon(UI.pen, 16)}<span>${t('common-edit')}</span></a></header>`;
    const cls = p.kind === 'embed' ? `to-display to-embed ${p.locked ? 'to-embed-locked' : ''}` : 'to-display';
    // The column is focusable, because the pages hold nothing to tab to and the keys must scroll them. The pages are
    // `data-spatial`, so a pinch zooms them (kit/core/shell.ts pinchZoom). An <aside> is a landmark, which axe's
    // region rule needs.
    const copies = p.copies
      ? html`<aside class="to-copies">
          <p>${t('common-whoever-opens-this-link-gets')}</p>
          <button type="button" class="to-btn to-tool to-copies-close" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.say('to-copies-close')}>${icon(UI.close, 18)}</button>
        </aside>`
      : nothing;
    // Shown as text, the column reflows, so a pinch changes the size of everything.
    return html`${head}${copies}${this.renderArrival()}<div class="to-column"><main class=${cls} ?data-spatial=${!p.reading} tabindex="0" aria-label=${p.title}>${this.main}</main></div>`;
  }

  render() {
    if (this.plain) return this.renderPlain(this.plain);
    const burger = html`<button type="button" class="to-btn to-tool to-burger to-page-menu" aria-label=${t('shell-menu')} title=${t('leave-tiny-little-office-menu')} aria-haspopup="dialog" @click=${() => this.say('to-drawer-open')}>${icon(UI.menu, 24)}</button>`;
    // Share is beside the menu button on every document, and stays when the header hides. A sealed document has none
    // until it is opened.
    const share =
      this.doc && !this.doc.locked
        ? html`<button type="button" class="to-btn to-tool to-share-btn to-page-menu" aria-label=${t('common-share')} title=${t('common-share')} aria-keyshortcuts=${keysAria(SHARE.keys)} aria-haspopup="dialog" @click=${() => this.say('to-share-open')}>${icon(UI.share, 24)}</button>`
        : nothing;
    const head = html`<header class="to-header to-page-head ${this.titling ? 'titling' : ''}" aria-label=${t('common-tiny-little-office')} @focusin=${this.openTitle} @focusout=${() => (this.titling = false)} @keydown=${this.titleKey}>${this.doc ? this.renderDoc(this.doc) : html`<a class="to-brand" href="#/">${t('common-tiny-little-office')}</a>`}</header>`;
    // The column always scrolls, because of the padding below the last line, so it must be focusable (axe's
    // scrollable-region-focusable).
    return html`${share}${burger}${head}${this.renderArrival()}${this.renderOther()}<div class="to-column ${this.barred ? 'barred' : ''}">
      <main class=${this.mainClass} tabindex="0" aria-label=${this.label || nothing}>${this.main}</main>
    </div>`;
  }
}
customElements.define('to-chrome', ToChrome);
