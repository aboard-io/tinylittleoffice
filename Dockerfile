# Tiny Little Office in one container, without Cloudflare (docs/self-host.md, "Without Cloudflare"): the site, its
# short-link service and the journal, as one Node process on three ports with one SQLite file in /data. Built by
# `npm run selfhost:build`.
#
# The build writes the addresses into the pages: SITE (the canonical link, the cards) and TINIER (the short links and the
# Content-Security-Policy). Build again after changing them.

FROM node:24-slim AS build
WORKDIR /src
ARG SITE=http://localhost:8000
ARG TINIER=http://localhost:8001
# The commit being built, for About and /version.json. The image has no .git, so `npm run selfhost:build` passes it from
# the checkout (scripts/version.ts --env).
ARG COMMIT= TAG= BUILT=
ENV VITE_SITE_URL=${SITE}/ VITE_TINIER=${TINIER}/ TLO_COMMIT=${COMMIT} TLO_TAG=${TAG} TLO_BUILT=${BUILT}
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The build without the lint that `npm run build` runs first, because the lint needs git.
RUN npm run build:site

# Only what the process runs: node (without npm and yarn), the build, the server and its services.
FROM node:24-alpine AS node
FROM alpine:3.24
RUN apk add --no-cache libstdc++ && adduser -D -u 1000 node
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production DB=/data/tinier.sqlite PORT=8000 TINIER_PORT=8001 JOURNAL_PORT=8002
COPY --from=build /src/package.json ./
COPY --from=build /src/dist ./dist
COPY --from=build /src/backends/node ./backends/node
COPY --from=build /src/backends/cards/cards.ts /src/backends/cards/site.ts ./backends/cards/
COPY --from=build /src/backends/tinier/tinier.ts /src/backends/tinier/brake.ts /src/backends/tinier/d1.ts /src/backends/tinier/page.html ./backends/tinier/
COPY --from=build /src/backends/tinier/migrations ./backends/tinier/migrations
COPY --from=build /src/backends/journal/journal.ts ./backends/journal/
COPY --from=build /src/backends/postgres ./backends/postgres
COPY --from=build /src/scripts/headers.ts ./scripts/
COPY --from=build /src/src/kit/core/network.ts ./src/kit/core/
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8000 8001 8002
CMD ["node", "backends/node/server.ts"]
