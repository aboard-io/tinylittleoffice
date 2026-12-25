// Tracked changes for a host whose documents have several authors (kit/text/changes.ts, kit/text/redline.ts,
// docs/library.md). Each change between versions is tracked and attributed to its author. Also what is drawn among the
// words (ghostsOf), and the edit that rejects a change (kit/text/reject.ts). Examples come first, then property tests
// with documents from the kernel's grammar (test/doc/tlo-grammar.ts), each over RUNS cases (2,000 under `npm run
// fuzz`). test/browser/changes.test.ts tests the drawing over an editor and the pinned comments.
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { applyAll, parse, write, type Block, type Doc, type Op } from '../src/doc/index.ts';
import { changesOf, isHead, OTHER, same, textOf, track, type Step, type Tracked } from '../src/kit/text/changes.ts';
import { ghostsOf, initialsOf, type Drawing } from '../src/kit/text/redline.ts';
import { rejectOps } from '../src/kit/text/reject.ts';
import { arbitraryEdits, RUNS } from './doc/tlo-grammar.ts';

const A = 'alice@x.co';
const B = 'bob@x.co';
const C = 'charlie@x.co';

/** A block's text as a redline: [+words+b] inserted, [-words-c] deleted, with the first letter of the author. */
const show = (v: Step[], rejectedBy?: (id: string, seq: number) => boolean) =>
  track(v, rejectedBy).map((b) => {
    const words = b.toks
      .map((x) => (x.del || b.del ? `[-${x.t}-${(x.del ?? b.del)![0]}]` : x.ins ? `[+${x.t}+${x.ins[0]}]` : x.t))
      .join('')
      // Joins neighbors with the same mark.
      .replace(/([+-])([a-z])\]\[\1/g, '');
    return `${b.kind}: ${words}`;
  });

/** The names and markup of ghosts in these tests, kept plain so that they are easy to compare. */
const drawing: Drawing = {
  color: () => '#000',
  initials: (who) => who[0].toUpperCase(),
  name: (who) => who,
  accepted: () => false,
  takenOutBy: (name) => `Taken out by ${name}`,
  cardChanged: 'changed',
  rejected: 'rejected',
  restored: 'restored',
};

/** A document with each kind of content, and an edit of each kind. */
const BASE = `---
title: Supply agreement
paper: letter
---
# Supply agreement {.title}

The supplier delivers^[By road.] the goods :truck: on time.

- [ ] Sign the order
- [ ] Pay the deposit

| Item | Price:money |
|---|---|
| Steel | 100 |

Notices go by email.
`;
const EDITS: [string, string][] = [
  ['bold', BASE.replace('on time', '**on time**')],
  ['link', BASE.replace('on time', '[on time](https://example.com)')],
  ['footnote rewritten', BASE.replace('By road.', 'By rail.')],
  ['icon swapped', BASE.replace(':truck:', ':ship:')],
  ['task ticked', BASE.replace('- [ ] Sign the order', '- [x] Sign the order')],
  ['centered', BASE.replace('Notices go by email.', 'Notices go by email. {.center}')],
  ['made a heading', BASE.replace('Notices go by email.', '## Notices go by email.')],
  ['list made numbered', BASE.replace('- [ ] Pay the deposit', '1. Pay the deposit')],
  ['column retyped', BASE.replace('Price:money', 'Price:number')],
  ['cell changed', BASE.replace('| Steel | 100 |', '| Steel | 120 |')],
  ['paper', BASE.replace('paper: letter', 'paper: a4')],
  ['head title', BASE.replace('title: Supply agreement', 'title: Supply contract')],
  ['head field added', BASE.replace('paper: letter', 'paper: letter\nlook: serif')],
  ['a space', BASE.replace('on time.', 'on time .')],
  ['a line break', BASE.replace('Notices go by email.', 'Notices go\nby email.')],
  ['blocks swapped', BASE.replace('- [ ] Sign the order\n- [ ] Pay the deposit', '- [ ] Pay the deposit\n- [ ] Sign the order')],
  ['a rule', BASE.replace('Notices go by email.', '---\n\nNotices go by email.')],
];

describe('tracked changes', () => {
  test('inserted and deleted words are marked with their author', () => {
    expect(
      show([
        { author: A, text: 'Payment is due in 30 days.\n' },
        { author: B, text: 'Payment is due in 45 days.\n' },
      ]),
    ).toEqual(['p: Payment is due in [-30-b][+45+b] days.']);
  });

  test('an inserted block, a deleted block and an unchanged heading', () => {
    expect(
      show([
        { author: A, text: '## Terms\n\nOne.\n\nTwo.\n' },
        { author: B, text: '## Terms\n\nOne.\n\nNew.\n\nTwo.\n' },
        { author: C, text: '## Terms\n\nNew.\n\nTwo.\n' },
      ]),
    ).toEqual(['h2: Terms', 'p: [-One.-c]', 'p: [+New.+b]', 'p: Two.']);
  });

  test("words an author inserts and deletes disappear, and others' are struck through", () => {
    const v = [
      { author: A, text: 'Hello.\n' },
      { author: B, text: 'Hello there.\n' },
      { author: B, text: 'Hello.\n' },
    ];
    expect(show(v)).toEqual(['p: Hello.']);
    const three = [...v.slice(0, 2), { author: C, text: 'Hello.\n' }].map((x, i) => ({ ...x, hash: `v${i}`, seq: i * 10 }));
    expect(show(three)).toEqual(['p: Hello[- there-c].']);
    // Charlie had rejected Bob's change before deleting its words, so the deletion is the rejection.
    const rejected = track(three, (id, seq) => id === 'v1:0' && seq === 20);
    expect(rejected[0].toks.filter((x) => x.del).every((x) => x.rejected)).toBe(true);
    expect(changesOf(rejected).find((x) => x.author === C)).toMatchObject({ kind: 'rejection', took: ' there' });
  });

  test('words put back are an undo by the same author, or a change by another', () => {
    const base = { author: A, text: 'Due in 30 days.\n' };
    const cut = { author: B, text: 'Due in days.\n' };
    expect(show([base, cut, { author: B, text: 'Due in 30 days.\n' }])).toEqual(['p: Due in 30 days.']);
    const back = track([base, cut, { author: A, text: 'Due in 30 days.\n' }].map((x, i) => ({ ...x, hash: `v${i}` })));
    expect(changesOf(back)).toEqual([
      { id: 'v2:0', author: A, put: '30 ', took: '', styled: '', styles: [], kind: 'restore' },
      // Bob's deletion stays a change of his own, so that both changes are shown and either can be rejected.
      { id: 'v1:0', author: B, put: '', took: '30 ', styled: '', styles: [], kind: 'edit' },
    ]);
  });

  test('the words of a change include the space between two of them', () => {
    const said = (a: string, b: string) =>
      changesOf(
        track([
          { author: A, text: a, hash: 'v0' },
          { author: B, text: b, hash: 'v1' },
        ]),
      ).map((c) => [c.put, c.took, c.styled]);
    // The spaces in the hint are kept, restyled by the same change, so that its words do not run together
    // ("Designservices").
    for (const [put, took] of said('*What this agreement is about*\n', 'Design services agreement\n')) {
      expect(put).not.toMatch(/Designservices/);
      expect(took).not.toMatch(/Whatthis/);
    }
    // Paragraphs inserted as one change have a line between them.
    expect(said('Keep.\n', 'Keep.\n\nOne.\n\nTwo.\n')).toEqual([['One.\nTwo.', '', '']]);
  });

  test('a whole paragraph put back is a change that restores it', () => {
    const base = { author: A, text: 'One.\n\nTwo **words**.\n\nThree.\n', hash: 'v0' };
    const cut = { author: B, text: 'One.\n\nThree.\n', hash: 'v1' };
    // Put back by the person who deleted it, before any review: no change.
    expect(show([base, cut, { author: B, text: base.text, hash: 'v2' }])).toEqual(['p: One.', 'p: Two words.', 'p: Three.']);
    // Put back by another person, as in a rejection: the block is restored, the deletion stays Bob's, and its words
    // have their own changes, none of them here.
    const back = track([base, cut, { author: A, text: base.text, hash: 'v2' }]);
    expect([back[1].restored, back[1].ins, back[1].insId, back[1].from]).toEqual([true, A, 'v2:0', { del: B, delId: 'v1:0' }]);
    expect(back[1].toks.some((x) => x.insId || x.delId)).toBe(false);
    expect(changesOf(back).map((c) => [c.id, c.author, c.kind, c.put, c.took])).toEqual([
      ['v2:0', A, 'restore', 'Two words.', ''],
      ['v1:0', B, 'edit', '', 'Two words.'],
    ]);
    const ghosts = ghostsOf(back, parse(base.text).blocks, () => false, drawing);
    expect(ghosts.get(1)!.map((g) => g.text)).toEqual(['[', 'A restored', ']']);
    // It is not struck through anywhere else, and rejecting the restoration removes it again.
    expect([...ghosts.values()].flat().some((g) => g.cls?.includes('tx-gone'))).toBe(false);
    expect(rejecting([base, cut, { author: A, text: base.text, hash: 'v2' }], () => ['v2:0'])).toBe(cut.text);
    // Rejecting both the restoration and the deletion leaves the paragraph in place.
    expect(rejecting([base, cut, { author: A, text: base.text, hash: 'v2' }], () => ['v2:0', 'v1:0'])).toBe(base.text);
  });

  test('a block put back among newly deleted ones is struck through once', () => {
    // A case found by the property tests, reduced: a rule is moved (deleted above, inserted below), then the paragraphs
    // at its old place are replaced by a rule and a word, with all changes reviewed before the next version.
    const v: Step[] = [
      { author: B, text: 'A.\n\nB.\n\n---\n\nC.\n\nD.\n', hash: 'v0' },
      { author: B, text: 'A.\n\nB.\n\nC.\n\nD.\n\n---\n', hash: 'v1' },
      { author: B, text: 'A.\n\n---\n\nword\n\nD.\n\n---\n', hash: 'v2' },
    ];
    const reviewed = (id: string, seq: number) => Number(id.slice(1, id.indexOf(':'))) < seq;
    const t = track(v, undefined, reviewed);
    expect(t.filter((b) => !isHead(b) && b.toks.map((x) => x.t).join('') === 'B.')).toHaveLength(1);
    expect(rejecting(v, (all) => all.filter((id) => id.startsWith('v2:')), undefined, reviewed)).toBe(v[1].text);
  });

  test('a table put back is restored whole, and rejecting all gives the first version', () => {
    // A case found by the property tests, reduced: one person moves a table down and another moves it back up.
    const table = '| Item | Qty |\n|---|---|\n| Pens | 2 |\n';
    const v: Step[] = [
      { author: A, text: `${table}\nOne.\n\nTwo.\n\nThree.\n`, hash: 'v0' },
      { author: B, text: `One.\n\nTwo.\n\nThree.\n\n${table}`, hash: 'v1' },
      { author: C, text: `${table}\nOne.\n\nTwo.\n\nThree.\n`, hash: 'v2' },
    ];
    const t = track(v);
    expect(t.filter((b) => b.kind === 'table').map((b) => [b.restored ?? false, b.insId, b.delId])).toEqual([
      [true, 'v2:0', undefined],
      [false, 'v1:1', 'v2:1'],
    ]);
    expect(rejecting(v, (all) => all)).toBe(write(parse(v[0].text)));
    expect(rejecting(v, (all) => all.filter((id) => id.startsWith('v2:')))).toBe(write(parse(v[1].text)));
  });

  test('a paragraph put back keeps the changes in its words', () => {
    // A case found by the property tests, reduced: Bob rewrites a word, Carol moves the paragraph down, Alice moves it
    // back.
    const v: Step[] = [
      { author: A, text: 'Due in thirty days.\n\nX.\n\nY.\n', hash: 'v0' },
      { author: B, text: 'Due in sixty days.\n\nX.\n\nY.\n', hash: 'v1' },
      { author: C, text: 'X.\n\nY.\n\nDue in sixty days.\n', hash: 'v2' },
      { author: A, text: 'Due in sixty days.\n\nX.\n\nY.\n', hash: 'v3' },
    ];
    expect(rejecting(v, (all) => all)).toBe(v[0].text);
    // Bob's word is still his change and can be rejected alone.
    expect(rejecting(v, (all) => all.filter((id) => id.startsWith('v1:')))).toBe(v[0].text);
  });

  test('a replacement is one change with its inserted and deleted words', () => {
    const t = track([
      { author: A, text: 'Due in 30 days.\n', hash: 'h1' },
      { author: B, text: 'Due in 45 days, net.\n', hash: 'h2' },
    ]);
    expect(changesOf(t)).toEqual([
      { id: 'h2:0', author: B, put: '45', took: '30', styled: '', styles: [], kind: 'edit' },
      { id: 'h2:1', author: B, put: ', net', took: '', styled: '', styles: [], kind: 'edit' },
    ]);
  });

  test("one person's typing over several saves is one change until it is reviewed", () => {
    const v = [
      { author: A, text: 'The terms.\n', hash: 'v0', seq: 0 },
      { author: B, text: 'The terms are firm.\n', hash: 'v1', seq: 10 },
      { author: B, text: 'The terms are firm and final.\n', hash: 'v2', seq: 20 },
    ];
    expect(changesOf(track(v)).map((x) => [x.id, x.put])).toEqual([['v1:0', ' are firm and final']]);
    // The first part was accepted before v2, so the rest is a separate change.
    const reviewed = (id: string, seq: number) => id === 'v1:0' && seq >= 15;
    expect(changesOf(track(v, undefined, reviewed)).map((x) => [x.id, x.put])).toEqual([
      ['v1:0', ' are firm'],
      ['v2:0', ' and final'],
    ]);
  });

  test('bold and a paragraph made a heading are changes, with what they were before', () => {
    const v = [
      { author: A, text: 'Payment is due.\n\nTerms\n', hash: 'v0' },
      { author: B, text: 'Payment is **due**.\n\n## Terms\n', hash: 'v1' },
    ];
    const t = track(v);
    expect(t[0].toks.find((x) => x.t === 'due')).toMatchObject({ m: 'b', fmt: B, was: '' });
    expect(t[1]).toMatchObject({ kind: 'h2', fmt: B, wasKind: 'p' });
    expect(changesOf(t)).toEqual([
      { id: 'v1:0', author: B, put: '', took: '', styled: 'due', styles: ['+b'], kind: 'format' },
      { id: 'v1:1', author: B, put: '', took: '', styled: 'Terms', styles: ['kind:p>h2'], kind: 'format' },
    ]);
    // The same person removes the bold before a review: no change.
    expect(changesOf(track([...v, { author: B, text: 'Payment is due.\n\n## Terms\n', hash: 'v2' }])).map((x) => x.styles)).toEqual([['kind:p>h2']]);
    // Words inserted and then made bold by the same person before a review are only an insertion.
    const typed = track([v[0], { author: B, text: 'Payment is due now.\n\nTerms\n', hash: 'v1' }, { author: B, text: 'Payment is due **now**.\n\nTerms\n', hash: 'v2' }]);
    expect(changesOf(typed).map((x) => [x.kind, x.put])).toEqual([['edit', ' now']]);
  });

  test('a changed field of the head keeps its old value', () => {
    const t = track([
      { author: A, text: '---\npaper: letter\n---\nWords.\n', hash: 'v0' },
      { author: B, text: '---\npaper: a4\n---\nWords.\n', hash: 'v1' },
    ]);
    expect(changesOf(t)).toEqual([{ id: 'v1:0', author: B, put: '', took: '', styled: '', styles: ['head:paper:letter>a4'], kind: 'format' }]);
  });

  test('each kind of edit leaves a change attributed to its author', () => {
    for (const [what, text] of EDITS) {
      const changes = changesOf(
        track([
          { author: A, text: BASE, hash: 'v0' },
          { author: B, text, hash: 'v1' },
        ]),
      );
      expect(changes.length, what).toBeGreaterThan(0);
      expect(
        changes.every((c) => c.author === B),
        what,
      ).toBe(true);
    }
  });

  test('an icon counts as one character, as in the editor', () => {
    expect(textOf(parse('A :star: B\n').blocks[0])).toBe('A ￼ B');
  });

  test('with no versions or only one, there are no changes', () => {
    expect(track([])).toEqual([]);
    expect(changesOf(track([{ author: A, text: BASE }]))).toEqual([]);
  });
});

/** The last version's text with the changes `ids` rejected (rejectOps), written as TLO, or null if they cannot be. */
function rejecting(v: Step[], ids: (all: string[]) => string[], rejectedBy?: (id: string, seq: number) => boolean, reviewedBy?: (id: string, seq: number) => boolean) {
  const t = track(v, rejectedBy, reviewedBy);
  const doc = parse(v.at(-1)!.text);
  const ops = rejectOps(t, doc.blocks, ids(changesOf(t).map((c) => c.id)));
  return ops && write(applyAll(doc, ops));
}

describe('the edit that rejects a change', () => {
  const v = [
    { author: A, text: 'Payment is due in 30 days.\n\nNotices go by email.\n', hash: 'v0' },
    { author: B, text: 'Payment is due in 45 days, net.\n\nNotices go by email.\n', hash: 'v1' },
  ];

  test('it reverts the words of one change and leaves the other changes', () => {
    expect(changesOf(track(v)).map((c) => [c.id, c.put, c.took])).toEqual([
      ['v1:0', '45', '30'],
      ['v1:1', ', net', ''],
    ]);
    expect(rejecting(v, () => ['v1:0'])).toBe('Payment is due in 30 days, net.\n\nNotices go by email.\n');
    expect(rejecting(v, () => ['v1:1'])).toBe('Payment is due in 45 days.\n\nNotices go by email.\n');
    expect(rejecting(v, (all) => all)).toBe(v[0].text);
    // With no ids there is nothing to do.
    expect(rejecting(v, () => [])).toBe(v[1].text);
  });

  test("it applies to the current text, at the change's place in the editor's blocks", () => {
    // A paragraph has since been typed at the top. The text being typed counts as a version, so the change is found
    // below it.
    const t = track(v);
    const now = parse(`Draft.\n\n${v[1].text}`);
    expect(write(applyAll(now, rejectOps(t, now.blocks, ['v1:1'])!))).toBe('Draft.\n\nPayment is due in 45 days.\n\nNotices go by email.\n');
  });

  test("it restores marks, a block's kind and look, a paragraph and a field of the head", () => {
    const base = { author: A, text: '---\npaper: letter\n---\nPayment is due.\n\nTerms\n\nGone soon.\n\nNotices.\n', hash: 'v0' };
    const next = { author: B, text: '---\npaper: a4\n---\nPayment is **due**.\n\n## Terms {.center}\n\nNotices.\n', hash: 'v1' };
    expect(changesOf(track([base, next])).map((c) => [c.id, c.styles.join(' '), c.took])).toEqual([
      ['v1:3', 'head:paper:letter>a4', ''],
      ['v1:0', '+b', ''],
      ['v1:1', 'kind:p>h2 look:>.center', ''],
      ['v1:2', '-block:p', 'Gone soon.'],
    ]);
    for (const [id, text] of [
      ['v1:3', next.text.replace('a4', 'letter')],
      ['v1:0', next.text.replace('**due**', 'due')],
      ['v1:1', next.text.replace('## Terms {.center}', 'Terms')],
      ['v1:2', next.text.replace('Notices.', 'Gone soon.\n\nNotices.')],
    ])
      expect(
        rejecting([base, next], () => [id]),
        id,
      ).toBe(text);
  });

  test('a rejection can be rejected, which deletes the words again', () => {
    const steps = [
      { author: A, text: 'Due in 30 days.\n', hash: 'v0' },
      { author: B, text: 'Due in days.\n', hash: 'v1' },
      { author: A, text: 'Due in 30 days.\n', hash: 'v2' },
    ];
    expect(rejecting(steps, () => ['v2:0'])).toBe('Due in days.\n');
    // Both the deletion and the restoration are rejected: the words are as before.
    expect(rejecting(steps, () => ['v1:0', 'v2:0'])).toBe('Due in 30 days.\n');
  });

  test("deleting one's own accepted words is a change that can be rejected", () => {
    // Version 1 was accepted before version 2 (its index in the list), so its words belong to everyone.
    const reviewed = (id: string, seq: number) => id.startsWith('v1:') && seq >= 2;
    const said = [
      { author: A, text: 'Hello.\n', hash: 'v0' },
      { author: B, text: 'Hello there.\n', hash: 'v1' },
    ];
    const words = [...said, { author: B, text: 'Hello.\n', hash: 'v2' }];
    expect(changesOf(track(words, undefined, reviewed)).map((c) => [c.id, c.put, c.took])).toEqual([
      ['v1:0', ' there', ''],
      ['v2:0', '', ' there'],
    ]);
    expect(rejecting(words, () => ['v2:0'], undefined, reviewed)).toBe('Hello there.\n');
    // With no review they are still version 1's draft, and simply disappear.
    expect(changesOf(track(words))).toEqual([]);
    // A paragraph inserted, accepted and deleted by the same person, and accepted deleted words put back.
    const para = [
      { author: A, text: 'Terms.\n', hash: 'v0' },
      { author: B, text: 'Terms.\n\nNotices.\n', hash: 'v1' },
      { author: B, text: 'Terms.\n', hash: 'v2' },
    ];
    expect(changesOf(track(para, undefined, reviewed)).map((c) => [c.id, c.styles.join(' ')])).toEqual([
      ['v1:0', '+block:p'],
      ['v2:0', '-block:p'],
    ]);
    expect(rejecting(para, () => ['v2:0'], undefined, reviewed)).toBe(para[1].text);
    const back = [
      { author: A, text: 'Hello there.\n', hash: 'v0' },
      { author: B, text: 'Hello.\n', hash: 'v1' },
      { author: B, text: 'Hello there.\n', hash: 'v2' },
    ];
    expect(changesOf(track(back, undefined, reviewed)).map((c) => [c.id, c.put, c.took])).toEqual([
      ['v2:0', ' there', ''],
      ['v1:0', '', ' there'],
    ]);
    expect(rejecting(back, () => ['v2:0'], undefined, reviewed)).toBe('Hello.\n');
  });

  test('a change that the tracking could not place cannot be rejected by an edit', () => {
    const t: Tracked[] = [{ kind: OTHER, look: '', toks: [], fmt: B, fmtId: 'v1:0', wasLook: '' }];
    expect(rejectOps(t, [], ['v1:0'])).toBeNull();
  });
});

describe('changes drawn among the words', () => {
  test('an edit is an opening bracket, its label, the deleted words and a closing bracket', () => {
    const t = track([
      { author: A, text: 'Payment is due in 30 days.\n', hash: 'v0' },
      { author: B, text: 'Payment is due in **45** days.\n', hash: 'v1' },
    ]);
    const ghosts = ghostsOf(t, parse('Payment is due in **45** days.\n').blocks, () => false, drawing).get(0)!;
    expect(ghosts.map((g) => [g.offset, g.text, g.cls])).toEqual([
      [18, '[', 'tx-br'],
      [18, 'B', 'tx-loz tx-loz-waiting'],
      [18, '30', 'tx-out'],
      [20, ']', 'tx-br'],
    ]);
    // The label is named "edit:" and its changes, so that the host can find and open it.
    expect([ghosts[1].id, ghosts[1].title]).toEqual(['edit:v1:0', B]);
    expect(ghosts[2].title).toBe(`Taken out by ${B}`);
    // A change that this reader has accepted is no longer marked as waiting. A settled one is not drawn.
    expect(ghostsOf(t, parse('Payment is due in **45** days.\n').blocks, () => false, { ...drawing, accepted: () => true }).get(0)![1].cls).toBe('tx-loz');
    expect(ghostsOf(t, parse('Payment is due in **45** days.\n').blocks, () => true, drawing).size).toBe(0);
  });

  test('a replaced hint shows its deleted words together, then the inserted ones', () => {
    // The contract template's italic hint is replaced (stories/kit/text/contract.ts). Both texts have spaces and one
    // word in common.
    const v = [
      { author: A, text: '## *What this agreement is about*\n\nPaid by *who pays*.\n', hash: 'v0' },
      { author: B, text: '## Design services agreement\n\nPaid by the client.\n', hash: 'v1' },
    ];
    const t = track(v);
    expect(changesOf(t).map((c) => [c.put, c.took, c.styled])).toEqual([
      ['Design services agreement', 'What this agreement is about', ''],
      ['the client', 'who pays', ''],
    ]);
    const ghosts = ghostsOf(t, parse(v[1].text).blocks, () => false, drawing);
    expect(ghosts.get(0)!.map((g) => g.text)).toEqual(['[', 'B', 'What this agreement is about', ']']);
    expect(ghosts.get(1)!.map((g) => [g.offset, g.text])).toEqual([
      [8, '['],
      [8, 'B'],
      [8, 'who pays'],
      [18, ']'],
    ]);
    // A bold word between unchanged words is still a change of style.
    expect(changesOf(track([v[1], { author: C, text: '## Design **services** agreement\n\nPaid by the client.\n', hash: 'v2' }])).map((c) => [c.kind, c.styled])).toEqual([['format', 'services']]);
  });

  test('a deleted paragraph is a line of its own before the next block', () => {
    const t = track([
      { author: A, text: 'One.\n\nTwo.\n', hash: 'v0' },
      { author: C, text: 'Two.\n', hash: 'v1' },
    ]);
    const [gone] = ghostsOf(t, parse('Two.\n').blocks, () => false, drawing).get(0)!;
    expect([gone.block, gone.cls, gone.parts!.map((p) => p.text)]).toEqual([true, 'tx-gone', ['[', 'C', 'One.', ']']]);
  });

  test('a deleted last paragraph is a line after the last block', () => {
    const t = track([
      { author: A, text: 'One.\n\nTwo.\n', hash: 'v0' },
      { author: C, text: 'One.\n', hash: 'v1' },
    ]);
    const ghosts = ghostsOf(t, parse('One.\n').blocks, () => false, drawing).get(0) ?? [];
    expect(ghosts.map((g) => [g.block, g.after, g.cls, g.parts?.map((p) => p.text)])).toEqual([[true, true, 'tx-gone tx-gone-after', ['[', 'C', 'Two.', ']']]]);
    // At the end of the words, it is drawn after everything else there, such as an edit's closing bracket.
    expect(ghosts[0].offset).toBe('One.'.length);
  });

  test('initials are the first letters of the first and last names, or more if two match', () => {
    const ini = initialsOf([
      { email: A, name: 'Alice Smith' },
      { email: B, name: 'Alan Smith' },
      { email: C, name: '' },
    ]);
    expect([...ini.values()]).toEqual(['AS', 'ALS', 'C']);
  });
});

/** Runs a property over RUNS cases. A failure names the reduced counterexample. */
function holds<T>(name: string, arb: fc.Arbitrary<T>, pred: (x: T) => void): void {
  const out = fc.check(
    fc.property(arb, (x) => (pred(x), true)),
    { numRuns: RUNS },
  );
  if (out.failed)
    throw new Error(
      `${name} fails for ${fc.stringify(out.counterexample?.[0])}\n(seed ${out.seed}, path ${out.counterexample ? out.counterexamplePath : ''})\n${out.errorInstance instanceof Error ? out.errorInstance.stack : String(out.errorInstance)}`,
    );
}
const LONG = Math.max(20_000, RUNS * 40);
const canon = (text: string) => same(parse(text));
/** A document's text after some edits. */
const after = (doc: Doc, ops: Op[]) => write(applyAll(doc, ops));
/** A block of text: a paragraph, a heading, an item or a quote, as the tracking defines it. */
const WORDS = /^(p|h[1-6]|li\d+o?|quote)$/;
const isWords = (b: Block) => b.k === 'p' || b.k === 'h' || b.k === 'li' || b.k === 'quote';
/**
 * The text of each text block with only the change `c` reverted, computed from the tracking itself for two versions by
 * two people. A block that it inserted is gone and one that it deleted is back. In other blocks its inserted words are
 * gone and its deleted words are back.
 */
function wordsWithout(t: Tracked[], c: string): string[] {
  const words = (b: Tracked, keep: (x: Tracked['toks'][number]) => boolean) =>
    b.toks
      .filter(keep)
      .map((x) => x.t)
      .join('');
  return t.flatMap((b) => {
    if (isHead(b) || !WORDS.test(b.kind)) return [];
    if (b.del) return b.delId === c && b.insId !== c ? [words(b, (x) => x.insId !== c)] : [];
    if (b.insId === c && b.toks.every((x) => x.insId === c || x.del)) return [];
    return [words(b, (x) => (x.del ? x.delId === c && x.insId !== c : x.insId !== c))];
  });
}

describe('properties', () => {
  test(
    'any edit gives changes that have a place and belong to its author',
    () => {
      holds('one person’s edits, tracked', arbitraryEdits(), ({ doc, ops }) => {
        const x = write(doc);
        const y = after(doc, ops);
        const t = track([
          { author: 'a', text: x, hash: 'v0' },
          { author: 'b', text: y, hash: 'v1' },
        ]);
        const changes = changesOf(t);
        if (canon(x) === canon(y)) return void expect(changes).toEqual([]);
        expect(changes.length, 'some change').toBeGreaterThan(0);
        expect(
          changes.every((c) => c.author === 'b'),
          'every change its maker’s',
        ).toBe(true);
        expect(
          t.some((b) => b.kind === OTHER),
          'every change placed (none left to the catch-all)',
        ).toBe(false);
      });
    },
    LONG,
  );

  test(
    "with three people's edits, each change belongs to one of them and has a place",
    () => {
      const chain = fc.tuple(arbitraryEdits(4), fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 2 }));
      holds('edits by three people, tracked', chain, ([{ doc, ops }, parts, first]) => {
        // The edits are split into versions, each by the next person.
        const people = ['a', 'b', 'c'];
        const size = Math.ceil(ops.length / parts);
        const versions = [{ author: people[first], text: write(doc), hash: 'v0' }];
        let d = doc;
        for (let k = 0; k * size < ops.length; k++) {
          d = applyAll(d, ops.slice(k * size, (k + 1) * size));
          versions.push({ author: people[(first + k + 1) % 3], text: write(d), hash: `v${k + 1}` });
        }
        const t = track(versions);
        expect(
          t.some((b) => b.kind === OTHER),
          'every change placed',
        ).toBe(false);
        expect(
          changesOf(t).every((c) => versions.slice(1).some((v) => v.author === c.author)),
          'every change by someone who made a version',
        ).toBe(true);
      });
    },
    LONG,
  );

  test(
    'drawn changes are inside the text, and each edit has one pair of brackets',
    () => {
      holds('the ghosts of any edits', arbitraryEdits(), ({ doc, ops }) => {
        const y = after(doc, ops);
        const t = track([
          { author: 'a', text: write(doc), hash: 'v0' },
          { author: 'b', text: y, hash: 'v1' },
        ]);
        const blocks = parse(y).blocks;
        for (const [at, ghosts] of ghostsOf(t, blocks, () => false, drawing)) {
          const len = textOf(blocks[at]).length;
          for (const g of ghosts) expect(g.offset, 'within its block').toBeLessThanOrEqual(len);
          // A bracket is recognized by its class, because the deleted words may be "[" or "]".
          const isBracket = (x: { text: string; cls?: string }, c: string) => x.cls === 'tx-br' && x.text === c;
          const count = (c: string) => ghosts.filter((g) => isBracket(g, c)).length + ghosts.filter((g) => g.parts?.some((p) => isBracket(p, c))).length;
          expect(count('['), 'brackets paired').toBe(count(']'));
        }
      });
    },
    LONG,
  );

  test(
    'rejecting all changes of a version gives the version before it',
    () => {
      holds('one person’s edits, rejected', arbitraryEdits(6, true), ({ doc, ops }) => {
        const x = write(doc);
        const y = after(doc, ops);
        const t = track([
          { author: 'a', text: x, hash: 'v0' },
          { author: 'b', text: y, hash: 'v1' },
        ]);
        const now = parse(y);
        const back = rejectOps(
          t,
          now.blocks,
          changesOf(t).map((c) => c.id),
        );
        expect(back, 'a rejection for every change').not.toBeNull();
        expect(same(applyAll(now, back!))).toBe(canon(x));
      });
    },
    LONG,
  );

  test(
    'rejecting all changes of three people gives the first version',
    () => {
      const chain = fc.tuple(arbitraryEdits(4, true), fc.integer({ min: 1, max: 3 }), fc.integer({ min: 0, max: 2 }));
      holds('edits by three people, rejected', chain, ([{ doc, ops }, parts, first]) => {
        const people = ['a', 'b', 'c'];
        const size = Math.ceil(ops.length / parts);
        const versions = [{ author: people[first], text: write(doc), hash: 'v0' }];
        let d = doc;
        for (let k = 0; k * size < ops.length; k++) {
          d = applyAll(d, ops.slice(k * size, (k + 1) * size));
          versions.push({ author: people[(first + k + 1) % 3], text: write(d), hash: `v${k + 1}` });
        }
        const t = track(versions);
        const now = parse(versions.at(-1)!.text);
        const back = rejectOps(
          t,
          now.blocks,
          changesOf(t).map((c) => c.id),
        );
        expect(back, 'a rejection for every change').not.toBeNull();
        expect(same(applyAll(now, back!))).toBe(canon(versions[0].text));
      });
    },
    LONG,
  );

  test(
    'with reviews between versions, rejecting the last changes gives the one before',
    () => {
      const chain = fc.tuple(arbitraryEdits(6, true), fc.integer({ min: 2, max: 4 }), fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }));
      holds('a chain of versions, the last rejected', chain, ([{ doc, ops }, parts, who]) => {
        const size = Math.ceil(ops.length / parts);
        const versions = [{ author: who[0] ? 'a' : 'b', text: write(doc), hash: 'v0' }];
        let d = doc;
        for (let k = 0; k * size < ops.length; k++) {
          d = applyAll(d, ops.slice(k * size, (k + 1) * size));
          versions.push({ author: who[k + 1] ? 'a' : 'b', text: write(d), hash: `v${k + 1}` });
        }
        const last = versions.length - 1;
        // All changes were accepted before the version after the one that made them.
        const t = track(versions, undefined, (id, seq) => Number(id.slice(1, id.indexOf(':'))) < seq);
        const now = parse(versions[last].text);
        const back = rejectOps(
          t,
          now.blocks,
          changesOf(t)
            .map((c) => c.id)
            .filter((id) => id.startsWith(`v${last}:`)),
        );
        expect(back, 'a rejection for every change').not.toBeNull();
        expect(same(applyAll(now, back!))).toBe(canon(versions[last - 1].text));
      });
    },
    LONG,
  );

  test(
    "rejecting one change leaves the other people's words",
    () => {
      holds(
        'one change of several, rejected',
        arbitraryEdits(6, true).chain((e) => fc.nat().map((pick) => ({ ...e, pick }))),
        ({ doc, ops, pick }) => {
          const y = after(doc, ops);
          const t = track([
            { author: 'a', text: write(doc), hash: 'v0' },
            { author: 'b', text: y, hash: 'v1' },
          ]);
          const ids = changesOf(t).map((c) => c.id);
          if (!ids.length) return;
          const c = ids[pick % ids.length];
          const now = parse(y);
          const back = rejectOps(t, now.blocks, [c]);
          expect(back, `a rejection of ${c}`).not.toBeNull();
          // A card is restored whole, with all its open changes, so only the text blocks are compared.
          expect(applyAll(now, back!).blocks.filter(isWords).map(textOf)).toStrictEqual(wordsWithout(t, c));
        },
      );
    },
    LONG,
  );
});
