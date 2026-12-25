// A document's password (kit/share/crypt.ts): AES-256-GCM with a key from one HKDF-SHA-256 pass. One pass is enough,
// because the app makes the password (kit/share/passwords.ts), with about 117 bits of randomness.
import { test, expect } from 'vitest';
import { hkdfKey } from '../src/kit/share/box.ts';
import * as crypt from '../src/kit/share/crypt.ts';
import { newLocker, seal, unseal, unsealWith } from '../src/kit/share/crypt.ts';
import { decodeDoc, encodeDoc, isSealed, packDoc, toBase64Url, unpackDoc, unwrap, wrap } from '../src/kit/core/codec.ts';
import { generatePassword } from '../src/kit/share/passwords.ts';

const subtle = globalThis.crypto.subtle;
const utf8 = (s: string) => new TextEncoder().encode(s);

/**
 * An encrypted payload made with WebCrypto alone, without the kit, as docs/crypto/password.md describes. HKDF-SHA-256
 * over the password's NFKC bytes, with the format's name as info. AES-256-GCM over the flag and the bytes. "E" and
 * base64url of salt | iv | ciphertext and tag.
 */
async function fixture(password: string, text: string): Promise<string> {
  const salt = Uint8Array.from({ length: 16 }, (_, i) => i * 7);
  const iv = Uint8Array.from({ length: 12 }, (_, i) => 200 + i);
  const base = await subtle.importKey('raw', utf8(password.normalize('NFKC')), 'HKDF', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: utf8('tinylittleoffice sealed v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const { flag, bytes } = packDoc(text);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array([flag.charCodeAt(0), ...bytes])));
  return 'E' + toBase64Url(new Uint8Array([...salt, ...iv, ...ct]));
}

test('a payload has a 16-byte salt, a 12-byte IV and a checksum, and no iterations', async () => {
  // hkdfKey(secret, salt, purpose), newLocker(password), unseal(password, payload): no parameter for a number of
  // rounds.
  expect([hkdfKey.length, crypt.newLocker.length, crypt.unseal.length]).toEqual([3, 1, 2]);
  const { flag, bytes } = packDoc('x');
  const sealed = await seal(await newLocker('pw'), flag, bytes);
  expect(sealed[0]).toBe('e');
  // salt 16 + iv 12 + (flag 1 + bytes + tag 16), in base62 after the flag and three characters of checksum
  expect(unwrap(sealed).bytes.length).toBe(16 + 12 + 1 + bytes.length + 16);
  expect(sealed).toBe(wrap('e', unwrap(sealed).bytes));
});

test('a payload encrypted by hand opens to its text, only with its password', async () => {
  const password = 'Hq7wN-3mXkd-RtP9z-aVb4s';
  const text = '---\ntitle: Secret\n---\nhello sealed world\n';
  const payload = await fixture(password, text);
  const opened = await unseal(password, payload);
  expect(opened).not.toBeNull();
  expect(unpackDoc(opened!.flag, opened!.bytes)).toBe(text);
  expect(await unseal('Hq7wN-3mXkd-RtP9z-aVb4S', payload)).toBeNull();
  expect(await unseal('', payload)).toBeNull();
  // The password is normalized to NFKC, so full-width letters equal the plain ones.
  expect(await unseal('Ｈq7wN-3mXkd-RtP9z-aVb4s', payload)).not.toBeNull();
});

test('opening takes one HKDF pass, well under 50 ms', async () => {
  const password = generatePassword();
  const { flag, bytes } = packDoc('a | b\n--- | ---\n1 | 2\n'.repeat(50));
  const payload = await seal(await newLocker(password), flag, bytes);
  await unseal(password, payload);
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    expect(await unseal(password, payload)).not.toBeNull();
    times.push(performance.now() - t0);
  }
  expect(Math.min(...times)).toBeLessThan(50);
});

test('an encrypted document opens again, and the plain codec cannot read it', async () => {
  const text = 'a | b\n--- | ---\n1 | secret\n'.repeat(10);
  const { flag, bytes } = packDoc(text);
  const payload = await seal(await newLocker('correct horse'), flag, bytes);
  expect(isSealed(payload)).toBe(true);
  expect(isSealed(encodeDoc(text))).toBe(false);
  expect(payload).not.toContain('secret');
  expect(decodeDoc(payload)).toBe('');
  const opened = (await unseal('correct horse', payload))!;
  expect(unpackDoc(opened.flag, opened.bytes)).toBe(text);
});

test('a locker encrypts again with the same salt and a new IV, and opens the result', async () => {
  const { flag, bytes } = packDoc('x');
  const a = await seal(await newLocker('pw'), flag, bytes);
  const opened = (await unseal('pw', a))!;
  const b = await seal(opened.locker, flag, bytes);
  expect(a).not.toBe(b);
  expect(unwrap(a).bytes.slice(0, 16)).toEqual(unwrap(b).bytes.slice(0, 16));
  expect((await unsealWith(opened.locker, b))!.bytes).toEqual(bytes);
  // Another document's locker does not open it.
  expect(await unsealWith(await newLocker('pw'), b)).toBeNull();
});

test('changed or invalid payloads are refused', async () => {
  const { flag, bytes } = packDoc('hello world');
  const payload = await seal(await newLocker('pw'), flag, bytes);
  const i = payload.length - 5;
  const tampered = payload.slice(0, i) + (payload[i] === 'A' ? 'B' : 'A') + payload.slice(i + 1);
  expect(await unseal('pw', tampered)).toBeNull();
  expect(await unseal('pw', 'E!!!')).toBeNull();
  expect(await unseal('pw', 'Eabc')).toBeNull();
  expect(await unseal('pw', 'yabc')).toBeNull();
});

test('an invalid payload is refused before asking for the password', async () => {
  const { isWholeSeal } = crypt;
  const { unlock } = await import('../src/kit/share/privacy.ts');
  const locker = await newLocker('k7Rwm-Xq9Pz-aaaaa-bbbbb');
  const sealed = await seal(locker, 'r', utf8('Hello.\n'));
  expect(isWholeSeal(sealed)).toBe(true);
  // Cut short, not base64url, or not encrypted at all.
  for (const cut of [sealed.slice(0, 40), sealed.slice(0, -1) + '!', 'E', 'yAbc', '']) expect(isWholeSeal(cut), cut).toBe(false);
  // The password opens it, but the content is not a document that the codec can read (an unknown flag). The result is
  // nothing, with no locker kept.
  const odd = await seal(locker, 'E', utf8('not a document'));
  expect(await unseal('k7Rwm-Xq9Pz-aaaaa-bbbbb', odd)).not.toBeNull();
  expect(await unlock('k7Rwm-Xq9Pz-aaaaa-bbbbb', odd)).toBeNull();
  expect(await unlock('k7Rwm-Xq9Pz-aaaaa-bbbbb', sealed)).toMatchObject({ text: 'Hello.\n' });
});
