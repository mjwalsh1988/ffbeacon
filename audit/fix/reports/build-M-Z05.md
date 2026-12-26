Build report M-Z05 (#239 45 276 277 104 202 105 46). Built 2026-12-25/26. Nothing committed. No database step, no SQL run.

#239 picture addresses (built)
- New lib/og/picture-request.ts. League, team, matchup and tall matchup pictures accept whole-digit ids only (league up to 20 digits, week 1 to MAX_MATCHUP_WEEK, roster 1 to 64, no leading zero, no tail). Anything else is a 400.
- Any other query redirects (308) to one address. League keeps a known source. Team keeps known source and picks=off, in that order (the order the site's links already use). Unknown source names are dropped. If the source list cannot be read, a well formed name is kept. The tall picture still answers 400 to any query, as before.
- Request limit: 60 fresh draws a minute per caller, bucket og_league_pictures, checked after validation and before any league read; 429 with no-store. Fails closed. This follows the owner decision line about #248 ("keep the request limits from #239 and #240 on the picture routes").
- Leaderboards pictures already redirected; not changed, and they have no request limit.
- Changed sentences: the team picture no longer echoes the league id ("League 123 not found" is now "That league is not on FF Beacon yet").

#45 Sleeper outage (built)
- New lib/league-synced-page.ts, used by the leaderboards, matchups, matchup, team and review pages. "not_found" from Sleeper is a 404; any other failure opens from the stored row, or shows LeagueLoadError when there is none or it cannot be read. The team page now opens from the stored row during an outage instead of showing the retry state.
- The review page keeps its own cached wrapper so it still schedules the derived pass (app/leagues/derive-after-pages.test.ts).
- Other league pages keep their own copies of the helper (not in this issue).

#276 one failed panel (built)
- New lib/guard-league-panel.tsx and components/panel-load-error.tsx: logs, passes notFound/redirect on (unstable_rethrow). Wraps overview panels (Power Pulse favorite, trade deadline, season result, transactions and awards, week leaders, activity, teams, rankings), the leaderboards body and the matchup body. The two sales blocks (Game Plan call to action, review strip) draw nothing on failure.
- New app/leagues/[league_id]/error.tsx.
- New sentences: "This panel could not be loaded. Reload the page to try again." Panel titles: "Power Pulse favorite", "Trade deadline", "Season result", "Transactions and awards", "Week leaders", "League activity", "Teams", "Power Rankings", "Leaderboards", "This matchup". Error page: "This league page hit an error", "Something went wrong while loading this page. Try again, or head back to search.", "Reference code:", "Retry", "Back to League Pulse".
- Not wrapped: the signed-out standings and the Positional WAR rail card, which load inside their own child components; error.tsx catches those.

#277 developer command (built)
- "Power rankings for this league are not ready yet. Refresh the page in a minute."

#104 odd number of teams (built)
- Already half fixed: the table took a playoffs prop and the header had the two sentences. Now one function, unpairedReason (lib/league-schedule/notices.ts), is used by the header, lineup table and both pictures. Playoff means week >= playoff start and not chopped. MatchupView has a new optional chopped flag for the pictures.
- Sentences: "This team has a bye or is out of the bracket this week." and "Sleeper paired this roster with nobody this week." The odd-number-of-teams sentence is gone everywhere. components/league-schedule/matchup-copy.test.tsx updated to match.

#202 heavy weekly read (built)
- loadScheduleBoard reads week, roster, matchup, points, is_final for all weeks, and lineups, player points and metadata for the week in play only (in parallel when the week is known).

#105 two-week round (built)
- loadMatchupDetail adds optional view.round (leg, and first-week final points of the same two teams on leg 2). decidingScore in share-card.ts is the one rule, used by the page, tall picture and link picture: no winner after leg 1; leg 2 decided on both weeks; nothing claimed when leg 1 is not stored final between the same teams. The "Last three weeks" panel reports a round, not one leg.
- The win chance is still the single-week figure (same as the board); it is now labelled as this week's.
- New sentences: ", leg N of 2"; "Win chance this week"; "WIN CHANCE THIS WEEK"; "N points over both weeks"; "N over both weeks"; ", both weeks N"; "ahead by N over both weeks"; "Over both weeks, A N, B N."; "First week of two, so there is no winner yet"; "The first week of this round is not on file, so no winner is shown"; "This round runs two weeks and is decided on both added together."; "first week of a two-week round"; "won the two-week round"; "lost the two-week round"; "tied the two-week round"; "two-week round result not stored".

#46 zero for unknown value (built)
- lib/league-share-card.ts throws on a failed rosters, members or rankings read; totals, position values and unpriced players are null, drawn as "No value".
- The team picture answers a failed read with a fallback picture, status 503, not stored (no-store): "This team could not be loaded. Try again shortly."

Tests added
- lib/og/picture-request.test.ts, lib/og/picture-render.test.ts (draws the pictures for real), lib/league-share-card.test.ts, lib/league-synced-page.test.tsx; additions to lib/league-schedule/data.test.ts and share-card.test.ts.

Checks
- eslint on changed files: clean.
- vitest on lib/league-schedule, lib/og, lib/league-share-card, lib/league-synced-page, app/leagues, components/league-schedule: 39 files, 369 passed. A wider run (components, app/api/og, lib/league-relay, lib/commerce and others): 2818 of 2819 passed; the one failure (components/player-guess-combobox) passed on rerun, and components/commerce/dropped-connection.test.tsx (another builder's new file) throws two unhandled FormData errors.
- tsc: the only errors left are in lib/manager-pulse tests (not mine, another builder).
- Not checked in a browser or with a screen reader.

Noticed, not fixed
- decisions, draft, game-plan, lineups, positional-war, power-pulse, trade-ideas, transactions and waivers pages still have their own getSyncedLeague copies.
- The Matchups board shows a single-week win chance on two-week rounds.

## Review fixes (review-M-Z05.md, 2026-12-26)

1. A stored row with no last_pulsed_at after a failed sync is now "failed", not an empty league.
2. MatchupRound has firstPending. New words for a finished first week and for a first week not final yet.
3. resolvePlayers takes throwOnError; only the team picture passes it. Both lookup passes already honor it.
4. "projected over both weeks" on the matchup page, both matchup pictures and the spoken description.
5. The 503 team picture sends no-store. Other fallback pictures keep the 60 seconds.
6. The unused "unpaired" panel kind and its odd-number sentence are deleted.
7. Two-week sums are rounded to two decimals before comparing.
8. Dropping an inactive source name is a 307 when it is the only difference; other redirects stay 308.
9. Both stale comments rewritten.
10. New lib/og/picture-text.test.tsx reads the words both matchup pictures print (playoff, chopped, projected sum). The team and league pictures have no unpaired view.

Checks: tsc clean, eslint clean on the changed paths, vitest 41 files and 382 tests passed (lib/og, lib/league-schedule, share card, synced page, app/leagues, components/league-schedule). No browser or screen reader check.
