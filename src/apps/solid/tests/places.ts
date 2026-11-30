// Where the 3D Builder's keys are pressed from (test/browser/places.ts): the canvas, with nothing in hand and with a solid in hand.
import type { Places } from '../../../../test/browser/places.ts';

const canvas = (ed: { querySelector(s: string): Element | null }) => ed.querySelector('.solid-wrap');

export default {
  canvas: [
    { tpl: 'solid:desk', at: canvas },
    { tpl: 'solid:desk', set: (ed) => (ed.picked = [8]), at: canvas },
  ],
} satisfies Places;
