/**
 * The Trip Planner's commands (kit/core/commands.ts): the bar, the bar under chosen stops, and the keys in a stop's
 * words, on a pin and while presenting. docs/editing.md, sections 6 and 8, describes the keys. A key in the words
 * acts on `here`, and one on a pin on `pinAt`.
 */
import { Crosshair, LocateFixed, Map as MapIcon, Ruler, Scan, Spline } from 'lucide';
import { register, type Command, commandsOf } from '../../kit/core/commands.ts';
import { UI } from '../../kit/draw/icons.ts';
import { MAX_STOPS, setLinked, setUnits, type Units } from './model.ts';
import type { ToTripEditor } from './editor.ts';

type R = ToTripEditor;
const cmd = commandsOf<R>('trip');
const showing = (r: R) => r.presenting >= 0;
const full = (r: R) => r.view.stops.length >= MAX_STOPS;
const unit = (u: Units, label: string) => cmd(`units.${u}`, label, { where: ['menu:units'], pressed: (r) => r.view.units === u, does: (r) => r.edit(setUnits(r.doc, u)) });
const by = (e?: Event) => (e instanceof KeyboardEvent && e.key === 'ArrowUp' ? -1 : 1);

const TRIP: Command<R>[] = [
  cmd('insert', 'common-insert', { icon: UI.insert, menu: 'insert', where: ['bar'], takesFocus: true, does: () => undefined }),
  cmd('insert.find', 'trip-a-place-by-name', { icon: UI.search, where: ['menu:insert'], disabled: full, does: (r) => r.findPlace() }),
  cmd('insert.middle', 'trip-stop-at-middle-of-map', { icon: Crosshair, where: ['menu:insert'], disabled: (r) => full(r) || !r.hasMap, does: (r) => r.addAtMiddle() }),
  cmd('units', 'trip-measure-in', { icon: Ruler, menu: 'units', where: ['bar'], more: true, document: true, takesFocus: true, does: () => undefined }),
  unit('h', 'trip-hours-of-driving'),
  unit('m', 'trip-miles'),
  unit('k', 'trip-kilometers'),
  cmd('linked', 'trip-join-stops-in-order', {
    icon: Spline,
    takesFocus: true,
    where: ['bar'],
    more: true,
    document: true,
    pressed: (r) => r.view.linked,
    does: (r) => r.edit(setLinked(r.doc, !r.view.linked)),
  }),
  cmd('fit', 'trip-show-whole-route', { icon: Scan, takesFocus: true, where: ['bar'], more: true, document: true, disabled: (r) => !r.view.stops.length || !r.showMap, does: (r) => r.fit() }),
  cmd('locate', 'trip-where-i-am', { words: 'search-locate', icon: LocateFixed, takesFocus: true, where: ['bar'], more: true, document: true, disabled: (r) => !r.showMap, does: (r) => r.locate() }),
  cmd('map', 'trip-map', { icon: MapIcon, takesFocus: true, where: ['bar'], document: true, pressed: (r) => r.showMap, does: (r) => r.toggleMap() }),
  cmd('present', 'common-present', {
    words: 'search-present',
    icon: UI.play,
    keys: 'Mod+Alt+Enter',
    where: ['bar'],
    document: true,
    takesFocus: true,
    disabled: (r) => !r.view.stops.length,
    does: (r) => r.present(),
  }),
  cmd('show', 'trip-show-on-map', { at: 'rows', icon: Crosshair, where: ['context'], when: (r) => !!r.rows.span(), disabled: (r) => !r.hasMap, does: (r) => r.showChosen() }),
  cmd('move', 'common-move-selected-items-up-or', {
    at: 'words',
    keys: 'Alt+ArrowUp / Alt+ArrowDown',
    where: ['keys-only'],
    press: true,
    when: (r) => !!r.here,
    does: (r, e) => r.moveOne(r.here!.i, by(e), r.here!.field),
  }),
  cmd('duplicate', 'common-duplicate', { at: 'words', keys: 'Mod+D', where: ['keys-only'], when: (r) => !!r.here, does: (r) => r.duplicateOne(r.here!.i, r.here!.field) }),
  cmd('step', 'common-next-or-one-before', { at: 'words', keys: 'ArrowUp / ArrowDown', where: ['keys-only'], press: true, when: (r) => !!r.here, does: (r, e) => r.stepStop(by(e)) }),
  cmd('show.next', 'trip-presenting-next-stop', { at: 'show', keys: 'ArrowRight / Space / PageDown / Enter', where: ['keys-only'], when: showing, does: (r) => r.goStop(r.presenting + 1) }),
  cmd('show.back', 'trip-presenting-stop-before', { at: 'show', keys: 'ArrowLeft / PageUp / Backspace', where: ['keys-only'], when: showing, does: (r) => r.goStop(r.presenting - 1) }),
  cmd('show.ends', 'trip-first-last', {
    at: 'show',
    keys: 'Home / End',
    where: ['keys-only'],
    press: true,
    does: (r, e) => r.goStop(e instanceof KeyboardEvent && e.key === 'Home' ? 0 : r.view.stops.length - 1),
  }),
  cmd('show.stop', 'common-stop-presenting', { at: 'show', icon: UI.close, keys: 'Escape', where: ['keys-only'], when: showing, does: (r) => r.endPresenting() }),
  cmd('pin.nudge', 'common-nudge-shapes-in-hand', {
    at: 'pin',
    keys: 'ArrowLeft / ArrowRight / ArrowUp / ArrowDown / Shift+ArrowLeft / Shift+ArrowRight / Shift+ArrowUp / Shift+ArrowDown',
    when: (r) => r.pinAt >= 0,
    where: ['keys-only'],
    press: true,
    does: (r, e) => e instanceof KeyboardEvent && r.nudgePin(e),
  }),
  cmd('pin.delete', 'common-delete', { at: 'pin', keys: 'Delete / Backspace', when: (r) => r.pinAt >= 0, where: ['keys-only'], does: (r) => r.deleteStops([r.pinAt]) }),
  cmd('pin.out', 'common-step-out-close-collapse-let', { at: 'pin', keys: 'Escape', when: (r) => r.pinAt >= 0, where: ['keys-only'], does: (r) => r.leavePin() }),
];
export const AT = (at: string) => TRIP.filter((c) => c.at === at);

export default register(TRIP) as Command<R>[];
