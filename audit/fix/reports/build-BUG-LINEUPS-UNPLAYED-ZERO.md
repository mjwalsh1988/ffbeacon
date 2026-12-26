Batch BUG-LINEUPS-UNPLAYED-ZERO: a player still to play shows 0.0 and a shortfall

DATABASE STEP
None. Nothing was written to the database.

Cause
Sleeper's per-player points hold 0 for a player whose game has not started. The
lineups builder and the matchup builder carried that 0 as his score once anybody
had scored, so the page showed "0.0" and the projection as a shortfall.
It is not new in today's release: the lines that print the score and difference
in components/league-lineups/lineup-board.tsx and the score in
lib/league-lineups/build.ts date from 87e2b68a (2026-09-02, git blame).

Rule used
gameClock in lib/league-schedule/win-chance.ts (the win chance's own rule), with
the kickoff from nfl_game_odds. A new awaitingKickoff beside it is true when the
stored points are 0 or missing and the game has not started. It applies only to
a week being played, never to a settled or awaiting-final week. A team with no
game this week (Sleeper schedule) gets no score and is not called unplayed.

What changed
- lib/league-lineups/build.ts, data.ts and lib/league-schedule/matchup.ts: the
  score is null and notPlayedYet is set; types.ts carries the flag.
- components/league-lineups/lineup-board.tsx: "Not played yet", the projection
  stays underneath, no difference and no over or under coloring.
- components/league-schedule/matchup-table.tsx: the cell says it, and the null
  score draws no leading tint.
- components/league-schedule/player-detail-dialog.tsx: Actual points row.
- lib/league-schedule/share-card.ts and the matchup share image: the cell says
  it in smaller type; the "reads 0.0" footnote is gone.
- The matchup preview image already leaves out players with no score.

Totals
The team score is Sleeper's own total. Projected, best lineup and bench gap use
projections for players still to play. Recap and season charts use settled weeks
only. Game Plan reads no per-player points from these builders.

Cache
Neither view is cached with unstable_cache, so there is no key to version.

New or changed visitor-facing words
- "Not played yet" (row, matchup cell, player window, share image)
- "not played yet" (spoken name of the player button)
- "This week is in progress, so the points above are live and a player whose
  game has not kicked off shows Not played yet. The best lineup and the
  difference are held back until the week settles: ..." (rest unchanged)
- Share image footnote: "Live scores from Sleeper, with each projection beside it"
A bye keeps "(BYE)" with "No score". An out player keeps the Out tag and reads
"Not played yet" until kickoff.

Tests
- build.test.ts: before kickoff, live points, live zero, bye, out, settled zero,
  and the set total.
- matchup.test.ts: before and after kickoff.
- lineup-board-unplayed.test.tsx (new): words, projection, no difference, and a
  real zero with its difference.

Checks
- npm run typecheck: passed.
- eslint on the lineups, schedule and share image folders: clean.
- vitest lib and components for lineups and schedule, matchup routes: 35 files,
  356 tests passed.
- npm run verify:idp-invariant: every sampled ordinary league is identical.
- Other work changed other files in the tree while this ran (including
  matchup.test.ts); typecheck and these tests were rerun at the end and passed
  (34 files, 356 tests).
- Full suite, build and a browser check not run.

Noticed, not fixed
- With no kickoff stored for a team that does play, a live 0 reads "Not played
  yet" even if the game is under way, and the lineups lock rule still counts
  that starter as 0 in the set total until points arrive.

Second review fixes
(review2-SHOWN-RATE-AND-UNPLAYED-ZERO.md, four Low findings.)
1. Share image: "Not played yet" is one line in the reading font, the box is 104
   wide, aligned with the projection under it. Drawn with a temporary test (since
   removed) and looked at: one line on both sides.
2. lib/league-lineups/build.ts: a locked starter with no stored kickoff who has
   not played counts at his projection, never 0, and the row says "Not played
   yet". Test added. This replaces the "Noticed, not fixed" note above about the
   lock rule.
3. Tests added for nowMs (data.test.ts), the share card flag, the matchup table
   and player window words, the start/sit card wording, the draft value failed
   read, and both FAAB callers. New files: outlook-shown.test.ts,
   start-sit-card-availability.test.tsx, matchup-table-unplayed.test.tsx. The
   lineups data test's schedule mock now returns null, as the real reader does
   when it has no schedule.
4. prettier run on player-detail-dialog.tsx and matchup-table.tsx.
Checks: typecheck passed, eslint clean, vitest lineups, schedule, draft value,
FAAB and Who Should I Start: 94 files, 1125 tests passed.
- npm run verify:idp-invariant: every sampled ordinary league is identical.
