Second review: BUG-FALSE-BYE and HYDRATION-WATCHER

Read only. No code changed, nothing committed, no database write. The uncommitted tree was
compared with HEAD 9838caa by running the real loaders of both on the same live rows, with a
guard that would have blocked any request other than a read (it blocked none).

# Verdict

- BUG-FALSE-BYE: PASS AFTER FIXES. All nine first-review findings are fixed. Two new Medium
  findings remain. Neither is a false bye, and neither makes the site worse than production.
- HYDRATION-WATCHER: PASS.

# First-review findings

1. Failed schedule read cached: FIXED. With the odds read forced to fail, both league views
   carry the flag. Both matchup pictures and the start/sit picture then send s-maxage=60. The
   same holds when the past-week stat read fails. Neither builder is in unstable_cache. The
   words left on the page are finding N2.
2. Traded player's real bye: FIXED. Jimmy Horn Jr., week 11, real league: "WR, CLE (BYE)".
3. Two games on one row: FIXED. 0 rows, in 220 views, where the game total's opponent is not
   the opponent shown.
4. Real byes of past seasons: FIXED. 2025 week 9: DeVonta Smith, Will Shipley and Zack Baun
   (PHI) are on a bye. 2024 week 14: C.J. Stroud and Jayden Daniels are.
5. Failed read called a game unplayed: FIXED. A live week 16 roster with the read failing shows
   19 "Score not available" and no "Not played yet".
6. Start/sit card venue: FIXED, from the code and its test.
7. Cut-off words: FIXED in all four components, from the code, not a browser.
8. Matchup venue fallback: FIXED, from the code and its test.
9. Watcher test (piece 2, finding 1): FIXED. disconnect is a spy, called once at 120 seconds.

# New findings

N1. MEDIUM. A player with no NFL team is still given a game.
    Where: lib/waiver-wire/opponent.ts:49 (a projected opponent wins before the team is looked
    at), reached from lib/league-lineups/build.ts:285, lib/league-schedule/matchup.ts:337 and
    lib/start-sit/load.ts:682.
    When a player is released, the feed leaves his old team's row in place, opponent included.
    Live: 32 players have no team today and a week 16 row naming an opponent. 28 of them are
    rostered, on 611 roster spots. Najee Harris is one (388 rosters; his row says NYG against
    DET). A real matchup view, week 17, reads "Najee Harris, RB (DAL)", while Who Should I Start
    says "(no team)" for him.
    Reader sees: a game for a player who has no team. The owner's rule is that he is said to
    have no team. HEAD does the same.
    The same line would show an old team's game on a new team's bye, for a player traded before
    a current or later week. No such row exists in weeks 16 to 18.
    Fix: in the two builders, for a week that is not past, pass projectedOpponent only when the
    row's team is his team today (projection.team, compared in upper case, equals row.team).
    Otherwise pass null, and the schedule or "no team" answers. In load.ts pass null when
    candidate.team is null. Do not change resolveOpponent for the waiver wire here. Points do
    not move. Tests: team null with a row NYG against DET gives "no-team"; team CLE with a row
    CAR against BAL in the current week, slate without CLE, gives a bye.

N2. MEDIUM. After a failed schedule read, three lines still state that there is nothing there.
    a. components/league-lineups/lineup-board.tsx:501. "No betting lines are published for this
       week yet", because data.ts:822 sets environmentUnavailable from an empty map.
    b. lib/nfl-game-environment.ts:150, in the player window. "No game found for this week."
       That reads as a bye, beside "opponent not available". It also shows for every player of a
       2023 to 2025 week, where the same window names his opponent (same on HEAD).
    c. app/tools/who-should-i-start/start-sit-card.tsx:460. "No line yet". That page has no
       failed-read notice at all, although the board carries scheduleUnread. The build report
       implies it has one.
    Fix: a. show the line only when scheduleUnread is not set, or say "Betting lines could not
    be loaded, so there is no expected score for anyone's NFL game." b. say "Expected score not
    available." for a missing game, unless nflGame is "bye" ("His team is on a bye.") or
    "no-team" ("He has no NFL team."). c. show SCHEDULE_UNREAD_NOTICE on the page when
    board.scheduleUnread is set, and "Could not be loaded" in that row. One test for each.

N3. LOW. A season whose schedule is not published yet would be called a failed read.
    Where: lib/sleeper.ts:848 returns null for an empty list as well as for a failure. The new
    code (lib/league-lineups/data.ts:817, lib/league-schedule/data.ts:927) turns that null into
    "could not be loaded just now. Reload the page to try again."
    Reader sees: that notice on every new-season league until the schedule comes out, and
    reloading never helps. Not reachable today.
    Fix: return an empty Map for an empty list, uncached, and null only for a failure. Callers
    that test for null to mean "unknown" must then also treat a map of size 0 as unknown:
    hasGame in build.ts:297 and matchup.ts:279 would otherwise read it as "no game".

N4. LOW. The new stat read has no test past 1,000 rows.
    Where: loadStatRows, lib/league-schedule/past-teams.ts:59. The code pages correctly, by id,
    until a short page. The mock ignores the range, so breaking the paging would pass.
    Fix: make the mock honor range and add a case with 1,001 rows whose last row decides.

# What was checked

- Numbers. 220 view runs (Lineups and matchup pages) in ten leagues: five IDP leagues from 2026
  and one from 2025, a chopped league, a superflex dynasty league, and ordinary 2025 and 2024
  leagues. Weeks 5, 8, 9, 11, 14 to 18. About 165,000 fields compared, leaving out team,
  opponent, venue, multiplier and game environment: 0 differ. That covers projections, totals,
  the optimizer, moves, cuts and win chance.
- Start/sit, six players: only the opponent and its kind differ. Same points, ranges and ranks.
- Waiver suggestions were not covered. That list needs Next's cache, which a script lacks, so
  the panel was "unavailable" in both runs.
- False byes this week: 0. The week 16 slate holds all 32 teams. The only stored team code not
  in it is OAK (one player), which reads "not available". No view run showed a bye in weeks 15
  to 17. The 773 count itself was not repeated.
- Healthy rows: no change in the current week. In past weeks a venue is sometimes added, and a
  traded player's team is now the one he was on.
- Not played yet: at Saturday evening's clock the Sunday teams' players say it, out players
  included (Bijan Robinson, "(vs TB)"). At Sunday 11 pm Eastern only DET and NYG players do. No
  finished game was called unplayed, and score fields equal HEAD.
- Failed reads: odds failing in a past week still gives real byes from the season schedule. A
  failing stat read gives "opponent not available" for everyone, never a bye.
- Cached shapes: no cached object changed shape, so no key needs a version. An old object with
  no nflGame reads "opponent not available", never a bye.
- Queries: current and later weeks make no extra request. A past week makes 3 to 5 more, in one
  batch for all players. Nothing runs per player.
- Shared rule: past-teams.ts calls buildPendingWeeks, which uses team-weeks.ts. No second copy.
- Watcher: an empty callback, tag and class names only, diagnostics.ts unchanged, reports still
  limited, reference dropped at two minutes.
- Wording: reads well aloud, one text node, added lines are ASCII, nothing hidden on mobile.
- Tests against HEAD's code: 21 fail, in all seven changed test files run. The watcher test is
  one of them.

# Checks run

- npm run typecheck: passed.
- eslint on this piece's files and folders, zero warnings allowed: clean.
- Tests for this piece and the folders around it: 136 files, 1,594 tests passed.
- npm run verify:idp-invariant: exit 0, every sampled ordinary league identical.

Not done: full suite, build, a browser or screen reader pass, a rendered share image.
