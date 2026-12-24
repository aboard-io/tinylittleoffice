/**
 * Installing the site as an app. The browser's install prompt is held back for the menu's button. iPhone and iPad
 * have no prompt, so the menu shows how to do it by hand.
 */
let installer: (Event & { prompt(): Promise<unknown> }) | null = null;
const listeners = new Set<() => void>();
const changed = () => {
  for (const cb of listeners) cb();
};
/** Calls `cb` when the browser offers to install, or the offer is used. */
export function onInstall(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
if (typeof window !== 'undefined')
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installer = e as Event & { prompt(): Promise<unknown> };
    changed();
  });

/** Whether the browser offers to install the site (Chrome, Edge, Android) and it has not been used. */
export const canInstall = () => installer !== null;
/** Shows the browser's prompt. It works once. */
export async function install() {
  const p = installer;
  installer = null;
  changed();
  await p?.prompt();
}
/** Whether to show the way by hand: iPhone or iPad, and not already opened from the home screen. */
export function installByHand(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}
