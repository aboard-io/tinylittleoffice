/**
 * The editor's clipboard.
 *
 * Copy writes two forms. text/plain has the words with no Markdown marks, for a text field or a chat. text/html has
 * the marks, and the exact TLO in a <meta>, so a paste into another Tiny Little Office document loses nothing.
 *
 * Paste tries, in order:
 * 1. Our own HTML: the TLO it carries, or the exact runs when the copy was within one block.
 * 2. A Tiny Little Office link alone: a fence that holds the document. Any other address is pasted as text.
 * 3. HTML from elsewhere (Google Docs, Word, Apple Notes, Notion, Slack): blocks with marks and lists.
 * 4. Plain text, read as TLO, so pasted Markdown becomes headings, lists and marks.
 *
 * The result is then fitted to the editor's shape. What it cannot show (a table, a connection, an unknown fence)
 * becomes text.
 */
import { column, isAtomic, isText, linkable, linkTarget, normalRuns, parse, plainText, refFence, runLength, sliceRuns, write, type Block, type Column, type Run } from '../../doc/index.ts';
import { lineEnd } from '../../doc/ops.ts';
import { lookup } from '../core/app.ts';
import { decodeDoc } from '../core/codec.ts';
import { LINK_VERSION, parseHash, routeHash } from '../core/route.ts';
import { LOCKED_LANG, lockedFence, lockedOf } from '../share/locked.ts';
import { MARKS, sayableBlock, sliceBlocks, wellFormed, type Sel, type Shape } from './textops.ts';

/** Marks our own HTML, in a generator <meta>. */
export const GENERATOR = 'TinyLittleOffice';
const MARKER = `<meta name="generator" content="${GENERATOR}">`;
/** The name of the <meta> that holds the exact TLO of a copy. */
const TLO = 'tlo';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');

/** A run as plain text: no marks, a footnote in parentheses, no icon. */
const plainRun = (r: Run): string => (r.ic ? '' : r.fn !== undefined ? ` (${r.fn})` : r.t);
const plainRuns = (runs: Run[]): string => runs.map(plainRun).join('');
const ARROW: Record<string, string> = { '->': '→', '<-': '←', '<->': '↔', '--': '–' };

/**
 * Blocks as text/plain. An item has its indent, its marker or number, and its checkbox. A table has a tab between
 * cells. A fence is its body, and a connection is text with an arrow. There is a blank line between blocks, except
 * between items. Our own paste does not read this: it uses the TLO in the HTML.
 */
export function plainOf(blocks: Block[]): string {
  const out: string[] = [];
  const counts: number[] = [];
  let prevItem = false;
  for (const b of blocks) {
    const item = b.k === 'li';
    if (out.length) out.push(item && prevItem ? '\n' : '\n\n');
    if (!item) counts.length = 0;
    switch (b.k) {
      case 'h':
      case 'p':
      case 'quote':
        out.push(plainRuns(b.runs));
        break;
      case 'li': {
        counts.length = b.depth + 1;
        counts[b.depth] = b.ord && prevItem ? (counts[b.depth] ?? 0) + 1 : 1;
        out.push(`${'  '.repeat(b.depth)}${b.ord ? `${counts[b.depth]}. ` : '- '}${b.done === undefined ? '' : b.done ? '[x] ' : '[ ] '}${plainRuns(b.runs)}`);
        break;
      }
      case 'hr':
        out.push('---');
        break;
      case 'table':
        out.push([b.cols.map((c) => c.name), ...b.rows].map((r) => r.join('\t')).join('\n'));
        break;
      case 'fence':
        out.push(b.body.replace(/\n$/, ''));
        break;
      case 'edge':
        out.push(`${b.from} ${ARROW[b.dir] ?? '→'} ${b.to}${b.label ? `: ${b.label}` : ''}`);
        break;
    }
    prevItem = item;
  }
  return out.length ? out.join('') + '\n' : '';
}

/** The TLO our HTML carries. Null for other HTML, or from an older version that carried none. */
function ownTlo(html: string): string | null {
  const m = html.includes(MARKER) ? html.match(new RegExp(`<meta name="${TLO}" content="([^"]*)">`)) : null;
  return m ? unesc(m[1]) : null;
}

/** The text a paste reads as TLO: our own copy's exact TLO, or the plain text. */
export const clipText = (data: { text: string; html: string }): string => ownTlo(data.html) ?? data.text;

/** Runs as HTML, with an icon and a footnote as their own elements and a line break as <br>. */
export function runsToHtml(runs: Run[]): string {
  return runs
    .map((r) => {
      if (r.ic) return `<span data-icon="${esc(r.ic)}">:${esc(r.ic)}:</span>`;
      if (r.fn !== undefined) return `<sup data-fn="${esc(r.fn)}">*</sup>`;
      let s = esc(r.t).replace(/\n/g, '<br>');
      if (r.c) s = `<code>${s}</code>`;
      if (r.h) s = `<mark>${s}</mark>`;
      if (r.s) s = `<s>${s}</s>`;
      if (r.u) s = `<u>${s}</u>`;
      if (r.i) s = `<i>${s}</i>`;
      if (r.b) s = `<b>${s}</b>`;
      if (r.href) s = `<a href="${esc(r.href)}">${s}</a>`;
      return s;
    })
    .join('');
}

/** Blocks as text/html, with the generator <meta> and the exact TLO. */
export function docToHtml(blocks: Block[]): string {
  const out: string[] = [MARKER, `<meta name="${TLO}" content="${esc(write({ head: {}, blocks }))}">`];
  let list: { ord: boolean; depth: number }[] = [];
  const closeLists = (to: number) => {
    while (list.length > to) out.push(list.pop()!.ord ? '</ol>' : '</ul>');
  };
  for (const b of blocks) {
    if (b.k !== 'li') closeLists(0);
    switch (b.k) {
      case 'h':
        out.push(`<h${b.level}>${runsToHtml(b.runs)}</h${b.level}>`);
        break;
      case 'p':
        out.push(`<p>${runsToHtml(b.runs)}</p>`);
        break;
      case 'quote':
        out.push(`<blockquote>${runsToHtml(b.runs)}</blockquote>`);
        break;
      case 'li': {
        // An ordered item after a bulleted one at the same depth starts a new list, and the reverse.
        closeLists(list[b.depth] && list[b.depth].ord !== !!b.ord ? b.depth : b.depth + 1);
        while (list.length < b.depth + 1) {
          list.push({ ord: !!b.ord, depth: list.length });
          out.push(b.ord ? '<ol>' : '<ul>');
        }
        out.push(`<li>${b.done === undefined ? '' : b.done ? '☑ ' : '☐ '}${runsToHtml(b.runs)}</li>`);
        break;
      }
      case 'hr':
        out.push('<hr>');
        break;
      case 'table':
        out.push(`<table><tr>${b.cols.map((c) => `<th>${esc(c.name)}</th>`).join('')}</tr>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`);
        break;
      case 'fence':
        out.push(`<pre data-lang="${esc(b.lang)}">${esc(b.body)}</pre>`);
        break;
      case 'edge':
        out.push(`<p>${esc(`${b.from} ${b.dir} ${b.to}${b.label ? `: ${b.label}` : ''}`)}</p>`);
        break;
    }
  }
  closeLists(0);
  return out.join('\n');
}

/**
 * What copy writes for a selection: the plain text and our HTML. A copy within one block keeps the spaces at its
 * ends, adds no newline, and also carries its exact runs in a <meta>.
 */
export function copyData(blocks: Block[], sel: Sel): { text: string; html: string } {
  const picked = sliceBlocks(blocks, sel);
  const one = picked.length === 1 && isText(picked[0]) ? picked[0] : null;
  const html = docToHtml(picked);
  return { text: one ? plainRuns(one.runs) : plainOf(picked), html: one ? html.replace(MARKER, `${MARKER}\n<meta name="${RUNS}" content="${esc(JSON.stringify(one.runs))}">`) : html };
}

/** The clipboard's contents: the text and the HTML. */
export interface Clip {
  text: string;
  html: string;
}

/** Writes to the clipboard from a button. Writes only the text if the browser takes no HTML. False if the browser refuses. */
export async function writeClip(c: Clip): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([c.text], { type: 'text/plain' }), 'text/html': new Blob([c.html], { type: 'text/html' }) })]);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(c.text);
      return true;
    } catch {
      return false;
    }
  }
}
/**
 * A paste's text and HTML. If the clipboard also holds a link (text/uri-list, RFC 2483) that the text does not have,
 * the link is the text. iOS's Copy in the share sheet puts the address only there, with the text empty or the page's
 * title.
 */
export function clipOf(text: string, html: string, uris = ''): Clip {
  const url =
    uris
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#')) ?? '';
  return { text: wellFormed((url && !html && !text.includes(url) ? url : text).replace(/\r\n?/g, '\n')), html: wellFormed(html) };
}

/** Reads a paste or drop event. */
export const pasted = (dt: DataTransfer | null | undefined): Clip => clipOf(dt?.getData('text/plain') ?? '', dt?.getData('text/html') ?? '', dt?.getData('text/uri-list') ?? '');

/** Reads the items of navigator.clipboard.read. */
export async function clipOfItems(items: ClipboardItems): Promise<Clip> {
  const read = async (type: string) => {
    for (const item of items) if (item.types.includes(type)) return (await item.getType(type)).text();
    return '';
  };
  return clipOf(await read('text/plain'), await read('text/html'), await read('text/uri-list'));
}

/** Reads the clipboard for a Paste button. Null when the browser refuses; the keyboard's paste still works. */
export async function readClip(): Promise<Clip | null> {
  try {
    return await clipOfItems(await navigator.clipboard.read());
  } catch {
    try {
      return { text: (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n'), html: '' };
    } catch {
      return null;
    }
  }
}

/** The name of the <meta> that holds the exact runs of a copy within one block. */
const RUNS = 'tlo-runs';

/** The exact runs our HTML carries, or null. Only known marks are read from it. */
function carriedRuns(html: string): Run[] | null {
  if (!html.includes(`name="${RUNS}"`)) return null;
  const meta = new DOMParser().parseFromString(html, 'text/html').querySelector(`meta[name="${RUNS}"]`);
  try {
    const got: unknown = JSON.parse(meta?.getAttribute('content') ?? '');
    if (!Array.isArray(got)) return null;
    const runs: Run[] = [];
    for (const r of got as Record<string, unknown>[]) {
      if (!r || typeof r.t !== 'string') return null;
      const run: Run = { t: r.t };
      for (const k of MARKS) if (r[k] === true) run[k] = true;
      // Check the address (notes.ts linkable). Any page can write our marker to the clipboard.
      if (typeof r.href === 'string' && r.href && linkable(r.href)) run.href = linkTarget(r.href);
      if (typeof r.ic === 'string' && r.ic) run.ic = r.ic;
      if (typeof r.fn === 'string') run.fn = r.fn;
      runs.push(run);
    }
    return normalRuns(runs);
  } catch {
    return null;
  }
}

/* ---------- HTML from elsewhere ---------- */

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'PRE',
  'TABLE',
  'HR',
  'IMG',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'MAIN',
  'ASIDE',
  'NAV',
  'FIGURE',
  'DL',
  'DT',
  'DD',
  'TR',
  'ADDRESS',
]);
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'META', 'LINK', 'TITLE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'svg', 'BUTTON', 'SELECT', 'INPUT', 'TEXTAREA', 'HEAD']);

type Marks = Partial<Pick<Run, 'b' | 'i' | 'u' | 's' | 'h' | 'c' | 'href'>>;

/** The bullet characters that Word, Mail and TextEdit write as text. */
const BULLET = /^[ \t]*[•◦▪▫‣⁃●○■□·–—][ \t ]+/;
/** A zero-width space, a byte-order mark and a word joiner, which some programs add to a copy. */
const INVISIBLE = /[​﻿⁠]/g;
/** Backgrounds that do not count as a highlight: none, or white. */
const NO_BACKGROUND = /^(?:|transparent|initial|inherit|unset|none|white|#fff(?:fff)?|rgb\(255, 255, 255\)|rgba\(\d+, \d+, \d+, 0\))$/;

/**
 * HTML from any program as blocks. Tags and styles become marks, and lists become items with a depth. A picture
 * becomes a link to it with its description, and is not fetched. Only http(s), mailto and tel links are kept. Spaces
 * collapse as in a browser.
 *
 * List items are recognized in these forms:
 * - Google Docs: a <p> inside each <li>.
 * - Word: paragraphs with `mso-list: … level2`. The bullet in the `mso-list:Ignore` span is dropped.
 * - Slack: flat lists with the depth in `data-stringify-indent`.
 * - Mail and TextEdit: a paragraph that begins with a bullet character.
 *
 * With `kept` false, marks on the spaces at a block's ends are kept (fitBlocks).
 */
export function htmlToBlocks(html: string, kept = true): Block[] {
  const root = new DOMParser().parseFromString(html, 'text/html').body;
  const blocks: Block[] = [];
  type Cur = { k: 'p' | 'li' | 'h' | 'quote'; level?: number; depth?: number; ord?: true; runs: Run[] };
  let cur: Cur | null = null;
  const lists: { ord: boolean }[] = [];
  let pre = false;
  /** Whether we are inside an <li>. Its paragraphs belong to the item, until a nested list. */
  let inItem = false;

  const open = (k: Cur['k'], extra: Partial<Cur> = {}) => {
    if (k === 'li') cur = { k, depth: Math.min(3, Math.max(0, lists.length - 1)), ...(lists[lists.length - 1]?.ord ? { ord: true } : {}), runs: [], ...extra };
    else cur = { k, ...extra, runs: [] };
  };
  const ensure = () => {
    if (!cur) open(inItem && lists.length ? 'li' : 'p');
    return cur!;
  };
  const close = () => {
    if (!cur) return;
    const c: Cur = cur;
    cur = null;
    // Spaces at the ends of a block and beside a line break come from the markup.
    let runs = normalRuns(c.runs.map((r) => (isAtomic(r) || pre ? r : { ...r, t: r.t.replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n') })));
    if (runs.length) {
      runs[0] = { ...runs[0], t: runs[0].t.replace(/^[ \n]+/, '') };
      const last = runs.length - 1;
      runs[last] = { ...runs[last], t: runs[last].t.replace(/[ \n]+$/, '') };
    }
    runs = normalRuns(runs);
    // A paragraph that begins with a bullet character is an item.
    if (c.k === 'p' && runs[0] && !isAtomic(runs[0]) && BULLET.test(runs[0].t)) {
      runs = normalRuns([{ ...runs[0], t: runs[0].t.replace(BULLET, '') }, ...runs.slice(1)]);
      c.k = 'li';
      c.depth = 0;
    }
    if (!runs.length) return;
    if (c.k === 'h') {
      // A heading is one line in TLO. The lines after a <br> go in a paragraph after it.
      const nl = lineEnd(runs);
      blocks.push({ k: 'h', level: (c.level ?? 2) as 1 | 2 | 3 | 4 | 5 | 6, runs: nl < 0 ? runs : sliceRuns(runs, 0, nl) });
      if (nl >= 0) blocks.push({ k: 'p', runs: sliceRuns(runs, nl + 1, runLength(runs)) });
    } else if (c.k === 'li') blocks.push({ k: 'li', depth: c.depth ?? 0, ...(c.ord ? { ord: true } : {}), runs });
    else blocks.push({ k: c.k, runs });
  };
  const addText = (raw: string, m: Marks) => {
    const t = (pre ? raw : raw.replace(/[ \t\r\n ]+/g, ' ')).replace(INVISIBLE, '');
    if (!t) return;
    const c = ensure();
    const run: Run = { t, ...m };
    // A heading is already bold.
    if (c.k === 'h') delete run.b;
    c.runs.push(run);
  };
  /** Word's list paragraph: its level, and whether it is numbered. */
  const wordItem = (el: HTMLElement): { depth: number; ord: boolean } | null => {
    const m = /mso-list:\s*l\d+\s+level(\d)/i.exec(el.getAttribute('style') ?? '');
    if (!m && !/MsoListParagraph/.test(el.className)) return null;
    const glyph = (el.querySelector('[style*="mso-list:Ignore" i], [style*="mso-list: Ignore" i]')?.textContent ?? '').replace(/[\s ]+/g, '');
    return { depth: Math.min(3, Number(m?.[1] ?? 1) - 1), ord: /^(?:\d+|[a-z]|[ivxlc]+)[.)]$/i.test(glyph) };
  };

  const walk = (node: Node, m: Marks) => {
    if (node.nodeType === Node.TEXT_NODE) return addText(node.textContent ?? '', m);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (SKIP_TAGS.has(tag)) return;
    // Word's bullet and the spaces after it.
    if (/mso-list:\s*Ignore/i.test(el.getAttribute('style') ?? '')) return;
    if (el.dataset.icon) {
      ensure().runs.push({ t: '', ic: el.dataset.icon });
      return;
    }
    if (el.dataset.fn !== undefined) {
      ensure().runs.push({ t: '', fn: el.dataset.fn });
      return;
    }
    if (tag === 'BR') {
      ensure().runs.push({ t: '\n', ...m });
      return;
    }
    if (tag === 'IMG') {
      const src = el.getAttribute('src') ?? '';
      if (/^https?:/.test(src)) ensure().runs.push({ t: el.getAttribute('alt')?.trim() || src, ...m, href: src });
      return;
    }
    if (tag === 'HR') {
      close();
      blocks.push({ k: 'hr' });
      return;
    }
    if (tag === 'TABLE') {
      close();
      const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()));
      if (rows.length) {
        const cols: Column[] = rows[0].map((h) => column(h));
        blocks.push({ k: 'table', cols, rows: rows.slice(1).map((r) => cols.map((_, i) => r[i] ?? '')) });
      }
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      close();
      // Slack writes each depth as a separate list, with the depth in data-indent.
      const flat = Number(el.dataset.indent ?? 0) || 0;
      const outer = lists.length;
      for (let i = 0; i <= flat; i++) lists.push({ ord: tag === 'OL' });
      const wasItem = inItem;
      for (const c of el.childNodes) {
        if (c.nodeType === Node.ELEMENT_NODE && (c as Element).tagName === 'LI') {
          close();
          open('li');
          inItem = true;
          for (const cc of c.childNodes) walk(cc, {});
          close();
          inItem = false;
        } else walk(c, {});
      }
      inItem = wasItem;
      lists.length = outer;
      close();
      return;
    }
    const next: Marks = { ...m };
    const st = el.style;
    const inline = !BLOCK_TAGS.has(tag);
    // The style overrides the tag: Google Docs wraps everything it copies in <b style="font-weight:normal">.
    const weight = st.fontWeight === 'bold' ? 700 : st.fontWeight === 'normal' ? 400 : parseInt(st.fontWeight);
    if (((tag === 'B' || tag === 'STRONG') && !(weight < 600)) || weight >= 600) next.b = true;
    else if (weight < 600) delete next.b;
    if (tag === 'I' || tag === 'EM' || st.fontStyle === 'italic') next.i = true;
    // Google Docs underlines links, which are drawn underlined anyway.
    if (tag === 'U' || (st.textDecoration.includes('underline') && !m.href)) next.u = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || st.textDecoration.includes('line-through')) next.s = true;
    // A background is a highlight on inline text only. On a block it is the page's color.
    if (tag === 'MARK' || (inline && !NO_BACKGROUND.test(st.backgroundColor))) next.h = true;
    // Code in a <pre> gets no mark. TLO has no code blocks.
    if (tag === 'CODE' && !el.closest('pre')) next.c = true;
    if (tag === 'A') {
      // An address shown as its own text needs no link mark.
      const href = (el.getAttribute('href') ?? '').trim();
      const words = (el.textContent ?? '').trim();
      if (/^(?:https?:|mailto:|tel:)/i.test(href) && linkable(href) && words !== href && words !== href.replace(/^mailto:/, '')) next.href = linkTarget(href);
      else delete next.href;
    }
    const word = tag === 'P' ? wordItem(el) : null;
    const role = el.getAttribute('role') === 'heading' ? Math.min(6, Math.max(1, Number(el.getAttribute('aria-level')) || 2)) : 0;
    if (word) {
      close();
      open('li', { depth: word.depth, ...(word.ord ? { ord: true as const } : {}) });
      for (const c of el.childNodes) walk(c, next);
      close();
      return;
    }
    if (BLOCK_TAGS.has(tag) || role) {
      // A paragraph inside an item becomes another line of the item.
      if (inItem && cur && (cur as Cur).k === 'li' && tag !== 'LI') {
        const c = cur as Cur;
        if (c.runs.some((r) => isAtomic(r) || r.t.trim())) c.runs.push({ t: '\n' });
        const wasPre = pre;
        if (tag === 'PRE') pre = true;
        for (const ch of el.childNodes) walk(ch, next);
        pre = wasPre;
        return;
      }
      close();
      const h = /^H([1-6])$/.exec(tag);
      if (h || role) open('h', { level: h ? Number(h[1]) : role });
      else if (tag === 'BLOCKQUOTE') open('quote');
      else if (tag === 'LI') open('li');
      else open(inItem && lists.length ? 'li' : 'p');
      const wasPre = pre;
      if (tag === 'PRE') pre = true;
      for (const c of el.childNodes) walk(c, next);
      pre = wasPre;
      close();
      return;
    }
    for (const c of el.childNodes) walk(c, next);
  };
  for (const c of root.childNodes) walk(c, {});
  close();
  // TLO allows an item to be at most one level deeper than the item before it, and the first item to be at the
  // margin. A list copied from the middle of another can start deeper. TLO also has no marks on the spaces at a
  // block's ends (sayableRuns), so they are removed unless `kept` is false.
  let depth = -1;
  return blocks.map((b) => {
    if (kept) b = sayableBlock(b);
    if (b.k !== 'li') return ((depth = -1), b);
    const d = Math.min(b.depth, depth + 1);
    depth = d;
    return d === b.depth ? b : { ...b, depth: d };
  });
}

/* ---------- the paste pipeline ---------- */

/** What a paste becomes: blocks, or runs of text. */
export type Pasted = { blocks: Block[] } | { runs: Run[] };

const TLO_LINK = /^https?:\/\/\S+#\/[vb]\d+\/[a-z][a-z0-9-]*(?:\.[A-Za-z0-9.]+)?\/\S+$/;

/**
 * A Tiny Little Office link as the fence that holds its document. A document with a password stays as its link
 * (kit/share/locked.ts). Null when it is not such a link or cannot be read.
 */
export function linkToFence(url: string): Block | null {
  if (!TLO_LINK.test(url)) return null;
  const { app, payload, sealed, version } = parseHash(url.slice(url.indexOf('#')));
  // A link from a newer version has a payload this version cannot read, so it stays a link.
  if (!app || !payload || version > LINK_VERSION) return null;
  if (sealed) return lockedOf(routeHash(app, payload)) ? lockedFence(app, payload) : null;
  const text = decodeDoc(payload);
  return text ? refFence(`${app}\n${text}`) : null;
}

/** Turns lines that begin with a bullet character into Markdown items, keeping their indent. */
const bulletsToItems = (text: string): string => text.replace(/^([ \t]*)[•◦▪▫‣⁃●○■□·–—][ \t ]+/gm, '$1- ');

/** Whether a block is a fence of a known app or a locked document. Any other fence is pasted as text. */
const appFence = (b: Block) => b.k === 'fence' && (b.lang === LOCKED_LANG || !!lookup.appOf(b.lang));

/**
 * A block that the host cannot show, as text: a table's rows with tabs, a connection's ends, a fence's lines. A page
 * break and an embedded document give nothing. A `doc` editor can show everything except a connection and an unknown
 * fence.
 */
function asWords(b: Block, shape: Shape): Block[] {
  const p = (t: string): Block[] => (t.trim() ? [{ k: 'p', runs: [{ t }] }] : []);
  switch (b.k) {
    case 'edge':
      return p(`${b.from} ${b.dir === '--' ? '–' : b.dir === '<->' ? '↔' : b.dir === '<-' ? '←' : '→'} ${b.to}${b.label ? `: ${b.label}` : ''}`);
    case 'fence':
      return appFence(b) ? (shape === 'doc' ? [b] : []) : p(b.body);
    case 'table':
      return shape === 'doc' ? [b] : [b.cols.map((c) => c.name), ...b.rows].flatMap((r) => p(r.join('\t')));
    case 'hr':
      return shape === 'doc' ? [b] : [];
    default:
      return [b];
  }
}

/**
 * Fits blocks to an editor's shape. `lines` allows only items and paragraphs. `line` joins everything into one line.
 * What the host cannot show becomes text (asWords); in a `doc` this applies only to a paste from elsewhere
 * (`foreign`).
 *
 * `kept` true removes marks from the spaces at a block's ends, as TLO does (sayableBlock). The editor's own paste
 * passes false, because the first and last blocks join the text around them: an underlined "a " before an underlined
 * word must stay one underline.
 */
export function fitBlocks(blocks: Block[], shape: Shape, foreign = false, kept = true): Pasted {
  const said = kept ? sayableBlock : <B extends Block>(b: B): B => b;
  if (shape === 'doc') return { blocks: (foreign ? blocks.flatMap((b) => asWords(b, shape)) : blocks).map(said) };
  const words = blocks.flatMap((b) => asWords(b, shape)).filter(isText);
  if (shape === 'lines') return { blocks: words.map((b): Block => said(b.k === 'li' || b.k === 'p' ? b : { k: 'p', runs: b.runs })) };
  const runs: Run[] = [];
  words.forEach((b, i) => {
    if (i) runs.push({ t: ' ' });
    runs.push(...b.runs.map((r) => (isAtomic(r) || !r.t.includes('\n') ? r : { ...r, t: r.t.replace(/\n/g, ' ') })));
  });
  return { runs: normalRuns(runs) };
}

/** Reads pasted plain text as TLO, except that a ":name:" becomes an icon only when it stands alone. "a:b:c" stays as it is. */
function readPlain(md: string): Block[] {
  const apart = (runs: Run[], i: number) => {
    const before = runs[i - 1];
    const after = runs[i + 1];
    return (!before || isAtomic(before) || /\s$/.test(before.t)) && (!after || isAtomic(after) || /^[\s.,;:!?)]/.test(after.t));
  };
  const words = (runs: Run[]) => normalRuns(runs.map((r, i) => (r.ic && !apart(runs, i) ? { t: `:${r.ic}:` } : r)));
  return parse(md).blocks.map((b) => ('runs' in b && b.runs.some((r) => r.ic) ? { ...b, runs: words(b.runs) } : b));
}

/** What the clipboard's data becomes, by the rules at the top of this file. Null when there is nothing to paste. `kept` is as in fitBlocks. */
export function pasteFrom(data: { text: string; html: string }, shape: Shape, kept = true): Pasted | null {
  const text = data.text.replace(/\r\n?/g, '\n');
  const html = data.html;
  if (html.includes(MARKER)) {
    const blocks = parse(clipText({ text, html })).blocks;
    // A copy within one block: use its exact runs.
    const runs = blocks.length <= 1 ? carriedRuns(html) : null;
    if (runs) return fitBlocks([{ ...(blocks[0] && isText(blocks[0]) ? blocks[0] : { k: 'p' as const }), runs }], shape, false, kept);
    return fitBlocks(blocks, shape, false, kept);
  }
  const trimmed = text.trim();
  if (shape === 'doc' && !/\s/.test(trimmed)) {
    const fence = linkToFence(trimmed);
    if (fence) return { blocks: [fence] };
  }
  if (html.trim()) {
    const blocks = htmlToBlocks(html, kept);
    if (blocks.length) return fitBlocks(blocks, shape, true, kept);
  }
  const plain = text.replace(INVISIBLE, '');
  if (!plain) return null;
  const md = bulletsToItems(plain);
  if (plain.includes('\n')) return fitBlocks(readPlain(md), shape, true, kept);
  // One line is also read as TLO: "• one" is an item, and "# Title" a heading. A line without syntax keeps its
  // spaces, and "2026. A year" is not a numbered item.
  const [b, ...more] = readPlain(md);
  if (!b || more.length) return { runs: [{ t: plain }] };
  if ((b.k === 'li' || b.k === 'h') && b.runs.length && !(b.k === 'li' && b.ord && !/^\s*\d{1,3}[.)]/.test(md))) return fitBlocks([b], shape, true, kept);
  if (b.k === 'p' && plainText(b.runs) !== plain.trim()) return { runs: b.runs };
  return { runs: [{ t: plain }] };
}

const plainly = new WeakSet<Document>();
/**
 * Handles a copy that no editor handled, such as one from a slide or a page being read. The browser would include the
 * colors on screen, and white text from a dark slide would be white on white in Google Docs. This writes the text,
 * and one plain paragraph per line.
 */
export function installPlainCopy(root: Document = document) {
  if (plainly.has(root)) return;
  plainly.add(root);
  // Makes the page light during a copy. iOS Safari puts its own rendering of the selection on the pasteboard, with
  // the colors on screen, and Google Docs prefers it to the page's HTML, so text from a dark theme would paste as
  // white. `:root[data-copying]` (kit.css, page.css) sets black on white, and is removed before the page is painted.
  for (const type of ['copy', 'cut'])
    root.addEventListener(
      type,
      () => {
        root.documentElement.setAttribute('data-copying', '');
        // WebKit uses the styles it computed last, so this read makes it compute them again.
        void getComputedStyle(root.documentElement).color;
        void root.body?.offsetHeight;
        setTimeout(() => root.documentElement.removeAttribute('data-copying'), 0);
      },
      true,
    );
  root.addEventListener('copy', (e) => {
    if (e.defaultPrevented || !e.clipboardData) return;
    const sel = root.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const at = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    // A copy from a field or an editable box is left to it.
    if (at?.closest('input, textarea, [contenteditable="true"], [contenteditable=""]')) return;
    const text = sel.toString();
    if (!text.trim()) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', text);
    e.clipboardData.setData(
      'text/html',
      text
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => `<p>${esc(l)}</p>`)
        .join('\n'),
    );
  });
}
