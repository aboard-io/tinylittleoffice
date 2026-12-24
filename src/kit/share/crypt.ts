/**
 * A password on a document. The packed text (kit/core/codec.ts) is encrypted with AES-256-GCM under a key
 * derived from the password by one HKDF-SHA-256 pass, and the link carries
 *   e<crc><base62(salt[16] | iv[12] | ciphertext)>
 * (v2's shape, kit/core/codec.ts wrap: the checksum tells a link cut short from a wrong password, before any is
 * asked for; v1's links carried E<base64url(…)>, and open as they did), where the plaintext is the codec's flag byte followed by the packed bytes, so the tag authenticates the
 * flag too. Every password is one the app made (kit/share/passwords.ts: about 145 random bits), so the password is
 * the entropy and the KDF only turns it into a key: there is nothing to stretch, and opening costs a phone
 * nothing. Each edit is sealed under a fresh IV (box.ts). docs/crypto/password.md gives the layout and why it is sound.
 */
import * as box from './box.ts';
import { encodeDoc, fromBase64Url, isSealed, packDoc, unpackDoc, unwrap, wrap } from '../core/codec.ts';

/** HKDF's info: names the format, so this key is for nothing else. */
const INFO = 'tinylittleoffice sealed v1';
const SALT_LEN = 16;
const IV_LEN = 12;

/** A password's key and the salt it was derived with: what re-seals a document without asking again. */
export interface Locker {
  salt: Uint8Array;
  key: CryptoKey;
}

/** The key for a password and a salt: HKDF-SHA-256 over the password's NFKC bytes (as it is typed to open), the salt as HKDF's salt. */
const keyFor = (password: string, salt: Uint8Array): Promise<CryptoKey> => box.hkdfKey(box.utf8(password.normalize('NFKC')), salt, INFO);

/** A fresh locker for a new password. */
export async function newLocker(password: string): Promise<Locker> {
  const salt = box.random(SALT_LEN);
  return { salt, key: await keyFor(password, salt) };
}

/** Encrypt a flag and bytes into a link's payload, under a fresh IV. */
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

/** A sealed payload's parts, or null for one too short, or not its version's text, or (v2) whose checksum fails. */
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

/** Whether a payload has a sealed payload's shape at all: "e" and its checksum (v1: "E" and base64url), and at least a salt, an IV, a flag and a tag. A link cut short in a chat fails here, before any password is asked for. */
export const isWholeSeal = (payload: string): boolean => parts(payload) !== null;

async function open(key: CryptoKey, sealed: box.Sealed): Promise<{ flag: string; bytes: Uint8Array } | null> {
  const plain = await box.open(key, sealed);
  return plain && { flag: String.fromCharCode(plain[0]), bytes: plain.slice(1) };
}

/**
 * Decrypt a sealed payload. Null for a wrong password or a damaged link (AES-GCM cannot tell the two apart).
 * The locker returned reuses the link's salt, so later edits are re-sealed without deriving again.
 */
export async function unseal(password: string, payload: string): Promise<{ locker: Locker; flag: string; bytes: Uint8Array } | null> {
  const p = parts(payload);
  if (!p) return null;
  const key = await keyFor(password, p.salt);
  const opened = await open(key, p);
  return opened ? { locker: { salt: p.salt, key }, ...opened } : null;
}

/** Decrypt with a locker already held (the same document met again this visit): null unless its salt is the link's and the key fits. */
export async function unsealWith(locker: Locker, payload: string): Promise<{ flag: string; bytes: Uint8Array } | null> {
  const p = parts(payload);
  if (!p || p.salt.length !== locker.salt.length || p.salt.some((b, i) => b !== locker.salt[i])) return null;
  return open(locker.key, p);
}

/* ---------- a document's text, sealed and opened ---------- */

/** A document's text as its link's payload: sealed under the locker when there is one. */
export async function pack(text: string, locker: Locker | null): Promise<string> {
  if (!locker) return encodeDoc(text);
  const { flag, bytes } = packDoc(text);
  return seal(locker, flag, bytes);
}

/** What a seal held, as a document's text, or null when it is not one the codec reads (a seal made of other bytes under the password). */
const unpacked = ({ flag, bytes }: { flag: string; bytes: Uint8Array }): string | null => {
  try {
    return unpackDoc(flag, bytes);
  } catch {
    return null;
  }
};

/** A password tried on a sealed payload: the text and its locker, or null when it is not the password, or the seal holds no document. */
export async function unlock(password: string, payload: string): Promise<{ text: string; locker: Locker } | null> {
  const r = await unseal(password, payload);
  const text = r && unpacked(r);
  return !r || text === null ? null : { text, locker: r.locker };
}

/** A sealed payload opened by a locker already held: the text, or null when the locker is not its or the seal holds no document. */
export async function reopenWith(locker: Locker, payload: string): Promise<string | null> {
  const r = await unsealWith(locker, payload);
  return r ? unpacked(r) : null;
}
