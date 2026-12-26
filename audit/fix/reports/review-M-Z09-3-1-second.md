Second review of batch M-Z09-3-1: issues 137, 136, 243, 297, 296, 298, 64, 65

VERDICT: The High is fixed and nothing in the changed code blocks the commit. One medium:
the same false zero is still shown on two screens beside the corrected grades.
Count: 0 high, 1 medium, 3 low. One owner decision (the stored grades), below.

FINDINGS

1. MEDIUM. app/tools/on-the-clock/draft-complete.tsx lines 336 to 345, and
   app/tools/on-the-clock/rosters-rankings.tsx lines 353 to 361 and 149 to 160.
   Older than this batch, but the grade fix now contradicts it. With no week left, every
   stored team has rank 1, score 50 and 0.0 points.
   - The completion screen shows "Projected starters 0.0. Points a week from your best
     lineup. 1st in the league." The grade now says there are no projected starters.
   - The rosters view shows "Draft Pulse 50, 1st of 12, 0.0 pts/wk" for every team.
   - In a dynasty league the team status label is worked out from that same tied rank 1, so
     every team is classified as first by lineup.
   Failure case: any finished 2026 draft opened now. All 11 stored drafts below do this.
   CLAUDE.md: a missing projection is said in words, never as zero.
   Fix: apply the test draft-pulse-board.tsx line 130 already uses (some team above 0
   points). When it fails, leave out the tile, the rank and the status label, or say
   "No projection".

2. LOW. lib/on-the-clock/draft-grade.ts, composite fallback of 50.
   If nothing at all was measured, every team gets 50, "D+", and a review with no reason.
   Run with the new code: no week left, no priced pick, redraft gives four D+ teams ranked
   1 to 4 by roster number. Before this batch it was F for all, so it is not a regression.
   It needs the market score to be missing too, for example a lock made without ADP. None of
   the 11 stored drafts is a redraft in that state.
   Fix: return no grades when no team has a scored component. The page already has a
   "No grades yet." card for that.

3. LOW. lib/on-the-clock/draft-snapshot.ts, order of work for #296.
   The NFL week is asked for after the league lookup and the full trade walk (batches of 6,
   up to 26 weeks). While the week is unknown, each visit repeats those calls and then saves
   nothing. The limits below keep it bounded.
   Fix: resolve the week before the trade walk and return the error there.

4. LOW. The planned repair names 11 fixed draft ids.
   The live site still runs the old code, so any finished draft first opened before the
   deploy is saved with wrong grades too. Fix: select by condition, given below.

#136, THE GRADES

Draft 1395790134355443712 (Smash pizza, 10 teams, redraft). Lineup and construction drop out
and market carries the whole grade:
   Team by rank   Was          New
   1              48.5 D+      99.3 A+
   2              44.9 D       85.0 A-
   3              40.1 D-      66.3 C+
   4              39.9 D-      65.5 C+
   5              39.1 D-      62.5 C
   6              36.6 F       52.8 D+
   7              35.3 F       47.5 D
   8              34.7 F       45.3 D
   9              34.5 F       44.5 D
   10             31.4 F       32.5 F
The market score does not read projections, so this part is the same number a mid-season
draft of this league would get. Mid-season grades also carry lineup, construction and
reliability, so the final letters would differ.

I worked all 11 stored drafts the same way, in SQL, from their stored component scores. Best
team: 71.8 to 99.3. Last team: 20.4 to 37.6. No best team is an F. Order is unchanged in the
redraft leagues apart from ties. It moves in three rookie drafts, where some teams have no
priced pick and are graded on future picks and trades. The largest move is rank 7 to rank 2
in 1312182987567149056.

Cases run through the new code with made-up teams and the default settings:
- One week left: all components count, scores 87.1 to 39.2. Nothing is skipped.
- Dynasty, no week left: market 0.7 and future picks 0.3, scores 67.1 to 14.9.
- Rookie draft, one team with no priced pick: that team is graded on future picks alone.
- Some starters filled: a team with half its spots filled keeps its lineup and construction
  scores and is marked down (30.6, last). Only a team with none filled is skipped.
- A team with none filled while others have some: it is graded on market alone and came 2nd
  of 4. This is the file's rule for missing data. It needs an empty waiver pool or a team
  with no projected player, and no stored draft has either.
- A keeper league uses the redraft or dynasty weights like any other. Keeper picks stay out
  of the pick counts. No separate path exists to test.

DATABASE STEP, FOR THE OWNER

The list is right. A read-only query finds exactly the 11 ids in the build report: every
team has no starter filled, 0 weeks, and the "0.0 points" review. The other 22 current-format
snapshots all have weeks and are fine. Awards in the 11 are not affected: none of the
projection awards was given out.

Do members see them today? Yes. The room serves the saved grades as they are, so everyone who
opens one of these drafts sees the wrong letters on the completion screen and the grades tab.
Example: the best draft in Smash pizza is a D+ with "Projects 0.0 points a week". Manager
Pulse reads the same saved scores.

Is the repair safe? Yes, if it does these things:
- Run after the deploy.
- Pick rows by condition: snapshot version 2, 0 weeks in the saved projections, and a saved
  grade that still has a lineup component. A repaired row no longer matches, so a second run
  changes nothing.
- Save the old grades first and write only the grades column.
- Before writing a row, check that the recomputed market, future and trades scores equal the
  saved ones. Skip and report any row that differs. This proves the inputs and settings match.
The settings risk is small: the stored settings row has no grade section and was last changed
2026-06-27, so the code defaults were used, and those files last changed 2026-08-31.
Manager Pulse keeps a report for up to 24 hours by default, so it can show the old score for
a day.

Could the page regrade on read instead? Yes, everything needed is in the row. But Manager
Pulse reads the grades separately, so both places would need the rule, for good, to cover a
handful of rows.

My pick, in plain words: fix the saved grades once, after the deploy. Eleven leagues are being
shown letters that are wrong because the season ran out of weeks, not because they drafted
badly. The repair changes only those letters and their explanations, and it can be undone from
the saved copy. If nothing is done, those leagues keep the wrong letters.

#296, UNKNOWN NFL WEEK

- Nothing is saved. NflWeekUnknownError is caught in draft-snapshot.ts before either write,
  and this is the only code that writes snapshots. The failed week is not remembered.
- No loop. The room asks once per draft per page load and does not clear that mark after an
  ordinary failure. The next try is a reload. The server also limits each visitor to one
  attempt per draft per 10 seconds and 40 requests a minute, before any Sleeper call.
- The page says "We could not lock the final results yet, so these are current values. Reload
  later to lock them." True in this case.
- Offseason drafts lock. "Unknown" is only a request that did not answer. Sleeper's "off" and
  "pre" give week 1, "post" and a past season give week 19, and a future season is not asked.
- Other projection failures still lock with no projections, as documented.

THE FIVE LOW FINDINGS OF THE FIRST REVIEW: ALL FIXED

- 2: the unanswered first draft lookup is logged with the draft id. Tested.
- 3: a failed pick record is logged with the draft id and tried once more at completion only.
  A second failure is still permanent, but the log now names the draft.
- 4: "Try again" is a real button, at least 44 px high, and the address is kept. While it
  works it is marked aria-disabled, so focus stays. "Trying again." and the failure sentence
  are in a status region that is always present, and a second failure is announced again
  because the text changes in between. On success focus moves to the page heading. A failed
  settings read is not cached, so the button really asks again.
- 5: the pick count is in the Draft Pulse cache version.
- 6: the test for the stored league ahead of the fetched one is there and checks both the
  format and the name.

CHECKS
- npx tsc --noEmit: no errors.
- vitest on lib/on-the-clock, app/api/on-the-clock and app/tools/on-the-clock: 75 files, 851
  tests passed.
- Database: SELECT only. Nothing written. One temporary script outside the project was run for
  the grade cases and deleted.

NOT CHECKED
- A browser, a screen reader, or a real Sleeper or database outage.
- Focus after "Try again" when the page opens straight into a draft room from a link.
- The repair script: it does not exist yet. The new figures for the 11 drafts come from their
  saved component scores, not from running the new code on each saved draft.
