/**
 * A picture kept by the host: an "```image" fence (doc/image.ts) whose body is the host's reference. The registry's
 * lookup knows it as "image" (kit/core/apps.ts), so slides, pages, outlines and cards draw it like an embedded
 * document, but it is not an app: it has no place on the home page and no editor. With a host that keeps pictures
 * (kit/core/host.ts `images`), the page is the picture, loaded from the host's address. Without one, as on the site,
 * it is a plain card that says so, and nothing is fetched.
 *
 * An exported file (a PDF, a PNG, a print) cannot fetch. So `readyImages` first asks the host for the bytes and keeps
 * them as data: URLs, which `imageHref` then returns in place of the address. The kit's exports call it before they
 * build (kit/file/exports.ts).
 */
import { Image as ImageIcon } from 'lucide';
import type { AppDef, ExportContext, Page } from '../core/app.ts';
import type { FenceBlock } from '../../doc/model.ts';
import { host } from '../core/host.ts';
import { t } from '../core/i18n.ts';
import { MUTED, rect, SHADE, text, xml } from './draw.ts';
import { IMAGE_LANG, imageBlock, imageOf, imageRefs, parse, type Image } from '../../doc/index.ts';

export { IMAGE_LANG, imageBlock, imageOf };

/** The bytes the host gave, as data: URLs by reference (readyImages). */
const inlined = new Map<string, string>();

/** The type of a picture from its first bytes, or PNG if unknown. A browser goes by the bytes either way. */
function mimeOf(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[8] === 0x57) return 'image/webp';
  if (b[0] === 0x3c || (b[0] === 0xef && b[3] === 0x3c)) return 'image/svg+xml';
  return 'image/png';
}
const base64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * Asks the host for the bytes of each picture a document names, once per visit, and keeps them. Without bytes the
 * address stays, and a raster may still fetch it (kit/draw/raster.ts inlineImages, https only).
 */
export async function readyImages(text: string): Promise<void> {
  const bytes = host.images?.bytes;
  if (!bytes) return;
  await Promise.all(
    imageRefs(parse(text))
      .filter((ref) => !inlined.has(ref))
      .map(async (ref) => {
        try {
          const b = await bytes(ref);
          if (b?.length) inlined.set(ref, `data:${mimeOf(b)};base64,${base64(b)}`);
        } catch {
          // No bytes: the address stays.
        }
      }),
  );
}

/** Where a picture is drawn from: the context's answer, or the bytes from readyImages, or the host's address. Null when no host keeps it. */
export function imageHref(ref: string, ctx?: Pick<ExportContext, 'image'>): string | null {
  if (ctx?.image) return ctx.image(ref);
  return inlined.get(ref) ?? host.images?.url(ref) ?? null;
}

/** A picture's bytes, for a file that embeds them (a .docx, an RTF). */
export interface ImageData {
  mime: string;
  bytes: Uint8Array;
  /** Its size in pixels from the fence or the bytes, if either has it. */
  w?: number;
  h?: number;
}

/** The size in a PNG's, a GIF's or a JPEG's header, or undefined. */
function pixelSize(b: Uint8Array, mime: string): { w: number; h: number } | undefined {
  const at16 = (i: number) => (b[i] << 8) | b[i + 1];
  if (mime === 'image/png' && b.length >= 24) return { w: (at16(16) << 16) | at16(18), h: (at16(20) << 16) | at16(22) };
  if (mime === 'image/gif' && b.length >= 10) return { w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8) };
  if (mime === 'image/jpeg')
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return undefined;
      const marker = b[i + 1];
      // A start of frame (SOF0 to SOF15, except DHT, JPG and DAC) has the height, then the width.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: at16(i + 7), h: at16(i + 5) };
      i += 2 + at16(i + 2);
    }
  return undefined;
}

/**
 * A picture's bytes, from the context's answer or readyImages (`images.bytes`). Null when there are none, and the
 * file then has the picture's description instead.
 */
export function imageData(im: Image, ctx?: Pick<ExportContext, 'image'>): ImageData | null {
  const href = imageHref(im.ref, ctx);
  const m = href ? /^data:([^;,]+);base64,([\s\S]*)$/.exec(href) : null;
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const size = im.w && im.h ? { w: im.w, h: im.h } : pixelSize(bytes, m[1]);
  return { mime: m[1], bytes, ...size };
}

/** The host's address for a picture, for a page that can fetch (an editor, a web page). Null when no host keeps it. */
export const imageUrl = (ref: string): string | null => host.images?.url(ref) ?? null;

/** Whether this page's host keeps pictures. Insert ▾ offers one only then. */
export const imagesKept = (): boolean => !!host.images;

/** The box for a picture of unknown size: 4:3, as previews are. */
const W = 480;
const H = 360;

/** A picture's page: the whole picture inside its box, or a card with its description when no host keeps it. */
export function imagePage(im: Image, opts: { ctx?: Pick<ExportContext, 'image'>; w?: number; h?: number } = {}): Page {
  const href = imageHref(im.ref, opts.ctx);
  const alt = im.alt || t('common-picture');
  const w = opts.w ?? (im.w && im.h ? Math.min(W, im.w) : W);
  const h = opts.h ?? (im.w && im.h ? Math.round((w * im.h) / im.w) : H);
  if (href) return { w, h, svg: `<image href="${xml(href)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`, alt };
  const why = t('common-picture-not-kept-here');
  return {
    w,
    h,
    svg: rect(0, 0, w, h, SHADE, 'rx="8"') + text(w / 2, h / 2 - 4, why, { px: 13, fill: MUTED, anchor: 'middle' }) + (im.alt ? text(w / 2, h / 2 + 18, im.alt, { px: 13, anchor: 'middle' }) : ''),
    alt: why + (im.alt ? `: ${im.alt}` : ''),
  };
}

/** A picture's first description: its file name without the extension and dashes. */
const altFromName = (name: string): string =>
  name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();

/** A picture file chosen with the browser's file picker, through a temporary file input. Null when none was chosen. */
function fromDevice(): Promise<File | null> {
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.addEventListener('change', () => (done(input.files?.[0] ?? null), input.remove()), { once: true });
    input.addEventListener('cancel', () => (done(null), input.remove()), { once: true });
    document.body.append(input);
    input.click();
  });
}

/** How a file is chosen. A test replaces it, because it cannot use the native picker. */
export const picker: { choose(): Promise<File | null> } = { choose: fromDevice };
/** A picture file for Insert ▾ Picture, or null when none was chosen. */
export const chooseImageFile = (): Promise<File | null> => picker.choose();

/** A picture file's size as the browser reads it, or undefined if it cannot. */
async function imageSize(file: Blob): Promise<{ w: number; h: number } | undefined> {
  if (typeof createImageBitmap !== 'function') return undefined;
  try {
    const bmp = await createImageBitmap(file);
    const size = { w: bmp.width, h: bmp.height };
    bmp.close();
    return size;
  } catch {
    return undefined;
  }
}

/**
 * Uploads a file to the host and returns the fence to insert, or null. A file over the host's `maxBytes` is refused
 * with a message. The size is measured here when the host does not return it.
 */
export async function putImage(file: Blob, name = ''): Promise<FenceBlock | null> {
  const images = host.images;
  if (!images) return null;
  if (images.maxBytes && file.size > images.maxBytes) {
    const { toast } = await import('../core/say.ts');
    toast(t('common-picture-too-large', { max: `${Math.max(1, Math.round(images.maxBytes / 1024))} KB` }));
    return null;
  }
  const put = await images.put(file);
  const size = put.w && put.h ? { w: put.w, h: put.h } : await imageSize(file);
  return imageBlock(put.ref, altFromName(name), size?.w, size?.h);
}

/** What the registry's lookup returns for an image fence: enough of a definition for a host app to draw it. */
export const imagePicture: AppDef = {
  id: IMAGE_LANG,
  get name() {
    return t('common-picture');
  },
  get noun() {
    return t('common-picture-lowercase');
  },
  group: '',
  icon: ImageIcon,
  get blurb() {
    return t('common-picture-kept-by-this-page');
  },
  blank: () => '',
  templates: async () => [],
  editor: () => Promise.reject(new Error('A picture is drawn, not edited')),
  title: () => '',
  retitle: (doc) => doc,
  // The body has only the reference. The description and size are on the fence, which Write's card and pages draw
  // themselves.
  view: (body) => [imagePage(imageOf({ k: 'fence', lang: IMAGE_LANG, body }) ?? { ref: body.trim(), alt: '' })],
  text: () => [{ k: 'p', runs: [{ t: t('common-picture') }] }],
};
