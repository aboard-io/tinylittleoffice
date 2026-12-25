/**
 * The looks: the type a document is set in, named by `look:` in its head. Each output applies it: the editor and web
 * page in CSS, the pages, Word and RTF. Sans, serif and mono are IBM Plex (src/styles/fonts.css), with system fonts
 * as a fallback.
 *
 *   sans     the default
 *   serif    serif
 *   mono     monospace, like a typewriter's page
 *   mixed    serif headings and a sans body
 *   inverse  sans headings and a serif body
 *   book     justified serif, paragraphs indented with no gap, small capital headings
 *   news     a narrow serif title and a sans body in two columns on paper
 */
import type { Doc } from '../../doc/index.ts';
import { FONT, MONO } from '../../kit/draw/draw.ts';
import { t } from '../../kit/core/i18n.ts';

export type Face = 'sans' | 'serif' | 'mono' | 'narrow';
export type LookId = 'sans' | 'serif' | 'mono' | 'mixed' | 'inverse' | 'book' | 'news';

/** Font stacks for CSS and SVG. */
export const STACKS: Record<Face, string> = {
  sans: FONT,
  serif: "'IBM Plex Serif', Charter, 'Bitstream Charter', 'Iowan Old Style', 'Palatino Linotype', Georgia, 'Noto Serif', serif",
  mono: MONO,
  narrow: "'Bodoni 72', Didot, 'Times New Roman', Times, 'Noto Serif', serif",
};
/**
 * How wide each face sets compared with the sans, which text is measured in (kit/draw/draw.ts textWidth). Measured.
 */
export const WIDTH: Record<Face, number> = { sans: 1, serif: 1.06, mono: 1.23, narrow: 0.9 };
/** One font name per face for .docx and .rtf, chosen because most systems have it. */
export const NAMED: Record<Face, { name: string; rtf: 'fswiss' | 'froman' | 'fmodern' }> = {
  sans: { name: 'Calibri', rtf: 'fswiss' },
  serif: { name: 'Georgia', rtf: 'froman' },
  mono: { name: 'Courier New', rtf: 'fmodern' },
  narrow: { name: 'Times New Roman', rtf: 'froman' },
};

export interface Look {
  id: LookId;
  name: () => string;
  /** The two lines the Look menu shows in this look. */
  sample: () => string;
  head: Face;
  body: Face;
  justify?: boolean;
  /** Indents each paragraph after the first and removes the gaps. */
  indent?: boolean;
  /** Sets headings, but not the title, in small capitals. */
  caps?: boolean;
  /** Sets the body in two columns on paper. */
  columns?: 2;
}

export const LOOKS: Record<LookId, Look> = {
  sans: { id: 'sans', name: () => t('write-sans'), sample: () => t('write-clean-and-plain-throughout'), head: 'sans', body: 'sans' },
  serif: { id: 'serif', name: () => t('looks-serif'), sample: () => t('write-bookish-serif-throughout'), head: 'serif', body: 'serif' },
  mono: { id: 'mono', name: () => t('looks-typewriter'), sample: () => t('write-monospace-ragged-right'), head: 'mono', body: 'mono' },
  mixed: { id: 'mixed', name: () => t('write-serif-and-sans'), sample: () => t('write-serif-headings-sans-text'), head: 'serif', body: 'sans' },
  inverse: { id: 'inverse', name: () => t('write-sans-and-serif'), sample: () => t('write-sans-headings-serif-text'), head: 'sans', body: 'serif' },
  book: { id: 'book', name: () => t('write-book'), sample: () => t('write-justified-indented-small-caps'), head: 'serif', body: 'serif', justify: true, indent: true, caps: true },
  news: { id: 'news', name: () => t('write-newspaper'), sample: () => t('write-narrow-headline-two-columns'), head: 'narrow', body: 'sans', columns: 2 },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

export const lookOf = (doc: Doc): Look => (Object.hasOwn(LOOKS, doc.head.look ?? '') ? LOOKS[doc.head.look as LookId] : LOOKS.sans);
