// pickTemplate and <to-template-picker> on a bare page (kit/ui/template-picker.ts, docs/library.md): the templates of
// one app, or of all under their names, with Blank first. It returns the choice as { app, id, title, text } without
// opening it, or null if the dialog is closed.
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import '../../src/editors.css';
import { appOf } from '../../src/kit/core/apps.ts';
import { pickTemplate } from '../../src/kit/ui/template-picker.ts';
import { until } from './wait.ts';

const options = () => [...document.querySelectorAll<HTMLElement>('to-template-picker [role=option]')];

test("choosing one of an app's templates returns its text and opens nothing", async () => {
  const before = location.href;
  const tpls = await appOf('write')!.templates();
  const picked = pickTemplate('write');
  await until(() => options().length === tpls.length + 1, 'the templates never arrived');
  expect(document.querySelector('to-template-picker dialog')!.getAttribute('aria-labelledby')).toBeTruthy();
  expect(options()[0].textContent).toContain('Blank');
  expect(options()[1].querySelector('to-preview')!.getAttribute('hash')).toMatch(/^#\/b2\/write\//);
  options()[2].click();
  expect(await picked).toStrictEqual({ app: 'write', id: tpls[1].id, title: tpls[1].name, text: tpls[1].doc });
  expect(document.querySelector('to-template-picker')).toBeNull();
  expect(location.href).toBe(before);
});

test('Down and Enter choose, and Blank is a new document of the app', async () => {
  const picked = pickTemplate('sheet');
  await until(() => options().length > 1 && document.activeElement === options()[0], 'the first template never had the focus');
  await userEvent.keyboard('{Enter}');
  const blank = await picked;
  expect(blank).toStrictEqual({ app: 'sheet', id: 'blank', title: 'Untitled spreadsheet', text: appOf('sheet')!.blank() });
});

test("all apps' templates are listed by app, and Escape returns null", async () => {
  const picked = pickTemplate();
  await until(() => document.querySelectorAll('to-template-picker .to-tp-group').length === 10, 'not every app');
  expect(document.querySelector('to-template-picker .to-tp-group h3')!.textContent).toBe('Word Processor');
  await userEvent.keyboard('{Escape}');
  expect(await picked).toBeNull();
  expect(document.querySelector('to-template-picker')).toBeNull();
});

test('with a few apps, it first shows a menu of them, with a way back', async () => {
  const picked = pickTemplate(['write', 'deck', 'sheet', 'outline']);
  await until(() => options().length === 4 && document.activeElement === options()[0], 'the apps were never offered');
  expect(options().map((o) => o.querySelector('.to-option-words > span')!.textContent)).toStrictEqual(['write', 'deck', 'sheet', 'outline'].map((id) => appOf(id)!.name));
  expect(document.querySelector('to-template-picker .to-tp-back')).toBeNull();
  expect(document.querySelector('to-template-picker h2')!.textContent).toBe('Templates');
  // By keys: Down to the deck and Enter shows its templates, with Blank first and focused.
  await userEvent.keyboard('{ArrowDown}{Enter}');
  const decks = await appOf('deck')!.templates();
  await until(() => options().length === decks.length + 1 && document.activeElement === options()[0], 'the deck’s templates never came');
  expect(document.querySelector('to-template-picker h2')!.textContent).toBe(`${appOf('deck')!.name} Templates`);
  // Back to the apps, with the deck focused, then the sheet's templates, and one is chosen.
  document.querySelector<HTMLButtonElement>('to-template-picker .to-tp-back')!.click();
  await until(() => options().length === 4 && document.activeElement === options()[1], 'back did not come to the deck');
  options()[2].click();
  const sheets = await appOf('sheet')!.templates();
  await until(() => options().length === sheets.length + 1);
  options()[1].click();
  expect(await picked).toStrictEqual({ app: 'sheet', id: sheets[0].id, title: sheets[0].name, text: sheets[0].doc });
});

test('a list of one app shows its templates with no menu', async () => {
  const picked = pickTemplate(['write']);
  const tpls = await appOf('write')!.templates();
  await until(() => options().length === tpls.length + 1, 'the templates never arrived');
  expect(document.querySelector('to-template-picker .to-tp-app')).toBeNull();
  await userEvent.keyboard('{Escape}');
  expect(await picked).toBeNull();
});
