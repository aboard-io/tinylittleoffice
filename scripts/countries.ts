/**
 * Writes src/apps/trip/countries.ts: where the Trip Planner's map opens for each country, as a center and a zoom that
 * show the whole country on a phone's map. It covers every ISO 3166-1 code and Kosovo's XK.
 *
 * The shapes are Natural Earth's map units at 1:10m (public domain), from the pinned release below. A country's box
 * covers its largest pieces of land until they hold 95% of its area, so Spain's leaves out the Canaries. The box
 * crosses the 180th meridian when that is shorter (Russia, Fiji, Kiribati). The boxes are kept in
 * scripts/country-boxes.json, which test/trip-home.test.ts checks the table against.
 *
 *   node scripts/countries.ts                     fetch Natural Earth, write the boxes and the table
 *   node scripts/countries.ts <map_units> <countries>    the same, from local GeoJSON files
 *   node scripts/countries.ts --check             check the table against the boxes
 *
 * The build does not run it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from './generated.ts';

const RELEASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson';
export const SOURCES = { units: `${RELEASE}/ne_10m_admin_0_map_units.geojson`, countries: `${RELEASE}/ne_10m_admin_0_countries.geojson` };
const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const BOXES = 'scripts/country-boxes.json';
const TABLE = 'src/apps/trip/countries.ts';

/** The map size a country must fit: a phone's, under the bar. */
export const FIT = { width: 390, height: 500 };
/** The closest zoom, about a city, so a city-state is shown with its surroundings. */
const CLOSEST = 12;
/** The latitude where Web Mercator ends. A box past it (Antarctica) is cut there. */
const EDGE = 85;

/** [west, south, east, north] in degrees. East is less than west when the box crosses the 180th meridian. */
export type Box = [number, number, number, number];
type Ring = [number, number][];
type Feature = { properties: Record<string, string>; geometry: { type: string; coordinates: unknown } };

/** A latitude as Web Mercator's y, from 0 at the top to 1 at the bottom. */
const mercY = (lat: number) => {
  const r = (Math.max(-EDGE, Math.min(EDGE, lat)) * Math.PI) / 180;
  return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
};
/** A box's width in degrees of longitude. */
export const spanOf = (b: Box) => (b[2] >= b[0] ? b[2] - b[0] : b[2] + 360 - b[0]);
/** The closest whole zoom at which the box fits `FIT`. A tile is 256 pixels, so the world is 256·2^z wide. */
function zoomFor(b: Box): number {
  const wide = Math.max(spanOf(b) / 360, 1e-9);
  const tall = Math.max(mercY(b[1]) - mercY(b[3]), 1e-9);
  const z = Math.floor(Math.min(Math.log2(FIT.width / (256 * wide)), Math.log2(FIT.height / (256 * tall))));
  return Math.max(0, Math.min(CLOSEST, z));
}
/** The box's middle on the map. Halfway in degrees of latitude would be too near the equator. */
export function centerOf(b: Box): [number, number] {
  const y = (mercY(b[1]) + mercY(b[3])) / 2;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  let lon = b[0] + spanOf(b) / 2;
  if (lon > 180) lon -= 360;
  return [lat, lon];
}
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** The outer ring of each polygon. */
function pieces(g: Feature['geometry']): Ring[] {
  if (g.type === 'Polygon') return [(g.coordinates as Ring[])[0]];
  if (g.type === 'MultiPolygon') return (g.coordinates as Ring[][]).map((p) => p[0]);
  return [];
}
/** A ring's approximate area, for ranking: degrees squared, with longitude shrunk by the latitude. */
function areaOf(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    a += (x1 * Math.cos((y1 * Math.PI) / 180) + x2 * Math.cos((y2 * Math.PI) / 180)) * 0.5 * (y2 - y1);
  }
  return Math.abs(a);
}
/** The narrowest span of longitude that holds every given span: everything but the widest gap between them. */
function around(spans: [number, number][]): [number, number] {
  const arcs = spans.map(([w, e]) => [w, w + spanOf([w, 0, e, 0])]).sort((x, y) => x[0] - y[0]);
  const merged: number[][] = [];
  for (const [w, e] of arcs) {
    const last = merged.at(-1);
    if (last && w <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([w, e]);
  }
  // The gap from the last span round to the first, then those between.
  let gap = merged[0][0] + 360 - merged.at(-1)![1];
  let [west, east] = [merged[0][0], merged.at(-1)![1]];
  for (let i = 1; i < merged.length; i++) if (merged[i][0] - merged[i - 1][1] > gap) [gap, west, east] = [merged[i][0] - merged[i - 1][1], merged[i][0], merged[i - 1][1]];
  if (gap <= 0) return [-180, 180];
  const wrap = (x: number) => (x > 180 ? x - 360 : x);
  return [wrap(west), wrap(east)];
}
/** A country's box: its largest pieces of land until they hold 95% of its area. */
function boxOf(rings: Ring[]): Box {
  const sized = rings.map((r) => ({ r, a: areaOf(r) })).sort((x, y) => y.a - x.a);
  const total = sized.reduce((n, x) => n + x.a, 0);
  const kept: Ring[] = [];
  let held = 0;
  for (const x of sized) {
    kept.push(x.r);
    held += x.a;
    if (held >= total * 0.95) break;
  }
  // Natural Earth cuts land at the 180th meridian, so no single piece crosses it.
  const [w, e] = around(kept.map((r) => [Math.min(...r.map((p) => p[0])), Math.max(...r.map((p) => p[0]))]));
  const ys = kept.flat().map((p) => p[1]);
  return [round(w, 3), round(Math.min(...ys), 3), round(e, 3), round(Math.max(...ys), 3)];
}

/**
 * Every country's box, by code. The United States Minor Outlying Islands (UM) come from Natural Earth's countries,
 * since its map units include them in the United States.
 */
export function boxes(units: { features: Feature[] }, countries: { features: Feature[] }): Record<string, Box> {
  const rings = new Map<string, Ring[]>();
  // Only codes Intl can name: ISO 3166-1's and XK. Natural Earth has its own codes for other places.
  const named = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const add = (code: string, f: Feature) => /^[A-Z]{2}$/.test(code) && named.of(code) && rings.set(code, [...(rings.get(code) ?? []), ...pieces(f.geometry)]);
  for (const f of units.features) add(f.properties.ISO_A2_EH, f);
  for (const f of countries.features) if (f.properties.ISO_A2_EH === 'UM') add('UM', f);
  return Object.fromEntries([...rings.keys()].sort().map((code) => [code, boxOf(rings.get(code)!)]));
}

/** The table's source: each code with its center, to a hundredth of a degree, and zoom. */
export function table(all: Record<string, Box>): string {
  const rows = Object.entries(all).map(([code, b]) => {
    const [lat, lon] = centerOf(b);
    return `  ${code}: [${round(lat, 2)}, ${round(lon, 2)}, ${zoomFor(b)}],`;
  });
  return `/**
 * Where the Trip Planner's map opens on each country: its ISO 3166-1 code to [latitude, longitude, zoom], the zoom the
 * closest at which the whole country fits a phone's map (390 by 500). Written by scripts/countries.ts from Natural
 * Earth's admin-0 boxes (public domain; scripts/country-boxes.json); never edited by hand. Codes only: no names.
 */
export const COUNTRIES: Record<string, readonly [number, number, number]> = {
${rows.join('\n')}
};
`;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--check')) {
    const all = JSON.parse(readFileSync(resolve(ROOT, BOXES), 'utf8')) as Record<string, Box>;
    return generate({ [TABLE]: table(all) }, 'node scripts/countries.ts', argv, ROOT);
  }
  const get = async (file: string | undefined, url: string) => JSON.parse(file ? readFileSync(file, 'utf8') : await (await fetch(url)).text());
  const all = boxes(await get(argv[0], SOURCES.units), await get(argv[1], SOURCES.countries));
  writeFileSync(
    resolve(ROOT, BOXES),
    `{\n${Object.entries(all)
      .map(([code, b]) => `  "${code}": ${JSON.stringify(b)}`)
      .join(',\n')}\n}\n`,
  );
  writeFileSync(resolve(ROOT, TABLE), table(all));
  console.log(`countries: ${Object.keys(all).length}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
