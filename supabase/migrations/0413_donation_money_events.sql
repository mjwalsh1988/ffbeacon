-- Migration 0413: refunds, disputes and the owner alert on the donation ledger.
--
-- The orders webhook stamps a refund or a chargeback on the donation it belongs
-- to (lib/donate/money-events.ts), and the hourly order-maintenance job alerts
-- the owner once about each receipt that never went out
-- (lib/donate/receipt-alerts.ts). Audit 334 and 335.
--
-- ACCESS MATRIX (unchanged from 0270; new columns only, no new table or policy)
--   donation_receipts  SELECT  service_role only. No anon, no authenticated.
--                      INSERT  service_role only.
--                      UPDATE  service_role only.
--                      DELETE  service_role only.

alter table public.donation_receipts
  add column if not exists refunded_cents integer not null default 0
    check (refunded_cents >= 0),
  add column if not exists refunded_at timestamptz,
  add column if not exists dispute_id text,
  add column if not exists dispute_status text,
  add column if not exists disputed_at timestamptz,
  add column if not exists dispute_closed_at timestamptz,
  add column if not exists owner_alerted_at timestamptz;

comment on column public.donation_receipts.refunded_cents is
  'Total refunded so far, as Stripe reports it on the charge. Zero when nothing was refunded.';
comment on column public.donation_receipts.dispute_id is
  'The newest chargeback on this donation, so a second one is told apart from a late event about the first. Null when there is none.';
comment on column public.donation_receipts.dispute_status is
  'The status Stripe last reported for a chargeback on this donation. Null when there is none.';
comment on column public.donation_receipts.owner_alerted_at is
  'When the owner was emailed that this receipt had not gone out, so each row is reported once.';

-- The orders webhook finds a donation by its payment.
create index if not exists donation_receipts_payment_intent_idx
  on public.donation_receipts (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;
