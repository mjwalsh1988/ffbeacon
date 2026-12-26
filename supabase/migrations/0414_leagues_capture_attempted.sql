-- leagues.capture_attempted_at: when a league's capture set (transactions,
-- brackets, draft picks) was last started. lib/league-pulse.ts captureIsOwed
-- reads it so a league synced without its capture set takes it on a later view,
-- no more than once every 15 minutes (audit 340).
--
-- Access matrix (unchanged, this adds a column to an existing table):
--   anon, authenticated: SELECT (public data)
--   service_role: all writes
--
-- No backfill: a null value means no try is on record.

alter table public.leagues
  add column if not exists capture_attempted_at timestamptz;

comment on column public.leagues.capture_attempted_at is
  'When the capture set was last started. Holds the retry gap for a capture still owed.';
