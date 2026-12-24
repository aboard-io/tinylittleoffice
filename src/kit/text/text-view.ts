/**
 * Draws the text layer (src/doc/text.ts, kit/text/text-layer.ts) as plain HTML: headings, paragraphs, lists, tables,
 * embedded documents as sections, footnotes, and a rule between pages. kit.css styles it (.to-display-text).
 *
 * A Present link (kit/core/shell.ts) puts it before the pages for screen readers, which skip the pages. Its Text
 * button shows it instead of the pages. An exported web page includes it too (kit/file/exports.ts htmlOf). Its links
 * are plain <a>s, so the link guard asks about them (kit/ui/link-guard.ts).
 */
import { cellLink, linkable, type TextList, type TextNode, type TextRun } from '../../doc/index.ts';
import { xml } from '../draw/draw.ts';
import { t } from '../core/i18n.ts';

/** Text with its marks. A line break is a <br>, and a footnote's mark is its number, raised. */
function runs(rs: TextRun[]): string {
  return rs
    .map((r) => {
      if (r.note !== undefined) return `<sup>${xml(r.t)}</sup>`;
      let s = xml(r.t).replace(/\n/g, '<br>');
      if (r.c) s = `<code>${s}</code>`;
      if (r.b) s = `<strong>${s}</strong>`;
      if (r.i) s = `<em>${s}</em>`;
      if (r.u) s = `<u>${s}</u>`;
      if (r.s) s = `<s>${s}</s>`;
      if (r.h) s = `<mark>${s}</mark>`;
      return r.href && linkable(r.href) ? `<a href="${xml(r.href)}" rel="noopener noreferrer">${s}</a>` : s;
    })
    .join('');
}

function list(l: TextList): string {
  const tag = l.ord ? 'ol' : 'ul';
  const item = (it: TextList['items'][number]) => {
    const task =
      it.done === undefined
        ? ''
        : `<span class="to-text-box" aria-hidden="true">${it.done ? '☑' : '☐'}</span> <span class="sr-only">${xml(it.done ? t('editor-done-lowercase') : t('editor-not-done'))} </span>`;
    return `<li${it.done === undefined ? '' : ' class="to-text-task"'}>${task}${runs(it.runs)}${it.list ? list(it.list) : ''}</li>`;
  };
  return `<${tag}>${l.items.map(item).join('')}</${tag}>`;
}

function node(n: TextNode): string {
  switch (n.k) {
    case 'h':
      return `<h${n.level}>${runs(n.runs)}</h${n.level}>`;
    case 'p':
      return `<p>${runs(n.runs)}</p>`;
    case 'quote':
      return `<blockquote><p>${runs(n.runs)}</p></blockquote>`;
    case 'list':
      return list(n);
    case 'table':
      return `<table><thead><tr>${n.head.map((h) => `<th scope="col">${xml(h)}</th>`).join('')}</tr></thead><tbody>${n.rows.map((r) => `<tr>${r.map((c) => `<td>${cellLink(c) ? `<a href="${xml(cellLink(c))}">${xml(c)}</a>` : xml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'pre':
      return `<pre>${xml(n.body)}</pre>`;
    case 'doc':
      return `<section class="to-text-doc" aria-label="${xml(n.title || n.app)}">${textHtml(n.nodes)}</section>`;
    case 'notes':
      return `<section class="to-text-notes" aria-label="${xml(t('common-footnotes'))}"><ol>${n.notes.map((r) => `<li>${runs(r)}</li>`).join('')}</ol></section>`;
    case 'break':
      return '<hr>';
  }
}

/** The text layer as HTML, without a container. */
export const textHtml = (nodes: TextNode[]): string => nodes.map(node).join('\n');
