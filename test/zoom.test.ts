// The size setting (src/kit/ui/zoom.ts): from 70% to 200%, rounded to 5% after a pinch, in steps of ten with the
// buttons, and at most 120% for the nav. The normal size, 100%, draws at BASE, 1.3. The root's --to-doc is BASE × the
// size (its font size, in page.css), and --to-nav is the nav's. Exported pages do not change with the size.
import { test, expect, afterEach, vi } from 'vitest';
import { BASE, NAV_MAX, SIZE_MAX, SIZE_MIN, applySize, clampSize, deviceStart, keepSize, navSize, pinchSize, size, stepFrom, stepSize } from '../src/kit/ui/zoom.ts';
import { apps } from '../src/kit/core/apps.ts';

afterEach(() => void stepSize(0));

test('the size is limited to 70%–200%, and the nav to 120%', () => {
  expect([SIZE_MIN, SIZE_MAX, NAV_MAX]).toEqual([0.7, 2, 1.2]);
  expect(clampSize(0.2)).toBe(0.7);
  expect(clampSize(9)).toBe(2);
  expect(clampSize(1.37)).toBe(1.37);
  pinchSize(1.9);
  expect(size()).toBe(1.9);
  expect(navSize()).toBe(1.2);
  pinchSize(1.1);
  expect(navSize()).toBe(1.1);
});

test('a pinch changes the size live and is rounded to 5% when released', () => {
  pinchSize(1.83);
  expect(size()).toBe(1.83);
  expect(keepSize(1.83)).toBe(1.85);
  expect(size()).toBe(1.85);
  expect(keepSize(1.01)).toBe(1);
  expect(keepSize(3.1)).toBe(2);
  expect(keepSize(0.5)).toBe(0.7);
});

test('the buttons move in tens from any size that a pinch left', () => {
  expect(stepFrom(1.35, 1)).toBe(1.4);
  expect(stepFrom(1.35, -1)).toBe(1.3);
  expect(stepFrom(1.4, 1)).toBe(1.5);
  expect(stepFrom(1.4, -1)).toBe(1.3);
  expect(stepFrom(1.95, 1)).toBe(2);
  expect(stepFrom(2, 1)).toBe(2);
  expect(stepFrom(0.75, -1)).toBe(0.7);
  expect(stepFrom(1.7, 0)).toBe(1);
  keepSize(1.35);
  expect(stepSize(1)).toBe(1.4);
  expect(stepSize(1)).toBe(1.5);
  expect(stepSize(-1)).toBe(1.4);
});

/** A minimal page for applySize: the root's style, and a window to send its event to. */
function fakePage() {
  const props = new Map<string, string>();
  const style = {
    setProperty: (k: string, v: string) => void (v ? props.set(k, v) : props.delete(k)),
    removeProperty: (k: string) => void props.delete(k),
    getPropertyValue: (k: string) => props.get(k) ?? '',
  };
  const attrs = new Set<string>();
  const g = globalThis as Record<string, unknown>;
  const was = { document: g.document, window: g.window };
  g.document = { documentElement: { style, toggleAttribute: (a: string, on: boolean) => void (on ? attrs.add(a) : attrs.delete(a)) } };
  g.window = { dispatchEvent: () => true };
  return { props, attrs, done: () => Object.assign(g, was) };
}

test('the root has --to-doc and --to-nav, which are BASE (1.3) at the normal size', () => {
  const { props, attrs, done } = fakePage();
  try {
    expect(BASE).toBe(1.3);
    stepSize(0);
    expect(size()).toBe(1);
    expect(props.get('--to-doc')).toBe('1.3');
    expect(props.get('--to-nav')).toBe('1.3');
    expect(attrs.has('data-large')).toBe(false);
    keepSize(2);
    // Above 100% the root is marked, and the menu button is opaque while typing (page.css).
    expect(attrs.has('data-large')).toBe(true);
    expect(props.get('--to-doc')).toBe('2.6');
    expect(navSize()).toBe(1.2);
    expect(props.get('--to-nav')).toBe('1.56');
    keepSize(0.7);
    expect(props.get('--to-doc')).toBe('0.91');
    expect(props.get('--to-nav')).toBe('0.91');
    applySize();
    expect(props.get('--to-doc')).toBe('0.91');
    // They are two plain numbers, and there is no zoom.
    expect([...props.keys()].sort()).toEqual(['--to-doc', '--to-nav']);
  } finally {
    stepSize(0);
    done();
  }
});

test("all apps' pages are the same bytes at 70%, 100% and 200%", async () => {
  const all = await Promise.all(apps().map(async (a) => ({ a, templates: await a.templates() })));
  const drawn = () => all.map(({ a, templates }) => templates.map((t) => JSON.stringify(a.view(t.doc, { still: true }))).join('\n'));
  const normal = drawn();
  keepSize(2);
  expect(drawn()).toEqual(normal);
  keepSize(0.7);
  expect(drawn()).toEqual(normal);
});

/** localStorage for node, with its items as own properties, as in a browser, where Object.keys lists them. */
class Device {
  getItem(k: string): string | null {
    return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null;
  }
  setItem(k: string, v: string) {
    (this as unknown as Record<string, string>)[k] = String(v);
  }
  removeItem(k: string) {
    delete (this as unknown as Record<string, string>)[k];
  }
}

test('the size is stored on the device even with Save in browser off', async () => {
  const g = globalThis as Record<string, unknown>;
  const device = new Device();
  g.localStorage = device;
  try {
    vi.resetModules();
    const store = await import('../src/kit/core/store.ts');
    expect(store.keeping()).toBe(false);
    (await import('../src/kit/ui/zoom.ts')).keepSize(2);
    expect(device.getItem('tinyoffice.size')).toBe('2');
    // A new visit: the modules are loaded again, with the device as it was left.
    vi.resetModules();
    expect((await import('../src/kit/ui/zoom.ts')).size()).toBe(2);
    // The theme is stored in the same way.
    vi.resetModules();
    const theme = await import('../src/kit/ui/theme.ts');
    expect(device.getItem('to-theme')).toBeNull();
    // Turning Save in browser on and off deletes everything, the size and the theme too. Set again afterwards, they are
    // stored on the device as before.
    const again = await import('../src/kit/core/store.ts');
    again.setKeeping(true);
    again.store.set('tinyoffice.shortTtl', '1');
    again.store.set('to-theme', 'dark');
    again.setKeeping(false);
    expect(Object.keys(device)).toEqual([]);
    expect(again.store.keys()).toEqual([]);
    again.store.set('to-theme', 'dark');
    expect(device.getItem('to-theme')).toBe('dark');
    expect(theme.theme()).toBe('dark');
    for (const k of again.store.keys()) again.store.remove(k);
    expect(Object.keys(device)).toEqual([]);
  } finally {
    delete g.localStorage;
    vi.resetModules();
  }
});

test("on an iPhone the size starts from the system's Larger Text setting", () => {
  expect(deviceStart(17)).toBe(1);
  expect(deviceStart(23)).toBe(1.35);
  expect(deviceStart(53)).toBe(SIZE_MAX);
  expect(deviceStart(14)).toBe(0.8);
  expect(deviceStart(NaN)).toBe(1);
});
