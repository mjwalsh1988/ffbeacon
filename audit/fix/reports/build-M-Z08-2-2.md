Batch M-Z08-2-2: issues 122, 123, 125, 242, 285

No schema change, no DATABASE STEP, no DASHBOARD STEP.

## 122 roster full with open spots: built
- lib/breakdown/league-impact.ts uses rosterIsFull from lib/faab/roster.ts.
- Test added in lib/breakdown/league-impact.test.ts.

## 123 tight end premium on every position: built
- lib/breakdown/load-extras.ts: loadReliabilityWeeks takes subjects with positions
  and adds the premium for tight ends only. It is now exported for its test.
- The recent form chart on the player cards reads the same weeks, so it is fixed too.
- Weekly projections were already correct (bonus_rec_te goes by position).

## 125 bye player favored in "This week": built
- Check (read only SQL, season 2026, weeks 5 to 14, QB/RB/WR/TE): 32 bye team weeks
  have 138 projection rows per source, 108 with no opponent and 10 with points. So
  most bye players have no row, a few have one. A row with no opponent is not
  counted as a game when the bye rule is applied.
- load-extras.ts sets projection.idleThisWeek ("bye" or "no-projection") only when
  at least one compared player plays this week. "bye" uses detectOnBye from
  lib/start-sit/load.ts (complete slate required). nextWeek is then the next later game.
- metrics.ts and edge.ts: in the This week lens the idle player gets 0 on Next Game
  and Next Matchup. Design choice: in the other two lenses those two rows are not
  counted for such a pair, so no "Best" badge sits on a player shown as On bye.
  This removes the rows' 2% win-now weight for that pair.
- types.ts: new field idleThisWeek.
- New visitor text: "On bye", "No game projected this week",
  "Next game: Week N vs OPP, X points", "Next game: Week N vs OPP".
- Limit: an idle player can still tie on the other rows (they hold about half the
  weight without a league), and league rows are rest of season figures.

## 242 long trade does work before the limit: built
- Already there from audit 228: a 200 item ceiling before the schema runs
  (lib/signal-check/side-ceiling.ts).
- run-manual.ts now checks settings.maxAssetsPerSide before any format or value
  lookup, with the existing message "Each side is limited to N assets."
  pipeline.ts exports sideLimitError so both use one sentence.
- No schema .max(100): the ceiling above is the backstop, and a test pins that the
  shared schema has no maximum (saved admin cases use it).

## 285 grading on unread settings or rules: built
Already fixed before this batch: settings failure is not memoized; the import's
format reads throw; lib/league-signal-check.ts has throwOnReadError.
Built now:
- run-manual.ts and lib/trade-builder/analyze-league-trade.ts: settings, format and
  rules are read strictly inside the try. A failure grades and saves nothing and says
  "Something went wrong analyzing that trade. Please try again."
- import-actions.ts importAndAnalyze: same for settings (same sentence, new place),
  rules and the ranked board. List actions keep the defaults (verifier: refuse only
  runs and saves).
- settings.ts logs a failed settings read. The default for other callers is unchanged,
  so the trade calculator page and the trade guide do not break.
- grading-format.ts throws on a failed format read, and load-calculator-league.ts
  reads the disabled list strictly. Its callers already catch.
- Callers that store or cache a grade now pass throwOnReadError: lib/league-relay/relay.ts
  (claim is retried), lib/would-you-rather/grade.ts, lib/manager-pulse/load.ts,
  app/api/og/trade/[transaction_id]/route.tsx. app/games/would-you-rather/page.tsx
  catches the throw and shows the existing server_error state.
- app/admin/signal-check/regression-actions.ts and loadRulesetById: a failed read
  returns "The settings or rules could not be read. Please try again." (new, admin only).

Skipped: lib/trade-finder-grade.ts (lines about 224 and 248) still loads settings and
rules without throwOnReadError. It belongs to a later batch. It should pass
{ throwOnReadError: true } to both; its try block already returns no grades.

## Tests
New: lib/breakdown/this-week.test.ts, lib/signal-check/run-manual-reads.test.ts.
Added to: league-impact.test.ts, grading-format.test.ts, import-actions.test.ts.
- breakdown, signal-check, trade-builder, trade-calculator, would-you-rather,
  league-relay, manager-pulse, start-sit and related: 1725 passed (before the last
  test edits); breakdown, projections and guard tests after them: 428 passed.
- ESLint on my files: clean.
- tsc: no errors in my files. Errors seen in files others are editing:
  app/tools/who-should-i-start/page.tsx, components/admin/signal-weights-table.tsx,
  lib/calculate-projection-accuracy.test.ts.
- app/tools/who-should-i-start/page-reader.test.tsx: 7 failures from another
  builder's new load-slates.ts (the test's fake client has no gte). Not mine.
Not checked in a browser or with a screen reader.

## Noticed, not fixed
- app/api/og/breakdown/[a]/[b]/route.tsx passes tePremiumPerReception: 0, so the share
  image scores a TE premium format without the premium.
- app/tools/who-should-i-start/projections-tab.tsx does not mention a bye; it shows
  the next later game with its week number.

## Review fixes

All findings in review-M-Z08-2-2.md applied.
- High (#125): a row is a game only with an opponent or points above 0, so a ruled
  out player is idle. A player known to be out or on bye is marked even when nobody
  else plays, so both of an idle pair count neither row. His next game skips rows
  that are not games. Tests: out against bye, out against a player projected for 0
  with an opponent, bye against bye, null points on a played game read as 0.
- Defenders: the comparison refuses them before the extras load (refusedSlugs in
  lib/beacon-breakdown.ts), so these stored pts columns never score one.
- Transactions page passes throwOnReadError. Its rows already say, unchanged:
  "We could not load the grade for this trade. Try again soon."
- lib/trade-finder-grade.ts reads settings and rules strictly (the format was
  already strict). The report path marks an outage as unread. This replaces
  "Skipped" above. New sentence in components/trade-ideas/trade-verdict.tsx:
  "Signal Check could not be loaded just now. Try again in a moment."
  Trade suggestion cards still show no grade, as before.
- Regression run, admin only, new: "The test cases could not be read. Please try
  again." and "The formats could not be read. Please try again."
- League trade run checks the admin limit before lookups:
  "Each side is limited to N assets."
- Calculator save checks the limit before claiming a save slot. Existing sentences,
  now also given there: "Each side is limited to N assets." and "Something went
  wrong analyzing that trade. Please try again."
- Share picture for a comparison uses the format's TE premium.
- Tests added for each throwOnReadError caller and the Would You Rather page catch.

Checks: 196 test files, 2524 tests, one failure in the new page test's own setup,
fixed and rerun. tsc clean. ESLint clean.

## Second review fixes

- Finding 1: a week stored with availability "out" is not a game, with or without an
  opponent, both this week and in the search for the next game. load-extras.ts keeps
  those weeks in a set beside the rows, so projectPlayerWeek and the injury discount
  are unchanged.
- Tests added in this-week.test.ts: out with an opponent against a bye and against a
  player who plays; a 0 not stored as out still counts as a game.
- Finding 5: the idleThisWeek comment in types.ts now matches the rule.
- Finding 2 (lib/trade-impact/reasons.ts) belongs to another builder; not touched.
- No new visitor-facing sentence.
