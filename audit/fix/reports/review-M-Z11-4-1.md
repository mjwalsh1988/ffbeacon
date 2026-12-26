Review, batch M-Z11-4-1 (issues 313, 70, 314, 71, 155, 69)

VERDICT: not ready to commit. No high findings, 5 medium, 7 low. Findings 1 to 5 should be fixed first. 155, 69 and migration 0427 are good as they stand.

MEDIUM

1. Issue 70 is not finished, and the page says something false. components/rankings/rankings-view.tsx:457-460.
   The view never reads board.failed. When the rankings read fails it gets no rows and prints "No ranking data for this format yet. Try a different format." The top of the page also shows "Players ranked 0", and line 490 says "0 players in ...".
   Failure case: one failed read of rankings on /rankings/dynasty-ppr-sflex. That reader (or a crawler) is told a 698 player board does not exist. The batch only stops the next readers getting the same answer from the cache.
   This must be done before commit: issue 70 names this file and this sentence.
   Fix: when board.failed, print "The rankings could not be loaded just now. Try again in a moment." and leave out the "Players ranked" figure and the "0 players in" sentence. The uncommitted hunks in that file belong to M-SEO-01-1 (the strict format read), so land this after or with that batch.

2. Issue 314: 60 percent trips on a normal DynastyProcess week. lib/seed-rankings.ts:51, 236.
   DynastyProcess is a weekly list whose size really moves this much (counts below). Checked against history:
   - 2025-09-12 to 09-19: 579 to 324 players, 0.560. It would be refused. The next week (333) is 0.575 of the kept 579, refused again. It clears on 2025-10-03 (477). That is two weeks on an old board, with a failed run every night.
   - 2026-10-02 to 10-09: 661 to 398, 0.602. It passed by two players.
   Both DynastyProcess formats move together. These drops recover and repeat every fall, and are not multiples of the 200 row write batch, so they are not partial writes.
   Fix: see finding 3.

3. Issue 314: 60 percent does not catch the failure the issue describes on several boards. Same lines.
   Writes go 200 rows at a time, so a sync that stops partway leaves 200, 400 or 600 rows. Against today's boards:
   - KeepTradeCut redraft, 298: stops at 200 = 0.67, ACCEPTED. 98 players are deleted, a third of the board.
   - KeepTradeCut dynasty, 459: 200 = 0.44 refused, 400 = 0.87 ACCEPTED (59 lost).
   - DynastyProcess, 580: 200 = 0.34 refused, 400 = 0.69 ACCEPTED (180 lost).
   - FF Beacon dynasty, 698: 200 and 400 refused, 600 = 0.86 ACCEPTED (98 lost).
   - FF Beacon redraft, 416: 200 refused, 400 = 0.96 accepted (16 lost).
   - FantasyCalc dynasty, 399: 200 = 0.50 refused. FantasyCalc redraft, 187, is one batch, so it cannot be partial.
   Fix for 2 and 3: a share per source. KeepTradeCut and FantasyCalc 0.8 (lowest real night 0.893 and 0.855), FF Beacon 0.6 (lowest 0.684), DynastyProcess 0.5 (lowest 0.560). Add a second test for what a share cannot see: refuse when the capture's row count is an exact multiple of 200 and smaller than the stored board. A false hit there costs one night on a daily source.

4. Issue 313: after "Could not load your run", the page and the saved run disagree, and the next press loses two answers with a false reason. app/tools/custom-rankings/runner.tsx:163-165 with actions.ts:493-494, 504-505.
   The page adds the answer before the server replies. LOAD_FAILED comes back with no answers list, so the page keeps showing an answer that was not saved.
   Failure case: 10 saved answers. The reader answers question 11 and the read fails. The page says "Could not load your run. Try again." but moves on to question 12. They answer 12. The server has 10, the page expected 11, so the reader is told "That question has already been answered." and both answers vanish.
   The same happens at actions.ts:670 and 692 when the re-read after a lost write fails.
   Fix: in runner.tsx, when a refusal to an answer carries no answers list, put the page back to the count it sent (setAnswers of slice(0, expected)). For undo, restore the popped answer. Add a runner test. The saved answers themselves are never lost.

5. Issue 71: the new FantasyCalc retry can outlive the function. lib/sync-fantasycalc.ts:139-141 and app/api/cron/sync-fantasycalc/route.ts:9, 25.
   Six lists, two tries, 30 seconds each is 360 seconds against a 300 second limit, and the route passes no timeoutMs. Before this change the worst case was 180 seconds and a clean failure.
   Failure case: FantasyCalc hangs. Vercel kills the function, the ledger row stays "running", and no failure email goes out until the health check at 16:00 UTC.
   Fix: stop retrying after two lists have failed (the weekly projection sync already does this), and pass timeoutMs 285,000 in the route. KeepTradeCut's worst case is about 240 seconds of requests plus the writes, so give it the same timeoutMs.

LOW

6. lib/seed-rankings.ts:49 and recomputeBeacon. After a held board, the admin Recompute button still says "Recompute complete. Numbers refreshed." (components/admin/recompute-bar.tsx:39). Return the held boards and say so.
7. lib/sync-ktc.ts:244 with lib/ktc-fetch.ts:117. An answered but empty KeepTradeCut list throws, so it is reported as "the KeepTradeCut request failed twice". The brief asks for the two to be kept apart. Add the caught reason to the step text; that also tells a block (403) from an outage.
8. lib/sync-fantasycalc.ts:338-342. When every list fails, the error says "returned empty or failed to fetch" and drops the failedSteps reasons. Add them.
9. lib/sync-weekly-projections.ts:411-422. If Sleeper hangs early in the season, up to 18 weeks at 45 seconds each passes the 285 second budget. It is still recorded as failed, but with the time budget message. Stopping after three failed weeks in a row would give the clear message.
10. lib/seed-rankings.test.ts. The rollover case holds the only board, so totalRows is 0 and the season sweep never runs. Nothing tests the .or filter at lines 340-342, which is what stops the sweep deleting a held board. I read the filter and it is right (not this source, or not this format, one filter per held board). Add a case with one held and one written board.
11. lib/ranking-boards answers in a queue: if answer 11 fails to save and 12 was already sent, 12's "already been answered" replaces the true message. Same fix area as finding 4.
12. A held board still gets tonight's partial values: lib/calculate-trends.ts reads the partial capture, so movement figures can be off for a night. The builder's report says the partial capture stays; this is the visible effect. No change needed now.

THE QUESTIONS ASKED

Board sizes, night to night (player_value_history, distinct players per day, every night on record)
- FantasyCalc dynasty: 391 to 399, worst night 0.990. Redraft: 171 to 200, worst 0.855. 202 nights, from 2026-05-17.
- KeepTradeCut redraft: 234 to 303, worst 0.893. 358 nights.
- KeepTradeCut dynasty: 247 to 481. One night under 60 percent, 2026-05-07 (476, 285, then 476 the next day). That is one bad day in backfilled history, and refusing it would have been right.
- FF Beacon dynasty: 542 to 854, worst 0.765. Redraft and best ball: 281 to 423, worst 0.684 (2026-09-10, during the September KeepTradeCut outage).
- DynastyProcess, weekly: 324 to 757, worst 0.560. See finding 2.
- Offseason: KeepTradeCut and DynastyProcess history covers a full one with no trip. FantasyCalc and FF Beacon have no history from January to mid May, so for them the offseason is not proven.

Does a refusal keep yesterday's rows and reach the owner?
- Yes. The check runs before the upsert and before the dropped player delete, and the season sweep leaves the board out.
- Yes. The step goes into failedSteps, recordCronRun marks the run "error" (lib/cron-runs.ts:674-679) and emails. The alert cooldown is 6 hours, so a board held for a week emails every night.

Is "delete the rows to accept a real cut" a good way out?
- It works, but it is not a good way out. It needs hand-written SQL on a live table. From the delete until the next run, up to 24 hours, that board is empty for every reader, and about 20 other modules read the same table (player search, the draft room, start and sit, the share image). It also accepts whatever comes next, a partial list included.
- An admin control is needed: "accept the new list" for one source and format, used once, that lets the next run through and deletes nothing first. With the per source shares above it would rarely be used, so it can follow this commit. Until then the safe order is: delete that source and format's rows, then press Recompute on the Beacon admin page straight away.

Issue 155, the first run
- 25 rows, all in the players table. I checked the 25 stored rows against Sleeper's live list today; all 25 are there as inactive with no team, and no player in that list has a retired status, so no other stored row differs.
- One loses a team: Terrelle Smith (RB, Sleeper id 14086), stored as active on WAS since 2026-09-10. He becomes no team, inactive.
- 24 lose an old injury tag and nothing else. They already have no team and are inactive, and were last written 2026-05-16: A.J. Hines, BenJarvus Green-Ellis, Chris Thompson, two rows named Duplicate Player, Ervin Philips, Francis Owusu, Frank Stephens, Freddie Brown, Hasise Dubois, Isaiah Crowell, J'Mon Moore, Jake Bentley, Kaleb Barker, Kelly Bryant, Levonte Whitfield, Mason Fine, Peyton Hillis, Reggie Corbin, Sergio Bailey II, Shannon Brooks, Sirgeo Hoffman, Tom Flacco, Tra Barnett.
- It is right: each is out of the league. So only one player leaves a team list, not 25 as the build report implies. A second run writes none of them again.
- The injury value sent is kept as injury_status_as_sent, so the full original is still in metadata.

Issue 313, the three sentences
- The setup screen keeps every choice after a failure, and a retry reuses the same board (request key), so no second board is made. A failed read stops before the upsert that would erase answers.
- A failed answer write puts the page back to the saved answers, and pressing again works. If the write did land and only the reply was lost, the next press resyncs correctly.
- The page's "Try again" link keeps the ?board= part. "Nothing was changed" is true there. The gap is finding 4.

Migration 0427
- Safe. The table is 300 MB with about 245,000 rows, and the index holds two small columns, so I expect the build to take seconds. A plain build blocks writes to that table and not reads. CONCURRENTLY is not needed and could not run through apply_migration, which uses a transaction.
- Apply it away from the writers: not 11:55 to 14:45 UTC any day, and not near the game day runs (13:15, 16:45, 19:55, 23:55 and 05:25 UTC).
- Before or after the deploy does not matter. Without it the check took 1.0 second when I ran it, against an 8 second limit. No table, policy or grant changes.

WHOSE LINES, FOR THE COMMIT SPLIT
- app/api/cron/recalculate-derived/route.ts. This batch: only the comment "Boards kept because a sync left a partial list" and the failedSteps.push line under it (290-291). Everything else (the pruneScoutActivityCounters import, SCOUT_PRUNE_BUDGET_MS, the header comment, the prune block, the reordered result fields) is M-WF09-1.
- app/admin/beacon/actions.ts. This batch: only the three lines in recomputeBeacon (354-356: comment, const { failedSteps }, return). The checkNumberSetting import, updateBeaconSetting and upsertValueBand are M-WF14-1. That file was still being edited while I reviewed.

CONFIRMED
- Sync rules: a zero row write still throws in both price syncs, and all weeks failing throws in the projection sync. The identical values canary is still fatal for KeepTradeCut (a scraper) and only a warning for FantasyCalc (an API). Weekly projections still go through lib/sleeper.ts and its budget, with no sleep added. Paged reads keep a stable order.
- Issue 70: a failed or partial board is thrown out of the cache and never stored, and a trends failure alone still shows the board. The superflex guide no longer says nobody publishes the pair when a read failed, and that page is built per request.
- Issue 69: a failed week is neither written nor swept, an empty answer is still a skip, and the freshness check now reads Sleeper's rows only.
- Checks run: npx tsc --noEmit is clean, eslint on the batch's files is clean, and 24 test files with 345 tests pass. No guard test or allow list was touched, and no test was weakened.
- Punctuation and spelling in the new text are fine.

NOT CHECKED
- Nothing was run in a browser or with a screen reader, and no sync was run. The index build time is an estimate.
- I downloaded Sleeper's public player list once to check issue 155. Database access was SELECT and EXPLAIN only.
