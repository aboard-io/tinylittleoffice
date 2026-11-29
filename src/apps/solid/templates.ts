/**
 * The 3D Builder's templates: Blank is the app's own page (an empty floor); these are the rest, each a model a person
 * might build, print or put on a slide, canonical as the kernel writes it so each round-trips byte for byte (the
 * corpus test holds every one). What each is for: templates.md.
 */
import type { Template } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';

const DESK = `---
title: A desk with a lamp
grid: 0.5
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0.72 | 1.6,0.8,0.04 |  | orange | Top
box | -0.75,-0.35,0 | 0.05,0.05,0.72 |  | gray | Leg
box | 0.75,-0.35,0 | 0.05,0.05,0.72 |  | gray | Leg
box | -0.75,0.35,0 | 0.05,0.05,0.72 |  | gray | Leg
box | 0.75,0.35,0 | 0.05,0.05,0.72 |  | gray | Leg
cylinder | 0.55,0.2,0.76 | 0.18,0.18,0.03 |  | gray | Lamp base
cylinder | 0.55,0.2,0.79 | 0.03,0.03,0.4 |  | gray | Lamp stem
cone | 0.55,0.2,1.1 | 0.3,0.3,0.25 |  | yellow tag | Lamp
cylinder | -0.45,0.1,0.76 | 0.1,0.1,0.12 |  | blue tag | Mug
box | -0.05,-0.1,0.76 | 0.5,0.35,0.02 | 10 | white tag | Notebook
`;

const SNOWMAN = `---
title: A snowman
view: 20 15
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
sphere | 0,0,0 | 1,1,1 |  | white | Base
sphere | 0,0,0.85 | 0.75,0.75,0.75 |  | white | Middle
sphere | 0,0,1.5 | 0.5,0.5,0.5 |  | white | Head
cone | 0,-0.38,1.68 | 0.08,0.08,0.3 | 90,0,0 | orange | Nose
sphere | -0.1,-0.22,1.83 | 0.06,0.06,0.06 |  | gray | Eye
sphere | 0.1,-0.22,1.83 | 0.06,0.06,0.06 |  | gray | Eye
cylinder | 0,0,1.95 | 0.5,0.5,0.04 |  | purple | Hat brim
cylinder | 0,0,1.99 | 0.32,0.32,0.3 |  | purple | Hat
torus | 0,0,1.38 | 0.62,0.62,0.12 |  | red | Scarf
`;

const WATER = `---
title: A water molecule
floor: no
view: 0 10
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
sphere | 0,0,0.5 | 1,1,1 |  | red tag | O
sphere | -0.59,0,0.24 | 0.6,0.6,0.6 |  | white tag | H
sphere | 0.59,0,0.24 | 0.6,0.6,0.6 |  | white tag | H
`;

const BRACKET = `---
title: A shelf bracket to print
grid: 10
view: 40 30
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0 | 60,20,5 |  | blue | Shelf arm
box | -27.5,0,5 | 5,20,55 |  | blue | Wall plate
wedge | -15,0,5 | 20,20,20 | 90 | blue | Brace
`;

const STAIRS = `---
title: Stairs to a landing
grid: 0.25
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0 | 1,0.25,0.18 |  | gray | Step 1
box | 0,0.25,0 | 1,0.25,0.36 |  | gray | Step 2
box | 0,0.5,0 | 1,0.25,0.54 |  | gray | Step 3
box | 0,0.75,0 | 1,0.25,0.72 |  | gray | Step 4
box | 0,1.25,0 | 1,0.75,0.9 |  | white | Landing
cylinder | 0.48,0,0.18 | 0.04,0.04,0.9 |  | orange | Post
cylinder | 0.48,1.6,0.9 | 0.04,0.04,0.9 |  | orange | Post
`;

const HOUSE = `---
title: A small house
view: 30 20
---
Shape | At | Size | Turn | Style | Label
--- | --- | --- | --- | --- | ---
box | 0,0,0 | 4,3,2.5 |  | white | Walls
pyramid | 0,0,2.5 | 4.6,3.6,1.6 |  | red | Roof
box | 0,-1.52,0 | 0.9,0.05,1.8 |  | orange | Door
box | -1.3,-1.52,1.1 | 0.8,0.05,0.7 |  | blue | Window
box | 1.3,-1.52,1.1 | 0.8,0.05,0.7 |  | blue | Window
box | 1.1,0.6,3 | 0.4,0.4,0.9 |  | gray | Chimney
cone | -3,-1,0 | 1,1,2.2 |  | green | Tree
cylinder | -3,-1,0 | 0.2,0.2,0.4 |  | orange | Trunk
`;

export const templates = (): Template[] => [
  { id: 'desk', name: t('solid-tpl-desk'), blurb: t('solid-tpl-desk-blurb'), doc: DESK },
  { id: 'house', name: t('solid-tpl-house'), blurb: t('solid-tpl-house-blurb'), doc: HOUSE },
  { id: 'snowman', name: t('solid-tpl-snowman'), blurb: t('solid-tpl-snowman-blurb'), doc: SNOWMAN },
  { id: 'stairs', name: t('solid-tpl-stairs'), blurb: t('solid-tpl-stairs-blurb'), doc: STAIRS },
  { id: 'bracket', name: t('solid-tpl-bracket'), blurb: t('solid-tpl-bracket-blurb'), doc: BRACKET },
  { id: 'water', name: t('solid-tpl-water'), blurb: t('solid-tpl-water-blurb'), doc: WATER },
];
