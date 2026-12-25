// The Trip Planner's map: where it opens (src/apps/trip/home.ts), Where I am, and pins outside the visible map. A blank
// trip opens on the country of the browser's language, and a trip with stops on its stops. The device's location is
// requested only by the button. Pins outside the map's box are inert. The zooms here are one less than in home.ts,
// because MapLibre's tiles are 512px and home.ts counts in 256px ones.
import { afterEach, expect, test } from 'vitest';
import '../../src/styles.css';
import '../../src/apps/trip/editor.ts';
import type { ToTripEditor } from '../../src/apps/trip/editor.ts';
import { COUNTRIES } from '../../src/apps/trip/countries.ts';
import { language, setLanguage } from '../../src/kit/core/i18n.ts';
import { cdp, page } from 'vitest/browser';
import { mount, openDrawerDoc, tapBar, tick, until, settled } from './helpers.ts';
import { LINK } from '../../src/kit/core/route.ts';

type MapLike = {
  getCenter(): { lat: number; lng: number };
  getZoom(): number;
  jumpTo(o: { center: [number, number]; zoom: number }): unknown;
  easeTo(o: { center: [number, number]; zoom: number }): unknown;
};
const mapOf = (el: ToTripEditor) => (el as unknown as { map: MapLike | null }).map!;
const mapReady = (el: ToTripEditor) => until(() => !!el.querySelector('.trip-map.maplibregl-map') && !!mapOf(el), 8000);
const LISBON_PORTO = 'Place | Lat:number | Lon:number | Note\n--- | --- | --- | ---\nLisbon | 38.7223 | -9.1393 |\nCoimbra | 40.2033 | -8.4103 |\nPorto | 41.1579 | -8.6291 |\n';

async function editor(value = ''): Promise<ToTripEditor> {
  document.body.innerHTML = '';
  const el = document.createElement('to-trip-editor') as ToTripEditor;
  el.mapStyle = '';
  el.value = value;
  document.body.append(el);
  await el.updateComplete;
  await mapReady(el);
  return el;
}

/** Stubs navigator.languages for one test. */
function browserSays(tags: string[]) {
  Object.defineProperty(navigator, 'languages', { value: tags, configurable: true });
}
/** Stubs the browser's geolocation: counts the requests and answers with `answer`. */
function fakeGeo(answer: { lat: number; lon: number } | 'refuse') {
  const asks: PositionOptions[] = [];
  const geo = {
    getCurrentPosition(ok: PositionCallback, fail?: PositionErrorCallback | null, o?: PositionOptions) {
      asks.push(o ?? {});
      setTimeout(() => {
        if (answer === 'refuse') return fail?.({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
        ok({ coords: { latitude: answer.lat, longitude: answer.lon, accuracy: 20 }, timestamp: Date.now() } as GeolocationPosition);
      }, 10);
    },
    watchPosition: () => {
      throw new Error('never watched');
    },
    clearWatch: () => undefined,
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  return asks;
}
const near = (el: ToTripEditor, code: string) => {
  const c = mapOf(el).getCenter();
  return Math.abs(c.lat - COUNTRIES[code][0]) < 1 && Math.abs(c.lng - COUNTRIES[code][1]) < 1 && mapOf(el).getZoom() === COUNTRIES[code][2] - 1;
};
const locate = (el: ToTripEditor) => tapBar(el, 'trip.locate');

afterEach(async () => {
  delete (navigator as { languages?: unknown }).languages;
  delete (navigator as { geolocation?: unknown }).geolocation;
  if (language() !== 'en') await setLanguage(null);
});

test("a blank trip opens on the language's country, without asking for a location", async () => {
  const asks = fakeGeo({ lat: 51.5, lon: -0.12 });
  browserSays(['ja']);
  await setLanguage('ja');
  const el = await editor();
  expect(near(el, 'JP')).toBe(true);
  await tick(60);
  expect(asks).toHaveLength(0);
  browserSays(['en-US']);
  await setLanguage(null);
  const ny = await editor();
  expect(mapOf(ny).getCenter().lat).toBeCloseTo(40.71, 1);
  expect(mapOf(ny).getCenter().lng).toBeCloseTo(-74.01, 1);
  expect(mapOf(ny).getZoom()).toBe(11);
  // The region in the language counts: Spanish of Argentina.
  browserSays(['es-AR', 'en']);
  await setLanguage('es');
  expect(near(await editor(), 'AR')).toBe(true);
});

test('a trip with stops opens on its stops', async () => {
  browserSays(['ja']);
  await setLanguage('ja');
  const el = await editor(LISBON_PORTO);
  await tick(60);
  const c = mapOf(el).getCenter();
  expect(c.lat).toBeGreaterThan(38);
  expect(c.lat).toBeLessThan(42);
  expect(c.lng).toBeGreaterThan(-10);
  expect(c.lng).toBeLessThan(-8);
});

test('Where I am centers on the device, and returns to the country if refused', async () => {
  browserSays(['fr-CA']);
  await setLanguage('fr');
  const asks = fakeGeo({ lat: 45.5019, lon: -73.5674 });
  const el = await editor();
  expect(near(el, 'CA')).toBe(true);
  expect(asks).toHaveLength(0);
  await locate(el);
  await until(() => Math.abs(mapOf(el).getCenter().lat - 45.5019) < 0.01);
  expect(mapOf(el).getZoom()).toBe(11);
  expect(asks).toHaveLength(1);
  expect(asks[0].timeout).toBe(5000);
  fakeGeo('refuse');
  await locate(el);
  await until(() => near(el, 'CA'));
  // With no geolocation at all it returns to the country too.
  Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
  mapOf(el).jumpTo({ center: [0, 0], zoom: 3 });
  await locate(el);
  await until(() => near(el, 'CA'));
});

test("a pin outside the map's box is inert until it is back in view", async () => {
  const el = await editor(LISBON_PORTO);
  await settled();
  const pins = () => [...el.querySelectorAll<HTMLElement>('.trip-map .trip-pin')];
  // Checks each pin that Tab reaches: it must be inside the map's box.
  const reachable = () => pins().filter((p) => !p.closest('[inert]') && p.tabIndex >= 0);
  expect(reachable()).toHaveLength(3);
  // Far away: all pins are outside the box.
  mapOf(el).jumpTo({ center: [120, -30], zoom: 6 });
  await tick(30);
  expect(reachable()).toHaveLength(0);
  // Lisbon alone is in view, at a street's zoom.
  mapOf(el).jumpTo({ center: [-9.1393, 38.7223], zoom: 14 });
  await tick(30);
  expect(reachable().map((p) => p.textContent)).toEqual(['1']);
  for (const p of pins()) {
    const at = p.getBoundingClientRect();
    const box = el.querySelector('.trip-map')!.getBoundingClientRect();
    const inside = at.left + at.width / 2 >= box.left && at.right - at.width / 2 <= box.right && at.top + at.height / 2 >= box.top && at.bottom - at.height / 2 <= box.bottom;
    expect(p.inert, p.textContent!).toBe(!inside);
  }
  el.fit(false);
  await tick(30);
  expect(reachable()).toHaveLength(3);
  // During an animated zoom by the map's + button, pins that leave the box become inert.
  mapOf(el).easeTo({ center: [-9.1393, 38.7223], zoom: 13 });
  // On the way, other pins may be alone in the box for a moment. At the end only Lisbon's is.
  await until(
    () =>
      reachable()
        .map((p) => p.textContent)
        .join() === '1',
  );
  expect(reachable().map((p) => p.textContent)).toEqual(['1']);
  // While presenting, no pin can be focused.
  await el.present();
  expect(reachable()).toHaveLength(0);
  el.endPresenting();
  await el.updateComplete;
  await tick(30);
  expect(reachable().length).toBeGreaterThan(0);
});

// On a phone, a tap that makes a new document first focuses a hidden input to raise the keyboard (startEditing in
// kit/ui/chrome.ts). If the new document's link is the current one, as with Blank on a blank trip, nothing opens, so
// the document must take the focus itself: here the empty trip's map.
test('390×844, touch: Blank on a blank trip puts the focus on the map', async () => {
  const coarse = (on: boolean) => cdp().send('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  await page.viewport(390, 844);
  await coarse(true);
  try {
    const shell = await mount(`${LINK}trip`);
    await until(() => !!shell.querySelector('.trip-map.maplibregl-map'), 8000);
    // A blank trip is made from inside a trip with New trip, in the drawer's This document.
    const drawer = await openDrawerDoc(shell);
    drawer.querySelector<HTMLAnchorElement>('.to-drawer-new')!.click();
    // The map's canvas takes Tab, because MapLibre listens for keys there.
    await until(() => document.activeElement === shell.querySelector('.trip-map .maplibregl-canvas'), 'Blank never opened the trip with its map in hand');
    expect(location.hash).toBe(`${LINK}trip`);
    expect(document.activeElement?.classList.contains('to-keyboard-hold')).toBe(false);
    expect(document.activeElement).toBe(shell.querySelector('.trip-map .maplibregl-canvas'));
  } finally {
    await coarse(false);
    await page.viewport(1100, 800);
  }
});
