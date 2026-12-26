Second review, batch M-Z11-4-1 (issues 313, 70, 314, 71, 155, 69)

VERDICT: not ready to commit. No high findings, 3 medium, 5 low. Eleven of the first review's twelve findings are settled in the code (one of them, 12, needed no change). Finding 3 is settled for KeepTradeCut, FantasyCalc and DynastyProcess, but not for FF Beacon, which is the default source. Findings 4 and 11 are applied, and two gaps remain beside them.

MEDIUM

1. Issue 314: the partial-page check does not work for FF Beacon. lib/seed-rankings.ts:64 and 75, with lib/calculate-beacon-values.ts:734.
   The guard assumes a stopped FF Beacon run leaves 500 rows of a board. It does not. runCalculateBeaconValues puts all 11 formats in one list and writes that list 500 at a time, so a batch edge falls anywhere inside a format. (The other three jobs start their batches again for each format, so their check is right.)
   Worked with the 2026-12-26 sizes (four boards of 703 and 416 rows first, then the copied boards in the order of lib/beacon/derived-formats.ts, 6,011 rows). Against the boards stored now, a run that stops after:
   - 2,500 rows leaves redraft-ppr-tep with 262 of 416 (0.63). ACCEPTED, 154 players deleted.
   - 3,000 rows leaves redraft-ppr-tep-sflex with 346 of 416 (0.83). ACCEPTED, 70 deleted.
   - 3,500 rows leaves dynasty-ppr-tep with 430 of 698 (0.62). ACCEPTED, 268 deleted.
   - 6,000 rows leaves bestball-dynasty-ppr-sflex with 692 of 698. Accepted, about 6 deleted.
   These four hold whatever order the first four boards come in. Stops at 1,000, 1,500 or 2,000 rows can also be accepted, depending on that order, which the query does not fix.
   recalculate-derived is a separate cron at 10:00 UTC and does not check that the 09:30 run succeeded, so it reads the cut board.
   The test "keeps the board when a ffbeacon job stopped after 500 of 698 rows" covers a case the writer does not normally produce.
   Fix: in calculate-beacon-values.ts write each format on its own, 500 at a time. A redraft board is then one write, all or nothing, and a dynasty board can only stop at 500, which the guard refuses. Add a test that no write holds two formats. That file also has another batch's hunk (assertNotFloored), so split it by section.

2. Issue 313: a second failed undo is silent, after the page has said "Undone". app/tools/custom-rankings/runner.tsx:234-242.
   submit() clears the old error before it sends. undo() does not.
   Failure case: Undo fails, and "Could not undo. Try again." is announced. The reader presses Undo again. The live region says "Undone. ..." at once, the call fails, and the page is put back. setError gets the text it already holds, so nothing changes in the alert and nothing is spoken. A screen reader user has heard only "Undone".
   Also, when the retry works, the old "Could not undo. Try again." stays on the page.
   Fix: call setError(null) at the start of undo(), and add a test for two failed undos and for one that then works.

3. Issue 313: a failed last tier answer is reported with the wrong reason. runner.tsx:224-232 and 287-316.
   enqueue drops the answers queued behind a refused one. runInChain, which carries finish, does not.
   Failure case: the reader answers the last tier question, or presses "End the tier pass" during the pass. The page moves to finished straight away, and the effect at 312 queues finish() behind the answer. The answer fails with "Could not save that answer. Try again." and the page goes back to the tier question. finish() still runs, the server answers "The run is not finished yet." (actions.ts:776), and that replaces the true message. A "Try saving again" button also appears and cannot work until the question is answered again. After that the automatic save does not run either, because finishFailed is still true, so the reader has to press a save button.
   No saved answer is lost.
   Fix: in finish(), note generation.current when it is queued, and if it has moved when the turn comes, only set finishing to false. Add a runner test. Stop can stay as it is: it saves what the server holds, and the alert stays on the page.

LOW

4. A real board that lands exactly on a multiple of 200. lib/seed-rankings.ts:73-77.
   When the new list equals or is larger than the stored board it is written, so a board that stays at 200 or 400 is fine. When a real board shrinks to exactly 200 or 400, it is held every night, with a failed run and an email, until its size changes. That is not limited to one night, because board sizes often stay the same for days.
   It has not happened in the stored history. The nearest are FantasyCalc dynasty (391 to 399) and FantasyCalc redraft, which was exactly 200 on 33 to 50 nights depending on format, but never above 200.
   Suggested fix: accept the list when the capture before it had the same count, since two stopped runs in a row at the same size are unlikely. It can go with the planned admin control.

5. lib/sync-fantasycalc.ts:242. The 240 second figure holds only when every slow list is lost in the end. A list whose first try times out and whose second try answers is not counted, so six such lists could take up to 360 seconds. Nothing is written until every list is in, so that run would save nothing. The 285 second budget does record it and email. Count first failures in place of lost lists.

6. runner.tsx:717, the three-win prompt. If that answer fails, the prompt closes, then opens again over the error message, which is behind the dialog. The reader is asked the same question with no visible reason, and a screen reader may not speak an alert outside an open modal. Show the error inside the prompt. The new runner test replaces the prompt with nothing, so it cannot see this.

7. lib/sync-weekly-projections.ts:421 and 632. The stop is three failures in a row, so failures mixed with answers can still pass the 285 second budget early in the season. That is recorded as failed. Also, when every week fails the message names only the weeks asked, for example "any week (1-3)" when 18 were due.

8. lib/seed-rankings.ts:58-60. The kept-board email does not say how to accept a real cut. The first review's safe order (delete that board's rows, then press Recompute straight away) is only in the reports. This matters until the admin control exists.

THE TWELVE FIRST-REVIEW FINDINGS
- 1 applied: rankings-view.tsx:263, 287, 460, 496.
- 2 applied: share per source.
- 3 applied for three sources. Not effective for FF Beacon, see finding 1.
- 4 applied: runner.tsx:168-191. The gaps are findings 2, 3 and 6.
- 5 applied: retry limit, and 285 second budgets in both routes.
- 6 applied: actions.ts returns the kept boards, and recompute-bar.tsx:40 shows and announces them.
- 7 applied: sync-ktc.ts:245 carries the reason.
- 8 applied: sync-fantasycalc.ts:353.
- 9 applied: stops after three in a row.
- 10 applied: the sweep filter has a test.
- 11 applied for answers and undo. Not for finish, see finding 3.
- 12 no change needed.

QUESTIONS ASKED

314, replay against history (read only)
- By day, every day stored: KeepTradeCut 1,087 or 1,088 days dynasty and 358 redraft, FantasyCalc 202, FF Beacon 194 (146 for two formats), DynastyProcess 176 captures. No real night is refused. The one refusal is KeepTradeCut dynasty on 2026-05-07 (0.599), the known bad backfilled day.
- By single capture, using the same 6 hour window the job uses, everything since 2026-05-10: the only refusals are five KeepTradeCut lists of 17 and 19 players on 2026-05-16 at 23:05 UTC. A full capture followed four minutes later. Refusing those is right.
- The partial write is real, not theory: KeepTradeCut dynasty-ppr-std on 2026-05-18 at 00:06 UTC has exactly 400 rows, and 461 came 46 seconds later. On its own (400 of 461, 0.87) the share alone would pass it and the page check refuses it.
- Limit: each capture was compared with the one before it, not with the stored rankings row count, which has no history.

314, what a refusal does
- It keeps the old rows: the check comes before the upsert and both deletes, and a held board is left out of the season sweep.
- It fails the run and emails, subject to the 6 hour cooldown.
- It does not block the other boards: the loop goes on, and trends and the later steps still run.
- FF Beacon's own calculation is not cut by a partial KeepTradeCut list. lib/beacon/signals/source-value.ts takes each player's newest value inside the freshness window, so missing players use the previous night's.

71, worst case in seconds
- KeepTradeCut: 2 products, 2 tries, 2 requests of 30 seconds is 240. If everything fails nothing is written. A normal whole run is 12 seconds on average and 17 at most, so about 257 against 285.
- FantasyCalc: 2 lists of 60 plus 4 of 30 is 240 when lists are lost. A normal run is 23 seconds on average and 58 at most, so about 263 on an average night. The longest normal run on top of that would be 298, which the 285 budget records and emails. See finding 5 for the case the count misses.

313
- The saved answers are safe on every path I traced. A failed open-run read stops before the upsert.
- "Already been answered" is now said only when the server's count or its write lock says so. If an answer landed and only the reply was lost, the next press says it, which is true, and the page moves to the server's answers.
- Retry by keyboard: the two cards and the number keys keep working, and an answer retry is announced because submit clears the error first. The page's "Try again" is a normal link of 44 px and keeps ?board=.

70
- The failed state is right and shows no count, no FAQ and no item list. The pulse and movers panels show nothing for an empty board.
- The two batches' hunks in rankings-view.tsx fit together. The other batch (M-SEO-01-1) owns the getActiveFormatsStrict import, its call and the allFormats.find line. This batch owns the stats, faqItems, board.failed paragraph and player count hunks.

Sync rules
- A zero-row write still throws in both price syncs, and all weeks failing throws in the projection sync.
- metadata keeps the full object. For a departed player the injury value is moved to injury_status_as_sent, so nothing is dropped.
- Sleeper calls go through lib/sleeper.ts and its budget, and no sleep was added.
- The paged reads in this batch order by a unique column (id or slug).

Shared files
- app/api/cron/recalculate-derived/route.ts: this batch owns only the comment and push of rankings.failedSteps. The Signal Scout prune and the reordered result fields are M-WF09-1. They do not conflict.
- app/admin/beacon/actions.ts: this batch now owns more than the first review listed: the RecomputeResult type and all of the recomputeBeacon hunk. The number check, updateBeaconSetting and upsertValueBand are M-WF14-1. They do not conflict.

CHECKS
- npx tsc --noEmit is clean. eslint on 14 of the batch's source files and folders is clean. 18 related test files, 251 tests, pass.
- Nothing was written to the database and no sync was run.

NOT CHECKED
- Findings 2, 3 and 6 come from reading the code. I did not run them in a browser, with a screen reader or in a test.
- Finding 1 is arithmetic on real board sizes. No FF Beacon run has stopped partway in the stored history.
- I did not repeat the first review's check of the 25 players in issue 155 or its migration 0427 review.
