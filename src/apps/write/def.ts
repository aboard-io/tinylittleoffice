/** The Word Processor's definition: rich text with tables and other documents in it, printed on Letter or A4. */
import { PenLine } from 'lucide';
import { parse } from '../../doc/index.ts';
import { defineApp, isStill } from '../../kit/core/app.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';
import { nameOf, retitle } from '../../kit/text/text-layer.ts';
import { docToDocx, docToHtml, docToMarkdown, docToRtf, pages } from './view.ts';
import { writeToDeck, writeToOutline } from './convert.ts';

export default defineApp({
  id: 'write',
  get name() {
    return t('common-word-processor');
  },
  get noun() {
    return t('write-document-lowercase');
  },
  get group() {
    return t('common-words');
  },
  icon: PenLine,
  get blurb() {
    return t('write-words-on-page-headings-lists');
  },
  blank: () => '',
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: (doc) => nameOf(parse(doc)),
  // On a slide it shows what fits and "See more", because shrinking it would make it unreadable (deck/view.ts).
  long: true,
  retitle,
  view: (doc, opts) => pages(doc, opts?.small, isStill(opts)),
  exports: [
    {
      ext: 'docx',
      label: () => t('write-word-docx'),
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      shows: null,
      build: async (doc, ctx) => docToDocx(parse(doc), ctx),
    },
    { ext: 'md', label: () => t('common-markdown'), mime: 'text/markdown;charset=utf-8', shows: 'text', build: (doc, ctx) => docToMarkdown(parse(doc), ctx) },
    { ext: 'rtf', label: () => t('write-rich-text-rtf'), mime: 'application/rtf', shows: null, build: async (doc, ctx) => utf8(docToRtf(parse(doc), ctx)) },
    // Replaces the kit's HTML export, which has pictures of the pages. This one keeps the text.
    { ext: 'html', label: () => t('common-web-page-html'), mime: 'text/html', shows: 'own', build: async (doc, ctx) => docToHtml(parse(doc), ctx) },
  ],
  handoffs: [
    { to: 'deck', label: () => t('common-show-as-slides'), convert: writeToDeck },
    { to: 'outline', label: () => t('write-open-as-outline'), convert: writeToOutline },
  ],
  commands: () => import('./commands.ts'),
});
