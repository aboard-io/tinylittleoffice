/**
 * Tracked changes in a document that several people write (docs/library.md, Tracked changes and comments for a host).
 * Three people's versions of the contract template (contract.ts) are tracked (`track`) and drawn over a mounted Word
 * Processor (`drawChanges`), without changing its document. Deleted words are struck through in place, each edit has
 * brackets and a label of initials in its author's color (`ghostsOf`, `showGhosts`), and added words are painted in
 * that color (`paint`). The list of changes with Accept and Reject is in Kit/Text/Review panel.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { changesOf, rejectOps, track, trackOn, unpaint, unpin, wordsOf, type Change, type GhostAt, type Mounted, type Step, type ToText } from '../../../src/editors.ts';
import { applyAll, parse, write } from '../../../src/doc/index.ts';
import { box, editorBox } from '../../support.ts';
import { ALICE, LATEST, VERSIONS, redline } from './contract.ts';

interface Args {
  /** The people whose changes this reader has accepted, which are drawn as plain text. */
  accepted: string[];
  readOnly: boolean;
}

const meta = {
  title: 'Kit/Text/Changes',
  component: 'to-write-editor',
  args: { accepted: [], readOnly: false },
  argTypes: {
    accepted: { control: 'check', options: VERSIONS.map((v) => v.author), description: 'The people whose changes this reader has accepted (`settled`)' },
    readOnly: { control: 'boolean', description: 'A reviewer who reads and does not edit (`readOnly`)' },
  },
  parameters: { layout: 'padded' },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;

/** The author of a change. The id "v1:0" is the first change of the version whose hash is "v1". */
const authorOf = (id: string, versions: Step[]) => versions.find((v) => id.startsWith(`${v.hash}:`))?.author ?? '';

/**
 * A Word Processor over the last of `versions`, with the changes drawn over it and drawn again after each edit. What
 * is typed counts as a new version by the reader (Alice), tracked from the last result (`trackOn`). Alt+Enter in an
 * edit fires "text-ghost" with its ids. `panel` is drawn beside it.
 */
function review(
  given: Step[] | (() => Step[]),
  opts: { readOnly?: boolean; settled?: (id: string) => boolean; rejectedBy?: (id: string, seq: number) => boolean; panel?: (m: Mounted, words: ToText) => HTMLElement },
) {
  const versions = typeof given === 'function' ? given : () => given;
  // Highlights belong to the page, so remove another story's first.
  unpaint();
  unpin();
  const frame = box('sb-review');
  const col = box('sb-review-words');
  frame.append(col);
  const settled = opts.settled ?? (() => false);
  frame.addEventListener('text-ghost', (e) => {
    const { id, block } = (e as CustomEvent<GhostAt>).detail;
    action('text-ghost')({ id, block });
    frame.querySelector<HTMLElement>(`[data-change="${id.replace(/^edit:/, '').split(',')[0]}"]`)?.focus();
  });
  const tracked = () => track(versions(), opts.rejectedBy, opts.rejectedBy);
  const editor = editorBox('write', versions().at(-1)!.text, {
    readOnly: opts.readOnly,
    ready: (m) => {
      const words = wordsOf(m.editor)!;
      if (!opts.panel) void redline(words, tracked(), settled);
      m.editor.addEventListener('docchange', (e) => {
        void redline(words, trackOn(tracked(), { author: ALICE, text: (e as CustomEvent<string>).detail, hash: 'typing' }, versions().length), settled);
      });
      if (opts.panel) frame.append(opts.panel(m, words));
    },
  });
  col.append(editor);
  return frame;
}

/** Three people's versions of the contract with each change drawn: Bob's in his color, Carol's in hers, and the line she deleted struck through. */
export const Redline: Story = {
  render: (args) => review(VERSIONS, { readOnly: args.readOnly, settled: (id) => args.accepted.includes(authorOf(id, VERSIONS)) }),
};

/** This reader has accepted Bob's changes, which are drawn as plain text. Carol's are still open. */
export const Accepted: Story = {
  args: { accepted: [VERSIONS[1].author] },
  render: Redline.render,
};

/** The ids of the changes in the three versions that satisfy `has`. */
const changesWith = (has: (c: Change) => boolean) =>
  changesOf(track(VERSIONS))
    .filter(has)
    .map((c) => c.id);
/** The versions with `ids` rejected by Alice: `rejectOps` applied to the last version, as a new version of hers. */
const rejecting = (ids: string[]): Step[] => [...VERSIONS, { author: ALICE, text: write(applyAll(parse(LATEST), rejectOps(track(VERSIONS), parse(LATEST).blocks, ids) ?? [])), hash: 'v3', seq: 3 }];
/** A story with `ids` rejected, which the host reports from the fourth version on (`rejectedBy`). */
const rejected = (ids: string[]): Story => ({
  argTypes: { accepted: { table: { disable: true } } },
  render: (args) => review(rejecting(ids), { readOnly: args.readOnly, rejectedBy: (id, seq) => ids.includes(id) && seq >= 3 }),
});

/** Alice rejects Bob's words about who the contract is between. They are deleted as rejected, and the template's return. */
export const Rejected = rejected(changesWith((c) => c.put.includes('Bakery')));

/** Alice rejects Carol's deletion of the line about payment. The line returns, marked as restored by Alice. */
export const RejectedParagraph = rejected(changesWith((c) => c.took.includes('pays')));

/** A reviewer who cannot edit: the same drawing over a read-only Word Processor. Alt+Enter still works on an edit. */
export const Reviewer: Story = {
  args: { readOnly: true },
  render: Redline.render,
};

/** A single version: nothing is drawn over the text, as on the site, which has no versions. */
export const NothingTracked: Story = {
  argTypes: { accepted: { table: { disable: true } } },
  render: (args) => review([VERSIONS[2]], { readOnly: args.readOnly }),
};
