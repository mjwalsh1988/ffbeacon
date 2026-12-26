LEAGUE SYNC AUDIT, FF BEACON (read-only; no files or rows changed)

How I checked: code trace, read-only production queries on 2026-12-25, and 28 GET requests to Sleeper's public matchup endpoint to compare two leagues with our stored scores. Line numbers are from the current working tree.

SHORT ANSWER
- Only Refresh asks Sleeper for every week of scores and transactions.
- Page open, Sync, Sync all, the relay and the tool pickers all share one matchup rule that skips weeks. That is #10.
- Those same paths only sync matchups at all when Power Pulse is stale (12 hour life). Sync can report success and fetch no scores.
- NEW, proven, not in any audit item I found: a week is never fetched again once it is marked final, so later scoring changes are never collected.
- #10's start_week bound is not enough. 16 leagues have weeks Sleeper really reports as scoreless, and those would be refetched forever.
- #10's repair would also never reach a finished league in the same NFL week unless one more line changes (3.6).


1. EVERY SYNC PATH

Shared building blocks, all in lib/league-pulse.ts unless named:
- CORE = pulseLeagueCore (447). Fetches league, rosters, users, traded picks, draft list, and detail per draft. 60 minute cache.
- DERIVED = pulseLeagueDerived (998), then runSharedDerivedPass (1121). It runs CAPTURE only when `syncs` is true (1182). It always calls refreshPowerPulse (lib/league-power-pulse.ts:505).
- CAPTURE = captureLeagueRawData (1360): syncTransactions (1754), captureLeagueBrackets (1688), captureLeagueDraftSelections (lib/league-draft-selections.ts:99), and matchups only if includeMatchups.
- MATCHUPS = syncLeagueMatchups (lib/league-matchups.ts:194). In DERIVED it is reached only through calculateLeaguePowerPulse (lib/league-power-pulse.ts:647).

Path A. League page open, both halves.
- CORE then DERIVED, with resynced = "core was not cached".
- DERIVED calls: app/leagues/[league_id]/page.tsx:941, 1033, 1267, 1398, 1459; decisions:299; leaderboards:77; lineups:378; matchups:633; matchups/[week]/[roster_id]:439; positional-war:319; power-pulse:647; teams/[roster_id]:183; trade-ideas:199; transactions:349.
- Game Plan uses lib/league-blueprint/data.ts:430.

Path B. League page open, CORE only.
- draft/page.tsx:66, review/page.tsx:59, waivers/page.tsx:57.
- Also Game Plan when it shows a no-coverage, empty-roster, chopped or stored-grade state, or is refused a build slot; and Trade Ideas when it shows only the season-over notice.

Path C. Sync button.
- app/api/leagues/[league_id]/sync/route.ts:75, then syncLeagueOnDemand (lib/league-on-demand-sync.ts:195): CORE (275), DERIVED (297).
- The FAAB, Who Should I Start and Trade Calculator pickers use the same function through lib/sleeper-leagues/sync-member-league.ts:107.

Path D. Sync all.
- app/api/leagues/bulk-sync/route.ts:141 queues jobs. The league-sync-worker cron (every minute) drains them.
- syncOneLeague (lib/league-bulk-sync.ts:499): CORE (509), DERIVED (513).

Path E. Refresh.
- app/api/leagues/[league_id]/refresh/route.ts:135, pulseLeague with force: CORE, DERIVED, Positional WAR, Manager Ledger.
- Also app/admin/league-relay/actions.ts:156 (nominating a league), and scripts/pulse-league.ts when run with force.

Path F. Refresh of stale leagues inside a tool.
- refreshStaleLeagues (lib/league-on-demand-sync.ts:88). Refreshes only leagues we already hold.
- With DERIVED: app/actions/trade-finder.ts:583, app/tools/faab/actions.ts:864, lib/trade-builder/resolve-calculator-league.ts:132.
- CORE only: Free Agent Finder, app/my-beacon/sleeper-leagues/free-agent-actions.ts:90, at most 12 leagues a search.

Path G. Trade import.
- app/tools/trade-calculator/import-actions.ts:416 and 549. pulseLeague without force. Behaves like path C.

Path H. League relay cron, every 15 minutes, active community leagues only.
- lib/league-relay/relay.ts:248 CORE forced, 263 DERIVED with resynced true and force false.
- 319 MATCHUPS directly, only in the preview and recap windows.

Path I. Manager Pulse footprint job, same worker queue.
- pulseLeagueFootprint (1598): CORE (1608), CAPTURE with matchups included (1642).
- scripts/backfill-league-final-capture.ts:72 is the same call, forced, for past seasons.

Not league data syncs:
- league-maintenance cron: resets stuck markers and rechecks leagues Sleeper called missing. Fine.
- "Refresh my leagues" button: refreshes the member's league list only. Fine.
- On The Clock (lib/on-the-clock/sleeper-sync.ts): writes its own draft tables and the pick ledger, not leagues or rosters.
- No other cron in vercel.json calls a league loader.


2. WHAT EACH PATH COLLECTS

Rules that apply everywhere:
- League settings, users, rosters, draft list and draft details: full whenever CORE actually runs. If any one request fails, no child rows are written and the league is marked error (703-740).
- Traded picks: fetched in full, then folded into rosters.draft_pick_assets (2217-2278). The raw list is not stored. Picks for finished drafts and past seasons are dropped on purpose (2235-2237, 2255).
- Previous seasons: no path follows previous_league_id. Manager Pulse separately queues the leagues it discovers for a manager.
- Frozen past seasons: never requested again, by design. Fine.

PATH A, page open with both halves
- Settings, users, rosters, traded picks, drafts: full when older than 60 minutes. A finished, fully captured league is not refetched (508), by design.
- Matchups: PARTLY. (a) Skipped when Power Pulse is not stale (lib/league-power-pulse.ts:552). (b) Unscored weeks over 3 back are skipped (lib/league-matchups.ts:155). (c) Final weeks are skipped (154).
- Transactions: every week from (last stored week minus 1) to last_scored_leg + 1 (1777, 1788). Fine as an incremental read. Skipped if CORE was cached (1182).
- Draft picks: at most 5 finished drafts a run (lib/league-draft-selections.ts:47, 150); the rest wait for a later resync.
- Playoff brackets: both, once playoffs start (1442-1444, 1461). One failed bracket still counts as ok (1701).
- Previous seasons: not collected.

PATH B, core-only pages
- Settings, users, rosters, traded picks, drafts: full.
- Matchups, transactions, draft picks: NOT collected.
- Brackets: not collected, AND the stored copy is erased (638).
- It also marks the league fresh, so other paths skip CAPTURE for the next hour.
- Previous seasons: not collected.

PATH C, Sync button and tool pickers
- Same as path A, except a finished league is resynced after 60 minutes.
- A copy under 60 minutes old returns success with nothing fetched (221-223), even if transactions or brackets were never captured.
- The "calculate only" branch passes resynced false (268), so it also skips transactions, brackets and draft picks.

PATH D, Sync all
- Same as path C inside a job, with patient token waits.
- Current season only (bulk-sync/route.ts:111). A failed core child is reported as done (lib/league-bulk-sync.ts:509-514).

PATH E, Refresh
- Settings, users, rosters, traded picks, drafts: full.
- Matchups: full, weeks 1 to 18, including final weeks (lib/league-matchups.ts:141).
- Transactions: full from week 0 to last_scored_leg + 1.
- Brackets: full once playoffs start.
- Draft picks: capped at 5 drafts a run.
- Previous seasons: not collected.
- Collection is otherwise fine. The gap is reporting: a failed transactions, bracket or matchup stage still answers ok, because DERIVED swallows it.

PATH F
- With DERIVED: same as path C, up to its league limit.
- Free Agent Finder: same as path B, including the bracket erase.

PATH G
- Same as path C.

PATH H, relay
- CORE full every run. Transactions and brackets every run, because resynced is hard-coded true.
- Matchups: path A limits, plus the direct call in the two windows, which uses the same weeksToFetch rule.
- Failures are recorded as ok (264-274).

PATH I, Manager Pulse
- CORE full. Transactions, brackets and draft picks as path A.
- Matchups: always attempted, not gated on Power Pulse, but with the same weeksToFetch gaps for the current season.
- Past season: everything in full with no draft cap, then frozen (1430-1432, 1556). Fine, except the draft-write and one-bracket holes in 4.4 and 4.6.


3. ISSUE #10

3.1 Code that causes the gap
- lib/league-matchups.ts:155: `if (state.scored || state.week >= currentWeek - SETTLE_LOOKBACK_WEEKS)`, with SETTLE_LOOKBACK_WEEKS = 3 at line 65.
- Sleeper publishes the whole slate early, so future weeks are stored with 0 points and not final. When more than 3 weeks pass, such a week is present (not a "gap"), unscored, and too old to chase.
- matchupSlateIsSettled (188-191) repeats the assumption, so a finished league with a hole counts as settled.
- A season does heal in full at its final capture, but only if someone opens the league (or the backfill script runs) after the March rollover.

3.2 Size today
- 167 current-season leagues, 601 missing weeks at or after start_week and at or before last_scored_leg.
- 530 of those weeks (153 leagues) were last fetched before the week was played. These are real gaps.
- 71 weeks (16 leagues) were fetched after the week was played and are still 0. Sleeper really has no scores, mostly chopped or late-started leagues. Example: 1438687409591037952, weeks 1 to 14.
- 162 of the 167 have Power Pulse status ok, so they repair on the next view after the 12 hour life. 2 are settled, 1 skipped, 2 never run.

3.3 weeksToFetch
- Add an optional fourth argument: { lastScoredLeg, startWeek }.
- Add `askedAfterPlayed` to StoredWeekState.
- For an unsettled, unscored past week:
  - no valid lastScoredLeg: keep today's 3 week rule exactly.
  - otherwise fetch when week >= startWeek, week <= lastScoredLeg, and not askedAfterPlayed.
  - keep the present 3 week window as well.
- The abandoned-league test (lib/league-matchups.test.ts:105) passes no value, so it still holds.

3.4 The extra bound (my addition to the verifier's list)
- askedAfterPlayed = the week's synced_at is later than that week's last kickoff plus 12 hours.
- Kickoffs come from loadLastKickoffByWeek (lib/nfl-week.ts:111). Unknown kickoff means not asked, so fetch.
- Add synced_at to the select at line 211. No database change.
- Without this, the 16 leagues above cost up to 14 requests on every sync. start_week does not exclude them.
- Do not mark those weeks final instead. Readers would grade 0 to 0 games.

3.5 syncLeagueMatchups
- Read last_scored_leg and start_week in the existing frozen_at select (214). Tolerate both missing, because the fake client in the test returns only frozen_at.
- Limit the probe (265) to `force || storedState.length === 0`. Today a repair of more than 6 weeks probes first, and an empty answer sets noScheduleYet, which makes the caller delete the Power Pulse rows (lib/league-power-pulse.ts:685-686).

3.6 matchupSlateIsSettled and the staleness gate
- Share one predicate between weeksToFetch and matchupSlateIsSettled, including start week and askedAfterPlayed. Update both callers: lib/league-pulse.ts:1334 and lib/league-power-pulse.ts:380.
- Extra change needed: in powerPulseIsStale, when a complete league's slate is not settled, lines 389-396 still return false while the NFL week is unchanged. Return true there, unless withinRetryBackoff(row) is true, so it retries at most every 15 minutes.
- lib/league-power-pulse.test.ts:536 ("only an old week that never scored is open": week 9 open, last scored leg 17) pins the bug. It has to change on purpose: give that row a synced_at after its kickoff, and add the opposite case. It is not a guard test.

3.7 Call budget
- No new limiter and no sleep. All requests already go through getSleeperMatchups, mapLimit at 6, and the token bucket.
- Worst case is about 14 extra calls once per league, about 600 in total for all known gaps.
- Interactive views wait at most 1.5 seconds for a token, then count that week as failed. Jobs wait.

3.8 Failed versus empty
- Keep the current contract: null goes to failedWeeks and writes nothing for that week; [] writes nothing.
- A failed repair week keeps its old synced_at, so it is asked for again. Weeks that did answer are saved.

3.9 What must not be cached or stamped
- Keep the existing stop: any failedWeeks means no Power Pulse write and the old rows stay (672-680).
- Never let a repair produce noScheduleYet.
- lib/league-pulse.ts:1524-1531 only checks that some matchup row exists before stamping capture_completed_at. For a finished league the corrected settled check now blocks the stamp. For an in-season league, also treat a missing played week as a failed matchups stage.

3.10 Readers after the repair
- The Manager Ledger fingerprint includes the graded week count and points total (lib/league-manager-ledger.ts:267-281), so it recomputes by itself.
- Decisions runs the ledger beside the sync (decisions/page.tsx:260-280), so the first view after a repair can still show the partial season. #493's approved smaller fix waits only for transactions and drafts. For #10 it would also have to wait for matchups.
- #1033 (the "weeks 1 to 15" wording) should ship with this.

3.11 Tests to add
- 10 week gap with last_scored_leg known; weeks before start_week excluded; asked-after-played excluded; missing last_scored_leg; repair of more than 6 weeks whose first answer is []; one failed week inside a repair; finished league in the same NFL week.


4. OTHER PLACES A SYNC SKIPS DATA

NOT IN THE AUDIT, as far as my title and keyword search shows. These need the owner's decision.

4.1 Final weeks are never fetched again. Severity: High.
- Where: lib/league-matchups.ts:154.
- Proof: I compared two leagues with Sleeper live.
  - 1307055300896911360, roster 2: weeks 1 to 9 all differ by 1 to 3 points (week 2 stored 132.42, Sleeper now 135.42).
  - 1360428755675271168, roster 5: week 7 stored 158.23, Sleeper now 157.23.
- Scale: of 158 leagues with every regular-season week final, 111 have at least one roster whose weekly total does not match Sleeper's season points (258 of 1,878 rosters, median gap 1 point). I confirmed the cause only for the two above. Stat corrections and scoring edits are both possible causes.
- Effect: a close stored result can show the wrong winner.
- Fix: refetch a final week once if its synced_at is within 3 days of that week's last kickoff. Separately, when a roster's points_for differs from its stored regular-season total, refetch that league's final weeks, at most once a day. The test at league-matchups.test.ts:116 needs a synced_at to stay valid.
- Refresh repairs a league today.

4.2 Matchups depend on Power Pulse being stale. Severity: Medium.
- Where: lib/league-power-pulse.ts:552, with the 12 hour life at line 57. The 'settled' and retry checks at 366-398 block it too.
- Effect: Sync, Sync all, page open and trade import can report success with scores up to 12 hours old. A roster change, a new NFL week or new projections do make it stale sooner.
- Fix: when CORE really resynced, run syncLeagueMatchups in the shared pass before the Power Pulse staleness check, and hand its result to refreshPowerPulse so weeks are not fetched twice. Cost is about 3 calls a resync.
- lib/league-capture-set.test.ts pins who may call the stages, so read it first.

4.3 Commissioner score overrides are stored but never used. Severity: Low to Medium.
- Where: lib/league-matchups.ts:311 stores points; custom_points survives only in metadata. Nothing in app, lib or components reads it beyond the type at lib/sleeper.ts:536.
- Scale: 81 rows in 12 leagues, and all 81 differ from points.
- Fix: decide which number counts as the result, then apply it in one place at write time.

4.4 The draft pick cap can leave a league marked captured with drafts still waiting. Severity: Low.
- Where: lib/league-draft-selections.ts:150, and lib/league-pulse.ts:1474 treats it as ok.
- No league is affected now: all but 1 of the finished drafts not marked captured already have ledger rows.
- Fix: return the number left over and hold the stamp while it is above zero.
- Also, a draft counts as captured if pick 1 exists (lib/draft-selections.ts:249). A live room left early can leave a partial draft. 10 of 24 unmarked On The Clock drafts hold fewer picks than rounds times teams. I did not check whether Sleeper has more.

4.5 Previous seasons are never collected by a normal sync. Severity: Low, a product decision.
- lib/pick-outcomes.ts:146 links seasons only when we already hold them.
- If "all of the league's data" includes past seasons, queue one footprint job for previous_league_id. My pick is not to do it inside a page view.

ALREADY APPROVED IN THE AUDIT. Confirmed, with what I would add.

4.6 #1 and #274, bracket erase. High.
- Erase at lib/league-pulse.ts:638; one bracket counts as complete at 1701.
- 11 of 220 leagues in their playoffs have no stored bracket right now. 1 frozen league with playoffs has none and needs a one-time repair.
- Fix: carry existing.metadata.brackets into leagueRow before the upsert. Return ok only when the winners bracket was fetched now or is stored; #274's verifier says not to require the losers bracket.
- derivedFormatKey and the activity snapshot should be unaffected; run their tests.

4.7 #340, CORE-only paths. Medium.
- The issue names draft, waivers and review. Also affected: Free Agent Finder, the Game Plan states in path B, the Trade Ideas season-over notice, the "calculate only" Sync branch, and any request cut off between the halves.
- 330 current-season leagues have no capture stamp newer than their last sync. 150 of them show no error, which fits a skipped or interrupted second half, though some may be settling or pre-draft.
- Fix: run DERIVED on the three pages when CORE was not cached. For the rest, store a last-attempt time (needs a column) and capture when owed, with a 15 minute gap. Frozen leagues stay out, and the shortcut at 1028 must respect it.

4.8 #341 and #44, a failed core child reported as success. Medium.
- lib/league-bulk-sync.ts:509-514, lib/league-relay/relay.ts:248-274, lib/league-on-demand-sync.ts:131-141.
- Fix: check core.syncFailed. Use a fixed sentence in Sync all, because members can read last_error.

4.9 #1158, failed transactions reported as synced. Low for the relay.
- It is wider than the issue says. Sync, Sync all and Refresh also ignore a failed CAPTURE, and the 60 minute cache then blocks the retry.
- Fix: read leagues.capture_error after DERIVED. Sync all can retry; Sync and Refresh can say what is missing.

4.10 #291, a failed draft pick save counted as success, and a past season can freeze without it. Medium.
- lib/league-draft-selections.ts:221-240. Fix as approved.

4.11 #342, Manager Pulse treats an old capture as final. Medium.
- lib/manager-pulse/freshness.ts:39-40. It also applies to a current-season league that just turned complete. Use frozen_at for past seasons, and capture_completed_at >= last_pulsed_at for complete ones.

4.12 #1195, two failed reads treated as answers. Low.
- lib/league-pulse.ts:619-624 and 1129-1151. Fix as approved.

4.13 #1329, an empty roster list stamps the league fresh. Low.
- lib/league-pulse.ts:1948 and 828. It is unproven that Sleeper ever sends this.

PLAINLY FINE
- Transaction walk: reads every week to the known end, throws on a failed week, saves nothing partial from a failed fetch, and resumes safely.
- Relay transactions and brackets: fetched every run.
- Past-season final capture: every week, full transactions, no draft cap.
- 76 late-started leagues: all have rows before their start week, so the week 1 probe does not wrongly report "no schedule" for them.
- Row cap: the largest league holds 576 matchup rows this season, under 1,000.
- Activity feed results: keyed on missing weeks, so repaired weeks appear on a later view.


5. SUGGESTED ORDER
1. #1 and #274 (bracket carry-forward).
2. #10 with 3.3 to 3.9, plus #1033.
3. 4.2, then 4.1, if the owner approves; both touch the same function.
4. 4.7 to 4.10 together.
5. After any loader change, run npm run verify:idp-invariant.

Existing gaps heal as leagues are opened. Healing them all at once would take a one-time script inside countSleeperCalls, about 600 calls, never a cron.

DECISIONS FOR THE OWNER
- Should finished weeks be rechecked for scoring changes (4.1)? My pick: yes.
- Should every real sync always fetch current scores (4.2)? My pick: yes.
- Should a commissioner's score override count as the result (4.3)? My pick: yes.
- Should past seasons be collected (4.5)? My pick: not as part of a normal sync.

NOT VERIFIED
- The cause of the points mismatch beyond the two leagues checked live.
- Whether partly stored On The Clock drafts have more picks on Sleeper.
- Whether Sleeper ever changes a transaction more than one week after it was filed; if so, only Refresh would catch it.