# LifeOS: implementation plan (v1)

The mockups on the canvas are the target for each page. Where a mockup and a spec disagree, the newer one wins and the spec gets updated in that milestone.

## Decisions

| | Decision |
|---|---|
| Code | New private GitHub repo, pnpm + Turborepo monorepo |
| First build | Next.js web app + NestJS API + PostgreSQL from day one, passkey login |
| Runs on | Docker Compose on your own machine, reached through Tailscale |
| Phases | **Phase 1: the website.** Phase 2: the Android app, later and separate, reusing the same API and shared rules |
| Look | Catppuccin Mocha (Latte for light), Geist, Lucide, shared spacing and type scale, left sidebar, widget cards |
| Rules kept | Connections through official OAuth or personal tokens only, encrypted at rest; never passwords or cookies (changed 22 Dec 2026, `docs/specs/connections.md`). CSV, `.ics`, files and public links otherwise. No AI features. |

## Repo layout

```
lifeos/
  apps/
    web/        Next.js (App Router, TypeScript): pages, widgets, drag and drop
    api/        NestJS: REST under /api/v1, auth, modules, worker jobs
    (mobile/    Expo app, added in Phase 2)
  packages/
    shared/     Zod schemas + pure rules (recurrence, streaks, XP, quick-add parser, CSV parsing)
    db/         Drizzle schema, migrations, seed data
    ui/         Design tokens (from hearth-tokens.json), base components, icon set
  infra/
    docker-compose.yml   postgres, api, web, worker; volumes for data, uploads, backups
  .github/workflows/     lint, typecheck, unit, e2e
```

Rules live in `packages/shared` so the web app, the API and later the phone use the same code (streaks, recurrence, quick-add, XP).

**Keeping Phase 2 in mind without building it:** every write goes through the API with an idempotency key and is recorded in `sync_changes`, and IDs are UUIDs made by the client. Then the phone can sync later without changing the website's data model.

# Phase 1: the website

## Milestone 0: foundations (do first)

1. Monorepo, TypeScript strict, ESLint, Prettier, Vitest, Playwright, CI.
2. Docker Compose: Postgres, API, web, worker. Nightly `pg_dump` to a backup volume.
3. Drizzle setup, first migration: `users`, `passkeys`, `sessions`, `xp_ledger`, `reward_rules`, `sync_changes` (empty, for Android later), `attachments`.
4. Auth: passkeys (WebAuthn) with an httpOnly session cookie, CSRF protection, rate limits on auth routes. One user, but real login, because Tailscale adds protection rather than replacing login.
5. API conventions: `/api/v1`, Zod validation at the edge, `Idempotency-Key` on writes, one error format.
6. Web app shell: left sidebar with every room, the glowing current-page pill, the top bar, ⌘K search placeholder, the "Catch a thought" capture (⌘J), tokens and spacing scale, light/dark.
7. Seed script that loads the mockup data, so every page has something to show while it's being built.

Done when: you can log in with a passkey on `http://<your-machine>.<tailnet>` and see the empty shell.

## Build order

Each milestone ends with the page matching its mockup, tests passing, and a short demo.

| # | Milestone | What gets built (from the mockups) | Spec |
|---|---|---|---|
| 1 | **Tasks** | Quick-add parser (`fri`, `#project`, `!high`, `every week`), Day page, Week, Board with drag, Routines, Someday, Done, 3-field editor, XP | Have it; add Routines |
| 2 | **Habits** | Tiles that fill, amounts with − and +, weekly targets, steps habits (skincare), rest days, savers, month grid with 7-day backfill, XP | Have it; add steps habits |
| 3 | **Home** | Widget cards reading real data from built modules. Unbuilt modules show a plain empty state. Top-three priorities, KPIs, timeline | Have it; refresh to the new widgets |
| 4 | **Reset** | Last-week look-back (tasks, habits, money, body), "let go / pick a day", inbox from ⌘J capture, brain dump, chores from routines, weekly priorities shown on Home | New, short |
| 5 | **Calendar** | LifeOS events, `.ics` import (copies, read-only), Week/Month/Agenda, drag tasks into time blocks, 15-min buffers, slipped-block reflow | New |
| 6 | **Money** | Quick add, CSV import (TD checking, credit card) with column detection, duplicate and transfer skipping, envelopes with pace, word rules, subscriptions, savings goals, wish list | New |
| 7 | **Projects** | Projects, milestones, board, file uploads with preview, Obsidian links and `.md` files, Keep import from Takeout, GitHub public repo info, Figma links, vision board, all-projects timeline | New |
| 8 | **Content** | Pipeline with drag, ideas, four-week schedule with gap flags, 7-step checklist, stats entered by hand | New, short |
| 9 | **Learning** | Courses with "worked on it" days, YouTube and book library, topics board, study days | New, short |
| 10 | **Health** | Gym one-tap, water, mood check-ins any time, best hours, patterns. Sleep, steps, resting heart rate and screen time can be typed in on the website for now; their panels fill automatically once the phone sends data in Phase 2 | New |
| 11 | **Meals** | Recipes: save a link, write your own, to try, tried, favourites, ratings | New, short |
| 12 | **Price checks** | Worker job that reads public product pages for wish-list prices, with an SSRF guard and robots.txt respected | Already outlined |
| 13 | **Connections** | Shared parts (`connections` table, encrypted tokens, sync job, Settings → Connections) plus AniList, Trakt, BookOrbit and the IMDb CSV import with a Reading & watching widget; then calendar `.ics` links (Calendar), bank via SimpleFIN (Money, TD unconfirmed) and YouTube playlists (Learning) | `docs/specs/connections.md` |
| 14 | **Replace apps** | Downtime (anime, manga, shows, films; one-time imports), Boards (Pinterest replacement, bookmarklet, Pinterest import), Collections (Notion tables, CSV import), Templates, read-only Obsidian notes | `docs/specs/replace-apps.md` |
| 15 | **Widget library** | Every widget in one library with its own styles. A library panel in Customize to drag them from; the same widget as often as you like, each copy in its own style. Steps below | `docs/specs/home.md` |

Why this order: Tasks and Habits feed Home and Reset. Calendar needs tasks. Money and Projects stand alone. Health comes late in Phase 1 because its best data arrives with the phone.

### Milestone 15: the steps

Each step is its own pull request. Today's look stays the default throughout: a new style only shows once you pick it.

1. **The library.** Today's widgets move into it and look exactly as they do now. Customize gets the Add widget gallery, by topic and with your own data, and Home can hold the same widget more than once.
2. **The designs you turned down, as choices.** The earlier Home drawings, the small phone cards and the other Habits designs become optional styles, and Customize can swap a widget's style. The drawn Training figure stays out.
   *Asked for on 2026-12-31:* Customize rebuilt around a side panel, empty slots and edges you drag, and the remaining old and Codex designs in the library.
3. **New styles** for Habits, Sleep, Water and Mood, with pictures first.
4. **Every page.** Customize on each page: move, resize, stack, swap and remove its parts, and add Home's widgets.
   *Asked for on 2027-01-02*, with dragging as fluid as on an iPhone. A project's own page follows after this.

# Phase 2: the Android app (later, separate)

Not started until you say so. Outline only:

- Expo app with a SQLite offline store and a `pending_ops` queue, syncing through the same API (`sync_changes` push and pull with cursors, conflict rules per data type).
- Health Connect: sleep, steps, resting heart rate, read on the phone with your permission and sent to LifeOS.
- Screen time from Android's usage access, with your permission.
- Local reminders for habits, routines and the Sunday reset, so they work offline.
- Phone layouts of the same pages; the mockups for these get made when Phase 2 starts.

## How each milestone runs

1. Write or refresh the spec for that page (short: tables, API, rules, edge cases).
2. Migration + shared rules with unit tests first (streaks, recurrence, parser, CSV).
3. API endpoints with e2e tests.
4. Web page built from the mockup, using the shared components.
5. Playwright test for the main flow, keyboard and screen-reader check.
6. Demo, then fix what you flag.

## Security checklist (applies everywhere)

- Passkey login and session cookies; passwords (optional) kept only as a scrypt digest.
- Third-party access only through official OAuth or personal tokens, encrypted with `CONNECTIONS_KEY`; no passwords or cookies stored.
- Uploads: size and type limits, stored on a local volume, served only to the logged-in user.
- Any link the server fetches (GitHub public API, price checks): allowlist checks and an SSRF guard.
- Nightly database backup; test a restore once.

## What I'm not certain about (check before that milestone)

- **Library versions:** I'll pin the current stable Next.js, NestJS, Drizzle and Expo at setup. They move quickly, and my knowledge may be out of date.
- **Passkeys:** I plan to use SimpleWebAuthn. I believe it's the usual choice for WebAuthn in Node, but confirm at setup.
- **Health Connect and screen time from Expo (Phase 2):** both likely need a native module or config plugin. Verify when Phase 2 starts.
- **TD and credit-card CSV formats:** the importer guesses columns. Send me one export (with amounts changed if you like) before milestone 6 so the detection matches your files.
- **Google Keep export format** in Takeout: check before milestone 7.

## First steps once the repo exists

1. Scaffold the monorepo and Docker Compose (milestone 0, items 1 to 3).
2. Passkey login and the app shell.
3. Start Tasks: refresh the spec with Routines, then the parser and recurrence rules with tests.
