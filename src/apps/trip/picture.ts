/**
 * Draws the map picture that view.ts leaves a box for: MapLibre on a hidden map of the box's size, read back as a
 * JPEG at twice the resolution. One at a time, because a browser limits the number of WebGL contexts. The result is
 * null without WebGL or a network, or after half a minute.
 */
import { MAP_STYLE, maplibre, Z } from './maplibre.ts';

/** How long to wait for a map to finish drawing, in ms. */
const PATIENCE = 30_000;
/** The px drawn for each px of the box. */
const SHARP = 2;
/** The JPEG's quality. Street names stay sharp. */
const QUALITY = 0.82;

/** A box "z/x/y/w/h" (kit/draw/maps.ts) as MapLibre's center in degrees, zoom for 512px tiles, and size. */
export function viewOf(box: string): { lon: number; lat: number; zoom: number; w: number; h: number } {
  const [z, x0, y0, w, h] = box.split('/').map(Number);
  const world = 256 * 2 ** z;
  const [cx, cy] = [(x0 + w / 2) / world, (y0 + h / 2) / world];
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI;
  return { lon: cx * 360 - 180, lat, zoom: Z(z), w, h };
}

let queue: Promise<unknown> = Promise.resolve();

/** The box's picture as a data: URL, or null. Each call waits for the one before it. */
export function drawMap(box: string, style: string = MAP_STYLE): Promise<string | null> {
  const run = queue.then(() => draw(box, style));
  queue = run.catch(() => null);
  return run;
}

async function draw(box: string, style: string): Promise<string | null> {
  const v = viewOf(box);
  const ml = await maplibre();
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `position:fixed;left:-${v.w + 100}px;top:0;width:${v.w}px;height:${v.h}px;pointer-events:none;`;
  document.body.append(el);
  let map: InstanceType<typeof ml.Map> | null = null;
  try {
    map = new ml.Map({
      container: el,
      style,
      center: [v.lon, v.lat],
      zoom: v.zoom,
      interactive: false,
      attributionControl: false,
      fadeDuration: 0,
      pixelRatio: SHARP,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const m = map;
    const still = await new Promise<boolean>((done) => {
      const late = setTimeout(() => done(false), PATIENCE);
      m.once('idle', () => (clearTimeout(late), done(true)));
      // Give up when the style cannot be loaded. A missing tile only leaves a gap.
      m.on('error', () => !m.isStyleLoaded() && (clearTimeout(late), done(false)));
    });
    // JPEG, because every browser can write it (Safari cannot write WebP) and it is about a quarter of a PNG's size.
    return still ? m.getCanvas().toDataURL('image/jpeg', QUALITY) : null;
  } catch {
    return null;
  } finally {
    map?.remove();
    el.remove();
  }
}
