// Waits, and taps on an app's bar, for any browser test.
import { cmdClass } from '../../src/kit/ui/bar.ts';
import type { ToMenu } from '../../src/kit/ui/menu.ts';

export const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Until `test()` holds, or a while has passed: a wait is a condition, never a time (test/lints.test.ts holds the tests
 * to it). `what` says what never came, for the failure: `until(() => ready(), 'the list never opened')`.
 */
export async function until(test: () => boolean, ms: number | string = 3000, what = 'never happened'): Promise<void> {
  const [limit, said] = typeof ms === 'string' ? [3000, ms] : [ms, what];
  const end = Date.now() + limit;
  while (!test()) {
    if (Date.now() > end) throw new Error(said);
    await tick(20);
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
/**
 * The page at rest, for a test about to measure it: the fonts in, every transition and animation that ends ended, and
 * a frame drawn after them. What a fixed pause before a measurement hoped for, said as the thing itself: under load a
 * pause is too short, and at rest it is time wasted.
 */
export async function settled(): Promise<void> {
  await document.fonts.ready;
  for (let i = 0; i < 50; i++) {
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
    if (!moving.length) break;
    await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
  }
  await frame();
  await frame();
}

/** A command's button in an app's bar, or its item under More ▾ (open or closed), or null. */
export function inBar(el: ParentNode, id: string): HTMLButtonElement | null {
  const at = el.querySelector<HTMLElement>(`to-bar .${cmdClass(id)}`);
  return at instanceof HTMLButtonElement || !at ? at : at.querySelector<HTMLButtonElement>(':scope > button');
}
/** Whether a bar command is on: pressed in the bar, checked under More. */
export const onInBar = (el: ParentNode, id: string): boolean => {
  const at = inBar(el, id)!;
  return (at.getAttribute('aria-pressed') ?? at.getAttribute('aria-checked')) === 'true';
};
const press = (b: HTMLElement) => (b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })), b.click());
/** Taps a bar command: its button, or More ▾ and then its item. A menu is left open. */
export async function tapBar(el: ParentNode, id: string): Promise<void> {
  await until(() => !!inBar(el, id), `no ${id} in the bar`);
  const at = inBar(el, id)!;
  const more = at.closest<ToMenu>('.to-more');
  if (more) {
    press(more.querySelector<HTMLElement>(':scope > button')!);
    await until(() => !!more.querySelector(':popover-open'), 'More never opened');
  }
  if (at.disabled) throw new Error(`${id} is off`);
  press(at);
  await more?.updateComplete;
}
