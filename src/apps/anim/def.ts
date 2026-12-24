/**
 * The Animator's definition. The document is a drawing with a table of keys (model.ts), so the Drawing Tool can open
 * one here unchanged.
 */
import { Clapperboard } from 'lucide';
import { apply, parse, write } from '../../doc/index.ts';
import { defineApp, isStill, type Doc } from '../../kit/core/app.ts';
import { pageSvg, utf8 } from '../../kit/draw/draw.ts';
import { encodeGif, type GifFrame } from '../../kit/file/gif.ts';
import { t } from '../../kit/core/i18n.ts';
import { canvas, drawn, pixels } from '../../kit/draw/raster.ts';
import { webmOf, webmReady, type WebmFrame } from '../../kit/file/webm.ts';
import { drawingText, H, W } from '../draw/model.ts';
import { frameOrder, gifLoop, readAnim } from './model.ts';
import { altOf, animFrames, animPage, animToSvg, frameSvg } from './view.ts';

export const titleOf = (doc: Doc): string => parse(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(parse(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

/** The animated GIF, its frames drawn in the browser. */
async function animGif(doc: Doc): Promise<Uint8Array> {
  const { pages, delayMs, loop } = animFrames(parse(doc));
  const frames: GifFrame[] = [];
  for (const p of pages) {
    const px = await pixels(pageSvg(p), W, H);
    if (px) frames.push({ data: px, delayMs });
  }
  return encodeGif(W, H, frames, { loop: gifLoop(loop) });
}

/** A video of one round: the GIF's frames, drawn on a canvas for 1/fps of a second each. */
export async function animWebm(doc: Doc): Promise<Uint8Array | null> {
  const { pages, delayMs } = animFrames(parse(doc));
  async function* frames(): AsyncIterable<WebmFrame> {
    for (const p of pages) {
      const c = await canvas(pageSvg(p), W, H);
      if (c) yield { canvas: c, ms: delayMs };
    }
  }
  return webmOf(frames(), W, H);
}

export default defineApp({
  id: 'anim',
  get name() {
    return t('common-animator');
  },
  get noun() {
    return t('anim-animation');
  },
  get group() {
    return t('common-design');
  },
  icon: Clapperboard,
  get blurb() {
    return t('anim-anything-from-drawing-tool-moving');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: titleOf,
  retitle,
  // Where nothing can move, one frame: the first for a thumbnail, and the one it ends on for print, PDF and PNG.
  // Elsewhere the motion plays.
  text: (doc) => drawingText(readAnim(parse(doc)).draw),
  view: (doc, opts) => {
    const anim = readAnim(parse(doc));
    if (!isStill(opts)) return [animPage(anim)];
    // A film asks for one frame at a time.
    const frame = opts?.frame !== undefined ? Math.max(0, Math.min(anim.frames - 1, Math.floor(opts.frame))) : opts?.thumb ? 0 : Math.max(0, anim.frames - 1);
    return [{ w: W, h: H, svg: frameSvg(anim, frame), alt: altOf(anim) }];
  },
  // One round, for a film of a slide that holds the motion (`deckFrames` in deck/view.ts).
  motion: (doc) => {
    const anim = readAnim(parse(doc));
    return { frames: frameOrder(anim.frames, anim.loop), delayMs: Math.round(1000 / anim.fps) };
  },
  exports: [
    { ext: 'gif', label: () => t('anim-animated-gif'), mime: 'image/gif', shows: 'own', build: (doc) => animGif(doc) },
    { ext: 'webm', label: () => t('anim-video-webm'), mime: 'video/webm', shows: 'own', available: () => webmReady(W, H), build: async (doc) => drawn(await animWebm(doc)) },
    { ext: 'svg', label: () => t('anim-animated-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(animToSvg(parse(doc))) },
  ],
  commands: () => import('./commands.ts'),
});
