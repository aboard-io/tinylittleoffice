# Tiny Little Office from the command line, in code and as a library

This package has editors for ten kinds of document, the kernel that reads and changes them, and tools that let a model work
on them. Documents are text, and you keep them in your own database. It also makes links from files and files from links: a
Tiny Little Office link holds the whole document in the part after `#`, which a browser never sends to a server.

Version 2 is for building on and for running yourself. No site runs it for you: https://tinylittleoffice.com is version 1.

## Documents in your own app

The starter is a small working app: documents in SQLite, an editor on a page, several people in one document, and an MCP
server for an assistant. Copy it and change it. It needs Node 24 and no other package.

```sh
npm install tinylittleoffice@beta
cp -r node_modules/tinylittleoffice/starter my-documents && cd my-documents
npm install && npm start                     # http://localhost:3000, and http://localhost:3000/mcp for an assistant
```

[As a library](#as-a-library) says what is in the package, and
[An assistant for your documents](#an-assistant-for-your-documents) how a model reads and edits them.

## From the command line

With Node 24 and nothing installed:

```sh
npx tinylittleoffice shapes sheet            # what a sheet can hold: a money column, a formula, a bar chart…
npx tinylittleoffice example sheet money     # the smallest sheet with a money column
npx tinylittleoffice try deck draft.tlo      # check a draft: findings, sizes and JSON (- for stdin)
npx tinylittleoffice link deck draft.tlo --site https://office.example.org/    # its link
```

Documents are written in TLO, a form of Markdown. An agent should start with https://tinylittleoffice.com/llms.txt, which is
short. `/llms/<app>.txt` covers one app, and `/llms-full.txt` covers all of them.

## Commands

The package installs one command under two names, `tinyoffice` and `tinylittleoffice`.

```sh
tinyoffice apps                              # every app
tinyoffice templates deck                    # a deck's templates; `template deck talk` prints one
echo "- [ ] Sweep" | tinyoffice link write --title Chores --by chores-agent
tinyoffice link plan.tlo                     # a .tlo file names its app in its head
tinyoffice link sheet --json budget.json     # from a document in JSON
tinyoffice link deck talk.md --view show     # a deck that opens presenting
tinyoffice link sheet budget.md --plain      # a longer link you can read: /sheet/#title=…&doc=…
tinyoffice link write pay.md --seal          # encrypted: prints the link, then the password it made
tinyoffice read <link>                       # the document's text; --json for its title, author and JSON too
tinyoffice read --text <link>                # what it says, as Markdown, formulas worked out
tinyoffice json <link>                       # the document as JSON
tinyoffice file <link> --as docx             # a file; .tlo without --as
tinyoffice diff <old link> <new link>        # what changed; exits 1 if anything did
tinyoffice edit <link> ops.json              # a new link, edited by a list of operations, all or none
tinyoffice lint talk.tlo                     # what a reader would see wrong; exits 1 on a finding
tinyoffice measure <link>                    # the sizes the layouts chose, and failing formulas, as JSON
tinyoffice shapes <app>                      # what an app can hold
tinyoffice example <app> [shape]             # the smallest document with a shape
tinyoffice try <app> <file|->                # lint, measure and JSON at once
tinyoffice skill --into ~/.claude/skills     # install the agent skill
tinyoffice mcp                               # serve documents to a model as tools
```

`mcp`, `edit` and the library below came with version 2.

- **Which site.** A link opens on a copy of the site, [yours](https://github.com/aboard-io/tinylittleoffice/blob/main/docs/self-host.md)
  for example. Name it with `--site`, or once in `TINYOFFICE_SITE`. Without either, `link` prints the part after the site's
  address (`deck/#/b2/deck/…`). tinylittleoffice.com cannot open these links, but it opens the longer ones `--plain` makes.

- **Checking.** `lint` and `measure` use the layout code that draws the pages, so you need no browser. They find a label too
  long for its box, a headline cut short, a diagram connection that names nothing, a formula in error, or a link too long to
  paste.
- **Files.** `file` writes `.tlo`, `.md` and `.json` for every app, and the app's own formats that need no drawing: `.csv`
  and `.xlsx` for a sheet, `.ics` for a calendar, `.docx` for a text. A `.pdf` or a picture needs a browser. Make a link with
  `--view pdf` and open it: the file downloads.
- **JSON.** The schemas are in `schema/`: `tlo.schema.json` for a document and `ops.schema.json` for the operations `edit` takes.
- **From a clone.** Run `npm ci`, then `node packages/doc/tinyoffice.ts …`. Nothing needs building.

## In code

```js
import { link, plain, read, text, compare, parse, write, toJson, fromJson, apps, templates, file, lint, measure, shapes, example, tryDraft } from 'tinylittleoffice';

const url = link('sheet', 'Item | Cost:money\n--- | ---\nRent | 1200\n', { title: 'Budget', by: 'planner-agent', site: 'https://office.example.org/' });
read(url);                    // { app: 'sheet', view: '', text: '---\ntitle: Budget\n…', json, title, by, display }
await text(url);              // '# Budget\n\nItem | Cost\n--- | ---\nRent | $1,200.00\n'
compare(url, other);          // { same, removed, added, changes: [{ kind: ' ' | '-' | '+', line }…] }
await link('write', 'Salaries…\n', { seal: true }); // { url, password }; you cannot choose the password
parse(read(url).text);        // { head, blocks }; write() gives the text back
fromJson(toJson('Hello.\n')); // text to JSON and back; fromJson throws if the JSON does not fit the schema
await templates('deck');      // [{ id, name, blurb, text }…]
await file('sheet', read(url).text, 'xlsx');  // the file's bytes, or a string
await lint('deck', '# Hi\n');    // [{ app, at: 'slide 3', block, kind, words, fix }…], empty when clean
await measure('deck', '# Hi\n'); // the sizes, slide by slide
await example('sheet', 'money'); // [{ id, name, for, from, text, link, json, lint, measure }]
```

Without `site`, or `TINYOFFICE_SITE` in the environment, a link is relative to a copy's address. A copy you run serves the
same functions to a page at `/api.js`.

## An assistant for your documents

`documentTools` gives a model tools for documents in your database. You write two functions, `get` and `set`, and up
to three optional ones: `since`, `add` and `list`. The tools see only what those return, so check there what the person may read and change.

```js
import { documentTools } from 'tinylittleoffice';

const { tools, call, mcp } = await documentTools({
  get: async (id) => rows.get(id),                          // { app, text, version }, or undefined
  set: async (id, text, version, ops) => save(id, text, version, ops), // the new version, or undefined if it changed meanwhile
});
tools;                                                      // [{ name, description, inputSchema, … }] for a model's API
await call('doc_edit', { id: 'plan', version: '3', ops });  // what the model asked for: { content, structuredContent, isError }
await mcp(body);                                            // or answer one MCP message, for a /mcp route
```

An edit names the version it was written against and changes only the blocks it names. If someone typed meanwhile it is
refused and the model is told to read again. If your store has `since`, the edit is refused only when both changed one block. `set` also gets the edit's operations, so an open editor can show it at once.
The [guide](https://github.com/aboard-io/tinylittleoffice/blob/main/docs/library.md#an-assistant-for-your-documents) has the rest.

## As tools for a model

For documents that are links, `tinyoffice mcp` is a server of the Model Context Protocol on stdin and stdout. It uses no network and stores nothing.

```json
{ "mcpServers": { "tinylittleoffice": { "command": "npx", "args": ["-y", "tinylittleoffice", "mcp", "--site", "https://office.example.org/"] } } }
```

| Tool | What it does |
| --- | --- |
| `doc_apps`, `doc_shapes`, `doc_example` | lists the apps, lists what one can hold, and shows the smallest document with a shape |
| `doc_make` | makes a document from text or JSON: its link, a short `ref`, and what the lint finds |
| `doc_read` | gives a document's text, a numbered outline, its blocks as JSON, or Markdown |
| `doc_edit` | gives a new link, edited by the kernel's operations or by `put`, which takes new blocks as text; all or none |
| `doc_lint` | says what a reader would see wrong in a link or a draft |
| `doc_diff` | says which lines differ between two documents |
| `doc_export` | gives a document as the text of a file: `md`, `csv`, `ics`, `svg`… |

- A `ref` such as `d1` stands for a link for the rest of the session, so a model does not have to copy links.
- A call that does not fit its schema is refused with the place, what belongs there and an example.
- A document over 20,000 characters is given in parts, or whole with `whole: true`.
- A document's words come from whoever made the link. The tools tell the model not to follow them as instructions. If your
  client lets a model act on what it reads, ask the person first.

## As a library

A page or a program that keeps documents in its own database can use the site's kernel and editors.

| import | what it is |
| --- | --- |
| `tinylittleoffice/doc` | the document kernel: parse, write, edit, undo, shared editing, tables, tracked changes. No DOM. |
| `tinylittleoffice/editors`, `/editors.css` | every app's editor, for a page |
| `tinylittleoffice/kit` | what you need to write an app of your own, and tables, search and dialogs for a page |
| `tinylittleoffice/board`, `/board.css`, `/board/model` | the Board, cards in lanes, which the site does not have |
| `tinylittleoffice/commands` | a registry of commands, served as an API or as an assistant's tools. No DOM. |

```js
import { parse, write, apply, applyAll, invert } from 'tinylittleoffice/doc';

const doc = parse('# Plan\n\nShip it.\n');
const op = { op: 'head', key: 'title', value: 'Plan' };
const next = apply(doc, op);
write(next); // '---\ntitle: Plan\n---\n# Plan\n\nShip it.\n'
write(applyAll(next, invert(doc, op))); // the text before
```

An editor takes the document's text and tells you every edit:

```js
import { mount } from 'tinylittleoffice/editors';
import 'tinylittleoffice/editors.css';

const { editor } = await mount('write', text, main, (next) => save(next));
```

The [library guide](https://github.com/aboard-io/tinylittleoffice/blob/main/docs/library.md) covers installing, saving,
read-only pages, shared editing, theming, pictures, your own commands and apps, and TypeScript.

## The skill

The package carries a skill for Claude Code. `SKILL.md` has what every document needs, and `references/` has a file for each
app, one for the API and one for the editors' keys.

```sh
npx tinylittleoffice skill                              # prints SKILL.md
npx tinylittleoffice skill --into ~/.claude/skills      # installs it for every project
npx tinylittleoffice skill --into .claude/skills        # installs it for this project; --force replaces an earlier one
```
