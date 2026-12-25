// Small components of the kit on a bare page (docs/library.md): <to-segmented>, a radio group; `confirm`, a yes or no
// question in a dialog; and <to-field>, a value edited in place, which sends a cancelable "fieldchange" that a page can
// also refuse later.
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import '../../src/editors.css';
import '../../src/kit/ui/segmented.ts';
import '../../src/kit/ui/field.ts';
import { confirm } from '../../src/kit/ui/confirm.ts';
import type { ToSegmented } from '../../src/kit/ui/segmented.ts';
import type { FieldChange, ToField } from '../../src/kit/ui/field.ts';
import { until } from './wait.ts';

test('a segmented control moves and chooses with the arrows, Home and End', async () => {
  document.body.innerHTML = '<button id="before">before</button><to-segmented label="Whose"></to-segmented>';
  const el = document.querySelector<ToSegmented>('to-segmented')!;
  el.options = [
    { value: 'mine', label: 'My' },
    { value: 'all', label: 'All' },
    { value: 'team', label: 'Team' },
  ];
  el.value = 'all';
  await el.updateComplete;
  const told: string[] = [];
  el.addEventListener('change', (e) => told.push((e as CustomEvent).detail.value));
  const group = el.querySelector('[role=radiogroup]')!;
  expect(group.getAttribute('aria-label')).toBe('Whose');
  const radios = [...el.querySelectorAll<HTMLElement>('[role=radio]')];
  expect(radios.map((r) => r.getAttribute('aria-checked'))).toStrictEqual(['false', 'true', 'false']);
  expect(radios.map((r) => r.tabIndex)).toStrictEqual([-1, 0, -1]);
  document.querySelector<HTMLElement>('#before')!.focus();
  await userEvent.keyboard('{Tab}');
  expect(document.activeElement?.textContent?.trim()).toBe('All');
  await userEvent.keyboard('{ArrowRight}');
  await until(() => document.activeElement?.textContent?.trim() === 'Team');
  await userEvent.keyboard('{ArrowRight}');
  await until(() => document.activeElement?.textContent?.trim() === 'My', 'the arrows did not go round');
  await userEvent.keyboard('{End}');
  await until(() => el.value === 'team');
  expect(told).toStrictEqual(['team', 'mine', 'team']);
  radios[0].click();
  expect(el.value).toBe('mine');
  expect(told.at(-1)).toBe('mine');
  // Right to left, Right goes back.
  el.setAttribute('dir', 'rtl');
  el.querySelector<HTMLElement>('[tabindex="0"]')!.focus();
  await userEvent.keyboard('{ArrowLeft}');
  await until(() => el.value === 'all');
});

test('confirm gives true or false, and starts on Cancel for a dangerous action', async () => {
  document.body.innerHTML = '<button id="from">Delete</button>';
  const from = document.querySelector<HTMLElement>('#from')!;
  from.focus();
  let asked = confirm({ title: 'Delete Acme?', body: 'Its people stay.', yes: 'Delete', danger: true });
  await until(() => !!document.querySelector('dialog.to-confirm[open]'), 'no dialog');
  const dialog = document.querySelector<HTMLDialogElement>('dialog.to-confirm')!;
  expect(dialog.getAttribute('role')).toBe('alertdialog');
  expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toBe('Delete Acme?');
  expect(document.getElementById(dialog.getAttribute('aria-describedby')!)!.textContent).toBe('Its people stay.');
  const yes = dialog.querySelector<HTMLButtonElement>('.to-confirm-yes')!;
  expect(yes.classList.contains('to-danger')).toBe(true);
  expect(getComputedStyle(yes).backgroundColor).not.toBe(getComputedStyle(dialog.querySelector('.to-confirm-no')!).backgroundColor);
  expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
  await userEvent.keyboard('{Escape}');
  expect(await asked).toBe(false);
  expect(document.querySelector('dialog.to-confirm')).toBeNull();
  expect(document.activeElement).toBe(from);
  asked = confirm({ title: 'Delete Acme?', yes: 'Delete', danger: true });
  await until(() => !!document.querySelector('.to-confirm-yes'));
  document.querySelector<HTMLButtonElement>('.to-confirm-yes')!.click();
  expect(await asked).toBe(true);
  asked = confirm({ title: 'Copy it?' });
  await until(() => !!document.querySelector('.to-confirm-yes'));
  expect(document.activeElement?.textContent?.trim()).toBe('OK');
  expect(document.querySelector('.to-confirm-yes')!.classList.contains('primary')).toBe(true);
  await userEvent.keyboard('{Enter}');
  expect(await asked).toBe(true);
});

async function field(html: string): Promise<ToField> {
  document.body.innerHTML = html;
  const el = document.querySelector<ToField>('to-field')!;
  await el.updateComplete;
  return el;
}

test('a field opens on a click, saves on Enter or blur, and can be refused', async () => {
  const el = await field('<to-field label="Title"></to-field>');
  el.value = 'Director';
  await el.updateComplete;
  const told: FieldChange[] = [];
  let answer: 'keep' | 'refuse' | 'later' = 'keep';
  let later: (ok: boolean) => void = () => {};
  el.addEventListener('fieldchange', (e) => {
    const ev = e as CustomEvent<FieldChange>;
    told.push(ev.detail);
    if (answer === 'refuse') ev.preventDefault();
    if (answer === 'later') ev.detail.wait(new Promise<boolean>((ok) => (later = ok)));
  });
  expect(el.textContent?.trim()).toBe('Director');
  // There is no pencil. The value itself is the button.
  expect(el.querySelector('.to-fd-edit')).toBeNull();
  const words = el.querySelector<HTMLElement>('.to-fd-words')!;
  expect([words.getAttribute('role'), words.getAttribute('tabindex'), words.getAttribute('aria-label')]).toStrictEqual(['button', '0', 'Edit Title']);
  el.querySelector<HTMLElement>('.to-fd-text')!.click();
  await until(() => document.activeElement === el.field, 'a click on the words opened nothing');
  await userEvent.keyboard('Head of Strategy{Enter}');
  expect(told.at(-1)).toMatchObject({ value: 'Head of Strategy', before: 'Director' });
  await until(() => document.activeElement === el.querySelector('.to-fd-words'), 'the focus did not come back to the words');
  // Enter or Space on the value opens the field.
  expect(el.textContent?.trim()).toBe('Head of Strategy');
  // Escape cancels.
  await userEvent.keyboard('{Enter}');
  await until(() => document.activeElement === el.field);
  await userEvent.keyboard('Nope{Escape}');
  await until(() => !el.field);
  expect(told.length).toBe(1);
  expect(el.textContent?.trim()).toBe('Head of Strategy');
  // Refused at once or later, the old value returns.
  answer = 'refuse';
  await el.edit();
  await userEvent.keyboard('Chief{Enter}');
  await el.updateComplete;
  expect(el.textContent?.trim()).toBe('Head of Strategy');
  answer = 'later';
  await el.edit();
  await userEvent.keyboard('Chair');
  // A blur saves.
  el.field!.blur();
  await el.updateComplete;
  expect(el.textContent?.trim()).toBe('Chair');
  later(false);
  await until(() => el.textContent?.trim() === 'Head of Strategy', 'the refused words never went back');
  // A value set by the page replaces it.
  el.value = 'Partner';
  await el.updateComplete;
  expect(el.textContent?.trim()).toBe('Partner');
});

test('a typed field reads money and numbers, offers options and shows links', async () => {
  const el = await field('<to-field label="Size" type="money" currency="$"></to-field>');
  el.value = 12000;
  el.decimals = 0;
  await el.updateComplete;
  expect(el.textContent?.trim()).toBe('$12,000');
  const told: unknown[] = [];
  el.addEventListener('fieldchange', (e) => told.push((e as CustomEvent<FieldChange>).detail.value));
  await el.edit();
  expect(el.field!.value).toBe('12000');
  expect(el.field!.getAttribute('inputmode')).toBe('decimal');
  await userEvent.keyboard('{Control>}a{/Control}lots{Enter}');
  expect(el.field!.getAttribute('aria-invalid')).toBe('true');
  await userEvent.keyboard('{Control>}a{/Control}$1,500.40{Enter}');
  expect(told).toStrictEqual([1500.4]);
  await until(() => el.textContent?.trim() === '$1,500');
  const pick = await field('<to-field label="Stage" type="enum"></to-field>');
  pick.options = [
    { value: 'lead', label: 'Lead' },
    { value: 'won', label: 'Won' },
  ];
  pick.value = 'lead';
  await pick.updateComplete;
  expect(pick.textContent?.trim()).toBe('Lead');
  // An option field shows its choices in a menu beside the value, with the current one checked, and saves a choice at
  // once.
  await pick.edit();
  const choice = pick.querySelector<HTMLElement>('to-menu.to-fd-choice [popover]')!;
  await until(() => choice.matches(':popover-open'), 'no options opened');
  const options = [...choice.querySelectorAll<HTMLElement>('[role^=menuitem]')];
  expect(options.map((o) => [o.textContent?.trim(), o.getAttribute('aria-checked')])).toStrictEqual([
    ['Lead', 'true'],
    ['Won', 'false'],
  ]);
  options[1].click();
  await until(() => !choice.matches(':popover-open'));
  await pick.updateComplete;
  expect(pick.querySelector('.to-fd-words')?.textContent?.trim()).toBe('Won');
  const link = await field('<to-field label="Website" type="url" href="#acme"></to-field>');
  link.value = 'acme.com';
  await link.updateComplete;
  link.querySelector<HTMLAnchorElement>('a')!.click();
  await link.updateComplete;
  expect(link.field).toBeNull();
  expect(location.hash).toBe('#acme');
  history.replaceState(null, '', location.pathname + location.search);
  link.readonly = true;
  await link.updateComplete;
  expect(link.querySelector('.to-fd-edit')).toBeNull();
  await link.edit();
  expect(link.field).toBeNull();
});

const COMPANIES = [
  { id: 'c1', label: 'Acme', detail: 'acme.com', href: '#/companies/c1' },
  { id: 'c2', label: 'Clear Channel', detail: 'clearchannel.com', href: '#/companies/c2' },
  { id: 'c3', label: 'Mubadala', href: '#/companies/c3' },
];

test('a record field searches as you type, and picks, clears or restores', async () => {
  const el = await field('<to-field label="Company" type="record" placeholder="No company"></to-field>');
  const asked: string[] = [];
  el.search = async (q) => {
    asked.push(q);
    await new Promise((ok) => setTimeout(ok, 10));
    return COMPANIES.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
  };
  el.value = { id: 'c1', label: 'Acme', href: '#/companies/c1' };
  await el.updateComplete;
  expect(el.querySelector('a.to-fd-link')!.getAttribute('href')).toBe('#/companies/c1');
  expect(el.textContent?.trim()).toBe('Acme');
  const told: FieldChange[] = [];
  el.addEventListener('fieldchange', (e) => told.push((e as CustomEvent<FieldChange>).detail));
  await el.edit();
  const input = el.field as HTMLInputElement;
  expect(input.getAttribute('role')).toBe('combobox');
  expect(input.value).toBe('Acme');
  // Opening it searches for '' at once, and lists the results in a popover under the field.
  await until(() => el.querySelectorAll('.to-rp-pop [role=option]').length === 3, 'the records were never listed');
  expect(asked).toStrictEqual(['']);
  expect(el.querySelector('.to-rp-pop')!.matches(':popover-open')).toBe(true);
  await userEvent.keyboard('{Control>}a{/Control}clear');
  await until(() => el.querySelectorAll('.to-rp-pop [role=option]').length === 1, 'the search did not narrow');
  expect(asked.at(-1)).toBe('clear');
  expect(input.getAttribute('aria-activedescendant')).toBe(el.querySelector('.to-rp-pop [role=option]')!.id);
  await userEvent.keyboard('{Enter}');
  await until(() => told.length === 1);
  expect(told[0]).toMatchObject({ value: 'c2', before: 'c1', record: { id: 'c2', label: 'Clear Channel' } });
  expect(el.textContent?.trim()).toBe('Clear Channel');
  expect(el.querySelector('a.to-fd-link')!.getAttribute('href')).toBe('#/companies/c2');
  // A value that is a link has a pencil beside it, which gets the focus back, because a click on the link follows it.
  await until(() => document.activeElement === el.querySelector('.to-fd-edit'), 'the focus did not come back to the pencil');
  // Down and Up move through the results. Escape closes without an event.
  await el.edit();
  await until(() => el.querySelectorAll('.to-rp-pop [role=option]').length === 3);
  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(el.querySelector('[role=option][aria-selected=true]')!.textContent).toContain('Mubadala');
  await userEvent.keyboard('{Escape}');
  await until(() => !el.field);
  expect(told.length).toBe(1);
  expect(el.querySelector('.to-rp-pop')).toBeNull();
  // Emptied, it has no record. A blur closes without choosing.
  await el.edit();
  await userEvent.keyboard('{Control>}a{/Control}{Backspace}{Enter}');
  await until(() => told.length === 2);
  expect(told[1]).toMatchObject({ value: null, before: 'c2', record: null });
  expect(el.textContent?.trim()).toBe('No company');
  await el.edit();
  await userEvent.keyboard('mub');
  el.field!.blur();
  await until(() => !el.field);
  expect(told.length).toBe(2);
  // When refused, the earlier record returns.
  el.addEventListener('fieldchange', (e) => e.preventDefault(), { once: true });
  await el.edit();
  await until(() => el.querySelectorAll('.to-rp-pop [role=option]').length === 3);
  await userEvent.keyboard('{Enter}');
  await until(() => told.length === 3);
  expect(told[2]).toMatchObject({ value: 'c1', before: null });
  await el.updateComplete;
  expect(el.textContent?.trim()).toBe('No company');
  // A click on a result chooses it.
  await el.edit();
  await until(() => el.querySelectorAll('.to-rp-pop [role=option]').length === 3);
  el.querySelectorAll<HTMLElement>('.to-rp-pop [role=option]')[2].click();
  await until(() => told.length === 4);
  expect(told[3]).toMatchObject({ value: 'c3', record: { id: 'c3', label: 'Mubadala' } });
  expect(el.textContent?.trim()).toBe('Mubadala');
});
