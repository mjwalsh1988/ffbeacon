Batch M-Z10-3 (FAAB bid and lineup swap window)

Nothing committed. No migration, no database write, no database step.

Per issue

#149 built. components/league-lineups/slot-swap-dialog.tsx: deltaWords takes "point", so it says "up 2.6 points" and "down 1.0 point". Exported for the test.

#304 built. loadLeagueMoney (both reads) and loadLeagueValueContext (lib/faab/league-load.ts), loadAliveRosterIds and loadSeasonPoints (lib/faab/league-chopped.ts) now throw on a failed read. Both uncaught callers got a catch first: fetchLeagueFreeAgents (app/tools/faab/actions.ts) returns an error; the league Lineups page shows a panel instead of treating the league as not dynasty.

#66 built. New lib/faab/league-faab.calculation.test.ts runs the whole calculation: ordinary, defender, chopped, breakout with playoff weeks, injured starters, season over, waiver order, rostered player. It checks direction and order, not dollar amounts. The calculation was not split up.

#145 built. The playoff week weights are held in one variable and passed to the breakout rebuild. The test was checked to fail with the old line.

#146 built, the fuller fix. "Would start" is now the best lineup on each player's average projection over the weeks the source does not mark out, bye or unprojected, with our injury discounts off. Reserve-list players count, taxi players do not. A player with no such week left is judged by the manager's stored starting lineup. Used for the reader and for rivals.
Effect to check before release:
- The superflex quarterback emergency can now fire. In a superflex league, pricing a quarterback while one of your usual starting quarterbacks is OUT, DOUBTFUL or IR raises the walk-away to a floor of 70 to 90 percent of budget (not in chopped leagues, not when playoff odds are very low). It does not check how good the claimed quarterback is.
- A quarterback on the reserve list who still has projected weeks later keeps that emergency on every week until he returns.
- A starter lost for the season and already moved to the reserve list has no projected week and is not in the stored lineup, so he is not listed.

#148 notice built; no bid weight changed. New sentence, shown when the current week is at or past the playoff start:
"The fantasy regular season is over, so there are no playoff odds. This bid is priced on your lineup points for week N only."
("this team's" replaces "your" for a looked-up team.) The old schedule sentence still shows in other cases.

Proposed rule for the owner (not built):
1. A team still alive in the winners bracket: the current week counts 1. Each later playoff week counts by the chance of reaching it, taken as one half per game still to win before that week (next round 0.5, the one after 0.25), times the existing playoff week weight setting. Both weeks of a two-week round count the same.
2. A team that is eliminated or never qualified: later weeks stay at zero. In a redraft league add a notice: "Your team is out of the playoff race, so this claim cannot change your season. Spend nothing you would want to keep." and recommend no more than the league minimum. In dynasty and keeper leagues price only the dynasty value part.
3. If the bracket cannot be read, keep today's behavior.
This needs the stored winners bracket read in the bid path (lib/league-season/load.ts already reads it).

#147 built. A league that states a waiver type other than 2 is refused: "This league claims players by waiver order and has no FAAB bidding, so there is no bid to price." A missing type or a missing budget behaves as before. The league picker no longer shows "N FAAB left" for those leagues. Choice made: refuse in words (the proposed fix) rather than keep the points analysis without dollars. New helper leagueUsesWaiverOrder in lib/league-waivers/faab-budget.ts.

#212 built. calculateLeagueFaab has a skipRostered option used only by the all-leagues run; it returns right after team names load. The single-league view still prices a rostered player. The rosters read columns are unchanged.

#305 built. A failed leagues read throws (the action shows its existing general message). Each league is priced inside its own try; a failure gives one row: "We could not read this league just now. Try again in a moment." No extra general message when every league fails.

#303 built. A failed rankings read throws and is not cached. A failed values read serves the list without values for that request only. calculator-data.ts catches and sets playersFailed; both FAAB pages then show, in place of the player search: "We could not load the player list just now. Reload the page to try again."

Other new visitor-facing sentences:
- "Something went wrong reading that league. Try again."
- Lineups page panel: "Nothing to show", "We could not load this lineup", "Reading the league settings failed.", "Reload the page to try again."
- "<Player> is already rostered in this league." is returned internally and never displayed.

Checks
- vitest: lib/faab, components/league-lineups, lib/league-waivers, app/tools/faab, app/leagues: 61 files, 735 tests passed.
- eslint on changed files: no errors or warnings.
- tsc: no errors in these files. Errors elsewhere belong to other work in the tree (lib/manager-pulse tests, components/league-schedule/matchup-table.tsx at one point).
- Not checked in a browser or with a screen reader.

Note for the commit: app/tools/faab/actions.ts, league-panel.tsx and written-sections.tsx also carry changes from another builder (a staleNotice on the all-leagues run; written-sections). Those are not from this batch.

Noticed, not fixed
- In a chopped league, a bid on a defender loads substitutes with loadPlayers without defender positions, and the free agent list it ranks has no defenders, so the substitute count is always zero.
- loadTeamNames, loadPlayerValues, loadEliteValue, loadPulseRank, loadRecentPointsPerGame and loadTeamDepth still ignore read errors (generic team names or a missing signal, not a false statement about the league).
- A failed leagues read in runLeagueBid and fetchLeagueFreeAgents is reported as "That league did not finish syncing."

Review fixes (audit/fix/reports/review-M-Z10-3.md)

1. The superflex quarterback emergency now needs the claimed quarterback to start this week, to add at least 3 points a week (QB_EMERGENCY_MIN_POINTS in lib/faab/league-faab.ts), and a hurt starting quarterback other than him (compared by player id). Tests: 16 point quarterback still gets the floor; 0.9 a week, never starts, and self do not. The owner question on keeping the emergency at all (review A) is still open.
2. A hurt player with no projected week left competes on his average per game played this season, scored under the league's own rules (new loadSeasonAverages in lib/faab/league-load.ts; defenders through scoreActualLine and lib/idp, no stored points column). One paged read for the reader and the interested rivals; a failed read fails the bid. With no scored game, the stored lineup decides.
3. In a dynasty or keeper league the notice ends "for week N and his dynasty value." No bid changed. The playoff weight rule is not built.
4. Chopped defender substitutes now come from the unowned defender pool (lib/idp/free-agents.ts, at most 15 per position) and are loaded with defender positions. The count is null when it could not be made, and the chopped card says: "We could not count them, so the bid takes no discount for them." Real counts lower modeled competition, so bids on defenders in chopped leagues can drop.
5. A player projected this week is not listed as out unless he is doubtful.
6. Both panels word the status ("injured reserve"), in new lib/faab/panel-words.ts.
7. leagueUsesWaiverOrder moved below leagueUsesFaab, so the old comment is on the right function.
8. No change.
9. runLeagueBid and fetchLeagueFreeAgents say "Something went wrong reading that league. Try again." on a failed league read.
10. The announcement counts only leagues that were read and adds "N could not be read." MultiLeagueRow has a new unread flag.

Checks: vitest on lib/faab, components/faab, components/league-lineups, lib/league-waivers, app/tools/faab, app/leagues, lib/idp: 71 files, 827 tests passed. tsc clean. eslint clean on changed files. Not checked in a browser or with a screen reader.
