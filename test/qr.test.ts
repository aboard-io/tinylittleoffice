// The QR code's structure, for short and long links.
import { test, expect } from 'vitest';
import { qrCode, qrSvg, QR_MAX_BYTES } from '../src/kit/draw/qr.ts';

test('a QR code of a link has the standard shape', () => {
  const small = qrCode(new TextEncoder().encode('https://tinylittleoffice.com/'));
  expect(small.length).toBe(25);
  // The finder patterns and the dark module are in the right places.
  expect(small[0][0] && small[0][6] && small[6][0] && !small[1][1] && small[3][3] && small[0][18] && small[18][0] && small[17][8]).toBe(true);
  expect(qrCode(new Uint8Array(2953)).length).toBe(177);
  expect(() => qrCode(new Uint8Array(QR_MAX_BYTES + 1))).toThrow();
  expect(qrSvg(new TextEncoder().encode('x')).startsWith('<svg')).toBe(true);
});

test('a link with "~" gives a code of the same size as one with "-"', () => {
  const utf8 = (s: string) => new TextEncoder().encode(s);
  for (const n of [40, 200, 1000]) {
    const payload = 'yA~_'.repeat(n / 4);
    const now = utf8(`https://tinylittleoffice.com/write/#/v1/write/${payload}`);
    const before = utf8(`https://tinylittleoffice.com/write/#/v1/write/${payload.replace(/~/g, '-')}`);
    expect(now.length).toBe(before.length);
    expect(qrCode(now).length).toBe(qrCode(before).length);
  }
});
