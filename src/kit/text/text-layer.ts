/**
 * A document's text layer as its app gives it (src/doc/text.ts): the app's own where its model is spatial
 * (AppDef.text), else the kernel's from its blocks; a document fenced inside it read by its own app the same way.
 * No DOM: the API and the command line read it too (src/api.ts `text`); kit/text/text-view.ts draws it.
 */
import { parse, textOf, type TextNode } from '../../doc/index.ts';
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

/** A text node's words, plain: a paragraph's or a heading's, a list's first item's, a document's title. */
function wordsOf(n: TextNode): string {
  if (n.k === 'p' || n.k === 'h' || n.k === 'quote') return n.runs.map((r) => r.t).join('');
  if (n.k === 'list') return n.items[0] ? n.items[0].runs.map((r) => r.t).join('') : '';
  if (n.k === 'doc') return n.title;
  return '';
}

/**
 * What a document held inside another says in a line, for a card or a listing: its title, else, for an app whose model
 * is spatial, the first words it gives of it (AppDef.text: a graph's or a model's description, not its table's
 * header), else its first line. A
 * document locked with a password says nothing (kit/share/locked.ts). Every host's card reads it, so every app is
 * summed up as its own app would.
 */
export function gistOf(app: string, body: string): string {
  if (app === 'locked') return '';
  const def = lookup.appOf(app);
  const title = def?.title(body).trim();
  if (title) return title;
  // An app whose model is spatial says what it shows (AppDef.text); a document of words is its first line.
  const said = def?.text
    ? def
        .text(body)
        .map(wordsOf)
        .find((w) => w.trim())
    : undefined;
  // Its first line of words, after its head (`---` … `---`, the keys an app reads).
  const words = body.replace(/^---\n[\s\S]*?\n(?:---|\.\.\.)\n/, '');
  return (said ?? words.split('\n').find((l) => l.trim() && !/^---/.test(l)) ?? '').replace(/\s+/g, ' ').trim();
}
