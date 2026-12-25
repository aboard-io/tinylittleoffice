/**
 * The link: "#/b2/<app>/<payload>" ("#/v1/…" and "#/v2/…" are read too; kit/core/codec.ts gives the payload's
 * format). A browser never sends what follows "#" to a server. The rest of a link:
 *
 * - ".<view>" after the app opens the document as a view: a file to download ("text.pdf"), or "embed", its pages
 *   alone for another site's frame (served at "<site>embed/").
 * - "?d" is the Present link: the pages, to read or print. "?d&text" shows its words instead (withText).
 * - "?show" opens a deck presenting.
 * - "?s=<id>&x=<expires>" (ms since the epoch) is added by a short link (kit/share/short.ts), and the shell shows how
 *   long it has left. tinier appends it, so "?d?s=…" is read as "?d&s=…". Links the shell shares leave it out.
 * - "?lang=<code>" is the language chosen in the menu (withLang). The home page has it too ("#/?lang=ht").
 *
 * This module only reads and builds strings, except `go` and `currentHash`.
 */

import { cleanPayload, isSealed, payloadVersion, withBreaks } from './codec.ts';

/**
 * The link format version that is written: 2 is base62 with a checksum, 1 is base64url (kit/core/codec.ts). Version 1
 * is read forever. A link of a higher version is not read, and the page says it was made by a newer Tiny Little
 * Office.
 */
export const LINK_VERSION = 2;
/**
 * What every document's link starts with. "b" marks the beta: its format may change before version 2 is released,
 * when links become "#/v2/". Both letters are read.
 */
export const LINK = `#/b${LINK_VERSION}/`;

export interface Route {
  /** The app's id, or null when the link is not a document (the home page). */
  app: string | null;
  payload: string;
  version: number;
  /** The view asked for, or '' for the editor. */
  view: string;
  /** The Present link. */
  display: boolean;
  /** The short link it arrived by: its id and when it expires (ms since the epoch). */
  arrived: { id: string; expires: number } | null;
  /** The payload is sealed under a password. */
  sealed: boolean;
  /** Opens presenting (a deck). Absent when not. */
  show?: true;
  /** The language the link opens in. Absent when its maker chose none. */
  lang?: string;
  /** A Present link shown as its text layer (kit/text/text-view.ts). Absent when not. */
  text?: true;
}

const ROUTE = /^#\/[vb](\d+)\/([a-z][a-z0-9-]*)(?:\.([A-Za-z0-9.]+))?(?:\/([^?]*))?(?:\?(.*))?$/;
/** A language's code as src/i18n names its files: "ht", "pt-br", "zh-hant". */
const LANG = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;
/** Whether a code is a well-formed language code. */
export const isLang = (code: string) => LANG.test(code);
/** A query's language as a property to spread, empty when absent or malformed. */
const langOf = (q: URLSearchParams) => {
  const lang = q.get('lang') ?? '';
  return isLang(lang) ? { lang } : {};
};

/** The shell's flushLink. The link follows the document only when typing pauses. */
let flusher: () => void = () => {};
export const onFlush = (fn: () => void) => void (flusher = fn);
/** The address with the document as it is now. Code outside the shell that reads the link reads it here. */
export function currentHash(): string {
  flusher();
  return typeof location === 'undefined' ? '' : location.hash;
}

export function parseHash(hash: string): Route {
  const m = ROUTE.exec(hash);
  if (!m) {
    const at = hash.indexOf('?');
    const q = new URLSearchParams(at < 0 ? '' : hash.slice(at + 1).replace(/\?/g, '&'));
    return { app: null, payload: '', version: LINK_VERSION, view: '', display: false, arrived: null, sealed: false, ...langOf(q) };
  }
  const q = new URLSearchParams((m[5] ?? '').replace(/\?/g, '&'));
  const id = q.get('s') ?? '',
    x = q.get('x') ?? '';
  const arrived = /^[a-z0-9]{7}$/.test(id) && /^\d{1,15}$/.test(x) ? { id, expires: Number(x) } : null;
  const version = parseInt(m[1], 10);
  const payload = cleanPayload(m[4] ?? '');
  return {
    app: m[2],
    payload,
    version,
    view: m[3] ?? '',
    display: q.has('d'),
    arrived,
    sealed: isSealed(payload),
    ...(q.has('show') ? { show: true as const } : {}),
    ...langOf(q),
    ...(q.has('text') ? { text: true as const } : {}),
  };
}

/**
 * Builds a document's fragment. `view`, `display`, `arrived` and `lang` are the parts in the header. A v1 payload
 * that has not changed stays under "#/v1/", so the library recognizes the link it kept.
 */
export function routeHash(app: string, payload = '', view = '', display = false, arrived: Route['arrived'] = null, lang: string | null = null): string {
  const parts = [...(display ? ['d'] : []), ...(arrived ? [`s=${arrived.id}`, `x=${arrived.expires}`] : []), ...(lang ? [`lang=${lang}`] : [])];
  const query = parts.length ? `?${parts.join('&')}` : '';
  const prefix = payloadVersion(payload) === 1 ? '#/v1/' : LINK;
  return `${prefix}${app}${view ? '.' + view : ''}${payload ? '/' + withBreaks(payload) : ''}${query}`;
}

/**
 * The site's address from any page of it: the page's folder, without an app's page ("/sheet/") or "/embed/". The site
 * need not be at a host's root: the mirror is at "https://aboard-io.github.io/tinylittleoffice/" (docs/mirror.md).
 */
export function siteOf(href: string, isApp: (id: string) => boolean): string {
  const u = new URL(href);
  const dir = u.pathname.replace(/[^/]*$/, '');
  const last = dir.split('/').slice(-2)[0];
  return `${u.origin}${last && (isApp(last) || last === 'embed') ? dir.slice(0, -(last.length + 1)) : dir}`;
}

/**
 * The address without a preview card's id (kit/share/card.ts). A link shared with a network has it in the path
 * ("/c/<id>"), which becomes the app's page or the site's root, or, in older links, as ?c=. The document in the hash
 * is untouched.
 */
export function withoutCard(href: string, isApp: (id: string) => boolean): string {
  const here = new URL(href);
  const shared = /^(.*\/)c\/[a-z0-9]{7,12}$/.exec(here.pathname);
  if (shared) {
    const app = parseHash(here.hash).app;
    here.pathname = `${shared[1]}${app && isApp(app) ? `${app}/` : ''}`;
  }
  here.searchParams.delete('c');
  return here.href;
}

/** The address with "text" added to its query or removed. */
export function withText(hash: string, on: boolean): string {
  const at = hash.indexOf('?');
  const base = at < 0 ? hash : hash.slice(0, at);
  const params = (at < 0 ? '' : hash.slice(at + 1)).split(/[?&]/).filter((p) => p && p !== 'text');
  if (on) params.push('text');
  return params.length ? `${base}?${params.join('&')}` : base;
}

/** An address in the site with its language set, or removed for null. An empty address with no language stays empty. */
export function withLang(hash: string, lang: string | null): string {
  const at = hash.indexOf('?');
  const path = at < 0 ? hash || (lang ? '#/' : '') : hash.slice(0, at);
  const parts = (at < 0 ? [] : hash.slice(at + 1).split(/[?&]/)).filter((p) => p && !p.startsWith('lang='));
  if (lang) parts.push(`lang=${lang}`);
  return parts.length ? `${path}?${parts.join('&')}` : path;
}

/**
 * Goes to another address in the site (a template, a file, a hand-off). Returns false when the shell asks the person
 * first, because the document exists only in its link; the page then goes when they answer.
 */
export function go(hash: string): boolean {
  const now = window.dispatchEvent(new CustomEvent('to-leave', { cancelable: true, detail: hash }));
  if (now) location.hash = hash;
  return now;
}
