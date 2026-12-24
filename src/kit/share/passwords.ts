/**
 * Every password, made here (Paul, 2026-10-11: "Only you can generate passwords for users. That keeps them
 * secure"): the Password dialog shows one and the API's seal returns one; nobody types a password to set it.
 * Twenty-five characters from an alphabet of 56 (letters and digits with the look-alikes l, I, 1, o, O and 0 left
 * out) chosen from random bytes (box.ts) by rejection, so every character is equally likely: about 145 bits, past
 * 128 even against a quantum computer's search, which halves it (issue #75; twenty, 116 bits, until 2026-12-03).
 * That is why the key is one HKDF pass (kit/share/crypt.ts) and nothing measures a password's strength. Written in
 * five groups of five with dashes so it can be read aloud and typed on a phone; the dashes are part of it.
 */
import { random } from './box.ts';

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `n` random characters of the alphabet, each chosen uniformly. */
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

/** A new password: five groups of five, "k7Rwm-Xq9Pz-…". */
export function generatePassword(groups = 5, each = 5): string {
  return Array.from({ length: groups }, () => draw(each)).join('-');
}
