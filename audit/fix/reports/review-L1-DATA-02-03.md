Review: L1-DATA-02-03 (#489, #490, #488, #491, #492)

Verdict: the code for all five issues is sound. Fix finding 1 before the backfill SQL is ever used, and findings 2 and 3 in the code. None blocks a commit. 0 high, 1 medium, 3 low.

Findings

1. Medium. audit/fix/reports/build-L1-DATA-02-03.md, DATABASE STEP 2 (#492). The backfill is called "safe at any time" and is fixed to weeks up to 14. It adds the right 17 rows today, but it is not enough if it is run now and the engine is switched on later.
   - Why: with the engine off, the build runs only at 14:30 UTC. A Sleeper row first added by a later game-day sync on a week's last day (Monday 23:55 UTC) never gets an FF Beacon row, because Tuesday's build starts at the next week. Timestamps fit this: week 14 was last built 2026-12-14 14:31 UTC, last synced 23:55 UTC, and is 2 rows short.
   - Failure case: run it today, week 17 gains one late row on its last day, the engine goes on. The whole-season count is short by one, so player pages stay on Sleeper, which is the fault in the brief.
   - Fix: replace "and s.week <= 14" with every week already over at the time it runs, make it a step done immediately before switch-on, and count missing rows after it (expect 0).

2. Low. lib/on-the-clock/rationale.ts, trackRecordPoint (#490). The sentence after the new wording still counts the season in progress as a completed one.
   - Failure case: ranks 6th so far in 2026, 3rd in 2025, 8th in 2024 gives "He ranks 6th among receivers so far in 2026. He finished 3rd in 2025 and 8th in 2024. That is a top-36 season in every one of them". With only the current season it says "That is 1 top-N season out of 1."
   - Fix: count only cited seasons without toDate, and skip the sentence when there are none.

3. Low. No test covers the changed draft room wording (rationale.ts, player-brief.ts, player-spotlight.tsx) or the "to date" labels and aria-labels in positional-finishes.tsx (#490). Fix: add a rationale test with a toDate season (with and without past seasons) and a render test for LastThreeFinishes and SeasonFinishesRail.

4. Low. Build report, DATABASE STEP 1 (#491). The step is out of date: the rebuild has already been run. Every 2020 to 2025 row was computed 2026-12-26 19:41 UTC. Fix: drop the step, or mark it done.

Confirmed, by issue

#489
- The cap at 100 is in the three cells and the defender summary sentence. The brief asked for a display cap only, and stored data is unchanged.
- A null share is never zero: "No count" for defenders. The offense log keeps its existing "-", which this change did not touch.

#490
- The mark follows the season clock, not the calendar year. It is on through week 18, off once the clock reads 19, and stays off when next season's projections arrive, because the older season is then below the clock's season.
- It is applied outside the day-long cache, so no cached shape changed and no key bump is needed in lib/player-profile-cache.ts.
- Visible label and aria-label change together. Each finish on the profile stays one text node. The draft room strip keeps its existing aria-hidden plus sr-only pair.
- The On The Clock edits were needed: the verifier note asks for that sentence in the same pass. Other changes in player-spotlight.tsx (ADP naming), and the rankings link in overview-tab.tsx, are not in this build report and were not reviewed.

#488
- A played game (gp above 0) with null points is zero. A game not played is excluded. idp123 and defenders keep null, so no defender is scored from a stored pts column.
- Read-only check, 2024 to 2026: almost all affected rows have null in all three bases and no yardage or catches. Two 2026 rows (one TE, one WR) have a null PPR total beside a stat or another base's total. I did not open them.
- npm run verify:idp-invariant: exit 0, "every sampled ordinary league is identical" (20 leagues). It read the splits as stored today, before the nightly rebuild applies this change.

#491
- "npm run calculate:idp-seasons -- --all" is the right command: it rewrites position from the player record and removes rows it no longer produces.
- Rows with an old position today: 0 of 16,688 across all seasons and season types. Rows with old eligible positions: 0. idp123 finishes with no season row: 0.

#492
- The cron iterates no leagues. The build reads projections with the source named in the query. No projection read or source cache key was changed.
- The daily 14:30 UTC build runs whether the engine is on or off, so weeks 15 to 18 have equal row counts today. Running the extra build only while on cannot leave the engine without data on switch-on day. If a window is short, readers fall back to Sleeper, not to nothing.
- Release order: the code can deploy before or after the backfill, because the engine is off. The backfill must come before switch-on, as in finding 1.
- The 17 rows are inserted only, with no figure. Two are "out" on Sleeper and would be stored as "unprojected", which matches how the builder fills late rows.
- Time budget: recent game-day syncs took at most 8 seconds and builds averaged 45 seconds, inside 285.

Checks run
- npx tsc --noEmit -p . : clean.
- vitest on player profile, defense splits, the cron route and On The Clock: 86 files, 909 tests pass.

Not checked
- No browser pass. The compact mobile row of three with "2026 to date" was not seen at 360 px.
- Defense split figures after a rebuild.
