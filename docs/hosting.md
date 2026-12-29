# Hosting plan

**Status: approved by the owner on 28 December 2026.** How LifeOS runs, gets updated, is backed up and recovers. Steps and
commands are in the [README](../README.md); security is in [SECURITY.md](SECURITY.md).

## Decisions

| # | Question | Decision | Change it when |
|---|---|---|---|
| 1 | Who uses it? | One person. Other people get a separate public copy ([public-server.md](public-server.md)) | |
| 2 | Where does prod run? | The owner's laptop, in Docker | It needs to work while the laptop is off: move to a rented server |
| 3 | How do devices reach it? | Tailscale only, at `lifeos.<tailnet>.ts.net`. Nothing is open to the internet | Never, for one person |
| 4 | How does the phone get it? | The website, installed on the home screen (README, "Put it on your phone"). It needs internet and the laptop awake | Offline use matters: Phase 2, the Android app |
| 5 | How much may be lost? | At most one day of entries, if backups ran | A day is too much: back up more often |
| 6 | How long may it be down? | A few hours, until the owner can restore it | That's too long: a rented server |

## How it fits together

```
phone, laptop, old Android
        | Tailscale (encrypted, private)
        v
  prod: website -> API -> database, uploads      backup, once a day -> encrypted copy somewhere else
  dev:  website -> API -> its own database       (same laptop, http://localhost:3001, made-up data, no backups)
```

Every device opens the same prod, so there is nothing to sync. Prod and dev share no data, passwords or keys.

## Dev and prod

| | Prod | Dev |
|---|---|---|
| Folder | `lifeos` | `lifeos-dev` |
| Version | `milestone-0-foundations` (the main version) only | Any feature branch |
| Address | The Tailscale address | `http://localhost:3001`, this laptop only |
| Data | Real | Made up; fine to wipe |

## Releasing a feature

1. Build it on its own branch. GitHub's checks must pass; one of them starts the Docker version and makes a backup.
2. Try it in dev.
3. Merge it into the main version.
4. The laptop updates itself once a day, once GitHub's checks have passed on the main version (README, "Test new features in a separate copy", step 3).
   To do it now, run `bash infra/update.sh` in the prod folder. Both back up, update, start and check LifeOS.
5. Open LifeOS, sign in and look at the changed page.

LifeOS is away for a few seconds while the new version starts. If it doesn't start, the update goes back to the old version by itself and doesn't try
that one again; `infra/update.log` says why. The next merge is tried as usual. It also
skips the update while the laptop runs code that isn't in the main version.

**If it starts but something is wrong:** stop the daily update (`powershell -ExecutionPolicy Bypass -File infra/auto-update.ps1 -Off`), return to the
version before (`git switch --detach <version>`, from `infra/update.log`) and start it (`docker compose -f infra/docker-compose.yml up -d --build`). If
the update changed the database, also restore its backup, named `<day>-before-<new version>`; entries made since then are lost. Once a fix is on the main
version, run `git switch milestone-0-foundations`, update and turn the daily update on again.

## Backups

- **What is saved:** the database and uploads, once a day while the laptop is awake; a failed one is tried again. 14 days are kept.
- **How you know:** the account menu shows the last one and whether a copy is off the laptop. Every page warns when it is 2 days old.
- **Must be set up before real use:** a backup key and a folder off this laptop (SECURITY.md, step 2). Without the key, backups stay on this
  laptop only, so losing the laptop loses everything.
- **Not in the backups:** `infra/.env` and `infra/data/secrets`. Keep copies in a password manager with the backup key. Without the secrets, saved
  connections have to be entered again; without the backup key, encrypted backups can't be opened. The Obsidian vault and Google Drive folder
  aren't either: they need their own copies.
- **Practice a restore** into dev after setting this up, then twice a year. Wipe dev afterwards, because it then holds real data.

## When something breaks

| What happened | What to do | What is lost |
|---|---|---|
| Laptop asleep, off or offline | Wake it. Docker Desktop and Tailscale must start when you sign in to Windows | Nothing |
| A bad update | "If it starts but something is wrong", above | Entries since the backup, only if it is restored |
| Laptop lost or broken | SECURITY.md, "If the PC is lost or stolen", then the README's move steps with the off-laptop copy | Up to a day |
| Passkey lost | Sign in with your password, or use your recovery key: *I can’t sign in* on the sign-in page. Without either, on the laptop, remove it and create a new one (README, Tailscale step 3) | Nothing |
| Phone lost | Remove it in Tailscale, then "Sign out on every device" | Nothing |

## Left for later

Recording every change for phone sync (Projects, Content, Learning, Health, gym plans, Meals, Downtime, Home settings and
Connections don't yet) belongs to Phase 2. A rented server, public access and more users wait for the triggers in the table above.

## Before relying on it

- [ ] Prod works at its Tailscale address, on the laptop and the phone
- [ ] The passkey is saved where it syncs, not only on the laptop
- [ ] An encrypted backup has appeared in the off-laptop folder
- [ ] That backup has been restored into dev once
- [ ] Copies of `infra/.env`, `infra/data/secrets` and the backup key are in a password manager
- [ ] BitLocker or Device encryption is on (SECURITY.md, step 1)
- [ ] The laptop stays awake while plugged in, and everything starts again after a restart

Not tested yet: Tailscale, Windows and a real phone. The move and the dev copy were rehearsed on Linux.
