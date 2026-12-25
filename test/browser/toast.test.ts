// toast(): a visible message, and the same text in a live region for screen readers.
import { test, expect } from 'vitest';
import { toast } from '../../src/kit/core/say.ts';
import '../../src/kit/ui/toast.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';
import '../../src/kit/ui/dialog.ts';
import { until } from './helpers.ts';
import '../../src/styles.css';

test('toast() shows its text, announces it, and then removes it', async () => {
  document.body.innerHTML = '<to-toast></to-toast>';
  const region = () => document.querySelector('[role=status]')!;
  const shown = () => document.querySelector('.to-toast')!;
  await until(() => !!region());
  expect(region().textContent).toBe('');
  toast('Link copied');
  await until(() => region().textContent === 'Link copied');
  expect(shown().classList.contains('shown')).toBe(true);
  expect(shown().textContent).toBe('Link copied');
  // The visible text is hidden from screen readers, so that it is not read twice.
  expect(shown().getAttribute('aria-hidden')).toBe('true');
  await until(() => region().textContent === '' && !shown().classList.contains('shown'), 4000);
});

test('with a modal open, a toast is announced inside it, also when repeated', async () => {
  document.body.innerHTML = '<to-toast></to-toast><to-dialog heading="Share"></to-dialog>';
  const d = document.querySelector<ToDialog>('to-dialog')!;
  await d.updateComplete;
  await d.show();
  toast('Link copied');
  const said = () => [...document.querySelectorAll('[role=status]')].find((s) => s.textContent === 'Link copied');
  await until(() => !!said());
  // The page outside a modal is inert, so the text goes to a region inside it.
  expect(said()!.closest('dialog:modal')).toBe(d.dialog);
  const region = said()!;
  expect(region.classList.contains('sr-only')).toBe(true);
  // For a repeated text the region is emptied first, so that a screen reader reads it again.
  const heard: string[] = [];
  const watch = new MutationObserver(() => heard.push(region.textContent ?? ''));
  watch.observe(region, { childList: true, characterData: true, subtree: true });
  toast('Link copied');
  await until(() => heard.length >= 2 && region.textContent === 'Link copied');
  watch.disconnect();
  expect(heard).toContain('');
  // The visible toast is the same as before.
  expect(document.querySelector('.to-toast.shown')!.textContent).toBe('Link copied');
  d.close();
  // With no dialog open the page's own region is used.
  toast('Downloaded');
  await until(() => document.querySelector('to-toast [role=status]')?.textContent === 'Downloaded');
  expect(d.querySelector('[role=status]')!.textContent).toBe('');
});

test('a toast from a dialog that closes at once is announced by the page', async () => {
  document.body.innerHTML = '<to-toast></to-toast><to-dialog heading="Leave"></to-dialog>';
  const d = document.querySelector<ToDialog>('to-dialog')!;
  await d.updateComplete;
  await d.show();
  toast('Saved is on');
  d.close();
  await until(() => document.querySelector('to-toast [role=status]')?.textContent === 'Saved is on');
  expect(d.querySelector('[role=status]')?.textContent ?? '').toBe('');
});

test('a long toast stays longer, and as long as a pointer is on it', async () => {
  document.body.innerHTML = '<to-toast></to-toast>';
  const region = () => document.querySelector<HTMLElement>('[role=status]')!;
  await until(() => !!region());
  const words = 'x'.repeat(100);
  toast(words);
  await until(() => region().textContent === words);
  await new Promise((r) => setTimeout(r, 5000));
  expect(region().textContent).toBe(words);
  // A pointer on it keeps it past its time, and it goes when the pointer leaves.
  const seen = document.querySelector<HTMLElement>('.to-toast')!;
  seen.dispatchEvent(new PointerEvent('pointerenter'));
  await new Promise((r) => setTimeout(r, 2800));
  expect(region().textContent).toBe(words);
  seen.dispatchEvent(new PointerEvent('pointerleave'));
  await until(() => region().textContent === '', 8000);
}, 20000);
