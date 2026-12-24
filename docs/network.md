<!-- Generated from src/kit/core/network.ts by scripts/network-doc.ts (npm run docs:network). Do not edit: change the list or the script. -->

# What leaves your browser

Tiny Little Office keeps a document in its link. Opening one asks the site for its own files. This page lists every
request the site can make: when it happens, what it carries, and what stops it. The Content-Security-Policy in
`public/_headers` allows only the hosts listed here, so the browser refuses any other.

## Every request the site can make

| Host | What | When | What it carries | What stops it | Made by | Allowed by |
| --- | --- | --- | --- | --- | --- | --- |
| `tinylittleoffice.com` | The site’s own files: the page, the app file and its stylesheet, an app’s templates when its list opens, a language when it is chosen, and the fonts a page’s words need | while shown | Which file. Never the document, which is after the "#" and stays in the browser | Not opening the site: these files are the app | the whole site | `'self'` |
| `tinylittleoffice.com` | The service worker, /sw.js, while Save in browser is on. It keeps the site’s own files on the device, so the site opens offline | after a tap | Which file. Never the document, which is after the "#" | Turning Save in browser off, which removes the worker and deletes what it kept. It is off by default | kit/share/offline.ts, sw.ts | `'self'` |
| `tinylittleoffice.com` | A preview card, sent to the site’s own /card when you share to Bluesky, Mastodon, X, LinkedIn or the share sheet with “Show a preview of the first page” on. The network fetches it later | on share | A picture of the first page, the title, the first words and the app’s name. Anyone with the card’s id can read them for a month. Never the document or its link | Turning off “Show a preview of the first page” in Share. It is on by default. Edit link, Present link, Email and a document with a password never send one | kit/share/card.ts | `'self'` |
| `tiles.openfreemap.org` | A trip’s map, in the Trip Planner and wherever a trip is drawn (a slide, a page, a card, an export): OpenFreeMap’s style, vector tiles, sprites and fonts | while shown | Which squares of the map are shown, so roughly where the trip goes. No referrer, and nothing else of the document | Turning off Map in the Trip Planner’s bar, which turns it off everywhere. It is on by default. The home page’s pictures of the templates never ask | apps/trip/maplibre.ts, apps/trip/editor.ts, apps/trip/picture.ts, kit/draw/maps.ts | `connect-src` |
| `nominatim.openstreetmap.org` | Place search in the Trip Planner | after a tap | The words searched for, and the site’s origin as the referrer, which Nominatim’s usage policy asks for. Not the page’s path, and nothing else of the document | Not searching. Typing a stop’s place by hand sends nothing | apps/trip/editor.ts | `connect-src` |
| `www.openstreetmap.org` | The credit to OpenStreetMap on a trip’s map, a link | after a tap | Nothing of the document. It opens OpenStreetMap’s copyright page in a new tab | Not following the link | apps/trip/editor.ts, apps/trip/view.ts | none: it opens in a new tab |
| `tinier.tinylittleoffice.com` | Short links: made or opened | after a tap | The long link, encrypted in the browser so the service cannot read it, and how long to keep it | Not making or opening a short link. A long link needs no service | kit/share/short.ts | `connect-src` |
| `github.com` | Links to the site’s source: “GitHub” at the foot of the home page, and the commit this copy was built from, in About | after a tap | Which page of the source. It opens in a new tab, with nothing of the document | Not following the link. The commit’s name comes from the site’s own /version.json | kit/ui/home.ts, kit/ui/drawer.ts, kit/core/version.ts | none: it opens in a new tab |
| `aboard.com` | A link to Aboard, who made the site, at the foot of the home page and in About | after a tap | That the visit came from Tiny Little Office (utm_source=tlo in the address). It opens in a new tab, with nothing of the document | Not following the link | kit/ui/home.ts, kit/ui/drawer.ts | none: it opens in a new tab |
| `pandoc.org` | A link to pandoc’s converter, offered when a file this site does not read (.docx, .odt, .epub…) is dropped here. It turns the file into Markdown, which opens here | after a tap | Nothing. It opens in a new tab, and gets the file only if you choose it there | Not following the link | kit/file/open.ts | none: it opens in a new tab |
| `bsky.app` | Bluesky’s compose box | on share | The document’s title and its link, which holds the whole document | Not choosing that service in Share. It opens in a new tab, and nothing is posted until you post it there | kit/share/share.ts | none: it opens in a new tab |
| `x.com` | X’s compose box | on share | The document’s title and its link, which holds the whole document | Not choosing that service in Share. It opens in a new tab, and nothing is posted until you post it there | kit/share/share.ts | none: it opens in a new tab |
| `www.linkedin.com` | LinkedIn’s share box | on share | The document’s title and its link, which holds the whole document | Not choosing that service in Share. It opens in a new tab, and nothing is posted until you post it there | kit/share/share.ts | none: it opens in a new tab |
| any https address | The compose box of the Mastodon server you name | on share | The document’s title and its link, which holds the whole document | Not choosing that service in Share. It opens in a new tab, and nothing is posted until you post it there | kit/share/share.ts | none: it opens in a new tab |

A document fetches nothing from another site except a trip's map. A picture kept by a host (an `image` fence,
src/doc/image.ts) is drawn on the site as a card with its words, and nothing is fetched. A page built on the library
fetches such a picture from its own host, if that page's own policy allows it.

## More about each

- **The map.** OpenFreeMap needs no key and sets no limit. MapLibre draws the map in the browser. It is a file of the
  site's own, fetched with the first map. The Trip Planner asks for the map while it is on the screen. A trip drawn on
  a slide, a page, an outline's item, a card or an export becomes a picture, made once a visit from only the tiles it
  needs. That picture is written into the file made from it (a card, a PDF, a PNG, a PowerPoint).
- **Short links.** The service holds ciphertext it cannot read. The key is in the short link's fragment, which browsers
  never send (backends/tinier/tinier.ts).
- **A preview.** The shared link carries the card's id in its path (`/c/<id>`, before the "#"). That page is the app's
  page with the card's tags. The card is deleted after a month (backends/cards/cards.ts).
- **Sharing to a service.** Share's Bluesky, Mastodon, X and LinkedIn open that service's own compose box in a new tab.
  No script of theirs runs here. The link is the document, so whoever reads the post can read the document.
- **Fonts and icons.** The site serves them itself. The policy's `font-src` is `'self'`.
- **Offline.** The service worker (`src/sw.ts`) asks only the site, and only for its files. When it is installed it
  keeps the home page, a page for each app, the app file, its stylesheet, the manifest, the icons and the Latin fonts.
  Later it keeps each file a page fetches. It asks the network for a page first, so a visit online is never stale. It
  never keeps a document, or a shared link's `/c/<id>` page.
- **Links.** A link in a document that leaves the site opens only after the reader sees where it goes and chooses Go
  (kit/ui/link-guard.ts). It opens in a new tab with no referrer.

## Telemetry

There is none: no analytics, no error reporting, no fonts or scripts from a CDN and no tag manager.
`test/network.test.ts` reads the source and fails on any such host.

## How this page is kept true

`scripts/network-doc.ts` (`npm run docs:network`) writes it from `src/kit/core/network.ts`. Every module that asks the
web takes its host from that list. `test/network.test.ts` fails when the source names a host that is not on the list,
or when this page is stale. `scripts/headers.ts` writes the policy's `connect-src` and `img-src` from the same list,
and `test/csp.test.ts` checks them.
