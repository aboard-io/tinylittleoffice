/**
 * Offline use. While Save in browser is on, the service worker (src/sw.ts) keeps the site's files so the site opens
 * without a network. Turning it off unregisters the worker and deletes its caches. The worker never sees a document:
 * a document is after the "#", which a request does not carry.
 */
import { keeping } from '../core/store.ts';

/** The prefix of the worker's cache names (src/sw.ts). */
const PREFIX = 'tlo-';

/** The worker is at the site's root, one folder above this code's (assets/). The address goes through a variable so the bundler does not try to bundle it. */
const here = import.meta.url;
const workerUrl = (): string => new URL('../sw.js', here).href;

/** Registers the worker, or removes it and its caches. Another project's worker on the same host (a mirror's, docs/mirror.md) stays. Never throws. */
export async function keepOffline(on: boolean): Promise<void> {
  const workers = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  try {
    if (on) {
      await workers?.register(workerUrl());
      return;
    }
    const scope = new URL('.', workerUrl()).href;
    for (const r of (await workers?.getRegistrations()) ?? []) if (r.scope === scope) await r.unregister();
    if (typeof caches !== 'undefined') for (const k of await caches.keys()) if (k.startsWith(PREFIX)) await caches.delete(k);
  } catch {
    // No worker is possible here (some private windows): the site works online only.
  }
}

/** Run at load: registers the worker under Saved, and removes any left over under Private. */
export const offlineAtLoad = (): Promise<void> => keepOffline(keeping());
