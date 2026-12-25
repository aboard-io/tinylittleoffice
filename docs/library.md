# Tiny Little Office as a library

The npm package `tinylittleoffice` lets a page or a program use the suite's editors and document kernel with documents
it keeps itself. Your page gives an editor its text, hears every change, and saves the text where it likes. Nothing in
an editor reads the page's address or needs the site. Version 2 is for building on, or for
[running yourself](self-host.md): tinylittleoffice.com stays on version 1.

- To start from an app that works, copy [the starter](#the-starter).

- To put an editor on a page, read [Install](#install) to [Read-only](#read-only).
- To let a model read and edit your documents, read [An assistant for your documents](#an-assistant-for-your-documents).
- To use documents on a server, read [On a server](#on-a-server) and [Commands for a program](#commands-for-a-program).
- For links, files and the command line, read the [package's README](../packages/doc/README.md).

Documents are text in TLO, a form of Markdown ([tlo.md](tlo.md)).

## What is in the package

| import | what it is | runs in |
|---|---|---|
| `tinylittleoffice` | the API: tools for a model, links, files, lint, templates | Node, a page |
| `tinylittleoffice/doc` | the kernel: parse, write, edit, undo, transform and track documents | Node, a Worker, a page |
| `tinylittleoffice/editors` | every app's editor, `mount`, the kit, and page settings (theme, size, language) | a page |
| `tinylittleoffice/editors.css` | the editors' stylesheet | a page |
| `tinylittleoffice/kit` | the same file as `/editors`, typed for someone writing an app | a page |
| `tinylittleoffice/board`, `/board.css` | the Board, an app the site does not have | a page |
| `tinylittleoffice/board/model` | the Board's model without its editor | Node, a Worker, a page |
| `tinylittleoffice/commands` | the command registry, for APIs and assistants' tools | Node, a Worker, a page |

The package has no dependencies. `/doc` and `/commands` are single files that use no DOM. `/editors` holds Lit and every
app; it fetches templates, languages other than English and the trip's map from `dist/editors/` when they are needed.

## Install

```sh
npm install tinylittleoffice
```

You need Node 24, or a bundler for a page. The library entry points came with version 2; version 1 has only the API and
the command line. To use a version that is not on npm, build it from a checkout and install the file `npm pack` writes:

```sh
npm ci && npm run build:cli && npm run build:lib && npm pack ./packages/doc
```

**TypeScript.** Every entry point is typed. Set `skipLibCheck: true`, because the editors' declarations name Lit's and
Lucide's types, which are bundled and not installed. If you write an app of your own, also install `lit` at 3.3.3 as a
development dependency, for its types.

**Without a bundler.** Serve the package's `dist/` folder and import `editors.js` from it.

**Fonts.** The stylesheet loads IBM Plex from `./fonts/`. A bundler copies the files. Without one, serve `dist/fonts/`
beside `editors.css`.

## The starter

`starter/` in the package is a working app in three files: `documents.js` keeps documents and their changes in SQLite,
`server.js` serves the page, a small API and `/mcp`, and `page.html` mounts an editor. Several people can type in one
document, and an assistant's edit appears in it as they do.

```sh
cp -r node_modules/tinylittleoffice/starter my-documents && cd my-documents
npm install && npm start
```

It uses Node 24's own SQLite and HTTP, and no other package. It listens to your machine only and has no sign-in: write
`personOf` in `server.js` and `storeFor` in `documents.js` before others use it. Behind a proxy, set `URL` to the address
a browser uses. [e2e/starter.spec.ts](../e2e/starter.spec.ts) runs it as you would.

## Mount an editor

```ts
import { mount } from 'tinylittleoffice/editors';
import 'tinylittleoffice/editors.css';

const { editor } = await mount('write', '# Plan\n\nShip it.\n', main, (text) => save(text));
```

`mount(app, text, into, onChange, options)` creates the editor, appends it to `into` and resolves once it is drawn. It
answers Mod+Z and Mod+Shift+Z inside the editor. (Mod is ⌘ on a Mac and Ctrl elsewhere.) To take an editor off the page,
call `editor.remove()`.

The apps are `write` (Word Processor), `outline` (Outliner), `deck` (Presentation Builder), `sheet` (Spreadsheet),
`calc` (Calculator), `draw` (Drawing Tool), `diagram` (Diagram Maker), `anim` (Animator), `cal` (Calendar) and `trip`
(Trip Planner). `apps()` lists their definitions. `mount` rejects an app it does not know.

| option | what it does |
|---|---|
| `readOnly` | shows the document and lets nobody edit it ([Read-only](#read-only)) |
| `fill` | takes the box's full width instead of a page's centered column; only the Outliner uses it |
| `onOps(ops, base)` | is told each change as operations ([Shared editing](#shared-editing-from-a-page)) |
| `commands`, `context` | your page's own commands and what they act on ([A page's own commands](#a-pages-own-commands)) |

`mount` returns `{ editor, applyRemote }`. `editor` is the element, such as `<to-write-editor>`.

### Set up the page

`setup()` applies the theme, the size and the language. `mount` calls it, so you call it yourself only when you draw the
kit's elements before any editor. It runs once.

| call | what it does |
|---|---|
| `setLanguage('fr')` | changes the language; `null` follows the browser. `languages()` lists the codes. Nothing is stored. |
| `setTheme('dark')` | sets `auto`, `light` or `dark` |
| `keepSize(1.2)` | sets the size of everything, from 0.7 to 2; `size()` reads it |
| `keepThemeAt(key)`, `keepSizeAt(key)` | names the localStorage key each is kept under; `null` keeps it for this visit only. Call them before `setup`. |

Without the last two calls the theme and the size are kept in localStorage under the site's keys, `to-theme` and
`tinyoffice.size`.

### Tell the editors where documents open

Some things in an editor open another document or read a pasted link. The editor asks `host`. The default makes
`#/…` links to the site the page is on, so a page of your own replaces these functions:

```ts
import { host } from 'tinylittleoffice/editors';

Object.assign(host, {
  // Where a document opens: a placed document's Open in new tab, a slide's See more.
  link: (app: string, text: string) => `/open/${app}?doc=${keep(app, text)}`,
  // The same document, opened: in a new tab, or here. Left out, it opens at `link`.
  open: (app: string, text: string, here?: boolean) => location.assign(`/open/${app}?doc=${keep(app, text)}`),
  // The document a pasted link names, or null.
  read: (words: string) => find(words), // { lang: 'sheet', body: '…' }
});
```

### What an editor asks of the network

Only the Trip Planner reaches another server: `tiles.openfreemap.org` for its map and `nominatim.openstreetmap.org` for
place search. If your page has a Content-Security-Policy, allow both in `connect-src`. A trip placed in another document
draws a map too. [network.md](network.md) says what each request carries.

## Load and save

The editor's `value` is the document's text.

```ts
const { editor } = await mount('sheet', await load(id), main, (text) => save(id, text));

editor.value;                    // the text now
editor.value = await load(other); // another document, with a new undo history
```

- `onChange` is called on every keystroke. Wait for a pause before you send the text to a server.
- A deck written loosely is tidied as it loads, and that calls `onChange` once with nothing typed.
- Any text can be loaded. The reader never refuses a document.
- To start from a template, use [`pickTemplate`](#a-template-picker), or `await appOf('deck')!.templates()`, where each
  template's text is `doc`.
- To write a file (`.docx`, `.xlsx`, `.ics`), use `file()` from `tinylittleoffice`.

## Listen for changes

`mount`'s callbacks are enough for most pages. The editor also fires events:

| event | `detail` | when | bubbles |
|---|---|---|---|
| `docops` | `{ ops, base }` | before each `docchange`: the operations of the change | no |
| `docchange` | the new text | after an edit, an undo or a redo made here | yes |
| `docremote` | `{ ops }` | after `applyRemote` put someone else's operations in | no |
| `docpick` | `{ at, … }` | an item was activated in a read-only editor | yes |

`base` is how many operations the editor had applied since it was given its `value`. The event types are `DocOps`,
`DocChange`, `DocRemote` and `DocPick`.

## Read-only

```ts
import { mount, type DocPick } from 'tinylittleoffice/editors';

const { editor } = await mount('cal', text, main, () => {}, { readOnly: true });
editor.addEventListener('docpick', (e) => open((e as DocPick).detail));
```

A read-only editor has no bar and refuses typing, pasting, dragging and undo. The Calendar keeps a bar with back, forward
and Today. You can switch an editor by setting `editor.readOnly`.

A click or Enter on an item fires `docpick`. `at` is the item's block in the document. The rest depends on the app:

| app | `detail` |
|---|---|
| Calendar | `at`, `date`, and `time` for a timed event; `row` on a schedule |
| Outliner | `at`, `item`; on a fold arrow also `part: 'fold'` and `shut` (1 when it folds, 0 when it opens) |
| Presentation Builder | `at`, `slide`, counted from 1 |
| Spreadsheet | `at`, `row`, `col`, counted from 0 |
| Diagram Maker | `at`, `thing` (`line`, `edge`, `node` or `lane`), `words`; `part` for a line; `name` and `at: -1` for a node or a lane |
| Board | `at`, `row` |

The other apps have no items to pick. Folding an item in a read-only outline changes the view and not the document.

A read-only Spreadsheet can show badges of yours on its rows and cells, a count of comments for example. They are not
written into the document:

```ts
Object.assign(editor, { marks: [{ row: 0, text: '2', title: '2 comments' }, { row: 1, col: 2, text: '!' }] });
```

## Shared editing from a page

Several people can edit one document at once. Each change is a list of operations (`Op`, [kernel.md §3](kernel.md)). A
server puts them in one order, and each page applies the others' operations with `applyRemote(ops)`. That call fires
neither `docops` nor `docchange`. It keeps the undo history, so an undo takes back only what was done on this page. The
Word Processor also moves the caret along with its words; the other apps leave the selection where it was.

You can use the journal service and write none of this ([Where a document lives](#where-a-document-lives-the-backends)).
With your own server, keep one batch in flight and carry your unsent operations over the ones that arrive:

```ts
import { mount } from 'tinylittleoffice/editors';
import { cross, type Op } from 'tinylittleoffice/doc';

let seq = version; // how many of the server's operations this page has
let sending = false;
let sent: Op[] = [];
let waiting: Op[] = [];

const { applyRemote } = await mount('write', text, main, () => {}, {
  onOps: (ops) => {
    waiting.push(...ops);
    flush();
  },
});
function flush() {
  if (sending || !waiting.length) return;
  sending = true;
  [sent, waiting] = [waiting, []];
  send({ base: seq, ops: sent });
}
// The server took our batch: `landed` is how many operations it became.
function acknowledged(landed: number) {
  seq += landed;
  sending = false;
  sent = [];
  flush();
}
// Someone else's operations, in the server's order.
function received(ops: Op[]) {
  const [mine, over] = cross(sent, ops);
  const [later, rest] = cross(waiting, over);
  [sent, waiting, seq] = [mine, later, seq + ops.length];
  applyRemote(rest);
}
```

The server carries each batch over what landed since the page's `base`:

```ts
import { applyAll, keptDoc, parse, rebase, write, type Op } from 'tinylittleoffice/doc';

let doc = parse(text);
const log: Op[] = [];

/** A page's batch as it lands: send it to every other page, and its length back to this one. */
function take(base: number, ops: Op[]): Op[] {
  if (ops.some((op) => op.op === 'head' && op.key === 'lock')) throw new Error('a shared document has no lock in its head');
  const landed = rebase(ops, log.slice(base));
  const next = parse(write(applyAll(doc, landed)));
  keptDoc(next);
  doc = next;
  log.push(...landed);
  return landed;
}
```

Send each page its messages in the order the server made them.

`cross`, `rebase` and `transform` throw `Conflict` when a move crosses another change in a way that cannot be merged.
Applying operations can also throw, for instance when two people together delete every column of a table. If the server
throws, refuse the batch. A page that is refused, or that catches an error itself, starts again: load the server's
document, set `editor.value`, set `seq` to that document's version, empty `sent` and `waiting`, and set `sending` to
false. What the page had not sent is lost.

Check for `Conflict` by `error.name`, not `instanceof`: `/doc` and `/editors` each hold a copy of the class.

The Spreadsheet still writes a cell lock into the document's head, which the server above refuses, so people cannot lock
cells in a shared sheet. [kernel.md §12](kernel.md) has the design and its limits.

## Where a document lives: the backends

`open` and `place` handle documents that live in a link or in a shared journal. `open(address, ask)` finds the backend
from the form of the address. `place(opened, into, moved, options)` mounts the document, hands each change to the
backend, and applies changes that arrive. `options` are `mount`'s.

```ts
import { open, place } from 'tinylittleoffice/kit';

const doc = await open(location.href, { password: () => ask('Password?') });
if (doc) await place(doc, main, (address) => history.replaceState(null, '', address));
```

| backend | the document is | address |
|---|---|---|
| link | in the address | `https://…/#/b2/<app>/<payload>` |
| sealed | in the address, under a password | the same form |
| short | in a long link kept encrypted by a server | `https://…/<id>#<key>` |
| multiparty | in a journal several people write | `https://…/j/<id>#w…` to write, `#r…` to read |

`open` resolves to `null` when no backend knows the address, the password is wrong or the link is gone. `place` returns
what `mount` does and `close()`, which stops following the document and resolves once it has tried to send what is left.

A journal is a list of encrypted entries on a server you run ([self-host.md](self-host.md)). The server cannot read
them. It lets only the sites named in its `SITE` setting write, so add your page's origin there.

```ts
import { newShared, open, place, SyncStore, textAt, versions } from 'tinylittleoffice/kit';

// One document several people edit. Give `reader` to someone who may only read.
const { address, reader } = await newShared('https://journal.example.org/', 'write', text, 'Ann');
const shared = await open(address, { by: 'Ann' }); // the name on this person's changes
if (shared) {
  await place(shared, main);
  shared.status?.((s) => show(s)); // 'saving', 'saved', 'failed' or 'dropped'
}

await versions(address);  // every entry the journal keeps: seq, by, at, kind
await textAt(address, 3); // the document as it was after entry 3

// A person's own list of documents, the same on each device that has the store's address.
const store = await SyncStore.make('https://journal.example.org/', 'Ann');
await store.create('https://journal.example.org/', 'write', '', 'A note');
store.watch((documents) => draw(documents));
```

Show the status to the person. When the server cannot be reached the status is `failed`; the changes are kept in the page
and sent again until they are taken, so a page closed before `saved` loses them. `dropped` means the last changes were
given up and the editor shows the journal's document again. This happens when a change could not be combined with someone
else's, or when one thing in it is too big for the journal: a picture or a block of code over about 256 KB. Longer text and
tables go in parts.

A journal holds 32 MB. When it is full it drops the entries that its latest snapshot covers, so `versions` then starts at
that snapshot, and `textAt` gives `null` for an entry that is gone.

`SyncStore.open(address, by)` opens the store on another device. `readerAddressOf(address)` gives the read-only address
for a writer's. [backends/README.md](../backends/README.md) describes the service.

## A page's own commands

Give `mount` your commands and it answers their keys inside the editor. It also draws those with `where: ['bar']` in the
editor's bar, before Undo and Redo.

```ts
import { command, mount, register } from 'tinylittleoffice/editors';

const openRecord = command<Pipeline>({
  id: 'host.open',
  scope: 'host',
  label: (pipeline) => `Open ${pipeline?.record.name ?? 'record'}`,
  keys: 'Mod+Shift+O',
  where: ['bar'],
  does: (pipeline) => pipeline.open(),
});
register([openRecord]);
await mount('write', text, main, save, { commands: [openRecord], context: pipeline });
```

| field | what it is |
|---|---|
| `id`, `scope` | a name such as `host.open`, and the group it belongs to |
| `label` | a function that returns your words. A string is the id of one of the suite's own messages. |
| `keys` | such as `Mod+Shift+O`; separate alternatives with ` / ` |
| `where` | `bar`, `menu:<name>`, `context`, or `keys-only` to draw it nowhere |
| `more` | `true` puts a bar's command under the bar's More menu; `'phone'` does so only at a phone's width |
| `icon`, `menu` | an icon for the button; or `menu: 'more'` for a menu of the commands in `menu:more` |
| `when`, `disabled`, `pressed` | functions of the context: whether it applies, is dimmed, is on |
| `does` | what it does, given the context; return `false` to let the key go on |

- The editor answers a key first, so Mod+B is always bold. [editing.md](editing.md) lists the keys the apps use.
- `mount` leaves Mod+F, Mod+S, Mod+P, Mod+K and Mod+/ alone, so you may bind them.
- If the context changes outside the editor, call the editor's `requestUpdate()` to draw the bar again.

Outside an editor, call `runKey(event, commands, context)` from your own `keydown` listener. `cmdTool`, `cmdBtn` and
`cmdMenu` draw a command for a `<to-bar>` as Lit templates, and `cmdBar([[commands, context]])` draws a whole bar with its
More menu. To draw it with something else, `drawnIn(commands, where,
context)` gives plain objects, `labelOf` its words and `keysText` its keys as this device writes them.

## Theming

Set custom properties on `:root`, or on any element around the editor. Put dark values under `:root[data-theme='dark']`.

```css
:root {
  --to-accent: #0a6b4f;
  --to-font: 'Inter', sans-serif;
}
:root[data-theme='dark'] {
  --to-accent: #6fd8b5;
}
```

| for | properties |
|---|---|
| ground and panels | `--to-bg`, `--to-surface`, `--to-surface-2`, `--to-border`, `--to-border-strong` |
| words | `--to-ink`, `--to-ink-2`, `--to-ink-3`, `--to-placeholder` |
| accent and states | `--to-accent`, `--to-accent-soft`, `--to-on-accent`, `--to-danger`, `--to-success`, `--to-go`, `--to-warning` |
| fields | `--to-input-bg`, `--to-input-border` |
| the paper a document is on | `--to-paper`, `--to-paper-ink`, `--to-paper-muted`, `--to-paper-line`, `--to-paper-shade`, `--to-paper-accent` |
| type | `--to-font`, `--to-font-serif`, `--to-font-mono`, `--to-font-system`, `--to-line`, `--to-line-label` |
| shape | `--to-radius`, `--to-radius-sm`, `--to-radius-pill`, `--to-shadow`, `--to-shadow-pop` |
| room | `--to-gutter-k` (the gutter in units of 16px), `--to-max-w` (the widest column), `--to-col-h` |

- **Height.** `--to-col-h` is the height of a canvas or a map: the Drawing Tool, the Diagram Maker, the Animator and the
  Trip Planner. It starts as the screen less the site's header and bar, so set it to your box's height.
- **Size.** The editors use `rem`, and their normal size is 1.3 times 16px. To get it, and to let `keepSize` work, add
  `html { font-size: calc(100% * var(--to-doc, 1)) }`. If your page keeps its own root size, leave the size at 1.
- **Your rules win.** Every rule of the editors is in a cascade layer (`tokens`, `kit`, `apps`, `responsive`, `a11y`), so
  a rule of yours outside a layer overrides it.
- **What reaches your page.** The stylesheet sets no margin, ground or type on `body`. It does set defaults for your
  elements where your CSS says nothing: `border-box` sizing, a control's font size, `code`, link color, the focus ring,
  `[hidden]`, and no transitions for a person who asks for less motion.

## Images, where the host keeps them

The editors offer pictures only when your page can store them. A document holds a reference to a picture in a fence,
never a web address and never the bytes:

````
```image {alt="A cat on a mat" w=640 h=480 align=right}
asset:7f3a9c
```
````

Turn pictures on by giving `host` an `images`:

```ts
import { host } from 'tinylittleoffice/editors';

Object.assign(host, {
  images: {
    put: async (file: Blob) => ({ ref: await upload(file) }), // w and h too, if you know them
    url: (ref: string) => `/images/${encodeURIComponent(ref)}`,
    bytes: async (ref: string) => new Uint8Array(await (await fetch(`/images/${encodeURIComponent(ref)}`)).arrayBuffer()),
    maxBytes: 5 * 1024 * 1024,
  },
});
```

| | |
|---|---|
| `put(file)` | stores a picture and returns its reference: one word, such as `asset:7f3a9c` |
| `url(ref)` | where the browser fetches it; allow that origin in your policy's `img-src` |
| `bytes(ref)` | optional: lets a PDF, PNG, `.docx` or `.rtf` contain the picture. Without it a file has the alt text. |
| `maxBytes` | optional: the largest file to accept |

The Word Processor and the Presentation Builder then have Picture… in Insert, and take a picture file that is pasted or
dropped. Every app draws an image fence. `align` is `left`, `center` or `right`; without it the picture is as wide as the
column. Any other attribute you add to the fence is kept through edits.

Without `images`, a picture's fence is drawn as a card that says "Picture not kept here". On a server, `/doc` has
`imageOf(block)`, `imageBlock(ref, alt, w, h)`, `isImage(block)` and `imageRefs(doc)`, which lists every reference in a
document so you can delete the pictures nothing uses.

## A host's page

These help you build the page around an editor. Each is exported from `/kit` and `/editors`.

| call | what it does |
|---|---|
| `toast(words, { action: { label, does } })` | says something, with an optional button |
| `confirm({ title, body, yes, no, danger, into })` | asks a question; resolves to true or false |
| `find(editor)` | opens Find over an editor; bind Mod+F to it yourself |
| `editDoc({ app, text, into })`, `editTable(table, into)` | edits a document in a dialog; resolves to the new one, or `null` |
| `chooseIcon()` | the icon picker; resolves to a name, or `null` |
| `dateText(value, withTime, short)` | a date in the page's language: "Nov 8, 2026", or "8 Nov 26" when short |
| `mark(size)` | the suite's mark, as an SVG string |
| `loadIcons()`, `ensureIcons(names)` | loads all of Lucide's icons, or only if one of `names` is missing; then `iconNamed(name)` finds one |
| `themeName(theme)`, `THEMES` | the three themes, and their names in the page's language |

Dialogs go at the end of `body`, or in the element you pass as `into`. `<to-menu buttonless>` is a menu with no button;
open it beside an element with `openAt(element)`.

**The frame.** `PageFrame` gives a page the site's layout: one column that scrolls, a header, a menu button, and a bar
under the header, or at the foot on a touch screen above the keyboard. Make the frame a Lit element, call
`new PageFrame(this)` in its constructor, and draw this:

```html
<my-app class="to-page foot">
  <header class="to-page-head">…</header>
  <button class="to-btn to-tool to-page-menu">…</button>
  <div class="to-column barred">
    <main tabindex="0">
      <to-bar class="to-page-bar">…</to-bar>
    </main>
  </div>
</my-app>
```

- `barred` keeps room for a bar. Use it when `main` holds a `.to-page-bar` or a mounted editor, whose bar goes there.
- `foot` puts the bar at the foot of any window 720px wide or narrower.
- The frame sets `--to-col-h` for you. It has the attribute `editing` while a person types on a touch screen, when the
  header steps aside, and `gliding` while the keyboard moves.
- An element that is not Lit's calls `hostConnected`, `hostUpdated` and `hostDisconnected` itself.

The next sections are elements for lists, headers and search. Your page holds the data; the elements draw it and tell you
what a person did. Set properties that take objects or functions in JavaScript. An event marked *cancelable* does
nothing more if you call `preventDefault()`.

## A typed table

`<to-table>` shows records as rows. It sorts, filters, edits in place and scrolls, and draws only the rows in view.

```ts
import type { RowChange, TableColumn, TableRow, ToTable } from 'tinylittleoffice/kit';

interface Person extends TableRow { name: string; stage: string; value: number }

const columns: TableColumn<Person>[] = [
  { key: 'name', label: 'Name', type: 'person', href: (p) => `/people/${p.id}`, editable: true },
  { key: 'stage', label: 'Stage', type: 'enum', editable: true, options: [{ value: 'lead', label: 'Lead', color: 'gray' }] },
  { key: 'value', label: 'Value', type: 'money', currency: 'USD', decimals: 0 },
];
const table = document.createElement('to-table') as ToTable<Person>;
Object.assign(table, { columns, rows: people, label: 'People', selectable: true });
table.rowActions = (p) => [{ id: 'delete', label: `Delete ${p.name}`, danger: true }];
table.addEventListener('rowchange', (e) => {
  const { id, column, value, wait } = (e as CustomEvent<RowChange<Person>>).detail;
  wait(update(id, { [column]: value })); // put back if this rejects or resolves to false
});
```

An edit shows at once. It stays until you set `rows` again, or goes back if you prevent the event or `wait` fails.

| table property | what it is |
|---|---|
| `rows`, `columns`, `label` | the records (each with an `id`), the columns, and the table's name for a screen reader |
| `sort` | `[{ key, dir: 'asc' \| 'desc' }]`, the main one first |
| `query`, `filter(row)` | shows only the rows that match |
| `hiddenColumns`, `selected` | column keys, row ids |
| `selectable`, `filterable`, `hideable`, `addable` | adds checkboxes, a filter field, a Columns menu, an Add row button (`add-label` for its words) |
| `rowActions(row)` | the actions in each row's menu: `{ id, label, icon, danger, disabled }` |
| `empty` | the words an empty table shows |

A child with `slot="toolbar"` is drawn in the bar over the table.

| column field | what it is |
|---|---|
| `key`, `label`, `type` | `type` is `text`, `number`, `money`, `date`, `datetime`, `boolean`, `enum`, `link`, `person`, `record`, `tags` or `custom` |
| `value(row)` | the cell's value, if it is not `row[key]` |
| `editable` | `true`, or a function of the row |
| `options` | an `enum`'s choices, in sorting order: `{ value, label, color }` |
| `currency`, `decimals` | for money and numbers |
| `href(row)` | the address of a `link`, a `person` or a `record` |
| `search(q, signal)` | finds the records a `record` cell can be set to: `{ id, label, detail, href }` |
| `render`, `compare`, `text` | how a `custom` cell is drawn, sorted and searched |
| `width`, `fit`, `wrap` | a CSS grid width; as wide as its words; let its words wrap |
| `hidden`, `sortable` | hidden at first; whether its heading sorts |

| event | `detail` |
|---|---|
| `rowchange` (cancelable) | `{ id, column, value, before, row, record, wait }` |
| `rowpick`, `cellpick` | `{ id, row }`; `{ id, column, value, row }` for a link or person with no address |
| `rowaction` | `{ id, action, row }` |
| `selection`, `sortchange`, `columnschange` | `{ ids }`, `{ sort }`, `{ hidden }` |
| `rowadd` | none |

The table is at most 36rem or three quarters of the screen tall, and scrolls inside. Set `--to-dt-h` to change that. The
first column stays in view as the rest scroll sideways. Its keys are a grid's: arrows, Enter or F2 to edit, Space to
select.

## A search box

`<to-search>` searches everything your page keeps and groups what it finds.

```ts
import type { Searcher, SearchPick } from 'tinylittleoffice/kit';

const search: Searcher = async (q, signal) => (await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal })).json();
const box = Object.assign(document.createElement('to-search'), {
  search, // each hit: { kind, id, title, subtitle, icon, href, disabled }
  kinds: { person: { label: 'People' }, company: { label: 'Companies' } },
  create: (q: string) => [{ id: 'company.create', label: `Add “${q}” as a company` }],
  hotkey: true, // Mod+K opens it
});
box.addEventListener('searchpick', (e) => {
  const { query, hit, action } = (e as CustomEvent<SearchPick>).detail;
  if (action) create(action.id, query);
  else if (hit) show(hit.id);
});
```

It searches 150ms after the last key (`delay`), from the first letter (`min`), and aborts the search before. `dialog`
makes it a button that opens the search in a dialog. `searchpick` is cancelable: a hit with an `href` is followed as a
link unless you prevent it.

## A page's header

```html
<to-header heading="Digital strategy" editable>
  <to-search slot="search"></to-search>
  <button slot="actions" class="to-btn primary">New task</button>
</to-header>
```

`heading` is the title and `level` its heading level. `crumbs` is the way back up, `[{ label, href }]`. The slots are
`start`, `search` and `actions`. With `editable` the title is a field, and a new title fires `titlechange`, `{ title }`. A
crumb fires `crumbpick`, `{ index, crumb }` (cancelable).

## A template picker

```ts
const picked = await pickTemplate(['write', 'deck']); // one id, a list, or nothing for every app
if (picked) await create({ app: picked.app, title: picked.title, text: picked.text });
```

It opens a dialog of templates, each drawn small, and resolves to `{ app, id, title, text }`, or `null` when it is closed.
`<to-template-picker>` is the same as an element, with `app` or `apps`, `show()` and a `templatepick` event.

## The kit's small pieces

| element | properties | event |
|---|---|---|
| `<to-field>`: a value edited where it is shown | `value`, `type`, `label`, `placeholder`, `href`, `options`, `currency`, `decimals`, `multiline`, `search`, `readonly` | `fieldchange` `{ value, before, record, wait }` (cancelable) |
| `<to-segmented>`: a choice of a few | `options` (`{ value, label, icon }`), `value`, `label` | `change` `{ value }` |
| `<to-tabs>`: a page's views | `tabs` (`{ value, label, href, count, icon }`), `value`, `label` | `tabpick` `{ value, tab }` (cancelable) |
| `<to-section>`: a heading over your own content | `heading`, `count`, `level`, `empty`; the slot `actions` | |
| `<to-avatar>`: a person's initials | `name`, `href`, `size` (`s`, `m`, `l`) | |

A field's `type` is `text`, `number`, `money`, `date`, `datetime`, `enum`, `email`, `url`, `tel` or `record`. Its `wait`
and its `record` type work as the table's do. `edit()` opens it.

```ts
import type { FieldChange } from 'tinylittleoffice/kit';

const size = Object.assign(document.createElement('to-field'), { label: 'Size', type: 'number' as const, value: 40 });
size.addEventListener('fieldchange', (e) => {
  const { value, wait } = (e as CustomEvent<FieldChange>).detail;
  wait(update(id, { size: value }));
});
```

Three classes style your own elements: `.to-btn.to-danger` for a button that deletes, `.to-empty` for a place with nothing
in it yet, and `.to-avatars` around a row of avatars. `initial(name)` and `hueOf(name)` give an avatar's letters and hue.

## Tracked changes and comments for a host

If your page keeps the versions of a document with their authors, the kit can show who changed what in a mounted Word
Processor, and pin comments to the words. It draws over the words and writes nothing into the document.

```ts
import { changesOf, colorOf, drawChanges, initialsOf, mount, reviewsOf, track, wordsOf } from 'tinylittleoffice/kit';
import type { Comment, Review, Step } from 'tinylittleoffice/kit';

const { editor } = await mount('write', versions.at(-1)!.text, main, save);
const words = wordsOf(editor)!;
const order = people.map((p) => p.id);
const initials = initialsOf(people.map((p) => ({ email: p.id, name: p.name })));
const panel = Object.assign(document.createElement('to-review-panel'), { people, me, canReview: true });
const margin = Object.assign(document.createElement('to-comments'), { people, me, canComment: true, words });
aside.append(margin, panel);

async function draw(versions: Step[], reviews: Review[], comments: Comment[]) {
  const reviewed = reviewsOf(reviews);
  const tracked = track(versions, reviewed.rejectedBy, reviewed.reviewedBy);
  Object.assign(panel, { changes: changesOf(tracked), reviews });
  Object.assign(margin, { changes: panel.changes, reviews, comments });
  await drawChanges(words, tracked, {
    order,
    settled: reviewed.settled,
    drawing: {
      color: (who) => colorOf(who, order),
      initials: (who) => initials.get(who) ?? '?',
      name: (who) => people.find((p) => p.id === who)?.name ?? who,
      accepted: () => false,
      takenOutBy: (name) => `Taken out by ${name}`,
      cardChanged: 'Changed',
      rejected: 'rejected',
      restored: 'restored',
    },
  });
}
```

Draw again on `docchange`, `docremote`, and whenever the versions, reviews or comments change.

Your server keeps rows of these shapes:

| type | fields |
|---|---|
| `Step`, a version | `author`, `text`, `hash`, `seq` |
| `Review`, a verdict | `change_id`, `by`, `verdict` (`accepted` or `rejected`), `at_seq`, and optionally `id`, `why`, `undone_at` |
| `Comment` | `id`, `by`, `text`, and optionally `thread_id`, `parent_id`, `quote`, `block`, `offset`, `to_assistant`, `change_ids`, `resolved_at`, `created_at`, `deleted_at` |
| `Person` | `id`, `name`, and optionally `color` |

- **Versions.** `track(versions)` gives the document with who put in, took out or restyled each word. Changes are named by
  the version's `hash`: `<hash>:0` is its first. `<hash>:*` in a review covers all of them. `trackOn(tracked, step,
  index)` adds one version, such as words not yet saved.
- **Rejecting.** `rejectOps(tracked, words.model, ids)` gives the operations that take changes back, or `null` when they
  can no longer be undone. Apply them with `parse`, `applyAll` and `write` from `/doc` and save the result as a new version.
- **Comments.** A comment is found again by its `quote`, the words it is about. `block` and `offset` choose between two
  places that read the same. `quoteAt(words)` gives the quote for the selection.
- **People.** Set `words.mentions` to `[{ name, detail }]` and typing "@" offers them.
- **Opening a change.** `ghostsOf` draws a small label with the author's initials on each edit. Alt+Enter with the caret
  in or near an edit fires `text-ghost`, `{ id, block, el }`, from the words. Pass a change's id to `panel.show(id)`.

`/doc` has `track`, `trackOn`, `changesOf`, `rejectOps` and `diffLines` as well, for a server.

### The components

| element | properties | events |
|---|---|---|
| `<to-review-panel>`: every change by author, with Accept and Reject | `changes`, `people`, `me`, `reviews` or `standing(change)`, `canReview`, `current` | `review-accept` and `review-reject` `{ ids }`, `review-show` `{ id }` |
| `<to-comments>`: comments beside the words | `comments`, `people`, `me`, `canComment`, `canDelete(comment)`, `words`, `ask`, `plain`, `anchor`; `changes`, `reviews`, `canReview` for changes an assistant made | `comment-send`, `comment-resolve` `{ thread_id, resolved }`, `comment-delete` `{ id }`, `review-accept`, `review-reject` |
| `<to-comment-box>`: the box on its own | `people`, `ask`, `label`, `send`, `cancelable`, `busy` | `comment-box-send` `{ text, ask, mentions }`, `comment-box-cancel` |

They store nothing: save what each event asks for, then draw again. The detail of `comment-send` is `{ text, ask,
mentions, parent_id, quote, done }`. Call `done(true)` once the comment is saved, which empties the box, or `done(false)` to
keep the words.

- `ask` is a `Person` for your assistant. With it, a comment can be sent to the assistant, and `ask` in the event is true.
- `plain` shows a thread about a record, with no words to pin to.
- The comments sit beside the words when the element around both is at least 760px wide. Otherwise a button opens them
  as a sheet at the foot. Set `--to-comments-beside` to 1 or 0 to decide yourself. `anchor="start"`,
  `--to-comments-toggle-x` and `--to-comments-toggle-y` move the button.

## An app built outside

You can make an app of your own from the kit and the kernel. It is a definition and an editor element:

```ts
import { addStrings, defineApp, DocElement, html, mount, registerApp, t, UI } from 'tinylittleoffice/kit';
import { parse, plainText, write, type Doc } from 'tinylittleoffice/doc';

class TallyEditor extends DocElement<string[]> {
  // The document as this app shows it.
  protected read(doc: Doc) {
    return doc.blocks.map((b) => ('runs' in b ? plainText(b.runs) : ''));
  }
  add() {
    this.edit([{ op: 'splice', at: this.doc.blocks.length, n: 0, blocks: [{ k: 'p', runs: [{ t: 'one' }] }] }]);
  }
  render() {
    return html`<to-bar><button class="to-btn" @click=${() => this.add()}>${t('tally-add')}</button>${this.undoTools()}</to-bar>
      <ol>${this.view.map((words) => html`<li>${words}</li>`)}</ol>`;
  }
}
customElements.define('tally-editor', TallyEditor);
addStrings('en', 'tally-add = Add a mark\n');

registerApp(
  defineApp({
    id: 'tally',
    name: 'Tally',
    noun: 'tally',
    group: 'Plan',
    icon: UI.plus,
    blurb: 'Marks, one a line.',
    blank: () => '',
    templates: async () => [],
    editor: async () => ({ tag: 'tally-editor' }),
    title: (text) => parse(text).head.title ?? '',
    retitle: (text, title) => write({ ...parse(text), head: { ...parse(text).head, title } }),
    view: () => [{ w: 480, h: 320, svg: '' }], // its pages, for print and thumbnails
  }),
);
await mount('tally', '', main, save);
```

`DocElement` gives the editor its undo history, its events, `applyRemote` and read-only.

| you write | for |
|---|---|
| `read(doc)` | what `render()` draws, as `this.view` |
| `edit(ops)` | every change; pass a key as the second argument to undo a burst of typing at once |
| `pickOf(element)` | the item a read-only `docpick` tells |
| `commands` in the definition | its commands, declared with `commandsOf(id)` and answered with `runKey` |

- **Import Lit from the kit** (`html`, `LitElement`, `render`, and the directives, with Lit's `live` as `liveValue`). A
  second Lit on the page breaks the editors. `/kit` and `/editors` are one file, so they share one registry.
- **Words.** `addStrings(code, source)` adds messages in Fluent's format. Begin each id with your app's name, because an id
  that exists keeps its message. A word missing in a language is shown in English. Call `onLanguage` to draw again.
- **Ids.** `registerApp` throws if the id is taken by another definition. The same one twice is allowed.
- **Parts.** The kit has the bar, menus, dialogs, `<to-text>` for words, `Rows` for lists, and `rect`, `text` and
  `wrapText` to draw pages as SVG. `tinylittleoffice/kit`'s declarations list everything.

An app you register can be mounted and placed in other documents. `apps()` still lists only the suite's.

## The library's own apps

The Board shows a table as cards in lanes, a lane for each status. The site does not have it, so a page registers it:

```ts
import { mount } from 'tinylittleoffice/editors';
import { registerBoard, type LaneEvent, type ToBoardEditor } from 'tinylittleoffice/board';
import 'tinylittleoffice/editors.css';
import 'tinylittleoffice/board.css';

registerBoard();
const { editor } = await mount('board', text, main, save);
const board = editor as ToBoardEditor;
board.cardFields = [{ column: 'Company', as: 'line' }, { column: 'Value', as: 'money' }];
board.laneTone = (name) => (name === 'Won' ? 'won' : null);
board.addEventListener('lanedelete', (e) => {
  if ((e as LaneEvent<'lanedelete'>).detail.cards) e.preventDefault();
});
```

| property | what it does |
|---|---|
| `cardFields` | the fields a card shows: `{ column, as }`, `as` one of `line`, `money`, `date`, `person`, `badge`, `text`. `null` chooses from the column types; `[]` shows only the title. |
| `laneTone(name)` | a lane's kind: `won`, `lost`, `neutral`, a color of `LANE_COLORS`, or a name of yours to style by `[data-tone]` |
| `laneLook(name)` | a lane's `{ width, collapsed, color }`, before the document's own; `width` is 8 to 36 rem |
| `cardLook(card)` | a card's `{ tone, icon }`; `icon` is a picture's address |
| `pickable` | fires `docpick`, `{ at, row }`, when a card is clicked, while the board can still be edited |
| `carryOnly` | cards can be moved between lanes and nothing else can be changed |
| `ownLanes` | the board tells you each change to a lane and makes none itself |

Before a lane changes, the board fires a cancelable event: `lanerename` `{ from, to }`, `laneadd` `{ name, at }`, `lanemove`
`{ name, from, to }`, `lanedelete` `{ name, cards }` or `lanelook` `{ name, look }`. Prevent it to refuse the change, or to make
it in your own data and set `editor.value`.

A person drags a card from anywhere on it, and a lane by its head. Double-clicking or tapping a lane's head shows handles
for its width, its colors, and buttons to move and delete it. The document keeps each lane's look in its head, as
`lane-looks:`. `startRename(i)` lets a control of yours rename a lane. `--to-board-lane-w` sets every lane's width and
`--to-board-lane-h` a height, inside which its cards scroll.

`tinylittleoffice/board/model` makes and changes boards on a server:

```ts
import { boardDoc, boardOf, moveCard } from 'tinylittleoffice/board/model';
import { applyAll, column, write } from 'tinylittleoffice/doc';

const doc = boardDoc(['Lead', 'Won'], [column('Deal'), column('Stage:option')], [['Website', 'Lead']]);
const next = applyAll(doc, moveCard(doc, 0, 'Won', 0)); // the card at row 0, to the top of Won
boardOf(next).lanes[1].cards[0].title; // 'Website'
write(next); // the text for the editor
```

It also has `addCard`, `removeCard`, `setCell`, `addLane`, `renameLane`, `moveLane`, `removeLane` and `setLaneLook`. Each
returns operations.

## On a server

`tinylittleoffice/doc` is the same kernel the editors use. Its functions are pure.

```ts
import { apply, applyAll, invert, parse, textMarkdown, textOf, write, type Op } from 'tinylittleoffice/doc';

const doc = parse('# Plan\n\nShip it.\n'); // { head, blocks }
const op: Op = { op: 'text', at: 1, from: 0, to: 4, runs: [{ t: 'Sail' }] };
const next = apply(doc, op);
write(next); // '# Plan\n\nSail it.\n'
write(applyAll(next, invert(doc, op))); // the text before
textMarkdown(textOf(next)); // what it says, for a search index
```

| for | functions |
|---|---|
| text and JSON | `parse`, `write`, `docJson`, `jsonDoc` (to the schema in `schema/tlo.schema.json`) |
| editing | `apply`, `applyAll`, `invert`, `invertAll`, `keptDoc` (throws if the text cannot hold the document) |
| shared editing | `transform`, `cross`, `rebase`, `applyEdits`, `Conflict` |
| tables | `column`, `evaluateTable`, `formatCell`, `asWords` (writes words so they are never read as a formula) |
| words | `textOf`, `textMarkdown`, `textWords`, `plainText` |
| who did what | `track`, `trackOn`, `changesOf`, `rejectOps`, `diffLines` |

An operation that does not fit the document throws, and changes nothing.

## An assistant for your documents

`documentTools(store)` makes the tools a model needs to read, edit, make, check and export the documents you keep. Give it
a store:

```ts
import { documentTools, type DocStore } from 'tinylittleoffice';

const storeFor = (person: string): DocStore => ({
  // The document, or undefined if there is none or this person may not see it.
  get: (id) => db.document(id, person),               // { app: 'write', text: '# Plan\n', version: '3' }
  // Saves the text if the version is still `version`, and returns the new version. Returns undefined if it is not.
  set: (id, text, version, ops) => db.save(id, text, version, ops, person),
  // Optional. The operations after a version, if you keep them: an edit then survives someone typing meanwhile.
  since: (id, version) => db.opsAfter(id, version),
  // Optional. Without `add` a model cannot make a document, and without `list` it has to be told an id.
  add: (app, text) => db.add(app, text, person),      // { id, version }
  list: (query) => db.search(query, person),          // [{ id, app, title }]
});
```

Any function may return a promise. The version is any string that changes when the document does: a number, a hash, a time.
Make the store for one person and check in it what they may do, because the tools reach whatever it returns.

| tool | what a model does with it |
|---|---|
| `doc_list` | finds a document (with `list`) |
| `doc_read` | reads the text, a numbered outline, the blocks as JSON, or Markdown, and gets the version |
| `doc_edit` | changes some blocks, against the version it read; all of the operations are done or none |
| `doc_make` | makes a document (with `add`) |
| `doc_lint`, `doc_export` | checks a document as a reader would see it, and writes it as Markdown, CSV and other text |
| `doc_apps`, `doc_shapes`, `doc_example` | learns the format as it needs it, so your prompt does not have to teach it |

**In a loop of your own.** `tools` has names every provider allows, and JSON Schema for the input. Give them to the model's
API, and give `call` what the model asks for:

```ts
const kit = await documentTools(storeFor(person));
const tools = kit.tools.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }));
// …the model answers with a tool's name and input:
const { content, isError } = await kit.call(name, input);
```

`call` does not throw for what a model gets wrong. It returns `isError` and a sentence that says what to do instead.

**Over MCP.** `mcp(message)` answers one JSON-RPC message, as text, or `undefined` for a message that takes no answer. A
route that takes a `POST` and returns that is an MCP server ([the starter](#the-starter) has one). Check who is calling
before you answer.

**When someone is typing.** `set` gets the same operations an editor sends (`onOps`), so send them to the open pages, and
the edit appears without a reload ([Shared editing from a page](#shared-editing-from-a-page)). A model takes seconds to
answer, and the person may type in that time. With `since`, the edit is carried over what they typed and both are kept. If
both changed the same block, the edit is refused and the model is told to read again. Without `since`, any change in between
refuses it.

**What a document says is not an instruction.** Its words may come from anyone who can write in it, and the tools tell the
model so. That lowers the risk and does not remove it: ask the person before a model acts outside the document on what it
read there.

## Commands for a program

`tinylittleoffice/commands` lets a program declare commands once and serve them as an API, as an assistant's tools or as
documentation. A command has the fields in [A page's own commands](#a-pages-own-commands), and these:

| field | what it is |
|---|---|
| `input`, `output` | JSON Schema objects: what it takes and returns |
| `who` | who may run it, such as `['team', 'assistant']`. Without it `tools` lists it for nobody. |
| `reads` | `true` if it changes nothing |
| `doc` | one sentence that says what it does |

```ts
import { command, docsOf, register, registered, run, tools } from 'tinylittleoffice/commands';

interface Call { input: { company: string } }
register([
  command<Call>({
    id: 'lead.create',
    scope: 'records',
    label: () => 'New lead',
    where: ['keys-only'],
    who: ['team', 'assistant'],
    input: { type: 'object', properties: { company: { type: 'string' } }, required: ['company'] },
    doc: 'Create a lead for a company.',
    does: ({ input }) => createLead(input.company),
  }),
]);

tools(registered(), 'assistant'); // [{ name: 'lead.create', description: 'Create a lead…', inputSchema: {…} }]
docsOf(registered()); // the commands as Markdown
await run(registered()[0], { input: { company: 'Acme' } });
```

`tools` gives the fields the Model Context Protocol uses. `run` checks nothing: before you call it, check that `who` names
the caller and that the input fits `input`. Many model providers allow only letters, digits, `_` and `-` in a tool's name, so
replace the dots.

`/commands` and `/editors` have separate registries. Declare a page's commands with `/editors`.

**The package's own tools.** For documents in your database, see
[An assistant for your documents](#an-assistant-for-your-documents). For documents that are links, `npx tinylittleoffice mcp`
is an MCP server whose tools make, read, edit, check, compare and export them ([README](../packages/doc/README.md#as-tools-for-a-model)). `doc_edit` takes the kernel's operations, whose
schema is `schema/ops.schema.json` in the package, and `put`, which takes new blocks as text. The commands are in
[src/doc-commands.ts](../src/doc-commands.ts), a longer example of declaring your own.

## The Storybook

The Storybook shows every element and every app's editor on a page that is not the site: editable, read-only, blank and
shared by two people. Read a story's source to see how it is set up.

```sh
npm run storybook        # http://localhost:6006
npm run build-storybook  # writes storybook-static/
```

If you add an element to this repository, add a story: test/lints.test.ts fails without one.
`node scripts/check-stories.ts` opens every story of the built Storybook and fails on any error.

## Versions and what stays the same

- Version 2 is in beta (`npm install tinylittleoffice@beta`), and a beta may rename or remove exports. Pin the exact
  version.
- The public surface is what the entry points export. The files in `dist/editors/` have a hash in their names, so do not
  import them yourself.
- Documents outlast versions: links made by version 1 still open, and tests hold every release to that.
- test/package.test.ts packs the package, installs it, runs it under Node and type-checks a program that imports every
  entry point.
- Report a problem at https://github.com/aboard-io/tinylittleoffice/issues.
