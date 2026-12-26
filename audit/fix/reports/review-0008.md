Review of issue 8 (defender games with no snap counts)

VERDICT
Not quite ready. The migration works on production, and the SQL rule and the TypeScript rule match. Fix findings 1 and 2 first, then ship in the order given in finding 3. Findings 4 to 7 are small. Nothing here is a security problem.

FINDINGS, BY SEVERITY

1. Medium. The cancelled 2022 week 17 Bills at Bengals game now counts as a game played.
Where: supabase/migrations/0410_idp_finishes_missing_snaps.sql, the team_games_with_snaps CTE; lib/idp/seasons.ts, the teamGamesWithSnaps set in aggregateIdpSeasons.
Checked: the 13 added rows are that game. Both teams' rows are dated 2023-01-02, BUF against CIN: 7 Bills (including Poyer, Milano, Edmunds, Hamlin) and 6 Bengals.
Scenario: Matt Milano gains a game for one tackle in a game that was abandoned in the first quarter, which lowers his points per game. In the test run, 13 point totals and 30 finishes moved in 2022, 2 of them in the old top 24, all from this game. The verifier note asked for old finishes not to move except for real gaps.
Change in SQL: add this to the end of the team_games_with_snaps CTE, after its where clause:
  union all
  select 2022, 17, x.team from (values ('BUF'), ('CIN')) as x(team)
Change in TypeScript: start the set with the same two keys, so both rules treat the game as already counted:
  const teamGamesWithSnaps = new Set<string>(["2022|regular|17|BUF", "2022|regular|17|CIN"]);
Say why in a comment in both places, and add a test. I did not run the SQL with this exclusion in it.
For information: offensive finishes already count this game (Burrow 6.28 PPR, Boyd 8.4). That predates this fix and is outside it.

2. Medium. The game log still says "No defensive snaps" for players whose snap count is unknown.
Where: lib/player-profile/defender.ts, loadWeeksWithoutSnapCounts (the hasIdpStat(r) filter) and the status line in buildDefenderWeeks; components/player-profile/defender-scoring.tsx, STATUS_WORDS.
Scenario: 150 defenders dressed in a 2025 week 18 game that had no counts and have no IDP stat. 17 of them averaged at least half of their team's snaps that season. Their row says "No defensive snaps", which nobody knows. 14 players in the 2026 week 16 Eagles and Texans game have the same problem today.
Change: drop hasIdpStat(r) from the candidate filter, so snapCountsMissing means only that the team game has no counts. In buildDefenderWeeks:
  onField || (dressed && stat.snapCountsMissing && hasIdpStat(stat.line)) ? "played"
  : dressed && stat.snapCountsMissing ? "nocount"
  : dressed ? "special" : "missed"
Add "nocount" to the DefenderWeek status type and nocount: "No snap count" to STATUS_WORDS. Leave the game out of the season count, so the log and the season table still agree. Add a test for it.

3. Medium, release order and caches. Deploying before the rebuild shows two different answers.
Where: lib/player-profile-cache.ts, the "v2" key; lib/idp/rankings.ts:277 ("v1", 6 hours); lib/faab/manual-defenders.ts:188 ("faab-manual-defenders-v2", daily, tagged for projections only); lib/guides/idp-seasons.ts:176 ("v4", hourly).
Scenario: the code goes live first. The new v2 profile entry stores a game log with week 18 beside a season table and finish without it, and stays that way until the nightly sync clears it. After a rebuild by hand, /rankings/idp can show the old finish for up to 6 hours while the player page shows the new one. The two rebuild scripts do not clear the site's cache.
Change: apply 0410, run npm run calculate:finishes, then npm run calculate:idp-seasons -- --all from this working tree, then deploy. In the same commit bump rankings to "v2", manual defenders to "faab-manual-defenders-v3" and the guide to "v5". Also fix the comment above loadDefenderProfileCached, which still says "v1" and says to bump only for a shape change.
The nightly job runs at 09:00 UTC. If it runs after the rebuild and before the deploy, the old code rewrites the current season's totals under the old rule, so do not leave a night between them. Past seasons are not touched by the nightly job.

4. Low. A failed snap count read is cached for a day as "No defensive snaps".
Where: lib/player-profile/defender.ts, the catch in loadWeeksWithoutSnapCounts.
Scenario: one timeout makes a counted week read as special teams only until the next nightly sync. CLAUDE.md says never cache a result built on a failure. The older reads in this loader also ignore their errors, so this is not a new kind of fault.
Change: remove the try and catch so the error reaches the cache wrapper and is not stored, after confirming the page handles a thrown loader. If it does not, return a third state and show "Snap count unavailable" without caching it.

5. Low. The career table can now show a dash for the average snap share.
Where: components/player-profile/defender-scoring.tsx:425.
Scenario: 20 defenders get a 2025 season row for the first time, from week 18 alone. They have one game and no snap share, so the cell is "-".
Change: replace "-" with "No count". The "No count" wording in the game log (line 316) is right: one text node, in words, under a header that names the column. The other dashes in these tables (opponent, projection, difference) are older than this fix.

6. Low. Some special-teams-only games count for good in 2025 week 18.
53 of the 487 added rows belong to players with no game of 20 or more defensive snaps that season. Sleeper sent no special teams snap counts for those games either, so they cannot be told apart from defensive play. I would accept this. The search and FAAB lists still require a game of 20 or more snaps, so these players do not enter them.

7. Low. No component test covers the changed cell.
Where: components/player-profile/defender-scoring.test.tsx has no played week with a null snap share.
Change: add one that expects "No count" in the row, and one for finding 2.

DO THE TWO RULES MATCH
Yes, by reading both line by line. Same positions, same 19 stat columns, same gp > 0, same need for a team, and the same test that no DL, LB or DB on that team, week and season type has a count. The builder reads weeks 1 to 18 and the function reads every regular week; there are no regular rows outside 1 to 18, so this makes no difference. No stored team is an empty string. The NOT IN is safe from nulls: season and week cannot be null, and null teams are filtered on both sides.

THE PRODUCTION TEST
My first request expired waiting for approval and did not run. The second ran as one execute_sql call: begin, the 0410 function body and grants, one call of the function, comparison selects, rollback. The function takes no season, so it rebuilt every season, 2025 included. I then checked that nothing was kept: the table still has 26,127 rows computed at 09:00 UTC today, and the live function does not contain the new rule.
The rebuild took 21.9 seconds and wrote 26,149 rows. That is under the function's 300 second limit. The API's 8 second limit was not tested, because this ran through the SQL console. The function keeps the same 300 second setting the nightly job already relies on.
Offensive finishes: no change in any season.
Defender finishes, by season:
- 2020: 464 finishes changed, none in the old top 24; 29 totals changed, 2 players added.
- 2021: no change.
- 2022: 30 finishes changed, 2 in the old top 24; 13 totals changed. All from the cancelled game.
- 2023: no change.
- 2024: no change.
- 2025: 938 finishes changed, 58 in the old top 24; 467 totals changed, 20 players added, 1,001 ranked.
- 2026: 288 finishes changed, 25 in the old top 24; 32 totals changed, all from this week's Eagles and Texans game.
No player loses a finish.

GRANTS AND SECURITY
Same as the live function: security definer, search_path public, statement_timeout 300s, execute for postgres and service_role only. The migration revokes from public, anon and authenticated by name, as the project rule asks. No table, policy or type change. The access note is at the top of the file.

MIGRATION NUMBER
0410 is right. 0409_roster_rates_recent_leagues.sql is in the folder and is not in the applied list. The two do not depend on each other as far as their numbers go; I did not review 0409.

COMBINING WITH ISSUE 86
Both replace the whole of rebuild_positional_finishes, so the second one must contain both changes or it undoes the first.
The cleanest way: if 0410 is still unapplied when 86 is built, put the change for 86 in 0410. If 0410 is already applied, make a new migration that starts from the full 0410 body.
In the first half of the function, season_totals, add one line after the group by:
  group by ps.player_id, ps.season, p.position, k.scoring
  having bool_or(ps.gp > 0)
Use having, not a where on gp > 0. Two offensive rows have gp 0 and points, and a where would drop those points for players who did play in other weeks. Leave the defender half exactly as in 0410.
Give get_player_positional_finishes the same having line after "group by ps.player_id, ps.season, k.scoring", and keep its current grants (it can be called by anon and authenticated). It covers offense only, so issue 8 does not touch it. All 32 team defenses have a played game in every season, so none is lost.

EDGE CASES
- Current unfinished week: acceptable. On 2026 week 16, 32 players from the December 24 game count now and get their points at once. When counts arrive, the next rebuild drops any row without one. A special-teams-only player can show one extra game until then.
- Preseason: the season builder applies the rule there too, so many preseason games are added (all of 2021 and most week 3 games). Finishes are regular season only. The rankings, guide, FAAB and profile reads I checked all filter to the regular season, so I found no page that changes.
- Postseason: only the 2023 Super Bowl is affected (36 rows), and counting it is correct.
- 2020 week 17, Chiefs and Chargers: a real game with no counts, so counting it is correct.

OTHER READERS
- lib/faab/league-load.ts: no conflict. A game with no snap share is skipped by the snap signal in lib/faab/signals.ts, so it is not read as zero.
- lib/faab/manual-defenders.ts, lib/guides/idp-seasons.ts and lib/idp/rankings.ts read the rebuilt tables and will agree after the rebuild.
- lib/calculate-projection-accuracy.ts goes by gp > 0 and never uses its snap filter, so it already counted week 18.
- Positional WAR: my search found no read of defensive snaps or of the season table there.
- lib/player-search.ts still requires a game of 20 or more snaps. That is unchanged.

THE SYNC WARNING
lib/sync-sleeper-stats.ts changed while I was reviewing. The first version would never have warned about week 18, because Sleeper moves to the playoffs before week 18 is a past week. The current version reads regular week 18 during the playoffs and warns about it, with tests. That closes the gap. The warning goes to the log and the run result only; nobody is emailed. That matches the brief.

TESTS AND CHECKS
- npx vitest run lib/idp lib/player-profile components/player-profile: 15 files, 124 tests passed, run twice.
- npm run typecheck: clean, run again after the sync file changed.
- The new season and game log tests are real: they cover the positive case, a team with a count, gp 0, no stat and no team.
- The extra database reads are fast: 166 ms for one week of the season builder and 13 ms for the game log check.
- Not run: the sync tests (outside the commands I was given), lint, the full suite, the season rebuild, and a browser check.
- I changed no file except this report.
