// What happens to a link: on this site it opens, elsewhere the guard asks first, and other kinds are refused.
import { describe, expect, test } from 'vitest';
import { leaving, where } from '../src/kit/ui/link-guard.ts';

const BASE = 'https://tinylittleoffice.com/write/#/v1/write/abc';

describe('leaving()', () => {
  test('a link on this site stays here', () => {
    expect(leaving('https://tinylittleoffice.com/#/v1/sheet/xyz', BASE)).toBeNull();
    expect(leaving('/text/', BASE)).toBeNull();
    expect(leaving('#/v1/deck', BASE)).toBeNull();
    expect(leaving('../', BASE)).toBeNull();
  });
  test('a file that this page made is its own', () => {
    expect(leaving('blob:https://tinylittleoffice.com/1234-5678', BASE)).toBeNull();
    expect(leaving('blob:https://elsewhere.example/1234', BASE)).toBe('refused');
  });
  test('the guard asks about another site, an email address or a phone number', () => {
    expect((leaving('https://example.com/a?b=1', BASE) as URL).hostname).toBe('example.com');
    expect((leaving('http://tinylittleoffice.com.evil.example/', BASE) as URL).hostname).toBe('tinylittleoffice.com.evil.example');
    expect((leaving('mailto:someone@example.com', BASE) as URL).protocol).toBe('mailto:');
    expect((leaving('tel:+15551234567', BASE) as URL).protocol).toBe('tel:');
    // A look-alike letter is shown as the browser encodes it.
    expect((leaving('https://exаmple.com/', BASE) as URL).hostname).toBe('xn--exmple-4nf.com');
  });
  test('other schemes do not open', () => {
    expect(leaving('javascript:alert(1)', BASE)).toBe('refused');
    expect(leaving('JavaScript:alert(1)', BASE)).toBe('refused');
    expect(leaving('data:text/html,<b>hi</b>', BASE)).toBe('refused');
    expect(leaving('file:///etc/passwd', BASE)).toBe('refused');
    expect(leaving('http://[bad', BASE)).toBe('refused');
  });
});

describe('where()', () => {
  test('a mailto: or tel: with hidden or bidi characters is refused', () => {
    // If it were drawn, this would read 'nhcr.info@speak-mail.ru' in WebKit, in Arabic.
    expect(where(new URL('mailto:%E2%80%AEur.liam-kaeps@ofni.rchnu'))).toBeNull();
    const tel = leaving('tel:\u2066+15551234567\u2069', BASE) as URL;
    expect(tel.protocol).toBe('tel:');
    expect(where(tel)).toBeNull();
    for (const c of ['\u061c', '\u200b', '\u200f', '\u202a', '\u2060', '\u2064', '\u2068', '\ufeff'])
      expect(where(new URL(`mailto:a${encodeURIComponent(c)}b@example.com`)), c.codePointAt(0)!.toString(16)).toBeNull();
  });
  test('an email or phone link is named by its address, and a web link by its host', () => {
    expect(where(new URL('mailto:hello@example.com'))?.name).toBe('hello@example.com');
    expect(where(new URL('tel:+15551234567'))?.name).toBe('+15551234567');
    const web = new URL('https://example.com/a\u202eb');
    expect(where(web)?.name).toBe('example.com');
    expect(web.href).toBe('https://example.com/a%E2%80%AEb');
  });
});
