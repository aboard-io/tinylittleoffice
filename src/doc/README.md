# The document kernel

The document's model, its text format, and its edits. An app shows a view of a `Doc` and changes it with `Op`s. Import
from `src/doc/index.ts`. `docs/kernel.md` has the design and the reasons.

## The model (`model.ts`)

```ts
Doc = { head: Record<string, string>; blocks: Block[] }
```

There are eight kinds of block:

| Kind | Holds |
| --- | --- |
| `h` | a level, 1–6, and runs |
| `p`, `quote` | runs |
| `li` | runs, `depth`, `ord`, `done` |
| `hr` | nothing. With the class `rule` it is a horizontal rule (`isRule`). Without it, it is a break |
| `table` | typed `cols`, and `rows` of raw strings |
| `fence` | `lang` and `body`. When `lang` names an app, the body is another document (`isInnerDoc`) |
| `edge` | `~ A -> B: label` |

Any block may have `a: { id, cls, kv }`.

A **run** is `{ t, b, i, u, s, h, c, href, ic, fn }`: words with their marks. An icon (`ic`) or a footnote (`fn`, the
note as inline Markdown) is a run with no words and counts as one character. A line break inside a block is `'\n'` in
the words. Marks never cross it.

Table cells are strings. A `rich` column's cells hold inline Markdown, which code writes with `writeInline`.

There is no kind for a picture from the web: `![alt](address)` reads as the word `!` and a link. A picture that a host
page keeps is a fence named `image` whose body is the host's own reference (`image.ts`). `imageRefs` lists every
reference in a document, for a server that deletes unused pictures or checks access.

A sheet document's lock and chart are in the head. Any other table's are in its attributes (`tableAt`, `withTable`).

## The format (`tlo.ts`)

TLO is Markdown with additions (docs/tlo.md). `parse(text)` reads leniently and `write(doc)` writes one canonical form.
These must hold:

- For every canonical text `x`, `write(parse(x)) === x`, byte for byte. `test/doc/corpus.test.ts` checks this over
  `test/doc/corpus`. The corpus is fixed. Add to it by hand, and never rewrite it to match the code.
- For any runs, `parseInline(writeInline(runs))` keeps every letter and mark.
- `writeInline` is idempotent on its own output.
- `sayableRuns` gives the runs a block's text reads back as, for example with no mark on a space at its ends. When every
  block's runs are like that, `parse(write(d))` is `d`.

`writeInline` escapes as little as it can. It writes the words with only backslashes escaped and reads them back. It
escapes every mark only if they read differently. So `5 * 3` stays as written, and the plain words `a *b* c` become
`a \*b\* c`.

## As JSON (`json.ts`)

`docJson(doc)` and `jsonDoc(json)` convert to and from JSON, checked against `packages/doc/schema/tlo.schema.json`
(written from `model.ts` by `scripts/schema.ts`). A document that does not fit throws with the path. `checked(schema,
value, path)` checks a command's arguments the same way. The module holds the schema, so code that needs it imports it
directly, and the kit loads it lazily.

## Edits (`ops.ts`)

There are eight ops: `head`, `splice`, `move`, `text`, `cells`, `rows`, `cols`, `col`.

- `apply(doc, op)` is pure and shares every block it did not touch. The editor redraws only blocks whose identity changed.
- `invert(doc, op)` gives the ops that undo it exactly: `applyAll(apply(d, op), invert(d, op))` deep-equals `d`. Undo is
  a log of `{ ops, inverse }`.
- Formulas and the lock follow rows and columns that move. A locked cell does not change unless the op has `force`.
- An op that cannot apply throws, for example a `text` op on a table or a column past Z. A `cells` rectangle is clipped
  to the table. `putCells` adds the rows it needs first.

Larger edits return `Op[]`: `splitBlock` (Enter), `joinBlocks` (Backspace at a start), `replaceSpan`, and the list edits
`shiftFamily`, `moveFamily`, `placeFamily` and `removeItem`. An item's family is the item and the deeper items after it.
An app that also counts heading levels passes its own `depths`.

## Shared editing (`sync.ts`)

A server puts several people's ops in one order. `transform(a, b, side)` is op `a` as it applies after `b`, or null when
`b` removed what `a` acts on. `rebase(pending, over)` moves a client's pending ops over the server's.
`applyEdits` applies ordered edits to a snapshot. `transform` throws `Conflict` where indexes cannot be mapped, and the
server refuses the op. The rules are in the file's header and docs/kernel.md §12.

## An app is a view

```ts
read(doc: Doc): View            // a pure function from the document to what the app draws
edit(ops: Op[]): void           // this.doc = applyAll(this.doc, ops); this.view = read(this.doc); emit write(this.doc)
```

An app stores nothing for its view and edits only the document. `evaluate(doc, at)` (`formula.ts`) computes any table,
in a sheet, a slide or a text. `notes.ts` numbers footnotes and lists and finds links in plain words.

Tests are in `test/doc/` and run under node (`npm run test:unit`).
