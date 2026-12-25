// A view is synchronous, so its caller first loads the icons that a document names (ensureIcons in kit/draw/icons.ts).
// Here a Display Link draws an icon that is not in the starter set.
import { expect, test } from 'vitest';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { iconInner, iconNamed } from '../../src/kit/draw/icons.ts';
import { mount, until } from './helpers.ts';

test('the Display Link draws an icon from outside the starter set', async () => {
  expect(iconNamed('car-front')).toBeUndefined();
  const shell = await mount(`#/v1/deck/${encodeDoc('## :car-front: Drive {.title}\n\n- Home\n')}?d`);
  await until(() => !!shell.querySelector('.to-display-page svg'));
  await until(() => !!iconNamed('car-front'), 8000);
  const path = /d="([^"]+)"/.exec(iconInner(iconNamed('car-front')!))![1];
  await until(() => shell.querySelector('.to-display-page')!.innerHTML.includes(path));
  expect(shell.querySelector('.to-display')!.textContent).toContain('Drive');
});
