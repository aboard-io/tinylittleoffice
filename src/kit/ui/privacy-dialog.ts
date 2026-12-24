/**
 * <to-privacy>: the Privacy dialog, and with `doc` (the shell's) everything about a document's password:
 *
 * - the unlock dialog of a sealed link, which shows nothing of the document, its title included, until the password
 *   is given;
 * - the Password dialog, which sets, changes or removes the password and seals the document again at once;
 * - the Password row of the Share dialog (renderProtect, which <to-share> draws);
 * - the lock beside the title (trustButton), which opens the Privacy dialog.
 *
 * The Privacy dialog lists what this device keeps, with Forget for each item. The browser's history is listed too,
 * but a page cannot clear it. It also says what the server keeps when a preview card was sent (kit/share/card.ts).
 *
 * The work is in kit/share/privacy.ts. Changes go to the shell as events: `to-unlock` (the text and its locker),
 * `to-lock` (the new locker, or null) and `to-share-open`.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { onLanguage, t } from '../core/i18n.ts';
import { icon, UI } from '../draw/icons.ts';
import { toast } from '../core/say.ts';
import { copyText } from '../share/share.ts';
import { forgetDocuments, forgetEverything, forgetLinks, forgetPrefs, holdings, keeping, lockWith, onPrivacy, remember, unlock, type Holdings } from '../share/privacy.ts';
import type { Locker } from '../share/crypt.ts';
import { generatePassword } from '../share/passwords.ts';
import { unlockForm } from './locked-doc.ts';
import type { ToDialog } from './dialog.ts';
import './dialog.ts';

/**
 * The lock beside the title. On a sealed link it opens the unlock dialog, and on an opened one the Privacy dialog.
 * Nothing is drawn for a document without a password.
 */
export function trustButton(sealed: boolean, locked: boolean, open: () => void): TemplateResult | typeof nothing {
  if (!sealed && !locked) return nothing;
  const words = sealed ? t('privacy-locked') : t('privacy-protected-by-password');
  const tip = `${words} · ${keeping() ? t('common-saving-in-this-browser') : t('common-nothing-saved-in-this-browser')}`;
  return html`<button type="button" class="to-btn to-trust ${sealed ? 'locked' : 'quiet'}" aria-haspopup="dialog" aria-label=${tip} title=${tip} @click=${open}>
    ${icon(UI.lock, 18)}<span class="to-trust-words">${words}</span>
  </button>`;
}

export class ToPrivacy extends LitElement {
  static properties = {
    doc: { type: Boolean },
    sealed: { attribute: false },
    protected: { type: Boolean },
    held: { state: true },
    wrong: { state: true },
    busy: { state: true },
    made: { state: true },
  };
  /** Whether this is the shell's element, with a document's dialogs. Otherwise it is only the Privacy dialog (the drawer's). */
  declare doc: boolean;
  /** The sealed payload that waits for its password. Empty once opened, or when the link has none. */
  declare sealed: string;
  /** Whether the document has a password. */
  declare protected: boolean;
  declare held: Holdings | null;
  /** Whether the last password tried was wrong. */
  declare wrong: boolean;
  /** Whether a password is being tried or set. */
  declare busy: boolean;
  /** The generated password that the Password dialog shows. A new one is made each time it opens and at Make another. */
  declare made: string;
  private off = () => {};
  private offLang: () => void = () => {};

  constructor() {
    super();
    this.doc = false;
    this.sealed = '';
    this.protected = false;
    this.wrong = false;
    this.busy = false;
    this.held = null;
    this.made = '';
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.off = onPrivacy(() => void this.refresh());
    // The dialogs are drawn before a language other than English has loaded, so they are drawn again when it has.
    this.offLang = onLanguage(() => this.requestUpdate());
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.off();
    this.offLang();
  }
  private get dialog(): ToDialog {
    return this.querySelector<ToDialog>('to-dialog.to-privacy-dialog')!;
  }
  private dialogOf = (cls: string) => this.querySelector<ToDialog>(`to-dialog.${cls}`);
  private say(name: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }
  async show() {
    await this.refresh();
    await this.updateComplete;
    await this.dialog.show();
  }
  close() {
    this.dialog?.close();
  }
  private async refresh() {
    this.held = await holdings();
  }

  /* ---------- the password ---------- */

  /** Opens the unlock dialog with its field focused. */
  async askPassword() {
    this.wrong = false;
    await this.updateComplete;
    await this.dialogOf('to-unlock-dialog')?.show();
    const field = this.querySelector<HTMLInputElement>('.to-unlock-field');
    // Clears a password left from the last document.
    if (field) field.value = '';
    field?.focus();
  }
  private async tryPassword(e: Event) {
    e.preventDefault();
    const field = this.querySelector<HTMLInputElement>('.to-unlock-field');
    const payload = this.sealed;
    if (!field || !payload || this.busy) return;
    this.busy = true;
    try {
      const r = await unlock(field.value, payload);
      if (payload !== this.sealed) return;
      if (!r) {
        this.wrong = true;
        field.select();
        return;
      }
      field.value = '';
      this.dialogOf('to-unlock-dialog')?.close();
      this.say('to-unlock', r);
    } finally {
      this.busy = false;
    }
  }
  /** Opens the Password dialog from the Share dialog, which closes first and reopens afterwards. Only one modal is open at a time. */
  private async passwordFrom(button: HTMLElement) {
    this.made = generatePassword();
    await this.updateComplete;
    const next = this.dialogOf('to-password-dialog');
    const over = button.closest<ToDialog>('to-dialog');
    if (next) void (over ? over.handOver(next, button) : next.show());
  }
  /** Sets or changes the password, or removes it when `password` is empty. The document is sealed again at once. */
  private async setPassword(password: string) {
    if (this.busy) return;
    this.busy = true;
    try {
      const locker: Locker | null = password ? await lockWith(password) : null;
      if (locker) remember(locker);
      this.say('to-lock', locker);
      toast(password ? t('privacy-password-set-link-holds-only') : t('privacy-password-removed'));
      this.dialogOf('to-password-dialog')?.close();
      // The password is shown only until the dialog closes (docs/crypto/password.md).
      this.made = '';
    } finally {
      this.busy = false;
    }
  }

  /* ---------- the device ---------- */

  private async forgetAll() {
    if (!confirm(t('privacy-forget-everything-this-site-keeps'))) return;
    await forgetEverything();
    toast(t('common-nothing-saved-in-this-browser'));
  }

  /* ---------- drawn ---------- */

  private renderDoc() {
    return html`<section class="to-privacy-section to-privacy-doc" aria-labelledby="to-privacy-doc-h">
      <h3 id="to-privacy-doc-h">${t('common-this-document')}</h3>
      <p class="to-trust-line quiet">${icon(this.protected ? UI.lock : UI.unlock, 18)}<span>${this.protected ? t('privacy-protected-by-password') : t('privacy-no-password')}</span></p>
      <button type="button" class="to-btn to-privacy-share" @click=${() => (this.close(), this.say('to-share-open', null))}>${icon(UI.share, 16)}<span>${t('privacy-set-password-in-share')}</span></button>
    </section>`;
  }

  private renderDevice(held: Holdings) {
    const row = (cls: string, what: string, about: string, now: string, forget: (() => void) | null) =>
      html`<li class=${cls}><span class="to-held-words"><b>${what}</b><small>${about}</small></span><span class="to-held-now">${now}</span>${forget ? html`<button type="button" class="to-btn to-held-forget" @click=${forget}>${t('common-forget')}</button>` : nothing}</li>`;
    return html`<section class="to-privacy-section to-privacy-device" aria-labelledby="to-privacy-device-h">
      <h3 id="to-privacy-device-h">${t('privacy-what-this-device-holds')}</h3>
      <p class="to-trust-line quiet">${icon(keeping() ? UI.device : UI.private, 18)}<span>${keeping() ? t('common-saving-in-this-browser') : t('privacy-nothing-saved-in-this-browser')}</span></p>
      <ul class="to-held">
        ${row('to-held-prefs', t('privacy-preferences'), t('privacy-theme-lifetime-of-short-links'), held.prefs ? t('privacy-n-set', { n: held.prefs }) : t('privacy-none'), held.prefs ? () => forgetPrefs() : null)}
        ${row('to-held-docs', t('privacy-your-documents'), t('privacy-their-names-and-links-for'), t('common-n-documents', { n: held.documents }), held.documents ? () => forgetDocuments() : null)}
        ${row('to-held-links', t('privacy-short-links'), t('privacy-short-links-made-here-until'), t('privacy-n-links', { n: held.links }), held.links ? () => forgetLinks() : null)}
        ${row('to-held-history', t('privacy-your-browsers-history'), t('privacy-every-document-opened-here-in'), t('privacy-not-ours-to-clear'), null)}
      </ul>
      <button type="button" class="to-btn to-forget-all" @click=${() => void this.forgetAll()}>${icon(UI.trash, 16)}<span>${t('privacy-forget-everything')}</span></button>
      <p class="to-hint to-privacy-cards">${t('privacy-preview-sent-with-link-to')}</p>
    </section>`;
  }

  /**
   * The dialog to set, change or remove a password. The app generates every password, so none is weak or mistyped.
   * The field is read-only, with Copy and Make another.
   */
  private renderPassword() {
    const has = this.protected;
    const submit = (e: Event) => {
      e.preventDefault();
      if (this.made) void this.setPassword(this.made);
    };
    return html`<form class="to-password" @submit=${submit}>
      <p>${has ? t('privacy-this-document-has-password-link') : t('privacy-anyone-with-link-will-need')}</p>
      <div class="to-password-shown">
        <input type="text" class="to-password-made" readonly .value=${this.made} aria-label=${has ? t('privacy-new-password') : t('common-password')} autocomplete="off" spellcheck="false" autocapitalize="off" @focus=${(e: Event) => (e.target as HTMLInputElement).select()} />
        <button type="button" class="to-btn to-password-copy" @click=${() => void copyText(this.made, t('privacy-password-copied'))}>${icon(UI.copy, 16)}<span>${t('common-copy')}</span></button>
      </div>
      <button type="button" class="to-btn to-password-another" ?disabled=${this.busy} @click=${() => (this.made = generatePassword())}>${icon(UI.key, 16)}<span>${t('privacy-make-another')}</span></button>
      <p class="to-password-send to-hint">${t('privacy-copy-this-and-send-it')}</p>
      <div class="to-row">
        <button type="submit" class="to-btn primary to-password-set" ?disabled=${this.busy || !this.made}>${icon(UI.lock, 16)}<span>${this.busy ? t('privacy-sealing') : has ? t('privacy-change-password') : t('privacy-set-password')}</span></button>
        ${has ? html`<button type="button" class="to-btn to-password-remove" ?disabled=${this.busy} @click=${() => void this.setPassword('')}>${icon(UI.unlock, 16)}<span>${t('privacy-remove-password')}</span></button>` : nothing}
      </div>
    </form>`;
  }

  /** The password row of the Share dialog. The shell passes `has` because this element's own `protected` is set later in the same update. */
  renderProtect(has = this.protected): TemplateResult {
    return html`<section class="to-share-section to-share-protect" aria-labelledby="to-share-protect-h">
      <h3 id="to-share-protect-h">${t('common-password')}</h3>
      <div class="to-share-protect-row">
        <p class="to-trust-line quiet">${icon(has ? UI.lock : UI.unlock, 18)}<span>${has ? t('privacy-protected-by-password') : t('privacy-no-password')}</span></p>
        <button type="button" class="to-btn to-password-open" aria-haspopup="dialog" @click=${(e: Event) => void this.passwordFrom(e.currentTarget as HTMLElement)}>${icon(UI.lock, 16)}<span>${t('privacy-password-ellipsis')}</span></button>
      </div>
    </section>`;
  }

  render() {
    const held = this.held;
    const privacy = html`<to-dialog class="to-privacy-dialog" heading=${t('privacy-privacy')} .body=${held ? html`${this.doc ? this.renderDoc() : nothing}${this.renderDevice(held)}` : nothing}></to-dialog>`;
    if (!this.doc) return privacy;
    const unlocking = unlockForm({ wrong: this.wrong, busy: this.busy, submit: (e) => void this.tryPassword(e), input: () => (this.wrong = false) });
    return html`${privacy}<to-dialog class="to-unlock-dialog" heading=${t('common-this-document-is-locked')} .body=${unlocking}></to-dialog>
      <to-dialog class="to-password-dialog" heading=${t('common-password')} .body=${this.renderPassword()} @to-close=${() => (this.made = '')}></to-dialog>`;
  }
}
customElements.define('to-privacy', ToPrivacy);
