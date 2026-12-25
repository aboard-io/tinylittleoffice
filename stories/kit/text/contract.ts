/**
 * The sample shared by the Kit/Text stories: the Word Processor's contract template (src/apps/write/templates.ts) and
 * three people's versions of it, as a host stores them (`Step`s). Alice starts from the template. Bob fills in the
 * parties and the work. Carol deletes the line about payment, makes the heading smaller and adds a line to sign on.
 * It also has a host's code for drawing the changes over a mounted Word Processor (docs/library.md, Tracked changes
 * and comments for a host).
 */
import { templates } from '../../../src/apps/write/templates.ts';
import { colorOf, drawChanges, initialsOf, type Drawing, type Person, type Step, type ToText, type Tracked } from '../../../src/editors.ts';

export const PEOPLE = [
  { email: 'alice@sunset.example', name: 'Alice Adams' },
  { email: 'bob@ada.example', name: 'Bob Brown' },
  { email: 'carol@sunset.example', name: 'Carol Chen' },
];
/** The order of the host's people, which gives each their color. */
export const ORDER = PEOPLE.map((p) => p.email);
export const [ALICE, BOB, CAROL] = ORDER;
/** The people as the review panel and the margin take them (Person). The ids are those in the versions. */
export const CAST: Person[] = PEOPLE.map((p) => ({ id: p.email, name: p.name }));
const nameOf = (who: string) => PEOPLE.find((p) => p.email === who)?.name ?? who;
const initials = initialsOf(PEOPLE);

/** The template as the kernel writes it: Alice's first version. */
export const CONTRACT = templates().find((t) => t.id === 'contract')!.doc;
/** Bob's: the title, the parties and the first thing agreed, in place of their hints. */
const BOBS = CONTRACT.replace('*What this agreement is about*', 'Design services agreement')
  .replace('*Between whom, and from when.*', 'Between Sunset Bakery and Ada Studio, from 1 November 2026.')
  .replace('*What one of you does, and when.*', 'Ada Studio designs the menus and the sign by 15 December.');
/**
 * Carol's: the line about payment deleted, the heading one level smaller, and a line added at the end. A deleted
 * paragraph is drawn before the block after it, or after the last block if nothing follows.
 */
const CAROLS = `${BOBS.replace('- *What the other pays or does in return.*\n', '').replace('## What is agreed', '### What is agreed')}\nSigned in Brooklyn on 20 October 2026.\n`;

export const VERSIONS: Step[] = [
  { author: ALICE, text: CONTRACT, hash: 'v0', seq: 0 },
  { author: BOB, text: BOBS, hash: 'v1', seq: 1 },
  { author: CAROL, text: CAROLS, hash: 'v2', seq: 2 },
];
/** The current document: the last version's text. */
export const LATEST = CAROLS;

/** The names and words that the host gives the drawing. `accepted` says which edits this reader has accepted. */
export const drawingOf = (accepted: (ids: string[]) => boolean = () => false): Drawing => ({
  color: (who) => colorOf(who, ORDER),
  initials: (who) => initials.get(who) ?? '?',
  name: nameOf,
  accepted,
  takenOutBy: (name) => `Taken out by ${name}`,
  cardChanged: 'Changed',
  rejected: 'rejected',
  restored: 'restored',
});

/** Draws the changes over the text with the kit's drawChanges. */
export const redline = (words: ToText, tracked: Tracked[], settled: (id: string) => boolean = () => false) =>
  drawChanges(words, tracked, { settled, drawing: drawingOf((ids) => ids.every(settled)), order: ORDER });

export { nameOf };
