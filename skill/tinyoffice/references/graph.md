# graph: a graph sketched or plotted

A table `Kind | Points | Style | Label`, a row per mark, every place in the graph's own numbers. Kinds: `point` (one or more markers), `line` (through its points), `fill` (the area inside its points), `text` (its label, at its one point) and `fit` (the least-squares line through its points). Points are `x,y` pairs with spaces between: `1,9 5,5 9,1`. Style is words in any order: a color (`red orange green blue purple`), a marker (`ring square triangle diamond x plus star`), `small`/`large`, `thin`/`thick`, `curve`, `dashed`/`dotted`, an arrow (`->`, `<-`, `<->`), `dots` (a line's points marked), `equation` (a fit's equation shown), and where a point's label sits (`above`, `below`, `left`). The head: `x:` and `y:` the axes' titles, `x-range: 0 10` and `y-range:` (absent, the axes fit the marks), `x-scale: log` or `y-scale: log`, `x-step:` and `y-step:` the ticks' spacing, `grid: yes`, `axes: origin` to cross at zero, `alt:` what it shows. Points at the same place are one point: they move together.

Supply and demand:

```
---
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
```

As a link: <https://tinylittleoffice.com/graph/#doc=---%0Atitle%3A+Supply+and+demand%0Ax%3A+Quantity%0Ay%3A+Price%0Ax-range%3A+0+10%0Ay-range%3A+0+10%0A---%0AKind+%7C+Points+%7C+Style+%7C+Label%0A---+%7C+---+%7C+---+%7C+---%0Afill+%7C+0%2C9+0%2C5+5%2C5+%7C+green+%7C+Consumer+surplus%0Afill+%7C+0%2C1+0%2C5+5%2C5+%7C+blue+%7C+Producer+surplus%0Aline+%7C+0%2C9+5%2C5+10%2C1+%7C+green+thick+%7C+Demand%0Aline+%7C+0%2C1+5%2C5+10%2C9+%7C+blue+thick+%7C+Supply%0Aline+%7C+0%2C5+5%2C5+5%2C0+%7C+dotted+%7C%0Apoint+%7C+5%2C5+%7C+large+above+%7C+Equilibrium>

Scatter with a best-fit line:

```
---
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
```

As a link: <https://tinylittleoffice.com/graph/#doc=---%0Atitle%3A+Hours+studied+and+test+scores%0Ax%3A+Hours+studied%0Ay%3A+Score%0Ax-range%3A+0+10%0Ay-range%3A+40+100%0Agrid%3A+yes%0A---%0AKind+%7C+Points+%7C+Style+%7C+Label%0A---+%7C+---+%7C+---+%7C+---%0Apoint+%7C+1%2C52+2%2C58+2.5%2C55+3%2C64+4%2C62+4.5%2C70+5%2C68+6%2C75+6.5%2C73+7%2C82+8%2C80+9%2C88+%7C+blue+%7C+Students%0Afit+%7C+1%2C52+2%2C58+2.5%2C55+3%2C64+4%2C62+4.5%2C70+5%2C68+6%2C75+6.5%2C73+7%2C82+8%2C80+9%2C88+%7C+blue+dashed+equation+%7C>

Templates: Supply and demand, Scatter with a best-fit line, Sales by quarter, Growth on a log axis, Cooling curve, Damped wave, Hike profile. Its own files: `.svg`, `.csv`.
