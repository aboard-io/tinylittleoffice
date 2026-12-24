/**
 * Checks a document for what a screenshot would show wrong, so that a program does not have to look at one. `lint`
 * returns the problems (a connection to a missing thing, a comma splitting a number, a label too long for its box,
 * bullets under a chart, a headline shrunk or cut, a link too long to paste). `measure` returns the numbers the
 * layouts chose, page by page, and the counts of words and headings. Both use the layouts' own results (each app's
 * lint.ts) with the text widths the exports use, and need no browser. src/api.ts and the command line load this
 * lazily.
 *
 * These are problems in any app:
 *
 * - A paragraph or bullet that links to another Tiny Little Office document. That document could be embedded here
 *   instead, as a fence.
 * - A `:name:` that draws nothing (kind `icon`): an unknown icon, or an emoji shortcode the parser does not know
 *   (src/doc/shortcodes.ts). Both show as typed. All of Lucide must be loaded first, which the API's `lint` does.
 * - A picture kept by the host (doc/image.ts) without a description, or on a page whose host keeps no pictures (the
 *   site, the API and the command line; kit/core/host.ts `images`), where it shows as a card.
 * - A formula whose value is an error, in any table (apps/sheet/lint.ts).
 *
 * An embedded document is checked by its own app, and its problems are reported at the fence's block.
 */
import { imageOf, isImage, parse, textCounts, textOf, type Doc } from './doc/index.ts';
import { appOf } from './kit/core/apps.ts';
import { host } from './kit/core/host.ts';
import { textLayer } from './kit/text/text-layer.ts';
import { lintDiagram, measureDiagram } from './apps/diagram/lint.ts';
import { lintDeck, measureDeck } from './apps/deck/lint.ts';
import { lintSheet, measureSheet } from './apps/sheet/lint.ts';
import { slidesOf } from './apps/deck/model.ts';
import { SHORT_LINK_MAX } from './kit/share/short.ts';
import { iconNamed, iconsComplete } from './kit/draw/icons.ts';

/** A problem: the block it is about, its kind, its description, and how to fix it. */
export interface Found {
  block: number;
  kind: string;
  words: string;
  fix: string;
}

/** A finding as the API returns it, with the app of the document it is in and its place ("slide 3", "block 4"). */
export interface Finding extends Found {
  app: string;
  at: string;
}

/** The longest link that can be pasted anywhere. Some chat apps cut a link after about 2,000 characters. */
export const LINK_MAX = 2000;

const LINTS: Record<string, (text: string) => Found[]> = { diagram: lintDiagram, deck: lintDeck };
/** The apps whose documents are text, where a `:name:` is an icon. A drawing's and a diagram's labels name icons in another way. */
const WORDS = new Set(['write', 'deck', 'outline']);
/** Whether the lint checks a fence of this app: one with its own lint, a text app, or the sheet, whose tables are checked in any document. */
const linted = (lang: string) => lang in LINTS || lang === 'sheet' || WORDS.has(lang);
/** A document's findings: its app's, its tables', and in a text app its icons'. */
const lintOf = (app: string, text: string): Found[] => [...(LINTS[app]?.(text) ?? []), ...lintSheet(text), ...(WORDS.has(app) ? unknownIcons(parse(text)) : [])];

/**
 * A link to a Tiny Little Office document: a plain link (`/<app>/#doc=`, `#md=`, with or without a title first), a
 * packed one (`#/v1/<app>/`), or a short link from the site's shortener.
 */
const DOC_LINK = /https?:\/\/(?:www\.)?tinylittleoffice\.com\/(?:[a-z]+\/)?#(?:\/[vb]\d+\/|[^\s)>]*?\b(?:doc|md)=)|https?:\/\/tinier\.tinylittleoffice\.com\/[\w~-]+/;

/** The paragraphs and bullets that link to a document that could be embedded. */
function docLinks(doc: Doc): Found[] {
  return doc.blocks.flatMap((b, block) =>
    (b.k === 'p' || b.k === 'li') && b.runs.some((r) => DOC_LINK.test(r.t) || (!!r.href && DOC_LINK.test(r.href)))
      ? [{ block, kind: 'doc-link', words: 'a link to a Tiny Little Office document in the words', fix: 'to show the document here, put its text in a fence named by its app' }]
      : [],
  );
}

/** The pictures without a valid reference or without a description, and all of them when this page's host keeps no pictures. */
function pictures(doc: Doc): Found[] {
  return doc.blocks.flatMap((b, block) => {
    if (!isImage(b)) return [];
    const im = imageOf(b);
    if (!im)
      return [
        {
          block,
          kind: 'image-ref',
          words: 'a picture whose body is no reference a host keeps: one word, not an address and not the bytes',
          fix: 'put the reference the host gave in the fence, alone',
        },
      ];
    const out: Found[] = [];
    if (!im.alt.trim()) out.push({ block, kind: 'image-no-alt', words: 'a picture with no words for whoever cannot see it', fix: 'say what it shows on the fence: {alt="…"}' });
    if (!host.images)
      out.push({
        block,
        kind: 'image-not-kept',
        words: 'a picture this page does not keep: it is drawn as a card saying so',
        fix: 'open the document where its pictures are kept, or say it in words',
      });
    return out;
  });
}

/** A `:name:` that the parser did not take for an emoji. It has a `_`, which no icon's name does. */
const UNREAD = /(?<![A-Za-z0-9\\/]):([a-z0-9][a-z0-9-]*_[a-z0-9_-]*):/g;

/**
 * Each `:name:` in words that draws nothing: an icon run that is not a Lucide icon (known only once all of Lucide has
 * loaded, `iconsComplete`), and an unknown emoji shortcode. A time ("10:30") or an address does not count.
 */
function unknownIcons(doc: Doc): Found[] {
  const complete = iconsComplete();
  return doc.blocks.flatMap((b, block) => {
    if (!('runs' in b)) return [];
    const names = new Set<string>();
    for (const r of b.runs) {
      if (r.ic) {
        if (complete && !iconNamed(r.ic)) names.add(r.ic);
      } else if (r.fn === undefined && !r.c) for (const m of r.t.matchAll(UNREAD)) names.add(m[1]);
    }
    return [...names].map((name) => ({
      block,
      kind: 'icon',
      words: `:${name}: names no icon and no emoji: it shows as the words ":${name}:"`,
      fix: 'Name a Lucide icon (:zap:, :hand:, :users:) or write the emoji itself.',
    }));
  });
}

/** Where block i is: a deck's slide, or the block's number from 1. */
function placeOf(app: string, doc: Doc): (i: number) => string {
  if (app !== 'deck') return (i) => `block ${i + 1}`;
  const slides = slidesOf(doc);
  return (i) => `slide ${Math.max(1, slides.findIndex((s) => i >= s.from && i < s.to) + 1)}`;
}

/** The findings of a document and its embedded documents. `url` is its link, which is checked against LINK_MAX. */
export function lint(app: string, text: string, url = ''): Finding[] {
  const doc = parse(text);
  const where = placeOf(app, doc);
  const out: Finding[] = [...lintOf(app, text), ...docLinks(doc), ...pictures(doc)].map((f) => ({ app, at: where(f.block), ...f }));
  doc.blocks.forEach((b, i) => {
    if (b.k !== 'fence' || !linted(b.lang)) return;
    for (const f of lintOf(b.lang, b.body)) out.push({ ...f, app: b.lang, at: where(i), block: i });
  });
  if (url.length > LINK_MAX)
    out.push({
      app,
      at: 'the link',
      block: -1,
      kind: 'length',
      words: `the link is ${url.length.toLocaleString('en')} characters: some chat apps cut a link past ${LINK_MAX.toLocaleString('en')}, and a QR code holds 2,953`,
      fix: 'share a short link, or say less',
    });
  return out.sort((a, b) => a.block - b.block);
}

/** A finding as one line: app · place · problem · fix. */
export const findingLine = (f: Finding): string => `${f.app} · ${f.at} · ${f.words} · ${f.fix}`;

/** The numbers the layouts chose for a document: per slide or diagram, its tables' formulas, its embedded documents, and the link's length. */
export interface Measure {
  app: string;
  length: number;
  /** Whether the link fits in a short link (kit/share/short.ts SHORT_LINK_MAX), and by how many characters it is over. */
  short: { fits: boolean; over: number };
  slides?: ReturnType<typeof measureDeck>;
  diagram?: ReturnType<typeof measureDiagram>;
  /** Each table by its block: its formulas, and those whose value is an error. */
  tables?: ReturnType<typeof measureSheet>;
  /** The words and headings in its text layer (src/doc/text.ts), which is what a screen reader reads. */
  words: number;
  headings: number;
  /** The embedded documents, each with its place and its own app's numbers. */
  fences?: ({ at: string; block: number; app: string } & Omit<Measure, 'app' | 'length' | 'short' | 'fences' | 'words' | 'headings'>)[];
}

const MEASURES: Record<string, (text: string) => Partial<Measure>> = {
  diagram: (text) => ({ diagram: measureDiagram(text) }),
  deck: (text) => ({ slides: measureDeck(text) }),
};

/** A document's own numbers: its app's and its tables'. */
function measureOf(app: string, text: string): Partial<Measure> {
  const tables = measureSheet(text);
  return { ...(MEASURES[app]?.(text) ?? {}), ...(tables.length ? { tables } : {}) };
}

export function measure(app: string, text: string, url = ''): Measure {
  const doc = parse(text);
  const where = placeOf(app, doc);
  const fences = doc.blocks.flatMap((b, i) => (b.k === 'fence' && (b.lang in MEASURES || b.lang === 'sheet') ? [{ at: where(i), block: i, app: b.lang, ...measureOf(b.lang, b.body) }] : []));
  const def = appOf(app);
  const over = Math.max(0, new TextEncoder().encode(url).length - SHORT_LINK_MAX);
  return { app, length: url.length, short: { fits: !over, over }, ...textCounts(def ? textLayer(def, text) : textOf(doc)), ...measureOf(app, text), ...(fences.length ? { fences } : {}) };
}
