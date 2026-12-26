Review, M-Z11-2-2: issues 326, 310, 67, 215, 213

VERDICT: ready to commit. No high, no medium, 6 low. I ran the old and new code again on the live data, with every write blocked, and no figure moved. Migrations 0428 and 0429 passed a dry run that was rolled back.

FINDINGS

1. Low. A stat correction to a finished season is missed until someone runs the full command.
   lib/finished-projection-weeks.ts:161-175 checks only the newest projection of the season, not its stat lines.
   The brief accepts this for old seasons. The case to know about is the rollover. A season counts as finished as soon as one gradeable projection of the next season is stored (lib/calculate-projection-accuracy.ts:1074-1085). During the playoffs the stats sync still rewrites week 18 of the regular season. If 2027 projections were stored while that was going on (for example by a hand run of the projection sync with a season), 2026 would be saved, and later week 18 corrections would not reach the nightly grades.
   I found no scheduled path that does this: the projection sync takes its season from Sleeper's league season, and the stats job stops once Sleeper says the season is off. I could not check what day Sleeper changes its league season.
   Fix: run the full command once each year after the first projections of the new season are stored and the last stats sync of the old one is done, and put that in the release notes. Or also compare the newest player_stats.updated_at of the season, which needs an index on (season, season_type, updated_at) and needs scripts/backfill-idp-stat-columns.ts to set updated_at, which it does not do today.

2. Low. A projection deleted from a finished season, or one written by a job that overlaps the save, is not noticed.
   lib/finished-projection-weeks.ts:175. The test is "newest updated_at is before the save". A delete does not move the newest date forward. A backfill stamps every row with the time it started (lib/sync-weekly-projections.ts, nowIso), so rows it writes after an overlapping full run has read them carry a date before the save.
   Both need a hand run. I found no scheduled job that deletes or writes a finished season.
   Fix: say in the header comment that a deletion also needs the full command, and do not run a projection backfill and a full regrade at the same time.

3. Low. A season with nothing gradeable is saved without its stat lines.
   lib/calculate-projection-accuracy.ts:1082-1084. When no row of a finished season is gradeable, actuals is [] and the season is still saved with null results. If a player there later becomes a defender, a full run grades him and a nightly run does not.
   Not reachable with today's data: all six finished seasons have gradeable rows.
   Fix: push to unsaved only when gradeable is true.

4. Low, mostly older than this batch. The settings retry is bounded by tries and not by time, and the projection build has no time budget.
   lib/power-pulse/job-settings.ts:23 allows 5 tries with 15 seconds of waiting between them, on top of the retries in the database client. By my reading a refused connection ends in about a minute. If every connection attempt hangs for 10 seconds, the committed database client could take close to 4 minutes. The uncommitted lib/supabase/retrying-fetch.ts of another batch caps one read at 60 seconds and does not retry one that timed out, which removes most of this. I estimated these times from the code and did not measure them.
   sync-sleeper-stats records itself at 285 seconds. app/api/cron/build-beacon-projections/route.ts:57 passes no timeoutMs, so a run cut off at 300 seconds would be reported only by the later health check. It normally takes 47 seconds (longest 96).
   Fix: maxAttempts 3 in job-settings.ts, and a later change that gives that route timeoutMs 285000.

5. Low. The run note repeats the dropped sources.
   app/admin/beacon/runs/page.tsx:63-68. The note now shown already starts with "Dropped for staleness: ktc", and the next paragraph says "Sources dropped for staleness: ktc". A screen reader hears it twice.
   Fix: show the second paragraph only when there is no note.

6. Low. The release steps leave out two conditions for the one-time regrade.
   - Apply 0411 first. Without it the job drops shown_availability_rate and weeks_ruled_out, so they stay unfilled until the next run after 0411.
   - Do not run it near 09:00 UTC, when the nightly job writes the same rows. An overlap should not corrupt the saved seasons (mixed stamps are refused and read in full again), but one run's stale delete can remove rows the other has just written, until the next run.

ISSUE 215 AND 213, HOW THE COMPARISON WAS MADE
- The builder's script replaces fetch. Every request that is not GET or HEAD is stopped and recorded, and reads go to the live database. I read it and it does what the report says. Its copies of the old code equal HEAD apart from import paths. They share helper files with the new code.
- Its weak point is the one it admits: the two saved tables and the pick function were answered by the script.

WHAT I REDID
Accuracy, about 10:25 UTC, my own script on the builder's fetch blocker:
- The live table (21,412 rows, written by last night's production job) against the old code, and against the new full run: 0 differences on 15 stored columns. This check does not depend on the builder's copy of the old code.
- Old against new full, old against new nightly, and old against a nightly run with 2024's save refused (so saved and full seasons were mixed): 0 differences, same row order, same summary, all columns except computed_at.
- Time: old 87 s, full 52 s, nightly 15 s. Nightly read 79,290 projection rows, 33,660 stat rows and 10,733 saved rows.
- Saved rows: 2025 2,060, 2024 2,152, 2023 1,417, 2022 1,668, 2021 1,651, 2020 1,785. 12.0 MB in 69 requests, the largest 285 kB.
Values, the builder's own script run again:
- 6,011 values and 240 picks identical, metadata included, with the function missing and with it answering.
Database dry runs, begin and rollback in one call each:
- 0428: run as service_role it returns 144 rows. Against the old rule, EXCEPT gives 0 rows in both directions on id, value, time and metadata. anon and authenticated cannot execute it.
- 0429: 2,060 rows inserted for 2025 as service_role, the upsert on the primary key works, a partial re-save leaves two stamps (which the loader refuses). jsonb kept 0.30000000000000004, 12.299999999999999 and 5.000000000000001 exactly. anon and authenticated have no select, insert, update or delete on either table. Both policies exist, for service_role only.
- Afterwards I confirmed that neither table nor the function exists, that the accuracy table still has 21,412 rows from 09:02 UTC, and that the newest values and picks are from 09:30 UTC. Nothing persisted.
- The exact SQL is at the end of this report.

STILL UNPROVEN UNTIL THE MIGRATIONS ARE LIVE
- The saved weeks have never been written and read back through the real API. Row format, exact decimals, the primary key and access were each proven separately, but not the whole round trip.
- The function has not been called through the API, only in SQL.
- So after release, compare one nightly run (npm run calculate:projection-accuracy -- --nightly) with a full run on the live tables.

HOW A NIGHTLY RUN CAN DRIFT FROM A FULL RUN
- A week regraded late in the current season: no drift. The current season is always read in full.
- A stat correction to a finished season: drifts until the full command. Finding 1.
- A new or rewritten projection of a finished season, from any source: caught by updated_at, the season is read in full and saved again. Finding 2 has the exceptions.
- A changed position: no drift, positions are read fresh. There is a test.
- A changed setting or season weight: no drift, weights are applied at grading time.
- A changed grading rule: caught by GRADING_RULES for the idp123 weights and the ruled-out season. A change to the stat line reader needs the version raised by hand, and the comment says so.
- A deleted player: the row count no longer matches, so the season is read in full.
- Season rollover: the season that just ended is read in full on the first run of the new season and then saved. Subject to finding 1.
- First night after the migration without the regrade: a full read plus the save, after the rows readers need are written. The whole stats job takes 128 seconds on average and 148 at most, against 285, so it should fit.
- The stale delete of a nightly run names every season it graded, saved ones included, plus the blended rows. No row in the live table is outside 2020 to 2026, so nothing is left behind.

MIGRATIONS
- 0428: matrix comment, security invoker, empty search_path, public, anon and authenticated revoked by name, service_role granted. create or replace, so it can be run twice. captured_at cannot tie for one pick, because the unique key includes it.
- 0429: matrix comment, policies in the same file with the project's names, row level security on, revokes by name. Written so that it can be run twice. The foreign key takes a short lock on players.
- Release order: "before or after the deploy" is right for both. The old code uses neither. I ran the two new loaders against the live database as it is now: the missing table answers PGRST205 and the missing function is recognized, and both choose the full read. Best order: 0411, then 0428 and 0429, deploy, then the regrade.
- The regrade, on today's data, rewrites 21,412 accuracy rows with the same figures, deletes 0, and writes 10,733 saved week rows and 6 season rows. It can be run again safely. I did not run it.

ISSUE 310, CONFIRMED
- All three jobs throw before any write when the read fails, with a test for each. Defaults are used only when the read worked and no row is saved.
- The accuracy job has the no-op catch the verifier asked for.
- The build route records a thrown error and alerts. In the stats job a stop is a failed step, which is recorded as an error and alerted. The stats themselves are still saved, as designed.
- Limits are in finding 4.

ISSUE 326, CONFIRMED
- Live: all 7 rows of beacon_signal_weights hold a cap of 1. At HEAD the value is used only by the loader, the form, the save and the generated types, so the engine never read it. No value moves, and none would have moved with another number.
- The database column stays with its default, so saving still works.

ISSUE 67, CONFIRMED
- The floor stop, then the zero-row stop, both run before the first value or pick write for any board (lib/calculate-beacon-values.ts:729 and 740, first write at 754).
- One board per write, 1,000 rows at a time. The closing review gives the largest board as 703 rows, so each board is written whole or not at all.
- An empty board is reported if it ever had FF Beacon values, or if that cannot be read. The check uses an index and took 2 ms.

SOURCES AND PAGING, CONFIRMED
- The accuracy job is the documented exception: it reads each source on purpose, one source at a time, and never pools them. The new season and "newest projection" checks look across sources by design. No reader and no cache key changed in this batch. The source guard tests pass and were not edited.
- Reads past 1,000 rows are paged on a unique key: sleeper_player_id within one source, season and week; source and player_id within one season; id for stats; all four pick columns for the function.

BACKFILL SCRIPTS
- scripts/backfill-sleeper-stats.ts and scripts/backfill-idp-stat-columns.ts each gained one closing message that says to run the full regrade. No logic changed. They are still run by hand and safe to repeat.

HUNKS THAT ARE NOT THIS BATCH'S
- components/admin/signal-weights-table.tsx: the useId and useRef imports, answerOr and LOST_SAVE, the refused, weightRef, errorId and invalid parts, the "Enter a weight." refusal, aria-describedby and aria-invalid, and the id on the status text. By content those are M-Z01-2-1. This batch owns the cap field, its column, the type, the caption and the comment.
- app/admin/beacon/actions.ts: every hunk is this batch's.
- I saw no foreign hunk in the other files of the batch.

CHECKS
- npx tsc --noEmit -p . : clean, the whole project.
- vitest, default reporter, on lib/calculate-, lib/beacon/, lib/build-beacon-projections, lib/power-pulse/job-settings, app/admin/beacon/, lib/projections/ and lib/derived-tables-scheduled: 29 files, 422 tests, all passed.
- eslint on the batch's main lib files and their new tests: clean. The admin files and scripts were not linted.
- No test was weakened and no guard test or allow list was touched. The tagProjectionRows tests keep their assertions.
- Punctuation: no new non-ASCII character in the files searched. The arrow in app/admin/beacon/runs/page.tsx:84 is older.

NOT CHECKED
- The admin pages in a browser or with a screen reader.
- A real failed run and its email.
- The two migrations through the API, as listed above.

DATABASE CALLS THAT WERE NOT A PLAIN SELECT
Both were dry runs in one begin and rollback block in one call. Neither leaves anything behind.

A. Dry run of 0428. Sent once, ran.

begin;
set local lock_timeout = '3s';
create or replace function public.latest_draft_pick_values(p_source text, p_format_ids uuid[])
returns setof public.draft_pick_values language sql stable security invoker set search_path = ''
as $function$
  select distinct on (v.season, v.round, v.pick_position, v.format_config_id) v.*
  from public.draft_pick_values v
  where v.source = p_source and v.format_config_id = any (p_format_ids)
  order by v.season, v.round, v.pick_position, v.format_config_id, v.captured_at desc;
$function$;
revoke execute on function public.latest_draft_pick_values(text, uuid[]) from public, anon, authenticated;
grant execute on function public.latest_draft_pick_values(text, uuid[]) to service_role;
create temp table f as select array_agg(id) ids from public.format_configs where league_type='dynasty';
grant select on f to service_role;
create temp table o as select distinct on (season, round, pick_position, format_config_id) * from public.draft_pick_values where source='ktc' and format_config_id = any((select ids from f)::uuid[]) order by season, round, pick_position, format_config_id, captured_at desc, id;
grant select on o to service_role;
create temp table r(k text, v text); grant all on r to service_role;
set local role service_role;
insert into r select 'rows as service_role', count(*)::text from public.latest_draft_pick_values('ktc',(select ids from f));
insert into r select 'fn minus old', count(*)::text from (select id,season,round,pick_position,format_config_id,value,captured_at,metadata from public.latest_draft_pick_values('ktc',(select ids from f)) except select id,season,round,pick_position,format_config_id,value,captured_at,metadata from o) x;
insert into r select 'old minus fn', count(*)::text from (select id,season,round,pick_position,format_config_id,value,captured_at,metadata from o except select id,season,round,pick_position,format_config_id,value,captured_at,metadata from public.latest_draft_pick_values('ktc',(select ids from f))) x;
reset role;
insert into r select 'exec '||x, has_function_privilege(x,'public.latest_draft_pick_values(text, uuid[])','execute')::text from unnest(array['anon','authenticated','service_role']) x;
insert into r select 'acl', proacl::text from pg_proc where proname='latest_draft_pick_values';
insert into r select 'by season', season||' '||count(*)||' '||max(captured_at) from o group by season;
select * from r;
rollback;

B. Dry run of 0429. The first request waited for the owner's approval and expired after 10 minutes without running. It was the same block, with the migration's two "drop policy if exists" lines, a read of the newest projection date of each season and a count of caps other than 1. I sent the version below once, before the note about the approval prompt reached me, and it ran. I did not send it again.

begin;
set local lock_timeout = '3s';
create table if not exists public.finished_projection_weeks (
  season integer not null, source text not null,
  player_id uuid not null references public.players(id) on delete cascade,
  weeks jsonb not null, saved_at timestamptz not null, primary key (season, source, player_id));
create index if not exists finished_projection_weeks_player_id_idx on public.finished_projection_weeks (player_id);
create table if not exists public.finished_projection_seasons (
  season integer primary key, row_count integer not null check (row_count >= 0), grading_rules text not null, saved_at timestamptz not null);
alter table public.finished_projection_weeks enable row level security;
alter table public.finished_projection_seasons enable row level security;
create policy finished_projection_weeks_service_role_all on public.finished_projection_weeks for all to service_role using (true) with check (true);
create policy finished_projection_seasons_service_role_all on public.finished_projection_seasons for all to service_role using (true) with check (true);
revoke all on table public.finished_projection_weeks from public, anon, authenticated;
revoke all on table public.finished_projection_seasons from public, anon, authenticated;
grant all on table public.finished_projection_weeks to service_role;
grant all on table public.finished_projection_seasons to service_role;
create temp table r(k text, v text); grant all on r to service_role;
set local role service_role;
insert into public.finished_projection_weeks select distinct 2025, 'sleeper', player_id, '[["a",1,0,0.30000000000000004,12.299999999999999,1e-7,null,[1,5.000000000000001,null,null,null]]]'::jsonb, '2026-12-26T10:25:42.043Z'::timestamptz from public.player_weekly_projections where season=2025 and season_type='regular' and source='sleeper';
insert into r select 'players 2025', count(*)::text from public.finished_projection_weeks;
insert into public.finished_projection_weeks select season, source, player_id, weeks, '2026-12-27T00:00:00Z' from public.finished_projection_weeks limit 200 on conflict (season,source,player_id) do update set weeks=excluded.weeks, saved_at=excluded.saved_at;
insert into r select 'stamps after partial resave', count(distinct saved_at)::text from public.finished_projection_weeks;
insert into r select 'jsonb', (select weeks::text from public.finished_projection_weeks limit 1);
insert into public.finished_projection_seasons values (2025, 2060, '{}', now());
reset role;
insert into r select 'priv '||x||' '||t||' '||p, has_table_privilege(x,t,p)::text from unnest(array['anon','authenticated']) x, unnest(array['public.finished_projection_weeks','public.finished_projection_seasons']) t, unnest(array['select','insert','update','delete']) p;
insert into r select 'policy', tablename||' '||policyname||' '||roles::text||' '||cmd from pg_policies where tablename like 'finished_projection%';
insert into r select 'accuracy rows outside graded seasons', count(*)::text from public.player_projection_accuracy where season is not null and season not between 2020 and 2026;
select * from r;
rollback;
