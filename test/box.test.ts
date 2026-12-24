// The one place anything is encrypted (src/kit/share/box.ts), against published vectors, and each format on it
// (a password's, a short link's, a journal's) held to its properties: what was sealed opens to itself, and nothing
// else opens: not a bit changed anywhere, not a byte missing, not under another key, password or place. The short
// link's is opened by its landing page's own script too, the one decryption that is not the module's.
import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { fromBase64Url, toBase64Url, unwrap, wrap } from '../src/kit/core/codec.ts';
import * as box from '../src/kit/share/box.ts';
import { newLocker, seal, unseal, unsealWith } from '../src/kit/share/crypt.ts';
import { newSecret, openEntry, readerKeys, sealEntry, writerKeys, type Kind } from '../src/kit/share/journal.ts';
import { generatePassword } from '../src/kit/share/passwords.ts';
import { unshorten } from '../src/kit/share/short.ts';
import { land, shortener } from './landing.ts';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** The bytes with each of their bits changed, one at a time. */
const flips = (b: Uint8Array): Uint8Array[] => Array.from({ length: b.length * 8 }, (_, i) => b.map((x, at) => (at === i >> 3 ? x ^ (1 << (i & 7)) : x)));
/** The bytes cut short at every length. */
const cuts = (b: Uint8Array): Uint8Array[] => Array.from(b, (_, n) => b.slice(0, n));
/** How many of what was tried opened. */
const opened = async (tries: Promise<unknown>[]): Promise<number> => (await Promise.all(tries)).filter((r) => r !== null).length;

describe('against published vectors', () => {
  test('SHA-256 (FIPS 180-4, "abc") and HKDF-SHA-256 (RFC 5869, A.3: no salt, no info; the first 32 bytes)', async () => {
    expect(hex(await box.sha256(box.utf8('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const [ikm, none] = [new Uint8Array(22).fill(0x0b), new Uint8Array(0)];
    const okm = '8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d';
    expect(hex(await box.hkdfBytes(ikm, none, ''))).toBe(okm);
    // The key derived is the same 32 bytes: what one seals the other opens.
    const sealed = await box.seal(await box.hkdfKey(ikm, none, ''), box.utf8('x'));
    expect(text((await box.open(await box.keyOf(unhex(okm)), sealed))!)).toBe('x');
  });
  // McGrew and Viega, "The Galois/Counter Mode of Operation", test cases 13, 14 and 16: AES-256, a 96-bit IV.
  const K = 'feffe9928665731c6d6a8f9467308308'.repeat(2);
  const P = 'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39';
  test.each([
    ['nothing', '00'.repeat(32), '00'.repeat(12), '', undefined, '530f8afbc74536b9a963b4f1c4cb738b'],
    ['a block of zeros', '00'.repeat(32), '00'.repeat(12), '00'.repeat(16), undefined, 'cea7403d4d606b6e074ec5d3baf39d18d0d1c8a799996bf0265b98b5d48ab919'],
    [
      'additional data',
      K,
      'cafebabefacedbaddecaf888',
      P,
      'feedfacedeadbeeffeedfacedeadbeefabaddad2',
      '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f66276fc6ece0f4e1768cddf8853bb2d551b',
    ],
  ])('AES-256-GCM: %s', async (_name, k, iv, p, aad, c) => {
    const key = await box.keyOf(unhex(k));
    const context = aad === undefined ? undefined : unhex(aad);
    const sealed = await box.sealAtIvForTests(key, unhex(iv), unhex(p), context);
    expect(hex(sealed.c)).toBe(c);
    expect(hex((await box.open(key, sealed, context))!)).toBe(p);
  });
});

describe('the module', () => {
  test('no key it makes gives up its bytes, and a key or an IV of another length is refused', async () => {
    const [a, b] = [await box.keyOf(box.random(32)), await box.hkdfKey(box.random(32), box.random(16), 'x')];
    for (const key of [a, b]) {
      expect(key).toMatchObject({ extractable: false, algorithm: { name: 'AES-GCM', length: 256 } });
      await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
    }
    for (const n of [0, 16, 24, 31, 33]) await expect(box.keyOf(new Uint8Array(n))).rejects.toThrow('a key is 32 bytes');
    for (const n of [0, 11, 13, 16]) {
      await expect(box.sealAtIvForTests(a, new Uint8Array(n), box.utf8('x'))).rejects.toThrow('an IV is 12 bytes');
      expect(await box.open(a, { iv: new Uint8Array(n), c: new Uint8Array(40) })).toBeNull();
    }
  });
  test('any bytes open to themselves, under their key and their context alone', async () => {
    const bytes = fc.uint8Array({ maxLength: 600 });
    await fc.assert(
      fc.asyncProperty(bytes, bytes, bytes, async (plain, context, other) => {
        const key = await box.keyOf(box.random(32));
        const sealed = await box.seal(key, plain, context);
        expect(sealed.c).toHaveLength(plain.length + 16);
        expect(await box.open(key, sealed, context)).toEqual(plain);
        expect(await box.open(await box.keyOf(box.random(32)), sealed, context)).toBeNull();
        if (hex(other) !== hex(context)) expect(await box.open(key, sealed, other)).toBeNull();
      }),
      { numRuns: 100, examples: [[new Uint8Array(0), new Uint8Array(0), new Uint8Array(1)]] },
    );
  });
  test('a thousand seals of one thing under one key draw a thousand IVs, none of them zeros', async () => {
    const key = await box.keyOf(box.random(32));
    const sealed = await Promise.all(Array.from({ length: 1000 }, () => box.seal(key, box.utf8('x'))));
    expect(new Set([...sealed.map((s) => hex(s.iv)), '00'.repeat(12)]).size).toBe(1001);
    expect(new Set(sealed.map((s) => hex(s.c))).size).toBe(1000);
  });
});

/** Words of every length and script, the empty document, one byte and a lone character past ASCII among them. */
const words = fc.string({ unit: 'grapheme', maxLength: 200 });
const SOME = ['', 'x', 'é', 'שלום 👩‍👩‍👧 नमस्ते'];

describe('a document under a password', () => {
  test('opens to what was sealed, every flag, under its password alone', async () => {
    await fc.assert(
      fc.asyncProperty(words, fc.constantFrom('r', 'z', 'y'), async (doc, flag) => {
        const password = generatePassword();
        const payload = await seal(await newLocker(password), flag, box.utf8(doc));
        const got = await unseal(password, payload);
        expect(got && [got.flag, text(got.bytes)]).toEqual([flag, doc]);
        // Its own locker, given back by opening it, opens it too.
        expect(await unsealWith(got!.locker, payload)).toEqual({ flag, bytes: box.utf8(doc) });
        // One character of the password another, its case changed, or none.
        const at = doc.length % 5;
        const near = [password.slice(0, at) + (password[at] === 'a' ? 'b' : 'a') + password.slice(at + 1), password.toLowerCase(), password.replaceAll('-', ''), ''];
        expect(await opened(near.filter((p) => p !== password).map((p) => unseal(p, payload)))).toBe(0);
      }),
      { numRuns: 60, examples: SOME.map((s) => [s, 'r'] as [string, string]) },
    );
  });
  test('any bit changed in the salt, the IV, the ciphertext or the tag, and any cut, opens to nothing, though its checksum is right', async () => {
    const password = generatePassword();
    const bytes = unwrap(await seal(await newLocker(password), 'r', box.utf8('Hi'))).bytes;
    expect(bytes).toHaveLength(16 + 12 + 3 + 16);
    // As v2 writes them, with a checksum of the changed bytes, and as v1 did.
    for (const form of [(b: Uint8Array) => wrap('e', b), (b: Uint8Array) => 'E' + toBase64Url(b)]) {
      expect(await opened([unseal(password, form(bytes))])).toBe(1);
      expect(await opened(flips(bytes).map((b) => unseal(password, form(b))))).toBe(0);
      expect(await opened(cuts(bytes).map((b) => unseal(password, form(b))))).toBe(0);
    }
  });
});

describe('a journal’s entry', () => {
  const place = fc.record({ seq: fc.integer({ min: 1, max: 2 ** 31 }), kind: fc.constantFrom<Kind>('ops', 'snapshot') });
  test('opens to what was sealed, for a writer and a reader, at its journal, its place and its kind alone', async () => {
    await fc.assert(
      fc.asyncProperty(words, place, place, async (said, { seq, kind }, other) => {
        const w = await writerKeys(newSecret());
        const entry = await sealEntry(w, seq, kind, { text: said });
        expect(await openEntry(w, entry)).toEqual({ text: said });
        expect(await openEntry(await readerKeys(w.read), entry)).toEqual({ text: said });
        const away = [
          openEntry(w, { ...entry, kind: kind === 'ops' ? 'snapshot' : 'ops' }),
          openEntry(w, { ...entry, seq: seq + 1 }),
          // The same key told it is another journal's: the id is in what was sealed, not only in the key.
          openEntry({ ...w, id: w.id.slice(1) + 'A' }, entry),
          openEntry(await writerKeys(newSecret()), entry),
        ];
        if (other.seq !== seq) away.push(openEntry(w, { ...entry, ...other }));
        expect(await opened(away)).toBe(0);
      }),
      { numRuns: 60, examples: SOME.map((s) => [s, { seq: 1, kind: 'ops' }, { seq: 2, kind: 'ops' }] as [string, { seq: number; kind: Kind }, { seq: number; kind: Kind }]) },
    );
  });
  test('any bit changed in the IV, the ciphertext or the tag, and any cut, opens to nothing', async () => {
    const keys = await writerKeys(newSecret());
    const entry = await sealEntry(keys, 1, 'ops', 'x');
    const [iv, c] = [fromBase64Url(entry.iv), fromBase64Url(entry.c)];
    const tries = [...[...flips(iv), ...cuts(iv)].map((b) => ({ ...entry, iv: toBase64Url(b) })), ...[...flips(c), ...cuts(c)].map((b) => ({ ...entry, c: toBase64Url(b) }))];
    expect(tries.length).toBe(9 * (12 + 256 + 16));
    expect(await opened(tries.map((e) => openEntry(keys, e)))).toBe(0);
  });
});

describe('a short link', () => {
  const SITE = 'https://tinylittleoffice.com/write/#/v2/write/';
  const NO = { went: '', said: 'The key does not fit this link.' };
  test('what the kit seals the landing page’s own script opens, as the kit does, to the same link', async () => {
    const { store, service, short } = shortener();
    await fc.assert(
      fc.asyncProperty(words, async (said) => {
        const long = SITE + encodeURIComponent(said);
        const link = await short(long);
        const [id, key] = new URL(link).pathname.slice(1).concat(new URL(link).hash).split('#');
        const row = store.rows.get(id)!;
        expect(await unshorten(row.c, row.iv, key)).toBe(long);
        expect(await land(link, service)).toEqual({ went: `${long}?s=${id}&x=${row.exp}`, said: '' });
      }),
      { numRuns: 40, examples: SOME.map((s) => [s] as [string]) },
    );
  });
  test('text past ASCII comes out of both as it went in', async () => {
    const { store, short } = shortener();
    const link = await short(SITE + SOME[3]);
    const [row] = store.rows.values();
    expect(await unshorten(row.c, row.iv, link.split('#')[1])).toBe(SITE + SOME[3]);
  });
  test('any bit changed in the key, the IV, the ciphertext or the tag, and any cut, opens in neither', async () => {
    const { store, service, short } = shortener();
    const link = await short(SITE);
    const [[id, row]] = store.rows;
    const [at, key] = link.split('#');
    const spoiled = (s: string) => [...flips(fromBase64Url(s)), ...cuts(fromBase64Url(s)).slice(1)].map(toBase64Url);
    for (const k of spoiled(key)) {
      expect(await unshorten(row.c, row.iv, k)).toBeNull();
      expect(await land(`${at}#${k}`, service)).toEqual(NO);
    }
    for (const bad of [...spoiled(row.c).map((c) => ({ ...row, c })), ...spoiled(row.iv).map((iv) => ({ ...row, iv }))]) {
      expect(await unshorten(bad.c, bad.iv, key)).toBeNull();
      store.rows.set(id, bad);
      expect(await land(link, service)).toEqual(NO);
    }
  });
});
