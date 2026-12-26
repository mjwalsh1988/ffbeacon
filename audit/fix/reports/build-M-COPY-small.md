# Batch M-COPY-small: #174-178, #189-192

All nine built. No database step. Not checked in a browser.

## Checks

- tsc: two errors, both in app/my-beacon/orders/page.tsx (lines 51 and 99, OrderPage), a file I did not touch. None in mine.
- eslint on my files: clean.
- vitest (trade-ideas, breakdown, manager-pulse, power-pulse, league-emphasis, player-profile, who-should-i-start, on-the-clock, would-you-rather, rankings): 57 files, 573 tests passed. manager-pulse re-run after a comment-only edit: 69 passed.

## Per issue

### 174 (app/rankings/page.tsx)
Only the wrong words changed:
"Pick your league's format to see every player ranked for its scoring, with 30-day movement beside each one. Every format has its own board, rebuilt nightly."
The other seven-day wording belongs to #194 and was left.

### 175 (stat-shaping.tsx, game-log-table.tsx, stats-tab.tsx)
statColumns entries have a name field (new type NamedStatCol), used as aria-label on the th. Visible labels unchanged.
Names: "Completions and attempts", "Passing yards", "Passing touchdowns", "Interceptions thrown", "Rushing yards", "Rushing touchdowns", "Carries", "Targets", "Receptions", "Receiving yards", "Receiving touchdowns", "Week", "Opponent", "Share of team snaps", "Projected points", "Points above or below projection", "Games played", "PPR points per game".
Test: new game-log-table.test.tsx.

### 176 (trade-verdict.tsx)
"We could not simulate the season." replaces "No regular season games left, so the odds are unavailable." In a chopped league the "Their playoff odds" tile is left out.
Test: new trade-verdict-gaps.test.tsx.

### 177 (lib/breakdown/metrics.ts)
Row name "Market value". Help "What the market says he is worth in this format." (the brief's text). The summary sentences and contribution chart read the same label. breakdown-table.tsx needed no change.
Test added to metrics.test.ts.

### 178 (player-spotlight.tsx)
"Best Available" (was "Pure Value") and "Team Need" (was "Roster Need"). Copy only, no new test.

### 189 (results-section.tsx)
- "Average finish, first and second place seasons only (100% is first place)"
- "Points scored (100% is most in the league)"
- "Points against (100% is fewest in the league)"
- Note: "Their opponents' scoring, which they do not control."
The verifier asked for the finish label to state its coverage unless the data is fixed first. Checked lib/manager-pulse/load.ts (around line 401): finish is still set only for champion and runner-up. So the label says so. WHEN #58 LANDS, shorten it to "Average finish (100% is first place)" and update results-section.test.tsx. A code comment says the same.
Test: new results-section.test.tsx.

### 190 (lib/league-emphasis.ts)
"Teams are ordered by Power Pulse score. Leverage rank is what their players would bring in a trade."
Test added to league-emphasis.test.ts.

### 191 (pulse-rankings-table.tsx)
Caption: "Power Pulse rankings, ordered by score. Use the button at the end of a row for the full breakdown. On a phone, use the team name. Up or down shows how far the {value|leverage} rank differs from the Power Pulse rank."
"leverage" is used where the column is headed Leverage rank. Test: new pulse-rankings-table.test.tsx.

### 192 (sign-in-gate.tsx)
"Most of FF Beacon works without an account." Copy only, no new test.

## Noticed, not fixed

- "Last-place finishes" still reads 0 for the same loader reason (#58).
- The weekly projections table (projectionStatColumns in weekly-projections.tsx) has the same short headers with no full names. The "PPR" header in the career table has none either.

## Review fixes

Findings 1, 2, 3, 4, 5 and 7 of review-M-COPY-small.md applied. Finding 6 not applied. This replaces the #189 finish label quoted above.

- Finish row label: "Average finish (100% is first place)"
- Finish row sub line: "Only counts seasons that ended in first or second place."
- Finish row empty reason (screen reader text beside "--"): "Not enough first or second place seasons"
- lib/manager-pulse/sample.ts: avgFinishPercentile is { all: 0.97, dynasty: 0.97, redraft: null }, with a comment for #58. Only that row changed.
- results-section.tsx header comment now says points against is flipped (100% is the fewest).
- When #58 lands, delete the sub line and restore the sample figures.

Tests: hidden names are asserted against their own visible labels (game-log-table.test.tsx); "Games played" and "PPR points per game" are covered in projection-tabs.test.tsx; results-section.test.tsx covers the missing-finish words and renders the sample report (it cannot import the sample itself, which sample-isolation.test.ts forbids); the metrics test is retitled "is named Market value".

Checks: tsc clean. eslint clean on the changed files. vitest (manager-pulse components and lib, player-profile, breakdown): 40 files, 602 tests passed.
