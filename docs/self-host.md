# Running your own copy

You can run Tiny Little Office on your own Cloudflare account, or as one process on any machine with Node or Docker
([Without Cloudflare](#without-cloudflare-one-process-and-sqlite)). Your copy needs no data from ours, because a
document is its link. A link made on one copy opens on another: any copy can read the part after `#`. On Cloudflare this
takes about thirty minutes, most of it waiting for a certificate.

## What you are deploying

| Worker | Config | What it is | Storage |
| --- | --- | --- | --- |
| the site | `backends/cloudflare/site/wrangler.jsonc` | `dist/` as static files with the headers in `dist/_headers`. A small Worker (`backends/cards/`) runs only for `/card` and `/c/<id>`, the preview cards | D1: the `cards` table, in the shortener's database |
| tinier | `backends/cloudflare/tinier/wrangler.jsonc` | the short links: encrypted, a hundred a day per address (docs/crypto/short-links.md) | D1: the links and the daily counts. An hourly cron deletes what has expired, cards too |
| the journal | `backends/cloudflare/journal/wrangler.jsonc` | for pages built on the library: a document several people edit, or a person's own store, encrypted (docs/crypto/journal.md). A hundred new journals a day per address | a Durable Object for each journal, with its own SQLite database. The daily counts are in the shortener's D1 database |

Each has `observability` off, so there are no logs, and `workers_dev` off, so there is no `*.workers.dev` copy. Turning
logs on lets your copy record its readers.

## What you need

- A Cloudflare account, and a domain whose DNS is on it. Workers, D1 and Durable Objects have free tiers. Check
  Cloudflare's current limits.
- Node 24 or later, and git.

## 1. The code

Fork aboard-io/tinylittleoffice, then:

```sh
git clone https://github.com/<you>/tinylittleoffice.git && cd tinylittleoffice
npm ci
npx wrangler login
```

## 2. Your names

Choose three addresses, for example `office.example.org` (the site), `tinier.example.org` and `journal.example.org`.
Then make three changes:

1. **The routes.** In each of the three `wrangler.jsonc` files, set the `routes` pattern to its address and keep
   `"custom_domain": true`. Cloudflare makes the DNS record and the certificate on the first deploy.
2. **The site the Workers serve.** In tinier's and the journal's `wrangler.jsonc`, set
   `"vars": { "SITE": "https://office.example.org" }`. tinier answers only that site's pages and opens only its links.
   The journal lets only its pages write. Without the var, both use `https://tinylittleoffice.com` and refuse your site.
   The var can name several sites, separated by commas, yours first (docs/mirror.md). A page built on the library that
   uses the journal from another origin needs that origin here.
3. **The build's settings**, in a file `.env.production` (not committed; `.env.example` lists them):

   ```sh
   VITE_SITE_URL=https://office.example.org/        # the canonical link, the share cards, the sitemap and the structured data
   VITE_TINIER=https://tinier.example.org/          # your short links. The build also puts this address in the policy
   ```

## 3. The database and the secrets

```sh
npx wrangler d1 create tinier
```

Put the `database_id` it prints into all three `wrangler.jsonc` files. It is not a secret. The deploy makes the tables,
from `backends/tinier/migrations/`.

Each Worker needs its own `BRAKE_KEY`, a long random string. It keys the hash that daily counts are kept under. Set them
once. Without its key a Worker refuses every request it gets, and the deploy stops.

```sh
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/tinier/wrangler.jsonc
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/site/wrangler.jsonc
openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c backends/cloudflare/journal/wrangler.jsonc
```

To run a Worker on a development machine, put `BRAKE_KEY=<any string>` in the `.dev.vars` file beside its
`wrangler.jsonc` (ignored by git). Then use `npm run tinier:dev`, `npm run journal:dev`, or `npm run site:dev`, which
serves the build in `dist/`. Each applies the migrations to its local database.

## 4. Deploy

The deploy reads three credentials from the environment, or from the checkout's `.env` (ignored by git). It stops before
doing anything if one is missing.

| Name | What |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | an account API token with **Workers Scripts: Edit**, **D1: Edit** and **Account Settings: Read** on the account, and **Workers Routes: Edit** and **Zone: Read** on your zone |
| `CLOUDFLARE_ACCOUNT_ID` | the account's id, from the dashboard's Workers & Pages overview |
| `NPM_TOKEN` | a granular npm token that may publish `packages/doc`. Needed only when `packages/doc/package.json` is not `private`: a copy of your own can set `"private": true` |

```sh
npm run deploy
```

The deploy:

1. checks that each Worker has its `BRAKE_KEY`
2. runs the checks: types, strings, unit and browser tests, the build, and the smoke tests when something on screen changed
3. applies the shortener's migrations
4. deploys the three Workers
5. publishes `packages/doc` to npm if npm does not have its version

`npm run deploy -- --dry-run` runs the checks, prints the steps and deploys nothing. The tests and the build never see
the credentials: the script takes them out of the environment and gives them only to Wrangler and npm.

Then open your site, write something, make a short link and open it in another browser. The published command line works
with your copy: `npx tinylittleoffice link … --site https://your.site/`.

### From GitHub, on a tag

`.github/workflows/deploy.yml` runs the same script on a GitHub runner when a `v*` tag is pushed. In your fork, change
`https://tinylittleoffice.com/` in the workflow to your address, then set these on GitHub:

- **Settings → Environments → `production`**: no required reviewers and no wait timer. Under **Deployment branches and
  tags**, allow only the tag rule `v*`. Put the three credentials in this environment as secrets. Only a run from a `v*`
  tag can then read them. Repository secrets also work, but any workflow on any branch can read those.
- **Settings → Rules → Rulesets → New tag ruleset**: active, for the pattern `v*`, with **Restrict creations**,
  **Restrict updates**, **Restrict deletions** and **Block force pushes**. Let only the **Maintain** role and admins
  bypass it. A `v*` tag deploys, so this decides who can deploy.
- **Settings → Actions → General → Workflow permissions**: **Read repository contents**. The workflow asks for what else
  each job needs.
- **A branch ruleset on `main`** that requires the check `check`, the CI workflow's one job. You can choose it once CI has
  run on `main`.

Then:

```sh
git tag -s v1.0.0 -m "v1.0.0" && git push origin v1.0.0
```

A beta's tag (`v2.0.0-beta.1`) starts no deploy, and `npm run deploy` refuses a beta's version. It would replace the
live site and become npm's `latest`.

### How tinylittleoffice.com is deployed

Every deploy is a `v*` tag on https://github.com/aboard-io/tinylittleoffice. Its log is public: the **Actions** tab, the
workflow **Deploy**, one run per tag. A run:

1. checks out the tag and installs what the lockfile names (`npm ci`), the browsers and the test fonts;
2. runs `npm run deploy`, the only step that gets the three secrets. The npm package is published with **provenance**,
   npm's record of the repository, commit and workflow run that built it. The package's page on npmjs.com shows it, and
   `npm audit signatures` checks it;
3. fetches every file of the live site and fails if one differs from the build (`npm run verify-deploy`);
4. builds the tag again, checks that the bytes are the same, attests them, compares the site once more, and makes the
   GitHub release with the archive and its notes (`scripts/release-notes.ts`).

To check it yourself, from any clone:

```sh
npm run verify-deploy -- https://tinylittleoffice.com/        # builds the commit the site names and compares every file
gh attestation verify tinylittleoffice-v1.0.0.tar.gz -R aboard-io/tinylittleoffice   # the release's archive
```

## 5. Telling copies apart

About and the foot of the home page name the commit or tag a copy was built from. `/version.json` gives the commit, the
tag, the commit's date and the policy's script hashes. Build from a commit you have pushed, so your readers can read the
code your copy runs, build it and compare.

## Keeping up

Pull from this repository into your fork, read what changed, run `npm ci` and deploy again. Documents need no migration.

## Without a short-link service

tinier is optional. Without it, only short links stop working. The Edit link, the Present link, the QR code and the
device's share sheet still work.

## Without Cloudflare: one process and SQLite

`backends/node/server.ts` runs everything as one Node process on three ports. It needs only Node 24 (`node:http` and
`node:sqlite`), and runs the same code as the Workers:

| Port | What | The code it runs |
| --- | --- | --- |
| 8000 | the site: `dist/` with the headers in `dist/_headers`, and the preview cards (`/c/<id>`, `/card`) | `backends/cards/site.ts` |
| 8001 | the short links | `backends/tinier/tinier.ts` |
| 8002 | the journal, for a page built on the library | `backends/journal/journal.ts` |

All three keep their rows in one SQLite file, or in Postgres ([below](#over-postgres)). The process makes the tables as
it starts and deletes expired rows every hour. It logs only the addresses it listens on, and makes no requests of its own.

What differs from Cloudflare:

- There is no edge cache, so every request reaches your machine.
- A short link opens only while your machine runs.
- The backup is the one SQLite file, `data/tinier.sqlite`, or the Docker volume `data`.
- Browsers allow encryption and the offline copy only on `https://` or `http://localhost`. On any other address, put the
  ports behind TLS (a tunnel or a proxy) and use the `https://` addresses below.

With Docker, from a checkout:

```sh
echo "BRAKE_KEY=$(openssl rand -base64 32)" >> .env
npm run selfhost:build   # docker compose build, with the commit for About (plain `docker compose build` names none)
npm run selfhost:up      # docker compose up -d
```

Without Docker:

```sh
VITE_SITE_URL=http://localhost:8000/ VITE_TINIER=http://localhost:8001/ npm run build
BRAKE_KEY=… npm run selfhost   # node backends/node/server.ts, which reads .env if there is one
```

The settings, in the environment or `.env` (`.env.example` lists them):

| Name | Default | What |
| --- | --- | --- |
| `BRAKE_KEY` | none, and it will not start without one | the secret the daily counts are kept under. Any long random string |
| `SITE` | `http://localhost:8000` | the site's address as a browser reaches it, `https://` behind a TLS proxy. The shortener answers only its pages and opens only its links, and only its pages can make a preview card |
| `TINIER` | `http://localhost:8001` | the shortener's address as a browser reaches it. Without Docker, the build reads `VITE_TINIER` instead |
| `PORT`, `TINIER_PORT`, `JOURNAL_PORT` | `8000`, `8001`, `8002` | the ports (in Docker, the ports on the host) |
| `HOST` | `0.0.0.0` | the address all three listen on |
| `DB` | `data/tinier.sqlite` | the SQLite file (in Docker, `/data/tinier.sqlite` on the volume), or a `postgres://` address |
| `IP_HEADER` | none | behind a proxy, the header with the reader's address (`x-forwarded-for`). The last address in it is used, so the daily limits count each reader and not the proxy. Set it only if clients cannot reach the ports except through the proxy (`HOST=127.0.0.1`), because a client can put any address in the header |

`SITE` and `TINIER` are written into the build. If you change them, build again.

### Over Postgres

When `DB` is a `postgres://` address, the rows are kept in Postgres. The client, node-postgres, is not a dependency of
this repository. Install it beside the checkout, and again after each `npm ci`:

```sh
npm install --no-save pg
DB=postgres://office:…@db.example.org/office BRAKE_KEY=… npm run selfhost
```

The process makes the tables (`backends/postgres/postgres.ts`) in the address's own schema, so its user must be allowed
to create them the first time. With Docker, add the client to the image and give the container the address:

```dockerfile
FROM node:24-alpine AS pg
WORKDIR /app
RUN npm install --no-save pg
FROM tinylittleoffice
COPY --from=pg /app/node_modules ./node_modules
```

- Nothing moves rows from a SQLite file to Postgres.
- SQLite overwrites a deleted row in the file. Postgres leaves it to its vacuum, its log and your backups.
- Several processes can share one database. A held read on a journal hears of its own process's entries at once, and of
  another process's within 25 seconds.

For another kind of database, write a script that calls `start(options(process.env), rows)` from
`backends/node/server.ts`, where `rows` is `{ store, journals, close }` (backends/README.md, "Stores").
