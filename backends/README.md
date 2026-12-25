# The backends

A backend is a place a document can live. The site keeps a document in its link, which needs no server. The other
backends store encrypted data on a server that never has the key.

This folder holds every part of Tiny Little Office that runs on a server. Each service is a function from a request to a
response, with an interface for its rows. Each platform connects the services to a runtime and a database.

| folder | what |
|---|---|
| [tinier/](tinier/) | the short-link service (docs/crypto/short-links.md), and what all services share: the daily limit (brake.ts), the rows in SQLite (d1.ts) and the tables (migrations/) |
| [cards/](cards/) | preview cards: the model and store (cards.ts), and the site's paths `/card` and `/c/<id>` (site.ts) |
| [journal/](journal/) | the journal service, below |
| [cloudflare/](cloudflare/) | a Worker for each service, with its `wrangler.jsonc` (docs/self-host.md) |
| [node/](node/) | all the services in one Node process, over SQLite or Postgres (docs/self-host.md, "Without Cloudflare") |
| [postgres/](postgres/) | every service's rows in Postgres |

docs/threat-model.md says what each service can see. docs/network.md lists every request the site makes.
test/tinier.test.ts checks that no file here logs anything.

## Five backends, one shape

A page that holds an editor uses `open(address, ask)` and `place(opened, into)` from src/kit/share/backends.ts. `open`
finds the backend from the address. It returns the app, the text and what to do next:

- `changed(ops, text)` keeps a change and returns the address that now holds the document.
- `remote(fn)` passes on other people's changes, where there can be any.
- `reset(fn)` passes on the whole text when it was loaded again.

| backend | the document lives | server | address |
|---|---|---|---|
| **link** | in its link (kit/core/codec.ts) | none | `…#/b2/<app>/<payload>` |
| **sealed** | in its link, encrypted under a password (docs/crypto/password.md) | none | `…#/b2/<app>/e…` |
| **short** | in a link stored encrypted until it expires (docs/crypto/short-links.md) | tinier | `https://tinier.…/<id>#<key>` |
| **multiparty** | in a journal, so several people can edit it at once (docs/kernel.md §12) | journal | `https://journal.…/j/<id>#w<secret>` to write, `#r<key>` to read |
| **sync** | in journals listed in a person's own index, which all their devices open | journal | the index's `…/j/<id>#w<secret>` |

`sync` has its own class, `SyncStore` in src/kit/share/sync.ts. The site uses the first three. It does not make journals:
no page offers one, and the site's Content-Security-Policy allows no journal host.

## The journal

A journal is an append-only list of encrypted entries under an id, in one order that the server keeps. The service has
four requests. It has no accounts, and does not know what a document, a person or a device is.

**Keys.** A journal starts from a secret of 32 random bytes. HKDF-SHA-256 derives two keys from it:

- the **read key** encrypts and decrypts every entry. The id is the first 22 characters of a hash of it.
- the **write token** goes with every append. The server stores only its SHA-256 hash.

The server never has the secret or the read key. It receives the write token with each append and does not store it. A
writer's address carries the secret (`#w…`). A reader's carries the read key (`#r…`), from which the token cannot be
derived. Access cannot be taken back from someone who has an address.

**Entries.** An entry is `{seq, kind, iv, c}`: its place in the order from 1, `ops` or `snapshot`, a fresh 12-byte IV, and
the content as JSON, padded to a multiple of 256 bytes and encrypted with AES-256-GCM. The id, the seq and the kind are
additional data, so an entry moved to another place or journal does not open. docs/crypto/journal.md gives the bytes.

**Requests.**

```
PUT  /j/<id>                     {verifier, entry}       201 {seq: 1}   a new journal; the first entry is a snapshot
POST /j/<id>    Authorization: Bearer <token>; {seq, kind, iv, c}
                                                        201 {seq}, or 409 {entries} when seq is not the next
GET  /j/<id>[?from=<seq>]                               200 {last, snapshot, entries}   from the latest snapshot, or from `from`
GET  /j/<id>?after=<seq>&wait=1                         the same, held up to 25 seconds until there is an entry past `after`
```

- An entry is accepted only at the next seq. A writer with a stale seq gets the entries it has not seen, carries its
  own changes over them and tries again.
- Anyone with the id may read the ciphertext. A page of a site not listed in the service's `SITE` may not write.
- One address may make a hundred journals a day. An entry holds at most 256 KB and a journal 32 MB.
- A full journal drops the entries before its latest snapshot, and keeps the seqs of the rest. It answers 413 only when
  nothing can go. It takes a snapshot even then, and the next append drops what that covers.
- A journal is deleted a year after it was last written or read.
- The server can withhold entries or cut the end off a journal. It cannot forge, reorder or read them. A reader can
  notice a cut only if it had already seen a later seq.

## Multiparty, over the journal

src/kit/share/multiparty.ts opens a journal as a document. An `ops` entry holds the writer's name for themselves (`by`),
the time, a mark for the client, and the kernel's operations. A `snapshot` holds the app and the whole text.

- The text is the latest snapshot with the entries after it applied.
- Changes the editor reports (`onOps`) are appended, all that are pending in one entry. What is too long for one entry
  goes in several (src/kit/share/pieces.ts). A change that no entry can hold is dropped, with a `reset`.
- Others' entries arrive by the held `GET`, are carried over the pending changes (`cross`) and go to the editor
  (`applyRemote`). Undo covers only this person's changes.
- Every replica skips an entry whose operations do not apply, or that leaves a document its text would not keep.
- When a replica no longer matches the journal, it drops its pending changes and loads the document again (`reset`). The
  status is `dropped` when there were any.
- After every 500 entries a writer appends a snapshot, so a new reader loads only recent changes. It also appends one when
  the journal is full.

`newShared(service, app, text, by)` makes a shared document and returns the writer's and the reader's address.
`versions(address)` lists its history, and `textAt(address, seq)` gives the document at any entry the
journal still has.

## Sync, over the journal

A person's store (src/kit/share/sync.ts) is a journal whose every entry is the whole index: for each document its address,
app, name and date. The person copies the store's address to each device. Every device follows the same index and opens
each document as multiparty does.

To work with someone, give them one document's address. They add it to their own store, and both edit one journal. The
server sees ids, sizes and times.

## The platforms

**Cloudflare.** Links, cards and daily counts are in D1. Each journal is a Durable Object, which runs on one thread and
keeps the entries in its own SQLite database. The object holds waiting readers in memory, and its alarm deletes the
journal at its expiry. The Worker (`cloudflare/journal/worker.ts`) sends `/j/<id>` to the object. `npm run journal:dev`
runs it locally.

**Node.** `node/server.ts` runs the same services on three ports, with every row in one SQLite file, or in Postgres (`DB`).

## Stores

A service reaches its rows through an interface: `Store` in tinier/tinier.ts (links, cards and daily counts) and `Store` in
journal/journal.ts. Two implementations are here:

| rows in | class | what a host supplies |
|---|---|---|
| SQLite | `D1Store` (tinier/d1.ts) and `SqlStore` (journal/journal.ts) | a D1 database, or `sqliteAs(exec, atomically)` over a synchronous SQLite |
| Postgres | `postgres(client)` (postgres/postgres.ts), for both services; it makes its tables | anything with `query(text, params)` that answers `{rows}`, such as node-postgres's `Pool` or `Client` |

```js
import pg from 'pg'; // the host's own
import { postgres } from './backends/postgres/postgres.ts';
const rows = await postgres(new pg.Pool({ connectionString: process.env.DB }));
await handle(request, rows, key, page); // tinier.ts; journal.ts and cards/site.ts take the same `rows`
```

Each Postgres method is one statement, so any pool, pgbouncer mode or HTTP driver works.

To add a store, write a class with those methods and add it to `STORES` in test/stores.test.ts. The services rely on this:

- `put`, `putCard` and `make` keep the first row under an id and answer `false` to every other, even at the same moment.
- `count` adds one atomically. Each of the first hundred callers gets its own number; later ones get a number over `DAILY`.
- `append` succeeds for exactly one writer at each seq. The entry, `last`, `snapshot`, `bytes` and `exp` change together
  or not at all, and a call that throws has changed nothing.
- `read` returns the entries in order, with none missing up to `last` but those a `trim` took. An entry may be 350,000
  characters.
- `trim` deletes the entries before the latest snapshot and takes their size off `bytes`, both or neither.
- `sweep` deletes a journal together with its entries. Rows may expire before a sweep: the services check `exp`.
- Text is any Unicode except U+0000. A picture comes back byte for byte.

A held `GET` is woken by the process that took the entry (`Wake` in journal/journal.ts). With several processes over one
database, a reader held by another process waits up to 25 seconds, unless the host gives `handle` a `Wake` that reaches
them all, for example with Postgres's LISTEN and NOTIFY.
