# MD-T100 fix report: injury history

## Findings

- H1 fixed. A row's date is its game's date (the latest one when a game has two),
  with the week's latest date as a fallback. Rows with no player id are now read
  too, so they can date a game.
- H2 fixed. A week with a regular season player_stats row with gp > 0 is never a
  missed game. The stats read is paged by range, ordered by id, for counted
  seasons only.
- M1 fixed, with one change to the reviewer's fix. A season with fewer than 3
  played weeks is not judged a snapshot, and it also takes no place in the
  window. Counting it (the reviewer's version) would still push the oldest full
  season out after week 1 and drop a level 3 to 2, which is the failure the
  review describes. Effect: a new season's missed games show from its third week.
- M2 fixed. Every saved player_injury_levels row the run did not produce is
  overwritten with an empty summary. No delete. No change to read.ts was needed.
- L1 fixed. The build gets the time left in the 285 second budget less 15
  seconds. Its outcome is stored as injuryHistory ({ ok, error }) in the cron
  result, not in failedSteps.
- L2 fixed (comment in build.ts).
- L3 NOT fully fixed. The admin description is in lib/cron-runs.ts, which is
  outside the files the brief allows. The route's own header comment is updated.
  For the lead: in lib/cron-runs.ts, job sync-weekly-projections (line 350), add
  to the description: "The 12:00 UTC run then rebuilds player injury history."

## Consequence of L1 to weigh

A failed or hung injury build no longer marks the run as error, so it sends no
alert email and does not show red in admin. It is visible only in the run's
stored result and the server log. An alert would need its own cron job name in
lib/cron-runs.ts.

## Dry run (live database, read only, nothing written)

- 2026: 1,286 players with a status, 1,134 changed, 5,783 games missed.
- 2025 and 2024 left out as snapshots (0 changes).
- 2,520 players, 2,520 season rows, 0 old summaries cleared.
- Levels: none 2,520, level 2 0, level 3 0. Limited history 2,520.
- Run time 24 seconds from this machine, start-up included.

2026 missed games before and after, from a separate read-only SQL query that
agrees with the dry run total:

| Player | Before (of which played) | After |
| --- | --- | --- |
| All | 338 (132) | 5,783 |
| Jalen Hurts | 0 | 10 |
| Jaxson Dart | 0 | 13 |
| Davante Adams | 0 | 9 |
| De'Von Achane | 1 (1) | 12 |
| Lamar Jackson | 1 (1) | 10 |
| Tom Kennedy | 1 (1) | 10 |

## Files

- lib/injury-history/levels.ts, build.ts, levels.test.ts, build.test.ts
- scripts/build-player-injury-history.ts (prints games missed and cleared count)
- app/api/cron/sync-weekly-projections/route.ts and route.test.ts

## Checks

- npx tsc --noEmit -p . clean.
- npx eslint on lib/injury-history, the script and the cron route clean.
- npx vitest run lib/injury-history and the cron route test: 31 passed. Nine of
  them failed before the fix.

## Unverified

- The live build has not been run. The cron path has not run on a server.
- The write path of the cleared summaries is covered by mocks only (both tables
  are empty).

## Waiting for the owner

No SQL.
