# LifeOS — Connections: Spec (v1)

Status: decided 2026-12-22 by the owner. Not built yet. Phase 1 pages are already built, so each connector now fills a page that exists.

LifeOS can now connect to other services and fill in data itself.

**Rule (replaces the old "no stored third-party logins" rule):**
- Official connections only: OAuth "Sign in with…" or an official personal access token or API key the service hands out.
- Never store passwords or browser cookies. Never log in as the owner or scrape logged-in pages.
- Services with no official option stay as manual entry or CSV/file import.
- Every imported item shows where it came from and when it last synced. A page never looks connected when it isn't.

## Shared parts (build once)

- **`connections` table:** `id`, `userId`, `provider`, `status` (`connected` | `error` | `revoked`), `secret` (encrypted), `scopes`, `lastSyncAt`, `lastError`, `createdAt`.
- **Encryption:** AES-256-GCM, key from a new env var `CONNECTIONS_KEY` (32 random bytes, base64). The key is never stored in the database. Losing the key means reconnecting, not data loss.
- **Imported rows:** each table that receives imports gets `source` (`manual` | provider) and `externalId`, with a unique index on (`userId`, `source`, `externalId`). Syncs then upsert, so a re-sync never duplicates.
- **Sync:** a scheduled job in the API (default every 6 hours, daily for banks) plus a "Sync now" button. Failures set `status = error` with the message. Back off after repeated failures.
- **OAuth flow:** `GET /connections/:provider/start` → provider → `GET /connections/:provider/callback`. Store the token, then run the first sync.
- **Settings → Connections page:** one row per service: Connect / Disconnect / Sync now, last sync time, last error, and what it fills in.
- **Owner setup per service:** LifeOS is self-hosted, so the owner registers a free developer app with each OAuth service and puts its client ID and secret in `infra/.env`. The redirect URL is the LifeOS address (`WEB_ORIGIN`). The README gets a short how-to for each.

## Services, in build order

Each one lands with the page it fills, so nothing shows empty connections.

| Service | How it connects | Fills | Order |
|---|---|---|---|
| AniList (anime, manga) | **One-time import** (owner is leaving AniList; `docs/specs/replace-apps.md`). Its public data needs no sign-in | Reading & watching widget on Home; later Downtime | First |
| Trakt (shows, films) | **One-time import** (owner is leaving Trakt; `docs/specs/replace-apps.md`). If its history needs a user token, use it once and don't keep it | Reading & watching | First |
| BookOrbit (owner's self-hosted book library; owner does not use Hardcover) | Official BookOrbit API key, created by the owner under Settings > You > API keys with **Read** access, no extra permissions, an expiry. Sent as `Authorization: Bearer bok_…`. LifeOS calls `GET {BOOKORBIT_URL}/api/v1/dashboard/widgets/currently-reading` → `books[]` with `bookId`, `title`, `authors[]`, `progress` (percentage per BookOrbit's own types; confirm 0–100 on a real response), `hasCover`, `secondsLeft`. The URL is set by the owner, e.g. `http://host.docker.internal:<port>` when both run in Docker on the same PC. Source: BookOrbit repo (github.com/bookorbit/bookorbit) docs/API_KEYS.md, server/src/modules/dashboard, packages/types/src/dashboard.ts — read from source, not a running server | Reading & watching | First |
| IMDb | No personal API found; import its ratings/watchlist CSV export | Reading & watching | First |
| Calendar | A calendar's secret `.ics` link first: read-only and no OAuth, works for Google, Outlook and Apple. Google Calendar API (calendar.readonly) only if two-way is wanted later | Calendar, Home Upcoming | With Calendar |
| Bank (TD) | SimpleFIN Bridge: the owner links the bank on SimpleFIN's site and LifeOS stores only the access URL it issues. Its homepage lists $15 a year, refreshing about once a day. **TD support not confirmed; check before building.** CSV import stays as the fallback | Money | With Money |
| YouTube tutorials | YouTube Data API v3 with OAuth: read one playlist the owner picks (e.g. "Tutorials"). 1 quota unit per page, 10,000 a day by default | Learning library | With Learning |
| Coursera | No personal API found (access appears to be partner-only); stays manual | Learning | — |

Note: the Reading & watching widget and its `media_items` table (`docs/specs/home.md` §6.3) are not built yet; they come with the first connectors.

## Tests

- Unit: token encryption round-trip, and a wrong key fails.
- API: a re-sync of the same items upserts with no duplicates; a failed sync sets `error`; disconnect deletes the stored secret.
- Each connector is tested against recorded sample responses (BookOrbit's copies the shape above). Tests never call the real services.

## Not doing

- No password or cookie storage, no scraping logged-in pages.
- No writing back to the services in v1 (read-only).
