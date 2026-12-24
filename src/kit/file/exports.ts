/**
 * Exports a document as a file. A format is one object (app.ts Export): its extension, type and label, whether the
 * browser can show it, and how it builds its bytes from the document. formatsOf(def) is the one list of formats: the
 * kit's own (KIT_FORMATS), without those the app makes itself, then the app's. The Download table, the ".<ext>"
 * route, exportAs and the share sheet all use that list, and no code here tests for a particular extension.
 *
 * Print is not a format. It uses the browser's dialog, which can also save a PDF, through a hidden srcdoc frame with
 * @page at the page's size.
 */
import type { AppDef, Doc, Export, ExportContext, Page } from '../core/app.ts';
import { INK, MUTED, FONT, pageSvg, stack, fileName, slug, xml } from '../draw/draw.ts';
const r = (n: number) => String(Math.round(n * 100) / 100);
import type { MenuItem } from '../ui/menu.ts';
import { appOf, handOff } from '../core/apps.ts';
import { encodeDoc } from '../core/codec.ts';
import { go, parseHash, routeHash } from '../core/route.ts';
import { parse, referenceNotes, write } from '../../doc/index.ts';
import { pdf } from './pdf.ts';
import { tloText } from '../core/plain.ts';
import { copyText } from '../share/share.ts';
import { ensureIcons, iconNames, UI } from '../draw/icons.ts';
import { readyImages } from '../draw/image-picture.ts';
import { t } from '../core/i18n.ts';
import { toast } from '../core/say.ts';
import { textLayer } from '../text/text-layer.ts';
import { textHtml } from '../text/text-view.ts';

export { slug, utf8 } from '../draw/draw.ts';
export { raster } from '../draw/raster.ts';
import { drawn, jpeg, raster } from '../draw/raster.ts';

/* ---------- handing a file over ---------- */

const phone = () => /iPhone|iPad|Android/i.test(navigator.userAgent);
type Picker = (o: { suggestedName: string; types: { accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }> }>;

/**
 * Gives a file to the person: with the browser's "save as" where it has one (the File System Access API), with the
 * share sheet on a phone (it has Save to Files), and as a download otherwise or when those are refused. `share` false
 * skips the share sheet, because the Download menu has its own Share.
 */
export async function saveFile(name: string, mime: string, data: Uint8Array | string, share = true) {
  const file = new File([typeof data === 'string' ? data : (data as BlobPart)], name, { type: mime });
  const picker = (window as Window & { showSaveFilePicker?: Picker }).showSaveFilePicker;
  if (!phone() && picker && window.isSecureContext) {
    try {
      const handle = await picker.call(window, { suggestedName: name, types: [{ accept: { [mime.split(';')[0]]: [name.slice(name.lastIndexOf('.'))] } }] });
      const out = await handle.createWritable();
      await out.write(file);
      await out.close();
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }
  if (share && phone() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ---------- the kit's own formats ---------- */

/** Sharp, but within the size that a phone can hold in memory. */
const sharp = (p: Page) => Math.max(1, Math.min(2, 4096 / Math.max(p.w, p.h)));

/** The whole document as one picture. */
export function picture(pages: Page[]): Promise<Uint8Array | null> {
  const page = stack(pages);
  return raster(pageSvg(page), page.w, page.h, sharp(page));
}

/** The pages as a .pdf file of JPEGs, as sharp as the page size allows (kit/file/pdf.ts says why raster). */
async function pdfOf(pages: Page[], title: string): Promise<Uint8Array | null> {
  const drawn = [];
  for (const p of pages) {
    const k = sharp(p);
    const bytes = await jpeg(pageSvg(p), p.w, p.h, k);
    if (bytes) drawn.push({ w: p.w, h: p.h, pw: Math.round(p.w * k), ph: Math.round(p.h * k), jpeg: bytes });
  }
  return drawn.length ? pdf(drawn, title) : null;
}

/** The page's language, for a file made from it ('en' where there is no page). */
const langOf = () => (typeof document === 'undefined' ? 'en' : document.documentElement.lang || 'en');
const dirOf = () => (typeof document === 'undefined' ? '' : document.documentElement.dir);

/**
 * A document as a standalone web page, with the tags that link previews read. Its text layer (kit/text/text-view.ts
 * textHtml, `text`) comes first, for screen readers. Its pages follow as pictures, hidden from them, as in a Present
 * link.
 */
export function htmlOf(pages: Page[], title: string, link = '', text = ''): string {
  const dir = dirOf();
  return `<!doctype html>
<html lang="${langOf()}"${dir ? ` dir="${xml(dir)}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${xml(title)}</title>
<meta name="generator" content="TinyLittleOffice">
<meta property="og:title" content="${xml(title)}">${link ? `\n<link rel="alternate" href="${xml(link)}" title="${xml(t('common-open-in-tiny-little-office'))}">` : ''}
<style>body{font:17px/1.6 ${FONT};color:${INK};max-width:46em;margin:2em auto;padding:0 1em}figure{margin:1em 0}figure svg{display:block;max-width:100%;height:auto;border:1px solid #d4d4d8;border-radius:8px}footer{color:${MUTED};font-size:.85em}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}</style>
</head>
<body>
<main>
<h1>${xml(title)}</h1>
<article class="to-text sr-only">${text}</article>
<div class="pages" aria-hidden="true">
${pages.map((p) => `<figure>${pageSvg(p.alt ? p : { ...p, alt: title })}</figure>`).join('\n')}
</div>
</main>${link ? `\n<footer><p><a href="${xml(link)}">${xml(t('common-open-in-tiny-little-office'))}</a></p></footer>` : ''}
</body>
</html>
`;
}

/** A document as a page for the browser to print: one picture per printed page, each at its own size with no margin (@page). The text in the SVG stays text. */
export function printHtml(pages: Page[], title: string): string {
  const paper = `${r(pages[0].w / 96)}in ${r(pages[0].h / 96)}in`;
  return `<!doctype html>
<html lang="${langOf()}">
<head>
<meta charset="utf-8">
<title>${xml(title)}</title>
<style>@page{size:${paper};margin:0}body{margin:0}figure{margin:0;break-after:page}figure:last-child{break-after:auto}figure svg{display:block;width:100%;height:auto}</style>
</head>
<body>
${pages.map((p) => `<figure>${pageSvg(p.alt ? p : { ...p, alt: title })}</figure>`).join('\n')}
</body>
</html>
`;
}

/** Prints the pages from a hidden frame, with the browser's dialog. */
export async function printPages(pages: Page[], title: string): Promise<void> {
  document.querySelector('.to-print')?.remove();
  const frame = document.createElement('iframe');
  frame.className = 'to-print';
  frame.title = t('download-print');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = printHtml(pages, title);
  await new Promise<void>((loaded) => {
    frame.addEventListener('load', () => loaded(), { once: true });
    document.body.append(frame);
  });
  const win = frame.contentWindow;
  // The frame takes the focus to print. When it is removed, the focus returns to where it was.
  const was = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const done = () => {
    const had = frame.isConnected && (document.activeElement === frame || document.activeElement === document.body);
    frame.remove();
    if (had && was?.isConnected) was.focus({ preventScroll: true });
  };
  win?.addEventListener('afterprint', done, { once: true });
  setTimeout(done, 120_000);
  win?.focus();
  win?.print();
}

/* ---------- the formats ---------- */

/** The current document, from which a format builds. */
export interface Current {
  doc: Doc;
  ctx: ExportContext;
}

/** Paper, a PDF and a PNG cannot move, so an animation in them is drawn still (ViewOpts.still). In a web page it moves. */
const STILL = { still: true } as const;

/** The title in a file: the document's name, or what an untitled document of the app is called. */
const titleOf = (doc: Doc, { def, title }: ExportContext) => title || def.title(doc) || t('common-untitled-noun', { noun: def.noun });

/** The pages, drawn still if the format needs it. */
const pagesOf = (doc: Doc, ctx: ExportContext, still?: boolean) => ctx.def.view(doc, still ? STILL : undefined);

/**
 * The formats that every app has: PDF, picture, web page, Markdown, text and JSON. The Markdown is the document's own
 * text with its footnotes in the reference form that other programs read. A .tlo names its app (kit/core/plain.ts),
 * and so does a .json (src/doc/json.ts, with its schema in packages/doc/schema/tlo.schema.json).
 */
export const KIT_FORMATS: readonly Export[] = [
  { ext: 'pdf', label: () => t('export-pdf-file'), mime: 'application/pdf', shows: 'own', still: true, build: async (doc, ctx) => drawn(await pdfOf(pagesOf(doc, ctx, true), titleOf(doc, ctx))) },
  { ext: 'png', label: () => t('download-picture-png'), mime: 'image/png', shows: 'own', still: true, build: async (doc, ctx) => drawn(await picture(pagesOf(doc, ctx, true))) },
  {
    ext: 'html',
    label: () => t('common-web-page-html'),
    mime: 'text/html',
    shows: 'own',
    build: async (doc, ctx) => htmlOf(pagesOf(doc, ctx), titleOf(doc, ctx), ctx.link, textHtml(textLayer(ctx.def, doc))),
  },
  { ext: 'md', label: () => t('common-markdown'), mime: 'text/markdown;charset=utf-8', shows: 'text', build: (doc) => write(referenceNotes(parse(doc))) },
  { ext: 'tlo', label: () => t('download-text-tlo'), mime: 'text/plain;charset=utf-8', shows: 'text', build: (doc, { def }) => tloText(def.id, doc) },
  {
    ext: 'json',
    label: () => t('download-data-json'),
    mime: 'application/json',
    shows: 'text',
    build: async (doc, { def }) => (await import('../../doc/json.ts')).docJson(parse(tloText(def.id, doc))),
  },
];

/**
 * The formats a document of this app can be exported to: the kit's, except those the app makes in its own way (the
 * Word Processor's HTML has text, not pictures of pages), then the app's own.
 */
export function formatsOf(def: AppDef): Export[] {
  const own = (def.exports ?? []).filter((f) => !f.available || can.get(f) === true);
  const theirs = new Set(own.map((f) => f.ext));
  return [...KIT_FORMATS.filter((f) => !theirs.has(f.ext)), ...own];
}

/** The answer of each format that has an `available` check, asked once per session. A format is not listed until it answers. */
const can = new Map<Export, boolean>();
const asking = new Map<Export, Promise<void>>();

/**
 * Asks the app's formats that depend on the browser (WebM needs an encoder) whether they can be made. The shell calls
 * it when an app opens, and draws the Download table again afterwards.
 */
export function formatsReady(def: AppDef): Promise<void> {
  const ask = (f: Export) => {
    if (!asking.has(f))
      asking.set(
        f,
        f.available!().then(
          (ok) => void can.set(f, ok),
          () => void can.set(f, false),
        ),
      );
    return asking.get(f)!;
  };
  return Promise.all((def.exports ?? []).filter((f) => f.available).map(ask)).then(() => {});
}

/** The app's format with this extension, if it has one. */
export const formatOf = (def: AppDef, ext: string): Export | undefined => new Map(formatsOf(def).map((f) => [f.ext, f])).get(ext);

/** A file made from a document: its name, type and bytes. */
export interface Made {
  name: string;
  mime: string;
  data: Uint8Array | string;
}

/** Builds the document as a file of this format. */
export async function fileOf(format: Export, { doc, ctx }: Current): Promise<Made> {
  const { def } = ctx;
  // Load any icons outside the starter set, and the bytes of the host's pictures, because a page drawn still cannot
  // fetch (kit/draw/image-picture.ts readyImages).
  await Promise.all([ensureIcons(iconNames(doc)), readyImages(doc)]);
  const data = await format.build(doc, ctx);
  return { name: fileName(ctx.title || def.title(doc), slug(def.noun) || def.id, format.ext), mime: format.mime, data };
}

/** Builds and saves the document in one of its app's formats. Returns the file's name, or null when the app has no such format. */
export async function exportAs(ext: string, current: Current, share = true): Promise<string | null> {
  const format = formatOf(current.ctx.def, ext);
  if (!format) return null;
  const made = await fileOf(format, current);
  await saveFile(made.name, made.mime, made.data, share);
  return made.name;
}

/**
 * Handles a link's ".<ext>" once the document is up. A format's extension downloads the file, and ".print" prints.
 * Any other does nothing, so the document just opens.
 */
export async function viewAs(view: string, current: () => Current): Promise<void> {
  await formatsReady(current().ctx.def);
  const format = formatOf(current().ctx.def, view);
  if (!format && view !== 'print') return;
  try {
    if (!format) return void (await printDoc(current()));
    const name = await exportAs(format.ext, current());
    if (name) toast(t('download-downloaded-name', { name }));
  } catch {
    toast(t('download-failed'));
  }
}

/** Prints the document, drawn still. */
export async function printDoc({ doc, ctx }: Current): Promise<void> {
  await Promise.all([ensureIcons(iconNames(doc)), readyImages(doc)]);
  await printPages(pagesOf(doc, ctx, true), titleOf(doc, ctx));
}

/* ---------- a file shown, or shared ---------- */

/** The type with which the browser shows a file of this format: its own, or plain text. Null when it cannot be shown. */
const shownAs = (format: Export): string | null => (format.shows === 'own' ? format.mime.split(';')[0] : format.shows === 'text' ? 'text/plain;charset=utf-8' : null);

/** Whether this device's share sheet takes a file of this format. It is asked about an empty one, before the real one is made. */
function sharesFile(format: Export): boolean {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [new File([''], `file.${format.ext}`, { type: format.mime.split(';')[0] })] });
  } catch {
    return false;
  }
}

/**
 * Opens the file in a new tab, from a blob URL. The tab is opened during the click, because browsers block it later,
 * and is given the file's address once it is made. A blob's page has this site's Content-Security-Policy, so only the
 * site's own scripts run in it.
 */
async function viewFile(format: Export, current: Current) {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const shown = shownAs(format);
    if (!shown) throw new Error('nothing to show');
    const made = await fileOf(format, current);
    const url = URL.createObjectURL(new Blob([typeof made.data === 'string' ? made.data : (made.data as BlobPart)], { type: shown }));
    setTimeout(() => URL.revokeObjectURL(url), 300_000);
    if (tab) tab.location.href = url;
    else if (!window.open(url, '_blank', 'noopener')) toast(t('export-could-not-show-ext', { ext: format.ext }));
  } catch {
    tab?.close();
    toast(t('export-could-not-show-ext', { ext: format.ext }));
  }
}

/** Gives the file to the device's share sheet. */
async function shareFile(format: Export, current: Current) {
  try {
    const made = await fileOf(format, current);
    const file = new File([typeof made.data === 'string' ? made.data : (made.data as BlobPart)], made.name, { type: made.mime.split(';')[0] });
    await navigator.share({ files: [file], title: made.name });
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) toast(t('export-could-not-share-ext', { ext: format.ext }));
  }
}

/* ---------- the Download menu ---------- */

/**
 * The Download menu's items. Print comes first, then a row per format with View (if the format `shows`), Share (if
 * the device's share sheet takes it), Download, and Copy link (a link that downloads the file when it opens,
 * "#/v1/<app>.<ext>/<payload>"). The links to other programs come last. `current` brings the link up to date
 * (kit/core/shell.ts flushLink) and is called only when an item is chosen.
 */
export function exportItems(def: AppDef, current: () => Current): MenuItem[] {
  const run = async (does: () => Promise<string | null | void>) => {
    try {
      const name = await does();
      if (name) toast(t('download-downloaded-name', { name }));
    } catch {
      toast(t('download-failed'));
    }
  };
  const linkTo = (ext: string) => {
    const u = new URL(current().ctx.link);
    u.hash = routeHash(def.id, parseHash(u.hash).payload, ext);
    return u.href;
  };
  const row = (f: Export): MenuItem => ({
    label: f.label(),
    actions: [
      ...(f.shows ? [{ icon: UI.view, label: t('export-view-ext', { ext: f.ext }), does: () => void viewFile(f, current()) }] : []),
      ...(sharesFile(f) ? [{ icon: UI.share, label: t('export-share-ext', { ext: f.ext }), does: () => void shareFile(f, current()) }] : []),
      { icon: UI.download, label: t('export-download-ext', { ext: f.ext }), does: () => void run(() => exportAs(f.ext, current(), false)) },
      { icon: UI.link, label: t('export-copy-link-that-downloads-ext', { ext: f.ext }), does: () => void copyText(linkTo(f.ext)) },
    ],
    does: () => {},
  });
  return [
    { label: t('common-print-or-save-as-pdf'), icon: UI.print, keys: 'Mod+P', does: () => void run(() => printDoc(current())) },
    ...formatsOf(def).map(row),
    ...(def.handoffs ?? [])
      .filter((h) => appOf(h.to))
      .map((h) => ({ label: h.label(), icon: appOf(h.to)!.icon, group: t('export-open-in'), does: () => go(routeHash(h.to, encodeDoc(handOff(h, current().doc)))) })),
  ];
}
