Build report, batch M-COPY-06-1 (#179 to #188)

All ten built. No database step. Nothing held. Not checked in a browser.
The exact new wording for #179, #181, #183 to #188 came from the After lines in audit/FINDINGS.md (the briefs do not carry them).

#179 app/leagues/[league_id]/page.tsx (hidden table caption)
- "Columns: rank, team, Power Pulse score, title and playoff odds or playoff result, outlook, position ranks, Picks, and team value. The top three and bottom three at each position are marked."
- Without draft picks: "... position ranks, and team value counting players only. ..."
- The first sentence is unchanged. Both picks conditions are unchanged.

#180 app/leagues/[league_id]/matchups/page.tsx
- Visible headings stay Left and Played.
- Hidden additions to the headings: ": opponent points per week, games left" and ": rank of the schedule already played" (Played also in the season-over table).
- Visible text (the panel line under the title, ready state only): "Left is opponent points per week in games to come. Played is the rank of the schedule so far. Rank 1 is the hardest." It replaces "Rank 1 is the hardest schedule left, not the easiest."
- Hidden table caption, ready state: "Every team by strength of schedule." The season-over caption is unchanged.
- Fit in the 340 px side rail was not seen on a screen. The headings did not get longer on screen.

#181 app/leagues/[league_id]/matchups/[week]/[roster_id]/page.tsx
- "Sleeper has no game for this team in week {week} of {season}. The link may be wrong, or the week may not be posted yet."
- Removed the panel line "The league and the week both exist. This pairing does not." The panel title is unchanged.

#182 components/league-schedule/schedule-empty.tsx
- "Sleeper has not posted this league's {season} games yet. They appear here once it does."
- With no season: "Sleeper has not posted this league's games yet. They appear here once it does."

#183 same file
- "Projected points, win chances and strength of schedule are not ready yet. They need a finished draft and a posted schedule. Reload after the next sync."

#184 components/picks-toggle.tsx
- aria-label in both states: "Include draft picks in power rankings"

#185 app/tools/league-pulse/league-results.tsx
- List names: "Your Sleeper leagues", "Sleeper leagues of @{username}", "Your saved Sleeper leagues".
- Snapshot updated on purpose with -u. Checked: the old snapshot equals the new one after replacing only these labels.

#186 components/league-schedule/matchup-table.tsx and the matchup page
- Took the fuller option: new required prop playoffs (week >= playoff start week).
- Regular season: "{team} has no opponent in week {week}. One team sits out each week because this league has an odd number of teams."
- Playoffs: "{team} has no opponent in week {week}."

#187 app/tools/league-pulse/league-detail-sheet.tsx
- "Rosters, transactions and power rankings."
- "The first open takes a little longer while we calculate it."
- Button names: "Open league, {name}" and "Open draft room, {name}".
- Checked (by the verifier's note) that the first open calculates the league.
- The table row link name "Open {name} deep view" (league-results.tsx) is a different control and was left.

#188 app/tools/league-pulse/league-pulse-form.tsx
- "Looking up a username does not save it."

Tests
- New components/league-schedule/matchup-copy.test.tsx (playoff and regular season bye text, no-schedule, no-projections).
- Picks switch name test added to components/league-overview-toggles.test.tsx.
- league-detail-sheet.test.tsx updated to the new wording and names.
- vitest on components/league-schedule, league-overview-toggles, app/tools/league-pulse, app/leagues: 26 files, 222 tests passed.
- tsc --noEmit clean. eslint clean on the changed files.

Noticed, not fixed
- league-results.tsx table still says "deep view": row link names and the caption "Click a league name to open its deep view."
- The odd-number-of-teams reason is still shown in playoff weeks by the two matchup share images and the "unpaired" panel in schedule-empty.tsx (issue #104).
- The matchup page's missing-game panel title still says "No game stored for roster {n} in week {week}".

Review fixes
(findings 1, 2 and 4 of review-M-COPY-06-1.md; this replaces the #180 notes above about the panel line)
- #180: in the ready state the table caption is visible and there is no panel line. Exact visible text: "Left is opponent points per week in games to come. Played is the rank of the schedule so far. Rank 1 is the hardest." Before it, hidden: "Every team by strength of schedule. "
- #180: the Left cell has no hidden suffix. The Played cell hidden suffix is " hardest". Heading names are unchanged.
- SosPanel moved to components/league-schedule/sos-panel.tsx so it can be tested (a page file cannot export it). The season-over state is unchanged.
- Tests: components/league-schedule/sos-panel.test.tsx (caption, headings, cells, season-over) and app/leagues/[league_id]/matchups/[week]/[roster_id]/playoffs-prop.test.tsx (playoffs false in week 14, true in week 15).
- vitest components/league-schedule and app/leagues: 20 files, 169 tests passed. tsc --noEmit clean. eslint clean.
- Not checked in a browser.
