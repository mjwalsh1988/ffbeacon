Build report, audit issue 27: playoff editions of the Brief

Status: built, with review findings 1, 2, 5, 6 and 7 applied. Findings 3 and 4 wait for the owner. Not committed. No database writes and no migration.

Review fixes (audit/fix/reports/review-0027.md)
- 1: round 4 asks ESPN weeks 4 and 5 and keeps the game with two real teams. In 2026 the Super Bowl is ESPN week 4; in 2024 and 2025 it was week 5. A round with nothing usable and a failed request is recorded as failed. The test that asserted weeks 1, 2, 3, 5 is replaced.
- 2: lib/sync-sleeper-stats.ts asks for rounds 4, 3, 2, 1 in the playoffs when no week is named. The other uncommitted snap count warning in that file now treats a round as finished once a later round had entries. That file now holds both changes, so they have to be committed together or split by hunk.
- 5: while Sleeper says regular week 18, the odds run also asks for playoff round 1. It is reported as wildCard on the result, and its failure does not fail the regular run.
- 6: fetched is what ESPN returned, and an all TBD run says "no playoff matchup is decided yet" (cron ledger only).
- 7: tests for weeks 21 and 22, a captured playoff line, and a failed round beside successful ones.

Second review fixes (audit/fix/reports/review-0027-second.md)
- 1: an unnamed playoff stats run also reads regular week 18, stored as season_type regular and treated as finished, so it keeps refreshing and its snap count warning can fire. Five Sleeper requests a night, all through lib/sleeper.ts.
- 2: the odds cron has maxDuration 180 and passes a 175 second timeout to recordCronRun.
- 3 and 4: no code. After the season, run the stats sync for post week 4 once by hand to pick up corrections.

The issue
The Brief numbers playoff weeks 19 to 22. Stored playoff stats are numbered 1 to 4, so a playoff edition would find no box scores, finals or game cards. The odds cron also never asked ESPN for playoff games.

Files changed (all under C:\Users\mjwal\OneDrive\Desktop\ffbeacon)
- lib/nfl-playoff-weeks.ts (new): the one place that converts between site week, stored playoff round and ESPN's week.
- lib/brief-desk/bundle.ts: week lines read both numberings.
- lib/brief-desk/week-results.ts: same for the defense lines behind the finals.
- lib/brief-desk/game-data.ts: stat reads shifted, odds and line reads use the round, projection report left out when nothing is graded.
- lib/brief-desk/games.ts: card source note when nobody is projected.
- lib/sync-nfl-odds.ts: playoff runs.
- lib/sync-nfl-game-lines.ts: new runSettledGameLines.
- app/api/cron/sync-nfl-odds/route.ts: calls it.
- lib/brief-desk/playoff-weeks.test.ts (new), lib/sync-nfl-game-lines.test.ts (new), lib/sync-nfl-odds.test.ts.

What I checked
- Read-only queries: nfl_game_odds and nfl_game_lines hold no playoff or preseason rows, so their numbering was free to choose. player_weekly_projections has nothing past week 18. 2024 and 2025 playoff rows have both defense lines with points allowed and a team on every row, so finals and cards can be built.
- ESPN's scoreboard, live: for the 2025 season playoff week 4 is the Pro Bowl (AFC at NFC) and the Super Bowl is week 5. For 2026 the reviewer found the Super Bowl in week 4. Undecided 2027 playoff games are listed as TBD at TBD.
- Every other reader of nfl_game_odds that I found filters to the regular season or takes a season type from its caller, so new playoff rows do not reach them.

Design choices
- Playoff odds and lines are stored under the round (1 to 4), the same numbering as the stats. The Super Bowl is stored as 4 whichever ESPN week holds it.
- Stats are read as week in (n - 18, n), the verifier's version. Projections, ledger, slugs and titles keep 19 to 22.
- The odds sync switches to the playoffs on its own when Sleeper says "post" (or "regular" past week 18) and no season type or week was named. It asks for all four rounds, so it does not depend on which week Sleeper reports. TBD games are skipped.
- The settled line pass covers this season's regular and post games and last season's post games, so week 18 and the Super Bowl are not left behind when the state or league season changes. A pass with no candidates makes no ESPN request.

Departures from the brief (small additions that the fix needed)
- Season grading would have matched playoff round 1 points against regular week 1 projections. The shift fixes that.
- With no playoff projections, the "How the projections did" report would have graded 0 players. The dataset is now not built when nobody is graded, and the validator then does not ask for the block.
- cadence.ts is unchanged; it did not need a change.

What the owner will see
- Playoff editions get final scores, top scorers, box score lines and game cards. Each card says "No projection" (existing wording).
- Playoff editions have no projection report and no projection beat or miss awards.
- One new visitor-facing sentence, in the game card data's source note: "No projection is published for week N." (N is 19 to 22.) It replaces the "Projected is the ... projection" sentence when no player on the cards has one.
- The daily odds cron stores playoff games. In the playoffs it makes five scoreboard requests instead of three, and in week 18 four. The nightly stats sync makes five requests a night in the playoffs instead of two.

Not fixed, related
- Calendar: weeks 19 to 21 are the first three rounds, but week 22 falls on the Pro Bowl week and the Super Bowl falls in week 23, past LAST_POST_SEASON_WEEK (lib/relays/week.ts, lib/brief-desk/cadence.ts). No weekly edition covers the Super Bowl. A week 22 edition rebuilt after the Super Bowl would show its stats as week 22. This needs an owner decision.
- The Brief instructions stored in admin still list a projection report as required in season. The validator does not require it when the dataset is absent. I did not change the stored prompt.

Proposed SQL
None to apply. To confirm after the wild card weekend (mid January 2027):
select season_type, week, count(*) from nfl_game_odds where season = 2026 and season_type = 'post' group by 1, 2 order by 2;
select week, count(*) from player_stats where season = 2026 and season_type = 'post' group by 1 order by 1;

Check results
- npx vitest run lib/brief-desk lib/sync-nfl-odds.test.ts lib/sync-nfl-game-lines.test.ts lib/nfl-game-lines.test.ts lib/sync-sleeper-stats.test.ts: 14 files, 135 tests passed.
- npm run typecheck: clean.
- npx eslint on the changed files: clean.
- Not run: full test suite, build, a review of the second round of fixes, a live cron run or a real playoff edition (no playoff games yet).

Proposed progress.md entry (not written, numbering belongs to the orchestrator)
AUDIT-FIX-NN | completed | Playoff editions of the Brief read playoff weeks (2026-12-25)
     | Audit #27. Odds cron stores playoff games. Not checked on a live edition.
