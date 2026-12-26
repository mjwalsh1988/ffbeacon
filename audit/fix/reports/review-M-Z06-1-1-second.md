Verdict: APPROVED WITH LOW FINDINGS. No critical, high or medium finding. Five low findings; finding 1 is a sentence that can now be incomplete and is worth fixing before the commit.

## Findings

1. Low. "Yours, past the chart's depth" now leaves out players who are past the chart's depth, and the ring toggle can show with nothing to ring.
   - Where: components/league-war/summary.ts:157 (buildPastDepthLine), used at components/league-war/positional-war-panel.tsx:322; components/league-war/positional-war-chart.tsx:197-200 (hasOwned).
   - Failure: on the full page of a league that starts 47 receivers, the reader owns WR40 and WR60. Ownership is now matched against the table's rows, so WR40 counts as matched and only WR60 is named under "Yours, past the chart's depth". WR40 is past the chart's depth too, so the sentence is incomplete. If every player the reader owns ranks 37 or deeper, the chart also shows its button for marking the reader's players, and pressing it does nothing.
   - Fix: give buildPastDepthLine a second argument, listedHere (pass isDashboard). When true say "Yours, ranked below the players in the table: ...". Keep the present words for the preview. In positional-war-chart.tsx make hasOwned test `p.isYours && p.positionRank <= maxRank` and add maxRank to the dependencies. Add a test for each.

2. Low. The table under the line chart puts every row in the page, open or not.
   - Where: components/league-war/war-dashboard.tsx:180-203 (ChartDisclosure).
   - Failure: the largest real league (32 teams, 42 starting slots) has 1,322 rows. 1,255 of them are at positions shown by default, and all are written into the HTML inside a closed disclosure, on top of about 420 KB of stored row data sent to the browser. Only 7 of 1,590 leagues pass 400 rows, so this is rare. The player table below is fine: it draws 25 at a time.
   - Fix: hold the open state in ChartDisclosure (onToggle on the details element) and render the children only when it is open. This removes the hidden rows for every league and hides nothing, because the rows appear when the reader opens it.

3. Low. Two related tables still have no row header for each player.
   - Where: components/league-war/war-dashboard.tsx:243 (table under the trade value chart) and components/league-war/positional-war-panel.tsx:463-466 (preview table).
   - Failure: moving down a number column, a screen reader does not say which player the row is for. Both predate this batch. The table under the line chart and the player table are correct.
   - Fix: use `<th scope="row" className="text-left font-medium text-ink">` for the name cell, as at war-dashboard.tsx:196.

4. Low. A leftover comment describes code that is gone.
   - Where: app/leagues/[league_id]/game-plan/page.tsx:83-94. It says "The core sync and the league row, once per request" and now sits directly on top of rosterParam's own comment.
   - Fix: delete the sentence about the core sync, keep the plan and Suspense notes, and leave a blank line before the rosterParam comment.

5. Low. Comments that are no longer true.
   - Where: lib/positional-war/chart-geometry.ts:33-37 and :74 say the chart and the data table under it stop at the same rank; lib/positional-war/default-settings.ts:29-32 says the player table reads the top 36.
   - Fix: say the charts stop at maxRank and the full page's tables run to the last starter.

## Check 1: league pages

- All three pages import getSyncedLeague from lib/league-synced-page.ts. No local copy is left. A row with no last_pulsed_at after a failed sync gives the retry page, and sync-failure.test.tsx proves it on all three.
- Game Plan: refuseLeagueView runs first, and canOpenGamePlan is checked on the server before readCachedBlueprint, loadMemberChoices and the sheet. The locked branch still sends only the overall grade. That code is unchanged.
- All three take the format from resolveLeagueContext.

## Check 2: the table lists every starter

Read-only selects on the stored 2026 curves. Starter count is the model's own structural_demand.

- 12-team standard league (0111dda5): QB 12, RB 32, TE 13, WR 39, K 12, DEF 12. Total 120, which equals 12 teams times 10 starting slots. Every rank up to the count is stored, with no duplicate player. Table rows: 36, 36, 36, 39, 34, 32 (213). The rows past the starters are the ones shown before this change; WR runs to 39.
- 12-team superflex league with defenders (09147a0e): QB 24, RB 27, TE 25, WR 32, K 12, DEF 12, DL 24, LB 36, DB 24. Total 216, which equals 12 times 18. All listed. Table rows: 317.
- Largest league (69c9dfc0, 32 teams): RB 149, WR 215, TE 143, QB 44, DL 248, LB 189, DB 267, K 32, DEF 32. All listed. Total 1,319 against 1,344 slots, because every projected player at some positions is already used.
- All 1,590 leagues: none has a starter missing from its rows. Rows per league: median 172, 90th percentile 216, 99th percentile 321, maximum 1,322 (319 before this change).
- 12 leagues have a count that differs from teams times slots. The ones inspected are defensive leagues whose stored curve has no defensive positions. That is the stored curve, not this change.

The rest of check 2:

- Figures are read from league_positional_war_cache through loadPositionalWarView. Nothing is recomputed. No stored pts column is read, and a defender's figures are the model's own.
- Nulls are in words: "No market value", "Not projected", "No team", "Free agent".
- The chart, the scatterplot, its table and the trend sentence stay at 36. The note and the chart summary are true. Kickers and team defenses are off until the reader turns them on, and the page says which positions are showing.
- The player table has a caption, column headers with scope, a row header per player, named sort buttons with aria-sort, sideways scrolling on a phone with no column removed, and 25 rows at a time. Each figure is one text node.
- No cached payload changed shape. The stored curve is the same, the page's reads are cached per request only, and the share picture makes its own query and keeps its cap of 36. No cache key needs a bump.

## Check 3: admin settings

- Neither alert says "Nothing was changed".
- Both pages use the strict loaders, which throw on a read error and give defaults only when no row is saved. No form is drawn after a failed read, so there is nothing to save over good settings.

## Commands

- npx vitest run on the sync, upgrade read, league-war, positional-war and admin settings tests: 26 files, 400 tests passed. They assert behavior.
- npx tsc --noEmit -p . : clean. npx eslint on the batch files: clean.
- npm run verify:idp-invariant: exit code 0, "every sampled ordinary league is identical" (20 sampled). Its Positional WAR part was skipped for the defensive leagues seen in the output, because no regular season weeks remain.
- No guard.test.ts or naming.test.ts file is edited.
- Not checked in a browser or with a screen reader.
