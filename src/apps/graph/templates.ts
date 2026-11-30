/**
 * The Graph Sketcher's templates: Blank is the app's own page (empty axes); these are the rest, each a graph a person
 * might sketch for a class, a report or a talk, canonical as the kernel writes it so each round-trips byte for byte
 * (the corpus test holds every one). What each is for: templates.md.
 */
import type { Template } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';

const SUPPLY = `---
title: Supply and demand
x: Quantity
y: Price
x-range: 0 10
y-range: 0 10
---
Kind | Points | Style | Label
--- | --- | --- | ---
fill | 0,9 0,5 5,5 | green | Consumer surplus
fill | 0,1 0,5 5,5 | blue | Producer surplus
line | 0,9 5,5 10,1 | green thick | Demand
line | 0,1 5,5 10,9 | blue thick | Supply
line | 0,5 5,5 5,0 | dotted |
point | 5,5 | large above | Equilibrium
`;

const SCATTER = `---
title: Hours studied and test scores
x: Hours studied
y: Score
x-range: 0 10
y-range: 40 100
grid: yes
---
Kind | Points | Style | Label
--- | --- | --- | ---
point | 1,52 2,58 2.5,55 3,64 4,62 4.5,70 5,68 6,75 6.5,73 7,82 8,80 9,88 | blue | Students
fit | 1,52 2,58 2.5,55 3,64 4,62 4.5,70 5,68 6,75 6.5,73 7,82 8,80 9,88 | blue dashed equation |
`;

const GROWTH = `---
title: Doubling every year
x: Year
y: Users
x-range: 0 10
y-range: 10 10000000
y-scale: log
grid: yes
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 0,100 1,200 2,400 3,800 4,1600 5,3200 6,6400 7,12800 8,25600 9,51200 10,102400 | orange dots | Doubling
line | 0,100 2,1000 4,10000 6,100000 8,1000000 | purple dashed | Ten times every two years
text | 6.5,60 |  | Steady growth is a straight line
`;

const COOLING = `---
title: A cup of coffee cooling
x: Minutes
y: Temperature (°C)
x-range: 0 60
y-range: 0 100
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 0,90 5,75 10,63 20,47 30,38 45,31 60,28 | red thick curve | Coffee
line | 0,20 60,20 | dashed |
text | 50,15 |  | Room temperature
point | 10,63 | red ring above | Just right to drink
`;

const SALES = `---
title: Sales by quarter
x: Quarter
y: Sales ($ thousands)
x-range: 0 9
y-range: 0 160
x-step: 1
grid: yes
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 1,62 2,78 3,74 4,96 5,104 6,121 7,118 8,142 | blue dots | This year
line | 1,55 2,60 3,68 4,71 5,80 6,84 7,90 8,95 | orange dotted dots | Last year
`;

const SINE = `---
title: A wave and its damping
x: Time (s)
y: Displacement (cm)
x-range: 0 12
y-range: -10 10
axes: origin
---
Kind | Points | Style | Label
--- | --- | --- | ---
line | 0,0 1,7.4 2,0 3,-5.5 4,0 5,4 6,0 7,-3 8,0 9,2.2 10,0 11,-1.6 12,0 | blue thick curve |
line | 0,10 3,5.5 6,3 9,1.65 12,0.9 | dashed curve |
text | 4.5,6.5 |  | The envelope
`;

const SKETCH = `---
title: Where the hike climbs
x: Distance (km)
y: Height (m)
x-range: 0 12
y-range: 0 1200
---
Kind | Points | Style | Label
--- | --- | --- | ---
fill | 0,0 0,200 2,350 4,700 6,1050 7,1100 9,800 12,300 12,0 | green |
line | 0,200 2,350 4,700 6,1050 7,1100 9,800 12,300 | green thick curve |
point | 7,1100 | star large above | Summit
text | 2.5,850 |  | The steep part
line | 2.6,780 4.3,720 | -> |
`;

export const templates = (): Template[] => [
  { id: 'supply', name: t('graph-supply-and-demand'), blurb: t('graph-supply-and-demand-blurb'), doc: SUPPLY },
  { id: 'scatter', name: t('graph-scatter-with-fit'), blurb: t('graph-scatter-with-fit-blurb'), doc: SCATTER },
  { id: 'sales', name: t('graph-sales-by-quarter'), blurb: t('graph-sales-by-quarter-blurb'), doc: SALES },
  { id: 'growth', name: t('graph-growth-on-log-axis'), blurb: t('graph-growth-on-log-axis-blurb'), doc: GROWTH },
  { id: 'cooling', name: t('graph-cooling-curve'), blurb: t('graph-cooling-curve-blurb'), doc: COOLING },
  { id: 'wave', name: t('graph-damped-wave'), blurb: t('graph-damped-wave-blurb'), doc: SINE },
  { id: 'hike', name: t('graph-hike-profile'), blurb: t('graph-hike-profile-blurb'), doc: SKETCH },
];
