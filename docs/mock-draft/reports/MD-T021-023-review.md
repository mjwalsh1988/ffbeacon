# MD-T021 and MD-T023 review

Paths are under lib/mock-draft/ unless given in full. No high findings.

## Medium

### M1. The snapshot can name the wrong projection source for production

- Where: pool-loader.ts 138-169 (loadProduction), types.ts 235 (the comment
  that projectionSource is "the one projection source behind the production and
  beat rate figures"), lib/draft-value/build.ts 395-400 and 610-618.
- What the writer does: runBuildDraftValue resolves the source with
  resolveProjectionSourceForWindow (season, from week 1), the same window
  resolvePoolProjectionSource uses. It uses that source for its accuracy rows.
  loadAdjustedProjections then resolves the source again for the points. The
  resolved source is not stored on the row or logged.
- Does it break the rule: not to the letter, because draft_value_targets is a
  derived table and not one of the two named tables. It does break what the
  rule is for, because the snapshot and its cache key state a source nobody
  checked.
- Failure cases:
  - An admin turns the FF Beacon engine on at noon Eastern. Until the next
    nightly build (about 15:02 UTC) a new room says "ffbeacon", has ffbeacon
    beat rates, and has production built from sleeper. The room freezes that.
  - The build's coverage counts are not strict, so one failed count makes the
    build use sleeper while the pool, which is strict, resolves ffbeacon.
  - One format fails in the nightly build. Its old rows stay, from the old
    source, for as long as the failure lasts.
- Today the engine setting is unset, so everything is sleeper and no live
  figure is wrong.
- Fix:
  1. Additive migration: draft_value_targets.projection_source text, nullable.
     Set existing rows to 'sleeper' (the engine setting is unset today).
  2. build.ts: write projectionSource on every row, and pass that same value to
     loadAdjustedProjections so the points and the accuracy cannot differ.
  3. loadProduction: select projection_source and keep only rows equal to
     input.projectionSource. Do this on both the newest-season read and the
     rows read. Rows from another source become null production, which the
     computer already scores as the neutral middle.
  4. Test: rows from another source give production null.
- build.ts and the migration are outside this task's files. The lead needs to
  assign them.

### M2. The build waits on reads that could overlap, 2.7 to 5.5 s

- Where: pool-loader.ts 229-270.
- Measured from this machine with K and DEF on: 5.5 s, 3.4 s, 2.7 s over three
  runs, 61 to 63 requests. The steps run one after another: format, board, ADP,
  clock, then the parallel group, then games.
- Causes, largest first:
  - Games wait for adpLastChanged, which they do not need. In the slow run the
    ADP history read took 2.0 s (1708 to 3731 ms) and held up every games read.
  - Games take 0.9 to 1.8 s: 22 or more requests, four at a time.
  - The clock is read twice (about 170 ms each). It is wrapped in React cache,
    which only shares a result inside a server component render, not in a route
    handler or a cron.
  - ADP does not depend on the board. Finishes, production, format and clock do
    not either.
  - loadRankedBoard also reads trends, steals and pick values, which the pool
    never uses.
- Fix:
  1. Start format, board, ADP snapshot, clock and production together. Start
     finishes once format and clock are in. Start names, accuracy and games once
     the board is in (games also need finishes in TE premium). Let
     adpLastChanged run beside them, awaited only at the end.
  2. Cache adpLastChanged by ADP key and newest snapshot date. The answer can
     only change once a night (see L1).
  3. Games are only needed as a season total per player. A small read-only SQL
     function returning player_id, season, sum(gp), sum(rec) would replace the
     22 requests with one or two. Optional.
  4. Build the pool while the lobby is open, and refresh only the injury fields
     at the start (plan 12.15). Then the owner never waits for it.
- Steps 1 and 2 should bring it to roughly 1.5 s. That is an estimate from the
  timings, not a measurement.

### M3. A stalled stats sync freezes "did not play" for everyone

- Where: pool-build.ts 30-38 (drafterStatsSeason).
- The function returns the current season as soon as currentWeek is above 1. It
  ignores gradedSeason, the newest season with a played game.
- Failure case: week 1 of 2027 ends on Monday night and the stats sync has
  failed all week. currentWeek is 2 and gradedSeason is 2026. Every veteran
  gets missingReason "did_not_play" and null figures, and the room keeps them.
- The existing code on this clock (reliabilityPlayedThrough in
  lib/breakdown/load-extras.ts 353) already checks gradedSeason >= season.
- Fix: use clock.season only when currentWeek > 1 and gradedSeason is not null
  and gradedSeason >= clock.season, otherwise clock.season - 1. Add that case
  to the test table.

## Low

### L1. The ADP history walk has no limit

- Where: pool-loader.ts 103-132.
- Each page covers 20 dates, read one page at a time. ADP has not moved since
  2026-12-01, so it is 2 pages now. If the market stays still until June it is
  about 10 pages in a row, 2 s or more, on every room start.
- Fix: cache as in M2, or stop after a fixed number of days and return the
  oldest date reached.

### L2. An early value below the ones after it pulls every later pick down

- Where: rookie-picks.ts 160-167.
- Order is forced by capping each pick at one below the pick before. The order
  always holds, but the size can be far off when an early point is too low.
- Failure case: thirds of 100, 3000 and 2000 for round 1, 12 teams, give 12,
  11, 10 down to 1. All twelve picks lose their value because of one bad row.
- Real data: 3 of the 2027 captures and 6 or fewer of the 2026 ones were out of
  order. The 2027 ones are all 2026-11-29, superflex, round 4, early 1486 and
  mid 1488. That case comes out fine (1486, 1485, 1484, 1483, 1474). The newest
  captures are all in order.
- Fix: before drawing the lines, average neighboring points that are out of
  order until none are (pool adjacent violators). Keep the current cap for ties.

### L3. The row cap test does not cover every paged read

- Where: pool-loader.test.ts 17-40 and 75-88.
- The cap is real for production and finishes (1,205 rows each). It is not
  reached for games or ADP history. Games are 200 rows per chunk of 100
  players, while live chunks hold up to about 5,000. ADP history is 150 rows.
  Removing the paging from either would still pass.
- order() does nothing in the mock, and eq() passes any column a row lacks, so
  an unstable order or a misspelled filter also passes.
- Fix: give one chunk more than 1,000 games and the history more than 20 dates,
  have the mock sort by the columns passed to order(), and make eq() fail on a
  missing column.

### L4. Tight end ties can break on floating point

- Where: pool-build.ts 95-104.
- Totals are sums of decimals in floating point, compared exactly. Two tight
  ends on the same total can differ in the last digit and get TE12 and TE13
  where the stored table would give both 12.
- Fix: round the total to 2 decimals before sorting and comparing.

### L5. The stored snapshot is larger than it needs to be

- Measured: 459 kB with K and DEF (736 entries). Per field: stats 160 kB (of
  which recentFinishes 70 kB), production 52 kB, entryId 34 kB, playerId 34 kB,
  sortName 18 kB, missingReason 15 kB.
- What can go without losing anything the plan needs:
  - recentFinishes: about 70 kB if removed. The player card table (12.11) needs
    games, points and points per game for the three seasons as well, so its
    route has to read them anyway. If it stays, store finishes as an array
    lined up with one list of seasons on the snapshot: about 12 kB.
  - production: keep only points above replacement, the one figure cpu.ts
    reads, and move the season to the snapshot. Saves about 35 kB.
  - stats.season: one value on the snapshot. Saves about 9 kB.
  - playerId: it is entryId without "p:". Saves about 34 kB.
  - injury null on every row: leave it out until it has a value. About 9 kB.
  - Round ageDecimal and points per game to 2 decimals: about 13 kB.
- Together about 170 kB, so near 290 kB before compression. These change
  types.ts, so decide before the UI is built on them.

## Answers to the lead's questions (no change needed)

- Rookie values by hand, dynasty superflex, 12 teams, capture 2026-12-30:
  1.01 = 5538 + 1.5 x (5538 - 4674) / 4 = 5862. 1.12 = 4122 - 1.5 x 159.75 =
  3882. 2.01 = 4122 - 2.5 x 159.75 = 3723. All match the code. 4.12 = 1342.
- Order: run for 10, 12, 14 and 16 teams and 1 to 4 rounds on live, equal,
  all-1, fully inverted and missing-third inputs. Always strictly down, whole
  and above zero. A missing third is null.
- "Ranks about": 1.01 is about 30th and 1.12 about 63rd in superflex. The
  caller must pass every pool player, not only those still available.
- Beat rate threshold: 4 is the existing rule (lib/breakdown/metrics.ts 145 and
  lib/start-sit/reasons.ts 55, which is imported). The rate is the stored
  blended figure, not worked out again. Not a second rule.
- Season rule: same clock as the start and sit mark. "Above week 1" is the
  plan's "at least one settled week". See M3 for the gap.
- Null points count as zero in rebuild_positional_finishes, and finishes rank
  the whole position. The tight end re-rank uses every tight end too. The board
  drops defenders, so no defender is scored.
- Value 0 or less as missing: right. All 602 QB, RB, WR and TE have a value
  above 0. Only five kickers (ranks 684 to 688) hold a stored 0.
- Formats come from the tables, with display names. Order is overall rank, and
  it agrees with value for every ranked player. K and DEF are left out unless
  the lineup has them.
- Every read that can pass 1,000 rows is paged on a unique order.

## Checks

- npx tsc --noEmit: clean. eslint on the six files: clean. vitest on the three
  test files: 43 pass.
- Live timing and size came from a read-only script kept outside the project.
  It refused anything but GET and HEAD requests.
