/**
 * <to-comments> (kit/ui/comments.ts), the margin: comments beside the text they are about (docs/library.md, Tracked
 * changes and comments for a host). Each thread is a note at the height of the words it quotes (`pinComments`). The
 * notes do not overlap, and are placed again when the text moves. On a phone the margin is a sheet, opened by the
 * button at the foot. A note opens its thread, with the comments, a reply (with "@" for the host's people) and
 * Resolve. When text is selected, Comment in the bubble opens a box beside it (kit/text/quote.ts `quoteAt`).
 *
 * The host stores the comments, here in memory (kit/text/review.ts Comment). The margin fires "comment-send",
 * "comment-resolve" and "comment-delete", and the host saves the change and gives the comments back. In
 * AskTheAssistant, a comment that asks the host's assistant gets a reply in the thread and a tracked change. Record
 * is a thread for something without text (`plain`).
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import {
  changesOf,
  covers,
  drawChanges,
  rejectOps,
  reviewsOf,
  track,
  unpaint,
  unpin,
  wordsOf,
  type Comment,
  type CommentSend,
  type Mounted,
  type Person,
  type Review,
  type ReviewAsk,
  type Step,
  type ToComments,
} from '../../../src/editors.ts';
import { applyAll, parse, write, type Op } from '../../../src/doc/index.ts';
import { box, editorBox } from '../../support.ts';
import { ALICE, BOB, CAROL, CAST, LATEST, ORDER, PEOPLE, VERSIONS, drawingOf, redline } from './contract.ts';

interface Args {
  /** A reader who can comment but not edit: the bubble has only Comment. */
  readOnly: boolean;
  /** Draws tracked changes (Kit/Text/Changes) under the comments too. */
  redline: boolean;
  /** Whether the reader can comment. */
  canComment: boolean;
}

const meta = {
  title: 'Kit/Text/Comments',
  component: 'to-comments',
  args: { readOnly: false, redline: false, canComment: true },
  argTypes: {
    readOnly: { control: 'boolean', description: 'A reader who comments and does not edit: the bubble is Comment alone' },
    redline: { control: 'boolean', description: 'Who did what (Kit/Text/Changes) drawn under the comments' },
    canComment: { control: 'boolean', description: 'The boxes, Resolve and the bubble’s Comment (`can-comment`)' },
  },
  parameters: { layout: 'padded', covers: ['to-comment-box'] },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;

const at = (minutes: number) => new Date(Date.UTC(2026, 9, 18, 14, minutes)).toISOString();
/** The host's comments on the contract. Carol deleted the words of the fifth. */
const NOTES: Comment[] = [
  { id: 'c1', quote: 'from 1 November 2026', by: CAROL, text: 'Can we start on the 15th instead?', created_at: at(1) },
  { id: 'c2', parent_id: 'c1', by: BOB, text: 'Fine by us.', created_at: at(5) },
  { id: 'c3', quote: 'by 15 December', by: ALICE, text: 'The sign has to be up before the holidays.', created_at: at(2) },
  { id: 'c4', quote: 'Brooklyn', by: BOB, text: 'I sign in Queens; does it matter?', created_at: at(3) },
  { id: 'c5', quote: 'What the other pays or does in return.', by: BOB, text: 'Half now and half on delivery, as we said.', created_at: at(4) },
  { id: 'c6', by: CAROL, text: 'Looks good overall.', created_at: at(6), resolved_at: at(7) },
];

/** The host's assistant, as the margin offers it. */
const ASSISTANT: Person = { id: 'assistant', name: 'Assistant' };

/**
 * The contract in a Word Processor with the margin beside it. The story stores the comments as a host does: it saves
 * one that is sent (`done`), resolves or reopens a thread, and deletes the reader's own. `onSend` runs after a
 * comment is saved.
 */
function commented(args: Args, given: Comment[] = NOTES, o: { ask?: Person; onSend?: (sent: CommentSend, kept: Comment, m: Mounted, margin: ToComments) => void } = {}) {
  unpaint();
  unpin();
  let comments = given.map((c) => ({ ...c }));
  const frame = box('sb-review');
  const col = box('sb-review-words');
  const margin = document.createElement('to-comments');
  Object.assign(margin, { comments, people: CAST, me: ALICE, canComment: args.canComment, ask: o.ask ?? null });
  frame.append(col, margin);
  const keep = (next: Comment[]) => {
    comments = next;
    margin.comments = comments;
  };
  let mounted: Mounted | null = null;
  margin.addEventListener('comment-send', (e) => {
    const sent = (e as CustomEvent<CommentSend>).detail;
    action('comment-send')({ ...sent, done: undefined });
    const kept: Comment = {
      id: `c${comments.length + 1}-${Date.now()}`,
      parent_id: sent.parent_id,
      by: ALICE,
      text: sent.text,
      to_assistant: sent.ask,
      created_at: new Date().toISOString(),
      ...(sent.quote ? { quote: sent.quote.quote, block: sent.quote.block, offset: sent.quote.offset } : {}),
    };
    keep([...comments, kept]);
    sent.done(true);
    if (mounted) o.onSend?.(sent, kept, mounted, margin);
  });
  margin.addEventListener('comment-resolve', (e) => {
    const { thread_id, resolved } = (e as CustomEvent<{ thread_id: string; resolved: boolean }>).detail;
    action('comment-resolve')({ thread_id, resolved });
    keep(comments.map((c) => (c.id === thread_id ? { ...c, resolved_at: resolved ? new Date().toISOString() : null } : c)));
  });
  margin.addEventListener('comment-delete', (e) => {
    const { id } = (e as CustomEvent<{ id: string }>).detail;
    action('comment-delete')(id);
    keep(comments.map((c) => (c.id === id ? { ...c, deleted_at: new Date().toISOString() } : c)));
  });
  col.append(
    editorBox('write', LATEST, {
      readOnly: args.readOnly,
      ready: (m) => {
        mounted = m;
        const words = wordsOf(m.editor)!;
        words.mentions = [...PEOPLE.map((p) => ({ name: p.name, detail: p.email })), ...(o.ask ? [{ name: o.ask.name }] : [])];
        margin.words = words;
        if (args.redline) void redline(words, track(VERSIONS));
      },
    }),
  );
  return frame;
}

/** The threads beside the words they quote. The one whose words were deleted is under them, and a resolved one is folded. */
export const Pinned: Story = { render: (args) => commented(args) };

/** The same over tracked changes: the comments' yellow is over each person's color, and the notes are placed after the ghosts are drawn. */
export const OverChanges: Story = { args: { redline: true }, render: (args) => commented(args) };

/** A reader who can comment but not edit: selecting text shows the bubble with only Comment. */
export const Reader: Story = { args: { readOnly: true }, render: (args) => commented(args) };

/** Without comments: select some text and choose Comment in the bubble to add one. */
export const FromTheBubble: Story = { render: (args) => commented(args, []) };

/** A reader who cannot comment: the threads, without a box, Resolve or Comment in the bubble. */
export const ReadOnlyThreads: Story = { args: { canComment: false, readOnly: true }, render: (args) => commented(args) };

/**
 * Asking the host's assistant, with "@Assistant" in a comment or Ask Assistant beside Comment. The thread says that
 * it is answering, and then has its reply and the change it made, tracked as its own version, to accept or reject
 * there (`rejectOps`). Here the story acts as the assistant: after a moment it puts the quoted words in capitals and
 * replies. A reviewed change says by whom ("Accepted by Alice Adams"), and the person who asked can delete the reply
 * (`canDelete`).
 */
export const AskTheAssistant: Story = {
  args: { redline: true },
  render: (args) => {
    let versions: Step[] = [...VERSIONS];
    const reviews: Review[] = [];
    let held: Mounted | null = null;
    const draw = (m: Mounted, margin: ToComments) => {
      held = m;
      const r = reviewsOf(reviews);
      const tracked = track(versions, r.rejectedBy, r.reviewedBy);
      margin.changes = changesOf(tracked);
      margin.reviews = [...reviews];
      return drawChanges(wordsOf(m.editor)!, tracked, { settled: r.settled, drawing: drawingOf((ids) => ids.every(r.settled)), order: [...ORDER, ASSISTANT.id] });
    };
    const frame = commented(args, NOTES.slice(0, 2), {
      ask: ASSISTANT,
      onSend: (sent, kept, m, margin) => {
        if (!sent.ask) return;
        const thread = margin.threads.find((th) => th.comments.some((c) => c.id === kept.id))!;
        const quote = thread.quote.split('\n')[0];
        setTimeout(() => {
          const doc = parse(versions.at(-1)!.text);
          const words = (i: number) => {
            const b = doc.blocks[i];
            return 'runs' in b ? b.runs.map((x) => x.t).join('') : '';
          };
          const block = quote ? doc.blocks.findIndex((_, i) => words(i).includes(quote)) : -1;
          const reply: Comment = {
            id: `a${Date.now()}`,
            parent_id: kept.id,
            by: ASSISTANT.id,
            text: block < 0 ? 'I can only change words a thread is about.' : `Done: “${quote.toUpperCase()}”.`,
            created_at: new Date().toISOString(),
          };
          if (block >= 0) {
            const from = words(block).indexOf(quote);
            const ops: Op[] = [{ op: 'text', at: block, from, to: from + quote.length, runs: [{ t: quote.toUpperCase() }] }];
            m.applyRemote(ops);
            const seq = versions.length;
            versions = [...versions, { author: ASSISTANT.id, text: write(applyAll(doc, ops)), hash: `assistant${seq}`, seq }];
            reply.change_ids = [`assistant${seq}:*`];
          }
          margin.comments = [...margin.comments, reply];
          void draw(m, margin);
        }, 700);
      },
    });
    const margin = frame.querySelector('to-comments')!;
    margin.canReview = true;
    // The person who asked can delete the assistant's reply, as well as their own comments.
    margin.canDelete = (c) => c.by === ALICE || c.by === ASSISTANT.id;
    for (const verdict of ['accept', 'reject'] as const)
      margin.addEventListener(`review-${verdict}`, (e) => {
        const { ids } = (e as CustomEvent<ReviewAsk>).detail;
        action(`review-${verdict}`)(ids);
        const m = held;
        if (!m) return;
        // A rejection is an edit by the reader, which puts back the words that the assistant changed (rejectOps).
        const r = reviewsOf(reviews);
        const ops =
          verdict === 'reject'
            ? rejectOps(
                track(versions, r.rejectedBy, r.reviewedBy),
                wordsOf(m.editor)!.model,
                margin.changes.filter((c) => ids.some((id) => covers(id, c.id))).map((c) => c.id),
              )
            : [];
        if (!ops) return;
        for (const id of ids) reviews.push({ change_id: id, by: ALICE, verdict: verdict === 'accept' ? 'accepted' : 'rejected', at_seq: versions.length - 1 });
        if (ops.length) {
          m.applyRemote(ops);
          versions = [...versions, { author: ALICE, text: write(applyAll(parse(versions.at(-1)!.text), ops)), hash: `r${versions.length}`, seq: versions.length }];
        }
        void draw(m, margin);
      });
    return frame;
  },
};

/** "@" offers the host's people (`mentions`) in the document too. Type "@" and a letter, and the name of the one picked is inserted. */
export const Mentions: Story = {
  argTypes: { redline: { table: { disable: true } } },
  render: (args) =>
    editorBox('write', LATEST, {
      readOnly: args.readOnly,
      ready: (m) => {
        wordsOf(m.editor)!.mentions = PEOPLE.map((p) => ({ name: p.name, detail: p.email }));
      },
    }),
};

/**
 * The margin in a frame narrower than 760px on a wide screen. It is a sheet, because that depends on the width of the
 * frame and not the screen's. Its button is at the foot's start (`anchor="start"`), to leave the end for a host's own
 * button.
 */
export const SheetAtTheStart: Story = {
  render: (args) => {
    const frame = commented(args);
    Object.assign(frame.style, { maxWidth: '36rem', gridTemplateColumns: 'minmax(0, 1fr)' });
    frame.querySelector('to-comments')!.anchor = 'start';
    return frame;
  },
};

/**
 * A record's thread (`plain`), for something without text to pin to, such as a lead or a row. The threads are in a
 * column, without quotes, each opening to its replies, with a box for a new one at the foot. It does not become a
 * sheet. The story stores the comments as in the other stories.
 */
export const Record: Story = {
  render: (args) => {
    let comments: Comment[] = [
      { id: 'r1', by: CAROL, text: 'Their CFO is leaving at the end of the quarter; the renewal may slip.', created_at: at(1) },
      { id: 'r2', parent_id: 'r1', by: BOB, text: 'Heard the same. I will ask who takes it over.', created_at: at(5) },
      { id: 'r3', by: ALICE, text: 'Value is still the old number; the new scope adds the second office.', created_at: at(2) },
    ];
    const margin = document.createElement('to-comments');
    Object.assign(margin, { comments, people: CAST, me: ALICE, canComment: args.canComment, plain: true });
    margin.style.maxWidth = '28rem';
    const keep = (next: Comment[]) => {
      comments = next;
      margin.comments = comments;
    };
    margin.addEventListener('comment-send', (e) => {
      const sent = (e as CustomEvent<CommentSend>).detail;
      action('comment-send')({ ...sent, done: undefined });
      keep([...comments, { id: `r${comments.length + 1}-${Date.now()}`, parent_id: sent.parent_id, by: ALICE, text: sent.text, created_at: new Date().toISOString() }]);
      sent.done(true);
    });
    margin.addEventListener('comment-resolve', (e) => {
      const { thread_id, resolved } = (e as CustomEvent<{ thread_id: string; resolved: boolean }>).detail;
      action('comment-resolve')({ thread_id, resolved });
      keep(comments.map((c) => (c.id === thread_id ? { ...c, resolved_at: resolved ? new Date().toISOString() : null } : c)));
    });
    margin.addEventListener('comment-delete', (e) => {
      const { id } = (e as CustomEvent<{ id: string }>).detail;
      action('comment-delete')(id);
      keep(comments.map((c) => (c.id === id ? { ...c, deleted_at: new Date().toISOString() } : c)));
    });
    return margin;
  },
};
