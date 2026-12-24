/**
 * Opening a file: a .tlo (the text a Download → Text (TLO) gives, its app in its head) opens as its own app
 * and title; a .md or .txt opens in the app open now, else the Word Processor, called by its file name when
 * it names nothing itself. Reached by a file dropped anywhere on the page (the shell); the menu's Open a file… is
 * gone (Paul, 2026-10-12). A .json (Download → Data (JSON): the kernel's document, src/doc/json.ts)
 * opens as its .tlo would, when it fits the schema; one that does not is said so. The document goes into a link and the link is followed: no
 * file is kept, nothing is sent.
 *
 * A zip goes in too (Paul, 2026-10-11: "Let me download all my docs as a single zip file and upload them too"):
 * its .tlo and .md files are documents (kit/core/plain.ts readZip), the rest of it (a README, a picture) left alone. Under Saved they are kept (kit/share/library.ts keepAll),
 * a document already kept with the same text left as it is; under Private a dialog lists them by app and name and
 * offers to keep them (Saved turned on) or open one. A zip of one document opens it, as that file would.
 *
 * A web page (.html) opens in the Word Processor as its words would paste (kit/text/clipboard.ts htmlToBlocks): its
 * headings, lists, tables and links, not its tags. Another program's file (.docx, .rtf, .odt, .pdf, .epub, .xlsx…) is
 * not read here (Paul, 2026-11-28: "We don't have to do everything"): a dialog says to copy what is in it and paste
 * it, which keeps a Word or Google document's headings, lists and tables, or to turn it into Markdown with pandoc's
 * converter, which runs in the browser that opens it, and open that.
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

/** What a file's document calls itself, by its head or a heading; '' where only its first words would name it, so the file's name does. */
const namedIn = (app: string, text: string): string => {
  const { head, blocks } = parse(text);
  return head.title || blocks.some((b) => b.k === 'h') ? appOf(app)!.title(text) : '';
};
/** A document read from a file as a link's hash, called by the file's name when it names nothing itself. */
function linkOf(plain: Pick<Plain, 'app' | 'text' | 'title'>): string {
  const def = appOf(plain.app)!;
  const doc = plain.title && !namedIn(plain.app, plain.text) ? def.retitle(plain.text, plain.title) : plain.text;
  return routeHash(def.id, encodeDoc(doc));
}

/** A file's words as a link's hash; '' when it is not words. */
function hashFor(name: string, text: string, fallback: string): string {
  const plain = readFile(name, text, fallback, known);
  return plain ? linkOf(plain) : '';
}

const isJson = (file: File) => /\.json$/i.test(file.name) || /^application\/json/.test(file.type);

/** A .json's document as a link's hash, as its .tlo would be ('' when it is not a document: not JSON, or not the schema's). */
async function jsonHash(name: string, json: string, fallback: string): Promise<string> {
  const { jsonDoc } = await import('../../doc/json.ts');
  try {
    return hashFor(name, write(jsonDoc(json)), fallback);
  } catch {
    return '';
  }
}

const isHtml = (file: File) => /\.x?html?$/i.test(file.name) || /^text\/html/.test(file.type);

/** A web page's words as a link's hash: a Word Processor document of what pasting them would give ('' when it holds none). */
async function htmlHash(name: string, markup: string): Promise<string> {
  const { htmlToBlocks } = await import('../text/clipboard.ts');
  const blocks = htmlToBlocks(markup);
  return blocks.length ? hashFor(name, write({ head: {}, blocks }), 'write') : '';
}

/** Another program's file, its words held in a form of its own: never opened as text, never guessed at. */
const FOREIGN = /\.(?:docx?|docm|dotx?|rtf|odt|ott|fodt|pages|wpd|wps|epub|mobi|azw3?|pdf|pptx?|potx|key|odp|xlsx?|xlsm|ods|numbers)$/i;

/** pandoc's converter, which runs in the browser that opens it: the file never leaves the device. */
const PANDOC = `${origin('pandoc')}/app/`;

const isImage = (file: File) => file.type.startsWith('image/');

const isZip = (file: File) => /\.zip$/i.test(file.name) || /^application\/(?:x-)?zip/.test(file.type);

/** Open a file: its document, in its app, as a new entry in the tab's history (Back returns); a zip's documents, kept or offered. */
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

/** A file dropped anywhere on the page opens (the shell's), and a picture pasted in a document says why it does not go in: `before` makes the link current first, `app` is the app open now. Returns the undo. */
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
  // Capturing: an editor's own paste may stop there. Cells copied as words and a picture of them are words.
  const paste = (e: ClipboardEvent) => {
    const dt = e.clipboardData;
    if (dt && !imagesKept() && !dt.getData('text/plain') && [...dt.files].some(isImage) && app()) toast(t('open-no-pictures'));
  };
  window.addEventListener('paste', paste, true);
  window.addEventListener('dragover', over);
  window.addEventListener('drop', drop);
  return () => (window.removeEventListener('paste', paste, true), window.removeEventListener('dragover', over), window.removeEventListener('drop', drop));
}

/** A plain-parameter link ("#title=…&doc=…", kit/core/plain.ts) made the packed link it stands for, the address replaced (Back does not return to it). */
export function unplain(pageApp: string) {
  const plain = readPlain(location.hash, pageApp, (id) => !!appOf(id));
  if (!plain) return;
  const def = appOf(plain.app)!;
  const doc = plain.title ? def.retitle(plain.text, plain.title) : plain.text;
  const view = plain.view === 'show' ? '' : plain.view;
  history.replaceState(null, '', routeHash(def.id, encodeDoc(doc), view) + (plain.view === 'show' ? '?show' : ''));
}

/** A zip's document as it opens: a locked one is its link; one with words is called by its file's name if it names nothing. */
const opens = (d: InZip) => (d.payload ? routeHash(d.app, d.payload) : linkOf(d));
/** As it is kept: its text as it was written, and the name the zip gives it. */
const kept = (d: InZip) => ({ app: d.app, title: d.payload ? '' : namedIn(d.app, d.text) || d.title || appOf(d.app)!.title(d.text), hash: routeHash(d.app, d.payload || encodeDoc(d.text)) });

/** A zip opened: its documents kept (Saved) or offered (Private); one alone opens. */
async function openZip(file: File, fallback: string): Promise<boolean> {
  let docs: InZip[] = [];
  try {
    // A document is small (a file over 2 MB is not one, as above): only those are inflated.
    docs = readZip(
      unzip(new Uint8Array(await file.arrayBuffer()), (name, size) => /\.(?:tlo|md|markdown|txt)$/i.test(name) && size <= 2_000_000),
      fallback,
      known,
    );
  } catch {
    // Not a zip after all: the same as one with nothing in it.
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

/** Under Private, a zip's documents listed by app and name: keep them here (Saved turned on), open the first, or a tap on one opens it. */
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

/** Another program's file: what to do instead, copy and paste, or pandoc's converter and the Markdown it gives. */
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
