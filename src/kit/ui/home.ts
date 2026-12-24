/**
 * <to-home>: the home page. Each app is a row with its name (which opens a blank document), a button for its
 * templates, and the documents of that app kept on this device, newest first (kit/share/library.ts). Once something
 * is kept, a search over the kept documents (kit/share/search.ts) is at the top, then the newest of all apps in one
 * list when there are documents of more than one app.
 *
 * <to-templates> is the templates button and its dialog. An app's templates are a separate file, fetched when a
 * pointer moves over the row or the list opens. Offline, a file that the service worker did not keep is missing, and
 * the list says so. The drawer uses <to-templates> too: `via` sends a click to the drawer's one `bare` dialog after
 * the drawer closes, because only one modal is open at a time.
 *
 * The links in the foot open without the link guard's question (`data-to-chrome`, kit/ui/link-guard.ts).
 */
import { LitElement, html, nothing } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import type { AppDef, Template } from '../core/app.ts';
import { apps, siteRoot } from '../core/apps.ts';
import { decodeDoc, encodeDoc, isSealed } from '../core/codec.ts';
import { linesOf, search, type Seg } from '../share/search.ts';
import { icon, UI } from '../draw/icons.ts';
import { onLanguage, t } from '../core/i18n.ts';
import { hoverFocus, menuKey, OpeningPress, openedByPointer } from './menu.ts';
import { CROPPED, pageSvg } from '../draw/draw.ts';
import './preview.ts';
import { startEditing } from './chrome.ts';
import { go, parseHash, routeHash } from '../core/route.ts';
import { ago, forget, library, type Kept } from '../share/library.ts';
import { keeping, onPrivacy } from '../share/privacy.ts';
import { focusBack } from './dialog.ts';
import { MAKER } from '../core/network.ts';
import { repoUrl, running, type Version } from '../core/version.ts';

/** The address of the foot's Email and About's "email us" (kit/ui/drawer.ts). */
export const MAIL = 'mailto:hello+tlo@aboard.com';

/** How many documents are shown under an app before "n more". */
const SHOWN = 5;

let n = 0;

/** Each app's loaded templates, by its id. */
const arrived = new Map<string, Template[]>();
/** Loads in progress or done, by app id. */
const asking = new Map<string, Promise<Template[]>>();
// Raised when the language changes. Templates' names are read in the current language, so they are loaded again.
let era = 0;
onLanguage(() => forgetTemplates());
/** The apps whose templates could not be fetched (offline, and not kept by the service worker). */
const unreached = new Set<string>();
/** An app's templates if they are loaded. */
export const templatesOf = (app: AppDef): Template[] | undefined => arrived.get(app.id);
/** Whether an app's templates could not be fetched. The next load tries again. */
const templatesUnreached = (app: AppDef): boolean => unreached.has(app.id);
/** Loads an app's templates, with their names in the current language. An empty list if the file cannot be fetched. */
async function loadTemplates(app: AppDef): Promise<Template[]> {
  const at = era;
  let list: Template[];
  try {
    list = await app.templates();
  } catch {
    asking.delete(app.id);
    if (at === era) unreached.add(app.id);
    return [];
  }
  unreached.delete(app.id);
  // A load that began before forgetTemplates is not cached.
  if (at === era) arrived.set(app.id, list);
  return list;
}
/** Drops the cached templates and any load in progress. Called when the language changes, and between tests. */
export function forgetTemplates(): void {
  era++;
  arrived.clear();
  asking.clear();
  unreached.clear();
}
/** Loads an app's templates once, before they are needed: a pointer moved over its row, or something was typed in the drawer's search. */
export function preloadTemplates(app: AppDef): Promise<Template[]> {
  let asked = asking.get(app.id);
  if (!asked) asking.set(app.id, (asked = loadTemplates(app)));
  return asked;
}

/** The link that opens an app with a template's document. Blank is the app's own page. */
export const templateHash = (app: AppDef, tpl: Template | null) => (tpl ? routeHash(app.id, encodeDoc(tpl.doc)) : routeHash(app.id));

export class ToTemplates extends LitElement {
  static properties = { app: { attribute: false }, via: { attribute: false }, bare: { type: Boolean }, chosen: { state: true }, drawn: { state: true }, list: { state: true } };
  declare app: AppDef;
  /** If set, the button calls this instead of opening its own dialog (a row of kit/ui/drawer.ts). */
  declare via: ((app: AppDef) => void) | null;
  /** Draws only the dialog, with no button. */
  declare bare: boolean;
  /** What had the focus when a bare dialog opened. It gets the focus back. */
  private from: HTMLElement | null = null;
  /** The chosen template's id. '' is Blank, or the first template when the list has no Blank. */
  declare chosen: string;
  /** Whether the thumbnails are drawn. They are not until the list first opens. */
  declare drawn: boolean;
  /** The app's templates once loaded. Blank is shown before that. */
  declare list: Template[] | undefined;
  readonly uid = `to-templates-${++n}`;

  private off = () => {};
  /** The press that opened the list. An option that appears under the pointer ignores it (menu.ts). */
  private press = new OpeningPress();

  constructor() {
    super();
    this.chosen = '';
    this.drawn = false;
    this.via = null;
    this.bare = false;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.off = onLanguage(() => (this.drawn ? this.load() : this.requestUpdate()));
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.off();
  }
  /** The button. There is none when `bare`. */
  get button(): HTMLButtonElement {
    return this.querySelector<HTMLButtonElement>(':scope > button')!;
  }
  get dialog(): HTMLDialogElement {
    return this.querySelector<HTMLDialogElement>(':scope > dialog')!;
  }
  get listbox(): HTMLElement {
    return this.querySelector<HTMLElement>(':scope > dialog [role=listbox]')!;
  }
  private options(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>('[role=option]')];
  }
  /** Loads the templates and draws them. */
  private load() {
    const app = this.app;
    this.list = templatesOf(app);
    void loadTemplates(app).then((list) => {
      if (this.app === app) this.list = list;
      this.requestUpdate();
    });
  }
  /** Opens the list over the whole screen. */
  show() {
    const pointer = openedByPointer();
    this.drawn = true;
    this.load();
    const at = document.activeElement;
    this.from = at instanceof HTMLElement && at !== document.body ? at : null;
    void this.updateComplete.then(() => {
      if (this.dialog.open) return;
      this.dialog.showModal();
      this.press.open();
      if (!this.bare) this.button.setAttribute('aria-expanded', 'true');
      // Opened with a key, the chosen template has the focus. Opened with a pointer, the list has it, and the first
      // arrow key moves to a template.
      if (pointer) this.listbox.focus({ preventScroll: true });
      else (this.options().find((o) => o.getAttribute('aria-selected') === 'true') ?? this.options()[0] ?? this.listbox).focus({ preventScroll: true });
    });
  }
  hide() {
    if (this.dialog.open) this.dialog.close();
  }
  private onClose = () => {
    if (!this.bare) this.button.setAttribute('aria-expanded', 'false');
    if (document.activeElement === document.body || this.contains(document.activeElement)) void (this.bare ? focusBack(this.from) : this.button.focus());
  };
  /** Runs before an option's own click handler. It drops the press that opened the list, and closes the list on a click on the backdrop. */
  private onClick = { capture: true, handleEvent: (e: MouseEvent) => !this.press.stops(e) && e.target === this.dialog && this.hide() };
  private onKey = (e: KeyboardEvent) => menuKey(e, this.listbox, this.options(), () => this.hide());
  /** The id of the option shown as chosen. */
  private get current(): string {
    return this.chosen || (this.app.blankInTemplates ? (this.list?.[0]?.id ?? '') : '');
  }
  private choose(tpl: Template | null) {
    this.chosen = tpl?.id ?? '';
    this.hide();
    startEditing();
    go(templateHash(this.app, tpl));
  }
  private option(tpl: Template | null) {
    const id = tpl?.id ?? '';
    const name = tpl?.name ?? t('home-blank');
    const page = this.drawn ? this.app.view(tpl?.doc ?? this.app.blank(), { small: true, thumb: true })[0] : null;
    return html`<div role="option" class="to-option" tabindex="-1" aria-selected=${String(this.current === id)} @pointermove=${hoverFocus} @click=${() => this.choose(tpl)}>
      <span class="to-thumb" aria-hidden="true">${page ? unsafeSVG(pageSvg(page, CROPPED)) : nothing}</span>
      <span class="to-option-words"><span>${name}</span>${tpl?.blurb ? html`<small>${tpl.blurb}</small>` : nothing}</span>
    </div>`;
  }
  render() {
    const chosen = this.list?.find((x) => x.id === this.chosen);
    const button = html`<button type="button" class="to-btn to-tool to-templates-btn" aria-haspopup="dialog" aria-expanded="false" aria-label=${chosen ? t('home-templates-for-app-name', { app: this.app.name, name: chosen.name }) : t('home-templates-for-app', { app: this.app.name })} title=${t('common-templates')} @click=${() => (this.via ? this.via(this.app) : this.show())}>
        ${icon(UI.down, 18, 'to-caret')}
      </button>`;
    if (this.via) return button;
    return html`${this.bare ? nothing : button}
      <dialog
        class="to-dialog to-templates-dialog"
        aria-label=${t('home-templates-for-app', { app: this.app.name })}
        @close=${this.onClose}
        @pointerdown=${this.press.down}
        @click=${this.onClick}
      >
        <div class="to-dialog-inner">
          <header class="to-dialog-head to-listbox-head"><h2 id=${this.uid}>${t('home-app-templates', { app: this.app.name })}</h2><button type="button" class="to-btn to-tool to-listbox-close" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.hide()}>${icon(UI.close, 18)}</button></header>
          <div class="to-listbox" role="listbox" tabindex="-1" aria-label=${t('common-templates')} @keydown=${this.onKey}>
            ${this.drawn ? html`${this.app.blankInTemplates ? nothing : this.option(null)}${(this.list ?? []).map((tpl) => this.option(tpl))}` : nothing}
          </div>
          ${this.drawn && templatesUnreached(this.app) ? html`<p class="to-hint" role="status">${t('home-templates-are-not-saved-in')}</p>` : nothing}
        </div>
      </dialog>`;
  }
}
customElements.define('to-templates', ToTemplates);

/** A kept document's lines, by its link, so each is decoded once per visit. */
const linesCache = new Map<string, string[]>();
function keptLines(k: Kept): string[] {
  let lines = linesCache.get(k.hash);
  if (!lines) {
    const text = decodeDoc(parseHash(k.hash).payload) ?? '';
    try {
      lines = text ? linesOf(text) : [];
    } catch {
      lines = [];
    }
    linesCache.set(k.hash, lines);
  }
  return lines;
}
/** The kept documents whose title or text has every word of a search, best first. Also used by the drawer. */
export function findKept(kept: Kept[], query: string): { k: Kept; app: AppDef; title: Seg[]; context: Seg[][] }[] {
  const names = new Map(apps().map((a) => [a.id, a]));
  const byId = new Map(kept.map((k) => [k.id, k]));
  const docs = kept.filter((k) => names.has(k.app)).map((k) => ({ id: k.id, title: k.title || t('common-untitled'), app: names.get(k.app)!.name, folder: '', lines: keptLines(k), at: k.at }));
  return search(docs, query).map((f) => ({ k: byId.get(f.id)!, app: names.get(byId.get(f.id)!.app)!, title: f.title, context: f.context }));
}
/** Text with the matches marked. */
export const segs = (s: Seg[]) => s.map((x) => (x.hit ? html`<mark>${x.t}</mark>` : x.t));

export class ToHome extends LitElement {
  static properties = { unfolded: { state: true }, query: { state: true }, version: { state: true } };
  declare query: string;
  /** The build this site runs, from /version.json (kit/core/version.ts), shown at the end of the foot. */
  declare version: Version | null;
  /** The apps whose whole list of documents is shown. */
  declare unfolded: Set<string>;
  private offs: (() => void)[] = [];
  private redraw = () => this.requestUpdate();
  private onVisible = () => document.visibilityState === 'visible' && this.redraw();

  constructor() {
    super();
    this.unfolded = new Set();
    this.query = '';
    this.version = null;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    void running(siteRoot()).then((v) => (this.version = v));
    window.addEventListener('pageshow', this.redraw);
    document.addEventListener('visibilitychange', this.onVisible);
    this.offs = [onLanguage(this.redraw), onPrivacy(this.redraw), () => window.removeEventListener('pageshow', this.redraw), () => document.removeEventListener('visibilitychange', this.onVisible)];
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    for (const off of this.offs) off();
  }
  private forget(k: Kept) {
    forget(k.id);
    this.redraw();
  }
  /** Kept documents as rows: a small first page, the title, when it was last kept and Forget. `named` adds the app's name. */
  private rows(kept: Kept[], label: string, named = false) {
    const lang = document.documentElement.lang;
    return html`<ul class="to-drive" aria-label=${label}>
        ${kept.map((k) => {
          const title = k.title || (isSealed(parseHash(k.hash).payload) ? t('common-locked-document') : t('common-untitled'));
          const app = named ? `${apps().find((a) => a.id === k.app)?.name} · ` : '';
          return html`<li>
            <a class="to-drive-open" href=${k.hash}><to-preview hash=${k.hash}></to-preview><span class="to-drive-words"><span>${title}</span><small>${app}${ago(k.at, lang)}</small></span></a>
            <button type="button" class="to-btn to-tool" aria-label=${t('home-forget-title', { title })} title=${t('common-forget')} @click=${() => this.forget(k)}>${icon(UI.close, 16)}</button>
          </li>`;
        })}
      </ul>`;
  }
  /** The newest documents of all apps. Nothing when only one app has any, because its own list shows them. */
  private recent(kept: Kept[]) {
    const mine = kept.filter((k) => apps().some((a) => a.id === k.app));
    if (new Set(mine.map((k) => k.app)).size < 2) return nothing;
    return html`<section class="to-recent"><h2>${t('home-recent-documents')}</h2>${this.rows(mine.slice(0, SHOWN), t('home-recent-documents'), true)}</section>`;
  }
  /** An app's kept documents, newest first: five, then "n more". */
  private drive(app: AppDef, kept: Kept[]) {
    if (!kept.length) return nothing;
    const all = this.unfolded.has(app.id);
    const shown = all ? kept : kept.slice(0, SHOWN);
    return html`${this.rows(shown, t('home-app-documents', { app: app.name }))}
      ${kept.length > SHOWN && !all ? html`<button type="button" class="to-btn to-drive-more" @click=${() => (this.unfolded = new Set([...this.unfolded, app.id]))}>${t('home-n-more', { n: kept.length - SHOWN })}</button>` : nothing}`;
  }
  /** The kept documents that match the search, best first, each with its title and up to two matching lines. */
  private renderFound(kept: Kept[]) {
    const found = findKept(kept, this.query);
    if (!found.length) return html`<p class="to-hint" role="status">${t('home-no-document-here-has-those')}</p>`;
    return html`<p class="sr-only" role="status">${t('home-n-documents-found', { n: found.length })}</p>
      <ul class="to-found-docs" aria-label=${t('home-documents-found')}>
        ${found.map(({ k, app, title, context }) => html`<li><a href=${k.hash}><b>${segs(title)}</b> <small>${app.name} · ${ago(k.at, document.documentElement.lang)}</small>${context.map((c) => html`<small>${segs(c)}</small>`)}</a></li>`)}
      </ul>`;
  }
  /** The foot. "Aboard Foundry" and "GitHub" are names and are not translated. */
  private foot() {
    const [before, after = ''] = t('home-aboard-project-made-with-respect').split('{aboard}');
    return html`<footer class="to-home-foot">
      <p>${before}<a href=${MAKER} target="_blank" rel="noopener" data-to-chrome>Aboard Foundry</a>${after} · ${t('home-beta-version')} · <a href=${repoUrl()} target="_blank" rel="noopener" data-to-chrome>GitHub</a> · <a href=${MAIL} data-to-chrome>${t('home-email')}</a>${this.version ? html` · ${this.version.tag || this.version.commit.slice(0, 7)}` : nothing}</p>
    </footer>`;
  }
  render() {
    const kept = library();
    const want = this.query.trim();
    return html`<div class="to-home">
      <h1 class="sr-only">${t('common-tiny-little-office')}</h1>
      ${
        keeping() && kept.length
          ? html`<input class="to-search" type="search" placeholder=${t('home-search-your-documents')} aria-label=${t('home-search-your-documents')} autocomplete="off" .value=${this.query} @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.preventDefault(), this.querySelector<HTMLElement>('.to-found-docs a')?.click())} />`
          : nothing
      }
      ${want ? this.renderFound(kept) : nothing}
      ${want ? nothing : this.recent(kept)}
      <div class="to-apps" ?hidden=${!!want}>
        ${apps().map(
          (a) => html`<section class="to-app" aria-label=${a.name}>
            <div class="to-app-head" @pointerenter=${() => void preloadTemplates(a)}>
              <a class="to-app-open" href=${routeHash(a.id)} @click=${startEditing}>${icon(a.icon, 20)}<span class="to-app-name">${a.name}</span></a>
              <to-templates .app=${a}></to-templates>
            </div>
            ${this.drive(
              a,
              kept.filter((k) => k.app === a.id),
            )}
          </section>`,
        )}
      </div>
      ${this.foot()}
    </div>`;
  }
}
customElements.define('to-home', ToHome);
