Batch BUG-FALSE-BYE: a player whose team plays reads as on a bye

Nothing committed. Nothing written to the database. Read-only reads only.

# Piece 1: BUG-FALSE-BYE

DATABASE STEP
None.

Cause
As in investigate-LINEUPS-BYE-AND-HYDRATION.md: the opponent came from the
projection row, which is blank for an out or unprojected player, and a blank
opponent was printed as a bye.

Rule used
resolveOpponent in lib/waiver-wire/opponent.ts, unchanged. New lib/nfl-opponent.ts
hands it the week's games (already loaded). Bye only from a slate of 26 teams or
more that lacks the team. A failed or partial slate, or a team code the NFL does
not use (OAK), is "not available". A projected opponent still wins, as on the
waiver wire. MIN_COMPLETE_SLATE_TEAMS moved there; lib/start-sit/load re-exports it.

What changed
- lib/league-lineups/build.ts and lib/league-schedule/matchup.ts: opponent, venue
  and nflGame come from the helper. nflGame is stored only for "bye" and
  "no-team", so other players' objects and the golden files are unchanged.
- Past weeks use the team on that week's row. A player with no row that week
  (every true bye) gets his team from his other weeks, with the game log's rule
  (team-weeks.ts), in one batched read on past weeks only
  (lib/league-schedule/past-teams.ts). A failed read says not available.
- A player with no opponent on his projection row now carries no matchup
  multiplier in Lineups and matchup views. The model never adjusted him, and the
  player window would otherwise say "TB is an average matchup". The board and
  window read "Not available".
- components/league-schedule/format.ts: both formatters take nflGame. Callers
  updated: lineup-board, slot-swap-dialog, roster-moves, matchup-table,
  bench-upgrades, player-detail-dialog, share-card.
- lib/start-sit/load.ts, types.ts and start-sit-card.tsx: the card shows the
  resolved opponent. Defense rank and multiplier still use the projection's own,
  so no figure changes. toughest-calls prints no opponent and was not changed.
- app/tools/who-should-i-start/league-tab.tsx: "Bye" for a missing week (not
  reachable today) is now "No projection".
- "Not played yet" is unchanged. An out player's unplayed game uses his team's
  kickoff (test added).

Cache
Lineups, matchup and Who Should I Start boards are not wrapped in unstable_cache,
so no key needed a version.

Text for the owner to see
- "(opponent not available)"
- "opponent not available" (spoken names and the player window)
- "(no team)"
- "no NFL team" (spoken names and the player window)
- "No projection" (Who Should I Start league tab)
- "(BYE)" and "on a bye" are unchanged and now appear only for a real bye.

Tests
- lib/nfl-opponent.test.ts (new): Hurts, true bye, failed and partial slate,
  free agent, OAK, both formatters.
- lib/league-schedule/past-teams.test.ts (new): past bye, traded player, no read
  needed, failed read.
- build.test.ts, matchup.test.ts: out and unprojected player, kickoff, bye, free
  agent, failed read, traded past week, healthy player.
- lineups-parity.test.ts (the real start-sit loader) and
  start-sit-card-availability.test.tsx: card opponent and words.
- lib/test-week-slate.ts (new): the week 16 games the tests share.

Live check (read only, temporary script, deleted after)
The real loadPlayers, loadProjections, loadGameEnvironment, buildLineupPlayer and
opponentLabel over every rostered player of 1,776 stored 2026 leagues, week 16,
both projection sources:
- blank projected opponent with a game: 773 players (74,471 roster spots). Shown
  on a bye now: 0. All 773 show the scheduled opponent.
- no NFL team: 792, all read "(no team)".
- Jalen Hurts: "(vs HOU)".
- Past weeks 6, 9, 11 and 14: the teams called on bye are exactly the teams
  missing from that week's games. In each week 692 players have no stored row in
  any week and read "(opponent not available)"; they read "(BYE)" before.

Checks
- npm run typecheck: passed.
- eslint on the changed folders and files, max-warnings 0: clean.
- vitest lib/nfl-opponent, lib and components for lineups and schedule,
  lib/start-sit, lib/league-relay, lib/waiver-wire, Who Should I Start,
  app/api/og: 114 files, 1312 tests passed. Guard and naming tests passed.
- npm run verify:idp-invariant: exit 0, ordinary leagues identical.

Not checked
Full suite, build, a browser or screen reader pass, and a live run of the matchup
builder or Who Should I Start loader (tests only).

Follow-ups, not built
- The Who Should I Start projections tab prints "-" for a blank opponent. Not a
  bye, but not words either.
- A ruled out player's Who Should I Start card still shows a 1.00x matchup, as
  before.
- detectOnBye (the card's "On bye" block) would still call an OAK player on bye.

# Piece 2: HYDRATION-WATCHER

Change
instrumentation-client.ts: the page watcher now stops after 2 minutes, up from
30 seconds. Same observer, same tag and class names only. Nothing a reader sees
changes. The Lineups code and the hydration error were not touched.

Files
instrumentation-client.ts, lib/client-errors/instrumentation.test.ts.

Text for the owner to see
None.

Checks
lib/client-errors and app/api/client-errors tests passed. New test: an error at
44 seconds carries the rebuilt part, and one at 120 seconds does not.

Not checked
The cost on a busy page was not measured. The observer's callback is empty, so
records are dropped as they arrive and nothing builds up.

# Not mine in the tree
lib/faab (another piece, untouched) and, appearing during this run, changes under
app/auth, app/login, app/reset-password and components/app-shell.

# Review fixes (review-BUG-FALSE-BYE.md)

No database step, no write. Where this differs from the sections above, this is current.

1 (medium) Failed schedule read. loadGameEnvironment returns failed: true and logs
it; no rows stays a plain empty week. Lineups, matchup and start/sit views carry
scheduleUnread (odds, kickoff map or past-week read). Pages say: "The NFL schedule
could not be loaded just now, so some opponents, venues or scores may be missing.
Reload the page to try again." The tall share picture's footnote adds "The NFL
schedule could not be loaded when this picture was made". Both matchup pictures
and the start/sit picture are then kept 60 seconds. The start/sit picture flags an
odds failure only (it reads no other schedule).
2 and 3 (medium) Past weeks. past-teams.ts is now loadPastWeeks: one stat read and
one projection read for every player shown, answered by the game log's
buildPendingWeeks. A stat row keeps its team and opponent; other weeks use that
week's team, so an old team's row on a bye is dropped. Team, opponent, venue and
game total all come from that week's team. The multiplier shows only when the
projection was adjusted against the opponent shown. A finished season is read the
same way, week 18 included. The win chance clock still reads today's team
(clockTeam), so that figure is unchanged.
4 (medium) Past seasons. With no stored games, a team missing from a season
schedule week of 26 or more teams is on a bye.
5 Failed kickoff read: a stored 0 reads "Score not available" ("No score" in the
share picture), not "Not played yet". Totals are unchanged.
6 Who Should I Start card says "vs" or "at" from the stored game for that opponent.
7 The meta line wraps when the player has no opponent.
8 Matchup venue falls back to the week's games, as Lineups does.
Watcher test gap: disconnect is a spy, called once at 120 seconds and not before.

Live check (read only, temporary scripts, deleted)
- 2026 week 16: no-team 792, game 2003, false byes 0.
- Weeks 5, 6, 8, 9, 11, 14: no bye for a team that plays; no row whose game total
  names another team or opponent. Jimmy Horn Jr. week 11 is a bye.
- 2025 week 9: 105 byes, Jalen Hurts and DeVonta Smith among them. 2024 week 9: 80
  byes. Players with no record stay "not available" (154 and 285).
- 30 real Lineups and matchup views, committed code against this tree, comparing
  every field except team, opponent, venue, game environment and multiplier:
  0 differ.

Checks
typecheck passed; eslint clean; 167 test files, 1862 tests passed;
verify:idp-invariant: exit 0.

# Second review fixes (review2-BUG-FALSE-BYE.md)

No database step, no write. Where this differs from the sections above, this is current.

N1 No team, no game. This week and later, a row naming another team than today's
gives no opponent; Who Should I Start passes none for a player with no team. Past
weeks keep the stored team and opponent. FF Beacon projection rows name no team at
all, so the equal-team rule alone could not apply to them: a row with no team is
still used, and lib/nfl-opponent.ts now calls a bye whenever a complete list of the
week's games leaves his team out, whatever the row says. Without this, Jimmy Horn
Jr. week 11 still showed BAL on the FF Beacon source.
N2 Failed read, in words:
- "Betting lines could not be loaded, so there is no expected score for anyone's
  NFL game."
- Player window: "Expected score not available." (was "No game found for this
  week."), "His team is on a bye.", "He has no NFL team."
- Who Should I Start: the page shows the schedule notice quoted above, and the
  card row says "Could not be loaded" (was "No line yet").
N3 getNflHomeAwayMap returns an empty map, uncached, for an unpublished schedule;
null only for a failure. Both builders treat an empty map as unknown.
N4 The stat read mock honors range and the 1,000 row cap; new case with 1,001 rows.

Live check (read only, temporary scripts, deleted)
- Both projection sources, weeks 11, 16, 17: false byes 0, no player without a
  team has an opponent this week or later. Najee Harris reads no team, Horn week
  11 bye.
- 38 real Lineups and matchup views across 11 leagues, committed code against this
  tree, same fields left out as before: 0 differ.

Checks
typecheck passed; eslint on changed files clean; 179 test files, 1992 tests
passed; verify:idp-invariant: exit 0.
