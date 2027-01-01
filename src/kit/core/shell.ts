/**
 * <to-shell>: keeps the address and the document in step. It reads the link (kit/core/route.ts), mounts the app's
 * editor with the document's text, and writes changes back into the link with history.replaceState. It also owns the
 * library's keep (kit/share/library.ts Keeper), the title and the password's key. The elements around the editor take
 * their state as properties and answer with events: <to-chrome>, <to-share>, <to-privacy>, <to-drawer>, <to-find> and
 * <to-toast> (docs/kernel.md §7).
 *
 * The link is written after a pause in typing (PAUSE), and at once before anything reads it (flushLink). A sealed
 * link shows nothing of the document, its title included, until its password is given; while a document has a
 * password every change is sealed before it reaches the link, so the link, the library and a short link hold only
 * ciphertext.
 *
 * A document that exists only in its link (Save in browser off, changed, and the link not copied since) is asked
 * about once before the page leaves it: by a dialog for links inside the site and go(), by the browser's warning when
 * the tab closes, and not for the browser's Back, since Forward brings the document back with its last words.
 *
 * The first time someone opens the Present link of a document that is not theirs, a line under the header says it is
 * a copy (`copies`). The documents already told are kept as short digests, named by the app, `created` and `by`.
 */
import { LitElement, html, nothing } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { AppDef, Doc, DocChange, Editor } from './app.ts';
import { appOf, siteRoot } from './apps.ts';
import { host } from './host.ts';
import { decodeDoc, encodeDoc, tooLong, withBreaks } from './codec.ts';
import { withHead, takeHead } from '../../doc/tlo.ts';
import type { Head } from '../../doc/model.ts';
import { isWholeSeal, type Locker, pack } from '../share/crypt.ts';
import { ENVELOPE_KEYS, isoMinute } from './envelope.ts';
import { ensureIcons, icon, iconNames, onIcons, UI } from '../draw/icons.ts';
import { chosenLanguage, languagePending, languages, onLanguage, setLanguage, t } from './i18n.ts';
import { exportItems, formatsReady, printDoc, viewAs } from '../file/exports.ts';
import { whenFocusLost } from './element.ts';
import { go, LINK_VERSION, onFlush, parseHash, routeHash, siteOf, withLang, withoutCard, withText } from './route.ts';
import { keeping, onPrivacy, reopen, setPrivate } from '../share/privacy.ts';
import { copyText } from '../share/share.ts';
import { trustButton, type ToPrivacy } from '../ui/privacy-dialog.ts';
import { openCopy, siteDir, type ToShare } from '../ui/share-dialog.ts';
import { firstWords, Keeper, library, newName, type Kept } from '../share/library.ts';
import { pageSvg } from '../draw/draw.ts';
import { opensDropped, unplain } from '../file/open.ts';
import { parseCompare, type Side } from '../ui/compare.ts';
import { toast } from './say.ts';
import { installLinkGuard } from '../ui/link-guard.ts';
import { installMaps } from '../draw/maps.ts';
import { motion, reducedMotion } from '../draw/motion.ts';
import { setSelfLink } from '../draw/qr-picture.ts';
import { LOCKED_LANG, lockedCard } from '../share/locked.ts';
import { textLayer } from '../text/text-layer.ts';
import { textHtml } from '../text/text-view.ts';
import type { ToDialog } from '../ui/dialog.ts';
import type { Offer, ToDrawer } from '../ui/drawer.ts';
import { reveal } from '../ui/scroll.ts';
import type { ToMenu } from '../ui/menu.ts';
import type { ToFind } from '../ui/find.ts';
import { KIT_COMMANDS, SEARCH, pageKey, renderShortcuts, type Page } from './keys.ts';
import { inScope, live, register } from './commands.ts';
import { TEXT_COMMANDS } from '../text/text-commands.ts';
import type { ToText } from '../text/text.ts';
import { installPlainCopy } from '../text/clipboard.ts';
import { pinchSizes, pinchZoom } from '../ui/pinch.ts';
import { applySize } from '../ui/zoom.ts';
import { store } from './store.ts';
import '../ui/chrome.ts';
import '../ui/share-dialog.ts';
import '../ui/privacy-dialog.ts';
import '../ui/find.ts';
import '../ui/toast.ts';
import '../ui/dialog.ts';
import '../ui/drawer.ts';
import '../ui/home.ts';
import '../ui/compare.ts';

/**
 * How long typing stops before the document is written into the link, in milliseconds. A browser may keep every
 * replaced address in its history and sync it, so the link is not written on each key.
 */
const PAUSE = 15000;

/** The links this page has written, so their Present links are not called someone else's copy. */
const madeHere = new Set<string>();
/** The digests of documents already told they are copies, the newest last (at most 300). */
const COPIES_SAID = 'tinyoffice.copiesSaid';
/** A short digest (FNV-1a, 32 bits) of a document's app, `created` and `by`, or of its link when it has no `created`. */
function docDigest(app: string, head: Head, hash: string): string {
  const name = head.created ? `${app}\n${head.created}\n${head.by ?? ''}` : hash;
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
/** True the first time it is asked about a digest, which it then remembers. */
function firstTold(digest: string): boolean {
  let said: string[] = [];
  try {
    const kept: unknown = JSON.parse(store.get(COPIES_SAID) ?? '[]');
    if (Array.isArray(kept)) said = kept.filter((x): x is string => typeof x === 'string');
  } catch {
    said = [];
  }
  if (said.includes(digest)) return false;
  store.set(COPIES_SAID, JSON.stringify([...said, digest].slice(-300)));
  return true;
}

export class ToShell extends LitElement {
  static properties = {
    app: { state: true },
    doc: { state: true },
    tag: { state: true },
    unreadable: { state: true },
    changed: { state: true },
    display: { state: true },
    reading: { state: true },
    fresh: { state: true },
    expires: { state: true },
    arrived: { state: true },
    sealed: { state: true },
    locker: { state: true },
    comparing: { state: true },
    embed: { state: true },
    other: { state: true },
    newer: { state: true },
    wording: { state: true },
    copies: { state: true },
  };
  declare app: string | null;
  declare doc: Doc;
  declare tag: string; // the editor element's tag, once its module has arrived
  declare unreadable: boolean; // the link cannot be read, most often because it was cut short when copied
  declare display: boolean; // the Present link: pages, not the editor
  declare reading: boolean; // the Present link shown as its words ("&text")
  declare fresh: string; // a new document's name until it is given one: "New Spreadsheet 2026-10-09 #1"
  declare changed: boolean; // edited since it was opened
  declare expires: number; // when the short link it arrived by expires, ms since the epoch, or 0
  declare arrived: boolean; // arrived by a short link, and its banner is still open
  declare sealed: string; // the sealed payload waiting for its password, or ''
  declare locker: Locker | null; // the password's key; kept in memory only
  declare comparing: [Side | null, Side | null] | null; // "#/compare/…": the two sides
  declare embed: boolean; // the pages alone, for another site's frame
  declare other: Kept | null; // another version of this document in the library: the same app and name, another link
  declare newer: boolean; // the link was made by a newer Tiny Little Office
  declare wording: boolean; // the link's language is still loading, and nothing is drawn until it arrives
  declare copies: boolean; // show the line that says this is a copy of someone else's document
  private envelope: Head = {}; // the envelope's keys, put into every change; an empty value removes one
  private sealing: { run: number; leave?: ReturnType<Keeper['leave']> } = { run: 0 }; // the open document's newest seal, and where its last words go once the page has left it
  private presentSoon = false; // a deck's show link: present once the editor is up
  private focusSoon = false; // just opened for editing: call focusFirst once drawn
  /** The Present link's zoom from a pinch: the pages' width over the column's, 1 to 4. */
  private viewZoom = 1;
  private unpinch = () => {};
  private refocus = false; // the address changed while the page had the focus: focus the column if there is no editor
  private edited: Doc = ''; // the text last given to or received from the editor, without the new name the link carries
  private offs: (() => void)[] = [];
  private pendingView = ''; // a view asked for in the link ("text.png/…"), done once the editor is up
  /** The payload's length with its breaks (withBreaks), which the meter and Share compare with the limit. */
  private payloadLength = 0;
  private long = false; // whether the document is too long for its link
  private kept = new Keeper(() => this.guard()); // this document's entry in the library
  private staged: Doc | null = null; // the editor's last text, not yet in the link; null when the link is up to date
  private projectTimer = 0;
  private copied = false; // the link was copied since the last change
  private guarded = false; // the beforeunload warning is registered
  private leaving = ''; // where the person was going when the leaving dialog opened

  constructor() {
    super();
    Object.assign(this, {
      app: null,
      doc: '',
      tag: '',
      unreadable: false,
      display: false,
      reading: false,
      fresh: '',
      changed: false,
      expires: 0,
      arrived: false,
      sealed: '',
      locker: null,
      comparing: null,
      embed: false,
      other: null,
      newer: false,
      wording: false,
      copies: false,
    });
  }
  createRenderRoot() {
    return this;
  }
  /** Waits for the elements it draws too. */
  protected async getUpdateComplete(): Promise<boolean> {
    const done = await super.getUpdateComplete();
    await Promise.all(['to-chrome', 'to-share', 'to-privacy[doc]'].map((s) => (this.querySelector(s) as LitElement | null)?.updateComplete));
    return done;
  }
  connectedCallback() {
    super.connectedCallback();
    // The page's first text, which scripts/seo.ts writes into index.html, is replaced by the shell's.
    document.getElementById('to-first')?.remove();
    const on = <K extends string>(target: EventTarget, type: K, fn: EventListener) => {
      target.addEventListener(type, fn);
      this.offs.push(() => target.removeEventListener(type, fn));
    };
    on(window, 'hashchange', this.onHash);
    on(window, 'keydown', this.onKey as EventListener);
    on(window, 'pagehide', this.onLeave);
    on(window, 'blur', this.flushLink);
    on(document, 'visibilitychange', this.onVisibility);
    on(this, 'focusout', this.flushLink);
    on(this, 'focusin', this.noteText);
    on(this, 'focusout', this.onFocusLost as EventListener);
    on(this, 'to-share-open', () => void this.openShare());
    on(this, 'to-rooms-open', () => void this.openShare(true));
    on(this, 'to-link-copied', () => ((this.copied = true), this.guard()));
    on(this, 'click', this.onFollow as EventListener);
    on(window, 'to-leave', this.onGo);
    onFlush(this.flushLink);
    // What opens elsewhere from a locked document is sealed with the same password.
    const { open } = host;
    host.open = (lang, body, here) => {
      if (!this.locker || lang === LOCKED_LANG) return open.call(host, lang, body, here);
      void pack(body, this.locker).then((payload) => (here ? go(routeHash(lang, payload)) : window.open(siteRoot() + routeHash(lang, payload), '_blank', 'noopener')));
    };
    this.offs.push(() => (host.open = open));
    this.offs.push(
      () => onFlush(() => {}),
      opensDropped(this.flushLink, () => this.app ?? this.pageApp()),
    );
    // The size of everything (kit/ui/zoom.ts). A pinch sets it outside the spatial canvases (kit/ui/pinch.ts).
    applySize();
    pinchSizes();
    // In the Present link and the embed, a pinch zooms the pages in place, from one to four times the column's width
    // in steps of a quarter.
    this.unpinch = pinchZoom(this, {
      frame: () => this.querySelector<HTMLElement>('main.to-display[data-spatial]'),
      picture: () => this.querySelector('main.to-display > .to-display-pages'),
      zoom: () => this.viewZoom,
      set: (z) => {
        this.viewZoom = Math.min(4, Math.max(1, z));
        this.querySelector<HTMLElement>('main.to-display > .to-display-pages')?.style.setProperty('--to-view-zoom', String(this.viewZoom));
      },
      end: (z) => {
        this.viewZoom = Math.min(4, Math.max(1, Math.round(z * 4) / 4));
        this.querySelector<HTMLElement>('main.to-display > .to-display-pages')?.style.setProperty('--to-view-zoom', String(this.viewZoom));
      },
    });
    // More of Lucide has loaded (an icon outside the starter set): redraw the editor.
    const redraw = () => this.requestUpdate();
    this.offs.push(
      onLanguage(() => (this.relang(this.app), this.rename(), this.setTitle(), redraw())),
      onIcons(() => (redraw(), (this.editor as (Editor & { requestUpdate?: () => void }) | null)?.requestUpdate?.())),
      onPrivacy(() => this.guard()),
    );
    // Links that leave the site ask first.
    installLinkGuard();
    // Maps in pictures are drawn as they come on screen (kit/draw/maps.ts).
    installMaps();
    installPlainCopy();
    // Removes a preview card's id from the address, so a link copied from here does not carry it.
    const here = withoutCard(location.href, (id) => !!appOf(id));
    if (here !== location.href) history.replaceState(history.state, '', here);
    this.onHash();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.unpinch();
    this.onLeave();
    for (const off of this.offs.splice(0)) off();
    if (this.guarded) window.removeEventListener('beforeunload', this.onUnload);
    this.guarded = false;
  }

  get def(): AppDef | undefined {
    return this.app ? appOf(this.app) : undefined;
  }
  get editor(): Editor | null {
    return this.tag ? this.querySelector<Editor>(this.tag) : null;
  }
  private get privacy() {
    return this.querySelector<ToPrivacy>('to-privacy[doc]');
  }

  /* ---------- the link ---------- */

  /** The app whose page this is ("/text/"), or another folder's name. */
  private pageApp = () => location.pathname.split('/').slice(-2)[0];

  /** Focus lost outside the editor goes to the open dialog, or to the document's column. An editor sees to its own (kit/core/element.ts). */
  private onFocusLost = (e: FocusEvent) => {
    if (this.editor?.contains(e.target as Node)) return;
    whenFocusLost(e, () => (document.querySelector<HTMLElement>('dialog:modal') ?? this.querySelector<HTMLElement>('main.to-main'))?.focus({ preventScroll: true }));
  };

  private onHash = () => {
    // The address has already changed, so what was typed since the last write goes to the library alone.
    this.sealing.leave = this.kept.leave();
    this.flushLink();
    this.sealing = { run: 0 };
    const newest = this.kept.newest();
    const at = parseHash(location.hash);
    if (newest && (at.app ?? this.pageApp()) === newest.app && at.version <= LINK_VERSION)
      history.replaceState(history.state, '', routeHash(newest.app, parseHash(newest.hash).payload, at.view, at.display, at.arrived, at.lang));
    // If something on the page had the focus, what replaces it gets the focus once drawn.
    this.refocus = !!document.activeElement && document.activeElement !== document.body && this.contains(document.activeElement);
    unplain(this.pageApp());
    // The link's language, when the site has it; else the one chosen this visit, which is put in the address.
    const asks = parseHash(location.hash).lang;
    if (asks && asks !== chosenLanguage() && languages().includes(asks)) void setLanguage(asks);
    const pending = languagePending();
    if (pending && !this.wording) {
      this.wording = true;
      void pending.finally(() => (this.wording = false));
    }
    this.relang(!location.hash && appOf(this.pageApp()) ? this.pageApp() : null);
    this.comparing = parseCompare(location.hash);
    const { app, payload, view: asked, display, arrived, sealed, show, text, version } = parseHash(location.hash);
    // The embed page may be framed by any site, so it shows the pages only. Any other view opens on the site's own
    // page, which no frame may hold (public/_headers).
    if (this.pageApp() === 'embed' && !(asked === 'embed' && payload)) return void location.replace(siteOf(location.href, (id) => !!appOf(id)) + (app ? `${app}/` : '') + location.hash);
    const view = asked === 'embed' ? '' : asked;
    this.querySelector<ToFind>('to-find')?.close();
    const id = app ?? (!location.hash && appOf(this.pageApp()) ? this.pageApp() : null);
    const def = id ? appOf(id) : undefined;
    this.app = def ? id : null;
    this.pendingView = view;
    this.changed = false;
    this.long = false;
    this.copied = false;
    this.payloadLength = withBreaks(payload).length;
    // A newer version's payload is not decoded, since this codec could misread it as another document. A sealed
    // payload that was cut short is reported before a password is asked for.
    const newer = version > LINK_VERSION;
    const decoded = payload && !newer && !sealed ? decodeDoc(payload) : '';
    this.unreadable = !!payload && (sealed && !newer ? !isWholeSeal(payload) : !decoded);
    this.sealed = def && sealed && !this.unreadable ? payload : '';
    this.locker = null;
    this.doc = def ? (payload ? decoded : def.blank()) : '';
    this.edited = this.doc;
    this.envelope = takeHead(this.doc, ENVELOPE_KEYS)[0];
    // Icons outside the starter set are fetched, and the page redraws when they arrive (onIcons).
    void ensureIcons(iconNames(this.doc));
    this.display = !!def && display && !!payload;
    this.embed = !!def && asked === 'embed' && !!payload;
    this.reading = this.display && !!text;
    this.presentSoon = !!def && !!show && !display && !this.embed;
    this.focusSoon = !!def && !this.display && !this.embed && !this.presentSoon && !this.unreadable && !this.sealed && !view;
    this.expires = def && arrived ? arrived.expires : 0;
    this.arrived = !!def && !!arrived;
    this.fresh = def && !payload ? newName(def) : '';
    const hash = def && payload ? routeHash(def.id, payload) : '';
    this.kept.adopt(hash);
    this.copies = this.display && !this.kept.id && !madeHere.has(hash) && firstTold(docDigest(def!.id, this.envelope, hash));
    this.newer = !!def && newer;
    // The newest document in the library with the same app and name at another link.
    const title = def && hash && !this.kept.id && !this.unreadable ? def.title(this.doc) : '';
    this.other = title ? (library().find((k) => k.app === def!.id && k.hash !== hash && k.title === title) ?? null) : null;
    this.setTitle();
    if (def && this.tag !== `to-${def.id}-editor`) {
      this.tag = '';
      // The app's commands load with its editor. The shortcuts dialog and the drawer read them.
      void Promise.all([def.editor(), def.commands?.()]).then(([{ tag }, cmds]) => {
        if (cmds) register(cmds.default);
        if (this.app === def.id) this.tag = tag;
      });
      // Formats this browser cannot make (WebM needs an encoder) are found once, then the Download table is redrawn.
      void formatsReady(def).then(() => this.requestUpdate());
    }
    if (this.sealed) void this.reopen(this.sealed);
    else if (def && view) void this.updateComplete.then(() => this.doView());
  };

  /** Names a new, still blank document again once the language has loaded. */
  private rename() {
    if (this.def && this.fresh && this.doc === this.def.blank()) this.fresh = newName(this.def);
  }
  /**
   * Puts the chosen language in the address, or removes it, so links opened from here keep it. `app` is the page's own
   * app when the address is empty ("/sheet/").
   */
  private relang(app: string | null) {
    const lang = chosenLanguage();
    const next = withLang(location.hash || (lang && app ? routeHash(app) : ''), lang);
    if (next !== location.hash) history.replaceState(history.state, '', next || location.pathname + location.search);
  }

  /* ---------- the password (the work is <to-privacy>'s) ---------- */

  /** Opens a sealed link with a password given earlier this visit, or asks for it. */
  private async reopen(payload: string) {
    const r = await reopen(payload);
    if (payload !== this.sealed) return;
    if (r) this.opened(r.text, r.locker);
    // In an embed the locked card's Unlock button asks, so nothing opens over another site's page unasked.
    else if (!this.embed) void this.askPassword();
  }
  askPassword = async () => {
    await this.updateComplete;
    await this.privacy?.askPassword();
  };
  /** Shows an unlocked document and does any view the link asked for. */
  private opened(text: string, locker: Locker) {
    this.sealed = '';
    this.locker = locker;
    this.doc = text;
    this.edited = text;
    void ensureIcons(iconNames(text));
    this.envelope = takeHead(text, ENVELOPE_KEYS)[0];
    this.setTitle();
    this.focusSoon = !this.display && !this.pendingView;
    if (this.pendingView) void this.updateComplete.then(() => this.doView());
  }
  /** The text with the envelope's keys in its head. `created` is set now if it has none. */
  private envelopeOn(doc: Doc): Doc {
    if (!this.envelope.created) this.envelope = { ...this.envelope, created: isoMinute(Date.now()) };
    return withHead(doc, this.envelope);
  }
  /** <to-privacy> opened the document, or set or removed its password. */
  private onUnlock = (e: CustomEvent<{ text: string; locker: Locker }>) => this.opened(e.detail.text, e.detail.locker);
  private onLock = (e: CustomEvent<Locker | null>) => (this.flushLink(), (this.locker = e.detail), this.change(this.doc));

  /** A ".<ext>" link: puts the document's own link in the address, then downloads or prints the file (exports.ts viewAs). */
  private async doView() {
    const [view, def] = [this.pendingView, this.def];
    this.pendingView = '';
    if (!view || !def) return;
    history.replaceState(this.state(), '', routeHash(def.id, parseHash(location.hash).payload, '', false, null, chosenLanguage()));
    await viewAs(view, this.current);
  }

  protected updated() {
    this.guard();
    void (this.querySelector('to-chrome') as LitElement | null)?.updateComplete.then(this.drawn);
  }
  /** Runs when <to-chrome> has drawn: rests animations, and moves the focus or starts presenting. */
  private drawn = () => {
    // With reduced motion, animations in the Present link and the embed rest at their last frame
    // (kit/draw/motion.ts).
    const shown = (this.display || this.embed) && reducedMotion() ? this.querySelector('main.to-display') : null;
    if (shown) motion(shown, true);
    const editor = this.editor as (Editor & { present?: (fromLink?: boolean) => void; updateComplete?: Promise<unknown> }) | null;
    const drawn = editor?.updateComplete ?? Promise.resolve();
    // Not if another document or a dialog has opened meanwhile.
    if (this.focusSoon && editor && !this.sealed) void drawn.then(() => this.editor === editor && !document.activeElement?.closest('dialog[open]') && editor.focusFirst?.());
    if (this.presentSoon && editor) void drawn.then(() => editor.present?.(true));
    if (editor) this.focusSoon = this.presentSoon = false;
    // A page without an editor (the home page): the focus goes to its column.
    if (this.refocus && !this.def && (!document.activeElement || document.activeElement === document.body)) this.querySelector<HTMLElement>('main.to-main')?.focus({ preventScroll: true });
    if (!this.def || editor) this.refocus = false;
  };

  /** Makes `doc` the document, with the envelope's keys unless it is still blank, seals it if it has a password, and writes the link. */
  private change(doc: Doc) {
    const app = this.app;
    if (!app || this.sealed) return;
    const blank = doc === this.def!.blank();
    this.doc = blank ? doc : this.envelopeOn(doc);
    this.changed = true;
    this.copied = false;
    // The link keeps the last text that fits.
    const was = this.long;
    this.long = tooLong(this.doc);
    if (this.long) return void (was || toast(t('shell-document-too-long')));
    const sealing = this.sealing;
    const run = ++sealing.run;
    const entry = this.entry();
    // Once the page has gone to another document, this one's last words go to its own entry, and the address is the other's.
    const done = (payload: string) => (sealing.leave ? entry && sealing.leave(entry(payload)) : this.writeLink(app, payload));
    if (!this.locker) return done(encodeDoc(this.doc));
    if (!sealing.leave) this.setTitle();
    void pack(this.doc, this.locker).then((payload) => run === sealing.run && done(payload));
  }
  private writeLink(app: string, payload: string) {
    madeHere.add(routeHash(app, payload));
    // After a reload `madeHere` is empty, but this digest is still stored. Not for a sealed document, since the
    // digest would keep its author and date.
    if (!this.locker) firstTold(docDigest(app, this.envelope, routeHash(app, payload)));
    this.payloadLength = withBreaks(payload).length;
    this.keepSoon(payload);
    history.replaceState(this.state(), '', routeHash(app, payload, '', false, null, chosenLanguage()));
    this.setTitle();
  }
  /** The editor changed. The link waits for a pause in typing. `edited` is not reactive, so this draws nothing. */
  private onDocChange = (e: Event) => {
    this.edited = (e as DocChange).detail;
    this.staged = this.edited;
    this.kept.begin();
    clearTimeout(this.projectTimer);
    this.projectTimer = window.setTimeout(this.flushLink, PAUSE);
    this.copied = false;
    this.guard();
  };
  /**
   * Writes the editor's last text into the link now: after a pause in typing, and before anything reads the link
   * (blur, leaving, Share, print, export, keep, a password). A new document gets its name with its first change.
   */
  flushLink = () => {
    clearTimeout(this.projectTimer);
    const doc = this.staged;
    if (doc === null) return;
    this.staged = null;
    const def = this.def;
    this.change(def && this.fresh && doc !== def.blank() && !def.title(doc) ? def.retitle(doc, this.fresh) : doc);
  };
  /** Brings the link and then the library up to date before the page goes. */
  private onLeave = () => (this.flushLink(), this.kept.flush());
  private onVisibility = () => document.visibilityState === 'hidden' && this.onLeave();

  /* ---------- leaving a document that lives only in its link ---------- */

  /** Whether leaving would lose the document: it has changed, its link has not been copied since, and Save in browser is off, the browser's storage is full, or it is too long for a link. */
  private get onlyInLink(): boolean {
    return !!this.def && (!keeping() || this.kept.full || this.long) && (this.changed || this.staged !== null) && !this.copied;
  }
  /** Registers the browser's closing warning only while leaving would lose the document. */
  private guard() {
    const want = this.isConnected && this.onlyInLink;
    if (want === this.guarded) return;
    this.guarded = want;
    if (want) window.addEventListener('beforeunload', this.onUnload);
    else window.removeEventListener('beforeunload', this.onUnload);
  }
  private onUnload = (e: Event) => (this.flushLink(), e.preventDefault());
  /** Asks before following a link inside the site, when leaving would lose the document. */
  private onFollow = (e: MouseEvent) => {
    // A slide's "See more" holds the text of the document placed there. From a locked deck it opens sealed (host.open).
    const more = this.locker && (e.target as Element | null)?.closest?.('a.see-more');
    const placed = more && host.read(new URL(more.getAttribute('href')!, siteRoot()).href);
    if (placed && placed.lang !== LOCKED_LANG) {
      e.preventDefault();
      host.open(placed.lang, placed.body);
      return;
    }
    const a = (e.target as Element | null)?.closest?.('a[href^="#/"]') as HTMLAnchorElement | null;
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== '_self') || !this.onlyInLink) return;
    e.preventDefault();
    void this.ask(a.getAttribute('href')!);
  };
  /** The same for go() (kit/core/route.ts). */
  private onGo = (e: Event) => {
    if (!this.onlyInLink) return;
    e.preventDefault();
    void this.ask((e as CustomEvent<string>).detail);
  };
  private get leaveDialog() {
    return this.querySelector<ToDialog>('to-dialog.to-leave-dialog');
  }
  private async ask(hash: string) {
    this.flushLink();
    this.leaving = hash;
    // The drawer closes first, so only one modal is open.
    this.querySelector<ToDrawer>('to-drawer')?.close();
    await this.updateComplete;
    await this.leaveDialog?.show();
  }
  /** The leaving dialog's answer: copy the link, keep the document here, or neither, then go. A failed copy stays. */
  private async leave(how: 'copy' | 'keep' | 'go') {
    const to = this.leaving;
    if (how === 'copy' && !(await copyText(this.link))) return;
    if (how === 'keep') {
      await setPrivate(false);
      this.keepNow(t('shell-save-in-browser-is-on'));
      if (this.kept.full) return;
    }
    this.leaveDialog?.close();
    this.leaving = '';
    location.hash = to;
  }
  private renderLeave() {
    return html`<p>${t('shell-nothing-is-saved-on-this')}</p>
      <div class="to-leave-acts">
        <button type="button" class="to-btn primary to-leave-copy" @click=${() => void this.leave('copy')}>${icon(UI.copy, 16)}<span>${t('shell-copy-link-and-go')}</span></button>
        <button type="button" class="to-btn to-leave-keep" @click=${() => void this.leave('keep')}>${icon(UI.device, 16)}<span>${t('shell-turn-on-save-in-browser')}</span></button>
        <button type="button" class="to-btn to-leave-go" @click=${() => void this.leave('go')}><span>${t('shell-go-without')}</span></button>
      </div>`;
  }

  /* ---------- the library ---------- */

  /** What the tab keeps in history.state: this document's library entry. */
  private state = this.kept.state;
  /** Keeps the document in the library 800 ms after the last change, when Save in browser is on. A blank document is not kept. */
  private keepSoon(payload: string) {
    const entry = keeping() && this.entry();
    if (entry) this.kept.soon(entry(payload));
  }
  /** The document as the library keeps it, given its payload; null for a blank one. */
  private entry() {
    const def = this.def;
    if (!def || !this.doc.trim() || this.doc === def.blank() || this.edited === def.blank()) return null;
    // With a password the library gets only the ciphertext: no name and no first words.
    const title = this.locker ? '' : def.title(this.doc) || firstWords(this.doc);
    return (payload: string) => ({ app: def.id, title, hash: routeHash(def.id, payload) });
  }
  /** Mod+S: keeps the document now, or says why not. `said` is the toast once kept. */
  keepNow(said = t('shell-kept-on-this-device')) {
    const def = this.def;
    if (!def) return;
    this.flushLink();
    if (!keeping()) return void toast(t('shell-save-in-browser-is-off'));
    if (!this.doc.trim() || this.doc === def.blank()) return void toast(t('shell-nothing-to-keep-yet'));
    if (this.long) return void toast(t('shell-document-too-long'));
    const inLink = parseHash(location.hash).payload;
    // With a password the link holds the document only once it is sealed. Until then nothing is kept.
    if (!inLink && this.locker) return;
    const payload = inLink || encodeDoc(this.doc);
    this.kept.soon({ app: def.id, title: this.locker ? '' : def.title(this.doc) || this.fresh || firstWords(this.doc), hash: routeHash(def.id, payload) });
    this.kept.flush();
    if (this.kept.full) return void toast(t('shell-storage-is-full'));
    history.replaceState(this.state(), '', location.href);
    this.other = null;
    toast(said);
  }
  showKeys = () => void this.querySelector<ToDialog>('to-dialog.to-keys-dialog')?.show();
  showFind() {
    const find = this.querySelector<ToFind>('to-find');
    if (find && this.editor) void ((find.target = this.editor), find.show());
  }

  private setTitle() {
    const def = this.def;
    // A QR code of the document itself is drawn from its current link.
    setSelfLink(def ? this.link : '');
    document.title = def ? `${this.outerTitle} · ${t('common-tiny-little-office')}` : t('common-tiny-little-office');
  }
  /** The document's name: its title, a new document's name, or "Untitled presentation". */
  private get docTitle(): string {
    const def = this.def;
    if (def && this.sealed) return t('common-locked-document');
    return def ? def.title(this.doc) || this.fresh || t('common-untitled-noun', { noun: def.noun }) : t('common-tiny-little-office');
  }
  /** The name shown outside the page (the tab, history, the share sheet). A locked document's is not shown. */
  private get outerTitle(): string {
    return this.def && (this.locker || this.sealed) ? t('common-locked-document') : this.docTitle;
  }
  /** The link to share: without the short link's query or the display flag, with the chosen language. */
  get link(): string {
    return this.linkTo(false);
  }
  /** The Present link of this document. */
  get displayLink(): string {
    return this.linkTo(true);
  }
  private linkTo = (display: boolean): string => {
    this.flushLink();
    if (!this.app) return location.href;
    const u = new URL(location.href);
    u.hash = routeHash(this.app, parseHash(location.hash).payload, '', display, null, chosenLanguage());
    return u.href;
  };
  private current = () => (this.flushLink(), { doc: this.doc, ctx: { def: this.def!, title: this.def!.title(this.doc) || this.fresh, link: this.link } });

  /** What the page's commands act on (kit/core/keys.ts). */
  get page(): Page {
    const shell = this;
    // While a document placed in this one is edited in its dialog, nothing opens over it: what is not yet Done would
    // be lost with the page. The key does nothing.
    const opens = (open: () => unknown) => () => void (document.querySelector('.to-doc-dialog:modal') || open());
    return {
      flush: this.flushLink,
      print: () => void printDoc(this.current()),
      shortcuts: opens(this.showKeys),
      find: opens(() => this.showFind()),
      keep: () => this.keepNow(),
      share: opens(() => !this.sealed && this.openShare()),
      download: opens(() => this.openDownload()),
      search: opens(() => this.findAnything()),
      doc: !!this.def,
      editing: !!this.def && !this.display,
      // A getter, because the drawer may hold this object from before the editor was up.
      get editor() {
        return shell.editor;
      },
    };
  }
  /** Runs after the words' and the app's keys. */
  private onKey = (e: KeyboardEvent) => pageKey(e, this.page);

  /**
   * The commands in force, for the drawer's search: the words' when a <to-text> of the document has the focus (or
   * `text`), then the open app's and the page's.
   */
  offers(text: ToText | null = (document.activeElement?.closest('to-text') as ToText | null) ?? null): Offer[] {
    const page = this.page;
    const editor = this.editor;
    const def = this.def;
    const out: Offer[] = [];
    if (text && editor?.contains(text)) out.push(...TEXT_COMMANDS.filter((c) => live(c, text)).map((cmd) => ({ cmd, c: text })));
    if (editor && def)
      out.push(
        ...inScope(def.id)
          .filter((c) => !c.menu && !c.press && live(c, editor))
          .map((cmd) => ({ cmd, c: editor as unknown })),
      );
    out.push(...KIT_COMMANDS.filter((c) => c !== SEARCH && live(c, page)).map((cmd) => ({ cmd, c: page as unknown })));
    return out;
  }
  /** Mod+K: opens the drawer with its search focused. */
  async findAnything() {
    this.flushLink();
    await this.querySelector<ToDrawer>('to-drawer')?.show(true);
  }
  /** The offers as the drawer opens. The menu button takes the focus from the words, so the words that had it until then count. */
  private offersNow = () => {
    const at = document.activeElement;
    const text = (at?.closest('to-text') as ToText | null) ?? (at?.closest('.to-burger') && this.lastText?.isConnected ? this.lastText : null);
    return this.offers(text);
  };
  /** The <to-text> that last had the focus, ignoring the menu button. */
  private lastText: ToText | null = null;
  private noteText = (e: Event) => {
    const at = e.target as Element;
    if (at.closest?.('.to-burger')) return;
    const text = at.closest?.('to-text') as ToText | null;
    this.lastText = text && this.editor?.contains(text) ? text : null;
  };
  /** The app's commands that need no selection, for the drawer on a phone, where the bar is hidden while reading. */
  private docCommands = (): Offer[] => {
    const editor = this.editor;
    const def = this.def;
    if (!editor || !def) return [];
    return inScope(def.id)
      .filter((c) => c.document && c.where.includes('bar') && (!c.when || c.when(editor)))
      .map((cmd) => ({ cmd, c: editor as unknown }));
  };

  /* ---------- sharing (the dialog is <to-share>'s) ---------- */

  /** Opens Share, or with `rooms` the table of link sizes (the header's meter). */
  async openShare(rooms = false) {
    this.flushLink();
    // Redrawn first, so the dialog has the current password part.
    this.requestUpdate();
    await this.updateComplete;
    const share = this.querySelector<ToShare>('to-share');
    await (rooms ? share?.showRooms() : share?.show());
  }
  /** Opens the drawer with its Download table open. */
  private async openDownload() {
    const drawer = this.querySelector<ToDrawer>('to-drawer');
    if (!drawer?.downloads) return;
    await drawer.show();
    const row = drawer.querySelector<ToMenu>('to-menu.to-drawer-download');
    // The row is low in the drawer, so it is scrolled to the top to leave room for the table.
    reveal(row, { block: 'start' });
    row?.querySelector<HTMLElement>(':scope > button')?.focus({ preventScroll: true });
    row?.open();
  }
  /** Opens this document as a new plain link in a new tab. */
  copyIntoNew = () => void (this.def && !this.sealed && (this.flushLink(), openCopy(this.def, this.doc, this.docTitle, this.locker)));
  /** Sets the document's name from the title box. */
  private retitle(def: AppDef, title: string) {
    this.flushLink();
    const doc = def.retitle(this.doc, title);
    this.fresh = '';
    this.edited = doc;
    this.change(doc);
  }

  /* ---------- drawing ---------- */

  private trust = () => trustButton(!!this.sealed, !!this.locker, () => (this.sealed ? void this.askPassword() : void this.privacy?.show()));

  /**
   * The pages, one under another, scaled down only to fit. With `behind` they follow the text layer: hidden from a
   * screen reader, and hidden from everyone while the words are shown.
   */
  private pages = (def: AppDef, behind = false) =>
    html`<div class="to-display-pages" aria-hidden=${behind ? 'true' : nothing} ?hidden=${behind && this.reading}>${def
      .view(this.doc)
      .map((p, i) => html`<div class="to-display-page" style="--page-w:${p.w / 16}rem" aria-label=${t('common-page-n', { n: i + 1 })} role="group">${unsafeSVG(pageSvg(p))}</div>`)}</div>`;

  /** The Present link (text layer, pages, Edit), or the embed (the pages and Open in Tiny Little Office; a locked card with Unlock when sealed). */
  private renderPlain(def: AppDef) {
    const { payload, arrived } = parseHash(location.hash);
    if (this.embed) {
      const u = new URL(location.href);
      u.pathname = siteDir();
      u.hash = routeHash(def.id, payload, '', false, null, chosenLanguage());
      const main = this.sealed
        ? html`<div class="to-display-page" role="group" aria-label=${t('common-locked-document')}>${unsafeSVG(pageSvg(lockedCard(def)))}</div><button type="button" class="to-btn primary to-unlock-open" @click=${this.askPassword}>${icon(UI.unlock, 16)}<span>${t('common-unlock-ellipsis')}</span></button>`
        : this.pages(def);
      return html`<to-chrome .plain=${{ kind: 'embed', title: this.docTitle, href: u.href, locked: !!this.sealed }} .main=${main}></to-chrome>`;
    }
    const href = routeHash(def.id, payload, '', false, this.arrived && arrived ? arrived : null, chosenLanguage());
    // The text layer comes first (kit/text/text-view.ts): a screen reader reads it, and the Text button shows it.
    const root = document.documentElement;
    const words = html`<div class="to-display-text ${this.reading ? '' : 'sr-only'}" lang=${root.lang || nothing} dir=${root.dir || nothing}>${unsafeHTML(textHtml(textLayer(def, this.doc)))}</div>`;
    const main = html`${words}${this.pages(def, true)}`;
    // A deck can be presented from here: "?show" opens the editor presenting.
    const present = def.id === 'deck' && !this.sealed ? `${href}${href.includes('?') ? '&' : '?'}show` : undefined;
    return html`<to-chrome in-display .plain=${{ kind: 'display', title: this.docTitle, href, present, trust: this.trust(), copies: this.copies, reading: this.reading }} .main=${main} @to-display-text=${this.toggleReading} .expires=${this.arrived ? this.expires : 0} @to-copy-new=${this.copyIntoNew} @to-arrival-close=${() => (this.arrived = false)} @to-copies-close=${() => (this.copies = false)}></to-chrome>`;
  }

  /** Switches between the pages and the words, and puts "&text" in the address. */
  private toggleReading = () => {
    this.reading = !this.reading;
    history.replaceState(this.state(), '', withText(location.hash, this.reading));
  };

  /** The main column: the editor, the home page, the compare view, a locked or unreadable link, or Loading. */
  private renderMain(def: AppDef | undefined) {
    if (this.comparing) return html`<to-compare .a=${this.comparing[0]} .b=${this.comparing[1]}></to-compare>`;
    if (!def) return html`<to-home></to-home>`;
    if (this.sealed)
      return html`<div class="to-empty to-locked">${icon(UI.lock, 32)}<p>${t('privacy-this-document-is-locked-with')}</p><button type="button" class="to-btn primary to-unlock-open" @click=${this.askPassword}>${icon(UI.unlock, 16)}<span>${t('common-unlock-ellipsis')}</span></button></div>`;
    if (this.unreadable)
      return html`<div class="to-empty"><p>${this.newer ? t('shell-this-link-was-made-by') : t('shell-this-link-holds-something-that')}</p><a class="to-btn primary" href=${routeHash(def.id)}>${t('common-new-noun', { noun: def.noun })}</a></div>`;
    if (!this.tag) return html`<div class="to-empty to-loading" aria-busy="true">${t('shell-loading')}</div>`;
    const tag = unsafeStatic(this.tag);
    return staticHtml`<${tag} class="to-editor" .value=${this.edited} @docchange=${this.onDocChange}></${tag}>`;
  }

  /** The skip link: the first place to type or act in the document, past the app's bar, else the column. */
  private skip = () => {
    const inDoc = [...(this.editor?.querySelectorAll<HTMLElement>('to-text, [contenteditable=true], input, textarea, [tabindex="0"], svg[tabindex], button') ?? [])].find(
      (el) => !el.closest('to-bar'),
    );
    (inDoc ?? this.querySelector<HTMLElement>('.to-main'))?.focus();
  };

  render() {
    if (this.wording) return nothing;
    const def = this.def;
    const plain = def && !this.unreadable && (this.embed || (this.display && !this.sealed));
    const downloads = def && !this.sealed && !plain ? exportItems(def, this.current) : null;
    const editing = !!def && !this.sealed && !this.unreadable && !!this.tag && !this.comparing;
    const page = plain
      ? this.renderPlain(def)
      : html`<button type="button" class="to-btn to-skip" @click=${this.skip}>${def ? t('shell-skip-to-document') : t('shell-skip-to-apps')}</button>
          <to-chrome .doc=${def ? { def, title: this.docTitle, value: def.title(this.doc) || this.fresh, locked: !!this.sealed, trust: this.trust(), used: this.payloadLength } : null} .main=${this.renderMain(def)} .mainClass=${`to-main ${editing ? 'to-wide' : ''}`} .label=${def?.name ?? ''} ?barred=${editing} .fresh=${this.fresh && !def?.title(this.doc) ? this.fresh : ''}
            .expires=${this.arrived ? this.expires : 0} .other=${this.other}
            @to-drawer-open=${() => void this.querySelector<ToDrawer>('to-drawer')?.show()} @to-retitle=${(e: CustomEvent<string>) => this.retitle(def!, e.detail)} @to-copy-new=${this.copyIntoNew} @to-arrival-close=${() => (this.arrived = false)} @to-other-close=${() => (this.other = null)}></to-chrome>`;
    return html`${page}${plain ? nothing : html`<to-find></to-find><to-drawer .downloads=${this.unreadable ? null : downloads} .page=${this.page} .commands=${this.docCommands} .offers=${this.offersNow} .def=${def ?? null}></to-drawer>`}<to-toast></to-toast>
      ${
        def
          ? html`<to-share .app=${def.id} .doc=${this.doc} .heading=${this.outerTitle} .locked=${!!this.locker} .payloadLength=${this.payloadLength} .protect=${this.privacy?.renderProtect(!!this.locker) ?? nothing} .linkTo=${this.linkTo}></to-share>
            <to-privacy doc .sealed=${this.sealed} ?protected=${!!this.locker} @to-unlock=${this.onUnlock} @to-lock=${this.onLock}></to-privacy>`
          : nothing
      }
      <to-dialog class="to-keys-dialog" heading=${t('shell-keyboard-shortcuts')} .body=${renderShortcuts(def)}></to-dialog>
      ${def && !plain ? html`<to-dialog class="to-leave-dialog" heading=${t('shell-this-document-lives-in-its')} .body=${this.renderLeave()}></to-dialog>` : nothing}`;
  }
}
customElements.define('to-shell', ToShell);
