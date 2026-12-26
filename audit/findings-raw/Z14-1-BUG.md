Reviewed: 228 files, 16712 lines. Skipped: nothing.

### Z14-1-BUG-01
- Category: Database
- Severity: Medium
- Title: The live draft sync lock can expire while a sync is still running, and the older sync can then undo the newer one
- What is wrong: When a draft board refreshes, the site takes a 15 second lock so only one refresh runs at a time. One slow answer from Sleeper is allowed to take 20 seconds, so the lock can run out mid-refresh and a second refresh can start. If the slower, older refresh finishes last, it can remove picks the newer one just saved, set the pick count back, and start the wait before another refresh. A visitor in a live draft would see recent picks disappear until the next refresh.
- Location: supabase/migrations/0110_on_the_clock_sync_lock_rpcs.sql:50 (claim), supabase/migrations/0110_on_the_clock_sync_lock_rpcs.sql:96 (complete), supabase/migrations/0110_on_the_clock_sync_lock_rpcs.sql:116 (release), lib/on-the-clock/default-settings.ts:41 (15 seconds), lib/sleeper.ts:10 (20 second timeout), lib/on-the-clock/sleeper-sync.ts:397 (delete), lib/on-the-clock/sleeper-sync.ts:502 (complete)
- Evidence: complete and release match on the draft id only, with no token to show which run holds the lock. The sync deletes cached picks above its own highest pick with `.gt("pick_no", highestPickNo)`, so a run holding an older pick list deletes newer rows. Migration 0114 changed only the grants, and no later migration replaces these functions.
- How checked: code trace only
- Proposed fix: Have the claim return a random token stored on the row, require it in complete and release, and check it is still current before the pick writes and delete. Also raise the lock above the longest realistic sync, for example 60 seconds.
- What the fix could break: A sync killed partway would block refreshes for the longer lock time. The function signatures change, so the migration and the code must ship in a compatible order.
- Needs database change: yes
- Effort: medium
- Confidence: medium, the missing token and the timings are clear in the code, but how often a sync passes 15 seconds in production was not measured

### Z14-1-BUG-02
- Category: Database
- Severity: Medium
- Title: Switching the trade check ruleset can leave the site with no rules at all
- What is wrong: Making a different ruleset active takes two separate steps: turn the old one off, then turn the new one on. If the second step fails, the old one is not turned back on. Trade checks then keep running with an empty rule list and give visitors verdicts without the owner's adjustments. The admin sees an error, but visitors get no sign of it.
- Location: app/admin/signal-check/actions.ts:206, app/admin/signal-check/actions.ts:213, supabase/migrations/0100_signal_check_rulesets.sql:43, lib/signal-check/settings.ts:276, lib/signal-check/run-manual.ts:94
- Evidence: The unique index allows at most one active ruleset, not exactly one. The reader falls back quietly: `if (!ruleset) return { version: null, rules: [] };`. Migrations 0159 and 0160 already solved the same problem for the default source and the reference with a single database function.
- How checked: code trace only
- Proposed fix: Add a service-role-only database function that checks the target exists, then clears the old ruleset and activates the new one in one transaction. Call it from setActiveRuleset.
- What the fix could break: Little. The new function needs its execute permission removed from public, anon and authenticated.
- Needs database change: yes
- Effort: small
- Confidence: high, both steps and the empty fallback are visible in the code, though it needs a failure between two quick writes to happen

### Z14-1-BUG-03
- Category: Database
- Severity: Medium
- Title: Several log and queue tables are never cleaned out
- What is wrong: The Beacon Brief log stores the full prompt and full reply for its AI calls, and no code was found that removes old rows. Finished Brief jobs, finished league sync jobs and requests, and Signal Scout activity counters also stay forever. They grow with normal use and take up database disk space, which is capped for this project. The visitor sees no effect until space runs short.
- Location: supabase/migrations/0090_beacon_brief_logs.sql:16, supabase/migrations/0087_beacon_brief_queue.sql:18, supabase/migrations/0172_league_bulk_sync_queue.sql:57, supabase/migrations/0172_league_bulk_sync_queue.sql:77, supabase/migrations/0131_signal_scout_activity_counters.sql:33, lib/beacon-brief/ai.ts:63
- Evidence: A search of app, lib and scripts for deletes on these tables found no scheduled cleanup. Only single-item admin deletes exist in app/admin/beacon-brief/actions.ts. The nightly job app/api/cron/recalculate-derived/route.ts already prunes similar tables, and lib/cron-health.ts:425 prunes the cron history.
- How checked: code trace only
- Proposed fix: Add these tables to the nightly cleanup with a set age, for example 90 days for Brief logs and 30 days for finished jobs and counters. Delete in small batches and never touch pending or running rows.
- What the fix could break: Old prompts and replies would no longer be on the admin Logs page, and older days would leave the Signal Scout integrity figures. The owner should choose how long to keep them.
- Needs database change: no
- Effort: small
- Confidence: medium, no cleanup exists in the code, but the current table sizes were not checked

### Z14-1-BUG-04
- Category: Database
- Severity: Low
- Title: A slow league sync can release the lock held by a newer one
- What is wrong: Each person may run one league sync at a time. If a sync runs past its 3 minute hold, a second one can start, and when the first ends it releases the second one's hold. A third sync could then run alongside the second. The comment in the migration says this cannot happen, but the code does not prevent it.
- Location: supabase/migrations/0168_league_sync_attempts.sql:174 (comment), supabase/migrations/0168_league_sync_attempts.sql:186, lib/league-on-demand-sync.ts:40
- Evidence: Release updates `where actor_key = p_actor_key and released_at is null`. A newer claim on the same row also has an empty released_at, so it matches. No later migration replaces the function.
- How checked: code trace only
- Proposed fix: Return the claim time or a token from the claim, pass it to release, and match on it.
- What the fix could break: A caller still using the old signature would fail to release and wait out the hold, so keep the old signature until the new code is live.
- Needs database change: yes
- Effort: small
- Confidence: medium, the logic gap is certain, but it needs a sync longer than 180 seconds and whether the host allows one was not confirmed

### Z14-1-BUG-05
- Category: Database
- Severity: Low
- Title: An unused, expensive player finishes calculation is still open to the public
- What is wrong: The database has a function that ranks a whole position across the requested seasons each time it is called. The site now reads a saved table instead, and no code calls the function. Anyone with the site's public key can still call it repeatedly, which uses database time that visitors need.
- Location: supabase/migrations/0298_positional_finishes_idp.sql:152, supabase/migrations/0124_fix_get_player_positional_finishes.sql:83
- Evidence: 0124 grants execute to anon and authenticated, and no later migration removes the grant. In app, lib, components and scripts the name appears only in comments and generated types, not in a call.
- How checked: code trace only
- Proposed fix: Remove execute permission from public, anon and authenticated, or drop the function and regenerate the types.
- What the fix could break: Nothing found in this repository. An outside script using the public key would stop working.
- Needs database change: yes
- Effort: small
- Confidence: high, on it being public and unused; its actual running time was not measured

### Z14-1-BUG-06
- Category: Database
- Severity: Low
- Title: An article history entry can be lost without any error
- What is wrong: Each rewrite of a Brief article saves a copy to its history. The code reads the last number, adds one and saves, but does not check whether the save worked. If two rewrites of one article finish together, both pick the same number, the database rejects one, and that copy is missing from the history. The live article is not affected.
- Location: lib/beacon-brief/worker.ts:2231, supabase/migrations/0089_article_revisions.sql:28, lib/brief-desk/publish.ts:78
- Evidence: The table has `unique (article_id, revision_number)`, and snapshotRevision ignores the insert error. The same read-then-add pattern is in lib/brief-desk/publish.ts.
- How checked: code trace only
- Proposed fix: Check the insert error, retry with a fresh number on a duplicate, and log any other failure.
- What the fix could break: Very little. The retry needs a small limit.
- Needs database change: no
- Effort: small
- Confidence: medium, the ignored error is clear, but two rewrites of one article at the same moment should be rare

### Z14-1-BUG-07
- Category: Database
- Severity: Suggestion
- Title: The draft tracker limits can be passed by sending requests at the same time
- What is wrong: The database counts a user's saved trackers and picks before allowing another, so nobody can store an unlimited amount. Requests sent at the same moment can each see the old count and all be accepted. This affects only the user's own data and extra storage.
- Location: supabase/migrations/0220_draft_tracker_limits_in_the_database.sql:42, supabase/migrations/0223_draft_tracker_functions_pin_search_path.sql:15 (current version, trackers), supabase/migrations/0223_draft_tracker_functions_pin_search_path.sql:36 (current version, picks)
- Evidence: The trigger counts existing rows and then allows the insert, without a lock on the user or the tracker.
- How checked: code trace only
- Proposed fix: Take a transaction-level advisory lock keyed on the user id or tracker id before counting.
- What the fix could break: Simultaneous saves by one user would wait briefly for each other.
- Needs database change: yes
- Effort: small
- Confidence: medium, the pattern is a known race, but it was not reproduced

Outside my piece
- lib/signal-scout/round-engine.ts:740 reads a player's totals, adds to them in code and writes them back, so two rounds finishing together could lose one result, and a failure between the two writes could leave the overall and daily totals out of step. Whether the one-active-round rule fully prevents the overlap was not confirmed.
