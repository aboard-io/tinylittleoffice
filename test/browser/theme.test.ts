// The theme select sets data-theme on <html>, and "auto" follows the device. It is stored on the device even with Save
// in browser off, as the size is (kit/core/store.ts).
import { test, expect, afterEach } from 'vitest';
import { setTheme, theme, applyTheme } from '../../src/kit/ui/theme.ts';
import { mount, until } from './helpers.ts';

// All test files share this origin's localStorage, so remove the theme afterwards.
afterEach(() => setTheme('auto'));

test('the Theme select in the drawer switches data-theme', async () => {
  setTheme('auto');
  const shell = await mount('');
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => shell.querySelector<HTMLDialogElement>('dialog.to-drawer')!.open);
  const select = [...shell.querySelectorAll<HTMLSelectElement>('.to-drawer select')].find((s) => [...s.options].some((o) => o.value === 'dark'))!;
  expect([...select.options].map((o) => o.textContent)).toEqual(['Match device', 'Light', 'Dark']);
  select.value = 'dark';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(theme()).toBe('dark');
  // With Save in browser off it is still stored, so that the next link opens dark too.
  expect(localStorage.getItem('to-theme')).toBe('dark');
  select.value = 'light';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(document.documentElement.dataset.theme).toBe('light');
  setTheme('auto');
  applyTheme();
  expect(document.documentElement.dataset.theme).toBe(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  // Back to the device's theme: nothing is stored.
  expect(localStorage.getItem('to-theme')).toBeNull();
});
