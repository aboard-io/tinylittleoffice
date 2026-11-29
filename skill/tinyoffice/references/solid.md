# solid: a model in 3D

A table `Shape | At | Size | Turn | Style | Label`, a row per solid. Shapes: `box`, `sphere`, `cylinder`, `cone`, `pyramid`, `wedge`, `torus`. At is `x,y,z` of the middle of the solid's bottom, z up (a solid on the floor has z 0; one on another has the other's top); Size is width, depth, height; Turn is degrees about the vertical (`45`), or `x,y,z`; Style is a color (`red orange yellow green blue purple gray white`), and `tag` to draw the solid's label over it. The head: `view: 35 25` (degrees round the model and above it), `perspective: yes`, `floor: no`, `grid: 0.5` (the floor's step and the snap), `spin: yes` (it turns when presented), `alt:`. The picture always fits.

A desk with a lamp:

```
---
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
```

As a link: <https://tinylittleoffice.com/solid/#doc=---%0Atitle%3A+A+desk+with+a+lamp%0Agrid%3A+0.5%0A---%0AShape+%7C+At+%7C+Size+%7C+Turn+%7C+Style+%7C+Label%0A---+%7C+---+%7C+---+%7C+---+%7C+---+%7C+---%0Abox+%7C+0%2C0%2C0.72+%7C+1.6%2C0.8%2C0.04+%7C++%7C+orange+%7C+Top%0Abox+%7C+-0.75%2C-0.35%2C0+%7C+0.05%2C0.05%2C0.72+%7C++%7C+gray+%7C+Leg%0Abox+%7C+0.75%2C-0.35%2C0+%7C+0.05%2C0.05%2C0.72+%7C++%7C+gray+%7C+Leg%0Abox+%7C+-0.75%2C0.35%2C0+%7C+0.05%2C0.05%2C0.72+%7C++%7C+gray+%7C+Leg%0Abox+%7C+0.75%2C0.35%2C0+%7C+0.05%2C0.05%2C0.72+%7C++%7C+gray+%7C+Leg%0Acylinder+%7C+0.55%2C0.2%2C0.76+%7C+0.18%2C0.18%2C0.03+%7C++%7C+gray+%7C+Lamp+base%0Acylinder+%7C+0.55%2C0.2%2C0.79+%7C+0.03%2C0.03%2C0.4+%7C++%7C+gray+%7C+Lamp+stem%0Acone+%7C+0.55%2C0.2%2C1.1+%7C+0.3%2C0.3%2C0.25+%7C++%7C+yellow+tag+%7C+Lamp%0Acylinder+%7C+-0.45%2C0.1%2C0.76+%7C+0.1%2C0.1%2C0.12+%7C++%7C+blue+tag+%7C+Mug%0Abox+%7C+-0.05%2C-0.1%2C0.76+%7C+0.5%2C0.35%2C0.02+%7C+10+%7C+white+tag+%7C+Notebook>

Templates: A desk with a lamp, A small house, A snowman, Stairs to a landing, A shelf bracket, A water molecule. Its own files: `.svg`, `.stl`, `.obj`.
