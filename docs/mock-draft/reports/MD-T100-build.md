# MD-T100 build report: injury history as a derived table

## Finding the owner needs: the old seasons are not real history

The plan (12.15) says the weekly statuses for 2020 to 2025 can grade a player's
history. They cannot. Read-only queries on 2026-12-30 show:

- In every season from 2020 to 2025, not one player's status changes from one
  week to another (256 to 307 players with a status per season, 0 varying).
- Each historic status equals the player object stored inside the row: it is the
  status on the day the rows were filled in (July to September 2026), copied
  onto every week of every season. 107 players read as IR in all of 2023, 2024
  and 2025.
- player_stats has the same stamp (most rows that say IR, PUP or Out also show a
  game played), so it is no substitute.
- 2026 is real: 1,157 of 1,307 players with a status change during the season.

Built from the plan as written, about a hundred or more players would have shown
"High risk" for seasons they may have played in full. So the build leaves out
any season whose statuses do not move (20 or more players with a status and
under 5 percent of them changing).

Effect today: only 2026 counts, everyone has limited history, and only level 1
("Hurt now") can show. Levels 2 and 3 start working when a second real season
exists (2027), with no code change. A source of real past injury reports would
bring them sooner (nflverse publishes weekly NFL injury reports; license and
fit not checked). That is a decision for the owner.

## Dry run (npm run build:injury-history -- --dry-run, nothing written)

| Season | Players with a status | Status changed | Used |
| --- | --- | --- | --- |
| 2026 | 556 | 521 | yes |
| 2025 | 221 | 0 | no |
| 2024 | 216 | 0 | no |

1,648 players, 1,648 season rows. History level: none 1,648, level 2 0,
level 3 0. Limited history: 1,648.

## Files

- lib/injury-history/levels.ts, build.ts, read.ts, with levels.test.ts,
  build.test.ts, read.test.ts
- supabase/migrations/0465_player_injury_history.sql (applied)
- scripts/build-player-injury-history.ts
- package.json: build:injury-history
- app/api/cron/sync-weekly-projections/route.ts and route.test.ts
- lib/database.types.ts (regenerated)

## Database

player_injury_history (player_id, season, games_missed, weeks_with_data) and
player_injury_levels (player_id, history_level, counted_seasons,
seasons_with_data, seasons_missed, games_missed_total, limited_history).
Policies confirmed in pg_policies: {table}_select_public and
{table}_service_role_all on both. In a rolled-back call, anon and authenticated
selected from both and were denied insert, update and delete. Both tables are
empty until the lead runs the build.

## Decisions

- Summary is a second table: one row per player, readable in one page, nothing
  repeated across seasons.
- history_level stores 2 or 3 only. Level 1 depends on the status at read time.
  A threshold change takes effect at the next rebuild.
- Thresholds are read from mock_draft_settings settings.injury, with code
  defaults. "All three seasons" is fixed at three.
- Only weeks with a game date before today (Eastern) count. Future weeks carry
  today's status.
- "Last three seasons" are the three newest with a played week, current one
  included.
- A current injury is Questionable, Doubtful, Out, IR or PUP.
- missedBySeason lists only counted seasons the player has rows in, so a season
  with no data is not shown as zero. The UI should word the gap.
- The build upserts only. The reader ignores season rows outside
  counted_seasons, so nothing needs deleting.
- Chained into the daily full run of the weekly projections cron, including a
  skipped run, with failures recorded as failedSteps. There is no npm chain for
  that sync to extend.
- The current status comes from sleeperMeta(players.metadata), the object the
  player profile's injury section reads. The reader returns the raw status;
  wording stays with injuryWords.

## Checks

- npx tsc --noEmit -p . clean.
- npx eslint on the new and touched folders clean.
- npx vitest run on lib/injury-history, the cron route and the guard and naming
  tests: 46 files, 742 tests passed.

## Unverified

- The live build has not been run (the lead runs it: npm run
  build:injury-history). The cron path has not run on a server, and its added
  time inside the 285 second budget is not measured.
- 2026 weeks 1 and 2 have about 143 missed-game rows against about 400 from
  week 3 on. They may also come from a partial or snapshot fill.

## Waiting for the owner

No SQL. One decision: accept limited history until 2027, or approve an outside
source of past injury reports.
