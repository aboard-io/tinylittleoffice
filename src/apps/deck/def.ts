/**
 * The Presentation Builder's definition: slides, and printed things made of slides with other page shapes (zine,
 * booklet, brochure, comic, poster, badges), chosen by `format:` in the head.
 */
import { Presentation } from 'lucide';
import { parse } from '../../doc/index.ts';
import { defineApp, isStill } from '../../kit/core/app.ts';
import { pageSvg } from '../../kit/draw/draw.ts';
import { encodeGif, type GifFrame } from '../../kit/file/gif.ts';
import { t } from '../../kit/core/i18n.ts';
import { nameOf, retitle } from '../../kit/text/text-layer.ts';
import { canvas, drawn, pixels, raster } from '../../kit/draw/raster.ts';
import { webmOf, webmReady, type WebmFrame } from '../../kit/file/webm.ts';
import { zip } from '../../kit/file/zip.ts';
import { buildPptx } from './pptx.ts';
import { deckFrames, deckPages, deckToHtml } from './view.ts';

/** The film's width. It is even, because the video encoder needs that. */
const FILM_W = 960;

/** The film as a WebM: the GIF's frames, drawn on a canvas for the same times. */
async function deckWebm(doc: string): Promise<Uint8Array | null> {
  const pages = deckFrames(doc);
  const h = 2 * Math.round((FILM_W * pages[0].h) / pages[0].w / 2);
  async function* frames(): AsyncIterable<WebmFrame> {
    for (const p of pages) {
      const c = await canvas(pageSvg(p), FILM_W, h);
      if (c) yield { canvas: c, ms: p.ms };
    }
  }
  return webmOf(frames(), FILM_W, h);
}

export default defineApp({
  id: 'deck',
  get name() {
    return t('common-presentation-builder');
  },
  get noun() {
    return t('deck-presentation-lowercase');
  },
  get group() {
    return t('deck-slides');
  },
  icon: Presentation,
  get blurb() {
    return t('deck-slides-titles-bullets-two-columns');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: (doc) => nameOf(parse(doc)),
  retitle,
  view: (doc, opts) => deckPages(doc, opts?.small, isStill(opts), !!opts?.thumb),
  exports: [
    { ext: 'pptx', label: () => t('deck-powerpoint-pptx'), mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', shows: null, build: (doc, ctx) => buildPptx(doc, ctx) },
    // Replaces the kit's HTML export, which has pictures of the pages. This one plays the deck.
    {
      ext: 'html',
      label: () => t('common-web-page-html'),
      mime: 'text/html',
      shows: 'own',
      build: (doc, ctx) => deckToHtml(doc, ctx.title || nameOf(parse(doc)) || t('common-untitled-noun', { noun: t('deck-presentation-lowercase') }), ctx.link),
    },
    {
      ext: 'zip',
      label: () => t('deck-picture-of-every-slide-zip'),
      mime: 'application/zip',
      shows: null,
      build: async (doc) => {
        const files: Record<string, Uint8Array> = {};
        const pages = deckPages(doc, false, true);
        for (const [i, p] of pages.entries()) {
          const png = await raster(pageSvg(p), p.w, p.h, 2);
          if (png) files[`slide-${String(i + 1).padStart(2, '0')}.png`] = png;
        }
        return zip(files);
      },
    },
    {
      ext: 'gif',
      label: () => t('deck-animation-of-deck-gif'),
      mime: 'image/gif',
      shows: 'own',
      build: async (doc) => {
        const frames: GifFrame[] = [];
        const pages = deckFrames(doc);
        const w = FILM_W;
        const h = Math.round((w * pages[0].h) / pages[0].w);
        for (const p of pages) {
          const px = await pixels(pageSvg(p), w, h);
          if (px) frames.push({ data: px, delayMs: p.ms });
        }
        return encodeGif(w, h, frames);
      },
    },
    {
      ext: 'webm',
      label: () => t('deck-film-of-deck-webm'),
      mime: 'video/webm',
      shows: 'own',
      available: () => webmReady(FILM_W, 540),
      build: async (doc) => drawn(await deckWebm(doc)),
    },
  ],
  commands: () => import('./commands.ts'),
});
