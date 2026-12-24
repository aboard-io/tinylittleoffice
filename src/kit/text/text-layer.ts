/**
 * A document's text layer as its app gives it (src/doc/text.ts): the app's own where its model is spatial
 * (AppDef.text), else the kernel's from its blocks; a document fenced inside it read by its own app the same way.
 * Also a document's name when its words give it (`nameOf`), and that name set (`retitle`).
 * No DOM: the API and the command line read it too (src/api.ts `text`); kit/text/text-view.ts draws it.
 */
import { apply, hasClass, isText, parse, plainText, textOf, write, type Block, type Doc as Kernel, type TextNode } from '../../doc/index.ts';
import { lookup, type AppDef, type Doc } from '../core/app.ts';

export function textLayer(def: AppDef, doc: Doc): TextNode[] {
  if (def.text) return def.text(doc);
  return textOf(parse(doc), {
    inner: (lang, body) => {
      const inner = lookup.appOf(lang);
      return inner ? { k: 'doc', app: inner.name, title: inner.title(body), nodes: textLayer(inner, body) } : undefined;
    },
  });
}

const wordsOf = (b: Block): string => (isText(b) ? plainText(b.runs).replace(/\s+/g, ' ').trim() : '');
/**
 * What a document of words is called: the head's title, else its title heading, else its first heading, else its first
 * words, cut to about 60 characters ("Dear Margaret," is Dear Margaret).
 */
export function nameOf(doc: Kernel): string {
  if (doc.head.title) return doc.head.title;
  const heads = doc.blocks.filter((b) => b.k === 'h' && wordsOf(b));
  const head = heads.find((b) => b.k === 'h' && b.level === 1 && hasClass(b, 'title')) ?? heads[0];
  if (head) return wordsOf(head);
  const first = doc.blocks.map(wordsOf).find((s) => /[\p{L}\p{N}]/u.test(s)) ?? '';
  return first.length > 60 ? first.slice(0, 60).replace(/\s+\S*$/, '') + '…' : first.replace(/[\s,;:]+$/, '');
}
/** The document with this name in its head; '' takes the name out. */
export const retitle = (text: Doc, title: string): Doc => write(apply(parse(text), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));
