Review of batch M-Z06-2-1 (issues 108, 48, 107)

VERDICT: 108 and 107 are sound. 48 is built as its brief asks, but the count it now prints comes from a shared helper that is wrong for some real leagues. Settle finding 1 before the commit. High 0, medium 1, low 6.

FINDINGS

1. MEDIUM (issue 48). lib/chopped/league.ts:108 chopsPerWeek, used at lib/league-lineups/data.ts:606 and shown by components/league-lineups/cut-line-panel.tsx:51-54 and 82.
   The count is the league's busiest week so far, not what it cuts now. Until this batch the Lineups page always said one. It now says as a fact "The N lowest scores in the league go out" with N from that busiest week.
   Live rows, 2026 chopped leagues with at least one chop (634): 46 have a busiest week above 1. In 25 of those the most common week is one cut, and in 15 both of the two latest chop weeks were one cut. 6 leagues are given a count of 3 or more.
   Failure cases:
   - 1370163288544940032 (22 teams): two a week in weeks 1 to 4, one a week in weeks 5 to 14. An open week says the 2 lowest go out, compares against the 2nd lowest score, and gives a survival chance that is too low.
   - 1366074916494901248 (19 teams): two in week 1, one a week in weeks 2 to 11. Same result.
   - 1399223309203173376 (32 teams): two a week, with 4 recorded in weeks 6 and 11 and none in weeks 5 and 10. The page says the 4 lowest go out.
   So "one-cut leagues are unchanged" is true only for leagues that never had a bigger week.
   Power Pulse and FAAB already use the same helper, so the pages agree with each other. The simulation error there is older than this batch; the wrong sentence and the wrong Lineups figure are new.
   Fix: have chopsPerWeek return the most common count over the last three weeks that had a chop, and the latest week's count when no count repeats. By hand that gives 1, 1 and 2 for the three leagues above, keeps steady two-cut leagues at 2, and gives 2 for 1393986212498272256 (one a week, then two). The existing cases in league.test.ts still hold. Add the three shapes above as tests.
   Coordinator to decide: this also moves Power Pulse odds and FAAB bids in those leagues, needs the Power Pulse stored results to rebuild, and WAVE4-COMMON says not to change bid figures outside a brief about them. Do not fix only the Lineups page, or it disagrees with Power Pulse again, which was the original complaint. If the helper is left for a later change, the panel should not state a number for an open week.

2. LOW (issue 48). components/league-lineups/cut-line-panel.tsx:82. "2nd lowest score, {team}" is the second lowest among the OTHER teams. Reader 50, others 40, 60 and 70, two cuts: the panel says "2nd lowest score, C 60", but the reader holds the 2nd lowest score. It is wrong for exactly the teams in danger. The one-cut label had the same flaw before. Fix: label it "Score to beat, {team}" when more than one goes out.

3. LOW (issue 48). lib/power-pulse/engine.ts:1254 and 1260. Two member-facing Power Pulse lines still say "chance of being the lowest score in the league" beside a chance that is really of being chopped. The batch corrected the same words in projected-champion.tsx:127 and missed these. Fix: "A {x}% chance of being chopped this week." These lines are built in the engine, so check whether they are stored and need the Power Pulse version bumped.

4. LOW (issue 107). app/api/og/blueprint/[league_id]/[roster_id]/card.tsx:172-197. The share picture draws the stored row without checking its model version. A keeper row stored before this change still draws a Draft capital section with "This roster holds no future picks." until the page is next opened. One such row exists (2026, version 6). Fix: apply gradesDraftCapital(view.header.leagueKind) where the card reads capital.

5. LOW (issue 107). components/membership/locked-game-plan.tsx:60. The comment still says "Dynasty and keeper leagues also cover picks and age." The locked page also drops the whole sentence for keeper leagues, including its true half about age (AgeChart is drawn for every league kind). Nothing false is shown. Fix the comment; the sentence is optional.

6. LOW (issue 108). components/bottom-sheet.tsx:180. The fallback runs only when focus did not return to the opener. Safari on iPhone does not focus a button on tap, so the stored opener can be body; body stays active, the test is false and focus stays on body. The page is unlocked either way. This is from reading, not from a device. The team sheet avoids it by using the team link's ref. Fix, if wanted: let callers pass a return ref, as the row does.

7. LOW, tests. Nothing covers a tie at the line in a two-cut week, the panel's two-cut wording, or focusNearest (the builder says so for the last one). Add the first two.

CONFIRMED

108
- Both sheets listen for the width change, close, and restore body overflow. Listeners are removed on close. The breakpoint comes from hideAboveClass, and every current caller uses md, lg or xl.
- The team sheet sends focus to the team link, which is visible from 768 px.
- The two batches in bottom-sheet.tsx do not interfere. M-Z02-2-1 reads onClose through a ref and keys the focus effect on open; this batch's width effect uses that same ref and depends on it, so an inline onClose does not re-subscribe. Both test files pass together. If the file is split across two commits, M-Z02-2-1's part goes first.

48
- The count is not hardcoded. Sleeper publishes no setting for it (league.ts header), so it is read from the eliminations recorded on the league's rosters. Finding 1 is about how.
- Leagues that have only ever cut one a week get the same lowest team, margin and simulation as before, with the same wording on the Lineups page. Power Pulse wording changed for all chopped leagues, as the brief asked.
- A settled week uses the number really recorded that week. The count never leaves fewer than one survivor.
- Ties: the simulation breaks them on season points for each cut. An exact tie shows a margin of 0 and does not name the tiebreak, as before.
- A failed read of the week's scores throws (data.ts:389), so it is not a 0. A null points value would become 0 at data.ts:614, which is older code; 0 of 196,830 stored chopped rows are null.
- FAAB commit e22db31b changed only the player value read and the cut list in data.ts. This batch adds one argument to buildCutLineWeek. They do not overlap, and FAAB reads the same league.choppedPerWeek.

107
- The version is in the fingerprint, and isFresh, the frozen-season path and the call-to-action figure each check it. All stored plans rebuild on next view; if a rebuild is refused or fails, the old plan is shown with its "As of" line, as before.
- The overall grade leaves the missing part out of both the sum and the weight, so it is re-normalized and not counted as zero. The one stored keeper plan had no pick grade, so its overall does not move because of this.
- A rebuilt keeper plan stores no capital, so the paid page, the member's own version and the share picture agree. The picks priority does not fire.
- Keeper is Sleeper settings.type 1. Live rows: 75 keeper leagues in 2026. Checked 1312065266934349824 (type 1, 12 keepers, 261 stored picks) and 1385355613856370688 (type 1, 2 keepers, 250 picks): they do hold picks, so the old sentence was false. max_keepers is set on every league of every type, so it is right not to use it.
- The updated tests assert the approved behavior and were not weakened.

WHAT A MEMBER NOW SEES IN A KEEPER LEAGUE
- Draft capital row in the grades: "Not scored", with the reason "Not scored in keeper leagues."
- The Draft capital section is gone and later sections renumber.
- The locked page no longer shows "In this league it also covers your draft picks and the age of your roster by position."

CHECKS
- npx tsc --noEmit -p . : no errors.
- vitest on both sheet tests, lib/chopped, lib/league-blueprint, lib/league-lineups, components/membership, game-plan and og/blueprint: 65 files, 716 tests pass.
- Database: SELECT only.

NOT CHECKED
- No browser, phone rotation or screen reader.
- npm run verify:idp-invariant was not run; it is due because the lineups loader changed.
