-- The Game Plan a team review order was placed against, kept for the admin.
--
-- orders.context is readable by the customer who owns the order (RLS is row
-- level). Once the Game Plan is a Beacon Plus feature, a non-member who orders
-- a team review must not be able to read the whole Game Plan out of their own
-- order row. So the full view moves here, and orders.context keeps only the
-- parts every reader may see (the overall grade, the status label, when it was
-- generated and the model version).
--
-- Access matrix:
--   order_admin_snapshots   anon none | authenticated none | service_role ALL
--
-- Existing orders are moved by scripts/backfill-order-admin-snapshots.ts, run
-- once after the code that reads this table is live.

create table if not exists public.order_admin_snapshots (
  order_id uuid primary key references public.orders(id) on delete cascade,
  blueprint_view jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.order_admin_snapshots enable row level security;

drop policy if exists order_admin_snapshots_service_role_all on public.order_admin_snapshots;
create policy order_admin_snapshots_service_role_all on public.order_admin_snapshots
  for all to service_role using (true) with check (true);

revoke all on public.order_admin_snapshots from anon, authenticated;

comment on table public.order_admin_snapshots is
  'Admin only. The full Game Plan view a team review order was placed against. Never readable by a customer.';
