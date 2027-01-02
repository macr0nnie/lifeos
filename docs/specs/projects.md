# Projects (Milestone 7)

From the "Projects" artboard. Built 22 Dec 2026.

- **Projects** (the same ones Tasks uses) gain a kind, a goal and archiving. Tabs per active project, plus **All projects**: a six-month
  timeline of every dated milestone, and "Coming up" below it.
- **A project has tabs** (the owner asked for them back on 2 Jan 2027, after one page without tabs from 29 Dec 2026): Tasks, Tables, Notes, Calendar (a month that names what is on each day, what is coming up, and milestones) and Files (links, files and the vision board).
  They are always there, empty or not. A project with a table and no tasks or GitHub repository opens on Tables. Each project keeps its open tab while LifeOS stays open.
  **Home** is a tab that is off until *Tabs* or *Customize* turns it on: everything the project uses on one page, as widgets.
  *Customize* moves, resizes, swaps and removes them with the same editor as every other page, and each project keeps
  its own layout for each screen size (page `project:<id>`, parts in `packages/shared/src/page-widgets.ts`).
  A widget with nothing in it (no milestones, no links) stays away until it has something, on Home and in *Customize*.
  *Tabs* hides tabs and orders Tasks, Tables and Notes (`projects.sections`, null for the usual tabs).
  An open note takes the whole page. The vision board opens in the page's place. GitHub settings are under *Edit*.
- **No drop-downs:** choices are buttons, or coloured tags and dots that open all their choices (`Choose` in `Tables.tsx`). A new card only asks for a name.
- **Milestones ahead** (`Timeline.tsx`): on All projects, a lane per project from last month to four months ahead. PR 98 dropped it by accident; the owner asked for it back on 31 Dec 2026.
- **Commits:** a linked repository shows its commits per week for 12 weeks. GitHub counts them in the background, so a new link may only show them after a refresh. Not tried with the real GitHub yet.
- **Milestones** (name, optional date, done), each counting the tasks linked to it (`tasks.milestone_id`).
  Done goes through Tasks' complete (XP). New tasks link to the next milestone; the opened task has buttons for another.
- **Tracking:** each project is a **Board** (the Tasks board, `BoardView`, with only this project's cards) or a **List** (checklist with the
  quick-add line). Both show the same tasks, so switching loses nothing. A task opens as a card above the board. Tasks and Projects share
  `useTaskActions`, so undo works the same on both.
- **GitHub issues:** *Edit*, GitHub links a project to one repository (`projects.github`). Open issues come in as cards; `tasks.github` holds the issue number and
  what GitHub last had (`seen`), so an edit on either side is told apart (`mergeCard` in `packages/shared/src/github.ts`). It syncs when the project opens, 2 seconds
  after an edit, on *Sync now*, and every 10 minutes.
  - Doing and Waiting are the labels `doing` and `waiting`; other labels are kept. Done closes the issue, and an issue closed on GitHub finishes the card (with XP).
  - An edit made in LifeOS beats one made on GitHub to the same title or notes. A status change on GitHub wins.
  - Nothing is sent until *Send to GitHub* is turned on for that project. It says who can read the repository first, and turns itself off if a private repository becomes public.
  - Priority, dates, milestones and comments are not matched. Deleting a card leaves its issue; disconnecting leaves both.
  - Not checked against the live GitHub yet; also that GitHub makes a missing label by itself.
- **Features** (`GET /projects/:id/github/features`, `GithubFeatures.tsx`): each open or lately merged pull request, and each branch without one, as a line of steps: commits, pull request, checks, merged.
  Read from GitHub when the project opens and kept for a minute; nothing is stored or sent. At most 20 open, 10 merged and 10 branches without a pull request; one that was closed unmerged is left out.
  It belongs to a card by "Fixes #12" in the pull request, a number in the branch name, or the same title, and then stands under the card's milestone; else under its milestone on GitHub.
  Needs `pull_requests`, `contents` and `checks` to read, which a GitHub app made before 29 Dec 2026 doesn't have: disconnect and sign in again. Not tried yet through a real sign-in.
- **Notes:** a folder tree, and the open note on its own, in the home the owner picks per project (`projects.notes_in`, changeable later; nothing
  is moved): a folder of the Obsidian vault (`projects.notes_folder`; needs `OBSIDIAN_VAULT_PATH`, the Local REST API connection only reads) or Google Drive.
  API: `/projects/:id/notes` (`file`, `folders`, `files`, `move`, `raw`, `versions`, `search`).
  - The editor (`notes/editor`, TipTap) reads and writes Markdown. **A block nobody edits is written back exactly as it was**, and what the
    editor can't show without loss (HTML, footnotes, maths) stays as its own text. Underline is left out: Markdown has none.
  - A save names the text it started from (a hash). If the file changed meanwhile the API answers 409 and the browser joins both edits;
    lines changed on both sides are shown for the owner to choose. Typing is kept on the device until it is saved, also through a reload.
  - The text from before an edit is kept in `note_versions` (one per 10 minutes of editing, 30 per note).
  - Search, recent notes, links and pictures work as on the Notes page (`docs/specs/replace-apps.md`, section 5). In Google Drive, search asks Google, and links between notes and new pictures are not there.
  - Not yet: opening a note offline that isn't open already.
  - **In Google Drive** (`drive-notes.ts`): the project's own folder, `LifeOS/<project>`. A Google Doc shows as a note and is read and written as Markdown, changing only
    the words that were edited, so fonts, spacing, pictures and chips stay (`google-doc.ts`). Google refuses a write if the Doc changed since it was read, and that becomes
    the same 409. A Sheet is a grid saved one cell at a time (`GET notes/sheet`, `PUT notes/sheet/cell`), unless the cell changed meanwhile; the first 500 rows and 52 columns.
    Docs and Sheets the owner already has are picked in Google's window (`POST notes/pick`) and get a shortcut in the folder, so they stay where they are. Deleting moves to
    Drive's trash; a picked file only loses its shortcut. LifeOS sees only what it made or the owner picked, so files put in the folder by hand don't appear until picked.
  - Limits: only a Doc's first tab; ticked checklist items become ☑ characters; pictures, chips, joined cells and a table of contents are changed in Google Docs;
    Sheets can't be edited offline. An open note looks for changes made in Google every 5 seconds, a Sheet every 10 and the folder every 15.
- **Tables** (`project_tables`, `table_rows`): columns are text, number (or money, in the currency from Pages), date, status, tags, checkbox, link, files, email, phone or last edited.
  A table without a project (`project_id` empty) is only on the Tables page, which lists them all.
  - **Views** (`views`, JSON): a table, board or calendar with its own filters, sorting, groups, hidden columns and totals. Until one is changed they are made from the columns (`viewsOf`). `view` is the one open last.
    All of that is worked out in `packages/shared/src/tables.ts`, in the browser.
  - **Files** in a cell are `attachments` with entity `table_row`, 10 MB each, and are deleted with their row, column or table.
  - **CSV and Notion import** (`tableFromCsv`): a column only gets a type that all of its values fit, else it stays text. Up to 5,000 rows and 40 columns. Times and end dates are left out, and it says so.
    Page contents and files from Notion are not brought in.
  - API: `POST/PATCH/DELETE /project-tables`, `POST /project-tables/:id/rows`, `PATCH/DELETE /table-rows/:id`, `POST /table-rows/:id/files?column=`, `DELETE /table-rows/:id/files/:file`.
  - Not there: notes on rows outside a project, links between tables, formulas, gallery, row templates.
- **Links and files** has the uploads, Keep import and links described next.
- **Files:** PDF, PNG, JPG, GIF, WebP, Markdown and text, up to 10 MB each. The type comes from the extension and must match the file's
  first bytes (`uploadType`); SVG, HTML and anything else is refused. Files are stored on the server (`UPLOAD_DIR`, `infra/data/uploads` in Docker),
  recorded in `attachments`, and served only to their owner with `nosniff` and a strict CSP. Preview: images, PDFs, text.
- **Drive folder:** the files in the project's own subfolder of `PROJECT_FILES_PATH` (a mirrored Google Drive folder, or any folder), read-only, newest
  first, found by the project's name (`folderKey`: ignores capitals and characters a folder name can't hold). Same types and first-byte check as Files, no size limit.
- **Send new files to:** LifeOS, Google Drive, Google Sheets (CSV, TSV, Excel, ODS) or LifeOS and Google Drive. Four go at a time; each file that fails is named with the reason.
- **Google Drive:** what was sent there and the Sheets chosen from Drive, kept as links (`project_links`, kind `drive` or `sheet`). Show reads the first tab of a Sheet
  (200 rows, 30 columns). Removing one only removes the link.
- **Notes:** Obsidian links (`obsidian://open?vault=…&file=…`, opened in Obsidian), Markdown files dropped in Files keep a copy, and
  **Keep import** from a Google Takeout export: choose the per-note `.json` files; trashed notes are skipped.
  `shortcut:` the Keep field names (title, textContent, listContent, labels, isTrashed) are from memory; check one real export.
- **Links:** a public GitHub repo shows description, stars, forks, open issues and last push, read from `api.github.com` (a fixed host,
  so a pasted link can't make the server fetch anything else; no GitHub login is stored); Refresh re-reads it. Figma and other links are kept as links.
- **Vision board:** the board linked to the project (`docs/specs/replace-apps.md`, section 2), made when its first picture is added.
- API: `GET /projects/all`, `PATCH /projects/:id`, `PUT/DELETE /projects/:id/github`, `POST /projects/:id/github/sync`, `PUT/DELETE /projects/:id/github`, `POST /projects/:id/github/sync`, `POST/PATCH/DELETE /milestones`, `POST /project-links`, `POST /project-links/:id/refresh`,
  `DELETE /project-links/:id`, `POST /project-notes`, `POST /project-notes/import`, `DELETE /project-notes/:id`,
  `POST /projects/:id/files` (multipart), `GET/DELETE /files/:id`, `GET /projects/:id/folder`,
  `GET /projects/:id/folder/file?path=…`, `POST /projects/:id/drive-files?as=file|sheet` (multipart), `POST /projects/:id/sheets/pick`,
  `GET /project-links/:id/sheet`.

## Tables

A project can hold its own tables, for college or job applications or anything else (`project_tables`, `table_rows`).

- Columns are text, number, date, status, checkbox or link. The first is always the row's name. The definitions and the check on every value are in `packages/shared/src/tables.ts`; a value that doesn't fit is refused with a message.
- A table with a status column can also be shown as a board. It is the same rows, and dragging a card changes its status.
- Changing a column's type keeps the values the new type can hold, and asks before clearing any. A status choice can't be removed while rows use it.
- A row's note is a normal note in the project's Notes folder, under a folder with the table's name. Renaming or moving it in LifeOS keeps the link; doing so in Obsidian doesn't.
- Every date column feeds the mini calendar.
