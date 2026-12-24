/**
 * Reviews of changes and comments, in the shapes that a host's server stores them (docs/library.md, Tracked changes
 * and comments for a host). reviewsOf answers what `track`, the drawing and the review panel ask about the reviews.
 * threadsOf groups comments into threads for the margin (kit/ui/comments.ts). No DOM and no state.
 *
 * A review names a change as the tracking does, `<hash>:<n>`, or all the changes of a version, `<hash>:*`. A review
 * that was undone (`undone_at`) no longer accepts or rejects the change. It still closes it, so later edits are new
 * changes. One person's acceptance settles a change for every reader. A host that wants another rule passes its own
 * `settled`.
 */

/** A review of a change. Times are ISO strings or Dates. */
export interface Review {
  id?: string;
  /** The change's id (`<hash>:<n>`), or all the changes of a version (`<hash>:*`). */
  change_id: string;
  /** The reviewer's id, as in Step's `author`. */
  by: string;
  verdict: 'accepted' | 'rejected';
  /** The version at the time of the review (Step's `seq`). Edits after it are new changes. */
  at_seq: number;
  why?: string | null;
  /** When the review was undone. */
  undone_at?: string | Date | null;
}

/** Where a change stands for a reader: accepted, rejected, their own, reviewed by them, or waiting for them. */
export type Standing = 'settled' | 'rejected' | 'yours' | 'reviewed' | 'waiting';

/** Whether a review of `reviewed` covers the change `id`. */
export const covers = (reviewed: string, id: string): boolean => reviewed === id || (reviewed.endsWith(':*') && id.startsWith(reviewed.slice(0, -1)));

/** What the tracking, the drawing and the panel ask about a host's reviews. */
export interface Reviewed {
  /** For `track`: whether the change was rejected before version `seq`, by a review not undone. */
  rejectedBy(id: string, seq: number): boolean;
  /** For `track`: whether the change was reviewed before version `seq`, even if that was undone. */
  reviewedBy(id: string, seq: number): boolean;
  /** Whether anyone accepted the change. It is then drawn as plain text. */
  settled(id: string): boolean;
  /** Where the change by `author` stands for `me`. */
  standing(id: string, author: string, me: string): Standing;
  /** The reviews of the change that were not undone, in the order given. */
  of(id: string): Review[];
}

export function reviewsOf(reviews: readonly Review[]): Reviewed {
  const live = (r: Review) => !r.undone_at;
  const of = (id: string) => reviews.filter((r) => live(r) && covers(r.change_id, id));
  const settled = (id: string) => of(id).some((r) => r.verdict === 'accepted');
  const rejection = (id: string) => of(id).some((r) => r.verdict === 'rejected');
  return {
    rejectedBy: (id, seq) => reviews.some((r) => live(r) && r.verdict === 'rejected' && r.at_seq < seq && covers(r.change_id, id)),
    reviewedBy: (id, seq) => reviews.some((r) => r.at_seq < seq && covers(r.change_id, id)),
    settled,
    of,
    standing(id, author, me) {
      if (settled(id)) return 'settled';
      if (rejection(id)) return 'rejected';
      if (author === me) return 'yours';
      return of(id).some((r) => r.by === me) ? 'reviewed' : 'waiting';
    },
  };
}

/**
 * A comment. `quote` is the words it is on, as they were when it was made; without one it is on the whole document.
 * `block` and `offset` say where the quote was (quoteAt), for when the words occur twice. `thread_id` is the first
 * comment's id, and `parent_id` the comment a reply answers. `to_assistant` marks a comment that asks the host's
 * assistant. `change_ids` are the changes that a reply made.
 */
export interface Comment {
  id: string;
  thread_id?: string;
  parent_id?: string | null;
  quote?: string;
  block?: number;
  offset?: number;
  by: string;
  text: string;
  to_assistant?: boolean;
  change_ids?: string[];
  resolved_at?: string | Date | null;
  created_at?: string | Date;
  deleted_at?: string | Date | null;
}

/** A thread: its first comment (missing if deleted), all its comments in order, its quote, and whether it is resolved. */
export interface Thread {
  id: string;
  first: Comment | undefined;
  comments: Comment[];
  quote: string;
  resolved: boolean;
}

const time = (c: Comment) => (c.created_at === undefined ? '' : new Date(c.created_at).toISOString());

/**
 * Groups comments into threads, in the order they began. A deleted comment is left out and its replies stay. A
 * comment without a `thread_id` is in the thread of its `parent_id`.
 */
export function threadsOf(comments: Iterable<Comment>): Thread[] {
  const all = [...comments];
  const byId = new Map(all.map((c) => [c.id, c]));
  const threadOf = (c: Comment): string => {
    if (c.thread_id) return c.thread_id;
    let at = c;
    for (let n = 0; at.parent_id && byId.has(at.parent_id) && n < 1000; n++) at = byId.get(at.parent_id)!;
    return at.parent_id ?? at.id;
  };
  const order = (a: Comment, b: Comment) => (time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : all.indexOf(a) - all.indexOf(b));
  const groups = new Map<string, Comment[]>();
  for (const c of all) if (!c.deleted_at) groups.set(threadOf(c), [...(groups.get(threadOf(c)) ?? []), c]);
  return [...groups.entries()]
    .map(([id, list]) => {
      const sorted = list.sort(order);
      const first = byId.get(id);
      const head = first && !first.deleted_at ? first : undefined;
      return { id, first: head, comments: sorted, quote: first?.quote ?? '', resolved: !!first?.resolved_at };
    })
    .sort((a, b) => order(a.comments[0], b.comments[0]));
}
