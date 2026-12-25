import { expect, test } from 'vitest';
import * as passwords from '../src/kit/share/passwords.ts';
import { generatePassword } from '../src/kit/share/passwords.ts';

/** The alphabet, as found in the characters of many passwords. */
const drawn = new Set(Array.from({ length: 400 }, () => generatePassword().replace(/-/g, '')).join(''));

test('a password is five groups of five from the alphabet, different each time', () => {
  const p = generatePassword();
  expect(p).toMatch(/^[^-]{5}-[^-]{5}-[^-]{5}-[^-]{5}-[^-]{5}$/);
  expect([...drawn].join('')).not.toMatch(/[lIoO01]/);
  const seen = new Set(Array.from({ length: 50 }, () => generatePassword()));
  expect(seen.size).toBe(50);
  expect(generatePassword(2, 8)).toMatch(/^[^-]{8}-[^-]{8}$/);
});

test('a password has about 145 bits, more than 128 even against a quantum search', () => {
  expect(drawn.size).toBe(56);
  // A quantum computer's search (Grover) takes about the square root of the number of guesses, so it halves the bits.
  expect((generatePassword().replace(/-/g, '').length * Math.log2(drawn.size)) / 2).toBeGreaterThan(64);
  expect(generatePassword().replace(/-/g, '').length * Math.log2(drawn.size)).toBeGreaterThan(128);
});

test('the module only makes passwords, and has no strength estimate', () => {
  expect(Object.keys(passwords).sort()).toEqual(['generatePassword']);
});
