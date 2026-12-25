// Helpers for tests with a shell on the page: mounting at a link, waiting, reading the link, opening the drawer,
// pinching and dropping files.
import '../../src/styles.css';
// Load the fonts before any test measures text, so that widths are IBM Plex's and not the fallback's.
import './fonts.ts';
import '../../src/kit/core/shell.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import { currentHash } from '../../src/kit/core/route.ts';
import type { ToPrivacy } from '../../src/kit/ui/privacy-dialog.ts';
import { applySize } from '../../src/kit/ui/zoom.ts';

// All tests run at the shell's normal zoom (BASE, 1.3, in kit/ui/zoom.ts), also when an editor is mounted without the
// shell. So a length on the screen is BASE times the stylesheet's.
applySize();

export async function mount(hash = ''): Promise<ToShell> {
  document.body.innerHTML = '';
  history.replaceState(null, '', location.pathname + hash);
  const shell = document.createElement('to-shell') as ToShell;
  document.body.append(shell);
  await shell.updateComplete;
  return shell;
}

/**
 * Flushes the shell and returns location.hash with the current document. The shell writes the link only after fifteen
 * seconds without typing (PAUSE in kit/core/shell.ts).
 */
export const link = (): string => currentHash();

import { until } from './wait.ts';
export { inBar, onInBar, settled, tapBar, tick, until } from './wait.ts';

/** Opens the drawer with the menu button and waits for a document's This document section. */
export async function openDrawerDoc(shell: HTMLElement): Promise<HTMLElement> {
  shell.querySelector<HTMLButtonElement>('.to-burger')!.click();
  await until(() => !!shell.querySelector('dialog.to-drawer[open] .to-drawer-doc'));
  return shell.querySelector<HTMLElement>('.to-drawer-doc')!;
}

/** Opens Share… from the drawer. */
export async function openShare(shell: HTMLElement): Promise<void> {
  (await openDrawerDoc(shell)).querySelector<HTMLButtonElement>('.to-drawer-share')!.click();
}

/** Presses two touch pointers at a and b, moves them to a2 and b2 in steps, and lifts them unless `hold` is set. */
export async function pinch(at: Element, a: [number, number], b: [number, number], a2: [number, number], b2: [number, number], hold = false) {
  const fire = (type: string, id: number, [x, y]: [number, number]) => {
    const target = type === 'pointerdown' ? at : (document.elementFromPoint(x, y) ?? document.body);
    target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true }));
  };
  fire('pointerdown', 11, a);
  fire('pointerdown', 12, b);
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const f = (p: [number, number], q: [number, number]): [number, number] => [p[0] + ((q[0] - p[0]) * i) / steps, p[1] + ((q[1] - p[1]) * i) / steps];
    fire('pointermove', 11, f(a, a2));
    fire('pointermove', 12, f(b, b2));
    await new Promise(requestAnimationFrame);
  }
  if (hold) return () => (fire('pointerup', 11, a2), fire('pointerup', 12, b2));
  fire('pointerup', 11, a2);
  fire('pointerup', 12, b2);
  return () => {};
}

/**
 * The text that the last toast gave to screen readers: the one live region with text, in the open dialog or on the page
 * (kit/ui/toast.ts).
 */
export const said = () => [...document.querySelectorAll('.to-said')].map((r) => r.textContent ?? '').find(Boolean) ?? '';

/** Draws and opens the Privacy dialog alone, as on a page with no document. */
export async function privacyAlone(): Promise<ToPrivacy> {
  const privacy = document.body.appendChild(document.createElement('to-privacy') as ToPrivacy);
  await privacy.updateComplete;
  await privacy.show();
  return privacy;
}

/** Drops a file on the page (kit/file/open.ts). */
export function dropFile(file: File) {
  const dt = new DataTransfer();
  dt.items.add(file);
  window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}
