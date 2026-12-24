/**
 * MapLibre GL with OpenFreeMap's tiles, for the Trip Planner's map and for a trip's picture (picture.ts). It is
 * large, so it is a separate file of the build, loaded with the first map. Its worker is a file of the site, because
 * the content security policy's worker-src does not allow MapLibre's default blob worker.
 */
import type * as ML from 'maplibre-gl';
import mapWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { origin } from '../../kit/core/network.ts';

export type L = typeof ML;
let loading: Promise<L> | null = null;
/** MapLibre once it has loaded, else null. */
export let loaded: L | null = null;
/** Loads MapLibre on the first call. */
export const maplibre = (): Promise<L> => (loading ??= Promise.all([import('maplibre-gl'), import('./maplibre.css')]).then(([m]) => (m.setWorkerUrl(mapWorker), (loaded = m))));
/** OpenFreeMap's Liberty style. Its tiles, sprites and fonts are on the same host (kit/core/network.ts). */
export const MAP_STYLE = `${origin('openfreemap')}/styles/liberty`;
// The live map's credits come with the tiles' own description, so they are not repeated here. A picture draws its own
// (view.ts).
/**
 * Converts a zoom for 256px tiles (home.ts, view.ts) to MapLibre's 512px tiles, where the same area is one zoom
 * lower.
 */
export const Z = (zoom: number) => zoom - 1;
