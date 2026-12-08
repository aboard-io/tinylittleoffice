/**
 * The Graph Sketcher's commands (kit/core/commands.ts), its editor the context, and the tables they are made from. The
 * bar: the tools with their letters (Select, Point, Line, Curve, Draw by hand, Fill, Text, as GraphSketcher's tool
 * palette has them), Colour ▾, Style ▾ (what the marks in hand can show: a marker, a size, a weight, straight or
 * curved, a dash, arrows, a line's points, a fit's equation, where a label sits), Axes ▾ (the titles and ranges,
 * Scale to Fit, logarithmic, the grid, the axes through zero, snapping), Plot Data, Best-Fit Line, Arrange ▾, and
 * Undo and Redo. The canvas's keys (docs/editing.md): the letters pick tools; Enter finishes a line or edits a label;
 * Escape steps out; Backspace takes back a line's last point while drawing it, else deletes; Mod+A, Mod+D; the arrows
 * nudge (Shift further).
 */
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Axis3d,
  Brush,
  ChartLine,
  ChartScatter,
  ClipboardPaste,
  Copy,
  Grid3x3,
  Layers,
  Magnet,
  Maximize,
  Minus,
  MousePointer2,
  PaintBucket,
  Palette,
  Scissors,
  SlidersHorizontal,
  Spline,
  Tag,
  Trash2,
  TrendingUp,
  Type,
  Dot,
} from 'lucide';
import { register, type Command, commandsOf } from '../../kit/core/commands.ts';
import { t } from '../../kit/core/i18n.ts';
import { UI } from '../../kit/draw/icons.ts';
import { COLORS, MARKERS, type Arrow, type Color, type Dash, type Mark, type Marker, type Place } from './model.ts';
import type { ToGraphEditor } from './editor.ts';

type G = ToGraphEditor;
const cmd = commandsOf<G>('graph');
type Icon = Command['icon'];

export type Tool = 'select' | 'point' | 'line' | 'curve' | 'draw' | 'fill' | 'text';
/** The tools in the bar, a letter each. */
export const TOOLS: { id: Tool; name: string; hint: string; icon: Icon; key: string }[] = [
  { id: 'select', name: 'graph-select', hint: 'graph-select-hint', icon: MousePointer2, key: 'V' },
  { id: 'point', name: 'graph-point', hint: 'graph-point-hint', icon: Dot, key: 'P' },
  { id: 'line', name: 'graph-line', hint: 'graph-line-hint', icon: Minus, key: 'L' },
  { id: 'curve', name: 'graph-curve', hint: 'graph-curve-hint', icon: Spline, key: 'C' },
  { id: 'draw', name: 'graph-draw', hint: 'graph-draw-hint', icon: Brush, key: 'D' },
  { id: 'fill', name: 'graph-fill', hint: 'graph-fill-hint', icon: PaintBucket, key: 'F' },
  { id: 'text', name: 'common-text', hint: 'graph-text-hint', icon: Type, key: 'T' },
];

const INKS: { c: Color | ''; name: string; hex: string }[] = [
  { c: '', name: 'common-black', hex: '#18181b' },
  { c: 'red', name: 'common-red', hex: COLORS.red },
  { c: 'orange', name: 'common-orange', hex: COLORS.orange },
  { c: 'green', name: 'common-green', hex: COLORS.green },
  { c: 'blue', name: 'common-blue', hex: COLORS.blue },
  { c: 'purple', name: 'common-purple', hex: COLORS.purple },
];
const MARKER_NAMES: Record<Marker, string> = {
  dot: 'graph-marker-dot',
  ring: 'graph-marker-ring',
  square: 'graph-marker-square',
  triangle: 'graph-marker-triangle',
  diamond: 'graph-marker-diamond',
  x: 'graph-marker-x',
  plus: 'graph-marker-plus',
  star: 'graph-marker-star',
};

const has = (g: G) => g.chosen.length > 0;
const kinds = (g: G) => g.chosen.map((i) => g.view.marks[i]?.k);
/** Some mark in hand is one of these kinds. */
const any =
  (...ks: Mark['k'][]) =>
  (g: G) =>
    kinds(g).some((k) => k && ks.includes(k));
const lines = any('line', 'fit');
/** What the marks in hand that can show it all show (a menu's check). */
const all = (g: G, ok: (m: Mark) => boolean, of: (m: Mark) => boolean = () => true) => {
  const ms = g.chosen.map((i) => g.view.marks[i]).filter((m) => m && of(m));
  return ms.length > 0 && ms.every(ok);
};

const COLOR: Command<G>[] = INKS.map((ink) =>
  cmd(`color.${ink.c || 'ink'}`, ink.name, {
    data: true,
    swatch: () => ink.hex,
    where: ['menu:color'],
    disabled: (g) => !has(g),
    pressed: (g) => all(g, (m) => (m.color ?? '') === ink.c),
    does: (g) => g.restyle({ color: (ink.c || undefined) as Color | undefined }),
  }),
);

const lineOf = (m: Mark) => m.k === 'line' || m.k === 'fit';
const STYLE: Command<G>[] = [
  ...MARKERS.map((mk) =>
    cmd(`marker.${mk}`, MARKER_NAMES[mk], {
      heading: 'graph-markers',
      where: ['menu:style'],
      when: (g) =>
        any('point')(g) ||
        all(
          g,
          (m) => !!m.dots,
          (m) => m.k === 'line',
        ),
      pressed: (g) =>
        all(
          g,
          (m) => (m.marker ?? 'dot') === mk,
          (m) => m.k === 'point' || !!m.dots,
        ),
      does: (g) => g.restyle({ marker: mk === 'dot' ? undefined : mk }),
    }),
  ),
  ...(['small', '', 'large'] as const).map((z) =>
    cmd(`size.${z || 'medium'}`, z === 'small' ? 'graph-small' : z === 'large' ? 'graph-large' : 'graph-medium', {
      heading: 'graph-size',
      where: ['menu:style'],
      when: any('point', 'text'),
      pressed: (g) =>
        all(
          g,
          (m) => (m.size ?? '') === z,
          (m) => m.k === 'point' || m.k === 'text',
        ),
      does: (g) => g.restyle({ size: z || undefined }),
    }),
  ),
  ...(['thin', '', 'thick'] as const).map((w) =>
    cmd(`weight.${w || 'regular'}`, w === 'thin' ? 'graph-thin' : w === 'thick' ? 'graph-thick' : 'graph-regular', {
      heading: 'graph-weight',
      where: ['menu:style'],
      when: lines,
      pressed: (g) => all(g, (m) => (m.weight ?? '') === w, lineOf),
      does: (g) => g.restyle({ weight: w || undefined }),
    }),
  ),
  cmd('straight', 'graph-straight', {
    heading: 'graph-line-style',
    icon: Minus,
    where: ['menu:style'],
    when: any('line'),
    pressed: (g) =>
      all(
        g,
        (m) => !m.curve,
        (m) => m.k === 'line',
      ),
    does: (g) => g.restyle({ curve: undefined }),
  }),
  cmd('curved', 'graph-curved', {
    heading: 'graph-line-style',
    icon: Spline,
    where: ['menu:style'],
    when: any('line'),
    pressed: (g) =>
      all(
        g,
        (m) => !!m.curve,
        (m) => m.k === 'line',
      ),
    does: (g) => g.restyle({ curve: true }),
  }),
  ...(['', 'dashed', 'dotted'] as const).map((d) =>
    cmd(`dash.${d || 'solid'}`, d === 'dashed' ? 'graph-dashed' : d === 'dotted' ? 'graph-dotted' : 'graph-solid', {
      heading: 'graph-line-style',
      where: ['menu:style'],
      when: lines,
      pressed: (g) => all(g, (m) => (m.dash ?? '') === d, lineOf),
      does: (g) => g.restyle({ dash: (d || undefined) as Dash | undefined }),
    }),
  ),
  ...(
    [
      ['', 'graph-no-arrows'],
      ['->', 'graph-arrow-at-end'],
      ['<-', 'graph-arrow-at-start'],
      ['<->', 'graph-arrows-at-both-ends'],
    ] as const
  ).map(([a, name]) =>
    cmd(`arrow.${a === '->' ? 'end' : a === '<-' ? 'start' : a === '<->' ? 'both' : 'none'}`, name, {
      heading: 'graph-arrows',
      where: ['menu:style'],
      when: any('line'),
      pressed: (g) =>
        all(
          g,
          (m) => (m.arrow ?? '') === a,
          (m) => m.k === 'line',
        ),
      does: (g) => g.restyle({ arrow: (a || undefined) as Arrow | undefined }),
    }),
  ),
  cmd('dots', 'graph-show-points-on-line', {
    heading: 'graph-more',
    where: ['menu:style'],
    when: any('line'),
    pressed: (g) =>
      all(
        g,
        (m) => !!m.dots,
        (m) => m.k === 'line',
      ),
    does: (g) =>
      g.restyle({
        dots: all(
          g,
          (m) => !!m.dots,
          (m) => m.k === 'line',
        )
          ? undefined
          : true,
      }),
  }),
  cmd('equation', 'graph-show-equation', {
    heading: 'graph-more',
    where: ['menu:style'],
    when: any('fit'),
    pressed: (g) =>
      all(
        g,
        (m) => !!m.equation,
        (m) => m.k === 'fit',
      ),
    does: (g) =>
      g.restyle({
        equation: all(
          g,
          (m) => !!m.equation,
          (m) => m.k === 'fit',
        )
          ? undefined
          : true,
      }),
  }),
  ...(
    [
      ['', 'graph-label-right'],
      ['above', 'graph-label-above'],
      ['below', 'graph-label-below'],
      ['left', 'graph-label-left'],
    ] as const
  ).map(([p, name]) =>
    cmd(`place.${p || 'right'}`, name, {
      heading: 'graph-label',
      where: ['menu:style'],
      when: any('point'),
      pressed: (g) =>
        all(
          g,
          (m) => (m.place ?? '') === p,
          (m) => m.k === 'point',
        ),
      does: (g) => g.restyle({ place: (p || undefined) as Place | undefined }),
    }),
  ),
];

const AXES: Command<G>[] = [
  cmd('axes.edit', 'graph-axes-and-titles', { icon: SlidersHorizontal, where: ['menu:axes'], takesFocus: true, does: (g) => g.openAxes() }),
  cmd('axes.fit', 'graph-scale-to-fit', { icon: Maximize, hint: 'graph-scale-to-fit-hint', where: ['menu:axes'], disabled: (g) => !g.view.marks.length, does: (g) => g.scaleToFit() }),
  cmd('axes.logx', 'graph-log-x', { heading: 'graph-scale', where: ['menu:axes'], pressed: (g) => g.view.x.log, does: (g) => g.toggleLog('x') }),
  cmd('axes.logy', 'graph-log-y', { heading: 'graph-scale', where: ['menu:axes'], pressed: (g) => g.view.y.log, does: (g) => g.toggleLog('y') }),
  cmd('axes.grid', 'graph-grid', { icon: Grid3x3, heading: 'graph-show', where: ['menu:axes'], pressed: (g) => g.view.grid, does: (g) => g.setAxesHead('grid', g.view.grid ? undefined : 'yes') }),
  cmd('axes.origin', 'graph-axes-through-zero', {
    heading: 'graph-show',
    where: ['menu:axes'],
    pressed: (g) => g.view.axes === 'origin',
    does: (g) => g.setAxesHead('axes', g.view.axes === 'origin' ? undefined : 'origin'),
  }),
  cmd('axes.hide', 'graph-hide-axes', {
    heading: 'graph-show',
    where: ['menu:axes'],
    pressed: (g) => g.view.axes === 'none',
    does: (g) => g.setAxesHead('axes', g.view.axes === 'none' ? undefined : 'none'),
  }),
  cmd('snap', 'graph-snap-to-grid', { icon: Magnet, heading: 'graph-show', where: ['menu:axes'], pressed: (g) => g.snap, does: (g) => (g.snap = !g.snap) }),
];

const ARRANGE: Command<G>[] = [
  cmd('duplicate', 'common-duplicate', { at: 'canvas', icon: Copy, keys: 'Mod+D', where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.duplicateSel() }),
  cmd('front', 'graph-bring-to-front', { icon: ArrowUpToLine, where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.reorder(true) }),
  cmd('back', 'graph-send-to-back', { icon: ArrowDownToLine, where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.reorder(false) }),
  cmd('copy', 'common-copy', { at: 'canvas', icon: UI.copy, keys: 'Mod+C', native: true, where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.copyOut(false) }),
  cmd('cut', 'common-cut', { at: 'canvas', icon: Scissors, keys: 'Mod+X', native: true, where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.copyOut(true) }),
  cmd('paste', 'common-paste', { at: 'canvas', icon: ClipboardPaste, keys: 'Mod+V', native: true, where: ['menu:arrange'], does: (g) => g.pasteIn() }),
  cmd('delete', 'common-delete', { at: 'canvas', icon: Trash2, keys: 'Delete / Backspace', where: ['menu:arrange'], disabled: (g) => !has(g), does: (g) => g.removeSel() }),
];

const TOOL_CMDS: Command<G>[] = TOOLS.map((x) =>
  cmd(`tool.${x.id}`, x.name, { at: 'canvas', icon: x.icon, hint: x.hint, keys: x.key, where: ['bar'], pressed: (g) => g.tool === x.id, does: (g) => g.pickTool(x.id) }),
);

/** The canvas's own keys: a line being drawn, a step out, every mark, the nudge. */
const KEYS: Command<G>[] = [
  cmd('pen.done', 'common-done', { at: 'canvas', keys: 'Enter', where: ['keys-only'], when: (g) => g.pen.length > 0, does: (g) => g.finishPen() }),
  cmd('pen.back', 'graph-take-back-point', { at: 'canvas', keys: 'Backspace', where: ['keys-only'], when: (g) => g.pen.length > 0, does: (g) => g.penBack() }),
  cmd('words', 'common-edit-words', { at: 'canvas', icon: Tag, keys: 'Enter', where: ['keys-only'], when: (g) => g.chosen.length === 1, does: (g) => g.openWords() }),
  cmd('out', 'common-step-out-close-collapse-let', { at: 'canvas', keys: 'Escape', where: ['keys-only'], does: (g) => g.stepOut() }),
  cmd('all', 'common-select-all-words-of-box', { at: 'canvas', keys: 'Mod+A', where: ['keys-only'], does: (g) => g.chooseAll() }),
  cmd('nudge', 'common-nudge-shapes-in-hand', {
    at: 'canvas',
    keys: ['', 'Shift+'].map((m) => ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((k) => m + k).join(' / ')).join(' / '),
    where: ['keys-only'],
    when: has,
    does: (g, e) => e instanceof KeyboardEvent && g.nudgeKey(e),
  }),
];

const GRAPH: Command<G>[] = [
  ...TOOL_CMDS,
  cmd('color', 'graph-color', { icon: Palette, menu: 'color', where: ['bar'], takesFocus: true, does: () => undefined }),
  ...COLOR,
  cmd('style', 'graph-style', { icon: ChartLine, menu: 'style', where: ['bar'], takesFocus: true, disabled: (g) => !has(g), does: () => undefined }),
  ...STYLE,
  cmd('axes', 'graph-axes', { icon: Axis3d, menu: 'axes', where: ['bar'], document: true, takesFocus: true, does: () => undefined }),
  ...AXES,
  cmd('plot', 'graph-plot-data', { icon: ChartScatter, hint: 'graph-plot-data-hint', where: ['bar'], document: true, takesFocus: true, does: (g) => g.openPlot() }),
  cmd('fit', 'graph-best-fit-line', { icon: TrendingUp, hint: 'graph-best-fit-line-hint', where: ['bar'], disabled: (g) => !g.canFit, does: (g) => g.fitSel() }),
  cmd('arrange', 'graph-arrange', { icon: Layers, menu: 'arrange', where: ['bar'], takesFocus: true, does: () => undefined }),
  ...ARRANGE,
  ...KEYS,
];
/** Every key the canvas answers. */
export const CANVAS_KEYS = [...KEYS, ...TOOL_CMDS, ...ARRANGE].filter((c) => c.keys);

export const own = (id: string): Command<G> => GRAPH.find((c) => c.id === `graph.${id}`)!;
export const label = (id: string) => t(id);

export default register(GRAPH) as Command<G>[];
