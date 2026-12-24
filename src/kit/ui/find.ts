/**
 * <to-find>: Find in this document (Mod+F). A small bar beside the app's bar, on the column's side of it (under it
 * on a wide screen, over it where the bar is at the column's bottom, a phone's): the words to find, how many
 * there are and which is in hand, previous and next, Close. Every word of the search is found (search.ts's
 * terms: words, "phrases in quotes", case and accents aside). Where the app shows words, they are marked
 * through the browser's own highlights (the CSS Custom Highlight API: nothing in the page is changed), the
 * one in hand stronger, brought into view in the column (kit/ui/scroll.ts). An editor whose words are not text on
 * the page (a sheet's cells are inputs) finds them itself: it has a `find(terms)` (Findable) that counts and goes
 * to each. In an editor that can put other words in their place (Replacer), a button opens a second row: Replace and
 * Replace all. While it is open the search is one phrase, as typed. Closed, the focus goes back where it was (Escape takes it on to the match in hand, where there is one).
 */
import { LitElement, html, nothing } from 'lit';
import { Replace } from 'lucide';
import { fold, termsOf } from '../share/search.ts';
import { icon, UI } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { toast } from '../core/say.ts';
import { reveal } from './scroll.ts';
import { focusBack } from './dialog.ts';

/** A match on the page: a stretch of its text, or a field (a table's cell) whose words hold it. */
export type Hit = Range | HTMLInputElement | HTMLTextAreaElement;
/** What an editor found: how many, and a way to show the one in hand. */
export interface Found {
  count: number;
  go(i: number): void;
  /** The `i`th on the page. */
  hit?(i: number): Hit | undefined;
  /** The marks taken away (before a new search, or as the bar closes). */
  clear?(): void;
  /** The bar closed by Escape: the focus goes to the match in hand. */
  leave?(): void;
}
/** An editor that finds in its own way. */
export interface Findable {
  find(terms: string[]): Found;
}
/** An editor that replaces: every `words` put as `to`, or those at `hit` alone, as one step of its history; how many. */
export interface Replacer extends Element {
  replace(words: string, to: string, hit?: Hit): number;
}
const canReplace = (el: Element | null): el is Replacer => !!el && typeof (el as Replacer).replace === 'function' && !(el as { readOnly?: boolean }).readOnly;
const isFindable = (el: unknown): el is Findable => !!el && typeof (el as Findable).find === 'function';

/** Whose words these are not: the app's bar, menus, dialogs, the find bar itself. */
const NOT_WORDS = 'to-bar, to-context, [popover], dialog, to-dialog, script, style, template, .to-find, .sr-only';

/** Where the terms are among the words shown under `root`, in the order they are read (an editor that shows only its matching rows marks them with these too). */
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

/** The fields under `root` whose words hold a term: a text box's words are no text of the page. */
const fieldsIn = (root: Element, terms: string[]) =>
  [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type=text], input:not([type])')].filter(
    (f) => f.offsetParent && !f.closest(NOT_WORDS) && terms.some((x) => fold(f.value).includes(x)),
  );

/** The words on the page under `root`: marked, and each in turn shown. */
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
      // Words that can be typed in: the match chosen in them, to type over or mark.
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
  /** The second row is open: Replace and Replace all. */
  declare replacing: boolean;
  declare query: string;
  /** The match in hand, from 0; -1 for none. */
  declare at: number;
  declare count: number;
  /** Where to look: the editor. */
  target: Element | null = null;
  /**
   * Placed by the target alone (`find`, on a page that is not the site): at the top of what of the target is in view,
   * under its bar where it draws one, at its right edge. Otherwise placed by the site's page (its column, its header).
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
  /** Opened (or, open, the words chosen again to type over); the words selected in the page are what it looks for. */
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
    // The focus still in the bar goes back where it was (Escape has given it to the match in hand, where there is one).
    if (this.contains(document.activeElement)) focusBack(this.from);
    this.from = null;
    this.found?.clear?.();
    this.found = null;
    this.open = false;
    this.at = -1;
    this.count = 0;
  }
  /** Beside the app's bar, on the column's side of it: under it at the column's top, over it at the column's bottom (a phone's). */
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
  /** By the target (`near`): under its bar, or at its top, as far as either is in view; at its right edge. */
  private placeNear() {
    const t = this.target;
    if (!t) return;
    const box = t.getBoundingClientRect();
    const bar = t.querySelector('to-bar')?.getBoundingClientRect();
    const top = Math.max(0, bar && bar.height ? bar.bottom : box.top) + 4;
    this.style.top = `${Math.round(Math.min(top, innerHeight - this.offsetHeight - 4))}px`;
    this.style.right = `${Math.round(Math.max(4, innerWidth - box.right + 4))}px`;
  }
  /** Look again (the document may have changed) and show the `i`th. */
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
  /** The row opened or closed: the words looked for again, as one phrase or as terms. */
  private toggle = () => {
    this.replacing = !this.replacing;
    this.run(Math.max(0, this.at));
    void this.updateComplete.then(() => (this.place(), this.querySelector<HTMLInputElement>(this.replacing ? '.to-find-put' : '.to-find-input')?.focus()));
  };
  /** The match in hand replaced and the next one shown, or every one (`all`). One left as it is says why. */
  private async put(all: boolean) {
    const target = this.target;
    const hit = this.found?.hit?.(this.at);
    if (!canReplace(target) || !this.query.trim() || (!all && !hit)) return;
    const to = this.querySelector<HTMLInputElement>('.to-find-put')!.value;
    const n = target.replace(this.query, to, all ? undefined : hit);
    if (all || !n) toast(n ? t('find-replaced-n', { n }) : t('find-not-replaced'));
    await (target as Element & { updateComplete?: Promise<unknown> }).updateComplete;
    await Promise.all([...target.querySelectorAll<LitElement>('to-text, to-notes, to-write-table')].map((x) => x.updateComplete));
    // The next one has this one's place, unless this one still holds the words.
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
      // The match in hand takes the focus first; with none, closing gives it back where it was.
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
 * Find in `target` (an editor a page mounted) on a page that is not the site: the page's one <to-find> for it, made
 * the first time and put at the end of the page's body (or in `into`), opened over the target and placed by it alone,
 * never by the site's bar, column or header. Mod+F is the page's to bind (the editors leave it to the page); it calls
 * this. The bar, open.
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
