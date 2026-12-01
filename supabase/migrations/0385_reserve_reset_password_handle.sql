-- Reserve the 'reset-password' handle, for the new top-level route.
--
-- Access matrix: unchanged. signal_reserved_handles is SELECT public, writes
-- service_role only (migration 0059).
--
-- WHY. `/reset-password` is a new top-level app/ folder (the page a reset
-- password email leads to), and the root-level `/{handle}` alias means a
-- Signal handle could otherwise be claimed with the same name. See migration
-- 0339 for the full reasoning. Nobody held the handle when this was written
-- (checked 2026-12-01).
--
-- The code constant `lib/signal/reserved-routes.ts RESERVED_ROUTE_SEGMENTS` is
-- the single source of truth; this seed mirrors it into the table the 0068
-- claim-time trigger enforces. `scripts/check-reserved-routes.ts` fails the
-- build if the folder, the constant and this table drift apart.
--
-- Data-only INSERT (no DDL), so lib/database.types.ts is unchanged.
insert into public.signal_reserved_handles (handle) values
  ('reset-password')
on conflict (handle) do nothing;
