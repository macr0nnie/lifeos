# Hosting plan

**Status: approved by the owner on 28 December 2026.** How LifeOS runs, gets updated, is backed up and recovers. Steps and
commands are in the [README](../README.md); security is in [SECURITY.md](SECURITY.md).

## Decisions

| # | Question | Decision | Change it when |
|---|---|---|---|
| 1 | Who uses it? | One person. No invites, no shared data | Someone else needs their own account |
| 2 | Where does prod run? | The owner's laptop, in Docker | It needs to work while the laptop is off: move to a rented server |
| 3 | How do devices reach it? | Tailscale only, at `lifeos.<tailnet>.ts.net`. Nothing is open to the internet | Never, for one person |
| 4 | How does the phone get it? | The website on the home screen. It needs internet and the laptop awake | Offline use matters: Phase 2, the Android app |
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

1. Build it on its own branch. GitHub's checks must pass.
2. Try it in dev.
3. Merge it into the main version.
4. In the prod folder: note the current version (`git log -1 --oneline`), make a backup, then update.
5. Open LifeOS, sign in and look at the changed page.

**If it goes wrong:** return to the noted version (`git switch --detach <version>`) and start it again. If the update changed the database, also
restore the backup from step 4; entries made since then are lost. That is why step 4 is never skipped.

## Backups

- **What is saved:** the database and uploads, when the backup container starts and every 24 hours after that. 14 days are kept.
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
| A bad update | "If it goes wrong", above | Entries since the backup, only if it is restored |
| Laptop lost or broken | SECURITY.md, "If the PC is lost or stolen", then the README's move steps with the off-laptop copy | Up to a day |
| Passkey lost | On the laptop, remove it and create a new one (README, Tailscale step 3) | Nothing |
| Phone lost | Remove it in Tailscale, then "Sign out on every device" | Nothing |

## Still to build

In this order, each on its own branch:

1. **Docker check on GitHub:** build and start the Docker version on every change and open the sign-in page. The website container could not reach the
   API in Docker, and no check noticed.
2. **Backup status:** show the last good backup in LifeOS and warn when it is over 2 days old. Today a failure is only written to a log.
3. **One update command:** back up, update, start and check prod, stopping if the backup fails.

Left for later on purpose: recording every change for phone sync (Projects, Content, Learning, Health, gym plans, Meals, Downtime, Home settings and
Connections don't yet) belongs to Phase 2. A rented server, public access and more users wait for the triggers in the table above.

## Before relying on it

- [ ] Prod works at its Tailscale address, on the laptop and the phone
- [ ] The passkey is saved where it syncs, not only on the laptop
- [ ] An encrypted backup has appeared in the off-laptop folder
- [ ] That backup has been restored into dev once
- [ ] Copies of `infra/.env`, `infra/data/secrets` and the backup key are in a password manager
- [ ] BitLocker or Device encryption is on (SECURITY.md, step 1)
- [ ] The laptop stays awake while plugged in, and everything starts again after a restart

Not tested yet: Tailscale, Windows, a real phone, and the real backup container. The move and the dev copy were rehearsed on Linux.
