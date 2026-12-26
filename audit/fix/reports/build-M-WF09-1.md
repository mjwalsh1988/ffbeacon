# Build M-WF09-1

## Issue 231: built

Guest speed limits
- lib/signal-scout/route-helpers.ts: new claimGuestAddressSlot and
  GUEST_ADDRESS_LIMITS_PER_MINUTE (search 240, guess 90, hint 60, round start
  30 per address per minute). It uses claimRateLimitSlot, keyed ip:<salted
  hash>, buckets signal_scout_guest_<action>. Signed-in players are not
  affected. A failed limiter call refuses the request.
- Claimed before the per-cookie claim in the search, round, guess and hint
  routes, so a refused address writes no row in
  signal_scout_activity_counters. The round start route is not named in the
  brief; it wrote a row per new cookie too, so it has the limit.
- The per-cookie limits and the guest daily round cap are unchanged.

Table growth
- New lib/signal-scout/counter-retention.ts: deletes counter rows with
  game_date more than 8 ET days old. The admin integrity page reads 7 days.
- app/api/cron/recalculate-derived/route.ts runs it nightly, non-fatal, and
  returns scoutCounterRowsDeleted.
- rate_limit_hits (the new address rows) is already pruned by the same job.

Checked first (read-only SQL, 2026-12-26)
- signal_scout_activity_counters holds 199 rows, 196 of them older than 8
  days, oldest 2026-07-11. The first nightly run after deploy deletes those.
  Record the count before the deploy.

Visitor-facing text: none new. A refused guest gets the existing
rate_limited message.

DATABASE STEP: none. No migration. The first cron run after deploy deletes
live rows (see the count above).

## Tests
- New lib/signal-scout/counter-retention.test.ts (3).
- One address-limit test in each of the guess, hint and round route tests, two
  in the search route tests, one in the cron route test. The four route tests
  now mock lib/rate-limit-claim.
- vitest on app/api/games, lib/signal-scout, the cron, lib/would-you-rather and
  lib/long-shot: 60 files, 651 tests passed. eslint clean on the changed
  folders. tsc: one error in a file I did not touch,
  lib/sitemap/sections.ts(345,19) SLEEPER_SOURCE.

## Not done
- Not tried in a browser.

## Noticed, not fixed
- app/games/signal-scout/page.tsx builds the guest address from the first
  x-forwarded-for entry and "unknown", not lib/client-ip.ts, so its "guest
  rounds remaining" figure can read a different hash than the routes write.
- A script with many addresses is still only limited per address.

## Review fixes

From audit/fix/reports/review-M-WF09-1.md, all six applied. Where this differs
from the sections above, this is current.

1. The four prune counts now sit right after failedSteps, inside the 2 kB the
   run ledger keeps. The counter count is also logged.
2. app/games/signal-scout/page.tsx derives the guest address with
   hashGuestIp(clientIp(...)), as the routes do.
3. The counter delete runs in batches of 5,000, oldest first, with a 20 second
   budget that also leaves the last 30 seconds of the run. A large backlog
   clears over several nights. No index and no migration: each batch is one
   boundary read and two deletes.
4. Changed visitor-facing sentence (lib/signal-scout/client.ts), was "Too fast.
   Give the signal a second and try again.", now:
   "Too many requests. Wait up to a minute and try again."
   The search box still says "Too many searches. Change the text to try
   again." (shared combobox, not in the finding, unchanged).
5. Cron tests: a failed delete leaves the run at 200 with no failed step, and a
   non-zero count is reported ahead of the large fields.
6. lib/signal-scout/route-helpers.test.ts tests claimGuestAddressSlot directly.

lib/signal-scout/settings.ts is another batch's and was not touched.

## Second review fixes

1. A failed batch now throws "<error> (after N rows deleted)", which the cron
   logs.
2. A run that stops short logs ", stopped at the time limit" in place of
   ", more remain".
3. A failed limiter call now answers 503 limit_unavailable. New visitor-facing
   sentence: "Your request could not be checked. Try again."
   lib/rate-limit-claim.ts gained an optional onFailure callback; other callers
   are unchanged. The address limit refusal still reads "Too many requests.
   Wait up to a minute and try again."
