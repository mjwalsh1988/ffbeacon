-- Migration 0389: grant the session role INSERT and UPDATE on
-- user_preferences.bookmarks_bar_enabled.
--
-- Why. Since migration 0133 the session role holds INSERT and UPDATE on
-- user_preferences column by column. Migration 0279 added bookmarks_bar_enabled
-- and assumed the existing policies were enough, but a column added later has no
-- column grant, so setBookmarkBarEnabled (app/actions/bookmarks.ts), which
-- upserts through the signed-in session client, was refused by Postgres and the
-- "show or hide the bookmark bar" setting never saved. The write is meant to be
-- the member's own, so the grant is the fix, not a service role detour.
--
-- Access matrix for user_preferences after this migration
--   anon          : no rows (no policy); no writes
--   authenticated : SELECT own row; INSERT and UPDATE own row on the columns
--                   granted by 0133 plus bookmarks_bar_enabled; NOT on is_admin
--                   and NOT on current_sleeper_league_id (service role only,
--                   migration 0388); DELETE own row
--   service_role  : ALL
-- The own-row RLS policies and the is_admin trigger are unchanged.

grant insert (bookmarks_bar_enabled), update (bookmarks_bar_enabled)
  on public.user_preferences
  to authenticated;
