# LifeOS — Replacing Notion, Pinterest and tracker apps: Spec (v1)

Status: decided 2026-12-22 by the owner. Built: 1 (Downtime), 2 (Boards, the core) and 5 (Obsidian, except pinned notes). The rest is not built yet.

The owner wants LifeOS to replace Notion, Pinterest and separate tracker apps (anime/manga, shows/films,
budget, habit/to-do). **Obsidian stays** for writing notes; LifeOS links to notes and shows them read-only.

Already covered: habits/to-dos (Tasks, Habits), budgeting (Money), project planning (Projects).

## What each app is used for → where it goes

| Old app and use | In LifeOS |
|---|---|
| Notion trackers and tables | **Collections** (new): custom tables, with a Notion CSV import |
| Notion project planning | Projects (built); long project docs live in Obsidian and show on the project |
| Notion templates and routines | **Templates** (new), plus Reset and Routines (built) |
| Notion wiki and reference pages | Obsidian. Move the pages from Notion's Markdown export into the vault; LifeOS shows them (below) |
| Pinterest mood/vision boards, ideas to try, art and game reference | **Boards** (new); Projects' vision board becomes a board linked to the project |
| Anime/manga and show/film trackers | **Downtime** (new; it is in the mockup sidebar). LifeOS is the tracker from now on |
| Budget apps, habit/to-do apps | Money, Habits, Tasks (built). Import old history only if the owner names the app |

## 1. Downtime: anime, manga, shows, films (and books from BookOrbit)

**24 Dec 2026, owner:** a plain tracker with three lists: Want to watch, Watching, Watched. No list imports; the AniList and IMDb ones were removed,
and paused/dropped titles moved to Want to watch with a line in their notes. The import and status lines below are history.

Built 22 Dec 2026 with the AniList (anime and manga, by public username) and IMDb CSV imports. Status `current` is shown as Watching/Reading;
ratings are 1–10. **Not checked yet against a real export:** the IMDb CSV columns and Title Type values, and AniList's
`MediaListCollection` chunk arguments, against the owner's real list. Letterboxd and MyAnimeList imports are not built.


- `media_items`: kind (`anime` | `manga` | `show` | `film`), title, status (planning, watching/reading, completed, paused, dropped),
  progress (current/total episodes or chapters), rating, started/finished dates, cover image, notes, `source`/`externalId`.
- Page: a "now" shelf, lists by status, +1 episode/chapter buttons, rating. It feeds the Home "Reading & watching" card.
- Books stay in BookOrbit; Downtime shows them read-only from the BookOrbit connection (connections spec).
- **One-time imports:** the owner is leaving these apps, so import once instead of syncing. Re-running an import skips what is already there.
  Candidates: MyAnimeList list export (XML), AniList (its public data does not need sign-in), IMDb ratings/watchlist CSV,
  Letterboxd export CSV. **Check each export's real format before building**; none of these were verified.
- **Change to the connections spec:** AniList and Trakt move from ongoing OAuth sync to one-time import. Fewer stored keys.
- Optional: search cover images and episode counts when adding an item (AniList public API for anime/manga; a film/TV
  database API that needs a free key for shows). Check terms before using.

## 2. Boards (Pinterest replacement)

**Built 29 Dec 2026, the core, as agreed with the owner:** page `/boards` with covers, *All pictures*, and boards you add, rename and delete.
Pictures come from one + button (files or a link), dropping files on the board, or a pasted image; each has a title, tags, a note, a link and a board. Search and one tag at a time.
A link is read once through the Price checks' SSRF guard and robots.txt check, and the picture (up to 10 MB) is copied to the server.
**Pexels search (30 Dec 2026):** the + panel searches Pexels through its official API with a free key (Connections). A chosen photo is copied to the server, with its page as the link and “Photo by … on Pexels” as the note.
Its terms allow copies of chosen photos, but not bulk copying, and the API asks for a link to Pexels and photographer credit (read 30 Dec 2026).
**Pixabay search (30 Dec 2026):** Pexels had paused new keys, so the same panel searches Pixabay, and Pexels only when Pixabay is not connected.
Pixabay's API documentation asks apps to copy the pictures they use, keep each search for 24 hours and show where pictures are from; it allows 100 searches a minute and no bulk copying (read 30 Dec 2026).
**Google Images (31 Dec 2026):** the panel also searches Google through SerpApi, with a key from Connections. With both connected you choose where to search, Pixabay first because it isn't counted.
SerpApi's free plan has 250 searches a month and 50 an hour (read 31 Dec 2026), so a search runs only on a press, each page is one search, LifeOS keeps it for 24 hours, checking the key is free, and the owner's key does not serve other accounts.
A picture is copied from its own site through the Price checks' SSRF guard and robots.txt check, and some sites refuse. The page is kept as the link.
A project's vision board is the board linked to it; migration `boards` moved the old pictures there.
API: `GET/POST /boards`, `PATCH/DELETE /boards/:id`, `POST /boards/:id/pins` (multipart), `POST /boards/:id/pins/link`, `GET /boards/photos`, `POST /boards/:id/pins/photo`, `PATCH/DELETE /pins/:id`.
**Not built:** bookmarklet, Pinterest import, "Try it", status, boards in the Ctrl+K search. The list below is the original plan.

- `boards` (name, optional project, cover) and `pins` (board, image stored like attachments or cached from a link, source URL, title,
  note, tags, status: saved / to try / tried).
- Page: masonry grid per board, tag filter, search.
- **Saving a pin:** upload or paste an image; an image URL; or a page URL, where the server reads the page's preview image through
  the SSRF guard already used by Price checks. Plus a **"Save to LifeOS" browser bookmarklet** that opens a small LifeOS save
  page with the current page's URL. Phone share-sheet saving comes with the Android app (Phase 2).
- **Ideas to try:** a pin's "Try it" turns it into a task, a recipe (Meals) or a wish-list item (Money), keeping the link back.
- Projects' existing vision board images move to a board linked to that project. Nothing is lost.
- **Pinterest import:** Pinterest offers an official API with sign-in (v5, boards and pins). **Not verified;** check access rules,
  then import boards and pins once, downloading the images. Fallback: Pinterest's own data download, if it contains the pins.

## 3. Collections (Notion databases)

Built as Tables (`docs/specs/projects.md`), except rating, image and gallery. The text below is the first plan.

- `collections` (name, icon, fields as JSON: text, number, date, select, multi-select, checkbox, URL, rating, image)
  and `collection_items` (values as JSON, sort order).
- Views: table, board (grouped by a select field) and gallery. Sorting and filtering on any field.
- **Notion import:** Notion's "Markdown & CSV" export gives each database as a CSV. Import a CSV as a new collection and guess field types
  from the values; the owner fixes them before saving. **Check a real Notion export first.**
- Validate every value against its field type on the server (Zod), so bad imports can't corrupt a collection.

## 4. Templates (Notion templates and routines)

- A template is a named list of items with an optional day offset (for example "Trip: book flights, -14 days").
- "Use template" creates the tasks (or a checklist on a project) in one go. Reset and Routines already cover weekly reviews and repeating chores.

## 5. Obsidian (built)

Page `/notes`; API `/vault/notes` (`vault-files.ts`, shared with a project's notes, `docs/specs/projects.md`).

- The owner's vault folder is mounted into the API container (`OBSIDIAN_VAULT_PATH` in `infra/.env` → `/vault`). The page shows all of it as a
  folder tree and writes notes, folders and pictures in it. Saves, clashes, offline typing and earlier versions work as in a project's notes.
  A note inside a project's folder shares its earlier versions with that project. Moving one keeps its table row and the project's folder right.
- On the Notes page, **Show notes from** can focus an existing folder of the mounted vault or the already-authorized LifeOS Google Drive tree. The chosen folder is remembered on this browser per account and source. The tree, recent notes, tiles and shown search results are scoped to the view; new notes and uploads default inside it. Files retain their full paths and permissions, and intentional links outside it still open. This is a view, not an access boundary. A different mounted vault still requires owner configuration; Google Drive's existing Docs/Sheets picker adds individually selected files to LifeOS, and does not grant access to arbitrary Drive folders.
- Search looks in titles and text (`search`). Links are found the way Obsidian finds them (`linkFinder`): beside the note, from the top of the vault, or by name.
- The owner isn't used to Obsidian's markup, so it never shows: `[[links]]` read as plain links, `![[pictures]]` as pictures and `> [!note]` as a coloured box.
  They are added from the menus and saved the way Obsidian writes them. Pictures on the web are named, not loaded.
- With no vault folder, or when Obsidian is connected (Settings → Connections, Local REST API plugin) to a different vault, the page only reads: `GET /vault` and `GET /vault/note`.
- File access stays inside `/vault` (no `..` or symlink escapes) and skips `.obsidian/`. HTML in a note never runs.
- Renaming a note doesn't change the links to it in other notes. Not built: tags, graph, templates.
- Project notes and pins can point at a vault note and show it inline.

## Suggested order

Downtime (replaces the most apps, fills the Home card) → Boards → Collections → Templates → Obsidian view.

## Tests

- Each importer runs against a small recorded sample file; re-importing adds nothing.
- Collections: values of the wrong type are refused; a field type change converts or blanks values, never crashes.
- Obsidian: paths outside the vault, `..` and `.obsidian/` are refused; HTML in a note is not rendered.
- Boards: a page URL pointing at a private/internal address is refused (SSRF guard).
