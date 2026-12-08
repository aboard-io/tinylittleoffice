// Where the Graph Sketcher's keys are pressed from (test/browser/places.ts): the canvas, with nothing in hand, a
// mark in hand, and a line being drawn.
import type { Places } from '../../../../test/browser/places.ts';

const canvas = (ed: { querySelector(s: string): Element | null }) => ed.querySelector('.graph-wrap');

export default {
  canvas: [
    { tpl: 'graph:supply', at: canvas },
    { tpl: 'graph:supply', set: (ed) => (ed.picked = [5]), at: canvas },
    {
      tpl: 'graph:supply',
      set: (ed) => (
        (ed.tool = 'line'),
        (ed.pen = [
          [1, 1],
          [2, 2],
        ])
      ),
      at: canvas,
    },
  ],
} satisfies Places;
