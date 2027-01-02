# LifeOS shared development guidance

Codex and Claude both work on this repository, often at the same time. Before starting, read `CLAUDE.md` (the
conventions, for both tools) and `docs/STATUS.md`. These rules keep the two from overwriting each other:

- **Own branch:** start each piece of work on a new branch from the latest `dev`, and open a pull
  request into it. Never commit to the other tool's branch or edit its working folder.
- **Nobody installs straight onto the live site**, Codex and Claude included: no builds, updates, migrations or edits
  in its folder. It installs the `prod` branch by itself, and only the owner merges into `prod`. Try things on the
  test site or in a dev copy (`docs/hosting.md`).
- **One database migration at a time:** before adding one, check that no other open pull request has a migration.
  Generate it on the latest `dev`, and generate it again if another one is merged first. Its `when`
  in `packages/db/migrations/meta/_journal.json` must be later than every earlier one, because the laptop skips any
  that is older than the last one it ran. Never change a migration that is already merged.

## Adding a widget or a style to Home

Work in the widget's own files, so nothing else in the app changes. The full rules are under "Library" in
`docs/specs/home.md`.

- **A new style:** write the component, and add one line to `styles` in that widget's file. Nothing else to touch.
- **A new widget** goes in `apps/web/app/(app)/widgets/YourWidget.tsx`, with its own CSS beside it (`YourWidget.css`,
  imported by the component, every class starting with the widget's name). Only two shared files get a line:
  `WIDGETS` in `packages/shared/src/home.ts` (id, title, widths, `optional: true` so it waits in the library and
  nobody's Home changes) and the import and entry in `LIBRARY` in `apps/web/app/(app)/Widgets.tsx`. The type check
  fails until both are there.
- **Data:** use what `home` already holds. If something is missing, load it inside the widget with `api()` instead of
  adding it to `Home`.
- **A part of another page** (`docs/specs/home.md`, "Other pages"): add a `part(...)` line to that page in
  `packages/shared/src/page-widgets.ts` and give it to the page's `<PageWidgets parts={{ … }}>`. The type check fails
  until both are there. Inside a part, size things with `@container part (…)`, because it can be any width.
- Don't change a saved id, the default style (the first one) or another widget's file. A widget that crashes is
  caught by `WidgetGuard`, so the rest of Home keeps working.
