Verifier 1 for DATA-02. Every figure below was re-derived with my own read-only queries on 2026-12-24, plus a code trace.

### DATA-02-01
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes. board.ts:177 is the skip, and load.ts:109 and :130-132 supply the rows.
- Reason: The loader keeps only rows with gp above 0, then passes a blank points column through as null, and buildSeasonBoard skips it. My query for 2026 gives 728 players with a game, 449 with at least one blank played game and 94 with only blank games. The five named examples reproduce exactly (Lamar Jackson 5 games at 16.02 against 4 at 20.02, Minnesota defense 10.29 against 11.08). It is also visible in words: components/season-pulse/leaders-board.tsx:480-485 prints "DNP" with the hidden text "did not play" for a week the player did play.
- Fix check: safe with this change: coerce to 0 in readWeekRows only, and leave pointsFor alone (board.test.ts:98 pins null there). Change the cache name of season-pulse-week-rows and of the entries built on it (season-pulse-board, season-pulse-week-performances, season-pulse-projection-report). The three functions in load.ts and data.ts are the only readers of these rows. More players will reach the half-season minimum for the per-game rank. A listed player with a negative season total would drop below the new zero-point players, so "ranks do not change" is true only for totals above zero. About 419 of the 1,856 blank rows are players with no offensive snap (special teams); counting them matches the profile, which counts gp above 0.
- Duplicate of: none (root cause shared with DATA-02-03 and DATA-02-04)

### DATA-02-02
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes, with one addition: lib/calculate-projection-accuracy.ts:1034 also keeps only defender rows with a defensive snap count.
- Reason: Week 18 of 2025 has 73 defender rows with a snap count against 523 to 628 in the other weeks, and 486 rows with an IDP stat but no snap count. The snap key is absent from the stored Sleeper object on all of them. Recomputing with that week counted gives the reviewer's figures: 488 players regain points (DB 1,523, DL 1,653, LB 859, largest 49), ranks change for 22 of 24, 18 of 24 and 18 of 25 in the stored top 24, and 8 players are wrongly outside. Both named linemen show 16 games with a week 18 sack left out. The snap gap also covers offense: 364 of 410 QB, RB, WR and TE rows that week have no snap share.
- Fix check: safe with this change: try the re-import first, but backfill:sleeper-stats only takes a season, not a week, so it would rewrite every 2025 row. A one-week option or script is needed. If Sleeper has no counts, prefer a rule limited to a week whose snap feed is incomplete, so special-teams games in other seasons (33 to 74 a season before week 18) do not move old finishes. Any rule change must cover the season builder query (calculate-idp-seasons.ts:54) as well as seasons.ts:76-77, the SQL function, and seasons.test.ts:38. Dropping the def_snp filter also loses the partial index idx_player_stats_def_weeks, so check read time.
- Duplicate of: none

### DATA-02-03
- Verdict: CONFIRMED
- Severity after review: High
- Location correct: yes. week-report.ts:144-145 and :224-225.
- Reason: My query reproduces every figure for Sleeper projections in 2026 PPR: 6,351 true graded games against 4,794, beat rate 38.2 against 50.7 percent, lean 0.08 against 0.67, average miss 3.84 against 4.52, and 7 skipped games projected at 12 or more. The file's own header says a graded week is a projection above zero and a game played, "the same population lib/projection-scoreboard.ts grades", and that file uses "?? 0" for a blank (line 284). So the public report disagrees with its own stated rule and with the admin scoreboard.
- Fix check: safe as proposed, through the DATA-02-01 loader change. No fixed text on /season quotes a rate; the panel builds its sentence from the numbers. The FAQ line at app/season/page.tsx:136 (beaten about half the time) is a general statement and stays true. week-report.test.ts:140 covers a week with no row and is not affected.
- Duplicate of: none (same one-line fix as DATA-02-01, different figures on the page)

### DATA-02-04
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. board.ts:177 comes before addStats, snaps and targets at :195-205.
- Reason: I count 307 blank played games with a target holding 432 targets (278 WR, 135 TE, 19 RB), 13 with a carry holding 16 carries, and 1,411 with a snap share. The team target total is summed at :160-166 before the skip, so a player's share loses the whole game, both his targets and the team's. app/season/stats/page.tsx:205 tells readers totals come from every box score, which is not true today.
- Fix check: safe as proposed, covered by the DATA-02-01 loader change.
- Duplicate of: DATA-02-01 (same skipped line and same fix; track as one work item)

### DATA-02-05
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. The live function definition has no gp condition in its offensive half.
- Reason: My counts match: in 2026, 115 quarterbacks ranked and 32 of them with no game, WR 339 with 84, TE 197 with 46, RB 207 with 41, and 37 quarterbacks share QB75 on zero points. Every one of the unplayed finish rows from 2020 to 2026 has a total of exactly zero, so none of them is a data gap hiding real points. The on-the-clock sentence "he finished number X of Y" is spoken to screen reader users for these players.
- Fix check: safe as proposed. Change both SQL functions in one new migration and keep the existing grants and the 300 second timeout. The empty text already reads well ("No positional finishes yet", "No scored seasons on file to compute positional finishes."). A player's last three finishes will then skip a missed season, which is correct because each card shows its year.
- Duplicate of: none

### DATA-02-06
- Verdict: CONFIRMED
- Severity after review: Medium
- Location correct: yes. game-log-table.tsx:188-231 never reads gp, and both profile tabs pass every stored row to it.
- Reason: 4,239 rows with no game across 540 players in 2026, 28 of them with a Sleeper projection above zero, all confirmed. Lamar Jackson's weeks 9 to 12, 14 and 15 have gp 0, and toGameRow turns the blanks into zeros, so they print like his real scoreless week 8 apart from the snap column. The defender table already says "Did not play".
- Fix check: safe with this change: treat a row as missed only when gp is not above 0 and there are no offensive snaps and no points. From 2020 to 2025 there are 18 rows with gp 0 but offensive snaps recorded, and 2 with gp 0 and points, and those should keep their figures. Put "Did not play" as real text beside the opponent and keep one cell per column. Print a dash for the projection difference as well.
- Duplicate of: none

### DATA-02-07
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. calculate-defense-splits.ts:396-398 returns null and :416 drops the row.
- Reason: The stored table shows 10 team defense cells built from 12 or 13 games, 8 kicker cells from 13, 5 tight end cells and 1 wide receiver cell from 13, and all quarterback and running back cells from 14. Rows with gp at or below 0 are already removed at :414, so a blank reaching :416 is a played game.
- Fix check: safe with this change: apply the zero only when the scoring is one of the three PPR bases and the player is not a defender. As worded ("a non-defender row"), it would also push zeros for every offensive player into the idp123 groups, where null is the correct answer (calculate-defense-splits.test.ts:42 pins it for pointsFor). The figures feed Power Pulse, Positional WAR, the projection build and Start / Sit, so expect small movement for kickers and team defenses.
- Duplicate of: none

### DATA-02-08
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, and also defender-scoring.tsx:425 for the career average cell.
- Reason: My counts match: 9 defensive and 24 offensive weekly rows round above 100 percent in 2026, 31 and 21 in 2025, 3 defensive in 2021, with a high of 107.9 percent. One 2025 defender season average also rounds above 100. Neither profile table limits the figure, while lib/idp/rankings.ts:242-245 caps it and explains why.
- Fix check: safe as proposed. Display only, and no test pins an uncapped value. A small shared helper for the three cells would keep them the same.
- Duplicate of: none

### DATA-02-09
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes, but incomplete. The same unfinished season is also shown under "Last 3 finishes" (player-hero.tsx:122), in the overview sidebar, in both defender panels (defender-tabs.tsx:215-222 and :276-300) and as "In 2026 he finished number X" at app/tools/on-the-clock/player-spotlight.tsx:248.
- Reason: Finish rows for 2026 exist, rebuilt 2026-12-24, and nothing in these components marks the season as unfinished. "Season-end rank" is false for that row until week 18 is over.
- Fix check: safe with this change: pass in whether the season is complete, based on the last completed week and not the calendar year. Otherwise "to date" would stay on a finished season until the next one starts. A helper such as "Rank within position, per scoring format. The current season is his rank so far." keeps the full meaning. Change the visible label and the aria-label together, and fix the on-the-clock sentence in the same pass. No test pins the current text.
- Duplicate of: none

### DATA-02-10
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes. calculate-idp-seasons.ts:38 defaults to the current season.
- Reason: 5 regular-season rows have a position different from the player record (1 in 2020, 2 in 2021, 1 in 2022, 1 in 2025), all five have a finish at the new position, and 1 finish in 2021 has no season row. Rows for 2020 to 2025 were last computed 2026-09-24, while finishes were rebuilt 2026-12-24.
- Fix check: safe as proposed. The "--all" flag exists and covers 2020 to the current season, and the job deletes only rows it did not produce. Run it by hand after DATA-02-02 is settled, not on a schedule.
- Duplicate of: none

Not checked
- Live pages. No request was made to the site; displayed figures are inferred from code and stored values.
- Whether Sleeper can now supply the missing 2025 week 18 snap counts. No outside request was made.
- The displayed beat rate if the page is using another projection engine. My figures use Sleeper projections, as the reviewer's did.
- Half PPR and standard scoring, and the tight end premium.
- Read time of the defender season build without the partial index.
