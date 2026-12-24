/**
 * The commands on whole rows (the registry's 'rows' scope, kit/core/commands.ts): the context bar under a range and
 * the keys a range answers. Their context is the controller in kit/text/rows.ts. Copy, Cut and Paste keep the
 * browser's keys (`native`), and the controller handles the events.
 */
import { ArrowDown, ArrowUp, ClipboardPaste, Copy, CopyPlus, Scissors, SquarePen } from 'lucide';
import { register, type Command, commandsOf } from '../core/commands.ts';
import { UI } from '../draw/icons.ts';
import type { Rows } from './rows.ts';

type R = Rows<unknown>;
const cmd = commandsOf<R>('rows');
const span = (r: R) => (r.range ? r.span() : null);
const nests = (r: R) => !!r.o.nests && !!r.o.shift;

export const ROWS_COMMANDS = register([
  cmd('edit', 'common-edit', { icon: SquarePen, keys: 'Enter', where: ['context'], group: 'edit', does: (r) => r.range && r.release(r.range.focus) }),
  cmd('back', 'common-step-out-close-collapse-let', { keys: 'Escape', where: ['keys-only'], does: (r) => r.range && r.release(r.range.focus) }),
  cmd('up', 'common-move-up', { icon: ArrowUp, keys: 'Alt+ArrowUp', where: ['context'], group: 'edit', disabled: (r) => !span(r) || !r.o.canMove(span(r)!, -1), does: (r) => r.move(-1) }),
  cmd('down', 'common-move-down', { icon: ArrowDown, keys: 'Alt+ArrowDown', where: ['context'], group: 'edit', disabled: (r) => !span(r) || !r.o.canMove(span(r)!, 1), does: (r) => r.move(1) }),
  cmd('indent', 'common-indent', {
    icon: UI.indent,
    keys: 'Tab',
    where: ['context'],
    group: 'edit',
    when: nests,
    disabled: (r) => !span(r) || !(r.o.canShift?.(span(r)!, 1) ?? true),
    does: (r) => r.shift(1),
  }),
  cmd('outdent', 'common-bring-out', {
    icon: UI.outdent,
    keys: 'Shift+Tab',
    where: ['context'],
    group: 'edit',
    when: nests,
    disabled: (r) => !span(r) || !(r.o.canShift?.(span(r)!, -1) ?? true),
    does: (r) => r.shift(-1),
  }),
  cmd('duplicate', 'common-duplicate', { icon: CopyPlus, keys: 'Mod+D', where: ['context'], group: 'edit', does: (r) => r.duplicate() }),
  cmd('copy', 'common-copy', { icon: Copy, keys: 'Mod+C', native: true, where: ['context'], group: 'clip', does: (r) => r.copyOut(false) }),
  cmd('cut', 'common-cut', { icon: Scissors, keys: 'Mod+X', native: true, where: ['context'], group: 'clip', does: (r) => r.copyOut(true) }),
  cmd('paste', 'common-paste', { icon: ClipboardPaste, keys: 'Mod+V', native: true, where: ['context'], group: 'clip', does: (r) => r.pasteIn() }),
  cmd('delete', 'common-delete', { icon: UI.trash, keys: 'Delete / Backspace', where: ['context'], group: 'delete', does: (r) => r.remove() }),
  cmd('extend', 'common-extend-selection', { keys: 'Shift+ArrowUp / Shift+ArrowDown', where: ['keys-only'], does: (r, e) => r.extend(e instanceof KeyboardEvent && e.key === 'ArrowUp' ? -1 : 1) }),
  cmd('leave', 'common-back-to-words', { keys: 'ArrowUp / ArrowDown / ArrowLeft / ArrowRight', where: ['keys-only'], does: (r, e) => r.leave(e instanceof KeyboardEvent ? e.key : 'ArrowDown') }),
  cmd('all', 'common-select-all-words-of-box', { keys: 'Mod+A', where: ['keys-only'], does: (r) => r.selectAll() }),
]) as Command<R>[];
