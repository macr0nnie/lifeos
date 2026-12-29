# LifeOS

A private, single-user life dashboard: tasks, habits, calendar, money, health, learning and more.
Next.js web app, NestJS API, PostgreSQL. Sign-in is by passkey, or by username and password.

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

3. Open http://localhost:3000 and create your passkey. Only the first visitor can create an account; after that, people need a key from the
   account menu → *People*. Make a recovery key under *Your account*: it lets you back in, once, if you lose your passkey or password.

Stop it with `docker compose -f infra/docker-compose.yml down`. Your data stays in `infra/data`.

### Use it from your phone and other devices (Tailscale)

Every device opens this one LifeOS, so there is nothing to sync, but this computer has to be on, awake and online.

1. Install [Tailscale](https://tailscale.com/download) on this computer and on each device, with the same account. Give this computer a name that
   isn't tied to it, so LifeOS can keep its address when it moves to another computer, and share LifeOS on your tailnet:

   ```bash
   tailscale set --hostname=lifeos
   tailscale serve --bg 3000
   ```

2. In `infra/.env`, set `WEB_ORIGIN` to the address it prints, without a `/` at the end (e.g. `https://lifeos.your-tailnet.ts.net`), and `RP_ID` to
   the same without `https://`, then get the newest LifeOS and start it again:

   ```bash
   git pull
   docker compose -f infra/docker-compose.yml up -d --build
   ```

3. A passkey only works on the address it was made on. With a password (account menu → *Your account*), just sign in with that on the new address
   and add a passkey there if you want one. Without a password, remove the old passkey. Your account and data stay:

   ```bash
   docker compose -f infra/docker-compose.yml exec db psql -U lifeos -d lifeos -c "DELETE FROM passkeys" -c "DELETE FROM sessions"
   ```

   Open the new address straight away and choose **Create passkey**: until you do, anyone on your tailnet could take the account. Save the
   passkey somewhere that syncs, such as Google Password Manager on your phone. One kept only on this computer is lost with it.

   If you invited people, don't use that command: it removes their passkeys too, and doesn't let you in while anyone has a password. Everyone,
   you included, adds a password or makes a recovery key first (account menu → *Your account*) and uses that on the new address.

#### Put it on your phone

LifeOS installs from the browser as an app with its own icon and full screen. Do the three steps above first: installing needs the `https://` address.

1. On the phone, turn Tailscale on and open the LifeOS address in Chrome. Sign in with your passkey.
2. Chrome's menu (⋮) → **Add to home screen** → **Install**. On an iPhone: Safari → Share → **Add to Home Screen**.

It is the same LifeOS as on the computer, so it updates with it and needs no store. It doesn't work offline or while the computer is asleep.

Commands with `lifeos` in them assume `POSTGRES_USER` and `POSTGRES_DB` in `infra/.env` are `lifeos`.

### Test new features in a separate copy (dev)

Keep your real LifeOS (prod) in its own folder on the main version, and try new features in a second folder with its own data. Both can run at once.

1. Next to your LifeOS folder, make the dev copy. In its `infra/.env`, `COMPOSE_PROJECT_NAME` and `WEB_PORT` are what keep it apart from prod, so
   check that they are there before starting it. On Windows, use Git Bash:

   ```bash
   git clone https://github.com/macr0nnie/lifeos.git lifeos-dev
   cd lifeos-dev
   printf 'COMPOSE_PROJECT_NAME=lifeos-dev\nWEB_PORT=3001\nBACKUP_STATUS_DIR=\nPOSTGRES_USER=lifeos\nPOSTGRES_PASSWORD=dev-only\nPOSTGRES_DB=lifeos\nWEB_ORIGIN=http://localhost:3001\nRP_ID=localhost\nRP_NAME=LifeOS dev\n' > infra/.env
   ```

2. Pick the branch to try and start it (`web` brings the API and database with it and leaves out the backups; the empty `BACKUP_STATUS_DIR`
   stops LifeOS warning about that):

   ```bash
   git fetch && git switch feature/the-branch
   docker compose -f infra/docker-compose.yml up -d --build web
   ```

   Open http://localhost:3001 and create a passkey just for dev. Use made-up data. Before going back to a branch with fewer database updates, empty
   dev: `docker compose -f infra/docker-compose.yml down`, then delete **lifeos-dev**`/infra/data`.

3. When a feature is good, merge it into the main version. Then update prod, in the **prod** folder (on Windows, use Git Bash):

   ```bash
   bash infra/update.sh
   ```

   It makes a backup, gets the newest main version that passed GitHub's checks, starts it and checks that it answers. If the backup fails, nothing
   is updated; if the new version doesn't start, the old one comes back. Never switch branches in the prod folder: a feature's database update can't
   be undone except from a backup.

   To let Windows do this once a day at 4:00, or as soon as it can when the laptop was off or asleep, run this once in the prod folder. Add `-Off` to stop it:

   ```bash
   powershell -ExecutionPolicy Bypass -File infra/auto-update.ps1
   ```

   What it did is in `infra/update.log`. It leaves LifeOS alone when the running version was built any other way, for example by hand with
   `up -d --build` or by Codex, so that code isn't lost. Once that code is merged, run `bash infra/update.sh` by hand once; it replaces what is running.

Prod should be on its Tailscale address before you use dev. While both are on `localhost`, signing in to one signs you out of the other.

### Make your own changes

Work in the dev copy (`lifeos-dev`, above), never in the prod folder. It shows a change a few seconds after you save the file, without building Docker images.

Once, you need [Node.js 22 or newer](https://nodejs.org/), Docker Desktop, and an empty database for made-up data:

```bash
npm install -g pnpm@10.28.0
docker run -d --name lifeos-dev-db --restart unless-stopped -p 127.0.0.1:5433:5432 -e POSTGRES_USER=lifeos -e POSTGRES_PASSWORD=dev-only -e POSTGRES_DB=lifeos -v lifeos-dev-db:/var/lib/postgresql/data postgres:16
```

1. Start a branch from the newest main version. Name it `feature/…`, `fix/…` or `docs/…`:

   ```bash
   git switch milestone-0-foundations
   git pull
   git switch -c feature/my-change
   ```

2. Start LifeOS, open http://localhost:3001 and edit. Pages are in `apps/web/app`, the API in `apps/api/src`. Ctrl+C stops it.
   If the Docker dev copy is running, stop it first: both use port 3001. If an API change
   doesn't show up, look for `EADDRINUSE` in the output: something else is using port 4000.

   ```bash
   pnpm install
   pnpm dev
   ```

3. Save your work on GitHub. It prints a link that opens a pull request, and GitHub runs all the checks:

   ```bash
   git add -A
   git commit -m "Say what changed"
   git push -u origin HEAD
   ```

After a change to `packages/db/src/schema.ts`, run `pnpm db:generate` and start `pnpm dev` again. To empty the dev database, run
`docker rm -f lifeos-dev-db` and `docker volume rm lifeos-dev-db`, then the `docker run` line again.

Backups: the database and uploads land in `infra/data/backups` every day; 14 days are kept. The account menu
shows the last one, and every page warns when it is 2 days old. Set `BACKUP_AGE_RECIPIENT`
and `BACKUP_COPY_DIR` to encrypt them and keep a copy off the PC. How to do that, restore, and turn on BitLocker:
[docs/SECURITY.md](docs/SECURITY.md).

### Move it to another computer or a server

The new machine needs Docker, Tailscale and this repo cloned. A server needs Linux (Ubuntu, about 4 GB of memory and 40 GB of disk).

1. On the old computer, in the LifeOS folder, stop the app and save everything:

   ```bash
   docker compose -f infra/docker-compose.yml stop web api
   docker compose -f infra/docker-compose.yml exec backup bash /backup.sh once
   ```

   In Git Bash, write `//backup.sh`. Copy `infra/.env`, `infra/data/backups` and `infra/data/secrets` to the same places in the new copy's folder.
   On the new machine, change or empty the folder paths in `infra/.env` (`OBSIDIAN_VAULT_PATH`, `PROJECT_FILES_PATH`, `BACKUP_COPY_DIR`).
   Then run `docker compose -f infra/docker-compose.yml down` here, so the two are never used side by side.

2. On the new machine, load it. **This replaces whatever its LifeOS holds.** Set `DAY` to the newest date in `infra/data/backups`. For encrypted
   files (`.age`), use the commands in [docs/SECURITY.md](docs/SECURITY.md) instead of the `gzip` and `tar` lines. On Linux, put `sudo` before `docker` unless
   your user may run it; on Windows, use Git Bash.

   ```bash
   DAY=2026-12-27
   docker compose -f infra/docker-compose.yml down
   docker compose -f infra/docker-compose.yml up -d --wait db
   docker compose -f infra/docker-compose.yml exec -T db psql -U lifeos -d postgres -c "DROP DATABASE lifeos" -c "CREATE DATABASE lifeos"
   gzip -dc infra/data/backups/lifeos-$DAY.sql.gz | docker compose -f infra/docker-compose.yml exec -T db psql -q -v ON_ERROR_STOP=1 -U lifeos -d lifeos
   mkdir -p infra/data/uploads
   tar -xzf infra/data/backups/uploads-$DAY.tar.gz -C infra/data/uploads
   ```

   Only on Linux: LifeOS runs as user 1000 and can't save into folders that belong to someone else.

   ```bash
   sudo chown -R 1000:1000 infra/data/uploads infra/data/secrets
   ```

3. Give the new machine the address. In Tailscale's admin console, rename or remove the old computer. Then, on the new one (with `sudo` on Linux):

   ```bash
   tailscale set --hostname=lifeos
   tailscale serve --bg 3000
   docker compose -f infra/docker-compose.yml up -d --build
   ```

   With the same address as before, your passkey still works. With a different one, do steps 2 and 3 of the section above.

4. Check your data, and keep the old copy, stopped, until you're happy with the new one. Turn off key expiry for the new machine in Tailscale's admin
   console so it stays reachable. Whoever runs a rented server could read its disk, so encrypt the backups and keep copies elsewhere.

### Price checks

Wish-list price checks run inside the API once a day for items you turn them on for. Set `PRICE_CHECKS=off` in the
`api` service's environment to stop them entirely.

### Show files from Google Drive on a project

1. In Google Drive for desktop, choose **Mirror files**, so Drive is a normal folder on `C:`. A streamed drive such as `G:` probably can't be
   read by Docker (not tested).
2. Make a folder in it for LifeOS, for example `LifeOS`, with one subfolder per project, named like the project. Capitals don't matter.
3. In `infra/.env`, set `PROJECT_FILES_PATH=C:/Users/you/My Drive/LifeOS`, then run the `up -d --build` command again.

The files show under the project's *Links and files*. LifeOS only reads them. Renaming the project or the folder breaks the match until both
names are the same again.

### Connections

Connect everything on the website, in Settings → Connections; nothing goes in `infra/.env`. LifeOS encrypts them with a key it makes on
first start, kept in `infra/data/secrets/connections.key`. Keep a copy of that file with your backup key: losing it only means
entering the keys again. If you already set `CONNECTIONS_KEY` in `infra/.env`, leave it there; it still wins.
If the page says Connections are off, LifeOS could not write to `infra/data/secrets`; `docker compose logs api` says why.

- **Google Calendar and YouTube (one playlist into Learning):** needs a free Google project of your own, once. On console.cloud.google.com: make a project;
  enable *Google Calendar API* and *YouTube Data API v3*; set up the consent screen as External and publish it (left in Testing, Google
  ends the sign-in every 7 days); create an OAuth client of type *Web application* with the redirect address that the Connections page
  shows. Paste its client ID and secret, then press *Sign in with Google Calendar*. YouTube has its own button with the same
  client, so it can be another Google account. Google only accepts `localhost` or an `https://` address, such as
  your Tailscale one. The calendars ticked in Google Calendar are copied, read-only, a year back and ahead.
- **Google Drive (upload project files, keep project notes as Google Docs and Sheets):** uses the same Google project and client. Also enable *Google Drive API*,
  *Google Picker API*, *Google Docs API* and *Google Sheets API* there, then press *Sign in with Google Drive*. LifeOS can only reach files it made or that you picked, not the rest of your Drive.
  Uploads go to `LifeOS/<project>` in your Drive.
- **Google Health (steps, sleep and resting heart rate on Health):** uses the same Google project and client. Also enable *Google Health API* there, then
  press *Connect Google Health* on the Health page. It needs the Google Health app on your phone, signed in to the same personal Google account.
- **GitHub (project cards as issues, private repos in Projects):** press *Sign in with GitHub*. The first time, GitHub makes a private app for you that can read
  repository details and write issues, then asks which repos it may use. If you signed in before cards could be matched with issues, disconnect and sign in again. After *Disconnect*, delete that app in GitHub → Settings → Developer settings.
- **Steam (recent games on Downtime):** get your free key once at steamcommunity.com/dev/apikey, paste it, and sign in through Steam.
- **Deku Deals (Switch games on Downtime):** paste the share link of your wishlist or collection. It is unofficial, so it may stop working; anyone with the link can see the list.
- **Coursera (deadlines in Tasks):** paste the link from Coursera → Settings → Calendar Sync → Other calendar. Anyone with the link can see your deadlines, so it is stored encrypted.
- **TMDB (shows and films):** make a free account on themoviedb.org, then paste Settings → API → *API Read Access Token*. Anime and manga
  come from Kitsu and need no key. This product uses the TMDB API but is not endorsed or certified by TMDB.
- **Obsidian:** install the *Local REST API* community plugin, turn on *Enable HTTP server* in its settings, and paste its key, your vault's name
  and `http://host.docker.internal:27123` (Obsidian and LifeOS on the same PC). Obsidian has to be open for notes to show. This way
  LifeOS only reads. To write notes too, also while Obsidian is closed, set `OBSIDIAN_VAULT_PATH` in `infra/.env` to your vault folder.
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
