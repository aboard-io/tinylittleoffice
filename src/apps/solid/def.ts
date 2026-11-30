/**
 * The 3D Builder: a very small 3D editor. A model built of solids (box, sphere, cylinder, cone, pyramid, wedge,
 * torus), each placed, sized, turned and coloured, seen from a camera that turns round it. The document is a table, a
 * solid a row, the camera in the head (model.ts); the picture is drawn without a GPU, a face a path (view.ts), so it
 * prints and goes on a slide; the editor is editor.ts. The files a 3D printer and other programs read, STL and OBJ.
 */
import { Box } from 'lucide';
import { parse } from '../../doc/index.ts';
import { defineApp, isStill } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';
import { framesPage, utf8 } from '../../kit/draw/draw.ts';
import { readSolids, solidText, toObj, toStl } from './model.ts';
import { solidPage, solidToSvg } from './view.ts';

/** A spin is a round in 24 frames of 15°. */
const SPIN = 24;
const SPIN_MS = 120;

export default defineApp({
  id: 'solid',
  get name() {
    return t('common-3d-builder');
  },
  get noun() {
    return t('solid-model');
  },
  get group() {
    return t('common-design');
  },
  icon: Box,
  get blurb() {
    return t('solid-blurb');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  commands: () => import('./commands.ts'),
  // A model that spins turns where it may move (a slide, an embed, the Display Link); still, it stands at a frame.
  view: (doc, opts) => {
    const d = parse(doc);
    if (!isStill(opts) && readSolids(d).spin)
      return [
        framesPage(
          Array.from({ length: SPIN }, (_, i) => solidPage(d, i)),
          SPIN_MS,
        ),
      ];
    return [solidPage(d, opts?.frame ?? 0)];
  },
  text: (doc) => solidText(readSolids(parse(doc))),
  motion: (doc) => (readSolids(parse(doc)).spin ? { frames: Array.from({ length: SPIN }, (_, i) => i), delayMs: SPIN_MS } : undefined),
  exports: [
    { ext: 'svg', label: () => t('common-picture-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(solidToSvg(parse(doc))) },
    { ext: 'stl', label: () => t('solid-stl-for-printing'), mime: 'model/stl', shows: null, build: (doc, ctx) => toStl(readSolids(parse(doc)), ctx.title) },
    { ext: 'obj', label: () => t('solid-obj-for-3d-programs'), mime: 'model/obj', shows: null, build: (doc) => toObj(readSolids(parse(doc))) },
  ],
});
