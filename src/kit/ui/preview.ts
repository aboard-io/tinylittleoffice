/**
 * <to-preview hash="#/v1/write/…">: the first page of a document as a small picture, drawn from its link. Every
 * preview is a 4:3 box, which the page covers and is cropped to (CROPPED in kit/draw/draw.ts). It is drawn when it
 * scrolls into view and kept in memory by its link. A document that cannot be read is a blank page.
 */
import { appOf } from '../core/apps.ts';
import { decodeDoc } from '../core/codec.ts';
import { CROPPED, pageSvg } from '../draw/draw.ts';
import { iconNamed, iconNames, iconsComplete, loadIcons } from '../draw/icons.ts';
import { LINK_VERSION, parseHash } from '../core/route.ts';

/** A blank page. */
const BLANK = pageSvg({ w: 85, h: 110, svg: '' }, CROPPED);
const drawn = new Map<string, string>();

/** Links drawn without an icon that is not in the starter set. They are drawn again once the rest of Lucide has loaded. */
const waiting = new Set<string>();

/** The preview of the document at this link, cached unless it is in `waiting`. */
function previewOf(hash: string): string {
  const had = drawn.get(hash);
  if (had !== undefined) return had;
  let svg = BLANK;
  try {
    const { app, payload, version } = parseHash(hash);
    const def = app ? appOf(app) : undefined;
    // A link from a newer version has a payload this version cannot read.
    const doc = payload && version <= LINK_VERSION ? decodeDoc(payload) : '';
    if (doc && !iconsComplete() && iconNames(doc).some((n) => !iconNamed(n))) waiting.add(hash);
    const page = def && doc ? def.view(doc, { small: true, thumb: true })[0] : undefined;
    if (page) svg = pageSvg(page, CROPPED);
  } catch {
    svg = BLANK;
  }
  // The stylesheet sets the box's size.
  svg = svg.replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1 aria-hidden="true"');
  if (!waiting.has(hash)) drawn.set(hash, svg);
  return svg;
}

let seen: IntersectionObserver | null = null;
const watcher = () =>
  (seen ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        seen!.unobserve(e.target);
        (e.target as ToPreview).draw();
      }
    },
    { rootMargin: '200px 0px' },
  ));

export class ToPreview extends HTMLElement {
  static observedAttributes = ['hash'];
  connectedCallback() {
    this.setAttribute('aria-hidden', 'true');
    watcher().observe(this);
  }
  disconnectedCallback() {
    seen?.unobserve(this);
  }
  attributeChangedCallback() {
    if (!this.isConnected) return;
    this.replaceChildren();
    watcher().observe(this);
  }
  /** Draws the preview. Called when it scrolls into view. */
  draw() {
    const hash = this.getAttribute('hash') ?? '';
    const box = document.createElement('template');
    box.innerHTML = previewOf(hash);
    this.replaceChildren(box.content);
    if (waiting.delete(hash)) void loadIcons().then(() => iconsComplete() && this.isConnected && this.getAttribute('hash') === hash && this.draw());
  }
}
if (!customElements.get('to-preview')) customElements.define('to-preview', ToPreview);
