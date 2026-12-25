// Opening a .json file dropped on the page: one from Download → Data (JSON) opens as the same document, and any other
// gives a message.
import { test, expect, afterEach } from 'vitest';
import { dropFile, mount, said, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { appOf } from '../../src/kit/core/apps.ts';
import { formatOf } from '../../src/kit/file/exports.ts';

afterEach(() => history.replaceState(null, '', location.pathname));

test("a document's downloaded .json opens as that document, in its app", async () => {
  const text = '---\ntitle: Costs\n---\nItem | Cost:money\n--- | ---\nRent\\  | 1200\n';
  const def = appOf('sheet')!;
  const json = (await formatOf(def, 'json')!.build(text, { def, title: 'Costs', link: '' })) as string;
  expect(JSON.parse(json).head).toStrictEqual({ title: 'Costs', app: 'sheet' });
  await mount('');
  dropFile(new File([json], 'costs.json', { type: 'application/json' }));
  await until(() => location.hash.startsWith('#/b2/sheet/'));
  expect(location.hash).toBe(`#/b2/sheet/${encodeDoc(text)}`);
});

test('a .json that is not a document shows a message and opens nothing', async () => {
  await mount('');
  dropFile(new File(['{"head":{},"blocks":[{"k":"shape"}]}'], 'other.json', { type: 'application/json' }));
  await until(() => said() === 'Tiny Little Office can’t read that file.');
  expect(location.hash).toBe('');
});
