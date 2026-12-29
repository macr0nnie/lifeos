# Downtime: personal media collection

The existing Downtime tracker becomes a collection arranged by media type rather than repetitive cards.
Books and manga stand like books; shows, anime and films sit in disc cases; owned Nintendo Switch titles
sit in slimmer game cases. Actual catalog covers are displayed where available, otherwise a named,
theme-colored jacket is used. All colors use the site's Catppuccin roles and the content container still
controls the page width. Status accordions are not used: the shelf filter is independent of the media filter,
and status, rating, progress and delete stay inline on each item.

- All shelves aggregates existing local titles, BookOrbit current books, Steam recent play and Deku Deals.
  Switch and book filters select their respective catalog searches. The older anime/manga/Kitsu and
  show/film/TMDB behavior stays available. Synced titles are labeled read-only; eligible owned Switch games
  in the Deku Deals collection can be tracked in LifeOS without searching again.
- Books use the public [Open Library Search API](https://openlibrary.org/dev/docs/api/search) and available
  cover IDs. Author and first publication year populate where available. Progress is manually entered
  because editions have different page counts. BookOrbit continues to own its own reading progress.
- Switch uses the [Wikidata API](https://www.wikidata.org/wiki/Help:Data_access): find a title and check
  its Nintendo Switch platform claim before returning it. There is no Nintendo account, purchase-history
  API or paid service. A title saved to the Switch shelf is treated as owned, and can be marked backlog,
  playing or played. Wikidata coverage varies; cover art is not implied by a logo/photo. If known, the
  owner may set an HTTPS cover URL. The browser displays imagery directly, not via a backend fetch.
- Catalog source IDs are validated against the source and kind. The existing user/source/external-ID
  unique index preserves ratings/progress across re-adds. Existing rows, provider connections and
  manual entry remain; no new tables or migration. The Drizzle text-enum type expands, not SQL storage.
- No third-party login, secrets, live user data, or external data transfer other than the requested
  public-catalog search and displaying remote covers. External catalogs can be unavailable; search
  failures are visible and the manual add fallback stays available.

Acceptance: add books/games from search, update play or reading state and rating, reload, confirm account
isolation and repeat-save uniqueness; keep original anime/show episode behavior; test 1440 and 390
viewports in Latte and Mocha without horizontal overflow. Browser demo uses entirely synthetic records/art.
