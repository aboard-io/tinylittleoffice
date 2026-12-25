// Turning off Save in browser also clears what the visit has in memory: the passwords given and the text of the
// documents that they opened.
import { beforeEach, expect, test } from 'vitest';
import { lockWith, remember, reopen, setPrivate } from '../src/kit/share/privacy.ts';
import { pack } from '../src/kit/share/crypt.ts';
import { openedText, setOpened } from '../src/kit/share/locked.ts';

/** localStorage in memory, for node. */
class Mem {
  private m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
  get length() {
    return this.m.size;
  }
  key = (i: number) => [...this.m.keys()][i] ?? null;
  clear = () => this.m.clear();
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).localStorage = new Mem();
});

test('turning off Save in browser clears passwords and opened text', async () => {
  const locker = await lockWith('k7Rwm-Xq9Pz-aaaaa-bbbbb');
  const payload = await pack('---\napp: write\n---\nThe words.', locker);
  remember(locker);
  expect((await reopen(payload))?.text).toContain('The words.');
  setOpened('payload-1', 'the opened text');
  expect(openedText('payload-1')).toBe('the opened text');
  await setPrivate(true);
  expect(await reopen(payload)).toBeNull();
  expect(openedText('payload-1')).toBeUndefined();
});
