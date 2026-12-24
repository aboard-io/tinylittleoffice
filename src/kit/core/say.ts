/**
 * toast('Link copied') shows a message and announces it to a screen reader. It fires an event on the window, which
 * the page's <to-toast> (kit/ui/toast.ts) draws, so code without a page (src/api.ts) can call it. `action` adds a
 * button ("Moved to Won. Undo"); the event's `detail` is the words either way.
 */
export const TOAST = 'to-toast';
/** A toast's button: its label and what it does. */
export interface Action {
  label: string;
  does: () => void;
}
export function toast(message: string, opts?: { action?: Action }) {
  window.dispatchEvent(Object.assign(new CustomEvent(TOAST, { detail: message }), { action: opts?.action }));
}
