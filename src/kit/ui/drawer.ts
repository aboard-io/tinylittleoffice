/**
 * <to-drawer>: the main menu, a <dialog> that slides in from the side of the menu button. From the top it has the
 * language, the manual (manual.ts), Save in browser, the size stepper (zoom.ts), search, This document (when one is
 * open), the theme, Add to home screen (kit/core/install.ts) and About.
 *
 * - Search (Mod+K) covers apps, kept documents, templates and the commands in force where the person was. A chosen
 *   command closes the drawer, returns the focus and runs. The apps are not listed until something is typed.
 * - On touch, This document also lists the app's commands that need no selection, because the bar is hidden while
 *   reading.
 * - Keys are shown only where there is a keyboard (kit/ui/bar.ts keysKbd).
 * - Only one modal is open at a time. A row that opens a dialog closes the drawer first, and the focus returns to the
 *   menu button (handOver). Those dialogs are drawn beside the drawer's <dialog>. Inside it, they would be hidden
 *   with it.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import type { AppDef } from '../core/app.ts';
import { apps, siteRoot } from '../core/apps.ts';
import { mark } from '../draw/mark.ts';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { findKept, MAIL, preloadTemplates, segs, templateHash, templatesOf as arrivedTemplates } from './home.ts';
import { library } from '../share/library.ts';
import { icon, UI } from '../draw/icons.ts';
import { startEditing } from './chrome.ts';
import { routeHash } from '../core/route.ts';
import { browserLanguage, chosenLanguage, languageName, languages, onLanguage, setLanguage, t } from '../core/i18n.ts';
import { THEMES, setTheme, theme, themeName, type Theme } from './theme.ts';
import { keeping, onPrivacy, setPrivate } from '../share/privacy.ts';
import { canInstall, install, installByHand, onInstall } from '../core/install.ts';
import { size } from './zoom.ts';
import { toast } from '../core/say.ts';
import { commitUrl, repoUrl, running, type Version } from '../core/version.ts';
import { MAKER } from '../core/network.ts';
import './preview.ts';
import { manualHash } from './manual.ts';
import { focusBack, handBack, type ToDialog } from './dialog.ts';
import type { MenuItem } from './menu.ts';
import './menu.ts';
import { coarse, drawnIn, inScope, labelOf, live, run, type Command } from '../core/commands.ts';
import { keysAria, keysKbd } from './bar.ts';
import { DOWNLOAD, KIT_COMMANDS, LARGER, NORMAL_SIZE, SHARE, SMALLER, type Page } from '../core/keys.ts';
import { fold, startsAWord } from '../share/search.ts';
import './dialog.ts';

/** A command and the context it runs in. */
export interface Offer {
  cmd: Command;
  c: unknown;
}

/** The size commands, drawn as a stepper instead of rows. */
const STEPPER: readonly Command<never>[] = [SMALLER, NORMAL_SIZE, LARGER];

/** Puts links in a translated sentence at its {name} placeholders, which t() leaves when it has no value for them. */
const linked = (sentence: string, links: Record<string, TemplateResult>) => sentence.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? (links[part] ?? `{${part}}`) : part));

export class ToDrawer extends LitElement {
  static properties = {
    find: { state: true },
    open: { state: true },
    version: { state: true },
    downloads: { attribute: false },
    def: { attribute: false },
    page: { attribute: false },
    commands: { attribute: false },
    offers: { attribute: false },
  };
  /** The open document's formats, for Download. Null on the home page, which hides This document. */
  declare downloads: MenuItem[] | null;
  /** The page that Share and Download act on: the shell. */
  declare page: Page | null;
  /** The app's commands that need no selection (the registry's `document`). They are rows of This document on touch. */
  declare commands: (() => Offer[]) | null;
  /** Every command in force where the person is. Called before the drawer takes the focus. */
  declare offers: (() => Offer[]) | null;
  /** The commands that search covers, as they were when the drawer opened. */
  private offered: Offer[] = [];
  /** What had the focus when the drawer opened. It gets it back before a chosen command runs. */
  private from: HTMLElement | null = null;
  /** The open document's app, for its New row. */
  declare def: AppDef | null;
  declare find: string;
  declare open: boolean;
  /** The build, once About has loaded it. Null when there is no /version.json, as on the dev server. */
  declare version: Version | null;
  private offs: (() => void)[] = [];

  constructor() {
    super();
    this.find = '';
    this.open = false;
    this.version = null;
    this.downloads = null;
    this.def = null;
    this.page = null;
    this.commands = null;
    this.offers = null;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    const redraw = () => this.requestUpdate();
    const away = () => this.close();
    window.addEventListener('hashchange', away);
    // The size row changes during a pinch (kit/ui/pinch.ts).
    window.addEventListener('to-size', redraw);
    this.offs = [onLanguage(redraw), onPrivacy(redraw), onInstall(redraw), () => window.removeEventListener('hashchange', away), () => window.removeEventListener('to-size', redraw)];
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    for (const off of this.offs) off();
  }
  get dialog(): HTMLDialogElement {
    return this.querySelector('dialog')!;
  }
  /** Opens the drawer with an empty search. `find` (Mod+K) puts the focus in the search field. */
  async show(find = false) {
    if (!this.dialog?.open) {
      const at = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // The tap that opened the drawer also closed a menu, and the focus is still inside it. Use the menu's button
      // instead.
      const closed = at?.closest<HTMLElement>('[popover]:not(:popover-open)');
      this.from = closed ? (closed.closest('to-menu')?.querySelector<HTMLElement>(':scope > button') ?? null) : at;
      this.offered = this.offers?.() ?? [];
      this.find = '';
    }
    this.open = true;
    // What it shows may have changed while it was closed.
    this.requestUpdate();
    await this.updateComplete;
    if (!this.dialog.open) this.dialog.showModal();
    // On a touch screen, focusing the search would raise the keyboard over the drawer, so the dialog keeps the focus.
    // A device with no pointer at all is treated as having a keyboard.
    if (find || !matchMedia('(pointer: coarse)').matches) this.querySelector<HTMLInputElement>('.to-find')?.focus();
    else this.dialog.focus({ preventScroll: true });
  }
  close() {
    if (this.dialog?.open) this.dialog.close();
  }
  /** Returns the focus with focusBack if the browser could not, as when the drawer was opened from a menu that has closed. */
  private onClose = () => {
    // The close event fires a task later, and the drawer may be open again by then.
    if (this.dialog?.open) return;
    this.open = false;
    const at = document.activeElement;
    if (!at || at === document.body || this.contains(at) || at.closest('[popover]:not(:popover-open)')) focusBack(this.from);
  };

  /** Closes the drawer, focuses the menu button and opens a dialog, which returns the focus there when it closes. */
  private handOver(open: () => unknown) {
    return handBack(() => this.close(), document.querySelector<HTMLElement>('.to-burger'), open);
  }

  private async togglePrivate(e: Event) {
    const box = e.target as HTMLInputElement;
    if (keeping() && !confirm(t('drawer-remove-all-files-and-settings'))) {
      // The browser has already changed the checkbox. Put it back in case the person cancels.
      box.checked = true;
      this.requestUpdate();
      return;
    }
    await setPrivate(keeping());
    toast(keeping() ? t('common-saving-in-this-browser') : t('common-nothing-saved-in-this-browser'));
  }

  /**
   * Download's menu opens under its row, which can be low in the drawer. While it is open the drawer has a screen of
   * extra space at its foot, and the row is scrolled to the top. This runs in the capture phase, before the menu is
   * placed.
   */
  private onToggle = (e: Event) => {
    const pop = e.target as HTMLElement;
    const row = pop.parentElement;
    if (!row?.matches('to-menu.to-drawer-download')) return;
    const inner = this.querySelector<HTMLElement>('.to-drawer-inner')!;
    const open = (e as ToggleEvent).newState === 'open';
    inner.classList.toggle('to-drawer-room', open);
    if (open) inner.scrollTop += row.getBoundingClientRect().top - inner.getBoundingClientRect().top;
  };

  /** Runs a command found by search: closes the drawer, returns the focus, then runs it. */
  private choose({ cmd, c }: Offer) {
    this.close();
    // A command on words needs the focus back in its <to-text>.
    const back = c instanceof HTMLElement && c.localName === 'to-text' ? c : this.from;
    back?.focus({ preventScroll: true });
    void run(cmd, c);
  }

  /**
   * The search results by the start of a word (search.ts startsAWord), in four groups: apps, kept documents,
   * templates and commands. A group with no results is not drawn.
   */
  private renderFound(want: string, kept: ReturnType<typeof library>): TemplateResult {
    const q = fold(want);
    const has = (...words: string[]) => startsAWord(q, ...words);
    const all = apps();
    const found = all.filter((a) => has(a.name, a.blurb));
    // Each app's templates are a separate file. They are loaded here, and the list grows as they arrive.
    for (const a of all) if (!arrivedTemplates(a)) void preloadTemplates(a).then(() => this.requestUpdate());
    const templates = all.flatMap((a) => (arrivedTemplates(a) ?? []).filter((tpl) => has(tpl.name, tpl.blurb, a.name)).map((tpl) => ({ a, tpl })));
    const docs = findKept(kept, want);
    const cmds = this.offered.filter((o) => has(labelOf(o.cmd, o.c)));
    if (!found.length && !templates.length && !docs.length && !cmds.length) return html`<p class="to-hint">${t('drawer-nothing-by-that-name')}</p>`;
    const group = (heading: string, rows: TemplateResult[]) => (rows.length ? html`<h3 class="to-drawer-head3">${heading}</h3>${rows}` : nothing);
    const row = (href: string, ico: Parameters<typeof icon>[0], name: unknown, sub: unknown = '', preview = false) =>
      html`<a class="to-found" href=${href} @click=${() => this.close()}>${preview ? html`<to-preview hash=${href}></to-preview>` : icon(ico, 20)}<span class="to-found-words"><span>${name}</span>${sub ? html`<small>${sub}</small>` : nothing}</span></a>`;
    const command = (o: Offer) =>
      html`<button type="button" class="to-found to-found-cmd" ?disabled=${!!o.cmd.disabled?.(o.c as never)} aria-keyshortcuts=${keysAria(o.cmd.keys)} @click=${() => this.choose(o)}>${o.cmd.icon ? icon(o.cmd.icon, 20) : html`<span class="to-found-noicon"></span>`}<span class="to-found-words"><span>${labelOf(o.cmd, o.c)}</span></span>${keysKbd(o.cmd.keys)}</button>`;
    return html`${group(
      t('drawer-apps'),
      found.map((a) => row(routeHash(a.id), a.icon, a.name)),
    )}
      ${group(
        t('drawer-documents'),
        docs.map(({ k, app, title, context }) => row(k.hash, app.icon, segs(title), html`${app.name}${context.map((c) => html`<br />${segs(c)}`)}`, true)),
      )}
      ${group(
        t('common-templates'),
        templates.map(({ a, tpl }) => row(templateHash(a, tpl), a.icon, tpl.name, a.name)),
      )}
      ${group(t('drawer-commands'), cmds.map(command))}`;
  }

  render() {
    const want = this.find.trim().toLowerCase();
    const kept = library();
    const placeholder = kept.length ? t('common-find-app-doc-template-or') : t('drawer-find-app-template-or-command');
    const chosen = chosenLanguage() ?? '';
    return html`<dialog class="to-drawer" aria-label=${t('common-tiny-little-office')} @close=${this.onClose} @toggle=${{ handleEvent: this.onToggle, capture: true }} @click=${(e: Event) => e.target === this.dialog && this.close()}>
      <div class="to-drawer-inner">
        <!-- The head is the language picker, then (away from home) the mark as the way home beside Close (Paul, 2026-10-12); the name is not said again here (2026-10-10). -->
        <header class="to-drawer-head">
          <label class="to-field to-drawer-lang" title=${t('drawer-language')}>
            <select aria-label=${t('drawer-language')} @change=${(e: Event) => void setLanguage((e.target as HTMLSelectElement).value || null)}>
              <option value="" ?selected=${!chosen}>${t('drawer-default-name', { name: languageName(browserLanguage()) })}</option>
              ${languages().map((c) => html`<option value=${c} ?selected=${c === chosen}>${languageName(c)}</option>`)}
            </select>
          </label>
          ${this.def ? html`<a class="to-btn to-tool to-drawer-home" href="#/" aria-label=${t('common-home')} title=${t('common-home')} @click=${() => this.close()}>${unsafeSVG(mark(20))}</a>` : nothing}
          <button type="button" class="to-btn to-tool" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.close()}>${icon(UI.close)}</button>
        </header>
        <section class="to-drawer-section to-drawer-manual">
          <a class="to-btn to-drawer-whatis" href=${manualHash()} @click=${() => this.close()}>${icon(UI.help, 18)}<span>${t('drawer-what-is-this')}</span></a>
        </section>
        <section class="to-drawer-section to-drawer-save">
          <label class="to-switch">
            <input type="checkbox" role="switch" .checked=${keeping()} @change=${(e: Event) => void this.togglePrivate(e)} />
            <span class="to-switch-words"><b>${t('drawer-save-in-browser')}</b><small>${keeping() ? t('drawer-turn-off-to-remove-all') : t('drawer-turn-on-to-save-files')}</small></span>
          </label>
        </section>
        <!-- The size of everything: the eye and the stepper, no words (Paul, 2026-10-12); its name is the screen reader's. -->
        <div class="to-field to-size" role="group" aria-label=${t('drawer-size-of-everything')}>${icon(UI.view, 18)}<div class="to-size-step">
            ${this.sizeButton(SMALLER, 'to-size-less', icon(UI.minus, 16))}${this.sizeButton(NORMAL_SIZE, 'to-size-now', `${Math.round(size() * 100)}%`)}${this.sizeButton(LARGER, 'to-size-more', icon(UI.plus, 16))}
          </div>
        </div>
        ${
          this.open
            ? html`<nav class="to-drawer-apps" aria-label=${t('drawer-apps')}>
                <input class="to-find" type="search" placeholder=${placeholder} aria-label=${placeholder} autocomplete="off" .value=${this.find} @input=${(e: Event) => (this.find = (e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && !e.isComposing && (e.preventDefault(), this.querySelector<HTMLElement>('.to-drawer-apps .to-found')?.click())} />
                ${want ? this.renderFound(want, kept) : nothing}
              </nav>
              ${
                this.downloads
                  ? html`<section class="to-drawer-section to-drawer-doc" aria-label=${t('common-this-document')}>
                    <h3 class="to-drawer-head3">${t('common-this-document')}</h3>
                    ${this.def ? html`<a class="to-btn to-drawer-new" href=${routeHash(this.def.id)} @click=${() => (startEditing(), this.close())}>${icon(this.def.icon, 18)}<span>${t('common-new-noun', { noun: this.def.noun })}</span></a>` : nothing}
                    <button type="button" class="to-btn to-drawer-share" aria-keyshortcuts=${keysAria(SHARE.keys)} @click=${() => this.handOver(() => this.dispatchEvent(new CustomEvent('to-share-open', { bubbles: true })))}>${icon(SHARE.icon!, 18)}<span>${labelOf(SHARE)}</span>${keysKbd(SHARE.keys)}</button>
                    <to-menu class="to-drawer-download" .label=${labelOf(DOWNLOAD)} .icon=${DOWNLOAD.icon} .keys=${DOWNLOAD.keys} .items=${this.downloads}></to-menu>
                    ${this.renderPage()}
                    ${coarse() ? this.renderCommands() : nothing}
                  </section>`
                  : nothing
              }
              <section class="to-drawer-section to-drawer-prefs">
                <label class="to-field"><span class="to-field-words">${icon(theme() === 'dark' ? UI.moon : theme() === 'light' ? UI.sun : UI.auto, 18)}<span>${t('common-theme')}</span></span>
                  <select @change=${(e: Event) => {
                    setTheme((e.target as HTMLSelectElement).value as Theme);
                    this.requestUpdate();
                  }}>
                    ${THEMES.map((th) => html`<option value=${th} ?selected=${th === theme()}>${themeName(th)}</option>`)}
                  </select>
                </label>
                ${
                  canInstall()
                    ? html`<button type="button" class="to-btn to-install" @click=${() => void install()}>${icon(UI.download, 18)}<span>${t('drawer-add-to-home-screen')}</span></button>`
                    : installByHand()
                      ? html`<p class="to-hint to-install-how">${t('drawer-to-add-tiny-little-office')}</p>`
                      : nothing
                }
                <button type="button" class="to-btn to-drawer-about" @click=${() => this.handOver(() => this.about())}>${icon(UI.info, 18)}<span>${t('drawer-about')}</span></button>
              </section>`
            : nothing
        }
      </div>
    </dialog>
    <to-dialog class="to-about-dialog" heading=${t('drawer-about-tiny-little-office')} .body=${html`<p>
        ${linked(t('drawer-tiny-little-office-is-experiment'), { aboard: html`<a href=${MAKER} target="_blank" rel="noopener" data-to-chrome>Aboard</a>` })}
        ${linked(t('drawer-to-reach-out-with-questions'), { email: html`<a href=${MAIL} data-to-chrome>${t('drawer-email-us')}</a>` })}
        ${linked(t('drawer-if-you-find-bugs-please'), { github: html`<a href=${`${repoUrl()}/issues`} target="_blank" rel="noopener" data-to-chrome>${t('drawer-github-repository')}</a>` })}
      </p>
      <blockquote class="to-about-quote">
        <p>${t('drawer-all-of-these-notes-these')}</p>
        <footer>${linked(t('drawer-eugene-ionesco-book'), { book: html`<cite>${t('drawer-discoveries')}</cite>` })}</footer>
      </blockquote>
      ${
        this.version
          ? html`<p class="to-hint to-about-version"><a href=${commitUrl(this.version.commit)} target="_blank" rel="noopener">${t('leave-running-commit-commit', { commit: this.version.commit.slice(0, 7) })}</a>${this.version.tag ? ` (${this.version.tag})` : ''}</p>`
          : nothing
      }`}></to-dialog>`;
  }

  /** A button of the size stepper, named by its command (kit/core/keys.ts). */
  private sizeButton(cmd: Command, cls: string, face: unknown): TemplateResult {
    const tool = cmd === NORMAL_SIZE ? '' : ' to-tool';
    return html`<button type="button" class="to-btn${tool} ${cls}" aria-label=${labelOf(cmd)} title=${labelOf(cmd)} ?disabled=${!!cmd.disabled?.(this.page)} @click=${() => (run(cmd, this.page), this.requestUpdate())}>${face}</button>`;
  }

  /** On touch, the app's commands that need no selection (Present, Look, Play), as rows under its name. */
  private renderCommands(): TemplateResult | typeof nothing {
    const offers = this.commands?.() ?? [];
    if (!offers.length) return nothing;
    const scope = offers[0].cmd.scope;
    return html`<h3 class="to-drawer-head3 to-drawer-app">${apps().find((a) => a.id === scope)?.name ?? ''}</h3>
      ${offers.map(({ cmd, c }) =>
        cmd.menu
          ? html`<to-menu class="to-drawer-cmd" .label=${labelOf(cmd, c)} .icon=${cmd.icon ?? null} .items=${drawnIn(inScope(scope), `menu:${cmd.menu}`, c).map((d) => ({ ...d, does: () => this.handOver(() => d.does()) }))}></to-menu>`
          : html`<button type="button" class="to-btn to-drawer-cmd" ?disabled=${!!cmd.disabled?.(c)} aria-keyshortcuts=${keysAria(cmd.keys)} @click=${() => this.handOver(() => void run(cmd, c))}>${cmd.icon ? icon(cmd.icon, 18) : nothing}<span>${labelOf(cmd, c)}</span>${keysKbd(cmd.keys)}</button>`,
      )}`;
  }

  /** The page's other commands for This document, such as Find, except the size commands. On a phone this is how to reach Find. */
  private renderPage(): TemplateResult[] | typeof nothing {
    const page = this.page;
    if (!page) return nothing;
    return KIT_COMMANDS.filter((cmd) => cmd !== SHARE && cmd !== DOWNLOAD && !STEPPER.includes(cmd) && cmd.where.includes('drawer') && live(cmd, page)).map(
      (cmd) =>
        html`<button type="button" class="to-btn to-drawer-cmd cmd-${cmd.id.replace(/\./g, '-')}" aria-keyshortcuts=${keysAria(cmd.keys)} @click=${() => this.handOver(() => void run(cmd, page))}>${cmd.icon ? icon(cmd.icon, 18) : nothing}<span>${labelOf(cmd, page)}</span>${keysKbd(cmd.keys)}</button>`,
    );
  }

  /** Opens About, and loads the build's version the first time. */
  private about() {
    void this.querySelector<ToDialog>('to-dialog.to-about-dialog')?.show();
    void running(siteRoot()).then((v) => (this.version = v));
  }
}
customElements.define('to-drawer', ToDrawer);
