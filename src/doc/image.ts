/**
 * A picture a host keeps, as a fence named "image". The body is the host's reference to the bytes; the attributes
 * hold the alt words and the size:
 *
 *   ```image {alt="A cat on a mat" w=640 h=480}
 *   asset:7f3a…
 *   ```
 *
 * The reference is one opaque word, such as a server's id. It is not a web address or a data: URL, so a document
 * fetches nothing from another site and its link stays short. The site stores no bytes and has no pictures; a page
 * that does turns them on with its host's `images` (kit/core/host.ts). Other attributes (a host's `class=thumb`)
 * survive every edit.
 *
 * `align=left`, `right` or `center` draws the picture at its size (`w`, else a share of the column) on that side,
 * with the words wrapping round it where they can. With no `align` it fills the column.
 */
import { attr, type Attrs, type Block, type Doc, type FenceBlock } from './model.ts';
import { parse } from './tlo.ts';

/** The fence's language that names a host-kept picture. */
export const IMAGE_LANG = 'image';

/** A picture as a document holds it: the host's reference, its alt words, and its size in pixels where known. */
export interface Image {
  ref: string;
  alt: string;
  w?: number;
  h?: number;
  /** Where the picture sits, drawn at its size. Absent means the column's width. */
  align?: Align;
}

/** The values `align` may have (see the header). */
const ALIGNS = ['left', 'center', 'right'] as const;
export type Align = (typeof ALIGNS)[number];
const isAlign = (s: string | undefined): s is Align => !!s && (ALIGNS as readonly string[]).includes(s);

/** A reference a host may keep: one word that is not a web address or a data, blob, file or javascript URL. */
const REF = /^(?!(?:https?|data|blob|file|javascript):)[^\s]+$/i;

/** A size attribute as a number of pixels, or undefined. */
const px = (s: string | undefined): number | undefined => (s && /^\d{1,5}$/.test(s) && Number(s) > 0 ? Number(s) : undefined);

/** The picture in a block. Null when the block is not an image fence or its body is not a valid reference. */
export function imageOf(b: Block | undefined | null): Image | null {
  if (!b || b.k !== 'fence' || b.lang !== IMAGE_LANG) return null;
  const ref = b.body.trim();
  if (!REF.test(ref)) return null;
  const w = px(attr(b, 'w'));
  const h = px(attr(b, 'h'));
  const align = attr(b, 'align');
  return { ref, alt: attr(b, 'alt') ?? '', ...(w ? { w } : {}), ...(h ? { h } : {}), ...(isAlign(align) ? { align } : {}) };
}

/** An image fence with `align` set, or removed for null. Its other attributes stay. */
export function withAlign(b: FenceBlock, align: Align | null): FenceBlock {
  const kv: Record<string, string> = { ...(b.a?.kv ?? {}) };
  if (align) kv.align = align;
  else delete kv.align;
  const a: Attrs = { ...(b.a?.id ? { id: b.a.id } : {}), ...(b.a?.cls?.length ? { cls: [...b.a.cls] } : {}), ...(Object.keys(kv).length ? { kv } : {}) };
  return { ...b, ...(Object.keys(a).length ? { a } : { a: undefined }) };
}

/** Whether a block is an image fence, well formed or not. The lint names a malformed one. */
export const isImage = (b: Block): boolean => b.k === 'fence' && b.lang === IMAGE_LANG;

/** An image fence for a reference, with its alt and size where given. `a` holds any other attributes. */
export function imageBlock(ref: string, alt = '', w?: number, h?: number, a?: Attrs): FenceBlock {
  const kv: Record<string, string> = { ...(alt ? { alt } : {}), ...(w ? { w: String(Math.round(w)) } : {}), ...(h ? { h: String(Math.round(h)) } : {}) };
  for (const [k, v] of Object.entries(a?.kv ?? {})) if (!(k in kv) && k !== 'alt' && k !== 'w' && k !== 'h') kv[k] = v;
  const attrs: Attrs = { ...(a?.id ? { id: a.id } : {}), ...(a?.cls?.length ? { cls: [...a.cls] } : {}), ...(Object.keys(kv).length ? { kv } : {}) };
  return { k: 'fence', lang: IMAGE_LANG, body: ref.trim(), ...(Object.keys(attrs).length ? { a: attrs } : {}) };
}

/**
 * Every picture reference in a document, each once, in order, including those in documents fenced inside it. Every
 * fence is read as a document, because the kernel does not know which names are apps. A server uses the list to
 * delete pictures nothing names, so a false match keeps a byte and a miss would lose a picture. Needs no DOM.
 */
export function imageRefs(doc: Doc | Block[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (blocks: Block[], depth: number) => {
    for (const b of blocks) {
      if (b.k !== 'fence') continue;
      const im = imageOf(b);
      if (im) {
        if (!seen.has(im.ref)) (seen.add(im.ref), out.push(im.ref));
      } else if (b.lang && depth < 8 && b.body.includes('```')) walk(parse(b.body).blocks, depth + 1);
    }
  };
  walk(Array.isArray(doc) ? doc : doc.blocks, 0);
  return out;
}
