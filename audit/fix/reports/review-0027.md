Review report, audit issue 27: playoff editions of the Brief
Date: 2026-12-25. Reviewed the uncommitted diff only. No code or data changed.

VERDICT
Not safe to ship as built. Finding 1 must be fixed first: this season's Super Bowl odds and line would never be stored. The wild card, divisional and conference championship work (weeks 19 to 21) is correct and can ship once finding 1 is in.
Finding 2 should go out before January 16, 2027. Without it the playoff editions may have no scores at all, and the code cannot tell us in advance.
Finding 3 needs one owner decision before February 9, 2027.

FACTS ESTABLISHED

Stored playoff stats (player_stats, season_type post):
- 2024: week 1 is Jan 11 to 13, 12 teams. Week 2 is Jan 18 to 19, 8 teams. Week 3 is Jan 26, BUF KC PHI WAS, the conference championships. Week 4 is Feb 9, KC and PHI, the Super Bowl.
- 2025: week 1 is Jan 10 to 12, 12 teams. Week 2 is Jan 17 to 18, 8 teams. Week 3 is Jan 25, DEN LAR NE SEA, the conference championships. Week 4 is Feb 8, NE and SEA, the Super Bowl.
- So Sleeper uses 4 for the Super Bowl. metadata.week says the same as the week column.
- All of these rows were last written on 2026-09-24, within two seconds for each season, which matches the backfill script (it asks for post weeks 1 to 5). The nightly sync did not write them.

Sleeper's stats endpoint, asked live at the address lib/sleeper.ts uses:
- 2025 post week 1: 922 entries. Week 4: 154. Weeks 5, 19 and 22: 0 entries, as a normal answer and not an error.
- Sleeper's playoff schedule for 2026 also numbers rounds 1 to 4, with the Super Bowl as week 4 on 2027-02-14.

ESPN's playoff scoreboard, asked live:
- 2024 season: week 4 is the Pro Bowl, week 5 is the Super Bowl.
- 2025 season: week 4 is NFC vs AFC, week 5 is SEA vs NE, the Super Bowl.
- 2026 season, the one we are in: ESPN's calendar has only four playoff weeks. Week 4 is labeled Super Bowl and holds event 401873270, Super Bowl LXI, 2027-02-14. Week 5 is empty.

FINDINGS, MOST SEVERE FIRST

1. HIGH, blocks shipping. This season's Super Bowl odds are never stored.
File: lib/nfl-playoff-weeks.ts:8-9, 20 and 43-45. Used at lib/sync-nfl-odds.ts:175.
Scenario: the code always asks ESPN for week 5 when it wants the Super Bowl. For the 2026 season week 5 is empty and the game is in week 4. The sync records "ok, 0 games", raises nothing, and nfl_game_odds never gets the row. The settled line pass reads its games from nfl_game_odds, so it stores no line either, and the Super Bowl gets no game card. The build report's statement that the Super Bowl is ESPN week 5 was true for 2024 and 2025 and is false now.
Exact change: ask both weeks for round 4 and keep the game with two real teams. The team code filter already drops the Pro Bowl and TBD games.
In lib/nfl-playoff-weeks.ts replace espnScoreboardWeek and ESPN_SUPER_BOWL_WEEK with:

    /** ESPN gives the Pro Bowl its own week in some seasons, so the Super Bowl is its week 4 or its week 5. */
    export function espnScoreboardWeeks(seasonType: string, week: number): number[] {
      return seasonType === "post" && week === SUPER_BOWL_ROUND ? [4, 5] : [week];
    }

In lib/sync-nfl-odds.ts replace lines 175 to 190 with this order of work: fetch every week in espnScoreboardWeeks(seasonType, week) one after another; join the games from the answers that were not null; apply the team code filter for post; if no game is left and any answer was null, record the round as failed exactly as now; otherwise carry on. Treating "one answer failed and nothing usable came back" as failed keeps the rule that a failed request is not an empty answer.
Correct the header comment in lib/nfl-playoff-weeks.ts.
Tests: lib/sync-nfl-odds.test.ts "stores all four rounds" asserts ESPN weeks 1, 2, 3, 5, so it locks the bug in. Its mock also returns a real game for every week. Replace with two cases: Super Bowl in week 4 with week 5 empty, and Pro Bowl (AFC at NFC) in week 4 with the Super Bowl in week 5. Add a third where one of the two requests fails and the other has no real game, which must report round 4 as failed.
Cost: five requests at most. Worst case 100 seconds of timeouts against a 120 second limit. That still fits, because the line pass starts nothing after its deadline. Update the route comment to say five.

2. HIGH, time sensitive, in a file outside this diff. The nightly stats sync may store no playoff stats.
File: lib/sync-sleeper-stats.ts:143-164 and 176-177.
Is the risk real: yes, but whether it happens is not known. The sync asks for whatever week Sleeper's live state reports. lib/relays/week.ts:187-188 says Sleeper restarts at 1 in some seasons and continues from 19 in others. I could not check what the state says in January. If it says 19, the sync asks for weeks 19 and 18, gets two normal empty answers, stores 0 rows and reports success. If it says 1, it works. The stored playoff rows do not prove the nightly path, because the backfill wrote them.
What a reader would see: with no box scores the edition has no game cards, and the top scorers tables are empty. The tables are still built with no rows, so validation passes and nothing warns the owner.
Exact change, for the nightly run only (no week named), so it does not depend on Sleeper's number:

    const weeks: number[] = [];
    if (seasonType === "post" && opts.week === undefined) {
      // Sleeper's playoff stats answer to the round, 1 to 4, whatever week its live state reports.
      for (let r = PLAYOFF_ROUNDS; r >= 1; r--) weeks.push(r);
    } else {
      (the existing lookback loop)
    }

Import PLAYOFF_ROUNDS from lib/nfl-playoff-weeks.ts. A round not yet played answers empty and writes nothing. Four requests a night in place of two.
The other task's uncommitted change in the same file adds a snap count warning that tests w < week at line 222. That comparison is wrong once the weeks are rounds. Because the rounds run from last to first, use: finished = seasonType === "post" ? a later round already had entries : w < week.
Add tests for state post week 19, post week 1 and post week 22: each must ask for 4, 3, 2, 1.
Apply this together with the other task that has the file open, not over it.

3. HIGH for the week 22 edition, needs the owner. No edition covers the Super Bowl with its scores, and week 22 has no game.
Files: lib/relays/week.ts:33 and 172, lib/brief-desk/cadence.ts:166, 208-214 and 227-229.
The builder is right about the calendar. Season start is 2026-09-09, so week 1 opens Tuesday September 8. The desk settings in the database are Tuesday at 9 AM Eastern.
What the site would publish as built:
- Tuesday January 19: week 19, the wild card round (January 16 to 18).
- Tuesday January 26: week 20, the divisional round.
- Tuesday February 2: week 21, the conference championships (January 31).
- Tuesday February 9: week 22, covering February 2 to 9. No NFL game that week. It would be a full in-season edition called "Playoffs Week 22" with empty top scorers tables, a stat tile reading "no data", no game cards and the 3,000 word minimum still enforced.
- Tuesday February 16: the Super Bowl (February 14) falls in calendar week 23, which the desk treats as off-season. It would publish an off-season edition for February 1 to 16 with no scores or game cards. It also repeats news already covered by weeks 21 and 22.
- If week 22 were rebuilt after the Super Bowl it would show that game as week 22 even though the period closed five days before it.

Decision for the owner, in plain words: the Super Bowl is played two weeks after the conference championships. What should the Brief do?
- Choice A, my pick: one Super Bowl edition. Nothing on February 9. The week 22 edition covers both weeks and publishes on February 16 with the final score and the game card.
- Choice B: keep one edition every week. February 9 is a news and preview edition with no scores, and February 16 is a new week 23 edition with the Super Bowl.
- Choice C: leave it. A thin edition on February 9 and an off-season edition on February 16 that has no Super Bowl scores.

Exact fix for choice A. No stored week number, slug rule or 1 to 22 limit changes, and storedWeek(post, 22) = 4 becomes correct as it stands:
- lib/relays/week.ts: add POST_SEASON_CLOSE_INDEX = LAST_POST_SEASON_WEEK + 2 (24, the window that opens when the Super Bowl edition closes). At line 172 test n < POST_SEASON_CLOSE_INDEX and return week Math.min(n, LAST_POST_SEASON_WEEK).
- lib/brief-desk/cadence.ts line 166: run the in-season branch for n from 2 to POST_SEASON_CLOSE_INDEX. closedWeek is n - 1 up to n = 22, 21 when n = 23, and 22 when n = 24. The period runs from weekOpen(closedWeek) to weekOpen(closedWeek + 1), except week 22, which runs to weekOpen(24). nextClose is weekOpen(n + 1), except at n = 22, where it is weekOpen(24).
- cadence.ts periodForWeek line 229: the end for week 22 is weekOpen(24).
- cadence.ts line 209: compare with POST_SEASON_CLOSE_INDEX.
- cadence.ts off-season branch, when n > 24 and the state is still on this season: start the period at the later of the previous close and weekOpen(24). If the close itself is at or before weekOpen(24), return period null with the next close. Without this, February 23 publishes an off-season edition for February 1 to 16 over the same news.
- Tests in cadence.test.ts and week.test.ts for February 2, 9, 16 and 23 and March 1, 2027.

Exact fix for choice B: LAST_POST_SEASON_WEEK = 23; storedWeek and statWeeks return no stored week for 22 and round 4 for 23, siteWeek(post, 4) returns 23, and the four callers handle "no games this week". Raise the limit of 22 in lib/brief-desk/override.ts:26, lib/brief-desk/draft-schema.ts:86, lib/relays/feed-params.ts:83 and app/admin/brief-desk/relays/page.tsx:60. Add the same off-season clamp. Week 22 would also need the word minimum and the top scorers block relaxed. This is more work than A.

One unknown for A and B: both need Sleeper's state to still name the 2026 season start on February 16. If Sleeper moves to 2027 the day after the Super Bowl, the edition is not offered. I could not check this. Look at the state on February 15.

4. MEDIUM. The stored Brief prompt still demands a projection report, and the length floor does not fit late rounds.
Files: beacon_settings key bd_brief_instructions, lib/brief-desk/instructions-seed.ts, lib/brief-desk/validate-draft.ts:119-122 and 372-374.
Would a playoff edition fail validation: not for leaving the report out. The validator asks for that block only when the bundle built the dataset (validate-draft.ts:359), and the bundle now omits it. It would fail if the run obeys the prompt and places the block, because the dataset is not offered (validate-draft.ts:226-227). The prompt tells the run to do so in two places: instruction 4c, and instruction 8, "carries at least ... one projection_report block". The run is told to read the rejection and resubmit, so it can recover, but the first post is likely to be refused or to describe projections that do not exist.
Exact change, in the database value and the same text in instructions-seed.ts, with a numbered migration as 0334 did:
- End of 4c add: "When the bundle has no projection_report dataset (the playoffs, when no projection is published), leave this section and its block out and do not write about projections."
- Instruction 8: change "one projection_report block" to "one projection_report block when the bundle has that dataset".
Length: the in-season minimum is 3,000 words as a hard error. Week 21 has two games and the Super Bowl one, so about 160 and 80 words of recaps against roughly 1,200 for a full slate. The run would have to pad or be refused. Suggested change: a playoff range of 1,500 to 5,500 in WORD_RANGES used when phase is post, and the same figure in instruction 5. This is an editorial number, so the owner should confirm it.

5. LOW. The switch to the playoffs depends only on Sleeper's state.
File: lib/sync-nfl-odds.ts:112-121.
When it happens: on the first daily run (13:15 UTC) after Sleeper's state reads post, or regular with a week above 18. Until then the run asks for regular weeks 18, 19 and 20. ESPN answers 19 and 20 with nothing, so nothing wrong is stored. Wild card teams are known on the night of January 10 or the next morning and the first game is January 16, so there are about five daily runs of slack. If Sleeper stayed on week 18 all week, the wild card lines would be missed and could not be recovered, because a kicked-off game is never written.
Optional hardening: when the state is regular week 18, also run round 1 of post. Not required to ship.

6. LOW. A playoff run that finds only TBD games reports "no games published by ESPN".
File: lib/sync-nfl-odds.ts:192-196 and 273-276.
fetched is set to 0 after the filter, so the ledger says ESPN had nothing. Record answer.length as fetched and word the reason as "no playoff matchup is decided yet". This also makes the fault in finding 1 visible next time.

7. LOW. Test gaps.
- playoff-weeks.test.ts runs the real reads and proves the week 19 mapping, but covers week 19 only. Add weeks 21 and 22 against rows for rounds 3 and 4, so an off-by-one or an overlap shows up.
- sync-nfl-game-lines.test.ts checks which seasons are read and never captures a post game. Add one candidate and check that the stored row carries season_type post and the round.
- No test covers a failed round beside successful ones in the playoffs.

CHECKED AND CORRECT
- Weeks 19, 20 and 21 map to rounds 1, 2 and 3 in stats, finals, stat extras, season grading, odds and lines. Slugs, titles, dataset week labels, projections and the manager ledger keep the site number. A week 19 to 21 edition reads exactly its own round. The two numberings cannot collide.
- Season grading used to match playoff round 1 points to regular week 1 projections. siteWeek fixes that.
- Every other reader of nfl_game_odds filters correctly: build-beacon-projections, nfl-week, power-pulse/load, projection-run-window, season-schedule, sync-nfl-weather, waiver-wire/slate and season-pulse/load use the regular season, and nfl-game-environment takes the season type from its caller. nfl_game_lines is read only by the Brief loader, which filters by season type, and by its own sync. The week check on both tables allows 1 to 25.
- Off weeks and TBD: teams with a bye have no game row, and undecided slots are dropped. They appear on the next daily run after ESPN names both teams.
- Failure handling: one failed round leaves its rows alone and is listed in failedWeeks. All rounds failing throws. A game that has kicked off is not rewritten.
- The settled line pass reaches week 18 after the switch and the Super Bowl after the season rolls over, inside its 14 day limit. The daily run is at 8:15 AM Eastern, before the 9 AM Tuesday close.
- The projection report is left out, not shown as zero. Cards say "No projection". The projection beat and miss awards are skipped when nobody is projected.
- "No projection is published for week N." follows CLAUDE.md: it is in words, is not a zero, names no outside source and uses plain ASCII.
- No sync canary was weakened, no backfill was scheduled, and paged reads keep a stable order.

CHECKS RUN
- npx vitest run lib/brief-desk lib/sync-nfl-odds.test.ts lib/sync-nfl-game-lines.test.ts: 12 files, 110 tests passed. They pass with finding 1 present.
- npm run typecheck: clean.
- Not run: full suite, lint, build, a live cron run.
