Build report: L-DATA-06-1 (Signal Scout streak, search description, Would You Rather pool)

#497 Daily streak shown after it ended: built
- lib/signal-scout/streaks.ts: new displayedDailyStreak, one shared helper built on Long Shot's displayedStreak (today or yesterday in Eastern time, else 0).
- app/games/signal-scout/page.tsx and lib/signal-scout/round-engine.ts (loadStreaksForRound): select last_played_date and show the helper's value.
- app/api/games/signal-scout/me/stats/route.ts: same helper.
- The stored value and the round math read are unchanged. Admin user panel unchanged (verifier: optional; it shows the stored value next to the last played date).
- Checked: guest streaks start empty in the client and live only for the session, so they cannot go stale.
- Tests: route.test.ts has a fixed clock and a new missed-day case; four stats mocks in round-engine.test.ts got last_played_date.

#1034 Search description: built
- app/games/signal-scout/page.tsx. New text: "A new hidden player every round. Clues cost points, and buying too many burns your signal out. How few clues do you need? Free, with streaks."

#498 No new trades since August: built
- lib/would-you-rather/pool.ts:
  - scheduledTopUp: 2 passes at 5 AM, 11 AM and 5 PM Eastern (off the default posting hours), only while the game is on. No pass starts more than 45 seconds into the job (limit 120).
  - Sampling takes trades from the last 30 days first (read-only check: 354 completed trades from 95 leagues) and all trades only when no recent one is left to grade.
  - Trades already in the pool are dropped before grading.
  - On a recent pass, 1 in 4 picks ignores the league preferences, so a league whose trades never grade cannot be picked every time in the smaller recent set.
  - PoolGrowthResult.failed marks a failed read or write.
- app/api/cron/would-you-rather-discord/route.ts: top-up runs after posting and ingesting; a failed one is added to failedSteps (emailed). No league iteration; the sample is one windowed query and one league is graded per pass.
- Tests: new lib/would-you-rather/pool-top-up.test.ts (recent first, fallback, failed read, two passes, wrong hour, game off, deadline).

Behavior the owner should know: redraft and best ball redraft routes point at a separate Discord webhook and no poll has used it yet (verifier's finding, not rechecked). The first redraft trade picked after this ships will post there.

Database step: none. Dashboard step: none.
No new visitor-facing text apart from the description above.

Checks
- npx eslint on the areas changed: clean.
- npx vitest run (signal-scout, would-you-rather, long-shot and their routes and pages): 57 files, 584 tests passed.
- npx tsc: no errors in these files at the last run. One error in another builder's file: components/donate/donation-complete-tracker.tsx(38,54). An earlier run also reported duplicate declarations in lib/signal-scout/streaks.ts; the file read back with single declarations and the next run did not report them.
- Not checked in a browser. The top-up has not run against the live database.

Noticed, not fixed
- Trades that fail to grade are not remembered, so later passes can grade them again.

Review fixes
- Finding 1: lib/would-you-rather/pool.ts. growPoolOnce now tries the all-trades sample once in the same pass when the recent sample inserts nothing and did not fail (refused trades, unsynced league, or none left). The grading half moved into poolFromSample. A pass can now grade two leagues; the 45 second start limit is unchanged.
- Finding 2: same file, scheduledTopUp takes a failed pass's note first, then any note.
- Finding 3: no code change (owner note).
- Tests in lib/would-you-rather/pool-top-up.test.ts: one for each finding; the "recent ahead of older" test now has the recent trade pass grading.
- Checks: vitest pool and pool-top-up, 11 passed. eslint clean on both files. tsc: only errors in components/trade-finder.choices.test.tsx (545,18 and 546,12), another builder's file.
