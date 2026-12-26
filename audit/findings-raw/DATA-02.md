Covered: weekly stat rows, season totals and per-game averages, positional finishes, IDP season rows and idp123 finishes, games played, bye and missed weeks, read from the profile and Season Pulse code and checked against production with read-only queries. All regular seasons 2020 to 2026 (through week 15) were recomputed in full for PPR finishes, IDP finishes and IDP season rows. In a spot check of 32 named 2026 players across QB, RB, WR, TE, K and DEF, every stored total matched the sum of the weekly rows.

What was correct: stored PPR finishes and totals matched a recomputed ranking for every player and season (0 differences). Stored IDP finishes matched the rule as written in the rebuild function (0 differences), and no stored offensive points column is used for a defender. The points columns matched the original Sleeper object on every 2025 and 2026 row. There are no duplicate player-weeks. The profile Statistics tab counts a scoreless game as a game and as zero, as it should.

### DATA-02-01
- Category: Data accuracy
- Severity: High
- Title: The leaders board drops games where a player scored nothing, so points per game are too high
- What is wrong: When a player plays but scores no fantasy points, the source leaves his points blank. The season leaders board treats that blank as "did not play" and skips the game. His games count is too low, his points per game is too high, his worst week is wrong, and a player with only scoreless games is missing altogether. The player's own profile counts the game correctly, so the two pages disagree.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\season-pulse\board.ts:105 and :177; the rows come from lib\season-pulse\load.ts:109 (gp above 0) and :130-132. Pages: /season/leaders, /season, and the per-game figures on /season/stats. Correct counterpart: components\player-profile\stat-shaping.tsx:516-528.
- Evidence: 2026 weeks 1 to 15, PPR. Of 728 players with a game played, 449 have at least one played game with blank points: 355 get a wrong games count and per-game figure, and 94 are missing from the board. Examples (games and points per game, correct then board logic): Lamar Jackson 5 games 16.02, board 4 games 20.02; Tampa Bay defense 14 games 8.64, board 12 games 10.08; Jonah Coleman 10 games 15.84, board 9 games 17.60; Juwan Johnson 13 games 8.42, board 11 games 9.95. The number one defense, Minnesota, is 10.29 against 11.08. The rows already pass the gp above 0 filter, so a blank here is always a played game. Season totals and total-points ranks of listed players are not changed by this.
- How checked: read-only query, plus code trace. The live page could not be read (see Not checked).
- Proposed fix: In readWeekRows (load.ts:130-132), store a blank points column as 0, because every row there has gp above 0. Add a board test for a played game with blank points, and change the cache key names so old cached weeks are not reused.
- What the fix could break: Many per-game figures and per-game ranks will move down on the day it ships, and about 94 players with zero points will join the bottom of the board. board.test.ts:98 expects a blank to stay blank inside pointsFor, so fix it in the loader and leave that function alone. A tight end premium is unaffected.
- Needs database change: no
- Effort: small
- Confidence: high, the code path is short and the query reproduces it across the season

### DATA-02-02
- Category: Data accuracy
- Severity: High
- Title: 2025 defender seasons and finishes leave out most of week 18
- What is wrong: Defender totals count only games that have a defensive snap count. For week 18 of 2025 the snap counts are missing for most teams, so those games were thrown away even though the tackles and sacks are stored. Last season's defender totals, games, points per game and positional finishes are wrong for hundreds of players, and the IDP rankings show those finishes.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\idp\seasons.ts:76-77; lib\calculate-idp-seasons.ts:54; the database function rebuild_positional_finishes (condition "ps.def_snp is not null"); shown by lib\player-profile\defender.ts:232-243 and lib\idp\rankings.ts:208-237. Pages: /players/[slug] for defenders, /rankings/idp.
- Evidence: Week 18 of 2025 has 73 rows with defensive snaps, against 523 to 629 in every other 2025 week, and 487 rows with tackles but no snap count (16 to 37 in other weeks). The snap keys are also absent from the stored Sleeper object in the rows inspected. Counting that week under Sleeper default IDP scoring, 488 defenders regain points: 1,523 points for DB, 1,653 for DL and 859 for LB, up to 49 for one player. The rank changes for 22 of the 24 defensive backs in the stored top 24, 18 of 24 linemen and 18 of 25 linebackers. 8 players are wrongly outside a top 24. Myles Garrett and Aidan Hutchinson both show 16 games with a recorded week 18 sack left out.
- How checked: read-only query
- Proposed fix: First see whether Sleeper now publishes the week 18 snap counts, and if so re-import that one week and rebuild 2025. If not, count a defender's game when gp is above 0 and the row has either a defensive snap count or any IDP stat, in both the season builder and the finish function. Add a check to the stats sync that warns when a completed week has far fewer snap rows than usual.
- What the fix could break: Changing the rule also adds roughly 43 to 80 special-teams-only games a season in other years, so small totals and ranks move in every season. The two places must change together or the games count and the finish will disagree. seasons.test.ts:38 covers the current rule. A re-import alone is safer because no rule changes.
- Needs database change: yes
- Effort: medium
- Confidence: high, the gap is limited to one week and the effect was recomputed; whether Sleeper can still supply the counts is unknown

### DATA-02-03
- Category: Data accuracy
- Severity: High
- Title: The projection report card leaves out games where the player scored nothing, so projections look better than they are
- What is wrong: The report that tells readers how often players beat their projection skips every played game with blank points. Those are exactly the games where the projection missed on the high side. The beat rate is therefore inflated, and players who scored zero after a real projection cannot appear in the letdowns list.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\season-pulse\week-report.ts:144-145 (weekly performances) and gradeWeeks in the same file ("if (actual === null) continue"). Pages: /season and /season/[week].
- Evidence: 2026 weeks 1 to 15, PPR, Sleeper projections above zero, games with gp above 0. True graded games 6,351, graded by this logic 4,794. Beat rate 38.2 percent true against 50.7 percent by this logic. By position: TE 32.8 against 55.9, WR 37.8 against 52.9, RB 35.4 against 45.9, QB 47.3 against 47.5. Average lean 0.08 points against 0.67. 7 skipped QB, WR and TE games had a projection of 12 or more, the size the letdowns list requires.
- How checked: read-only query, plus code trace
- Proposed fix: The one-line loader fix in DATA-02-01 also fixes this. Add a test that a played game with blank points is graded as zero.
- What the fix could break: The published beat rate will drop noticeably, which readers may notice. The average miss will also fall (4.52 to 3.84), because many of the added games were small projections. Check any page wording that quotes the current rate.
- Needs database change: no
- Effort: small
- Confidence: high on the logic and direction; medium on the exact displayed figures, because the page uses whichever projection engine is active and the query used Sleeper's

### DATA-02-04
- Category: Data accuracy
- Severity: Medium
- Title: Targets, carries and snap share leave out scoreless games
- What is wrong: Because scoreless games are skipped, the targets and carries in them are not added to the season totals, although the page says totals come from every box score. Average snap share also skips those games, which are often low-snap games, so it can read too high. A player's missed targets are left out of his target share as well.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\season-pulse\board.ts:177 (the skip comes before stats, snaps and targets are added at :196-205); shown through lib\season-pulse\leader-groups.ts. Pages: /season/stats and /season.
- Evidence: 2026 weeks 1 to 15. 307 played games with blank points had at least one target, holding 432 targets (278 WR, 135 TE, 19 RB), and 13 had a carry, holding 16 carries. 1,411 of the skipped games have a snap share recorded.
- How checked: read-only query, plus code trace
- Proposed fix: Covered by the loader fix in DATA-02-01.
- What the fix could break: Small shifts in the usage lists. Players near the half-season games minimum may newly qualify for the share lists.
- Needs database change: no
- Effort: small
- Confidence: high, the skip happens before the stats are added

### DATA-02-05
- Category: Data accuracy
- Severity: Medium
- Title: Players who never played a game are given a positional finish
- What is wrong: The source writes a row for inactive players too, and the finish ranking counts them. A quarterback who never took the field is shown a finish such as QB75, and the "out of" number is inflated for everyone. The leaders board says only players who took the field are ranked, so the two disagree.
- Location: database function rebuild_positional_finishes, first half (no gp condition), called from C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-positional-finishes.ts:34. Shown at components\player-profile\positional-finishes.tsx and app\tools\on-the-clock\player-spotlight.tsx:248 ("finished number X of Y"). Pages: /players/[slug] and /tools/on-the-clock.
- Evidence: 1,283 PPR finish rows from 2020 to 2026, for 930 players, belong to a season with no game played. In 2026, 115 quarterbacks are ranked but 83 played; wide receivers 339 against 255, tight ends 197 against 151, running backs 207 against 166. In 2026, 37 quarterbacks share the finish QB75 on zero points.
- How checked: read-only query
- Proposed fix: Require at least one row with gp above 0 for a player and season in the offensive half of the function, and apply the same condition to get_player_positional_finishes, which the comments call the parity check.
- What the fix could break: Those players will show no finish for that season, so the empty text must read well. Ranks above zero points do not move. The few players with negative points will move up. Features that use the ranked count (Beacon Breakdown, FAAB, Signal Scout, Beam) will see smaller numbers.
- Needs database change: yes
- Effort: small
- Confidence: high, counted directly

### DATA-02-06
- Category: Data accuracy
- Severity: Medium
- Title: The game log shows a missed game as a row of zeros
- What is wrong: When an offensive player was inactive, the profile game log prints 0 for every stat and 0.0 points, the same as if he had played and done nothing. A reader, and especially a screen reader user, cannot tell an injury absence from a scoreless game. The defender game log already says "Did not play".
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\player-profile\game-log-table.tsx:188-240 (played rows never check gp); rows built at lib\player-profile\game-log.ts:50-80. Correct counterpart: lib\player-profile\defender.ts:160-166. URL: /players/[slug], Overview and Statistics.
- Evidence: 2026 weeks 1 to 15 hold 4,239 rows with no game played for QB, RB, WR, TE and K, across 540 players. Lamar Jackson has 6 such rows (weeks 9 to 12, 14 and 15) beside a real scoreless game in week 8, and the table draws them the same apart from the snap column. 28 of the rows also have a projection, so they show a miss against projection for a game he did not play.
- How checked: code trace, plus read-only query
- Proposed fix: In the table, when gp is not above 0, keep the week and opponent, print dashes for figures and the words "Did not play". The gp value is already on each row.
- What the fix could break: Little. Keep one cell per column, as the pending rows do, so table navigation still works. The season totals and beat rate are computed elsewhere and do not change.
- Needs database change: no
- Effort: small
- Confidence: high, the table has no gp check

### DATA-02-07
- Category: Data accuracy
- Severity: Low
- Title: Points allowed to defenses and kickers skip shutout games
- What is wrong: The table of points allowed by opponent also ignores blank points. For positions with one scorer per game, such as team defense and kicker, a zero game vanishes, so the average is too high and is taken over too few games. The season forecast tools read this table for matchup strength.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-defense-splits.ts:396-398 and :416
- Evidence: For 2026 PPR, every team has played 14 games, but 10 team defense cells and 8 kicker cells were built from 12 or 13 games, plus 5 tight end cells and 1 wide receiver cell. The quarterback and running back cells all have 14.
- How checked: read-only query, plus code trace
- Proposed fix: In groupPerformances, count blank points as 0 when gp is above 0 for a non-defender row. Leave the individual defender path unchanged.
- What the fix could break: Matchup multipliers for team defense and kickers will shift slightly, which moves adjusted projections and season forecasts a little. Extra zeros for other positions rarely matter because only the top scorers per game are kept.
- Needs database change: no
- Effort: small
- Confidence: high on the skipped games, medium on how visible the effect is

### DATA-02-08
- Category: Data accuracy
- Severity: Low
- Title: Some snap shares can read above 100 percent
- What is wrong: The source sometimes credits a player with more snaps than his team. The profile game logs print the share without a limit, so a player can show 105 percent, which looks like an error. The IDP rankings already cap this figure at 100.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\player-profile\game-log-table.tsx:190; components\player-profile\defender-scoring.tsx:316 (game log and career Snap% cells). Existing cap: lib\idp\rankings.ts:239-242. URL: /players/[slug].
- Evidence: Weekly regular-season rows that round above 100 percent: 9 defensive and 24 offensive in 2026, 31 and 21 in 2025, 3 defensive in 2021. The highest is 107.9 percent. One defender season average also rounds above 100.
- How checked: read-only query, plus code trace
- Proposed fix: Cap the displayed share at 100 in those cells, as the rankings loader does.
- What the fix could break: Nothing expected; display only.
- Needs database change: no
- Effort: small
- Confidence: high, counted directly

### DATA-02-09
- Category: Data accuracy
- Severity: Low
- Title: The current season's rank is labeled a season-end finish
- What is wrong: The profile lists the unfinished 2026 season beside past ones under the line "Season-end rank within position". With weeks left to play, the 2026 rank is only a rank to date, so a reader can take it as final.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\components\player-profile\stats-tab.tsx:406; the season labels are in components\player-profile\positional-finishes.tsx:67-78 and :134-139. URL: /players/[slug].
- Evidence: Finish rows exist for 2026, rebuilt 2026-12-24, with stats through week 15 of 18. No code in these components marks the current season.
- How checked: code trace, plus read-only query
- Proposed fix: Add "to date" to the current season's label, including its aria-label, and change the helper to say the current season is a rank so far.
- What the fix could break: Slightly longer labels in the compact mobile row of three.
- Needs database change: no
- Effort: small
- Confidence: high, the wording is fixed text

### DATA-02-10
- Category: Data accuracy
- Severity: Low
- Title: A few past defender seasons still carry an old position
- What is wrong: Past seasons of the defender table were built once in September and are not refreshed when a player's position changes, while finishes are rebuilt every night. A handful of defenders show one position in the career table and are ranked at another, and one has a finish with no season row.
- Location: C:\Users\mjwal\OneDrive\Desktop\ffbeacon\lib\calculate-idp-seasons.ts:38 (only the current season by default); read at lib\player-profile\defender.ts:232-243. URL: /players/[slug].
- Evidence: 5 past regular-season rows have a different defensive position from the player record (1 in 2020, 2 in 2021, 1 in 2022, 1 in 2025), and 1 linebacker has a 2021 finish but no 2021 season row. Rows for 2020 to 2025 were last computed 2026-09-24. All games, tackle and sack totals on existing rows matched.
- How checked: read-only query
- Proposed fix: Rebuild all seasons occasionally with the existing "calculate:idp-seasons -- --all" command, for example after DATA-02-02 is fixed.
- What the fix could break: Little; the job rewrites the same rows and removes only rows it no longer produces.
- Needs database change: no
- Effort: small
- Confidence: high, counted directly

Not checked
- Live pages. Two plain GET requests (/season/leaders and one player profile) returned status 429 from the site's bot protection, and I did not try to get around it. Displayed figures are inferred from code and database values.
- Whether Sleeper now has the missing 2025 week 18 snap counts. No outside request was made.
- Half PPR and standard finishes were not recomputed separately; they use the same function as PPR.
- Leaders board ranks under a tight end premium.
- Weekly stats against an outside box score. The checks prove the site agrees with the stored Sleeper data, not that Sleeper is right.
- Beam, Signal Scout, FAAB and league leaderboard handling of blank points, beyond noting that some of them skip blank points too (lib\faab\league-load.ts:657, lib\league-leaderboards\build.ts:170).
- Bye week labels on live offensive profiles (code read only).
