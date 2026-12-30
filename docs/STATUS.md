# Where LifeOS stands

Read this first in a new chat. Last updated 24 December 2026.

## What it is

A private, single-user life dashboard for one person (the owner, Ronnie). Website first; an Android app
with offline sync comes later as Phase 2. The full plan is `docs/plan.md`; per-page specs are in `docs/specs/`.
How to change the code by hand is in `docs/developer-guide.md`.

The look comes from the mockup canvas "LifeOS Home mockup": https://claude.ai/artifact/Xx7DM38mjp2BwSZf3H55nr
(one artboard per page). The specs were written before building; where they differ from the code, the code
and this file win (for example Habits has no schedule history).

## Shared web and Android development

Use this repository as the single source for the web client, API, shared types, and Android companion in apps/mobile. Both coding tools must fetch milestone-0-foundations before starting a new issue and use separate issue branches/worktrees. The signed Android companion works with the mobile pairing and offline APIs; it syncs tasks, existing habit logs, read-only Health Connect daily metrics and opt-in Android screen-time aggregates. The web remains the full application. Google Health web import and Android Health Connect share daily_metrics; manually typed entries win, followed by phone then Google. Do not break existing mobile tokens or change Android signing identity. Review and test each branch before integrating or deploying.
## Done

All on branch `milestone-0-foundations`; `main` is still empty. Ask the owner before opening a pull request
or pushing to `main`.

| Milestone | What works |
|---|---|
| 0 Foundations | pnpm/Turborepo monorepo, NestJS API, Next.js site, Postgres + Drizzle, passkey sign-in, Docker Compose with nightly backups, CI |
| 1 Tasks | Quick-add word rules with project suggestions after `#` (`components/projectPicks.tsx`, also on Home), Day page with hour grid where you write under the list or on an hour, Week, Board with drag, Routines, Someday, Done, side editor, repeats, XP. Week looks like the Day page: tick, write on a day with the same words (`#project`), and arrows to earlier and later weeks |
| 2 Habits | Check / amount / step habits, daily, weekdays or N a week, streaks with 2 savers a month, rest days, 7-day edit window, month tracker, XP and milestones |
| 3 Home | A few wide sheets split by thin gaps, one per row of widgets (`WidgetGrid` in `HomeApp.tsx`). The greeting and Today's plan share a sky that follows the clock. Below: every habit (`HabitGraph.tsx`: tick today, fix the last days, streaks, savers), To-do with later tasks in its free rows, a water flask by the quarter (`Flask.tsx`), a mood grid with a face (`Mood.tsx`), sleep with draggable ends (`Sleep.tsx`, metric `wake_minute`; nights without it are marked as a guess), Training with one tap for gym, yoga or meditating (`TrainingRings.tsx`, `TRAINING_GOALS`), all yearly goals in one card (`Goals.tsx`), this week next to last week (`Week.tsx`), a month calendar (`MiniCalendar.tsx`), countdowns with the next trip, sleep stages, REM and screen time. Widgets sit on 12 columns, 2 on narrow screens, and each row is stretched to the edge (`rowSpans`), so no width jumps or leaves a gap. Everything acts through the owning page's endpoints; customize mode at `/?customize=desktop\|tablet\|phone` with saved layouts per screen size (`dashboard_layouts`, 409 on a stale save; layouts from before version 2 start over); phone layout for every page |
| 4 Reset | Look-back of last week's tasks (let go / pick a day) and habits, global ⌘J "Catch a thought" inbox, brain dump to inbox, inbox to tasks, routine chores, weekly priorities shown on Home (`docs/specs/reset.md`) |
| 5 Calendar | Events, read-only `.ics` import, Week/Month/Agenda, task blocks by drag or "Find a time" with 15-min buffers, slipped-block reflow, Home Upcoming and Countdowns (`docs/specs/calendar.md`) |
| 6 Money | Envelopes with pace, quick add, word rules, CSV import with dry run, duplicate and transfer skipping, subscriptions spotted from repeats, savings goals, wish list, Home Budget (`docs/specs/money.md`) |
| 7 Projects | All-projects timeline, milestones with linked tasks, task tracking, private file uploads with preview, Obsidian links, Keep import, GitHub public repo info, Figma and other links, vision board (`docs/specs/projects.md`) |
| Project tracking | A project is one page: tasks, tables and notes, with a calendar, milestones and links beside them. Its tasks are a Board or a List (`projects.tracking`, Board by default). The board is the Tasks board with only that project's cards, styled after Trello: plain columns, white cards, a colour label only for high and urgent. The mini calendar has dots for open to-dos and milestones; All projects has the same one. A project can be connected to a GitHub repository: its open issues come in as cards, and cards go out only after *Send to GitHub* is turned on; not tried yet with the real GitHub (`docs/specs/projects.md`) |
| Welcome and Pages | A new account starts with four steps (`/welcome`): recovery key, pages, week start and currency, a first task or habit. Only the chosen pages are in the menu and on the first Home; **Pages** under Settings changes them later (`user_preferences.app`). Accounts from before this keep every page, dollars and 4 gym days |
| Guides for new people | Accounts made with the welcome have `app.plain`: a short “how this page works” on every page until closed (`lib/guides.ts`), Weekly review instead of Reset, ready-made habits, everyday activities when there is no gym goal, and only the connections of the chosen pages. Film search uses the owner’s TMDB key when someone has none. Accounts from before see none of this |
| GitHub features | A project with a repository shows its branches and pull requests as steps (commits, pull request, checks, merged) under their milestones. Read-only; needs a new GitHub sign-in, not tried yet with one (`docs/specs/projects.md`) |
| Project notes | A project's Notes section is a folder tree and a text editor in the site's colours, working in a folder of the Obsidian vault or in Google Drive, picked per project. In Drive, notes are Google Docs and Sheets are edited as a grid; not tried yet with a real Google account. Saves never overwrite a note changed elsewhere, and typing survives being offline (`docs/specs/projects.md`). |
| Tables | The owner's own tables, in a project or on the Tables page, starting from College applications, Job applications, blank or a CSV file such as a Notion export (not tried yet with a real one). Each has saved views (table, board or calendar) with their own filters, sorting, groups, hidden columns and totals. Rows in a project's table can have a note, and their dates are on the mini calendar (`docs/specs/projects.md`). Next: links between tables, formulas, gallery, row templates |
| 8–11 Content, Learning, Health, Meals | Content pipeline, checklist, 4-week gaps and typed stats; learning library with study days, topics and goals; gym one-tap, mood check-ins with best hours and patterns, typed-in sleep/steps/heart rate/screen time, Home Mood and Sleep; recipes to try, tried, rated and your own, a grocery list made for the phone (`docs/specs/life.md`) |
| Google Health | *Connect Google Health* on the Health page brings in steps, sleep and resting heart rate, every 6 hours and when Health opens; typed numbers win (`docs/specs/connections.md`). Not tried with a real account yet |
| Health redesign | Small stat cards; Training with a 7-day strip, one-tap tiles, notes and an 8-week chart; health habits shared with Habits, the gym one ticks itself; gym plans from pictures and YouTube (`docs/specs/life.md`) |
| Micro-interactions | From the canvas "LifeOS micro-interactions" (https://claude.ai/artifact/GcP3acfWthLVidgXryJDmn): motion tokens in `globals.css`, shared `Toast` (pauses on hover, Undo), sliding `TabPill`, `Roll` numbers, `lib/motion.ts` (FLIP, shake, hold-to-repeat); Tasks: tick draws and strikes then folds, delete with Undo (server delete after 5 s), new-row tint, empty-add shake, board settle, "Saved" in the editor; Habits: spring fill, streak roll, milestone burst, hold − / + |
| Security review | `docs/SECURITY.md`; encrypted backups of database and uploads with an off-PC copy (restore tested), sign out on every device, anti-framing headers on pages, SSRF guard closes `[::127.0.0.1]` |
| 12 Price checks | Daily wish-list price checks with an SSRF guard, robots.txt, JSON-LD/meta extraction, backoff and auto-stop, insight alerts with a 3-day throttle, sale events (Black Friday computed), Home Wish list (`docs/specs/prices.md`) |
| Wish list details | Paste a link to fill in name, picture and price; card and list views, search, filter and sort, price history, priority, category, savings per item, shortcuts to deal sites (`docs/specs/prices.md`) |
| Money hub | Move between months; each has its own income, envelope limits, spending and savings (`envelope_limits`, `goal_deposits`; `docs/specs/money.md`) |
| 14 Obsidian notes | Notes page: the whole vault as folders with the same editor as a project's notes, search inside notes, recent notes, links that open here, notes that link to one, and pictures (`OBSIDIAN_VAULT_PATH` in `infra/.env`). Obsidian's own marks never show. A vault connected only through the plugin stays read-only. Not tried yet with the owner's own vault; a project's Obsidian link can be read inline (`docs/specs/replace-apps.md`, section 5). The other parts of milestone 14 are not built |
| Project Drive folder | Links and files on a project also shows the files in its own subfolder of `PROJECT_FILES_PATH` (e.g. a mirrored Google Drive folder), read-only (`docs/specs/projects.md`). Not tried yet with Google Drive or Docker on Windows |
| Upload destinations | Links and files on a project: several files upload at once, buttons send them to LifeOS, Google Drive or Google Sheets, and Sheets from Drive can be linked and read (`docs/specs/projects.md`). Not tried yet with a real Google sign-in |
| Boards | Named boards of pictures from files or links, with titles, tags, notes and search; a project's vision board is one of them (`docs/specs/replace-apps.md` §2). Links were tested against a made-up site only, not Pinterest or other real ones |
| Connections + Downtime | Settings → Connections with encrypted keys (encryption key made on first start), all added on the website: BookOrbit, TMDB, Obsidian (Local REST API plugin); 6-hourly sync with backoff, Sync now and errors; BookOrbit currently-reading books (read-only); Downtime page for anime, manga, shows and films (Want to watch, Watching, Watched; +1 episode/chapter, 1–10 rating, dates filled in automatically; no list imports, by the owner's choice); Home "Reading & watching" (`docs/specs/connections.md`, `docs/specs/replace-apps.md` §1) |
| Sign-in connections | Connections page with *Sign in with* buttons for Google Calendar, YouTube (one playlist into Learning; can be another Google account), GitHub (private repos in Projects) and Steam (recent games on Downtime); keys for TMDB, Obsidian and BookOrbit; a public share link for Deku Deals (Switch games on Downtime; unofficial, allowed by the owner) (`docs/specs/connections.md`, top) |
| Gym in Tasks | On the Tasks day until 4 gym days that week (`GYM_GOAL` in `packages/shared/src/life.ts`); ticking it logs the session on Health |
| Password sign-in | Username and password next to passkeys (`password_credentials`, migration 0023, same format as the version Codex made on the laptop), set in account menu → Your account; *Remember me* on the sign-in form (`SignInForm`, also in the signed-out bar). People can also join, recover and confirm with a password (`POST /auth/password/register`) |
| Coursera in Tasks | Courses in progress on Learning are on the Tasks day until ticked (that records the study day). Settings → Connections → Coursera takes the private calendar link; upcoming deadlines become tasks and are ticked when they leave the calendar (`apps/api/src/tasks/coursera.ts`) |
| Downtime search | Search Kitsu (anime, manga) and TMDB (shows, films; needs a TMDB key), add with poster, year, description and episode count, 10-star rating; results appear while typing; every card carries its list buttons, stars and episode count, so nothing opens |
| After testing | Milestone panel and clickable timeline, error and loading pages, event times checked in the form, timed events past midnight (one event, `endDate` = next day), undo and redo (`apps/web/lib/undo.ts`): deletes wait 5 s with an Undo toast; Ctrl/⌘+Z and Ctrl/⌘+Shift+Z undo edits, moves, finishes and deletes on Tasks, Projects, Calendar, Habits and Home for the current page visit; text fields keep their own undo. Drag and drop with mouse or touch (`apps/web/lib/drag.ts`, touch starts after a short hold): Home widgets in customize mode, Tasks board cards between and within columns (`tasks.sort_order`), Tasks Week tasks to another day (hold at a side edge for another week), project board cards, Calendar events to a new time or day and their bottom edge to resize; Alt+arrows do the same from the keyboard. Water card: add one full bottle, bottle gauge, 7-day bars, bottle size in ml (`user_preferences.water_bottle_ml`). Typed event times (`parseTime`), the date rolls over at midnight (`apps/web/lib/today.ts`), double submits dropped (`SubmitGuard`), 14 project colours |
| Calendar settings | Calendar → settings button: day start and end (also Home's timeline and the Tasks day), week starts Monday or Sunday (Calendar only), opening view, length of new events and gap after events; saved in `user_preferences.calendar` (`CalendarSettings`, `apps/web/lib/calendar-settings.tsx`). Times show as 3:00 PM everywhere (`clock` in `packages/shared/src/calendar.ts`) and are stored as `HH:MM` |
| Search | `Ctrl/⌘ K` or the box in the top bar finds pages, vault note names and everything with a title (`GET /search`, `components/Search.tsx`). A result links to `/page?open=<id>`, which the page opens with `useOpen` (`lib/open.ts`) |
| Routines | Tasks → Routines has three screens: Areas (own areas with a name and one of 20 icons, each with its own add box), Not done in a while (ranked by missed rounds, `neglect` in `packages/shared/src/routines.ts`) and Next 7 days (drag or Alt+left/right to move). A routine comes back N days after it was last done, on weekdays, or on a day of the month; edit, snooze, skip, undo and the last five times done. Not only chores: also things like files, resume and receipts. Design: https://claude.ai/artifact/DaC5qCR5aVCF9StbvV7DeQ |
| Shortcuts | One-key shortcuts on Home, Tasks and Calendar (`components/Keys.tsx`): they act on the item reached with Tab, else the open one, else the one under the pointer. `?` lists them all, `G` then a letter opens a page (`lib/nav.ts`). A click on Home's timeline opens an unsaved draft that is saved only once it has a name; adding a task or event can be undone (`created` in `lib/undo.ts`) |
| XP categories | Home **XP** card (`Xp.tsx`): the six habit attributes, each with its own level (100 XP a level, `packages/shared/src/xp.ts`) and today's total. Tasks pay Discipline; habits pay the attribute set on the habit; a workout day pays Vitality, a study day Intelligence, a day with money saved Financial, a found recipe tried Exploration (10 each) and published content Creativity (25). Each source pays once (`common/xp.ts`); nothing is taken back and activities from before this were not paid |
| Page layout | One layout for every page (`globals.css`: `.page`, `.split-main`, `.panel`): content fills the width; opened items are cards in the page, and only Tasks has a side panel, at the right edge. Pages set no width of their own. Every page but Money and Routines is built from sheets (`app/sheets.css`): `.page-top` for the title, then `.sheets` holding `.sheet`s whose `data-cols` sets the columns; content starts at least 24px from a sheet's edge. Page CSS files stay loaded after you leave a page, so never reuse a class name from another page (`e2e/page-styles.spec.ts` checks) |
| Clickable Home cards | A click on an empty part of a Home card opens its page, and a row opens its item through `useOpen` links (`OpenOnClick` in `HomeApp.tsx`). Ticks, renames, fields and the timeline keep their own clicks; clicking away from a field only finishes typing |
| New card on the Board | Each open column on Tasks → Board has a New card button that turns into a blank card: type its name, click when, project and priority. Nothing is read from the words, and Board has no quick-add box. Enter adds and starts another; clicking away saves a named card; Escape drops it (`NewCard.tsx`) |
| Failed saves | A quick-add box on Tasks, Routines, Home or Habits gets its text back when the save fails (`lib/draft.ts`), and the message says what was wrong. When the session has ended, a bar offers to sign in on the same page, so nothing typed is lost (`components/SignedOut.tsx`) |
| Invite keys | The owner (oldest account) makes one-time links in the account menu → People (`/settings/people`); the join page is `/login#key=…`. Keys are hashed rows of kind `invite` in `auth_challenges`. The vault, project folder, Obsidian, BookOrbit and backup status are for the owner only (`SessionUser.isOwner`). Not built: paid access |
| Public server | `infra/server-setup.sh` turns a new Ubuntu server into a public copy with HTTPS (Caddy, compose profile `public`), where `SETUP_KEY` guards the first account and request limits count each visitor (`TRUST_PROXY`). Steps in `docs/public-server.md`; not tried on a real server yet |
| Account control | The owner stops an account and turns it back on in People (`stopped` rows in `auth_challenges`, checked with every session). Everyone has `/settings/account`: a one-time recovery key (`recover` rows), a zip of their data with a readable `LifeOS.xlsx` (`apps/api/src/account/export.ts`, `spreadsheet.ts`; a test fails when a new table is missing from it) and account deletion |
| Phone and tablet layout | Below 1180 px an opened task is a bottom sheet (`.panel[data-open]` in `globals.css`); below 900 px the Day page stacks the list above the hour grid and the Search box is an icon |
| Changes from other devices | An open page loads itself again within 10 seconds of a save made on another device, and at once when it comes back into view (`components/LiveRefresh.tsx`, `GET /changes`). It waits while there is unsaved text, an Undo message, a drag or Customize. Chosen tabs, filters and weeks stay (`useKept`, `lib/kept.ts`: use it instead of `useState` for a new one); an open item closes. Background syncs (Google Calendar, prices) are not noticed yet |
| Page audit | Every page has the same frame (title, `CardHead`, `PageLoad` while loading or when it fails, tab name) and its own details from the first designs: the water tumbler (`components/Bottle.tsx`), mood colours and dish pictures (`meals/Dish.tsx`). Filled in: any date for a task, calendar events on the Tasks day, past days in Health, editing recipes, topics, subscriptions and savings goals, unread CSV rows. The browser's refresh button keeps the chosen view (`lib/kept.ts`) |
| Safe saves | A failed or late save never overwrites, doubles or hides data (`e2e/safe-saves.spec.ts`). Pages share `lib/save.ts` for saving and `lib/dates.ts` for dates; what is being deleted stays away when a list loads again (`withoutDeleted` in `lib/undo.ts`). The name can be changed in Settings → Account |
| Phone app, early version | LifeOS installs from the browser with an icon and full screen (`app/manifest.ts`, README). Below 700 px the main pages are tabs at the bottom and More opens the rest (`PHONE_TABS` in `lib/nav.ts`). Online only; not tried on a real phone yet |
| Stats | Counting rules in `packages/shared/src/stats.ts`: Reset sets the week next to the week before (`components/WeekCompare.tsx`, made to work on any page; not on Home yet), Money shows the savings rate and which envelopes changed against the same days last month, All projects shows tasks finished per week and projects that stood still for 14 days |

The owner runs it on a Windows PC with Docker (`README.md`); it works there.
GitHub tests every push. The test site follows the main version, the live site follows `release` (`docs/hosting.md`; not set up on the laptop yet).
How it is hosted, released, backed up and recovered: `docs/hosting.md` (approved 28 December 2026).

## Next

Phase 1 (the website) is built, and so are Connections' shared parts, BookOrbit and Downtime. Next in Connections: the
rest of the entertainment catalog amendment (`docs/specs/connections.md`). The bank stays on CSV import. Then **Replace apps** (`docs/specs/replace-apps.md`): Collections and Templates
(read-only Obsidian is built), so LifeOS replaces Notion, Pinterest and tracker apps. Phase 2, the Android app, waits until the owner says so (`docs/plan.md`).

Not built or not verified yet:
- **Check against the owner's real data:** BookOrbit's currently-reading reply (and whether `progress` is 0–100). It was built from source code and tested only with made-up samples in `packages/shared/src/fixtures`.
- **Check against the live services:** Downtime search was built from published client libraries; so was the Obsidian connection. Kitsu, TMDB and Obsidian could not be reached from the cloud session.
- **Check on the owner's PC:** a real Deku Deals share link, and signing in to Google, GitHub and Steam, and matching tickets with real GitHub issues. Built from their docs and made-up replies; no sign-in was done for real.
- **Check against real files:** the TD and credit-card CSV column guess and the Google Keep Takeout fields were written without a real export
  (the plan asks for one of each); each has a `shortcut:` comment.
- **Not built:** the milestone 0 seed script with mockup data; the separate worker container (price checks run inside the API); push or email
  notifications (all reminders and alerts are in-app); the spec's bedtime/wake-time sleep log (sleep is hours per night); recurring calendar events and time-zone-aware `.ics` times; undo for creating anything except tasks and events, and for Money/Health/Learning edits (their deletes can be undone).
- Home widgets for modules that are not in the plan (quests, character, activity, my room, quick note) stay out of the registry.

## How the owner likes to work

- Functionality first; build one page (milestone) at a time, with real data and tests.
- Everything visible on the page itself, very easy to add, few fields, nothing that looks like a form (Downtime works this way; the other pages still open a details card).
- No side panels except the task and routine editors on Tasks, shown only while one is open (the day plan was found useless and removed): forms and details open as a card in the page (`components/Details.tsx`), never over it, summaries sit in the page and only when they have data.
- Show the result: screenshots of the real page with demo data after each milestone.
- Readable code with few comments; every shortcut gets a `shortcut:` comment (`grep -rn "shortcut:"`).
- Colours use the shared theme tokens (`packages/ui/src/tokens.ts`), with the four original Catppuccin flavours
  plus Coffee & Cream, Rosé Pine Main/Moon/Dawn and Pink Cat Boo. System remains Latte on light devices and Mocha on dark
  devices. See [theme palettes](specs/theme-palettes.md). No glow, and use the shared selection, focus and text roles.
- UI direction approved 29 December: use Impeccable for hierarchy, layout and polish; use Taste Skill's bespoke visual trackers
  where they make a real measure easier to understand (such as water bottles). Keep existing working features, clean consistent
  outline icons, and responsive, theme-aware controls. Avoid imposing one generic card pattern on every page.
- No AI features. Connections only through official OAuth or personal tokens, encrypted; never passwords or cookies (`docs/specs/connections.md`, decided 22 Dec 2026).
- Say clearly when unsure; never invent sources or numbers.

## Running the checks (cloud sessions)

```bash
service postgresql start          # role lifeos / password lifeos; databases lifeos_test and lifeos_e2e
pnpm install && pnpm build
DATABASE_URL=postgres://lifeos:lifeos@localhost:5432/lifeos_test pnpm db:migrate   # and lifeos_e2e
pnpm lint && pnpm typecheck && pnpm test
CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm e2e --trace off
```

If the databases or role do not exist yet, create them first (`createuser`/`createdb` as the postgres user).
In the cloud container Docker Hub may rate-limit image pulls; that does not happen on the owner's PC.
