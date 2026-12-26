# Investigation: week 16 has no opponent in Bijan Robinson's game log

Date: 2026-12-26. Read only: no code changed, nothing written to the database.

## Cause

The owner's guess is right: the opponent is missing because he is ruled out.

For a week with no stat line yet, the game log takes the opponent only from the player's own weekly projection row. The projection feed leaves the opponent empty for players it does not project, which includes players ruled out. The table shows an empty opponent as "-".

The path:

1. `components/player-profile/stats-tab.tsx:175` (Statistics) and `components/player-profile/overview-game-log.tsx:116` (Overview) both call `buildPendingWeeks`.
2. `lib/player-profile/game-log.ts:144` sets `opponent: r.opponent` from the projection row, with no fallback. This is the defect.
3. `components/player-profile/game-log-table.tsx:317` renders `p.opponent ?? "-"`.
4. The empty value enters at `lib/sync-weekly-projections.ts:489`, which correctly stores what the feed sent.

The season schedule is already loaded and passed to `buildPendingWeeks`. `lib/season-schedule.ts:58-87` reads both teams of each game from `nfl_game_odds` but keeps only kickoff times, so the opponent is discarded.

## Test of the "ruled out" hypothesis

Week 16 projection rows, sleeper source:

- Brian Robinson Jr., ATL, healthy, availability projected: opponent TB.
- Bijan Robinson, ATL, out: opponent null.
- Drake London, ATL, out: opponent null.
- Bucky Irving, TB, out: opponent null.
- Drake Maye, NE, out: opponent null.

Across the source, week 16: 0 of 1,219 rows marked projected have a null opponent, 372 of 375 marked out do, and 898 of 926 marked unprojected do.

## Live rows for Bijan

- `nfl_game_odds`, week 16: TB at ATL, kickoff 2026-12-27 18:00 UTC. The game exists.
- `player_weekly_projections`, week 16, both sources (sleeper and ffbeacon): opponent null, team ATL, availability out, points 0. The sleeper row has game_id 202611602 and injury status Out.
- Week 17: opponent NO. Week 18: opponent CAR.
- `player_stats`: rows through week 15, no week 16 row. Every row read (weeks 9 to 15) has an opponent.

Ruled out:

- Missing game: the schedule row exists.
- Team abbreviation mismatch: all 19,145 sleeper 2026 projection rows that have an opponent agree with the schedule, and so do all 33,660 stat rows for 2026.
- Week numbering: weeks 15, 17 and 18 line up.
- Cache: the stored rows themselves are null, so a refresh would not help.

## Past weeks a player missed

- With a stat row (a "Did not play" row): fine. No 2025 or 2026 regular-season stat row has a null opponent.
- With a projection row but no stat row: same fault. Brian Robinson Jr., week 8, ATL, out, opponent null. The schedule says TB.
- With neither row: the week is left out of the log altogether. 148 past weeks across 51 offensive players, measured against each player's current team. No QB, RB, WR or TE among them has more than 80 PPR points this season (kickers not checked).
- Wrong bye: `game-log.ts:130` adds byes first, from the player's CURRENT team, and they win over the projection row. A player who changed teams can read "Bye week" for a week his team at the time played. Example: A.J. Dillon (now PHI), week 10, row team CAR, out. The schedule has CAR against NO. 114 offensive players have one such week, all in the past.

## Scope

Sleeper rows, 2026 regular season, opponent null and no stat row for that week. Offense means QB, RB, WR, TE and K.

- Week 16: 1,076 players. 531 are offense, and 122 of those are marked out.
- Weeks 17 and 18: 2,199 rows, 1,101 players (564 offense, 101 of them marked out).
- Weeks 1 to 15: 7,181 rows, 1,263 players (635 offense).
- The schedule has the opponent for every one of these rows.

These are rows in the data, not a count of blank cells seen on pages. Defender pages use a separate path that already falls back to the team's slate (`lib/player-profile/defender.ts:182`), so defender rows in the totals should not show the fault. Past-season tabs are unaffected: they show only stat rows.

## Recommended fix

Owner's rule: the opponent shows for every week the team has a game, whether or not the player plays or has a stat row. Only a true bye shows as a bye. The opponent comes from the team's schedule.

1. `lib/season-schedule.ts`
   - Add `opponents?: Record<string, string>` to `SeasonSchedule`, keyed like `kickoffs` (`week|TEAM`). Fill it in the existing loop: home gets away, away gets home. Optional, so existing literals and test mocks still compile.
   - Change the cache key from `season-schedule` to `season-schedule-v2`. The shape changes, and an old cached object could keep the blank for up to an hour after a deploy.
   - Correct the header comment that says the opponent comes from the projections.
2. `lib/player-profile/game-log.ts`, `buildPendingWeeks`: go week by week over the union of `schedule.weeksCovered` and the projection weeks, skipping weeks with a stat row.
   - Team for the week: the projection row's team, or the player's current team when there is no row.
   - The schedule has a game for that team: a game row, with the schedule's opponent and kickoff.
   - The schedule covers the week and that team is not in it: a bye, unless the projection row names an opponent, in which case show that game.
   - The schedule does not cover the week, or could not be read: keep today's behavior (the projection row's opponent if there is one, no bye, no invented row).
3. `components/player-profile/game-log-table.tsx:319`: the screen reader text "not played yet" is added to every such row that is not today's game, including finished weeks. Filling in past opponents makes this more noticeable. For a week that is over, say "No stats recorded". Decide "over" from the row's kickoff and the server's `nowIso`, as `finishedGameWeeks` does.

Stat rows can stay as they are: their opponent is never null and always agrees with the schedule.

Both tabs are fixed by items 1 and 2. No migration and no data repair. Do not fill the column in the sync: `lib/breakdown/load-extras.ts:607` treats a null opponent with zero points as "no game", so stored values could change other features.

Same null elsewhere on the Statistics tab: the upcoming projection card shows "TBD" (`stats-tab.tsx:128`, `weekly-projections.tsx:210`) and the accuracy chart's table shows "-" (`stats-tab.tsx:209`). The owner's rule reads as covering these too. Use one small helper for the schedule lookup in all three places.

### Tests

- New `lib/player-profile/game-log.test.ts` for `buildPendingWeeks`:
  - out player, null projection opponent: schedule opponent shown (the Bijan case)
  - past week, projection row, no stat row: opponent shown
  - past week with neither row: a game row with the opponent
  - true bye: a bye with no opponent
  - player who changed teams: the old team's game shows, not the new team's bye
  - week the schedule does not cover, and an empty schedule: no bye and no invented row
  - a week with a stat row is not repeated
- `lib/season-schedule.test.ts`: the success case uses `toEqual`, so add the expected `opponents` for both teams.
- `components/player-profile/game-log-table.test.tsx`: a finished week with no stats does not say "not played yet".

## Uncertain

- A past week with neither row has no stored team, so the fix would use the current team. For a player who joined midseason that could show a game from before they joined. Limited to the 148 weeks above. The alternative is to leave those weeks out, which departs from the rule as written.
- The live page was not seen. One plain request to it returned HTTP 429, and it was not retried. The cause rests on the code and the live rows.
- The code was read from the working tree while other agents had uncommitted changes in `components/player-profile` and `lib/player-profile.ts`, so line numbers may move.
- No tests were run, as nothing was changed.
