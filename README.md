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

### Price checks

Wish-list price checks run inside the API once a day for items you turn them on for. Set `PRICE_CHECKS=off` in the
`api` service's environment to stop them entirely.

### Connections

Connect everything on the website, in Settings → Connections; nothing goes in `infra/.env`. LifeOS encrypts them with a key it makes on
first start, kept in `infra/data/secrets/connections.key`. Keep a copy of that file with your backup key: losing it only means
entering the keys again. If you already set `CONNECTIONS_KEY` in `infra/.env`, leave it there; it still wins.
If the page says Connections are off, LifeOS could not write to `infra/data/secrets`; `docker compose logs api` says why.

- **Google (Calendar and one YouTube playlist):** needs a free Google project of your own, once. On console.cloud.google.com: make a project;
  enable *Google Calendar API* and *YouTube Data API v3*; set up the consent screen as External and publish it (left in Testing, Google
  ends the sign-in every 7 days); create an OAuth client of type *Web application* with the redirect address that the Connections page
  shows. Paste its client ID and secret, then press *Sign in with Google*. Google only accepts `localhost` or an `https://` address, such as
  your Tailscale one. The calendars ticked in Google Calendar are copied, read-only, a year back and ahead.
- **GitHub (private repos in Projects):** press *Sign in with GitHub*. The first time, GitHub makes a private app for you that can only read
  repository details, then asks which repos it may see. After *Disconnect*, delete that app in GitHub → Settings → Developer settings.
- **Steam (recent games on Downtime):** get your free key once at steamcommunity.com/dev/apikey, paste it, and sign in through Steam.
- **Deku Deals (Switch games on Downtime):** paste the share link of your wishlist or collection. It is unofficial, so it may stop working; anyone with the link can see the list.
- **TMDB (shows and films):** make a free account on themoviedb.org, then paste Settings → API → *API Read Access Token*. Anime and manga
  come from Kitsu and need no key. This product uses the TMDB API but is not endorsed or certified by TMDB.
- **Obsidian:** install the *Local REST API* community plugin, turn on *Enable HTTP server* in its settings, and paste its key, your vault's name
  and `http://host.docker.internal:27123` (Obsidian and LifeOS on the same PC). Obsidian has to be open for notes to show. To read
  notes while it is closed, leave Obsidian disconnected and set `OBSIDIAN_VAULT_PATH` in `infra/.env` to your vault folder instead.
- **BookOrbit:** in BookOrbit, Settings → You → API keys, make a key with Read access and an expiry. In LifeOS, paste
  BookOrbit's address as the API container reaches it (a LAN or Tailscale address such as `http://192.168.1.20:port`, or
  `http://host.docker.internal:port` when BookOrbit runs in Docker on the same PC) and the `bok_…` key. It syncs every 6 hours.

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
