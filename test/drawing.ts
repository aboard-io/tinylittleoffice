// Runs the kit's encryption with known random bytes, to compare it with a known answer.
import { expect, vi } from 'vitest';

/**
 * Runs `f` with the random source returning `draws` in order. Fails if `f` asks for another length or another number of
 * draws.
 */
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
