Build report, L-DATA-07-1 (built 2026-12-30)

Nothing was applied to the database. All database checks were read only. No visitor-facing text changed. One admin label changed (see 499).

1539, Brief queue scan: BUILT (index only, as the verifier says)
- supabase/migrations/0451_beacon_brief_queue_last_sweep_index.sql: partial index on (updated_at desc) where job_type is deletion_sweep and status is done.
- Checked: 8,819 rows, all done, 3,542 of them sweeps. The plan is a full scan and a sort. 48,479 full scans have read 397 million rows since 2026-11-27.
- No code change in lib/beacon-brief/worker.ts. The other builder's edits there were left alone.
- No rows are pruned. THE TASK SAID 501 IS ALREADY BUILT. IT IS NOT IN THIS WORKING TREE: no code in lib, app/api or the migrations deletes old rows from beacon_brief_queue or beacon_brief_logs, no commit message found names it, and the oldest finished queue job is still 2026-06-24. The queue keeps growing until 501 is built.

499, projections freshness: BUILT (it was half fixed)
- Already in the code: a single entry that watched only Sleeper's rows, with the season-over rule. FF Beacon's own rows were not watched at all.
- lib/data-freshness.ts: one entry per source in PROJECTION_SOURCES.
- Offseason rule, set on purpose: FF Beacon uses the same months (August to January) and the same season-over exemption as Sleeper, because its build is skipped when there is no Sleeper row or no week left. If Sleeper publishes nothing by August, both entries report stale, which is two lines for one cause.
- Admin labels, was "Weekly projections": "Weekly projections (Sleeper)" and "Weekly projections (FF Beacon)".
- Each reads idx_player_weekly_projections_source_updated (0427, applied).

1035, draft ADP freshness: BUILT (index)
- supabase/migrations/0452_draft_adp_freshness_and_team_slate_indexes.sql, first index: player_market_snapshots (created_at desc).
- Checked: the read took 5.85 seconds (602,000 rows sorted, 107,513 pages); 54 recorded calls average 4.9 seconds. created_at is NOT NULL, so the default order can use the index.
- The index was chosen over switching to snapshot_date, which would change the measured age by up to a day.
- The second index the brief suggests, player_weekly_projections (source, updated_at desc), already exists (0427).

1036, defender team schedule: BUILT (index)
- Same migration, second index: player_weekly_projections (source, season, season_type, team, week).
- Checked: one team read took 1.2 seconds, visited 33,608 pages and threw away 39,064 of 39,660 rows. 6,920 recorded calls average 273 ms. The largest team has 651 rows.
- Difference from the brief: opponent is not an included column. The read also orders by id, so it visits the table for each row either way, and an included column turns off index deduplication on a table that is rewritten several times a day.
- No code change. loadTeamSlate already names one source, pages its read in a stable order and keeps a failed read apart from "no games".
- Not proven by a plan, because the index does not exist yet. Run the EXPLAIN in the DATABASE STEP after building it.

1037, season stat re-reads: BUILT (the verifier's version)
- Confirmed in node_modules/next (unstable-cache.js): a cached reader called inside another cached reader skips its lookup and always runs. The query is now at 49,590 calls and 8,475 seconds in total.
- lib/season-pulse/load.ts: each week is read once per request (React cache), so loaders that rebuild together share it. It is request scoped on purpose, so an old copy cannot be stored for a day after the nightly clear. The projections loader now looks up its player list before its own cache, so an hourly rebuild no longer reads the season's stat rows.
- lib/season-pulse/data.ts: the outer cache on one week's performances is gone. Its three reads are each cached and the join is one week of about 450 rows. React cache stops two sections of a page building it twice.
- Unchanged: the nightly tag clear, the stored shapes and the key names, so no key version was raised.
- What remains: the leaders board (daily) and the projection report (hourly) still read each week once when they rebuild. Dropping their outer cache would make every visit load every week's entry.
- Not measured live. After the deploy, compare the call count of this query over a day; it was about 1,360 a day in the brief.

1540, advisor list: BUILT IN PART, by design
- Advisor today: 61 unindexed links, 61 unused indexes, 1 sign-in connection note. Usage counts start at the 2026-11-27 restart, so they miss draft season.
- Unused indexes on tables over 50 MB: four. supabase/migrations/0453_drop_three_idle_indexes.sql drops three, after checking every query in app, lib and scripts and every database function:
  - idx_league_transactions_waiver_season_week (7.3 MB). Only the three-argument waiver_claim_market could use it. The site calls the four-argument one, which reads faab_prior_auctions since 0377. lib/faab/replay-load.ts filters waivers by season but names no status, so it cannot use this partial index.
  - idx_players_external_ids_gin (1.3 MB). Every lookup compares external_ids->>'sleeper', which has its own index.
  - idx_players_search_last_name (360 kB). Only the removed Ask BEAM search used it. The column stays.
- Kept:
  - idx_lprc_format_config (1.2 MB) covers a foreign key that cascades.
  - idx_draft_selections_cohort and idx_draft_pick_values_format_config, named in the brief, have one recorded use each. The first serves draft season and the second a foreign key.
  - The other 57 unused indexes are on tables under 50 MB, which the brief leaves out.
- Unindexed links: none added. Most are updated_by or created_by columns on small settings tables. The two on larger tables are player_value_signal_changes.format_config_id (54 MB) and beacon_brief_logs.source_id (79 MB). Their parent tables show no deletes, so an index would only add write cost.

DATABASE STEP
All can run before or after the deploy. No code depends on them, no rows change, no types change.
1. 0451: apply as a normal migration. It blocks writes to beacon_brief_queue for milliseconds.
2. 0452: do NOT apply through the migration runner first. Run each statement by itself, outside a transaction:
   create index concurrently if not exists idx_player_market_snapshots_created_at on public.player_market_snapshots (created_at desc);
   create index concurrently if not exists idx_player_weekly_projections_source_team on public.player_weekly_projections (source, season, season_type, team, week);
   - Lock: reads and writes continue. Other schema changes and vacuum on the table wait, and the build waits for open transactions. A plain build would block every write to the table until it finished.
   - When: away from the syncs, for example 02:00 to 05:00 UTC. Draft ADP is written at 11:00 UTC, projections at 12:00 and 14:30 UTC and on game days.
   - Then check: select indexrelid::regclass, indisvalid from pg_index where indexrelid::regclass::text in ('idx_player_market_snapshots_created_at', 'idx_player_weekly_projections_source_team');
   - Drop and rebuild any that is not valid. Once both are valid, apply the 0452 file to record it; its statements then do nothing.
   - Then run: explain analyze select week, opponent from player_weekly_projections where team = 'BUF' and season = 2026 and season_type = 'regular' and source = 'sleeper' and opponent is not null order by week, id limit 1000; It should name idx_player_weekly_projections_source_team.
3. 0453: apply 0453 whole, in one call, so its 3 second lock timeout holds. Do it last, as a normal migration. Each drop takes a brief exclusive lock on league_transactions or players. If it times out nothing has changed; run it again. The brief asks for one drop at a time; this applies all three together, since code search shows none is used and a drop run by itself would not have the timeout. The undo statements are in the file: they build concurrently, one per call, outside a transaction.

Tests
- lib/season-pulse/nested-cache.test.ts (new, 4 tests): copies Next's nesting rule. A whole page rebuild reads each week once; an expired projection entry causes no stat read; a second visitor causes none; the nightly clear causes a new read.
- lib/data-freshness.test.ts: the December 24 case (Sleeper fresh, FF Beacon 73 hours old) now reports FF Beacon stale. The season-over test runs for both sources.
- lib/season-pulse/results-read.test.ts: its setup replaced the outer cache that is now gone, so it replaces the three readers in its place. No expectation changed.
- Results are in the final lines below.

Noticed, not fixed
- 501 is not built (see 1539).
- waiver_claim_market(int, int, int) has no caller in the code and could be dropped.
- idx_player_weekly_projections_season_week (season, week) is a prefix of idx_player_weekly_projections_availability (season, week, availability). Dropping it would offset the write cost of the new team index. It is used today, so it needs its own check.

Check results
- vitest: lib/season-pulse, lib/data-freshness.test.ts, app/season, app/api/cron/cron-health, app/admin/overview-read-failed.test.tsx and lib/league-leaderboards all pass. The first run had one failure, the results-read setup above; it passed on a rerun of lib/season-pulse and app/season.
- eslint: no errors or warnings in the changed files.
- tsc: no errors in the whole project on the last run.
- Not run: the full suite, the build and a browser check.

Review fixes
1. supabase/migrations/0453_drop_three_idle_indexes.sql: the three undo statements in the comment are now create index concurrently, with a note to run one per call, outside a transaction, and to drop and rerun an invalid index. A short APPLY note says to apply the file whole.
2. DATABASE STEP 3 above: the separate-days option is gone. The instruction is to apply 0453 whole, in one call, so its 3 second lock timeout holds.
Only comments and this report changed. No statement that runs and no code changed. Nothing was run against the database, and no code checks were run since no code changed.
