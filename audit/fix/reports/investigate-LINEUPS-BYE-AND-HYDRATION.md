Investigation: false bye on Lineups and Who Should I Start, and React error 418 on Lineups

Read only. No code changed, nothing written to the database, no script run. Live rows read
2026-12-26, about 23:10 to 23:30 UTC. HEAD 9838caac.

# Problem 1: a false bye

## Cause

Same cause as the game log bug. The opponent is taken from the player's projection row, the
feed leaves it empty for a player who is out or unprojected, and an empty opponent is printed
as a bye.

- components/league-schedule/format.ts:102 and 104: opponentLabel returns "(BYE)" for any
  empty code. Lines 114 and 116: opponentWords returns "on a bye". Neither sees a schedule.
- lib/league-lineups/build.ts:292: nflOpponent: projection?.opponent ?? null.
- lib/league-schedule/matchup.ts:327: the same line for the matchup page.
- lib/start-sit/load.ts:674: opponent = weekData?.opponent ?? null, printed by
  app/tools/who-should-i-start/start-sit-card.tsx:364 through opponentLabel.

Who Should I Start has two bye decisions on one card. The "On bye" block, the "Bye week"
reason and the share image badge use detectOnBye (load.ts:412), which checks the week's slate
and is right this week (32 teams held, so nobody is on a bye). Only the small line beside the
team is wrong, so Hurts reads "(BYE)" above "Ruled out for Week 16".

Both league views already load the right answer and do not use it: loadGameEnvironment gives
each team's opponent, venue and kickoff from nfl_game_odds, and build.ts:273 holds the
player's own game (env) in the same function that leaves the opponent empty.

## Live rows

- nfl_game_odds, espn, 2026 regular week 16: PHI home, HOU away, kickoff 2026-12-25 01:15 UTC.
  Week 16 holds 16 games, all with a kickoff, 32 teams.
- Jalen Hurts, players: team PHI, status inactive, Sleeper injury status IR.
- Hurts, player_weekly_projections week 16: a row exists in both sources. sleeper: team PHI,
  opponent null, availability out, 0 points, injury IR. ffbeacon: team PHI, opponent null,
  availability out, 0 points. Weeks 15 and 17 are the same.
- Bijan Robinson week 16: ATL, opponent null, out, in both sources. Schedule: TB.
- Where a projection row has an opponent, it agrees with the schedule in all 1,218 rows, in
  each source.

## Old or new

Old. Neither of today's deploys introduced it.

- format.ts:102, 104: 1085d759, 2026-08-21. Lines 114, 116: bfbb4cca, 2026-08-21.
- matchup.ts:327: bfbb4cca, 2026-08-21. build.ts:292: 87e2b68a, 2026-09-02.
- start-sit-card.tsx:364: bb7f9ef9, 2026-09-11.
- All are older than b9b04002 (2026-12-24), which was live before today.

2b12b485 (today) added hasGame beside the faulty line in both builders, but only for "Not
played yet". It did not widen the fault. It does make a contradiction possible: an out player
whose game is still to come reads "(BYE)" and "Not played yet" on one row.

## How many, week 16

No team is on a bye, so every bye shown this week is false.

- Lineups and matchup pages, all 1,742 stored 2026 leagues: 773 different rostered players
  have a team, a game and no stored opponent (347 out, 426 unprojected), 74,471 roster spots.
  Every league has at least one. Lineups shows starters, bench, reserve and taxi. The matchup
  page and its share image show fewer of them.
- A further 792 rostered players have no NFL team and also read as on a bye. "No team" is right.
- The checked league (1312224160876863488), team 1: 9 players, none starting: Pierce, Samuel,
  Watson, King, Taylor, Whittington, Bateman, McLaurin, Kraft. Hurts is on team 4.
- Who Should I Start: 447 QB, RB, WR, TE, K and DEF with a team would read "(BYE)" if picked
  (160 out, 287 unprojected), and 579 defenders on a defensive board (212 out, 367
  unprojected). Counts are the same in both projection sources.

These are players who can be affected, not page views. Page views are not known.

## Every place that prints it

Through opponentLabel or opponentWords, all wrong today:

- Lineups board, row and spoken name: components/league-lineups/lineup-board.tsx:735, 951
- Lineups what-if window: slot-swap-dialog.tsx:184, 359
- Lineups pickups: roster-moves.tsx:117 (only projected players reach it, so none this week)
- Matchup table: components/league-schedule/matchup-table.tsx:512, 615
- Matchup bench upgrades: bench-upgrades.tsx:267, 311
- Player window on both pages: player-detail-dialog.tsx:131, 134
- Matchup share image: lib/league-schedule/share-card.ts:152
- Who Should I Start card: start-sit-card.tsx:364

Checked and not affected:

- Who Should I Start projections tab (missingWeekWords), its verdict sentences and share image
  badge, and Beacon Breakdown (load-extras.ts:613) all use detectOnBye. A failed odds read
  gives an empty slate, which claims no bye.
- Waiver wire: lib/waiver-wire/opponent.ts already follows the owner's rule in full.
- FAAB: week-strip.tsx:54 prints an opponent only when there is one. "Playoff bye" there is a
  fantasy bracket bye. The bye test at league-faab.ts:1398 is on a stored value that the sync
  never writes.
- Relay commentary: written never to say bye for a missing projection.
- The Brief: no bye is worked out from a projection (searched, not traced line by line).
- Game Plan: no use of these helpers or of nflOpponent found.

One dormant case: app/tools/who-should-i-start/league-tab.tsx:411 prints "Bye" when a week is
missing from a player's impact list. computeMarginal (lib/faab/marginal.ts:570) adds every
week for every player, so it is not reached today. It should not say Bye.

## Smallest correct fix

Reuse resolveOpponent in lib/waiver-wire/opponent.ts. It is pure and returns game, bye,
no-team or unknown, and claims a bye only from a complete slate. No new read is needed.

1. Move resolveOpponent to a shared module (for example lib/nfl-opponent.ts), re-exported from
   its present place, with a small adapter from GameEnvironmentWeek.byTeam to its slate. Pass
   MIN_COMPLETE_SLATE_TEAMS (26). An empty map, which is what a failed read returns, gives
   unknown, never a bye.
2. lib/league-schedule/types.ts: add nflGame ("game", "bye", "no-team", "unknown") to
   SchedulePlayer.
3. lib/league-lineups/build.ts:292 and lib/league-schedule/matchup.ts:327: set nflOpponent,
   nflIsHome and nflGame from the resolver. matchup.ts receives only kickoffs today, so
   lib/league-schedule/data.ts must also pass the slate from the environment it already loads.
   Give an unresolved player (no players row) "unknown".
4. For a past week use the team on that week's projection row (ProjectionRow.team is already
   loaded), not today's team, so a traded player keeps the game of the team he was on. For the
   current and later weeks use his team today.
5. lib/start-sit/load.ts:674: return the resolved opponent and nflGame for display. Keep the
   projection's own opponent for the defense rank and multiplier, so no figure changes.
   toughest-calls.ts:604 builds the same type and needs the field.
6. components/league-schedule/format.ts: both helpers take nflGame and say "(BYE)" and "on a
   bye" only for "bye", "(no team)" and "no NFL team", "(opponent not available)" and "opponent
   not available". A missing code with no nflGame must read as not available. Update the
   callers listed above.
7. league-tab.tsx:411: "None" or "No projection" in place of "Bye".

Tests: out player with a game shows the schedule opponent in both builders and on the start/sit
card; unprojected player the same; real bye from a complete slate; no team; empty or partial
slate says not available; past week of a traded player; both format helpers for each state; the
share image line; projected totals and defense rank unchanged. Run npm run
verify:idp-invariant, because the League Pulse builders change.

Cache: neither builder is wrapped in unstable_cache (build report, BUG-LINEUPS-UNPLAYED-ZERO).
No key needs a version. Before building, confirm that nothing caches toughest-calls results
with the StartSitProjection shape.

## Uncertain

- One stored player team is "OAK", which is not on the schedule. Such a player would read as a
  bye from a complete slate. Treat a code the season never lists as unknown, or leave it.
- The bye rule relies on nfl_game_odds. Its week 16 updated values were not checked against
  another schedule, only against the 1,218 projection rows above, which all agree.

# Problem 2: React error 418 on Lineups

## Answer in short

The element that differed is not recorded, so the cause is not proven. The prime suspect,
today's "Not played yet" rule, is ruled out by the code. The error is one of a site-wide
family that was there before today.

## The row

- created_at 2026-12-26 23:08:35.746 UTC, kind hydration, message argument HTML, which means
  an element did not match (the other value is text).
- deployment_id dpl_3oE7wAr3s7YRckGCCapw7MDbu9Hd, Chrome 159 on Windows, viewport 929.
- msSinceStart 44077, rebuilt null, translated false.
- extensionDetected true, one extension id, htmlTags "before-head:__hrp__".

There is no "part rebuilt" and no "first element that differs" in this row. The reason is
instrumentation-client.ts:35: the page watcher stops after 30 seconds, and this error came at
44 seconds. The task brief expected those fields to be there.

## Which deployment

9838caa. The live site now serves dpl_3oE7wAr3s7YRckGCCapw7MDbu9Hd (read from the HTML of
/tools in Chrome) and the task states that 9838caa is live. The id on the row is that of the
server that stored the report (app/api/client-errors/route.ts:139). The page itself began to
load about 23:07:51.

The exact time it went live cannot be told from here. It is after the commit at 23:02:18 UTC
and no later than 23:08:35. No report exists from the first deploy 9998e47, so its id was not
seen. The Vercel deployments list was not read: the browser tool refused that tab.

## Why the "Not played yet" rule is not the cause

- The clock is read only on the server: lib/league-lineups/data.ts:448 (nowMs). The result
  reaches the browser as a finished flag, notPlayedYet, inside the player data.
- LineupBoard is a client component, but its clock is the nowIso prop, set by the server at
  app/leagues/[league_id]/lineups/page.tsx:580. Both renders read the same string.
- A search of components/league-lineups, components/league-schedule and the league shell found
  no Date.now, new Date(), random value, window check or local storage read in rendered code.
- describeEnvironment defaults to Date.now(), but on this page it runs only inside the player
  window, which is not in the server HTML.
- The builders are not cached, so no old "now" is replayed.

nowMs and nowIso are two readings a moment apart. A kickoff between them could make a slot
button disagree with the row, but server and browser would still agree with each other.

## What the evidence points to

- The browser that hit it is the one used for the live check. It has an extension that puts a
  __hrp__ element before head on our pages, seen again on /tools. That alone does not cause the
  error: the same browser loaded /tools with the element there and no report was stored, and the
  /plus row of 2026-12-24 has the same element with an unrelated test error. The extension
  stays a possible cause, not a proven one.
- The stack goes through React's synchronous render, not the time-sliced one seen in the other
  row checked. With 44 seconds on the clock, this fits a part of the page that was streamed in
  or made active late, for example by a click. That is an inference.

## Before today

Reports have been kept only since 2026-12-24 18:37 UTC, so 14 days cannot be covered.

- This path: 0 on December 24, 0 on December 25, 1 on December 26 (this row). Any Lineups page: the same.
- All 418 rows: December 24: 8, December 25: 17, December 26: 9. Total 34, on many pages.
- 2 of today's 9 came from a local build (localhost:3111). 32 are from the live site: 31 before
  today's second deploy and 1 after. All 31 carry ids of deployments older than today.
- By page: /season/weather 10, Who Should I Start 6, /season/leaders 2, one each on 14 others,
  two of them league overview pages (December 25).
- This is the only one of the 34 with an extension detected, so the family as a whole is not
  explained by an extension.

Clues in the older rows, for whoever takes the family on: most rebuild the whole body. Three
Brief relay pages differ at the footer, where the server had the footer's loading placeholder
and the browser had the footer. Some show a title or a div in the body that only the server
sent, which may be streaming leftovers and not the mismatch.

So: old as a family, first seen on this path today, and no evidence that today's code caused it.

## What a reader sees

One page load. React throws away the part that did not match and draws it again from the same
data, so the figures are right. A flash, or a lost click or focus, is possible. The live check
reported the Lineups content correct and noted no visible fault.

## Smallest correct step

Do not change the Lineups code for this: there is no fault there to fix.

1. instrumentation-client.ts: keep the page watcher past 30 seconds, for example until 2
   minutes, so a late error records the element. Test: an error at 44 seconds carries the
   rebuilt part. Check the cost on a busy page first, since the watcher sees every page change.
2. Find the family's cause on /season/weather, the page with the most rows, in npm run dev,
   which names the element. Repeat on Lineups in a browser with no extensions.

No cached object changes shape.

## Uncertain

- The element that differed, and whether the extension took part.
- Not reproduced. Opening a league page runs its sync and writes to the database, so it was
  not tried here.
