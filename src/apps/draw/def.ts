/**
 * The Drawing Tool's definition: shapes and joins on a grid, and pixel art as a mode. A pixel grid can become a
 * repeating background tile for any page (kit/draw/tile.ts).
 */
import { PenTool } from 'lucide';
import { apply, parse, write, type Doc as Kernel } from '../../doc/index.ts';
import { defineApp, type Doc } from '../../kit/core/app.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { drawn, raster } from '../../kit/draw/raster.ts';
import { blankTile, tileSvg, type Tile } from '../../kit/draw/tile.ts';
import { drawingText, readDrawing } from './model.ts';
import { drawingPage, drawingToSvg } from './view.ts';

const headOf = (doc: Doc): Kernel => parse(doc);
export const titleOf = (doc: Doc): string => headOf(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(headOf(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

/** The tile a drawing offers: its pixel grid, else its background, else a clear one. */
export function tileOfDoc(doc: Doc): Tile {
  const v = readDrawing(parse(doc));
  return v.grid ? v.pixels : (v.tile ?? blankTile(8));
}
/** One repeat of the tile as a picture, 16 px a square. */
const tileSide = (tile: Tile) => tile.n * 16;

export default defineApp({
  id: 'draw',
  get name() {
    return t('common-drawing-tool');
  },
  get noun() {
    return t('draw-drawing');
  },
  get group() {
    return t('common-design');
  },
  icon: PenTool,
  get blurb() {
    return t('draw-boxes-arrows-icons-and-labels');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: titleOf,
  retitle,
  view: (doc, opts) => [drawingPage(parse(doc), opts?.upTo, opts?.thumb)],
  text: (doc) => drawingText(readDrawing(parse(doc))),
  // On a slide, one shape appears per step.
  steps: (doc) => {
    const v = readDrawing(parse(doc));
    return v.grid ? 0 : v.shapes.length;
  },
  exports: [
    { ext: 'svg', label: () => t('common-picture-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(drawingToSvg(parse(doc))) },
    { ext: 'tile.svg', label: () => t('draw-background-tile-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(tileSvg(tileOfDoc(doc), tileSide(tileOfDoc(doc)))) },
    {
      ext: 'tile.png',
      label: () => t('draw-background-tile-png'),
      mime: 'image/png',
      shows: 'own',
      build: async (doc) => {
        const tile = tileOfDoc(doc);
        const side = tileSide(tile);
        return drawn(await raster(tileSvg(tile, side), side, side, 1, null));
      },
    },
  ],
  // The Animator reads the same table.
  handoffs: [{ to: 'anim', label: () => t('draw-animate-this-drawing'), convert: (doc) => doc }],
  commands: () => import('./commands.ts'),
});
