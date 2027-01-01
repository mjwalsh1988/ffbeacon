# MD-T100 review: injury history

Do not run the live build before H1 and H2 are fixed. Both tables are still
empty, so nothing wrong is stored.

## Part 1: findings

### H1 (high) lib/injury-history/build.ts:88, almost every missed game is thrown away

loadSeason skips a row with no metadata.date. A player with no projection that
week has date null and opponent null, and an injured player normally has no
projection. The filter drops the rows the feature exists to count.

2026, weeks 1 to 16, source sleeper:

- 5,979 rows say Out, IR or PUP. 338 have a date and are counted. 5,641 (94
  percent) are dropped.
- Players with 2 or more such weeks: 870. The build sees 44.
- 938 of the 1,111 players who really missed a game to injury would have no
  missed game counted (shown as zero, or absent from the tables).
- Examples, missed weeks with no game played against what the build counts:
  Jaxson Dart 13 and 0, Jalen Hurts 10 and 0, Davante Adams 9 and 0,
  De'Von Achane 12 and 1, Lamar Jackson 10 and 1.

The dry run covers 1,648 players. The rows hold 2,520. The tests miss it because
every mocked row has a date.

Fix: decide "played" from the game, not the row. Every 2026 row has a game_id,
and all 272 games have at least one dated row, so build game_id to latest date
from the season's rows first and use that (4 games carry two dates; take the
later). Add a test with an IR row whose date is null. Bye weeks have no row, so
they are not counted by mistake.

### H2 (high) lib/injury-history/build.ts:82, games the player played are counted as missed

The stored status can be from after the game: a player hurt during a game reads
Out or IR for the week he played. 196 of the 5,979 rows have
player_stats.gp > 0. Of the 338 rows counted today, 132 are games the player
played. Every week from 1 to 16 has some.

Example: Tom Kennedy, 2026 week 5, status Out, gp 1.

Fix: a missed game needs Out, IR or PUP and no player_stats row with gp > 0 for
that player, season and week (regular). Do not require a gp = 0 row: 2,112 Out
rows have no stats row at all. Page the stats read. Add a test.

### M1 (medium) lib/injury-history/levels.ts:114, a new season's first week looks like a snapshot

After one played week every player has one status, so nothing can vary. With 20
or more players listed, the season is called a snapshot and left out, and it
still takes one of the three places (build.ts:115). After week 1 of 2029 the
build would count 2027 and 2028 only, so a level 3 earned by three seasons drops
until enough statuses have changed.

Fix: judge only a season with at least two played weeks (three is safer). Test
one week with 25 players listed.

### M2 (medium) lib/injury-history/read.ts:80, an old level never expires

The build only upserts. A player with no row in any counted season is not
rewritten, and the reader checks season rows against that player's own old
counted_seasons, so both agree and stay.

Failure case: last rows in 2028, level 3 from 2026 to 2028. In 2032 the reader
still returns level 3 and those seasons.

Fix: also upsert an empty summary (level null, limited history true, current
counted_seasons) for every player_injury_levels row the run did not produce.
No delete is needed.

### L1 (low) app/api/cron/sync-weekly-projections/route.ts:95, a hang is not contained

A thrown error is caught and reported as a failed step, so it cannot fail the
sync. A hang can: the build shares the 285 second budget, and running past it
records the whole run as failed and returns 500, although the projection rows
are already saved. Fix: wrap the build in withTimeBudget with the time left,
less a margin.

Run time is otherwise fine. The daily sync takes 7 to 11 seconds now (160 runs:
95th percentile 43, longest 82). The dry run took 14 seconds from this machine,
start-up included. H2 adds up to about 120 pages of stats (three seasons of
about 40,000 rows) unless the read is limited to the counted seasons.

### L2 (low) lib/injury-history/build.ts:8, comment is wrong

It says the FF Beacon rows mirror the Sleeper statuses. injury_status is null on
all 39,643 FF Beacon rows. That is the real reason to name the Sleeper source
outright, and it is a good one.

### L3 (low) lib/cron-runs.ts:349

The admin description of this job should say the daily run also rebuilds injury
history. I did not read the full existing text (the line was cut).

### Checked, no finding

Policies, grants and RLS: anon can select both tables, and anon and
authenticated have no write grant. Thresholds and boundaries match 12.16, and
the saved admin values are 2, 2 and 12. Status strings match the stored ones
(Questionable, IR, Out, PUP, Doubtful, NA, Sus, DNR, Active). Page order is
unique. Zero rows throws. .in() lists are chunked at 200. The reader uses
sleeperMeta, as the player profile does. A derived rebuild after the sync is the
right place; no backfill is scheduled.

## Part 2: are the old statuses real?

The builder is right. My own queries, all rows, dated or not:

| Season | Players | With a status | Status changes |
| --- | --- | --- | --- |
| 2020 | 1,785 | 268 | 0 |
| 2021 | 1,651 | 271 | 0 |
| 2022 | 1,668 | 281 | 0 |
| 2023 | 1,417 | 256 | 0 |
| 2024 | 2,152 | 307 | 0 |
| 2025 | 2,060 | 290 | 0 |
| 2026 (to week 16) | 2,520 | 1,286 | 1,134 |

Every row with a status in 2020 to 2025 was last written on 2026-09-24. Known
cases: Christian McCaffrey played 4 games in 2024, Malik Nabers 4 in 2025, Joe
Burrow 8 in 2025. All three have a null status on every row of those seasons,
and have rows only for the weeks they played.

The builder's 2026 figures (556 with a status, 521 changing) are lower than mine
because of H1. The conclusion holds.

### Can games missed come from games played?

Yes, as "did not play". player_stats.gp gives games played, back to 2020 (16
team games in 2020, 17 since). A played game with null points has gp 1.

Do not count gp = 0 rows. They are incomplete: Nabers has none for the 2 games
he missed in 2024. Use team games minus games played.

QB, RB, WR and TE:

| Season | Players | Changed team | Never played | One team, played | Missed 2 or more | Played 8+ and missed 2+ |
| --- | --- | --- | --- | --- | --- | --- |
| 2023 | 838 | 70 | 203 | 594 | 379 | 218 |
| 2024 | 841 | 65 | 210 | 586 | 377 | 215 |
| 2025 | 848 | 84 | 204 | 591 | 393 | 218 |

It cannot tell injury from: a healthy backup, an inactive player, a suspension,
a practice squad stint, a late signing, or a rest week. Real cases: Kirk Cousins
2025 shows 7 missed and was on the active roster every week; Rashee Rice 2025
shows 9 missed, and nflverse has him on a different reserve code (R40, which I
read as suspended) for the first 6.

How often it would mislead, tested on 2026 where the true status is known: for
the 407 QB, RB, WR and TE projected to score in week 16, 1,210 listed weeks were
not played and 649 (54 percent) were injuries. A flag built on it would call
backups injury risks.

## Part 3: options

### (a) Wait

Levels 2 and 3 start in 2027, once two played weeks or more exist. Work: only
the fixes above. Until then the card says "Limited history".

### (b) Games missed from games played

Seasons 2020 on, no new source. Work: a build over player_stats with handling
for team changes, tests, and new wording throughout: "Missed 9 games in 2024"
with "for any reason", no "Injuries" heading, no "Repeat injuries" or "High
risk". Levels built on it would be wrong for backups (46 percent of missed
weeks above were not injuries), so it can only be a plain fact on the card.

### (c) nflverse files, free (recommended)

Checked by downloading the 2023 to 2026 files:

- License: the nflverse-data repository carries CC BY 4.0. Commercial use is
  allowed with credit and a license link. The nflreadr site also says NFL data
  belongs to its owners. The site already uses nflverse for Long Shot, and
  the editorial policy names it for historical rosters only, so that sentence
  needs injuries added.
- Injury reports: injuries_YYYY.csv, 2009 to 2026, about 0.7 MB each, updated
  today. Fields: gsis_id, week, team, report_status (Out, Doubtful,
  Questionable), body part, practice status.
- The injury file alone is not enough. It mostly leaves out players on injured
  reserve: Joe Burrow 2023 has one Out week and missed 7. The second file,
  roster_weekly_YYYY.csv (release notes: back to 2002, about 15 MB each),
  carries the weekly reserve code.
- Together, missed weeks for known cases: McCaffrey 2024 12, Burrow 2023 7 and
  2025 9, Jefferson 2023 7, Nabers 2025 13, Chubb 2023 15, Prescott 2024 9,
  Cousins 2025 0. A cross-check against games played is still needed: Rodgers
  2023 and Prescott 2024 match the games they missed only if Out weeks are
  included.
- Player ids: the roster file has gsis_id and sleeper_id on each row (12,922 of
  13,689 skill rows in 2025). Our history_players table already links gsis_id
  to players for 405 of the 407 players above. players.metadata is no use for
  this: only 89 of 444 relevant players have a gsis_id there.
- Effect with the plan's thresholds, 2024 to 2026: 37 of those 407 at level 2
  and 32 at level 3. That list leaves out players hurt right now, so the real
  count is a little higher.

Work: one additive migration for a table of weekly injury absences (player,
season, week, status, body part, metadata with the full original row, public
read, service role write, named for the data); one idempotent script for 2024
and 2025 that reuses the Long Shot CSV reader and upserts on player, season and
week; the build reads that table for seasons before 2026 and the daily rows from
2026 on; the credit line; tests. Never scheduled. No change to the levels, the
wording or the flag.

Not verified: an official key to the reserve codes. From known cases R01 is
injured reserve, R04 the unable to perform list, R48 designated to return, and
R40 looks like suspension. Count only R01, R04 and R48 unless a key is found
(R05 and R27 may be non-football injury or illness). I did not check any season
before 2023, or legal terms beyond the license file.

Recommendation: (c), after H1 and H2. It gives real levels 2 and 3 now, for no
money, from a source the site already uses. If the owner declines, choose (a).

## Checks run

- npx tsc --noEmit -p . clean
- npx eslint on lib/injury-history, the script and the cron route clean
- npx vitest run lib/injury-history and the cron route test: 4 files, 23 passed
- npx vitest run lib/projections and lib/cron-runs.test.ts: 14 files, 230 passed
- npm run build:injury-history -- --dry-run, twice: same output as the builder's
