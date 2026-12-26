# Build report, batch M-Z10-4-1

All four issues were still open in the code (checked against the current files). All four are built.

## 151, pickup advice naming the wrong lineup spot

- lib/league-lineups/build.ts: BuiltLineup has an optional fillSlotIndex, the slot behind each fill token. It is set only when a locked starter holds a slot, the same pattern as lockedSlotCount. With no lock it equals projectableSlotIndex(slots), and the captured golden files do not change.
- lib/league-lineups/data.ts: buildWaivers labels the seat through fillSlotIndex.
- Test: lib/league-lineups/data.test.ts, live week with the QB locked, the pickup is labeled WR.

## 150, "0th" on decisions

- numberOrNull in season-data.ts and season.ts and finiteOrNull in data.ts return null for null or undefined.
- components/league-lineups/season-context.tsx already handles null ranks and was not changed. After weeks 1 and 2 it now shows its existing sentence "Ranks fill in once enough weeks have settled to compare teams fairly."
- finiteOrNull in data.ts: a settled week with no official score now falls back to the summed set total, and an opponent with no stored points reads as unknown.
- Tests: new season-data.test.ts (null rank and efficiency), one case in season.test.ts.

## 307, toughest calls emptied by one failed read

- lib/start-sit/toughest-calls.ts: the rankings and availability reads throw on error, so unstable_cache stores nothing. loadStartSitToughestCallsCached catches it, logs, and returns an empty result for that request.
- Test: new lib/start-sit/toughest-calls-load.test.ts.

## 306, failed rostered-percent rebuild recorded as success

- lib/waiver-wire/roster-rates.ts: refreshRosterRates throws when the season read fails, the league count fails, or any season's rebuild errors (after trying every season). refreshRosterRatesForSeason is unchanged and still returns its error.
- app/api/cron/recalculate-derived/route.ts: the existing catch reports it. Only the waiver board input check and its comment changed.
- scripts/calculate-roster-rates.ts needs no change: its main().catch prints the thrown error and exits 1.
- Nights that failed without notice will now mark the run failed and send the alert email.
- Tests: new roster-rates.test.ts, route.test.ts updated.

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on the changed files: clean.
- npx vitest run lib/league-lineups lib/waiver-wire/roster-rates.test.ts lib/start-sit/toughest-calls app/api/cron/recalculate-derived : 17 files, 204 tests passed.
- The Lineups loader is a League Pulse loader: npm run verify:idp-invariant still has to be run. It was not run here.
- Not checked in a browser or with a screen reader.

No new visitor-facing text. No DATABASE STEP or DASHBOARD STEP.

## Noticed, not fixed

- app/tools/who-should-i-start/toughest-calls.tsx (another builder's area): an empty grid reads "Week N's projections are not published yet...", which is what a failed read shows for that one request. It needs an "unavailable" flag on the result and its own sentence.
- lib/league-lineups/season-data.ts ignores the errors of its ledger and matchups reads, so a failed read can show as "No week of this season has settled yet."

## Review fixes

Medium (#307): loadStartSitToughestCallsCached returns null on a failed read. page.tsx passes null through and builds no closest calls from it. toughest-calls.tsx says:

- "The toughest calls could not be loaded. Reload the page to try again."

Low 1: with the season known and no format or rankings source, the page passes null and what is missing:

- "There are no toughest calls to show, because no scoring format is available right now. Reload the page to try again."
- "There are no toughest calls to show, because no player rankings are available for this scoring format right now. Reload the page to try again."

Low 3: components/league-lineups/week-recap.tsx, a named opponent with blank points:

- "You scored {points}. The points for {team name} are not available, so there is no result to report."

The other lines in page.tsx from batch M-Z10-2-1 were not touched.

Checks: vitest on lib/start-sit/toughest-calls, app/tools/who-should-i-start, components/league-lineups and lib/league-lineups: 38 files, 349 tests passed. eslint clean. tsc has one error in a file not touched here: components/admin/brief-desk/edition-review.test.tsx(35,4), missing articleTitle.

## Left for a follow-up

- Low 2: lib/league-lineups/season-data.ts ignores the errors of its ledger and matchups reads (audit 1231 and 1233; give both to one builder).
- The first "Noticed, not fixed" item above (the false "not published" sentence) is now fixed.
