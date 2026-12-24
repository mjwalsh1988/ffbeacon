-- Beacon Plus: hardening from the pre-launch reviews (handoff.md, "Session 3
-- review findings").
--
-- Access matrix: no new table.
--   membership_settings, membership_events, stripe_customers: service role
--     only. The default table grants to anon and authenticated are removed;
--     row level security already blocked every row.
--   membership_periods, membership_subscriptions: select own rows only
--     (authenticated), writes by service role only. Grants reduced to SELECT.
--   grant_comp_period: service_role only.
--
--   1. An admin's free access is written under the same per-account lock as a
--      paid period, so the two can never overlap.
--   2. A renewal that is still live cannot be deleted. Deleting an account
--      cascades to its subscription row, which would leave Stripe charging a
--      card with nothing on our side. Cancel the renewal first.
--   3. One "payment failed" or "membership ended" email per key.
--   4. A chargeback is stored as 'refund' on the customer readable period; the
--      detail stays in membership_events.

-- 1. Free access from the admin ---------------------------------------------

-- Returns jsonb:
--   { "status": "granted", "period": {...} }
--   { "status": "overlap", "period": {...} }  the account already has access
--                                             in that window; nothing written
create or replace function public.grant_comp_period(
  p_user_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_season_year integer
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_clash public.membership_periods;
  v_new public.membership_periods;
begin
  -- The lock every paid grant for this account takes.
  perform pg_advisory_xact_lock(hashtextextended('membership:' || p_user_id::text, 0));

  select * into v_clash
    from public.membership_periods
    where user_id = p_user_id
      and revoked_at is null
      and starts_at < p_ends_at
      and ends_at > p_starts_at
    order by starts_at
    limit 1;
  if found then
    return jsonb_build_object('status', 'overlap', 'period', to_jsonb(v_clash));
  end if;

  insert into public.membership_periods
    (user_id, plan, starts_at, ends_at, season_year, source)
  values
    (p_user_id, 'comp', p_starts_at, p_ends_at, p_season_year, 'admin')
  returning * into v_new;

  return jsonb_build_object('status', 'granted', 'period', to_jsonb(v_new));
end;
$$;

revoke all on function public.grant_comp_period(uuid, timestamptz, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.grant_comp_period(uuid, timestamptz, timestamptz, integer)
  to service_role;

comment on function public.grant_comp_period is
  'Service role only. Writes an admin granted period under the per-account lock, refusing a window that overlaps access the account already has.';

-- 2. A live renewal cannot be deleted ----------------------------------------

create or replace function public.membership_subscriptions_block_live_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status in ('pending', 'active', 'past_due') then
    raise exception 'subscription_still_live'
      using hint = 'Cancel the Beacon Plus renewal in admin before deleting this account.';
  end if;
  return old;
end;
$$;

revoke all on function public.membership_subscriptions_block_live_delete()
  from public, anon, authenticated;

drop trigger if exists membership_subscriptions_block_live_delete
  on public.membership_subscriptions;
create trigger membership_subscriptions_block_live_delete
  before delete on public.membership_subscriptions
  for each row execute function public.membership_subscriptions_block_live_delete();

-- 3. One email per key --------------------------------------------------------

create unique index if not exists uniq_membership_events_email_key
  on public.membership_events ((data->>'key'))
  where kind = 'email_sent'
    and data->>'status' <> 'failed'
    and data->>'template' in ('payment_failed', 'membership_ended');

-- 4. Chargeback wording on the customer readable table ------------------------

update public.membership_periods
  set revoked_reason = 'refund'
  where revoked_reason = 'dispute';

-- Default grants ---------------------------------------------------------------

revoke all on public.membership_settings from anon, authenticated;
revoke all on public.membership_events from anon, authenticated;
revoke all on public.stripe_customers from anon, authenticated;

revoke all on public.membership_periods from anon, authenticated;
grant select on public.membership_periods to authenticated;

revoke all on public.membership_subscriptions from anon, authenticated;
grant select on public.membership_subscriptions to authenticated;
