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
  test: website -> API -> a copy of prod's data  (same laptop, the same address with :8443 behind it)
  dev:  website -> API -> its own database       (same laptop, http://localhost:3001, made-up data, no backups)
```

Every device opens the same prod, so there is nothing to sync. The three share no database, passwords or keys.

## Live, test and dev

The short version, with a diagram: [environments.md](environments.md).

| | Live (prod) | Test | Dev |
|---|---|---|---|
| Branch | `prod`: moves only when you merge into it | `stage`: GitHub moves it to the newest `dev` that passed all checks | Any |
| Address | The Tailscale address | The same with `:8443`, or `http://localhost:3002` while live is on `localhost` | `http://localhost:3001` |
| Data | Real | A copy of live, renewed when you ask | Made up |
| Installs | By itself, within 15 minutes | By itself, within 15 minutes | What you start |
| Connected accounts, Obsidian vault, Drive folder | Yes | None, so it can't change them | None |

A bar at the top of every page says when you are on the test site. Nobody installs straight onto the live site, Codex and Claude included.

**Setting up** (on Windows, in Git Bash):

1. Live: in its folder, `git fetch && git switch prod && bash infra/update.sh`. By hand it replaces whatever is running, so first make sure that
   code is in `prod`. Then `powershell -ExecutionPolicy Bypass -File infra/auto-update.ps1`. That also removes
   the older daily schedule (*LifeOS update*), which followed the main version. `infra/data` may be a link to the real data.
2. Test, next to it, while live is running:

   ```bash
   git clone -b stage https://github.com/macr0nnie/lifeos.git lifeos-test && cd lifeos-test
   bash infra/test-site.sh
   tailscale serve --bg --https=8443 3002
   powershell -ExecutionPolicy Bypass -File infra/auto-update.ps1
   ```

   `bash infra/test-site.sh` again gives it a fresh copy of the live data; what was entered in it is replaced. If you connect an account on the
   test site, it does change that account, until the next fresh copy.

`auto-update.ps1 -Off`, in the same folder, stops the updates of that site. It works while you are signed in to Windows, and catches up after sleep.

## What GitHub checks

| When | What runs |
|---|---|
| A pull request | Lint, types, the unit and API tests of the packages it changes, the browser tests tagged `@critical`, the browser tests of the pages it changes, and the page pictures if it changes the website |
| A pull request that touches sign-in, accounts, the database or the packages used | The same, plus all browser tests and the Docker checks |
| After merging, on the branch where features come together | Everything once, with the browser tests in four parts at the same time. In Docker: a new database, the `@critical` tests, a backup and a restore. The images are stored for the sites |
| A release that is exactly a version that passed | Nothing again. It only gets its tag |

The update scripts are tested when they, the Dockerfile or the workflows change. Documentation alone is not checked. `.github/what-to-check.sh` decides.

## Releasing a feature

1. Build it on its own branch, with a pull request into `dev`. GitHub's checks must pass.
2. Merge it. Once the checks pass there too, the test site gets it. Database updates run there first, on the copy.
3. Try it on the test site.
4. **Deploy:** open a [pull request from `dev` into `prod`](https://github.com/macr0nnie/lifeos/compare/prod...dev)
   and merge it with *Create a merge commit* (a squash makes the next one conflict). The live site makes a backup and installs it. GitHub names the
   release `v1.0`, then `v1.1` and so on, and lists what is in it under [Releases](https://github.com/macr0nnie/lifeos/releases).
5. Open LifeOS and look at the changed page.

`infra/update.log` in each folder says what was installed, and why not. LifeOS is away for a few seconds while a new version starts. If it doesn't
start, the old version comes back by itself, and the new one isn't tried again. A site is also left alone while it runs code that isn't known to be in
its branch, for example after `up -d --build` by hand; `bash infra/update.sh` replaces that. To install now instead of within 15 minutes, run the same.

**If it starts but something is wrong:** on GitHub, open the merged release pull request, choose **Revert** and merge that into `prod`. The live site
installs it like any other version. The database stays as it is. If the release changed the database in a way the old version can't use, stop the updates
(`-Off`) and restore the backup named `<day>-before-<version>` ([SECURITY.md](SECURITY.md), "Restoring from a backup"); entries made since then are lost.
Before the next release, revert the revert, or the feature stays out.
A version from before the encryption (2 January 2027) can't read what was encrypted since: it shows `enc.v1…` texts, and saving on some pages fails. Going back that
far always means restoring the backup.

## Backups

- **What is saved:** the database and uploads, once a day while the laptop is awake; a failed one is tried again. 14 days are kept.
- **How you know:** the account menu shows the last one and whether a copy is off the laptop. Every page warns when it is 2 days old.
- **Must be set up before real use:** a backup key and a folder off this laptop (SECURITY.md, step 2). Without the key, backups stay on this
  laptop only, so losing the laptop loses everything.
- **Not in the backups:** `infra/.env` and `infra/data/secrets`. Keep copies in a password manager with the backup key. Only an encrypted
  backup has `data.key` inside; **without that file, nothing people saved can be read**. Without the other secrets, saved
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
| Phone lost | Remove it in Tailscale, then "Sign out on every device" (this ends both the Android app's sync and its Pages sign-in) | Nothing |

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
