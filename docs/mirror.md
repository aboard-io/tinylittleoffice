# The mirror on GitHub Pages

A second copy of the site is at **https://aboard-io.github.io/tinylittleoffice/**, so a link still opens when
tinylittleoffice.com is down or rate-limited. It uses GitHub Pages' default address, so it does not depend on our domain
or on Cloudflare.

## What it is

The mirror is the same tag of version 1 as tinylittleoffice.com, built for its own address. After a successful deploy,
`.github/workflows/pages.yml` checks out that tag, runs `npm run build:mirror`, publishes `dist/` to Pages and checks
that the mirror's `/version.json` names the tag. To run it by hand for a deployed tag, use Actions, **Pages mirror**, Run
workflow.

`npm run build:mirror` sets four variables. Without them the build is the site's own.

| Setting | The mirror's | What it does |
| --- | --- | --- |
| `VITE_SITE_URL` | `https://aboard-io.github.io/tinylittleoffice/` | the canonical link, the link-preview tags, the sitemap and the structured data. Its path becomes the installed app's `id` in the manifest |
| `VITE_CSP_META` | `1` | puts the Content-Security-Policy in a `<meta>` in each page, because Pages does not let a site set headers |
| `VITE_CARDS` | `0` | no preview cards |
| `VITE_TINIER` | `https://tinier.tinylittleoffice.com/` | the production shortener |

The code does not know it is under a path. Pages name files relatively, the service worker's scope is its folder, and
`siteOf` (`src/kit/core/route.ts`) finds the site's address from the page's.

## What it lacks

- **Headers.** The policy in the `<meta>` (`scripts/mirror.ts`) lacks what a `<meta>` cannot carry: `frame-ancestors`,
  `report-uri` and `sandbox`. So any site can put the mirror's editor in a frame. There is no `Permissions-Policy`. The
  page's own `<meta name="referrer" content="no-referrer">` still applies. Pages caches every file for ten minutes.
  `'self'` in the policy covers all of `aboard-io.github.io`, which serves every Pages site of the organization.
- **Preview cards.** They need the site's Worker. The Share dialog has no preview switch, and a link previews as its
  app's generic card.
- **Its own shortener.** Short links use `tinier.tinylittleoffice.com`, so they stop when it does. A short link leads
  back to the copy it was made on.
- **Search engines.** `robots.txt` is not at the host's root, so crawlers do not read it. The pages' canonical links name
  the mirror.

## A document link on either host

A document is everything after the `#`. To open a link on the other copy, change what comes before the app's name:

```text
https://tinylittleoffice.com/outline/#/b2/outline/<payload>
https://aboard-io.github.io/tinylittleoffice/outline/#/b2/outline/<payload>
```

For a card link, `https://tinylittleoffice.com/c/<id>#/b2/…`, leave out `c/<id>`: use the mirror's address followed by
the fragment. A link with a password opens on both with the same password.

## The shortener

tinier answers only the sites its `SITE` var names, and opens a short link only under one of them. Separate several with
commas, the site's own first. Each is an origin, or an origin and a path. `backends/cloudflare/tinier/wrangler.jsonc`
names both:

```jsonc
"vars": { "SITE": "https://tinylittleoffice.com,https://aboard-io.github.io/tinylittleoffice" },
```

A change to the var takes effect when tinier is next deployed.

## Turning it on

In the repository's Settings, Pages, choose GitHub Actions as the source, or run
`gh api -X POST repos/aboard-io/tinylittleoffice/pages -f build_type=workflow`. The `github-pages` environment lets only
`main` publish. The workflow runs there and checks out the tag. For a fork, change `MIRROR` in the workflow and the
address in `npm run build:mirror` to `https://<owner>.github.io/<repository>/`.
