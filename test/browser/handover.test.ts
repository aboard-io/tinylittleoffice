// Only one modal dialog may be open at a time. A dialog opened from the drawer closes the drawer first, and on closing
// the focus goes to the menu button. A dialog opened from Share closes Share first, and on closing Share opens again as
// it was, with the focus on the button.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { mount, openDrawerDoc, openShare, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';

/** Records each showModal() call made while another modal was open: the open one and the new one. */
const stacked: string[] = [];
const showModal = HTMLDialogElement.prototype.showModal;
const named = (d: Element) => `${d.className || d.tagName.toLowerCase()}`;
beforeEach(() => {
  stacked.length = 0;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    const under = [...document.querySelectorAll('dialog')].filter((d) => d !== this && d.matches(':modal'));
    if (!this.open && under.length) stacked.push(`${named(this)} over ${under.map(named).join(', ')}`);
    return showModal.call(this);
  };
});
afterEach(() => {
  HTMLDialogElement.prototype.showModal = showModal;
});

const modals = () => [...document.querySelectorAll('dialog')].filter((d) => d.matches(':modal'));
/** Waits until exactly one modal is open and it matches. */
async function only(selector: string): Promise<HTMLDialogElement> {
  await until(() => modals().length === 1 && modals()[0].matches(selector));
  return modals()[0];
}
const doc = () => `#/v1/write/${encodeDoc('# Letter\n\nDear Ada,\n')}`;

for (const row of [
  { name: 'About', press: (d: HTMLElement) => d.querySelector<HTMLElement>('.to-drawer-about')!, opens: 'to-dialog.to-about-dialog dialog', close: (m: HTMLDialogElement) => m.close() },
])
  test(`${row.name} from the drawer closes it, and the focus returns to the menu button`, async () => {
    const shell = await mount(doc());
    await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
    const drawer = (await openDrawerDoc(shell)).closest('dialog')!;
    const burger = shell.querySelector<HTMLElement>('.to-burger')!;
    row.press(drawer).click();
    const opened = await only(row.opens);
    expect(drawer.open).toBe(false);
    expect(stacked).toEqual([]);
    row.close(opened);
    await until(() => !opened.open);
    await until(() => document.activeElement === burger);
    expect(modals()).toEqual([]);
  });

test("an app's command run from the drawer closes it before its dialog opens", async () => {
  const real = window.matchMedia;
  window.matchMedia = (q: string) =>
    /^\(pointer: coarse\)$/.test(q.trim()) ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : real.call(window, q);
  try {
    const shell = await mount('#/v1/cal');
    await until(() => !!shell.querySelector('to-cal-editor'));
    const cal = shell.querySelector('to-cal-editor') as HTMLElement & { zone: string };
    const drawer = (await openDrawerDoc(shell)).closest('dialog')!;
    const burger = shell.querySelector<HTMLElement>('.to-burger')!;
    const where = cal.zone.split('/').pop()!.replace(/_/g, ' ');
    const zone = [...drawer.querySelectorAll<HTMLButtonElement>('button.to-drawer-cmd')].find((b) => b.textContent!.includes(where));
    expect(zone, where).toBeDefined();
    zone!.click();
    const opened = await only('to-dialog.cal-zones dialog');
    expect(drawer.open).toBe(false);
    expect(stacked).toEqual([]);
    await userEvent.keyboard('{Escape}');
    await until(() => !opened.open);
    await until(() => document.activeElement === burger);
    expect(modals()).toEqual([]);
  } finally {
    window.matchMedia = real;
  }
});

test('the templates list opens over the home page and returns the focus to its button', async () => {
  const shell = await mount('');
  const btn = shell.querySelector<HTMLElement>('to-home to-templates > button')!;
  btn.focus();
  btn.click();
  const opened = await only('dialog.to-templates-dialog');
  expect(btn.getAttribute('aria-expanded')).toBe('true');
  opened.querySelector<HTMLElement>('.to-listbox-close')!.click();
  await until(() => document.activeElement === btn && btn.getAttribute('aria-expanded') === 'false');
  expect(stacked).toEqual([]);
});

test('Password from Share closes Share, which opens again as it was', async () => {
  const shell = await mount(doc());
  await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
  await openShare(shell);
  const share = await only('to-share dialog');
  // Set some state: choose the Display Link in the QR code and scroll the body.
  await until(() => !!share.querySelector('.to-share-qr .to-which'));
  share.querySelectorAll<HTMLElement>('.to-share-qr .to-which button')[1].click();
  await until(() => share.querySelectorAll('.to-share-qr .to-which button')[1].getAttribute('aria-pressed') === 'true');
  // Make the body shorter than its content and scroll it partway. The position is kept, because the browser keeps a
  // closed dialog's scroll when nothing is drawn again.
  const body = share.querySelector<HTMLElement>('.to-dialog-body')!;
  body.style.maxHeight = '12em';
  await until(() => body.scrollHeight > body.clientHeight + 100);
  body.scrollTop = 80;
  const top = body.scrollTop;
  expect(top).toBeGreaterThan(0);
  const open = share.querySelector<HTMLButtonElement>('.to-password-open')!;
  open.focus({ preventScroll: true });
  open.click();
  const pw = await only('to-dialog.to-password-dialog dialog');
  expect(share.open).toBe(false);
  expect(stacked).toEqual([]);
  // After Cancel, Share is back.
  pw.querySelector<HTMLElement>('.to-dialog-head button')!.click();
  await only('to-share dialog');
  await until(() => document.activeElement === share.querySelector('.to-password-open'));
  expect(share.querySelectorAll('.to-share-qr .to-which button')[1].getAttribute('aria-pressed')).toBe('true');
  expect(body.scrollTop).toBe(top);
  // After Escape, Share is back too.
  share.querySelector<HTMLButtonElement>('.to-password-open')!.click();
  await only('to-dialog.to-password-dialog dialog');
  await userEvent.keyboard('{Escape}');
  await only('to-share dialog');
  await until(() => document.activeElement === share.querySelector('.to-password-open'));
  expect(body.scrollTop).toBe(top);
  expect(stacked).toEqual([]);
  // After a password is set, Share is back and shows it.
  share.querySelector<HTMLButtonElement>('.to-password-open')!.click();
  await only('to-dialog.to-password-dialog dialog');
  shell.querySelector<HTMLButtonElement>('.to-password-set')!.click();
  await only('to-share dialog');
  await until(() => share.querySelector('.to-share-protect .to-trust-line')!.textContent!.includes('Protected by a password'));
  await until(() => document.activeElement === share.querySelector('.to-password-open'));
  expect(stacked).toEqual([]);
  // When Share is closed for good it fires to-close, which a leftover step would block. The next Share starts fresh,
  // with its body drawn again.
  const kept = share.querySelector('.to-share-qr')!;
  share.close();
  await until(() => modals().length === 0);
  await until(() => !kept.isConnected);
  await openShare(shell);
  await only('to-share dialog');
  await until(() => !!share.querySelector('.to-share-qr'));
  expect(share.querySelector('.to-share-qr')).not.toBe(kept);
  share.close();
  await until(() => modals().length === 0);
});

test('all drawer rows and Share buttons that open a dialog close their own first', async () => {
  const shell = await mount(doc());
  await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
  const closeAll = async () => {
    for (const d of modals()) d.close();
    await until(() => modals().length === 0);
    await tick(20);
  };
  // The drawer's rows that open a dialog are Share… and About.
  const rows = ['.to-drawer-share', '.to-drawer-about'];
  for (const sel of rows) {
    const drawer = (await openDrawerDoc(shell)).closest('dialog')!;
    const b = drawer.parentElement!.querySelector<HTMLElement>(sel) ?? drawer.querySelector<HTMLElement>(sel);
    expect(b, sel).not.toBeNull();
    b!.click();
    await until(() => modals().length > 0 && !modals().some((m) => m.matches('.to-drawer')));
    await closeAll();
  }
  // Share's buttons that open a dialog.
  await openShare(shell);
  await only('.to-share-dialog dialog');
  for (const b of document.querySelectorAll<HTMLElement>('.to-share-dialog dialog [aria-haspopup=dialog]')) {
    if (b.getAttribute('popovertarget')) continue;
    b.click();
    // Max Link Sizes also belongs to <to-share>, but is a separate dialog. The check is that Share's is closed.
    await until(() => modals().length > 0 && !modals().some((m) => m.closest('.to-share-dialog')));
    modals()[0].close();
    await only('.to-share-dialog dialog');
  }
  await closeAll();
  expect(stacked).toEqual([]);
});
