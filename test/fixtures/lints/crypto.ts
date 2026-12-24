// Encryption and randomness reached for outside src/kit/share/box.ts: the crypto lint finds each way below, and none
// of the words in a comment (crypto.subtle), a sentence or another name.
import { createHash } from 'node:crypto';

export const hash = (b: BufferSource) => globalThis.crypto.subtle.digest('SHA-256', b);
export const bytes = () => crypto.getRandomValues(new Uint8Array(12));
const handle = globalThis['crypto'];
const { subtle } = handle;
export const key = (raw: BufferSource) => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
export const id = () => Math.random().toString(36).slice(2);
const { random } = Math;
export const other = () => random() + createHash('sha1').digest('hex');

export const fine = { page: 'docs/crypto/password.md says crypto.subtle', most: Math.max(1, 2) };
