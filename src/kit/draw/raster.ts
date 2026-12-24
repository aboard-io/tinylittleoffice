/** Draws SVG markup as a PNG or a JPEG, through a canvas. The DOM is not touched until a function is called, so node can import this. */
import { PAPER } from './draw.ts';
import { withMaps } from './maps.ts';

/**
 * A picture from another site as a data: URL, or null when it does not load. The request sends only this site's
 * origin as the referrer, so the page's path and the document stay private.
 */
async function dataUrl(href: string): Promise<string | null> {
  try {
    const res = await fetch(href, { mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin' });
    const blob = res.ok ? await res.blob() : null;
    if (!blob?.type.startsWith('image/')) return null;
    return await new Promise((done) => {
      const read = new FileReader();
      read.onload = () => done(read.result as string);
      read.onerror = () => done(null);
      read.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Replaces each picture from another site in the markup (kit/draw/image-picture.ts) with a data: URL, because an SVG
 * drawn as an image loads nothing. One that does not load is removed. Each is fetched once, all in parallel. Maps are
 * drawn first (kit/draw/maps.ts withMaps).
 */
async function inlineImages(svg: string): Promise<string> {
  const hrefs = [...new Set(Array.from(svg.matchAll(/<image href="(https:[^"]+)"/g), (m) => m[1]))];
  if (!hrefs.length) return svg;
  const got = new Map(await Promise.all(hrefs.map(async (h) => [h, await dataUrl(h)] as const)));
  return svg.replace(/<image href="(https:[^"]+)"([^>]*)\/>/g, (_, h: string, rest: string) => {
    const d = got.get(h);
    return d ? `<image href="${d}"${rest}/>` : '';
  });
}

/**
 * Draws SVG markup on a canvas of w by h at `scale`, over `paper` (nothing when null). Null when it cannot be drawn.
 * Maps and pictures from other sites are put in first.
 */
async function paint(svg: string, w: number, h: number, scale: number, paper: string | null): Promise<HTMLCanvasElement | null> {
  try {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await inlineImages(await withMaps(svg)));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const g = canvas.getContext('2d')!;
    if (paper) {
      g.fillStyle = paper;
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return null;
  }
}

/** Throws when a picture could not be made (the browser refused the canvas), so that no empty file is saved. */
export function drawn<T>(bytes: T | null | undefined): T {
  if (!bytes) throw new Error('not drawn');
  return bytes;
}

/** Draws SVG markup as a PNG. `scale` is pixels per unit. `paper` is painted under it, or nothing when null, which keeps a tile's clear squares. */
export async function raster(svg: string, w: number, h: number, scale = 1, paper: string | null = PAPER): Promise<Uint8Array | null> {
  const canvas = await paint(svg, w, h, scale, paper);
  if (!canvas) return null;
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Draws SVG markup on a canvas of w by h over the paper: a frame for the video encoder (kit/file/webm.ts). */
export const canvas = (svg: string, w: number, h: number, paper: string | null = PAPER): Promise<HTMLCanvasElement | null> => paint(svg, w, h, 1, paper);

/** Draws SVG markup as RGBA pixels (w by h, four bytes each): a frame for the GIF encoder. */
export async function pixels(svg: string, w: number, h: number, paper: string | null = PAPER): Promise<Uint8ClampedArray | null> {
  const canvas = await paint(svg, w, h, 1, paper);
  return canvas ? canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data : null;
}

/** Draws SVG markup as a JPEG, for a page of the .pdf file. It is over the paper, because a JPEG has no transparency. */
export async function jpeg(svg: string, w: number, h: number, scale = 1, quality = 0.9): Promise<Uint8Array | null> {
  const canvas = await paint(svg, w, h, scale, PAPER);
  if (!canvas) return null;
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}
