// The form of a link: "#/b2/<app>[.<view>][/<payload>][?d][&s=&x=]". v1's links, "#/v1/…", are still read.
import { test, expect } from 'vitest';
import { LINK, parseHash, routeHash, siteOf, withText } from '../src/kit/core/route.ts';

test('a document link reads back as it was written', () => {
  expect(LINK).toBe('#/b2/');
  expect(parseHash('#/v1/text/yABC')).toEqual({ app: 'text', payload: 'yABC', version: 1, view: '', display: false, arrived: null, sealed: false });
  expect(parseHash('#/v1/text.png/yABC')).toEqual({ app: 'text', payload: 'yABC', version: 1, view: 'png', display: false, arrived: null, sealed: false });
  expect(parseHash('#/v1/text')).toEqual({ app: 'text', payload: '', version: 1, view: '', display: false, arrived: null, sealed: false });
  expect(parseHash('#/v1/text/')).toEqual({ app: 'text', payload: '', version: 1, view: '', display: false, arrived: null, sealed: false });
  expect(parseHash('#/b2/text/x').version).toBe(2);
  expect(parseHash('').app).toBeNull();
  expect(parseHash('#/').app).toBeNull();
  expect(parseHash('#/v1/Text/x').app).toBeNull();
  expect(routeHash('text')).toBe('#/b2/text');
  expect(routeHash('text', 'wABC')).toBe('#/b2/text/wABC');
  expect(routeHash('text', 'wABC', 'pdf')).toBe('#/b2/text.pdf/wABC');
  // The payload of a v1 link that was not changed is still written as v1, so that the library finds it and an older
  // copy of the site can open it.
  expect(routeHash('text', 'yABC')).toBe('#/v1/text/yABC');
  expect(routeHash('text', 'EAbc', '', true)).toBe('#/v1/text/EAbc?d');
  expect(parseHash(routeHash('text', 'wABC', 'pdf'))).toEqual({ app: 'text', payload: 'wABC', version: 2, view: 'pdf', display: false, arrived: null, sealed: false });
});

test(`the Display Link's "?d" comes after the payload, also for a short link`, () => {
  expect(routeHash('text', 'wABC', '', true)).toBe('#/b2/text/wABC?d');
  expect(parseHash('#/v1/text/yABC?d')).toEqual({ app: 'text', payload: 'yABC', version: 1, view: '', display: true, arrived: null, sealed: false });
  expect(parseHash(routeHash('text', 'yABC'))!.display).toBe(false);
  // The shortener adds "?s=…" to the link it stored, which may already end in "?d".
  expect(parseHash('#/v1/text/yABC?d?s=abcdefg&x=1791000000000')).toEqual({
    app: 'text',
    payload: 'yABC',
    version: 1,
    view: '',
    display: true,
    arrived: { id: 'abcdefg', expires: 1791000000000 },
    sealed: false,
  });
});

test("a short link's arrival adds its id and expiry, and nothing else is read", () => {
  expect(parseHash('#/v1/text/yABC?s=abcdefg&x=1791000000000').arrived).toEqual({ id: 'abcdefg', expires: 1791000000000 });
  expect(parseHash('#/v1/text/yABC?s=abcdefg&x=soon').arrived).toBeNull();
  expect(parseHash('#/v1/text/yABC?x=1791000000000').arrived).toBeNull();
  expect(parseHash('#/v1/text/yABC?s=../etc&x=1').arrived).toBeNull();
  const arrived = { id: 'abcdefg', expires: 1791000000000 };
  expect(routeHash('text', 'wABC', '', false, arrived)).toBe('#/b2/text/wABC?s=abcdefg&x=1791000000000');
  const both = routeHash('text', 'wABC', '', true, arrived);
  expect(both).toBe('#/b2/text/wABC?d&s=abcdefg&x=1791000000000');
  expect(parseHash(both)).toEqual({ app: 'text', payload: 'wABC', version: 2, view: '', display: true, arrived, sealed: false });
  // Other keys in the query (k, o) are ignored.
  const old = parseHash(`#/v1/text/yABC?s=abcdefg&k=${'K'.repeat(43)}&o=${'O'.repeat(43)}&x=1791000000000`);
  expect(old).toEqual({ app: 'text', payload: 'yABC', version: 1, view: '', display: false, arrived, sealed: false });
  expect(Object.keys(old)).not.toContain('owned');
  expect(routeHash('text', 'yABC', '', false, arrived)).not.toMatch(/[?&][ko]=/);
});

test('an encrypted payload is recognized beside the other parts of the link', () => {
  expect(parseHash('#/v1/write/EAbc_-12').sealed).toBe(true);
  expect(parseHash('#/v1/write/EAbc_-12?d')).toMatchObject({ app: 'write', payload: 'EAbc_-12', display: true, sealed: true });
  expect(parseHash('#/v1/write/yAbc').sealed).toBe(false);
  expect(parseHash(routeHash('write', 'EAbc')).sealed).toBe(true);
});

test('a payload can have "~", or "-" as in older links', () => {
  expect(parseHash('#/v1/text/yA~b_C').payload).toBe('yA~b_C');
  expect(parseHash('#/v1/text/yA-b_C').payload).toBe('yA-b_C');
});

test('a compare link takes payloads with "~" or "-"', async () => {
  const { parseCompare, sideOf } = await import('../src/kit/ui/compare.ts');
  const { toBase64Url, decodeDoc } = await import('../src/kit/core/codec.ts');
  expect(parseCompare('#/compare/write/yA~b/write/yA-b')).toEqual([
    { app: 'write', payload: 'yA~b' },
    { app: 'write', payload: 'yA-b' },
  ]);
  // An uncompressed payload whose fourth character is 62.
  const payload = 'r' + toBase64Url(new TextEncoder().encode('>>>'));
  expect(payload).toBe('rPj4~');
  expect(decodeDoc(payload)).toBe('>>>');
  expect(sideOf(`https://tinylittleoffice.com/write/#/v1/write/${payload}`)).toEqual({ app: 'write', payload });
  expect(sideOf(`https://tinylittleoffice.com/write/#/v1/write/${payload.replace(/~/g, '-')}`)).toEqual({ app: 'write', payload: payload.replace(/~/g, '-') });
});

test('the chosen language is in the link as "lang", or absent if none was chosen', async () => {
  const { withLang } = await import('../src/kit/core/route.ts');
  expect(routeHash('write', 'wABC', '', false, null, 'ht')).toBe('#/b2/write/wABC?lang=ht');
  expect(parseHash('#/v1/write/yABC?lang=ht')).toEqual({ app: 'write', payload: 'yABC', version: 1, view: '', display: false, arrived: null, sealed: false, lang: 'ht' });
  expect(parseHash(routeHash('write', 'yABC'))).not.toHaveProperty('lang');
  expect(routeHash('write', 'wABC', '', false, null, null)).toBe('#/b2/write/wABC');
  // With the Display Link and the short link's expiry, each reads back.
  const all = routeHash('write', 'wABC', '', true, { id: 'abcdefg', expires: 1791000000000 }, 'pt-br');
  expect(all).toBe('#/b2/write/wABC?d&s=abcdefg&x=1791000000000&lang=pt-br');
  expect(parseHash(all)).toMatchObject({ display: true, arrived: { id: 'abcdefg', expires: 1791000000000 }, lang: 'pt-br' });
  expect(parseHash('#/v1/deck/yABC?show&lang=ar')).toMatchObject({ show: true, lang: 'ar' });
  expect(parseHash(routeHash('write', 'yABC', 'embed', false, null, 'ht'))).toMatchObject({ view: 'embed', lang: 'ht' });
  // The home page has it too. A value that is not a language tag is ignored.
  expect(parseHash('#/?lang=ht')).toMatchObject({ app: null, lang: 'ht' });
  expect(parseHash('#/?lang=<b>')).not.toHaveProperty('lang');
  // withLang on any address: the language is added, changed or removed, and the rest stays.
  expect(withLang('#/', 'ht')).toBe('#/?lang=ht');
  expect(withLang('', 'ht')).toBe('#/?lang=ht');
  expect(withLang('', null)).toBe('');
  expect(withLang('#/?lang=ht', null)).toBe('#/');
  expect(withLang('#/v1/write/yABC?d&lang=ht', 'fr')).toBe('#/v1/write/yABC?d&lang=fr');
  expect(withLang('#/v1/write/yABC?lang=ht&d', null)).toBe('#/v1/write/yABC?d');
  expect(withLang('#/v1/write/yABC', 'ht')).toBe('#/v1/write/yABC?lang=ht');
});

test('"&text" beside "?d" shows a Display Link as text, and can be added or removed', () => {
  expect(parseHash('#/v1/write/yABC?d&text').text).toBe(true);
  expect(parseHash('#/v1/write/yABC?d')).not.toHaveProperty('text');
  expect(withText('#/v1/write/yABC?d', true)).toBe('#/v1/write/yABC?d&text');
  expect(withText('#/v1/write/yABC?d&text', false)).toBe('#/v1/write/yABC?d');
  expect(withText('#/v1/write/yABC?d&s=abcdefg&x=123', true)).toBe('#/v1/write/yABC?d&s=abcdefg&x=123&text');
  expect(withText('#/v1/write/yABC?d&text&s=abcdefg&x=123', false)).toBe('#/v1/write/yABC?d&s=abcdefg&x=123');
  expect(withText('#/v1/write/yABC?d?s=abcdefg', true)).toBe('#/v1/write/yABC?d&s=abcdefg&text');
  expect(withText('#/v1/write/yABC', false)).toBe('#/v1/write/yABC');
});

test('a long payload has a "+" every 300 characters, for iMessage', () => {
  const payload = 'w' + 'AbC9'.repeat(200);
  const hash = routeHash('write', payload, '', true);
  expect(hash).toBe(`#/b2/write/${payload.slice(0, 300)}+${payload.slice(300, 600)}+${payload.slice(600)}?d`);
  expect(parseHash(hash)).toEqual({ app: 'write', payload, version: 2, view: '', display: true, arrived: null, sealed: false });
  expect(parseHash(`#/v1/write/${payload}?d`)).toEqual({ ...parseHash(hash), version: 1 });
  // Written again, a link has one break in each place.
  expect(routeHash('write', parseHash(hash).payload, '', true)).toBe(hash);
  // An encrypted payload has the same breaks.
  const sealed = 'E' + 'x'.repeat(400);
  expect(parseHash(routeHash('write', sealed))).toMatchObject({ payload: sealed, sealed: true });
  expect(routeHash('write', 'wABC')).toBe('#/b2/write/wABC');
});

// A document of the alphabet repeated, whose link had 495 letters and digits with no "~" or "_".
test('that link has no run of more than 300 letters and digits, and reads back whole', async () => {
  const { encodeDoc, decodeDoc } = await import('../src/kit/core/codec.ts');
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const doc = `---\ntitle: ${alphabet}\n---\n${alphabet.repeat(2000)}\n`;
  const hash = routeHash('write', encodeDoc(doc));
  expect(hash.length).toBeGreaterThan(600);
  const runs = hash.slice('#/b2/write/'.length).split('+');
  expect(Math.max(...runs.map((p) => p.length))).toBeLessThanOrEqual(300);
  expect(hash.endsWith('+')).toBe(false);
  expect(decodeDoc(parseHash(hash).payload)).toBe(doc);
});

test("the site's address is found from any page, at the root or under a path", () => {
  const isApp = (id: string) => ['write', 'outline', 'sheet'].includes(id);
  const hash = routeHash('outline', 'yABC');
  for (const site of ['https://tinylittleoffice.com/', 'https://aboard-io.github.io/tinylittleoffice/', 'http://localhost:4173/tinylittleoffice/']) {
    expect(siteOf(site, isApp), site).toBe(site);
    expect(siteOf(`${site}${hash}`, isApp), site).toBe(site);
    expect(siteOf(`${site}outline/${hash}`, isApp), site).toBe(site);
    expect(siteOf(`${site}outline/index.html${hash}`, isApp), site).toBe(site);
    expect(siteOf(`${site}embed/${hash}`, isApp), site).toBe(site);
    expect(siteOf(`${site}write/?lang=fr${hash}`, isApp), site).toBe(site);
    // A document's link made on one copy of the site opens on another, because only the fragment matters.
    expect(`${siteOf(`${site}outline/${hash}`, isApp)}outline/${hash}`).toBe(`${site}outline/${hash}`);
  }
  // A folder that is not an app belongs to the site, so the mirror's "/tinylittleoffice/" is not read as an app's page.
  expect(siteOf('https://aboard-io.github.io/tinylittleoffice/', isApp)).toBe('https://aboard-io.github.io/tinylittleoffice/');
  expect(siteOf('https://aboard-io.github.io/tinylittleoffice/network.html', isApp)).toBe('https://aboard-io.github.io/tinylittleoffice/');
});
