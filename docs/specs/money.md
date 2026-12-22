# Money (Milestone 6)

From the "Money" artboard. Built 22 Dec 2026. Amounts are whole cents; spending is positive, money in negative.

- **Months:** the arrows move the whole page to any month: income, budget, spending and savings. Subscriptions, goal balances and the wish list
  always show today's state; quick add and deposits are only on the current month.
- **At the top:** income (money in), left in budget, saved (put into goals that month) and left over (income − spending − saved).
- **Limits per month** (`envelope_limits`): a limit counts from its month until a later month sets another. `envelopes.limit_cents` is only the
  fallback for months before the first one, so envelopes from before this change keep their budgets. Deleting an envelope removes it from every month.
- **Income:** typed in with a date, or money in from a CSV. Both are transactions with a negative amount.
- **Envelopes** with monthly limits; their total is the month's budget. Each shows spent / limit with a marker where an even pace puts you today.
  No envelopes are made up for you: the page starts with a form to add them.
- **Quick add:** "12.50 tesco", "8 cinema fun": amount first, then the payee; an envelope named in the text wins, else word rules (`parseSpend`).
- **Word rules:** a payee containing the word goes in that envelope. Picking an envelope for an uncategorised transaction adds a rule from
  the payee's first word of 3+ letters.
- **CSV import:** parsed in the browser (`parseCsv`, `detectColumns`, `csvRows`). Handles a header row (date, description, amount or debit/credit)
  and TD's header-less layout (date, description, withdrawal, deposit, balance). With one amount column, the sign most rows share counts as spending.
  A dry run shows new, duplicate (same account, date, amount and payee), money in, and card payments/transfers (skipped so nothing counts twice).
  A bank **Category** column (Capital One has one) sorts rows into the envelope with the same name when no word rule matches;
  card payments ("PYMT", category "Payment/Credit") are skipped as transfers.
  `shortcut:` the column guess is untested against real TD or card exports; send one before relying on it (as the plan asks).
- **Subscriptions:** spotted from steady monthly repeats (25–35 days apart, within 5%), confirmed one by one. The bell highlights a renewal
  3 days ahead on the Money page; push notifications come with the phone app.
- **Savings goals** with + $20 or any amount (negative takes out). Each change is a row in `goal_deposits`; what a goal already had when it was
  created does not count as saved that month. Also a **wish list** (link, price, target, linked goal, bought/dropped). Automatic price checks are Milestone 12.
- Home: **Budget** widget. Reset's look-back shows last week's spending.
- API: `GET /money?today` (the month that date is in), `PUT /envelopes/:id/limits/:month { limitCents }`, `POST /goals/:id/deposits`, CRUD at `/envelopes`, `/transactions` (PATCH `{ envelopeId, addRule }`), `/word-rules`, `/subscriptions`, `/goals`, `/wish`,
  and `POST /money/import { file, account, rows, commit }`.
