import type { Page } from '@playwright/test';

/**
 * Waits until the page can be measured: fonts loaded, finite transitions and animations ended, and two more frames
 * drawn (like `settled` in test/browser/helpers.ts). A fixed pause would be too short on a loaded machine and wasted
 * time on others.
 */
export const settled = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 50; i++) {
      const moving = document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
      if (!moving.length) break;
      await Promise.all(moving.map((a) => a.finished.catch(() => undefined)));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
