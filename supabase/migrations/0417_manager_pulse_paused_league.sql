-- Migration 0417: enqueue_manager_pulse_capture stores a paused league as failed
--
-- capture.ts stops queueing a past season whose capture keeps failing (audit
-- 342). It sends that league with "paused": true. Without this it would be
-- stored as 'fresh', which means "we hold it", and the report would count a
-- league it never read. 'failed' counts into leagues_failed, finalize.ts reports
-- it as a coverage gap and draws no avoid list from a partial history.
--
-- Only the paused branch and the comment differ from 0325.
--
-- Access matrix (unchanged)
--   enqueue_manager_pulse_capture: SECURITY DEFINER, pinned search_path,
--   service_role-only EXECUTE, restated below because create or replace does
--   not carry grants.
--
-- Apply before the code that sends "paused" deploys. The signature and return
-- shape are unchanged, so the deployed code is unaffected.
--
-- Rollback note (no down migration ships):
--   re-apply enqueue_manager_pulse_capture from 0325.

create or replace function public.enqueue_manager_pulse_capture(
  p_run_id uuid,
  p_leagues jsonb,
  p_max_leagues int default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_run public.manager_pulse_runs%rowtype;
  v_league jsonb;
  v_league_id text;
  v_season int;
  v_needs boolean;
  v_job_id uuid;
  v_status text;
  v_detail text;
  v_inserted int;
  v_seen int := 0;
  v_cap int;
  v_stored int := 0;
  v_queued int := 0;
  v_linked int := 0;
  v_fresh int := 0;
  v_failed int := 0;
begin
  select * into v_run from public.manager_pulse_runs where id = p_run_id;
  if not found then
    return jsonb_build_object('error', 'no_run');
  end if;

  v_cap := coalesce(nullif(greatest(coalesce(p_max_leagues, 0), 0), 0), 60);

  for v_league in select * from jsonb_array_elements(coalesce(p_leagues, '[]'::jsonb))
  loop
    exit when v_seen >= v_cap;

    v_league_id := btrim(coalesce(v_league->>'sleeper_league_id', ''));
    continue when v_league_id = '';

    v_season := nullif(v_league->>'season', '')::int;
    continue when v_season is null;

    v_needs := coalesce((v_league->>'needs_capture')::boolean, true);
    v_job_id := null;
    v_detail := null;
    v_seen := v_seen + 1;

    if coalesce((v_league->>'paused')::boolean, false) then
      -- Its capture keeps failing, so capture.ts is not trying it for now. It
      -- was not read, and must not count as covered.
      v_status := 'failed';
      v_detail := 'This league could not be read in full, so it was left out.';
    elsif v_needs then
      -- The link lookup runs FIRST and ignores who owns the job. A league
      -- already being captured for anybody is a league this run waits on, not
      -- one it queues again. Footprint jobs only: see 0267.
      select id into v_job_id
      from public.league_sync_jobs
      where sleeper_league_id = v_league_id
        and job_kind = 'footprint'
        and status in ('pending', 'processing')
      order by created_at
      limit 1;

      if v_job_id is null then
        insert into public.league_sync_jobs
          (manager_run_id, user_id, sleeper_league_id, league_name, job_kind)
        values
          (p_run_id, v_run.user_id, v_league_id,
           nullif(btrim(coalesce(v_league->>'league_name', '')), ''), 'footprint')
        on conflict do nothing
        returning id into v_job_id;

        if v_job_id is null then
          -- Lost a race against another enqueue in the same instant: take the
          -- footprint job that now exists.
          select id into v_job_id
          from public.league_sync_jobs
          where sleeper_league_id = v_league_id
            and job_kind = 'footprint'
            and status in ('pending', 'processing')
          order by created_at
          limit 1;
        end if;
      end if;

      if v_job_id is null then
        -- No footprint job exists and none could be queued: this user already
        -- has a Sync all job in flight for the league, and
        -- league_sync_jobs_active_unique refused the insert. That job does not
        -- take the capture set, so linking to it would count a league-season
        -- that is never captured. Recorded as not read, and said so.
        v_status := 'failed';
        v_detail := 'Another sync of this league was already running, so it was not read this time.';
      else
        v_status := 'queued';
      end if;
    else
      v_status := 'fresh';
    end if;

    -- The tallies come from whether the row was actually STORED, not from the
    -- loop, so a duplicate (league, season) in the payload counts once.
    insert into public.manager_pulse_run_leagues
      (run_id, user_id, sleeper_league_id, season, league_name, league_category,
       status, job_id, detail)
    values
      (p_run_id, v_run.user_id, v_league_id, v_season,
       nullif(btrim(coalesce(v_league->>'league_name', '')), ''),
       nullif(btrim(coalesce(v_league->>'league_category', '')), ''),
       v_status, v_job_id, v_detail)
    on conflict (run_id, sleeper_league_id, season) do nothing;

    get diagnostics v_inserted = row_count;
    if v_inserted > 0 then
      v_stored := v_stored + 1;
      if v_status = 'fresh' then
        v_fresh := v_fresh + 1;
      elsif v_status = 'failed' then
        v_failed := v_failed + 1;
      elsif v_job_id is not null and v_status = 'queued' then
        -- A job this call created versus one it linked to.
        if exists (
          select 1 from public.league_sync_jobs
          where id = v_job_id and manager_run_id = p_run_id
        ) then
          v_queued := v_queued + 1;
        else
          v_linked := v_linked + 1;
        end if;
      end if;
    end if;
  end loop;

  update public.manager_pulse_runs
     set leagues_total = v_stored,
         leagues_done = v_fresh,
         leagues_failed = v_failed,
         status = case when v_queued + v_linked = 0 then 'computing' else 'capturing' end,
         counts_against_cooldown = (v_queued > 0),
         leagues_charged = v_queued,
         updated_at = now()
   where id = p_run_id;

  return jsonb_build_object(
    'leagues', v_stored,
    'queued', v_queued,
    'fresh', v_fresh,
    'linked', v_linked,
    'failed', v_failed
  );
end;
$fn$;

comment on function public.enqueue_manager_pulse_capture(uuid, jsonb, int) is
  'Records the league-seasons one Manager Pulse run needs and queues footprint jobs only for leagues nobody is already capturing WITH A FOOTPRINT JOB. Links to any reader in-flight footprint job first, so a second reader on the same handle queues nothing and is charged nothing. A league it can neither link nor queue (the user already has a Sync all job for it) is recorded as failed, never as done, and so is a league sent as paused. Counts rows actually STORED. service_role-only EXECUTE.';

revoke all on function public.enqueue_manager_pulse_capture(uuid, jsonb, int) from public;
revoke execute on function public.enqueue_manager_pulse_capture(uuid, jsonb, int)
  from anon, authenticated;
grant execute on function public.enqueue_manager_pulse_capture(uuid, jsonb, int)
  to service_role;
