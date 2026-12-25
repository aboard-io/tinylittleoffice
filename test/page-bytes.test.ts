// The pages of three documents, as pageSvg writes them and as thumbnails, must be the same bytes as when these hashes
// were taken. The stylesheet's lengths and the zoom must not affect them. If you change how a page is drawn, update the
// hashes in the same commit.
import { test, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { appOf } from '../src/kit/core/apps.ts';
import { pageSvg } from '../src/kit/draw/draw.ts';

const DOCS: [string, string][] = [
  ['write', '# The quay\n\nThe ferry leaves the quay at **nine** and the café closes at five.\n\n- a list\n- of two\n'],
  ['deck', '# A talk\n\n## One\n\n- a point\n\n---\n\n## Two\n\nWords on a slide.\n'],
  ['draw', 'rect 10 10 100 60 "A box"\nellipse 160 40 80 50\n'],
];

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** Hashes all pages of each document, and then its thumbnail. */
const drawn = () =>
  DOCS.map(([id, doc]) => {
    const app = appOf(id)!;
    const pages = app.view(doc, { still: true }).map((p) => pageSvg(p));
    const thumb = app.view(doc, { small: true, thumb: true }).map((p) => pageSvg(p));
    return `${id}: ${hash(pages.join('\n'))} ${hash(thumb.join('\n'))}`;
  });

test('the pages and thumbnails of three documents are the expected bytes', () => {
  expect(drawn()).toEqual(EXPECTED);
});

// The deck's pages include a QR code of its link, so they also change when the link format or its dictionary does. All
// of them change with the font stack or its width table (textWidth in kit/draw/draw.ts).
const EXPECTED = ['write: 7fa7e906573f1eb5 191769917eca34cf', 'deck: f0ca5c3cd4544fe8 4591013f70b3b48d', 'draw: ae66f4e757ef97b9 ae66f4e757ef97b9'];
