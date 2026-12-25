// More of Insert ▾: filtering its items by typing, the QR code of the current document as a picture, and new documents
// of the other apps.
import { test, expect, afterEach } from 'vitest';
import { link, mount, tick, until } from './helpers.ts';
import { encodeDoc, decodeDoc } from '../../src/kit/core/codec.ts';
import { apps, appOf } from '../../src/kit/core/apps.ts';
import { lookup } from '../../src/kit/core/app.ts';
import { qrPage, setSelfLink } from '../../src/kit/draw/qr-picture.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToInsert } from '../../src/kit/ui/insert.ts';

afterEach(() => history.replaceState(null, '', location.pathname));

async function openInsert(shell: ToShell, app: string): Promise<ToInsert> {
  await until(() => !!shell.querySelector(`to-${app}-editor to-insert`));
  const ins = shell.querySelector<ToInsert>(`to-${app}-editor to-insert`)!;
  ins.button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  ins.button.click();
  await until(() => ins.isOpen);
  return ins;
}
const names = (ins: ToInsert) => [...ins.menu.querySelectorAll('[role^=menuitem]')].map((b) => b.querySelector('.to-menu-words > span')!.textContent);
const typeIn = async (ins: ToInsert, key: string) => {
  const at = ins.menu.contains(document.activeElement) ? document.activeElement! : ins.menu;
  at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await ins.updateComplete;
  await tick();
};

test('typing in Insert filters its items by the start of their words', async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('Words.\n')}`);
  const ins = await openInsert(shell, 'write');
  const all = names(ins).length;
  expect(all).toBeGreaterThan(12);
  await typeIn(ins, 't');
  expect(names(ins)).toEqual(expect.arrayContaining(['Table', 'Tiny Little Office Doc…', 'QR code of this document', 'Trip Planner']));
  expect(names(ins)).not.toContain('Web Picture…');
  expect(names(ins).length).toBeLessThan(all);
  await typeIn(ins, 'a');
  expect(names(ins)).toEqual(['Table']);
  expect(ins.menu.querySelector('.to-menu-filter')!.textContent).toBe('Matches for “ta”');
  expect(document.activeElement!.textContent).toContain('Table');
  await typeIn(ins, 'z');
  expect(names(ins)).toEqual([]);
  expect(ins.menu.querySelector('.to-menu-filter')!.textContent).toBe('No matches for “taz”');
  await typeIn(ins, 'Backspace');
  expect(names(ins)).toEqual(['Table']);
  await typeIn(ins, 'Escape');
  expect(names(ins).length).toBe(all);
  expect(ins.isOpen).toBe(true);
  await typeIn(ins, 'q');
  expect(names(ins)).toEqual(['QR code of this document']);
  await typeIn(ins, 'Escape');
  await typeIn(ins, 'Escape');
  expect(ins.isOpen).toBe(false);
  // Opened again, it shows all items.
  ins.button.click();
  await until(() => ins.isOpen);
  expect(names(ins).length).toBe(all);
  ins.close();
});

test("Insert adds a QR code picture of the document's own link", async () => {
  const shell = await mount(`#/v1/write/${encodeDoc('Scan me.\n')}`);
  const ins = await openInsert(shell, 'write');
  const qr = [...ins.menu.querySelectorAll<HTMLButtonElement>('[role^=menuitem]')].find((b) => b.textContent!.includes('QR code of this document'))!;
  qr.click();
  await until(() => decodeDoc(link().split('/')[3]).includes('```qr'));
  // With no caret in the text, it goes at the top.
  expect(decodeDoc(location.hash.split('/')[3]).replace(/^---\ncreated: [^\n]*\n---\n/, '')).toBe('```qr\n```\n\nScan me.\n');
  // It is drawn from the current link, in the editor and on the page.
  await until(() => !!shell.querySelector('to-write-editor .write-doc svg'));
  const page = appOf('write')!.view(decodeDoc(location.hash.split('/')[3]))[0];
  expect(page.svg).toContain('shape-rendering="crispEdges"');
  await until(() => lookup.appOf('qr')!.view('')[0].svg === qrPage(shell.link).svg);
  expect(lookup.appOf('qr')!.view('')[0].svg).toBe(qrPage(shell.link).svg);
  expect(appOf('qr')).toBeUndefined();
});

test('a QR picture with no link, or one that is too long, says so', () => {
  setSelfLink('');
  expect(qrPage('').alt).toBe('QR code of this document');
  expect(qrPage('https://x.example/' + 'a'.repeat(4000)).alt).toMatch(/Too long for a QR code/);
});

test('Deck has the QR code too, and apps that hold documents offer all other apps', async () => {
  for (const [app, doc] of [
    ['write', 'Words.\n'],
    ['deck', '## A slide\n'],
    ['outline', '- An idea\n'],
  ] as const) {
    const shell = await mount(`#/v1/${app}/${encodeDoc(doc)}`);
    const ins = await openInsert(shell, app);
    const items = [...ins.menu.querySelectorAll('[role=group]')].find((g) => g.getAttribute('aria-label') === 'A new document');
    expect(items, app).toBeTruthy();
    expect([...items!.querySelectorAll('[role^=menuitem]')].map((b) => b.textContent!.trim())).toEqual(
      apps()
        .filter((a) => a.id !== app)
        .map((a) => a.name),
    );
    if (app !== 'outline') expect(names(ins), app).toContain('QR code of this document');
    ins.close();
  }
});
