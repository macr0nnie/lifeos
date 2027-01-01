# LifeOS — Connections: Spec (v1)

**24 Dec 2026, owner:** no manual or one-time list imports. The AniList and IMDb imports were removed, and Trakt is dropped; this overrides every import row below.

Status: decided 2026-12-22 by the owner. Shared parts and BookOrbit built 22 Dec 2026 (AniList and IMDb are one-time imports on Downtime). Phase 1 pages are already built, so each connector now fills a page that exists.

LifeOS can now connect to other services and fill in data itself.

**Rule (replaces the old "no stored third-party logins" rule):**
- Official connections only: OAuth "Sign in with…" or an official personal access token or API key the service hands out.
- Never store passwords or browser cookies. Never log in as the owner or scrape logged-in pages.
- Services with no official option stay as manual entry or CSV/file import.
- Every imported item shows where it came from and when it last synced. A page never looks connected when it isn't.

**24 Dec 2026, owner: sign in with one click where the service allows it.** Built: Google (Calendar and a YouTube playlist), GitHub and Steam, and the
Connections page in groups (Connected, Sign in, Key). This overrides the Calendar (`.ics` link) and YouTube rows and the `infra/.env` line below. The bank stays on CSV import.

- `POST /connections/:provider/sign-in` returns where to send the browser; `GET /connections/:provider/callback` finishes it. The return is tied to a one-time
  state for that user and service (30 minutes, in memory). Status `setup` means the app id or key is saved but the sign-in is not finished.
- **Google:** the owner's own OAuth client; Calendar (`google`, `calendar.readonly`) and YouTube (`youtube`, `youtube.readonly`) sign in separately with that one client, so they can be
  two Google accounts (owner, 28 Dec 2026). Events are replaced on each sync (`sourceFile` = `Google · <calendar>`);
  new playlist videos are added to Learning and never doubled, brought back after deleting, or removed.
- **Several people** (29 Dec 2026): every sign-in, key and synced item belongs to one account. Google is the only shared part: people without a Google setup of their own
  sign in through the owner's client, copied sealed into their own row, so its secret never reaches a browser. Google limits an unverified app to 100 people in total
  (support.google.com/cloud/answer/15549945). GitHub makes an app per person; Steam and TMDB need each person's own free key.
- **Google Drive** (28 Dec 2026): its own connection (`drive`) and its own token, because Google's picker flow does not allow `drive.file` together with other scopes.
  It borrows the Google client and its redirect address. Files upload to `LifeOS/<project>` (folders found by a private `appProperties` tag); CSV and Excel files can
  become Google Sheets. *Choose Google Sheets* opens Google's picker (`trigger_onepick`) and links the picked Sheets.
  A project's notes can live in that folder too, read and written through the Docs and Sheets APIs, which accept `drive.file` (`docs/specs/projects.md`). **Not checked against the live service.**
- **Google Health** (29 Dec 2026, owner asked for one click): `googlehealth`, its own sign-in with the same client, started by *Connect Google Health* on the Health page.
  Google Health API v4, read-only: daily steps (`dailyRollUp`), sleep and resting heart rate (`reconcile`), last 30 days. Field names come from Google's API
  description. Its scopes are Restricted at Google, which is meant for apps with many users; the owner's own unverified app shows a warning. **Not checked against the live service.**
- **GitHub:** the app manifest flow makes a private GitHub App with `issues: write` and `metadata`, `pull_requests`, `contents` and `checks` to read, so no key is ever pasted. An app made earlier has fewer of these; disconnect and sign in again. Its tokens last 8 hours and are refreshed.
- **Steam:** OpenID, confirmed with Steam (`check_authentication`), plus the owner's Web API key; `GetOwnedGames`, games of the last two weeks.
- **Not checked yet against the live services:** all three sign-ins and replies. Built from search extracts of the official docs and tested with made-up replies.
- **Deku Deals (Switch games; one exception to the official-only rule, allowed by the owner):** it has no official API. LifeOS reads the owner's public share link
  (wishlist or collection) with `.json` added: no login, that site only, every hour. The format comes from the README of github.com/kraroed/ha-dekudeals.
  **Not checked:** a real list, a wishlist's format, and the site's terms. The export has no prices or covers, as far as documented.
- Outlook and Apple calendars are not connected; `.ics` file import remains.

## Shared parts (build once)

- **`connections` table:** `id`, `userId`, `provider`, `status` (`connected` | `error` | `revoked`), `secret` (encrypted), `scopes`, `lastSyncAt`, `lastError`, `createdAt`.
- **All keys are entered on the website** (owner, 24 Dec 2026). This replaces every "put it in `infra/.env`" below.
- **Encryption:** AES-256-GCM. LifeOS makes the key on first start in `SECRETS_DIR`; `CONNECTIONS_KEY` (32 random bytes, base64) overrides it. The key is never stored in the database. Losing the key means reconnecting, not data loss.
- **Imported rows:** each table that receives imports gets `source` (`manual` | provider) and `externalId`, with a unique index on (`userId`, `source`, `externalId`). Syncs then upsert, so a re-sync never duplicates.
- **Sync:** a scheduled job in the API (Google's services every 15 minutes, the others every hour, daily for banks) plus a "Sync now" button. Failures set `status = error` with the message. Each failure in a row doubles the wait, up to 6 hours.
- **Click to sync:** opening LifeOS, clicking anywhere or coming back to it asks `POST /connections/sync`, at most every 5 seconds. It answers at once and syncs in the background whatever
  has its data kept in LifeOS and hasn't synced in the last minute (Google's services) or 5 minutes (the others). A service that failed keeps its wait. Open pages load again only when a sync
  brought something new, and wait for a menu or panel you just opened. Notes and their folders are looked at again on the same click. `CONNECTION_SYNC=off` turns it off.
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
| Obsidian | Key from the *Local REST API* community plugin; `GET /vault/…` only. Endpoints taken from a published client, **not checked against a running Obsidian** | Notes, project notes | Built 24 Dec 2026 |
| IMDb | No personal API found; import its ratings/watchlist CSV export | Reading & watching | First |
| Calendar | A calendar's secret `.ics` link first: read-only and no OAuth, works for Google, Outlook and Apple. Google Calendar API (calendar.readonly) only if two-way is wanted later | Calendar, Home Upcoming | With Calendar |
| Bank (TD) | SimpleFIN Bridge: the owner links the bank on SimpleFIN's site and LifeOS stores only the access URL it issues. Its homepage lists $15 a year, refreshing about once a day. **TD support not confirmed; check before building.** CSV import stays as the fallback | Money | With Money |
| YouTube tutorials | YouTube Data API v3 with OAuth: read one playlist the owner picks (e.g. "Tutorials"). 1 quota unit per page, 10,000 a day by default | Learning library | With Learning |
| Coursera | No personal API found (access appears to be partner-only). Its Calendar Sync (Settings → Calendar Sync → Other calendar) gives a private link to the deadlines, kept encrypted: upcoming ones become tasks, move when Coursera moves them, and are ticked when they leave the calendar (`apps/api/src/tasks/coursera.ts`). Format read from the owner's real calendar on 28 Dec 2026. Courses and progress stay manual | Tasks | Built 28 Dec 2026 |

Built (22 Dec 2026): `connections` table (plus `url`, `data` for the last synced snapshot, `failures`, `nextSyncAt`), `CONNECTIONS_KEY`
(`apps/api/src/connections/secret.ts`), sync every 15 minutes for Google's services and every hour for the others, backing off to 6 h after failures, Settings → Connections, and the Home
"Reading & watching" widget fed by `media_items` and BookOrbit. BookOrbit calls use plain `fetch` with no redirects (so the key goes
nowhere else) and allow private addresses, since the owner sets the URL; only http(s) without embedded logins is accepted.
BookOrbit books are kept as the last snapshot, not as `media_items` rows.
**Not checked yet:** the BookOrbit reply shape and whether `progress` is 0–100, against the owner's real server.

## Tests

- Unit: token encryption round-trip, and a wrong key fails.
- API: a re-sync of the same items upserts with no duplicates; a failed sync sets `error`; disconnect deletes the stored secret.
- Each connector is tested against recorded sample responses (BookOrbit's copies the shape above). Tests never call the real services.

## Not doing

- No password or cookie storage, no scraping logged-in pages.
- No writing back to the services in v1 (read-only). Exceptions: files the owner sends to Google Drive or Google Sheets, project notes kept there, and GitHub issues for projects where that is turned on.


## Entertainment catalog and tracking — free-provider amendment (2026-12-22)

Status: search is built (24 Dec 2026): Kitsu for anime and manga, because AniList's terms bar competing trackers, and TMDB for shows and
films with the owner's free token. Since 31 Dec 2026 also Open Library for books (no key), and RAWG for games with the owner's free key;
without it Wikidata finds games released on the Nintendo Switch by name, without covers. RAWG's terms ask for a link to rawg.io on the page and allow the free plan for personal use. Results are fetched on demand; a title you add keeps its poster link, year, description and total.
**Not checked yet:** Kitsu's, TMDB's, Open Library's, RAWG's and Wikidata's live replies and current terms (this includes TMDB's logo and caching rules). Not built: MangaBaka, daily refresh, drama/manhwa kinds, alternative titles. This section extends the first-build entertainment rows above. AniList/Trakt/IMDb history migration remains one-time; a permitted catalog lookup is separate from a user-account sync. LifeOS is the source of truth for personal progress, ratings, reviews and watchlists, not a new public competing tracker.

**Hard budget: $0 in recurring or per-request API fees for entertainment.** Use only documented official APIs or explicitly licensed datasets. Never enroll in a paid tier, enter billing details, scrape logged-in pages, bypass restrictions or silently substitute a paid provider. A provider that cannot be used under its terms at no cost stays disabled until a compliant free alternative is selected. Existing BookOrbit is self-hosted. The existing optional paid bank proposal above is not approved by this amendment; retain CSV as the no-cost fallback.

| Provider | Role | Access and release gate |
|---|---|---|
| AniList | Primary candidate for anime, including niche titles, seasonal releases, airing status and episode counts | Official GraphQL catalog API, no account OAuth for public metadata. Its terms prohibit competing trackers, bulk harvesting and use as a backup service. Confirm permission for this exact private LifeOS use before enabling queries or imports; if disallowed or uncertain, leave disabled and evaluate Kitsu or the official MyAnimeList API subject to their terms and catalog tests. |
| MangaBaka | Manga, Korean manhwa, Chinese manhua and light novels; chapters, volumes, cover and publication status where available | Official public catalog API; no personal account token for public reads. Review source-specific licenses, attribution, caching and competing-service restrictions before enabling. Use library.read only if the owner explicitly opts into account sync. If permission is unclear, disable and evaluate MangaUpdates under its terms. |
| TMDB | Korean, Chinese, Japanese and other Asian dramas, Western television and films; fallback anime/donghua metadata | Free non-commercial developer API key; comply with attribution and image/data policies. Keep key server-side in infra/.env; no personal-account OAuth needed. |
| BookOrbit | Existing self-hosted book library and current reading progress | Keep the read-only official API key integration described above; no additional service fee. |
| AniList, Trakt, IMDb | Legacy personal lists, ratings and history | One-time owner-authorized export/import only where permitted; no retained credential solely for migration. Do not bulk-copy provider catalogs. |

Official references (recheck at implementation): [AniList API](https://docs.anilist.co/guide/introduction), [AniList terms](https://docs.anilist.co/guide/terms-of-use), [MangaBaka developers](https://mangabaka.org/developers), [MangaBaka acceptable use](https://mangabaka.org/about/acceptable-use), [MangaBaka data license](https://mangabaka.org/about/data-license), [TMDB API FAQ](https://developer.themoviedb.org/docs/faq), [Kitsu API](https://hummingbird-me.github.io/api-docs/).

### Shared media implementation

- One Downtime library and Home Reading & watching widget. Filter by Anime, K-drama, C-drama, other Asian drama, Donghua, TV, Film, Manga, Manhwa, Manhua, Light novel and Books. Search relevant enabled catalog providers through the NestJS API; present original/alternative titles, year, media type, country, cover and available totals. Allow a user to select the correct match or create a custom title; never equate different adaptations or seasons automatically.
- Separate provider metadata from owner records in PostgreSQL/Drizzle. Store provider/external ID mappings and allowed provenance/last fetched time independently of personal status (planned, watching/reading, completed, on hold, dropped), episode/chapter/volume progress, ratings, notes, dates and optional streaming/source links. Own progress must remain editable without any provider account or network connection; metadata refresh cannot overwrite it. BookOrbit is read-only and labeled as such.
- Fetch current catalog results on demand. Refresh metadata for followed/ongoing items daily and upcoming seasonal entries weekly when the approved provider supports it, within quotas and caching/retention terms. Avoid a static-only anime snapshot as the primary catalog. A licensed maintained offline catalog may be an optional fallback after verifying data rights and freshness, never a dependency for tracking. Do not assume completeness or exact schedules for obscure titles.
- Make small bounded requests; debounce search, paginate, honor Retry-After, exponential backoff, and cache only as allowed. No full-catalog downloads unless explicitly licensed for that purpose. Refresh failures retain permitted last-known data and show source, stale timestamp and retry option. Missing totals stay unknown, not zero. Disabling a provider never deletes owner-created progress or notes; remove restricted metadata if its license requires that.
- In Settings > Connections, distinguish a metadata provider (Enable/Disable, key configured, last refresh, error, attribution) from an account connector (Connect/Disconnect/Sync now). Avoid unnecessary OAuth, API keys in browser bundles, paid dependencies and duplicate accounts. Use existing passkey authentication and encrypted secret handling; no passwords or cookies. Viki/Netflix/iQIYI links are just manual links, not automatic playback tracking.

### Acceptance criteria

- [ ] Confirm official free-tier availability and permitted LifeOS usage for each provider, record attribution and cache rules; blocked or paid providers are disabled. No paid account, billing or subscription is created.
- [ ] Test search with a representative corpus of current/upcoming anime, niche older anime, donghua, K-dramas, C-dramas (including alternate/native titles), manga, manhwa and manhua. Document misses; fallback to custom entry instead of promising complete catalog coverage.
- [ ] Add a title, update episode/chapter progress, mark complete, rate and review; all persist across reload, regardless of provider availability.
- [ ] Simulated daily refresh updates episode/chapter availability without resetting owner progress; repeated imports/search matches do not create duplicates.
- [ ] Test missing totals, ambiguous titles, seasons/adaptations, rate-limit responses, offline provider, expired credentials and disabled provider. Existing library remains usable.
- [ ] Unit/API tests use recorded or mocked responses; run pnpm lint, typecheck and test, plus relevant web tests before claiming implementation. Add setup instructions and attribution to README.

## Hosted managed setup (optional)

Set `MANAGED_CONNECTIONS=on` in the hosted deployment's `infra/.env` only. Keep it off on a private/Tailscale installation. Rebuild/restart the API through the normal release process. No database migration or transfer is required.

- The owner registers a dedicated Google OAuth Web application for the hosted HTTPS origin and adds the callback at `<your-host>/api/v1/connections/google/callback`. In Settings → Connections, open one Google service and **Save setup** (client ID and secret); this does not sign the owner in or grant access to any personal account. The other Google services reuse those app credentials. Each member still grants their own access through Google's site, chooses accounts separately, and can disconnect their own data. Existing personal Google tokens remain separate. The owner can disconnect their personal account without removing the shared application credentials; choosing Remove app setup explicitly can make new member sign-ins unavailable until another setup is saved. This is not Google sign-in for LifeOS accounts themselves.
- The owner configures TMDB, RAWG, Pixabay and Pexels once, using their official application credentials and only where the project's usage is permitted under provider terms; members' cards show Available, Awaiting administrator, or Needs administrator attention. These are server-side public searches, not personal account connections. Existing member keys remain usable, but members cannot replace shared-provider setup in managed mode. Disconnecting their own saved connection does not delete an owner credential. Key rotation, rate limits, verification and revocation are administrator responsibilities. Keep the existing non-commercial/free use, attribution, and API quotas.
- GitHub still asks each member to authorize/install their own GitHub app. Steam still needs the member's official Web API key and OpenID sign-in, SerpApi an individual key, and Coursera/Deku Deals their own links. No passwords or browser cookies are stored.
- Local-network Obsidian and BookOrbit are unavailable in managed mode, including previous connection rows. Google Health web access is also blocked until the hosted app completes Google's required verification and the administrator explicitly sets `HOSTED_GOOGLE_HEALTH_VERIFIED=on`. This is an attestation after verification, not a way to bypass Google's review. Manual and Android on-device health tracking do not depend on that flag.
- Provider setups and external consents are separate per deployment. Do not copy credentials or data from the private laptop. Changes to the public address require updating OAuth redirect configuration; actual authorization and provider approval require a registered app and must be verified separately before public use.
