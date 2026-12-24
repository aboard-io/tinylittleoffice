/**
 * <to-review-panel>: a document's tracked changes as a list, by author, with Accept and Reject for one change or for
 * all of a person's (docs/library.md, Tracked changes and comments for a host). The changes come from
 * kit/text/changes.ts `changesOf`.
 *
 * The panel changes nothing itself. The host acts on its events, which bubble:
 * - "review-accept" and "review-reject", `{ ids }` (ReviewAsk). A rejection is an edit (kit/text/reject.ts
 *   `rejectOps`).
 * - "review-show", `{ id }`: a change was chosen in the list, for the host to scroll its words into view.
 *
 * `changes`, `people` and `reviews` have the shapes in kit/text/review.ts. `me` is the reader's id. With `canReview`,
 * Accept is on the changes waiting for `me`, and Reject is on every open change. `show(id)` marks a change, scrolls
 * to it and focuses it.
 */
import { LitElement, html, nothing, type TemplateResult } from 'lit';
import { language, t } from '../core/i18n.ts';
import type { Change } from '../text/changes.ts';
import { colorOf } from '../text/redline.ts';
import { reviewsOf, type Review, type Standing } from '../text/review.ts';
import { reveal } from './scroll.ts';

/**
 * A person as the host names them: their id (a Step's `author`, a comment's `by`), their name and their color.
 * Without a color they get one by their place in `people` (kit/text/redline.ts colorAt).
 */
export interface Person {
  id: string;
  name: string;
  color?: string;
}

/** The detail of "review-accept" and "review-reject": the changes' ids. */
export interface ReviewAsk {
  ids: string[];
}

/** Words on one line, cut at a word to `n` characters at most, with an ellipsis. */
function cut(words: string, n = 120): string {
  const one = words.replace(/\s+/g, ' ').trim();
  return one.length <= n ? one : `${one.slice(0, n - 1).replace(/\s+\S*$/, '')}…`;
}

/** A change in words: "Put in “45” for “30”." */
export function changeWords(c: Change): string {
  const put = cut(c.put);
  const took = cut(c.took);
  if (c.kind === 'rejection') return put ? t('review-rejected-putting-back', { words: put }) : took ? t('review-rejected-taking-out', { words: took }) : t('review-rejected-restyling');
  if (c.kind === 'restore') return t('review-put-back', { words: put });
  if (c.kind === 'format') return c.styled.trim() ? t('review-restyled', { words: cut(c.styled, 60) }) : t('review-changed');
  if (put && took) return t('review-put-in-for', { put, took });
  if (put) return t('review-put-in', { words: put });
  if (took) return t('review-took-out', { words: took });
  if (c.styles.some((s) => s.startsWith('+block:'))) return t('review-put-in-line');
  if (c.styles.some((s) => s.startsWith('-block:'))) return t('review-took-out-line');
  return t('review-changed');
}

/** Where a change stands for the reader, in words. `by` is the names of who accepted or rejected it. */
const standingWords = (s: Standing, by: string[] = []): string => {
  const names = by.length ? new Intl.ListFormat(language(), { type: 'conjunction' }).format(by) : '';
  if (s === 'settled') return names ? t('review-accepted-by', { names }) : t('review-accepted');
  if (s === 'rejected') return names ? t('review-rejected-by', { names }) : t('review-rejected');
  return s === 'yours' ? t('review-yours') : s === 'reviewed' ? t('review-reviewed') : t('review-waiting');
};

/**
 * The names of those who accepted a settled change, or rejected a rejected one, from the live reviews of it or of its
 * whole version. Empty for an open change or without reviews. `also` is the assistant.
 */
export function reviewersOf(reviews: readonly Review[], id: string, standing: Standing, people: readonly Person[], also?: Person | null): string[] {
  const verdict = standing === 'settled' ? 'accepted' : standing === 'rejected' ? 'rejected' : null;
  if (!verdict || !reviews.length) return [];
  const who = [
    ...new Set(
      reviewsOf(reviews)
        .of(id)
        .filter((r) => r.verdict === verdict)
        .map((r) => r.by),
    ),
  ];
  return who.map((w) => (also?.id === w ? also.name : (people.find((p) => p.id === w)?.name ?? w)));
}

/** Whether the reader may still reject the change. */
const open = (s: Standing) => s === 'waiting' || s === 'reviewed' || s === 'yours';

/** Each person's color by id: their own, or one by their place in the list. */
export const colorsOf = (people: readonly Person[]) => {
  const order = people.map((p) => p.id);
  return (who: string) => people.find((p) => p.id === who)?.color ?? colorOf(who, order);
};

/** One change as a row: its words, where it stands, and the reader's Accept and Reject. Also used in the margin (kit/ui/comments.ts). */
export function changeRow(
  c: Change,
  standing: Standing,
  canReview: boolean,
  ask: (verdict: 'accept' | 'reject', ids: string[]) => void,
  show?: () => void,
  current = false,
  by: string[] = [],
): TemplateResult {
  return html`<li class="to-review-change ${current ? 'to-review-current' : ''}" data-change=${c.id} data-standing=${standing} tabindex="-1">
    ${show ? html`<button type="button" class="to-review-what" @click=${show}>${changeWords(c)}</button>` : html`<p class="to-review-what">${changeWords(c)}</p>`}
    <p class="to-review-state">${standingWords(standing, by)}</p>
    ${
      canReview && open(standing)
        ? html`<p class="to-review-acts">
            ${standing === 'waiting' ? html`<button type="button" class="to-btn primary to-review-accept" @click=${() => ask('accept', [c.id])}>${t('review-accept')}</button>` : nothing}
            <button type="button" class="to-btn to-review-reject" @click=${() => ask('reject', [c.id])}>${t('review-reject')}</button>
          </p>`
        : nothing
    }
  </li>`;
}

export class ToReviewPanel extends LitElement {
  static properties = {
    changes: { attribute: false },
    people: { attribute: false },
    reviews: { attribute: false },
    standing: { attribute: false },
    me: {},
    canReview: { type: Boolean, attribute: 'can-review' },
    current: {},
  };
  declare changes: Change[];
  declare people: Person[];
  /** The host's reviews, from which each change's standing is worked out. */
  declare reviews: Review[];
  /** The host's own answer to where a change stands. It replaces the one worked out from `reviews`. */
  declare standing: ((c: Change) => Standing) | null;
  /** The reader's id. */
  declare me: string;
  declare canReview: boolean;
  /** The id of the change marked in the list. */
  declare current: string;

  constructor() {
    super();
    this.changes = [];
    this.people = [];
    this.reviews = [];
    this.standing = null;
    this.me = '';
    this.canReview = false;
    this.current = '';
  }
  createRenderRoot() {
    return this;
  }

  /** Marks a change, scrolls to it and focuses it, for a "text-ghost" event. */
  async show(id: string) {
    this.current = id;
    await this.updateComplete;
    const row = this.querySelector<HTMLElement>(`[data-change="${CSS.escape(id)}"]`);
    reveal(row);
    row?.focus({ preventScroll: true });
  }

  private standingOf(c: Change): Standing {
    return this.standing ? this.standing(c) : reviewsOf(this.reviews).standing(c.id, c.author, this.me);
  }

  private ask = (verdict: 'accept' | 'reject', ids: string[]) => {
    if (ids.length) this.dispatchEvent(new CustomEvent<ReviewAsk>(`review-${verdict}`, { detail: { ids }, bubbles: true }));
  };

  private nameOf(who: string): string {
    return this.people.find((p) => p.id === who)?.name ?? who;
  }

  render() {
    const color = colorsOf(this.people);
    const authors = [...new Set(this.changes.map((c) => c.author))];
    const states = new Map(this.changes.map((c) => [c.id, this.standingOf(c)]));
    return html`<section class="to-review" aria-labelledby="to-review-head">
      <h2 class="to-review-head" id="to-review-head">${t('review-changes')} <span class="to-review-count">${this.changes.length || ''}</span></h2>
      ${!this.changes.length ? html`<p class="to-hint to-review-none">${t('review-none')}</p>` : nothing}
      ${authors.map((who) => {
        const theirs = this.changes.filter((c) => c.author === who);
        const waiting = theirs.filter((c) => states.get(c.id) === 'waiting').map((c) => c.id);
        const openIds = theirs.filter((c) => open(states.get(c.id)!)).map((c) => c.id);
        const name = this.nameOf(who);
        return html`<section class="to-review-person" data-person=${who} style=${`--c: ${color(who)}`} aria-label=${name}>
          <h3 class="to-review-who"><span class="to-review-dot" aria-hidden="true"></span>${name} ${waiting.length ? html`<span class="to-review-waiting">${t('review-n-waiting', { n: waiting.length })}</span>` : nothing}</h3>
          ${
            this.canReview && openIds.length > 1
              ? html`<p class="to-review-all">
                  ${waiting.length ? html`<button type="button" class="to-btn to-review-accept-all" aria-label=${t('review-accept-all-by', { name })} @click=${() => this.ask('accept', waiting)}>${t('review-accept-all')}</button>` : nothing}
                  <button type="button" class="to-btn to-review-reject-all" aria-label=${t('review-reject-all-by', { name })} @click=${() => this.ask('reject', openIds)}>${t('review-reject-all')}</button>
                </p>`
              : nothing
          }
          <ol class="to-review-list">
            ${theirs.map((c) =>
              changeRow(
                c,
                states.get(c.id)!,
                this.canReview,
                this.ask,
                () => this.dispatchEvent(new CustomEvent('review-show', { detail: { id: c.id }, bubbles: true })),
                c.id === this.current,
                reviewersOf(this.reviews, c.id, states.get(c.id)!, this.people),
              ),
            )}
          </ol>
        </section>`;
      })}
    </section>`;
  }
}
if (!customElements.get('to-review-panel')) customElements.define('to-review-panel', ToReviewPanel);

declare global {
  interface HTMLElementTagNameMap {
    'to-review-panel': ToReviewPanel;
  }
}
