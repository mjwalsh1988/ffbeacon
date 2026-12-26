Review of batch M-DATA-03-1: audit 88 and 89

VERDICTS
- #88: not safe until finding 1 is fixed (findings 2 to 5 should go in with it).
- #89: no blocking finding. Fix 6, 7 and 8 before the first board is saved, because the first save of a week is permanent.

RELEASE STEPS, IN ORDER
1. Fix finding 1 at least, then the should-fix findings, and rerun the gate.
2. Apply 0411 and 0412 (either order; neither needs 0409 or 0410). Safe with the old code live.
3. Regenerate lib/database.types.ts.
4. Check pg_policies for waiver_wire_boards, and test anon and authenticated reads and writes.
5. With the new code, run npm run calculate:projection-accuracy from this machine. This must come before the push, or the new "or ruled out" sentences sit beside the old figure until the nightly run (finding 4).
6. Check a few rows: Jalen Hurts about 0.65, A.J. Brown about 0.63, and defender Jake Golday still at or near 1.0.
7. Push. To save week 17 at the intended time, this must be live before Tuesday 2026-12-29 10:00 UTC. Week 16 kicked off on 2026-12-24 Eastern, so weeks 1 to 16 will always be the rebuilt kind.
8. After that run, read the recalculate-derived result: waiverBoards should show saved near 24 and deferred 0.

FINDINGS

1. #88, BLOCKING. lib/calculate-projection-accuracy.ts:989 (out flag) and :814.
Defenders' past seasons are full of false "out" weeks. The defender history for 2020 to 2025 was backfilled (the 2025 rows sampled were written 2026-09-24), and the availability mark came from each player's injury status on the day of the backfill, not in the week itself. About 17,000 stored rows are affected, including weeks before a player was in the league.
Evidence, computed from live rows with the builder's formula: 207 defenders with an accuracy row carry such weeks, and 171 of them drop by more than 20 points. Rueben Bain Jr. has 10 projected weeks, 10 played and 2 real out weeks, and would show 27 percent because of 101 false ones. Jake Golday played 12 of 12 with no real out week and would show 30 percent. Treydan Stukes: 11 of 11, 28 percent.
Shown in the player dialog on league matchup pages. Offense is not affected: its past-season out rows have no points figure and are never read.
Change: count the mark only for seasons where it was recorded live.
  /** Earlier seasons were backfilled, so their out marks carry a later injury status. */
  const RULED_OUT_FROM_SEASON = 2026;
  out: row.availability === "out" && Number(row.season) >= RULED_OUT_FROM_SEASON,
Add a test that a 2025 out row is not counted and a 2026 one is. The 2026 rows look sound: each past week was last written on the Monday of that week, and few out players have a game played.

2. #88, SHOULD FIX. The label "Played when projected" is false for this figure. reliability-tab.tsx:15 and :195, start-sit-card.tsx:466, lib/breakdown/metrics.ts:380, player-detail-dialog.tsx:197, how-ff-beacon-works/page.tsx:353, lib/projections/shown-availability.ts:2.
The verifier offered that label for the old figure, as a stopgap. A player who was projected 5 times and played all 5 would read "Played when projected 65%".
Change the label to "Share of weeks played" in every place. The longer sentences beside it already define it.
Reliability tab, second sentence: "A week he was ruled out has no projection, so it is left out of that rate and counts as a missed week under Share of weeks played."
Guide: "The figure shown as Share of weeks played also counts the weeks a player was ruled out as missed. The multiplier does not count them."

3. #88, SHOULD FIX. reliability-tab.tsx:146-150 and the guide say a ruled-out week counts as missed, with no limit. The figure blends 2024 and 2025, where no usable out weeks are stored. Add after that sentence in both places: "Ruled-out weeks are counted from the 2026 season on."

4. #88, SHOULD FIX. The fallback puts the old figure under the new wording. lib/breakdown/verdict.ts:135 and metrics.ts:381 always say "projected or ruled out for", but load-extras.ts:707 uses the old rate when the new column is empty or its read failed. It would then print "has played in 100% of the weeks he was projected or ruled out for" for a player who missed nine games.
Change verdict.ts to add "or ruled out" only when winnerRel.weeksRuledOut is above zero, as the dialog already does. Step 5 of the release covers the time before the first run.

5. #88, SHOULD FIX (disclosure, an owner decision). The change is wider than a displayed figure, and wider than the builder's report says. The breakdown row is scored: weight 0.08 in the win-now lens and 0.02 in the dynasty lens (metrics.ts:389), so those meters move as well as the "Safer floor" call.
Estimate for "Safer floor", over all pairs of the top 150 players on FF Beacon redraft PPR values: 1,114 of 11,175 pairs change (10 percent). Nearly all move between a name and "even"; 1 reverses.
I recommend keeping it, because metrics.ts promises that the printed rows and the meter are the same numbers. The verifier did warn about moving verdicts, so the owner should be told. Bids, projection multipliers, Power Pulse, Positional WAR and draft value do not move.

6. #89, SHOULD FIX. lib/waiver-wire/save-boards.ts:32 (45 second start budget) and :117 (order).
There are up to 24 boards, three at a time, and each reads projections for the whole ranked list. Any left over are saved on Wednesday at 10:00 UTC, after the claims run, when the claimed players have left the board. That is the outcome the file header says the Tuesday save avoids. I did not time a board, so whether 45 seconds is enough is unknown.
The job takes 84 to 108 seconds of its 280. Change START_BUDGET_MS to 120_000, and sort wanted so the default source comes first. Report deferred boards in failedSteps so a short night is noticed.

7. #89, SHOULD FIX. The saved copy can hold an old claim market. lib/waiver-wire/load.ts:373 reads it through loadClaimMarketCached, which has a one-hour life and no tag, and Next serves an expired entry once while it refreshes. The upcoming week's page can be opened days earlier, so the Tuesday save can store last week's claim prices for good. The slate has the same weakness with less effect. Rankings are safe: the route clears their tag before the save, and I confirmed in the installed Next code that this skips the cached entry.
Change: have loadBoardToSave read the claim market uncached (export loadClaimMarketUncached and pass the result in).

8. #89, SHOULD FIX. Two sentences on a rebuilt week are not true. app/waiver-wire/[week]/page.tsx:484 and :222.
Usage covers the weeks before the page's week, and claim prices cover that week and the one before. Replace the note with: "Roster percentages, rankings, values and suggested bids below are worked out from today's figures. Projections are from week {w}, usage is from the weeks before it, and claim prices are from the waiver runs around it."
The top add answer says "The suggested bid was", but nobody was shown that bid: it uses today's roster percentage. Use "was" only for a saved board, and on a rebuilt one: "The suggested bid works out to {x} of your season budget."

9. #88, #89, SHOULD FIX (tests). Nothing tests the shown rate itself (toInsert, line 916): the test covers the counts but not the division, so a wrong formula would pass. Nothing tests that loadBoardToSave returns null for an empty board or one built without its market reads, and nothing tests the page sentences for saved and rebuilt weeks. Removing either null return would fail no test today.

10. #89, minor. saved-boards.ts stores no shape version. A later change to WaiverBoard would render old copies with fields missing. Put a version number in the stored object and treat an unknown one as no copy.

11. #89, minor. On a saved past week the injury words stay in the present tense ("On injured reserve, projected to play in week 17"). Prefix "When saved: " on a saved board.

12. #88, minor. On The Clock (player-spotlight.tsx:452-458) still shows the old rate as "On the field", "Of the weeks he was projected to play". That is true for its own figure, but the same player can read 100 percent there and 65 percent in the start or sit tool. Outside the brief; list it as a follow-up.

13. #88, minor. A few "out" rows carry a Questionable tag (18 offense and 56 defender rows in 2026, 28 of them played). They are counted as played when he played, so the effect is small.

WHAT I CHECKED AND FOUND SOUND
- Offense figures on real data. 92 players at the four main positions have 5 or more out weeks and 4 or more projected weeks in 2026. Their average falls to 68 percent. Hurts 100 to 65, Lamar Jackson 100 to 65, A.J. Brown 96 to 63, Jeremiyah Love (a rookie) 100 to 30. The old column I recomputed matches the stored one within rounding.
- Bye weeks are never stored. The current week is not counted until its last game day ends. A player with no projected week has no row and shows no figure. Out weeks he played count as played.
- Every new read names one projection source and stays under the row cap. Rows are written by the same upsert on the same key. availability_rate, beat_rate and the multiplier are computed as before.
- The earlier type error on unfinishedFrom is gone.
- The save: only from the nightly job, never from a page view. It is refused after kickoff, when rankings, trends or roster rates failed, when the board is empty, and when market reads failed. The first save wins at the database. A failed read of the board list throws.
- A board is saved for each format and source pair a reader can resolve to, by the same functions the page uses. The stored board holds counts and player data only, nothing per league or per user.
- A saved week returns before any current roster or ranking read. A missing or unreadable copy shows the rebuilt page, which says so. The cached board shape did not change for live weeks, so no key bump is needed.
- 0411 and 0412: additive, numbered after 0410, matrix comment present, policy names correct, primary key serves the only reads.
- No paged read was added. The projection scan gained one column and pages as before, so no new test over 1,000 rows is required.

WHAT I RAN
- One execute_sql call, begin to rollback, holding the statements of both migrations without the comments, the drop policy lines and the notify. It added one test row, read it as anon (1 row seen) and tried to delete it as anon (0 rows deleted). The authenticated role was not tested. Afterward I confirmed that neither the table nor the columns exist. Neither migration is applied.
- Read-only selects for the figures above. They reproduce the formula in SQL; I did not run the calculation script.
- vitest on the touched areas: 54 files, 819 tests passed. eslint on the changed files and tsc: no errors.
- Not done: full suite, build, browser check, timing of a real save.
