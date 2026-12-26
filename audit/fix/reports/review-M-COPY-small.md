# Review: batch M-COPY-small (#174-178, #189-192)

Read-only review. Ran vitest on player-profile, trade-ideas, manager-pulse, power-pulse, breakdown, league-emphasis, on-the-clock, would-you-rather and who-should-i-start: 56 files, 571 tests passed. eslint on the changed files: clean. Not checked in a browser.

## Verdicts

- #174: safe to ship as built.
- #175: safe to ship as built (test gap, finding 5).
- #176: safe to ship as built.
- #177: safe to ship as built.
- #178: safe to ship as built.
- #189: not safe until finding 1 is fixed. Findings 2, 3 and 4 also apply.
- #190: safe to ship as built.
- #191: safe to ship as built (finding 6 is an optional wording improvement).
- #192: safe to ship as built.

## Findings

1. #189, blocking. lib/manager-pulse/sample.ts:259 (not in the change). The guest sample report renders through the same ResultsSection, with avgFinishPercentile { all: 0.58, dynasty: 0.62, redraft: 0.53 }. Under the new label those figures are impossible: first or second place in the sample's 10 and 12 team leagues is 89% to 100%, and the redraft side has 0 championships and 0 runner-up finishes, so there is nothing to average. Every guest sees the contradiction.
   Replace with: `avgFinishPercentile: { all: 0.97, dynasty: 0.97, redraft: null },`
   (Two titles and one second place in 12 team leagues: (1 + 1 + 10/11) / 3 = 0.97. Redraft is under the three-season floor.) Add a comment that #58 must restore whole-history figures. Alternative: land #58 in the same commit and use the plain label "Average finish (100% is first place)", in which case the sample stays as it is.

2. #189, should fix. components/manager-pulse/results-section.tsx:95. The emptyReason "Not enough settled seasons" is wrong for this row now. A manager with ten settled seasons and fewer than three top-two finishes hears it. Replace on this row only with: "Fewer than three first or second place seasons" is exact at the default, but the floor is an admin setting, so use: `emptyReason="Not enough first or second place seasons"`.

3. #189, minor. components/manager-pulse/results-section.tsx:93. The label is true (lib/manager-pulse/load.ts:401-403 sets finish only for champion and runner-up; results.ts averages only those). It is long for a text-xs row in a three-column grid, and by ear "first and second place seasons only (100% is first place)" runs the scope and the scale together. The row already has a sub line, which sits inside the dt, so the scope is still part of the label a listener hears:
   label: "Average finish (100% is first place)"
   sub: "Only counts seasons that ended in first or second place."
   Update results-section.test.tsx to match. When #58 lands, only the sub is deleted.

4. #189, minor. components/manager-pulse/results-section.tsx:12-14, file header comment. It says a high points against number is bad luck. The scale is flipped in computeRankPercentile, so high means fewest points against. Replace with: "Points against is the OPPONENTS' scoring, flipped so 100% is the fewest in the league. The label gives the scale and the sub line says the manager does not control it."

5. #175, minor. components/player-profile/stats-tab.tsx:342 and 358. "Games played" and "PPR points per game" have no test; the new test covers the game log only. game-log-table.test.tsx also checks that names exist somewhere, not that each sits on its own label, so swapped names would pass. Recommend asserting label and name pairs from statColumns (for example WR: Tgt/Targets, Rec/Receptions, Rec Yd/Receiving yards, Rec TD/Receiving touchdowns, Rush Yd/Rushing yards).

6. #191, minor. components/power-pulse/pulse-rankings-table.tsx:147-150. "Up or down shows how far the value rank differs" is true and is the verifier's wording, but it gives no direction. The figure is value rank minus Power Pulse rank (lib/league-power-pulse-data.ts:354), so "5th, up 3" means Power Pulse ranks the team 3 places better; a listener could take it as a rise in value. Optional replacement for the last sentence: "Up means Power Pulse ranks the team better than its {value or leverage} rank does. Down means worse." The test at pulse-rankings-table.test.tsx would change with it.

7. #177 and #189, minor. metrics.test.ts and results-section.test.tsx only restate strings. The first is titled "whichever source the reader chose" but never varies a source; retitle it "the value row is named Market value". For #189 the direction itself is already proven in results.test.ts, so the string test is acceptable.

## Questions asked

- #189 label: true, understandable, too long. See finding 3.
- #191 "leverage": correct. It is the lower-case form of the column heading "Leverage rank", which the page shows whenever winsFirst is true, and audit/DECISIONS.txt:206 (#1438, Skip) says to keep the name. The word is a product term here, not the banned verb.
- #177 "he": matches the house style. Neighboring help text in the same file uses he, his and him (Health, Beat Rate, Availability, Week-to-Week Consistency, Points Added, Weeks He Starts). It is also the brief's After text.
- Screen readers: the aria-label on th matches the existing defender Th helper, visible labels are unchanged, and no figure or heading is drawn twice.

## Checked and found nothing wrong

- #174: the boards' movement columns are 30-day. Only the wrong words changed, as the owner asked.
- #176: true for every cause in evaluate.ts:718-737. The specific cause still prints in trade-outcome.tsx:440. The chopped tile is left out only on the other team's side; the reader's own side shows survival odds.
- #177: the summary sentences lower-case the label, so they now read "driven by market value". No old name is left in this tool.
- #178: no "Pure Value" or "Roster Need" card label remains. The contender and rebuild titles still override the first card. No test exists for this component, so none is missing beside neighbors.
- #190: teams follow pulseRank, which is the rank of the Power Pulse composite. Only this table prints the hint.
- #192: true, and consistent with the games pages. The false claims are gone.
