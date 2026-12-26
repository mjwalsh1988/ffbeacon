Covered: the cron run log for the last 14 days (7 days for the sub-hourly jobs, whose older rows are pruned) for all 31 jobs, newest-row times of the main derived tables, row counts written by the syncs, the freshness checks and the public wording about refresh times, both Supabase advisors, database query statistics since 2026-11-27, and EXPLAIN (without ANALYZE) on 14 queries. All figures were read on 2026-12-24 at about 20:30 UTC.

### DATA-07-01
- Category: Data accuracy
- Severity: Medium
- Title: The stale-data check cannot see when our own weekly projections stop updating
- What is wrong: The site stores two sets of weekly projections in one table, Sleeper's and FF Beacon's own. The freshness check looks only at the newest row in the whole table, so Sleeper's updates hide a stopped FF Beacon build. This happened on December 22, 23 and 24: the build failed three days in a row and the check still reported no stale tables. The separate failed-job email did go out, so the owner was told, but a build that ran "successfully" without refreshing its rows would go unnoticed.
- Location: lib/data-freshness.ts:118-125 (the player_weekly_projections entry has no `match` on source; the player_value_history entries at lines 126-148 do). Shown on /admin and used by app/api/cron/cron-health/route.ts.
- Evidence: cron_runs has build-beacon-projections as error on 2026-12-22, 12-23 and 12-24 at 14:30 UTC ("canceling statement due to statement timeout"). The last good scheduled build was 2026-12-21 14:30 UTC. At the 2026-12-24 16:00 UTC cron-health run the FF Beacon rows were about 73 hours old against a 48 hour limit, and that run stored staleTables as an empty list. The rows were rewritten at 18:35 UTC that day.
- How checked: read-only query
- Proposed fix: Split the entry into one per source, sleeper and ffbeacon, using the existing `match` field. Give the lookup an index it can use (see DATA-07-02).
- What the fix could break: Little. The ffbeacon entry would report stale in the offseason if no build is expected then, so it needs the same offseason handling as the job itself.
- Needs database change: no (an index is advisable, see DATA-07-02)
- Effort: small
- Confidence: high, because the missed detection is recorded in the run log

### DATA-07-02
- Category: Performance
- Severity: Medium
- Title: The freshness check for draft ADP reads a whole 893 MB table and is getting close to the database time limit
- What is wrong: To find the newest draft ADP row, the check sorts all 572,610 rows because no index covers the column it sorts by. The table grows every night. When the query passes the 8 second limit, the check marks the table "unknown" and not "stale", so the alarm for draft ADP would go quiet. It also makes the admin home page slow, because that page runs the same check.
- Location: lib/data-freshness.ts:156-162 (the entry) and 335-355 (the query and the "unknown" fallback); app/admin/page.tsx (URL /admin)
- Evidence: EXPLAIN shows Parallel Seq Scan on player_market_snapshots, then a Sort on created_at, cost 108,499. Query statistics since 2026-11-27: 45 calls, average 4,733 ms, longest 5,634 ms. pg_indexes shows no index on created_at. The same check on player_weekly_projections.updated_at has no matching index either: 45 calls, average 621 ms, longest 1,876 ms. The file's own comment (lines 307-313) says this read must be an index scan.
- How checked: read-only query
- Proposed fix: Add an index on player_market_snapshots (created_at desc), or check snapshot_date for one source, which the existing (source, snapshot_date desc) index serves. Add player_weekly_projections (source, updated_at desc) if DATA-07-01 is fixed.
- What the fix could break: A new index adds a little nightly write time and disk use. Build it outside the nightly sync window. Switching to snapshot_date changes the measured age by up to a day, so the hour limit would need a second look.
- Needs database change: yes, for the index option
- Effort: small
- Confidence: high, because the plan and the timings agree

### DATA-07-03
- Category: Data accuracy
- Severity: Medium
- Title: The site tells readers that injuries and projections refresh once a day, but game days have several refreshes
- What is wrong: The Who Should I Start page and the How FF Beacon Works guide say projections and injury designations refresh once a day. The guide adds that the inactive list published before kickoff waits for the next day's sync. In season that is out of date: on Sundays, Mondays and Thursdays both refresh several times, timed to land after inactives and before kickoff. A reader deciding a lineup on Sunday morning is told not to trust an update the site does make.
- Location: lib/start-sit/copy.ts:47 (the questions list, also used by app/tools/who-should-i-start/page.tsx:71); app/tools/who-should-i-start/written-sections.tsx:362; app/tools/who-should-i-start/start-sit-board.tsx:151; app/guides/how-ff-beacon-works/page.tsx:479-484. URLs /tools/who-should-i-start and /guides/how-ff-beacon-works
- Evidence: vercel.json lines 8-27 and 64-83 hold five extra game-day entries for each of the two syncs. The run log shows 36 successful runs of each in 14 days, which matches the daily run plus every game-day slot. On 2026-12-24 the projections sync ran at 12:00, 16:45 and 19:55 UTC.
- How checked: read-only query, plus code trace of the wording
- Proposed fix: Say that both refresh every day, and several more times on Sundays, Mondays and Thursdays in season, before the main kickoff windows. In the guide, state separately that FF Beacon's own projections are built once a day, since build-beacon-projections has one schedule, so the current sentence stays true for that engine only.
- What the fix could break: Nothing in the code. Any test that pins the old sentence would need the new text.
- Needs database change: no
- Effort: small
- Confidence: high for the wording and schedule; the live pages could not be fetched, so the text is from the code

### DATA-07-04
- Category: Performance
- Severity: Medium
- Title: Defender player pages read a season of projections to find one team's schedule
- What is wrong: To work out a team's opponents and bye week, a defender's page asks for every projection row for that team. No index includes the team, so the database reads every projection row of that season and source, then throws most of them away. That adds a noticeable wait on a page load that is not already cached.
- Location: lib/player-profile/defender.ts:371-383 (loadTeamSlate). URL: defender player profile pages
- Evidence: EXPLAIN shows an index scan on (source, season, season_type) with team applied only as a filter, cost 35,102 for about 994 rows, then a sort. Query statistics since 2026-11-27: 6,261 calls, average 234 ms, longest 2,985 ms, about 32,700 database pages touched per call.
- How checked: read-only query
- Proposed fix: Add an index on player_weekly_projections (source, season, season_type, team, week) including opponent. Another option is to load one shared slate for all teams per season and cache it.
- What the fix could break: The index adds write cost to a table rewritten several times on game days, and it already has eight other indexes besides its primary key. The shared-slate option needs care so a failed read is not cached as "no games".
- Needs database change: yes for the index, no for the shared slate
- Effort: small
- Confidence: high on the cost, because the plan and the timings agree

### DATA-07-05
- Category: Performance
- Severity: Low
- Title: The nightly Beacon Steals rebuild gets slower as more drafts are stored
- What is wrong: The rebuild reads every stored draft pick in pages of 1,000, and each page makes the database walk past all the earlier pages again. The work therefore grows much faster than the data. It finishes well inside its limit today, but draft season adds many picks at once. If it ever ran out of time, the draft guide boards would stop updating.
- Location: lib/draft-value/room-adp.ts:195-204; app/api/cron/rebuild-draft-value/route.ts:10 (300 second limit)
- Evidence: The 2026-12-24 run read 417,081 picks, and that step took 92 of its 100 seconds. The longest run in 14 days was 117 seconds. The runs on 2026-10-25 and 10-26 took 68 and 83 seconds. EXPLAIN for the page at row 400,000 costs 53,401, almost the cost of walking the whole index (55,741). The route passes no timeoutMs, so a run killed by the platform would stay marked "running" until the health check closes it.
- How checked: read-only query
- Proposed fix: Page by the last (sleeper_draft_id, pick_no) seen, which the existing unique index supports. Also pass a timeoutMs below 300 seconds to recordCronRun.
- What the fix could break: A wrong page boundary could skip or repeat picks and shift ADP. Compare selectionsRead and rowsWritten before and after.
- Needs database change: no
- Effort: small
- Confidence: high on the cause, medium on when it would matter, because that depends on draft volume

### DATA-07-06
- Category: Performance
- Severity: Low
- Title: Season stat pages re-read whole weeks of player stats far more often than a daily cache suggests
- What is wrong: The weekly stat lines behind the season pages are meant to be cached for a day. The database still runs that query about 1,360 times a day, and it is the largest single use of database time among the site's queries. Visitors are served correctly, but the load slows other pages when several run together.
- Location: lib/season-pulse/load.ts:100-143 (readWeekRows and loadWeekRowsCached) and 146-150 (all weeks loaded in parallel). URL area: /season
- Evidence: Query statistics since 2026-11-27: 37,690 calls, average 161 ms, longest 2,433 ms, 6,064 seconds in total. The query text matches WEEK_ROW_SELECT with its week and gp filters. The cache is set to CACHE_TTL.daily, and the only code that clears its tag is app/api/cron/sync-sleeper-stats/route.ts:127, once a day. EXPLAIN shows an index scan by season and week, so the plan is reasonable and the call count is the problem.
- How checked: read-only query, plus code trace of the cache
- Proposed fix: First find out why the cache misses, for example by logging one line per real read for a day. If many pages miss together after the nightly clear, warm the weeks once at the end of the stats sync. Finished weeks rarely change, so they could also be cleared separately from the live week.
- What the fix could break: Caching finished weeks longer could delay a stat correction. The stats sync re-reads the previous week, so that week must still be cleared nightly.
- Needs database change: no
- Effort: medium
- Confidence: medium, because the call count is measured but the reason for the misses was not established

### DATA-07-07
- Category: Performance
- Severity: Suggestion
- Title: The Beacon Brief job queue is never cleaned out and is scanned in full
- What is wrong: Finished jobs stay in the queue table forever, going back to June. One of the worker's regular checks reads the whole table to find the last deletion sweep. The table is small today, so visitors notice nothing, but the work grows for as long as the site runs.
- Location: lib/beacon-brief/worker.ts:2283-2290
- Evidence: 8,575 rows, all with status done, the oldest from 2026-06-24; 3,395 of them are deletion_sweep rows. EXPLAIN shows a Seq Scan followed by a Sort. Table statistics show 39,540 full scans that read 319 million rows, the highest of any table in the database.
- How checked: read-only query
- Proposed fix: Add a partial index on (updated_at desc) where job_type is deletion_sweep and status is done. Optionally delete done rows older than a set age.
- What the fix could break: The index is safe. Pruning needs a check that nothing reads old finished jobs; beacon_brief_moderation stores a queue_job_id.
- Needs database change: yes
- Effort: small
- Confidence: high, because the plan and the scan counts agree

### DATA-07-08
- Category: Performance
- Severity: Suggestion
- Title: Supabase's performance advisor lists 60 unindexed links between tables and 91 unused indexes
- What is wrong: The advisor marks all of these as information only. Most of the 60 unindexed links are "updated by" or "created by" columns on small settings tables, where an index would not help a visitor. The unused indexes cost some disk and write time. This needs a short review and not a bulk change.
- Location: Supabase performance advisor for the project. Examples on large tables: idx_league_transactions_waiver_season_week, idx_draft_selections_cohort, idx_lprc_format_config, idx_draft_pick_values_format_config, idx_players_external_ids_gin
- Evidence: get_advisors (performance): unindexed_foreign_keys 60, unused_index 91, auth_db_connections_absolute 1, all level INFO. The last one says the sign-in service is fixed at 10 database connections, which matters only if the database is resized.
- How checked: read-only query
- Proposed fix: Review only the unused indexes on tables over about 50 MB, and drop one at a time after confirming that no seasonal job or query needs it.
- What the fix could break: An index unused in December can be needed in draft season or at the season rollover. Dropping it then would make a page or job slow.
- Needs database change: yes
- Effort: medium
- Confidence: medium, because "unused" covers only the period since the usage counters were last reset

### DATA-07-09
- Category: Security
- Severity: Suggestion
- Title: Supabase's security advisor has four warnings, and none is an open hole
- What is wrong: Three warnings are about functions that signed-in users can call with raised rights. Each one returns only facts about the caller's own account, and access was granted on purpose. The fourth is a text search extension installed in the public area of the database, which is a tidiness matter.
- Location: supabase/migrations/0029_get_my_active_sessions.sql:34-35, 0030_account_has_password.sql:26-27, 0393_suspended_accounts_cannot_write.sql:19-36; the pg_trgm extension in the public schema
- Evidence: get_advisors (security): authenticated_security_definer_function_executable 3, extension_in_public 1, all level WARN. The live definitions of all three functions filter on auth.uid() and set an empty search_path. The advisor returned no table without access rules.
- How checked: read-only query
- Proposed fix: Leave the three functions as they are. Leave pg_trgm in place unless there is another reason to touch it.
- What the fix could break: Revoking account_is_active would block signed-in writes, because the write policies call it. Moving pg_trgm could break player search, whose indexes use it.
- Needs database change: no, if left alone
- Effort: small
- Confidence: high, because the live function definitions were read

Checked and clean:
- No scheduled job missed a slot. Run counts match the schedules for the daily jobs, the every-minute and every-five-minute Brief jobs, League Relay, league maintenance, and the game-day player, projection and weather runs. The jobs that skip quiet runs in the log (league-sync-worker, league-view-alerts) show their hourly rows.
- Six runs were recorded as errors. Four were build-beacon-projections: 12-16 (an HTML error page from the database host) and 12-22 to 12-24 (statement timeout). Two were sync-nfl-weather: 12-12 (no forecast came back for 12 games) and 12-24 12:15 UTC (one Weather Service refusal, filled by the backup). Later weather runs succeeded.
- The projections timeout has a fix in the code, commit ab4889d9, dated 2026-12-24 18:15 UTC. The new query uses the unique index in EXPLAIN, and the rows were rewritten at 18:35 UTC. The failures did not change what readers saw: the stored settings have no beaconProjections entry and the default is off, so readers get Sleeper projections.
- Skipped runs were expected: beacon-reference-rebuild 14 (no reference old enough) and sync-nfl-weather 20 (game-day passes; the ones read said no game within 24 hours).
- No job ran near its time limit. The longest was sync-sleeper-stats at 148 of 300 seconds.
- No sync wrote zero rows. The smallest successful totals were KTC 1,970, FantasyCalc 1,544, DynastyProcess 1,160, player stats 2,239, ADP 4,625, weekly projections 4,318, odds 33 and players 9,410.
- Derived tables are newer than their inputs: rankings, value trends, roster rates, market signals, finishes-related tables, draft ADP and the draft value board were all rebuilt on 12-24 after the syncs they read. DynastyProcess values are dated 12-18, which fits its weekly release and is inside the 9 day limit.
- community_rankings is empty on purpose: the three format rows sampled were built on 12-24 and marked not published, with 0 to 3 eligible boards.
- Old rows in player_value_signals (back to 10-26) are filtered out by the reader (lib/market-signals/read.ts:64).
- EXPLAIN found index use for rankings by format, player value history, the Relay list, league transactions, league matchups, player name search, projections for a set of players, weekly stats and the newest stats season.

Not checked:
- Whether the fixed projections build succeeds on its own schedule. Its first scheduled run after the fix is 2026-12-25 14:30 UTC.
- The live pages. Four GET requests (/guides/how-ff-beacon-works, /tools/who-should-i-start, /season, /season/weather) each answered 429, and I did not retry. Freshness wording was compared from the code, not from rendered pages.
- The displayed timestamps on /season, /season/leaders, /season/stats, Power Pulse, Game Plan and the draft guide were not compared one by one with the database.
- Sub-hourly job history from 12-10 to 12-17, because the log keeps only 7 days of it.
- The long-shot-history monthly job, whose last due date (12-01) is outside the 14 day window.
- order-maintenance has 7 more runs than its schedule explains, all on 12-24 between 05:40 and 08:40 UTC, and all successful. Who or what started them is not recorded.
- EXPLAIN used simplified versions of the page queries with sample values, so the exact plan for every filter combination was not seen.
- Vercel's own cron and function logs.
