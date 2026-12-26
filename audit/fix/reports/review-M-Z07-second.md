Verdict: SAFE ONCE FINDING 1 IS FIXED. The correction is not overfitted, but it does not make the draft slot neutral inside a league of one size. The reported 48 to 53 comes from mixing league sizes whose errors run in opposite directions. Everything else in the review-fix pass holds.

Counts: blocker 0, high 0, medium 1, low 2.

# Findings

1. MEDIUM. The draft slot still moves "Picks against ADP" by 10 to 20 points between slots once league size is held fixed.
   Where: lib/manager-pulse/draft-grades.ts:37-72 (curve and the "48 to 53 in both" comment), 89-116 (scoring); lib/manager-pulse/draft-grades.test.ts:59-80.
   Measured with the shipped function on stored finished drafts, average score by first pick held. Every slot should be about 50:
   - 12 teams (648 full drafts): 44.7 49.8 49.2 53.4 50.7 53.8 54.5 56.6 51.6 49.7 47.5 43.8
   - 10 teams (289): 43.5 49.2 54.6 52.3 53.1 54.9 53.3 50.6 49.7 45.8
   - 18 teams (347): 59.5 58.5 45.1 45.4 54.2 52.6 56.6 55.2 53.3 52.2 47.4 51.0 49.6 47.7 47.7 49.0 44.7 39.7
   - All sizes pooled, which is close to the builder's figure: 50.1 52.7 49.1 50.1 51.9 53.7 54.7 54.5 52.2 50.0 47.6 47.2. Slot 1 looks right only because 18-team rooms (59.5) offset 10 and 12-team rooms (about 44).
   Failure: a manager who had the last pick in two 18-team leagues is expected to show about 40, and one who had the first pick about 60, for drafting the same way. In 12-team leagues, slot 12 against slot 8 is 44 against 57. This is much better than before (33 against 59 in 12-team rooms), but it is still the draw shown as a fact about a named person.
   Cause: one curve is shared by every league size, and the usual ratio differs by size. At normalized pick 12 it averages 0.03 with 10 teams, -0.15 with 12 and -0.37 with 18. A curve per size fixes slot 1 with 10 and 12 teams, but leaves the rest: held out, 12 teams still runs 43.2 to 56.0. So the curve alone is not the fix.
   Exact fix: keep the curve, and add a small correction on the team's z-score by league size and slot.
   - In adpScoreFromRoom, keep each team's lowest non-keeper pick number while grouping. After zScores, subtract USUAL_SLOT_Z[pool][teams][slot - 1] before zToDisplay. Subtract nothing when that pick is later than the team count (first round traded away or kept).
   - Values for full drafts, average z by slot after the shipped curve:
     - 8: -0.42 -0.21 0.18 0.08 0.06 0.11 0.01 0.14
     - 10: -0.24 -0.04 0.11 0.08 0.06 0.15 0.08 -0.02 -0.04 -0.17
     - 12: -0.20 -0.02 -0.04 0.10 -0.01 0.12 0.12 0.19 0.05 -0.03 -0.10 -0.23
     - 14: 0.08 0.08 -0.16 -0.04 -0.03 0.14 -0.12 0.22 -0.09 0.07 0.10 0.08 0.10 -0.42
     - 16: 0.12 0.07 -0.21 -0.16 -0.01 0.15 0.31 0.12 0.08 -0.01 -0.15 -0.06 0.06 -0.05 -0.04 -0.25
     - 18: 0.29 0.27 -0.18 -0.18 0.12 0.05 0.19 0.15 0.09 0.06 -0.10 0.03 -0.03 -0.08 -0.08 -0.05 -0.20 -0.35
   - For any other size use no offset. The 8, 14 and 16-team rows rest on 40, 63 and 84 drafts, so shrink them: multiply by n / (n + 10), where n is the number of drafts.
   - I tested this held out: offsets learned on half the drafts, scored on the other half, both ways round. 12 teams becomes 49.9 to 51.2, 10 teams 50.1 to 51.6, 18 teams 49.7 to 51.3. Rookie drafts with 12 teams become 48.9 to 50.9.
   - Rookie drafts are acceptable without it (see below), so a rookie table is optional.
   - Superflex and one-QB rooms still differ a little with the size table: 12-team superflex 45.0 to 56.5, one-QB 45.4 to 54.6. Splitting the 10 and 12-team rows by superflex should close that. I did not measure the split.
   - Replace the "48 to 53 in both" comment with the figures by size.
   - Add a test that fails today. The current one uses a synthetic 12-team room and allows 44 to 56, and the stored 12-team drafts already fall outside that at slots 8 and 12. Test a room whose ratios follow the per-size averages, for 10, 12 and 18 teams, and expect 47 to 53.
   - mp-7 has not shipped, so no further version bump is needed.

2. LOW. After the run completes, a slow finished report leaves the page saying leagues are still being read.
   Where: components/manager-pulse/live-manager-report.tsx:277, 305-311, 407; components/manager-pulse/capture-progress.tsx:117-118.
   Failure: every report request hangs. The six requests take about 100 seconds before the page gives up. During that time a screen reader has heard "Complete. 4 of 4 leagues read.", while the page still says "Updating as the rest are read." and "Still reading leagues". The timeout and retry themselves are not announced. The final failure is.
   Fix: when progress.status is "complete" and the report is neither final nor given up on, show "Loading the finished report." in place of both lines, and add the same sentence to the completion announcement.

3. LOW. If closing the failed run also fails, the reader waits up to 15 minutes on a run with nothing behind it.
   Where: lib/manager-pulse/capture.ts:419 and 489-510.
   Failure: the skipped count fails to save because the database is unreachable, and the close that follows fails for the same reason. The run stays "pending", and the next page view resumes it (findOpenRun) and shows a progress panel. sweepAbandonedPendingRuns then closes it, uncharged. The queue-failure path already behaves this way, so it is not new to this batch.
   Fix: try the update a second time in releaseFailedRun before logging. Leaving it as it is would also be acceptable.

# The six checks

1. Two tiles: pass.
   - avgDraftGrade reads only storedGradeFor over on_the_clock_draft_snapshots. avgAdpScore reads only adpScoreFromRoom. They have separate fields and separate counts, and one never fills in for the other.
   - All 50 stored snapshots are finished drafts, and 33 carry grades, so no mid-draft grade can get in.
   - The ADP figure is not called a grade in the tile, the empty states, the screen reader text, the sample report or the admin hint. I found no share text, narrative or other page that uses either figure.
   - The sample figures agree with their own counts (58 over 4 from 62 and 54; 53 over 9 from 57 and 48).

2. Draft slot: partly. See finding 1.
   - How it is derived: a fixed table of 16 points for full drafts and 15 for rookie drafts, joined by straight lines on the log of the pick. It is not refitted per run.
   - Overfitting: none found. Curves refitted on half the drafts and scored on the other half give the same picture as the shipped one. 12 teams, held out: 45.4 49.1 49.6 52.9 51.6 53.7 52.8 55.7 53.2 50.9 48.0 42.9. Building the ADPs from the other half as well changes little (45.6 to 42.7 at the ends).
   - Fitted on seasons before 2026 and scored on 2026, 12 teams runs 56.5 at slot 1 to 39.9 at slot 12. Older seasons have few drafts, so I give this less weight.
   - There are no drafts newer than the builder's fit, so the shipped curve itself could not be tested on unseen drafts. The refits are the held-out test.
   - 8 teams (40 drafts, error about 4.4 a slot): 38.8 43.2 56.9 53.2 52.4 54.8 50.7 55.1.
   - 14 teams (63, error 3.5): 54.5 53.2 45.4 49.3 49.8 55.4 47.4 57.9 48.1 52.2 54.5 52.4 52.2 37.8.
   - 16 teams (84, error 3.1): 55.2 at slot 1, 60.1 at slot 7, 43.6 at slot 16.
   - 32 teams (26, error 5.3): slots 1 and 2 are 73 and 75. Too few drafts to correct. Consider no score above 20 teams.
   - Superflex, 12 teams (293): 39.7 at slot 1, 57.3 at slot 8. One QB, 12 teams (355): 57.1 at slot 7, 40.6 at slot 12.
   - Rookie drafts, 12 teams (412): 53.9 49.5 52.4 49.1 51.5 54.3 50.5 50.5 48.3 50.9 53.3 51.4. 10 teams (102, error 3.7): 46.8 to 55.3. Both fine.
   - Linear: nearly all rookie drafts, and fine there. Only 10 linear full drafts have 10 or 12 teams, too few to judge.
   - Snake rookie drafts: 12 and 8 drafts, too few to judge.
   - Keeper drafts: keepers are left out. 28 drafts with 12 teams run 33 to 58 with an error of 6 a slot, so no pattern can be shown either way.
   - Auctions: no score, in the loader and again in the function. Correct.

3. Minimum of 2 drafts: pass. draftFigureForLens gives null under samples.minDraftsForReach (2 by default) and keeps the count. The tile says "Too few" or "None" in words. A null score is skipped and never counted as zero.

4. Failed save of the skipped count: pass, with one limit to know about.
   - The hourly league budget is safe. The live try_claim_manager_pulse sums leagues_charged, which starts at 0 and is set only by the enqueue, and the enqueue is never reached.
   - The run closes as an error and can be retried at once.
   - The handle lookup slot (per minute and per day) is NOT returned. Those claims have no release by design (lib/manager-pulse/rate-limit.ts:55), and every lookup that reaches Sleeper spends one. "Uncharged" is true of the league budget only.
   - A complete stored report is never replaced. This path writes only to manager_pulse_runs. An expired report in hand is shown with a note.

5. Timeout and retry: pass. The retry count is a ref that never resets, so there are at most five extra tries after completion. Each request has its own abort, leaving the page stops everything, and the route only reads, so no capture can start twice. Giving up is shown and announced. The wait is not described well (finding 2).

6. Avoid copy: pass. The season is the one the shares were read from, it is stored with the report, and it is named in the tile, the summary and the table caption. After March it will still say 2026 while 2026 is the season used. Reports stored before mp-7 are not shown, so the fallback wording should not appear in practice.

# Visitor sentences

All pass the copy rules: straight quotes, no dashes or ellipsis characters, none of the listed phrases.
- "Average draft grade", "On The Clock's own grade, averaged over the drafts graded there."
- "Too few of their drafts have been graded in On The Clock for an average.", "None of their drafts have been graded in On The Clock."
- "Picks against ADP", "How late they get players compared with where drafts usually take them, from 0 to 100. 50 is about average."
- "Too few of their finished drafts can be compared with ADP for an average.", "None of their finished drafts can be compared with ADP."
- "No average yet" (screen reader)
- "Rostered in X% of the leagues we counted in the 2026 season, and not on this manager's teams in the seasons covered.", and the same phrase in the summary and the caption. Fallback: "in the latest season we have"
- "Seasons" (visible heading), "League-seasons rostered" (screen reader)
- Admin: "Drafts needed before a reach tendency, an average draft grade or a picks against ADP figure is shown."
- The sentences from the first pass were checked in the first review. The ones in the page, panel, results and roster sections are the same as listed there.

# Checks run

- vitest on lib/manager-pulse, components/manager-pulse and app/api/manager-pulse: 34 files, 506 tests, all pass.
- Slot figures: a read-only script outside the repo read 411,308 stored picks (2,232 scoreable drafts) and scored them. It gave the same result as the shipped adpScoreFromRoom on all 2,648 scores compared.
- Not run: typecheck, lint, the whole suite, the build. Not checked in a browser or with a screen reader.
