-- Beacon Plus: the database fixes from the full pre-launch review.
--
-- Access matrix (no new table; what changes here):
--   table                        anon           authenticated          service_role
--   game_plan_choices            none           SELECT own rows        ALL
--   game_plan_personal_results   none           none (unchanged)       ALL
--   membership_periods           none           SELECT own rows        ALL
--   membership_subscriptions     none           SELECT own rows        ALL
--   payment_webhook_events       none           none                   ALL
--   coupons                      none           none                   ALL
--   league_blueprint_cache       none           none                   ALL
--   orders                       none           SELECT own rows, on    ALL
--                                               the granted columns
--   order_events                 no rows        SELECT own rows        ALL
--   products                     SELECT active  SELECT active          ALL
--   function                     anon           authenticated          service_role
--   grant_membership_period      none           none                   EXECUTE
--   save_sleeper_account         none           none                   EXECUTE
--
-- game_plan_choices has no client write policies, unlike other user-owned
-- tables: a write depends on membership, team ownership and the league's own
-- players and picks, which only the server action can check.
--
--   1. Game Plan choices are written by the server only, and the stored pick keys
--      have a shape and a length.
--   2. A period is granted only while its order is still paid.
--   3. A renewal whose cancel failed at Stripe cannot be deleted before the retry.
--   4. One late season payment email per order.
--   5. Saving over a Sleeper account that has no stored id is not a change.
--   6. Default table grants removed where nothing uses them.
--   7. Indexes for the reads by order and by subscription.
--   8. Two select policies read the account id once per query.

-- 1. Game Plan choices ----------------------------------------------------------

drop policy if exists game_plan_choices_insert_own on public.game_plan_choices;
drop policy if exists game_plan_choices_update_own on public.game_plan_choices;
drop policy if exists game_plan_choices_delete_own on public.game_plan_choices;
-- The suspended-account backstop has no client write left to stop.
drop policy if exists game_plan_choices_active_insert on public.game_plan_choices;
drop policy if exists game_plan_choices_active_update on public.game_plan_choices;
drop policy if exists game_plan_choices_active_delete on public.game_plan_choices;

revoke all on table public.game_plan_choices from anon, authenticated;
grant select on table public.game_plan_choices to authenticated;

-- The key shape the save action accepts: "pick:2027:1:4". 25 keys of the longest
-- form (16 characters) and 24 commas are 424 characters. The length is checked as
-- well as the count, because one entry could hold many keys joined by commas.
alter table public.game_plan_choices
  drop constraint if exists game_plan_choices_pick_keys_check;
alter table public.game_plan_choices
  add constraint game_plan_choices_pick_keys_check check (
    cardinality(never_trade_pick_keys) <= 25
    and array_position(never_trade_pick_keys, null) is null
    and char_length(array_to_string(never_trade_pick_keys, ',')) <= 424
    and array_to_string(never_trade_pick_keys, ',')
      ~ '^(pick:[0-9]{4}:[0-9]{1,2}:[0-9]{1,3}(,pick:[0-9]{4}:[0-9]{1,2}:[0-9]{1,3})*)?$'
  );

-- 2. A grant needs an order that is still paid ----------------------------------

-- Returns jsonb:
--   { "status": "existing", "period": {...} }  the order already has its period
--   { "status": "not_paid" }                   the order is not paid now, or is not
--                                              this account's; nothing was written
--   { "status": "granted",  "period": {...} }  written now
--   { "status": "stale" }                      the account's periods changed since
--                                              the caller read them: read again
--   { "status": "replaced_elsewhere", "periodIds": [...] }
--                                              a period this order was credited
--                                              for was already ended by something
--                                              else; nothing was written
create or replace function public.grant_membership_period(
  p_order_id uuid,
  p_user_id uuid,
  p_plan text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_season_year integer,
  p_subscription_id uuid,
  p_replaces uuid[],
  p_revoked_at timestamptz,
  p_basis_count integer,
  p_basis_updated_at timestamptz
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.membership_periods;
  v_new public.membership_periods;
  v_count integer;
  v_updated timestamptz;
  v_gone uuid[];
begin
  -- Every grant for one account waits its turn.
  perform pg_advisory_xact_lock(hashtextextended('membership:' || p_user_id::text, 0));

  select * into v_existing from public.membership_periods where order_id = p_order_id;
  if found then
    return jsonb_build_object('status', 'existing', 'period', to_jsonb(v_existing));
  end if;

  -- The caller's copy of the order can be older than a refund. The row stays
  -- locked to the end of this transaction, so a refund that arrives now is
  -- recorded after the period exists and finds it to end.
  perform 1 from public.orders
    where id = p_order_id
      and user_id = p_user_id
      and payment_status = 'paid'
    for no key update;
  if not found then
    return jsonb_build_object('status', 'not_paid');
  end if;

  select count(*)::integer, max(updated_at) into v_count, v_updated
    from public.membership_periods where user_id = p_user_id;
  if v_count <> p_basis_count or v_updated is distinct from p_basis_updated_at then
    return jsonb_build_object('status', 'stale');
  end if;

  select array_agg(id) into v_gone
    from public.membership_periods
    where id = any(coalesce(p_replaces, '{}'::uuid[]))
      and user_id = p_user_id
      and revoked_at is not null
      and replaced_by_order_id is distinct from p_order_id;
  if v_gone is not null then
    return jsonb_build_object('status', 'replaced_elsewhere', 'periodIds', to_jsonb(v_gone));
  end if;

  update public.membership_periods
    set revoked_at = p_revoked_at,
        revoked_reason = 'upgrade',
        replaced_by_order_id = p_order_id
    where id = any(coalesce(p_replaces, '{}'::uuid[]))
      and user_id = p_user_id
      and revoked_at is null;

  insert into public.membership_periods
    (user_id, plan, starts_at, ends_at, season_year, source, order_id, subscription_id)
  values
    (p_user_id, p_plan, p_starts_at, p_ends_at, p_season_year, 'order', p_order_id, p_subscription_id)
  returning * into v_new;

  return jsonb_build_object('status', 'granted', 'period', to_jsonb(v_new));
end;
$$;

revoke all on function public.grant_membership_period(
  uuid, uuid, text, timestamptz, timestamptz, integer, uuid, uuid[], timestamptz, integer, timestamptz
) from public, anon, authenticated;
grant execute on function public.grant_membership_period(
  uuid, uuid, text, timestamptz, timestamptz, integer, uuid, uuid[], timestamptz, integer, timestamptz
) to service_role;

comment on function public.grant_membership_period is
  'Service role only. Checks that the order is still paid, ends the periods an upgrade replaces and writes the new period in one transaction, under a per-account lock.';

-- 3. A cancel waiting for its retry ----------------------------------------------

-- The hourly run (retryCancels in lib/membership/maintenance.ts) cancels again
-- every live renewal, and every canceled one whose last failed cancel is newer
-- than its last recorded cancel. Both need this row, so neither can be deleted.
create or replace function public.membership_subscriptions_block_live_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_failed timestamptz;
  v_done timestamptz;
begin
  if old.status in ('pending', 'active', 'past_due') then
    raise exception 'subscription_still_live'
      using hint = 'Cancel the Beacon Plus renewal in admin before deleting this account.';
  end if;

  -- An event written when the renewal could not be read names only its order. The
  -- subscription that order started comes first, then the one it is linked to.
  select max(e.created_at) into v_failed
    from public.membership_events e
    where e.kind = 'subscription_cancel_failed'
      and (
        e.subscription_id = old.id
        or (
          e.subscription_id is null
          and (
            e.order_id = old.origin_order_id
            or (
              exists (
                select 1 from public.orders o
                where o.id = e.order_id and o.subscription_id = old.id
              )
              and not exists (
                select 1 from public.membership_subscriptions s
                where s.origin_order_id = e.order_id and s.id <> old.id
              )
            )
          )
        )
      );
  if v_failed is null then
    return old;
  end if;

  select max(created_at) into v_done
    from public.membership_events
    where kind = 'subscription_canceled' and subscription_id = old.id;

  -- To the millisecond, as the hourly run compares them.
  if v_done is null
     or date_trunc('milliseconds', v_failed) > date_trunc('milliseconds', v_done) then
    raise exception 'subscription_cancel_pending'
      using hint = 'A cancel of this Beacon Plus renewal failed at Stripe and is retried every hour. Delete the account after it succeeds.';
  end if;
  return old;
end;
$$;

revoke all on function public.membership_subscriptions_block_live_delete()
  from public, anon, authenticated;

-- 4. One late season payment email per order --------------------------------------

create unique index if not exists uniq_membership_events_late_payment_email
  on public.membership_events (order_id)
  where kind = 'late_payment_email';

-- 5. Sleeper account saves ----------------------------------------------------------

-- As in 0404, except that v_change needs a stored id to compare with. A username
-- saved before ids were stored has none, and clearing it leaves nothing at all, so
-- the next save fills the id in and is not a change. That happens once per
-- account, because every save stores the id.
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
  v_username text;
  v_id text;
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
  v_id := coalesce(nullif(v_settings->>'sleeper_user_id', ''), v_limit.sleeper_user_id);

  -- No stored id is a first save, or a username saved before ids were stored.
  v_change := v_id is not null and v_id <> p_sleeper_user_id;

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

revoke all on function public.save_sleeper_account(uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.save_sleeper_account(uuid, text, text, text, text, text, text)
  to service_role;

-- 6. Default grants -------------------------------------------------------------------

revoke all on table public.payment_webhook_events from anon, authenticated;
revoke all on table public.coupons from anon, authenticated;
revoke all on table public.league_blueprint_cache from anon, authenticated;

-- Customers read these three through their policies. Every write is the server's.
revoke insert, update, delete, truncate on table public.orders from anon, authenticated;
revoke insert, update, delete, truncate on table public.products from anon, authenticated;
revoke insert, update, delete, truncate on table public.order_events from anon, authenticated;

-- 7. Reads by order and by subscription ------------------------------------------------

create index if not exists idx_membership_events_order
  on public.membership_events (order_id) where order_id is not null;
create index if not exists idx_membership_events_subscription
  on public.membership_events (subscription_id) where subscription_id is not null;
create index if not exists idx_membership_periods_subscription
  on public.membership_periods (subscription_id) where subscription_id is not null;

-- 8. Policies that read the account id once per query -----------------------------------

drop policy if exists membership_periods_select_own on public.membership_periods;
create policy membership_periods_select_own on public.membership_periods
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists membership_subscriptions_select_own on public.membership_subscriptions;
create policy membership_subscriptions_select_own on public.membership_subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);
