Build report, batch M-WF08-1: audit 229, 230, 339, 340, 341, 342

DATABASE STEP
- supabase/migrations/0414_leagues_capture_attempted.sql (NOT applied). Adds leagues.capture_attempted_at. No policy change. Apply it, then regenerate lib/database.types.ts. The code reads and writes the column through an untyped client, so it builds and runs without it; until it is applied, the heal in 340 (second part) is off and only the three pages' fix works.

OWNER NUMBERS AND WORDING TO CONFIRM (built, not yet seen by the owner)
- 229 limit: 100 signed-out syncs per 5 minutes, whole site (GUEST_SYNC_SITE_BUDGET, lib/league-endpoint-limits.ts).
- 339: wait 3 days before deleting (was 1 hour), at most 10 deletions a day. Hide-first was not built (needs a database change and the owner's choice).
- 342: after 2 failed capture jobs in 7 days a past-season league is not queued again until they age out.

229
- A signed-out caller claims one shared slot after their own slot, only when a sync is really needed (not for fresh or frozen leagues). Refresh does the same after its two limits. Members are never counted. A refused visitor slot is released.
- New refusal reason "busy" (429). The league list shows the message and does not add "try again in 5 seconds".
- Files: lib/league-on-demand-sync.ts, lib/league-endpoint-limits.ts, app/api/leagues/[league_id]/sync/route.ts, app/api/leagues/[league_id]/refresh/route.ts, lib/league-sync-queue.tsx.
- Visitor sentence: "Too many signed-out visitors are syncing leagues right now. Sign in, or try again in 5 minutes."
- Side effect: a signed-out Refresh refused by the shared budget has already taken that league's 60 second cooldown.

230
- Only "Saving the league failed" is stored in pulse_error and returned to pages, for the child write, the league upsert and the final stamp. Detail goes to the server log and stays in syncFailed (server side). Sync all and footprint jobs never put it in last_error.
- League page sentence (replaces the stored text): "The last refresh of this league failed, so what you see may be out of date."
- LEAGUE_NOT_FOUND_ERROR unchanged.
- Rows already holding raw database text in pulse_error keep it (readable through the public API) until their next sync. Not queried.

339
- Before a delete: the most recently synced other league is looked up on Sleeper. Missing, failed, or no such league keeps the league. Daily cap through try_claim_rate_limit; an unreadable count keeps the league. Reaching the cap emails the owner once a day. New "held" outcome, counted in the maintenance result.
- Files: lib/league-removal.ts (header also lists Game Plan choices now), lib/league-maintenance.ts, lib/email/league-removal-emails.ts (new).
- Email subject: "FF Beacon: league deletion daily limit reached". Heading: "League deletions reached the daily limit". Body: "Sleeper reports more than 10 leagues as gone today. Only 10 are deleted in one day." and "If Sleeper is having a fault, no action is needed: the other leagues are kept and checked again later."

340 (with sync path report 4.7)
- Draft, Waivers and Personal Team Review run the derived pass after the response (Next after()) when the core was not cached. New lib/league-derive-after.ts.
- Any derived pass also takes the capture set when capture_completed_at is missing or older than last_pulsed_at and no try in the last 15 minutes (captureIsOwed). Covers Free Agent Finder, Game Plan and Trade Ideas states, the calculate-only Sync branch and cut-off requests, on their league's next derived pass. Frozen leagues never. captureLeagueRawData stamps capture_attempted_at.
- The signed-out shortcut in pulseLeagueDerived was left as is: it only skips when this instance already ran a pass after the last sync, for 5 minutes, which is inside the 15 minute gap.
- Brackets being erased was already fixed by an earlier commit (checked).

341 (with 4.8)
- Sync all retries when syncFailed is set, with "This league could not be synced in full" in last_error.
- Relay records sync_status error, adds a failedSteps entry and posts nothing for that league that run.
- refreshStaleLeagues counts it as failed and skips the derived pass.

342 (with 4.11)
- A past season needs capture until frozen_at is set. A finished current season needs a capture at or after last_pulsed_at. Both readers pass frozen_at and last_pulsed_at.
- pulseLeagueFootprint also no longer skips the capture on a cache hit for those two cases.
- Files: lib/manager-pulse/freshness.ts, capture.ts, lib/league-bulk-sync.ts, lib/league-pulse.ts.

Tests
- New: lib/league-capture-owed.test.ts. Added cases in league-removal, league-on-demand-sync, refresh route, league-footprint-sync, league-bulk-sync, manager-pulse freshness and capture tests.
- Changed fixtures for the new rules: freshness.test.ts past-season row now needs frozen_at; capture.test.ts "already fresh" row now has last_pulsed_at.
- npx vitest run on lib/league-*, lib/manager-pulse, app/api/leagues, app/leagues, faab, who-should-i-start, trade-finder, lib/email: 205 files, 2926 tests passed.
- eslint on changed files: clean. npm run verify:idp-invariant: exit 0, every sampled ordinary league identical.
- tsc: no errors in my files. Last run had one in lib/donate/money-events.ts(134), another builder's (earlier runs showed others in membership-manage.ts, relays/threads.ts, same-page-controls.test.tsx).
- Not checked in a browser. No test for the three pages' after() call or the relay syncFailed branch.

Not built
- Sync path report 4.1, 4.2, 4.3, 4.5 (owner decisions). 44, 1158, 291, 1195, 1329 are not this batch.

Noticed, not fixed
- runOneJob still writes "league read failed: <database message>" and thrown error messages to league_sync_jobs.last_error, which its owner can read.
- lib/league-relay/relay.ts and others are being edited by another builder in this tree; my change there is the core.syncFailed block only.

Review fixes
(review-M-WF08-1.md findings 1 to 8. This section replaces anything above that it contradicts.)

1 (342). A paused league is sent with paused: true and stored as failed with "This league could not be read in full, so it was left out." New migration supabase/migrations/0417_manager_pulse_paused_league.sql (NOT applied): enqueue_manager_pulse_capture from 0325 plus that branch. The SQL has not been run against any database. Audit 14: finalize.ts counts failed rows into leagueSeasonsFailed, which empties the avoid pool, so "every league read" holds. No finalize change.
2 (339). Email rewritten (below). The review's "stop the maintenance job" would not stop page view deletions, so the email names the daily limit instead. LEAGUE_REMOVAL_DAILY_CAP = 0 refuses every claim.
3 (340). The Sync button now runs the derived pass for a fresh league still owed a capture (readCaptureState is exported). Tool pickers unchanged. Before 0414 it reads as not owed.
4 (339). Maintenance counts heldByCap and adds a failedSteps line: "leagueRemoval: daily deletion limit reached, N leagues kept".
5 (229). GUEST_SYNC_SITE_BUDGET.max is 60.
6. Tests: lib/league-derive-after.test.ts, app/leagues/derive-after-pages.test.ts (source check of the three pages), lib/league-relay/relay-sync-failed.test.ts.
7 (342). The pause list is built from the discovered league-seasons, so a league with no stored row is paused too.
8 (339). Comment names LEAGUE_REMOVAL_CONFIRM_MS.

Every visitor-facing and email sentence, final
- Signed-out refusal (Sync, tool pickers, Refresh): "Too many signed-out visitors are syncing leagues right now. Sign in, or try again in 5 minutes."
- Sync all job reason: "This league could not be synced in full"
- Stored and returned save failure: "Saving the league failed"
- League page: "The last refresh of this league failed, so what you see may be out of date."
- Manager Pulse league row detail: "This league could not be read in full, so it was left out."
- Email subject: "FF Beacon: league deletion daily limit reached"
- Email title: "FF Beacon league deletions"
- Email heading: "League deletions reached the daily limit"
- Email lead: "10 leagues were deleted in the last day and cannot be restored in full. Sleeper reports them as gone."
- Email line: "Time: <Eastern time>"
- Email line: "The others are kept for now. If Sleeper still reports them as gone after a day, up to 10 more are deleted."
- Email line: "If you think Sleeper is wrong, have the daily deletion limit set to 0 and deploy. That stops every deletion, including those started by page views."

Release steps, in order
1. Gate and verify:idp-invariant.
2. Apply 0414, then 0417 (both safe before the push). 0417 must be in before the new code runs, or a paused league is stored as fresh.
3. Regenerate lib/database.types.ts, then commit.
4. Push when the owner says so.
5. After the deploy, clear the raw database text already stored (one league at review time):
   update leagues set pulse_error = 'Saving the league failed' where pulse_error like 'Saving the league failed:%' or pulse_error like 'Failed to %';
   The review's cleanup is for leagues.pulse_error; it gives no SQL for league_sync_jobs.last_error.
6. Open Draft or Waivers for a league not synced in the last hour and confirm capture_attempted_at and capture_completed_at are stamped.

Checks after the fixes
- vitest, same set as above: 208 files, 2948 tests passed.
- tsc: no errors anywhere. eslint on the changed files: clean.
- npm run verify:idp-invariant after the review fixes: exit 0, every sampled ordinary league is identical.
