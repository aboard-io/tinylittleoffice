/**
 * The site's logo: a sheet of paper with a folded corner and a link on it. It is drawn as Lucide draws its icons (24
 * by 24, a 2px stroke, round caps) so that it matches them. The link is Lucide's chain at two fifths of its size,
 * which is still visible at 16px. The menu button, the drawer, the favicon and app icons (scripts/icons.ts) and the
 * cards (scripts/make-cards.ts) all use this drawing.
 */
export const markPaths = [
  'M14.5 2.5h-9a1 1 0 0 0-1 1v17a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V7.5z', // the sheet
  'M14.5 2.5v5h5', // the fold
  'M11.12 14.24a2.2 2.2 0 0 0 3.32.24l1.32-1.32a2.2 2.2 0 0 0-3.11-3.11l-.76.75', // the link's upper loop
  'M12.88 13.36a2.2 2.2 0 0 0-3.32-.24l-1.32 1.32a2.2 2.2 0 0 0 3.11 3.11l.75-.75', // the link's lower loop
];

/** The logo as an <svg>, in the color of the text around it. `size` is in sixteenths of the scale (--i, kit.css). */
export function mark(size = 24, cls = 'to-mark'): string {
  return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" style="--i:${size / 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${markPaths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}
