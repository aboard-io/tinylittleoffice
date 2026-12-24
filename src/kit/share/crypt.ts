/**
 * A password on a document. AES-256-GCM encrypts the packed text (kit/core/codec.ts) under a key derived from the
 * password with one HKDF-SHA-256 pass. The link's payload is
 *
 *   e<crc><base62(salt[16] | iv[12] | ciphertext)>
 *
 * The checksum finds a link that was cut short before a password is asked for. v1 links carry E<base64url(…)> and
 * still open. The plaintext is the codec's flag byte and the packed bytes, so the tag covers the flag.
 *
 * The app makes every password (kit/share/passwords.ts, about 145 random bits), so it needs no slow key derivation.
 * docs/crypto/password.md gives the layout and the reasons.
 */
import * as box from './box.ts';
import { encodeDoc, fromBase64Url, isSealed, packDoc, unpackDoc, unwrap, wrap } from '../core/codec.ts';

/** HKDF's info. It separates this key from any other use of the same password. */
const INFO = 'tinylittleoffice sealed v1';
const SALT_LEN = 16;
const IV_LEN = 12;

/** A password's key and its salt. It seals later edits without asking for the password again. */
export interface Locker {
  salt: Uint8Array;
  key: CryptoKey;
}

/** HKDF-SHA-256 over the password's NFKC bytes, with the salt. */
const keyFor = (password: string, salt: Uint8Array): Promise<CryptoKey> => box.hkdfKey(box.utf8(password.normalize('NFKC')), salt, INFO);

/** A key for a new password, with a fresh salt. */
export async function newLocker(password: string): Promise<Locker> {
  const salt = box.random(SALT_LEN);
  return { salt, key: await keyFor(password, salt) };
}

/** Encrypts a flag and bytes into a link's payload under a fresh IV. */
export async function seal(locker: Locker, flag: string, bytes: Uint8Array): Promise<string> {
  const plain = new Uint8Array(bytes.length + 1);
  plain[0] = flag.charCodeAt(0);
  plain.set(bytes, 1);
  const { iv, c } = await box.seal(locker.key, plain);
  const out = new Uint8Array(SALT_LEN + IV_LEN + c.length);
  out.set(locker.salt, 0);
  out.set(iv, SALT_LEN);
  out.set(c, SALT_LEN + IV_LEN);
  return wrap('e', out);
}

/** A sealed payload's parts. Null when it is too short, malformed or fails its checksum. */
function parts(payload: string): (box.Sealed & { salt: Uint8Array }) | null {
  if (!isSealed(payload)) return null;
  let all: Uint8Array;
  try {
    all = payload[0] === 'e' ? unwrap(payload).bytes : fromBase64Url(payload.slice(1));
  } catch {
    return null;
  }
  if (all.length < SALT_LEN + IV_LEN + 17) return null;
  return { salt: all.slice(0, SALT_LEN), iv: all.slice(SALT_LEN, SALT_LEN + IV_LEN), c: all.slice(SALT_LEN + IV_LEN) };
}

/** Whether a sealed payload is whole. A v2 payload is checked by its checksum, a v1 one only by its alphabet and least length. */
export const isWholeSeal = (payload: string): boolean => parts(payload) !== null;

async function open(key: CryptoKey, sealed: box.Sealed): Promise<{ flag: string; bytes: Uint8Array } | null> {
  const plain = await box.open(key, sealed);
  return plain && { flag: String.fromCharCode(plain[0]), bytes: plain.slice(1) };
}

/** Decrypts a sealed payload. Null for a wrong password or a damaged link, which AES-GCM cannot tell apart. The returned locker reuses the link's salt. */
export async function unseal(password: string, payload: string): Promise<{ locker: Locker; flag: string; bytes: Uint8Array } | null> {
  const p = parts(payload);
  if (!p) return null;
  const key = await keyFor(password, p.salt);
  const opened = await open(key, p);
  return opened ? { locker: { salt: p.salt, key }, ...opened } : null;
}

/** Decrypts with a locker from earlier this visit. Null when the salt or the key is not this link's. */
export async function unsealWith(locker: Locker, payload: string): Promise<{ flag: string; bytes: Uint8Array } | null> {
  const p = parts(payload);
  if (!p || p.salt.length !== locker.salt.length || p.salt.some((b, i) => b !== locker.salt[i])) return null;
  return open(locker.key, p);
}

/* ---------- a document's text, sealed and opened ---------- */

/** A document's text as its link's payload, sealed when there is a locker. */
export async function pack(text: string, locker: Locker | null): Promise<string> {
  if (!locker) return encodeDoc(text);
  const { flag, bytes } = packDoc(text);
  return seal(locker, flag, bytes);
}

/** The text in a decrypted payload, or null when the codec cannot read it. */
const unpacked = ({ flag, bytes }: { flag: string; bytes: Uint8Array }): string | null => {
  try {
    return unpackDoc(flag, bytes);
  } catch {
    return null;
  }
};

/** Tries a password on a sealed payload. Null when it does not open or holds no document. */
export async function unlock(password: string, payload: string): Promise<{ text: string; locker: Locker } | null> {
  const r = await unseal(password, payload);
  const text = r && unpacked(r);
  return !r || text === null ? null : { text, locker: r.locker };
}

/** Opens a sealed payload with a locker already held. Null when it does not open or holds no document. */
export async function reopenWith(locker: Locker, payload: string): Promise<string | null> {
  const r = await unsealWith(locker, payload);
  return r ? unpacked(r) : null;
}
