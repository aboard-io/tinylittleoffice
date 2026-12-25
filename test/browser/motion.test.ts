// An animation on a slide plays from the start when its slide is shown, and is paused at other times. With reduced
// motion it shows its final state (kit/draw/motion.ts). Tested in the exported slideshow page, in the deck editor's
// show, and on motion() itself.
import { afterEach, expect, test } from 'vitest';
import '../../src/styles.css';
import '../../src/kit/core/apps.ts';
import { appOf } from '../../src/kit/core/apps.ts';
import { deckToHtml } from '../../src/apps/deck/view.ts';
import '../../src/apps/deck/editor.ts';
import type { ToDeckEditor } from '../../src/apps/deck/editor.ts';
import { motion, restOf } from '../../src/kit/draw/motion.ts';
import { pageSvg } from '../../src/kit/draw/draw.ts';
import { tick, until } from './helpers.ts';

const LIFT =
  '---\nframes: 24\nfps: 8\n---\nKind | X | Y | W | H | Style | Label\n--- | --- | --- | --- | --- | --- | ---\nt | 4 | 20 | 20 | 4 | 04 | Lift off\ni | 8 | 36 | 8 | 8 | 0b | rocket\n\nShape | Keys\n--- | ---\n0 | 0,0,0,0,1,0; 23,0,-80,0,1,0,i\n1 | 0,0,0,0,1,0; 23,200,-200,80,1,-30,d\n';
const fence = '```anim\n' + LIFT + '```\n';
/** A deck of two slides, with the animation on the second. */
const DECK = `## Words first\n\n---\n\n## Then it moves\n\n${fence}`;

afterEach(() => {
  document.body.innerHTML = '';
});

/** Opens a generated page in a frame of this origin, so that the test can read its animation clocks. */
async function framed(html: string): Promise<Document> {
  const f = document.createElement('iframe');
  f.style.cssText = 'width:800px;height:600px';
  document.body.append(f);
  const loaded = new Promise((r) => f.addEventListener('load', r, { once: true }));
  f.srcdoc = html;
  await loaded;
  return f.contentDocument!;
}
/** The outermost <svg> with an animation in a node. */
const clockIn = (root: ParentNode) => [...root.querySelectorAll<SVGSVGElement>('svg:not(svg svg)')].find((s) => s.querySelector('animateTransform'))!;
/** The drawn offset of each moving shape, read from the layout and not from the clock. */
const drawnAt = (svg: SVGSVGElement) =>
  [...svg.querySelectorAll('animateTransform[type="translate"]')]
    .map((a) => {
      const list = (a.parentElement as unknown as SVGGraphicsElement).transform.animVal;
      return list.numberOfItems ? `${Math.round(list.getItem(0).matrix.e)},${Math.round(list.getItem(0).matrix.f)}` : '';
    })
    .join(' ');
/** Waits a few frames and checks that the shapes have moved. */
async function moves(svg: SVGSVGElement) {
  const was = drawnAt(svg);
  await until(() => drawnAt(svg) !== was);
}

test('in the exported slideshow an animation starts when its slide is shown', async () => {
  const doc = await framed(deckToHtml(DECK, 'Up'));
  const sections = doc.querySelectorAll('section');
  const svg = clockIn(sections[1]);
  expect(svg).toBeTruthy();
  expect(svg.animationsPaused()).toBe(true);
  await tick(300);
  const held = svg.getCurrentTime();
  await tick(200);
  expect(svg.getCurrentTime()).toBe(held);
  doc.getElementById('next')!.click();
  expect(sections[1].className).toContain('on');
  expect(svg.animationsPaused()).toBe(false);
  expect(svg.getCurrentTime()).toBeLessThan(0.1);
  await until(() => svg.getCurrentTime() > 0.2);
  await moves(svg);
  // Back on the first slide it is paused again.
  doc.getElementById('back')!.click();
  expect(svg.animationsPaused()).toBe(true);
});

test('in the slideshow with reduced motion, an animation is paused at its end', async () => {
  // Stubs the system setting that the page's script reads.
  const reduce = `<script>window.matchMedia=function(q){return{matches:q.indexOf('reduce')>=0,media:q};};</script>`;
  const doc = await framed(deckToHtml(DECK, 'Up').replace('<head>', `<head>${reduce}`));
  const svg = clockIn(doc.querySelectorAll('section')[1]);
  doc.getElementById('next')!.click();
  // The clock is set when the slide is drawn.
  await until(() => Math.abs(svg.getCurrentTime() - 23 / 8) < 0.005, 'the clock was never set on the slide');
  expect(svg.animationsPaused()).toBe(true);
  expect(svg.getCurrentTime()).toBeCloseTo(23 / 8, 2);
});

test("in the deck editor's show an animation starts with its slide", async () => {
  const main = document.createElement('main');
  document.body.append(main);
  const el = document.createElement('to-deck-editor') as ToDeckEditor;
  el.value = DECK;
  main.append(el);
  await el.updateComplete;
  // The thumbnails on the rail do not move.
  await until(() => el.querySelectorAll('.deck-thumb svg').length >= 2);
  expect([...el.querySelectorAll('.deck-thumb svg')].some((s) => s.innerHTML.includes('<animate'))).toBe(false);
  el.present();
  await el.updateComplete;
  el.querySelector<HTMLButtonElement>('.deck-show .ctl button[aria-label="Next"]')!.click();
  await el.updateComplete;
  const svg = clockIn(el.querySelector('.deck-show .frame')!);
  expect(svg).toBeTruthy();
  expect(svg.animationsPaused()).toBe(false);
  expect(svg.getCurrentTime()).toBeLessThan(0.1);
  await until(() => svg.getCurrentTime() > 0.2);
  await moves(svg);
});

test('motion() pauses, restarts from 0, and with reduced motion shows the end', async () => {
  const anim = appOf('anim')!;
  const box = document.createElement('div');
  box.innerHTML = pageSvg(anim.view(LIFT, { small: true })[0]);
  document.body.append(box);
  const svg = box.querySelector('svg')!;
  // 24 frames at 8 a second: one pass is 23/8 s.
  expect(restOf(svg)).toBeCloseTo(23 / 8, 2);
  motion(box, false);
  expect(svg.animationsPaused()).toBe(true);
  motion(box, true);
  expect(svg.animationsPaused()).toBe(false);
  expect(svg.getCurrentTime()).toBeLessThan(0.1);
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q })) as typeof window.matchMedia;
  try {
    motion(box, true);
    expect(svg.animationsPaused()).toBe(true);
    expect(svg.getCurrentTime()).toBeCloseTo(23 / 8, 2);
  } finally {
    window.matchMedia = real;
  }
});

test('print, PDF and PNG use a still image, and the web page does not', async () => {
  const { exportAs, printDoc } = await import('../../src/kit/file/exports.ts');
  const anim = appOf('anim')!;
  const asked: Record<string, boolean> = {};
  let ext = '';
  const def = { ...anim, exports: [], view: (doc: string, opts?: { still?: boolean }) => ((asked[ext] = !!opts?.still), anim.view(doc, opts)) };
  const w = window as Window & { showSaveFilePicker?: unknown };
  const had = w.showSaveFilePicker;
  w.showSaveFilePicker = async () => ({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) });
  try {
    const current = { doc: LIFT, ctx: { def, title: 'Up', link: location.href } };
    ext = 'print';
    await printDoc(current);
    for (ext of ['pdf', 'png', 'html']) await exportAs(ext, current);
  } finally {
    w.showSaveFilePicker = had;
    document.querySelector('.to-print')?.remove();
  }
  expect(asked).toEqual({ print: true, pdf: true, png: true, html: false });
});
