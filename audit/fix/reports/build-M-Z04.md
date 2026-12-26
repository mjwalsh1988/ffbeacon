Build M-Z04 (league sync crons, league pages, My Beacon Sleeper leagues)

Built: #273, #102, #270, #238, #272, #103, #271, #275. Already built: #44, #274. No database step. No migration.

Per issue

#273 broken queue reports healthy
- app/api/cron/league-sync-worker/route.ts: a failed lease request is recorded through recordCronRun as an error (which alerts) and both GET and POST answer 500 "The queue lock could not be checked".
- lib/league-bulk-sync.ts: a failed leagueSyncTick or renewLease request is logged and put on summary.failedSteps, so the run is recorded as error. The pass stops as before.
- Test: new app/api/cron/league-sync-worker/route.test.ts; one case in lib/league-bulk-sync.test.ts.

#102 FAAB in graded trades
- components/transaction-row.tsx: new exported FaabTransfers block with a per-transaction heading id. Shown under the fallback card and in the plain moves list.
- app/leagues/[league_id]/transactions/page.tsx: shown under the Signal Check card.
- New sentences: "The grade and totals above do not count FAAB." and "The totals above do not count FAAB."
- "No assets received." left alone, per the verifier.

#270 "League not found" when Sleeper is down
- The transactions page now uses getSyncedLeague from lib/league-synced-page.ts, a helper another builder added to the tree during this batch and already uses on other league pages. A stored league is shown from storage; with nothing stored it is the retry screen; not found only when Sleeper says so.
- Test: new transactions/load-failure.test.tsx.

#238 Free Agent Finder limit
- free-agent-actions.ts claims free_agent_search, 20 a minute, after the input checks.
- New sentence: "We could not run that search just now. Try again in a minute."
- Test: new free-agent-actions.test.ts.

#272 Sync all names a button that is missing
- app/tools/league-pulse/league-results.tsx: a failed row shows "Sync failed" and the Sync button, until a press there succeeds.
- components/league-sync-all.tsx success notice: "All N finished. Your leagues are up to date."

#103 bench line
- lib/league-activity/writeup.ts: "The bench scored more than the margin, which is its own kind of loss."

#271 one failed progress check
- loadBulkSyncState returns null on either failed read. GET answers 503 "We could not check your sync just now." (the poll ignores it and asks again). POST never fails after queueing; if it can send no state, components/league-sync-all.tsx starts polling from the queued count.
- league-results.tsx keeps the Sync all box mounted if a later server read fails. If none was ever read it says: "Sync all is not available because we could not check your last one. Reload the page to try again."

#275 old rosters without saying so
- refreshStaleLeagues also returns outdated (name and last sync of each stale league that failed or was past the cap) and checkFailed. Failed children were already counted (#44).
- New lib/stale-rosters-notice.ts builds the line, naming up to 5 leagues:
  "This league was not refreshed just now, so its older stored rosters were used: NAME (last synced DATE)."
  "These leagues were not refreshed just now, so their older stored rosters were used: ...; and N more leagues."
  "last sync time unknown", "Unnamed league", and "We could not check how old the stored rosters are, so some may be out of date."
- Shown by: every-league FAAB bids, portfolio Trade Finder (also announced), Free Agent Finder.
- The trade calculator already has its own stale rosters notice (resolveCalculatorLeague returns staleRosters), so it was not changed.

#44 already built: lib/league-relay/relay.ts handles core.syncFailed (relay-sync-failed.test.ts), refreshStaleLeagues and syncOneLeague count it as failed.
#274 already built: confirmed as instructed, skipped.

Checks
- eslint on the files changed: clean.
- vitest: 1492 of 1497 passed on the wide run. The 4 failures in my new page test were a wrong mock, fixed; the 1 in derive-after-pages.test.ts was another builder's half-made review page and passed on rerun. Later targeted runs all pass (288 tests).
- tsc: no errors in my files. Errors seen in other builders' files (login-form, manager-pulse tests, on-the-clock, faab tests).
- npm run verify:idp-invariant: passed, "every sampled ordinary league is identical".
- Not checked in a browser or with a screen reader.

Noticed, not fixed
- A "Sync failed" row keeps saying so until the next Sync all, even if the league is later synced by opening it (job status is history).
- MovesBody's "picks-heading" id repeats across transactions, the same fault the FAAB heading had.
- The trade share picture and the player page's trades tab use the graded card without FAAB.
- league-sync-paths.md 4.7 and 4.9 to 4.13 are neighbors outside the listed issues; not built or rechecked.

Review fixes (audit/fix/reports/review-M-Z04.md)

1. league-results.tsx passes the live bulk state to LeagueSyncAll, so clearing a no-match filter keeps progress and polling. Test: new league-results-sync.test.tsx.
2. loadBulkSyncState (lib/league-bulk-sync.ts) leaves a failed job out of jobStatuses when its league is "complete" and synced after the job finished. Counts unchanged; a failed leagues read keeps the status. Tests in league-bulk-sync.test.ts.
3. league-panel.tsx adds the stale rosters notice to the one polite live region. Test in league-panel-lookup.test.tsx.
4. trade-finder.tsx clears the stale notice when a portfolio search starts. Test in trade-finder.choices.test.tsx.
5. New tagged-row test asserting "Sync failed" and the row's Sync button (league-results.test.tsx).
6. Test for a queued POST with no state: polling starts and a 503 poll leaves progress up (league-results-sync.test.tsx).
7. The top margin moved inside FaabTransfers (transaction-row.tsx), so both trade cards match. Test in transaction-row.test.tsx. Not checked in a browser.

Checks: eslint clean; 72 test files, 617 tests pass; tsc has one error, in lib/membership/stripe.test.ts (another batch). The "Sync failed stays" item under "Noticed, not fixed" is now fixed.
