// <to-dialog> (kit/ui/dialog.ts) returns the focus to where it was when it closes, also in cases the browser does not
// handle, such as a page in a frame.
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { html, render } from 'lit';
import { until } from './helpers.ts';
import '../../src/styles.css';
import '../../src/kit/ui/dialog.ts';
import '../../src/kit/ui/menu.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';

test('Escape returns the focus to the frame that had it', async () => {
  document.body.innerHTML = '';
  const host = document.body.appendChild(document.createElement('div'));
  render(html`<main class="to-main" tabindex="-1"><iframe srcdoc="<input>" title="A page"></iframe></main><to-dialog heading="Asked" .body=${html`<button>OK</button>`}></to-dialog>`, host);
  const frame = document.querySelector('iframe')!;
  await until(() => !!frame.contentDocument?.querySelector('input'));
  frame.contentDocument!.querySelector('input')!.focus();
  expect(document.activeElement).toBe(frame);
  const dialog = document.querySelector<ToDialog>('to-dialog')!;
  await dialog.show();
  await userEvent.keyboard('{Escape}');
  await until(() => !dialog.dialog.open);
  await until(() => document.activeElement !== document.body, 500).catch(() => undefined);
  expect(document.activeElement).toBe(frame);
});

test("opened over a menu, it returns the focus to the menu's button or the column", async () => {
  document.body.innerHTML = '';
  const host = document.body.appendChild(document.createElement('div'));
  render(
    html`<main class="to-main" tabindex="-1"><to-menu .label=${'Look'} .items=${[{ label: 'Amber', does() {} }]}></to-menu><button class="gone">Gone</button></main><to-dialog heading="Asked" .body=${html`<button>OK</button>`}></to-dialog>`,
    host,
  );
  const menu = document.querySelector<HTMLElement & { button: HTMLButtonElement; menu: HTMLElement }>('to-menu')!;
  await (menu as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  await userEvent.click(menu.button);
  await until(() => menu.menu.matches(':popover-open'));
  const dialog = document.querySelector<ToDialog>('to-dialog')!;
  await dialog.show();
  expect(menu.menu.matches(':popover-open')).toBe(false);
  await userEvent.keyboard('{Escape}');
  await until(() => !dialog.dialog.open);
  expect(document.activeElement).toBe(menu.button);
  // The element that had the focus is gone by the time it closes, so the column gets it.
  const gone = document.querySelector<HTMLButtonElement>('.gone')!;
  gone.focus();
  await dialog.show();
  gone.remove();
  await userEvent.keyboard('{Escape}');
  await until(() => !dialog.dialog.open);
  expect(document.activeElement).toBe(document.querySelector('main.to-main'));
});

test('a dialog taller than the window keeps its margins, and its body scrolls', async () => {
  for (const [w, h] of [
    [1280, 700],
    [1280, 1000],
    [800, 400],
  ]) {
    await page.viewport(w, h);
    document.body.innerHTML = '';
    const host = document.body.appendChild(document.createElement('div'));
    const rows = Array.from({ length: 80 }, (_, i) => html`<p>Row ${i}</p>`);
    render(html`<to-dialog heading="Long" .body=${html`${rows}<button class="last">Last</button>`}></to-dialog>`, host);
    const dialog = document.querySelector<ToDialog>('to-dialog')!;
    await dialog.show();
    await dialog.updateComplete;
    const inner = dialog.querySelector('.to-dialog-inner')!.getBoundingClientRect();
    const tall = `${w}×${h}`;
    expect(inner.bottom, tall).toBeLessThanOrEqual(innerHeight);
    expect(Math.abs(innerHeight - inner.bottom - inner.top), tall).toBeLessThanOrEqual(1);
    const last = dialog.querySelector<HTMLElement>('.last')!;
    last.scrollIntoView({ block: 'end' });
    const b = last.getBoundingClientRect();
    expect(b.bottom, tall).toBeLessThanOrEqual(inner.bottom);
    expect(b.top, tall).toBeGreaterThanOrEqual(inner.top);
    dialog.dialog.close();
  }
});
