/**
 * Footnotes, numbered lists and links, over runs. A footnote is written where its mark sits, as ^[the note's words]
 * (Pandoc's inline note), and is numbered by order of appearance when drawn. Its words may have marks and links, not
 * blocks. The parser folds Markdown's reference form ([^id] with a "[^id]: the note" paragraph) into the inline form;
 * referenceNotes writes the reference form for other readers.
 */
import type { Block, Doc, Run } from './model.ts';
import { parseInline } from './tlo.ts';

/** The notes in some blocks, in order of appearance, each as inline Markdown. */
export const notesOf = (blocks: readonly (Block | { runs: Run[] })[]): string[] => blocks.flatMap((b) => ('runs' in b ? b.runs : []).filter((r) => r.fn !== undefined).map((r) => r.fn!));

/** A note's words as runs. A note inside a note is left out. */
export const noteRuns = (fn: string): Run[] => parseInline(fn).filter((r) => r.fn === undefined);

/** A counter for notes: each call gives the next number. */
export const noteNumbers =
  (from = 0) =>
  () =>
    ++from;

/** Runs as they are drawn: a note's mark becomes its number (`next` is noteNumbers()), raised (`sup`). */
export const markNotes = (runs: Run[], next: () => number): (Run & { sup?: boolean })[] => runs.map((r) => (r.fn === undefined ? r : { t: String(next()), sup: true }));

/**
 * A document's notes in Markdown's reference form: "[^n]" in the words and "[^n]: the note" paragraphs at the end.
 * Used by exports. A document with no notes is returned as it is.
 */
export function referenceNotes(doc: Doc): Doc {
  const notes: string[] = [];
  const blocks = doc.blocks.map((b): Block => {
    if (!('runs' in b) || !b.runs.some((r) => r.fn !== undefined)) return b;
    const runs = b.runs.map((r) => {
      if (r.fn === undefined) return r;
      notes.push(r.fn);
      return { t: `[^${notes.length}]` };
    });
    return { ...b, runs };
  });
  if (!notes.length) return doc;
  return { head: doc.head, blocks: [...blocks, ...notes.map((n, i): Block => ({ k: 'p', runs: parseInline(`[^${i + 1}]: ${n}`) }))] };
}

/**
 * Numbers a document's ordered lists as `write` does. Call it with each block in turn; it returns an ordered item's
 * number. A count carries on across deeper items. A bulleted item resets the count at its depth and ends deeper
 * lists; any other block ends them all.
 */
export function listNumbers(): (b: Block) => number | undefined {
  const counts: number[] = [];
  return (b) => {
    if (b.k !== 'li') {
      counts.length = 0;
      return undefined;
    }
    counts.length = b.depth + 1;
    counts[b.depth] = b.ord ? (counts[b.depth] ?? 0) + 1 : 0;
    return b.ord ? counts[b.depth] : undefined;
  };
}

/** An address as written in a link: spaces and parentheses, which would end it early, are percent-encoded. */
export const linkTarget = (url: string): string => url.trim().replace(/[\s()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
/** Whether an address may be a link's target. */
export const linkable = (url: string): boolean => /^(?:https?:\/\/[^\s]+|mailto:[^\s]+|tel:[^\s]+|#\S*)$/.test(linkTarget(url));
/** The address a Link column's cell opens: a web address, an email (mailto:) or a phone number (tel:), else ''. */
export const cellLink = (value: unknown): string => (typeof value === 'string' && !value.trim().startsWith('#') && linkable(value) ? linkTarget(value) : '');

/** A run's words in pieces, each with a url when it is a link. A web address in plain words counts as a link. */
export const runLinks = (r: Run): { t: string; url?: string }[] => (r.href ? [{ t: r.t, url: r.href }] : linkify(r.t));

/** Finds the web addresses in a text. They are not stored as links; they are found each time the text is drawn. */
export function linkify(text: string): { t: string; url?: string }[] {
  const out: { t: string; url?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    // Punctuation after an address belongs to the sentence.
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    if (url.length < 10) continue;
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    out.push({ t: url, url });
    last = m.index + url.length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
