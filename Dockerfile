# One build for the whole monorepo; `--target api` or `--target web` picks the image.
FROM node:22-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# Next bakes the /api/v1 rewrite target in at build time.
ARG API_URL=http://api:4000
RUN API_URL=$API_URL pnpm turbo run build
RUN pnpm deploy --legacy --filter @lifeos/api --prod /out/api

FROM node:22-slim AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/api .
RUN mkdir -p /uploads /secrets && chown node /uploads /secrets
USER node
EXPOSE 4000
CMD ["sh", "-c", "node node_modules/@lifeos/db/dist/migrate.js && node dist/main.js"]

FROM node:22-slim AS web
# Pages rendered on the server read this when they run; the rewrite above has its own copy.
ARG API_URL=http://api:4000
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 API_URL=$API_URL
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone .
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

FROM postgres:16 AS backup
RUN apt-get update && apt-get install -y --no-install-recommends age && rm -rf /var/lib/apt/lists/*
COPY infra/backup.sh /backup.sh
ENTRYPOINT ["bash", "/backup.sh"]
