-- Migration 0388: user_preferences.current_sleeper_league_id, the league a
-- signed-in member was last working in.
--
-- A hint, never a fact. Every reader of the column re-checks that the league is
-- stored and re-derives whose roster it is, so a stale or wrong value can only
-- make a tool page offer a league link that then finds nothing.
--
-- No new table, so no new policies. The existing own-row policies cover the
-- column: user_preferences_select_own lets a signed-in reader read their own
-- row, this column included.
--
-- Writes. Since migration 0133 the session role holds INSERT and UPDATE on this
-- table column by column, and this migration grants neither on the new column.
-- The revoke below says so out loud (and would undo a grant if one were ever
-- added by mistake); it names PUBLIC, anon and authenticated because a revoke
-- from PUBLIC alone leaves Supabase's named grants in place. The one writer is
-- the server action app/actions/current-league.ts (rememberCurrentLeague),
-- which uses the service role AFTER it has read the session, checked the id
-- shape and confirmed that one of the league's stored rosters belongs to the
-- member's saved Sleeper account. Same arrangement as
-- lib/sleeper-league-settings-write.ts (migration 0323).
--
-- Access matrix for user_preferences after this migration
--   anon          : no rows (no policy); no writes
--   authenticated : SELECT own row, current_sleeper_league_id included;
--                   INSERT and UPDATE own row on the columns granted before
--                   this migration, NOT on current_sleeper_league_id;
--                   DELETE own row
--   service_role  : ALL

alter table public.user_preferences
  add column if not exists current_sleeper_league_id text null;

alter table public.user_preferences
  drop constraint if exists user_preferences_current_sleeper_league_id_check;

alter table public.user_preferences
  add constraint user_preferences_current_sleeper_league_id_check
  check (
    current_sleeper_league_id is null
    or current_sleeper_league_id ~ '^[0-9]{1,32}$'
  );

revoke insert (current_sleeper_league_id), update (current_sleeper_league_id)
  on public.user_preferences
  from public, anon, authenticated;

comment on column public.user_preferences.current_sleeper_league_id is
  'Sleeper league id the member last worked in. A hint: readers re-check the league and ownership. Written only by the server (service role).';
