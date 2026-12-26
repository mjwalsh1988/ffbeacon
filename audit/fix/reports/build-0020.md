Issue 20: a week the player already missed shown as his next game

Status: built. Not committed, not checked in a browser.

What the issue was
The player profile treated every week without a stat line as still to come. A missed
past week stayed as "Next game" and counted in the rest of season total, per game
average, weeks left and the summary sentence.

Files changed
- lib/player-profile.ts: ProjectionClock, upcomingProjectionRows(), clock argument on
  summarizeProjections().
- lib/player-profile/game-log.ts: finishedGameWeeks().
- components/player-profile/overview-tab.tsx, stats-tab.tsx: pass the clock and the
  finished games.
- components/player-profile/weekly-projections.tsx: handles no upcoming points.
- lib/player-profile-projections.test.ts: cutoff tests.
- lib/player-profile/finished-game-weeks.test.ts: new.
- components/player-profile/weekly-projections.test.tsx: new.
- components/player-profile/projection-tabs.test.tsx: new, checks both tabs.

Design
- The week comes from lib/start-sit/clock.ts, read outside the day-long cache.
- In the live week, a week is also dropped 4 hours after his team's kickoff. A 12:00 AM
  Eastern kickoff is a placeholder and is ignored.
- An earlier season has no upcoming weeks. Nothing is dropped with no clock, or with
  projections newer than the clock.
- projections.rows keeps every week for the accuracy chart and beat rate.

Review (review-0020.md)
- Applied findings 1, 2, 3, 4, 5, 7 and 8. Finding 6 left as is.
- One addition on 5: the season total replaces the pace total only if the player has a
  played week. A player who never played would otherwise read "Season total 0".

Checked first, read-only (week 16, 2026, Sleeper source, PPR)
- 453 players had at least one finished week treated as upcoming: 2,407 rows, 2,363 of
  them a stored 0.
- 3,329 players have projections; 809 have nothing newer than an older season, 18 of
  them with an unplayed old week (12 from 2024, 6 from 2025). Now fixed.

Behavior changes the owner will see
- Missed finished weeks, and a finished game in the live week, are gone from "Next
  game", the totals, per game, weeks left, the week buttons and the top summary.
- A player who has not played yet reads "Rest of season" once week 1 is over.
- When no upcoming week has points, the statistics card reads "<source> projected
  points, <scoring> scoring. No upcoming projections for this player." with no 0.0
  total, weeks left or week buttons.
- After week 18, the overview "Projected points" panel is hidden and the top summary
  drops its projection clause.
- A player whose projections are all from an earlier season no longer has a statistics
  projections card at all.
- After week 18, "Pace total" becomes "Season total" for a player who played, and the
  line "actual overlays as games play" is gone. The existing figure caption under it
  reads "<difference> (<percent>%) vs <projected> proj". A player who never played
  keeps the existing "Pace total", "--", "no games played yet".

Deviations
- The verifier said to drop nothing when the clock names another season. Per the review,
  an earlier season is now treated as over.
- The statistics card shows whenever the current season has any projection rows, so the
  accuracy chart and beat rate survive week 18.
- The "has not yet projected a week this player has played" note shows only if the
  player has played.

SQL and migrations
None needed.

Related, found and not fixed
- "Rest of season" versus "Full season" goes by whole weeks, so a player who has not
  played reads "Full season" during week 1 even after their week 1 game has been dropped.
- projection-outlook.tsx still says "on file" (issue 757 covers that wording).
- The beat rate still uses Sleeper's week (review finding 6).
- Per the review, Who Should I Start and Breakdown appear to have no finished-game check
  in the live week.

Not done
- progress.md not updated. No full test suite or build. Not checked in a browser.

Checks (final run)
- vitest: player-profile-projections, lib/player-profile, components/player-profile,
  app/players, league-projections, raw-column guard: 13 files, 128 passed.
- npm run typecheck: clean.
- eslint on the nine files: clean.
- verify:idp-invariant: not run, no League Pulse loader or engine touched.
