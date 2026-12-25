// Taps a command in an app's bar by its id: its button, or More ▾ and then its item.
import type { Page } from '@playwright/test';

export async function tapBar(page: Page, id: string): Promise<void> {
  const cls = `.cmd-${id.replace(/\./g, '-')}`;
  const bar = page.locator('.to-editor to-bar').first();
  await bar.locator(cls).waitFor({ state: 'attached' });
  if (await bar.locator(`.to-more ${cls}`).count()) await bar.locator('.to-more > button').click();
  await bar.locator(`button${cls}, ${cls} > button`).click();
}
