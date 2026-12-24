// A known answer from the kit's own way to a seal: the browser's random source answered with bytes given.
import { expect, vi } from 'vitest';

/** What `f` makes when the random source gives `draws`, in order and each of the length asked for, and nothing else. */
export async function drawing<T>(draws: Uint8Array[], f: () => Promise<T>): Promise<T> {
  const left = [...draws];
  const source = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((into) => {
    const next = left.shift();
    expect(into, 'a draw no one gave').toHaveLength(next?.length ?? -1);
    (into as Uint8Array).set(next!);
    return into;
  });
  try {
    return await f();
  } finally {
    source.mockRestore();
    expect(left, 'a draw never taken').toEqual([]);
  }
}
