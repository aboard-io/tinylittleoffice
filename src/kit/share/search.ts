/**
 * Searches documents by their content. Every word must be in the document, in any order; "words in quotes" must be
 * together. Case and accents are ignored. A word in the title counts most, then the app or folder, then the text. A
 * match at the start of a word counts more than one inside it. Ties go to the newest document.
 */
import { isText, parse, plainText } from '../../doc/index.ts';

export interface Searchable {
  id: string;
  title: string;
  app: string;
  folder: string;
  /** The document's text, one entry per line (linesOf). */
  lines: string[];
  at: number;
}
/** A stretch of text, and whether it matches. */
export type Seg = { t: string; hit: boolean };
export interface Found {
  id: string;
  score: number;
  title: Seg[];
  /** Up to two lines that hold the words, each cut to the part around them. */
  context: Seg[][];
}

/** Lower case without accents, each character as long as it was (an emoji is two), so positions match the original text. */
export const fold = (s: string) => [...s].map((c) => (c.length > 1 ? c.toLowerCase() : c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().slice(0, 1) || c)).join('');

/** The search as words and quoted phrases. */
export function termsOf(q: string): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = fold((m[1] ?? m[2]).trim());
    if (t) out.push(t);
  }
  return out;
}

/** Where the terms are: [start, end) pairs, merged where they touch. */
function hits(text: string, terms: string[]): [number, number][] {
  const f = fold(text);
  const spans: [number, number][] = [];
  for (const t of terms) for (let i = f.indexOf(t); i >= 0; i = f.indexOf(t, i + 1)) spans.push([i, i + t.length]);
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  return merged;
}

/** Text split into matching and other stretches. */
export function marked(text: string, terms: string[]): Seg[] {
  const out: Seg[] = [];
  let at = 0;
  for (const [a, b] of hits(text, terms)) {
    if (a > at) out.push({ t: text.slice(at, a), hit: false });
    out.push({ t: text.slice(a, b), hit: true });
    at = b;
  }
  if (at < text.length) out.push({ t: text.slice(at), hit: false });
  return out;
}

/** A long line cut to about `room` characters around its first match. */
function around(text: string, terms: string[], room = 110): Seg[] {
  const h = hits(text, terms);
  if (text.length <= room || !h.length) return marked(text.length > room ? text.slice(0, room) + '…' : text, terms);
  let from = Math.max(0, h[0][0] - Math.floor(room / 3));
  if (from > 0) from = text.indexOf(' ', from) + 1 || from;
  const to = Math.min(text.length, from + room);
  return marked((from > 0 ? '…' : '') + text.slice(from, to).trim() + (to < text.length ? '…' : ''), terms);
}

/** How well a term fits a text: 0 absent, 1 inside a word, 2 at the start of a word, 3 a whole word. */
function fit(text: string, term: string): number {
  const f = fold(text);
  let best = 0;
  for (let i = f.indexOf(term); i >= 0 && best < 3; i = f.indexOf(term, i + 1)) {
    const start = i === 0 || !/[\p{L}\p{N}]/u.test(f[i - 1]);
    const end = i + term.length >= f.length || !/[\p{L}\p{N}]/u.test(f[i + term.length]);
    best = Math.max(best, start && end ? 3 : start ? 2 : 1);
  }
  return best;
}

export function search(docs: Searchable[], q: string): Found[] {
  const terms = termsOf(q);
  if (!terms.length) return [];
  const found: Found[] = [];
  for (const d of docs) {
    let score = 0;
    let all = true;
    for (const t of terms) {
      const where = [fit(d.title, t) * 10, Math.max(fit(d.app, t), fit(d.folder, t)) * 4, Math.max(0, ...d.lines.map((l) => fit(l, t))) * 2];
      const best = Math.max(...where);
      if (!best) {
        all = false;
        break;
      }
      score += best;
    }
    if (!all) continue;
    // The two lines that hold the most words, in document order.
    const lines = d.lines
      .map((l, i) => ({ l: l.trim(), i, n: terms.filter((t) => fold(l).includes(t)).length }))
      .filter((x) => x.n && x.l && x.l !== d.title.trim())
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .slice(0, 2)
      .sort((a, b) => a.i - b.i);
    found.push({ id: d.id, score, title: marked(d.title, terms), context: lines.map((x) => around(x.l, terms)) });
  }
  const at = new Map(docs.map((d) => [d.id, d.at]));
  return found.sort((a, b) => b.score - a.score || at.get(b.id)! - at.get(a.id)!);
}

/** A document's text as lines to search: a line per text block and table row, the lines of documents inside it, and the head's fields except the title. */
export function linesOf(text: string): string[] {
  const doc = parse(text);
  const out = Object.entries(doc.head)
    .filter(([k, v]) => k !== 'title' && v)
    .map(([, v]) => v);
  for (const b of doc.blocks) {
    if (isText(b)) out.push(...plainText(b.runs).split('\n'));
    else if (b.k === 'table') out.push(...b.rows.map((row) => row.filter(Boolean).join(' · ')));
    // A locked document's body is a sealed link, with no words to find.
    else if (b.k === 'fence' && b.lang !== 'locked') out.push(...linesOf(b.body));
    else if (b.k === 'edge') out.push(`${b.from} → ${b.to}${b.label ? `: ${b.label}` : ''}`);
  }
  return out.filter((l) => l.trim());
}

/** Whether `q` (folded and trimmed) starts any of the texts or a word in one. The drawer's search uses it (kit/ui/drawer.ts). */
export const startsAWord = (q: string, ...texts: string[]): boolean =>
  texts.some((text) => {
    const words = fold(text);
    return words.startsWith(q) || words.split(/[\s\-–—/(),.…:]+/).some((w) => w.startsWith(q));
  });
