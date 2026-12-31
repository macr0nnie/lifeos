# LifeOS conventions

Start with `docs/STATUS.md`: what is built, what is next and how the owner likes to work.
Codex works on this repository too; the rules for working side by side are in @AGENTS.md.


- Commits are authored by `macr0nnie <108741802+macr0nnie@users.noreply.github.com>` only.
  No co-author, "Generated with" or other attribution lines.
- Name branches after what they do, as `type/short-description` (`feature/downtime-search`, `fix/calendar-drag`,
  `docs/branch-naming-rule`). Never put `claude`, another tool's name or random words in a branch name. If a session
  starts on an assigned name like `claude/...`, create a properly named branch before the first commit and push that.
- Keep code readable: simple structure, few comments, and comments only for a "why" the code can't show.
- Connections to other services use official OAuth or official personal tokens/API keys only, encrypted at rest
  (`docs/specs/connections.md`). Never store passwords or cookies, never scrape logged-in pages; services without an
  official option stay manual entry or CSV import. Never make a page look connected when it isn't.
- No AI features.
- Every API write goes through the global guards: session, Origin check, rate limit. New routes are
  private unless marked `@Public()`.
- Validate request bodies with Zod (`ZodPipe`); share schemas through `packages/shared`.
- Schema changes: edit `packages/db/src/schema.ts`, then `pnpm db:generate`.
- Before pushing, run `pnpm lint && pnpm typecheck && pnpm test`, and the browser tests of the pages you changed
  (`pnpm e2e money.spec.ts`). GitHub runs the rest once (`docs/hosting.md`, "What GitHub checks"). Changes to sign-in, accounts
  or the database: run all of `pnpm e2e`. Tag a browser test `@critical` only if LifeOS is unusable when it fails.
