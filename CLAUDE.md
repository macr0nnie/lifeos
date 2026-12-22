# LifeOS conventions

Start with `docs/STATUS.md`: what is built, what is next and how the owner likes to work.


- Commits are authored by `macr0nnie <108741802+macr0nnie@users.noreply.github.com>` only.
  No co-author, "Generated with" or other attribution lines.
- Keep code readable: simple structure, few comments, and comments only for a "why" the code can't show.
- Connections to other services use official OAuth or official personal tokens/API keys only, encrypted at rest
  (`docs/specs/connections.md`). Never store passwords or cookies, never scrape logged-in pages; services without an
  official option stay manual entry or CSV import. Never make a page look connected when it isn't.
- No AI features.
- Every API write goes through the global guards: session, Origin check, rate limit. New routes are
  private unless marked `@Public()`.
- Validate request bodies with Zod (`ZodPipe`); share schemas through `packages/shared`.
- Schema changes: edit `packages/db/src/schema.ts`, then `pnpm db:generate`.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e` before pushing.
