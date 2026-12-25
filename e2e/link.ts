import type { Page } from '@playwright/test';

/**
 * The page's address with the current document: flushes the shell (flushLink in kit/core/shell.ts), then returns the
 * URL. The shell writes the link only fifteen seconds after typing stops, or when something reads it, so use this and
 * do not wait for the pause.
 */
export const link = (page: Page): Promise<string> =>
  page.evaluate(() => {
    document.querySelector<HTMLElement & { flushLink?: () => void }>('to-shell')?.flushLink?.();
    return location.href;
  });
