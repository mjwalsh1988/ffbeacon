# Build report: M-Z06-1-1

Issues: 278, 203, 279, 204, 106, 47. All built. None was already fixed.

## 278: a failed settings read let an admin save defaults

Wrong: both admin pages used the lenient loaders, which answer a failed read with
code defaults. Both forms save the whole document.

Changed: added loadLeagueBlueprintSettingsStrict (lib/league-blueprint/settings.ts)
and loadPowerPulseSettingsStrict (lib/power-pulse/settings.ts). They skip the
one minute memo, throw on a read error, and give the defaults when no row is
saved. The two admin pages use them. On failure no form is drawn. The shared
loaders are unchanged.

New sentence: "The saved settings could not be read, so the form is not shown.
Nothing was changed. Reload the page to try again."

Tests: app/admin/settings-read-failed.test.tsx (failed read, no row, saved row,
both pages).

## 203: the waiting picture could be kept for a year

Changed: notReadyImage in app/api/og/war/[league_id]/card.tsx now sends
"public, max-age=60, s-maxage=300". route.tsx reads the curve query error, logs
it and returns the same picture with "no-store". Tests in route.test.ts.

## 279: a Sleeper outage showed "League not found"

Changed: Game Plan, Positional WAR and Power Pulse pages follow the draft page:
not found only when the reason is not_found, the stored league otherwise, and
LeagueLoadError when nothing is stored. Power Pulse's second league read shows
LeagueLoadError on a read error. Game Plan also shows it when a failed sync left
a stored league with no teams. The access check still runs first.

Tests: app/leagues/[league_id]/sync-failure.test.tsx.

## 204: the chart could show the old curve or none

Changed: the upgrade section in positional-war/page.tsx reads the curve with its
own admin client, so its early read no longer fills the chart's cached answer.
As the brief notes, on a first view the upgrade menu still lists the default six
positions.

Tests: positional-war/upgrade-read.test.tsx. It asserts the two reads use
different clients. React cache() does nothing under vitest, so the order itself
is not reproduced.

## 106: the note said deeper players would not start

Changed (components/league-war/summary.ts, positional-war-panel.tsx):
buildTruncationNote keeps the old sentence only when no position starts more
players than the chart draws. The brief suggested "the table has the rest", but
the table stops at the same rank, so that is not said.

New sentence: "Showing the top {25 or 36} at each position. This league starts
more than that at some positions, so the chart stops before the last of those
starters."

The spoken chart summary had the same fault. When the line stops before the last
starter it now says "every one through {RB36} stays above half a matchup" and
"every one through {WR36} is within {0.10} of the next".

Tests: summary.test.ts.

## 47: a dropped connection replaced the whole page

Changed: upgrade-panel.tsx and both admin settings managers catch the failure,
let framework redirects through (unstable_rethrow) and call reportError. The
upgrade panel shows "That check could not be run. Try again." The forms keep
every edit and show "Could not save. Check your connection and try again."

Tests: components/league-war/upgrade-panel.test.tsx, and two cases added to
app/admin/settings-lost-connection.test.tsx. The redirect path for these three
components is not tested separately.

## Files changed

- app/admin/league-blueprint/page.tsx
- app/admin/league-blueprint/blueprint-settings-manager.tsx
- app/admin/power-pulse/page.tsx
- app/admin/power-pulse/power-pulse-settings-manager.tsx
- app/admin/settings-lost-connection.test.tsx
- app/admin/settings-read-failed.test.tsx (new)
- app/api/og/war/[league_id]/card.tsx, route.tsx, route.test.ts
- app/leagues/[league_id]/game-plan/page.tsx
- app/leagues/[league_id]/positional-war/page.tsx
- app/leagues/[league_id]/positional-war/upgrade-read.test.tsx (new)
- app/leagues/[league_id]/power-pulse/page.tsx
- app/leagues/[league_id]/sync-failure.test.tsx (new)
- components/league-war/positional-war-panel.tsx
- components/league-war/summary.ts, summary.test.ts
- components/league-war/upgrade-panel.tsx
- components/league-war/upgrade-panel.test.tsx (new)
- lib/league-blueprint/settings.ts
- lib/power-pulse/settings.ts

## Checks

- npx tsc --noEmit -p . : clean.
- npx eslint on changed files: clean.
- vitest, targeted: 796 passed across leagues, league-war, OG war, admin
  settings, power-pulse settings, blueprint and positional-war; guard and naming
  tests 71 passed.
- npm run verify:idp-invariant: every sampled ordinary league is identical.

## DATABASE STEP

None.

## Owner questions

Some leagues start more players at a position than the chart draws (25 in the
preview, 36 on the full page). Those last starters are in neither the chart nor
its table. Choices: keep the limit with the honest note (built), or draw deeper
in such leagues. My pick: keep the limit.

## Not checked

No browser or screen reader check. No review sub-agents were run.

## Noticed, not fixed

- The same "failed sync is League not found" pattern is on the Decisions,
  Lineups, Trade Ideas and Waivers pages.
- app/api/og/war/[league_id]/route.tsx still answers a failed league read with
  the "League not found" picture (cached five minutes).

## Review fixes

Applied review findings 1 and 3, and option B of the owner question. The owner
question above is closed by option B.

### Finding 1: one sync helper

Game Plan, Positional WAR and Power Pulse use getSyncedLeague from
lib/league-synced-page.ts. The three local copies and Game Plan's extra teams
check are gone. A row whose first sync never finished now shows the retry page.
Power Pulse keeps its second read error check. sync-failure.test.tsx covers the
unfinished row on all three pages.

### Finding 3: admin alert

"The saved settings could not be read, so the form is not shown. Reload the page
to try again."

### Option B: the table lists every starter

- lib/positional-war/table.ts: rows run to the larger of the chart cap and the
  position's structural demand when toLastStarter is set (full page only). The
  figures come from the stored curve; nothing is recomputed. Trade values are
  read for the added rows (that read is already chunked).
- On the full page both the table under the line chart and the player table list
  every starter. The line chart, the scatterplot and the scatterplot's table
  stay capped. The preview is unchanged apart from its note.
- The player name is now a row header in the table under the chart. It has four
  columns and a caption; nothing is hidden on small screens. The player table
  already pages by 25 and its CSV download covers every row.
- The "Yours" tag and the "Your best" lines follow the table's rows.
- Heading "Every plotted player" is now "Player table".

New sentences:
- "The chart shows the top {36} at each position. This league starts more than
  that at some positions, and the table lists every starter."
- "The chart shows the top {25} at each position. This league starts more than
  that at some positions, and the full Positional WAR page lists every starter."
- Added to the full page chart summary: "The chart shows the top {36} at each
  position and the table lists every starter."
- "Wins over replacement by position rank, the top {36} and every starter, for
  the positions showing"
- "Players, including every starter, with wins over replacement, projected
  points, and current trade value from {source}. ..." and "Defensive players,
  including every starter, ..."

Tests: components/league-war/war-dashboard.test.tsx (new), summary.test.ts.

Checks: tsc clean, eslint clean, 647 targeted and guard tests passed,
verify:idp-invariant identical. Not checked in a browser or with a screen
reader. A deep defensive league can put several hundred rows in the table under
the chart.

Extra files: lib/positional-war/table.ts, components/league-war/war-dashboard.tsx,
war-player-table.tsx, war-dashboard.test.tsx (new).

## Second review fixes

All five findings applied, each as the review recommends.

1. components/league-war/summary.ts: buildPastDepthLine takes listedHere;
   positional-war-panel.tsx passes isDashboard. On the full page a player ranked
   past the chart but within the table (rank 37 to the last starter) is not
   named in the line: the table lists that player, and the line now says so
   truthfully. positional-war-chart.tsx shows the ring button only when the
   chart draws one of the reader's players.
   New sentence (full page): "Yours, ranked below the players in the table:
   {names}."
   Unchanged (preview): "Yours, past the chart's depth: {names}."
2. war-dashboard.tsx: ChartDisclosure renders its table only while open. All rows
   appear on opening, at every screen width. A disclosure opened before
   hydration is picked up on mount (not tested). Browser find-in-page no longer
   finds rows in a closed disclosure.
3. war-dashboard.tsx (table under the trade value chart) and
   positional-war-panel.tsx (preview table): the player name is a row header.
4. app/leagues/[league_id]/game-plan/page.tsx: stale comment sentence removed,
   blank line added.
5. lib/positional-war/chart-geometry.ts and default-settings.ts: comments now
   say the charts stop at the cap and the full page's tables run to the last
   starter. Comments only.

Tests: summary.test.ts, war-dashboard.test.tsx (closed and opened disclosure,
row headers, ring button), positional-war-panel.test.tsx (new: the line on both
variants, preview row header).

Checks: tsc clean; eslint on changed files clean; vitest on league-war,
positional-war, app/leagues, admin settings, guard and naming: 55 files, 619
tests passed. Not checked in a browser or with a screen reader.
