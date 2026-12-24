/**
 * The QR code as a picture in a document: a "```qr```" fence. An empty fence is the code of this document's own link
 * (`setSelfLink`), drawn again at each change. A fence with an address is that address's code. Write and Deck insert
 * it from Insert ▾ ("QR code of this document") and draw it as they draw an embedded document. The registry's lookup
 * knows it as "qr" (kit/core/apps.ts), but it is not an app: it has no place on the home page and no editor.
 */
import { QrCode } from 'lucide';
import type { AppDef, Page } from '../core/app.ts';
import { MUTED, rect, text } from './draw.ts';
import { t } from '../core/i18n.ts';
import { QR_MAX_BYTES, qrSvg } from './qr.ts';
import type { Block } from '../../doc/index.ts';

export const QR_LANG = 'qr';

let self = '';
/** The current document's link. The shell sets it after every change. */
export const setSelfLink = (link: string) => void (self = link);
const selfLink = () => self;

/** A QR fence for this document's own code. */
export const qrBlock = (): Block => ({ k: 'fence', lang: QR_LANG, body: '' });

/** The code of `link` as a page: the code on white with a line under it. A sentence instead when there is no link yet or it is too long for a code. */
export function qrPage(link: string, caption = t('common-qr-code-of-this-document')): Page {
  const W = 360;
  const bytes = new TextEncoder().encode(link);
  if (!link || bytes.length > QR_MAX_BYTES) {
    const why = link ? t('common-too-long-for-qr-code') : t('common-qr-code-of-this-document');
    return { w: W, h: 120, svg: rect(0, 0, W, 120, '#fff', 'rx="8"') + text(W / 2, 66, why, { px: 13, fill: MUTED, anchor: 'middle' }), alt: why };
  }
  const code = qrSvg(bytes);
  const n = Number(/viewBox="0 0 (\d+)/.exec(code)?.[1] ?? 0);
  const side = W - 40;
  const svg =
    rect(0, 0, W, W + 24, '#fff') +
    `<svg x="20" y="12" width="${side}" height="${side}" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">${code.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>` +
    text(W / 2, W + 8, caption, { px: 13, fill: MUTED, anchor: 'middle' });
  return { w: W, h: W + 24, svg, alt: caption };
}

/** What the registry's lookup returns for a QR fence: enough of a definition for a host app to draw it. */
export const qrPicture: AppDef = {
  id: QR_LANG,
  get name() {
    return t('common-qr-code');
  },
  get noun() {
    return t('common-qr-code');
  },
  group: '',
  icon: QrCode,
  get blurb() {
    return t('qr-code-of-this-document');
  },
  blank: () => '',
  templates: async () => [],
  editor: () => Promise.reject(new Error('A QR code is drawn, not edited')),
  title: () => '',
  retitle: (doc) => doc,
  view: (body) => [body.trim() ? qrPage(body.trim(), body.trim()) : qrPage(selfLink())],
  // What it is, and its address (this document's own if it has none).
  text: (body) => [{ k: 'p', runs: [{ t: `${t('common-qr-code')}: ` }, ...(body.trim() || selfLink() ? [{ t: body.trim() || selfLink(), href: body.trim() || selfLink() }] : [])] }],
};
