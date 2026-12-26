Review, batch M-WF08-1: audit 229, 230, 339, 340, 341, 342 (security, code and database)

VERDICTS
- 229: safe to commit as built. The limit number needs the owner; I recommend 60, not 100 (finding 5).
- 230: safe to commit as built. Run the one-row cleanup in the release steps.
- 339: not safe until finding 2 (alert email wording) is fixed. The deletion logic is right.
- 340: not safe until finding 3 (the Sync button skips an owed capture) is fixed. The three pages and 0414 are right.
- 341: safe to commit as built. Finding 6 is a missing test.
- 342: not safe until finding 1 (a paused league is counted as read) is fixed.
- Migration 0414: safe to apply before the deploy.
- Nothing from sync path report 4.1, 4.2, 4.3 or 4.5 was built.

WHAT I RAN AGAINST THE DATABASE
Read-only selects on: leagues (counts by status, season, frozen, capture and error text), league_sync_jobs (counts, failed jobs, Sleeper calls per job), league_sync_attempts, league_refresh_attempts, rate_limit_hits, community_leagues (count), pg_policies, pg_views, pg_trigger, information_schema.columns.
One transaction in one execute_sql call: begin; the 0414 alter table and comment; one select (policy count, anon privileges, row security flag, filled count); rollback. It ran without error. A later select confirmed the column does not exist, so nothing persisted.
No other writes. No Sleeper calls.

TESTS AND LINT I RAN
- vitest on the batch's test files plus league-maintenance, league-capture-set, lib/league-relay, app/api/leagues and metadata-no-sync: 31 files, 464 tests passed.
- eslint on the batch's source files, app/leagues, app/api/leagues and lib/manager-pulse: clean.
- Not run: typecheck, build, verify:idp-invariant (the builder reports it passed), browser.
- I judged "fails without the fix" by reading the tests. I did not revert any code to prove it.

RELEASE STEPS, IN ORDER
1. Fix findings 1 to 3, set the guest limit, run the gate and verify:idp-invariant.
2. Apply 0414. The old code never names the column, so this is safe before the push.
3. Regenerate lib/database.types.ts, then commit.
4. Push when the owner says so.
5. After the deploy, clear the raw database text already stored (1 league today, readable by anyone):
   update leagues set pulse_error = 'Saving the league failed' where pulse_error like 'Saving the league failed:%' or pulse_error like 'Failed to %';
6. Open Draft or Waivers for a league not synced in the last hour and confirm capture_attempted_at and capture_completed_at are stamped. This is the only real check of the after() call.

THE NUMBERS THE BUILDER ASKED ABOUT
- 100 guest syncs per 5 minutes: chosen by the builder. The brief suggested 30, a verifier said 30 is probably too low and that the number is the owner's. Data: the ledger keeps only each visitor's latest sync, so these are lower bounds: 1,209 networks since August, at most 4 in one 5 minute block, 11 in one hour, 84 in one day. Queue jobs that fetch a league average 31 Sleeper calls (50 at most), so 100 syncs in 5 minutes is about 620 calls a minute, above the 600 a minute call budget. 60 is about 370.
- 3 day wait: the brief says "a few days"; both verifiers leave the length to the owner. No league is waiting for deletion today (0 of 2,299).
- 10 deletions a day: chosen by the builder. The brief asks for a cap with no number. With none waiting, 10 is ample.
- 2 failures in 7 days: chosen by the builder; the brief and both verifiers ask for some limit. Data: 14 failed jobs ever across 9 leagues, 4 of which failed twice or more, all "capture set incomplete", all in September. Only 1 past league is not final today. Not an owner question; keep it.

OWNER DECISIONS THAT REMAIN
1. Signed-out visitors syncing leagues. What happens: when too many signed-out people sync leagues in the same five minutes, the next one is asked to sign in or wait. Members are never affected. Choices: 30, 60 or 100 syncs per five minutes. My pick: 60. The most on record is 4, and 100 could use up our whole Sleeper allowance.
2. Leagues Sleeper says no longer exist. What happens: we keep our copy for three days, check again, then delete at most ten a day and email you if the limit is reached. Choices: accept that; choose a different wait or limit; or hide a league first and delete it 30 days later, which is more work. My pick: accept three days and ten.

FINDINGS

1. #342, should fix, required before commit. lib/manager-pulse/capture.ts, needsCapture and the enqueue payload (about lines 315 to 420).
Wrong: a paused league is sent with needs_capture false, and the enqueue function (migration 0325) stores that as 'fresh', meaning "we hold it". The progress line counts it as read, the "could not be read" line leaves it out, and finalize.ts does not count it as missing, so its rule against drawing an avoid list from a partial history does not apply. Before this change a league that never captured ended as 'failed' and was counted. The issue itself is about a report resting on part of a season "with nothing to say so".
Change: after the enqueue succeeds, and before reading progress, set this run's manager_pulse_run_leagues rows for the paused ids to status 'failed' with a plain detail such as "This league could not be read in full, so it was left out." A run that queues nothing goes straight to computing, so a worker could finalize before that update. The clean way is a flag in the payload that the enqueue function stores as 'failed', which needs a small migration. Add a test that a paused league is counted as failed.
The pause is otherwise sound: it covers past seasons only, never the current one; it lifts by itself as failures pass 7 days; opening the league page still captures it; a failed read of the job table pauses nothing.

2. #339, should fix, required before commit. lib/email/league-removal-emails.ts, the lines array.
Wrong: "If Sleeper is having a fault, no action is needed" is not true. The email is sent only after 10 leagues have already been deleted for good, and if the wrong answer continues another 10 go the next day. The owner is told to do nothing in the one case where they should act.
Change: "10 leagues were deleted in the last day and cannot be restored in full. The others are kept for now. If Sleeper still reports them as gone after a day, up to 10 more are deleted. If you think Sleeper is wrong, stop the league maintenance job." Build the numbers from notice.cap. Page views can also delete, so confirm the stop instruction covers that, or leave that sentence out.

3. #340, should fix, required before commit. lib/league-on-demand-sync.ts lines 237 to 253.
Wrong: the Sync button answers "synced" for a copy under 60 minutes old without looking at the capture stamps. After a core-only sync (Free Agent Finder, or a request cut off halfway) the member presses Sync, is told it worked, and transactions and brackets are still missing. captureIsOwed exists now, but this path returns before anything reads it. The sync path report lists this under Path C, and the owner's rule is that a sync collects everything.
Change: when options.calculateIfMissing is set, also treat the league as owed when captureIsOwed is true, and take the existing calculateOnly branch, which runs the derived pass and captures. Export readCaptureState and use it, so a missing column before 0414 still means "not owed". Leave the tool pickers alone. Test: a fresh, 'ok' league with capture owed runs the derived pass; one inside the 15 minute gap does not.

4. #339, minor. lib/league-removal.ts holdRemoval.
The once-a-day email slot is claimed before the send, so a failed send means no alert for a day, only a server log line. Held leagues also reach only the maintenance result. Change: when out.held is above zero for the daily cap, add a failedSteps line in runLeagueMaintenance so the cron health check shows it too.

5. #229, should fix (a number). lib/league-endpoint-limits.ts GUEST_SYNC_SITE_BUDGET.max.
Change 100 to 60 if the owner agrees. Reasons are above.

6. #340 and #341, minor, missing tests.
- lib/league-derive-after.ts: no test. Mock next/server after(), run the callback, and check resynced true, Positional WAR off, and that a throw is caught.
- The three pages: no test that a cached core does not schedule the pass. The draft page already has a source-reading test that can be extended.
- lib/league-relay/relay.ts syncFailed: add a test that the community row gets 'error', failedSteps gets one entry, and neither the derived pass nor any send runs.

7. #342, minor. lib/manager-pulse/capture.ts, the leaguesThatKeepFailing filter.
It is built from stored rows, so a past league whose first fetch always fails has no row and is queued on every report without limit. Change: build the list from leagueSeasons with season < seasonTo instead of from stateByLeague. A finished current-season league that never settles also has no limit until the March rollover; 3 leagues are in that state today, so I would leave it.

8. #339, minor. lib/league-pulse.ts lines 629 to 630.
The comment still says the second answer comes "at least an hour later". Change it to name LEAGUE_REMOVAL_CONFIRM_MS.

WHERE I LOOKED AND FOUND NOTHING WRONG
- 229 keying: the visitor key is "user:" plus the account id, or "ip:" plus a salted hash of the trusted address, never a plain address. resolveRateLimitActorKey does this with the same salt as hashClientIp. The order is validation, fresh and frozen answers, the visitor's own slot, the shared slot, then Sleeper. A refused visitor's slot is released. It fails closed. One shared bucket covers Sync, the tool pickers and Refresh. One network manages roughly 30 syncs in 5 minutes, so a few networks together can use up the guest budget; that is the trade the brief accepts, and members are unaffected.
- 229 Refresh: a guest refused by the shared budget has already taken that league's 60 second cooldown. Four a minute per caller bounds it. Moving the claim earlier would let cooldown refusals drain the shared budget, so I would leave it.
- 230: the child write, the upsert and the final stamp store and return only the fixed sentence, on the first view too. LEAGUE_NOT_FOUND_ERROR is unchanged. The Refresh route logs the detail and returns "Refresh failed".
- 339 who can remove a league: nobody by hand. No member action deletes one. A page view, queue job or maintenance run can trigger it, but only on Sleeper's own "no such league" answer, twice, three days apart, with no good sync between. A shared league cannot be removed for everyone by one member. Any successful sync cancels the wait. "Missing", "failed" and "no other league to ask" all keep the league. The delete is still the one existing function in lib/league-removal.ts, called from lib/league-pulse.ts and maintenance.
- 340 after(): createAdminClient reads no cookies or headers, so it is allowed after a server component's response. The whole body is in a try, so a throw is logged and the page is unaffected. Sleeper calls go through the shared token bucket with the interactive 1.5 second wait. If it is cut off, captureIsOwed picks the league up once 0414 is applied. It does not run when a child request failed, because that core reads as cached.
- 340 captureIsOwed: frozen leagues are excluded, the attempt is stamped before the requests, and the 15 minute gap covers failing and settling leagues. The signed-out shortcut lasts 5 minutes and never outlives a later sync, so it respects the gap. 329 current-season leagues are owed a capture today and heal as they are opened, not all at once.
- 340 playoff brackets (1, 274): the carry-forward is intact. The settled check and the played-week check (10, 11, 12) are untouched.
- 341: Sync all, the relay and refreshStaleLeagues all stop on a partial answer, and last_error gets the fixed sentence.
- lib/league-relay/relay.ts as it is now: the block sits before the derived pass and every send, mirrors the failed-core branch above it, and fits the other builder's claim and retry code. The watermark does not move. Stale claims were already released before it. sync_detail can hold database text, but community_leagues is service role only.
- 342 season rule: the freshness rule and isPastSeason use the same season function, so a past league is either frozen by its capture or counted as a failure. There is no endless success loop.
- 0414: one nullable column, no backfill, row security on, both leagues policies unchanged, no triggers or views on the table. Anyone can read the new time, like the other sync times on that table. The access matrix is in the header.
- New sentences: the guest sentence and the league page sentence are true and plain. The guest sentence is announced through the existing live regions on the league list and on Refresh, and the list no longer adds "5 seconds" to it.

"SYNC ALL CAN STILL WRITE DATABASE ERROR TEXT TO last_error"
This is audit #1129, already approved, with its own fix (limit the columns members can read). #341 only requires that the new syncFailed path use a fixed sentence, and it does. Leave the rest to #1129.

ALSO NOT THIS BATCH
Sync path report 4.6 to 4.13 also names #1, #274, #44, #1158, #291, #1195 and #1329. After this batch, a failed transactions or bracket fetch still ends in "synced" on Sync, Sync all and Refresh. That is #1158 as widened by 4.9; whoever builds it should use the wider version.
