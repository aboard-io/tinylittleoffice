// What leaves the browser when a document is made a short link, sealed under a password, sealed again after an edit
// and opened again: ciphertext, and no word, link, key or password in any form a leak would take. Every request is
// recorded outside the page, by the browser's own record (test/egress.ts), so a way out the page's code finds, or a
// dependency's, is seen like any other; and what the page leaves on the device is swept for the same secrets. The
// shortener answering is the real one, its landing page opened in a tab of its own at its own address. The leaks made
// on purpose at the end must each be found, so the test is known to see what it says it sees. What carries the link
// itself (a chat, the browser's history) is not covered: docs/threat-model.md.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { commands } from 'vitest/browser';
import { link, mount, openShare, until } from './helpers.ts';
import type { egressCommands, Sent } from '../egress.ts';
import { encodeDoc, unwrap, fromBase64Url } from '../../src/kit/core/codec.ts';
import { NETWORK } from '../../src/kit/core/network.ts';
import { parseHash } from '../../src/kit/core/route.ts';
import { setKeeping, store } from '../../src/kit/core/store.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import { forgetOpened, lockedFence } from '../../src/kit/share/locked.ts';
import { lockWith, setPrivate } from '../../src/kit/share/privacy.ts';
import { pack } from '../../src/kit/share/crypt.ts';
import { generatePassword } from '../../src/kit/share/passwords.ts';
import type { ToText } from '../../src/kit/text/text.ts';
import { write } from '../../src/doc/index.ts';

type Told<F> = F extends (ctx: never, ...args: infer A) => infer R ? (...args: A) => R : never;
const { egressStart, egressClear, egressSent, egressStop, egressVisit } = commands as unknown as { [K in keyof typeof egressCommands]: Told<(typeof egressCommands)[K]> };

/* ---------- a secret, in whatever form it left ---------- */

const bytesOf = (s: string) => new TextEncoder().encode(s);
/** Bytes as text of one character each, so that words and raw bytes are looked for alike. */
const plain = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join('');
/** A secret in twelve-byte pieces: half a key is a leak too. (What is left over at the end goes with the last.) */
const pieces = (b: Uint8Array) => Array.from({ length: Math.max(1, Math.floor(b.length / 12)) }, (_, i, all = Math.floor(b.length / 12)) => b.slice(i * 12, i + 1 >= all ? b.length : (i + 1) * 12));
/** The characters of base64 the bytes alone decide, wherever in a longer text they fall: at each of the three places a byte can. */
const base64 = (b: Uint8Array) => [0, 1, 2].map((o) => btoa('\0'.repeat(o) + plain(b)).slice(Math.ceil((8 * o) / 6), Math.floor((8 * (o + b.length)) / 6)));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** A text as it is, and with what a URL, a form or JSON writes undone, one in another too. */
function readings(text: string): Set<string> {
  const undo = [
    (s: string) => s.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))),
    (s: string) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => plain(bytesOf(String.fromCharCode(parseInt(h, 16))))).replace(/\\(.)/g, '$1'),
    (s: string) => s.replace(/\+/g, ' '),
  ];
  const all = new Set([plain(bytesOf(text))]);
  for (let depth = 0; depth < 2; depth++) for (const s of [...all]) for (const f of undo) all.add(f(s));
  return all;
}
/** The names of the secrets a text holds: raw, percent-encoded or JSON's, base64 or base64url (with "-", or "~" as links have it) or hex, whole or a piece. Case is let go, as a host's name lets it go. */
function secretsIn(text: string, secrets: Record<string, string | Uint8Array>): string[] {
  const forms = [...readings(text)].map((s) => s.toLowerCase()).flatMap((s) => [s, s.replace(/[-~]/g, '+').replace(/_/g, '/')]);
  return Object.keys(secrets).filter((name) => {
    const secret = secrets[name];
    const needles = pieces(typeof secret === 'string' ? bytesOf(secret) : secret).flatMap((p) => [plain(p), hex(p), ...base64(p)]);
    return needles.some((n) => forms.some((s) => s.includes(n.toLowerCase())));
  });
}

/** Everything of this origin's on the device, as text. */
async function kept(): Promise<string> {
  const out: unknown[] = [{ ...localStorage }, { ...sessionStorage }, document.cookie, document.referrer, history.state];
  for (const { name } of await indexedDB.databases()) {
    const db = await done(indexedDB.open(name!));
    for (const s of db.objectStoreNames) out.push(await done(db.transaction(s).objectStore(s).getAll()), await done(db.transaction(s).objectStore(s).getAllKeys()));
    db.close();
  }
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const r of await cache.keys()) out.push(r.url, await (await cache.match(r))!.text());
  }
  return JSON.stringify(out, (_, v) => (v instanceof ArrayBuffer ? hex(new Uint8Array(v)) : ArrayBuffer.isView(v) ? hex(new Uint8Array(v.buffer)) : v));
}
const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))));

/** What was sent, held to all of it: no secret anywhere, only hosts the site lists, and nothing but the shortener's POST with a body or a method that writes. */
async function nothingLeft(secrets: Record<string, string | Uint8Array>, posts: number): Promise<Sent[]> {
  // One request of the test's own, last: the record was still being kept when everything before it was done.
  await fetch('/favicon.svg?last');
  const sent = await egressSent();
  expect(sent.at(-1)?.url).toBe(`${location.origin}/favicon.svg?last`);
  expect(sent.filter((r) => secretsIn(`${r.url}\n${r.headers}\n${r.body}`, secrets).length)).toEqual([]);
  expect(secretsIn(await kept(), secrets), 'on the device').toEqual([]);
  const hosts = new Set([location.host, ...Object.values(NETWORK).map((n) => n.host)]);
  expect(sent.filter((r) => /^http/.test(r.url) && !hosts.has(new URL(r.url).host))).toEqual([]);
  const writes = sent.filter((r) => r.body || !['GET', 'HEAD', 'OPTIONS'].includes(r.method));
  expect(writes.map((r) => [r.method, r.url, Object.keys(JSON.parse(r.body)).sort()])).toEqual(
    Array.from({ length: posts }, () => ['POST', 'https://tinier.tinylittleoffice.com/api', ['c', 'iv', 'ttl']]),
  );
  return writes;
}

/* ---------- the flows ---------- */

const WORDS = 'The zebra crossing at Łódź closes on Tuesday';
const TITLE = 'Quarterly redundancies';
const DOC = `---\ntitle: ${TITLE}\n---\n${WORDS}\n`;
const payload = () => parseHash(location.hash).payload;

beforeAll(() => egressStart(location.origin));
afterAll(() => egressStop());
beforeEach(async () => {
  await setPrivate(true);
  await egressClear();
});
afterEach(() => {
  forgetOpened();
  setKeeping(false);
  for (const k of store.keys()) store.remove(k);
  document.querySelectorAll('to-dialog').forEach((d) => d.remove());
  history.replaceState(null, '', location.pathname);
});

const drawn = (shell: ToShell) => until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
async function press(root: ParentNode, selector: string) {
  await until(() => !!root.querySelector(selector), `${selector} never came`);
  root.querySelector<HTMLElement>(selector)!.click();
}
/** Words typed at the start of the document, and the link brought up to them. */
async function type(shell: ToShell, words: string) {
  const before = payload();
  const text = shell.querySelector<ToText>('to-text')!;
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  for (const ch of words) {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
  link();
  await until(() => payload() !== before, 'the link never followed the edit');
}
async function unlock(root: ParentNode, password: string) {
  await until(() => !!root.querySelector('.to-unlock-dialog dialog[open] .to-unlock-field'), 'no password was asked for');
  const field = root.querySelector<HTMLInputElement>('.to-unlock-dialog dialog[open] .to-unlock-field')!;
  field.value = password;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  root.querySelector<HTMLButtonElement>('.to-unlock-dialog dialog[open] .to-unlock-go')!.click();
}
/** The key a password gives a sealed link, worked out here with WebCrypto alone (docs/crypto/password.md). */
async function keyBytes(password: string, sealed: string): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', bytesOf(password.normalize('NFKC')), 'HKDF', false, ['deriveBits']);
  const salt = unwrap(sealed).bytes.slice(0, 16);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: bytesOf('tinylittleoffice sealed v1') }, base, 256));
}

test('a short link, made in Share and opened at the shortener’s own page: one POST of ciphertext, its IV and a lifetime, and the key goes nowhere', async () => {
  const shell = await mount(`#/b2/write/${encodeDoc(DOC)}`);
  await drawn(shell);
  await openShare(shell);
  await press(shell, '.to-share-short .to-make');
  await until(() => !!shell.querySelector('.to-short-field'), 'no short link came');
  const short = shell.querySelector<HTMLInputElement>('.to-short-field')!.value;
  const key = short.split('#')[1];
  // Opened as anyone would: the page decrypts, and goes to the document, its key left behind.
  const visit = await egressVisit(short);
  expect(visit.at.startsWith(`${shell.link}?s=`), visit.at).toBe(true);
  const secrets = { words: WORDS, title: TITLE, 'the long link': shell.link.split('#')[1], payload: payload(), key, 'the key’s bytes': fromBase64Url(key) };
  expect(secretsIn(visit.kept, secrets)).toEqual([]);
  const [post] = await nothingLeft(secrets, 1);
  // What was sent is what the key opens: ciphertext, and the document's own.
  const { c, iv, ttl } = JSON.parse(post.body);
  expect(ttl).toBe(7 * 86400);
  const raw = await crypto.subtle.importKey('raw', Uint8Array.from(fromBase64Url(key)), 'AES-GCM', false, ['decrypt']);
  const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(fromBase64Url(iv)) }, raw, Uint8Array.from(fromBase64Url(c)));
  expect(new TextDecoder().decode(opened)).toBe(shell.link);
});

test('a password set, the document edited, the sealed link opened again, with Save in browser on: nothing is sent, and the device keeps ciphertext', async () => {
  setKeeping(true);
  const plainLink = encodeDoc(DOC);
  const shell = await mount(`#/b2/write/${plainLink}`);
  await drawn(shell);
  // Kept while it was plain, so that its sealing must take the plain one off the device.
  shell.keepNow();
  expect(secretsIn(await kept(), { title: TITLE })).toEqual(['title']);
  await openShare(shell);
  await press(shell, '.to-password-open');
  await until(() => !!shell.querySelector('.to-password-dialog dialog[open]'));
  const password = shell.querySelector<HTMLInputElement>('.to-password-made')!.value;
  await press(shell, '.to-password-set');
  await until(() => parseHash(location.hash).sealed, 'the document was never sealed');
  const first = payload();
  await type(shell, 'Also: ');
  const second = payload();
  // Sealed again under the same key, with an IV of its own.
  const [a, b] = [first, second].map((p) => unwrap(p).bytes);
  expect(hex(b.slice(0, 16))).toBe(hex(a.slice(0, 16)));
  expect(hex(b.slice(16, 28))).not.toBe(hex(a.slice(16, 28)));
  shell.keepNow();
  // Opened in a visit that has forgotten the key.
  await setPrivate(true);
  setKeeping(true);
  const again = await mount(`#/b2/write/${second}`);
  await unlock(again, password);
  await drawn(again);
  expect(again.textContent).toContain('Also: ');
  again.keepNow();
  expect(localStorage.getItem('tinyoffice.library'), 'it is kept').toContain(second.slice(0, 40));
  await nothingLeft(
    { words: WORDS, title: TITLE, 'the plain link': plainLink, password, 'the password without dashes': password.replaceAll('-', ''), 'the key’s bytes': await keyBytes(password, second) },
    0,
  );
});

test('a locked document placed in another, opened there: its words stay in memory', async () => {
  const password = generatePassword();
  const sealed = await pack(DOC, await lockWith(password));
  const outer = write({ head: {}, blocks: [{ k: 'p', runs: [{ t: 'Before' }] }, lockedFence('write', sealed)] });
  const shell = await mount(`#/b2/write/${encodeDoc(outer)}`);
  await press(shell, 'to-locked-doc .to-locked-open');
  await unlock(document, password);
  await until(() => !!shell.querySelector('to-locked-doc svg')?.textContent?.includes('zebra'), 'it never opened');
  await nothingLeft({ words: WORDS, title: TITLE, password, 'the key’s bytes': await keyBytes(password, sealed) }, 0);
});

/* ---------- the leaks it must find ---------- */

const KEY = 'q7Rk~2_Zx81LmNfT0aWcYb5uHdEoVgSj3iPnKt6MwQA';
const PASSWORD = 'k7Rwm-Xq9Pz-aB3cD-eF5gH-jK7mN';
const SECRETS = { words: WORDS, key: KEY, 'the key’s bytes': fromBase64Url(KEY), password: PASSWORD };
const AWAY = 'https://elsewhere.example/';
const url64 = (s: string) =>
  btoa(plain(bytesOf(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');

const LEAKS: [string, string, () => unknown][] = [
  ['the key in a query string', 'key', () => fetch(`${AWAY}?k=${KEY}`)],
  ['the key’s first half, in a path of our own', 'key', () => fetch(`/${KEY.slice(0, 21)}`)],
  ['the key’s bytes in hex, in a header', 'the key’s bytes', () => fetch(AWAY, { headers: { 'x-trace': hex(fromBase64Url(KEY)) } })],
  ['the words percent-encoded, as a picture’s address', 'words', () => (new Image().src = `${AWAY}p.png?t=${encodeURIComponent(WORDS)}`)],
  [
    'the words in base64url amid others, in a stylesheet’s address',
    'words',
    () => document.body.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${AWAY}${url64(`x{"d":"${WORDS}"}`)}.css` })),
  ],
  [
    'the words in JSON, in a beacon',
    'words',
    () =>
      navigator.sendBeacon(
        AWAY,
        JSON.stringify({ d: WORDS }).replace(/[^ -~]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`),
      ),
  ],
  ['the password in a form’s body', 'password', () => fetch(AWAY, { method: 'POST', body: new URLSearchParams({ p: PASSWORD }) })],
  ['the password down a socket', 'password', () => socket(PASSWORD)],
  ['the password in a frame’s address', 'password', () => document.body.append(Object.assign(document.createElement('iframe'), { src: AWAY + PASSWORD }))],
];
const socket = (said: string) =>
  new Promise<void>((ok) => {
    const ws = new WebSocket('wss://elsewhere.example/');
    ws.onopen = () => (ws.send(said), ws.close());
    ws.onclose = () => ok();
  });

test.each(LEAKS)('a leak is found: %s', async (_name, secret, leak) => {
  document.body.innerHTML = '';
  await leak();
  // Seen once the browser has asked: a picture, a frame or a beacon goes a moment after.
  await expect.poll(async () => (await egressSent()).flatMap((r) => secretsIn(`${r.url}\n${r.headers}\n${r.body}`, SECRETS))).toContain(secret);
  document.body.innerHTML = '';
});

const KEPT: [string, string, () => unknown, () => unknown][] = [
  ['the words in localStorage', 'words', () => localStorage.setItem('egress-leak', WORDS), () => localStorage.removeItem('egress-leak')],
  ['the key in sessionStorage', 'key', () => sessionStorage.setItem('egress-leak', JSON.stringify({ k: KEY })), () => sessionStorage.removeItem('egress-leak')],
  ['the password in a cookie', 'password', () => (document.cookie = `egress-leak=${PASSWORD}`), () => (document.cookie = 'egress-leak=; max-age=0')],
  ['the words in the history’s state', 'words', () => history.replaceState({ d: WORDS }, ''), () => history.replaceState(null, '')],
  [
    'the key’s bytes in IndexedDB',
    'the key’s bytes',
    async () => {
      const opening = indexedDB.open('egress-leak');
      opening.onupgradeneeded = () => opening.result.createObjectStore('s').put(fromBase64Url(KEY), 'k');
      (await done(opening)).close();
    },
    () => done(indexedDB.deleteDatabase('egress-leak')),
  ],
  ['the words in a cache', 'words', async () => (await caches.open('egress-leak')).put('/x', new Response(WORDS)), () => caches.delete('egress-leak')],
];
test.each(KEPT)('something kept is found: %s', async (_name, secret, keep, clear) => {
  expect(secretsIn(await kept(), SECRETS)).toEqual([]);
  try {
    await keep();
    expect(secretsIn(await kept(), SECRETS)).toContain(secret);
  } finally {
    await clear();
  }
});

test('what is no leak is none: ciphertext, a key’s neighbor, the words of another document', () => {
  for (const s of ['', url64(plain(crypto.getRandomValues(new Uint8Array(4000)))), KEY.split('').reverse().join(''), 'The crossing is open on Tuesday', PASSWORD.slice(0, 11)])
    expect(secretsIn(s, SECRETS)).toEqual([]);
});
