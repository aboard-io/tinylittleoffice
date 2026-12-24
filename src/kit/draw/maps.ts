/**
 * Maps in a drawing. A drawing leaves a box for a map: an SVG `<image data-map="z/x/y/w/h">` without a picture
 * (apps/trip/view.ts). The app that draws maps registers a drawer (drawsMaps; the Trip Planner's is
 * apps/trip/picture.ts, MapLibre on OpenFreeMap), and this fills the boxes: on the screen as they are added to the
 * page (installMaps, from the shell), and in a file before it is made (raster.ts). Each box is drawn once per visit.
 * One that cannot be drawn (no network, no WebGL, a policy that blocks the request) shows the plain ground under it.
 * The DOM is not touched until a function is called, so node can import this.
 *
 * A box is "z/x/y/w/h": the zoom (as Leaflet counts it, for 256-pixel tiles), the box's top left in pixels at that
 * zoom, and its width and height in pixels.
 */

/** Draws the map of a box as a picture (a data: URL), or null if it cannot. */
export type MapDrawer = (box: string) => Promise<string | null>;

const BOX = /^\d{1,2}\/-?\d+(\.\d+)?\/-?\d+(\.\d+)?\/\d+\/\d+$/;
const MAP = 'image[data-map]';
let drawer: MapDrawer | null = null;
const drawn = new Map<string, Promise<string | null>>();

/** Registers the drawer of maps, clears the pictures drawn so far, and fills the boxes already on the page. */
export function drawsMaps(draw: MapDrawer) {
  drawer = draw;
  drawn.clear();
  if (installed) fill(document);
}

/** The picture of a box, drawn once per visit. Null without a drawer or when it cannot be drawn. */
function mapPicture(box: string): Promise<string | null> {
  if (!drawer || !BOX.test(box)) return Promise.resolve(null);
  let p = drawn.get(box);
  if (!p) drawn.set(box, (p = drawer(box).catch(() => null)));
  return p;
}

/** An SVG's markup with its map boxes filled, for a file (raster.ts). A box that cannot be drawn stays empty. */
export async function withMaps(svg: string): Promise<string> {
  const boxes = [...new Set(Array.from(svg.matchAll(/<image data-map="([^"]+)"/g), (m) => m[1]))];
  if (!boxes.length) return svg;
  const got = new Map(await Promise.all(boxes.map(async (b) => [b, await mapPicture(b)] as const)));
  return svg.replace(/<image data-map="([^"]+)"([^>]*)\/>/g, (all, b: string, rest: string) => {
    const d = got.get(b);
    return d ? `<image data-map="${b}" href="${d}"${rest}/>` : all;
  });
}

/** Fills each box in `root` when its picture is drawn. */
function fill(root: ParentNode) {
  for (const image of root.querySelectorAll<SVGImageElement>(MAP)) {
    if (image.hasAttribute('href')) continue;
    const box = image.dataset.map!;
    void mapPicture(box).then((d) => d && image.dataset.map === box && !image.hasAttribute('href') && image.setAttribute('href', d));
  }
}

let installed = false;
/** Fills the map boxes on this page, now and as they are added. */
export function installMaps() {
  if (installed || typeof MutationObserver === 'undefined') return;
  installed = true;
  fill(document);
  new MutationObserver((changes) => {
    for (const c of changes) for (const n of c.addedNodes) if (n instanceof Element) fill(n.matches(MAP) ? (n.parentNode ?? n) : n);
  }).observe(document.documentElement, { childList: true, subtree: true });
}
