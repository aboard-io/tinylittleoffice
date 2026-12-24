/**
 * Turns a text into another app's document, for "Open in". As slides, each heading or page break starts a slide, and
 * a horizontal rule is dropped because a rule in a deck also starts a slide. As an outline, the headings and
 * paragraphs become a tree (outline/model.ts `listify`).
 */
import { applyAll, isRule, parse, plainText, write, type Block, type Doc, type Head } from '../../doc/index.ts';
import { listify } from '../outline/model.ts';
import { titleBlock } from './model.ts';

const head = (text: string): Head => {
  const doc = parse(text);
  const h = titleBlock(doc);
  const title = doc.head.title || (h ? plainText(h.runs).trim() : '');
  return title ? { title } : {};
};

/** The blocks without the title, which the head has. */
const body = (doc: Doc): Block[] => {
  const t = titleBlock(doc);
  return doc.blocks.filter((b) => b !== t);
};

export function writeToDeck(text: string): string {
  const doc = parse(text);
  const slides: Block[][] = [];
  const title = titleBlock(doc);
  let cur: Block[] | null = null;
  for (const b of doc.blocks) {
    if (isRule(b)) continue;
    if (b === title) {
      slides.push((cur = [{ k: 'h', level: 2, runs: b.runs, a: { cls: ['title'] } }]));
    } else if (b.k === 'h' && b.level <= 2) {
      slides.push((cur = [{ k: 'h', level: 2, runs: b.runs }]));
    } else if (b.k === 'hr') {
      cur = null;
    } else {
      if (!cur) slides.push((cur = []));
      // A lower heading becomes a bold line on the slide.
      cur.push(b.k === 'h' ? { k: 'p', runs: b.runs.map((r) => ({ ...r, b: true as const })) } : b);
    }
  }
  return write({ head: head(text), blocks: slides.filter((s) => s.length).flatMap((s, n) => (n ? [{ k: 'hr' } as Block, ...s] : s)) });
}

export function writeToOutline(text: string): string {
  const doc: Doc = { head: head(text), blocks: body(parse(text)).filter((b) => b.k !== 'hr') };
  return write(applyAll(doc, listify(doc)));
}
