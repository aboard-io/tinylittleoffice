/**
 * All of the site's cryptography: random bytes, SHA-256, HKDF-SHA-256 and AES-256-GCM. No other file of src/ may use
 * WebCrypto (test/lints.test.ts). A key is 32 bytes in a CryptoKey that cannot be exported. Each seal draws a fresh
 * 12-byte IV. `open` returns null for any failure. The formats built on it are crypt.ts, short.ts and journal.ts,
 * each laid out in docs/crypto/. test/box.test.ts checks it against published vectors.
 */
type Bytes = Uint8Array<ArrayBuffer>;
/** WebCrypto's types want a view of an ArrayBuffer, which every Uint8Array here is. */
const view = (b: Uint8Array) => b as Bytes;
const subtle = () => globalThis.crypto.subtle;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const USES: KeyUsage[] = ['encrypt', 'decrypt'];

export const utf8 = (s: string): Bytes => new TextEncoder().encode(s);

/** `n` random bytes from the browser's cryptographic source. */
export const random = (n: number): Bytes => globalThis.crypto.getRandomValues(new Uint8Array(n));

export const sha256 = async (bytes: Uint8Array): Promise<Bytes> => new Uint8Array(await subtle().digest('SHA-256', view(bytes)));

const params = (salt: Uint8Array, info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: view(salt), info: utf8(info) });
const ikm = (secret: Uint8Array) => subtle().importKey('raw', view(secret), 'HKDF', false, ['deriveKey', 'deriveBits']);
/** Derives a key that cannot be exported. `info` names its use. */
export const hkdfKey = async (secret: Uint8Array, salt: Uint8Array, info: string): Promise<CryptoKey> =>
  subtle().deriveKey(params(salt, info), await ikm(secret), { name: 'AES-GCM', length: KEY_BYTES * 8 }, false, USES);
/** The same 32 bytes, readable, for a token or a reader's key. */
export const hkdfBytes = async (secret: Uint8Array, salt: Uint8Array, info: string): Promise<Bytes> => new Uint8Array(await subtle().deriveBits(params(salt, info), await ikm(secret), KEY_BYTES * 8));

/** A key from 32 bytes. Any other length throws, because WebCrypto would accept 16 and use AES-128. */
export async function keyOf(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== KEY_BYTES) throw new Error('a key is 32 bytes');
  return subtle().importKey('raw', view(raw), 'AES-GCM', false, USES);
}

/** AES-GCM's parameters. The context is left out when absent: Chromium rejects `additionalData: undefined`. */
const gcm = (iv: Uint8Array, context?: Uint8Array) => ({ name: 'AES-GCM', iv: view(iv), ...(context && { additionalData: view(context) }) });

export interface Sealed {
  iv: Uint8Array;
  /** The ciphertext, with its 16-byte tag last. */
  c: Uint8Array;
}
/** Encrypts under a fresh IV. With a `context`, it opens only with the same context. */
export const seal = (key: CryptoKey, plain: Uint8Array, context?: Uint8Array): Promise<Sealed> => sealAtIvForTests(key, random(IV_BYTES), plain, context);

/**
 * seal() with a given IV, for tests of known answers. Reusing an IV under one key breaks AES-GCM, so no code of the
 * site or its services may call this (test/crypto-vectors.test.ts).
 * @internal
 */
export async function sealAtIvForTests(key: CryptoKey, iv: Uint8Array, plain: Uint8Array, context?: Uint8Array): Promise<Sealed> {
  if (iv.length !== IV_BYTES) throw new Error('an IV is 12 bytes');
  return { iv, c: new Uint8Array(await subtle().encrypt(gcm(iv, context), key, view(plain))) };
}

/** Decrypts, or returns null for a wrong key, context or IV, or changed bytes. */
export async function open(key: CryptoKey, { iv, c }: Sealed, context?: Uint8Array): Promise<Bytes | null> {
  if (iv.length !== IV_BYTES) return null;
  try {
    return new Uint8Array(await subtle().decrypt(gcm(iv, context), key, view(c)));
  } catch {
    return null;
  }
}
