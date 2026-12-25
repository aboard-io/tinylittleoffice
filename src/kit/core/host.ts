/**
 * What an app asks of the page around it: where a document opens on its own, and which document a pasted link names.
 * The site's answers are the defaults. A page that holds an editor sets its own (docs/library.md). Apps never read
 * `location` or `history` (test/lints.test.ts). With no page (the API, a node test) a link is the fragment alone.
 */
import { lookup } from './app.ts';
import { decodeDoc, encodeDoc, isSealed } from './codec.ts';
import { go, parseHash, routeHash, siteOf } from './route.ts';
import { LOCKED_LANG, lockedFence, placedLink } from '../share/locked.ts';

/** A document as a fence holds it: its app (or "locked") and its text. */
export interface Placed {
  lang: string;
  body: string;
}

/**
 * Pictures, for a host that stores bytes (doc/image.ts). `put` stores a file and returns the reference a document
 * holds, with the size when known. `url` is where the browser fetches it: the host's origin or one its
 * Content-Security-Policy allows. `bytes` lets a PDF or a PNG include the picture. `maxBytes` is checked before a
 * put. The site stores no bytes and leaves this undefined, so it offers no picture under Insert and shows a picture's
 * words.
 */
export interface HostImages {
  put(file: Blob): Promise<{ ref: string; w?: number; h?: number }>;
  url(ref: string): string;
  bytes?(ref: string): Promise<Uint8Array>;
  maxBytes?: number;
}

export interface Host {
  /** The address where a document opens in its app. `display` gives its Display Link, and `lang` the language it opens in. */
  link(lang: string, body: string, opts?: { display?: boolean; lang?: string | null }): string;
  /** The document a link names, or null. A sealed one is returned as a locked fence. */
  read(words: string): Placed | null;
  /** Opens a document in its app, in a new tab or with `here` in this one. The site seals one that comes from a locked document. */
  open(lang: string, body: string, here?: boolean): void;
  /** The pictures this page keeps, or undefined (docs/library.md, Images, where the host keeps them). */
  images?: HostImages;
}

/** This page's site ("https://tinylittleoffice.com/"), or '' where there is no page. */
const siteHere = (): string => (typeof location !== 'undefined' && location.origin !== 'null' ? siteOf(location.href, (id) => !!lookup.appOf(id)) : '');

/** The default answers for the site at `site()`. A page at another address (the Storybook) passes the site's. */
export const siteHost = (site: () => string): Host => ({
  link: (lang, body, opts = {}) => (opts.display && lang !== LOCKED_LANG ? site() + routeHash(lang, encodeDoc(body), '', true, null, opts.lang ?? null) : placedLink(lang, body, encodeDoc, site())),
  open(lang, body, here) {
    if (here) go(routeHash(lang, encodeDoc(body)));
    else window.open(this.link(lang, body), '_blank', 'noopener');
  },
  read(words) {
    const s = words.trim();
    if (!/^https?:\/\/\S+#\/[vb]\d+\//.test(s)) return null;
    const { app, payload } = parseHash(s.slice(s.indexOf('#')));
    if (!app || !lookup.appOf(app)) return null;
    // A locked document goes in still sealed (kit/share/locked.ts).
    if (isSealed(payload)) {
      const { lang, body } = lockedFence(app, payload) as Placed;
      return { lang, body };
    }
    const text = decodeDoc(payload);
    return payload && !text ? null : { lang: app, body: text };
  },
});

/** The host every app asks. A page that holds an editor replaces parts with `Object.assign(host, …)`. */
export const host: Host = siteHost(siteHere);
