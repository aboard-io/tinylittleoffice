// Leaving a document. If it was changed and Save in browser is off, it exists only in its link, so the app's icon and
// other ways out ask first, and closing the tab shows the browser's warning.
import { test, expect, afterEach } from 'vitest';
import { mount, until, openDrawerDoc, said } from './helpers.ts';
import { keeping } from '../../src/kit/core/store.ts';
import { setPrivate } from '../../src/kit/share/privacy.ts';
import { library } from '../../src/kit/share/library.ts';
import { go } from '../../src/kit/core/route.ts';
import { openFile } from '../../src/kit/file/open.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';

afterEach(async () => {
  if (keeping()) await setPrivate(true);
  document.body.innerHTML = '';
  history.replaceState(null, '', location.pathname);
});

/** Types in Write's editor and waits until the link has the text. */
async function type(shell: ToShell, words: string) {
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const text = shell.querySelector<ToText>('to-text')!;
  await text.updateComplete;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  for (const ch of words) {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
  shell.flushLink();
  await shell.updateComplete;
}
/** Sends a cancelable beforeunload, as closing the tab does, and returns whether the page asked to stay. */
const unloadAsks = () => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const icon = (shell: ToShell) => shell.querySelector<HTMLAnchorElement>('.to-header a.to-here')!;
const asked = (shell: ToShell) => shell.querySelector<HTMLDialogElement>('to-dialog.to-leave-dialog dialog');

test("the app's icon goes home, in Write and in Draw", async () => {
  for (const app of ['write', 'draw']) {
    const shell = await mount(`#/b2/${app}`);
    await until(() => !!icon(shell));
    expect(icon(shell).getAttribute('href')).toBe('#/');
    expect(icon(shell).getAttribute('aria-label')).toBe('Home');
    expect(icon(shell).getAttribute('title')).toBe('Home');
  }
});

test('New is the first row for a document in the drawer, and opens a blank one', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Words');
  await setPrivate(false);
  const section = await openDrawerDoc(shell);
  const rows = [...section.querySelectorAll<HTMLElement>(':scope > .to-btn, :scope > to-menu')];
  expect(rows[0].matches('a.to-drawer-new')).toBe(true);
  expect(rows[0].textContent!.trim()).toBe('New document');
  expect(rows[1].matches('.to-drawer-share')).toBe(true);
  rows[0].click();
  await until(() => location.hash === '#/b2/write');
  await until(() => shell.querySelector<HTMLInputElement>('.to-title')?.value.startsWith('New Document') ?? false);
});

test('leaving a changed document asks first, and Escape stays', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Only here');
  const was = location.hash;
  icon(shell).click();
  await until(() => !!asked(shell)?.open);
  expect(location.hash).toBe(was);
  const d = shell.querySelector('to-dialog.to-leave-dialog')!;
  expect(d.querySelector('h2')!.textContent).toBe('This document isn’t saved');
  expect([...d.querySelectorAll('.to-dialog-body button')].map((b) => b.textContent!.trim())).toEqual(['Copy link and leave', 'Save in browser and leave', 'Leave without saving']);
  asked(shell)!.close();
  await until(() => !asked(shell)!.open);
  expect(location.hash).toBe(was);
});

test('Copy link and leave copies the link and goes home', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Copy me');
  const link = location.href;
  let copied = '';
  const clip = navigator.clipboard.writeText;
  navigator.clipboard.writeText = async (s: string) => void (copied = s);
  try {
    icon(shell).click();
    await until(() => !!asked(shell)?.open);
    shell.querySelector<HTMLButtonElement>('.to-leave-copy')!.click();
    await until(() => location.hash === '#/');
    expect(copied).toBe(link);
  } finally {
    navigator.clipboard.writeText = clip;
  }
});

test('if the clipboard refuses, Copy link and leave stays on the document', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Not copied');
  const was = location.hash;
  const clip = navigator.clipboard.writeText;
  let tried = false;
  navigator.clipboard.writeText = async () => {
    tried = true;
    throw new DOMException('Denied', 'NotAllowedError');
  };
  try {
    icon(shell).click();
    await until(() => !!asked(shell)?.open);
    shell.querySelector<HTMLButtonElement>('.to-leave-copy')!.click();
    await until(() => tried);
    await new Promise((r) => setTimeout(r, 50));
    expect(asked(shell)!.open).toBe(true);
    expect(location.hash).toBe(was);
  } finally {
    navigator.clipboard.writeText = clip;
  }
});

test('after the Edit link is copied leaving does not ask, until the next change', async () => {
  const clip = navigator.clipboard.writeText;
  navigator.clipboard.writeText = async () => {};
  try {
    const { openShare } = await import('./helpers.ts');
    let shell = await mount('#/b2/write');
    await type(shell, 'Shared');
    await openShare(shell);
    await until(() => !!shell.querySelector('to-share .to-copy-link'));
    shell.querySelector<HTMLButtonElement>('to-share .to-copy-link')!.click();
    await until(() => !unloadAsks());
    shell.querySelector<HTMLDialogElement>('to-share dialog')?.close();
    icon(shell).click();
    await until(() => location.hash === '#/');
    expect(asked(shell)?.open ?? false).toBe(false);
    history.replaceState(null, '', location.pathname);
    shell = await mount('#/b2/write');
    await type(shell, 'Shared');
    await openShare(shell);
    await until(() => !!shell.querySelector('to-share .to-copy-link'));
    shell.querySelector<HTMLButtonElement>('to-share .to-copy-link')!.click();
    await until(() => !unloadAsks());
    shell.querySelector<HTMLDialogElement>('to-share dialog')?.close();
    await type(shell, 'More ');
    const was = location.hash;
    icon(shell).click();
    await until(() => !!asked(shell)?.open);
    expect(location.hash).toBe(was);
  } finally {
    navigator.clipboard.writeText = clip;
  }
});

test('a hand-off and an opened file ask first too', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Hand me off');
  const was = location.hash;
  await openDrawerDoc(shell);
  shell.querySelector<HTMLButtonElement>('.to-drawer-download > button')!.click();
  const menu = () => shell.querySelector<HTMLElement>('.to-drawer-download [popover]')!;
  await until(() => menu().matches(':popover-open'));
  const off = [...menu().querySelectorAll<HTMLElement>('[role=group][aria-label="Open in"] [role^=menuitem]')].find((el) => el.textContent!.includes('Show as slides'))!;
  off.click();
  await until(() => !!asked(shell)?.open);
  expect(location.hash).toBe(was);
  asked(shell)!.close();
  await until(() => !asked(shell)!.open);
  expect(await openFile(new File(['# Opened\n\nWords.\n'], 'opened.md', { type: 'text/markdown' }), 'write')).toBe(true);
  await until(() => !!asked(shell)?.open);
  expect(location.hash).toBe(was);
  shell.querySelector<HTMLButtonElement>('.to-leave-go')!.click();
  await until(() => location.hash !== was && location.hash.startsWith('#/b2/write/'));
});

test('Save in browser and leave turns on saving and says so', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Keep me');
  const hash = location.hash;
  icon(shell).click();
  await until(() => !!asked(shell)?.open);
  const keepIt = shell.querySelector<HTMLButtonElement>('.to-leave-keep')!;
  expect(keepIt.textContent!.trim()).toBe('Save in browser and leave');
  keepIt.click();
  await until(() => location.hash === '#/');
  expect(keeping()).toBe(true);
  expect(library().map((k) => k.hash)).toContain(hash);
  await until(() => !!shell.querySelector('.to-toast.shown'));
  // The message is set a frame later, so that a repeated one is announced again (kit/ui/toast.ts).
  await until(() => said() === 'Save in browser is on. Documents you open are saved here. Turn it off in the menu.');
});

test('Leave without saving goes ahead, also from a drawer row or a hand-off', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Leave me');
  icon(shell).click();
  await until(() => !!asked(shell)?.open);
  shell.querySelector<HTMLButtonElement>('.to-leave-go')!.click();
  await until(() => location.hash === '#/');
  expect(keeping()).toBe(false);
  // An app opened from the drawer's search asks too.
  history.replaceState(null, '', location.pathname);
  const again = await mount('#/b2/write');
  await type(again, 'Again');
  const was = location.hash;
  const againDrawer = (await openDrawerDoc(again)).closest('dialog')!;
  const againFind = againDrawer.querySelector<HTMLInputElement>('.to-find')!;
  againFind.value = 'spread';
  againFind.dispatchEvent(new Event('input', { bubbles: true }));
  await until(() => !!againDrawer.querySelector('.to-drawer-apps a.to-found[href="#/b2/sheet"]'), 'the search never found the Spreadsheet');
  againDrawer.querySelector<HTMLAnchorElement>('.to-drawer-apps a.to-found[href="#/b2/sheet"]')!.click();
  await until(() => !!asked(again)?.open);
  expect(location.hash).toBe(was);
  // So does go(), the kit's function for opening a template, a file or a hand-off.
  asked(again)!.close();
  await until(() => !asked(again)!.open);
  go('#/b2/sheet');
  await until(() => !!asked(again)?.open);
  expect(location.hash).toBe(was);
  again.querySelector<HTMLButtonElement>('.to-leave-go')!.click();
  await until(() => location.hash === '#/b2/sheet');
});

test('a saved or unchanged document does not ask', async () => {
  let shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  icon(shell).click();
  await until(() => location.hash === '#/');
  expect(asked(shell)?.open ?? false).toBe(false);
  await setPrivate(false);
  shell = await mount('#/b2/write');
  await type(shell, 'Saved here');
  icon(shell).click();
  await until(() => location.hash === '#/');
  expect(asked(shell)?.open ?? false).toBe(false);
});

test("when the browser's storage is full, leaving asks", async () => {
  await setPrivate(false);
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) {
    if (k === 'tinyoffice.library') throw new DOMException('full', 'QuotaExceededError');
    set.call(this, k, v);
  };
  try {
    const shell = await mount('#/b2/write');
    await type(shell, 'No room');
    shell.keepNow();
    await until(() => said().includes('storage is full'));
    expect(library()).toEqual([]);
    expect(unloadAsks()).toBe(true);
    icon(shell).click();
    await until(() => asked(shell)!.open);
    // Save in browser fails too, so the dialog and the document stay.
    shell.querySelector<HTMLButtonElement>('.to-leave-keep')!.click();
    await until(() => said().includes('storage is full'));
    expect(asked(shell)!.open).toBe(true);
    expect(location.hash).toContain('#/b2/write/');
  } finally {
    Storage.prototype.setItem = set;
  }
});

test('closing the tab warns only while a document is changed and not saved', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  expect(unloadAsks()).toBe(false);
  await type(shell, 'Unsaved');
  expect(unloadAsks()).toBe(true);
  // With Save in browser on the document is stored.
  await setPrivate(false);
  await until(() => !unloadAsks());
  await setPrivate(true);
  await until(() => unloadAsks());
  // A link copied through Share counts as saved.
  const clip = navigator.clipboard.writeText;
  navigator.clipboard.writeText = async () => {};
  try {
    const { openShare } = await import('./helpers.ts');
    await openShare(shell);
    await until(() => !!shell.querySelector('to-share .to-copy-link'));
    shell.querySelector<HTMLButtonElement>('to-share .to-copy-link')!.click();
    await until(() => !unloadAsks());
  } finally {
    navigator.clipboard.writeText = clip;
  }
  // After another change it warns again. After opening another document it does not.
  shell.querySelector<HTMLDialogElement>('to-share dialog')?.close();
  await type(shell, 'More ');
  expect(unloadAsks()).toBe(true);
  location.hash = '#/b2/sheet';
  await until(() => !unloadAsks());
  // Removing the shell removes the listener.
  document.body.innerHTML = '';
  expect(unloadAsks()).toBe(false);
});

test('a template chosen in the drawer closes the drawer before asking', async () => {
  const shell = await mount('#/b2/write');
  await type(shell, 'Stay');
  const drawer = (await openDrawerDoc(shell)).closest('dialog')!;
  // The drawer's search finds a template by its name or its app's.
  const find = drawer.querySelector<HTMLInputElement>('.to-find')!;
  find.value = 'spread';
  find.dispatchEvent(new Event('input', { bubbles: true }));
  const templateRows = () => [...drawer.querySelectorAll<HTMLAnchorElement>('.to-drawer-apps a.to-found')].filter((a) => a.getAttribute('href')!.startsWith('#/b2/sheet/'));
  await until(() => templateRows().length > 0, 'the search never found a Spreadsheet template');
  templateRows()[0].click();
  await until(() => !!asked(shell)?.open);
  expect([...document.querySelectorAll('dialog')].filter((d) => d.matches(':modal')).length).toBe(1);
  expect(drawer.open).toBe(false);
});
