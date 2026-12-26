Build report: BUG-GAMELOG-OPPONENT (see Review fixes at the end, which replaces the team
rules, uncertain cases and test counts above it)

Build report: BUG-GAMELOG-OPPONENT (with the owner's three additions: played games stay as
played, a Team column, table spacing)

Nothing committed or staged. No database writes, no migration, no database step.

Opponent

- lib/season-schedule.ts now returns who each team plays, and marks a failed read with
  failed: true. A failed read is still not cached. Cache key is now season-schedule-v2.
- lib/player-profile/game-log.ts: every schedule week and projected week without a stat row
  gets the schedule's opponent for his team that week. A bye is claimed only when that team
  has no game. This also fixes the false bye for traded players.
- A week with a stat row keeps that row's own team and opponent. The schedule never
  overwrites it (the stat row wins any disagreement, because it is the record of the game).
  For a week without one, the schedule wins over the projection row's opponent.
- components/player-profile/stats-tab.tsx: the projection cards and the accuracy table use
  the same lookup, with a stat row's opponent first.
- A finished week with no stats is read as "no stats recorded", not "not played yet".
- The log shows no home or away marker today, so none was added.

How the team for a week with no stat row is chosen (lib/player-profile/team-weeks.ts)

1. The team stored for that week on his projection row. Projection rows are not rewritten
   after kickoff, and 2026 data agrees with the stat row in all but 9 of 24,915 joined weeks.
2. Else the nearest earlier stored week of the season, so a trade never moves earlier weeks
   to the new team. A week before the first stored one takes the first stored team.
3. His team today only for weeks after the last stored week of the current season, or when
   the season has no stored team at all. A finished season never uses it.
4. Else unknown: "Not on record", and no bye is claimed.

Uncertain cases

- A week with no row at all between two teams takes the old team. If the new team's bye is
  the first week after a move, that week can show the old team's game.
- A week before a player joined the league or his first team (no rows) shows that first
  team's game.
- A player released with no new team keeps his last team for later weeks.
- A projection row that names a team he never played for, in a week with no stat row, would
  show that team and could produce a change line.

Team column and change line

- Both game logs (offense: game-log-table.tsx; defense: defender-scoring.tsx) have a Team
  column before Opp for every player, with the existing decorative NflTeamLogo beside the
  code. New file components/player-profile/game-log-team.tsx.
- The change line appears above the table when two consecutive stored weeks name different
  teams. Stored data never says why, so it never says traded.
- The defense log had the same current-team fault for missed weeks. It now uses the team of
  each week, with that team's slate (lib/player-profile/defender.ts, cache key v3).
- loadWeeklyStats now reads the stat row's team (cache key v2).

Table spacing

- Applied to the two game log tables only. No header or cell wraps. Team has a 6rem floor,
  Opp 8rem, figure columns 4.5rem. Padding, alignment, fonts and the scroll region
  (keyboard reachable, named, visible focus) are as before. No column is hidden, no sticky
  behavior added, no change to globals.css.
- There is no separate compact row: phones see the same table inside its scroll region.
- Career, projection and comparison tables are other components and were not changed.

Schedule read failure

The log keeps the projection row's opponent where there is one, shows "Could not load" where
there is none, claims no bye and prints the sentence below. The overview's "next season"
check no longer calls a schedule unpublished after a failed read.

Other places that show weekly stats (not changed)

The log is not exported to CSV, drawn in an OG image or sent as AI text. The Who Should I
Start stats comparison and the Signal Scout stats bundle have their own reads and views.

Text for the owner to see

- Column header: "Team"
- "Changed teams from ATL to WAS after Week 9." (two stat rows show different teams)
- "Now listed with WAS. The last stats on record with ATL are from Week 9." (his team today
  differs from his last stat row)
- "No team" (Team cell and projection card of a free agent; ", no team" in the card's name)
- "Not on record" (team or opponent cell)
- "Could not load" (opponent cell)
- "The season schedule could not be loaded just now, so byes and some opponents may be
  missing. Reload the page to try again."
- Screen reader only, after the opponent: ", no stats recorded" (", not played yet" is the
  existing wording)

Tests and checks

- New lib/player-profile/game-log.test.ts: out player, past week with no stat row, bye, no
  team, failed schedule, healthy rows, traded player (played rows, weeks before and after,
  change line), one-team player, header classes. One defender trade test added.
- Updated: season-schedule.test.ts (new fields), game-log-table.test.tsx (cell positions
  shifted by the Team column; opponents and figures are the same).
- npm run typecheck: passed. eslint on the changed files: clean.
- Tests for lib/player-profile*, lib/season-schedule, components/player-profile, app/players,
  components/cockpit, lib/game-day, lib/signal-scout: 45 files, 539 passed.

Not checked

Full test suite, npm run build, browser, screen reader, 360 px layout, day and night. No
review sub-agents were run.

## Review fixes

All findings in review-BUG-GAMELOG-OPPONENT.md are applied. Live results below come from the
real builders and defense loader run read only (publishable key, sleeper rows) with a
temporary script that was then deleted: 39,644 projection rows, 33,660 stat rows.

1. HIGH, old team's game on the new team's bye: fixed. A projection row is left out when the
   weeks on both sides agree on another team, or when he was already recorded on a team, the
   team he is next seen on differs and that team has its bye. A week with no row takes the
   next team when that team has its bye. A row naming another team than the week's is
   ignored for opponent, bye and projected line, in both logs and the projection cards.
   Live: 118 stale rows sit between same-team stat rows, all 118 now show that team's bye.
   Joe Milton week 10 is "PHI, Bye week" with one line (DAL to PHI after Week 5). Jeffery
   Simmons week 10 is "CHI, Bye week" with one line (TEN to CHI after Week 7). A.J. Dillon
   week 10 is still CAR against NO (CAR rows on both sides). The change line now comes only
   from stat rows and his team today.
2. MEDIUM, week order: fixed. One list sorted by week. Dillon reads 1 to 18 in order.
3. MEDIUM, free agent: fixed. After his last stat row, a week whose game is not over shows
   "No team" and "Not on record", with no bye. Live: Aaron Rodgers weeks 12 to 15 keep PIT,
   16 to 18 say No team. No free agent is shown a game in weeks 17 or 18. The projection
   cards say "No team". The defense log has no kickoff times, so its latest played week
   also counts as still to come.
4. LOW, failed slate read: a team whose slate failed gets no entry, so no bye is claimed.
5. LOW, defense log: prints the schedule sentence and "Could not load".
6. LOW, indented notes: px-4 removed.
7. LOW, caption: the offense table has an sr-only caption.
8. LOW: DefenderGameLog is now rendered in a test; teamNotes and the schedule state are
   required props and both tabs are tested to pass them; the weekly-stats comment and the
   defender-tabs indentation are corrected.

Defense cache key is now v4.

### Kirk Cousins (owner's test case)

The live data agrees with the owner. LV's bye is week 13 and MIN's is week 6; he was on LV
in week 6 and on MIN in week 13, so he has no bye.

- Weeks 1 to 9, LV, played: MIA, LAC, NO, KC, NE, BUF, LAR, NYJ, SF.
- Weeks 10 to 15, MIN, played: GB, SF, ATL, CAR, NE, DET.
- Weeks 16 to 18, MIN, no stats yet: WAS, NYJ, CHI.
- Line over the table: "Changed teams from LV to MIN after Week 9."

Tests in the new lib/player-profile/game-log-moves.test.ts use these rows (zero byes), a
player who stayed (one), the MIN to LV mirror (two), Milton, Dillon and Rodgers. Simmons is
in defender.test.ts. The mirror is made up, not a live player.

Among 192 players with stat rows for more than one team, the count of bye rows is: none 35,
one 131, two 24, three 2 (Natrone Brooks, Jason Brownlee, each with three teams).

### Still uncertain

- A move between two stat rows where the new team's bye falls in the gap: the data cannot
  say when he moved, and the week shows the new team's bye (the reviewer's and coordinator's
  ruling), though he may still have been on the old team.
- The overview sidebar's projection summary still reads the raw projection rows.

### Checks

npm run typecheck clean, eslint on the changed files clean, targeted tests 46 files, 555
passed. No build, browser, screen reader or 360 px check.

## Second review fixes

All five findings in review2-BUG-GAMELOG-OPPONENT.md are applied.

1. MEDIUM: bye leftovers are removed before the both-sides-agree test (the review's code). A
   test uses the shape of the Beckham case. Read-only on live rows: Odell Beckham Jr. week 5
   is MIN against NO, Kaytron Allen week 5 MIA against CIN, Jack Kiser week 5 CIN against MIA,
   Shane Buechele week 12 IND against NYG. Kirk Cousins still shows 18 games and no bye.
2. LOW: a week with no row takes the next team for its bye only when he is seen on it the
   very next week, or it is his team today after the last stored week.
3. LOW: with no schedule a free agent's later weeks no longer say No team; they read Not on
   record and Could not load.
4. LOW: a finished season's unplayed row reads no stats recorded. currentNflSeason
   (lib/nfl-season.ts) now takes an optional date so the rule uses the server clock passed in.
5. LOW: the comment spacing in depth-chart-card.tsx, and the indentation and comment in
   game-log-table.tsx.

The live check used a temporary script that was deleted afterward. Checks: typecheck clean,
eslint on changed files clean, targeted tests (with breakdown, injury reserve and season
tests) 56 files, 761 passed. No build or browser check.
