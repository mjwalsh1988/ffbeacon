-- Migration 0419: ranking boards are limited by membership.
--
-- Replaces the flat cap of 50 in 0416 (apply 0415 and 0416 first; this file also
-- works if 0416 was never applied).
--
-- create_ranking_board
--   The site makes every board through this function. The server resolves who is
--   a member (lib/membership/board-limit.ts) and passes the account's limit in
--   p_limit; this function counts and inserts under one lock per account, so two
--   creates at once cannot both take the last place. The membership rules stay in
--   one place, the app, and are not written a second time in SQL. Service role
--   only: the limit and the account id are taken on trust. It refuses a suspended
--   account, as the insert policy does for a member's own session.
--
--   p_request_key names one press of "Start ranking". A repeat of it by the same
--   account returns the board the first call made, before the count, so a retry
--   after a lost reply makes no second board and is not refused for the first.
--   It is null for every other caller. The column and its unique index are new.
--
-- user_ranking_boards_enforce_cap (trigger function, replaced)
--   The ceiling no account passes, for any role and any insert. It is the member
--   limit from the membership settings, 25 until one is saved. Uses the same lock.
--   Inserts only, so an account over the ceiling keeps its boards.
--
-- Safe to apply while the old code runs: that code inserts directly, which still
-- works up to the ceiling. Apply BEFORE the code deploys, because the new code
-- calls create_ranking_board. Then apply 0420 once the new code is live.
--
-- Access matrix
--   create_ranking_board: anon NONE, authenticated NONE, service_role EXECUTE.
--   user_ranking_boards_enforce_cap: no direct EXECUTE for any client role.
--   user_ranking_boards: policies and grants unchanged.

alter table public.user_ranking_boards add column if not exists request_key uuid;

create unique index if not exists user_ranking_boards_request_key
  on public.user_ranking_boards (user_id, request_key) where request_key is not null;

create or replace function public.create_ranking_board(
  p_user_id uuid,
  p_limit integer,
  p_name text,
  p_scope text,
  p_includes_defenders boolean,
  p_format_config_id uuid,
  p_seed_source_slug text,
  p_left_off_player_ids uuid[],
  p_request_key uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_user_id is null or p_limit is null or p_limit < 1 then
    raise exception 'create_ranking_board needs an account and a limit'
      using errcode = 'invalid_parameter_value';
  end if;

  -- The service role passes the policy that refuses a suspended account (0393).
  if exists (
    select 1 from public.account_signup_records r
    where r.user_id = p_user_id and r.suspended_at is not null
  ) then
    raise exception 'this account is suspended' using errcode = 'insufficient_privilege';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('user_ranking_boards:' || p_user_id::text, 0)
  );
  if p_request_key is not null then
    select b.id into v_id from public.user_ranking_boards b
    where b.user_id = p_user_id and b.request_key = p_request_key;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if (select count(*) from public.user_ranking_boards b where b.user_id = p_user_id) >= p_limit then
    raise exception 'board_limit: this account can have % ranking boards', p_limit
      using errcode = 'check_violation';
  end if;

  insert into public.user_ranking_boards (
    user_id, name, scope, includes_defenders, format_config_id, seed_source_slug, left_off_player_ids,
    request_key
  )
  values (
    p_user_id, p_name, p_scope, coalesce(p_includes_defenders, false), p_format_config_id,
    p_seed_source_slug, coalesce(p_left_off_player_ids, '{}'::uuid[]), p_request_key
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.create_ranking_board(uuid, integer, text, text, boolean, uuid, text, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.create_ranking_board(uuid, integer, text, text, boolean, uuid, text, uuid[], uuid) to service_role;

create or replace function public.user_ranking_boards_enforce_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_ceiling integer;
begin
  -- The default matches rankingBoards.memberLimit in lib/membership/default-settings.ts.
  select case
           when jsonb_typeof(s.settings #> '{rankingBoards,memberLimit}') = 'number'
           then (s.settings #>> '{rankingBoards,memberLimit}')::numeric::integer
         end
    into v_ceiling
    from public.membership_settings s
   where s.id = 'global';
  v_ceiling := coalesce(v_ceiling, 25);

  for v_user in select distinct n.user_id from new_rows n order by n.user_id loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('user_ranking_boards:' || v_user::text, 0)
    );
    if (select count(*) from public.user_ranking_boards b where b.user_id = v_user) > v_ceiling then
      raise exception 'board_limit: an account can have at most % ranking boards', v_ceiling
        using errcode = 'check_violation';
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.user_ranking_boards_enforce_cap() from public, anon, authenticated;

drop trigger if exists trg_user_ranking_boards_cap on public.user_ranking_boards;
create trigger trg_user_ranking_boards_cap
  after insert on public.user_ranking_boards
  referencing new table as new_rows
  for each statement execute function public.user_ranking_boards_enforce_cap();
