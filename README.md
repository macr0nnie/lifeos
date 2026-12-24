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

## Run it on your computer

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) running and this repo cloned.

1. Make the settings file. For a first try on this computer only, these lines are enough
   (change the password). On Windows, or if you prefer, copy `.env.example` to `infra/.env` and edit it instead.

   ```bash
   printf 'POSTGRES_USER=lifeos\nPOSTGRES_PASSWORD=pick-a-long-password\nPOSTGRES_DB=lifeos\nWEB_ORIGIN=http://localhost:3000\nRP_ID=localhost\nRP_NAME=LifeOS\n' > infra/.env
   ```

2. Start it (the first build takes a few minutes):

   ```bash
   docker compose -f infra/docker-compose.yml up -d --build
   ```

3. Open http://localhost:3000 and create your passkey. Only the first visitor can create an account.

Stop it with `docker compose -f infra/docker-compose.yml down`. Your data stays in `infra/data`.

### Use it from your phone and other devices (Tailscale)

1. Share it on your tailnet, which gives it an HTTPS address:

   ```bash
   tailscale serve --bg 3000
   ```

2. In `infra/.env`, set `WEB_ORIGIN` to that address (e.g. `https://my-pc.your-tailnet.ts.net`) and `RP_ID` to its
   host name (`my-pc.your-tailnet.ts.net`), then run the `up -d --build` command again.

A passkey only works on the address it was made on. If you made one on `localhost` first, it will not work on the
Tailscale address, and a new one cannot be made while an owner exists. To start over before you have real data:
`docker compose -f infra/docker-compose.yml down`, delete `infra/data`, and start again.

Backups: the database and uploads land in `infra/data/backups` every night; 14 days are kept. Set `BACKUP_AGE_RECIPIENT`
and `BACKUP_COPY_DIR` to encrypt them and keep a copy off the PC. How to do that, restore, and turn on BitLocker:
[docs/SECURITY.md](docs/SECURITY.md).

### Show your Obsidian notes

In `infra/.env`, set `OBSIDIAN_VAULT_PATH` to your vault folder (on Windows with forward slashes, e.g.
`C:/Users/you/Documents/MyVault`), then run the `up -d --build` command again. The Notes page shows them read-only.

### Price checks

Wish-list price checks run inside the API once a day for items you turn them on for. Set `PRICE_CHECKS=off` in the
`api` service's environment to stop them entirely.

Connections (Settings → Connections) need a key that encrypts the stored API keys. Make one and add it to `infra/.env`,
then restart: `openssl rand -base64 32` in Git Bash (or in PowerShell 7:
`[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))`), as `CONNECTIONS_KEY=…`. Keep a copy with your
backup key. Losing it only means pasting the API keys again.
- **BookOrbit:** in BookOrbit, Settings → You → API keys, make a key with Read access and an expiry. In LifeOS, paste
  BookOrbit's address as the API container reaches it (a LAN or Tailscale address such as `http://192.168.1.20:port`, or
  `http://host.docker.internal:port` when BookOrbit runs in Docker on the same PC) and the `bok_…` key. It syncs every 6 hours.
- **AniList and IMDb** are one-time imports on the Downtime page: your AniList username (the list must be public), or IMDb's
  ratings/watchlist CSV export.
- **Downtime search:** anime and manga come from Kitsu and need no key. For shows and films, make a free account on
  themoviedb.org, copy Settings → API → *API Read Access Token* into `infra/.env` as `TMDB_TOKEN=…`, and restart. This product uses
  the TMDB API but is not endorsed or certified by TMDB.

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
