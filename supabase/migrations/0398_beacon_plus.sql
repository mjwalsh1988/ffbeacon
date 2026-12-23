-- Migration 0398: Beacon Plus, the paid membership.
--
-- A membership is sold through the Beacon Store, so every payment is an orders
-- row. What a payment buys is a membership_periods row (a window of access), and
-- a card purchase also gets a membership_subscriptions row (the renewal that
-- Stripe runs). Access to a premium feature is one question asked of
-- membership_periods; no feature has a table of its own.
--
-- Access matrix:
--   membership_settings      anon none | authenticated none        | service_role ALL
--   membership_periods       anon none | authenticated SELECT own  | service_role ALL
--   membership_subscriptions anon none | authenticated SELECT own  | service_role ALL
--   membership_events        anon none | authenticated none        | service_role ALL
--   stripe_customers         anon none | authenticated none        | service_role ALL
--   client writes: BLOCKED on all five. Every write is a server action, the
--   webhook or the cron through the service role.
--
-- membership_periods and membership_subscriptions are customer readable, so
-- nothing on them is for the admin alone. Admin notes and the audit trail live in
-- membership_events.
--
-- Also here: three membership products, the columns that tie an order to a
-- renewal, account-locked and recurring coupons, a coupon limit that holds under
-- a race, and a paid transition that keeps a membership out of the review queue.

/* -------------------------------------------------------------------------- */
/* Settings                                                                    */
/* -------------------------------------------------------------------------- */

create table if not exists public.membership_settings (
  id text primary key default 'global' check (id = 'global'),
  settings jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.membership_settings enable row level security;

drop policy if exists membership_settings_service_role_all on public.membership_settings;
create policy membership_settings_service_role_all on public.membership_settings
  for all to service_role using (true) with check (true);

comment on table public.membership_settings is
  'Single-row (id=global) JSONB settings for Beacon Plus. Service-role only; code holds the defaults in lib/membership/default-settings.ts. Admin-editable from /admin/membership/settings.';

/* -------------------------------------------------------------------------- */
/* Subscriptions (created before periods, which point at them)                 */
/* -------------------------------------------------------------------------- */

create table if not exists public.membership_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('monthly','season','yearly')),
  status text not null default 'pending'
    check (status in ('pending','active','past_due','canceled')),
  cancel_at_period_end boolean not null default false,
  -- The next renewal, or the end of access when the renewal is switched off.
  current_period_end timestamptz,
  renewal_list_cents integer not null check (renewal_list_cents >= 0),
  renewal_amount_cents integer not null
    check (renewal_amount_cents >= 0 and renewal_amount_cents <= renewal_list_cents),
  coupon_id uuid references public.coupons(id) on delete set null,
  coupon_code text check (length(coupon_code) <= 24),
  stripe_subscription_id text unique,
  stripe_customer_id text,
  livemode boolean,
  origin_order_id uuid references public.orders(id) on delete set null,
  past_due_since timestamptz,
  cancel_requested_at timestamptz,
  canceled_at timestamptz,
  cancel_reason text
    check (cancel_reason in ('customer','admin','payment_failed','upgrade','plan_change','refund')),
  -- The period end the renewal reminder was last sent for.
  renewal_reminder_sent_for timestamptz,
  -- An allow-listed projection of the Stripe subscription, never the whole object.
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uniq_membership_subscriptions_live
  on public.membership_subscriptions (user_id)
  where status in ('pending','active','past_due');
create unique index if not exists uniq_membership_subscriptions_origin_order
  on public.membership_subscriptions (origin_order_id)
  where origin_order_id is not null;
create index if not exists idx_membership_subscriptions_user
  on public.membership_subscriptions (user_id, created_at desc);
create index if not exists idx_membership_subscriptions_renewal
  on public.membership_subscriptions (current_period_end)
  where status in ('active','past_due');

alter table public.membership_subscriptions enable row level security;

drop policy if exists membership_subscriptions_select_own on public.membership_subscriptions;
create policy membership_subscriptions_select_own on public.membership_subscriptions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists membership_subscriptions_service_role_all on public.membership_subscriptions;
create policy membership_subscriptions_service_role_all on public.membership_subscriptions
  for all to service_role using (true) with check (true);

drop trigger if exists membership_subscriptions_set_updated_at on public.membership_subscriptions;
create trigger membership_subscriptions_set_updated_at
  before update on public.membership_subscriptions
  for each row execute function public.set_updated_at();

comment on table public.membership_subscriptions is
  'One row per Beacon Plus card subscription: the renewal Stripe runs. Owner select; writes by the service role. At most one live row per account. Customer readable, so nothing here is for the admin alone.';

/* -------------------------------------------------------------------------- */
/* Orders: the renewal columns                                                 */
/* -------------------------------------------------------------------------- */

alter table public.orders
  add column if not exists subscription_id uuid
    references public.membership_subscriptions(id) on delete set null,
  add column if not exists stripe_invoice_id text;

-- One order per Stripe invoice is what makes a redelivered renewal a no-op.
create unique index if not exists uniq_orders_stripe_invoice
  on public.orders (stripe_invoice_id) where stripe_invoice_id is not null;
create index if not exists idx_orders_subscription
  on public.orders (subscription_id) where subscription_id is not null;

/* -------------------------------------------------------------------------- */
/* Periods                                                                     */
/* -------------------------------------------------------------------------- */

create table if not exists public.membership_periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- 'comp' is access the admin granted by hand.
  plan text not null check (plan in ('monthly','season','yearly','comp')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- The season a season pass covers: 2027 is August 1, 2027 to January 31, 2028.
  season_year integer check (season_year between 2026 and 2100),
  source text not null check (source in ('order','admin')),
  order_id uuid references public.orders(id) on delete set null,
  subscription_id uuid references public.membership_subscriptions(id) on delete set null,
  -- Access stops here when set, whatever ends_at says.
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason in ('refund','dispute','upgrade','admin')),
  -- The reminder keys already sent for this period, such as 'expiry-14'.
  reminders_sent text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (plan <> 'season' or season_year is not null),
  check ((revoked_at is null) = (revoked_reason is null))
);

-- One period per order is what makes the grant safe to run twice.
create unique index if not exists uniq_membership_periods_order
  on public.membership_periods (order_id) where order_id is not null;
create index if not exists idx_membership_periods_user
  on public.membership_periods (user_id, ends_at desc);
create index if not exists idx_membership_periods_ends
  on public.membership_periods (ends_at) where revoked_at is null;

alter table public.membership_periods enable row level security;

drop policy if exists membership_periods_select_own on public.membership_periods;
create policy membership_periods_select_own on public.membership_periods
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists membership_periods_service_role_all on public.membership_periods;
create policy membership_periods_service_role_all on public.membership_periods
  for all to service_role using (true) with check (true);

drop trigger if exists membership_periods_set_updated_at on public.membership_periods;
create trigger membership_periods_set_updated_at
  before update on public.membership_periods
  for each row execute function public.set_updated_at();

comment on table public.membership_periods is
  'Windows of Beacon Plus access. An account has access while now is inside a row that is not revoked. Owner select; writes by the service role. Customer readable, so nothing here is for the admin alone.';

/* -------------------------------------------------------------------------- */
/* Events: the audit trail and the analytics feed                              */
/* -------------------------------------------------------------------------- */

create table if not exists public.membership_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind ~ '^[a-z]+(_[a-z]+)*$' and length(kind) <= 40),
  actor text not null check (actor in ('system','admin','customer')),
  actor_user_id uuid references auth.users(id) on delete set null,
  subscription_id uuid references public.membership_subscriptions(id) on delete set null,
  period_id uuid references public.membership_periods(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  title text not null check (length(title) <= 160),
  note text check (length(note) <= 2000),
  data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_membership_events_user
  on public.membership_events (user_id, created_at desc);
create index if not exists idx_membership_events_kind
  on public.membership_events (kind, created_at desc);

alter table public.membership_events enable row level security;

drop policy if exists membership_events_service_role_all on public.membership_events;
create policy membership_events_service_role_all on public.membership_events
  for all to service_role using (true) with check (true);

comment on table public.membership_events is
  'Beacon Plus audit trail: grants, renewals, cancellations, failed payments, admin changes and their notes. Service-role only.';

/* -------------------------------------------------------------------------- */
/* Stripe customers                                                            */
/* -------------------------------------------------------------------------- */

create table if not exists public.stripe_customers (
  user_id uuid not null references auth.users(id) on delete cascade,
  livemode boolean not null,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now(),
  primary key (user_id, livemode)
);

alter table public.stripe_customers enable row level security;

drop policy if exists stripe_customers_service_role_all on public.stripe_customers;
create policy stripe_customers_service_role_all on public.stripe_customers
  for all to service_role using (true) with check (true);

comment on table public.stripe_customers is
  'The Stripe Customer id for an account, one per mode. Holds the id only: name, email and card details stay at Stripe. Service-role only.';

/* -------------------------------------------------------------------------- */
/* Products: the membership form and the three plans                           */
/* -------------------------------------------------------------------------- */

alter table public.products drop constraint if exists products_intake_form_check;
alter table public.products add constraint products_intake_form_check
  check (intake_form in ('team-review','trade-review','membership'));

alter table public.products
  add column if not exists membership_plan text
    check (membership_plan in ('monthly','season','yearly'));

alter table public.products drop constraint if exists products_membership_plan_matches_form;
alter table public.products add constraint products_membership_plan_matches_form
  check ((intake_form = 'membership') = (membership_plan is not null));

create unique index if not exists uniq_products_membership_plan
  on public.products (membership_plan) where membership_plan is not null;

insert into public.products
  (slug, family, tier_rank, name, tagline, description, features, badge, price_cents,
   turnaround_days, intake_form, membership_plan, requires_league_context, placements,
   is_active, display_order)
values
  ('beacon-plus-monthly', 'beacon-plus', 1, 'Beacon Plus Monthly',
   'Every Beacon Plus feature, billed each month.',
   null,
   '["Game Plan for every league you play in","Renews each month by card","Cancel any time and keep access to the end of the month"]'::jsonb,
   null, 799, 1, 'membership', 'monthly', false, '{}', true, 110),
  ('beacon-plus-season', 'beacon-plus', 2, 'Beacon Plus Season Pass',
   'August 1 through January 31, one payment.',
   null,
   '["Game Plan for every league from August 1 through January 31","One Basic Review of a team of yours, included","Renews each August 1 by card"]'::jsonb,
   null, 4499, 1, 'membership', 'season', false, '{}', true, 120),
  ('beacon-plus-yearly', 'beacon-plus', 3, 'Beacon Plus Yearly',
   'Twelve months of Beacon Plus, one payment.',
   null,
   '["Game Plan for every league, all year","One Premium Review of a team of yours, included","Renews once a year by card"]'::jsonb,
   'Best value', 8999, 1, 'membership', 'yearly', false, '{}', true, 130)
on conflict (slug) do nothing;

/* -------------------------------------------------------------------------- */
/* Coupons: account lock, recurring discount, the order a code came from       */
/* -------------------------------------------------------------------------- */

alter table public.coupons
  add column if not exists locked_user_id uuid references auth.users(id) on delete cascade,
  add column if not exists applies_to text not null default 'first'
    check (applies_to in ('first','recurring')),
  add column if not exists source_order_id uuid references public.orders(id) on delete set null;

-- One included-review code per membership payment.
create unique index if not exists uniq_coupons_source_order
  on public.coupons (source_order_id) where source_order_id is not null;
create index if not exists idx_coupons_locked_user
  on public.coupons (locked_user_id) where locked_user_id is not null;

comment on column public.coupons.locked_user_id is
  'When set, only this account can redeem the code.';
comment on column public.coupons.applies_to is
  'first: the discount is taken off one payment. recurring: on a membership it is also taken off every renewal.';
comment on column public.coupons.source_order_id is
  'The membership order that issued this code as its included review.';

-- The limits, held under a lock. The application counts before it inserts, which
-- two requests in the same second can both pass; this is what stops the second.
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
  if new.coupon_id is null or not (new.payment_status = any (v_holding)) then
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

drop trigger if exists orders_enforce_coupon_limits on public.orders;
create trigger orders_enforce_coupon_limits
  before insert or update of payment_status, coupon_id on public.orders
  for each row execute function public.orders_enforce_coupon_limits();

/* -------------------------------------------------------------------------- */
/* Paid: a membership is complete the moment it is paid                        */
/* -------------------------------------------------------------------------- */

-- A review is queued with a due date. A membership has no work to do, so it goes
-- straight to delivered and never enters the queue or holds a place in it.
create or replace function public.try_mark_order_paid(
  p_order_id uuid,
  p_paid_via text,
  p_reference text default null,
  p_paid_at timestamptz default now(),
  p_payment_intent_id text default null,
  p_livemode boolean default null
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_days integer;
  v_membership boolean;
  v_won boolean := false;
begin
  select coalesce((product_snapshot->>'turnaround_days')::int, 3),
         coalesce(product_snapshot->>'intake_form', '') = 'membership'
    into v_days, v_membership
    from public.orders where id = p_order_id;

  update public.orders
     set payment_status = 'paid',
         fulfillment_status = case when v_membership then 'delivered' else 'queued' end,
         paid_at = p_paid_at,
         paid_via = p_paid_via,
         due_at = case when v_membership then null
                       else p_paid_at + make_interval(days => v_days) end,
         delivered_at = case when v_membership then p_paid_at else delivered_at end,
         external_payment_reference = coalesce(p_reference, external_payment_reference),
         stripe_payment_intent_id = coalesce(p_payment_intent_id, stripe_payment_intent_id),
         livemode = coalesce(p_livemode, livemode),
         expires_at = null,
         mismatch_amount_cents = null,
         receipt_email_status = 'pending',
         updated_at = now()
   where id = p_order_id
     and payment_status in ('unpaid','awaiting_confirmation','expired')
  returning true into v_won;

  return coalesce(v_won, false);
end;
$$;

revoke all on function public.try_mark_order_paid(uuid, text, text, timestamptz, text, boolean)
  from public, anon, authenticated;
grant execute on function public.try_mark_order_paid(uuid, text, text, timestamptz, text, boolean)
  to service_role;
