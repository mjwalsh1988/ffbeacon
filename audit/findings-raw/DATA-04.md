Covered: cached power rankings, Power Pulse, Positional WAR and Manager Ledger rows for two leagues (881ea6aa-e865-4e62-9918-2a98974db499, a 10 team redraft PPR superflex league, and 3f948dc1-17d8-4097-bd6b-904cf1100dbe, a 12 team dynasty PPR superflex TE premium league), compared with the stored rosters, matchups and transactions, then the same checks as counts across every stored league, on 2026-12-24, with read-only queries and a code trace.

### DATA-04-01
- Category: Data accuracy
- Severity: High
- Title: Leagues nobody opened for a few weeks permanently lose the scores of the weeks in between
- What is wrong: When a league goes unopened for more than about three weeks, the scores of the older weeks it missed are never collected afterward. Those weeks stay stored as 0 points and unfinished. The Decisions page then grades managers on only part of the season: one checked league shows its managers on 8 weeks when 15 were played, so a 12-3 team is recorded as 7-1. The points rank, wins left behind, lineup percentage, waiver, trade and draft figures are all built on the same partial season, and nothing tells the visitor weeks are missing.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\league-matchups.ts:152-158 (weeksToFetch, with SETTLE_LOOKBACK_WEEKS at line 65); results read at lib\manager-ledger\load.ts:167-175. Seen on /leagues/[league_id]/decisions. Other readers that accept only finished weeks: lib\league-leaderboards\load.ts:201, lib\league-season\load.ts:170, lib\league-lineups\season-data.ts:209, lib\power-pulse\load.ts:1071-1077.
- Evidence: weeksToFetch chases an unfinished past week only if our stored copy already has points, or if it is within 3 weeks of the current one. The comment calls a week with no stored points "a week that was never played", but a week stored in advance as a future week also has no points. League 881ea6aa was synced on 2026-09-30 and next on 2026-12-13. Weeks 1 to 3 and 11 to 15 are final; weeks 4 to 10 are still 0 points, not final, last written 2026-09-08 or 2026-09-30. Its ledger, computed 2026-12-24, has 8 graded weeks, and all 10 teams' ledger records differ from their stored Sleeper records (15 games each). Across 2026 leagues, ignoring weeks before a league's own start week: 159 leagues have such gaps, 572 missing weeks, up to 14 in one league. 94 of them are head-to-head leagues with no median game, and in all 94 the Sleeper record holds more games than we have finished weeks, which proves the weeks were played. 48 of those 94 have a stored ledger. 36 of the 159 were synced after December 20 and were still not repaired. In addition, 1,252 in-season leagues have not been synced since December 1, and those with older unplayed weeks on file will hit the same gap when next opened.
- How checked: read-only query, plus code trace
- Proposed fix: Pass the league's own last scored week (leagues.metadata.settings.last_scored_leg, already used by matchupSlateIsSettled in the same file) into weeksToFetch, and also fetch any unfinished past week at or before it that has no stored points. Keep the 3 week limit only when that value is missing. Affected leagues then repair themselves on the next view that recomputes Power Pulse. The league refresh button already refetches every week (app\api\leagues\[league_id]\refresh\route.ts:135), so it is a workaround today.
- What the fix could break: One heavier sync per affected league, up to about 14 extra Sleeper requests, drawn from the shared call budget. A week that Sleeper itself reports as scoreless would be requested on every sync unless it is bounded, so weeks before the league's start_week should be excluded. The test at lib\league-matchups.test.ts:105 describes the current rule for abandoned leagues and must still hold when no last scored week is known.
- Needs database change: no
- Effort: small
- Confidence: high, the stored rows, the rule in the code and the game counts all agree

### DATA-04-02
- Category: Data accuracy
- Severity: Medium
- Title: Positional WAR can label a preseason projection as the "Final result"
- What is wrong: After the regular season the site keeps the last Positional WAR curve it calculated and labels it "Final result", with the note that the regular season is over so this is the last result. If nobody opened that part of the league late in the season, the kept curve is whatever was calculated months earlier. In one checked league it is a September 9 projection for weeks 1 to 15, made before the first full week, presented as the final outcome. A reader would take it as how the season turned out.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\league-war\summary.ts:191-198 and components\league-war\positional-war-panel.tsx:310-315; kept on purpose at lib\league-positional-war.ts:730-748. The age check is switched off for this state at lib\league-positional-war-data.ts:230-232. URL: /leagues/[league_id] and the league's Positional WAR view.
- Evidence: League 881ea6aa has 6 position rows generated 2026-09-09, model version war-4 (rows written since late September are war-5), from_week 1, through_week 15, and a "settled" status. Across all leagues, 8 settled leagues hold a war-4 curve from September, 5 of them starting at week 1. Another 110 leagues in their postseason hold curves starting anywhere from week 6 to week 14 and still have the "ok" status; they take the "Final result" label the next time the section is opened. The comparison league 3f948dc1 keeps a curve for week 14 alone, so two "final" results cover 15 weeks and 1 week and their WAR numbers cannot be compared (best running back 1.6 against 0.166).
- How checked: read-only query, plus code trace
- Proposed fix: Change the wording only. Say when the curve was calculated and that it is a projection, for example "Last projection, weeks 1 to 15, calculated September 9", and reserve "Final" for nothing in this model, since it never uses played results.
- What the fix could break: Very little. Tests that assert the "Final result" heading text would need the new wording.
- Needs database change: no
- Effort: small
- Confidence: high on the stored rows and the label code; the rendered page was not opened

### DATA-04-03
- Category: Data accuracy
- Severity: Low
- Title: The first view of the Decisions page after a sync can miss the newest waiver moves
- What is wrong: Opening the Decisions page starts two jobs at the same time: one collects new transactions from Sleeper, the other grades managers from the transactions already stored. When the grading reads first, the page shows waiver counts that are out of date, while the new moves are saved a moment too late to be used. The next view corrects it, but a visitor who opens the page once, or a share image made from that copy, gets the short count.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\app\leagues\[league_id]\decisions\page.tsx:260-280 (LedgerSection and DerivedWork are sibling boundaries), with the grading at line 348 and the sync at line 299. URL: /leagues/[league_id]/decisions
- Evidence: In league 404ebcc2-09f5-4561-b6b5-ebdb4de378b5, 31 transaction rows were saved within the 5 seconds before the ledger was stamped (the last at 05:28:40.48, the ledger at 05:28:40.71 on 2026-12-23). The cached waiver counts are lower than the stored transactions for 6 of 10 teams (for example 56 against 63, and 44 against 48). Of 11 non-chopped 2026 ledgers computed since December 20, this is the only one with a waiver mismatch.
- How checked: read-only query, plus code trace
- Proposed fix: When the league was just resynced (pulseCached is false), have LedgerSection wait for the shared derived pass before calling refreshManagerLedger. The existing in-process sharing in pulseLeagueDerived should let both sections wait on one run. Leave the order as it is on a warm view.
- What the fix could break: The first cold view of the page would wait longer for the ledger, since it would sit behind the Sleeper sync. The page shell would still appear at once.
- Needs database change: no
- Effort: small
- Confidence: high that the counts were short; medium that request timing is the only cause, since it is inferred from timestamps

### DATA-04-04
- Category: Microcopy
- Severity: Low
- Title: "It covers weeks 1 to 15" is shown even when weeks in the middle are missing
- What is wrong: The explanation at the bottom of the Decisions page builds its week range from the first and last graded week only. In a league with missing weeks it claims full coverage, while the top of the same page counts fewer finished weeks. This hides the gap described in DATA-04-01 from the only place a reader would check.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\manager-ledger\how-it-works.tsx:20-25 and line 40. URL: /leagues/[league_id]/decisions
- Evidence: League 881ea6aa has graded weeks 1, 2, 3, 11, 12, 13, 14 and 15, so this code prints "weeks 1 to 15" while the page's headline count is 8. 48 stored 2026 ledgers and 2 from 2024 have a gap of this kind.
- How checked: read-only query, plus code trace
- Proposed fix: Print the range only when the weeks run without a break. Otherwise list the runs, for example "weeks 1 to 3 and 11 to 15".
- What the fix could break: Nothing beyond the sentence itself.
- Needs database change: no
- Effort: small
- Confidence: high, the text follows directly from the stored list of weeks

### DATA-04-05
- Category: Data accuracy
- Severity: Low
- Title: Power Pulse can store an all-zero ranking for a league it cannot score
- What is wrong: Power Pulse skips leagues with no schedule, no rosters or no projections, but it has no check for the case where every team comes out at zero projected points. One league that starts only defensive players has a stored ranking in which every team is projected for 0 points. That is an arbitrary order that looks like an answer, which the project's own rules say must not be stored.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\league-power-pulse.ts:888-900 (only an empty team list is refused before the save)
- Evidence: League 931589a1-4ed2-49bc-88e6-4bdf1f34faaa has 12 rows generated 2026-09-13 (model pp-6) with a highest expected_points_per_week of 0. It is the only 2026 league with no offensive starting slot, and the only one with an all-zero result. Scoring for defensive players has since been switched on, so this league should score properly when it is next opened; the missing check matters if that switch is ever turned off or a league uses only unsupported slots.
- How checked: read-only query, plus code trace
- Proposed fix: After computePowerPulse, if every team's expected points per week is 0, clear the league's rows and return a skip reason such as "no scorable starting slots", next to the existing "no teams scored" return.
- What the fix could break: A league that legitimately has no projected points left would show the empty state in place of zeros, which is the intended behavior. The new reason has to be added to the skipped or settled list so the retry timing is right.
- Needs database change: no
- Effort: small
- Confidence: high on the stored rows and the missing check; medium on the cause of the September result, which was computed by an older model version

Checks that passed
- Power rankings, both leagues: every cached total equals starters plus bench plus picks, ranks are unique, and every cached player is still on that roster (140 of 140 and 339 of 339 for each source). Rows are newer than the last recorded roster change.
- Power Pulse, both leagues: projected wins and losses equal the stored final regular season record for all 22 teams, and title odds sum to 1. Across all stored leagues no head-to-head league's title odds sum fell outside 0.97 to 1.03, and no cached league lacks a published schedule.
- Manager Ledger, league 3f948dc1: records match the matchup rows and the Sleeper record for all 12 teams, points match the 15 final weeks, and trade counts match for all 12. One waiver count is one lower than now because that claim was saved after the ledger was computed. Across the 11 non-chopped 2026 ledgers computed since December 20, only 881ea6aa had records that differ from Sleeper.
- No stored ledger has zero graded weeks, and none belongs to a league with no finished week.
- Format: 881ea6aa resolves to redraft PPR superflex and 3f948dc1 to dynasty PPR TE premium superflex, and the cached boards match, including the no TE premium fallback for the two sources without that board. Across 1,753 leagues with rankings, no dynasty league is priced on a redraft board. The 210 leagues whose FF Beacon board is not their ideal one are all half PPR or standard one quarterback leagues, a board FF Beacon does not publish, and they use the closest one as designed.

Not checked
- Whether the scores Sleeper holds for the missing weeks are correct. Sleeper was not contacted; the games are proven only by the stored win and loss records.
- 881ea6aa has no stored transactions for 2026. Whether its managers truly made none could not be confirmed without Sleeper, so its waiver and trade counts were checked only against an empty table.
- The simulation figures (playoff and title odds), component scores and WAR curve values were not recalculated, only checked for internal consistency.
- Lineup efficiency, best lineup points and draft baselines were not recalculated player by player.
- One chopped league (5695011a-f386-46b9-8ae4-5a423a55304a) still holds pre-chopped-model rows from 2026-09-28. The code removes them on its next recompute; whether any page can show them before then was not traced.
- No page was opened, so the wording quoted above comes from the code.
