/**
 * The 3D Builder's commands (kit/core/commands.ts), its editor the context. The bar: Add ▾ (the solids, a letter
 * each), Color ▾, Size and place, View ▾ (turn the camera, look from above or the front, perspective, the floor,
 * spin), Arrange ▾ (duplicate, copy, cut, paste, delete), Undo and Redo. The canvas's keys: the letters add
 * solids (B box, S sphere, Y cylinder, C cone, P pyramid, W wedge, O torus); the arrows move what is in hand a step
 * of the grid across the floor (the way they point on screen), PageUp and PageDown raise and lower it; with Mod they
 * grow and shrink it; [ and ] turn it; Q and E turn the camera; Enter opens Size and place; Escape steps out.
 */
import { Box, Circle, ClipboardPaste, Cone, Copy, Cylinder, Eye, Grid3x3, Layers, Move3d, Palette, Pyramid, RefreshCw, RotateCcw, RotateCw, Scissors, Tag, Torus, Trash2, Triangle } from 'lucide';
import { register, type Command, commandsOf } from '../../kit/core/commands.ts';
import { UI } from '../../kit/draw/icons.ts';
import { COLORS, PLAIN, type Color, type ShapeKind } from './model.ts';
import type { ToSolidEditor } from './editor.ts';

type S = ToSolidEditor;
const cmd = commandsOf<S>('solid');
type Icon = Command['icon'];

/** The solids, a letter each. */
const SHAPE_KEYS: { k: ShapeKind; name: string; icon: Icon; key: string }[] = [
  { k: 'box', name: 'solid-shape-box-cap', icon: Box, key: 'B' },
  { k: 'sphere', name: 'solid-shape-sphere-cap', icon: Circle, key: 'S' },
  { k: 'cylinder', name: 'solid-shape-cylinder-cap', icon: Cylinder, key: 'Y' },
  { k: 'cone', name: 'solid-shape-cone-cap', icon: Cone, key: 'C' },
  { k: 'pyramid', name: 'solid-shape-pyramid-cap', icon: Pyramid, key: 'P' },
  { k: 'wedge', name: 'solid-shape-wedge-cap', icon: Triangle, key: 'W' },
  { k: 'torus', name: 'solid-shape-torus-cap', icon: Torus, key: 'O' },
];
const INKS: { c: Color | ''; name: string }[] = [
  { c: '', name: 'solid-color-plain' },
  { c: 'red', name: 'common-red' },
  { c: 'orange', name: 'common-orange' },
  { c: 'yellow', name: 'common-yellow' },
  { c: 'green', name: 'common-green' },
  { c: 'blue', name: 'common-blue' },
  { c: 'purple', name: 'common-purple' },
  { c: 'gray', name: 'solid-color-gray' },
  { c: 'white', name: 'solid-color-white' },
];

const has = (s: S) => s.chosen.length > 0;

const ADD: Command<S>[] = SHAPE_KEYS.map((x) => cmd(`add.${x.k}`, x.name, { at: 'canvas', icon: x.icon, keys: x.key, where: ['menu:add'], does: (s) => s.add(x.k) }));

const COLOR: Command<S>[] = INKS.map((ink) =>
  cmd(`color.${ink.c || 'plain'}`, ink.name, {
    data: true,
    swatch: () => (ink.c ? COLORS[ink.c] : PLAIN),
    where: ['menu:color'],
    disabled: (s) => !has(s),
    pressed: (s) => has(s) && s.chosen.every((i) => (s.view.solids[i].color ?? '') === ink.c),
    does: (s) => s.recolor((ink.c || undefined) as Color | undefined),
  }),
);

const VIEW: Command<S>[] = [
  cmd('view.left', 'solid-turn-view-left', { at: 'canvas', icon: RotateCcw, keys: 'Q', where: ['menu:view'], does: (s) => s.orbitBy(-45, 0) }),
  cmd('view.right', 'solid-turn-view-right', { at: 'canvas', icon: RotateCw, keys: 'E', where: ['menu:view'], does: (s) => s.orbitBy(45, 0) }),
  cmd('view.top', 'solid-look-from-above', { where: ['menu:view'], does: (s) => s.lookFrom(s.view.camera.az, 89) }),
  cmd('view.front', 'solid-look-from-front', { where: ['menu:view'], does: (s) => s.lookFrom(0, 0) }),
  cmd('view.reset', 'solid-reset-view', { where: ['menu:view'], does: (s) => s.lookFrom(35, 25) }),
  cmd('view.perspective', 'solid-perspective', {
    heading: 'solid-show',
    where: ['menu:view'],
    pressed: (s) => s.view.camera.perspective,
    does: (s) => s.setHeadKey('perspective', s.view.camera.perspective ? undefined : 'yes'),
  }),
  cmd('view.floor', 'solid-floor', { icon: Grid3x3, heading: 'solid-show', where: ['menu:view'], pressed: (s) => s.view.floor, does: (s) => s.setHeadKey('floor', s.view.floor ? 'no' : undefined) }),
  cmd('view.spin', 'solid-spin-when-presented', {
    icon: RefreshCw,
    heading: 'solid-show',
    where: ['menu:view'],
    pressed: (s) => s.view.spin,
    does: (s) => s.setHeadKey('spin', s.view.spin ? undefined : 'yes'),
  }),
];

const ARRANGE: Command<S>[] = [
  cmd('duplicate', 'common-duplicate', { at: 'canvas', icon: Copy, keys: 'Mod+D', where: ['menu:arrange'], disabled: (s) => !has(s), does: (s) => s.duplicateSel() }),
  cmd('copy', 'common-copy', { at: 'canvas', icon: UI.copy, keys: 'Mod+C', native: true, where: ['menu:arrange'], disabled: (s) => !has(s), does: (s) => s.copyOut(false) }),
  cmd('cut', 'common-cut', { at: 'canvas', icon: Scissors, keys: 'Mod+X', native: true, where: ['menu:arrange'], disabled: (s) => !has(s), does: (s) => s.copyOut(true) }),
  cmd('paste', 'common-paste', { at: 'canvas', icon: ClipboardPaste, keys: 'Mod+V', native: true, where: ['menu:arrange'], does: (s) => s.pasteIn() }),
  cmd('tag', 'solid-show-label', { icon: Tag, where: ['menu:arrange'], disabled: (s) => !has(s), pressed: (s) => has(s) && s.chosen.every((i) => !!s.view.solids[i].tag), does: (s) => s.toggleTag() }),
  cmd('delete', 'common-delete', { at: 'canvas', icon: Trash2, keys: 'Delete / Backspace', where: ['menu:arrange'], disabled: (s) => !has(s), does: (s) => s.removeSel() }),
];

const KEYS: Command<S>[] = [
  cmd('out', 'common-step-out-close-collapse-let', { at: 'canvas', keys: 'Escape', where: ['keys-only'], does: (s) => s.stepOut() }),
  cmd('all', 'common-select-all-words-of-box', { at: 'canvas', keys: 'Mod+A', where: ['keys-only'], does: (s) => s.chooseAll() }),
  cmd('move', 'solid-move-across-floor', {
    at: 'canvas',
    keys: 'ArrowLeft / ArrowRight / ArrowUp / ArrowDown / PageUp / PageDown',
    where: ['keys-only'],
    when: has,
    does: (s, e) => e instanceof KeyboardEvent && s.moveKey(e, false),
  }),
  cmd('grow', 'solid-grow-or-shrink', {
    at: 'canvas',
    keys: 'Mod+ArrowLeft / Mod+ArrowRight / Mod+ArrowUp / Mod+ArrowDown / Mod+PageUp / Mod+PageDown',
    where: ['keys-only'],
    when: has,
    does: (s, e) => e instanceof KeyboardEvent && s.moveKey(e, true),
  }),
  cmd('turn', 'solid-turn-solid', { at: 'canvas', keys: '[ / ]', where: ['keys-only'], when: has, does: (s, e) => s.turnBy(e instanceof KeyboardEvent && e.code === 'BracketLeft' ? -15 : 15) }),
];

const SOLID: Command<S>[] = [
  cmd('add', 'common-insert', { icon: UI.insert, menu: 'add', where: ['bar'], takesFocus: true, does: () => undefined }),
  ...ADD,
  cmd('color', 'solid-color', { icon: Palette, menu: 'color', where: ['bar'], takesFocus: true, does: () => undefined }),
  ...COLOR,
  cmd('place', 'solid-size-and-place', { at: 'canvas', icon: Move3d, keys: 'Enter', where: ['bar'], takesFocus: true, disabled: (s) => s.chosen.length !== 1, does: (s) => s.openPlace() }),
  cmd('view', 'solid-view', { icon: Eye, menu: 'view', where: ['bar'], document: true, takesFocus: true, does: () => undefined }),
  ...VIEW,
  cmd('arrange', 'solid-arrange', { icon: Layers, menu: 'arrange', where: ['bar'], takesFocus: true, does: () => undefined }),
  ...ARRANGE,
  ...KEYS,
];
export const CANVAS_KEYS = SOLID.filter((c) => c.keys);
export const own = (id: string): Command<S> => SOLID.find((c) => c.id === `solid.${id}`)!;

export default register(SOLID) as Command<S>[];
