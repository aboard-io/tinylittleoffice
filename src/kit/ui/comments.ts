/**
 * <to-comments>: the comments of a document, beside its words (docs/library.md, Tracked changes and comments for a
 * host). Each open thread is a note at the height of its words (kit/text/redline.ts `pinComments`), moved down if it
 * would overlap the one above. The notes are placed again after an edit ("docchange", "docremote"), a redraw of the
 * changes ("text-redline"), a scroll or a change of width.
 *
 * - When there is no room beside the words, the comments are a sheet over the foot of the page, opened by a button.
 *   `anchor`, `--to-comments-toggle-x` and `--to-comments-toggle-y` place the button.
 * - With `words` (the editor's <to-text>) and `canComment`, the bubble over a selection has Comment, which starts a
 *   thread on those words. New comment starts one on the whole document.
 * - Threads whose words are gone, threads on the whole document and resolved threads each have a list.
 * - `ask` is the host's assistant. A comment can be sent to it (`to_assistant`), and the thread says so until it
 *   answers. If its reply made changes (`change_ids`), they are listed with Accept and Reject (kit/ui/review-panel.ts
 *   `changeRow`).
 * - `plain` is for a thread on a record, which has no words to pin to: a column of threads, with the box for a new
 *   one at the foot.
 *
 * The host stores the comments (kit/text/review.ts Comment). The element fires these events, which bubble, and
 * changes nothing itself:
 * - "comment-send" (CommentSend). The host calls `done(true)` once it has kept the comment, which empties the box, or
 *   `done(false)`, which leaves the text.
 * - "comment-resolve" `{ thread_id, resolved }` and "comment-delete" `{ id }`.
 * - "review-accept" and "review-reject" `{ ids }`, for the changes of a reply.
 */
import { LitElement, html, nothing, type PropertyValues } from 'lit';
import { language, t } from '../core/i18n.ts';
import type { Change } from '../text/changes.ts';
import { pinComments, PREFIX, unpin, type Pinned } from '../text/redline.ts';
import type { Quote } from '../text/quote.ts';
import { covers, reviewsOf, threadsOf, type Comment, type Review, type Standing, type Thread } from '../text/review.ts';
import type { ToText } from '../text/text.ts';
import './comment-box.ts';
import type { BoxSend, ToCommentBox } from './comment-box.ts';
import { changeRow, colorsOf, reviewersOf, type Person, type ReviewAsk } from './review-panel.ts';

/** The detail of "comment-send": a new thread on `quote` (null for the whole document), or a reply to `parent_id`. */
export interface CommentSend {
  text: string;
  ask: boolean;
  mentions: string[];
  parent_id: string | null;
  quote: Quote | null;
  done(ok?: boolean): void;
}

/** A new thread being written, on `quote` or, when null, on the whole document. */
type Draft = { quote: Quote | null };
const DRAFT = '\u0000draft';
/** The least width, in px, of the frame that holds the words and the comments for the notes to go beside the words. */
const BESIDE_PX = 760;

export class ToComments extends LitElement {
  static properties = {
    comments: { attribute: false },
    people: { attribute: false },
    ask: { attribute: false },
    words: { attribute: false },
    changes: { attribute: false },
    reviews: { attribute: false },
    standing: { attribute: false },
    me: {},
    canComment: { type: Boolean, attribute: 'can-comment' },
    canReview: { type: Boolean, attribute: 'can-review' },
    canDelete: { attribute: false },
    plain: { type: Boolean, reflect: true },
    anchor: { reflect: true },
    prefix: {},
    open: { state: true },
    draft: { state: true },
    pins: { state: true },
    sheet: { state: true },
  };
  declare comments: Comment[];
  declare people: Person[];
  /** The host's assistant, or null. */
  declare ask: Person | null;
  /** The editor's <to-text>, by which the notes are placed (`wordsOf` a mounted Word Processor), or null. */
  declare words: ToText | null;
  /** The tracked changes, with the host's reviews or its own `standing`, for a reply that made changes. */
  declare changes: Change[];
  declare reviews: Review[];
  declare standing: ((c: Change) => Standing) | null;
  declare me: string;
  declare canComment: boolean;
  declare canReview: boolean;
  /** Whether the reader may delete a comment. Null allows only their own. */
  declare canDelete: ((comment: Comment) => boolean) | null;
  /** A thread on a record: no words, no sheet, and the box at the foot. */
  declare plain: boolean;
  /** Which end of the foot the sheet's button is at, to keep clear of a host's own button. */
  declare anchor: 'start' | 'end';
  /** The prefix of the highlights on the comments' words. Set it when a page holds two documents (redline.ts PREFIX). */
  declare prefix: string;
  /** The id of the open thread, or ''. */
  declare open: string;
  declare draft: Draft | null;
  declare pins: Pinned[];
  /** Whether the sheet is open. */
  declare sheet: boolean;

  private frame = 0;
  private watched: { words: ToText; editor: Element; off: () => void } | null = null;
  private resizing: ResizeObserver | null = null;

  constructor() {
    super();
    this.comments = [];
    this.people = [];
    this.ask = null;
    this.words = null;
    this.changes = [];
    this.reviews = [];
    this.standing = null;
    this.me = '';
    this.canComment = false;
    this.canReview = false;
    this.canDelete = null;
    this.plain = false;
    this.anchor = 'end';
    this.prefix = PREFIX;
    this.open = '';
    this.draft = null;
    this.pins = [];
    this.sheet = false;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('scroll', this.schedule, { capture: true, passive: true });
    window.addEventListener('resize', this.schedule);
    this.resizing = new ResizeObserver(this.schedule);
    this.resizing.observe(this);
    void this.updateComplete.then(() => {
      const frame = this.frameOf();
      if (frame && this.isConnected) this.resizing?.observe(frame);
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('scroll', this.schedule, { capture: true });
    window.removeEventListener('resize', this.schedule);
    this.resizing?.disconnect();
    this.unwatch();
    cancelAnimationFrame(this.frame);
    unpin(this.prefix);
  }

  /** The host's comments as threads. */
  get threads(): Thread[] {
    return threadsOf(this.comments);
  }

  /** Opens thread `id` and focuses its reply box, or Close when there is none. */
  async show(id: string) {
    this.open = id;
    if (!this.beside) this.sheet = true;
    await this.updateComplete;
    const thread = this.querySelector<HTMLElement>(`[data-thread="${CSS.escape(id)}"]`);
    const box = thread?.querySelector<ToCommentBox>('to-comment-box');
    if (box) await box.focusField();
    else thread?.querySelector<HTMLElement>('.to-thread-close')?.focus();
  }

  /** Starts a new thread on `quote`, or on the whole document when null. */
  async write(quote: Quote | null) {
    if (!this.canComment) return;
    this.draft = { quote };
    this.open = '';
    if (!this.beside) this.sheet = true;
    await this.updateComplete;
    this.repin();
    await this.updateComplete;
    await this.querySelector<ToCommentBox>('.to-draft to-comment-box')?.focusField();
  }

  /**
   * Whether the notes go beside the words. `--to-comments-beside` (1 or 0) decides if set. Otherwise the frame that
   * holds the words and the comments must be at least 760px wide. The viewport is not used, because a host may place
   * the editor in a narrow column.
   */
  get beside(): boolean {
    if (this.plain) return true;
    const said = getComputedStyle(this).getPropertyValue('--to-comments-beside').trim();
    if (said) return said !== '0';
    const frame = this.frameOf();
    return !frame || frame.getBoundingClientRect().width >= BESIDE_PX;
  }
  /** The nearest common ancestor of the comments and the words, or the comments' parent without words. */
  private frameOf(): Element | null {
    const words = this.words;
    let at = this.parentElement;
    if (words) while (at && !at.contains(words)) at = at.parentElement;
    return at ?? this.parentElement;
  }

  /* ---------- the words, watched ---------- */

  private unwatch() {
    this.watched?.off();
    this.watched = null;
  }
  private watch() {
    const words = this.words;
    if (this.watched?.words === words) return;
    this.unwatch();
    if (!words) return;
    const editor = words.closest('.to-editor') ?? words;
    const onComment = (e: Event) => void this.write((e as CustomEvent<Quote | null>).detail ?? null);
    words.addEventListener('text-comment', onComment);
    words.addEventListener('text-redline', this.schedule);
    editor.addEventListener('docchange', this.schedule);
    editor.addEventListener('docremote', this.schedule);
    this.resizing?.observe(words);
    const frame = this.frameOf();
    if (frame) this.resizing?.observe(frame);
    this.watched = {
      words,
      editor,
      off: () => {
        words.removeEventListener('text-comment', onComment);
        words.removeEventListener('text-redline', this.schedule);
        editor.removeEventListener('docchange', this.schedule);
        editor.removeEventListener('docremote', this.schedule);
        this.resizing?.unobserve(words);
        editor.removeAttribute('data-comments');
      },
    };
  }

  /** Places the notes again in the next frame, after the words are drawn, at most once a frame. */
  private schedule = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      void (this.words?.updateComplete ?? Promise.resolve()).then(() => this.repin());
    });
  };

  /** Finds the words of each open thread and of the draft again, and works out where each note goes. */
  private repin() {
    const box = this.querySelector<HTMLElement>('.to-comments-notes');
    if (!this.words || !box || !this.isConnected) return;
    const quotes = this.threads.filter((th) => !th.resolved && th.quote).map((th) => ({ id: th.id, quote: th.quote, block: th.first?.block, offset: th.first?.offset }));
    if (this.draft?.quote) quotes.push({ id: DRAFT, ...this.draft.quote });
    const pins = pinComments(this.words, box, quotes, this.prefix);
    if (JSON.stringify(pins) !== JSON.stringify(this.pins)) this.pins = pins;
    else this.layout();
  }

  protected updated(changed: PropertyValues<this>) {
    if (changed.has('words')) this.watch();
    this.watched?.editor.toggleAttribute('data-comments', this.canComment);
    if (changed.has('comments') || changed.has('words')) this.schedule();
    this.layout();
  }

  /** Places the notes at their words, each below the one above. Without room beside the words, they are in order. */
  private layout() {
    const beside = this.beside;
    this.toggleAttribute('data-sheet', !beside);
    const box = this.querySelector<HTMLElement>('.to-comments-notes');
    if (!box) return;
    const notes = [...box.querySelectorAll<HTMLElement>(':scope > [data-top]')];
    if (!beside) {
      for (const n of notes) n.style.removeProperty('top');
      box.style.removeProperty('height');
      return;
    }
    let y = 0;
    for (const n of notes.sort((a, b) => Number(a.dataset.top) - Number(b.dataset.top))) {
      const top = Math.max(y, Number(n.dataset.top));
      n.style.top = `${top}px`;
      y = top + n.offsetHeight + 8;
    }
    box.style.height = `${y}px`;
  }

  /* ---------- what is asked ---------- */

  private send(e: Event, parent: string | null) {
    e.stopPropagation();
    const box = e.target as ToCommentBox;
    const { text, ask, mentions } = (e as CustomEvent<BoxSend>).detail;
    const quote = parent ? null : (this.draft?.quote ?? null);
    box.busy = true;
    const done = (ok = true) => {
      box.busy = false;
      if (!ok) return;
      box.clear();
      if (!parent) this.draft = null;
    };
    this.dispatchEvent(new CustomEvent<CommentSend>('comment-send', { detail: { text, ask, mentions, parent_id: parent, quote, done }, bubbles: true }));
  }
  private tell(type: string, detail: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (this.open) {
      const id = this.open;
      this.open = '';
      e.stopPropagation();
      void this.updateComplete.then(() => this.querySelector<HTMLElement>(`[data-thread="${CSS.escape(id)}"] .to-note-open`)?.focus());
    } else if (this.sheet) {
      this.sheet = false;
      this.querySelector<HTMLElement>('.to-comments-toggle')?.focus();
    }
  };

  /* ---------- drawn ---------- */

  private nameOf(who: string): string {
    return (this.ask?.id === who ? this.ask.name : undefined) ?? this.people.find((p) => p.id === who)?.name ?? who;
  }
  private when(at?: string | Date): string {
    if (at === undefined) return '';
    const d = new Date(at);
    return isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(language(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
  }

  render() {
    const threads = this.threads;
    const open = threads.filter((th) => !th.resolved);
    const pinned = new Map(this.pins.map((p) => [p.id, p.top]));
    const words = !!this.words;
    const atPin = open.filter((th) => th.quote && pinned.has(th.id));
    const moved = open.filter((th) => th.quote && !pinned.has(th.id) && words);
    const whole = open.filter((th) => !th.quote || (!pinned.has(th.id) && !words));
    const resolved = threads.filter((th) => th.resolved);
    const draft = this.draft;
    const draftTop = draft?.quote ? pinned.get(DRAFT) : undefined;
    const plain = this.plain;
    return html`${
      plain
        ? nothing
        : html`<button type="button" class="to-btn to-comments-toggle" aria-expanded=${this.sheet ? 'true' : 'false'} @click=${() => (this.sheet = !this.sheet)}>
            ${t('comments-comments')} <span class="to-comments-count">${open.length || ''}</span>
          </button>`
    }
      <section class="to-comments-in" ?data-open=${this.sheet} aria-labelledby="to-comments-head" @keydown=${this.onKey}>
        <div class="to-comments-top">
          <h2 class="to-comments-head" id="to-comments-head">${t('comments-comments')} <span class="to-comments-count">${open.length || ''}</span></h2>
          ${this.canComment && !plain && !(draft && !draft.quote) ? html`<button type="button" class="to-btn to-comments-new" @click=${() => this.write(null)}>${t('comments-new')}</button>` : nothing}
          ${plain ? nothing : html`<button type="button" class="to-btn to-comments-shut" @click=${() => (this.sheet = false)}>${t('common-close')}</button>`}
        </div>
        ${draft && !draft.quote && !plain ? html`<div class="to-note to-draft">${this.box(null)}</div>` : nothing}
        ${!open.length && !resolved.length && !draft ? html`<p class="to-hint to-comments-none">${this.canComment && words ? t('comments-select-words') : t('comments-none')}</p>` : nothing}
        <div class="to-comments-notes">
          ${draft?.quote && draftTop !== undefined ? html`<div class="to-note to-draft" data-top=${draftTop}><p class="to-note-quote">“${draft.quote.quote.split('\n')[0]}”</p>${this.box(null)}</div>` : nothing}
          ${atPin.map((th) => this.thread(th, pinned.get(th.id)!))}
        </div>
        ${draft?.quote && draftTop === undefined ? html`<div class="to-note to-draft"><p class="to-note-quote">“${draft.quote.quote.split('\n')[0]}”</p>${this.box(null)}</div>` : nothing}
        ${moved.length ? html`<h3 class="to-comments-sub">${t('comments-words-changed')}</h3><div class="to-comments-moved">${moved.map((th) => this.thread(th))}</div>` : nothing}
        ${whole.length ? html`${plain ? nothing : html`<h3 class="to-comments-sub">${t('comments-whole-document')}</h3>`}<div class="to-comments-whole">${whole.map((th) => this.thread(th))}</div>` : nothing}
        ${resolved.length ? html`<details class="to-comments-resolved"><summary>${t('comments-resolved')} <span class="to-comments-count">${resolved.length}</span></summary>${resolved.map((th) => this.thread(th))}</details>` : nothing}
        ${plain && this.canComment ? html`<div class="to-note to-draft">${this.box(null)}</div>` : nothing}
      </section>`;
  }

  private box(parent: string | null) {
    return html`<to-comment-box
      .people=${this.people}
      .ask=${this.ask}
      label=${parent ? t('comments-reply') : t('common-comment')}
      send=${parent ? t('comments-reply') : t('common-comment')}
      ?cancelable=${!parent && !this.plain}
      @comment-box-send=${(e: Event) => this.send(e, parent)}
      @comment-box-cancel=${(e: Event) => (e.stopPropagation(), (this.draft = null))}
    ></to-comment-box>`;
  }

  /** A thread as a note, or with everything in it when open. `top` is its place when pinned. */
  private thread(th: Thread, top?: number) {
    const first = th.first ?? th.comments[0];
    const color = colorsOf(this.people);
    const isOpen = this.open === th.id;
    const cls = `to-note${isOpen ? ' to-note-shown' : ''}${th.resolved ? ' to-note-resolved' : ''}`;
    if (!isOpen)
      return html`<div class=${cls} data-thread=${th.id} data-top=${top ?? nothing} style=${`--c: ${color(first.by)}`}>
        <button type="button" class="to-note-open" aria-expanded="false" @click=${() => this.show(th.id)}>
          <span class="to-note-who">${this.nameOf(first.by)}</span>
          <span class="to-note-text">${first.text}</span>
          ${th.comments.length > 1 ? html`<span class="to-hint to-note-more">${t('comments-n-replies', { n: th.comments.length - 1 })}</span>` : nothing}
        </button>
      </div>`;
    const asking = this.ask ? th.comments.filter((c, i) => c.to_assistant && !th.comments.slice(i + 1).some((r) => r.by === this.ask!.id)) : [];
    return html`<div class=${cls} data-thread=${th.id} data-top=${top ?? nothing} role="group" aria-label=${t('comments-by', { name: this.nameOf(first.by) })}>
      <div class="to-thread-head">
        <p class="to-note-quote">${th.quote ? `“${th.quote.split('\n')[0]}”` : this.plain ? nothing : t('comments-whole-document')}</p>
        <button type="button" class="to-btn to-thread-close" @click=${() => (this.open = '')}>${t('common-close')}</button>
      </div>
      <ol class="to-thread">
        ${th.comments.map((c) => this.comment(c))}
      </ol>
      ${asking.length ? html`<p class="to-hint to-thread-answering" role="status">${t('comments-answering', { name: this.ask!.name })}</p>` : nothing}
      ${this.canComment && !th.resolved ? this.box(th.comments.at(-1)?.id ?? th.id) : nothing}
      ${this.canComment ? html`<button type="button" class="to-btn to-thread-resolve" @click=${() => this.tell('comment-resolve', { thread_id: th.id, resolved: !th.resolved })}>${th.resolved ? t('comments-reopen') : t('comments-resolve')}</button>` : nothing}
    </div>`;
  }

  private comment(c: Comment) {
    const color = colorsOf(this.people);
    return html`<li class="to-comment" data-comment=${c.id}>
      <p class="to-comment-head">
        <span class="to-comment-who" style=${`--c: ${this.ask?.id === c.by ? (this.ask.color ?? color(c.by)) : color(c.by)}`}>${this.nameOf(c.by)}</span>
        ${c.to_assistant && this.ask ? html`<span class="to-comment-tag">${t('comments-asks', { name: this.ask.name })}</span>` : nothing}
        <span class="to-hint">${this.when(c.created_at)}</span>
        ${this.canComment && (this.canDelete ? this.canDelete(c) : c.by === this.me) ? html`<button type="button" class="to-comment-delete" @click=${() => this.tell('comment-delete', { id: c.id })}>${t('common-delete')}</button>` : nothing}
      </p>
      <p class="to-comment-text">${c.text}</p>
      ${c.change_ids?.length ? this.made(c.change_ids) : nothing}
    </li>`;
  }

  /** The changes a reply made, each with where it stands and its Accept and Reject. */
  private made(ids: string[]) {
    const reviewed = reviewsOf(this.reviews);
    const ask = (verdict: 'accept' | 'reject', named: string[]) => this.tell(`review-${verdict}`, { ids: named } satisfies ReviewAsk);
    return html`<ul class="to-review-list to-comment-made">
      ${ids.map((id) => {
        const parts = this.changes.filter((c) => covers(id, c.id));
        if (!parts.length) return html`<li class="to-review-change"><p class="to-review-what">${t('review-changed')}</p></li>`;
        return parts.map((c) => {
          const at = this.standing ? this.standing(c) : reviewed.standing(c.id, c.author, this.me);
          return changeRow(c, at, this.canReview, ask, undefined, false, reviewersOf(this.reviews, c.id, at, this.people, this.ask));
        });
      })}
    </ul>`;
  }
}
if (!customElements.get('to-comments')) customElements.define('to-comments', ToComments);

declare global {
  interface HTMLElementTagNameMap {
    'to-comments': ToComments;
  }
}
