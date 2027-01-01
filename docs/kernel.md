# The document kernel, the one editor, and the shell

This page is for people changing the document kernel (`src/doc/`), the text editor (`<to-text>`, `src/kit/text/text.ts`)
or the shell around them. Each file begins with what it does. Code cites these sections by number, so keep the numbers.
Apps are named by their ids (write, sheet, deck, …). docs/tlo.md describes each app's text.

---

## 1. The kernel model (`src/doc/`)

### Files

| file | holds |
|---|---|
| `src/doc/model.ts` | the types below and small helpers: `plainText`, `hasClass`, `attr`, `pages`, `sections`, `isInnerDoc` |
| `src/doc/tlo.ts` | `parse`, `write`, the inline codec (`parseInline`, `writeInline`, `sayableRuns`), column headings, fence references |
| `src/doc/ops.ts` | `Op`, `apply`, `invert` and the larger edits (§3) |
| `src/doc/notes.ts` | footnote numbers, list numbers, links found in plain words |
| `src/doc/table.ts` | `Table`, `tableAt`, `withTable`, A1 references, locks, reference remaps, copy, paste, fill and sort |
| `src/doc/formula.ts` | the evaluator (§5) |
| `src/doc/text.ts` | the text layer (§10) |
| `src/doc/json.ts` | the document as JSON (docs/tlo.md), and checks against a schema |
| `src/doc/image.ts` | a picture a host keeps |
| `src/doc/sync.ts` | shared editing (§12) |
| `src/doc/index.ts` | the public surface. Apps import only from here |

### Types

```ts
// src/doc/model.ts
export type Head = Record<string, string>;            // lowercase keys, string values

export interface Doc {
  head: Head;
  blocks: Block[];
}

export interface Attrs {
  id?: string;
  cls?: string[];
  kv?: Record<string, string>;
}

export type Dir = '->' | '<-' | '<->' | '--';

export type Block =
  | { k: 'h'; level: 1 | 2 | 3 | 4 | 5 | 6; runs: Run[]; a?: Attrs }
  | { k: 'p'; runs: Run[]; a?: Attrs }
  | { k: 'li'; depth: number; ord?: true; done?: boolean; runs: Run[]; a?: Attrs }
  | { k: 'quote'; runs: Run[]; a?: Attrs }                               // a speaker's note, a page's aside
  | { k: 'hr'; a?: Attrs }                                               // a break: the next slide, page or card
  | { k: 'table'; cols: Column[]; rows: string[][]; a?: Attrs }          // cells are raw strings
  | { k: 'fence'; lang: string; body: string; a?: Attrs }                // another document when lang names an app
  | { k: 'edge'; from: string; to: string; dir: Dir; label?: string; a?: Attrs };

export type TextBlock = Extract<Block, { runs: Run[] }>;                 // h, p, li, quote

export interface Run {
  t: string;                 // the words; '' for an atomic run (ic, fn); '\n' is a line break in the block
  b?: true; i?: true; u?: true; s?: true; h?: true;
  c?: true;                  // code: the words verbatim
  href?: string;
  ic?: string;               // an icon, by name
  fn?: string;               // a footnote: the note as inline Markdown
}

export type ColType = 'text' | 'number' | 'money' | 'percent' | 'date' | 'time' | 'check' | 'url' | 'rich' | 'long' | 'icon' | 'name' | 'option';
export interface Column { name: string; type: ColType; currency?: string }   // currency: a symbol or an ISO 4217 code
```

`text(s)` in tlo.ts turns a string into runs.

**The envelope** (`src/kit/core/envelope.ts`). Three head keys belong to the document, not its app: `title`, `by` (who
made it, in their own words) and `created` (set at the first change, to the minute, `2026-10-05T14:32Z`). The shell adds
`by` and `created` to every change an editor makes, so an edit cannot drop them. A password is not a head key. It encrypts
the whole payload, the title included (`e…`, or v1's `E…`; `src/kit/share/crypt.ts`).

**Embedded documents and pictures.**

- An embedded document is a `fence` whose `lang` is an app id (`refFence`, `fenceRef`, `isInnerDoc`).
- There is no picture kind and no picture from the web, so a document fetches nothing from another site. A web address
  alone on a line is a `p`. `![alt](address)` reads as the word `!` and a link.
- A picture that a host page keeps is a fence: ```` ```image {alt="A cat" w=640 h=480} ````. The body is the host's own
  reference (`asset:7f3a…`), never a web address or a data URL. Every operation treats it as any other fence and keeps
  attributes it does not know (`class=thumb`). The site has no `images` host (docs/library.md, "Images, where the host
  keeps them"), so it draws a card with the picture's words.

**Lock and chart.** A sheet document's are in the head, and any other table's are in its attributes (§5). They are not
fields of the block.

**Why runs are stored.** Otherwise every view would parse inline Markdown on each draw. A selection must be a position in
runs, and footnotes and icons are runs the kernel must know about.

**Why cells are strings.** The formula engine needs the raw formula, and `*` and `_` in a formula would be changed by the
inline writer. A `rich` column's view parses its cells.

---

## 2. Serialization: TLO, one parser

### The reader and the writer

1. **Runs at parse time.** `parse` turns the words of a text block into runs, one line at a time, with `{ t: '\n' }`
   between lines. So a mark cannot cross a line.
2. **The writer is byte-stable on canonical text.** `writeInline` writes the words with as little escaping as it can and
   parses the result. If the runs differ, it escapes every mark. So `writeInline(parseInline(s)) === s` for canonical
   `s`, and `5 * 3 * 2` and `snake_case` stay as written. The corpus test asserts `write(parse(x)) === x`.
3. **Columns at parse time.** `column(h)` reads a table heading (`Price:money`, and `Price: money` too) and `columnText`
   writes it. `Time: 10am` stays a name.
4. **Reference footnotes are folded in `parse`.** `[^id]: note` paragraphs become inline notes, for every app.
5. **Spaces at a mark's edge are outside the mark.** Bold "a " before "b" is written `**a** b` and reads back as bold "a"
   and plain " b", because CommonMark closes no mark after a space.
   - `sayableRuns(runs, quote)` gives the runs a block's text reads back as. No mark is on a space at a run's ends or on a
     line break. A link's spaces at a line's ends are outside it. An icon has no marks, and a note's brackets are
     balanced.
   - The editor keeps every block it edits in that form (`settle`, §4), and a heading as one line. So
     `parse(write(model))` is the model it holds, except an item's depth when its indent is too deep.
   - Without this, a server that keeps the text and an editor that keeps the model would disagree on which spaces are
     bold, and an op could apply differently to each.
   - A space between two marked words may be marked (`**a b**`).

### Grammar the kernel must preserve

`test/doc/tlo-grammar.ts` has the formal grammar (§8). Every example in docs/tlo.md and the skill must parse and write
byte for byte.

- **Head**: `---` on the first line, `key: value` lines, closed by `---` or `...`. Keys are lowercased, and a value in
  double quotes is unquoted. It is written only when it is not empty. Empty values are dropped, and a line break in a
  value becomes a space. A value that itself starts and ends with `"`, or has a space at an end, is written in one more
  pair of quotes: the title `"Heroes"` is `title: ""Heroes""`.
- **Attributes**: `{#id .cls key=value key="a b"}` at the end of a block, on the line after a table, or after a fence's
  language. Classes are written before values. `\{` keeps a brace as words.
- **Headings**: `#` to `######`, with optional closing `#`s. A heading is one line.
- **Lists**: `-`, `*`, `+`, `1.`, `1)`. Any indent nests, and two spaces are canonical. `[ ]` and `[x]` are tasks. An
  indented line that is not blank continues the item. Ordered items count on at their depth across deeper ones, and a
  bulleted item resets the count.
- **Rules**: three or more `-`, `*` or `_`, spaces allowed, written `---`. A rule ends the list's nesting.
- **Tables**: a header row, a separator of `---` or `:---:` cells, optional outer pipes, `\|` and `\\` escapes. `<br>` is a
  newline in a cell, and `\<br>` is those words. Rows are padded to the header's width. Outer pipes are written when there is one column, when the
  first heading would read as another block (`# of units`), when the last heading is empty, or for a row whose first cell
  is empty.
- **Fences**: three or more `` ` `` or `~`, closed by at least as many. Written with one more backtick than the longest run
  in the body. `lang` is lowercased.
- **Edges**: `~ A -> B: label` with `->`, `<-`, `<->` or `--`. Consecutive edges are written on consecutive lines.
- **Pictures**: none from the web (§1). An `image` fence's body is one line and one word, and not `https:`, `data:`,
  `blob:`, `file:` or `javascript:`. For any other body `imageOf` gives null and the lint reports `image-ref`.
- **Quotes**: consecutive `> ` lines are one block, written a line each.
- **Paragraphs**: consecutive lines are one block, and a blank line separates blocks. A line that would read as another
  block gets a leading `\` (`guard`). A lone `|` is written as it is (the deck's column break). An empty paragraph is
  `<br>`, and one of only those words is `\<br>`.
- **Marks**: `**` and `__` (b), `*` and `_` (i; `_` not inside a word), `++` and `<u>` (u), `~~` (s), `==` (h). No space
  just inside a mark.
- **Code**: a single-backtick span is one run with `c`. Its words are verbatim: no mark is read in it, and only its closing
  backtick is escaped. An unclosed backtick is words. Code combines with marks and links (`` **`x`** ``).
- **Links**: `[words](https?:|mailto:|tel:|#…)`. A space, or a parenthesis without its pair, is percent-encoded on write. A
  bare web or mail address is read whole, with no marks inside it and without a trailing `.,;:!?)`.
- **Icons and notes**: `:icon-name:`, and `^[note]` with balanced brackets and `\]`.
- **Escapes**: `\` before `` \`*_{}[]()#+-.!|~=:<>^ `` and before a space.
- **Spaces and breaks**: every space a person typed is kept. Where a plain space would be trimmed, the last trailing one
  and the first leading one are written as `\` and a space. A quote's leading spaces are kept as they are. An empty line in
  a block is a line of one `\` (in a quote, `>`). The reader trims a line's ends up to an escaped space, and keeps every
  `\` line. The one space before `{` belongs to the attributes. A mark or link that covers only spaces at a line's end may
  be dropped. The spaces stay.

---

## 3. Views and operations

### The operation set (`src/doc/ops.ts`)

```ts
export type Op =
  | { op: 'head'; key: string; value?: string; before?: string }             // set, or (undefined) remove, a head key; a new one goes before `before`, or last
  | { op: 'splice'; at: number; n: number; blocks: Block[] }                 // insert (n = 0), remove (blocks = []), replace
  | { op: 'move'; at: number; n: number; to: number }                        // blocks moved before index `to`, counted without them
  | { op: 'text'; at: number; from: number; to: number; runs: Run[] }        // characters [from, to) of block `at` replaced (an atomic run counts 1)
  | { op: 'cells'; at: number; r: number; c: number; values: string[][]; force?: true } // a rectangle of cells, top-left (r, c)
  | { op: 'rows'; at: number; r: number; n: number; rows?: string[][] }      // rows inserted before r (rows given) or removed
  | { op: 'cols'; at: number; c: number; n: number; cols?: Column[] }        // columns inserted before c (cols given) or removed
  | { op: 'col'; at: number; c: number; col: Column };                       // a column renamed or retyped

export function apply(doc: Doc, op: Op): Doc;          // pure; an untouched block is the same object
export function invert(doc: Doc, op: Op): Op[];        // the ops that undo `op` applied to `doc`
```

- `apply` must return untouched blocks as the same objects. The editor redraws only blocks whose identity changed.
- When rows or columns move, `apply` remaps formulas (`remapRefs`) and the table's lock (`remapLock`).
- `cells` leaves locked cells alone unless the op has `force: true`.

Larger edits return `Op[]`, so undo and tests see only the eight ops:

| edit | does |
|---|---|
| `splitBlock(doc, at, offset)` | Enter. An `li` keeps its depth and `ord`. A heading's second half is a `p` |
| `joinBlocks(doc, at)` | Backspace at a block's start: joins it to the text block before. A heading takes only its first line (`joined`) |
| `family(doc, i)` | the index after item i's family: the `li` blocks deeper than it |
| `shiftFamily(doc, i, by)` | Tab, Shift+Tab: the family one level in or out |
| `moveFamily(doc, i, by)` | the family past its neighbor |
| `placeFamily(doc, i, to, how)` | a drop, `under` or `after` another item |
| `removeItem(doc, i)` | removes the item and moves its family out a level |
| `replaceSpan(doc, from, to, blocks)` | one splice |

### `focusFirst()` and the link

**Focus.** The shell calls `focusFirst()` once, after a document is first drawn for editing. It does not call it for a
display link, an embed, a show, a locked document, or while a dialog is open. Each editor focuses its own place, always
with `preventScroll`:

| app | place |
|---|---|
| write | the start of the first words |
| sheet | A1, its words selected |
| deck | the first slide's headline |
| outline | the first row |
| calc | the entry line |
| draw, anim, diagram | the canvas, the stage, the picture |
| cal | today, else the month's first day. In a Gantt chart, the first task |
| trip | the first stop's name, else the map |

**The link.** `docchange` fires with the text on every edit. The shell writes the link (pack, `replaceState`, the library,
the tab's title) only after fifteen seconds without typing (`PAUSE` in shell.ts), because the browser's history and sync
record each address. It writes at once (`flushLink`) before anything reads the link: the window's blur, focus leaving the
editor, the page hidden, Share, exports, the password, the title box. Outside the shell, use `currentHash()`
(kit/core/route.ts).

**Work per keystroke.** `ours(value)` tells an editor that the shell handed back the text it last wrote, so it does not
parse it again. `selectionMoved(key)` tells it whether its bar would change after a `text-select`.

### Each app: the view, and its commands as ops

An app's `read(doc)` is a pure function from the document to what it draws. Its commands return ops. Selection, zoom, open
menus and drags are state of the editor and are never in the document. Each app's `model.ts` begins with its details.

| app | view | commands as ops |
|---|---|---|
| **write** | the Doc | marks → `text` per block; kind, list, indent (depth at most 3), align, documents → `splice`; Enter → `splitBlock`; Backspace at a start → `joinBlocks`, or unlist; icon, date, footnote → `text`; paper and look → `head` |
| **outline** | `readOutline`: `li` → items, a fence with `depth=` → a document under its item, edges → links | words → `text`, plus `splice` for the edges that name the item; Enter → `splitBlock`, or `splice` an item; Tab, moves and drops → the family edits; links → `splice` of edges. `listify` is one undoable splice that turns headings and paragraphs into items when the document opens |
| **deck** | `slidesOf` over `pages(doc.blocks)`. Each slide has its span `[from, to)` | the slide's words are edited as blocks (headline the `h`, bullets the `li` and `p`, notes the `quote`); a slide → `replaceSpan`; add, remove → `splice` with its `hr`; move → `move`; settings → `head` |
| **sheet** | `tableAt(doc, firstTable(doc))` padded to the drawn rows, and `evaluate` for values | typing, paste, fill, clear, sort → `cells`; rows, columns → `rows`, `cols`; name or type → `col`; chart, lock → `head` |
| **trip** | the table's rows as stops | a stop → `rows`, `cells`; units, route → `head` |
| **draw** | the table's rows as shapes | a shape → `cells`; add, remove → `rows`, with joins renumbered by `cells`; a missing column → `cols`; pixel art's one `p` → `splice`; `alt`, `grid`, `tile` → `head` |
| **anim** | a drawing and its keys table | an edit replaces the keys table (`splice`) |
| **cal** | `li` blocks as events | an event → `splice` of its `li`; zone, color names → `head` |
| **calc** | one `p`, a line an expression | a line → `text`; clear → `splice`; mode → `head`. `tidy` is one undoable edit that turns loose text into a tape when the document opens |
| **diagram** | `linesOf` (each `li`: key, words, list) and `edgesOf` | a thing's words → one `text`, plus the edges that name it; a new thing, its line, shape or arrow → `splice`; drags → `placeFamily` (trees), `placeStep` (lanes), `text` (seating, venn); kind → `head`, with a `splice` between lanes and a tree |

---

## 4. The editor: `<to-text>`

`src/kit/text/text.ts` edits a span of text blocks. The model is the truth. The editor reads the DOM back only at
`compositionend`.

| property | meaning |
|---|---|
| `blocks` | the blocks it edits, indexed from the start of its span |
| `shape` | `doc`: any block. `lines`: `li` and `p` only (a slide's words). `line`: one block, and Enter is for the host |
| `noteStart` | how many footnotes come before this span |
| `label`, `placeholder` | the box's accessible name, and the words shown when it is empty |
| `sel` | `{ anchor, focus }`, each `{ block, offset }`. Offsets count characters. An icon, a footnote mark and a `'\n'` count 1 |

| event | when |
|---|---|
| `text-ops` | an edit: `{ ops, sel }`. The host adds its span's start to each `at` |
| `text-select` | the selection moved |
| `text-enter` | Enter in a `line` (`{ shift }`) |
| `text-exit` | Backspace at the very start (not in `doc`), or Delete at a line's end: `{ dir }` |
| `text-selectall` | Mod+A when everything is already selected |
| `text-escape` | Escape with no box open and nothing selected (cancelable) |

`exec(cmd)` runs a command: a mark, a block kind, a list, indent, align, link, footnote, icon or date.

The host applies the ops and hands the new `blocks` back.

There is no `execCommand`, and the only other contenteditable is a hidden box in kit/ui/chrome.ts that holds a phone's
keyboard open.

### `beforeinput` → ops

Every `beforeinput` is prevented and turned into ops, except while composing. `getTargetRanges()` gives a delete's range,
with the model selection as the fallback.

| inputType | op(s) |
|---|---|
| `insertText`, `insertReplacementText` (autocorrect) | delete the selection, then insert with the marks in force. In `doc`, a space after `-`, `*`, `1.`, `#`… or `>` at a `p`'s start changes the block's kind, as a second step so that undo gives the marker back. `"` and `'` become curly |
| `insertParagraph` | `splitBlock`. At the end of an item with children, the new item is their first. At the start of words that are not an item, an empty `p` goes in above. In a `line`: `text-enter` |
| `insertLineBreak` | `'\n'` in a `p`, `li` or `quote`. A heading splits. In a `line`: `text-enter` with `shift` |
| `deleteContentBackward`, `deleteContentForward` | one character or atomic run. At a block's start: an empty `li` with children goes and they move out a level; another `li` moves out a level, then becomes a `p`; other blocks join. An empty block on either side is removed, so words keep their kind. Beside an embedded document, removes it |
| other deletes (word, line, cut, drag) | a `text` delete over the target range |
| `insertFromPaste`, `insertFromDrop` | the paste steps below |
| `formatBold`, `formatItalic`… (Safari's Mod+B) and list, indent and align types | `exec` of the matching command |
| composition types | not prevented (IME, below) |
| `historyUndo`, `historyRedo` | prevented. The editor fires `docundo` or `docredo` |
| anything else | prevented and ignored |

### The words as the format keeps them

`settle` (textops.ts) runs on every edit's ops before `text-ops` fires. It makes each block they touch `sayableRuns` of
itself (§2, point 5). So a server that keeps the text and applies the same ops holds the same words.

- A `text` op that would leave a mark on a space at its edge is widened to cover the marks it drops. One that then changes
  nothing (Bold over spaces) is dropped.
- A space typed after a bold word is plain, but Bold stays in force at the caret (`Held`). A bold word typed next takes the
  space into the bold in the same op (`**a b**`). Moving the caret away drops the held marks. A link is not held.
- A selection's marks are those of its words. The spaces at its edges do not count.
- A paste is settled with the words around it.
- **A heading is one line.** Lines joined, pasted or typed into it leave it the first line, and the rest become a paragraph
  or keep their own kind, in the same edit. Each op by itself must leave a document its text can say, because a server may
  read the text between ops.
- Another person's ops, an undo and a redo are applied as they come and then settled (kit/core/element.ts
  `sayableAfter`), because a transformed op can leave a mark on a space.

### Rendering

Blocks are keyed by object identity. A changed block is drawn again whole, and the others are left alone. A list is `li`
elements side by side, with the depth in `--d`. The editor draws its own bullets and numbers. Icons and footnote marks are
`contenteditable=false`. After a render, the model selection is written to the DOM. `selectionchange` maps it back and
fires `text-select`.

### IME and composition

While composing, the browser edits the DOM and nothing is rendered. The host must not redraw the block. At
`compositionend` the editor reads that one block back (`domToRuns`) and emits one `text` op for the difference. Android
Chrome sends `deleteContentBackward` with `isComposing`, which counts as composing. Safari's `insertReplacementText` comes
outside composition and is a plain replace.

### Paste, copy, cut

Copy writes two forms:

- `text/plain`: the words as a person reads them (`plainOf`), with no Markdown marks. A table's cells are separated by
  tabs.
- `text/html`: the words with their marks, a `generator` meta that names Tiny Little Office, and a `tlo` meta with the
  exact TLO. So a paste back into the editor is exact.

A paste takes the first of these that fits:

1. our own HTML: the TLO it carries
2. a Tiny Little Office link alone: that document, as a fence
3. a web address alone, in `doc`: a `p` of the address
4. other HTML: `htmlToBlocks` (`src/kit/text/clipboard.ts`)
5. plain text with a newline, in `doc`: parsed as TLO, so Markdown becomes headings, lists and tables
6. plain text: a `text` op

In `lines`, only `li` and `p` are kept. In a `line`, runs are joined with spaces.

### Undo and redo

`kit/text/history.ts` keeps a log of ops (§6, decision 2). Each entry has the ops, their inverse, and the selection before
and after. Letters typed within 700 ms are one entry. A composition is one op.

### Atomic runs and blocks

Backspace or Delete beside an icon, a footnote mark or a card removes it. Click, Enter or Space on a footnote mark fires
`text-note` so the host can open the note. `<to-notes>` (kit/draw/notes.ts) draws the notes at the foot, each a
`line`-shaped `<to-text>`. An edit there is one `text` op that replaces the mark's run.

### Phones (iOS Safari)

- The editable's font size is at least 16px, or Safari zooms in on focus.
- Every `focus()` uses `preventScroll: true`. The caret is brought into view by kit/ui/scroll.ts (§7).
- The selection is restored in a `requestAnimationFrame` after render, because Safari drops one set during a DOM change.
- `pointerdown` on a toolbar button is prevented, so the keyboard stays up.

### Rows chosen whole: `src/kit/text/rows.ts`

Apps with rows (outline items, trip stops, Gantt tasks, the deck's rail, the calculator's lines) choose rows with one Lit
`ReactiveController`, `Rows`. It handles the keys, the handle, the drag, the clipboard and the context bar
(docs/editing.md §3, §6). The host gives it the rows on screen and the operations on a span. The file's header lists the
options.

- `move`, `shift` and `duplicate` return the range to keep chosen, by the ids after the edit, or null.
- The controller listens on the host for keys and pointers. On the document it takes copy, cut and paste only while a range
  is chosen and the focus is in the host or nowhere.
- Undo is the host's. Outline stores the range or caret as the entry's `mark` and restores it in `undone()`.

---

## 5. The formula engine over a table block

```ts
// src/doc/table.ts
export interface Table {
  cols: Column[];
  rows: string[][];           // each `cols.length` wide
  lock: Range[];              // from `lock:` (head or attribute)
  chart: '' | 'bar' | 'line' | 'pie' | 'sankey';
  above?: true;               // `chart-at: top`: the chart is drawn above the table
}
export function tableAt(doc: Doc, at: number): Table | null;
export function withTable(doc: Doc, at: number, t: Table): Op[];

export const firstTable = (doc: Doc): number;
// Cells: refToRC, rcToRef, rangeOf, rangeRef, mapRefs, refText, shiftFormula, copyCells, pasteCells,
// clearCells, fillCells, seriesOf, sortRows, usedSize, nameKey, namedCells, ROWS, MAX_COLS
// Locks: lockedRanges, isLocked, withLock, remapLock

// src/doc/formula.ts
export type CellValue = number | string | null;
export interface Evaluated { values: CellValue[][]; named: Map<string, [number, number]> }
export function evaluateTable(t: Table, today = todaySerial()): Evaluated;
export function evaluate(doc: Doc, at = firstTable(doc), today = todaySerial()): Evaluated | null;
export function footRow(t: Table, sorting = false): number;
// FUNCTIONS, COLUMN_TYPES, isError, parseLiteral, formatValue, formatCell, dateToSerial, serialToIso, todaySerial
```

- `tableAt` takes the lock and chart from the table's attributes. If it has none and is the document's first table, it
  takes them from the head. `withTable` writes them back where they were.
- A sheet has at most 26 columns (`MAX_COLS`), and a reference may name at most row 1000 (`ROWS`).
- `evaluate` works on any table block, so a table in a text or on a slide computes in place.
- A chain of formulas may be as long as the sheet, in any direction. `evaluateTable` bounds how much waits on the call
  stack, so the result does not depend on the browser. A cycle is `#CIRC`.

**Typed values.** A cell is a number, an amount or a date only where it can be read one way. Anything else stays words, and
a sum passes over it.

- Commas are read between thousands: `1,200`. `0,125` is words.
- A money cell takes a currency's symbol or code before the amount, after it or both. Brackets are a minus: `(500)` is
  -500. `12k`, `$1.5M` and `Q1` are words. A code may be in lower case unless it is a word: `5 eur` is 5, `all 5` is words.
- `1.200,50 €`, `1.200.000 €` and `12,50 €` are read as written in Europe. `1.200 €` could be 1200 or 1.2, so it is words.
- A date is `2027-03-01`, `3/1/2027` or `today`. The day comes first where the first number is over 12: `25/12/2026`. A day
  that does not exist, such as `2027-02-31`, is words.

**Words that look like something else.** A cell that starts with `=` is a formula. A cell that reads as a number, a date or
a percentage in its column is one. To keep such a cell as words, write an apostrophe before it, as in Excel and Sheets:
`'=SUM(1)`, `'007`, `'2027-03-01`.

- The apostrophe is not part of the words. It is read as a marker only where what follows would read as something else, so
  `'Tis` stays `'Tis`.
- A cell in a `rich` column is inline Markdown. There `007` is always words, and only `=` at the start needs an escape,
  written `\=`.
- A program writes words into a cell with `asWords(words, type)`.
- The sheet shows the words, and shows the apostrophe while the cell is edited.

**References.** Filling, copying, pasting or sorting a formula moves its references with it. A `$` holds the part after
it: `$A1`, `A$1`, `$A$1`. Inserting, deleting or moving rows and columns updates every reference, with or without a `$`.
All of this goes through `mapRefs`, which leaves quoted words alone. A range that ends at row 1000 or column Z still ends
there after rows or columns are inserted or deleted.

**Joining, comparing and looking up.**

- `&` joins words. It binds looser than `+` and tighter than a comparison.
- Words compare without regard to case.
- Words that write a number, such as `6%` or `$1,200` in a text column, count as that number in arithmetic. A range skips
  them, so `SUM` does too.
- `SUMIF` and `COUNTIF` read the value they look for as a cell of the tested column: `">=2027-03-01"`, `"50%"`, `"1,000"`,
  `"x"` in a checkbox column. A plain number is itself, so `">0.5"` in a percent column is over 50%.
- `ROUND` rounds a half away from zero, by the number as written in tens: `ROUND(1.005, 2)` is 1.01. `ROUNDUP` and
  `ROUNDDOWN` read it to 15 digits too.
- In `SUM`, `AVG`, `COUNT` and the like, a cell named alone counts as a range of one cell: `AVG(A1, A2)` passes over an
  empty `A2`. In `AND` and `OR` an empty cell named alone is false, so that a box without a tick is.
- A function given more arguments than it takes is `#VALUE`.
- `XLOOKUP(what, look in, give back, if none, near)` and `VLOOKUP(what, range, column, near)` find an exact match by
  default. In Excel, VLOOKUP's default is the nearest; the .xlsx export writes the setting out so Excel agrees.
- `near` is -1 for the nearest below or 1 for the nearest above in XLOOKUP, and `TRUE` for the nearest below in VLOOKUP.
- A lookup that finds nothing gives `#N/A`.

**Total rows.** `footRow(t)` finds where a table's totals begin: the first row with no typed number and a formula that
adds up every row above it, such as `=SUM(B1:B6)` in row 7. The rows below belong to it if they hold no typed number or
are worked out from it (tax, a grand total). If more data follows, there is no total row. Sorting leaves these rows in
place, charts leave them out, and a row inserted just above them is included in their ranges.

**Sorting.** `sortRows` orders rows by the values in a column: numbers, then words, then blanks. It leaves in place the
total rows and also (`footRow(t, true)`) the last rows with a formula that reads other rows of its own column, such as
`=B1+B2`, because moved, it could read itself. Charts still draw those rows.

A formula moves with its row, and what it reads in that row moves with it. A column that is one formula copied down over
other rows, such as a balance (`=F1+D2-E2`), stays in place while the other columns sort, so it runs in the new order. Its
first cell may differ, as an opening amount does. For a column that reads itself, that first row is sorted too only if
its formula reads the same cells of its row as the ones below (`=D1-E1`, or both none, as in line numbers). Otherwise it
stays at the top.

---

## 6. The decisions

**Decision 1: runs are the stored model** (§1).

**Decision 2: undo is an op log in the kernel**, not snapshots of the text. Every editor emits ops, and `History` keeps
`{ ops, inverse, sel }`. The title and the other head fields are `head` ops. So `invert` must be exact, and property tests
check it (§8).

**Decision 3: there are no page sections.** No app draws arbitrary HTML, CSS or script from a link. Such a page would be
served from tinylittleoffice.com, where it could imitate any other site, and a sandbox does not prevent that. A document
never runs code. The Display Link shows every app's pages as pictures.

Three smaller ones:

- An invoice is a Write template. Its fields are head keys, and its lines are a table with an `Amount:money` column of
  formulas.
- Mortgages, savings and other money sums are Sheet templates, not calculator modes. A table's `{big=Payment}` attribute
  draws the headline figure large above it.
- The corpus (test/doc/corpus.test.ts) decides whether the format changed: every template, every example in docs/tlo.md and
  the skill, and older apps' examples. It is never rewritten to match the code.

---

## 7. The shell, the chrome and the column

`<to-shell>` (kit/core/shell.ts) keeps the route, the document, the link (§3), the library entry, the title and the mounted
editor. The elements around it take properties and answer with events:

| element | file | what it is |
|---|---|---|
| `<to-chrome>` | kit/ui/chrome.ts | the header, the menu button, the banners, the column and the bar's place |
| `<to-share>` | kit/ui/share-dialog.ts | the Share dialog: the link, the short link, posting, the QR code, the embed code |
| `<to-privacy>` | kit/ui/privacy-dialog.ts | the password, the unlock dialog, the lock beside the title, the Privacy dialog |
| `<to-drawer>` | kit/ui/drawer.ts | the menu (docs/editing.md §1) |
| `<to-find>`, `<to-toast>` | kit/ui/ | find in the document, and short messages |

**The page is the visible window, and the column scrolls.** On screen, `html` and `body` do not scroll. `<to-chrome>` is as
tall as `visualViewport.height`, and puts the window back to its top if iOS moves it (`pinWindow`). Inside it are the
header, the banners and `.to-column`. `.to-main` in the column scrolls the document. `--to-col-h` is the column's height,
for anything that fills it (a canvas, a map).

This is because Safari on iOS shortens only the visible window for the keyboard, not the page. A bar placed against the
page has to be measured into position after late events. The cost is that Safari's toolbar does not collapse as the words
scroll.

**The bar.** The app draws its bar as the editor's first child. The stylesheet places it in `.to-column.barred`: at the top
on a wide screen, and at the bottom under a coarse pointer, where it sits above the keyboard as one scrolling row. The
column keeps `--to-bar-h` of room for it.

**Editing on a phone.** Under a coarse pointer, while a box has the focus, `<to-chrome>` has `editing`: the header is
hidden, and only the menu and Share buttons float at the top. The header returns when the focus leaves the box. Moving to
the bar, a menu or a dialog does not count as leaving. The menu button and the drawer are at the inline end on every
screen, because the words begin at the inline start, and on an iPhone the left edge is Safari's back swipe.

**Scrolling.** Use kit/ui/scroll.ts for all of it. `test/scroll.test.ts` fails on any other module that reads
`window.scrollY` or scrolls the window.

- `scrollerOf(el)`: the nearest box that scrolls, else the column
- `reveal(el, opts)`: brings an element into view
- `revealCaret`: keeps the caret in view after an edit, a focus change or a keyboard
- `room()`: the part of the column a menu, bar or list may use

---

## 8. The grammar, written once, and the properties fuzzed from it

`test/doc/tlo-grammar.ts` holds TLO's grammar as EBNF (`TLO_EBNF`, ISO 14977). It documents the parser and is not shipped.
The parser is not generated from it. If the two disagree, a property fails, and "Grammar the kernel must preserve" (§2)
decides which is wrong.

fast-check generators come from it, weighted to hard cases (marks at a block's edges, empty cells, deep items,
right-to-left words):

- `textOf(rule)` makes texts from the EBNF.
- `arbitraryDoc()` makes documents the format can say. `sayableLine` and `sayableDoc` list what it cannot.
  `arbitraryDoc(n, true)` also puts marks on spaces at a run's ends, as an editor might.
- `arbitraryOp(doc)` and `arbitraryEdits()` make ops that apply.

Each property runs 200 cases, or 2,000 under `npm run fuzz`, and a failure prints the shrunk case.

| property | where |
|---|---|
| any text the grammar makes is read, and writing it is stable: `write(parse(write(parse(x)))) === write(parse(x))` | test/doc/properties.test.ts |
| a loose text and its canonical writing read alike | " |
| `write(parse(x)) === x` for canonical text, and `parse(write(d))` is `d` for every document the format can say | " |
| a document with marks at its words' edges reads back as `sayableRuns` gives it | " |
| every op, then its inverse, gives the document back, and so does a run of ops with `invertAll`. Untouched blocks keep their identity | " |
| `pages()` never throws, never gives no pages, and holds every block but the breaks in order | " |
| formulas: addition and multiplication commute, sums associate within 1e-9, a cell that reaches a cycle is `#CIRC` | " |
| any words written by `asWords` read back as words in any column | " |
| `decodeDoc(encodeDoc(x)) === x`, and the encoding is never longer than the raw text | " |
| after any editor edit through `settle`, the document is what its text reads back as, and the inverse undoes it | test/textops.test.ts |
| a document pasted as HTML can be written and read back, and pasting it again changes nothing | test/browser/paste-properties.test.ts |

`npm run dictionary` (scripts/dictionary.ts) trains a compression dictionary on the corpus and compares every template's
link with it and without it. Adopt a new one only if no template's link is longer and the largest is at least 5% shorter. A
new dictionary needs its own flag letter, so links made with the old one still open.

## 9. Random walks over the chrome

`test/browser/walks.test.ts` performs random steps on the real page with fast-check's model-based testing. The steps are in
`test/walks-model.ts`: registry commands, keys, typed words, taps, scrolling, opening menus and dialogs, a pinch, a phone's
keyboard, and another app and back. A command joins the walks when it is registered. After every step these must hold:

| rule | what holds |
|---|---|
| focus | the focus is inside what is open, else in the document or the chrome, and never under `aria-hidden` |
| back | after Escape or a tap on a dialog's backdrop, the focus is back where it was, or on what opened the dialog |
| modal | at most one modal `<dialog>` is open |
| window | `window.scrollY` is 0, and the chrome around the column does not scroll |
| link | the address, flushed, is the document the shell holds |
| bar | the app's bar is one row inside the visible window |
| overflow | nothing runs off the screen sideways |
| names | everything open has an accessible name |
| keystroke | a typed letter costs under 12 ms, as in perf.test.ts |
| errors | nothing throws |

There is one test for each family of apps (text, grid, canvas, lists), at 390×844 with a coarse pointer and at 1440×900. The
default suite walks 16 steps from fixed seeds. `npm run walks` walks 200 steps, twice a test, from fresh seeds, in about
five minutes. A failure prints the shortest failing steps, with a seed, a path and a replay path for `VITE_WALK_SEED`,
`VITE_WALK_PATH` and `VITE_WALK_REPLAY`. Known failures are in `test/walks-known.ts`, each with its reason and replay.

## 10. The text layer

Every document has a text layer: what it says, in reading order, as a small tree of nodes. The pages are a picture of it.
Without it, a screen reader would read a Display Link's page as one label.

- **From blocks** (`src/doc/text.ts`). `textOf(doc)` makes headings (h1 to h4), paragraphs, quotes, nested lists with task
  states, tables as the values a reader sees, fences as written, embedded documents (read by their app), footnotes at the
  end, and a break for each `hr`. Icons are left out. write, outline, deck, sheet and calc need no more code.
- **From an app** (`AppDef.text`). The spatial apps make the same nodes themselves: diagram (things, then connections), cal
  (days with their events), trip (stops with their notes), draw and anim (the alt text, or a description of the shapes).
  `textLayer(def, doc)` in `kit/text/text-layer.ts` chooses.
- **Drawn** (`kit/text/text-view.ts`) as plain HTML. The Display Link puts it first, visually hidden, with the pages after
  it `aria-hidden`. The Text button shows it in place of the pages and adds `&text` to the address.
- **Elsewhere.** The `.html` export carries it. `textMarkdown(nodes)` writes it as Markdown for the API's `text(link)` and
  `markdown(app, text)` and for `tinyoffice read --text`. `measure` counts its words and headings.

---

## 11. The kit's six folders

`src/kit/` is what every app shares. It has six folders and no files beside them.

- [core/](../src/kit/core/): the contract between an app and the shell, and the link. The app definition and registry, the
  shell, commands and keys, strings, the store, the route, the codec, the host interface, mounting an editor on another
  page, and `toast()`.
- [ui/](../src/kit/ui/): the elements around a document: the chrome, menus, dialogs, the drawer, find, home, Insert, the
  toast, the size and the theme.
- [text/](../src/kit/text/): `<to-text>`, its operations, the clipboard, history, rows and columns, the diff, tracked
  changes, and the text layer.
- [draw/](../src/kit/draw/): pages and what is drawn on them: charts, icons and emoji, QR codes, the mark, a preview card's
  picture, motion and steps.
- [file/](../src/kit/file/): files in and out: every export, zip, XLSX, CSV, ICS, and opening a dropped file.
- [share/](../src/kit/share/): the one file that encrypts (box.ts), short links, preview cards, passwords, privacy, the
  library of kept documents, journals, and the site kept for offline.

Put a new file in the folder whose line fits it. If none fits, reconsider the design before adding a folder. Every import
names its file (`'../../kit/draw/draw.ts'`). There is no barrel `index.ts` and no path alias, so the build can leave out
what nothing imports. A document the kit carries sits beside the file that uses it and is imported as text
(`kit/ui/manual.tlo`). `test/lints.test.ts` checks all of this.

---

## 12. Shared editing: operations in one order

Several people can edit one document at once. `src/doc/sync.ts` is the kernel's part: operational transformation, with a
server that puts every op in one order.

1. A client sends an op with the version it was made against (`Edit`: id, author, base, op).
2. The server transforms it over every op appended since, appends it with the next `seq` (`Ordered`), and tells every
   client.
3. A client moves its pending ops over each op it is told of (`rebase(pending, over)`).
4. Every replica applies the server's order (`applyEdits(snapshot, edits)`), so all have one document.

This needs one property, **TP1**: for ops a and b made against one document, a then `transform(b, a, 'right')` equals b then
`transform(a, b, 'left')`.

The site itself uses none of this. Its editors support it for pages built on the library (docs/library.md;
`applyRemote` in kit/core/element.ts carries undo over other people's ops).

**The cases.** The header of sync.ts gives the rule for each pair of ops. In general:

- `side` is an op's place in the order. Where two ops set one thing, the later wins. Where both insert at one place, the
  earlier's comes first.
- `transform` returns null when the other op removed what this one acts on.
- An op follows its block, row or column when the other op moves it.
- Of two replaced ranges that overlap, the later replaces the earlier's words only if it covered the earlier's whole range.
  Otherwise both sets of words stay, side by side.
- A forced write to a cell, which an undo is, wins over an unforced one.

**Two differences.** Two orders of one pair can still differ in two ways, which no op can repair:

- The head's keys are in the order each replica set them.
- A range in a formula or a lock can end at a different row or column. This happens when one op removes the rows it ends
  in, and the other inserts rows at their edge. With one row removed and one inserted, `=SUM(A1:A3)` becomes `A1:A3` in one
  order and `A1:A2` in the other.

**The rules.** So the server and its clients keep four rules:

1. **Crossing spans are refused.** A splice that crosses the edge of a moved span, or that a moved span lands inside,
   cannot be combined with the move. Nor can two moves whose spans partly overlap, or that each land inside the other.
   `transform` throws `Conflict`. The server refuses the later op. Its author's client takes the server's document and
   drops its pending ops. A client that meets the throw while rebasing does the same.
2. **A table keeps its columns.** Two ops can together remove every column, or push a table past column Z. The second then
   throws when applied, and the server refuses it.
3. **No lock in the head.** A lock in the head belongs to the first table, and an op does not know which table is first. So
   a lock set while rows are inserted differs between orders. A shared document keeps its lock in the table's attributes
   (`{lock=…}`), and the server must refuse an op on the head's `lock`. The kernel does not check this. The Spreadsheet
   still writes a lock to the head when its first table has none of its own, so locking cells in a shared sheet is refused.
4. **The server's order is the document.** A client keeps the server's document and shows it with its pending ops applied.
   An editor may instead apply the server's op, transformed, to what it shows. That gives the same document except for the
   two differences above, and there the recomputed document is right.

**What people can lose.**

- Words typed into a block that someone else replaces at the same moment. Splitting a paragraph, joining it or making it a
  heading replaces the block.
- The later author's unconfirmed edits, when a move crosses someone's deletion.
- Another person's edit to a table, when someone undoes a change to its rows or columns. That undo puts the old table back.

**The properties** (test/doc/sync.test.ts; 200 cases each, 2,000 under `npm run fuzz`):

| property | how |
|---|---|
| TP1 for every pair of splices and moves on five blocks, of text ops on one block, and of table ops on a 3×3 table with formulas, with and without a lock. The two differences are allowed only as described | enumerated |
| TP1 for any two ops on any document the grammar makes, half of them near each other | fuzzed |
| a crossing is found by both transforms or neither, and only where no op on each side can combine the two | both |
| every transformed op fits the document it applies to, and is null only where the other op removed what it acts on | both |
| two to four clients and a server, interleaved at random with undos, all end with the server's document | fuzzed |
| an op undone under later ops gives back exactly what it changed, where nothing later touched it | fuzzed |

**A journal needs less.** The backends (backends/README.md) keep a shared document as a journal. The server cannot read the
ops, so it never transforms them. It appends an entry only at the next seq, so every entry was made against the whole order
before it.

- An author whose entry is stale carries its pending ops over the newer entries (`cross`) and sends them again.
- If that throws, or the ops no longer apply, the author takes the journal's document again.
- Rule 3 is not needed, because nobody transforms an op except its author.
- Every replica skips an entry whose ops do not apply, or that leaves a document its text would not read back
  (`checkOp`, `keptDoc`). They all skip the same ones, so they stay the same (src/kit/share/multiparty.ts;
  test/journal.test.ts).
