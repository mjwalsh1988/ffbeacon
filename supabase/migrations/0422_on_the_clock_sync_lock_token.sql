-- Migration 0422: On The Clock sync lock token
--
-- Access matrix (unchanged):
--   on_the_clock_draft_cache : anon none, authenticated none, service_role all
--   on_the_clock_pick_cache  : anon none, authenticated SELECT, writes by service_role only
--   functions below          : EXECUTE for service_role only
--
-- The 15 second in-progress lock can run out while a slow Sleeper read is still
-- in flight, so a second sync starts. complete and release matched on the draft id
-- alone, and the older run could delete the newer run's picks. Every claim now
-- stamps a new sync_token, and the older run's writes do nothing once a newer
-- claim has replaced it.
--
-- Safe in either deploy order. Old code ignores the extra lock_token column and
-- calls complete and release without p_token, which behaves as before. New code
-- that gets no lock_token back (this migration not applied yet) takes the old
-- write path.

alter table public.on_the_clock_draft_cache
  add column if not exists sync_token uuid;

comment on column public.on_the_clock_draft_cache.sync_token is
  'Set by each winning sync claim. A sync run may only write while its token is still the current one.';

-- The return type and the argument lists change, so the old functions are dropped.
drop function if exists public.claim_on_the_clock_sync(text, text, text, int, int);
drop function if exists public.complete_on_the_clock_sync(text, int, text);
drop function if exists public.release_on_the_clock_sync(text);

create function public.claim_on_the_clock_sync(
  p_draft_id text,
  p_league_id text,
  p_season text,
  p_cooldown_seconds int default 30,
  p_lock_seconds int default 15
)
returns table (
  claimed boolean,
  last_synced_at timestamptz,
  cooldown_remaining_seconds int,
  locked_by_other boolean,
  lock_token uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claimed boolean := false;
  v_token uuid := gen_random_uuid();
  v_last_synced timestamptz;
  v_locked_until timestamptz;
begin
  insert into public.on_the_clock_draft_cache (sleeper_draft_id, sleeper_league_id, season)
  values (p_draft_id, p_league_id, p_season)
  on conflict (sleeper_draft_id) do nothing;

  with upd as (
    update public.on_the_clock_draft_cache as c
       set sync_locked_until = now() + make_interval(secs => p_lock_seconds),
           sync_token = v_token,
           updated_at = now()
     where c.sleeper_draft_id = p_draft_id
       and (c.last_synced_at is null
            or c.last_synced_at < now() - make_interval(secs => p_cooldown_seconds))
       and (c.sync_locked_until is null or c.sync_locked_until < now())
    returning 1
  )
  select exists(select 1 from upd) into v_claimed;

  select c.last_synced_at, c.sync_locked_until
    into v_last_synced, v_locked_until
    from public.on_the_clock_draft_cache c
   where c.sleeper_draft_id = p_draft_id;

  return query select
    v_claimed,
    v_last_synced,
    greatest(
      0,
      ceil(
        p_cooldown_seconds
        - coalesce(extract(epoch from now() - v_last_synced), p_cooldown_seconds)
      )
    )::int,
    (not v_claimed and v_locked_until is not null and v_locked_until > now()),
    case when v_claimed then v_token end;
end;
$$;

-- Stores one run's picks and removes reverted ones, only while the run still holds
-- the lock. The row lock keeps a newer claim waiting until both writes are done.
create or replace function public.write_on_the_clock_picks(
  p_draft_id text,
  p_token uuid,
  p_picks jsonb,
  p_highest_pick_no int
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1
     from public.on_the_clock_draft_cache
    where sleeper_draft_id = p_draft_id
      and sync_token = p_token
      for update;
  if not found then
    return false;
  end if;

  insert into public.on_the_clock_pick_cache (
    sleeper_draft_id, pick_no, round, draft_slot, roster_id, picked_by,
    sleeper_player_id, player_id, is_keeper, metadata, updated_at
  )
  select
    p_draft_id, r.pick_no, r.round, r.draft_slot, r.roster_id, r.picked_by,
    r.sleeper_player_id, r.player_id, coalesce(r.is_keeper, false), r.metadata, now()
  from jsonb_to_recordset(p_picks) as r(
    pick_no int,
    round int,
    draft_slot int,
    roster_id int,
    picked_by text,
    sleeper_player_id text,
    player_id uuid,
    is_keeper boolean,
    metadata jsonb
  )
  on conflict (sleeper_draft_id, pick_no) do update set
    round = excluded.round,
    draft_slot = excluded.draft_slot,
    roster_id = excluded.roster_id,
    picked_by = excluded.picked_by,
    sleeper_player_id = excluded.sleeper_player_id,
    player_id = excluded.player_id,
    is_keeper = excluded.is_keeper,
    metadata = excluded.metadata,
    updated_at = excluded.updated_at;

  delete from public.on_the_clock_pick_cache
   where sleeper_draft_id = p_draft_id
     and pick_no > p_highest_pick_no;

  return true;
end;
$$;

create function public.complete_on_the_clock_sync(
  p_draft_id text,
  p_pick_count int,
  p_status text default null,
  p_token uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.on_the_clock_draft_cache
     set last_synced_at = now(),
         sync_locked_until = null,
         pick_count = p_pick_count,
         draft_status = coalesce(p_status, draft_status),
         updated_at = now()
   where sleeper_draft_id = p_draft_id
     and (p_token is null or sync_token = p_token);
end;
$$;

create function public.release_on_the_clock_sync(
  p_draft_id text,
  p_token uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.on_the_clock_draft_cache
     set sync_locked_until = null,
         updated_at = now()
   where sleeper_draft_id = p_draft_id
     and (p_token is null or sync_token = p_token);
end;
$$;

revoke all on function public.claim_on_the_clock_sync(text, text, text, int, int) from public, anon, authenticated;
grant execute on function public.claim_on_the_clock_sync(text, text, text, int, int) to service_role;

revoke all on function public.write_on_the_clock_picks(text, uuid, jsonb, int) from public, anon, authenticated;
grant execute on function public.write_on_the_clock_picks(text, uuid, jsonb, int) to service_role;

revoke all on function public.complete_on_the_clock_sync(text, int, text, uuid) from public, anon, authenticated;
grant execute on function public.complete_on_the_clock_sync(text, int, text, uuid) to service_role;

revoke all on function public.release_on_the_clock_sync(text, uuid) from public, anon, authenticated;
grant execute on function public.release_on_the_clock_sync(text, uuid) to service_role;

comment on function public.claim_on_the_clock_sync(text, text, text, int, int) is
  'Durable per-draft sync claim for On The Clock. Wins the sync slot only if the cooldown elapsed and no live in-progress lock is held, and returns a lock_token for the winner. service_role EXECUTE only.';
comment on function public.write_on_the_clock_picks(text, uuid, jsonb, int) is
  'Upserts one sync run''s picks and deletes reverted ones, only while p_token is the current sync_token. Returns false when a newer claim replaced it. service_role EXECUTE only.';
comment on function public.complete_on_the_clock_sync(text, int, text, uuid) is
  'Marks a successful On The Clock sync. With p_token, does nothing when a newer claim replaced it. service_role EXECUTE only.';
comment on function public.release_on_the_clock_sync(text, uuid) is
  'Clears the On The Clock in-progress lock after a failure without starting the cooldown. With p_token, leaves a newer run''s lock alone. service_role EXECUTE only.';
