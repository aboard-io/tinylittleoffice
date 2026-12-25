// Comparing a live site with a commit's build (scripts/verify-deploy.ts, scripts/builds.ts), with a stub site.
import { test, expect } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstDifference, hashTree, sha256 } from '../scripts/builds.ts';
import { addressOf, compare, served, table, ours } from '../scripts/verify-deploy.ts';

const bytes = (s: string) => new TextEncoder().encode(s);

test('a build lists its files with their hashes, and two are compared by file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tlo-hash-'));
  try {
    mkdirSync(join(dir, 'write'));
    writeFileSync(join(dir, 'index.html'), 'home');
    writeFileSync(join(dir, 'write', 'index.html'), 'write');
    const a = hashTree(dir);
    expect([...a.keys()]).toEqual(['index.html', 'write/index.html']);
    expect(a.get('index.html')).toBe(sha256(bytes('home')));
    expect(firstDifference(a, new Map(a))).toBeNull();
    expect(firstDifference(a, new Map([...a, ['index.html', 'f'.repeat(64)]]))).toBe(`index.html: ${a.get('index.html')!.slice(0, 12)} in the first build, ffffffffffff in the second build`);
    expect(firstDifference(a, new Map([['index.html', a.get('index.html')!]]))).toBe('write/index.html: only in the first build');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('all files except _headers are requested, a page by its folder', () => {
  const built = new Map([
    ['_headers', 'x'],
    ['index.html', 'x'],
    ['text/index.html', 'x'],
    ['assets/a.js', 'x'],
  ]);
  expect(served(built)).toEqual(['index.html', 'text/index.html', 'assets/a.js']);
  expect(addressOf('https://example.com/', 'index.html')).toBe('https://example.com/');
  expect(addressOf('https://example.com/', 'text/index.html')).toBe('https://example.com/text/');
  expect(addressOf('https://example.com/office/', 'assets/a.js')).toBe('https://example.com/office/assets/a.js');
});

test('each file is the same, different, missing or could not be fetched', async () => {
  const site: Record<string, string> = { 'https://s.test/': 'home', 'https://s.test/a.js': 'changed' };
  const built = new Map([
    ['index.html', sha256(bytes('home'))],
    ['a.js', sha256(bytes('a'))],
    ['gone.js', sha256(bytes('gone'))],
    ['down.js', sha256(bytes('down'))],
  ]);
  const get = (async (url: string) => {
    if (url.endsWith('down.js')) throw new Error('offline');
    return url in site ? new Response(site[url]) : new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const rows = await compare('https://s.test/', built, get);
  expect(rows.map((r) => [r.path, r.status])).toEqual([
    ['index.html', 'same'],
    ['a.js', 'differs'],
    ['gone.js', '404'],
    ['down.js', 'failed: offline'],
  ]);
  const lines = table(rows).split('\n');
  expect(lines[0]).toMatch(/^file\s+built\s+live/);
  expect(lines[2]).toBe(`index.html  ${sha256(bytes('home')).slice(0, 12)}  ${sha256(bytes('home')).slice(0, 12)}  same`);
  expect(lines[4]).toBe(`gone.js     ${sha256(bytes('gone')).slice(0, 12)}  -             404`);
});

test('the bot-detection script that Cloudflare adds to a page is removed before hashing', async () => {
  const page = '<!doctype html><html><head><title>t</title></head><body>words</body></html>';
  const injected = page.replace(
    '</body>',
    `<script>(function(){function c(){var b=a.contentDocument;}window.__CF$cv$params={r:'a49',t:'MTc5'};var a=document.createElement('script');a.src='/cdn-cgi/challenge-platform/scripts/jsd/main.js';})();</script></body>`,
  );
  expect(new TextDecoder().decode(ours(bytes(injected), 'text/html; charset=utf-8'))).toBe(page);
  // Not HTML, or without that script: the bytes are unchanged.
  expect(ours(bytes(injected), 'text/javascript')).toEqual(bytes(injected));
  expect(ours(bytes(page), 'text/html')).toEqual(bytes(page));
  const built = new Map([['index.html', sha256(bytes(page))]]);
  const get = (async () => new Response(injected, { headers: { 'content-type': 'text/html; charset=utf-8' } })) as unknown as typeof fetch;
  expect((await compare('https://s.test/', built, get)).map((r) => r.status)).toEqual(['same']);
});
