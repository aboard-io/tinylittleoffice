/**
 * The one place anything is encrypted: the only file of src/ that names WebCrypto, which a lint holds it to
 * (test/lints.test.ts). Random bytes, SHA-256, HKDF-SHA-256 and AES-256-GCM, each one way: a key is 32 bytes and never
 * comes out of its CryptoKey, an IV is 12 bytes drawn here for each seal, and what does not open is null whatever was
 * wrong with it. The formats are built on it: a password's (crypt.ts), a short link's (short.ts), a journal's
 * (journal.ts), each byte by byte in docs/crypto/. test/box.test.ts holds it to published vectors and to its properties.
 */
type Bytes = Uint8Array<ArrayBuffer>;
/** WebCrypto takes a view of an ArrayBuffer, which every Uint8Array here is. */
const view = (b: Uint8Array) => b as Bytes;
const subtle = () => globalThis.crypto.subtle;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const USES: KeyUsage[] = ['encrypt', 'decrypt'];

export const utf8 = (s: string): Bytes => new TextEncoder().encode(s);

/** `n` random bytes from the browser's own source. */
export const random = (n: number): Bytes => globalThis.crypto.getRandomValues(new Uint8Array(n));

export const sha256 = async (bytes: Uint8Array): Promise<Bytes> => new Uint8Array(await subtle().digest('SHA-256', view(bytes)));

const params = (salt: Uint8Array, info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: view(salt), info: utf8(info) });
const ikm = (secret: Uint8Array) => subtle().importKey('raw', view(secret), 'HKDF', false, ['deriveKey', 'deriveBits']);
/** The key HKDF-SHA-256 gives for a secret, a salt and the name of what it is for: its bytes are never in the page. */
export const hkdfKey = async (secret: Uint8Array, salt: Uint8Array, info: string): Promise<CryptoKey> =>
  subtle().deriveKey(params(salt, info), await ikm(secret), { name: 'AES-GCM', length: KEY_BYTES * 8 }, false, USES);
/** The same 32 bytes in the open, for what must be written down: a token, a reader's key. */
export const hkdfBytes = async (secret: Uint8Array, salt: Uint8Array, info: string): Promise<Bytes> => new Uint8Array(await subtle().deriveBits(params(salt, info), await ikm(secret), KEY_BYTES * 8));

/** A key from its 32 bytes; any other length throws (WebCrypto would take 16 and be AES-128). */
export async function keyOf(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== KEY_BYTES) throw new Error('a key is 32 bytes');
  return subtle().importKey('raw', view(raw), 'AES-GCM', false, USES);
}

/** What AES-GCM is told. No context is no word of one: Chromium takes additionalData undefined for a mistake. */
const gcm = (iv: Uint8Array, context?: Uint8Array) => ({ name: 'AES-GCM', iv: view(iv), ...(context && { additionalData: view(context) }) });

export interface Sealed {
  iv: Uint8Array;
  /** The ciphertext, its 16-byte tag last. */
  c: Uint8Array;
}
/** `plain` sealed under a fresh IV, bound to `context` when there is one: it opens only with the same. */
export const seal = (key: CryptoKey, plain: Uint8Array, context?: Uint8Array): Promise<Sealed> => sealAtIvForTests(key, random(IV_BYTES), plain, context);

/**
 * seal() with the IV given, for a known answer in a test. An IV used twice under one key gives the key's secrets away:
 * no other file of the site or its services names this, which test/crypto-vectors.test.ts holds.
 * @internal
 */
export async function sealAtIvForTests(key: CryptoKey, iv: Uint8Array, plain: Uint8Array, context?: Uint8Array): Promise<Sealed> {
  if (iv.length !== IV_BYTES) throw new Error('an IV is 12 bytes');
  return { iv, c: new Uint8Array(await subtle().encrypt(gcm(iv, context), key, view(plain))) };
}

/** What was sealed, or null: another key, another context, another IV, or a byte changed or missing; never which. */
export async function open(key: CryptoKey, { iv, c }: Sealed, context?: Uint8Array): Promise<Bytes | null> {
  if (iv.length !== IV_BYTES) return null;
  try {
    return new Uint8Array(await subtle().decrypt(gcm(iv, context), key, view(c)));
  } catch {
    return null;
  }
}
