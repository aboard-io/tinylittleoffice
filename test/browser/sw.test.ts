// The offline copy of the site, which Save in browser controls (kit/share/offline.ts). With it off, no service worker
// is registered. Turned on, or on at load, the worker is registered at the site's root. Turned off, all registrations
// and the worker's caches are removed, and other caches stay. The worker API is stubbed, and the caches are real.
// e2e/offline.spec.ts tests the worker itself. This file runs alone (vitest.config.ts), because it changes Save in
// browser.
import { test, expect, afterEach, vi } from 'vitest';
import { mount, until } from './helpers.ts';
import { keeping, setKeeping } from '../../src/kit/core/store.ts';
import { offlineAtLoad } from '../../src/kit/share/offline.ts';

const real = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
afterEach(async () => {
  if (real) Object.defineProperty(navigator, 'serviceWorker', real);
  else delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  vi.restoreAllMocks();
  setKeeping(false);
  for (const k of await caches.keys()) await caches.delete(k);
});

/** A stub worker API that records registrations and unregistrations. */
function fakeWorkers() {
  const registrations: { scriptURL: string; unregister: () => Promise<boolean> }[] = [];
  const register = vi.fn(async (url: string | URL) => {
    const r = { scriptURL: String(url), unregister: vi.fn(async () => (registrations.splice(registrations.indexOf(r), 1), true)) };
    registrations.push(r);
    return r;
  });
  Object.defineProperty(navigator, 'serviceWorker', { value: { register, ready: new Promise(() => {}), controller: null, getRegistrations: async () => [...registrations] }, configurable: true });
  return { register, registrations };
}

/** The drawer's switches, with Save in browser first. */
async function switches(): Promise<HTMLInputElement[]> {
  const shell = await mount('#/v1/outline');
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => shell.querySelector<HTMLDialogElement>('dialog.to-drawer')!.open);
  return [...shell.querySelectorAll<HTMLInputElement>('.to-drawer input[role=switch]')];
}
const turn = (box: HTMLInputElement) => {
  box.checked = !box.checked;
  box.dispatchEvent(new Event('change', { bubbles: true }));
};

test('with Save in browser off no worker is registered, whatever else is turned on', async () => {
  const { register } = fakeWorkers();
  await offlineAtLoad();
  const [saved, ...others] = await switches();
  expect(saved.checked).toBe(false);
  for (const box of others) turn(box);
  await offlineAtLoad();
  expect(register).not.toHaveBeenCalled();
  expect(await navigator.serviceWorker.getRegistrations()).toEqual([]);
});

test('Save in browser registers the worker at the root, when turned on and at load', async () => {
  const { register } = fakeWorkers();
  const [saved] = await switches();
  turn(saved);
  await until(() => register.mock.calls.length === 1, 'the worker never registered');
  expect(keeping()).toBe(true);
  expect(String(register.mock.calls[0][0])).toMatch(/\/sw\.js$/);
  await offlineAtLoad();
  expect(register).toHaveBeenCalledTimes(2);
});

test('turning Save in browser off removes the worker and its caches only', async () => {
  const { registrations } = fakeWorkers();
  setKeeping(true);
  await offlineAtLoad();
  expect(registrations.length).toBe(1);
  await (await caches.open('tlo-0123456789ab')).put('/kept', new Response('kept'));
  await (await caches.open('someone-else')).put('/theirs', new Response('theirs'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const [saved] = await switches();
  expect(saved.checked).toBe(true);
  turn(saved);
  await until(() => registrations.length === 0, 'the worker was never unregistered');
  await expect.poll(() => caches.keys()).toEqual(['someone-else']);
  expect(keeping()).toBe(false);
});
