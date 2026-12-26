Build report, batch M-Z11-4-1

Checks: npx tsc --noEmit -p . is clean. eslint on every changed file is clean. Vitest passes for the touched tests, app/tools/custom-rankings, lib/ranking-boards, the guard and naming tests, and the projection, fetch and freshness tests. No sync or writing script was run. Database reads only (EXPLAIN and SELECT).

313, built
- lib/ranking-boards/run-store.ts: every loader throws on a read error (also the tier line read inside loadAccountRun). Writes return saved, lost or failed.
- app/tools/custom-rankings/actions.ts: every loader call is caught. A failed open-run read stops before the upsert.
- app/tools/custom-rankings/page.tsx: a failed run read shows a message and a "Try again" link in place of the builder.
- actions.test.ts: 9 new cases.
- New sentences: "Could not load your run. Try again." / "Could not save that answer. Try again." / "We could not load your run just now. Nothing was changed. Try again in a moment." / link text "Try again".

70, built in part
- lib/rankings-board.ts: RankingsBoardData has failed and partial flags. A board with either is returned but never stored (thrown out of unstable_cache and caught outside it).
- lib/guides/superflex-price-pairs.ts: a failed board gives "The live comparison could not be loaded just now. Try again in a moment."
- lib/rankings-board.test.ts: 2 cases. The old trends test still holds for the uncached loader.
- SKIPPED: components/rankings/rankings-view.tsx (another builder's uncommitted work). Still needed: when board.failed, say "The rankings could not be loaded just now. Try again in a moment." instead of "No ranking data for this format yet." Today the request that hit the failure still shows the old sentence, but it is no longer stored for 15 minutes.

314, built
- lib/seed-rankings.ts: a new list under 60 percent (MIN_BOARD_SHARE) of the stored board is not written and nothing is deleted. Stored rows are counted without trusting one season (current and other seasons counted apart, larger taken). The season sweep leaves held boards out. Result has failedSteps.
- app/api/cron/recalculate-derived/route.ts (one added statement) and app/admin/beacon/actions.ts (recomputeBeacon returns failedSteps) carry them to the run ledger and email. Both files also hold other builders' uncommitted changes; split by section when committing.
- lib/seed-rankings.test.ts: 3 cases.
- Admin and email text: "rankings {source}/{format}: kept the old board of N players, the new list has only M".
- OWNER CHOICE: the 60 percent threshold. To accept a real deeper cut, delete that source and format's rows in rankings; the next run writes the new list.
- Skipped: having the syncs delete their own partial capture (a destructive step the verifier calls optional). The partial capture still stands in player_value_history until the next good night.

71, built
- lib/sync-ktc.ts, lib/sync-fantasycalc.ts: one retry per failed request; a failed request and an empty answer are told apart; failedSteps has one entry per format, including the derived tight end premium format. Arrived lists are still written.
- NEW lib/sync-partial-lists.test.ts: 3 cases.
- Ledger and email text: "{format}: the KeepTradeCut request failed twice", "{format}: KeepTradeCut answered with no usable values", "{format}: not derived because {base} did not arrive", "{format}: the FantasyCalc request failed twice", "{format}: FantasyCalc answered with an empty list", "{format}: FantasyCalc answered with no usable values".
- If a source empties a list for part of the year, it will email nightly and need an exception.

155, built
- lib/sync-sleeper-players.ts: stored players are read before filtering. A stored inactive, teamless player is written only while he still has a team, an injury or a different status: team null, status inactive or retired, injury cleared (the value sent is kept in metadata.sleeper.injury_status_as_sent). New result field departed.
- lib/sync-sleeper-players.test.ts: 2 cases.
- Check: on 2026-12-26, of 1,074 players not synced for 7 days, 1 has a team (status active) and 24 carry an injury, so the first run should change about 25 rows. OWNER: those players leave team lists. lib/player-search.ts and lib/ktc-player-match.ts needed no change.

69, built
- lib/sleeper.ts: getSleeperWeeklyProjections returns null on failure (name kept, so existing mocks hold).
- lib/sync-weekly-projections.ts: one retry (not after two failed weeks), a failed week is neither written nor swept and goes in failedSteps, all weeks failing throws. An empty answer is still a skip.
- lib/data-freshness.ts: weekly projections judged on source sleeper only. The existing season exemptions apply.
- scripts/backfill-weekly-projections.ts: prints failed weeks and exits with code 1.
- lib/sync-weekly-projections.kickoff.test.ts: 3 cases.
- Text: "week N: Sleeper did not answer, nothing written" / "Sleeper did not answer for any week (A-B), so nothing was written".
- Check: the source-only newest-row read takes 1.1 s today (sorts about 205,000 rows), under the 8 s limit.

DATABASE STEP
- supabase/migrations/0427_weekly_projections_source_updated_index.sql, NOT applied. Index on (source, updated_at desc). Before or after the deploy; no row counts needed; types unchanged.

Noticed, not fixed
- loadFreshestRankingsGeneratedAt ignores its error (it only affects the cache key).
- app/tools/custom-rankings/page.tsx ignores errors on the saved boards list read.
- The sync-sleeper-players retired check runs after the no-position skip, so a stored player Sleeper strips of all positions is still never updated.

Review fixes

All five medium and seven low findings are handled (12 asks for no change). tsc and eslint clean; 53 related and guard test files, 559 tests, pass. No sync run, no data written; 0427 unapplied.

1 (#70). components/rankings/rankings-view.tsx: when board.failed it shows "The rankings could not be loaded just now. Try again in a moment.", with no "Players ranked" figure, no "N players in" sentence and no FAQ built from the empty rows. The other builder's lines are unchanged. New test rankings-view-read-failure.test.tsx.

2, 3 (#314). lib/seed-rankings.ts BOARD_GUARDS: smallest share and write batch per source. A board is also kept when the new list is smaller and an exact multiple of the batch. FF Beacon's batch is 500 (lib/calculate-beacon-values.ts writes 500 at a time), not 200. Unknown sources: 0.6 and 200.
History, player_value_history, players per capture day, read 2026-12-26 (worst = lowest ratio to the previous capture):
- KeepTradeCut dynasty: 1,087 captures, 247 to 481, worst 0.599 (the one backfilled bad day), one under 0.8. Redraft: 358 captures, 234 to 303, worst 0.893. Share 0.8.
- FantasyCalc dynasty: 202 captures, 391 to 399, worst 0.990. Redraft: 171 to 200, worst 0.855. Share 0.8.
- FF Beacon dynasty: 193 captures, 542 to 854, worst 0.765. Redraft and best ball: 281 to 423, worst 0.684. Share 0.6.
- DynastyProcess, weekly: 176 captures, 324 to 757, worst 0.560, 14 under 0.8. Share 0.5.

4, 11 (#313). runner.tsx: a refused or unanswered call puts the page back to the server's log or to what it held, and calls queued behind it are not sent. New test runner-refused-answer.test.tsx.

5 (#71). FantasyCalc stops retrying after two lost formats (worst 240 s). Both price sync routes now record a failure at 285 s.
6. recomputeBeacon returns kept boards; the button says "Recompute finished, but not every board was replaced: {steps}."
7. "{format}: no KeepTradeCut list after two tries ({reason})" replaces "the KeepTradeCut request failed twice".
8. "runFantasyCalcSync: wrote 0 rows. {steps}"; new step "{format}: the FantasyCalc request failed once and was not retried".
9. Weekly projections stop after three failed weeks in a row: "week N: not asked after three failures in a row, nothing written".
10. Test added for a held board beside a written one and the sweep filter.
12. No change.

New admin and email text: "rankings {source}/{format}: kept the old board of N players, the new list has M, which looks like a sync that stopped partway".

Left for a follow-up
- An admin control that accepts a real deep cut for one source and format without deleting anything first.

## Second review fixes

All three medium and five low findings applied. Nothing was written to the database, no sync was run, 0427 is still unapplied.

1. #314, lib/calculate-beacon-values.ts: player_value_history is written one format at a time, 500 rows at a time. The assertNotFloored block and its import are unchanged and still run before the first write. New lib/calculate-beacon-values.writes.test.ts proves no write holds two formats. Commit by section: the floor lines are M-WF14-1's, the write loop is this batch's.
2. #313, runner.tsx: undo() clears the old error.
3. #313, runner.tsx: finish() does nothing but stop "finishing" when an answer ahead of it was refused.
4. #314, seed-rankings.ts: a list on a multiple of 200 is accepted when the capture before it had the same count. Not for FF Beacon: a write that fails every night at row 500 would otherwise get through on night two. Residual risk for the other three: a job that stops at the same page two nights running is accepted on the second (it would also have failed and emailed both nights). The capture read now has an upper time bound.
5. #71, sync-fantasycalc.ts: retries stop after two failed first requests, not two lost lists.
6. #313, streak-prompt.tsx: the error shows inside the three-win prompt as an alert.
7. #71, sync-weekly-projections.ts: asking also stops after four failed weeks in all. Step text is now "week N: not asked, too many weeks had failed, nothing written". The all-fail message adds "Weeks A-B were due too and were not asked".
8. #314: the kept-board step now ends "If the cut is real, delete this source and format's rankings rows, then press Recompute on the Beacon admin page straight away".

Checks: tsc clean, eslint clean on changed files, 81 test files and 1147 tests pass.

## Closing review fixes

1. A run that works out no rows now throws before any write, so it is recorded and emailed. Each empty board, and dynasty picks with no rows, is a line in the new failedSteps of the values result; recomputeBeacon passes those on with the kept boards. The floor stop block is unchanged and still before every write.
2. Values are written per format, 1,000 at a time, so each board (largest 703) is one statement. BOARD_GUARDS ffbeacon batch is now 1000; the two 500-row FF Beacon test cases were removed.
3. Database errors are stored and shown through errMsg in lib/calculate-beacon-values.ts, app/admin/beacon/actions.ts and app/api/cron/recalculate-beacon/route.ts.

New: app/admin/beacon/recompute-action.test.ts. Commit note: in actions.ts the errMsg and failedSteps lines are this batch's.

Checks: tsc and eslint clean; 72 test files, 850 tests pass. Nothing written. Review findings 4 and 5 were not asked for and are not done.
