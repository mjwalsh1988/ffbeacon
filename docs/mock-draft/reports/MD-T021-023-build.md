# MD-T021 and MD-T023: pool loaders and rookie pick values

## Files

- Changed: lib/mock-draft/rookie-picks.ts and rookie-picks.test.ts
- Created: lib/mock-draft/pool-build.ts, pool-build.test.ts, pool-loader.ts,
  pool-loader.test.ts

## Interface

- estimateRookiePickValues(buckets, teams, rookieRounds) returns a function of
  { round, slot } for buildRookiePickEntries.
- rookiePickOverallRank(estimatedValue, playerValues) gives the "ranks about
  Nth overall" number, or null.
- createPoolLoaders(adminClient) returns KindLoaders.
- resolvePoolProjectionSource(adminClient) gives PoolInput.projectionSource.
- rookiePickEntries need PoolInput.rookieClassYear from nextRookieClassYear.

## Decisions where the plan was silent

- Rookie values: each third of a round sits at its mean slot, straight lines
  between neighbors (across rounds), the end lines carry on past the first and
  last thirds, whole numbers, forced strictly down.
- "At least one settled week" is the season clock's currentWeek above 1
  (resolveSeasonClockStrict, the clock behind the start and sit mark). Week 1
  still shows last season.
- Finishes and totals come from player_positional_finishes. Only in TE premium
  are tight ends re-scored from player_stats receptions and ranked again.
- Beat rate is the blended player_projection_accuracy figure for the pool's
  source, via loadAccuracy, shown from 4 graded weeks (MIN_GRADED_WEEKS). The
  TE bonus does not change it.
- "ADP last changed" is the first date of the unbroken run of snapshots on
  which the 50 lowest-ADP pool players had today's numbers.
- The board reports a missing value as 0, so a value of 0 or less becomes null.
- ADP of 999 or more is null. The rookie ADP key is not used.
- Rookie values use the newest capture for the format and class year.
- isRookie is judged against currentNflSeason(), as On The Clock does.

## Smoke run (read only, live database, 12 teams, 4 rookie rounds)

dynasty-ppr-sflex: 650 entries (602 players, 48 rookie picks, all 48 valued),
value 602, ADP 500, production 537, finish 518 (season 2026), beat rate 526,
rookie with no games 13, did not play 71. Projection source sleeper. ADP
unchanged since 2026-12-01. 1.01 = 5862, 1.12 = 3882, 2.01 = 3723. Snapshot is
about 407 KB of JSON and built in 3.7 s. dynasty-ppr-tep-sflex gave the same
counts in 5.3 s with higher tight end totals. Formats listed: Dynasty PPR 1QB,
SF, SF TEP, 1QB TEP.

## Checks

- npx tsc --noEmit -p . : clean at the last run
- npx eslint on the six files: clean
- npx vitest run on the three test files: 43 pass

## Unverified and follow-ups

- Nothing is left out of the drafter stats. Injury stays null (later task).
- draft_value_targets does not record which projection source built it, so
  production follows the source in force at the nightly build, which is the
  resolved one except just after an admin switches engines.
- The throwaway smoke script needed tsx --conditions=react-server.

## Waiting for the owner

- Nothing.
