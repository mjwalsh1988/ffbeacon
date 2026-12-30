Review 2 of R5-SYNC: the review fixes, then the whole round (C21, C22, C23, C27, C28)

VERDICT: fix first. The sync core, both migrations and most of the fixes are right, and nothing here corrupts data. Two medium findings should be fixed before release: the Sync button still says it worked on the retry it asks for, and the commissioner fix covers only part of the Lineups page and none of the Decisions page. High 0, Medium 2, Low 6.


FINDINGS

1. MEDIUM. The second press of Sync still reports success over old scores (B1, the builder's "known limit").
   Where: lib/league-on-demand-sync.ts:272 to 279 and 330 to 333.
   Failure case: Sunday 11 pm, a member presses Sync. The core saves, the week 17 score request times out. The answer is now "That sync did not finish. Try again in a few seconds." They press again after 5 seconds. The core is fresh, Power Pulse is "ok" or inside its retry gap, and captureIsOwed is false because the capture was tried less than 15 minutes ago. Line 276 returns ok true with no Sleeper request, and the page announces "[league] synced." The scores are the afternoon ones. This is the owner's item 22, reached by following our own message.
   A new Sync all inside the hour does the same: lib/league-bulk-sync.ts:580 pulls again only when job.attempts is above 0, and a new job starts at 0.
   Fix: the database already records it. A pass with failed scores leaves capture_error "incomplete: ... matchups" and capture_completed_at older than last_pulsed_at. Add capture_error to readCaptureState and a small helper (scores missing since the last sync). In syncLeagueOnDemand, when calculateIfMissing is set and the helper is true, go through the claim and call pulseLeagueDerived with resynced true, ignoring the 15 minute gap. The claim and its 5 second cooldown already limit it. Use the same helper in syncOneLeague in place of the attempts test. Do not change captureIsOwed itself: page views need the gap.
   Tests: fresh core plus that capture_error pulls again and returns the failure when scores fail again; fresh core with no error answers cached with no claim.

2. MEDIUM. A commissioner's score still produces false statements on the Lineups season chart and the Decisions page (A1 not complete).
   Where: lib/manager-ledger/lineup.ts:307 to 334 (best lineup result = official score + points left), lib/league-lineups/season.ts:127 (bestPossible the same way), shown by components/league-lineups/season-charts.tsx:194, 239 to 262 and components/manager-ledger/ledger-detail.tsx:266 to 283. winsLeftOnBench feeds the Decisions headline, leaders and share image.
   Failure cases, from live rows as they will read after 0437:
   - League 1312825732350607360, week 2, roster 2 (133.45 set to 0). The Lineups recap now says the best lineup was 159.3. The season chart and table lower on the same page say "Best available 25.8".
   - League 1388744681331892224, week 4, roster 1 (98.64 set to 115.70, lost to 140.70). The chart says best available 162.3; no lineup scored that, the real best is 145.2. The table says "Lost, your bench would have won it" and Decisions says "bench had the win". The recap on the same page rightly says nothing, because a set score does not move with the lineup. Roster 4 the same week has the same fault (202.5 against 194.9).
   12 graded team weeks in 3 leagues have this today, and every new override adds one.
   Fix: in lib/manager-ledger/load.ts pass scoreSetByCommissioner for the row into the grading. When true, store scoreOverridden on the week, set bestLineupOutcome and bestLineupMedianOutcome equal to the real outcome (so nothing is counted as left on the bench), and in season.ts take bestPossible from optimalPoints. Bump the ledger model version, because the stored week shape changes. Add a line under each table such as "In week 4 the commissioner set the score on Sleeper, so it does not match the players' points."

3. LOW. The Discord recap makes false statements about an overridden score (builder left it unchanged).
   Where: lib/league-relay/commentary.ts:440 to 498 and 531 to 546, playerLines (the "cost the game" line compares a miss with the margin), and lib/league-relay/matchup-writeup.ts:415 to 430.
   My decision: it is false and should be fixed, not left. Examples a set score can draw: "The opponent did not beat them. The lineup screen did.", "{name} put up {act}, {diff} over projection, and lost. Did everything right except draw a different opponent.", "Winning while playing badly is a skill". The fields print Scored beside Best legal, which can be lower.
   Low because the one active community league has no override and the recap usually posts before a commissioner edits. Not a release blocker.
   Fix: MatchupSide.scoreOverridden is already on the view. In buildMatchupRecap, when either side has it: skip decisionLines, skip the two projection swing lines for that side, never choose the "cost the game" bank, leave out the plus or minus figure after Projected, and add one plain sentence: "The commissioner set the score for {name} on Sleeper." Add a test.

4. LOW. The matchup share image lists each starter's points above a total they do not add up to, with nothing to explain it.
   Where: lib/league-schedule/share-card.ts:165 and 192.
   Nothing it says is false. Fix: add the commissioner note to the footnote it already builds near line 355.

5. LOW. "Best you had" can still be below what the lineup scored, in a league with slots the model does not grade.
   Where: lib/league-lineups/recap.ts:156 to 161. With an override it uses optimization.optimalTotal, which counts only the gradable slots. The header of components/league-lineups/lineup-summary.tsx warns about exactly this.
   Failure case: a league starting four defenders while defenders are not graded. The lineup scored 160 by Sleeper, 30 of it from defenders, and the commissioner set 150. The page says the best legal lineup "would have scored" about 135. 2 of the 12 leagues with overrides start defenders.
   Fix: pass Sleeper's calculated points (metadata.points) and use those plus pointsLeftOnBench, falling back to optimalTotal when absent. The efficiency figure is right as it is.

6. LOW. A corrected score written outside the derived pass does not force a Power Pulse recompute (A3 and B4 in the paths the fix does not reach).
   Where: lib/league-relay/relay.ts:403 and lib/league-pulse.ts:1692 (the Manager Pulse footprint capture). Both call syncLeagueMatchups and drop finalWeeksChanged.
   Failure case: week 15 is corrected on Sleeper. A Manager Pulse report syncs the league and writes the new score. The next page view finds nothing changed, so a Power Pulse row under 12 hours old keeps the old score until it ages out.
   It heals by itself. Fix: have syncLeagueMatchups stamp the change on the league, or accept it and say so in the refreshPowerPulse comment. The derived pass itself is right (see below).

7. LOW. A past season can still sync twice for a while in March.
   Where: lib/league-pulse.ts:1296 passes week 19 for a past season; lib/league-power-pulse.ts:744 uses the slate only when its own week matches. currentNflSeason rolls over on March 1. Until Sleeper's own NFL state moves to the new season, that function answers week 1 for the old one, the weeks differ, and Power Pulse fetches again.
   Cost: 36 requests on force, 21 on a normal pass that recomputes, only until the league freezes. I could not check when Sleeper's state moves.
   Fix: in calculateLeaguePowerPulse accept the slate when isPastSeason(league.season) as well, or have it take the week from the slate.

8. LOW. Refresh gives a poor message when only the scores failed.
   Where: app/api/leagues/[league_id]/refresh/route.ts:155 to 158 and lib/use-league-refresh.ts:55 to 57.
   Rosters and moves were saved, but the reader hears "Refresh failed: Refresh failed" and the page is not reloaded. It is not false, and the same words were already used for other failures. Fix when convenient: reload on this failure and use the sync wording.


THE FIXES, ONE BY ONE

A1. Partly right.
- lib/matchup-score.ts scoreSetByCommissioner: true only when the stored points are the override and differ from Sleeper's calculated points. Higher, lower and 0: true, and the sentence is true. Equal to the calculated score: silent. Before 0437, a row still holding the old score: silent. No override: silent.
- Lineups summary and recap: official score kept, best and efficiency from the players' points (see 5), both bench sentences gone. In a live week the note shows with the live total.
- The line is a real paragraph after the three figures and after the scoreline, in reading order, with no aria-hidden copy and no breakpoint class, so it is on mobile. The matchup table note is a full width cell in the same table at every width.
- 38 of the 81 rows have calculated points of 0 with a score filled in by hand. The sentence is true there too.

What each surface shows with an override now:
- Lineups summary and recap: official score, with the note. Correct.
- Lineups season chart: official score, wrong best and bench claim. Finding 2.
- Decisions page and image: official score, wrong bench claim. Finding 2.
- Matchup page: official score at the top, note under the table totals. Correct.
- Matchup link preview: totals only. Correct.
- Matchup share image: starters and official total, no note. Finding 4.
- Matchups board, brackets, leaderboards, activity feed: official score only. Correct.
- Discord recap: official score with wrong commentary. Finding 3.

A2 and B3. Right. lib/league-matchups.ts:696 protects any settled, scored week, forced or not, and only moves synced_at. The test uses current week 1.

A3 and B4. Right inside the derived pass. When week 15 is corrected and week 17 fails, Power Pulse runs, stops on the failed week, writes no rows and stores "skipped". lib/league-power-pulse.ts:425 then treats the row as stale once the 15 minute gap passes, or at once after the next sync. A frozen league is excluded. A failed second write chunk still reports its weeks. Nothing built on a failure is cached. A league that keeps answering "skipped" recomputes at most every 15 minutes, and only when viewed or relayed. See 6 for the other paths.

B1. Right except finding 1. Every caller:
- League pages (all tabs, team page, Blueprint, derive-after): ignore scoresFailed and render stored data. A league view still loads when scores fail.
- refreshStaleLeagues (FAAB, Trade Finder, Free Agent Finder): ignores it. The rosters it needs are saved. Correct.
- Sync button: reports the failure. Finding 1 for the next press.
- Sync all: retried up to its limit, each retry pulls again, then failed. A finished retry is honest. attempts rises only on a failure, not on a claim, so first tries cost nothing extra.
- Refresh: 500 with "Refresh failed". A retry after 60 seconds forces a full pull. Finding 8.
- Trade calculator import (both calls): carries on when leagueRowId is present. Right choice: trades do not use scores, and a failed core has no leagueRowId.
- Admin nominate: refuses during a score outage. The admin tries again. Acceptable.
- League relay cron: records the error, still relays moves, and its own check stops a preview or recap built on a failed sync. The Discord bot reads what the relay writes; nothing reads sync_status except the admin page.
- scripts/pulse-league.ts: reports a failure. Correct.
- Manager Pulse footprint: does not go through either function. Unchanged.
- Score outage: the league itself is still stamped complete, because the core does that. Only the capture set stays owed and is retried after 15 minutes, as before.
- A caller that joins a running pass gets that pass's answer. A failed recheck is not counted.

B2. Right.
- Trades are read with no window, and their keys the same way; Refresh reads every move.
- I ran both new filters against the live API, read only: accepted, and no row was wrongly included.
- Newly appearing in feeds: 23 stored completed trades in leagues that already have a feed. 17 are more than 35 days behind the newest move, 2 between 7 and 35 days. Another 6,367 belong to leagues whose feed has never been built and appear on first view, as they do today.
- Discord: none of them is in the active community league. The relay reads league_transactions by the time a trade went through, with its age limit, watermark and ledger, and does not read this feed. It cannot announce old trades at the first sync.

B5. Right, apart from the March window in 7. Sleeper score requests per pass now:
- In season, normal: 3 (2 in week 17, 1 in week 18, 0 after), plus gaps and rechecks. Power Pulse adds none.
- In season, forced: 18, once.
- Past season, normal or forced: 18, once, then frozen. It was 36 on force.
- Nothing stored and no schedule: 1.
- Relay: 3 a tick, and 3 more in the preview and recap windows.
A past league with no games freezes; a missing or failed slate never does.

B6. Done. The unread column is gone, and the key read order and a failed key read are tested.


WHOLE ROUND

- Every Sleeper request goes through lib/sleeper.ts and its budget. No sleep, script or cron was added, and no cron but league-relay walks leagues.
- Failed stays null, goes to failedWeeks or recheckFailedWeeks, and writes nothing.
- Writes to leagues, rosters, league_users and league_transactions are still in lib/league-pulse.ts. The complete stamp still follows the child rows.
- Migrations: SELECT forms run today. 0437: total 81, to_change 71, leagues 12. 0438: 202 rows. All as stated. Both touch only rows that still need it, so a second run changes nothing. After the deploy, 0437 then 0438, is right: old code would write the old score or the mascot lines back.
- Plain punctuation and American English in the new sentences.


CHECKS RUN
- npx vitest run on the round's tests and the lineups, schedule, relay and league route tests: 87 files, 1,281 tests passed.
- npx tsc --noEmit -p .: two errors, both in components/faab/playoff-rivals.test.tsx, which belongs to another agent.
- npx eslint on the main changed files: clean.
- npm run verify:idp-invariant: exit 0, "RESULT: every sampled ordinary league is identical."
- Finding 1 has no failing test: it comes from reading the code path, and the existing tests assert the cached answer inside the retry gap.


COULD NOT CHECK
- A real sync against Sleeper, because it writes.
- The pages in a browser, or with a screen reader.
- When Sleeper's NFL state changes season (finding 7).
- The migrations were not run, only their SELECT forms.
