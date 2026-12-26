Second review, audit issue 27: playoff editions of the Brief
Date: 2026-12-25. Reviewed the uncommitted fixes for findings 1, 2, 5, 6 and 7. No code or data changed.

VERDICT
- Weeks 19 to 21: safe to ship.
- Round 4 (Super Bowl) odds and line: safe to ship.
- No finding below blocks the commit. Finding 1 should be done before Tuesday January 12, 2027. Finding 2 is a small change worth making in the same commit.
- Still open for the owner: the week 22 and Super Bowl edition, and the stored Brief prompt with the 3,000 word minimum (findings 3 and 4 of the first review).

FIRST REVIEW FINDINGS
- 1, Super Bowl odds: closed. Round 4 asks ESPN weeks 4 and 5. Asked live, 2026 week 4 has the one Super Bowl event and week 5 is empty. Both layouts are tested, and so is one failed request.
- 2, playoff stats: closed. Rounds 4, 3, 2, 1 are fetched whatever week the state reports. Tested with state weeks 19, 1 and 22.
- 5, week 18 handover: closed. Round 1 is asked for during regular week 18, and its failure is reported without failing the run.
- 6, wording for a run with only TBD games: closed.
- 7, tests: closed. They exercise the real functions.

FINDINGS, MOST SEVERE FIRST

1. MEDIUM, time sensitive. Regular week 18 gets no refresh once Sleeper switches to the playoffs, so issue 8's gap can happen again and its warning will not fire.
File: lib/sync-sleeper-stats.ts:163-173 and 233.
This gap existed before the fix. The rewritten week list is the place to close it.
Evidence from player_stats, 2026: the last write to each regular week was at 09:00 UTC on the Monday seven days after its final game (week 1 on September 21, week 14 on December 21). So by Tuesday 09:00 UTC Sleeper has already moved to the next week, and a normal week gets about a week of corrections through the one week lookback.
Scenario: week 18 ends on Sunday January 10. The Monday January 11 run stores it. If the state says post by Tuesday January 12, as that pattern suggests, every later run asks for playoff rounds only.
Snap counts arrive late: for the December 24 game, neither GB nor CHI has a defensive snap count at Sleeper when asked tonight, most of a day after the game. The Sunday week 18 games would probably be stored without counts and never filled in.
The warning also cannot fire for week 18. On January 11 the state is still 18, so 18 < 18 is false, and after that the week is never read.
Issue 8's new counting rule limits the damage, because those games still count. Snap share, the 20 snap games column and late stat corrections would be lost.
Exact change: give each fetch its own season type, and add regular week 18 to an unnamed playoff run.

    const targets: Array<{ type: SleeperSeasonType; week: number }> = [];
    if (seasonType === "post" && opts.week === undefined) {
      for (let r = PLAYOFF_ROUNDS; r >= 1; r--) targets.push({ type: "post", week: r });
      // The state moves on about a day after week 18 ends, before its snap counts and corrections are in.
      targets.push({ type: "regular", week: REGULAR_SEASON_WEEKS });
    } else {
      (the existing lookback loop, pushing { type: seasonType, week: w })
    }

In the loop use target.type for the request, for season_type on the row and in the log labels. Set:

    const finishedWeek = type !== seasonType || (type === "post" ? laterRoundPlayed : w < week);

Build result.weeks from the targets. Update the four round tests to expect the fifth request, and add one that checks regular week 18 is stored as season_type regular and is warned about. That is five Sleeper requests a night in the playoffs.

2. LOW. The odds cron can pass its limit when two services are slow at once.
File: app/api/cron/sync-nfl-odds/route.ts:27 and 51.
Is the 100 second case safe: against ESPN timeouts alone, yes. Each request is aborted at 20 seconds, including the body. Five timeouts end at about 100 seconds, all four rounds are marked failed, the run throws, and the ledger records an error. The line pass starts no ESPN request after its own deadline.
What is not covered: the Sleeper state request comes first and has its own 20 second timeout, and database writes retry with waits. A slow Sleeper plus a slow ESPN reaches 120 seconds. The platform then kills the function and the ledger row stays "running" until the health pass closes it. Stored rows are not damaged, because each write is an upsert and the next run repeats it.
How likely: low. The 98 recorded successful runs since September 16 averaged 1.3 seconds and the slowest took 8.4.
Exact change: set maxDuration to 180 (other cron routes already use 300) and pass { timeoutMs: (maxDuration - 5) * 1000 } as the fourth argument of recordCronRun, which the stats cron already does. deadlineMs follows maxDuration on its own. Update the comment that says 120.

3. LOW, no change needed. A failed request for a round not yet played fails the whole stats run.
File: lib/sync-sleeper-stats.ts:248-252.
Scenario: in wild card week the round 3 request fails. Round 1 is still stored, but the run throws, so the derived tables and the cache refresh wait for the next night and the owner gets an email. This is the existing rule for any failed week. Four requests make it a little more likely than two. Failing loudly is the right side to err on.

4. LOW, for the record. The Super Bowl round never gets a snap count warning, because no later round follows it, and it may get only one stored run (Monday February 15) before Sleeper leaves the post season. Scores for the edition are not affected. After the season, run the stats sync for post week 4 once by hand to pick up corrections.

CHECKED AND CORRECT
- Unplayed rounds: Sleeper answers an empty list for 2026 post weeks 1 and 4 and for regular week 17, which has not been played. An empty list is not a failure, writes nothing, and cannot blank stored rows, because the sync only upserts the rows it receives.
- A future round cannot show as played: no rows are created for it. Sleeper does list some players without a game played (164 of 456 in the current week), and the Brief's grading requires gp above 0.
- Snap warning, regular season: still w < week, unchanged from issue 8. Preseason is still excluded.
- Snap warning, playoffs: rounds run from last to first, so a round counts as finished once a later one has entries. A named playoff week also runs from later to earlier, so it works there too. If the later round's request fails, one night's warning is missed, but that run already reports an error.
- Sleeper budget: every request goes through getNflState and getWeeklyStatsOrNull in lib/sleeper.ts, which take a token from lib/sleeper-budget.ts. No sleep was added.
- Week 18 extra request: it runs with season type post, so the team code filter applies. TBD games and the Pro Bowl cannot be stored. It names its season and week, so it cannot call itself again.
- A failed extra request cannot fail the regular run. If the whole regular run fails, the extra request is not made and the run is recorded as an error.
- Round 4 with one failed request and a real game from the other stores the game. With nothing usable it is recorded as failed and stored rows are left alone.
- ESPN returned nothing for regular weeks 19 and 20 when asked during the first review, so the normal window in week 18 stores nothing wrong.

COMMIT NOTE
lib/sync-sleeper-stats.ts and its test hold changes for issue 8 and issue 27. The playoff warning depends on both, so commit them together.
The week 22 test asserts that week 22 reads round 4. That holds if the owner picks choice A from the first review, and changes under choice B.

CHECKS RUN
- npx vitest run lib/brief-desk lib/sync-nfl-odds.test.ts lib/sync-nfl-game-lines.test.ts lib/sync-sleeper-stats.test.ts: 13 files, 127 tests passed.
- npm run typecheck: clean.
- Live read-only requests to Sleeper and ESPN, and read-only database selects.
- Not run: full suite, lint, build, a live cron run.
