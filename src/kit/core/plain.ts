/**
 * Documents written by hand, without the codec: plain-parameter links and .tlo files. The shell, the API (src/api.ts)
 * and the tests read them through here. It touches no DOM.
 *
 * A plain link is "/<app>/#title=…&doc=…&by=…" (or "#app=sheet&doc=…", or "#md=…"). `doc` and `md` both hold TLO
 * text, URL-encoded. The app is the `app` parameter, else the head's `app:`, else the page's own, else the Word
 * Processor. The shell turns the link into a packed one on arrival.
 *
 * A .tlo file is the document's text with `app: <id>` in its head. Opening it removes the `app` key, which links do
 * not carry.
 */
import { takeHead, withHead } from '../../doc/index.ts';
import { parseHash } from './route.ts';

/** What a plain link or a file holds: its app and its text. */
export interface Plain {
  app: string;
  text: string;
  /** A view asked for (`view=pdf`, `view=show`), or ''. */
  view: string;
  /** The name to give it with the app's `retitle`, or ''. */
  title: string;
}

const APP = /^[a-z][a-z0-9-]*$/;

/** The text with "\n" line ends, no byte order mark, and one "\n" at the end (none when empty). */
const tidy = (s: string) => {
  const t = s.replace(/\r\n?/g, '\n').replace(/^﻿/, '').replace(/\s+$/, '');
  return t ? t + '\n' : '';
};

/** The app a text names in its head, and the text without that key. */
export function appInHead(text: string): [string, string] {
  const [took, rest] = takeHead(text, ['app']);
  const app = (took.app ?? '').trim().toLowerCase();
  return APP.test(app) ? [app, rest] : ['', took.app !== undefined ? rest : text];
}

/**
 * Reads a plain-parameter fragment, or returns null when it is something else (a packed link, the home page).
 * `pageApp` is the app whose page this is, and `known` says which ids are apps.
 */
export function readPlain(hash: string, pageApp: string, known: (id: string) => boolean): Plain | null {
  const h = hash.replace(/^#/, '');
  if (!h || h.startsWith('/')) return null;
  const q = new URLSearchParams(h);
  const body = q.get('doc') ?? q.get('md');
  if (body === null) return null;
  const [named, text] = appInHead(tidy(body));
  const asked = (q.get('app') ?? '').toLowerCase();
  const app = [asked, named, pageApp].find((id) => id && known(id)) ?? 'write';
  const one = (k: string) => q.get(k)?.replace(/\s+/g, ' ').trim() ?? '';
  const by = one('by');
  const view = one('view').replace(/[^A-Za-z0-9.]/g, '');
  return { app, text: by ? withHead(text, { by }) : text, view, title: one('title') };
}

/** URL-encodes as a form does (a space is "+"), and escapes the characters a fragment would misread. */
const enc = (s: string) =>
  encodeURIComponent(s)
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** A plain-parameter link for a document, the kind the skill teaches agents to write. */
export function plainLink(site: string, app: string, text: string, opts: { title?: string; by?: string; view?: string } = {}): string {
  const parts = [
    ...(opts.title ? [`title=${enc(opts.title)}`] : []),
    ...(opts.by ? [`by=${enc(opts.by)}`] : []),
    ...(opts.view ? [`view=${enc(opts.view)}`] : []),
    `doc=${enc(text.replace(/\n+$/, ''))}`,
  ];
  return `${site.replace(/\/?$/, '/')}${app}/#${parts.join('&')}`;
}

/** A document as a .tlo file. */
export const tloText = (app: string, text: string): string => withHead(text, { app });

/**
 * Reads a file as a document. A text whose head names an app opens in that app; any other text (.md, .txt) opens in
 * `fallback`. The file's name is the title when the document has none. Null for a file that is not text.
 */
export function readFile(name: string, text: string, fallback: string, known: (id: string) => boolean): Plain | null {
  if (text.includes('\u0000')) return null;
  const [named, rest] = appInHead(tidy(text));
  const app = named && known(named) ? named : known(fallback) ? fallback : 'write';
  return { app, text: rest, view: '', title: name.replace(/\.[A-Za-z0-9]+$/, '').trim() };
}

/** A document found in a zip: its app, its text (or a locked one's payload), and the name its file gives it. */
export interface InZip {
  app: string;
  text: string;
  title: string;
  /** A locked document's payload ("e…" or "E…"), or ''. */
  payload: string;
}

/**
 * The documents in a zip (kit/file/zip.ts unzip), in the zip's order. A folder names the app where the head does not,
 * else `fallback`. A .txt holding one document link, as a locked document is saved, is that document. Other files are
 * skipped. A file called "untitled" or "locked" gives no name.
 */
export function readZip(files: Record<string, Uint8Array>, fallback: string, known: (id: string) => boolean): InZip[] {
  const found: InZip[] = [];
  for (const [path, bytes] of Object.entries(files)) {
    const parts = path.split('/');
    const name = parts.at(-1)!;
    if (!name || parts.some((p) => p.startsWith('.') || p === '__MACOSX')) continue;
    const dir = parts.at(-2) ?? '';
    const here = known(dir) ? dir : fallback;
    const words = new TextDecoder().decode(bytes);
    if (/\.txt$/i.test(name)) {
      // The link is the last line. A line before it, "title: …", is for people.
      const link = words.trim().split('\n').at(-1)!.trim();
      const { app, payload } = /^\S*#\/[vb]\d+\/\S+$/.test(link) ? parseHash(link.slice(link.indexOf('#'))) : { app: null, payload: '' };
      if (app && known(app) && payload) found.push({ app, text: '', title: '', payload });
      continue;
    }
    if (!/\.(?:tlo|md|markdown)$/i.test(name)) continue;
    const doc = readFile(name, words, here, known);
    if (doc?.text) found.push({ app: doc.app, text: doc.text, title: /^(?:untitled|locked)(?:-\d+)?$/.test(doc.title) ? '' : doc.title, payload: '' });
  }
  return found;
}
