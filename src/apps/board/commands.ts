/**
 * The Board's commands (kit/core/commands.ts). docs/editing.md, sections 6 and 8, describes the keys.
 *
 * A key in a title acts on that card (`here`). A lane command acts on the lane being shaped, or else the lane with
 * the caret (`handLane`). Left and right are the screen's, so they swap in a language written right to left. In a
 * title Mod+Left/Right belong to the caret, so moving a card across lanes there is Mod+Alt+Left/Right.
 */
import { ArrowLeft, ArrowRight, ChevronsLeftRight, ChevronsRightLeft, Columns3, FoldHorizontal, MoveHorizontal, Palette, PanelTop, SquarePen, Table2 } from 'lucide';
import { UI } from '../../kit/draw/icons.ts';
import { commandsOf, register, type Command } from '../../kit/core/commands.ts';
import { t } from '../../kit/core/i18n.ts';
import { LANE_MAX, LANE_MIN } from './model.ts';
import type { ToBoardEditor } from './editor.ts';

type B = ToBoardEditor;
const cmd = commandsOf<B>('board');
/** The lane an arrow key points to: -1 the one before, 1 the one after. */
const side = (b: B, e?: Event): -1 | 1 => (e instanceof KeyboardEvent ? b.sideOf(e.key) : 1);
const by = (e?: Event): -1 | 1 => (e instanceof KeyboardEvent && e.key === 'ArrowUp' ? -1 : 1);

const BOARD: Command<B>[] = [
  cmd('insert', 'common-insert', { icon: UI.insert, menu: 'insert', where: ['bar'], takesFocus: true, does: () => undefined }),
  cmd('card.new', 'board-card', { icon: UI.plus, where: ['menu:insert'], does: (b) => b.insertCard() }),
  cmd('lane.new', 'board-lane', { icon: Columns3, where: ['menu:insert'], does: (b) => b.insertLane() }),
  // Opens the same table in the Spreadsheet.
  cmd('view.sheet', 'board-open-cards-in-spreadsheet', { icon: Table2, where: ['bar'], document: true, does: (b) => b.openInSheet() }),
  // A lane's commands. They have no menu: the head of the lane being shaped has buttons for some, and the drawer's
  // search has all.
  cmd('lane.rename', 'board-rename-lane', { icon: SquarePen, where: ['in-doc'], when: (b) => !!b.handLane, does: (b) => b.renameHandLane() }),
  cmd('lane.card', 'board-add-card', { icon: UI.plus, where: ['in-doc'], when: (b) => !!b.handLane && !b.carryOnly, does: (b) => b.addToLane(b.handLane!.name) }),
  cmd('lane.left', 'common-move-left', { icon: ArrowLeft, where: ['in-doc'], when: (b) => !!b.handLane, disabled: (b) => !b.laneCanMove(-1), does: (b) => b.moveHandLane(-1) }),
  cmd('lane.right', 'common-move-right', { icon: ArrowRight, where: ['in-doc'], when: (b) => !!b.handLane, disabled: (b) => !b.laneCanMove(1), does: (b) => b.moveHandLane(1) }),
  // A lane's look.
  cmd('lane.narrow', 'board-narrow-lane', {
    icon: ChevronsRightLeft,
    where: ['in-doc'],
    when: (b) => !!b.handLane,
    disabled: (b) => !!b.handLook().collapsed || b.handWidth() <= LANE_MIN,
    does: (b) => b.sizeHandLane(-1),
  }),
  cmd('lane.widen', 'board-widen-lane', { icon: ChevronsLeftRight, where: ['in-doc'], when: (b) => !!b.handLane, disabled: (b) => b.handWidth() >= LANE_MAX, does: (b) => b.sizeHandLane(1) }),
  cmd('lane.collapse', (b) => (b?.handLook().collapsed ? t('board-expand-lane') : t('board-collapse-lane')), {
    icon: FoldHorizontal,
    where: ['in-doc'],
    when: (b) => !!b.handLane,
    does: (b) => b.foldHandLane(),
  }),
  cmd('lane.color', 'board-lane-color', { icon: Palette, where: ['in-doc'], when: (b) => !!b.handLane, takesFocus: true, does: (b) => b.colorHandLane() }),
  cmd('lane.delete', 'board-delete-lane', { icon: UI.trash, where: ['in-doc'], when: (b) => !!b.handLane, does: (b) => b.deleteHandLane() }),
  // Chosen cards: the bar under them, and their keys.
  cmd('card.open', 'common-open', {
    at: 'rows',
    icon: PanelTop,
    keys: 'Alt+Enter',
    where: ['context'],
    takesFocus: true,
    disabled: (b) => !b.chosenOne(),
    does: (b) => b.openCard(b.chosenOne()!.row),
  }),
  cmd('card.moveto', 'board-move-to', { at: 'rows', icon: MoveHorizontal, where: ['context'], takesFocus: true, disabled: (b) => b.view.lanes.length < 2, does: (b) => b.moveToMenu() }),
  cmd('card.move-left', 'common-move-left', { at: 'rows', keys: 'Mod+ArrowLeft / Mod+Alt+ArrowLeft', where: ['keys-only'], when: (b) => !!b.rows.range, does: (b, e) => b.carryChosen(side(b, e)) }),
  cmd('card.move-right', 'common-move-right', {
    at: 'rows',
    keys: 'Mod+ArrowRight / Mod+Alt+ArrowRight',
    where: ['keys-only'],
    when: (b) => !!b.rows.range,
    does: (b, e) => b.carryChosen(side(b, e)),
  }),
  // Delete in a card's dialog.
  cmd('card.delete', 'common-delete', { icon: UI.trash, where: ['in-doc'], when: (b) => !!b.opened, does: (b) => b.deleteOpened() }),
  // The keys in a card's title.
  cmd('title.open', 'common-open', { at: 'words', keys: 'Alt+Enter', where: ['keys-only'], when: (b) => !!b.here, does: (b) => b.openCard(b.here!.row) }),
  cmd('card.move-up', 'common-move-up', { at: 'words', keys: 'Alt+ArrowUp', where: ['keys-only'], when: (b) => !!b.here, does: (b) => b.moveOne(b.here!, -1) }),
  cmd('card.move-down', 'common-move-down', { at: 'words', keys: 'Alt+ArrowDown', where: ['keys-only'], when: (b) => !!b.here, does: (b) => b.moveOne(b.here!, 1) }),
  cmd('title.across', 'board-move-card-to-lane-before-or', {
    at: 'words',
    keys: 'Mod+Alt+ArrowLeft / Mod+Alt+ArrowRight',
    where: ['keys-only'],
    when: (b) => !!b.here,
    does: (b, e) => b.carryOne(b.here!, side(b, e)),
  }),
  cmd('step', 'common-next-or-one-before', { at: 'words', keys: 'ArrowUp / ArrowDown', where: ['keys-only'], when: (b) => !!b.here, does: (b, e) => b.stepCard(b.here!, by(e)) }),
  cmd('beside', 'board-card-in-lane-beside', { at: 'words', keys: 'ArrowLeft / ArrowRight', where: ['keys-only'], when: (b) => !!b.here, does: (b, e) => b.besideCard(b.here!, side(b, e)) }),
  cmd('duplicate', 'common-duplicate', { at: 'words', keys: 'Mod+D', where: ['keys-only'], when: (b) => !!b.here, does: (b) => b.duplicateOne(b.here!) }),
];
export const CHOSEN = BOARD.filter((c) => c.at === 'rows');
export const WORDS = BOARD.filter((c) => c.at === 'words');

export default register(BOARD) as Command<B>[];
