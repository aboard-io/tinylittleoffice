/**
 * The 3D Builder: a very small 3D editor. A model built of solids (box, sphere, cylinder, cone, pyramid, wedge,
 * torus), each placed, sized, turned and coloured, seen from a camera that turns round it. The document is a table, a
 * solid a row, the camera in the head (model.ts); the picture is drawn without a GPU, a face a path (view.ts), so it
 * prints and goes on a slide; the editor is editor.ts. The files a 3D printer and other programs read, STL and OBJ.
 */
import { Box } from 'lucide';
import { apply, parse, write } from '../../doc/index.ts';
import { defineApp, type Doc } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { readSolids, solidText, toObj, toStl } from './model.ts';
import { solidPage, solidToSvg } from './view.ts';

export const titleOf = (doc: Doc): string => parse(doc).head.title ?? '';
export const retitle = (doc: Doc, title: string): Doc => write(apply(parse(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

/** A spin is a round in 24 frames of 15°. */
const SPIN = 24;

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
  title: titleOf,
  retitle,
  view: (doc, opts) => [solidPage(parse(doc), opts?.frame ?? 0)],
  text: (doc) => solidText(readSolids(parse(doc))),
  motion: (doc) => (readSolids(parse(doc)).spin ? { frames: Array.from({ length: SPIN }, (_, i) => i), delayMs: 120 } : { frames: [0], delayMs: 0 }),
  exports: [
    { ext: 'svg', label: () => t('common-picture-svg'), mime: 'image/svg+xml', shows: 'own', build: (doc) => utf8(solidToSvg(parse(doc))) },
    { ext: 'stl', label: () => t('solid-stl-for-printing'), mime: 'model/stl', shows: null, build: (doc, ctx) => toStl(readSolids(parse(doc)), ctx.title) },
    { ext: 'obj', label: () => t('solid-obj-for-3d-programs'), mime: 'model/obj', shows: null, build: (doc) => toObj(readSolids(parse(doc))) },
  ],
});
