/**
 * Opens a file dropped on the page. The document is put in a link and the link is followed, so no file is kept and
 * nothing is sent.
 *
 * - A .tlo (from Download → Text) opens in its own app, which its head names. A .json (Download → Data) does too if
 *   it fits the schema (src/doc/json.ts).
 * - A .md or .txt opens in the current app, or else the Word Processor, titled by its file name if it has no title.
 * - A web page (.html) opens in the Word Processor with the text, lists, tables and links that pasting it would give
 *   (kit/text/clipboard.ts htmlToBlocks).
 * - A zip's .tlo and .md files are documents (kit/core/plain.ts readZip). Under Saved they are added to the saved
 *   ones (kit/share/library.ts keepAll), except one already there with the same text. Under Private a dialog lists
 *   them, and offers to save them or open one. A zip of one document opens it.
 * - Another program's file (.docx, .pdf, .xlsx…) is not read. A dialog suggests copying and pasting its contents,
 *   which keeps headings, lists and tables, or converting it to Markdown with pandoc's converter, which runs in the
 *   browser.
 */
import { html } from 'lit';
import { appOf } from '../core/apps.ts';
import { encodeDoc } from '../core/codec.ts';
import { parse, write } from '../../doc/index.ts';
import { t } from '../core/i18n.ts';
import { icon, UI } from '../draw/icons.ts';
import { imagesKept } from '../draw/image-picture.ts';
import { readFile, readPlain, readZip, type InZip, type Plain } from '../core/plain.ts';
import { keepDocuments, keeping, setPrivate } from '../share/privacy.ts';
import { origin } from '../core/network.ts';
import { go, routeHash } from '../core/route.ts';
import { toast } from '../core/say.ts';
import { unzip } from './zip.ts';
import type { ToDialog } from '../ui/dialog.ts';
import '../ui/dialog.ts';

const known = (id: string) => !!appOf(id);

/** The title in a file's document, from its head or a heading. '' if only its first words would name it, because the file's name is better then. */
const namedIn = (app: string, text: string): string => {
  const { head, blocks } = parse(text);
  return head.title || blocks.some((b) => b.k === 'h') ? appOf(app)!.title(text) : '';
};
/** A document read from a file as a link's hash, titled by the file's name if it has no title. */
function linkOf(plain: Pick<Plain, 'app' | 'text' | 'title'>): string {
  const def = appOf(plain.app)!;
  const doc = plain.title && !namedIn(plain.app, plain.text) ? def.retitle(plain.text, plain.title) : plain.text;
  return routeHash(def.id, encodeDoc(doc));
}

/** A file's text as a link's hash, or '' when it is not text. */
function hashFor(name: string, text: string, fallback: string): string {
  const plain = readFile(name, text, fallback, known);
  return plain ? linkOf(plain) : '';
}

const isJson = (file: File) => /\.json$/i.test(file.name) || /^application\/json/.test(file.type);

/** A .json's document as a link's hash, or '' when it is not JSON or does not fit the schema. */
async function jsonHash(name: string, json: string, fallback: string): Promise<string> {
  const { jsonDoc } = await import('../../doc/json.ts');
  try {
    return hashFor(name, write(jsonDoc(json)), fallback);
  } catch {
    return '';
  }
}

const isHtml = (file: File) => /\.x?html?$/i.test(file.name) || /^text\/html/.test(file.type);

/** A web page's text as the hash of a Word Processor document, or '' when it has none. */
async function htmlHash(name: string, markup: string): Promise<string> {
  const { htmlToBlocks } = await import('../text/clipboard.ts');
  const blocks = htmlToBlocks(markup);
  return blocks.length ? hashFor(name, write({ head: {}, blocks }), 'write') : '';
}

/** Another program's files, which are not opened as text. */
const FOREIGN = /\.(?:docx?|docm|dotx?|rtf|odt|ott|fodt|pages|wpd|wps|epub|mobi|azw3?|pdf|pptx?|potx|key|odp|xlsx?|xlsm|ods|numbers)$/i;

/** pandoc's converter. It runs in the browser, so the file stays on the device. */
const PANDOC = `${origin('pandoc')}/app/`;

const isImage = (file: File) => file.type.startsWith('image/');

const isZip = (file: File) => /\.zip$/i.test(file.name) || /^application\/(?:x-)?zip/.test(file.type);

/** Opens a file's document as a new entry in the tab's history, so Back returns. A zip's documents are saved or offered. */
export async function openFile(file: File, fallback: string): Promise<boolean> {
  if (isZip(file)) return openZip(file, fallback);
  if (isImage(file) && !imagesKept()) {
    toast(t('open-no-pictures'));
    return false;
  }
  if (FOREIGN.test(file.name)) {
    void cannotOpen(file.name);
    return false;
  }
  if (file.size > 2_000_000) {
    toast(t('open-that-file-is-too-large'));
    return false;
  }
  const words = await file.text();
  const hash = isJson(file) ? await jsonHash(file.name, words, fallback) : isHtml(file) ? await htmlHash(file.name, words) : hashFor(file.name, words, fallback);
  if (!hash) {
    toast(t('open-that-file-is-not-words'));
    return false;
  }
  if (go(hash)) toast(t('open-opened-name', { name: file.name }));
  return true;
}

/**
 * Opens a file dropped anywhere on the page. A picture pasted where no host keeps pictures gets a message. `before`
 * brings the link up to date first, and `app` is the current app. Returns the function that removes the listeners.
 */
export function opensDropped(before: () => void, app: () => string): () => void {
  const over = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const drop = (e: DragEvent) => {
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    e.preventDefault();
    before();
    void openFile(file, app());
  };
  // On capture, because an editor may stop its own paste. Copied cells come as both text and a picture, and count as
  // text.
  const paste = (e: ClipboardEvent) => {
    const dt = e.clipboardData;
    if (dt && !imagesKept() && !dt.getData('text/plain') && [...dt.files].some(isImage) && app()) toast(t('open-no-pictures'));
  };
  window.addEventListener('paste', paste, true);
  window.addEventListener('dragover', over);
  window.addEventListener('drop', drop);
  return () => (window.removeEventListener('paste', paste, true), window.removeEventListener('dragover', over), window.removeEventListener('drop', drop));
}

/**
 * Replaces a plain-parameter link ("#title=…&doc=…", kit/core/plain.ts) with the packed link for the same document.
 * It replaces the address, so Back does not return to it.
 */
export function unplain(pageApp: string) {
  const plain = readPlain(location.hash, pageApp, (id) => !!appOf(id));
  if (!plain) return;
  const def = appOf(plain.app)!;
  const doc = plain.title ? def.retitle(plain.text, plain.title) : plain.text;
  const view = plain.view === 'show' ? '' : plain.view;
  history.replaceState(null, '', routeHash(def.id, encodeDoc(doc), view) + (plain.view === 'show' ? '?show' : ''));
}

/** The link to a zip's document. A locked one has its own. One with text is titled by its file's name if it has no title. */
const opens = (d: InZip) => (d.payload ? routeHash(d.app, d.payload) : linkOf(d));
/** A zip's document as it is saved: its text as written, and its title. */
const kept = (d: InZip) => ({ app: d.app, title: d.payload ? '' : namedIn(d.app, d.text) || d.title || appOf(d.app)!.title(d.text), hash: routeHash(d.app, d.payload || encodeDoc(d.text)) });

/** Opens a zip: its documents are saved (Saved) or offered (Private). A single one opens. */
async function openZip(file: File, fallback: string): Promise<boolean> {
  let docs: InZip[] = [];
  try {
    // A document is at most 2 MB, as in openFile, so anything larger is not inflated.
    docs = readZip(
      unzip(new Uint8Array(await file.arrayBuffer()), (name, size) => /\.(?:tlo|md|markdown|txt)$/i.test(name) && size <= 2_000_000),
      fallback,
      known,
    );
  } catch {
    // Not a zip. Treated as an empty one.
  }
  if (!docs.length) {
    toast(t('open-that-zip-holds-no-documents'));
    return false;
  }
  if (docs.length === 1) {
    if (go(opens(docs[0]))) toast(t('open-opened-name', { name: docs[0].title || file.name }));
    return true;
  }
  if (keeping()) {
    keepDocuments(docs.map(kept));
    toast(t('open-n-documents-kept', { n: docs.length }));
    return true;
  }
  void offer(docs);
  return true;
}

let dialog: ToDialog | null = null;

/** Under Private, lists a zip's documents by app and title, with buttons to save them here (which turns on Saved) or open the first. A tap on one opens it. */
async function offer(docs: InZip[]) {
  if (!dialog?.isConnected) {
    dialog = document.createElement('to-dialog') as ToDialog;
    dialog.className = 'to-zip-dialog';
    document.body.append(dialog);
  }
  const d = dialog;
  const keepThem = async () => {
    await setPrivate(false);
    keepDocuments(docs.map(kept));
    d.close();
    toast(t('open-saving-in-this-browser-n', { n: docs.length }));
  };
  const open = (hash: string) => {
    d.close();
    go(hash);
  };
  const byApp = [...new Set(docs.map((x) => x.app))].map((app) => ({ def: appOf(app)!, docs: docs.filter((x) => x.app === app) }));
  d.heading = t('common-n-documents', { n: docs.length });
  d.body = html`<p class="to-hint">${t('open-nothing-is-saved-on-this')}</p>
    ${byApp.map(
      ({ def, docs }) => html`<h3 class="to-zip-app">${def.name}</h3>
        <ul class="to-zip-docs">
          ${docs.map((x) => {
            const href = opens(x);
            return html`<li><a href=${href} @click=${(e: Event) => (e.preventDefault(), open(href))}>${icon(def.icon, 16)}<span>${namedIn(x.app, x.text) || x.title || def.title(x.text) || t('common-untitled')}</span></a></li>`;
          })}
        </ul>`,
    )}
    <div class="to-zip-acts">
      <button type="button" class="to-btn primary to-zip-keep" @click=${() => void keepThem()}>${icon(UI.device, 16)}<span>${t('open-keep-them-on-this-device')}</span></button>
      <button type="button" class="to-btn to-zip-first" @click=${() => open(opens(docs[0]))}><span>${t('open-first')}</span></button>
      <button type="button" class="to-btn to-zip-cancel" @click=${() => d.close()}><span>${t('common-cancel')}</span></button>
    </div>`;
  await d.show();
}

let unread: ToDialog | null = null;

/** Says that another program's file cannot be opened, and what to do instead. */
async function cannotOpen(name: string) {
  if (!unread?.isConnected) {
    unread = document.createElement('to-dialog') as ToDialog;
    unread.className = 'to-unread-dialog';
    document.body.append(unread);
  }
  const d = unread;
  d.heading = t('open-cant-open-name', { name });
  d.body = html`<p>${t('open-copy-and-paste-instead')}</p>
    <p>${t('open-or-pandoc')}</p>
    <div class="to-zip-acts">
      <a class="to-btn primary to-unread-pandoc" href=${PANDOC} target="_blank" rel="noopener noreferrer" @click=${() => d.close()}><span>${t('open-pandoc-converter')}</span>${icon(UI.open, 16)}</a>
    </div>`;
  await d.show();
}
