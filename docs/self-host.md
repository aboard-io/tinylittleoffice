# Running your own copy

Tiny Little Office runs on anyone's Cloudflare account exactly as it runs at tinylittleoffice.com: the same
code, the same three Workers, nothing of ours in between. Or it runs on any machine with Node or Docker, as one process
over one SQLite file ([Without Cloudflare](#without-cloudflare-one-process-and-sqlite), below). A document is its link, so a copy of your own
needs no data from ours; a link made on one copy opens on another (the part after `#` is the document, and
any copy reads it). This takes about thirty minutes, most of it waiting for a domain's certificate.

## What you are deploying

| Worker | Config | What it is | Storage |
| --- | --- | --- | --- |
| the site | `backends/cloudflare/site/wrangler.jsonc` | `dist/` as static assets, with `dist/_headers` (the Content-Security-Policy), and a small Worker (`backends/cards/`) that runs first only for the home page, each app's page and `/card`: the preview cards a person sends with a link to a network | D1: the `cards` table, in the shortener's database |
| tinier | `backends/cloudflare/tinier/wrangler.jsonc` | the short-link service: ciphertext in, ciphertext out, a hundred links a day per address (docs/crypto/short-links.md) | D1: the links and the daily counts, swept hourly by a cron trigger (the cards with them) |
| the journal | `backends/cloudflare/journal/wrangler.jsonc` | the journal service for a page built on the library: sealed entries in one order, a document several people edit at once or a person's own store (docs/crypto/journal.md); a hundred journals a day per address | a Durable Object a journal, its rows in the object's own SQLite database, swept by its alarm; the daily counts in the shortener's D1 database |

Each has `observability` off and `workers_dev` off: no logs, and no `*.workers.dev` copy. Keep it that way
unless you mean to change what your copy knows about its readers.

## What you need

- A Cloudflare account, and a domain whose DNS is on it (a zone). Workers, D1 and Durable Objects with SQLite
  storage all have a free tier; check Cloudflare's current limits for what your readers will need.
- Node 24 or later, and git.

## 1. The code

```sh
git clone https://github.com/<you>/tinylittleoffice.git && cd tinylittleoffice   # your fork of aboard-io/tinylittleoffice, so your copy is your commits
npm ci
npx wrangler login
```

## 2. Your names

Choose three addresses, for example `office.example.org` (the site), `tinier.example.org` and
`journal.example.org`. Then change ours to yours, in six places:

1. **The routes.** In `backends/cloudflare/site/wrangler.jsonc`, `backends/cloudflare/tinier/wrangler.jsonc` and
   `backends/cloudflare/journal/wrangler.jsonc`, set each `routes` pattern to its address, keeping `"custom_domain": true`.
   Cloudflare makes the DNS record and the certificate the first time it deploys.
2. **The site the Workers serve.** In `backends/cloudflare/tinier/wrangler.jsonc` and `backends/cloudflare/journal/wrangler.jsonc`,
   set `"vars": { "SITE": "https://office.example.org" }`, in place of ours. tinier lets only that site call it, and
   leads a short link nowhere else; the journal lets only its pages write. (Without the var each falls back to
   `https://tinylittleoffice.com`, and your site would be refused.) The files name ours, tinylittleoffice.com and its
   mirror on GitHub Pages; the var may name several, comma-separated, yours first (docs/mirror.md). A page built on
   the library that uses the journal from another origin names that origin here.
3. **The build's settings,** in a file `.env.production` (not committed; `.env.example` lists them):

   ```sh
   VITE_SITE_URL=https://office.example.org/        # the canonical link, the share cards, the sitemap and the structured data
   VITE_TINIER=https://tinier.example.org/          # your short-link service
   ```

4. **The policy.** The build writes the `connect-src` of `dist/_headers` from `src/kit/core/network.ts`, whose
   `tinier` entry names `tinier.tinylittleoffice.com`; a build with `VITE_TINIER` set to an address of its own writes
   that address there instead, so the browser lets the pages reach your tinier and no other.
5. **The brake.** tinier counts its own, a hundred links a day per address, in D1, under a keyed hash: set the
   Worker secret `BRAKE_KEY` (backends/cloudflare/tinier/wrangler.jsonc says how). The site's own Worker (`backends/cards/`, which keeps the
   preview cards a person sends with a link to a network) counts cards the same way under its own `BRAKE_KEY`.
6. **The cards' and the counts' database.** `backends/cloudflare/site/wrangler.jsonc` binds the shortener's database too (the `cards`
   table), and so does `backends/cloudflare/journal/wrangler.jsonc` (the `brakes` table alone): put the same `database_id` in both as in
   `backends/cloudflare/tinier/wrangler.jsonc`.

## 3. The short links' database

```sh
npx wrangler d1 create tinier
```

Put the `database_id` it prints into `backends/cloudflare/tinier/wrangler.jsonc` (it is not a secret, but it is your account's,
so a fork that is public will show it). The tables are `backends/tinier/migrations/` (wrangler's numbered
`NNNN_name.sql` files, the directory `migrations_dir` names); the deploy applies the ones the database has not had,
before the shortener ships, so there is nothing to run by hand. Each is safe on a database that has its tables
already, as one made before wrangler kept its record does.

Then give tinier the secret its daily counts are kept under: any long random string, kept nowhere else. This is
the one thing set by hand, once; the deploy checks it is there and stops, saying so, if it is not.

```sh
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/tinier/wrangler.jsonc
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/site/wrangler.jsonc
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/journal/wrangler.jsonc
```

The second is the site's Worker's own, for the preview cards; the third the journal's, for the journals made. Without
its key a Worker answers nothing and says why. On a development machine, put `BRAKE_KEY=<any string>` in
`backends/cloudflare/tinier/.dev.vars` for `npm run tinier:dev`, in `backends/cloudflare/journal/.dev.vars` for `npm run journal:dev` and in
`backends/cloudflare/site/.dev.vars` for `npm run site:dev` (all ignored by git); each applies the migrations to its local database, and
`site:dev` serves the build in `dist/` with the Worker in front, where the dev server sends `/card`.

## 4. Deploy

The deploy reads three credentials from the environment, or else from the checkout's `.env` (ignored by git;
`.env.example` lists them), and stops before it does anything, naming the one that is missing:

| Name | What |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | an account API token (My Profile, or the account's Manage Account → Account API Tokens): **Workers Scripts: Edit**, **D1: Edit** and **Account Settings: Read** on the account; **Workers Routes: Edit** and **Zone: Read** on your zone |
| `CLOUDFLARE_ACCOUNT_ID` | the account's id (the dashboard's Workers & Pages overview shows it) |
| `NPM_TOKEN` | a granular npm token that may publish the command line's package; asked for only when `packages/doc` is not private |

```sh
npm run deploy
```

That checks each Worker's `BRAKE_KEY` is set, runs the checks we run before shipping (the types, the strings, the unit
and browser tests, the build, what the build wrote, and the smoke run on the built site when something on screen
changed), then applies the shortener's migrations, deploys the three Workers in turn, and publishes the command line
to npm when its version is new. `npm run deploy -- --dry-run` makes every check and prints the steps it would
take, and ships nothing. No credential is printed, and none is seen by the tests or the build: the script takes
them out of the environment first and hands them to Wrangler and npm alone.

Last, the deploy publishes the command line to npm, as `tinylittleoffice` (`npx tinylittleoffice lint …`), when
`packages/doc/package.json` has a version npm does not and the checkout's `.env` holds `NPM_TOKEN` (a granular
access token of the npm account that owns the package). Without one it says so and goes on: the site does not
wait for npm. A copy of your own needs no package of its own: `npx tinylittleoffice link … --site https://your.site/`
makes links to your copy.

Open your site, write something, make a short link and open it in another browser.

### From GitHub, on a tag

A fork can deploy the way tinylittleoffice.com does: `.github/workflows/deploy.yml` runs the same script on a
GitHub runner when a tag `v*` is pushed. Put the three names above in the fork's Settings → Secrets and variables →
Actions as repository secrets, make an environment `production` (Settings → Environments; no reviewers needed), and
change `https://tinylittleoffice.com/` in the workflow to your address. The workflows assume these settings, set by
hand on GitHub as aboard-io/tinylittleoffice has them:

- Settings → Environments → `production`: no required reviewers (the tag is the approval), no wait timer;
  **Deployment branches and tags**: selected, the tag rule `v*`, so nothing but a tag deploys. Stronger: keep the
  three secrets in that environment rather than the repository (the workflow reads them the same way), so only a
  run from a tag `v*` can read them at all, not any workflow someone with write access adds on a branch.
- A tag ruleset (Settings → Rules → Rulesets → New tag ruleset): enforcement **Active**, target the pattern `v*`;
  **Restrict creations**, **Restrict updates**, **Restrict deletions**, **Block force pushes**; bypass list: the
  **Maintain** role (and the organization's admins), so only maintainers can create a tag `v*`, and so only they
  can deploy. The workflows assume this ruleset: a tag `v*` that exists is a maintainer's decision to ship.
- Settings → Actions → General → Workflow permissions: leave **Read repository contents** as the default; the
  deploy workflow asks for its own per job: the deploy `contents: read` and `id-token: write` (npm's provenance),
  the release `contents: write`, `id-token: write` and `attestations: write`.
- A branch ruleset on `main` requiring the check `check` (the CI workflow's one job, `.github/workflows/ci.yml`:
  every check a deploy runs, then the lints, the advisories and the build made twice), chosen once CI has run on
  main once.

Then:

```sh
git tag -s v1.0.0 -m "v1.0.0" && git push origin v1.0.0
```

### How tinylittleoffice.com is deployed

A beta's tag (`v2.0.0-beta.1`) starts no deploy, and `npm run deploy` refuses a beta's version: either would put it in
the live site's place and make it npm's `latest`.

Every deploy of tinylittleoffice.com is a tag `v*` on https://github.com/aboard-io/tinylittleoffice, and its whole
log is public: the repository's **Actions** tab, the workflow **Deploy**, one run per tag. A run:

1. checks the tag out and installs what the lockfile names (`npm ci`), the browsers and the fonts the tests measure in;
2. runs `npm run deploy` with the three secrets, which only that step is given: the checks, the shortener's
   migrations, the site, the shortener, the journal, and the command line on npm, published with **provenance** (npm's record
   of the repository, the commit and the workflow run that built the package, vouched for by the runner's identity:
   the package's page on npmjs.com shows it, and `npm audit signatures` checks it); a prerelease (1.1.0-next) is
   published under its own tag, `next`, and `latest` is moved to it, so `npx tinylittleoffice` is always the newest;
3. fetches every file of the live site and compares it with the build (`npm run verify-deploy`), and fails the
   run if one differs;
4. builds the tag again, shows it is the same bytes, attests it, checks once more that it is what the site
   serves, and makes the GitHub release with the archive and its notes (`scripts/release-notes.ts`: the commit,
   the policy's script hashes, how to check them).

To check it yourself, from any clone:

```sh
npm run verify-deploy -- https://tinylittleoffice.com/        # the commit the site says it runs, built here and compared file by file
gh attestation verify tinylittleoffice-v1.0.0.tar.gz -R aboard-io/tinylittleoffice   # the release's archive, built by that workflow
```

## 5. Telling copies apart

A copy of your own is not ours, and its readers deserve to know which one they are reading. The About
dialog (the menu, then About) names the commit the copy was built from, linked to that commit in the
repository it came from; the site serves the same as `/version.json` (the commit, the tag, the build time
and the policy's script hashes; docs/threat-model.md, "Checking it yourself"), and the home page's foot ends
with its tag or commit. Build from a commit you have pushed, so
anyone can read the code your copy runs, and anyone can build it again and compare.

## Keeping up

Pull from this repository into your fork, read what changed, `npm ci` and deploy again. A document needs no
migration: the format is read leniently and written the same way on every copy.

## Without a short-link service

It is optional. Without tinier, the short link is the one thing that does not work: Share still copies
the Edit link and the Present link, draws the QR code and hands the link to the device's share sheet.

## Without Cloudflare: one process and SQLite

The same code runs on one machine as one Node process, with nothing in front of it and nothing to install beyond
Node 24 (Paul, issue #7: "ideally it would just all be JS + sqlite instead of something heavy like nginx"):
`backends/node/server.ts`, on three ports, built on `node:http` and `node:sqlite`, which Node has built in.

| Port | What | The code it runs |
| --- | --- | --- |
| 8000 | the site: `dist/`, each file with the headers `dist/_headers` gives it (the Content-Security-Policy reaches the browser as the file says it), and the preview cards (`/c/<id>`, `/card`) | `backends/cards/site.ts`, as the site's Worker runs it |
| 8001 | the short links | `backends/tinier/tinier.ts`, as tinier's Worker runs it |
| 8002 | the journal, for a page built on the library | `backends/journal/journal.ts`, as the journal's Worker runs it in a Durable Object a journal |

All three keep their rows in one SQLite file, through the same statements the Workers run on D1 and in the objects
(`backends/tinier/d1.ts`, over `backends/node/sqlite.ts`); the tables are `backends/tinier/migrations/` and the journal's
`SCHEMA`, applied each time it starts. Or in Postgres ([below](#over-postgres)). The hourly sweep runs in the process. Nothing is logged but the addresses it
listens on, and it fetches nothing.

**What works:** everything: every app, Share, short links, preview cards, the offline copy.

**What differs:** there is no edge cache, so every card page is read from the file and every request reaches your
machine; the card pages and the short links are on your box, not ours, and a short link made on it opens only while it
runs; the backup is the one SQLite file (`data/tinier.sqlite`, or the Docker volume `data`); and the commit a Docker
build was made from is not named in About, since the image is built from the files without their history. A
browser keeps short links, passwords and the offline copy to a secure page: `https://`, or `http://localhost`.
On any other address, put the ports behind TLS (a tunnel, or a proxy that ends TLS) and give the `https://`
addresses below.

With Docker, from a checkout:

```sh
echo "BRAKE_KEY=$(openssl rand -base64 32)" >> .env
npm run selfhost:build   # docker compose build: npm ci and the build in one image, then a small one with node and dist/ alone,
                         # About naming the commit checked out (scripts/version.ts --env; plain `docker compose build` names none)
npm run selfhost:up      # docker compose up -d: the site on :8000, the short links on :8001, the journal on :8002, the file on the volume data
```

Without Docker, the build and the process:

```sh
VITE_SITE_URL=http://localhost:8000/ VITE_TINIER=http://localhost:8001/ npm run build
BRAKE_KEY=… npm run selfhost   # node backends/node/server.ts, reading .env if there is one
```

The settings (`.env.example` lists them; compose reads the checkout's `.env`):

| Name | Default | What |
| --- | --- | --- |
| `BRAKE_KEY` | none: it will not start without one | the secret the daily counts are kept under (a hundred links and a hundred cards a day per address); any long random string, kept nowhere else |
| `SITE` | `http://localhost:8000` | the site's address as a browser reaches it: the one origin the shortener answers, and where a short link leads; Docker builds the pages for it too |
| `TINIER` | `http://localhost:8001` | the shortener's address as a browser reaches it, which Docker builds into the pages and their policy (`VITE_TINIER` to a build without Docker) |
| `PORT`, `TINIER_PORT`, `JOURNAL_PORT` | `8000`, `8001`, `8002` | the three ports (in Docker, the ports on the host) |
| `DB` | `data/tinier.sqlite` | the SQLite file (in Docker, `/data/tinier.sqlite` on the volume), or a `postgres://` address ([below](#over-postgres)) |
| `IP_HEADER` | none | behind a proxy, the header that names the reader's address (`x-forwarded-for`): the last address in it, the one the proxy appended, so the brake counts each reader and not the proxy. With it set, let the ports be reached through the proxy alone (`HOST=127.0.0.1`, or the proxy's network), since a client that reaches them directly names any address it likes |

`SITE` and `TINIER` are written into the build: change them and build again.

### Over Postgres

The same process keeps its rows in Postgres when `DB` is a `postgres://` address. The client is node-postgres, which
this repository does not depend on: install it beside the checkout (again after each `npm ci`).

```sh
npm install --no-save pg
DB=postgres://office:…@db.example.org/office BRAKE_KEY=… npm run selfhost
```

The tables (`backends/postgres/postgres.ts`) are made as it starts, in the address's own schema, so the user needs to
create tables there the first time. With Docker, add the client to the image and give the container the address:

```dockerfile
FROM node:24-alpine AS pg
WORKDIR /app
RUN npm install --no-save pg
FROM tinylittleoffice
COPY --from=pg /app/node_modules ./node_modules
```

Nothing moves the rows of a SQLite file to Postgres. A row that is swept is overwritten in the SQLite file; Postgres
leaves it to its vacuum, its log and your backups. Several processes may share one database: a journal's held read is
then told at once of the entries its own process takes, and of another's within 25 seconds.

A database of another kind, or another client, is a script of your own: `start(options(process.env), rows)` from
`backends/node/server.ts`, where `rows` is `{ store, journals, close }` (backends/README.md, "Stores").
