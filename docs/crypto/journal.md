# A journal

A journal is a list of encrypted entries in one order, under an id. It holds a document several people edit at once, or a
person's own store of documents. The server has the ciphertext and the order. It has no key, and nothing it stores lets
anyone append an entry. [backends/README.md](../../backends/README.md) says what it is for.

| File | What |
|---|---|
| `src/kit/share/journal.ts` | the browser's side |
| `backends/journal/journal.ts` | the service's logic |
| `backends/cloudflare/journal/` | runs it on Cloudflare, with a Durable Object for each journal |
| `backends/node/server.ts` | runs it on one machine |

The cryptography is WebCrypto's, called by `src/kit/share/box.ts`, with no library. `test/crypto-vectors.test.ts` checks
the test vectors in `test/vectors/journal.json`.

## The keys

| | |
|---|---|
| The secret | 32 bytes from `crypto.getRandomValues`, made with the journal; base64url, 43 characters |
| The read key | HKDF-SHA-256 of the secret, no salt, info `tinylittleoffice journal read v1`, 32 bytes; imported as a non-extractable AES-GCM key |
| The write token | HKDF-SHA-256 of the secret, no salt, info `tinylittleoffice journal write v1`, 32 bytes; sent as `Authorization: Bearer <base64url>` |
| The id | base64url(SHA-256(`tinylittleoffice journal id v1` ‖ the read key's bytes)), the first 22 characters (132 bits) |
| The verifier | base64url(SHA-256(the token's base64url text)), 43 characters. The server keeps it, and compares all of it, wherever the first difference is |

- A writer's address carries the secret: `…/j/<id>#w<secret>`.
- A reader's address carries the read key: `…/j/<id>#r<read key>`. It gives the id and every entry's words, but not the
  token, so a reader cannot write.
- When the journal is made, the server is given the id and the verifier. It is not given the secret or the read key, and
  it does not store the token a writer sends with each entry.
- Whoever has an address can do what it allows, as with any link. The server learns ids, sizes and times.

## An entry

| | |
|---|---|
| Cipher | AES-256-GCM under the read key |
| IV | 12 bytes from `crypto.getRandomValues`, fresh for every entry |
| Tag | 16 bytes, at the end of the ciphertext |
| Additional data | the UTF-8 of `tinylittleoffice journal v1\n<id>\n<seq>\n<kind>` |
| Plaintext | the length of the content's JSON as 4 bytes big-endian, the JSON's UTF-8, then zeros to a multiple of 256 bytes |

- **Additional data.** It names the format, the journal, the entry's place and its kind, so an entry moved to another place,
  journal or kind does not open.
- **Padding.** An entry's length is a multiple of 256, so from outside a keystroke and a word look much the same.
- **`kind`** is `ops` or `snapshot`. It is not encrypted, so a reader can start from the latest snapshot without opening
  what came before it.
- **An ops entry** holds `{by, at, client, ops}`: the name the writer gave, the time, a mark of the client that wrote it,
  so a writer recognizes its own entries when they come back, and the kernel's operations
  ([kernel.md](../kernel.md) §3).
- **A snapshot** holds `{by, at, app, text}`, the whole document.

## The order

- The server appends an entry only at the seq its writer names, which must be the next one.
- A writer whose seq is stale is sent the entries it is missing. It carries its pending ops over them (`cross`, in
  `tinylittleoffice/doc`) and tries again.
- So every entry was made against the whole order before it, only its author transforms it, and every replica that applies
  the order has the same document ([kernel.md](../kernel.md) §12).
- Every replica skips an entry whose operations do not apply to the document, or would leave one that does not read back as
  written. They all run the same kernel, so they skip the same entries and stay equal.
- A journal that reaches its largest size drops the entries before its latest snapshot, which holds all they did. No seq
  changes: the first entry left is that snapshot, at its own seq, and the next append is at the next seq. A client that had
  read only up to an entry now gone sees the gap in the seqs, and loads the document again from the snapshot. A full journal
  still takes a snapshot, so its writer can make room.

## What the service stores

- One row for each journal: the id, the verifier, when it expires (a year after it was last written or read), the last seq,
  the latest snapshot's seq, and its size in characters of ciphertext.
- One row for each entry: the journal's id, the seq, the kind, the IV and the ciphertext.
- The daily counts of journals made: at most a hundred a day for each address, under the keyed hash of
  [short-links.md](short-links.md).

On Cloudflare each journal's rows are in its Durable Object's own SQLite database, and the counts are in the shortener's D1
database. On one machine every row is in one database. An entry is at most 256 KB. A journal keeps at most 32 MB, and one
entry more while a snapshot waits to replace what it covers.

## What someone with the id can do

| Who has | Can |
|---|---|
| the id | read the ciphertext, the order, the kinds, the sizes and the times, but no words, authors or app |
| a reader's address | also read every word |
| a writer's address | also write. A writer who fills the journal can push its history out, as far as the latest snapshot |
| the server or its storage | withhold a journal or cut it short, but not forge, move or read an entry. A reader that has seen a longer order detects the cut |

The limits of this:

- AES-GCM uses one key to seal and to open. What stops a reader from writing is the server's check of the token, not the
  encryption. A reader who also had the server's storage could seal an entry that opens.
- An entry names its place but not what came before it. A server could show two people two different orders, made of entries
  that were each written for their place.
- `by` is whatever the writer says.
- Someone who opens a journal for the first time cannot tell whether entries were dropped because it was full or withheld.

## Checking it yourself

`test/vectors/journal.json` gives, for a fixed secret, the read key, the token, the id and the verifier, and for a
fixed IV and content the entry's ciphertext. With any HKDF, SHA-256 and AES-GCM:

```
read     = HKDF-SHA-256(ikm = secret, salt = "", info = "tinylittleoffice journal read v1", 32)    == readHex
token    = HKDF-SHA-256(ikm = secret, salt = "", info = "tinylittleoffice journal write v1", 32)   == tokenHex
id       = base64url(SHA-256("tinylittleoffice journal id v1" ‖ read))[0..22]                      == id
verifier = base64url(SHA-256(base64url(token)))                                                    == verifier
c        = AES-256-GCM(read, iv, pad(len(json) as u32be ‖ json), aad = "tinylittleoffice journal v1\n" ‖ id ‖ "\n" ‖ seq ‖ "\n" ‖ kind)  == c
```

The fixed IV exists only in the vectors. The test gives it to `sealEntry` in place of the browser's random source.
`test/box.test.ts` checks that an entry does not open at another seq, kind or journal, or with any one bit changed or any
byte missing.
