# Projects (Milestone 7)

From the "Projects" artboard. Built 22 Dec 2026.

- **Projects** (the same ones Tasks uses) gain a kind, a goal and archiving. Tabs per active project, plus **All projects**: a six-month
  timeline of every dated milestone, and "Coming up" below it.
- **Plan:** milestones (name, optional date, done), each counting the tasks linked to it (`tasks.milestone_id`).
  Done goes through Tasks' complete (XP). New tasks link to the next milestone unless another is picked.
- **Tracking:** each project is a **Board** (the Tasks board, `BoardView`, with only this project's cards) or a **List** (checklist with the
  quick-add line). Both show the same tasks, so switching loses nothing. A task opens as a card above the board. Tasks and Projects share
  `useTaskActions`, so undo works the same on both.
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
- **Vision board:** images only, stored like files.
- API: `GET /projects/all`, `PATCH /projects/:id`, `POST/PATCH/DELETE /milestones`, `POST /project-links`, `POST /project-links/:id/refresh`,
  `DELETE /project-links/:id`, `POST /project-notes`, `POST /project-notes/import`, `DELETE /project-notes/:id`,
  `POST /projects/:id/files?kind=file|pin` (multipart), `GET/DELETE /files/:id`, `GET /projects/:id/folder`,
  `GET /projects/:id/folder/file?path=…`, `POST /projects/:id/drive-files?as=file|sheet` (multipart), `POST /projects/:id/sheets/pick`,
  `GET /project-links/:id/sheet`.
