-- One FF Beacon account per Sleeper account, and one change every 30 days.
--
-- Beacon Plus benefits follow the Sleeper account saved on an FF Beacon account.
-- The rules (owner decisions, 2026-12-23):
--   1. A Sleeper account is saved on one FF Beacon account at a time. Enforced by
--      a unique index on the saved Sleeper user id.
--   2. The first save is free. After it one change is available at once. A change
--      starts 30 days, and the next change opens when they end.
--   3. Saving the same Sleeper account again is not a change. Clearing it and then
--      saving a different one is a change.
--   4. An admin can reset the limit, and can clear the saved account with it.
--
-- The limit lives in its own table and not on user_preferences, because an account
-- owner may delete their own preferences row. Neither clearing the saved account
-- nor deleting that row touches the limit.
--
-- Access matrix:
--   table                     anon   authenticated   service_role
--   sleeper_account_limits    none   none            ALL
--   sleeper_account_resets    none   none            ALL
--   function                  anon   authenticated   service_role
--   save_sleeper_account      none   none            EXECUTE
--   clear_sleeper_account     none   none            EXECUTE
--   reset_sleeper_account     none   none            EXECUTE

create unique index if not exists user_preferences_one_sleeper_account
  on public.user_preferences ((sleeper_league_settings->>'sleeper_user_id'))
  where coalesce(sleeper_league_settings->>'sleeper_user_id', '') <> '';

-- The limit -------------------------------------------------------------------

create table if not exists public.sleeper_account_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- The last Sleeper account saved. Kept when the person clears it. Null only for
  -- a username saved before ids were stored.
  sleeper_user_id text,
  first_saved_at timestamptz not null default now(),
  -- Null while the one change is still available.
  last_changed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.sleeper_account_limits enable row level security;
create policy sleeper_account_limits_service_role_all on public.sleeper_account_limits
  for all to service_role using (true) with check (true);
revoke all on table public.sleeper_account_limits from anon, authenticated;

comment on table public.sleeper_account_limits is
  'Service role only. The last Sleeper account saved per account and when it last changed. A missing row means the first save has not happened.';

-- Everyone with a saved account has made their first save and has their change.
insert into public.sleeper_account_limits (user_id, sleeper_user_id)
  select user_id, nullif(sleeper_league_settings->>'sleeper_user_id', '')
  from public.user_preferences
  where coalesce(sleeper_league_settings->>'sleeper_user_id', '') <> ''
     or coalesce(sleeper_league_settings->>'username', '') <> ''
  on conflict (user_id) do nothing;

-- The admin log ---------------------------------------------------------------

create table if not exists public.sleeper_account_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  admin_user_id uuid references auth.users(id) on delete set null,
  cleared_account boolean not null,
  previous_sleeper_user_id text,
  previous_last_changed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists sleeper_account_resets_user_idx
  on public.sleeper_account_resets (user_id, created_at desc);
create index if not exists sleeper_account_resets_admin_idx
  on public.sleeper_account_resets (admin_user_id);

alter table public.sleeper_account_resets enable row level security;
create policy sleeper_account_resets_service_role_all on public.sleeper_account_resets
  for all to service_role using (true) with check (true);
revoke all on table public.sleeper_account_resets from anon, authenticated;

comment on table public.sleeper_account_resets is
  'Service role only. Who reset a Sleeper account limit, when, and what it was before.';

-- Save ------------------------------------------------------------------------

-- p_mode 'save' is a person saving their account. 'backfill' fills in the id of a
-- username saved before ids were stored, and never makes a change.
-- p_confirmed_id is the Sleeper user id the person agreed to change to.
--
-- Returns jsonb with "status":
--   saved    written. "change" says whether it used the change.
--   confirm  this would be a change and was not confirmed. Nothing written.
--   locked   no change is allowed until "next_change_at". Nothing written.
--   taken    another account has this Sleeper account. Nothing written.
--   stale    backfill only: the saved username is no longer the one looked up.
create or replace function public.save_sleeper_account(
  p_user_id uuid,
  p_username text,
  p_sleeper_user_id text,
  p_display_name text,
  p_avatar text,
  p_mode text,
  p_confirmed_id text
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_window constant interval := interval '30 days';
  v_settings jsonb;
  v_limit public.sleeper_account_limits;
  v_has_limit boolean;
  v_username text;
  v_id text;
  v_first boolean;
  v_change boolean;
  v_patch jsonb;
begin
  if p_user_id is null
     or coalesce(p_username, '') = ''
     or coalesce(p_sleeper_user_id, '') !~ '^[0-9]{1,32}$'
     or p_mode is null or p_mode not in ('save', 'backfill') then
    raise exception 'invalid_sleeper_account';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sleeper-account:' || p_user_id::text, 0));

  select sleeper_league_settings into v_settings
    from public.user_preferences where user_id = p_user_id;
  if v_settings is null or jsonb_typeof(v_settings) <> 'object' then
    v_settings := '{}'::jsonb;
  end if;
  v_username := lower(coalesce(v_settings->>'username', ''));

  select * into v_limit from public.sleeper_account_limits where user_id = p_user_id;
  v_has_limit := found;
  v_id := coalesce(nullif(v_settings->>'sleeper_user_id', ''), v_limit.sleeper_user_id);

  v_first := not v_has_limit and v_id is null and v_username = '';
  v_change := case
    when v_first then false
    when v_id is not null then v_id <> p_sleeper_user_id
    -- Saved before ids were stored: the username is all there is to compare.
    else v_username <> lower(p_username)
  end;

  if p_mode = 'backfill' and (v_change or v_username <> lower(p_username)) then
    return jsonb_build_object('status', 'stale');
  end if;

  if v_change and v_limit.last_changed_at is not null
     and now() < v_limit.last_changed_at + v_window then
    return jsonb_build_object('status', 'locked',
      'next_change_at', v_limit.last_changed_at + v_window);
  end if;

  if exists (
    select 1 from public.user_preferences
    where user_id <> p_user_id
      and coalesce(sleeper_league_settings->>'sleeper_user_id', '') <> ''
      and sleeper_league_settings->>'sleeper_user_id' = p_sleeper_user_id
  ) then
    return jsonb_build_object('status', 'taken');
  end if;

  if v_change and p_confirmed_id is distinct from p_sleeper_user_id then
    return jsonb_build_object('status', 'confirm', 'next_change_at', now() + v_window);
  end if;

  v_patch := jsonb_build_object(
    'username', p_username,
    'sleeper_user_id', p_sleeper_user_id,
    'sleeper_display_name', p_display_name,
    'sleeper_avatar', p_avatar,
    'handle_verified_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  begin
    insert into public.user_preferences (user_id, sleeper_league_settings, updated_at)
      values (p_user_id, v_settings || v_patch, now())
      on conflict (user_id) do update
        set sleeper_league_settings = excluded.sleeper_league_settings,
            updated_at = excluded.updated_at;
  exception when unique_violation then
    -- Two accounts saving the same Sleeper account at the same moment.
    return jsonb_build_object('status', 'taken');
  end;

  insert into public.sleeper_account_limits (user_id, sleeper_user_id, last_changed_at)
    values (p_user_id, p_sleeper_user_id, case when v_change then now() end)
    on conflict (user_id) do update
      set sleeper_user_id = excluded.sleeper_user_id,
          last_changed_at = case when v_change then now()
                                 else public.sleeper_account_limits.last_changed_at end,
          updated_at = now();

  return jsonb_build_object('status', 'saved', 'change', v_change,
    'next_change_at', case
      when v_change then now() + v_window
      when v_limit.last_changed_at + v_window > now() then v_limit.last_changed_at + v_window
    end);
end;
$$;

-- Clear -----------------------------------------------------------------------

create or replace function public.clear_sleeper_account(p_user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_settings jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('sleeper-account:' || p_user_id::text, 0));

  select sleeper_league_settings into v_settings
    from public.user_preferences where user_id = p_user_id;
  if v_settings is null or jsonb_typeof(v_settings) <> 'object' then return; end if;

  -- The limit outlives the saved account, so clearing never resets it.
  if coalesce(v_settings->>'sleeper_user_id', '') <> ''
     or coalesce(v_settings->>'username', '') <> '' then
    insert into public.sleeper_account_limits (user_id, sleeper_user_id)
      values (p_user_id, nullif(v_settings->>'sleeper_user_id', ''))
      on conflict (user_id) do nothing;
  end if;

  update public.user_preferences
    set sleeper_league_settings = v_settings
          - array['username', 'sleeper_user_id', 'sleeper_display_name', 'sleeper_avatar', 'handle_verified_at'],
        updated_at = now()
    where user_id = p_user_id;
end;
$$;

-- Admin reset -----------------------------------------------------------------

-- Gives the person their change back. With p_clear the saved account goes too, and
-- the next save counts as a first save. Returns false for an account that has
-- nothing to reset.
create or replace function public.reset_sleeper_account(
  p_user_id uuid,
  p_admin_id uuid,
  p_clear boolean
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_limit public.sleeper_account_limits;
begin
  perform pg_advisory_xact_lock(hashtextextended('sleeper-account:' || p_user_id::text, 0));

  select * into v_limit from public.sleeper_account_limits where user_id = p_user_id;
  if not found then return false; end if;

  insert into public.sleeper_account_resets
    (user_id, admin_user_id, cleared_account, previous_sleeper_user_id, previous_last_changed_at)
  values
    (p_user_id, p_admin_id, p_clear, v_limit.sleeper_user_id, v_limit.last_changed_at);

  if p_clear then
    perform public.clear_sleeper_account(p_user_id);
    delete from public.sleeper_account_limits where user_id = p_user_id;
  else
    update public.sleeper_account_limits
      set last_changed_at = null, updated_at = now()
      where user_id = p_user_id;
  end if;
  return true;
end;
$$;

revoke all on function public.save_sleeper_account(uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.clear_sleeper_account(uuid) from public, anon, authenticated;
revoke all on function public.reset_sleeper_account(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.save_sleeper_account(uuid, text, text, text, text, text, text)
  to service_role;
grant execute on function public.clear_sleeper_account(uuid) to service_role;
grant execute on function public.reset_sleeper_account(uuid, uuid, boolean) to service_role;
