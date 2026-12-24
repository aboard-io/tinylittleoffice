/**
 * Asks before a link leaves the site. Anyone can put any address in a document, and a link's words need not match
 * where it goes. The dialog shows the site's name in large type and the whole address, with Cancel (focused) and Go
 * (a new tab, no opener, no referrer). Only web, email and phone links open at all.
 *
 * installLinkGuard() adds one capture-phase listener for click and auxclick (a middle click), so it covers every link
 * on the page. Enter on a link and Mod+click arrive as clicks. These pass without a question: links to this origin,
 * blob: files that this page made, and the site's own links to its maker and its source (`data-to-chrome`), which are
 * allowed only to those two origins (kit/core/network.ts). openLink(href) asks the same question for a link opened by
 * code.
 */
import { html, nothing } from 'lit';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { toast } from '../core/say.ts';
import type { ToDialog } from './dialog.ts';
import './dialog.ts';
import { origin } from '../core/network.ts';

const OPENS = ['http:', 'https:', 'mailto:', 'tel:'];

/** Where a link goes: null when it stays on the site, 'refused' when it must not open, or else the address. */
export function leaving(href: string, base = location.href): URL | 'refused' | null {
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return 'refused';
  }
  const here = new URL(base).origin;
  if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin === here) return null;
  // A file this page made, such as a download.
  if (url.protocol === 'blob:' && url.origin === here) return null;
  if (!OPENS.includes(url.protocol)) return 'refused';
  return url;
}

let guard: ToDialog | null = null;
/** The page's one guard dialog, made when first needed. */
function theGuard(): ToDialog {
  if (!guard || !guard.isConnected) {
    guard = document.createElement('to-dialog') as ToDialog;
    guard.className = 'to-link-guard';
    document.body.append(guard);
  }
  return guard;
}

/**
 * Characters that reorder or hide text: the bidi controls and marks (U+061C, U+200E–200F, U+202A–202E, U+2066–2069),
 * the zero-width characters (U+200B–200D, U+2060–2064) and the byte-order mark (U+FEFF).
 */
const HIDDEN = /[\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

/**
 * What the dialog says about an address: what the link does, and the host, mailbox or number to show in large type.
 * Null for a mailbox or number that contains HIDDEN characters, because it could be drawn as a different one. A web
 * host needs no such check: the browser's own spelling of it is shown.
 */
export function where(u: URL): { what: string; name: string } | null {
  if (u.protocol === 'mailto:' || u.protocol === 'tel:') {
    let name = u.pathname;
    try {
      name = decodeURIComponent(name);
    } catch {
      // Not valid percent-encoding: show it as written.
    }
    if (HIDDEN.test(name)) return null;
    return { what: u.protocol === 'mailto:' ? t('leave-this-link-writes-email-to') : t('leave-this-link-calls'), name };
  }
  // The browser's spelling, so a look-alike letter shows as xn--.
  return { what: t('leave-you-are-leaving-tiny-little'), name: u.hostname };
}

/** Asks before going to this address. */
export async function ask(url: URL): Promise<void> {
  const said = where(url);
  if (!said) return toast(t('leave-this-link-hides-characters-in'));
  const { what, name } = said;
  const d = theGuard();
  const go = () => {
    d.close();
    window.open(url.href, '_blank', 'noopener,noreferrer');
  };
  // The dialog is described by what the link does and where, so a screen reader reads it. The focus is on Cancel,
  // which says neither.
  const id = (part: string) => `${d.uid}-${part}`;
  const plain = url.protocol === 'http:';
  d.heading = t('leave-do-you-trust-this-link');
  d.describedby = [id('what'), id('host'), ...(plain ? [id('warn')] : [])].join(' ');
  d.body = html`<p class="lg-what" id=${id('what')}>${what}</p>
    <p class="lg-host" id=${id('host')} dir="ltr">${name}</p>
    ${plain ? html`<p class="lg-warn" id=${id('warn')}>${icon(UI.shield, 16)} ${t('leave-not-secure-address-what-you')}</p>` : nothing}
    <p class="lg-label">${t('leave-whole-address')}</p>
    <code class="lg-url" dir="ltr">${url.href}</code>
    <p class="lg-note">${t('leave-someone-wrote-this-link-into')}</p>
    <div class="lg-buttons">
      <button type="button" class="to-btn lg-cancel" autofocus @click=${() => d.close()}>${icon(UI.close, 18)}<span>${t('common-cancel')}</span></button>
      <button type="button" class="to-btn lg-go" @click=${go}><span>${t('leave-go')}</span>${icon(UI.open, 18)}</button>
    </div>`;
  await d.show();
  d.querySelector<HTMLButtonElement>('.lg-cancel')?.focus();
}

/** Says that this kind of link does not open here. */
const refuse = () => toast(t('leave-links-of-this-kind-do'));

/** Opens a link from code, asking first. */
export function openLink(href: string) {
  const url = leaving(href);
  if (url === 'refused') return refuse();
  if (url === null) return void window.open(new URL(href, location.href).href, '_blank', 'noopener');
  void ask(url);
}

/** An anchor's address as written, in HTML or SVG. */
const hrefOf = (a: Element) => a.getAttribute('href') ?? a.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';

/** The origins that the site's own links may open without a question. */
const CHROME = [origin('maker'), origin('source')];

const guarded = new WeakSet<Document>();
/** Asks before any click on a link that leaves the site. */
export function installLinkGuard(root: Document = document) {
  if (guarded.has(root)) return;
  guarded.add(root);
  const catchIt = (e: MouseEvent) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    // An SVG link may have its address in xlink:href.
    const a = e.composedPath().find((n): n is Element => n instanceof Element && n.localName === 'a' && !!hrefOf(n));
    if (!a || a.closest('.to-link-guard')) return;
    // In editable text a click puts the caret in the link, and Mod+click follows it. The nearest contenteditable
    // decides: a link in something placed among the words with contenteditable="false" (a table's Link column, a
    // card) is not being edited, so it is asked about.
    if (a.closest('[contenteditable]')?.getAttribute('contenteditable') === 'true' && !(e.metaKey || e.ctrlKey) && e.type === 'click') return void e.preventDefault();
    // The site's own link to its maker or its source, not a document's.
    if (a.hasAttribute('data-to-chrome') && CHROME.includes(new URL(hrefOf(a), location.href).origin)) return;
    // A download that the page is saving.
    if (a.hasAttribute('download') && /^(blob|data):/.test(hrefOf(a))) return;
    const url = leaving(hrefOf(a));
    if (url === null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (url === 'refused') refuse();
    else void ask(url);
  };
  root.addEventListener('click', catchIt, true);
  root.addEventListener('auxclick', catchIt, true);
}
