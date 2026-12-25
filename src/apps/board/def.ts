/**
 * The Board's definition. It is an app of the library that the site does not list: a page registers it with
 * `registerBoard` (src/board.ts), and then `mount('board', …)` and boards placed in other documents work as for any
 * other app.
 */
import { SquareKanban } from 'lucide';
import { apply, parse, write } from '../../doc/index.ts';
import { defineApp } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';
import { sheetToCsv } from '../sheet/view.ts';
import { utf8 } from '../../kit/draw/draw.ts';
import { blankBoard, boardColumns } from './model.ts';
import { boardPages, boardText } from './view.ts';
import { blankLanes, columnNames } from './words.ts';

const titleOf = (doc: string): string => parse(doc).head.title ?? '';
const retitle = (doc: string, title: string): string => write(apply(parse(doc), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));

/** What `registerBoard` registers. */
export default defineApp({
  id: 'board',
  get name() {
    return t('board-board');
  },
  get noun() {
    return t('board-board-lowercase');
  },
  get group() {
    return t('common-plan');
  },
  icon: SquareKanban,
  get blurb() {
    return t('board-cards-in-lanes-by-status');
  },
  blank: () => blankBoard(blankLanes(), boardColumns(columnNames())),
  templates: () => import('./templates.ts').then((m) => m.templates()),
  editor: () => import('./editor.ts'),
  title: titleOf,
  retitle,
  view: (doc, opts) => boardPages(parse(doc), !!opts?.small),
  text: (doc) => boardText(parse(doc)),
  exports: [
    // The byte order mark tells Excel the CSV is UTF-8.
    { ext: 'csv', label: () => t('common-csv'), mime: 'text/csv;charset=utf-8', shows: 'text', build: (doc) => utf8('﻿' + sheetToCsv(parse(doc))) },
  ],
  commands: () => import('./commands.ts'),
  // The Spreadsheet reads the same table, so the text goes unchanged.
  handoffs: [{ to: 'sheet', label: () => t('board-open-cards-in-spreadsheet'), convert: (doc) => doc }],
});
