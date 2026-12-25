# Short links

A short link stands for a long one, which the service stores encrypted. It cannot be changed or deleted once made. It
expires on its own.

| File | What |
|---|---|
| `src/kit/share/short.ts` | the browser's side |
| `backends/tinier/tinier.ts` | the service's logic |
| `backends/tinier/brake.ts` | the daily count |
| `backends/tinier/d1.ts`, `backends/tinier/migrations/` | its rows and tables in Cloudflare D1 |
| `backends/tinier/page.html` | the page that opens a short link |
| `backends/cloudflare/tinier/worker.ts` | runs it on Cloudflare |

The site Worker's preview cards (`backends/cards/`) are in the same database.

The cryptography is WebCrypto's, with no library: `src/kit/share/box.ts` calls it for the site, and the page's own script
for a visitor. `test/crypto-vectors.test.ts` checks the test vectors in `test/vectors/short-links.json`.

## The cipher

| | |
|---|---|
| Cipher | AES-256-GCM |
| Key | 32 bytes from `crypto.getRandomValues`, made with the short link |
| IV | 12 bytes from `crypto.getRandomValues`, made with the short link |
| Tag | 16 bytes, at the end of the ciphertext |
| Additional data | none |
| Plaintext | the UTF-8 of the long link (`https://tinylittleoffice.com/<app>/#/v1/…`) |

Each short link has its own key and IV, used once. `c`, `iv` and the key are sent as base64url without padding, with `~`
for 62 where RFC 4648 has `-`, because a pasted link can break at a hyphen. `-` is also read as 62.

The ciphertext is the long link's length plus 16 bytes, so the service knows roughly how long the document is. It may be
at most 16,384 base64url characters (`SHORT_MAX` in short.ts, `MAX_BYTES` in tinier.ts; a test keeps them equal).

## The key in the fragment

```
https://tinier.tinylittleoffice.com/<id>#<key>
```

The key is after `#`, which a browser never sends. Opening the link loads the service's page. The page:

1. asks `GET /api/<id>` for `c`, `iv` and `exp`
2. decrypts in the browser with the key from its own fragment
3. checks that the result is a link to the site, and refuses anything else
4. goes there, with `?s=<id>&x=<expires>` added

The service never has the key, so it can read neither the long link nor the document in it.

## The API

```
POST /api        {c, iv, ttl}   → 201 {id, exp}
GET  /api/<id>                  → {c, iv, exp}      (404 once gone)
```

- `ttl` is 3600, 86400, 604800 or 2592000 seconds. Any other is refused.
- Anything else under `/api` answers 404, with the body an unknown link gets.
- The API answers 200, 201, 400, 404, 429 or 503, and 204 to `OPTIONS`.
- Among web pages, only the site's (`SITE` in [self-host.md](../self-host.md)) may make a link, and it must be sent as
  JSON. A request from another site's page, or a form's, is refused before its body is read. So another site's page
  cannot use up a visitor's daily links. A request with no `Origin` header, which is not from a page, is allowed.
- The pages and the JSON answers carry `Strict-Transport-Security`.

## What tinier stores

One row per short link (`backends/tinier/migrations/0001_links.sql`):

| Column | What | Size |
|---|---|---|
| `id` | 7 characters from `abcdefghijkmnpqrstuvwxyz23456789` (no `l`, `1`, `o`, `0`), random | about 35 bits |
| `c` | the ciphertext, base64url, as the site sent it | at most 16,384 characters |
| `iv` | its IV, base64url | 16 characters (at most 32 accepted) |
| `exp` | when it expires, milliseconds since 1970 | an integer |

One row per address per UTC day that made a link (`backends/tinier/migrations/0002_brakes.sql`):

| Column | What |
|---|---|
| `h` | base64url(SHA-256(`BRAKE_KEY` ‖ `\n` ‖ day ‖ `\n` ‖ address)) |
| `n` | how many links that address made that day |
| `day` | the UTC day number, days since 1970 |

`BRAKE_KEY` is a secret of the deployment and is not in the repository. [self-host.md](../self-host.md) says how to set it.
Without it the Worker refuses every request, and the node server does not start.

- Without the key, a row says nothing about the address.
- Whoever has the key can hash every address, and so find which ones made links that day and how many.

The count is one statement (`INSERT … ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n`). The 101st request of a day is
refused with 429 and a `Retry-After` to the next UTC day. A malformed request is not counted.

The service stores nothing else: no address in the clear, no user agent, no count of opens. Anyone may ask
`GET /api/<id>` for any id, and cannot open the answer without the key.

## For how long

- **Links.** An hour, a day, a week or a month, chosen in Share. The default is a week. An expired row is deleted when it
  is asked for, or by the hourly sweep (a cron at minute 17).
- **Counts.** The same sweep deletes the counts of every day but today and yesterday.
- **D1's own history.** Cloudflare D1 keeps a point-in-time history of each database (Time Travel) for a limited window,
  which cannot be turned off. Until the window passes, the account's operator could restore a deleted row from it. The
  links in it are still ciphertext, and the counts are still under hashes.

## Misuse

The service cannot tell a document from any other ciphertext, so someone could store other bytes there. The limits bound
this: up to 16 KB for each link, a hundred links a day for each address, kept for up to a month. The service's page opens
only a link to the site.

## The expiry banner

After a short link opens, the site shows "This link expires in 12 days" under the header (`timeLeft` and `expiresSentence`
in short.ts), colored by how soon. "Copy into a new document" there opens a copy under a long link, which does not expire.

## What its logs hold

Nothing. `backends/cloudflare/tinier/wrangler.jsonc` and the site's `backends/cloudflare/site/wrangler.jsonc` set
`"observability": { "enabled": false }`, and no file in `backends/tinier/` makes a console call. `test/tinier.test.ts`
checks this.

Cloudflare terminates TLS, so it sees each request's address and path, as for any site it serves. See the
[threat model](../threat-model.md).

## Checking it yourself

`test/vectors/short-links.json` gives a fixed key, IV and long link, and the ciphertext and short link they make. With any
AES-GCM:

```
c = base64url(AES-256-GCM-encrypt(keyHex, ivHex, UTF-8(link), no AAD))   == c
```

The fixed key and IV exist only in the vectors. The test gives them to `shorten` in place of the browser's random source.

- `test/box.test.ts` runs the service's page script on what the site seals. It opens the same link. With any one bit of
  the key, the IV, the ciphertext or the tag changed, it opens nothing and goes nowhere.
- `test/browser/egress.test.ts` makes a short link in a browser and opens it. One POST is sent, of `c`, `iv` and `ttl`, and
  the key is in no request.
