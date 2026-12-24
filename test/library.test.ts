// The library of kept documents: newest first, one per hash, nothing lost when full, nothing at all under Private.
import { test, expect, beforeEach, vi } from 'vitest';

/** localStorage as a Map, with a quota in characters to fill. */
class Mem {
  map = new Map<string, string>();
  quota = Infinity;
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new DOMException('full', 'QuotaExceededError');
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}
const mem = new Mem();
// Object.keys(localStorage) is how the store lists its keys: a Proxy shows the Map's.
const ls = new Proxy(mem, {
  ownKeys: (t) => [...t.map.keys()],
  getOwnPropertyDescriptor: (t, k) => (typeof k === 'string' && t.map.has(k) ? { enumerable: true, configurable: true, value: t.map.get(k) } : undefined),
});
Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });

const { library, keep, forget, forgetAll, firstWords, ago, keepAll, Keeper } = await import('../src/kit/share/library.ts');
const { routeHash } = await import('../src/kit/core/route.ts');
const { setKeeping } = await import('../src/kit/core/store.ts');

const entry = (id: string, at: number, hash = `#/v1/write/y${id}`) => ({ id, app: 'write', title: id, hash, at });

beforeEach(() => {
  mem.clear();
  mem.quota = Infinity;
  setKeeping(true);
});

test('kept newest first; the same id is updated in place', () => {
  keep(entry('a', 1));
  keep(entry('b', 3));
  keep(entry('c', 2));
  expect(library().map((k) => k.id)).toEqual(['b', 'c', 'a']);
  keep({ ...entry('a', 4), hash: '#/v1/write/ynew', title: 'A, again' });
  expect(library().map((k) => k.id)).toEqual(['a', 'b', 'c']);
  expect(library()[0].title).toBe('A, again');
});

test('entries with the same hash collapse into one, the newest', () => {
  keep(entry('a', 1, '#/v1/write/ysame'));
  keep(entry('b', 2, '#/v1/write/ysame'));
  expect(library().map((k) => k.id)).toEqual(['b']);
});

test('forget one, forget all', () => {
  keep(entry('a', 1));
  keep(entry('b', 2));
  forget('a');
  expect(library().map((k) => k.id)).toEqual(['b']);
  forgetAll();
  expect(library()).toEqual([]);
  expect(mem.getItem('tinyoffice.library')).toBeNull();
});

test('when storage is full nothing kept is lost: the new document is refused and the person told, once; there is room again after one is forgotten', () => {
  for (let i = 0; i < 500; i++) expect(keep(entry(`d${i}`, i))).toBe(true);
  expect(library()).toHaveLength(500);
  mem.quota = mem.getItem('tinyoffice.library')!.length;
  const before = mem.getItem('tinyoffice.library');
  expect(keep(entry('new', 10_000))).toBe(false);
  expect(mem.getItem('tinyoffice.library')).toBe(before);

  const said: string[] = [];
  const page = Object.assign(new EventTarget(), { setTimeout });
  page.addEventListener('to-toast', (e) => said.push((e as CustomEvent<string>).detail));
  vi.stubGlobal('window', page);
  const k = new Keeper();
  const type = (words: string) => (k.soon({ app: 'write', title: 'New', hash: `#/b2/write/${words}` }), k.flush());
  type('one');
  type('two');
  expect(k.full).toBe(true);
  expect(said).toHaveLength(1);
  forget('d0');
  forget('d1');
  type('three');
  expect(k.full).toBe(false);
  expect(library()[0].hash).toContain('three');

  // A zip of more documents than there is room for: as many as fit, and it is said.
  mem.quota = mem.getItem('tinyoffice.library')!.length + 250;
  const many = Array.from({ length: 10 }, (_, i) => ({ app: 'write', title: `z${i}`, hash: `#/b2/write/z${i}` }));
  const n = keepAll(many);
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(10);
  expect(library()).toHaveLength(499 + n);
  expect(said).toHaveLength(2);
  vi.unstubAllGlobals();
});

test('under Private nothing is kept and nothing is written', () => {
  setKeeping(false);
  mem.clear();
  keep(entry('a', 1));
  expect(library()).toEqual([]);
  expect(mem.length).toBe(0);
  // Saved again, it was never kept.
  setKeeping(true);
  expect(library()).toEqual([]);
});

test('first words, for a document with no name', () => {
  expect(firstWords('# Launch meeting {.title}\nmore')).toBe('Launch meeting');
  expect(firstWords('---\ntheme: x\n---\n\n- [ ] **Buy** milk\n')).toBe('Buy milk');
  expect(firstWords('\n\n')).toBe('');
  expect(firstWords('word '.repeat(30)).length).toBeLessThanOrEqual(61);
});

test('when, as people say it', () => {
  const now = Date.UTC(2026, 9, 9, 12);
  expect(ago(now - 2 * 3600e3, 'en', now)).toBe('2 hours ago');
  expect(ago(now - 26 * 3600e3, 'en', now)).toBe('yesterday');
  expect(ago(now - 10e3, 'en', now)).toBe('now');
  expect(ago(Date.UTC(2026, 7, 1, 12), 'en', now)).toBe('Aug 1');
});

test('a new document is numbered by the first number its name for the day leaves free', async () => {
  const { firstFree, localDay } = await import('../src/kit/share/library.ts');
  expect(localDay(new Date(2026, 9, 9, 23, 59))).toBe('2026-10-09');
  expect(localDay(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  const name = 'New Spreadsheet 2026-10-09 #{n}';
  expect(firstFree([], name)).toBe(1);
  expect(firstFree(['New Spreadsheet 2026-10-09 #1', 'Budget'], name)).toBe(2);
  expect(firstFree(['New Spreadsheet 2026-10-09 #1', 'New Spreadsheet 2026-10-09 #3'], name)).toBe(2);
  // Another day, another app, a renamed one, or words after the number: not taken.
  expect(firstFree(['New Spreadsheet 2026-10-08 #1', 'New Drawing 2026-10-09 #1', 'New Spreadsheet 2026-10-09 #1 (copy)', 'New Spreadsheet 2026-10-09 #'], name)).toBe(1);
  // The number may sit anywhere in a language's own order.
  expect(firstFree(['Nº 1 · Hoja nueva', 'Nº 2 · Hoja nueva'], 'Nº {n} · Hoja nueva')).toBe(3);
});

test('a zip of documents kept at once: in its order, the first newest; one already kept with the same link left as it is', async () => {
  const { keepAll } = await import('../src/kit/share/library.ts');
  keep(entry('old', 1, '#/v1/write/ysame'));
  const n = keepAll(
    [
      { app: 'write', title: 'One', hash: '#/v1/write/yone' },
      { app: 'write', title: 'Same, renamed', hash: '#/v1/write/ysame' },
      { app: 'sheet', title: 'Two', hash: '#/v1/sheet/ytwo' },
      { app: 'sheet', title: 'Two again', hash: '#/v1/sheet/ytwo' },
    ],
    1000,
  );
  expect(n).toBe(2);
  expect(library().map((k) => [k.title, k.at])).toEqual([
    ['One', 1000],
    ['Two', 999],
    ['old', 1],
  ]);
  expect(new Set(library().map((k) => k.id)).size).toBe(3);
  // Under Private nothing is kept, and what was kept is gone: Saved again starts from nothing.
  setKeeping(false);
  expect(keepAll([{ app: 'write', title: 'X', hash: '#/v1/write/yx' }])).toBe(0);
  setKeeping(true);
  expect(library()).toEqual([]);
});

test('Saved turned off and on again: the documents it removed stay removed (Paul, 2026-10-12)', () => {
  setKeeping(true);
  keep(entry('a', 1));
  keep(entry('b', 2));
  expect(library().length).toBe(2);
  setKeeping(false);
  expect(library()).toEqual([]);
  expect(mem.length).toBe(0);
  setKeeping(true);
  expect(library()).toEqual([]);
  expect(mem.getItem('tinyoffice.library')).toBeNull();
});

test('a document kept under the beta’s links is found by its link after the beta, and stays one entry', () => {
  const other = routeHash('write', 'wsame').replace(/^#\/./, (was) => (was === '#/b' ? '#/v' : '#/b'));
  ls.setItem('tinyoffice.library', JSON.stringify([entry('a', 1, other)]));
  expect(library().map((k) => k.hash)).toEqual([routeHash('write', 'wsame')]);
  keep(entry('b', 2, routeHash('write', 'wsame')));
  expect(library().map((k) => k.id)).toEqual(['b']);
});
