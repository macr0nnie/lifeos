# Price checks (Milestone 12)

Built 22 Dec 2026, following `docs/specs/home.md` §7. Turn it on per wish-list item ("daily check"); typing a price in always works.

- **Where it runs:** inside the API process, every 5 minutes it checks due items (`PRICE_CHECKS=off` turns it off). At most one request per
  store per minute; a successful check is due again in 24 h plus up to 6 h of jitter. `shortcut:` the plan's separate worker container is not
  built; move `PriceService.tick` into one if checks ever slow the API.
- **SSRF guard (`safeFetch`):** http/https on default ports only, no credentials in the link; the name is resolved and every address must be
  public (`isBlockedIp`: private, loopback, link-local, CGNAT/Tailscale 100.64/10, metadata 169.254.169.254, multicast, reserved, IPv6 ULA/link-local,
  mapped and NAT64 forms); the connection is pinned to the checked address; every redirect (max 3) is checked again; 10 s timeout, 2 MB limit,
  no cookies, generic user agent `LifeOS-PriceCheck/1.0`. Tested with private addresses and a redirect into a private network.
- **robots.txt** is read and cached per host for 24 h; a disallowed path is not fetched (`blocked`).
- **Extraction:** JSON-LD `Product` offers (Offer, AggregateOffer `lowPrice`, `@graph`, arrays, variants), then `product:price` / `og:price` meta tags,
  with htmlparser2 (no regex over the page). Local JSON-LD graph references and explicitly marked Offer microdata also work; an arbitrary price-looking number on a page is not a price. A price in another currency is kept in history but not compared.
- **Failures** (403, 429, 5xx, not found, no price, unreachable, refused, blocked) wait 1, 2, 4, then 8 days; after 5 in a row tracking stops with
  one alert: "We couldn't read the price for X. You can still update it by hand."
- **Insight rules (`priceInsight`)**, highest value first: target reached, lowest in 90 days (needs 21 days of history), price drop (≤ 90% of the
  30-day median, needs 5 points), sale started, affordable now (linked savings goal or this month's budget left), wait for a sale (within 14 days).
  Every message states its numbers. At most one alert per item every 3 days; alerts are in-app (Money and the Home Wish list card).
  Push notifications come with the phone app.
- **Sale events:** Black Friday is added on first use and computed each year (the day after the fourth Thursday of November, to the Monday);
  add your own with dates and an optional store.
- Prices typed in by hand, or given when an item is added, join the history and run the same rules.
- **Honest limits:** big stores often block automated reads and some store terms forbid them; a once-a-day check of your own items is low
  impact, but it is your call per item.
- API: `POST/DELETE /wish/:id/track` (POST checks once and returns the result), `GET /wish/:id/history`, `GET /wish-alerts?unread=true`,
  `POST /wish-alerts/:id/read`, `GET/POST /sale-events`, `DELETE /sale-events/:id`.

## Wishlist section in Money

Apply migration 0013 before starting this version. Existing wishes retain their prices, alerts and linked goals.

Paste a public product URL in **Store link**. LifeOS requests the page after a short pause. Review the result before adding the item, especially when a page groups several sizes or variants. Store pages that require login, run scripts to load their prices or deny automated requests may prevent tracking. A link alone is enough to save an item. Missing names are explicitly marked as inferred from the link; missing prices stay unknown. The preview updates the draft rather than saving automatically, ignores older links' late replies, and preserves any amounts and name the owner typed. Invalid price or target text leaves the form unsaved with a validation message. Temporary failures can be retried, while blocked links can be saved as bookmarks. Product thumbnails load directly from HTTPS image hosts without a referrer.

When the preview finds a price and currency, **Check daily** starts selected. Saving queues the item for the next scheduled check. The initial saved price is a user-confirmed entry. Later checks add automatic observations. Bought and dropped items stop tracking. Re-enable checking if you restore an archived item.

**Individual goal** tracks a separate savings target and amount saved in the item's currency. Use **Edit** to update the balance. The target price controls deal alerts independently. USD items can alternatively link an existing Finance goal. Saving a wish, recording savings and marking a purchase never post transactions or change envelope balances.

Amazon US and Canada, Deku Deals and Ulta links are bookmarks. Recognized Amazon product IDs link to Keepa charts, Ulta links include the offers page and Deku Deals links open the saved page. These shortcuts do not authorize accounts, import historical prices or run scheduled checks. For tracked stores the history shows the lowest observed price and its date.
