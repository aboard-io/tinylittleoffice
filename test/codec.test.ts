// The link codec: round trips, the dictionary's effect on length, and a limit on the unpacked size.
import { test, expect } from 'vitest';
import { deflateSync, strToU8 } from 'fflate';
import { encodeDoc, decodeDoc, toBase64Url, fromBase64Url, budgetFor, unpackDoc, withBreaks, withoutBreaks, BREAK, BREAK_EVERY, DICTIONARY, MAX_DOC_BYTES, URL_LIMIT } from '../src/kit/core/codec.ts';

test('bytes survive base64url', () => {
  for (const len of [0, 1, 2, 3, 4, 5, 31, 100]) {
    const bytes = new Uint8Array(len).map((_, i) => (i * 37 + 11) & 255);
    const s = toBase64Url(bytes);
    expect(s).not.toMatch(/[+/=]/);
    expect(Array.from(fromBase64Url(s))).toEqual(Array.from(bytes));
  }
});

test('short and long documents survive the codec', () => {
  const docs = ['', 'hi', 'héllo wörld ✓', 'a\tb\n1\t2\n=SUM(A1:A2)', 'lorem ipsum '.repeat(200)];
  for (const d of docs) expect(decodeDoc(encodeDoc(d))).toBe(d);
});

test('repetitive text is compressed', () => {
  const d = 'The quick brown fox jumps over the lazy dog. '.repeat(40);
  const e = encodeDoc(d);
  expect(e[0]).toBe('w');
  expect(e.length).toBeLessThan(d.length / 4);
});

test("a tiny document is a few characters, and v1's raw form can still be read", () => {
  expect(encodeDoc('x').length).toBeLessThanOrEqual(9);
  expect(decodeDoc('r' + toBase64Url(strToU8('x')))).toBe('x');
});

test('garbage decodes to an empty document', () => {
  expect(decodeDoc('zzz!!')).toBe('');
  expect(decodeDoc('q')).toBe('');
});

test('budget', () => {
  const b = budgetFor('https://example.com/#/b2/text/');
  expect(b.available).toBe(URL_LIMIT - 'https://example.com/#/b2/text/'.length);
});

test('the dictionary shortens documents, and links without it can still be read', () => {
  const memo = '# Quarterly memo\nThe team will meet on Monday to review the launch plan and the budget for next month.\n- Design review';
  const e = encodeDoc(memo);
  expect(e[0]).toBe('w');
  expect(decodeDoc(e)).toBe(memo);
  const old = 'z' + toBase64Url(deflateSync(strToU8(memo), { level: 9, mem: 12 }));
  expect(decodeDoc(old)).toBe(memo);
  expect(e.length).toBeLessThan(old.length * 0.8);
  expect(decodeDoc('y' + toBase64Url(deflateSync(strToU8(memo), { level: 9, mem: 12, dictionary: DICTIONARY })))).toBe(memo);
  // Frozen: a payload made today must decode in all later versions.
  expect(decodeDoc(encodeDoc('Launch plan for the team meeting on Monday'))).toBe('Launch plan for the team meeting on Monday');
});

test('the dictionary has America/New_York, which the templates use', () => {
  const text = new TextDecoder().decode(DICTIONARY);
  expect(text).toContain('zone: America/New_York\n');
  expect(text).not.toContain('Europe/London');
});

test('a link that would unpack to a huge document is refused', () => {
  const bomb = deflateSync(new Uint8Array(4 * MAX_DOC_BYTES), { level: 9 });
  expect(bomb.length).toBeLessThan(20_000);
  expect(() => unpackDoc('z', bomb)).toThrow(/too large/);
  // It is given up at the limit, before the broken end is reached.
  bomb.fill(255, bomb.length - 100);
  expect(() => unpackDoc('z', bomb)).toThrow(/too large/);
  const big = 'x'.repeat(MAX_DOC_BYTES / 4);
  expect(unpackDoc('z', deflateSync(new TextEncoder().encode(big)))).toBe(big);
});

// A line can be broken at a hyphen (UAX #14 class HY), so mail and chat programs cut links that had them. The 63rd
// character is "~", where no program breaks a line.
test('base64url uses "~" and "_" for 62 and 63, and all bytes survive', () => {
  const every = Uint8Array.from({ length: 256 * 3 }, (_, i) => (i % 3 === 0 ? i / 3 : (i * 151) & 255));
  const s = toBase64Url(every);
  expect(s).not.toContain('-');
  expect(s).toContain('~');
  expect(s).toContain('_');
  expect(toBase64Url(new Uint8Array([0xfb, 0xff]))).toBe('~_8');
  expect(Array.from(fromBase64Url(s))).toEqual(Array.from(every));
});

test('a link with "-" from before "~" reads to the same bytes', () => {
  expect(Array.from(fromBase64Url('-_8'))).toEqual([0xfb, 0xff]);
  const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 97 + 3) & 255);
  const now = toBase64Url(bytes);
  expect(Array.from(fromBase64Url(now.replace(/~/g, '-')))).toEqual(Array.from(bytes));
  const doc = 'A document from before. '.repeat(30) + 'é✓';
  expect(decodeDoc(encodeDoc(doc).replace(/~/g, '-'))).toBe(doc);
  expect(() => fromBase64Url('ab.c')).toThrow();
});

test('encodeDoc writes no hyphen, even for random text', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let n = 0; n < 20; n++) {
    const doc = Array.from({ length: 200 + n * 37 }, () => String.fromCharCode(32 + Math.floor(rand() * 0x2fd0))).join('');
    const link = encodeDoc(doc);
    expect(link).not.toContain('-');
    expect(decodeDoc(link)).toBe(doc);
  }
});

test('a payload has a "+" every 300 characters, so that iMessage accepts the link', () => {
  const run = (s: string) => Math.max(0, ...(s.match(/[A-Za-z0-9]+/g) ?? []).map((m) => m.length));
  // An uncompressed payload of plain words is only letters and digits, a run that iMessage does not make a link of.
  const doc = 'This line of text is the whole document. '.repeat(40);
  const bare = 'r' + toBase64Url(new TextEncoder().encode(doc));
  expect(run(bare)).toBe(bare.length);
  expect(bare.length).toBeGreaterThan(2 * BREAK_EVERY);
  const broken = withBreaks(bare);
  const parts = broken.split(BREAK);
  expect(parts.slice(0, -1).every((p) => p.length === BREAK_EVERY)).toBe(true);
  expect(parts.at(-1)!.length).toBeGreaterThan(0);
  expect(parts.at(-1)!.length).toBeLessThanOrEqual(BREAK_EVERY);
  expect(run(broken)).toBe(BREAK_EVERY);
  expect(broken.endsWith(BREAK)).toBe(false);
  expect(withoutBreaks(broken)).toBe(bare);
  expect(withBreaks(broken)).toBe(broken);
  expect(withoutBreaks(broken.replace(/\+/g, '%2B'))).toBe(bare);
  // The codec reads it with or without the breaks.
  expect(decodeDoc(broken)).toBe(doc);
  expect(decodeDoc(bare)).toBe(doc);
  // A payload of 300 characters or fewer has none.
  expect(withBreaks('y' + 'A'.repeat(299))).toBe('y' + 'A'.repeat(299));
  expect(withBreaks('y' + 'A'.repeat(300))).toBe('y' + 'A'.repeat(299) + '+A');
});
