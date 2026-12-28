# Built from the repository root, after the site build has written its records:
#   docker build -f docs-server/Dockerfile .
# The base is Node alone: the server runs on the telo CLI the index build installs for the current
# edition of sources.yaml.
ARG NODE_IMAGE=node:24-trixie-slim@sha256:af02d57b57719b9657a45199a79264a9437940cd55b3c7b3fc99615654f124a0

# The index, and per telo version its CLI with the standard library warmed: everything the server
# would otherwise fetch while running.
FROM ${NODE_IMAGE} AS build
USER root
RUN mkdir -p /srv && chown node:node /srv
USER node
WORKDIR /srv
COPY --chown=node:node docs-server/package.json docs-server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --chown=node:node docs-server/index ./index
COPY --chown=node:node .cache/site-data/records /tmp/records
COPY --chown=node:node redirects.yaml /tmp/redirects.yaml
RUN node index/build.mjs --records /tmp/records --redirects /tmp/redirects.yaml --out /srv/data

COPY --chown=node:node docs-server/telo.yaml ./
COPY --chown=node:node docs-server/descriptions ./descriptions
COPY --chown=node:node docs-server/check ./check
COPY --chown=node:node docs-server/scripts/start.mjs ./scripts/
# Every module and controller the server itself imports, so it starts with no network.
RUN node scripts/start.mjs install

FROM ${NODE_IMAGE}
USER root
RUN mkdir -p /srv && chown node:node /srv
USER node
WORKDIR /srv
COPY --from=build --chown=node:node /srv /srv
EXPOSE 8080
CMD ["node", "scripts/start.mjs", "--no-cache-write"]
