# Developer guide

For the owner, or anyone else who changes the code. It covers how LifeOS is put together, how to change it, and how to work next to Claude and Codex.
Commands are for PowerShell on Windows, unless they say otherwise.

| Question | Where |
|---|---|
| How do I set up the dev copy and start it? | [README, "Make your own changes"](../README.md#make-your-own-changes) |
| How do I deploy, go back a version, or restore a backup? | [hosting.md](hosting.md) |
| What is built, page by page, and what is next? | [STATUS.md](STATUS.md) |
| Which rules does all code follow? | [CLAUDE.md](../CLAUDE.md) (conventions) and [AGENTS.md](../AGENTS.md) (working side by side) |
| Why does a page work the way it does? | `docs/specs/`. Specs were often written before the code; where they differ, the code wins |
| What protects the data? | [SECURITY.md](SECURITY.md) |

## Get up to date

In your dev folder:

```powershell
git fetch --prune
git log --first-parent --oneline -20 origin/milestone-0-foundations     # what was merged, one line per pull request
git branch -r --no-merged origin/milestone-0-foundations                # branches with work that isn't merged
```

What is being worked on is in the [open pull requests](https://github.com/macr0nnie/lifeos/pulls). To try one, commit or stash your own work, then
`git switch its-branch-name`, `pnpm install` and `pnpm dev`. If it has a migration, see [Go back to a branch without it](#go-back-to-a-branch-without-it).

### Where things stood on 29 December 2026

This part ages; the commands above don't. Merged that day and the evening before:

| Area | Pull requests |
|---|---|
| Accounts for other people: passwords, invites, recovery keys, data download, welcome steps, choosing pages | 69, 70, 82, 84 |
| Projects: one page per project, tables, notes in Obsidian or Google Drive, GitHub issues and pull requests | 52, 57, 58, 60, 62, 77, 79 |
| Boards; the Notes page for the whole vault | 67; 66 |
| Android companion app: offline sync, watch health, screen time | 72, 87 |
| Google Health; themes; changes from other devices | 61; 80; 63 |
| Running it: updates on the laptop, public server setup, `pnpm dev` | 51, 74, 75 |

Still open:

| Pull request | What it is | Watch out for |
|---|---|---|
| 78, then 81 | Gaps on every page; saves that could lose data | 81 is built on 78. After 78 is merged, change 81's base to `milestone-0-foundations` |
| 83 | The new Home | Shares files with 76 (`stats.ts`) and 78 (`CardHead.tsx`). Check Home again after merging either |
| 76 | Week comparison, savings rate, project pace | Changes `ResetApp.tsx`, and so does 78 |
| 85, then 86 | Privacy page and reset links; backups in a second place | 86 contains 85. Both conflict with the main version now |
| 88 | Saved views, totals and Notion import for tables | The only open one with a migration (`0033`) |

## How it fits together

```
browser ──> apps/web (Next.js, dev :3001) ──/api/v1──> apps/api (NestJS, :4000) ──> PostgreSQL (dev :5433)
                                                            └──> uploads, Obsidian vault, Google, GitHub, …
apps/mobile (Android) ── through the same site ──> /api/v1/mobile
```

The browser only talks to the website, which forwards `/api/v1` to the API (`apps/web/next.config.ts`). That keeps the session cookie on one address.

| Folder | What is in it |
|---|---|
| `apps/web/app/(app)/<page>` | One folder per page, with its components and CSS. `(app)/layout.tsx` checks the sign-in and draws the menu |
| `apps/web/components`, `apps/web/lib` | Shared components (`Toast`, `Details`, `InlineTitle`) and browser code (saving, undo, drag, shortcuts) |
| `apps/web/e2e` | Browser tests (Playwright) |
| `apps/api/src/<area>` | One folder per area. A controller holds the routes; a service only exists where logic is shared or long |
| `apps/api/src/common` | Guards, errors, uploads, XP and other things every area uses |
| `apps/api/test` | API tests against a real PostgreSQL |
| `apps/mobile` | The Android companion app (Expo). The website doesn't depend on it |
| `packages/shared/src` | Zod schemas, types and rules both apps use: streaks, repeats, quick-add words, money sums |
| `packages/db` | `src/schema.ts` (every table) and `migrations/` |
| `packages/ui/src` | Theme colours |
| `infra` | Docker Compose, backups, updates |

Most areas have the same name everywhere. The ones that don't:

| Page | API folder | Shared file |
|---|---|---|
| Content, Learning, Health, Meals | `life/` (`health/` is only the "is it running" check) | `life.ts` |
| Notes | `vault/` | `vault.ts` |
| Routines (part of Tasks) | `tasks/` | `routines.ts` |
| Wish list (part of Money) | `prices/` and `money/` | `prices.ts`, `money.ts` |
| Pages (settings) | `home/` (`/preferences`) | `settings.ts` |

### What happens to a request

`apps/api/src/app.module.ts` sets this up for every route, so a new one gets it without doing anything:

1. **Rate limit:** 300 requests a minute, fewer for signing in.
2. **`OriginGuard`:** a write has to come from the LifeOS website.
3. **`SessionGuard`:** you have to be signed in, unless the route is marked `@Public()`.
4. **`IdempotencyInterceptor`:** a save that is sent twice with the same key runs once.
5. **`ChangesInterceptor`:** counts the save, so other open devices load the page again.
6. **`ZodPipe`** on the body: wrong input is refused with a 400.
7. Your method. If anything throws, `ErrorFilter` answers with `{ error: { code, message } }`, and the page shows the message.

**The guards don't check whose data it is.** Every query has to filter on `userId` itself, because other people can have accounts.

## Run, test, debug

Start it as in the [README](../README.md#make-your-own-changes). `pnpm dev` builds the packages, runs new migrations on the dev database, starts both
apps and watches for changes. A few "Failed to proxy" lines at the start only mean that the API isn't up yet.

### Tests

Once, make two databases for them next to your dev database. The tests **empty these**, so never point them at one with data you want to keep.

```powershell
docker exec lifeos-dev-db createdb -U lifeos lifeos_test
docker exec lifeos-dev-db createdb -U lifeos lifeos_e2e
```

In every new terminal, and again after a new migration:

```powershell
$env:TEST_DATABASE_URL = 'postgres://lifeos:dev-only@localhost:5433/lifeos_test'
$env:E2E_DATABASE_URL = 'postgres://lifeos:dev-only@localhost:5433/lifeos_e2e'
pnpm build
foreach ($url in $env:TEST_DATABASE_URL, $env:E2E_DATABASE_URL) { $env:DATABASE_URL = $url; pnpm db:migrate }
Remove-Item Env:DATABASE_URL
```

Then:

| Command | What it checks |
|---|---|
| `pnpm lint`, `pnpm typecheck` | Style and types, everywhere |
| `pnpm test` | Rules in `packages/shared`, and the API with a real database |
| `pnpm --filter '@lifeos/api' build`, then `pnpm --filter '@lifeos/api' test boards` | One API test file, here `boards.test.ts` |
| `pnpm --filter '@lifeos/shared' test money` | One file of rules |
| `pnpm e2e --trace off` | Every page in a real browser |
| `pnpm e2e --trace off boards` | One page in a real browser |
| `pnpm e2e --trace off screens --update-snapshots` | Save new pictures of the main pages after a look you changed on purpose (`apps/web/e2e/screens.spec.ts`). Only on Linux, WSL included; elsewhere the test is skipped |

API tests run the compiled code in `apps/api/dist`. `pnpm test` builds it first. For one file you do that yourself, or you test your old code.

The browser tests need `pnpm build` first, Chromium (once: `pnpm --filter '@lifeos/web' exec playwright install chromium`), and ports 3000 and 4000 free.
On the laptop, the live LifeOS uses 3000 and `pnpm dev` uses 4000. The easiest way is to push your branch and let GitHub run them:
[ci.yml](../.github/workflows/ci.yml) runs all of this on every push, starts the Docker version and rehearses an update. It takes about 8 minutes.

### Debug

- **Breakpoints:** in VS Code, open a *JavaScript Debug Terminal* and run `pnpm dev` in it. Breakpoints in the `.ts` files of the API then work. For the
  website, use the browser's developer tools.
- **Which request failed:** the Network tab, filtered on `api/v1`. The answer has the reason. A 500 only says "Something went wrong"; the real error is in the terminal.
- **Look in the dev database:** `docker exec -it lifeos-dev-db psql -U lifeos -d lifeos`, then `\dt` for the tables and `\d tasks` for one.
- **A failed browser test:** run that one with `--trace on`, then open the trace with the command it prints.
- **A failed check on GitHub:** open the pull request's *Checks* tab; the failed step is unfolded.
- **The Docker version:** `docker compose -f infra/docker-compose.yml logs --tail 100 api web`, in that copy's folder.

| What you see | Why |
|---|---|
| `EADDRINUSE` | Something else uses port 3001 or 4000: the Docker dev copy, a second `pnpm dev`, or a test run |
| An API change does nothing | The API didn't restart. Look for a type error or `EADDRINUSE` in the terminal |
| `password authentication failed for user "lifeos"` in tests | `TEST_DATABASE_URL` isn't set in this terminal |
| `relation "…" does not exist` | The migration didn't run: restart `pnpm dev`, or migrate the test databases. If that doesn't help, it is [the date trap](#the-date-trap) |
| `relation "…" already exists` | The database already ran an earlier version of this migration: [empty it](#go-back-to-a-branch-without-it) |
| 403 "Request did not come from the LifeOS web app" | The address in the browser differs from `WEB_ORIGIN`. In dev, open exactly `http://localhost:3001` |
| PowerShell says running scripts is disabled | Use `pnpm.cmd` instead of `pnpm` |

## Add an endpoint

The grocery list is the smallest complete example: `GroceryAdd` in `packages/shared/src/life.ts`, `apps/api/src/life/groceries.controller.ts`, and its test
in `apps/api/test/life.test.ts`.

1. **Describe the input** as a Zod schema in `packages/shared/src`, with limits on lengths and sizes. A new file has to be exported from `index.ts`.
2. **Write the route** in the area's controller:

   ```ts
   @Post()
   async add(@CurrentUser() u: SessionUser, @Body(new ZodPipe(GroceryAdd)) b: z.infer<typeof GroceryAdd>) { … }
   ```

   - Filter every query on `u.id`, also when you already have the row's id. Someone else's row is a 404.
   - The browser makes the id of a new row (`z.uuid()`), so a repeated save can't make a second one.
   - Several writes that belong together go in one `this.db.transaction(…)`.
   - Anything that reads the laptop's own files is for the owner only (`u.isOwner`).
3. **Add a new controller** to `controllers` in `apps/api/src/app.module.ts`, or its routes answer 404.
4. **Test it** in `apps/api/test`: that it works, that wrong input gets a 400, and that a second user can't see or change it. `signedInUser()` in `helpers.ts` makes the users.

A new setting for the server goes in `apps/api/src/config.ts`, `infra/docker-compose.yml` and `.env.example`; without the second, Docker never passes it on.

## Add a page

1. Make `apps/web/app/(app)/<name>/page.tsx`. The folder name is the address. The menu, sign-in check and Undo bar come from the layout.
2. Add its id to `PAGE_IDS` in `packages/shared/src/settings.ts`.
3. Add it to `NAV` in `apps/web/lib/nav.ts`, with an icon and a `go` letter that no other page has.
4. Add a line about it to `ABOUT` in `apps/web/components/PagePicker.tsx`; `pnpm typecheck` fails until you do. A short guide for new people in
   `apps/web/lib/guides.ts` is optional.
5. Add a browser test in `apps/web/e2e`. `signIn(context)` from `db.ts` signs in for you.

People who chose their pages have to turn a new one on under Settings → Pages. Everyone else sees it straight away.

What the other pages do, so yours behaves the same (`boards/` is a good one to copy):

- Load and save with `api()` from `lib/client-api.ts`, never with `fetch`. It handles a lost connection and an ended session.
- Catch a failed save, put the old value back and say so in a `Toast`.
- Use `useKept` instead of `useState` for the chosen tab, filter or week. LifeOS loads an open page again when another device saves something.
- Delete with `removeLater` (`lib/undo.ts`), so there is an Undo.
- Never save just because the page opened. Two open devices would keep making each other load again.
- Use the classes and colours in `app/globals.css`, no colours of your own. Check it on a phone width and in a dark theme.

## Change the database

1. Edit `packages/db/src/schema.ts`. A table with someone's data has a `userId` with `onDelete: 'cascade'`, so deleting the account deletes it.
2. Make the migration, and read the SQL it wrote:

   ```powershell
   pnpm db:generate --name what-it-does
   ```

3. Restart `pnpm dev`, which runs it on your dev database.
4. Commit all of it: `schema.ts`, the `.sql` file, and both changes in `migrations/meta`.

A table with a `userId` is in the account download by itself. One without, or with something secret, needs a line in `apps/api/src/account/export.ts`; a
test fails until it has one.

**Keep it safe for real data.** Migrations run by themselves when a new version starts, before the app does. Going back to the old version doesn't undo them.

- Add things. Old code can live with an extra table or column, so going back stays possible.
- A new column on a table with rows needs a default, or has to allow empty.
- To rename or remove something, first release code that doesn't use the old one, then remove it in a later release.
- Never edit a migration that is merged. Databases that ran it won't run it again. Fix it with a new one.

### The date trap

Every migration has a date, `when`, in `packages/db/migrations/meta/_journal.json`. The database only remembers the newest date it ran and **skips
everything older, without an error**. It even prints `migrations applied`.

It goes wrong when two branches each have one:

1. You make yours at 10:00. Someone else makes theirs at 11:00.
2. Theirs is merged and runs.
3. Yours is merged. 10:00 is before 11:00, so it never runs, and pages that need it break.

This broke pages on 28 December 2026: six migrations were skipped. So only one open pull request may have a migration at a time. If another one is
merged before yours, make yours again. Commit your work first, then:

```powershell
git fetch
git merge origin/milestone-0-foundations                                   # migrations/meta will conflict; solve other conflicts as usual
git checkout origin/milestone-0-foundations -- packages/db/migrations      # take theirs
git diff --name-only --diff-filter=A origin/milestone-0-foundations -- packages/db/migrations
```

The last command lists what is left of your own old migration. Copy any SQL you wrote by hand, delete those files, and then:

```powershell
pnpm db:generate --name what-it-does      # put your own SQL back in the new file
git add -A
git commit
```

Your dev database already ran the old one, so [empty it](#go-back-to-a-branch-without-it).

To see what a database really ran, newest first:

```powershell
docker exec lifeos-dev-db psql -U lifeos -d lifeos -c "select created_at, to_timestamp(created_at/1000) from drizzle.__drizzle_migrations order by 1 desc limit 5"
```

`created_at` is the `when` from the journal. If the newest is later than the `when` of your migration and yours isn't in the list, it was skipped.

### Go back to a branch without it

Migrations only go forward. Before switching to a branch with fewer of them, or after making one again, empty the dev database. This deletes everything in
the **dev** LifeOS; the live one has its own database. Stop `pnpm dev` first.

```powershell
docker exec lifeos-dev-db dropdb -U lifeos --force lifeos
docker exec lifeos-dev-db createdb -U lifeos lifeos
```

The next `pnpm dev` builds it up again. For the test databases, do the same with `lifeos_test` and `lifeos_e2e`, and migrate them again.

## Work next to Claude and Codex

The rules for all three of you are in [AGENTS.md](../AGENTS.md). In practice:

- **Your own folder.** Work in `lifeos-dev`, on your own branch. Ask the tools to stay out of it, and don't edit in theirs.
- **See who has what.** Commits by Claude carry your name, and Codex's may too, so the author tells you nothing. Look at the open pull requests before you
  start; if one already changes the same page, build on that branch or wait for it.
- **To change a tool's pull request,** say so in its thread first, or leave a review comment and let it do the change. Two of you pushing to one branch gets messy.
- **Small and often.** Pull requests that stay open for days start to conflict. Merge the main version into yours every day:
  `git fetch`, then `git merge origin/milestone-0-foundations`.
- **You decide what is merged.** Before you do, read the description, open *Files changed*, wait for green checks and try the page. Look hardest at:
  `packages/db/migrations`, `apps/api/src/auth`, `apps/api/src/common`, `infra`, and any new query without `userId`.
- **Tell the next one.** When something works differently, change its line in [STATUS.md](STATUS.md) in the same pull request. The tools read it first.
- **The repository is public.** No keys, no real data, no screenshots with real data, also not in a branch you plan to delete.

## Ship a change

1. Branch from the newest `milestone-0-foundations` (README, "Make your own changes").
2. Change it, with a test. Run `pnpm lint`, `pnpm typecheck` and `pnpm test`.
3. Push, and open a pull request into `milestone-0-foundations`. GitHub runs the rest.
4. Merge it when the checks are green.
5. It reaches the live LifeOS as described in [hosting.md, "Releasing a feature"](hosting.md#releasing-a-feature). Going back is there too.
