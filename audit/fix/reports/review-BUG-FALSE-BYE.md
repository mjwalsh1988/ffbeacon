Review: BUG-FALSE-BYE and HYDRATION-WATCHER

Read only. No code changed, nothing committed, nothing written to the database. The
uncommitted tree was compared with HEAD 9838caa by running the same script on both.

# Verdicts

- BUG-FALSE-BYE: PASS AFTER FIXES. The reported fault is fixed for the current week. Fix
  1 to 4 first. All four concern a past week or a failed read.
- HYDRATION-WATCHER: PASS. One Low test gap.

# Piece 1 findings

1. MEDIUM. A picture built on a failed schedule read is cached.
   Where: lib/nfl-game-environment.ts:308 and
   app/api/og/matchup/[league_id]/[week]/[roster_id]/share/route.tsx:143 and the final return.
   A failed read returns the same EMPTY_GAME_ENVIRONMENT as an empty week, with no log, so
   nothing downstream can tell the two apart. The share image then goes out with CACHE_OK
   (an hour at the edge, stale for up to a day).
   Reader sees: a share image saying "QB, NO (opponent not available)" long after the schedule
   is readable again.
   Fix: return `failed: true` on a read error (and log it), carry it on MatchupView (for
   example `scheduleUnread`), and send CACHE_MISS in the share route when it is set. Do the
   same when loadPastWeekTeams fails. Test: a failed odds read gives s-maxage=60.

2. MEDIUM. A traded player's real bye is shown as his old team's game (past weeks).
   Where: lib/league-schedule/past-teams.ts:35 (`have`), lib/league-lineups/build.ts:290,
   lib/league-schedule/matchup.ts:326.
   The feed leaves the old team's row in place for the new team's bye week. team-weeks.ts drops
   such a row, but only players with NO row reach it.
   Live: Jimmy Horn Jr. was on CLE from week 2. CLE's bye was week 11, and his Sleeper row still
   says CAR against BAL. Lineups prints "WR, CLE (vs BAL)". Marvin Harrison Jr., week 8, has the
   same row pattern (ARI against DAL, on HOU's bye).
   Size: 131 player-weeks in 2026, 112 of them rostered. That count compares the two stored
   projection sources. HEAD has the same fault, and the build report lists it as not built.
   Fix: on a past week load the other weeks for every player shown and use teamForWeek for all.
   When the row's team is not that team, ignore the row's opponent for display. Projected points
   stay as they are. Test: rows CLE 10, CAR 11, CLE 12, slate without CLE, gives a bye.

3. MEDIUM. A traded player's past week shows two different games.
   Where: lib/league-lineups/build.ts:306 (team) and :332 (environment).
   Live: Hassan Haskins, week 5, was on NE. The row reads "RB, CLE (vs LV)", while the game
   total on the same row is CLE's game with NYJ (18.5, low). HEAD said "(BYE)", so this
   contradiction is newly visible. The matchup page also prints today's team beside the old
   opponent (matchup.ts:342).
   Fix: on a past week take `env` from weekCode, and show weekTeam as the team when known. The
   kickoff rule is not affected, because it runs only on a live week.

4. MEDIUM. Real byes in 2023 to 2025 leagues no longer say bye.
   Where: lib/nfl-opponent.ts with lib/nfl-game-environment.ts. nfl_game_odds holds 2026 only,
   so every older season has an empty slate. 523 stored leagues are from those seasons.
   Live: a 2025 league, week 9. Jalen Hurts and DeVonta Smith read "(BYE)" on HEAD and now read
   "(opponent not available)". Philadelphia's bye was that week. It is honest, but it is a loss.
   Fix: when the odds slate is empty, take "has no game" from homeAwayByTeamWeek, which both
   builders already hold: 26 or more teams that week and his team missing means a bye. Pass the
   same answer to hasBye in past-teams.ts. No new read. Test with a 2025 week.

5. LOW. A failed schedule read calls a finished game unplayed.
   Where: awaitingKickoff in lib/league-schedule/win-chance.ts, used at build.ts:282 and
   matchup.ts:267. With no kickoff, a stored 0 counts as waiting.
   Live, with the read forced to fail: Hurts and Puka Nacua read "Not played yet" on December
   26, after their games. With the read working both correctly show 0. Already so on HEAD.
   Fix: with the flag from finding 1 set, say "Score not available" for a stored 0.

6. LOW. The Who Should I Start card never says home or away.
   Where: app/tools/who-should-i-start/start-sit-card.tsx:364 passes null for the venue. Hurts
   reads "(HOU)", not "(vs HOU)". Same as HEAD, and true for every player there.
   Fix: pass projection.environment.isHome when environment.opponent equals the opponent.

7. LOW. "(opponent not available)" can be cut off on a phone.
   Where: the `truncate` class on lineup-board.tsx:732, matchup-table.tsx (meta line),
   slot-swap-dialog.tsx:181 and 356, roster-moves.tsx:114. Judged from the code, not a browser.
   The spoken name and the player window carry it in full.
   Fix: let that line wrap when there is no opponent.

8. LOW. The matchup page can show a venue for an out player and none for a healthy one.
   Where: matchup.ts:351, only when Sleeper's season schedule fails: "(vs ARI)" beside "(IND)".
   Fix: use the slate's venue for both, as Lineups does. This changes healthy rows, only then.

# What was checked

1. 773 to 0: the database gives 773 players and 74,471 roster spots with a team, a game and no
   projected opponent. No rostered team is missing from the week 16 slate, so the new rule
   cannot call any of them on a bye. The full 1,776-league run was not repeated. Two teams of
   the checked league were run through the real loaders: no "(BYE)" was left in week 16.
   Hurts: "(vs HOU)", spoken "at home against HOU", on Lineups. PHI is at home to HOU in the
   stored schedule. He starts for no team in the matchup page run, but Will Shipley (PHI) reads
   "(vs HOU)" there and in the share image. Who Should I Start: "(HOU)" (finding 6).
2. Real bye: Hurts, week 10, is "(BYE)"; so are Rashee Rice in week 5 and Puka Nacua in
   week 11. Traded players: Haskins week 5 follows NE. Finding 2 is the failing case.
3 and 8. Numbers: 19 view runs (weeks 5, 8, 10, 11 and 16, and 2025 weeks 8 and 9), old against
   new. Apart from the opponent, venue and multiplier fields, no field differs: projections,
   totals, moves, optimizer and win chance are the same. The multiplier went from 1 to "Not
   available" only for players with no projected opponent. Healthy rows are unchanged where
   the venue was known. On past weeks a traded player's row can gain a venue, "(WAS)" to
   "(@ WAS)". The Who Should I Start run (4 players) gave the same points, ranges, rank and
   verdict.
4. Failed slate: "(opponent not available)", never a bye. See findings 1 and 5.
5. Not played yet: before Thursday's kickoff Hurts says it; after the game he shows his stored
   0. Ruled out players on Sunday's teams still say it.
6. Cached objects: neither builder nor loadStartSitBoard is in unstable_cache. The cached
   toughest calls data prints no opponent, and nflGame is optional. No key needs a version. The
   share image is the only cached output (finding 1).
7. Queries: none added for the current week. A past week goes from 2 to 4 requests on
   player_weekly_projections, in one batch, paged by id with a count check.
9. Other readers: the investigation's list holds. The projections tab prints "-" for a blank
   opponent, which the build report records as a follow-up.
10. Wording: reads well aloud, plain ASCII, one text node. "No projection" on the league tab is
    not reachable today.
11. Tests: the changed test files, run against the old code, fail 13 tests for this piece. The
    case in finding 2 has no test.

# Piece 2 findings

1. LOW. The test would pass if disconnect() were removed.
   Where: lib/client-errors/instrumentation.test.ts:13, where FakeObserver.disconnect does nothing.
   Fix: make it a spy and expect one call after 120 seconds.

Checked in the code: the report still carries tag and class names only (diagnostics.ts is
unchanged). The limits are still three reports and one noise report a page, never the same
message twice. The watcher cannot loop: its callback is empty and it changes nothing on the page.
It disconnects at two minutes and drops its reference, so a long-lived page pays nothing after
that. The cost during the two minutes was not measured. The new test fails with the 30 second
limit.

# Checks run

- npm run typecheck: passed.
- eslint on the changed files and their folders, zero warnings allowed: clean.
- Tests for both pieces and the folders around them: 120 files, 1,384 tests passed.
- npm run verify:idp-invariant: exit 0, every sampled ordinary league identical.

Not done: full suite, build, browser or screen reader pass, and a rendered share image.
In the league view runs Sleeper's season schedule did not load, because the script shifts the
clock, so venues there came from the stored games. It loaded in the Who Should I Start run and
agrees that PHI is at home in week 16.
