# TLO: the document format

Every Tiny Little Office document is one text, written in TLO: Markdown, with a few additions. The link holds
this text, compressed (`#/v2/<app>/<payload>`; `#/v1/…`, before 2026-11-28, is read as ever); a `.tlo` file is this text. A language model writes it the way it
writes any Markdown, and this page is its reference. A person never types it: every label, link, card and field
is a form or direct manipulation, and the code writes the text (Paul, 2026-10-09: "I should never, ever, ever edit Markdown as a human. Only as an LLM agent.").

There is one reader and one writer for every app, the kernel's (`src/doc/tlo.ts`, `parse` and `write`; the model
is `src/doc/model.ts`, described in `src/doc/README.md` and `docs/kernel.md`). An app is a view of the kernel's
document; it never parses text of its own.

## The rules every app keeps

1. **The text is stable.** For every canonical text `x`, `write(parse(x)) === x`, byte for byte. The gate is
   `test/doc/corpus.test.ts`, over every template.
2. **Markdown's own forms first.** Headings, paragraphs, lists, task lists, tables, quotes and rules mean what
   Markdown means by them. An addition only where Markdown has nothing.
3. **Records go in tables.** Many things of one shape (stops, shapes, invoice lines, products) are the rows of a
   table; the header row names the columns and gives the type where it matters: `Price:money`.
4. **Settings go in the head.** Anything the document has once (a title, a currency, a time zone, a chart, units,
   a theme) is a `key: value` line in the head.
5. **Read leniently, write canonically.** Markdown as a person or a model loosely writes it is read (other bullet
   marks, a table with outer pipes, `Price: money`, Markdown's reference footnotes); the writer writes one form.
6. **Words are inline Markdown.** `**bold**`, `*italic*`, `++underline++`, `~~strike~~`, `==highlight==`, `` `code` `` (its words verbatim, in a monospace face),
   `:icon-name:`, `[words](address)` and `^[a footnote]`; `\` escapes. The writer escapes as little as reads back.
   An emoji's shortcode as chat writes it (`:raising_hand:`, `:tada:`, `:thumbs_up:`: src/doc/shortcodes.ts, none of
   them an icon's name) is read as the emoji itself, words like any other, and written as the emoji; a `:name:` that
   names neither an icon nor an emoji stays words, and the lint names it (kind `icon`).
   Words that would read as syntax are written so they read back as the same words, whatever runs sit beside them
   (a pasted `**`, `:smile:`, `[a](b)` or `^[` stays words): first with only `\\` doubled, and where that would read
   differently, with every mark escaped: `\*`, `\_`, `` \` ``, `\\`, an `=`, `+` or `~` doubled or at either end
   of the words, a `[` that a link's `](` follows or that nothing closes, a `^` before a `[` or at the end, the `:`
   that opens `:name:`, and `\<u>`. A line that opens like a block (`# `, `- `, `1. `, `> `, `|`, `~ `, a fence, a
   rule, `![`, `{`) gets a `\` in front, on every line of a paragraph and of an item; words that are only
   `{#id}`-like keep that backslash; a heading's words that end in `#` are written `\#`, so they are not its
   closing hashes.
   Every space a person typed is kept: a space at a line's end (or start) is written `\ ` (the last trailing one
   and the first leading one; the spaces between are kept by being between), in a paragraph, a heading, an item,
   a quote's end and a table cell, and a line of a block with nothing on it (a line break at a paragraph's end, or
   two in a row) is a line of one `\`. A reader trims a line's ends up to an escaped space and never past it.
   A mark holds no space at its ends, as in Markdown: `**a** b`, never `**a **` (which is words); the space is
   kept, outside the mark. A space between marked words may be marked with them (`**a b**`).

## The model

A document is a head and a list of blocks. Eight kinds of block:

| Kind | Written | Notes |
| --- | --- | --- |
| `h` | `# Words` … `###### Words` | Level 1 to 6. |
| `p` | a paragraph | A line break inside it is a line of its own in the text. An empty paragraph is `<br>`. |
| `li` | `- words`, `1. words`, `- [ ] words`, `- [x] words` | Nested by two spaces. |
| `quote` | `> words` | A note: a speaker's note, a page's aside. |
| `hr` | `---` | A break: the next slide, page or card. `--- {.rule}` is a horizontal rule, a line that breaks nothing (the Word Processor's). |
| `table` | `Name | Price:money` / `--- | ---` / rows | Cells are raw strings (formulas start with `=`; an apostrophe before words keeps them words, `'=SUM(1)`, `'007`, as in a spreadsheet). Written without outer pipes. |
| `fence` | ```` ```<lang> ```` … ```` ``` ```` | `lang` names an app: another document, its whole TLO text. Else text kept as written. |
| `edge` | `~ A -> B: label` | A connection by the things' words (or `#id`): `->`, `<-`, `<->`, `--`. |

Any block may end with attributes: `{#id .class key=value}` (classes before values). A link is words, wherever
it is: a web address alone on a line, or a link alone on a line, `[The title](https://…)`, is a paragraph like
any other, and Markdown's picture line, `![alt](address)`, reads as the words `!` and a link whose words are
the alt (Paul, 2026-10-11: no picture from the web, ever, and no embeds). Nothing in a document is fetched from another site.
A picture a host keeps, where the host keeps bytes (Paul, 2026-10-19), is a fence named `image`: its words and size
after the language, its body the host's own reference, never a web address or the bytes as a data URL:

````
```image {alt="The table of records on the stoop" w=640 h=480}
asset:7f3a9c
```
````

A page that keeps no pictures, the site above all, draws it as a card saying the picture is not kept here, with its
words, and fetches nothing; a page that keeps them draws it from its own address (docs/library.md, Images, where the
host keeps them). An attribute beyond `alt`, `w` and `h` (`class=thumb`) is the host's, kept as written.
An address may hold one pair of brackets, as Wikipedia's do (`…/Grand_Concourse_(Bronx)`); a lone bracket is
written `%28` or `%29`.

### Column types

`text`, `number`, `money`, `percent`, `date`, `time`, `check`, `url`, `rich` (inline Markdown, written by the
code), `long`, `icon`, `name` (each cell names the cell to its right, for formulas), `option` (one of the words
the column holds).
A money column may name its currency in parentheses, a symbol of up to three characters or an ISO 4217 code:
`Price:money(€)`, `Price:money(EUR)` (a code is shown as the reader's browser writes it); one that names none
is in the head's `currency:` where the app has one (the Word Processor), else in dollars.

### The head

```
---
title: The document's name
---
```

The shell's keys are `title`, `by` and `created` (and `app` in a `.tlo` file). A table's `lock:` and
`chart:` ride on the head for a sheet and on the table's attributes anywhere else.

### Fences the kit knows

- ```` ```sheet ````, ```` ```draw ````, ```` ```trip ```` and every other app id: another document, drawn small
  by its app where it sits. Under an outline item it says its depth: ```` ```sheet {depth=2} ````.
- ```` ```qr ```` with nothing in it: the QR code of this document's own link, drawn afresh as the document
  changes; with an address in it, that address's code (Insert ▾ → QR code of this document).
- ```` ```locked ```` holding a link's fragment, `#/v2/write/e…` (or v1's `#/v1/write/E…`): a document locked with a password, kept sealed. It is
  drawn as a locked card (its app and nothing more can be read) until its password is given in an editor.

## The document as JSON

The kernel's document can go in and out as JSON too, for a program or an agent that would rather hand over
structure than write the text: the same document, a head and a list of blocks, nothing added or renamed. The
API's `toJson(text)` gives it (and `read(url).json`; `tinyoffice json <link>` on the command line) and
`fromJson(json)` gives the canonical TLO text back (`tinyoffice link <app> --json doc.json`), so for every
document `fromJson(toJson(x)) === write(parse(x))`, byte for byte, every space with it. Download → Data (JSON)
saves it as a `.json` file with `app` in its head, as a `.tlo` has, and one dropped on the page opens again.

The contract is the JSON Schema (2020-12) at
[`packages/doc/schema/tlo.schema.json`](../packages/doc/schema/tlo.schema.json), written from the kernel's
types in `src/doc/model.ts` by `scripts/schema.ts` (`npm run schema`; a test fails when it is stale). Its keys
come in the order the types name them, `k` first; a head's and an attribute's keys in the document's own order.
A document that does not fit is refused, naming where: `blocks[0].runs[0].t is missing`.

```json
{
  "head": {
    "title": "Chores"
  },
  "blocks": [
    {
      "k": "li",
      "depth": 0,
      "done": false,
      "runs": [
        {
          "t": "Sweep",
          "b": true
        }
      ]
    }
  ]
}
```

is the text

```
---
title: Chores
---
- [ ] **Sweep**
```

## Each app's shape

The examples are canonical: what the code writes.

**write** (Word Processor): rich text. `# Words {.title}` is the title heading; `#`, `##`, `###` headings; lists
nest by two spaces; `{.center}`, `{.right}`, `{.justify}` align a block; `---` is a page break and `--- {.rule}` a
horizontal rule. The Markdown download writes a rule as `---`, which opened again is a page break; the `.tlo` file
keeps the difference. `paper: a4` in the
head (letter where absent and the reader is in North America); `look: serif|mono|mixed|inverse|book|news` in the
head sets the type (sans where absent). A table is a table block worked out in place by
the formula engine. An invoice is a text whose fields are head keys (`from`, `to`, `number`, `date`, `due`,
`tax`, `currency`, `terms`) and whose lines are a table.

**outline** (Outliner): a nested list, the first level its roots.

```
- Launch
  - Product {.from label="sets"}
    - Pricing
  - Marketing

~ Pricing -> Marketing: feeds
```

An item joins its parent plainly, or `{.from}`, `{.to}`, `{.both}`, with `label="…"`. A text of headings and
paragraphs reads as a tree too. An item may be a task (`- [ ]`, `- [x]`), carry a status of the document's own
set, written once in the head (`statuses: TODO=red, DOING=yellow, DONE=green`, a name and a color each, the last
the done one, which a task's box follows), `{status=DOING}`, and a due day, `{due=2026-10-20}`. An item folded
shut, its family hidden, is `{.shut}`; without it an item is open.

**deck** (Presentation Builder): a slide between each `---`. `## :icon-name: Headline {.title}` (or `.two`,
`.icon`); `- ` bullets; a paragraph `|` between the columns of a `.two` slide; `> ` speaker notes; a fence or a
table is the slide's document; a link in a slide's words, or alone on a line, is a link. Head: `theme: midnight`, `transition: cut`
(`slide`, `zoom`), `color: red`, `qr: no` (no closing QR slide), and `format: zine` (`booklet`, `brochure`,
`comic`, `poster`, `badges`) for a printed thing, with `sides: 2` and `pages: 12`.

**sheet** (Spreadsheet): one table. Its rows are rows 1, 2, 3 (`=SUM(B1:B3)`), at most 26 columns (A to Z).

```
---
chart: bar
---
Quarter | Sales:money
--- | ---
Q1 | 120
Q2 | 180
```

`chart:` is `bar`, `line`, `pie` or `sankey` (rows of From | To | Amount); `lock: C1:C6, E7` the cells a reader is
to leave be.

**calc** (Calculator): a tape, one paragraph, an expression a line (`a = 12` names its answer); `mode: graph` in
the head draws the lines as curves y = f(x).

**graph** (Graph Sketcher): a table `Kind | Points | Style | Label`, a mark a row, every place in the graph's own
numbers: `point` (one or more markers), `line` (straight, or `curve` in its Style), `fill` (the area inside its
points), `text` (its label at its one point) and `fit` (the least-squares line through its points). Points are `x,y`
pairs with spaces between; Style is words in any order (a color, a marker, `small`/`large`, `thin`/`thick`, `curve`,
`dashed`/`dotted`, `->`/`<-`/`<->`, `dots`, `equation`, `above`/`below`/`left`). The head holds the axes: `x:` and
`y:` their titles, `x-range: 0 10` and `y-range:` (absent, they fit the marks in whole ticks), `x-scale: log`,
`x-step:`, `grid: yes`, `axes: origin` or `axes: none`. Points at the same place are one: they move together. A remake
of GraphSketcher (Robin Stewart, 2007; OmniGraphSketcher, The Omni Group; open source under the MIT-style Omni Source
License, 2014).

**draw** (Drawing Tool): a table `Kind | X | Y | W | H | Style | Label` in 8px grid units; a join (`k` arrow, `j`
line) holds the row numbers of the two shapes in X and Y; `Points` and `Rot` columns appear while needed. Kinds:
`r o e d h p c n t i l a v w k j`. Head: `alt:`. Pixel art is `grid: 16` in the head and one paragraph of letters
(a to h the inks, `.` clear), a line a row; `tile:` in the head is a background.

**anim** (Animator): a drawing, plus a table `Shape | Keys` (the shape's row number; keys
`frame,dx,dy,depth,size,spin[,effects]` between `; `). Head: `frames`, `fps`, `loop` (`once`, a number, `bounce`).

**solid** (3D Builder): a table `Shape | At | Size | Turn | Style | Label`, a solid a row: `box`, `sphere`, `cylinder`,
`cone`, `pyramid`, `wedge`, `torus`. At is `x,y,z` of the middle of its bottom, z up; Size its width, depth and
height; Turn degrees about the vertical, or `x,y,z`; Style a color, and `tag` to draw the label over it. The head: `view: 35 25` (round and above),
`perspective: yes`, `floor: no`, `grid:` (the floor's step and the snap), `spin: yes` (it turns when presented). Drawn
without a GPU, a face a path, so it prints and goes on a slide; downloaded as STL and OBJ.

**diagram** (Diagram Maker): list items and connections, the head's `kind:` saying how they are drawn:
`mind` and `family` (a nested list), `org` (`- Name | Role`, a dotted line an edge `~ Ben -- Eve: advises`),
`lanes` (`- Who: what they do`, a step a line: the steps on the margin in order, the steps indented under one its
branches, each rejoining at the next step on the margin, unless an edge of its own goes on to a later step; an edge
back to an earlier step is a loop, and the flow still goes on; any number of lines may come into one step; a line the
flow draws that an edge draws too is drawn once; a step at the far end of `<->` edges alone, with no branch, is a
look-up beside the flow; `- Desk:` alone names a lane, the lanes drawn in the order they are first named, a tree made
from swimlanes keeping that order in its head, `lanes: Desk, Lab`, for when it is swimlanes again; edges join any two
steps, a step named by its words or by `Who: words` where two have the same),
`timeline` (`- When: what happened`), `venn` (`- Set: thing, thing`, and `- A & B: thing`), `seating`
(`- Table: Ann, Bob`; its place cards print eight to a sheet), `net` (edges, and `- name` for a thing on its own).
An item's line to the one above is written as the Outliner writes it, and a tree (`mind`, `org`, `family`) and
`lanes` draw it so: `{.from}` an arrow to it, `{.to}` back, `{.both}`, and `{label=Yes}` its words. Where a kind
draws its things as boxes (the trees, `lanes`, `net`) an item's class gives it Draw's shape: `{.rectangle}`,
`{.rounded}`, `{.ellipse}`, `{.diamond}`, `{.hexagon}`, `{.parallelogram}`, `{.cylinder}`, `{.note}`; without one,
`lanes` draws a step where the flow starts or ends round, a step ending in `?` a hexagon, any other a box. A thing's own words never separate: where one of them would read as a separator the
code writes a backslash before it, `\,` a comma in a thing of a list, `\:` a colon ending a word in a key (or in a
line with none), `\|` a bar that is not a second line, `\&` an ampersand in a set's name, `\\` a backslash before
one of them; the backslash is in the item's words, so the text holds it doubled (`- Top table: Smith\\, Jones, Ann`
is two guests). An unescaped separator still separates. A connection names things by their plain words, and a name
holding an arrow or `: ` (`~ A -- B -> C`) is read against the things there are, a whole name first.

**cal** (Calendar): an item a span. `- 2027-03-01: Launch`, `- 2027-03-01 to 2027-03-03: Offsite`,
`- 2027-03-10 09:00-10:30: Retro {color=green every=week times=9}` (or `until=2027-06-01`),
`- 2027-03-10 22:00 to 2027-03-11 01:00: Party`. Head: `zone: America/New_York` (without one, the times are read in the reader's own zone, so a 17:30 is half past five wherever it is opened), the colors' names
(`green: Sam`), and `view: gantt` for a schedule, where an item's depth nests it under the one above,
`{done=40%}` says how far along it is and `- [x]` that it is done.

**trip** (Trip Planner): a table `Place | Lat:number | Lon:number | Note`. Head: `units: km` or `miles` (hours of
driving where absent), `route: dots` for places that are not a route.

## Opening another app's reading

The Download menu's "Open in" turns a document into another app's (a text as slides, an outline as a mind map, a
trip as a calendar): pure functions in `src/apps/<id>/convert.ts`, listed in `docs/exports.md`.
