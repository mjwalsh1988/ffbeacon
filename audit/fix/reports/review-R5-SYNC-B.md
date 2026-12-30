Review R5-SYNC-B: C22 scores on every real sync, C27 late trades, C28 mascot lines, and the probe change

VERDICT: fix first. The build follows the spec and nothing in it corrupts data. Two medium findings are gaps in the spec itself: the owner's two complaints (Sync says it worked with old scores; a late trade is never shown) are each only partly fixed. High 0, medium 2, low 4.

FINDINGS

1. MEDIUM. Sync and Refresh still report success when the scores did not come back.
   Where: lib/league-on-demand-sync.ts:360 to 362, lib/league-bulk-sync.ts:578 to 579, lib/league-pulse.ts:483 to 499 (pulseLeague, used by the Refresh route), lib/league-relay/relay.ts:323 to 334 (sync_status "ok").
   What: owner item 22 reads "Sync can say it worked while scores are hours old". runSharedDerivedPass now knows whether the slate landed, but pulseLeagueDerived returns only { transactions }, so no caller can tell. The spec lists this under known limits because it would need new wording. It does not: temporaryFailure() in league-on-demand-sync.ts and "This league could not be synced in full" in league-bulk-sync.ts already exist.
   Failure case: a member presses Sync at 11 pm on Sunday. Core succeeds, the week 17 matchup request times out. The answer is { ok: true, cached: false } and the page shows the afternoon scores.
   Fix: have the shared pass report whether its slate failed (not null, and ok false or failedWeeks not empty) and return it from pulseLeagueDerived as, for example, scoresFailed. A caller joined to an in-flight pass must get that pass's answer, so carry it on the shared promise. Then: on-demand sync returns temporaryFailure(), the bulk job returns its existing sentence, pulseLeague returns ok false with reason "sleeper_failed", and the relay writes sync_status "error" with a detail but still relays moves. A recheckFailed week is not a failure here. Page views ignore the field. Before returning a failure from the bulk job, check its retry: core will be cached on the retry, and the derived pass pulls again only once captureIsOwed's 15 minute gap has passed.

2. MEDIUM. A late trade can be stored and still never appear in the activity feed, and Refresh does not help.
   Where: lib/league-activity/project.ts:57, 122 to 124 and 142.
   What: the move window is 35 days of OFFER date behind the newest recorded move. That matches the three week look back in season, but not the other two ways a late trade gets stored:
   a. The offseason. Sleeper's week stays at 0 or 1 for months, so the walk always re-reads those trades, but one offered more than 35 days before the newest move is outside the window. Live: 29 trades in 29 leagues went through more than 35 days after the offer in 2026, every one filed in week 0 or 1, the longest 133 days.
   b. Refresh (force) walks from week 0 and stores every late trade, but projectTransactions takes no force option. The spec's "Trades accepted more than three weeks after the offer still need Refresh" is therefore not true of the feed.
   Live now: 17 completed 2026 trades in 17 leagues sit in league_transactions with no feed entry, beyond 35 days. This build leaves all 17 missing for good. Example: league 1402128608775962624, offered 2026-11-11, newest recorded move 2026-12-30. Two leagues (1315039157147402240 and 1338964435393327104) also have 1,626 free agent moves and 34 commissioner moves missing the same way, likely from an older interrupted first write.
   Fix: for type "trade", read stored trades and recorded trade keys with no date window. It is small: 15,060 completed trades across all 2026 leagues, about 8 a league. Also pass force through projectTransactionActivity and drop the window for every type when it is set. That fills the 17 on each league's next view and the two leagues on a Refresh. Add tests: a trade offered 60 days before the newest move is recorded; force records an old waiver.

3. LOW. A normal sync can overwrite scored final weeks with zeros in the offseason.
   Where: lib/league-matchups.ts:695.
   What: the "answer with no score never overwrites a scored final week" guard covers a recheck and force only. In the offseason resolveCurrentWeek answers 1, so weeks 1 to 3 are in the volatile window of a finished season. An all-zero answer would write 0 over final rows, keep is_final true, and count as finalWeeksChanged. 1,510 of the 1,780 leagues for 2026 hold final scores in weeks 1 to 3. The gap is older, but C22 now makes these requests on every real sync instead of only when Power Pulse is stale. I have not seen Sleeper give such an answer.
   Fix: drop "force &&", so the condition is recheck.has(week) || (stored?.settled && stored.scored). Add a test with currentWeek 1.

4. LOW. The Power Pulse trigger is lost when the same sync also misses a week.
   Where: lib/league-power-pulse.ts:632 to 644 with 769 to 777.
   Failure case: week 15 is corrected and written, week 17 times out. finalWeeksChanged is [15], so Power Pulse runs, stops on failedWeeks and keeps the old row. On the next sync week 15 no longer counts as changed, so the fresh row stays on the old score until it ages out (12 hours, 1 hour on game days). It also replaces an "ok" verdict with "skipped" on a row that is fine.
   Fix: persist the trigger. The simplest form compares the newest synced_at of final rows with the cached generated_at, but unchanged rechecks also move synced_at, so it recomputes more often. Accepting the delay is reasonable; if so, say it in the doc comment.

5. LOW. A past season league that is not frozen syncs its slate twice in one pass (the builder's "noticed, not fixed").
   Where: lib/league-pulse.ts:1270 to 1279 and 1580.
   Did this piece make it worse: not on force. It was 18 from Power Pulse plus 18 from the final capture, and is still 36. On a normal pass, slightly: the derived half used to fetch only when Power Pulse was stale, and now always does. That costs only gaps, open weeks and rechecks, usually 0 and up to about 14 in a league whose season points never agree. The two syncs also write the same rows side by side, with the same data. No league is in this state today (all 523 past season leagues are frozen), but all 1,780 for 2026 will be when the season rolls over in March.
   Fix: in runSharedDerivedPass sync the slate with force: force || isPastSeason(season). In captureLeagueRawData set includeMatchups to options.includeMatchups || (finalCapture && !options.slate). For a final capture given a slate, judge it by slate.ok and failedWeeks alone and skip the matchupRowCount check, or a past league with no games at all would never freeze. A null slate must count as failed there. 18 requests in place of 36. Do this before March.

6. LOW. Small items.
   - lib/league-activity/project.ts:468 selects matchup_id and never reads it.
   - project-moves.test.ts does not test that the key read is ordered (its order() ignores its arguments), nor that a failed key read is harmless.

CONFIRMED

C22
- A real sync is a derived pass that resynced, was forced, or is owed a capture. Entry points: league pages past the 60 minute cache, the Sync button and the tools that call syncLeagueOnDemand, Sync all, Refresh, the trade calculator import, and the league-relay cron. A cached view makes no slate request of its own.
- Extra Sleeper requests per sync: 3 for scores (2 in week 17, 1 in week 18, 0 after), and none when Power Pulse was stale anyway. Refresh adds none: 18 once, because Power Pulse takes the slate. The footprint path adds none for scores. Rechecks from C21 come on top.
- Relay: 5 more a tick with C27, so 20 an hour for a league. One community league is active, and settings cap a run at 5 leagues, so at most 100 an hour against a budget of 600 a minute. Safe. In the preview and recap windows its older direct call repeats the 3.
- Sync all runs inside countSleeperCalls and waits for tokens. Page views give up after 1.5 seconds and get null.
- A failed week is null, goes to failedWeeks, writes nothing and leaves stored scores alone. The capture is recorded as "incomplete: matchups" and not stamped. Power Pulse writes no rows from it.
- syncLeagueSlate never throws, so nothing in the pass can reject because of it. Power Pulse starts after it, the capture's stamp waits for it, results run last, and rankings and the transaction request do not wait.

C27
- Weeks asked for are the newest stored week for this season minus 3, never below 0, to last scored week plus 1. The stored week is read per season, and a new season is a new Sleeper league with nothing stored, so the walk cannot cross a season. Weeks 1 to 3 start at 0.
- Discord cannot be flooded. The relay filters on the time a trade went through, with a 24 hour age limit, checks its own ledger, and sends at most 5 messages a league a run. Waiver posts are off.
- Feed duplicates are stopped by the unique key. The feed page reads by day window with its own 200 row cap, so page weight does not change. The 35 day value is used only in project.ts, and no visitor text describes it.
- What newly appears from rows already stored: 2 trades between 7 and 35 days old. The 6 "chopped" rows in that range move nothing and make no card. How many leagues gain rows from the new look back cannot be read from our data.
- The key read is paged with a stable order. The largest 35 day window today holds 379 rows.

C28
- Live: 202 rows, 376 keys, 73 leagues. The migration's expression, run as a SELECT, leaves none.
- Kept: mascot_message (2,753), mascot_message_emotion_leg_N (3,256), mascot_item_type_id_leg_N (25,247), show_mascots (858). Code and SQL use the same prefix. The rest of the object is unchanged.
- upsertLeagueUsers is the only write of a member object to league_users, so a sync cannot put the lines back. No trigger on league_users. Running 0438 twice changes nothing the second time. It must run after the deploy, as its header says.
- No copy in rosters, leagues, league_drafts, league_activity, league_blueprint_cache, order_admin_snapshots, relays, league_relay_posts, user_preferences, manager_pulse_cache, manager_pulse_live_reports or the On The Clock draft, snapshot, projection and pulse caches.

Probe
- Nothing stored and a failed probe: the week goes to failedWeeks, the sync is not ok, no "no schedule" answer. Nothing stored and an empty probe: noScheduleYet, one request. Weeks stored: never probed, on force or otherwise, and empty answers keep the stored rows. All 47 leagues of 2026 with nothing stored are outside in season and post season.

Rules
- Writes to leagues, rosters, league_users and league_transactions stay in lib/league-pulse.ts. No new cron walks leagues. No sleep added.

Checks run
- npx vitest run on the piece's tests, the activity, capture set and relay tests: 36 files, 654 tests passed.
- npx tsc --noEmit -p .: clean.
- npm run verify:idp-invariant: exit 0, "every sampled ordinary league is identical".
- Test diffs for league-power-pulse and league-footprint-sync read in full: additions only, no case weakened. project-results.test.ts and league-matchups.test.ts pass, but I read only the start of that diff, and league-matchups.test.ts also holds the other reviewer's piece.

COULD NOT CHECK
- Live behavior against Sleeper (no sync was run, because that writes).
- Whether Sleeper ever answers a finished week with all zeros (finding 3).
- Migration 0438 was checked as a SELECT only, not applied.
- I did not search every table for mascot lines: league_matchups, league_transactions, draft_selections and the power rankings, Power Pulse, WAR and ledger caches were left out. They store matchup, move, pick and model data, not member objects.
