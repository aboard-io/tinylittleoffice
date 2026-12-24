/**
 * The Board for a page: the npm package serves this as `tinylittleoffice/board` (docs/library.md, The library's own
 * apps). The built file imports the kit from editors.js, so the page has one Lit and one registry. Its strings are in
 * src/i18n/ (`board-…`) and ship with the editors' languages.
 */
import { appOf, registerApp } from './kit/core/apps.ts';
import board from './apps/board/def.ts';
import './apps/board/editor.ts';

export { board };
export * from './apps/board/model.ts';
export type { CardLook, LaneEvent, LaneEvents, LaneTone, PickedCard, ToBoardEditor } from './apps/board/editor.ts';

/** Registers the Board, so `mount('board', …)` finds it. A second call does nothing, where `registerApp` would throw. */
export function registerBoard(): void {
  if (appOf(board.id) !== board) registerApp(board);
}
/** The same function, for pages that call it by the name an earlier package gave it. */
export const install = registerBoard;
