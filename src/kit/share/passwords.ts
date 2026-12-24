/**
 * Makes every password. Nobody types one to set it, so no password is weak. A password is 25 characters from an
 * alphabet of 56, each equally likely: about 145 bits, enough that half of it still resists a quantum search. The
 * alphabet leaves out the look-alikes l, I, 1, o, O and 0. Because of that strength the key needs only one HKDF pass
 * (kit/share/crypt.ts).
 */
import { random } from './box.ts';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `n` characters, each uniform: bytes at or above the largest multiple of the alphabet's length are thrown away. */
function draw(n: number): string {
  const out: string[] = [];
  const limit = 256 - (256 % ALPHABET.length);
  while (out.length < n) {
    for (const b of random(n * 2)) {
      if (b < limit) out.push(ALPHABET[b % ALPHABET.length]);
      if (out.length === n) break;
    }
  }
  return out.join('');
}

/** A new password, "k7Rwm-Xq9Pz-…". The dashes are part of it. */
export function generatePassword(groups = 5, each = 5): string {
  return Array.from({ length: groups }, () => draw(each)).join('-');
}
