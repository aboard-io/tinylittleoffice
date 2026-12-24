/**
 * A document's text layer (src/doc/text.ts): from the app when its model is spatial (AppDef.text), otherwise from the
 * kernel. An embedded document is read by its own app. Also a document's name (`nameOf`, `retitle`). No DOM: the API
 * and the command line use it, and kit/text/text-view.ts draws it.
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
/** A document's name: the title in its head, or its title heading, its first heading or its first words, cut to about 60 characters. */
export function nameOf(doc: Kernel): string {
  if (doc.head.title) return doc.head.title;
  const heads = doc.blocks.filter((b) => b.k === 'h' && wordsOf(b));
  const head = heads.find((b) => b.k === 'h' && b.level === 1 && hasClass(b, 'title')) ?? heads[0];
  if (head) return wordsOf(head);
  const first = doc.blocks.map(wordsOf).find((s) => /[\p{L}\p{N}]/u.test(s)) ?? '';
  return first.length > 60 ? first.slice(0, 60).replace(/\s+\S*$/, '') + '…' : first.replace(/[\s,;:]+$/, '');
}
/** The document with this title in its head. '' removes the title. */
export const retitle = (text: Doc, title: string): Doc => write(apply(parse(text), { op: 'head', key: 'title', value: title.replace(/\n/g, ' ').trim() || undefined }));
