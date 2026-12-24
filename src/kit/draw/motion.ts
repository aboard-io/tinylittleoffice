/**
 * Starts and stops the animations in a page (the Animator's view, also when it is embedded in a slide or a text). The
 * animations are SMIL, so they play without a script. This restarts them when a slide is shown, pauses them when it
 * is hidden, and with "reduce motion" on holds each at its resting moment, where a play-once animation ends.
 *
 * It uses the clock of the outermost <svg> (setCurrentTime, pauseAnimations, unpauseAnimations), which also runs the
 * nested ones. Chromium does not play an animation that was under `display: none` when the page loaded until its
 * <svg> is inserted again, so a shown page's <svg> is first put back in its place.
 *
 * motion() is for the kit and the editors. MOTION_JS is the same function as a fixed text, for the pages that apps
 * make (a deck's slideshow), whose scripts are registered by their text (kit/draw/page.ts).
 */

/** The outermost <svg>s, which have the clocks. */
const OUTER = 'svg:not(svg svg)';
const ANIMATIONS = 'animate,animateTransform,animateMotion,set';

/** Whether the system asks for reduced motion. */
export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The resting moment of an <svg>'s animations, in seconds: where the longest one that ends does so. For one that repeats forever, the end of one round. */
export function restOf(svg: SVGSVGElement): number {
  let end = 0;
  for (const a of svg.querySelectorAll<SVGAnimationElement>(ANIMATIONS)) {
    let d = 0;
    try {
      d = a.getSimpleDuration();
    } catch {
      // An indefinite duration throws. It has no end to rest at.
    }
    const n = parseFloat(a.getAttribute('repeatCount') ?? '') || 1;
    if (Number.isFinite(d)) end = Math.max(end, d * n);
  }
  // Slightly before the end, so that a repeating animation shows its last moment and not its first.
  return Math.max(0, end - 0.001);
}

/** Starts the animations under `root` from the beginning (`on`), or rests them at their end with reduced motion. With `on` false, pauses them. */
export function motion(root: ParentNode, on: boolean): void {
  const still = on && reducedMotion();
  for (const svg of root.querySelectorAll<SVGSVGElement>(OUTER)) {
    if (!svg.pauseAnimations || !svg.querySelector(ANIMATIONS)) continue;
    if (!on) {
      svg.pauseAnimations();
      continue;
    }
    svg.parentNode?.insertBefore(svg, svg.nextSibling);
    if (still) (svg.setCurrentTime(restOf(svg)), svg.pauseAnimations());
    else (svg.setCurrentTime(0), svg.unpauseAnimations());
  }
}

/** motion() as a fixed text for a page's own script. It is ES5 and defines `motion(root, on)`. */
export const MOTION_JS = `function motion(root,on){
var still=on&&window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
[].forEach.call(root.querySelectorAll('${OUTER}'),function(s){if(!s.pauseAnimations||!s.querySelector('${ANIMATIONS}'))return;
if(!on){s.pauseAnimations();return;}
s.parentNode.insertBefore(s,s.nextSibling);
if(still){var e=0;[].forEach.call(s.querySelectorAll('${ANIMATIONS}'),function(a){var d=0;try{d=a.getSimpleDuration();}catch(x){}var n=parseFloat(a.getAttribute('repeatCount'))||1;if(isFinite(d))e=Math.max(e,d*n);});s.setCurrentTime(Math.max(0,e-0.001));s.pauseAnimations();return;}
s.setCurrentTime(0);s.unpauseAnimations();});}
`;
