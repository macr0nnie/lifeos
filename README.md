# LifeOS

A private, single-user life dashboard: tasks, habits, calendar, money, health, learning and more.
Next.js web app, NestJS API, PostgreSQL. Sign-in is by passkey only.

## Layout

```
apps/api        NestJS API (/api/v1)
apps/web        Next.js site; forwards /api/v1 to the API
packages/db     Drizzle schema, migrations
packages/shared Types and validation used by both apps
packages/ui     Design tokens (Catppuccin Mocha / Latte)
infra           Docker Compose for running it at home
```

## Run it at home (Docker)

1. Copy `.env.example` to `infra/.env` and fill it in. Set `WEB_ORIGIN` to the address you
   open LifeOS at, e.g. `https://lifeos.your-tailnet.ts.net`, and `RP_ID` to its host name
   (`lifeos.your-tailnet.ts.net`). Passkeys are tied to that name, so pick it once.
2. Start it:
   ```bash
   docker compose -f infra/docker-compose.yml up -d --build
   ```
3. Share it with your devices over Tailscale (gives it HTTPS):
   ```bash
   tailscale serve --bg 3000
   ```
4. Open the address and create your passkey. Only the first visitor can create an account.

Backups: a compressed database dump lands in `infra/data/backups` every night; 14 days are kept.

## Develop

Needs Node 22, pnpm and a local PostgreSQL 16.

```bash
pnpm install
cp .env.example .env            # then edit DATABASE_URL
pnpm build                      # packages must be built before the apps run
pnpm db:migrate
pnpm dev                        # web on :3000, API on :4000
```

Checks:

```bash
pnpm lint && pnpm typecheck && pnpm test   # tests use TEST_DATABASE_URL (default lifeos_test)
pnpm e2e                                   # passkey sign-up and sign-in in a real browser (lifeos_e2e)
```

After changing `packages/db/src/schema.ts`, run `pnpm db:generate` and commit the new migration.
