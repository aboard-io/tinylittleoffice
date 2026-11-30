// An app's definition says its name, noun, group and blurb through getters, so they follow the language: defineApp
// fills what an app leaves out (its title kept in the head) in place, never by a copy, which would read them once.
import { expect, test } from 'vitest';
import { apps } from '../src/kit/core/apps.ts';

test("every app's words follow the language: getters, not values read once", () => {
  for (const a of apps()) for (const key of ['name', 'noun', 'group', 'blurb'] as const) expect(typeof Object.getOwnPropertyDescriptor(a, key)?.get, `${a.id}.${key}`).toBe('function');
});
