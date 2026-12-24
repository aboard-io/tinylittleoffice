/** Sharing a link: copying it, the device's share sheet, the services' compose pages, and the embed code. Short links are in kit/share/short.ts. */
import { t } from '../core/i18n.ts';
import { toast } from '../core/say.ts';
import { origin } from '../core/network.ts';

export async function copyText(text: string, said = t('share-link-copied')): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
    return true;
  } catch {
    toast(t('share-could-not-copy'));
    return false;
  }
}

/** Whether the device has a share sheet. */
export const canShareNative = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/** Opens the share sheet with the link, and a picture of the document if the device accepts files. */
export async function shareNative(title: string, url: string, png?: Uint8Array | null) {
  const data: ShareData = { title, text: title, url };
  if (png) {
    const file = new File([png as BlobPart], `${title || 'document'}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) data.files = [file];
  }
  try {
    await navigator.share(data);
  } catch {
    /* dismissed */
  }
}

/* ---------- the services' own compose boxes, and the embed code ---------- */

/** The services a link can be posted to. Each opens its own compose page; none of their scripts load here. */
export type Service = 'bluesky' | 'mastodon' | 'x' | 'linkedin' | 'email';
export const SERVICES: readonly Service[] = ['bluesky', 'mastodon', 'x', 'linkedin', 'email'];
export const SERVICE_NAMES: Record<Service, string> = { bluesky: 'Bluesky', mastodon: 'Mastodon', x: 'X', linkedin: 'LinkedIn', email: 'Email' };

/** The host of a Mastodon server as typed ("@me@mastodon.social", "https://hachyderm.io/"), or ''. */
export function mastodonHost(typed: string): string {
  const s = typed
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^@?[^@/\s]+@/, '')
    .replace(/[/?#].*$/, '')
    .toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/.test(s) ? s : '';
}

/** The address of a service's compose page with this title and link, or '' for Mastodon without a server. */
export function shareUrl(service: Service, title: string, link: string, mastodon = ''): string {
  const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
  const text = title ? `${title} ${link}` : link;
  switch (service) {
    case 'bluesky':
      return `${origin('bskyShare')}/intent/compose?${q({ text })}`;
    case 'mastodon':
      return mastodon ? `https://${mastodon}/share?${q({ text })}` : '';
    case 'x':
      return `${origin('xShare')}/intent/post?${q({ text: title, url: link })}`;
    case 'linkedin':
      return `${origin('linkedin')}/sharing/share-offsite/?${q({ url: link })}`;
    case 'email':
      return `mailto:?${q({ subject: title, body: link }).replace(/\+/g, '%20')}`;
  }
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** An iframe of a document's embed page ("<site>embed/#/b2/<app>.embed/…"), the only page the site lets others frame. */
export function embedCode(src: string, title: string, w = 640, h = 480): string {
  return `<iframe src="${attr(src)}" title="${attr(title)}" loading="lazy" referrerpolicy="no-referrer" allowfullscreen style="width:100%;max-width:${w}px;aspect-ratio:${w}/${h};border:1px solid #d4d4d8;border-radius:8px"></iframe>`;
}
