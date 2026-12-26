Review of batch M-DATA-02-1, issues 86 and 87

VERDICTS
- Issue 86: safe to commit as built. The full rebuild was run on production in a rolled-back transaction and gave the expected result.
- Issue 87: safe to commit as built. Finding 1 is a small choice worth making first; findings 2 and 3 are optional.

WHAT I RAN AGAINST THE DATABASE
- One execute_sql call: begin, both 0410 functions with their grants (retyped without some comments), one full rebuild_positional_finishes(), comparison selects, rollback. It succeeded on the first try.
- Afterward, a select confirmed nothing was kept: 26,127 rows, computed 2026-12-25 09:00 UTC, and neither live function has the new rule.
- Read-only selects and three explain analyze runs of the selects inside the function. The migration was not applied.
- Not run: the rebuild through the API (npm run calculate:finishes), the anon role calling the function, a browser check, the full test suite, build or typecheck.

ISSUE 86 RESULTS
Rows removed, the same number in PPR, half PPR and standard:
- 2020: 39
- 2021: 191
- 2022: 213
- 2023: 207
- 2024: 217
- 2025: 210
- 2026: 206
Total 1,283 per scoring and 3,849 in all, for 930 players. This matches the brief and the builder. The rebuild wrote 22,300 rows, which is 26,127 less 3,849 plus the 22 defenders issue 8 adds.

- Every removed row had 0 total points, no offensive snaps, no special teams snaps, and no null gp in the season. I looked at 8 of them (Frank Gore Jr. 2024, C.J. Beathard 2025, Jason Bean 2024 and others): all have gp 0 in every week.
- No remaining player's points changed. Only players with negative points changed rank, and all moved up. No finish at zero points or above moved. "Out of" counts fall, as intended.
- Defender results equal the issue 8 second review: 2020 464 changed and 2 added, 2025 938 changed and 20 added, 2026 288 changed, 2021 to 2024 no change. So the cancelled 2022 game still stays out.
- The having clause is in the right place in both functions: after the per player, season and scoring grouping, before ranking.
- get_player_positional_finishes: arguments, defaults, return columns, stable, security invoker and search_path match the live definition. The having line is the only change in the body. Its grants after the replace equal the live grants, anon and authenticated included. For Lamar Jackson all 21 rows match the rebuilt table; I tested no other player.
- rebuild_positional_finishes keeps security definer, its settings and its grants (postgres and service_role). The diff touches nothing else in 0410 except the header comment.
- Time: 65.7 seconds in this run, against 22 to 25 in the issue 8 reviews. The new clause is not the cause: the offensive select took 0.55 seconds with it and 0.52 without. The defender select alone took 13.4 seconds with many disk reads. I did not find the cause of the difference. The nightly job now takes 18 to 20 seconds for this step and about 123 to 136 seconds in all, with a 285 second budget, so even 65 seconds fits.

What pages show
- 415 of the 930 players have no season with a game played, so they lose every finish. Their page reads "No positional finishes yet" in the header and Overview, and "No scored seasons on file to compute positional finishes." on Statistics.
- The other 515 lose only the seasons they missed. The last-three list then reaches back to older seasons, each labeled with its year.

Readers and caches
- Long Shot, FAAB, Signal Scout, Beacon Breakdown and On The Clock read whatever rows exist, and none needs a row for a season without a game.
- The profile cache key is already v2 and not deployed, so no further bump is needed. In those five I found no separate cache around this read.

RELEASE STEPS, IN ORDER (still right with issue 86 included)
1. Apply 0410.
2. npm run calculate:finishes. Expect about 22,300 rows. It can take over a minute.
3. npm run calculate:idp-seasons -- --all, from this working tree.
4. Deploy, before the next 09:00 UTC job. Do not deploy before step 2, or the v2 cache fills with old finishes for up to a day.

ISSUE 87 RESULTS
A row reads "Did not play" when gp is not above 0, snap share is not above 0, and points are 0. Blank points become 0 before the table sees them (lib/player-profile/game-log.ts:77).
- Bye week: no stat row, so it still reads "Bye week". Every "Did not play" row belongs to a week when his team has at least one player with a game played.
- Before his first game: "Did not play" appears only if the source has an inactive row for him that week, which is true.
- Played game with blank points: gp is above 0, so it keeps its figures and 0.0, in line with audit 7. There are 14,344 such rows (team defenses included).
- Defender with no snap count: not affected. Defenders use their own table in defender-scoring.tsx.
- Game in progress or not yet played: stats sync once a night, and 2026 week 16 has rows only for the two teams that have played.
- No "Did not play" row has any passing, rushing or receiving stat.
- Accessibility: the words are one real text node in the opponent cell, the row header is kept, and there is one cell per column. Nothing is hidden on mobile; the table scrolls as before.
- Dashes match the bye and upcoming rows in the same table.
- Tests: 6 pass and eslint is clean on both files. By reading, the first new test fails on the old code, which prints "MIA" and zeros. I did not run it against the old code. The other three guard rows that must keep their figures, and pass either way.

FINDINGS
1. Issue 87, minor. components/player-profile/game-log-table.tsx:219. The Proj cell is a dash even when we hold a projection for that week (28 rows in 2026, by the brief). In this table a dash there means we have no projection, and the defender log keeps the projection on a missed week (defender-scoring.tsx:363). The brief says "dashes for figures", so the build follows it. Recommended change: draw cols.length + 2 dash cells, then a Proj cell with {r.proj_active != null ? r.proj_active.toFixed(1) : "-"}, then a dash for +/-. Update the first test to expect "12.3" in that cell. If you prefer the brief's literal wording, leave it.

2. Issue 87, minor. lib/player-profile/game-log.ts:13. The comment says a played week is any stat line, "Real numbers". Change to: "PLAYED a stat line exists. Real numbers, or 'Did not play' when the line is for a game he missed."

3. Issue 87, minor, no change recommended. Two old rows have gp 0 but special teams snaps, and will read "Did not play": Jonathan Ward 2023 week 9 (12 snaps) and Casey Washington 2024 week 18 (11 snaps). The table does not receive that count, and the source itself says no game played.

No findings for issue 86.
