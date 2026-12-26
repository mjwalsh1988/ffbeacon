-- Migration 0421: player_value_history and draft_pick_values, public columns only
--
-- Access matrix (both tables):
--   anon          : SELECT, on the named columns below only
--   authenticated : SELECT, on the named columns below only
--   service_role  : ALL
--   client writes : BLOCKED
--
-- RLS is row level, so the public read policies handed out every column. metadata
-- holds the working behind each value (inputs, factors, the written reasoning and
-- manual pick changes) and is read only by the admin pages and the value engine,
-- which use the service role. The policies are unchanged.
--
-- formula_offset stays readable: the player page and the breakdown load it with
-- the visitor's own access.
--
-- A new column on either table is NOT readable by a visitor until it is added
-- here or granted in a later migration. A select of "*" by a visitor now fails.

revoke select on public.player_value_history from public, anon, authenticated;

grant select (
  id, player_id, format_config_id, value, source, captured_at, formula_offset
) on public.player_value_history to anon, authenticated;

revoke select on public.draft_pick_values from public, anon, authenticated;

grant select (
  id, season, round, pick_position, format_config_id, source, value, captured_at,
  created_at
) on public.draft_pick_values to anon, authenticated;
