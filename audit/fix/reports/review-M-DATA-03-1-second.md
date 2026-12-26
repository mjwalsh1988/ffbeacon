Second review of batch M-DATA-03-1: audit 88 and 89

VERDICTS
- #88: safe to commit as built. Findings 6 and 7 are wording that should go in with it.
- #89: not safe until finding 1 is fixed. Fix 2 to 5 with it: the first save of a week is permanent, and a missed Tuesday cannot be retried.

RELEASE STEPS, IN ORDER
1. Fix finding 1, then 2 to 7, and rerun the full gate.
2. Apply 0411 and 0412. Both are additive and safe with the old code live.
3. Regenerate lib/database.types.ts.
4. Check pg_policies for waiver_wire_boards, and confirm anon and authenticated can read and cannot write. The same statements passed in a rolled back test (see WHAT I RAN).
5. With the new code, run npm run calculate:projection-accuracy before the push. Until then the old figure sits under the new label.
6. Check rows: Jalen Hurts about 0.67, Lamar Jackson about 0.67, A.J. Brown about 0.65, Jake Golday 1.0, Rueben Bain Jr. about 0.90, Treydan Stukes about 0.95. These move a little as weeks finish.
7. Push. For week 17 it must be live before Tuesday 2026-12-29 10:00 UTC. Weeks 1 to 16 will always be rebuilt.
8. After that run, read the recalculate-derived result: waiverBoards should show week 17 and saved 24, with deferred, incomplete and failed 0. A "skipped" value or saved 0 means the week was lost (finding 2).

FINDINGS

1. #89, BLOCKING. lib/waiver-wire/load.ts:702-713 (loadBoardToSave).
A board can be saved for good from a failed read. loadWeekSlateCached answers null when the schedule read fails. loadBoardToSave passes that null on and returns the board. Rows then lose home or away, and a row whose projection has no opponent stores "Opponent not available". The live page recovers from this; a saved copy never does.
Change: after loadBoardInputs, add
  if (!slate || Object.keys(slate).length === 0) return null;
That counts as incomplete and marks the run failed. Add a test with a failed schedule read.

2. #89, SHOULD FIX. A whole week can be lost with nothing reported about the boards. Three ways:
 a. lib/source.ts getAvailableSources and getActiveFormats drop the read error and answer []. save-boards.ts:128 then has no pairs, and returns saved 0, failed 0. Change: in boardPairs, throw when pairs.size is 0.
 b. route.ts:149. When a roster rate rebuild returns an error it is an array entry, so ratesBuilt is false and the boards are skipped. waiverBoards stays null, and failedSteps looks only for reason "error" on the object, so the run is recorded as a success. Change: when rankings, trends or rates did not build, set waiverBoards = { saved: 0, reason: "error", skipped: "inputs-failed" }.
 c. save-boards.ts:90. resolveSeasonClock ignores a failed kickoff read and asks Sleeper for the week. If Sleeper has not moved on early on Tuesday, that is the week just played, which gives "outside-window". A failed season read gives "no-season". Change: take the week from readLastKickoffByWeek (it throws) and liveWeekFromKickoffs, and throw when either cannot answer.

3. #89, SHOULD FIX. route.ts:149. seasonsToRefresh answers [] when its own read fails, and [].every(...) is true. The boards are then saved on rates that were not rebuilt that night.
Change: const ratesBuilt = Array.isArray(rosterRates) && rosterRates.length > 0 && rosterRates.every((r) => !r.error);

4. #89, SHOULD FIX. save-boards.ts:129 and load.ts:682. loadFaabSettings and loadPowerPulseSettings answer the code defaults when their read fails. For Power Pulse that can also change the projection engine: resolveProjectionSourceForWindow uses Sleeper when the settings are off or its count fails. That is right for a page and wrong for a permanent record.
Change: in saveWaiverBoards read both settings rows once with an error check, and throw on failure.

5. #89, SHOULD FIX. save-boards.ts:109. Week 1 is saved about six days early. Week 1 is live all preseason, so the seven day window opens the Wednesday before. For 2026 (first kickoff Wednesday September 9, 8:20 PM Eastern) the first run inside it is September 3, and the first save wins. Every other 2026 week goes live on the Tuesday, so it is not affected.
Change: open the window 24 hours before claimsRun (nowMs >= claimsRun - 24 * 60 * 60 * 1000), and correct the header comment. Add a week 1 test.

6. #88, SHOULD FIX. player-detail-dialog.tsx:201 and lib/breakdown/verdict.ts:135. The sentences state a plain share of weeks, but the figure is weighted toward recent weeks. Darren Hall played 20 of 21 counted weeks (95 percent) and would read "Played 72% of the weeks he was projected or ruled out for." Of 955 graded players with an out week in 2026, 207 read more than 10 points below their plain share, and 97 of those more than 15. The old rate was weighted too, but for these players it was usually close to 100, so it rarely showed. The Reliability tab already says recent seasons count for more.
Change: add "Recent weeks count for more." as a second sentence in both places.

7. #88, SHOULD FIX. lib/breakdown/metrics.ts:381. "Share of finished weeks he actually played" is wider than the figure. Weeks with no projection and no out mark are not counted, and neither are byes.
Change: "Of the finished weeks he was projected for, or ruled out of from the 2026 season on, the share he played. Recent weeks count for more. Weeks not yet played do not count."

8. #88, minor. For defenders the first two weeks of 2026 are not counted, because no defender projections are stored before week 3. "From the 2026 season on" is close enough; no change needed.

9. #89, minor. past-week-words.ts:36. The saved note does not mention claim prices. The board is saved before that week's claims run, yet the cards and the FAQ can say "weeks 16 and 17".
Change: end the note with "and projections. Claim prices are the ones known that day, before week {w} claims ran."

10. #89, minor. past-week-words.ts:22. Boards are saved per format and source, so a reader on a pair added later is told there is no saved copy of the week.
Change: " There is no saved copy of this week's board for this format and value source."

11. #89, minor (tests). No test covers the route: skipping on failed inputs, or marking the run failed. waiverRunMs is tested only through a Thursday kickoff. Add a Wednesday kickoff (week 12, November 25) and week 18's placeholder (January 10, 12:00 AM Eastern).

12. #88, minor. A hand refill of past 2026 weeks could write a later injury status into old weeks, which is the fault RULED_OUT_FROM_SEASON avoids. Say so in the comment at calculate-projection-accuracy.ts:956.

PART 1, CLAIMS CHECKED
- The season 2026 limit is one constant, applied in tagProjectionRows, the only place out marks enter the calculation. The shown figure reads the stored result, or the old rate when there is none.
- Real data: of 1,866 defenders with a row, 1,299 have no out week in 2026, and none of them moves. Golday stays at 1.0; Bain and Stukes no longer collapse.
- 2026 out marks look trustworthy. Every past week (1 to 15), for both projection sources, was last written on the Monday of that week, so I saw no later backfill. No out row carries a positive projection. A Monday status can be later than a Sunday game, but a player who played is counted as played.
- The old label is gone from the app, components and lib. On The Clock reads "On the field", "Of the weeks he was projected to play", which is true of the old rate it shows. The FAAB and draft value sentences also say "projected for".
- The cutoff is midnight Eastern through SITE_TIME_ZONE, with no hardcoded zone. By hand the arithmetic is right for the 2026 calendar, including the Wednesday openers (weeks 1 and 12), Christmas week, week 17 and week 18. The site's own copy says Sleeper claims run Wednesday morning by default.
- A board cannot be stored twice: the primary key and ignoreDuplicates keep the first. The claim market is read past the cache. The last 25 runs took 84 to 108 seconds, so the 120 second start budget plus the 40 second reserve fits 280, inside maxDuration 300. I did not time a real save.
- Marking the run failed writes an error row, emails the owner (at most once per cooldown) and returns 500. I found nothing that retries it. Failing is right even when only some boards were deferred, because those boards are lost.
- 24 pairs are wanted and all 24 have rankings, so there is no standing false alarm. The pairs come from the same functions the page uses.
- A saved week returns before any current ranking or roster read. A reader on a pair with no copy sees a rebuild that says so. Shape version 1 is stored inside each board.
- The new tests cover the rate, the 2025 and 2026 marks, the null and failed saves, the cutoff and the past-week sentences. By reading, they should fail without the fixes; I did not revert code to prove it.

PART 2, LOOKED AND FOUND NOTHING
- The calculation is idempotent: same upsert key, stale rows deleted only after every write. Old rows show the old rate until the rerun.
- Cache keys: the start or sit loader, matchup detail and breakdown loaders do not call unstable_cache. The live waiver board gained only optional fields.
- Paging: the new accuracy read is chunked at 300 players and at most two scoring keys. The held-boards read is about 24 rows. The scan pages as before.
- Projection source: the new accuracy read names exactly one.
- Migrations: matrix comments present, policy names correct, policies ship with the table. Table grants follow the project default, so row level security is what blocks client writes.
- Nothing per league or per user is stored in a saved board.

WHAT I RAN
- Read-only selects through the Supabase MCP.
- One execute_sql call, begin to rollback, with migration 0412's table, row level security and two policies (without the drop policy and notify lines). As service_role it added one test row. Then anon and authenticated each saw 1 row, were refused an insert by row level security, and changed 0 rows on update and 0 on delete. The first attempt expired waiting for a confirmation; I sent it again when told to, and it ran. A select afterward was used to confirm the table does not exist.
- vitest on 8 of this change's test files: 83 passed. eslint on its main files: clean.
- Not done: full suite, build, browser check, the calculation script. No migration was applied and no code was edited.
