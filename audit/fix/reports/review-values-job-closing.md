Closing review, nightly values job: M-WF14-1 and M-Z11-4-1

VERDICT M-WF14-1: ready to commit. Findings 1, 2 and 4 to 7 are applied, and so is the small part of finding 3.
VERDICT M-Z11-4-1: ready to commit. All eight findings are applied. The FF Beacon exemption in finding 4 is right.

COMBINED FILE: nothing in either batch breaks the values job. One check asked for does not hold: the job accepts zero rows silently (finding 1). That was so before both batches, so it does not block either commit, but it should be fixed next. No high, 1 medium, 4 low.

FINDINGS

1. Medium, older than both batches. A board that gets no rows is recorded as a success.
   lib/calculate-beacon-values.ts:467-470 and 486-489 push rows: 0 and go on. Nothing after that looks at the count. The write loop at 742 has nothing to loop over, and the run is finalized as "success" at 902. CalculateBeaconResult has no failedSteps, so recordCronRun has nothing to report.
   Failure case, whole site: every source_value weight is switched off on the FF Beacon admin page. All 11 boards get 0 rows, no email is sent, and the run is green. The old boards stay up, and after 3 days lib/calculate-trends.ts:397 drops the FF Beacon trend rows.
   Failure case, part of the site: KeepTradeCut and FantasyCalc are both past their 3 days. DynastyProcess still covers dynasty, so the 6 redraft and best-ball redraft boards get 0 rows and stay on old values while the run is green. The two syncs would have emailed about their own failures, but nothing says these boards stopped.
   The same is true of picks: no KeepTradeCut pick rows gives pickRows 0 and a success.
   It has not happened: all 212 stored runs wrote between 4,438 and 6,764 rows.
   Fix: throw before the first write when historyRows is empty. Otherwise return failedSteps with one line for each supported board that has 0 rows, and one when the dynasty formats get no picks. recomputeBeacon (app/admin/beacon/actions.ts:362) takes failedSteps from rankings only, so it must add the values job's list too. Add a test for each.

2. Low. A dynasty board can still be cut, so "whole or untouched" is true of 6 boards, not 11.
   lib/calculate-beacon-values.ts:743. The five dynasty boards hold 703 rows and are written as 500 and 203. The code comment says this correctly.
   If the second write fails, rankings keeps the old board and reports it. Trends has no such check: 500 players get tonight's value, 203 keep yesterday's, and the rank movement of the 500 is worked out on a list of 500. The next run corrects the current values, but the cut list stays in history, so rank movement measured from that day is wrong when it becomes the 7, 30 or 90 day mark.
   Fix: write 1,000 at a time. Every board is then one statement, all or nothing. The largest is about 770 kB of metadata. Update the writes test and the note in lib/seed-rankings.ts, and keep the 500 check there only if a board can pass 1,000.

3. Low, older than both batches. A database error is stored as "[object Object]".
   lib/calculate-beacon-values.ts:946, app/admin/beacon/actions.ts:367 and app/api/cron/recalculate-beacon/route.ts:38 use String(err) when the error is not an Error. A Supabase error returned by a query is a plain object. So a failed write shows "Failed: [object Object]" after Recompute and in beacon_value_runs. The run ledger and the email are right, because lib/cron-runs.ts has errMsg.
   Fix: use errMsg from lib/cron-runs.ts in the three places. The floor stop is a real Error and shows properly.

4. Low, older than both batches. The values cron has no time budget.
   app/api/cron/recalculate-beacon/route.ts:33 passes no timeoutMs. If the platform ends the run at 300 seconds, no failure email goes out then. The owner hears from the 16:00 UTC health check, and the beacon_value_runs row stays "running".
   Fix: pass timeoutMs of 285 seconds, as the two price syncs do.

5. Low. The weekly projection sync counts lost weeks, not failed first requests, when it decides whether to retry (lib/sync-weekly-projections.ts, the "failedWeeks.length < 2" line). Weeks whose first request fails and whose second answers are never counted, which is the shape of finding 5 that was fixed for FantasyCalc. The route's 285 second budget records that run as failed, so it is not silent.

THE SIX QUESTIONS

1. The floor stop. Holds. assertNotFloored (722) runs after all 11 boards are built and before the first value or pick write (742, 859). A stop writes no value and no pick for any board. The run row and the stat profiles are written before it; neither is a published value. It leaves out the seven copied boards and judges the other four by format and position.

2. A failure at board 4 of 11.
   - Write order: the four computed boards first, in whatever order the database returns them, then the seven copied boards in the order of lib/beacon/derived-formats.ts.
   - Boards 1 to 3 hold tonight's values. Board 4 holds yesterday's, or 500 new rows if it is a dynasty board whose second write failed. Boards 5 to 11 and all picks hold yesterday's.
   - Is it safe: yes, for a day. The readers I checked take the newest capture for their own format and source, so none comes up empty. On The Clock looks up each ranked player missing from the newest capture. The visible effect is that boards differ by one day of movement, so a tight end can briefly be worth less on a tight end premium board than on the standard one.
   - Recorded: yes. The run row becomes "error", the error is thrown again, and recordCronRun stores the failure and emails the owner, at most once per job per cooldown.
   - Repair: yes. The next run writes every board under a new time. The one thing left behind is in finding 2.
   - After a failed Recompute in the admin, rankings and trends are not run. The 10:00 UTC job does them.

3. Deletes. The values job deletes nothing. In lib/seed-rankings.ts the delete of dropped players (360) comes after every row of that board is written. A failed write throws first, and a refused board skips both.

4. Picks and copied boards. A copied board is built in memory from its baseline's finished rows in the same run, so when both are written they agree. Picks are written after all values, in one write of 240 rows, so the five dynasty formats change together.

5. Time. 6,011 rows is now 16 value writes, up from 13, plus one for picks. The last 60 days average 30.0 seconds and the longest was 36.3; the longest ever is 52.3. Three more writes add a few seconds at most, against 300. One write that fails all five tries adds 15 seconds of waiting plus its own timeouts, and then ends the run.

6. Zero rows. Does not hold. See finding 1.

M-WF14-1, CONFIRMED
- 1: the two On The Clock tests expect the SETTINGS_CHANGED constant and pass.
- 2: calculate-beacon-values.ts:725, with a test that gives a copied board its own floor.
- 3, small part: bandShapeError in lib/beacon/band-check.ts, called in the server action before any database call. All 12 live bands pass, read from the database: 0 to 250, 0 to 1500 and 1 to 10000. A ceiling stop in the nightly job is still a follow-up, as the build report says.
- 4: floorRaiseError refuses a floor that would trip the nightly stop, by the same share and group size. It skips copied boards and boards with their own row, and saves nothing when the values cannot be read.
- 5: the floor is rounded before the comparison, in both the nightly stop and the form check.
- 6: the notice prints the message beside a bad switch, with a test.
- 7: Power Pulse is flagged for a stored value that is not a group, a section of the wrong type, or a failed validation.

M-Z11-4-1, CONFIRMED
- 1: one format per write, with a test. See finding 2 for the limit of it.
- 2: undo() clears the old error. Tests cover two failed undos and one that then works.
- 3: finish() stops when an answer ahead of it was refused, with a test.
- 4: a list on a multiple of 200 is accepted when the capture before it had the same count. FF Beacon is left out, and the reason is sound: the only place its write can stop is 500 rows of a dynasty board, so a write that fails every night leaves 500 every night, and the second night would then delete about 200 players. The cost is that a real FF Beacon board that shrinks to exactly 500 is held until its size changes. The boards are at 703 and 416, so that is unlikely, and it is reported every night.
- 5: retries stop after two failed first requests. Worst case 240 seconds of fetching.
- 6: the error shows inside the three-win prompt as an alert, with a test.
- 7: asking stops after three failures in a row or four in all, and the message names the weeks not asked.
- 8: the kept-board message says how to accept a real cut.

SPLITTING THE SHARED FILE
- M-WF14-1: the floor-guard import and the assertNotFloored block. M-Z11-4-1: the rowsByFormat block and the write loop. They do not depend on each other.

CHECKS
- npx tsc --noEmit -p . : clean.
- vitest, default reporter, on lib/calculate-beacon-values, lib/beacon, lib/seed-rankings, lib/sync-, app/admin, app/tools/custom-rankings and lib/admin-number-setting: 81 files, 1155 tests, all passed. No failures.
- Database: SELECT only. No sync was run.

NOT CHECKED
- Browser, screen reader, a real failed run, and the failure email. Finding 1 and the board 4 case come from reading the code, not from a test.
- eslint was not run.
- Not every reader of FF Beacon values was opened.

NOTICED, NOT THESE BATCHES
- FF Beacon still publishes 12 picks for the 2026 season on dynasty-ppr-std that KeepTradeCut no longer lists. The job takes the newest KeepTradeCut row for each pick at any age (line 782), so an old pick is stamped with tonight's time every night. The other dynasty formats also hold 48 picks against KeepTradeCut's 36.
