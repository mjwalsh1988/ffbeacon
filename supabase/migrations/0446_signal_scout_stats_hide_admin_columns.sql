-- Migration 0446: signal_scout_user_stats, admin columns out of customer reach
-- (audit issue 1117).
--
-- Access matrix:
--   signal_scout_user_stats
--     anon          : none
--     authenticated : SELECT own row, EXCEPT hidden_reason, hidden_at and
--                     hidden_by (column grants; RLS is row level, not column
--                     level)
--     service_role  : ALL
--     client writes : BLOCKED
--
-- The admin's reason for hiding a player, and the admin's account id, sit on
-- the row that player may read. This is the same fix migration 0368 made for
-- long_shot_user_stats. The policies from 0128 and 0274 are unchanged. Nothing
-- in the site reads this table with the visitor's own login.

revoke all on public.signal_scout_user_stats from anon;

-- A table-level SELECT grant covers every column, so a column revoke alone
-- does nothing. Revoke the table grants and re-grant the readable columns.
revoke all on public.signal_scout_user_stats from authenticated;
grant select (
  user_id, total_points, rounds_played, rounds_won, rounds_solved_late,
  rounds_failed, rounds_skipped, rounds_burned, total_hints,
  total_wrong_guesses, current_signal_streak, best_signal_streak,
  current_daily_streak, best_daily_streak, last_played_date,
  hidden_from_leaderboards, first_played_at, updated_at
) on public.signal_scout_user_stats to authenticated;

comment on column public.signal_scout_user_stats.hidden_reason is
  'Admin only. Not granted to authenticated.';
comment on column public.signal_scout_user_stats.hidden_at is
  'Admin only. Not granted to authenticated.';
comment on column public.signal_scout_user_stats.hidden_by is
  'Admin only. Not granted to authenticated.';
