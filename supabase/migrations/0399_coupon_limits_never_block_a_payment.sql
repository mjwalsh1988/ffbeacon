-- Migration 0399: the coupon limit trigger never blocks money already received.
--
-- 0398 enforced coupon limits whenever an order entered a status that holds a
-- redemption slot. That included expired -> paid: an order that expired, whose
-- code was then used by someone else, and whose late payment arrived afterwards
-- raised coupon_used_up inside try_mark_order_paid, so the payment was never
-- recorded. Money that has arrived is always recorded. The limits are held
-- only where a customer can still be refused: a new order, or an order going
-- back to unpaid or awaiting_confirmation.
--
-- No table or policy changes.

create or replace function public.orders_enforce_coupon_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_coupon public.coupons%rowtype;
  v_total integer;
  v_by_user integer;
  v_holding constant text[] := array['unpaid','awaiting_confirmation','paid','refunded'];
begin
  if new.coupon_id is null then
    return new;
  end if;
  -- Only a row that is asking to be payable is checked. Paid and refunded are
  -- records of money that moved, and are never refused.
  if new.payment_status not in ('unpaid','awaiting_confirmation') then
    return new;
  end if;
  -- A row that already held its slot keeps it.
  if tg_op = 'UPDATE'
     and old.coupon_id is not distinct from new.coupon_id
     and old.payment_status = any (v_holding) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('coupon:' || new.coupon_id::text, 0));

  select * into v_coupon from public.coupons where id = new.coupon_id;
  if not found then
    return new;
  end if;

  if v_coupon.locked_user_id is not null
     and v_coupon.locked_user_id is distinct from new.user_id then
    raise exception 'coupon_locked' using errcode = 'P0001';
  end if;

  select count(*), count(*) filter (where user_id is not distinct from new.user_id)
    into v_total, v_by_user
    from public.orders
   where coupon_id = new.coupon_id
     and id <> new.id
     and payment_status = any (v_holding);

  if v_coupon.max_redemptions is not null and v_total >= v_coupon.max_redemptions then
    raise exception 'coupon_used_up' using errcode = 'P0001';
  end if;
  if v_by_user >= v_coupon.max_redemptions_per_user then
    raise exception 'coupon_user_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.orders_enforce_coupon_limits() from public, anon, authenticated;
