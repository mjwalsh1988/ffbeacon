-- Beacon Plus: granting a period is one transaction, and one open order per account.
--
-- From the review of the store side (handoff.md, "Review B1 findings"):
--   - An upgrade revoked the old periods and then inserted the new one in two
--     requests. A failure between them left a paying customer with no access.
--   - Two orders granted at the same moment could read the same coverage end.
--   - The same unused time could be credited to two upgrade orders.
--
-- Access matrix: no new table. grant_membership_period is service_role only.
-- membership_periods keeps its policies (select own, service_role all).
--
-- replaced_by_order_id says which order's upgrade ended a period. It is the
-- customer's own order id, so it is safe on a customer readable table.

alter table public.membership_periods
  add column if not exists replaced_by_order_id uuid references public.orders(id) on delete set null;

create index if not exists idx_membership_periods_replaced_by
  on public.membership_periods (replaced_by_order_id) where replaced_by_order_id is not null;

-- One open first-purchase membership order per account. A renewal order is
-- born paid from a Stripe invoice and never matches.
create unique index if not exists uniq_orders_open_membership
  on public.orders (user_id)
  where context->>'kind' = 'membership'
    and payment_status in ('unpaid', 'awaiting_confirmation')
    and stripe_invoice_id is null;

-- Returns jsonb:
--   { "status": "existing", "period": {...} }  the order already has its period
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
  'Service role only. Ends the periods an upgrade replaces and writes the new period in one transaction, under a per-account lock.';
