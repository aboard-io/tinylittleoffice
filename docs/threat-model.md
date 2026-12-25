# Threat model

What Tiny Little Office protects against, what it does not, and which part of the design answers which threat. It is
for someone deciding whether to trust it with a document. `docs/crypto/` describes the encryption byte by byte.
`docs/network.md` lists every request the site can make.

## The shape of it

The whole document, compressed, sits after the `#` of `https://tinylittleoffice.com/<app>/#/b2/<app>/<payload>`. A
browser never sends the part after `#` to a server. The site is static files on Cloudflare. It has no accounts, and no
server code receives a document in the clear.

Three services run besides the files. Each stores something only after a person asks:

| Service | What it holds | For how long |
|---|---|---|
| Short links (`backends/tinier/`) | The long link, encrypted under a key it never receives | An hour to a month |
| Preview cards (`backends/cards/`, the site's own Worker) | A picture of the first page, the title and the first words, **not encrypted** | A month |
| Journals (`backends/journal/`) | A shared document, or a person's store of documents, as encrypted entries under keys it never receives | A year after the last use |

Journals serve pages built on the library (`docs/crypto/journal.md`). The site makes none. The map and place search
belong to other companies (The map's provider, below).

Two things follow:

- **Whoever has the link has the document.** A chat, an email or a browser's history that holds the link holds the
  document, unless it has a password. A link made after a language was chosen in the menu also carries that language
  (`?lang=ht`).
- **Whoever serves the code can read the document.** The page that reads the fragment is code the site sends. A host
  that served other code, because it was compromised, coerced or changed, could send the fragment anywhere. The defense
  is that anyone can check the live site against this repository (Checking it yourself, below). Until someone checks,
  you are trusting the operator.

**What is kept on the device.** Save in browser is off by default. Then the device keeps only two preferences, the size
of everything (`tinyoffice.size`) and the theme (`to-theme`). When it is on, the browser's own storage also keeps:

- preferences
- the documents opened there
- the short links made there
- the site's own files, so it opens offline

A service worker (`src/sw.ts`, `src/kit/share/offline.ts`) keeps the site's files. It never sees a document, which is
after the `#`, and never keeps a `/c/<id>` page. Turning Save in browser off removes the worker and all of the above.

**Preview cards can be read on the server.** A card is made when a person shares from Share to Bluesky, Mastodon, X,
LinkedIn or the device's share sheet with "Show a preview of the first page" on. **It is on unless turned off.** The
site's `/card` gets a picture of the first page, the title, up to 200 characters of the text and the app's name. The
shared link then has the card's id in its path (`/c/<id>`, before the `#`). The card is not encrypted, because the
network must read it. Anyone with its id can read it for a month. The id is twelve random characters, 60 bits, so it
cannot be guessed. After a month the server deletes it, but a network or browser that fetched it may keep its copy. The
document and its link are never sent. Edit link, Present link, Email and a document with a password make no card.

**Every link is a copy.** Whoever opens a link gets their own document, and their changes go in their own link. A page
built on the library can share one document through a journal. Then whoever has the writer's address can change it, and
whoever has the reader's address can read it.

## What it protects against

**The host learning a document.** The document is in the fragment, which the browser does not send. The host gets the
same requests for static files from every visitor. The site sends `Referrer-Policy: no-referrer`, so a followed link
does not carry the document's address. This holds if the code is this repository's, and the person made no preview card.

**The short-link service reading a document.** The browser encrypts the long link with AES-256-GCM under a random key.
The key travels only in the short link's own fragment (`…/<id>#<key>`). The service stores the ciphertext, an IV and an
expiry, and cannot decrypt them. It can see that a link was made, when, from which address, and how long the ciphertext
is. The page that decrypts is served by the service, so this too holds only if its code is this repository's. Details:
`docs/crypto/short-links.md`.

**Someone changing or recalling a short link.** Nobody can, its maker included. The service has no update and no
delete. A short link ends when it expires.

**A sealed document altered on the way.** AES-GCM authenticates a document with a password. A changed byte, a cut link
or a forged payload does not open. Someone who knows the password can write a new sealed document. A document without a
password has no protection against alteration: anyone who passes it on can change it.

**A scam link inside a document.** The words of a link can say one address while it goes to another. A link in a
document that leaves the site first shows, in large type, the site it goes to and the whole address, with Cancel as the
default (`src/kit/ui/link-guard.ts`). Only web pages, email addresses and phone numbers open at all. The address is
drawn left to right in every language. An email address or phone number that contains reversing or invisible characters
is refused. The dialog shows where a link goes. It does not judge whether the place is honest.

**Code inside a document.** A document never runs code, and no app draws one as a web page of its own.

**A tracking picture inside a document.** A document fetches nothing from another site except a trip's map tiles. It
cannot hold a picture from the web or an embed. Markdown's picture line reads as a link. An `image` fence
(`src/doc/image.ts`) names a picture kept by a host page, never an address. The site draws it as a card with its words
and fetches nothing. A page built on the library fetches it from its own host.

**A lost phone with Save in browser off.** The phone holds the two preferences, and whatever the browser's own history
holds (below).

**A lost phone with Save in browser on.** A document with a password is kept as its ciphertext, with no title and no
first words. Tiny Little Office encrypts nothing else there. The rest is as safe as the phone's lock and its storage
encryption.

**Telemetry.** There is none: no analytics, no error reporting, and no fonts or scripts from another site. The
Content-Security-Policy's `connect-src` and `img-src` name the only places the browser lets the site reach
(`public/_headers`, checked by `test/csp.test.ts`). Pages are served `no-transform`, so Cloudflare does not add its
analytics script. Two of Cloudflare's zone settings can add scripts despite that header: Web Analytics, and Bot Fight
Mode's JavaScript detections (Security → Bots). Both are kept off in the dashboard. No file in this repository can show
that they are.

## What it does not protect against

**Someone you gave the link to passing it on.** A link is a copy of the document and cannot be recalled. A short link
expires, but whoever opened it has the long link in their address bar.

**Everything the link passes through.** A chat service, an email provider, a link-preview robot, a clipboard manager or
a note-taking app that holds the link holds the document. A password protects against this only if it is sent another
way.

**The browser's history, sync and password manager.** The address bar holds the document, so the browser's history does
too, and so does its sync service if that is on. Save in browser does not change this. The address is written after
fifteen seconds without typing, when the page is hidden, and whenever the link is read. A browser that records each
address therefore holds many states of the document. Only a password keeps the content out of history. The field that
opens a sealed document asks the browser not to save the password, but a browser may offer to anyway, and then sync it.

**A compromised device, browser or extension.** An extension allowed to read the site's pages reads the document as it
is shown and the password as it is typed. So does malware. A web page cannot defend against the browser it runs in.

**A password sent with the link.** It protects nothing, and the Password dialog says to send it separately. The link
carries everything needed to try passwords offline, with no limit and no lockout. Guessing is not practical, because
the app makes every password, with about 145 random bits. That is also why the key is one HKDF pass and not a slow
hash (`docs/crypto/password.md`).

**A screenshot**, a photograph of the screen, a printout or an export.

**The size of a document.** Encryption does not hide length. A sealed document and a short link are as long as the
compressed document plus a fixed overhead.

**Which app a document is.** The app's name is in the path (`/text/`), which the host sees, and in the route
(`#/b2/text/…`). A password does not cover it. Someone who changes the app's name in a sealed link changes what opens
it, not what it says.

**A stranger storing files as cards.** A card is a PNG of up to 400 KB, a title of up to 120 characters and up to 300
characters of text. It is served for a month, from the site's own address, to anyone with its id. The server refuses a
post from another site's page or from a form, so no page can use up its reader's daily count. It cannot tell a program
from a browser, so a script can post a picture of anything. The limit is a hundred a day from one address.

**A stranger storing bytes as short links.** The shortener keeps up to 16 KB of opaque bytes per link, for up to a
month, readable by anyone with the id, a hundred a day per address. It cannot tell a document from other ciphertext.
Many addresses get many hundreds. The service's own page opens only links to Tiny Little Office.

**An unlocked phone in someone's hand.** With Save in browser on, they can read every document in the library that has
no password, and open the short links made there until those expire. There is no remote wipe. Turning Save in browser
off on the phone removes them all.

**The map's provider.** The Trip Planner's map is on unless the person turns it off with the Map switch. While a trip is
drawn, in the app or inside another document, the browser asks OpenFreeMap for the map with no referrer. OpenFreeMap
sees the reader's address and which squares of the world the map shows. So opening someone else's trip tells OpenFreeMap
roughly where the trip goes. Place search asks OpenStreetMap's Nominatim when Search is tapped. It gets the words
searched for and the site's origin as the referrer, which its usage policy asks for. Neither gets the page's path or
anything else of the document.

**The operator and the platform.** See What the host can see, below, and Whoever serves the code, above.

## Each design choice, and the threat it answers

| Choice | Threat |
|---|---|
| The document in the fragment, not the path or a query | The host, its logs and every proxy on the way learning the document |
| No accounts, and no server storage of a document except as ciphertext that expires | A breach, a subpoena or a leak. There is only ciphertext to give, without its keys, and the preview cards people chose to make |
| Save in browser off by default. Turning it off erases what it kept | A shared or lost device holding what was done on it |
| Every password made by the app (about 145 random bits). Its key is one HKDF-SHA-256 pass with a random salt, then AES-256-GCM with a fresh IV per edit | The link's holders reading a document whose password they were not given. A sealed document being altered. A person choosing a weak password |
| A password never stored. The key is held in memory for the visit, non-extractable | A device or a backup giving the password away |
| A locked document's title appears only on its own page: not in the tab, history, the library, a kept short link, a post, the embed, the QR file or the share sheet | History, tab sync and other apps telling what a sealed document is |
| A document opened from a locked one (Show as slides, a placed table's Open in new tab) is sealed with the same password | The address and history of the new page holding part of a sealed document |
| A short link's key only in its fragment | The short-link service reading documents |
| No update, no delete and no key for either on a short link | A short link replaced under the people it was sent to |
| Short links expire within a month and are swept every hour | A service keeping ciphertext for good |
| A hundred short links a day per address, counted under a keyed hash kept two days | A stranger using the shortener as free storage. A record of who made links |
| A journal's entries encrypted under a key made from a secret the server never has. Each is bound to its journal, place and kind, and padded to a multiple of 256 bytes. The server keeps only a hash of the write token | The journal service reading a shared document, or moving or forging an entry, or telling a keystroke from a word by its size. A leak of its storage giving anyone a way to write |
| A journal appends only at the next seq, and every copy applies the same order with the same kernel | Two people's edits leaving two different documents |
| A hundred journals a day per address, each keeping about 32 MB (a full one drops what its latest snapshot covers), deleted a year after the last use | A stranger using the journal as free storage |
| No logs in the site or the shortener: observability off, no console calls, both tested | A record of who asked for what |
| The link guard before a document's link that leaves the site | A scam link disguised by its words |
| A document never runs code and is never drawn as a web page | A phishing page served from our domain |
| A document fetches nothing from other sites but a trip's map | Tracking pixels, and a picture's site learning who reads |
| A Content-Security-Policy that lists every host, and no third-party scripts or fonts | Telemetry, and code injected through a document |
| WebCrypto, with no crypto library | A bug or compromise in a dependency that encrypts |

`docs/crypto/journal.md` states two limits of the journal. A reader who also held the server's storage could forge an
entry. A server could show two people two different orders.

## What the host can see

The services run on one Cloudflare account. Cloudflare terminates TLS, so Cloudflare and the account's operator could
see whatever reaches any of them.

- **The site.** Each request for a static file: the reader's IP address, the time, the user agent and the path, which
  names the app (`/sheet/`). Not the fragment, so not the document, its title or its password. Cloudflare keeps
  aggregate traffic counts for the account. Per-request Worker logs are off (`backends/cloudflare/site/wrangler.jsonc`,
  checked by `test/tinier.test.ts`).
- **The cards.** For each preview: the picture, the title, the first words and the app, in the shortener's D1 database
  for a month. They can be read at `/card/<id>.png` and in the tags of `/c/<id>`. The maker's address is counted as the
  shortener counts it, under the site Worker's own `BRAKE_KEY`.
- **The shortener.** For each short link: the ciphertext, its IV and its expiry, in Cloudflare D1 until it expires. For
  each address that made a link: a count, kept two days, under `sha256(BRAKE_KEY ‖ day ‖ address)`. `BRAKE_KEY` is a
  secret of the deployment and is never in the repository. Without the key a row says nothing of the address. **Whoever
  has the key can hash every address and so find which ones made links that day, and how many.** The address of a
  request is not written down.
- **D1's history.** D1 keeps a point-in-time history of the database for a limited window (Time Travel). The account's
  operator can restore a deleted row from it until the window passes.
- **The journal.** For each journal: its id, the hash of its write token, its entries' ciphertext with their IVs, seqs
  and kinds, and when it expires. They are in a Durable Object's own SQLite database until a year after the last use.
  Counts of journals made are kept as the shortener's are. Never a key, so never a word, an author or the app. Details:
  `docs/crypto/journal.md`.

None of them can see a password, who a link was sent to, or the words of a document, except the words on a card. None
can see that a given person opened a given document, but someone could try to match the times and addresses of requests.

## Checking it yourself

Each item below can be checked by a stranger.

- **What leaves your browser.** `docs/network.md`, and `/network` on the site, list every request the site can make,
  when it happens, what it carries and what stops it. Both are generated from `src/kit/core/network.ts`, and every
  module that asks the web takes its host from there. `scripts/headers.ts` writes `connect-src` and `img-src` from the
  same list (`test/csp.test.ts`). `test/network.test.ts` reads the source and fails if a host is missing from the list
  or the page is stale. It does not read the built site.
- **No telemetry.** `test/network.test.ts` fails if any of 22 analytics, error-reporting, font, tag-manager or
  session-recording hosts appears in `src/`, `backends/`, `public/`, `index.html`, `vite.config.ts` or
  `backends/cloudflare/site/wrangler.jsonc`.
- **Reproducible builds.** Two builds of one commit are the same bytes. `npm run build:verify` builds the commit twice
  in fresh checkouts and prints the first difference. CI runs it.
- **The live site is this code.** The site names its commit in `/version.json`, in About and at the foot of the home
  page. `npm run verify-deploy -- <url> [commit]` builds that commit, fetches every file but `_headers`, compares them,
  and exits 1 on any difference.
- **Attested releases.** A deploy runs from a `v*` tag on a public GitHub runner with a public log. The run compares the
  live site with the build, builds the tag again, and attests `dist/**` and an archive of it. Every action is pinned by
  its commit hash (`test/deploy.test.ts`). `docs/self-host.md`, "How tinylittleoffice.com is deployed", says how to
  check one.
- **Dependencies.** `docs/dependencies.md` gives each one's exact version, license, reason and size.
  `test/dependencies.test.ts` keeps it current. Nothing is vendored minified, the lockfile is committed, and CI runs
  `npm audit` with no ignores. The fonts are IBM's own woff2 files, copied as released into `public/fonts/`.
- **Only ciphertext leaves.** `test/browser/egress.test.ts` makes a short link, seals a document, edits it and opens
  both in a real browser, and records every request. No word of the document, no link, key or password may appear in an
  address, header or body, plain or encoded, whole or in twelve-byte pieces. The only request that writes is the
  shortener's POST of `{c, iv, ttl}`. What the page keeps on the device is searched the same way. The test also makes
  leaks on purpose and must find each. It does not cover what carries the link: a chat, a synced history or a bookmark.
- **The encryption.** All of it is in `src/kit/share/box.ts`, about sixty lines over WebCrypto. `test/lints.test.ts`
  fails on any other use in what ships, except a listed few, each with its reason, and on `Math.random` anywhere.
  `docs/crypto/password.md`, `docs/crypto/short-links.md` and `docs/crypto/journal.md` give the byte layouts. The
  vectors in `test/vectors/` are checked by `test/crypto-vectors.test.ts` against the kit and against WebCrypto called
  directly. `test/box.test.ts` checks every one-bit change and every cut.
- **A copy of your own.** `docs/self-host.md` deploys the same code to your Cloudflare account, or runs it as one Node
  process over one SQLite file (`backends/node/`). Whoever runs that machine sees what Cloudflare would.

The encryption and the shortener have had no independent audit.

## How it is described

Never say that nothing is ever saved. Say what the default is: Save in browser is off, so nothing of a document is kept
on the device or on a server. Turning it on keeps documents and short links on the device, never on a server. A server
holds something only when a person makes a short link, which is encrypted, or shares with a preview, which is not.

For the page's description and the share cards: *A tiny office suite where the link is the document. No accounts.
Nothing is saved anywhere unless you choose to keep it on this device.* Lead with "the link is the document", not "the
URL encodes the document".

## If you find a hole

Report it privately, through the repository's Security tab on GitHub (private vulnerability reporting), not in a public
issue.
