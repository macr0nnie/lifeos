# Keeping your LifeOS data safe

Plain English. Last reviewed 22 December 2026 (milestones 0–12); encryption added 2 January 2027.

## The short version

LifeOS keeps your data private on the way in and out: only you can sign in, and only your own devices can reach it,
over an encrypted connection. What people save is encrypted before it goes into the database or the uploads folder, for
every account, with nothing to turn on. The key sits on the same PC, so BitLocker still has to protect the disk, and you
have to turn that on (step 1 below). Backups are encrypted once you give them a key (step 2).

## What already protects you

**Signing in**
- A passkey, or a username and password you add under account menu → **Your account**. Passwords have 15 characters or more, and only a salted
  scrypt digest is kept, so a copy of the database doesn't show them. LifeOS allows 6 password tries a minute in total, so someone who can open
  the address could also keep you waiting.
- Adding or changing a password asks for your passkey or current password, and signs out your other devices. Adding a passkey only needs a
  signed-in browser, so don't leave one open where others can use it.
- *Remember me* keeps a device signed in for 30 days (`SESSION_TTL_DAYS`). Without it, closing the browser signs you out, and a day always does.
- The first visitor creates the owner's account. After that, nobody can register without a key from the owner (account menu →
  **People**). A key works once, stops after 14 days, can be withdrawn while unused, and is kept only as a SHA-256 hash.
- People you invite can't see your data or each other's in the app. The database shows you only encrypted text, but you
  have the key on the server, so you could open theirs; the join page says so.
- You can stop someone's account on the same page. They are signed out and can't get in until you turn it back on; nothing is deleted.
  Their connected calendars and price checks keep updating in the background.
- Someone who lost their passkey or password gets back in with a recovery key that each person makes for themselves (**Your account**). It works
  once, removes their old passkeys and password and signs out their other devices. LifeOS keeps only its hash.
- For someone without that key either, you can make a reset link under **People**, after your own passkey or password. It works once, for 24 hours, and
  does the same. Whoever has the link gets the account, so send it to that person only. LifeOS shows them that you made one until they press *Got it*.
- **Your account** lists where someone is signed in and can sign one device out. *Last used* is right to about 10 minutes.
- `/privacy` says in plain words what others can see and what leaves LifeOS. Change it when either changes.
- Making a recovery key and deleting an account ask for the passkey or password again. Only the first key, made during the welcome steps right after joining, does not.
- **Your account** also downloads everything a person saved, without connection keys, and deletes an account with its files. Backups made before
  that keep a copy until they are replaced. The owner's account can't be deleted there: the next oldest would become the owner.
- When you sign in, the browser gets a random session cookie. Scripts on the page can't read it (httpOnly), it is
  only sent over HTTPS when you use the Tailscale address (Secure), and other sites can't send it with their own
  requests (SameSite). The database keeps only a fingerprint (SHA-256 hash) of it, so a copy of the database can't
  be used to sign in as you.
- Sessions end after 30 days. **Sign out on every device** (the screen-with-a-cross button next to Sign out) ends
  every session at once, for example after you lose a phone.
- Signing in is rate-limited (20 tries a minute), and so is everything else (300 requests a minute).

**In the database and on the disk**
- Titles, notes, names, usernames, links, amounts, health numbers, tables and uploaded files are encrypted (AES-256-GCM) before they are stored, and so are the
  copies kept for syncing and old versions of notes. Each value also carries a check, so a changed one is refused instead of shown.
- Still readable in the database: ids, dates and times, fixed choices (kind, status, category), on/off switches, repeat rules, places in a list, XP, and
  file paths made of ids. LifeOS finds and sorts by these. `apps/api/test/encryption.test.ts` holds the exact list and fails when a new column isn't encrypted.
- This protects a copied database, a look inside it and a lost unencrypted backup. It does **not** stop someone who controls the computer LifeOS runs on:
  LifeOS needs the key there to answer, sync in the background and let people back in after a lost password.
- What was saved before this came is encrypted two minutes after the first start, in the background. Old backups and the `…_before_…` databases
  that a restore leaves behind stay as they were until they are deleted.

**The data key**
- LifeOS makes `infra/data/secrets/data.key` on its first start. **Without it nobody can read what was saved, you included.** Keep a copy in your password
  manager with the backup key.
- Encrypted backups hold the key too, so your backup key is enough to get everything back. Backups that aren't encrypted leave it out: those need your copy.
- With the wrong key LifeOS doesn't start, and `docker compose logs api` says why. Put the right file back; don't delete anything.

**Reaching it**
- The website only listens on your PC itself (`127.0.0.1:3000`). The database and API are not reachable from outside
  Docker at all.
- Your phone and other devices reach it over Tailscale, which encrypts everything (WireGuard), with HTTPS from
  `tailscale serve`. Nothing is open to the internet.
- Every change has to come from the LifeOS page itself (Origin check), so another website can't make changes
  in your name. Other sites also can't show LifeOS inside a frame to trick you into clicking.

**Inside the app**
- Every request is checked against a fixed list of allowed fields (Zod), and every query is limited to your own
  account. Tests check that a second account can't see or change the first one's data.
- Your Obsidian vault, project files folder, BookOrbit, backup status and anything else on the computer LifeOS runs on belong to the owner: the
  oldest account. Another account sees no vault or project folder and can't connect Obsidian or BookOrbit, which could otherwise be used to
  reach your home network.
- Uploads: PDF, PNG, JPG, GIF, WebP, Markdown and text only, up to 10 MB, checked by the file's first bytes rather
  than its name (so a renamed program is refused; SVG is refused). Files are served only to you, signed in, with
  settings that stop the browser running anything inside them.
- Notes and Markdown files kept in LifeOS are shown as plain text. Obsidian notes are rendered from Markdown, but HTML
  inside them is never run. Pictures from the vault are shown; pictures on the web are not loaded. LifeOS never turns your text into raw HTML.
- Connected through the Local REST API plugin, Obsidian's key could also change notes; LifeOS only sends reads with it. On the
  same PC that traffic stays on the PC; over a network, plain HTTP would expose the key, so use Tailscale.
- With `OBSIDIAN_VAULT_PATH` instead, LifeOS reads and writes files anywhere in your vault, never `.obsidian` or other hidden
  folders, and refuses paths or symlinks that lead out of it. A project's notes stay inside the folder you pick for them. Deleting
  moves the file to the vault's own `.trash`. The vault is not part of the LifeOS backups, but the text a note had before an edit is kept
  in the database.
- With `PROJECT_FILES_PATH`, that folder is mounted read-only. A project shows only the subfolder with its own name, with the same rules as
  the vault and the same type checks as uploads. Point it at a folder made for LifeOS, not your whole Drive. It is not part of the backups.
- Links you save must start with `http://` or `https://` (`obsidian://` for Obsidian notes), so a saved link can't
  run code.
- Price checks fetch shop pages from the server, so they are guarded: only normal web addresses on normal ports,
  never your PC, your home network, your Tailscale devices or cloud metadata addresses, checked again after every
  redirect, with size and time limits. (This review closed one gap: an old-style IPv6 spelling of "this computer",
  `[::127.0.0.1]`, used to get through.)
- Bank CSV, Keep and calendar imports are read in your browser and sent as checked rows with size limits.
- Dependencies: `pnpm audit --prod` finds no known problems in what LifeOS ships. The full audit lists one moderate
  issue in a developer-only tool (esbuild inside drizzle-kit, about esbuild's own dev server, which LifeOS never runs).
  It is not in the Docker images.

**Connections to other services**
API keys and sign-ins (BookOrbit, TMDB, RAWG, Pixabay, Pexels, SerpApi, Obsidian, Google, GitHub, Steam) are encrypted (AES-256-GCM) with a key LifeOS makes itself in `infra/data/secrets` (or
`CONNECTIONS_KEY` in `infra/.env`), not the data key, and never in the database or its backups (`docs/specs/connections.md`). The page never shows a saved key again, and Disconnect deletes it. LifeOS never
stores your passwords or cookies for other sites. The BookOrbit address may be on your home network or tailnet, because
you set it yourself; LifeOS only sends the key there, never follows a redirect elsewhere, and only reads. Searching Downtime sends the words you type to
Kitsu and Open Library, to TMDB when you have connected it, and to RAWG (or Wikidata, when RAWG is not connected). Covers load in your browser straight
from Kitsu's, TMDB's, Open Library's, RAWG's or Steam's image server, so that server sees your IP address when you open Downtime.
Searching photos on Boards sends the words you type to Pixabay (or Pexels, if only that is connected), and the results load straight from its image server. Searching Google Images sends the words to SerpApi, which asks Google and says it keeps searches for 31 days; only the site of a picture you save is contacted, by LifeOS. A photo you save is copied to LifeOS.
Signing in happens on Google's, GitHub's or Steam's own page. LifeOS asks only for read access, except on Google Drive and for GitHub issues: it may write issues in the
repositories you choose, and does so only for projects where you turned on *Send to GitHub*. Issues in a public repository can be read by anyone. LifeOS accepts the return only once, for the user who pressed the button.

Google Drive has its own sign-in with Google's narrowest Drive permission (`drive.file`): LifeOS can add files, and can reach only the files it made or that you picked in
Google's own window. If a project's notes live in Drive, LifeOS edits those Docs and Sheets, and deleting a note moves it to Drive's trash, where Google keeps it for
30 days; a file you picked only loses its shortcut. Archiving a project leaves its files in Drive. Files there are stored by Google, outside LifeOS and its
backups, but the text a Doc had before an edit is kept in the LifeOS database.

## What you need to do

### 1. Turn on BitLocker (the important one)

Your database, uploads and backups sit as normal files in `infra/data` (and inside Docker Desktop's own disk image
on `C:`). If someone takes the PC or its drive, BitLocker is what stops them reading those files.

1. Start menu → search **Manage BitLocker** → **Turn on BitLocker** for `C:` (and for any drive that holds the
   LifeOS folder).
2. Save the **recovery key** somewhere that is not this PC: your Microsoft account, a printout, or a password manager.
3. Let it finish encrypting. You can keep using the PC meanwhile.

I'm not certain which Windows edition you have. BitLocker comes with Windows Pro. On Windows Home, look for
**Settings → Privacy & security → Device encryption** instead. Some PCs have it and some don't. If neither shows
up, tell me and we'll look at the options.

### 2. Encrypt your backups and keep a copy off the PC

Every day the `backup` container saves the database and your uploads into `infra/data/backups` and keeps 14 days.
Without a backup key those files are only compressed. What people saved and uploaded is still encrypted in them, and can't
be opened without `data.key`, which such a backup leaves out. To encrypt whole backups, with that key inside, use [age](https://github.com/FiloSottile/age):

1. Install age (`winget install FiloSottile.age`, or download it from its GitHub releases page) and run:
   ```
   age-keygen -o lifeos-backup-key.txt
   ```
   It prints a line `Public key: age1…`.
2. Move `lifeos-backup-key.txt` **off this PC**: a password manager, a USB stick you keep elsewhere, or a printout.
   Anyone with this file can read your backups. If you lose it, you can't restore them.
3. In `infra/.env` set:
   ```
   BACKUP_AGE_RECIPIENT=age1…            # the public key from step 1 (safe to keep on the PC)
   BACKUP_COPY_DIR=D:/LifeOS-backups     # a USB drive or a OneDrive/Google Drive folder
   ```
4. Restart: `docker compose -f infra/docker-compose.yml up -d --build`.

Encrypted files end in `.age`, and copies of them go to `BACKUP_COPY_DIR`, where 30 days are kept. Backups that
aren't encrypted are never copied there. A cloud folder is fine for the `.age` files, because they're useless
without the key.

### 3. Keep `infra/.env` private

It holds the database password and, later, `CONNECTIONS_KEY`. `infra/data/secrets` next to it holds the data key. Git already ignores
both (`.gitignore`), so they aren't uploaded with the code. Don't paste them into chats, screenshots or issues. Keep a copy of both with your backup
key, because you need them to rebuild on a new PC.

### 4. Keep things updated

Install Windows updates, and keep Docker Desktop and Tailscale up to date. In the Tailscale admin console, remove
devices you no longer use.

## Restoring from a backup

GitHub's checks make an encrypted backup and restore it with these commands on every change. In the LifeOS folder, with your key file at hand and the
day you want:

```
docker compose -f infra/docker-compose.yml stop api web
docker compose -f infra/docker-compose.yml run --rm --build -T restore 2026-12-29 < lifeos-backup-key.txt
docker compose -f infra/docker-compose.yml up -d
```

The files have to be in `infra/data/backups`. A wrong key, a damaged file or a backup that doesn't load changes nothing. The database from before stays
beside the restored one, under a name the command prints. Uploaded files are put back, and newer ones stay. Leave out `< lifeos-backup-key.txt` for a
backup that isn't encrypted; that one needs its `data.key` in `infra/data/secrets` already. An encrypted one brings its own, and the key from before stays
beside it as `data.key.before-…`. In PowerShell, `<` doesn't work: use Git Bash.

## If the PC is lost or stolen

1. **Tailscale admin console → remove the PC.** Your devices can no longer reach it, and it can no longer reach them.
2. With BitLocker on and the PC off or locked, the thief can't read the disk. Without BitLocker, assume they can read
   everything in LifeOS.
3. Once connections exist: revoke LifeOS's access at each service (BookOrbit, TMDB, Pixabay, Pexels, SerpApi, Google, GitHub, Steam…) from that service's
   settings page.
4. Rebuild on a new PC: install Docker and Tailscale, clone LifeOS, put back `infra/.env`, start it once, then follow
   **Restoring from a backup** using the off-PC copy and your key. Your passkey still works if the new PC uses the
   same Tailscale name (`RP_ID`). Otherwise, remove it after restoring and create a new one (README, "Use it from your
   phone and other devices").

## If a phone or laptop is lost

1. Tailscale admin console → remove that device. Without Tailscale it can't reach LifeOS at all.
2. In LifeOS, press **Sign out on every device**, then sign back in where you are.
3. If you used a passkey stored only on that device, it's gone with it. Passkeys synced through your Google or Apple
   account keep working on your other devices.

## Known limits

- The data key is on the same PC as the database. Someone who can use your unlocked, signed-in Windows account can
  take both and read everything. BitLocker protects the disk when the PC is off or locked, not while you're signed in.
- The HTTPS certificate from `tailscale serve` is public, so your PC's Tailscale name (not its contents) shows up in
  public certificate logs. I believe this is how Tailscale's HTTPS works, but check Tailscale's own docs if it matters.
- Price checks show shops your PC's internet address. They identify themselves as `LifeOS-PriceCheck/1.0` and follow
  each shop's robots.txt.
