Batch M-Z06-2-1: issues 108, 48, 107

108 - built
- components/power-rankings-row.tsx: while the team sheet is open it watches (min-width: 768px) and closes on a match, which releases the scroll lock and focus trap. Focus goes to the visible team link.
- components/bottom-sheet.tsx: same watch, with the width read from hideAboveClass (md, lg, xl and so on). If the opener is hidden at that width, focus goes to the nearest control that takes it.
- Shared file: another builder (bottom-sheet.tsx is in batch M-Z02-2-1) was editing it at the same time (onClose read through a ref, a header comment, components/bottom-sheet.test.tsx). Both changes are in the file and both tests pass. Commit this file with care: it holds two issues.
- Test: components/sheet-rotation.test.tsx (row sheet, md and xl bottom sheets).
- Not tested: the focus fallback in BottomSheet (the fake DOM cannot hide a control). Not checked in a browser or with a screen reader.

48 - built
- lib/chopped/cut-line.ts takes choppedPerWeek and passes it to the simulation. lib/league-lineups/data.ts passes league.choppedPerWeek (already loaded, no new read). lib/power-pulse/load.ts needed no change.
- Lowest score and margin decision: when N teams go out, the figure shown is the Nth lowest score among the others, so a positive margin means safe. A settled week uses the number the league really chopped that week. The count never leaves fewer than one survivor. One-cut leagues are unchanged.
- components/league-lineups/cut-line-panel.tsx, new text in leagues with more than one cut: "The 2 lowest scores in the league go out, whoever they played." and "2nd lowest score, {team}".
- Reworded Power Pulse text:
  - "Teams are chopped as the season goes, so there is no bracket."
  - "{runs} simulated seasons of chops on the teams still in."
  - "A {x}% chance of being chopped this week, and it survives {n} more weeks on average."
  - "Ordered by the chance of being the last team standing. A chopped league has no cut line and no bracket."
  - "... There are no playoffs in a chopped league: the lowest scorers are eliminated week by week. ..." (table caption)
  - "No playoffs here: the lowest scorers in the league go out week by week, and the order above is the chance of being the one left."
  - "This league eliminates its lowest scorers week by week, so the pairings Sleeper shows decide nothing and no bracket is simulated. ..."
- Tests: lib/chopped/cut-line.test.ts, three new cases.
- Lineups loader changed (lib/league-lineups/data.ts): run npm run verify:idp-invariant.

107 - built
- gradesDraftCapital is dynasty only (lib/league-blueprint/grades.ts). app/leagues/[league_id]/game-plan/page.tsx uses it for the locked page, the loading skeleton and the capital section. BLUEPRINT_MODEL_VERSION 8 to 9, so stored plans rebuild on next view. Comments updated in types.ts, league-kind.ts, capital.ts, capital-panel.tsx, body-skeleton.tsx and the share card.
- Owner should be told: keeper Game Plans no longer have a Draft capital section. The grade reads "Not scored in keeper leagues." and the locked page drops its draft line for keeper leagues.
- Tests: build.test.ts and grades.test.ts pinned keeper as graded; updated to the approved behavior.

Checks
- npx tsc --noEmit -p . : no errors at the last run.
- eslint on changed files: clean.
- vitest, related folders: 112 files, 1196 tests pass.

DATABASE STEP: none. DASHBOARD STEP: none.

Noticed, not fixed
- One-cut wording elsewhere: components/cockpit/week-summary.tsx, components/league-schedule (schedule-empty.tsx, team-season.tsx), the matchup page, the league matchups and Game Plan chopped notes ("lowest score each week is cut"), the FAAB form help. These are outside this batch.
- Other overlays also lock body scroll (app-mobile-nav, site-search, side-panel, signal-guide panel, slide-up-dialog, confirm-dialog); not checked for the same rotation problem.

Review fixes

1. Medium (48): chopsPerWeek (lib/chopped/league.ts) is now the most common count over the last three weeks that had a chop, a tie going to the more recent week; 1 before anyone has gone. A week with nothing recorded is not a chop week.
- Callers checked, all want the normal week now. lib/power-pulse/load.ts loadLeague is the only caller; its choppedPerWeek feeds the Power Pulse simulation and final week (engine.ts), the weeks-left test (league-power-pulse.ts), FAAB final week and bids (league-faab.ts, league-chopped.ts), the Lineups cut line (league-lineups/data.ts) and scripts/verify-idp-invariant.ts. A settled Lineups week still uses the number really recorded that week.
- Figures that move: chop chance, last-standing chance, expected weeks alive and the Pulse figures built on them, the chopped final week, FAAB suggested bids, and the Lineups score to beat, margin and survival chance.
- Read-only count, 2026 chopped leagues with at least one chop: 634. 46 ever cut more than one in a week. 23 of them change: 17 go from 2 to 1, 4 from 3 to 1, 2 from 4 to 2. The other 23 stay at 2.
- Cache: the chopped count is now part of leagueResultFingerprint (lib/league-power-pulse.ts), for chopped leagues only, so stored Power Pulse rows of every chopped league rescore on next view and ordinary leagues are untouched. No model version number changed. FAAB and Lineups figures are computed on demand.
- lib/league-power-pulse.ts also holds another builder's live-game freshness change. Only the fingerprint lines, their comment and their test are this batch's.

2. Lineups label when more than one goes out: "Score to beat, {team}" (was "2nd lowest score, {team}"). The helper stays "The {n} lowest scores in the league go out, whoever they played."
3. The share picture and its description of a stored keeper plan now drop Draft capital (app/api/og/blueprint card.tsx). No new sentence.
4. Comment fixed in components/membership/locked-game-plan.tsx. No visible change.
5. iPhone focus: BottomSheet remembers the last control tapped and uses it, or the nearest control that takes focus, when a wider screen closes the sheet. Only this batch's lines in bottom-sheet.tsx changed.
6. Tests added: chop count shapes (league.test.ts), tie at the line (cut-line.test.ts), panel wording (cut-line-panel.test.tsx), focus fallback for a focused and a tapped opener (sheet-rotation.test.tsx), fingerprint (league-power-pulse.test.ts).

Left for the engine batch (lib/power-pulse/engine.ts, not touched)
- Near line 1245: "A {x}% chance of being chopped this week."
- Near line 1251: "A {x}% chance of being chopped this week."
- Doc comment near line 203: "Chopped only: chance of being chopped this week."
- These driver lines are stored with the Power Pulse rows, so ship them with or before the rescore above, or bump the model version.

Checks: 113 related test files, 1396 tests pass; tsc and eslint clean at the last run. No DATABASE STEP or DASHBOARD STEP. Run npm run verify:idp-invariant.

Second review fixes

1. chopsPerWeek is now the smaller of the most common count over the last three chop weeks and the latest chop week's count, so two, two, one gives 1. Against the old busiest-week rule, 24 of 634 chopped leagues with a chop now change (was 23 under the first fix): 18 from 2 to 1, 4 from 3 to 1, 2 from 4 to 2. 22 stay at 2. Test added; the gap test's data was adjusted to the new rule.

2. A settled week compares against a line only when the recorded teams really hold the lowest scores. Otherwise (and when none is recorded and the reader would show as surviving below the line) there is no score to beat, lowest score or margin, only "Your score", the result, and one of these sentences:
- "Team that went out this week: {name}."
- "Teams that went out this week: {name}, {name} and {name}."
- "No team is recorded as going out this week yet."
New field wentOut in lib/chopped/cut-line.ts. Tests added in cut-line.test.ts and cut-line-panel.test.tsx.

3. The two lines in lib/power-pulse/engine.ts stay with the engine builder. Not touched.

4. Accepted: a league that alternates its count by design is guessed wrong in its bigger weeks. Stored data cannot tell, so nothing changed.

Checks: 78 related test files, 1092 tests pass; tsc and eslint clean. Database: SELECT only. Not checked in a browser. npm run verify:idp-invariant still due.

Closing review finding 3

A settled week with no elimination on record no longer says "Survived" (lib/chopped/cut-line.ts gives no survival result). The result reads "Cut not recorded yet" (it replaces "Not settled"), for teams above and below the line. Tests added in cut-line.test.ts and cut-line-panel.test.tsx. Checks: 235 related tests pass; tsc and eslint clean.
