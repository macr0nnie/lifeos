# LifeOS shared development guidance

Codex and Claude both work on this repository, often at the same time. Before starting, read `CLAUDE.md` (the
conventions, for both tools) and `docs/STATUS.md`. These rules keep the two from overwriting each other:

- **Own branch:** start each piece of work on a new branch from the latest `milestone-0-foundations`, and open a pull
  request into it. Never commit to the other tool's branch or edit its working folder.
- **One installer:** only Claude updates the LifeOS that runs on the owner's laptop, after a backup and with the
  owner's yes. Codex doesn't install, update or migrate it.
- **One database migration at a time:** before adding one, check that no other open pull request has a migration.
  Generate it on the latest `milestone-0-foundations`, and generate it again if another one is merged first. Its `when`
  in `packages/db/migrations/meta/_journal.json` must be later than every earlier one, because the laptop skips any
  that is older than the last one it ran. Never change a migration that is already merged.
