Reviewed: 187 files, 16891 lines. Skipped: nothing.

### Z14-2-BUG-01
- Category: Database
- Severity: Low
- Title: A Long Shot bonus can vanish from a player's career total
- What is wrong: When a player finishes a game, the site reads their old career total, adds the new points, then saves the finished number over whatever is there. If the nightly job pays yesterday's bonus between that read and that save, the save erases the bonus. The bonus still shows on the game itself, but the career total stays too low, and nothing pays it again.
- Location: supabase/migrations/0369_long_shot_atomic_writes.sql:94-103, supabase/migrations/0369_long_shot_atomic_writes.sql:134-141, lib/long-shot/stats.ts:36-70, lib/long-shot/settle.ts:151-156
- Evidence: Completion writes an absolute value read earlier: `total_points = excluded.total_points,` (0369:96), from `p_total_points: (prev?.total_points ?? 0) + attempt.base_points` (stats.ts:63). Settlement adds in place: `total_points = public.long_shot_user_stats.total_points + excluded.total_points,` (0369:138). The completion function neither locks the stats row nor compares it with the value that was read. The settled_at guard (0369:125) stops a second payment.
- How checked: code trace only
- Proposed fix: Pass the day's points and long shot count to long_shot_record_completion and add them to the stored columns in SQL, taking the stats row lock first. Compute the streak from the locked row too.
- What the fix could break: The function's parameters change, so the database function and lib/long-shot/stats.ts must ship together, or the old signature must stay until the new code is live. A slip in the streak rule would affect every player's streak.
- Needs database change: yes
- Effort: small
- Confidence: high, for the race itself; the window is very short (the settle job runs at 05:30 UTC) and no real case was looked for

### Z14-2-BUG-02
- Category: Performance
- Severity: Low
- Title: Two nightly roster calculations have no protection from the 8 second database limit
- What is wrong: Two jobs count every player on every stored roster in one step, so they get slower as more leagues are added. Calls from the site are cut off after 8 seconds. An earlier job hit that limit and was given a longer allowance, but these two were not. Once they pass 8 seconds, the roster percentages used by Manager Pulse and Waiver Wire stop updating and keep showing old figures.
- Location: supabase/migrations/0335_player_roster_exposure_safeupdate.sql:21-66, supabase/migrations/0292_player_roster_rates.sql:104-186, supabase/migrations/0258_player_roster_exposure.sql:10-15, supabase/migrations/0171_rebuild_positional_finishes_repair.sql:35-48, app/api/cron/recalculate-derived/route.ts:105, lib/waiver-wire/roster-rates.ts:40
- Evidence: 0171 records that these calls inherit 8 seconds and fixes its own function with `set statement_timeout to '300s'`; 0298 does the same at line 51. Neither function here has that clause. The 0258 header itself predicts the growth: `number of leagues anyone has ever opened, so at ten thousand leagues the` / `same query is ten seconds`.
- How checked: code trace only
- Proposed fix: Add `set statement_timeout to '300s'` to both functions. Consider the same for long_shot_history_recompute (0371_long_shot_history_recompute.sql), which covers the whole table when no start season is given and also lacks it. Whether that one is near the limit is not known.
- What the fix could break: Very little. A runaway rebuild could hold a connection for up to 5 minutes, so it should stay below the cron's own limit.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the missing setting is certain but today's run time was not measured (0258 recorded about 310 ms at 3,704 rosters)

### Z14-2-BUG-03
- Category: Database
- Severity: Low
- Title: Finished league sync jobs and old Manager Pulse lookups are kept forever
- What is wrong: Every Sync all and every Manager Pulse lookup adds a row for each league involved, often hundreds at a time. No scheduled cleanup removes them once the work is done. They use up database disk space, which a later migration says was already near its limit.
- Location: supabase/migrations/0267_manager_pulse_review_fixes.sql:4-10, supabase/migrations/0172_league_bulk_sync_queue.sql:57, supabase/migrations/0172_league_bulk_sync_queue.sql:77, supabase/migrations/0250_manager_pulse_runs.sql:32, supabase/migrations/0251_manager_pulse_run_leagues.sql:29, lib/league-maintenance.ts
- Evidence: 0267:9 says `grows with history, because nothing ever deletes a finished job.` A search of lib, app and the SQL functions found no cleanup for league_sync_jobs, league_bulk_sync_requests, manager_pulse_runs or manager_pulse_run_leagues. The only direct delete removes an empty request (0172:266). The league-maintenance job prunes other tables only.
- How checked: code trace only
- Proposed fix: Add a step to the league-maintenance cron that deletes, in small batches, closed runs and finished requests older than a set age such as 90 days. Their jobs and league rows go with them through the existing cascades.
- What the fix could break: Deleting too recent a row could reset a cooldown or break a lookup still in progress, so only old, closed rows may go. Any admin count over all time would shrink.
- Needs database change: no
- Effort: small
- Confidence: high, on the missing cleanup; the current table sizes were not checked

### Z14-2-BUG-04
- Category: Database
- Severity: Low
- Title: The limits on bookmarks and saved drafts can be passed by simultaneous requests
- What is wrong: The database counts a member's existing bookmarks or drafts before allowing one more, but two requests arriving together both see the same count and both get in. The bookmark migration says this check closes exactly that gap, and it does not. A member could end up slightly over the limit, and the bookmark notes say reordering misbehaves above 40.
- Location: supabase/migrations/0280_user_bookmarks_cap_and_index.sql:13-19, supabase/migrations/0280_user_bookmarks_cap_and_index.sql:37-56, supabase/migrations/0223_draft_tracker_functions_pin_search_path.sql:15-34, supabase/migrations/0223_draft_tracker_functions_pin_search_path.sql:36-69
- Evidence: 0280:18 claims it `closes it where the race actually happens.` The trigger then runs `select count(*) into existing` (0280:46) with no lock, so it cannot see another request's unsaved row. The 25 draft and 1200 pick limits use the same pattern (0223:23 and 0223:57). No later migration redefines these functions, while 0320, 0398 and 0399 do take a lock for similar limits.
- How checked: code trace only
- Proposed fix: Take a transaction advisory lock keyed on the user (or on the draft, for picks) before each count.
- What the fix could break: Simultaneous saves by one member would wait briefly for each other. Different members are not affected.
- Needs database change: yes
- Effort: small
- Confidence: high, because the count has no lock under the default isolation level; the impact is small

### Z14-2-BUG-05
- Category: Performance
- Severity: Low
- Title: A few very large lookups can hold up everyone else's league sync
- What is wrong: The sync queue is meant to take turns between members so one large request cannot block the rest. It only takes turns among the 500 oldest waiting jobs. When large requests fill those 500 places, a member who asks later waits until enough of them clear, even for a single league.
- Location: supabase/migrations/0267_manager_pulse_review_fixes.sql:66-94
- Evidence: The candidate list is cut by age before owners are ranked: `order by run_after, created_at` / `limit 500` (0267:76-77), then `order by r.rank_in_owner, r.created_at` (0267:92). The comment at 0267:70 says this gives the same interleaving as ranking over the whole queue. That is only true when 500 or fewer jobs are due. One Manager Pulse run may queue 250 leagues by default.
- How checked: code trace only
- Proposed fix: Pick the oldest few due jobs for each owner, then rank those, in place of one shared window of 500. Correct the comment.
- What the fix could break: This function feeds all league syncing, so a mistake could stall the queue or slow each claim. It needs a test with several large owners.
- Needs database change: yes
- Effort: medium
- Confidence: medium, because the logic is clear but it takes several large requests at once to show

### Z14-2-BUG-06
- Category: Database
- Severity: Suggestion
- Title: The migration files alone may not rebuild the database
- What is wrong: Ten indexes that speed up the site were created by hand and appear in the migration files only as comments. Another file has commands that its own notes say cannot run inside a transaction. A new test copy or a recovery built from these files could stop partway, or finish without those indexes and run slower. The live site is not affected.
- Location: supabase/migrations/0276_drop_unused_indexes.sql:31-33, supabase/migrations/0276_drop_unused_indexes.sql:44-161, supabase/migrations/0271_players_sleeper_slug_tail.sql:54, supabase/migrations/0273_latest_row_indexes.sql:28-31, supabase/migrations/0275_hot_fk_indexes.sql:36-48
- Evidence: 0276 has 13 live commands such as `drop index concurrently if exists idx_articles_type;` (0276:44). The one index in 0271, two in 0273 and seven in 0275 are comment lines only, and a search found no later migration that creates them.
- How checked: code trace only
- Proposed fix: Add one new migration that creates the ten indexes with `create index if not exists`, which does nothing where they already exist. Change 0276 to plain `drop index if exists`.
- What the fix could break: Nothing on live if the ten indexes exist there under the same names. If one is missing, creating it would briefly block writes to that table, so check first.
- Needs database change: yes
- Effort: small
- Confidence: medium, because the missing indexes are certain from the files, but whether 0276 fails depends on the tool that runs it, and that was not tested

Outside my piece: nothing to report.
