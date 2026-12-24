-- Beacon Plus: a renewal the site itself has set to stop for now.
--
-- Access matrix (no new table; the column follows the table's own rules):
--   table                       anon    authenticated      service_role
--   membership_subscriptions    none    SELECT own rows    ALL
--
-- renewal_held_at is customer readable, as every column of the table is, so its
-- name and comment say only that the renewal is held. Why it is held is on the
-- order, in columns a customer may not read, and in membership_events.

alter table public.membership_subscriptions
  add column if not exists renewal_held_at timestamptz;

comment on column public.membership_subscriptions.renewal_held_at is
  'Set while the site holds this renewal and may turn it back on. Null when the member or the admin turned it off.';

-- The hourly run reads every held renewal.
create index if not exists idx_membership_subscriptions_held
  on public.membership_subscriptions (renewal_held_at)
  where renewal_held_at is not null;
