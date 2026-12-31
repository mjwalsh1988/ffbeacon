-- Migration 0443: a league sync frees only its own slot
--
-- What was wrong
--   A visitor's sync slot (league_sync_attempts, migration 0168) can be taken over
--   once it has been held for p_lease_seconds. release_league_sync matched on the
--   visitor alone, so a slow sync that finished after the takeover freed the slot
--   the newer sync was holding, and that visitor could then run two at once.
--
-- What changes
--   try_claim_league_sync also returns claimed_at, which names the claim. Same
--   signature, and the extra key is ignored by the code already running.
--   release_league_sync_claim frees the slot only while that claim still holds it.
--   release_league_sync(text) stays for the code already running. Drop it in a later
--   migration, once the new code is live.
--
-- Access matrix
--   league_sync_attempts       : unchanged. service_role only.
--   try_claim_league_sync      : EXECUTE service_role only (unchanged, restated).
--   release_league_sync_claim  : EXECUTE service_role only. Called by
--                                lib/league-on-demand-sync.ts in a finally.
--
-- Rollback note (no down migration ships):
--   drop function if exists public.release_league_sync_claim(text, timestamptz);
--   re-apply try_claim_league_sync from 0168.

create or replace function public.try_claim_league_sync(
  p_actor_key text,
  p_sleeper_league_id text,
  p_cooldown_seconds int default 5,
  p_lease_seconds int default 180
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_existing public.league_sync_attempts%rowtype;
  v_ready_at timestamptz;
  v_wait int;
begin
  if p_actor_key is null or btrim(p_actor_key) = '' then
    -- Fail closed. An unattributable caller does not get a free slot.
    return jsonb_build_object('claimed', false, 'retry_after_seconds', p_cooldown_seconds);
  end if;

  -- Row lock, so two clicks landing together cannot both read "free".
  select * into v_existing
  from public.league_sync_attempts
  where actor_key = p_actor_key
  for update;

  if not found then
    begin
      insert into public.league_sync_attempts (actor_key, sleeper_league_id, claimed_at, released_at)
      values (p_actor_key, p_sleeper_league_id, v_now, null);
      return jsonb_build_object('claimed', true, 'claimed_at', v_now);
    exception when unique_violation then
      -- Another request inserted between our select and our insert. It won.
      return jsonb_build_object(
        'claimed', false,
        'retry_after_seconds', p_cooldown_seconds,
        'in_flight', true
      );
    end;
  end if;

  -- When may this visitor start again?
  --   in flight  -> not until the lease expires (abandoned-claim guard)
  --   finished   -> cooldown measured from when it finished, not when it started,
  --                 so a slow sync does not eat into the gap that follows it
  v_ready_at := case
    when v_existing.released_at is null
      then v_existing.claimed_at + make_interval(secs => p_lease_seconds)
    else v_existing.released_at + make_interval(secs => p_cooldown_seconds)
  end;

  if v_now < v_ready_at then
    v_wait := greatest(1, ceil(extract(epoch from (v_ready_at - v_now)))::int);
    return jsonb_build_object(
      'claimed', false,
      'retry_after_seconds', v_wait,
      'in_flight', v_existing.released_at is null
    );
  end if;

  update public.league_sync_attempts
     set sleeper_league_id = p_sleeper_league_id,
         claimed_at = v_now,
         released_at = null
   where actor_key = p_actor_key;

  return jsonb_build_object('claimed', true, 'claimed_at', v_now);
end;
$$;

comment on function public.try_claim_league_sync(text, text, int, int) is
  'Atomic claim of a visitor''s single League Pulse sync slot. Returns {claimed:true, claimed_at} or {claimed:false, retry_after_seconds, in_flight}. Pass claimed_at to release_league_sync_claim. One sync at a time per actor, plus a cooldown measured from the previous release. service_role-only EXECUTE: p_actor_key is derived server-side (session uid, else salted IP hash), never from the request body.';

revoke all on function public.try_claim_league_sync(text, text, int, int)
  from public, anon, authenticated;
grant execute on function public.try_claim_league_sync(text, text, int, int) to service_role;

create or replace function public.release_league_sync_claim(
  p_actor_key text,
  p_claimed_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.league_sync_attempts
     set released_at = now()
   where actor_key = p_actor_key
     and claimed_at = p_claimed_at
     and released_at is null;
end;
$$;

comment on function public.release_league_sync_claim(text, timestamptz) is
  'Marks one League Pulse sync claim finished so the cooldown starts. No-op when the slot was already released or a newer claim has taken it over. service_role-only EXECUTE.';

revoke all on function public.release_league_sync_claim(text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.release_league_sync_claim(text, timestamptz) to service_role;
