# MD-T104 fix report: past injury history

Nothing was written to the database. The backfill and build were run dry only.
M1 (level 3 rule and default thresholds) was not touched; it waits for the owner.

## Fixed

- H1: Questionable or Doubtful plus roster status INA now counts, unless every
  reason is personal or "Not injury related" (weekly-reports.ts).
- M2: parseInjuryThresholds uses the default above 18 games in a season, 2
  repeat seasons and 54 total (levels.ts).
- L1: RES with code A01 is injured reserve.
- L2: a reason starting "personal" is not an injury.
- L3: partial backfill is refused by the build (see below). The reviewer said no
  code was needed; the brief asked for it.
- L4: editorial policy line now reads "Historical rosters in the games, and the
  2024 and 2025 injury history on player cards, come from the nflverse data
  releases".
- L5 (noted only, 2026 path unchanged): the roster file has Puka Nacua suspended
  (R40) for 3 weeks of 2026 while our status says IR, so he gets 7 games missed
  in 2026. If the file is right, it is 4.

## The McCaffrey figure

The brief expected McCaffrey to stay at 12 in 2024. He is now 13, and 13 is what
the H1 rule should give. Week 1 of 2024: listed Questionable (Calf), roster
status INA. The reviewer's own example list also reads "McCaffrey 13, 0, 0".
He missed weeks 1 to 8 and 14 to 18.

## Partial backfill check (decision, no migration)

- After its last batch the backfill upserts one row per season again with
  metadata.load.complete = true. A batch write drops the flag from the rows it
  replaces, so a run that stops part way leaves a season without it.
- The build (dry or real) throws if the table has any rows and either 2024 or
  2025 lacks the flag. An empty table behaves as before.
- In the nightly job a throw leaves the earlier injury history in place and is
  reported under injuryHistory; the sync itself still succeeds.
- If the one flagged row's player is ever deleted, the build will refuse until
  the backfill is run again.
- A side effect: a table with only one season loaded is now refused, where
  before the other season was left out. Three build tests were given the flag
  and the preview test was rewritten.

## Dry run counts

Backfill:

- 2024: 10,462 of 10,656 player weeks matched, 6,187 missed (was 5,668).
- 2025: 10,633 of 10,772 matched, 6,680 missed (was 6,256).
- 21,095 rows would be upserted. Match rates unchanged.
- Spot checks 2024, 2025: McCaffrey 13, 0; Chubb 9, 1; Prescott 9, 0; Burrow 0,
  9; Nabers 2, 13; Brooks 14, 17; Hockenson 7, 2; Diggs 9, 0; Rice 13, 3;
  Cousins 0, 0.
- Tee Higgins, checked with a scratch script on the same files: 5 in 2024 (weeks
  1, 2, 8, 9, 10), 2 in 2025.

Build (2024 and 2025 read from the files):

- Games missed: 2026 5,783 (unchanged), 2025 6,680, 2024 6,183.
- 3,644 players, 7,273 season rows, 0 summaries cleared.
- History level: none 2,893, level 2 225, level 3 526. Limited history 1,332.
- Ranked players (697): 78 at level 2, 122 at level 3. This matches the
  reviewer's figures for the approved rule with H1 fixed.

## Files

- lib/injury-history/weekly-reports.ts, weekly-reports.test.ts
- lib/injury-history/levels.ts, levels.test.ts
- lib/injury-history/backfill-reports.ts, backfill-reports.test.ts
- lib/injury-history/build.ts, build.test.ts
- app/editorial-policy/page.tsx

## Checks

- npx tsc --noEmit -p . clean.
- npx eslint --max-warnings 0 on lib/injury-history, both scripts and the
  editorial policy page: clean.
- npx vitest run lib/injury-history and the cron route test: 6 files, 128 passed.

## Run order for the lead

1. npx tsx --env-file=.env.local scripts/backfill-player-injury-reports.ts, until
   it prints Done.
2. npm run build:injury-history

## Unverified

- The real backfill, including the completion flag write and the
  metadata->load->>complete filter against PostgREST (tested with mocks only).
  The build after the backfill exercises it: if it runs without "partly loaded",
  the flag was read.
- The editorial policy page was not viewed in a browser.
