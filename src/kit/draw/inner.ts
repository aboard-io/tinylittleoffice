/**
 * A document held inside another, drawn the one way every host draws it (Paul, 2026-11-29: "be sure that everything
 * can be transcluded easily"): a page, a slide, an outline item and the files they make. The host gives where it is
 * drawn (still, a thumbnail, opened this visit, presented a step at a time, a film's frame); the document's own app
 * draws it small with those, the options an app reads passed on and no other (`upTo` only to an app that builds in
 * steps); a document whose app is not here (a newer link's, a typo) is its first lines on a card. Its name is the
 * same everywhere: its title, else its first heading or line of words; its app's name beside it. No DOM: the views,
 * the files and the API draw with it.
 */
import { isText, parse, plainText, type Block } from '../../doc/index.ts';
import { lookup, type AppDef, type Page, type ViewOpts } from '../core/app.ts';
import { t } from '../core/i18n.ts';
import { LOCKED_LANG } from '../share/locked.ts';
import { MUTED, text } from './draw.ts';

/** The app that draws a block held in a document: a fence named by an app, or a pseudo-app's (a QR code, a picture a host keeps, a locked document); undefined for anything else. */
export const innerApp = (b: Block | null | undefined): AppDef | undefined => (b?.k === 'fence' && b.lang ? lookup.appOf(b.lang) : undefined);

/** Where a held document is drawn, as its host knows it. */
export type InnerOpts = Pick<ViewOpts, 'still' | 'thumb' | 'open' | 'frame' | 'upTo'>;

/**
 * A held document's page: its own app's, drawn small with what the host knows of where (each option given only where
 * it says something, `upTo` only to an app with steps); else its first lines, on a card naming its app.
 */
export function innerPage(lang: string, body: string, o: InnerOpts = {}): Page {
  const def = lookup.appOf(lang);
  if (def) {
    const opts: ViewOpts = { small: true };
    if (o.still) opts.still = true;
    if (o.thumb) opts.thumb = true;
    if (o.open) opts.open = true;
    if (o.frame !== undefined) opts.frame = o.frame;
    if (o.upTo !== undefined && def.steps) opts.upTo = o.upTo;
    return def.view(body, opts)[0];
  }
  const lines = body
    .split('\n')
    .filter((l) => l.trim() && !/^---/.test(l))
    .slice(0, 8);
  const said = t('common-app-document', { app: lang });
  return {
    w: 480,
    h: 40 + lines.length * 22,
    svg: text(24, 28, said, { px: 13, fill: MUTED }) + lines.map((l, i) => text(24, 56 + i * 22, l, { px: 14 })).join(''),
    alt: said,
  };
}

/**
 * A held document's name, as a caption says it: its title (its app's, else the head's), else its first heading or line
 * of words; and its app's name. A locked document's words are sealed: its title is nothing.
 */
export function innerName(lang: string, body: string): { title: string; app: string } {
  const def = lookup.appOf(lang);
  const app = def?.name ?? lang;
  if (lang === LOCKED_LANG) return { title: '', app };
  const own = def?.title(body).trim();
  if (own) return { title: own, app };
  const d = parse(body);
  const h = d.blocks.find((b) => b.k === 'h') ?? d.blocks.find((b) => isText(b) && b.runs.length);
  return { title: (d.head.title ?? (h && isText(h) ? plainText(h.runs) : '')).trim(), app };
}
