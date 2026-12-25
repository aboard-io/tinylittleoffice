// A document can name any Lucide icon (kit/draw/icons.ts). iconNames lists the names in a document. ensureIcons loads
// the rest of Lucide once if a name is not in the starter set, and otherwise resolves at once.
import { expect, test } from 'vitest';
import { ensureIcons, iconNamed, iconNames, iconsComplete, loadIcons, onIcons } from '../src/kit/draw/icons.ts';

test(`iconNames finds ":name:" in text and ":name" at a label's start, each once`, () => {
  expect(iconNames('A :rocket: and :car-front: and :rocket: again.\n')).toEqual(['rocket', 'car-front']);
  expect(iconNames(':rocket::star: side by side')).toEqual(['rocket', 'star']);
  expect(iconNames('- [ ] :truck Delivery\n~ :globe\n')).toEqual(['truck', 'globe']);
  expect(iconNames('At 10:30, a ratio a:b, https://example.com and C:\\ here')).toEqual([]);
  expect(iconNames('')).toEqual([]);
});

test('ensureIcons loads the rest of Lucide once, only for a name it lacks', async () => {
  expect(iconsComplete()).toBe(false);
  await ensureIcons(['rocket', 'car']);
  // Known names load nothing.
  expect(iconsComplete()).toBe(false);
  expect(iconNamed('car-front')).toBeUndefined();
  let told = 0;
  const off = onIcons(() => told++);
  await ensureIcons(iconNames('Drive :car-front: home.'));
  expect(iconsComplete()).toBe(true);
  expect(iconNamed('car-front')).toBeDefined();
  expect(told).toBe(1);
  // It loads only once and notifies only once.
  await ensureIcons(['no-such-icon']);
  await loadIcons();
  expect(told).toBe(1);
  expect(iconNamed('no-such-icon')).toBeUndefined();
  off();
});

test('a name inherited from Object names no icon, before or after the load', async () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(iconNamed(name), name).toBeUndefined();
  await loadIcons();
  for (const name of ['constructor', 'toString', '__proto__']) expect(iconNamed(name), name).toBeUndefined();
  expect(iconNamed('rocket')).toBeDefined();
});
