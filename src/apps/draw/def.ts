/**
 * Draw: boxes, ellipses, diamonds, lines, arrows, icons and labels on a grid, and pixel art as a grid mode.
 * The document is a table, a row per shape, the alt text in the head (model.ts); the drawing is view.ts;
 * the editor editor.ts. A pixel grid can become a repeating background tile (kit/draw/tile.ts) for this drawing
 * or any page.
 */
import { PenTool } from 'lucide';
import { parse } from '../../doc/index.ts';
import { defineApp, type Doc } from '../../kit/core/app.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { drawn, raster } from '../../kit/draw/raster.ts';
import { blankTile, tileSvg, type Tile } from '../../kit/draw/tile.ts';
import { drawingText, readDrawing } from './model.ts';
import { drawingPage, drawingToSvg } from './view.ts';

/** The tile a drawing offers: its pixel grid in pixel mode, else the background it carries, else a clear one. */
export function tileOfDoc(doc: Doc): Tile {
  const v = readDrawing(parse(doc));
  return v.grid ? v.pixels : (v.tile ?? blankTile(8));
}
/** One repeat of the tile, large enough to be sharp as a picture: 16 px a square. */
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
  view: (doc, opts) => [drawingPage(parse(doc), opts?.upTo, opts?.thumb)],
  text: (doc) => drawingText(readDrawing(parse(doc))),
  // Presented on a slide, a shape a step, in the order they were drawn.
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
  // Motion reads a drawing's table as it is; the entry shows once the Motion app is in the registry.
  handoffs: [{ to: 'anim', label: () => t('draw-animate-this-drawing'), convert: (doc) => doc }],
  commands: () => import('./commands.ts'),
});
