# TLO: the document format

Every Tiny Little Office document is one text in TLO, which is Markdown with a few additions. A link holds this text,
compressed (`#/b2/<app>/<payload>` while version 2 is a beta; `#/v1/…` links still open). A `.tlo` file is this text. A
language model writes TLO as it writes any Markdown, and this page is its reference. A person never needs to type it: the
editors write it.

One reader and one writer serve every app: `parse` and `write` in `src/doc/tlo.ts`. `src/doc/README.md` and
`docs/kernel.md` describe the code.

## The rules every app keeps

1. **The text is stable.** For every canonical text `x`, `write(parse(x)) === x`, byte for byte. `test/doc/corpus.test.ts`
   checks it.
2. **Markdown's own forms first.** Headings, paragraphs, lists, task lists, tables, quotes and rules mean what they mean
   in Markdown.
3. **Records go in tables.** Many things of one shape (stops, shapes, invoice lines) are the rows of a table. The header
   row names the columns and gives a type where it matters: `Price:money`.
4. **Settings go in the head.** Anything the document has once (a title, a currency, a theme) is a `key: value` line in
   the head.
5. **Read leniently, write canonically.** Loose Markdown is read: other bullet marks, tables with outer pipes,
   `Price: money`, reference footnotes. The writer writes one form.
6. **Words are inline Markdown**, described next.

## Words are inline Markdown

| Written | Is |
| --- | --- |
| `**bold**`, `*italic*`, `++underline++`, `~~strike~~`, `==highlight==` | a mark |
| `` `code` `` | code, its words verbatim |
| `:icon-name:` | an icon |
| `[words](address)` | a link |
| `^[a footnote]` | a footnote |
| `\` | escapes the next character |

- **Emoji.** A chat shortcode (`:raising_hand:`, `:tada:`; src/doc/shortcodes.ts) is read as the emoji and written as the
  emoji. A `:name:` that is neither an icon nor an emoji stays words, and the lint reports it (kind `icon`).
- **Escapes.** Words that look like syntax are written so they read back as the same words. The writer escapes as little
  as it can: first only `\` itself, and every mark only if the words would otherwise read differently. A line that would
  open a block (`# `, `- `, `1. `, `> `, `|`, `~ `, a fence, a rule, `![`, `{`) gets a `\` in front. So does a `#` at the
  end of a heading, and words that look like attributes (`{#id}`).
- **Spaces.** Every space is kept. One at the start or end of a line is written as `\` and a space. An empty line inside a
  block is a line with one `\`.
- **Marks and spaces.** A mark has no space at its ends: `**a** b`, not `**a **`, which is plain words. A space between
  marked words can be marked: `**a b**`.
- **Addresses.** An address may contain one pair of parentheses (`…/Grand_Concourse_(Bronx)`). A lone one is written
  `%28` or `%29`.

## The model

A document is a head and a list of blocks. There are eight kinds:

| Kind | Written | Notes |
| --- | --- | --- |
| `h` | `# Words` … `###### Words` | Level 1 to 6. |
| `p` | a paragraph | A line break in the text is a line break in the paragraph. An empty paragraph is `<br>`. |
| `li` | `- words`, `1. words`, `- [ ] words`, `- [x] words` | Nested by two spaces. |
| `quote` | `> words` | A note: a speaker's note, a page's aside. |
| `hr` | `---` | A break: the next slide, page or card. `--- {.rule}` is a horizontal rule, which breaks nothing (the Word Processor's). |
| `table` | `Name | Price:money` / `--- | ---` / rows | Cells are raw strings. A formula starts with `=`. An apostrophe keeps a cell as words (`'=SUM(1)`, `'007`). Written without outer pipes. |
| `fence` | ```` ```<lang> ```` … ```` ``` ```` | When `lang` names an app, the body is another document's whole TLO text. Otherwise it is text kept as written. |
| `edge` | `~ A -> B: label` | Connects two things by their words or `#id`: `->`, `<-`, `<->`, `--`. |

Any block may end with attributes: `{#id .class key=value}`, classes before values.

Nothing in a document is fetched from another site, except a trip's map. A web address or link alone on a line is a
paragraph. Markdown's picture line, `![alt](address)`, reads as the word `!` and a link.

A page built on the library may keep pictures itself. Such a picture is a fence named `image`. Its body is the host's own
reference, never a web address or a data URL:

````
```image {alt="The table of records on the stoop" w=640 h=480}
asset:7f3a9c
```
````

The site keeps no pictures, so it draws a card with the words and fetches nothing. A page that keeps them draws the
picture from its own address (docs/library.md, "Images, where the host keeps them"). Other attributes (`class=thumb`)
belong to the host and are kept as written.

### Column types

`text`, `number`, `money`, `percent`, `date`, `time`, `check`, `url`, `rich` (inline Markdown), `long`, `icon`, `name`
(each cell names the cell to its right, for formulas), `option` (one of the words already in the column).

A money column may name its currency, as a symbol of up to three characters or an ISO 4217 code: `Price:money(€)`,
`Price:money(EUR)`. Without one, the Word Processor uses the head's `currency:`, and otherwise it is dollars.

### The head

```
---
title: The document's name
---
```

The keys every app uses are `title`, `by` and `created`, and `app` in a `.tlo` file. A sheet's `lock:` and `chart:` are in
the head. Any other table's are in the table's attributes.

### Fences the kit knows

- **An app's id** (```` ```sheet ````, ```` ```draw ````, ```` ```trip ````): another document, drawn small where it sits.
  Under an outline item it gives its depth: ```` ```sheet {depth=2} ````.
- ```` ```qr ````: a QR code. Empty, it is the code of this document's own link. With an address in it, it is that
  address's code.
- ```` ```locked ````: a document locked with a password. The body is its link's fragment, `#/b2/write/e…` (or v1's
  `#/v1/write/E…`). It is drawn as a card that shows only its app, until its password is given in an editor.

## The document as JSON

A program can use JSON in place of the text. It holds the same head and list of blocks.

| | Text to JSON | JSON to text |
| --- | --- | --- |
| The API | `toJson(text)`, `read(url).json` | `fromJson(json)` |
| The command line | `tinyoffice json <link>` | `tinyoffice link <app> --json doc.json` |
| The site | Download → Data (JSON) | drop the file on the page |

For every document, `fromJson(toJson(x)) === write(parse(x))`, byte for byte. A downloaded file has `app` in its head, as
a `.tlo` file does.

The schema is [`packages/doc/schema/tlo.schema.json`](../packages/doc/schema/tlo.schema.json) (JSON Schema 2020-12),
written from `src/doc/model.ts` by `npm run schema`. Keys come in the order the types name them, `k` first. The head's and
attributes' keys keep the document's order. A document that does not fit is refused, with the place:
`blocks[0].runs[0].t is missing`.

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

**write** (Word Processor): rich text.

- `# Words {.title}` is the title. `#`, `##` and `###` are headings. `{.center}`, `{.right}` and `{.justify}` align a
  block.
- `---` is a page break and `--- {.rule}` a horizontal rule. The Markdown download writes both as `---`.
- Head: `paper: a4` (without it, Letter for a reader in North America); `look: serif|mono|mixed|inverse|book|news` for
  the type (sans without it).
- Formulas work in any table. An invoice is a text whose fields are head keys (`from`, `to`, `number`, `date`, `due`,
  `tax`, `currency`, `terms`) and whose lines are a table.

**outline** (Outliner): a nested list, the first level its roots.

```
- Launch
  - Product {.from label="sets"}
    - Pricing
  - Marketing

~ Pricing -> Marketing: feeds
```

- An item joins its parent with a plain line, or an arrow: `{.from}`, `{.to}`, `{.both}`, with `label="…"`.
- Headings and paragraphs also read as a tree.
- An item may be a task (`- [ ]`, `- [x]`), and have a due day (`{due=2026-10-20}`) and a status (`{status=DOING}`). The
  head names the statuses with their colors, the done one last: `statuses: TODO=red, DOING=yellow, DONE=green`. Marking a
  task done sets that last status.
- `{.shut}` hides an item's children.

**deck** (Presentation Builder): slides separated by `---`.

- `## :icon-name: Headline {.title}` (or `.two`, `.icon`), then `- ` bullets and `> ` speaker notes. A paragraph `|`
  separates the columns of a `.two` slide. A fence or a table is the slide's document.
- Head: `theme: midnight`; `transition: cut` (`slide`, `zoom`); `color: red`; `qr: no` for no closing QR slide; and
  `format: zine` (`booklet`, `brochure`, `comic`, `poster`, `badges`) for a printed thing, with `sides: 2` and
  `pages: 12`.

**sheet** (Spreadsheet): one table. Its rows are 1, 2, 3 (`=SUM(B1:B3)`), with at most 26 columns (A to Z).

```
---
chart: bar
---
Quarter | Sales:money
--- | ---
Q1 | 120
Q2 | 180
```

`chart:` is `bar`, `line`, `pie` or `sankey` (rows of From | To | Amount). `lock: C1:C6, E7` names the cells a reader
should not change.

**calc** (Calculator): one paragraph, an expression a line. `a = 12` names its answer. `mode: graph` in the head draws
the lines as curves y = f(x).

**draw** (Drawing Tool): a table `Kind | X | Y | W | H | Style | Label`, in units of 8px.

- Kinds: `r o e d h p c n t i l a v w k j`. A join (`k` arrow, `j` line) has the row numbers of its two shapes in X and Y.
  One of them may be -1: that end is free, at the point given by W and H. `Points` and `Rot` columns appear when needed.
  Head: `alt:`.
- Pixel art is `grid: 16` in the head and one paragraph of letters, a line a row: `a` to `h` are the inks and `.` is
  clear. `tile:` in the head makes it a background.

**anim** (Animator): a drawing, plus a table `Shape | Keys`. Shape is a row number of the drawing. Keys are
`frame,dx,dy,depth,size,spin[,effects]`, separated by `; `. Head: `frames`, `fps`, `loop` (`once`, a number, `bounce`).

**diagram** (Diagram Maker): list items and connections. The head's `kind:` says how to draw them:

| `kind:` | Written |
| --- | --- |
| `mind`, `family` | a nested list |
| `org` | `- Name | Role`. A dotted line is an edge: `~ Ben -- Eve: advises` |
| `lanes` | `- Who: what they do`, a step a line (below) |
| `timeline` | `- When: what happened` |
| `venn` | `- Set: thing, thing` and `- A & B: thing` |
| `seating` | `- Table: Ann, Bob` |
| `net` | edges, and `- name` for a thing on its own |

- **Lanes.** The steps at the margin run in order. Steps indented under one are its branches, and each branch rejoins at
  the next step at the margin, unless its own edge goes to a later step. An edge back to an earlier step is a loop, and
  the flow still goes on. A step reached only by `<->` edges, with no branch, is a look-up beside the flow. `- Desk:`
  alone names a lane. Lanes are drawn in the order they are first named. If two steps have the same words, an edge names
  one as `Who: words`. A tree made from lanes keeps their order in its head: `lanes: Desk, Lab`.
- **Lines.** In a tree and in `lanes`, an item's line to the one above takes `{.from}`, `{.to}`, `{.both}` and
  `{label=Yes}`, as in the Outliner.
- **Shapes.** In a tree, `lanes` and `net`, an item's class gives its shape: `{.rectangle}`, `{.rounded}`, `{.ellipse}`,
  `{.diamond}`, `{.hexagon}`, `{.parallelogram}`, `{.cylinder}`, `{.note}`. Without one, `lanes` draws the start and end
  round, a step ending in `?` as a hexagon, and any other as a box.
- **Separators in names.** A backslash keeps `,`, `:`, `|` or `&` as part of a name. It is part of the item's words, so
  the text doubles it: `- Top table: Smith\\, Jones, Ann` is two guests. An edge names things by their plain words. A name
  that holds an arrow or `: ` is matched whole against the things there are.

**cal** (Calendar): an item is an event.

- `- 2027-03-01: Launch`, `- 2027-03-01 to 2027-03-03: Offsite`,
  `- 2027-03-10 09:00-10:30: Retro {color=green every=week times=9}` (or `until=2027-06-01`),
  `- 2027-03-10 22:00 to 2027-03-11 01:00: Party`.
- Head: `zone: America/New_York` (without it, times are read in the reader's own zone), and names for the colors
  (`green: Sam`).
- `view: gantt` in the head makes a schedule. An item's depth nests it, `{done=40%}` gives its progress, and `- [x]` marks
  it done.

**trip** (Trip Planner): a table `Place | Lat:number | Lon:number | Note`. Head: `units: km` or `miles` (without it, hours
of driving), and `route: dots` for places that are not a route.

## Opening another app's reading

The Download menu's "Open in" turns a document into another app's: a text as slides, an outline as a mind map, a trip as
a calendar. The conversions are pure functions in `src/apps/<id>/convert.ts`, listed in `docs/exports.md`.
