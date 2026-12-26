Verdict: SAFE ONCE FINDINGS 1 AND 2 ARE FIXED. Both are about the draft grade (#58). The rest of the batch does what its briefs ask. Findings 3 and 4 are due soon and small, so do them in the same pass. No blocker.

Counts: blocker 0, high 2, medium 1, low 6.

# Findings

1. HIGH. Two different figures are averaged under one name, "Average draft grade".
   Where: lib/manager-pulse/draft-grades.ts (whole file), lib/manager-pulse/load.ts (the "rooms to grade" block), lib/manager-pulse/drafting.ts gradeForLens, components/manager-pulse/drafting-section.tsx:78-83.
   What is wrong: On The Clock owns "draft grade". Its score blends up to six parts (market value, projected lineup, construction, reliability, future assets, trades), and blends the curve with a fixed anchor. The new grade uses pick number against room ADP only. It is not the same method, and it is not On The Clock's market part either, which measures player value gained over the price of the slot. By the builder's own numbers it correlates 0.46 with the On The Clock total. That breaks the project rule: a page that shows a figure another model owns reads that model's cache and never computes it a second way.
   Failure: a draft gets 28 on the report. Somebody opens that draft in On The Clock, its own grade of 61 is stored, and the manager's average moves although nothing about the drafting changed. Two managers with the same picks get different averages because one had a draft opened there.
   Reusing On The Clock's own function is not possible for old drafts: it needs player values, projections and pick prices from draft day, and we do not store those.
   Fix: split them.
   - "Average draft grade" reads stored On The Clock scores only, with its own sample count. Empty text: "None of their drafts have been graded in On The Clock".
   - A new tile with a different name, for example "Picks against ADP", uses gradeFromRoom for EVERY eligible draft, including ones On The Clock graded, so one method sits behind the whole average. Suggested sub line: "How late they get players compared with where drafts usually take them. 50 is about average."
   - Separate fields on ManagerDraftFacts and ManagerDrafting, separate sample sizes, and both in sample.ts.
   See owner question 1.

2. HIGH. The worked-out grade marks a team down for having an early draft slot.
   Where: lib/manager-pulse/draft-grades.ts:58-76.
   What is wrong: nobody can be taken before pick 1, so the first pick can never score above zero, and a log ratio makes the earliest picks count most. The average ratio by pick in "everyone" drafts is -0.70 at pick 1, -0.40 at picks 2 and 3, -0.23 at picks 4 to 12, and about 0 after pick 100. The grade is mostly fair late in a draft and unfair early.
   Measured with the same formula in SQL over every finished non-auction draft (1,644 "everyone" drafts and 557 rookie drafts). Average grade by slot, where every slot should be about 50:
   - "everyone" drafts: slot 1 is 36.7, slot 2 is 47.9, slot 7 is 56.9.
   - rookie drafts: slot 2 is 36.3, slot 10 is 60.2, slot 11 is 65.2.
   Failure: a manager who had the first pick in most drafts is shown about 37 and reads as a poor drafter. That is the draw, stated as a fact about a named person.
   Fix: before averaging a team, subtract the usual ratio for that pick position and player pool. I tested this with eight pick bands (normalized pick 1, 2-3, 4-6, 7-12, 13-24, 25-36, 37-100, 101 and up): slot 1 becomes 51.0 and rookie slot 2 becomes 46.4. It is not perfect: slot 2 rises to 58.7 and slot 12 and later falls to 44.2, so smooth the expected value over the pick number instead of using hard bands. Add a test that a room where every team drafts at the usual ratio for its slots gives everyone 50.

3. MEDIUM. The avoid list will say "this season" about last season after the March rollover. NOT fixed by this batch. Due before March 2027.
   Where: components/manager-pulse/affinity-section.tsx:204, 247 and 258; lib/manager-pulse/load.ts fetchWidelyRostered.
   Failure: from March, seasonTo is 2027. player_roster_rates holds 2026 only (1,742 leagues), so the read correctly falls back to 2026, and the page says "of the leagues we counted this season".
   Fix: have fetchWidelyRostered return head.season with its rows. Carry it as avoidSeason (number or null) on ManagerPulseInput and ManagerAffinity. In all three strings replace "this season" with "in the 2026 season", using that number, and fall back to "in the latest season we counted" when it is null. Set it in sample.ts. Do it now, while the version bump to mp-6 is still unshipped, so stored reports carry the field.

4. LOW. A skipped-league count that fails to SAVE still reads as zero skipped (#56).
   Where: lib/manager-pulse/capture.ts:406-416.
   The read side is now right (see section c). The write side is not: the Supabase client returns an error and does not throw, and that error is never looked at. The column is NOT NULL with default 0, so the report then says nothing was left out, keeps the avoid list, and writes a tendency row for Trade Ideas.
   Fix: read { error } from the update. On an error, close the run as an error and return { status: "error" } before the enqueue.

5. LOW. The "5 drafts behind an ADP" check does not check that.
   Where: lib/manager-pulse/load.ts (market.draftsSampled >= MIN_DRAFTS_FOR_ROOM_ADP), lib/manager-pulse/draft-grades.ts:31.
   drafts_sampled is the number of drafts in the whole group, not the number that took this player. A player only this manager ever drafted has an ADP equal to this manager's own pick, so a wild reach scores as exactly average. 14,972 of 393,530 priced picks (3.8 percent) have fewer than 5 real picks behind them; 5,794 have only their own.
   Fix: select picks_sampled in fetchMarketAdp and test that instead. Update the comment and the load test fixture.

6. LOW. The draft grade has no minimum number of drafts. Other averages do (reach needs 2 drafts, average finish needs 3 seasons).
   Seen on real data: manager 737102465291390976 shows a redraft grade of 86 from 2 drafts. The sample count is shown beside it, which softens this.
   Fix: apply samples.minDraftsForReach in gradeForLens, or 3.

7. LOW. The fetch for the finished report has no time limit.
   Where: components/manager-pulse/live-manager-report.tsx, fetchOnce.
   A request that hangs never reaches the retry, which leaves the reader where #53 started. The progress check got a 15 second limit; this one did not.
   Fix: use the same time limit, with its own flag so an unmount is still told apart, and call retryFinal on a timeout.

8. LOW. The visible heading "League-seasons rostered" is long for a phone.
   Where: components/manager-pulse/affinity-section.tsx, the Th in PlayerFigure.
   Fix: visible "Seasons" with the full term as the hidden name.

9. LOW. The new report route test covers failed reads only.
   Where: app/api/manager-pulse/runs/[run_id]/report/route.test.ts.
   Fix: add three cases: a run that belongs to another user gives 404, a signed-out caller gives 401, and a refused poll slot gives 429 before either report table is read.

# Answers to the points asked

(a) Placements and grades
- Placements are sound. They come from the stored winners and losers brackets and records through lib/power-pulse/playoffs.ts, the code Power Pulse uses, so there is no second method. Unknown when the title game has no result, no bracket is stored, or the team count does not match. Ties go to points scored. Chopped leagues have no bracket and get no finish.
- In a toilet bowl league (playoff_type 0, the most common kind) places below the playoffs are by record. That is the existing shared rule.
- Checked on three real managers. I ran the loader and engine live with every request other than a GET refused (none was attempted), then compared each finish with the stored bracket results and record order read separately by SQL.
  - 573206243025260544: 10 finished seasons, finishes 1, 5, 10, 6, 9, 3, 1, 3, 1, 7. All match. Average finish 65 percent, last places 0. The stored report said 100 percent.
  - 645408705084461056: 15 finishes, all match, including one last place (10th of 10). The stored report said 0 last places. One 18-team chopped league correctly has none.
  - 737102465291390976: 5 finishes (11, 8, 9, 10, 8), all match. One finished league with no stored bracket correctly has none. Average finish 23 percent.
  - All 2026 seasons, live or in the playoffs, have no finish.
- Grades are not believable enough to publish as they are. See findings 1 and 2.
- Sample report: matches the new meanings of finish and grade. It needs the new tile after finding 1.

(b) Recount and rebuild
- The recount is correct. For the first manager I counted two favorites separately in SQL: 8 and 4 league-seasons by any route (6 and 3 on a stored roster), the same as the report.
- The 3 day keep rule still holds inside mp-6. A failed read of the stored report still throws, so it cannot pass for "no report".
- The rule does not reach across versions. The first mp-6 build has nothing to be kept in its place, so if some leagues fail, a partial report is stored and shown, labeled with its coverage, for up to 24 hours. The old row is not overwritten, but it is never shown again. I accept this: the old rows hold the wrong figures this batch fixes, and every earlier bump worked the same way.
- The live table holds 48 reports, all mp-4 (mp-5 was never deployed).
- After the deploy Trade Ideas has no manager notes until each manager's report is viewed again, because tendency rows from an older version are ignored. Worth one line in the release notes.

(c) Skipped count
"Read with the run row and not flagged" means the count is now one more column in the single query that loads the run. If that query fails there is no run to work on, so the run closes as an error and the reader can try again. A failed READ cannot show as zero skipped. No "unknown" flag is needed. A failed WRITE still can: finding 4.

(d) purity.test.ts
One line added to PURE_MODULE_NAMES. That list is what gets scanned; exemptions are in IMPURE_MODULE_REASONS, which was not touched. It only adds scanning. No guard.test.ts or naming.test.ts was edited.

(e) Report route
Not new: only its error handling changed. Uuid check, then session (401), then suspension, then the run row is read by the server and its owner compared with the session user, 404 for both missing and somebody else's. Then the poll slot, then the report read. Guessing an id gives nothing. It makes no Sleeper call. In the handle lookup, Sleeper goes through lookupSleeperUser in lib/sleeper.ts, a failure is kept apart from "not found", and neither is cached.

(f) "This season": not fixed. Exact fix in finding 3.

(g) Project rules
- No points column is read for a defender. No use of "WAR". Missing figures are in words. The new timestamp text uses formatEastern.
- Accessibility: one real text node per figure, nothing hidden on mobile, failures are announced and also visible, focus moves to the report area when the Check again button goes away. Not checked with a screen reader or in a browser.

# Issue by issue

- 53 done (finding 7 is the leftover edge). 280 done: the stop after six failures is kept, a timeout counts as a failure, and the old poller is stopped before a new one starts.
- 54 done. 55 done, including capture.ts and the measuring script.
- 56 done on the read side (finding 4). 57 done.
- 58 placements done, grade not acceptable yet (findings 1, 2, 5, 6).
- 113 done. 114 done, one neutral weight for auctions as the verifier asked.
- 115 done. Checked on stored data: 23,072 completed trades, none has adds without drops, none has a drop that nobody received, 7,431 have more than two teams.
- 116 done. 118 done. 208 done, the exact roster match in code is kept.
- 207 confirmed already fixed: finalize always stores the rebuilt report. 117 confirmed already fixed.

# Tests

34 files, 485 tests pass in the batch's folders. ESLint on those folders is clean. None weakened: the trade fixtures gained drops, as the verifier said they would need, the player lookup mock is stricter than before, and the keeper case for grades moved to draft-grades.test.ts. Typecheck, the whole suite and the build were not run by me.

# Visitor sentences

All of these pass the copy rules:
- "You have reached the lookup limit for now, so we did not check for a newer one."
- "We could not check for a newer one this time. Try again in a few minutes."
- "The last try at a newer one did not finish. Try again in about 10 minutes."
- "The finished report could not be loaded. Reload this page to see it."
- "Check again", "Checking for updates", "Could not check for updates"
- "Could not check for updates. Use the Check again button to try again."
- "Checking for updates.", "Updates are working again."
- "Based on X of Y league-seasons so far.", "Updating as the rest are read.", "Reload this page in 10 minutes to try again."
- "Average finish", "100% is first place and 0% is last.", "Not enough finished seasons"
- "The players they have rostered most often, with early picks and trades counting for more."
- "Rostered in N league-seasons.", "leads, rostered in N of this manager's league-seasons."
- "No finished seasons yet"
- Admin: "The saved settings could not be read, so the form is not shown. Reload this page to try again.", "These settings were changed after this page was opened. Nothing was saved. Reload the page to see the current ones.", "Reload the page and try again."

To change with finding 1:
- "On The Clock's grade where a draft has one. Otherwise, how their picks compare with where those players usually go. 50 is about average."
- "Not enough finished drafts to grade"

# Owner questions

1. The manager report has a tile called Average draft grade. On The Clock only grades a draft when somebody opens it there, so most managers have none. The build filled the gap with a simpler score and mixed the two together under one name.
   Choices: (a) two tiles: On The Clock's grade where it exists, and a separately named score, such as Picks against ADP, that covers every draft; (b) only the new score, under its new name; (c) keep the mix.
   My pick: (a). Both figures are real, nothing is removed, and the same draft never carries two different grades.

2. In most leagues the teams that miss the playoffs play a toilet bowl. The report decides last place by season record and ignores the toilet bowl result, as Power Pulse does.
   Choices: keep it by record, or use the toilet bowl result in both places.
   My pick: keep it by record.
