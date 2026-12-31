Review, L-DATA-07-1 (2026-12-30)

Verdict: PASS. All six issues do what their briefs ask. No high or medium finding, two low findings,
both about the wording of migration 0453 and its release step. Issue 501 is PARTLY built (own section).

Findings

1. Low. supabase/migrations/0453_drop_three_idle_indexes.sql, the "Undo" lines.
   The undo for idx_league_transactions_waiver_season_week is a plain create index. league_transactions
   is 893 MB with its indexes and is written by every league sync and by the league-relay cron, and a
   plain build blocks every write until it ends. Failure case: a slow read appears, someone pastes the
   undo during the day, and league syncs wait or fail (the API lock timeout is 8 seconds).
   Fix: write the undo lines as create index concurrently, run alone and outside a transaction.

2. Low. audit/fix/reports/build-L-DATA-07-1.md, DATABASE STEP 3, "run the three drops on separate days".
   The 3 second lock timeout is a "set local" at the top of the file. A drop run by itself does not have
   it, so it can wait for its exclusive lock behind a long query and queue every reader behind it.
   Fix: apply the file whole (recommended; all three are proven idle by code), or for a split run use
   drop index concurrently, one statement per call.

Confirmed

0451 (#1539)
- The query is job_type = deletion_sweep, status = done, order updated_at desc, limit 1. The index
  predicate and order match it exactly. EXPLAIN today: Seq Scan and Sort. The live API query has run
  48,464 times. The table has three other indexes and none covers this.
- No rows are deleted, as the verifier asked.

0452 (#1035, #1036)
- player_market_snapshots (created_at desc): the check orders created_at desc with no nulls option, which
  is the index order. EXPLAIN today: Parallel Seq Scan and Sort, cost 113,789. No existing index starts
  with created_at.
- player_weekly_projections (source, season, season_type, team, week): the first four columns are equality
  filters in loadTeamSlate and week is the first sort column, leaving only a small sort by id. EXPLAIN
  today: index scan on (source, season, season_type, updated_at) with team as a filter, cost 35,422 for
  about 848 rows. No existing index holds team, so it is not a duplicate.
- The plans with the new indexes could not be shown, because the indexes do not exist and hypopg is not
  installed. The EXPLAIN in the release step covers the team one. It is worth running
  explain select created_at from player_market_snapshots order by created_at desc limit 1; as well.

0453 (#1540)
- All three: idx_scan 0 and last_idx_scan null, not unique, no row in pg_constraint uses them, and none
  can be an upsert conflict target. They are three of the four idle non-unique indexes on tables over
  50 MB. The fourth is kept, with a correct reason.
- STATS WINDOW: the server started 2026-11-27 15:06 UTC and stats_reset is null, so the counters cover
  33 days at most. They miss draft season and September to November. "Idle" is NOT proven by the counters.
  It is proven by the search below.
- Waiver index: the only thing that filters waivers by season, week and status with no league is the
  three-argument waiver_claim_market. The site calls the four-argument one, which does not read
  league_transactions. The old one cannot be run by anon or authenticated. lib/faab/replay-load.ts names
  no status, so the partial index cannot serve it. Every other read of the table names a league or an id.
- GIN index: no containment or key-exists filter on players.external_ids in app, lib, scripts, database
  functions or views. The only "?" uses are in one-time migrations.
- search_last_name: no function, view or query reads it. The Ask BEAM function is gone from the database.

Release steps
- 0451: a plain build on a 2 MB table is safe. 0452: concurrently, one statement per call, outside a
  transaction, is right, and follows 0273 and 0275. The invalid-index check comes before the file is
  recorded, which is needed because "if not exists" would skip an invalid index. The recording step still
  takes a short lock that blocks writes, so run it in the same quiet window.
- The code works before and after each migration. No code names an index.

#1037
- Next's unstable-cache.js skips the lookup when nested (isNestedUnstableCache), so the cause is right.
- A warm visit to a week reads three stored entries and no database rows. An hourly projections expiry
  no longer reads season stat rows. The board and the report each read every week once on a rebuild. No
  path reads more from the database than before.
- Failed reads: every reader still throws, so nothing is stored from a failure. React's cache keeps a
  rejection only for that request.
- Keys: the projections entry keeps season, week window, live week, scoring base, tight end premium and
  the two-part source key. The report keeps the same. Board and week rows hold no projection. The player
  list handed in follows from season and week, and both entries clear on the nightly playerStats tag.
- Stored shapes are unchanged, so no version bump is needed.
- What the builder disclosed is true: the report still reads every completed week once an hour per
  scoring format when visited. The call count will fall a lot but not to the daily minimum.

#499
- One entry per source, filtered by source. EXPLAIN for ffbeacon: Index Only Scan on
  idx_player_weekly_projections_source_updated. The build cron runs whether or not the engine is switched
  on, so the new entry cannot go stale only because the engine is off. Skips fall under the same months
  and season-over rule.
- A failed read returns level "unknown" with readFailed, which the cron reports as a failed step and
  /admin shows as "Could not be read". It is never fresh. Labels are unique, and /admin keys on them.

Tests: season-pulse, data-freshness and cron-health, 106 passed. tsc clean, eslint clean on the changed
code. No expectation was weakened: results-read.test.ts changed only its setup. No guard test touched.

ISSUE 501: PARTLY BUILT, and the main part is missing
- Built: Signal Scout activity counters only. lib/signal-scout/counter-retention.ts, called from
  app/api/cron/recalculate-derived/route.ts, shipped in commit b486ef13 (2026-12-26, audit 231). It keeps
  8 days, not the 30 the owner chose for counters in 501. It works live: 8 rows, the oldest from
  2026-12-24. The builder's report does not mention it.
- Missing: Brief logs (90 days), finished Brief jobs (30 days), finished league sync jobs and requests
  (30 days). The only deletes in app and lib are single-post admin actions
  (app/admin/beacon-brief/actions.ts). In the database, no function deletes old rows from these tables
  (enqueue_bulk_league_sync deletes only a request it just made with nothing queued), and pg_cron is not
  installed. No commit names 501. It sits in batch L-Z14-1-1, which has no build report. The list of rows
  never to delete is not in code either.
- Live rows past the limit: beacon_brief_queue has 7,696 finished jobs older than 30 days (oldest
  2026-06-24) and no deletes since 2026-11-27. beacon_brief_logs has 14,222 of 26,636 rows older than
  90 days (oldest 2026-06-24, table 83 MB). league_sync_jobs has 1,365 done jobs older than 30 days
  (oldest 2026-08-04).
- For whoever builds it: the 8 versus 30 day difference for counters needs a decision. HANDOFF.md also
  says never to delete news_ingestions rows with status new or error.

Not checked: the new plans on the live database, call counts after a deploy, and any browser view.
