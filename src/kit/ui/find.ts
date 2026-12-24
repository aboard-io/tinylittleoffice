/**
 * <to-find>: Find in this document (Mod+F), a small bar beside the app's bar. It finds every term of the search
 * (search.ts), ignoring case and accents, and marks them with the CSS Custom Highlight API, which leaves the page's
 * DOM alone.
 *
 * An editor whose words are not page text (a sheet's cells are inputs) implements Findable. One that can change its
 * words implements Replacer, and the bar then offers a second row with Replace and Replace all. While that row is
 * open the search is one phrase, as typed.
 *
 * Closing the bar returns the focus to where it was. Escape moves it to the current match instead, if there is one.
 */
import { LitElement, html, nothing } from 'lit';
import { Replace } from 'lucide';
import { fold, termsOf } from '../share/search.ts';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { toast } from '../core/say.ts';
import { reveal } from './scroll.ts';
import { focusBack } from './dialog.ts';

/** A match on the page: a range of its text, or a field (a table's cell) that holds the words. */
export type Hit = Range | HTMLInputElement | HTMLTextAreaElement;
/** What an editor found: how many matches, and how to show one. */
export interface Found {
  count: number;
  go(i: number): void;
  /** The `i`th match on the page. */
  hit?(i: number): Hit | undefined;
  /** Removes the marks, before a new search or when the bar closes. */
  clear?(): void;
  /** Escape closed the bar: move the focus to the current match. */
  leave?(): void;
}
/** An editor that does its own finding. */
export interface Findable {
  find(terms: string[]): Found;
}
/** An editor that can replace. It replaces every match of `words`, or only the one at `hit`, as one undo step, and returns how many. */
export interface Replacer extends Element {
  replace(words: string, to: string, hit?: Hit): number;
}
const canReplace = (el: Element | null): el is Replacer => !!el && typeof (el as Replacer).replace === 'function' && !(el as { readOnly?: boolean }).readOnly;
const isFindable = (el: unknown): el is Findable => !!el && typeof (el as Findable).find === 'function';

/** The elements whose text is not the document's. */
const NOT_WORDS = 'to-bar, to-context, [popover], dialog, to-dialog, script, style, template, .to-find, .sr-only';

/** The ranges under `root` that match the terms, in reading order. Editors that filter their rows also use it to mark matches. */
export function rangesIn(root: Element, terms: string[]): Range[] {
  if (!terms.length) return [];
  const out: Range[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(NOT_WORDS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.nodeValue ?? '';
    if (!text.trim()) continue;
    const f = fold(text);
    const spans: [number, number][] = [];
    for (const term of terms) for (let i = f.indexOf(term); i >= 0; i = f.indexOf(term, i + term.length)) spans.push([i, i + term.length]);
    spans.sort((a, b) => a[0] - b[0]);
    let end = -1;
    for (const [a, b] of spans) {
      if (a < end) continue;
      const r = document.createRange();
      r.setStart(n, a);
      r.setEnd(n, b);
      out.push(r);
      end = b;
    }
  }
  return out;
}

export const highlights = () => (typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null);

/** The fields under `root` whose value holds a term. A field's value is not page text. */
const fieldsIn = (root: Element, terms: string[]) =>
  [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type=text], input:not([type])')].filter(
    (f) => f.offsetParent && !f.closest(NOT_WORDS) && terms.some((x) => fold(f.value).includes(x)),
  );

/** Finds the terms in the page text under `root` and marks them. */
function findInPage(root: Element, terms: string[]): Found {
  const ranges = rangesIn(root, terms);
  const fields = fieldsIn(root, terms);
  const node = (h: Hit): Node => (h instanceof Range ? h.startContainer : h);
  const before = (a: Hit, b: Hit) => (node(a) === node(b) ? 0 : node(a).compareDocumentPosition(node(b)) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  const hits: Hit[] = fields.length ? [...ranges, ...fields].sort(before) : ranges;
  const hl = highlights();
  let now = -1;
  hl?.set('to-find', new Highlight(...ranges));
  hl?.delete('to-find-now');
  for (const f of fields) f.dataset.found = '';
  return {
    count: hits.length,
    hit: (i) => hits[i],
    go(i) {
      const h = hits[i];
      if (!h) return;
      now = i;
      hl?.delete('to-find-now');
      for (const f of fields) f.dataset.found = f === h ? 'now' : '';
      if (h instanceof Range) hl?.set('to-find-now', new Highlight(h));
      const at = h instanceof Range ? h.startContainer.parentElement : h;
      if (at) reveal(at, { rect: h.getBoundingClientRect(), block: 'center', inline: true });
    },
    clear() {
      hl?.delete('to-find');
      hl?.delete('to-find-now');
      for (const f of fields) delete f.dataset.found;
    },
    leave() {
      // In editable text the match is also selected, ready to type over.
      const h = hits[now];
      if (h && !(h instanceof Range)) return h.focus({ preventScroll: true });
      const box = h?.startContainer.parentElement?.closest<HTMLElement>('[contenteditable=true]');
      if (!h || !box) return;
      box.focus({ preventScroll: true });
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(h);
    },
  };
}

export class ToFind extends LitElement {
  static properties = { open: { type: Boolean, reflect: true }, replacing: { state: true }, query: { state: true }, at: { state: true }, count: { state: true } };
  declare open: boolean;
  /** Whether the Replace row is open. */
  declare replacing: boolean;
  declare query: string;
  /** The current match, from 0. -1 for none. */
  declare at: number;
  declare count: number;
  /** The editor to search. */
  target: Element | null = null;
  /**
   * Places the bar by the target alone, for a page that is not the site: at the top right of what is visible of the
   * target, under the target's bar if it has one. Otherwise the bar is placed by the site's column and header.
   */
  near = false;
  private found: Found | null = null;
  /** What had the focus when the bar opened. */
  private from: HTMLElement | null = null;

  constructor() {
    super();
    this.open = false;
    this.replacing = false;
    this.query = '';
    this.at = -1;
    this.count = 0;
  }
  createRenderRoot() {
    return this;
  }
  get input(): HTMLInputElement | null {
    return this.querySelector('input');
  }
  /** Opens the bar and searches for the words selected in the page. If it is already open, selects its field. */
  async show() {
    const at = document.activeElement;
    if (!this.open) this.from = at instanceof HTMLElement && at !== document.body && !this.contains(at) ? at : null;
    const picked = window.getSelection()?.toString().trim() ?? '';
    if (picked && !picked.includes('\n') && picked.length < 80) this.query = picked;
    this.open = true;
    await this.updateComplete;
    this.place();
    this.input?.focus();
    this.input?.select();
    if (this.query) this.run(0);
  }
  close() {
    if (!this.open) return;
    // On Escape, `leave` has already moved the focus to the match.
    if (this.contains(document.activeElement)) focusBack(this.from);
    this.from = null;
    this.found?.clear?.();
    this.found = null;
    this.open = false;
    this.at = -1;
    this.count = 0;
  }
  /** Places the bar beside the app's bar: under it at the column's top, or over it at the column's bottom (on a phone). */
  private place() {
    if (this.near) return this.placeNear();
    const bar = this.target?.querySelector('to-bar')?.getBoundingClientRect();
    const col = this.target?.closest('main')?.getBoundingClientRect();
    if (bar && col && bar.top >= col.bottom - 1) {
      this.style.top = `${Math.round(bar.top - this.offsetHeight - 4)}px`;
      return;
    }
    const below = bar ? bar.bottom : (document.querySelector('.to-header')?.getBoundingClientRect().bottom ?? 0);
    this.style.top = `${Math.round(Math.max(0, below) + 4)}px`;
  }
  /** Places the bar by the target (`near`). */
  private placeNear() {
    const t = this.target;
    if (!t) return;
    const box = t.getBoundingClientRect();
    const bar = t.querySelector('to-bar')?.getBoundingClientRect();
    const top = Math.max(0, bar && bar.height ? bar.bottom : box.top) + 4;
    this.style.top = `${Math.round(Math.min(top, innerHeight - this.offsetHeight - 4))}px`;
    this.style.right = `${Math.round(Math.max(4, innerWidth - box.right + 4))}px`;
  }
  /** Searches again, because the document may have changed, and shows match `i`. */
  private run(i: number) {
    this.found?.clear?.();
    const terms = this.replaces ? [fold(this.query)].filter((x) => x.trim()) : termsOf(this.query);
    const target = this.target;
    this.found = !target || !terms.length ? null : isFindable(target) ? target.find(terms) : findInPage(target, terms);
    this.count = this.found?.count ?? 0;
    this.at = this.count ? ((i % this.count) + this.count) % this.count : -1;
    if (this.at >= 0) this.found!.go(this.at);
  }
  private get replaces(): boolean {
    return this.replacing && canReplace(this.target);
  }
  /** Opens or closes the Replace row, and searches again. */
  private toggle = () => {
    this.replacing = !this.replacing;
    this.run(Math.max(0, this.at));
    void this.updateComplete.then(() => (this.place(), this.querySelector<HTMLInputElement>(this.replacing ? '.to-find-put' : '.to-find-input')?.focus()));
  };
  /** Replaces the current match and shows the next, or replaces them all. Says why if one was left alone. */
  private async put(all: boolean) {
    const target = this.target;
    const hit = this.found?.hit?.(this.at);
    if (!canReplace(target) || !this.query.trim() || (!all && !hit)) return;
    const to = this.querySelector<HTMLInputElement>('.to-find-put')!.value;
    const n = target.replace(this.query, to, all ? undefined : hit);
    if (all || !n) toast(n ? t('find-replaced-n', { n }) : t('find-not-replaced'));
    await (target as Element & { updateComplete?: Promise<unknown> }).updateComplete;
    await Promise.all([...target.querySelectorAll<LitElement>('to-text, to-notes, to-write-table')].map((x) => x.updateComplete));
    // The next match now has this one's index, unless the replacement still contains the words.
    this.run(all ? 0 : n && !fold(to).includes(fold(this.query)) ? (this.at >= this.count - 1 ? 0 : this.at) : this.at + 1);
  }
  next = () => this.run(this.at + 1);
  prev = () => this.run(this.at < 0 ? -1 : this.at - 1);
  private onPutKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.isComposing) return this.onKey(e);
    e.preventDefault();
    void this.put(false);
  };
  private onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) this.prev();
      else this.next();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // The current match takes the focus. Without one, closing returns the focus to where it was.
      this.found?.leave?.();
      this.close();
    }
  };
  render() {
    if (!this.open) return html``;
    const status = !this.query.trim() ? '' : this.count ? t('common-n-of-count', { n: this.at + 1, count: this.count }) : t('find-not-found');
    return html`<div class="to-find" role="search" aria-label=${t('common-in-this-document')}>
      <input type="search" class="to-find-input" placeholder=${t('common-in-this-document')} aria-label=${t('common-in-this-document')} autocomplete="off" .value=${this.query} @input=${(e: Event) => ((this.query = (e.target as HTMLInputElement).value), this.run(0))} @keydown=${this.onKey} />
      <span class="to-find-count" role="status" aria-live="polite">${status}</span>
      <div class="to-find-nav">
      <button type="button" class="to-btn to-tool" aria-label=${t('common-previous')} title=${t('common-previous')} ?disabled=${!this.count} @click=${this.prev}>${icon(UI.up, 18)}</button>
      <button type="button" class="to-btn to-tool" aria-label=${t('common-next')} title=${t('common-next')} ?disabled=${!this.count} @click=${this.next}>${icon(UI.down, 18)}</button>
      ${canReplace(this.target) ? html`<button type="button" class="to-btn to-tool to-find-more" aria-label=${t('find-replace')} title=${t('find-replace')} aria-expanded=${this.replacing} @click=${this.toggle}>${icon(Replace, 18)}</button>` : nothing}
      <button type="button" class="to-btn to-tool" aria-label=${t('common-close')} title=${t('common-close')} @click=${() => this.close()}>${icon(UI.close, 18)}</button>
      </div>
      ${
        this.replaces
          ? html`<div class="to-find-row">
              <input type="text" class="to-find-input to-find-put" placeholder=${t('find-replace-with')} aria-label=${t('find-replace-with')} autocomplete="off" @keydown=${this.onPutKey} />
              <button type="button" class="to-btn to-find-one" ?disabled=${!this.count} @click=${() => void this.put(false)}>${t('find-replace')}</button>
              <button type="button" class="to-btn to-find-all" ?disabled=${!this.count} @click=${() => void this.put(true)}>${t('find-replace-all')}</button>
            </div>`
          : nothing
      }
    </div>`;
  }
}
customElements.define('to-find', ToFind);

/**
 * Opens Find over `target` (a mounted editor) on a page that is not the site. The page has one <to-find>, added to
 * `into` the first time. The editors leave Mod+F to the page, which binds it to call this.
 */
export async function find(target: Element, into: Element = document.body): Promise<ToFind> {
  let bar = into.querySelector<ToFind>(':scope > to-find[data-near]');
  if (!bar) {
    bar = document.createElement('to-find');
    bar.dataset.near = '';
    into.append(bar);
  }
  if (bar.target !== target) bar.close();
  bar.target = target;
  bar.near = true;
  await bar.show();
  return bar;
}

declare global {
  interface HTMLElementTagNameMap {
    'to-find': ToFind;
  }
}
